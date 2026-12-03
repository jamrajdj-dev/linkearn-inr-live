import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  formatCurrency,
  formatINR,
  getCurrencyMeta,
  setActiveSiteCurrency,
} from '../lib/core/economics';
import { validateWithdrawalBounds } from '../lib/core/accountValidators';
import { VaultStore } from './vaultStore';

function createTempVault(): { store: VaultStore; cleanup: () => void } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'linkearn-new-features-'));
  const store = new VaultStore(dir);
  return {
    store,
    cleanup: () => {
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

test('Currency formatting and withdrawal bounds enforce INR (₹) strictly with no USD system', () => {
  assert.equal(formatCurrency(5000, 'USD'), '₹50.00');
  assert.equal(formatCurrency(5000, 'INR'), '₹50.00');

  setActiveSiteCurrency('USD');
  assert.equal(getCurrencyMeta().code, 'INR');
  assert.equal(getCurrencyMeta().symbol, '₹');
  assert.equal(formatINR(1250), '₹12.50');

  const inrLow = validateWithdrawalBounds({
    amountPaise: 5000,
    availableBalancePaise: 25000,
    minWithdrawalPaise: 10000,
    maxWithdrawalPaise: 500000,
  });
  assert.equal(inrLow.valid, false);
  assert.match(inrLow.reason || '', /₹100\.00/);
});

test('VaultStore rates update forces INR currency even if USD is requested', () => {
  const { store, cleanup } = createTempVault();
  try {
    const adminSetup = store.completeOneTimeAdminSetup({
      name: 'Currency Admin',
      username: 'curradmin',
      email: 'curradmin@example.com',
      password: 'Password123',
      confirmPassword: 'Password123',
    });
    assert.equal(adminSetup.ok, true);
    const admin = adminSetup.admin!;

    const reg = store.registerUser({
      fullName: 'INR Publisher',
      username: 'inrpub',
      email: 'inrpub@example.com',
      mobileNumber: '9876543219',
      password: 'Password123',
      confirmPassword: 'Password123',
      ip: '127.0.0.1',
      userAgent: 'TestSuite',
    });
    assert.equal(reg.ok, true);

    const updated = store.updateCurrencyAndRatesSettings(
      {
        currency: 'USD' as unknown as 'INR',
        clickRatePaise: 35,
        globalCpmPaise: 30000,
        countryRatesPaise: { IN: 25000, US: 75000, GB: 60000, BD: 20000, GLOBAL: 30000 },
        referralCommissionPct: 15,
        referralEnabled: true,
        minWithdrawalPaise: 10000,
        maxWithdrawalPaise: 500000,
        dailyWithdrawalLimitPaise: 500000,
        dailyEarningHighlight: 'Up to ₹3,000/day',
      },
      admin.id,
      admin.email
    );

    assert.equal(updated.ok, true);
    assert.equal(updated.website?.currency, 'INR');
    assert.equal(updated.website?.clickRatePaise, 35);
    assert.equal(updated.website?.referralCommissionPct, 15);
    assert.equal(updated.website?.minWithdrawalPaise, 10000);
    assert.equal(updated.website?.maxWithdrawalPaise, 500000);
    assert.equal(updated.website?.dailyWithdrawalLimitPaise, 500000);

    const walletSummary = store.getUserWallet(reg.user!.id);
    assert.equal(walletSummary.currency, 'INR');
  } finally {
    cleanup();
  }
});

test('No-code Google OAuth config encrypts secret, toggles public mode, and signs in publisher vs admin', () => {
  const { store, cleanup } = createTempVault();
  try {
    const adminSetup = store.completeOneTimeAdminSetup({
      name: 'OAuth Admin',
      username: 'oauthadmin',
      email: 'oauthadmin@example.com',
      password: 'Password123',
      confirmPassword: 'Password123',
    });
    assert.equal(adminSetup.ok, true);
    const admin = adminSetup.admin!;

    // Default state falls back cleanly
    const initialPub = store.getPublicGoogleAuthConfig();
    assert.equal(initialPub.mode, 'firebase_fallback');
    assert.equal(initialPub.enabled, true);

    // Save custom Client ID + Client Secret + Custom Redirect URI
    const saved = store.updateGoogleAuthSettings(
      {
        clientId: '123456-test.apps.googleusercontent.com',
        clientSecret: 'GOCSPX-super-secret-value-9988',
        redirectUri: 'https://linkearn-inr-live.onrender.com/api/auth/google/callback',
        enabled: true,
      },
      admin.id,
      admin.email
    );
    assert.equal(saved.ok, true);
    assert.equal(saved.view?.hasClientSecret, true);
    assert.equal(
      saved.view?.redirectUri,
      'https://linkearn-inr-live.onrender.com/api/auth/google/callback'
    );
    assert.notEqual(saved.view?.maskedClientSecret, 'GOCSPX-super-secret-value-9988');

    const activePub = store.getPublicGoogleAuthConfig();
    assert.equal(activePub.mode, 'oauth_active');
    const creds = store.getGoogleAuthCredentials();
    assert.equal(creds?.clientId, '123456-test.apps.googleusercontent.com');
    assert.equal(creds?.clientSecret, 'GOCSPX-super-secret-value-9988');
    assert.equal(
      creds?.redirectUri,
      'https://linkearn-inr-live.onrender.com/api/auth/google/callback'
    );

    // Reject invalid redirect URIs
    const badUri = store.updateGoogleAuthSettings(
      {
        clientId: '123456-test.apps.googleusercontent.com',
        redirectUri: 'javascript:alert(1)',
        enabled: true,
      },
      admin.id,
      admin.email
    );
    assert.equal(badUri.ok, false);
    assert.ok(badUri.error);

    // Updating only enabled toggle (without redirectUri) preserves encrypted secret AND custom redirectUri
    const toggledOff = store.updateGoogleAuthSettings(
      { clientId: '123456-test.apps.googleusercontent.com', enabled: false },
      admin.id,
      admin.email
    );
    assert.equal(toggledOff.view?.hasClientSecret, true);
    assert.equal(
      toggledOff.view?.redirectUri,
      'https://linkearn-inr-live.onrender.com/api/auth/google/callback'
    );
    assert.equal(store.getPublicGoogleAuthConfig().mode, 'disabled');
    assert.equal(store.getPublicGoogleAuthConfig().enabled, false);

    // Clearing redirectUri to empty string reverts cleanly to automatic default fallback
    const resetUri = store.updateGoogleAuthSettings(
      {
        clientId: '123456-test.apps.googleusercontent.com',
        redirectUri: '',
        enabled: true,
      },
      admin.id,
      admin.email
    );
    assert.equal(resetUri.ok, true);
    assert.equal(resetUri.view?.redirectUri, '');
    assert.equal(store.getGoogleAuthCredentials()?.redirectUri, '');

    // Re-save custom redirectUri and verify persistence across VaultStore reload
    const resaved = store.updateGoogleAuthSettings(
      {
        clientId: '123456-test.apps.googleusercontent.com',
        redirectUri: 'https://custom-auth.linkearn.in/api/auth/google/callback',
        enabled: true,
      },
      admin.id,
      admin.email
    );
    assert.equal(resaved.ok, true);

    const reloadedStore = new VaultStore(store.vaultDir);
    assert.equal(
      reloadedStore.getGoogleAuthAdminView().redirectUri,
      'https://custom-auth.linkearn.in/api/auth/google/callback'
    );
    assert.equal(
      reloadedStore.getGoogleAuthCredentials()?.redirectUri,
      'https://custom-auth.linkearn.in/api/auth/google/callback'
    );

    // OAuth sign-in creates a publisher account and detects authorized Google admin emails
    const userAuth = store.authenticateOrSyncGoogleOAuthUser({
      email: 'oauthuser@gmail.com',
      fullName: 'OAuth User',
      googleSub: 'google-sub-123',
      emailVerified: true,
      ip: '127.0.0.1',
      userAgent: 'TestSuite',
    });
    assert.equal(userAuth.ok, true);
    assert.equal(userAuth.isAdmin, false);
    assert.equal(userAuth.user?.email, 'oauthuser@gmail.com');

    const adminAuth = store.authenticateOrSyncGoogleOAuthUser({
      email: 'avijit86259779@gmail.com',
      fullName: 'Primary Super Admin',
      googleSub: 'google-sub-admin',
      emailVerified: true,
      ip: '127.0.0.1',
      userAgent: 'TestSuite',
    });
    assert.equal(adminAuth.ok, true);
    assert.equal(adminAuth.isAdmin, true);
    assert.ok(adminAuth.adminSessionToken);

    // Once configured by Admin, env seeding must NOT overwrite admin changes
    const reseedBlocked = store.seedGoogleAuthIfUnconfigured(
      'other-client.apps.googleusercontent.com',
      'GOCSPX-other-secret-value',
      'https://env-override.example.com/api/auth/google/callback'
    );
    assert.equal(reseedBlocked, false);
    assert.equal(store.getGoogleAuthCredentials()?.clientId, '123456-test.apps.googleusercontent.com');
  } finally {
    cleanup();
  }
});

test('Withdrawal Approved, Paid (optional UTR), and Rejected create persistent user notifications and one-time celebration', () => {
  const { store, cleanup } = createTempVault();
  try {
    const adminSetup = store.completeOneTimeAdminSetup({
      name: 'Finance Admin',
      username: 'finadmin',
      email: 'finadmin@example.com',
      password: 'Password123',
      confirmPassword: 'Password123',
    });
    assert.equal(adminSetup.ok, true);
    const admin = adminSetup.admin!;

    const reg = store.registerUser({
      fullName: 'Payout User',
      username: 'payoutuser',
      email: 'payoutuser@example.com',
      mobileNumber: '9876543211',
      password: 'Password123',
      confirmPassword: 'Password123',
      ip: '127.0.0.1',
      userAgent: 'TestSuite',
    });
    assert.equal(reg.ok, true);
    const user = reg.user!;

    // Credit wallet ₹1,000
    store.adminAdjustUserWallet({
      userId: user.id,
      action: 'credit',
      amountPaise: 100000,
      note: 'Test earnings credit',
      actorId: admin.id,
      actorEmail: admin.email,
    });

    const upi = store.addUpiAccount({
      userId: user.id,
      upiId: 'payout@okicici',
      accountHolderName: 'Payout User',
      provider: 'Google Pay',
      isDefault: true,
    });
    assert.equal(upi.ok, true);

    store.updateCurrencyAndRatesSettings(
      { minWithdrawalPaise: 10000, maxWithdrawalPaise: 500000 },
      admin.id,
      admin.email
    );

    const w1 = store.submitWithdrawalRequest({
      userId: user.id,
      method: 'upi',
      amountPaise: 20000,
      accountId: upi.account!.upiAccountId,
    });
    const w2 = store.submitWithdrawalRequest({
      userId: user.id,
      method: 'upi',
      amountPaise: 25000,
      accountId: upi.account!.upiAccountId,
    });
    const w3 = store.submitWithdrawalRequest({
      userId: user.id,
      method: 'upi',
      amountPaise: 15000,
      accountId: upi.account!.upiAccountId,
    });
    assert.equal(w1.ok && w2.ok && w3.ok, true);

    // 1) Approve w1 -> creates notification with celebrationPending
    const appRes = store.adminUpdateWithdrawalStatus({
      withdrawalId: w1.withdrawal!.withdrawalId,
      status: 'approved',
      actorId: admin.id,
      actorEmail: admin.email,
    });
    assert.equal(appRes.ok, true);

    let feed = store.listUserNotifications(user.id);
    assert.equal(feed.unreadCount, 1);
    assert.equal(feed.pendingCelebration?.payoutStatus, 'approved');

    // 2) Confirm w1 Paid WITHOUT UTR (optional UTR) -> supersedes pending celebration on w1
    const paidNoUtr = store.adminConfirmWithdrawalPaid({
      withdrawalId: w1.withdrawal!.withdrawalId,
      utrReference: '',
      payoutDate: '2026-11-28',
      notes: 'Manual settlement without UTR',
      actorId: admin.id,
      actorEmail: admin.email,
    });
    assert.equal(paidNoUtr.ok, true);

    feed = store.listUserNotifications(user.id);
    assert.equal(feed.notifications.length, 2);
    assert.equal(feed.pendingCelebration?.payoutStatus, 'paid');
    assert.equal(feed.pendingCelebration?.utrReference, undefined);

    // Acknowledge celebration -> must not repeat on subsequent fetches
    const ack = store.markUserNotificationCelebrated(
      user.id,
      feed.pendingCelebration!.notificationId
    );
    assert.equal(ack, true);
    feed = store.listUserNotifications(user.id);
    assert.equal(feed.pendingCelebration, null);

    // 3) Confirm w2 Paid WITH UTR -> includes UTR and triggers celebration
    const paidWithUtr = store.adminConfirmWithdrawalPaid({
      withdrawalId: w2.withdrawal!.withdrawalId,
      utrReference: 'UTR9988776655',
      payoutDate: '2026-11-28',
      notes: 'IMPS transfer',
      actorId: admin.id,
      actorEmail: admin.email,
    });
    assert.equal(paidWithUtr.ok, true);
    feed = store.listUserNotifications(user.id);
    assert.equal(feed.pendingCelebration?.utrReference, 'UTR9988776655');

    // 4) Reject w3 -> creates unread rejected notification with no celebration
    const rejRes = store.adminUpdateWithdrawalStatus({
      withdrawalId: w3.withdrawal!.withdrawalId,
      status: 'rejected',
      rejectionReason: 'Name mismatch on account',
      actorId: admin.id,
      actorEmail: admin.email,
    });
    assert.equal(rejRes.ok, true);
    feed = store.listUserNotifications(user.id);
    assert.equal(feed.notifications[0].payoutStatus, 'rejected');
    assert.equal(feed.notifications[0].celebrationPending, false);
    assert.match(feed.notifications[0].message, /Name mismatch/);

    // Mark all read clears unread count
    const marked = store.markAllUserNotificationsRead(user.id);
    assert.ok(marked > 0);
    assert.equal(store.listUserNotifications(user.id).unreadCount, 0);
  } finally {
    cleanup();
  }
});

test('Default Maximum Withdrawal Limit blocks > ₹5,000.00 per request and updates dynamically from Admin Panel settings', () => {
  const { store, cleanup } = createTempVault();
  try {
    const adminSetup = store.completeOneTimeAdminSetup({
      name: 'Limit Admin',
      username: 'limitadmin',
      email: 'limitadmin@example.com',
      password: 'Password123',
      confirmPassword: 'Password123',
    });
    assert.equal(adminSetup.ok, true);
    const admin = adminSetup.admin!;

    const defaults = store.getWebsiteSettings();
    assert.equal(defaults.currency, 'INR');
    assert.equal(defaults.minWithdrawalPaise, 10000);
    assert.equal(defaults.maxWithdrawalPaise, 500000);
    assert.equal(defaults.dailyWithdrawalLimitPaise, 500000);

    const reg = store.registerUser({
      fullName: 'Cap User',
      username: 'capuser',
      email: 'capuser@example.com',
      mobileNumber: '9876543222',
      password: 'Password123',
      confirmPassword: 'Password123',
      ip: '127.0.0.1',
      userAgent: 'TestSuite',
    });
    assert.equal(reg.ok, true);
    const user = reg.user!;

    store.adminAdjustUserWallet({
      userId: user.id,
      action: 'credit',
      amountPaise: 2000000, // ₹20,000
      note: 'Credit ₹20,000.00',
      actorId: admin.id,
      actorEmail: admin.email,
    });

    const upi = store.addUpiAccount({
      userId: user.id,
      upiId: 'capuser@okicici',
      accountHolderName: 'Cap User',
      provider: 'Google Pay',
      isDefault: true,
    });
    assert.equal(upi.ok, true);

    const blocked = store.submitWithdrawalRequest({
      userId: user.id,
      method: 'upi',
      amountPaise: 500100, // ₹5,001
      accountId: upi.account!.upiAccountId,
    });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.statusCode, 400);
    assert.equal(blocked.error, 'Maximum withdrawal limit is ₹5,000.00 per request.');

    const allowed = store.submitWithdrawalRequest({
      userId: user.id,
      method: 'upi',
      amountPaise: 100000, // ₹1,000
      accountId: upi.account!.upiAccountId,
    });
    assert.equal(allowed.ok, true);

    const raised = store.updateCurrencyAndRatesSettings(
      { minWithdrawalPaise: 10000, maxWithdrawalPaise: 800000, dailyWithdrawalLimitPaise: 1000000 },
      admin.id,
      admin.email
    );
    assert.equal(raised.ok, true);
    assert.equal(raised.website?.maxWithdrawalPaise, 800000);

    const allowedAfterRaise = store.submitWithdrawalRequest({
      userId: user.id,
      method: 'upi',
      amountPaise: 600000,
      accountId: upi.account!.upiAccountId,
    });
    assert.equal(allowedAfterRaise.ok, true);
  } finally {
    cleanup();
  }
});

test('Daily Withdrawal Limit defaults to ₹5,000.00, allows multiple requests up to ₹5,000, excludes rejected, and blocks overflow', () => {
  const { store, cleanup } = createTempVault();
  try {
    const adminSetup = store.completeOneTimeAdminSetup({
      name: 'Daily Limit Admin',
      username: 'dailyadmin',
      email: 'dailyadmin@example.com',
      password: 'Password123',
      confirmPassword: 'Password123',
    });
    assert.equal(adminSetup.ok, true);
    const admin = adminSetup.admin!;

    assert.equal(store.getWebsiteSettings().dailyWithdrawalLimitPaise, 500000);
    assert.equal(store.getWebsiteSettings().maxWithdrawalPaise, 500000);
    assert.equal(store.getWebsiteSettings().minWithdrawalPaise, 10000);

    const reg = store.registerUser({
      fullName: 'Daily Tester',
      username: 'dailytester',
      email: 'dailytester@example.com',
      mobileNumber: '9876543233',
      password: 'Password123',
      confirmPassword: 'Password123',
      ip: '127.0.0.1',
      userAgent: 'TestSuite',
    });
    assert.equal(reg.ok, true);
    const user = reg.user!;

    store.adminAdjustUserWallet({
      userId: user.id,
      action: 'credit',
      amountPaise: 1500000, // ₹15,000
      note: 'Seed high balance',
      actorId: admin.id,
      actorEmail: admin.email,
    });

    const upi = store.addUpiAccount({
      userId: user.id,
      upiId: 'dailytester@okicici',
      accountHolderName: 'Daily Tester',
      provider: 'Google Pay',
      isDefault: true,
    });
    assert.equal(upi.ok, true);
    const accId = upi.account!.upiAccountId;

    // Request #1: ₹500 + Request #2: ₹1,000 -> succeeds, todayWithdrawn = ₹1,500
    const r1 = store.submitWithdrawalRequest({ userId: user.id, method: 'upi', amountPaise: 50000, accountId: accId });
    const r2 = store.submitWithdrawalRequest({ userId: user.id, method: 'upi', amountPaise: 100000, accountId: accId });
    assert.equal(r1.ok && r2.ok, true);
    assert.equal(store.getUserTodayWithdrawnPaise(user.id), 150000);

    // Request #3: ₹4,000 -> pushes total to ₹5,500 > ₹5,000 -> blocked
    const r3Blocked = store.submitWithdrawalRequest({ userId: user.id, method: 'upi', amountPaise: 400000, accountId: accId });
    assert.equal(r3Blocked.ok, false);
    assert.equal(r3Blocked.statusCode, 400);
    assert.match(r3Blocked.error || '', /Daily withdrawal limit is ₹5,000\.00 per day/i);
    assert.match(r3Blocked.error || '', /Remaining limit today: ₹3,500\.00/);

    // Request #4: ₹3,500 -> total reaches ₹5,000 -> succeeds
    const r4 = store.submitWithdrawalRequest({ userId: user.id, method: 'upi', amountPaise: 350000, accountId: accId });
    assert.equal(r4.ok, true);
    assert.equal(store.getUserTodayWithdrawnPaise(user.id), 500000);

    // Request #5: ₹100 -> blocked since ₹0.00 remains today
    const r5Blocked = store.submitWithdrawalRequest({ userId: user.id, method: 'upi', amountPaise: 10000, accountId: accId });
    assert.equal(r5Blocked.ok, false);
    assert.match(r5Blocked.error || '', /Remaining limit today: ₹0\.00/);

    // Reject r2 (₹1,000) -> rejected withdrawals no longer count toward daily total (₹1,000 freed!)
    const rej = store.adminUpdateWithdrawalStatus({
      withdrawalId: r2.withdrawal!.withdrawalId,
      status: 'rejected',
      rejectionReason: 'Release daily cap check',
      actorId: admin.id,
      actorEmail: admin.email,
    });
    assert.equal(rej.ok, true);
    assert.equal(store.getUserTodayWithdrawnPaise(user.id), 400000);

    const r6Allowed = store.submitWithdrawalRequest({ userId: user.id, method: 'upi', amountPaise: 100000, accountId: accId });
    assert.equal(r6Allowed.ok, true);
  } finally {
    cleanup();
  }
});

test('Brand logo and favicon assets persist inside VaultStore across restarts and respect env seed vs admin override', () => {
  const { store, cleanup } = createTempVault();
  try {
    const svgLogo = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 24"><rect width="20" height="20" rx="4" fill="#8a2be2"/></svg>',
      'utf8'
    );
    const svgFavicon = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="14" fill="#3977ff"/></svg>',
      'utf8'
    );
    const logoKey = 'brand_11111111-1111-4111-8111-111111111111.svg';
    const faviconKey = 'brand_22222222-2222-4222-8222-222222222222.svg';
    store.saveBrandAsset(logoKey, 'image/svg+xml', svgLogo);
    store.updateWebsiteSettings(
      { logoUrl: `/api/public/brand-asset/${logoKey}` },
      'adm_brand',
      'admin@linkearn.in'
    );
    store.saveBrandAsset(faviconKey, 'image/svg+xml', svgFavicon);
    store.updateWebsiteSettings(
      { faviconUrl: `/api/public/brand-asset/${faviconKey}` },
      'adm_brand',
      'admin@linkearn.in'
    );

    const reloaded = new VaultStore(store.vaultDir);
    assert.equal(reloaded.getWebsiteSettings().logoUrl, `/api/public/brand-asset/${logoKey}`);
    assert.equal(reloaded.getWebsiteSettings().faviconUrl, `/api/public/brand-asset/${faviconKey}`);
    const retrievedLogo = reloaded.getBrandAsset(logoKey);
    const retrievedFavicon = reloaded.getBrandAsset(faviconKey);
    assert.ok(retrievedLogo);
    assert.ok(retrievedFavicon);
    assert.equal(retrievedLogo?.mimeType, 'image/svg+xml');
    assert.equal(retrievedLogo?.buffer.toString('utf8'), svgLogo.toString('utf8'));
    assert.equal(retrievedFavicon?.buffer.toString('utf8'), svgFavicon.toString('utf8'));

    // Env seed must not clobber explicit admin overrides
    const blockedLogoSeed = reloaded.seedBrandLogoIfDefault('https://cdn.example.com/override.webp');
    const blockedFaviconSeed = reloaded.seedBrandFaviconIfDefault('https://cdn.example.com/override.ico');
    assert.equal(blockedLogoSeed, false);
    assert.equal(blockedFaviconSeed, false);
    assert.equal(reloaded.getWebsiteSettings().logoUrl, `/api/public/brand-asset/${logoKey}`);
    assert.equal(reloaded.getWebsiteSettings().faviconUrl, `/api/public/brand-asset/${faviconKey}`);

    // Resetting to empty allows env seed on fresh startup
    reloaded.updateWebsiteSettings({ logoUrl: '', faviconUrl: '' }, 'adm_brand', 'admin@linkearn.in');
    const appliedLogoSeed = reloaded.seedBrandLogoIfDefault('https://cdn.example.com/redeploy-logo.png');
    const appliedFaviconSeed = reloaded.seedBrandFaviconIfDefault('https://cdn.example.com/redeploy-icon.png');
    assert.equal(appliedLogoSeed, true);
    assert.equal(appliedFaviconSeed, true);
    assert.equal(reloaded.getWebsiteSettings().logoUrl, 'https://cdn.example.com/redeploy-logo.png');
    assert.equal(reloaded.getWebsiteSettings().faviconUrl, 'https://cdn.example.com/redeploy-icon.png');
  } finally {
    cleanup();
  }
});


