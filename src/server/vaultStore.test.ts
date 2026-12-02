import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { VaultStore } from './vaultStore';
import {
  computeTotpCode,
  generateTotpSecret,
  hashAdminPassword,
  validateStrongPassword,
} from './cryptoVault';

function createTempVault(): { dir: string; store: VaultStore } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'linkearn-vault-test-'));
  return { dir, store: new VaultStore(dir) };
}

test('VaultStore enforces one-time /admin/setup token and permanently locks after creation', () => {
  const { dir, store } = createTempVault();
  try {
    const initial = store.getSetupStatus();
    assert.equal(initial.setupLocked, false);
    assert.equal(initial.hasAdmin, false);

    // Reject weak password
    const weak = store.completeOneTimeAdminSetup({
      name: 'Owner',
      email: 'owner@example.com',
      password: 'weak',
      confirmPassword: 'weak',
      expectedSetupToken: 'top-secret-token',
      setupToken: 'top-secret-token',
    });
    assert.equal(weak.ok, false);
    assert.equal(weak.statusCode, 400);

    // Reject bad setup token
    const badToken = store.completeOneTimeAdminSetup({
      name: 'Owner',
      email: 'owner@example.com',
      password: 'StrongPassword99',
      confirmPassword: 'StrongPassword99',
      expectedSetupToken: 'top-secret-token',
      setupToken: 'wrong-token',
    });
    assert.equal(badToken.ok, false);
    assert.equal(badToken.statusCode, 403);

    // Succeed with valid token + strong password
    const created = store.completeOneTimeAdminSetup({
      name: 'Platform Owner',
      email: 'owner@example.com',
      password: 'StrongPassword99',
      confirmPassword: 'StrongPassword99',
      expectedSetupToken: 'top-secret-token',
      setupToken: 'top-secret-token',
    });
    assert.equal(created.ok, true);
    assert.equal(created.admin?.role, 'super_admin');
    assert.equal(store.getSetupStatus().setupLocked, true);

    // Subsequent setup attempt must be permanently denied
    const replay = store.completeOneTimeAdminSetup({
      name: 'Attacker',
      email: 'attacker@example.com',
      password: 'StrongPassword99',
      confirmPassword: 'StrongPassword99',
      expectedSetupToken: 'top-secret-token',
      setupToken: 'top-secret-token',
    });
    assert.equal(replay.ok, false);
    assert.equal(replay.statusCode, 403);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('VaultStore rate-limits failed admin logins after 5 attempts and supports session revocation & 2FA', () => {
  const { dir, store } = createTempVault();
  try {
    store.completeOneTimeAdminSetup({
      name: 'Owner',
      username: 'rootadmin',
      email: 'admin@example.com',
      password: 'AdminPassword123',
      confirmPassword: 'AdminPassword123',
      expectedSetupToken: '',
    });

    const baseNow = Date.now();
    for (let i = 0; i < 5; i++) {
      const fail = store.authenticateAdmin({
        username: 'rootadmin',
        email: 'admin@example.com',
        password: 'WrongPassword1',
        ip: '10.0.0.1',
        userAgent: 'TestSuite',
        nowMs: baseNow + i * 1000,
      });
      assert.equal(fail.ok, false);
      assert.equal(fail.statusCode, 401);
    }

    const locked = store.authenticateAdmin({
      username: 'rootadmin',
      email: 'admin@example.com',
      password: 'AdminPassword123',
      ip: '10.0.0.1',
      userAgent: 'TestSuite',
      nowMs: baseNow + 6000,
    });
    assert.equal(locked.ok, false);
    assert.equal(locked.statusCode, 429);

    // After 16 minutes window resets and valid password works
    const success = store.authenticateAdmin({
      username: 'rootadmin',
      email: 'admin@example.com',
      password: 'AdminPassword123',
      ip: '10.0.0.1',
      userAgent: 'TestSuite',
      nowMs: baseNow + 16 * 60_000,
    });
    assert.equal(success.ok, true);
    assert.ok(success.sessionToken);
    assert.ok(success.sessionId);

    const verified = store.verifyAdminSessionToken(success.sessionToken!, baseNow + 16 * 60_000);
    assert.equal(verified?.admin.email, 'admin@example.com');

    // Enable TOTP 2FA and require code on next sign in
    const totpSecret = generateTotpSecret();
    assert.equal(
      store.configureAdminTotp({ adminId: verified!.admin.id, secret: totpSecret, enabled: true }),
      true
    );

    const challenge = store.authenticateAdmin({
      username: 'rootadmin',
      email: 'admin@example.com',
      password: 'AdminPassword123',
      ip: '10.0.0.2',
      userAgent: 'TestSuite',
      nowMs: baseNow + 16 * 60_000,
    });
    assert.equal(challenge.ok, false);
    assert.equal(challenge.requiresTwoFactor, true);

    const code = computeTotpCode(totpSecret, baseNow + 16 * 60_000);
    const verified2fa = store.authenticateAdmin({
      username: 'rootadmin',
      email: 'admin@example.com',
      password: 'AdminPassword123',
      totpCode: code,
      ip: '10.0.0.2',
      userAgent: 'TestSuite',
      nowMs: baseNow + 16 * 60_000,
    });
    assert.equal(verified2fa.ok, true);

    // Session revocation invalidates token
    assert.equal(store.revokeAdminSession(success.sessionId!, verified?.admin), true);
    assert.equal(store.verifyAdminSessionToken(success.sessionToken!, baseNow + 16 * 60_000), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('VaultStore encrypts integration secrets with AES-256-GCM and exposes only masked previews', () => {
  const { dir, store } = createTempVault();
  try {
    const summary = store.upsertIntegration({
      category: 'cloud_storage',
      providerId: 'cloudflare_r2',
      name: 'Cloudflare R2 Primary',
      enabled: true,
      environment: 'live',
      publicConfig: { bucket: 'linkearn-prod', endpoint: 'https://abc.r2.cloudflarestorage.com' },
      secretUpdates: {
        accessKeyId: 'AKIAEXAMPLEKEY123456',
        secretAccessKey: 'super-secret-r2-signing-key-9876',
      },
      actorId: 'adm_1',
      actorEmail: 'owner@example.com',
    });

    assert.equal(summary.maskedSecrets.secretAccessKey.endsWith('9876'), true);
    assert.equal(summary.maskedSecrets.secretAccessKey.includes('super-secret'), false);

    // Ensure raw file on disk does not contain plaintext secret
    const diskJson = fs.readFileSync(path.join(dir, 'state.json'), 'utf8');
    assert.equal(diskJson.includes('super-secret-r2-signing-key-9876'), false);

    // Decrypted server-side retrieval matches original secret
    const decrypted = store.getIntegrationDecrypted(summary.id);
    assert.equal(decrypted?.secrets.secretAccessKey, 'super-secret-r2-signing-key-9876');
    assert.equal(decrypted?.secrets.accessKeyId, 'AKIAEXAMPLEKEY123456');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('VaultStore supports integration enable/disable toggle, secret rotation, and health logs', () => {
  const { dir, store } = createTempVault();
  try {
    const created = store.upsertIntegration({
      category: 'ad_providers',
      providerId: 'adsterra',
      name: 'Adsterra Main',
      enabled: true,
      environment: 'live',
      publicConfig: { publisherId: 'pub_777', zoneId: 'zone_888' },
      secretUpdates: { webhookSecret: 'initial-secret-alpha-1234' },
      actorId: 'adm_1',
      actorEmail: 'owner@example.com',
    });

    const toggledOff = store.toggleIntegrationEnabled(created.id, false, 'adm_1', 'owner@example.com');
    assert.equal(toggledOff?.enabled, false);

    // Rotate secret via manual + auto-generated keys
    const rotated = store.rotateIntegrationSecrets({
      id: created.id,
      secretUpdates: { webhookSecret: 'rotated-secret-beta-5678' },
      autoGenerateKeys: ['apiKey'],
      actorId: 'adm_1',
      actorEmail: 'owner@example.com',
    });
    assert.equal(rotated.ok, true);
    assert.equal(rotated.integration?.maskedSecrets.webhookSecret.endsWith('5678'), true);
    assert.ok(rotated.integration?.maskedSecrets.apiKey);

    const decrypted = store.getIntegrationDecrypted(created.id);
    assert.equal(decrypted?.secrets.webhookSecret, 'rotated-secret-beta-5678');
    assert.ok(decrypted?.secrets.apiKey.startsWith('lk_'));

    // Disk must never contain plaintext rotated secrets
    const diskJson = fs.readFileSync(path.join(dir, 'state.json'), 'utf8');
    assert.equal(diskJson.includes('rotated-secret-beta-5678'), false);
    assert.equal(diskJson.includes(decrypted!.secrets.apiKey), false);

    // Health logs record connection test latency and status
    store.recordIntegrationTestResult(created.id, true, 'HTTP 200 OK', 42);
    const logs = store.listIntegrationHealthLogs(10);
    assert.equal(logs.length, 1);
    assert.equal(logs[0].integrationId, created.id);
    assert.equal(logs[0].ok, true);
    assert.equal(logs[0].latencyMs, 42);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('VaultStore manages 6-role RBAC staff accounts and ad CPM country settings', () => {
  const { dir, store } = createTempVault();
  try {
    const setup = store.completeOneTimeAdminSetup({
      name: 'Root Owner',
      email: 'root@example.com',
      password: 'RootPassword123',
      confirmPassword: 'RootPassword123',
      expectedSetupToken: '',
    });
    assert.equal(setup.ok, true);

    const staff = store.createStaffAdminAccount({
      name: 'Auditor Viewer',
      username: 'auditor1',
      email: 'viewer@example.com',
      password: 'ViewerPassword123',
      role: 'viewer',
      actorId: setup.admin!.id,
      actorEmail: setup.admin!.email,
    });
    assert.equal(staff.ok, true);
    assert.equal(staff.admin?.role, 'viewer');

    const login = store.authenticateAdmin({
      username: 'auditor1',
      email: 'viewer@example.com',
      password: 'ViewerPassword123',
      ip: '127.0.0.1',
      userAgent: 'TestSuite',
    });
    assert.equal(login.ok, true);
    assert.equal(login.admin?.role, 'viewer');

    // Prevent self-deactivation
    const selfDisable = store.updateStaffAdmin({
      targetAdminId: setup.admin!.id,
      active: false,
      actorId: setup.admin!.id,
      actorEmail: setup.admin!.email,
    });
    assert.equal(selfDisable.ok, false);

    // Deactivating staff revokes their active session immediately
    const deactivate = store.updateStaffAdmin({
      targetAdminId: staff.admin!.id,
      active: false,
      actorId: setup.admin!.id,
      actorEmail: setup.admin!.email,
    });
    assert.equal(deactivate.ok, true);
    assert.equal(store.verifyAdminSessionToken(login.sessionToken!), null);

    // Ad settings update persists country-wise CPM
    const updatedAds = store.updateAdSettings(
      { globalCpmPaise: 45000, countryRatesPaise: { IN: 32000, US: 90000 } },
      setup.admin!.id,
      setup.admin!.email
    );
    assert.equal(updatedAds.globalCpmPaise, 45000);
    assert.equal(updatedAds.countryRatesPaise.IN, 32000);
    assert.equal(updatedAds.countryRatesPaise.US, 90000);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('VaultStore encrypts publisher Developer API keys, supports rotation/revocation, and stores API links', () => {
  const { dir, store } = createTempVault();
  try {
    const initial = store.getUserApiKey('user_123');
    assert.equal(initial.exists, false);

    const issued = store.generateOrRotateUserApiKey('user_123', 'pub@example.com');
    assert.ok(issued.token.startsWith('le_live_'));

    // Disk must never contain plaintext API token
    const diskJson = fs.readFileSync(path.join(dir, 'state.json'), 'utf8');
    assert.equal(diskJson.includes(issued.token), false);

    const verified = store.verifyUserApiKey(issued.token);
    assert.equal(verified?.ownerId, 'user_123');

    const loaded = store.getUserApiKey('user_123');
    assert.equal(loaded.exists, true);
    assert.equal(loaded.token, issued.token);

    // Save programmatic short link
    store.saveApiShortLink({
      shortCode: 'dev99',
      ownerId: 'user_123',
      destinationUrl: 'https://example.org/docs',
      title: 'Developer API Link',
      status: 'active',
      source: 'developer_api',
      createdAt: new Date().toISOString(),
    });
    assert.equal(store.getApiShortLinkByCode('dev99')?.destinationUrl, 'https://example.org/docs');
    assert.equal(store.listApiShortLinks('user_123').length, 1);

    // Rotation invalidates previous token
    const rotated = store.generateOrRotateUserApiKey('user_123', 'pub@example.com');
    assert.notEqual(rotated.token, issued.token);
    assert.equal(store.verifyUserApiKey(issued.token), null);
    assert.equal(store.verifyUserApiKey(rotated.token)?.ownerId, 'user_123');

    // Revocation invalidates current token
    assert.equal(store.revokeUserApiKey('user_123', 'pub@example.com'), true);
    assert.equal(store.verifyUserApiKey(rotated.token), null);
    assert.equal(store.getUserApiKey('user_123').exists, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('VaultStore requires matching 3-field admin credentials (username, email, password) and blocks mismatched usernames', () => {
  const { dir, store } = createTempVault();
  try {
    const setup = store.completeOneTimeAdminSetup({
      name: 'Owner',
      username: 'ownerops',
      email: 'owner@linkearn.in',
      password: 'AdminSecretPassword1',
      confirmPassword: 'AdminSecretPassword1',
      expectedSetupToken: '',
    });
    assert.equal(setup.ok, true);

    // Wrong username fails even with correct email + password
    const wrongUsername = store.authenticateAdmin({
      username: 'wronguser',
      email: 'owner@linkearn.in',
      password: 'AdminSecretPassword1',
      ip: '10.1.2.3',
      userAgent: 'IsolatedAdminTest',
    });
    assert.equal(wrongUsername.ok, false);
    assert.equal(wrongUsername.statusCode, 401);

    // Wrong password logs failed attempt
    const wrongAdmin = store.authenticateAdmin({
      username: 'ownerops',
      email: 'owner@linkearn.in',
      password: 'WrongAdminPassword',
      ip: '10.1.2.3',
      userAgent: 'IsolatedAdminTest',
    });
    assert.equal(wrongAdmin.ok, false);
    assert.equal(store.listLoginAttempts().length, 2);

    // Matching 3-field Admin credentials succeed
    const okAdmin = store.authenticateAdmin({
      username: 'ownerops',
      email: 'owner@linkearn.in',
      password: 'AdminSecretPassword1',
      ip: '10.1.2.3',
      userAgent: 'IsolatedAdminTest',
    });
    assert.equal(okAdmin.ok, true);
    assert.equal(okAdmin.admin?.email, 'owner@linkearn.in');
    assert.equal(okAdmin.admin?.username, 'ownerops');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('VaultStore changeAdminPassword validates current password, enforces strength, and supports immediate re-login', () => {
  const { dir, store } = createTempVault();
  try {
    const setup = store.completeOneTimeAdminSetup({
      name: 'Owner',
      username: 'adminmain',
      email: 'admin@linkearn.in',
      password: 'InitialAdminPass99',
      confirmPassword: 'InitialAdminPass99',
      expectedSetupToken: '',
    });
    assert.equal(setup.ok, true);
    const adminId = setup.admin!.id;

    // Reject wrong current password
    const badCurrent = store.changeAdminPassword({
      adminId,
      currentPassword: 'NotCurrentPassword1',
      newPassword: 'UpdatedAdminPass88',
    });
    assert.equal(badCurrent.ok, false);

    // Reject weak new password
    const weakNew = store.changeAdminPassword({
      adminId,
      currentPassword: 'InitialAdminPass99',
      newPassword: 'short',
    });
    assert.equal(weakNew.ok, false);

    // Rotate successfully
    const rotated = store.changeAdminPassword({
      adminId,
      currentPassword: 'InitialAdminPass99',
      newPassword: 'UpdatedAdminPass88',
    });
    assert.equal(rotated.ok, true);

    // Old password rejected, new password accepted
    const oldLogin = store.authenticateAdmin({
      username: 'adminmain',
      email: 'admin@linkearn.in',
      password: 'InitialAdminPass99',
      ip: '127.0.0.1',
      userAgent: 'TestSuite',
    });
    assert.equal(oldLogin.ok, false);

    const newLogin = store.authenticateAdmin({
      username: 'adminmain',
      email: 'admin@linkearn.in',
      password: 'UpdatedAdminPass88',
      ip: '127.0.0.1',
      userAgent: 'TestSuite',
    });
    assert.equal(newLogin.ok, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('VaultStore supports Quick Link (/st) API token authentication and link persistence', () => {
  const { dir, store } = createTempVault();
  try {
    const issued = store.generateOrRotateUserApiKey('pub_quick_1', 'quick@linkearn.in');
    const auth = store.verifyUserApiKey(issued.token);
    assert.equal(auth?.ownerId, 'pub_quick_1');

    store.saveApiShortLink({
      shortCode: 'st901',
      ownerId: auth!.ownerId,
      destinationUrl: 'https://releases.example.com/archive.zip',
      title: 'Quick Link Redirect',
      status: 'active',
      source: 'developer_api',
      createdAt: new Date().toISOString(),
    });

    const saved = store.getApiShortLinkByCode('st901');
    assert.ok(saved);
    assert.equal(saved.source, 'developer_api');
    assert.equal(saved.destinationUrl, 'https://releases.example.com/archive.zip');

    // Update & delete apiShortLink
    const updated = store.updateApiShortLink('st901', { status: 'paused', title: 'Paused Archive' });
    assert.equal(updated?.status, 'paused');
    assert.equal(updated?.title, 'Paused Archive');
    assert.equal(store.deleteApiShortLink('st901'), true);
    assert.equal(store.getApiShortLinkByCode('st901'), undefined);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('VaultStore preconfigured admin bootstrap locks setup, accepts 8-char symbol passwords, and preserves rotated passwords', () => {
  const { dir, store } = createTempVault();
  try {
    assert.equal(validateStrongPassword('ValidSym@').valid, true);
    assert.equal(validateStrongPassword('weak').valid, false);

    const samplePass = 'SampleAdm@';
    const bootstrapped = store.ensurePreconfiguredAdmin({
      name: 'Owner',
      username: 'ownerboot',
      email: 'owner-boot@example.com',
      passwordHash: hashAdminPassword(samplePass),
    });
    assert.equal(bootstrapped?.email, 'owner-boot@example.com');
    assert.equal(store.getSetupStatus().hasAdmin, true);
    assert.equal(store.getSetupStatus().setupLocked, true);

    const login = store.authenticateAdmin({
      username: 'ownerboot',
      email: 'owner-boot@example.com',
      password: samplePass,
      ip: '127.0.0.1',
      userAgent: 'BootstrapTest',
    });
    assert.equal(login.ok, true);
    assert.equal(login.admin?.role, 'super_admin');

    // Rotate password and ensure subsequent non-forced ensurePreconfiguredAdmin does NOT overwrite
    const rotated = store.changeAdminPassword({
      adminId: bootstrapped!.id,
      currentPassword: samplePass,
      newPassword: 'RotatedNew@1',
    });
    assert.equal(rotated.ok, true);

    store.ensurePreconfiguredAdmin({
      name: 'Owner',
      username: 'ownerboot',
      email: 'owner-boot@example.com',
      passwordHash: hashAdminPassword(samplePass),
    });

    const newLogin = store.authenticateAdmin({
      username: 'ownerboot',
      email: 'owner-boot@example.com',
      password: 'RotatedNew@1',
      ip: '127.0.0.1',
      userAgent: 'BootstrapTest',
    });
    assert.equal(newLogin.ok, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('VaultStore separates short-link deletion from file deletion and isolates user dashboard stats', () => {
  const { dir, store } = createTempVault();
  try {
    const now = new Date().toISOString();
    store.saveUploadedFileRecord({
      fileId: 'fil_a1',
      shortCode: 'docA1',
      ownerId: 'user_a',
      ownerEmail: 'a@example.com',
      originalName: 'userA-doc.pdf',
      sanitizedName: 'userA-doc.pdf',
      extension: '.pdf',
      category: 'documents',
      mimeType: 'application/pdf',
      sizeBytes: 2048,
      sha256: 'abc',
      storageProvider: 'local_private',
      storageKey: 'files/docA1.pdf',
      scanStatus: 'clean',
      scanDetails: 'OK',
      status: 'active',
      hasPassword: false,
      downloadCount: 3,
      eligibleDownloads: 3,
      blockedDownloads: 0,
      shareCount: 0,
      shortLinkDeleted: false,
      earningsPaise: 90,
      createdAt: now,
      updatedAt: now,
    });
    store.saveApiShortLink({
      shortCode: 'docA1',
      ownerId: 'user_a',
      destinationUrl: '/download/docA1',
      title: 'userA-doc.pdf',
      targetType: 'file',
      fileId: 'fil_a1',
      fileName: 'userA-doc.pdf',
      fileSizeBytes: 2048,
      status: 'active',
      source: 'file_upload',
      totalClicks: 5,
      eligibleClicks: 4,
      invalidClicks: 1,
      shareCount: 0,
      downloadCount: 3,
      createdAt: now,
    });
    store.saveApiShortLink({
      shortCode: 'urlB1',
      ownerId: 'user_b',
      destinationUrl: 'https://example.org',
      title: 'User B URL',
      targetType: 'url',
      status: 'active',
      source: 'dashboard',
      totalClicks: 12,
      createdAt: now,
    });

    // Share action increments both link and file
    const shareRes = store.incrementShareCount('docA1', 'user_a');
    assert.equal(shareRes.ok, true);
    assert.equal(shareRes.shareCount, 1);

    // Cross-user share attempt must fail
    const crossShare = store.incrementShareCount('docA1', 'user_b');
    assert.equal(crossShare.ok, false);

    // Dashboard stats strictly isolated per owner
    const statsA = store.getUserDashboardStats('user_a');
    assert.equal(statsA.totalUploadedFiles, 1);
    assert.equal(statsA.totalShortLinks, 1);
    assert.equal(statsA.totalShareActions, 1);
    assert.equal(statsA.totalClicks, 5);
    assert.equal(statsA.totalDownloads, 3);
    assert.equal(statsA.storageUsedBytes, 2048);

    const statsB = store.getUserDashboardStats('user_b');
    assert.equal(statsB.totalUploadedFiles, 0);
    assert.equal(statsB.totalShortLinks, 1);
    assert.equal(statsB.totalClicks, 12);

    // Deleting ONLY the short link preserves the uploaded file
    assert.equal(store.deleteApiShortLink('docA1'), true);
    assert.equal(store.getApiShortLinkByCode('docA1'), undefined);
    const preservedFile = store.getUploadedFileByCode('docA1');
    assert.ok(preservedFile);
    assert.equal(preservedFile.shortLinkDeleted, true);
    assert.equal(store.getUserDashboardStats('user_a').totalUploadedFiles, 1);
    assert.equal(store.getUserDashboardStats('user_a').totalShortLinks, 0);

    // Deleting the uploaded file deletes the file record
    assert.ok(store.deleteUploadedFileRecord('docA1'));
    assert.equal(store.getUploadedFileByCode('docA1'), undefined);
    assert.equal(store.getUserDashboardStats('user_a').totalUploadedFiles, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('VaultStore recordFileDownloadCredit credits ₹0.20 (20 paise) on download and enforces cooldown replay protection', async () => {
  const { dir, store } = createTempVault();
  try {
    const reg = await store.registerUser({
      fullName: 'Creator One',
      username: 'creatorone',
      email: 'creator@example.com',
      mobileNumber: '9876543210',
      password: 'CreatorPassword123',
      confirmPassword: 'CreatorPassword123',
      ip: '203.0.113.1',
      userAgent: 'Mozilla/5.0 Test',
    });
    assert.equal(reg.ok, true);
    const creatorId = reg.user!.id;

    // Default global CPM is ₹200 / 1,000 => 20 paise per completion
    assert.equal(store.getAdSettings().globalCpmPaise, 20000);
    assert.equal(store.getUserWallet(creatorId).availableBalancePaise, 0);

    const now = new Date().toISOString();
    store.saveUploadedFileRecord({
      fileId: 'fil_reward_1',
      shortCode: 'dl20p',
      ownerId: creatorId,
      ownerEmail: 'creator@example.com',
      originalName: 'sample-pack.zip',
      sanitizedName: 'sample-pack.zip',
      extension: '.zip',
      category: 'archives',
      mimeType: 'application/zip',
      sizeBytes: 4096,
      sha256: 'hash20p',
      storageProvider: 'local_private',
      storageKey: 'files/dl20p.zip',
      scanStatus: 'clean',
      scanDetails: 'OK',
      status: 'active',
      hasPassword: false,
      downloadCount: 0,
      eligibleDownloads: 0,
      blockedDownloads: 0,
      shareCount: 0,
      shortLinkDeleted: false,
      earningsPaise: 0,
      createdAt: now,
      updatedAt: now,
    });

    // Credit works cleanly even if apiShortLinks record is absent or separate
    const first = store.recordFileDownloadCredit({
      shortCode: 'dl20p',
      fileId: 'fil_reward_1',
      ownerId: creatorId,
      status: 'valid',
      reason: 'Verified download unlocked',
      device: 'Desktop',
      browser: 'Chrome',
      country: 'IN',
      ip: '203.0.113.10',
    });
    assert.equal(first.recordedStatus, 'valid');
    assert.equal(first.earnedPaise, 20);

    const walletAfterFirst = store.getUserWallet(creatorId);
    assert.equal(walletAfterFirst.availableBalancePaise, 20);
    assert.equal(walletAfterFirst.totalEarningsPaise, 20);
    assert.equal(walletAfterFirst.todayEarningsPaise, 20);

    const txs = store.listWalletTransactions(creatorId, 10);
    assert.equal(txs.length, 1);
    assert.equal(txs[0].type, 'file_earning');
    assert.equal(txs[0].direction, 'credit');
    assert.equal(txs[0].amountPaise, 20);
    assert.equal(txs[0].status, 'completed');

    const updatedFile = store.getUploadedFileByCode('dl20p');
    assert.equal(updatedFile?.downloadCount, 1);
    assert.equal(updatedFile?.eligibleDownloads, 1);
    assert.equal(updatedFile?.blockedDownloads, 0);
    assert.equal(updatedFile?.earningsPaise, 20);

    // Rapid repeat from same IP + shortCode within cooldown does not double-credit
    const repeat = store.recordFileDownloadCredit({
      shortCode: 'dl20p',
      fileId: 'fil_reward_1',
      ownerId: creatorId,
      status: 'valid',
      reason: 'Verified download unlocked',
      device: 'Desktop',
      browser: 'Chrome',
      country: 'IN',
      ip: '203.0.113.10',
    });
    assert.equal(repeat.recordedStatus, 'duplicate');
    assert.equal(repeat.earnedPaise, 0);
    assert.equal(store.getUserWallet(creatorId).availableBalancePaise, 20);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});




