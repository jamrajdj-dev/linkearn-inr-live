import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { VaultStore } from './vaultStore';

function createTempVault() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'linkearn-test-'));
  const store = new VaultStore(dir);
  return {
    dir,
    store,
    cleanup: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}

test('VaultStore persists contact messages, tracks unread counts, and supports admin updates/deletes', () => {
  const { store, cleanup } = createTempVault();
  try {
    const adminRes = store.completeOneTimeAdminSetup({
      name: 'Test Admin',
      username: 'testadmin',
      email: 'admin@example.com',
      password: 'StrongPassword#2026',
      confirmPassword: 'StrongPassword#2026',
    });
    assert.equal(adminRes.ok, true);
    const admin = adminRes.admin!;

    const created = store.createContactMessage({
      name: 'Riya Sen',
      email: 'riya@example.com',
      subject: 'Payout question',
      message: 'Hello team, when are weekly UPI payouts processed?',
      ip: '203.0.113.10',
    });
    assert.equal(created.ok, true);
    assert.equal(created.contactMessage?.status, 'unread');

    const overviewBefore = store.getAdminDashboardOverview();
    assert.equal(overviewBefore.unreadContactMessagesCount, 1);

    const listed = store.listContactMessages('unread');
    assert.equal(listed.length, 1);
    assert.equal(listed[0].email, 'riya@example.com');

    const updated = store.updateContactMessage({
      messageId: listed[0].messageId,
      status: 'resolved',
      adminNote: 'Replied with payout schedule.',
      emailReplySent: true,
      actorId: admin.id,
      actorEmail: admin.email,
    });
    assert.equal(updated.ok, true);
    assert.equal(updated.contactMessage?.status, 'resolved');
    assert.equal(updated.contactMessage?.emailReplySent, true);

    const overviewAfter = store.getAdminDashboardOverview();
    assert.equal(overviewAfter.unreadContactMessagesCount, 0);

    const deleted = store.deleteContactMessage({
      messageId: listed[0].messageId,
      actorId: admin.id,
      actorEmail: admin.email,
    });
    assert.equal(deleted, true);
    assert.equal(store.listContactMessages().length, 0);
  } finally {
    cleanup();
  }
});

test('VaultStore enforces country CPM rates and maxDailyClicksPerIp during recordShortLinkClick', () => {
  const { store, cleanup } = createTempVault();
  try {
    const adminRes = store.completeOneTimeAdminSetup({
      name: 'Rate Admin',
      username: 'rateadmin',
      email: 'rateadmin@example.com',
      password: 'StrongPassword#2026',
      confirmPassword: 'StrongPassword#2026',
    });
    assert.equal(adminRes.ok, true);
    const admin = adminRes.admin!;

    const reg = store.registerUser({
      fullName: 'Publisher One',
      username: 'pubone',
      email: 'pubone@example.com',
      mobileNumber: '+919876543210',
      password: 'StrongPassword#2026',
      confirmPassword: 'StrongPassword#2026',
      ip: '198.51.100.1',
      userAgent: 'node-test',
    });
    assert.equal(reg.ok, true);
    const user = reg.user!;

    store.updateAdSettings(
      {
        maxDailyClicksPerIp: 2,
        countryRatesPaise: {
          US: 75000,
          IN: 25000,
        },
      },
      admin.id,
      admin.email
    );

    store.saveApiShortLink({
      shortCode: 'unit01',
      ownerId: user.id,
      destinationUrl: 'https://example.com/target',
      title: 'Unit Test Link',
      targetType: 'url',
      status: 'active',
      source: 'dashboard',
      createdAt: new Date().toISOString(),
    });

    const c1 = store.recordShortLinkClick({
      shortCode: 'unit01',
      status: 'valid',
      device: 'Desktop',
      browser: 'Chrome',
      country: 'US',
      ip: '203.0.113.55',
    });
    assert.equal(c1.recordedStatus, 'valid');
    assert.equal(c1.earnedPaise, 75);

    const c2 = store.recordShortLinkClick({
      shortCode: 'unit01',
      status: 'valid',
      device: 'Mobile',
      browser: 'Chrome',
      country: 'IN',
      ip: '203.0.113.55',
    });
    assert.equal(c2.recordedStatus, 'valid');
    assert.equal(c2.earnedPaise, 25);

    // 3rd click same IP exceeds maxDailyClicksPerIp=2 -> downgraded to duplicate, 0 paise
    const c3 = store.recordShortLinkClick({
      shortCode: 'unit01',
      status: 'valid',
      device: 'Desktop',
      browser: 'Firefox',
      country: 'US',
      ip: '203.0.113.55',
    });
    assert.equal(c3.recordedStatus, 'duplicate');
    assert.equal(c3.earnedPaise, 0);
  } finally {
    cleanup();
  }
});

test('VaultStore exposes CAPTCHA config only when enabled with both keys and syncs Email provider', () => {
  const { store, cleanup } = createTempVault();
  try {
    const admin = store.completeOneTimeAdminSetup({
      name: 'Sec Admin',
      username: 'secadmin',
      email: 'secadmin@example.com',
      password: 'StrongPassword#2026',
      confirmPassword: 'StrongPassword#2026',
    }).admin!;

    assert.equal(store.getActiveCaptchaPublicConfig(), null);

    // Missing secretKey -> still null
    store.upsertIntegration({
      category: 'security',
      providerId: 'turnstile',
      name: 'Cloudflare Turnstile',
      enabled: true,
      environment: 'test',
      publicConfig: { siteKey: '1x00000000000000000000AA' },
      secretUpdates: {},
      actorId: admin.id,
      actorEmail: admin.email,
    });
    assert.equal(store.getActiveCaptchaPublicConfig(), null);

    // Complete siteKey + secretKey -> active public config exposed
    const secInt = store.upsertIntegration({
      category: 'security',
      providerId: 'turnstile',
      name: 'Cloudflare Turnstile',
      enabled: true,
      environment: 'live',
      publicConfig: { siteKey: '1x00000000000000000000AA' },
      secretUpdates: { secretKey: '1x0000000000000000000000000000000AA' },
      actorId: admin.id,
      actorEmail: admin.email,
    });
    assert.deepEqual(store.getActiveCaptchaPublicConfig(), {
      providerId: 'turnstile',
      siteKey: '1x00000000000000000000AA',
    });

    store.toggleIntegrationEnabled(secInt.id, false, admin.id, admin.email);
    assert.equal(store.getActiveCaptchaPublicConfig(), null);

    // Email integration syncs emailSettings.provider & default fromEmail
    store.upsertIntegration({
      category: 'email',
      providerId: 'resend',
      name: 'Resend Transactional',
      enabled: true,
      environment: 'live',
      publicConfig: { fromEmail: 'support@linkearn.test' },
      secretUpdates: { apiKey: 're_test_key_123' },
      actorId: admin.id,
      actorEmail: admin.email,
    });
    const emailSettings = store.getEmailSettings();
    assert.equal(emailSettings.provider, 'resend');
    assert.equal(emailSettings.fromEmail, 'support@linkearn.test');
  } finally {
    cleanup();
  }
});
