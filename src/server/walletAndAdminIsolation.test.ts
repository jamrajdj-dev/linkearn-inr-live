import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  DEFAULT_AUTHORIZED_GOOGLE_ADMIN_EMAIL,
  DEFAULT_BRAND_LOGO_URL,
  isValidBrandLogoUrl,
  VaultStore,
} from './vaultStore';
import { hashAdminPassword } from './cryptoVault';
import { hasAdminPermission, isSectionPermitted } from '../lib/core/rbac';
import { clearSessionCookie, setSessionCookie } from './routes/routeContext';
import {
  buildInMemoryAuthHeaders,
  clearInMemorySessionTokens,
  installInMemoryAuthFetchInterceptor,
  setInMemoryAdminToken,
  setInMemoryUserToken,
} from '../lib/sessionMemory';

function createTempVault(): { dir: string; store: VaultStore } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'linkearn-v5-test-'));
  return { dir, store: new VaultStore(dir) };
}

test('Normal User 6-field registration, Email/Username login, and reserved username isolation', () => {
  const { dir, store } = createTempVault();
  try {
    // Reject reserved admin username
    const reserved = store.registerUser({
      fullName: 'Fake Admin',
      username: 'superadmin',
      email: 'fake@example.com',
      mobileNumber: '+919876543210',
      password: 'UserPassword1',
      confirmPassword: 'UserPassword1',
      ip: '127.0.0.1',
      userAgent: 'TestSuite',
    });
    assert.equal(reserved.ok, false);
    assert.equal(reserved.statusCode, 400);

    // Valid 6-field registration
    const reg = store.registerUser({
      fullName: 'Aarav Sharma',
      username: 'aarav_pub',
      email: 'aarav@example.com',
      mobileNumber: '9876543210',
      password: 'UserPassword1',
      confirmPassword: 'UserPassword1',
      ip: '127.0.0.1',
      userAgent: 'TestSuite',
    });
    assert.equal(reg.ok, true);
    assert.equal(reg.user?.username, 'aarav_pub');
    assert.ok(reg.sessionToken);

    // Verify user token only verifies as user, NEVER as admin session
    assert.ok(store.verifyUserSessionToken(reg.sessionToken!));
    assert.equal(store.verifyAdminSessionToken(reg.sessionToken!), null);

    // Login using username OR email
    const loginByUsername = store.authenticateUser({
      identifier: 'aarav_pub',
      password: 'UserPassword1',
      rememberMe: true,
      ip: '127.0.0.1',
      userAgent: 'TestSuite',
    });
    assert.equal(loginByUsername.ok, true);

    const loginByEmail = store.authenticateUser({
      identifier: 'aarav@example.com',
      password: 'UserPassword1',
      rememberMe: false,
      ip: '127.0.0.1',
      userAgent: 'TestSuite',
    });
    assert.equal(loginByEmail.ok, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Multi-UPI, AES-256-GCM Bank encryption & audited reveal, and Atomic Withdrawal settle/refund flow', () => {
  const { dir, store } = createTempVault();
  try {
    const adminSetup = store.completeOneTimeAdminSetup({
      name: 'Super Admin',
      username: 'rootowner',
      email: 'root@linkearn.in',
      password: 'RootPassword99',
      confirmPassword: 'RootPassword99',
      expectedSetupToken: '',
    });
    assert.equal(adminSetup.ok, true);
    const admin = adminSetup.admin!;

    const reg = store.registerUser({
      fullName: 'Priya Nair',
      username: 'priya_creator',
      email: 'priya@example.com',
      mobileNumber: '9988776655',
      password: 'UserPassword1',
      confirmPassword: 'UserPassword1',
      ip: '127.0.0.1',
      userAgent: 'TestSuite',
    });
    const userId = reg.user!.id;

    // Add Multi-UPI (no PIN/OTP stored)
    const upi = store.addUpiAccount({
      userId,
      accountHolderName: 'Priya Nair',
      upiId: 'priya.nair@okicici',
      provider: 'Google Pay',
      isDefault: true,
    });
    assert.equal(upi.ok, true);

    // Add Encrypted Bank Account
    const rawAccount = '12345678901234';
    const bank = store.addBankAccount({
      userId,
      accountHolderName: 'Priya Nair',
      bankName: 'HDFC Bank',
      accountNumber: rawAccount,
      confirmAccountNumber: rawAccount,
      ifscCode: 'HDFC0001234',
      accountType: 'Savings',
      branchName: 'Kochi MG Road',
    });
    assert.equal(bank.ok, true);
    assert.equal(bank.account?.maskedAccountNumber, '••••••••••1234');

    // Disk state must NEVER contain plaintext bank account number
    const diskJson = fs.readFileSync(path.join(dir, 'state.json'), 'utf8');
    assert.equal(diskJson.includes(rawAccount), false);

    // Admin reveals full bank account number -> decrypts & writes audit log
    const revealed = store.adminRevealBankAccount({
      bankAccountId: bank.account!.bankAccountId,
      actorId: admin.id,
      actorEmail: admin.email,
    });
    assert.equal(revealed.ok, true);
    assert.equal(revealed.accountNumber, rawAccount);
    assert.equal(store.listAuditLogs()[0].action, 'bank_account_revealed');

    // Credit ₹600 via admin wallet adjustment
    const adjusted = store.adminAdjustUserWallet({
      userId,
      action: 'credit',
      amountPaise: 60000,
      note: 'Verified bonus balance',
      actorId: admin.id,
      actorEmail: admin.email,
    });
    assert.equal(adjusted.ok, true);
    assert.equal(adjusted.wallet?.availableBalancePaise, 60000);

    store.updateCurrencyAndRatesSettings(
      { minWithdrawalPaise: 10000, maxWithdrawalPaise: 500000 },
      admin.id,
      admin.email
    );

    // Submit withdrawal #1 (₹250 via UPI) -> atomically locks available -> pending
    const wd1 = store.submitWithdrawalRequest({
      userId,
      method: 'upi',
      amountPaise: 25000,
      accountId: upi.account!.upiAccountId,
    });
    assert.equal(wd1.ok, true);
    assert.equal(store.getUserWallet(userId).availableBalancePaise, 35000);
    assert.equal(store.getUserWallet(userId).pendingBalancePaise, 25000);

    // Cannot delete UPI while withdrawal is pending
    const delBlocked = store.deleteUpiAccount(userId, upi.account!.upiAccountId);
    assert.equal(delBlocked.ok, false);

    // Reject withdrawal #1 -> atomically refunds pending -> available
    const rej = store.adminUpdateWithdrawalStatus({
      withdrawalId: wd1.withdrawal!.withdrawalId,
      status: 'rejected',
      rejectionReason: 'Demo test refund',
      actorId: admin.id,
      actorEmail: admin.email,
    });
    assert.equal(rej.ok, true);
    assert.equal(store.getUserWallet(userId).availableBalancePaise, 60000);
    assert.equal(store.getUserWallet(userId).pendingBalancePaise, 0);

    // Submit withdrawal #2 (₹400 via Bank) & Confirm Paid with UTR
    const wd2 = store.submitWithdrawalRequest({
      userId,
      method: 'bank_transfer',
      amountPaise: 40000,
      accountId: bank.account!.bankAccountId,
    });
    assert.equal(wd2.ok, true);

    const noUtr = store.adminConfirmWithdrawalPaid({
      withdrawalId: wd2.withdrawal!.withdrawalId,
      utrReference: '123',
      actorId: admin.id,
      actorEmail: admin.email,
    });
    assert.equal(noUtr.ok, false);

    const settled = store.adminConfirmWithdrawalPaid({
      withdrawalId: wd2.withdrawal!.withdrawalId,
      utrReference: 'UTR9988776655',
      payoutDate: '2026-11-23',
      actorId: admin.id,
      actorEmail: admin.email,
    });
    assert.equal(settled.ok, true);
    assert.equal(settled.payout?.utrReference, 'UTR9988776655');
    assert.equal(store.getUserWallet(userId).availableBalancePaise, 20000);
    assert.equal(store.getUserWallet(userId).pendingBalancePaise, 0);
    assert.equal(store.getUserWallet(userId).totalWithdrawalsPaise, 40000);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Short link clicks credit publisher & referrer wallets, support tickets & RBAC permissions align', () => {
  const { dir, store } = createTempVault();
  try {
    // RBAC alignment check
    assert.equal(hasAdminPermission('super_admin', 'wallets:write'), true);
    assert.equal(hasAdminPermission('super_admin', 'withdrawals:write'), true);
    assert.equal(hasAdminPermission('finance_manager', 'withdrawals:write'), true);
    assert.equal(hasAdminPermission('viewer', 'withdrawals:write'), false);
    assert.equal(isSectionPermitted('finance_manager', 'bank_accounts'), true);

    const referrer = store.registerUser({
      fullName: 'Ref Owner',
      username: 'refowner',
      email: 'ref@example.com',
      mobileNumber: '9111111111',
      password: 'UserPassword1',
      confirmPassword: 'UserPassword1',
      ip: '127.0.0.1',
      userAgent: 'TestSuite',
    });
    const child = store.registerUser({
      fullName: 'Child Pub',
      username: 'childpub',
      email: 'child@example.com',
      mobileNumber: '9222222222',
      password: 'UserPassword1',
      confirmPassword: 'UserPassword1',
      referralCode: referrer.user!.referralCode,
      ip: '127.0.0.1',
      userAgent: 'TestSuite',
    });
    assert.equal(child.user?.referredByUid, referrer.user?.id);

    store.saveApiShortLink({
      shortCode: 'clk01',
      ownerId: child.user!.id,
      destinationUrl: 'https://example.org',
      title: 'Test Link',
      status: 'active',
      source: 'dashboard',
      createdAt: new Date().toISOString(),
    });

    const clickRes = store.recordShortLinkClick({
      shortCode: 'clk01',
      status: 'valid',
      device: 'Desktop',
      browser: 'Chrome',
      country: 'GLOBAL',
      ip: '1.2.3.4',
      enforceCooldown: true,
    });
    assert.equal(clickRes.earnedPaise, 20);
    assert.equal(store.getUserWallet(child.user!.id).availableBalancePaise, 20);
    assert.equal(store.getUserWallet(referrer.user!.id).referralEarningsPaise, 2); // 10% of 20 paise

    // Rapid repeat from same IP + shortCode inside cooldown must NOT credit again
    const cooldownClick = store.recordShortLinkClick({
      shortCode: 'clk01',
      status: 'valid',
      device: 'Desktop',
      browser: 'Chrome',
      country: 'IN',
      ip: '1.2.3.4',
      enforceCooldown: true,
    });
    assert.equal(cooldownClick.earnedPaise, 0);
    assert.equal(store.getUserWallet(child.user!.id).availableBalancePaise, 20);

    // Admin updating CPM to ₹350 / 1,000 immediately updates clickRatePaise & new visitor rewards
    const rateUpdate = store.updateCurrencyAndRatesSettings(
      { globalCpmPaise: 35000 },
      'adm_1',
      'admin@linkearn.in'
    );
    assert.equal(rateUpdate.ok, true);
    assert.equal(store.getWebsiteSettings().clickRatePaise, 35);
    assert.equal(store.getAdSettings().countryRatesPaise.IN, 35000);

    const newVisitorClick = store.recordShortLinkClick({
      shortCode: 'clk01',
      status: 'valid',
      device: 'Mobile',
      browser: 'Chrome',
      country: 'IN',
      ip: '5.6.7.8',
      enforceCooldown: true,
    });
    assert.equal(newVisitorClick.earnedPaise, 35);
    assert.equal(store.getUserWallet(child.user!.id).availableBalancePaise, 55);

    // Support ticket flow
    const ticket = store.createSupportTicket({
      userId: child.user!.id,
      subject: 'Verify UPI payout speed',
      category: 'payout',
      priority: 'medium',
      message: 'Please confirm how long manual UPI UTR settlement takes.',
    });
    assert.equal(ticket.ok, true);
    const reply = store.replySupportTicket({
      ticketId: ticket.ticket!.ticketId,
      senderId: 'adm_1',
      senderRole: 'admin',
      senderName: 'Support Team',
      body: 'Usually settled within 2-6 business hours.',
    });
    assert.equal(reply.ok, true);
    assert.equal(store.listSupportTickets(child.user!.id)[0].status, 'in_progress');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Self-service password change, Google-synced first password setup, admin 1-time reset link, and brand logo validation', () => {
  const { dir, store } = createTempVault();
  try {
    // 1. Brand logo URL validation and default website settings
    assert.equal(store.getWebsiteSettings().logoUrl, DEFAULT_BRAND_LOGO_URL);
    assert.equal(isValidBrandLogoUrl(DEFAULT_BRAND_LOGO_URL), true);
    assert.equal(isValidBrandLogoUrl('/assets/logo.png'), true);
    assert.equal(isValidBrandLogoUrl(''), true);
    assert.equal(isValidBrandLogoUrl('javascript:alert(1)'), false);
    assert.equal(isValidBrandLogoUrl('//evil.example/logo.png'), false);

    const updatedSite = store.updateWebsiteSettings(
      { logoUrl: '  https://cdn.example.com/brand.webp  ' },
      'adm_1',
      'admin@linkearn.in'
    );
    assert.equal(updatedSite.logoUrl, 'https://cdn.example.com/brand.webp');

    // 2. Credential-registered user hasPassword === true and can change password
    const reg = store.registerUser({
      fullName: 'Kiran Verma',
      username: 'kiran_v',
      email: 'kiran@example.com',
      mobileNumber: '9876500001',
      password: 'StartPassword1',
      confirmPassword: 'StartPassword1',
      ip: '127.0.0.1',
      userAgent: 'TestSuite',
    });
    assert.equal(reg.ok, true);
    assert.equal(reg.user?.hasPassword, true);

    const wrongCurr = store.changeUserPassword({
      userId: reg.user!.id,
      currentPassword: 'WrongPassword1',
      newPassword: 'BetterPassword2',
    });
    assert.equal(wrongCurr.ok, false);

    const changed = store.changeUserPassword({
      userId: reg.user!.id,
      currentPassword: 'StartPassword1',
      newPassword: 'BetterPassword2',
    });
    assert.equal(changed.ok, true);
    assert.equal(
      store.authenticateUser({
        identifier: 'kiran_v',
        password: 'BetterPassword2',
        rememberMe: false,
        ip: '127.0.0.1',
        userAgent: 'TestSuite',
      }).ok,
      true
    );

    // 3. Google-synced user hasPassword === false initially, then sets first password without currentPassword
    const synced = store.syncFirebaseUser({
      firebaseUid: 'fb_uid_google_1',
      email: 'googlepub@example.com',
      fullName: 'Google Publisher',
      emailVerified: true,
      ip: '127.0.0.1',
      userAgent: 'TestSuite',
    });
    assert.equal(synced.ok, true);
    assert.equal(synced.user?.hasPassword, false);

    const setFirstPw = store.changeUserPassword({
      userId: synced.user!.id,
      currentPassword: '',
      newPassword: 'FirstLocalPass9',
    });
    assert.equal(setFirstPw.ok, true);
    assert.equal(store.getUserById(synced.user!.id)?.hasPassword, true);

    // 4. Admin issues audited 1-time reset link & single-use enforcement
    const issued = store.adminCreatePasswordResetForUser({
      userId: reg.user!.id,
      actorId: 'adm_1',
      actorEmail: 'admin@linkearn.in',
    });
    assert.equal(issued.ok, true);
    assert.ok(issued.resetToken);
    assert.equal(store.listAuditLogs()[0].action, 'admin_password_reset_issued');

    const completed = store.completePasswordReset({
      token: issued.resetToken!,
      newPassword: 'AdminResetPass9',
      confirmPassword: 'AdminResetPass9',
    });
    assert.equal(completed.ok, true);

    // Token cannot be reused
    const reused = store.completePasswordReset({
      token: issued.resetToken!,
      newPassword: 'AnotherPass99',
      confirmPassword: 'AnotherPass99',
    });
    assert.equal(reused.ok, false);

    assert.equal(
      store.authenticateUser({
        identifier: 'kiran@example.com',
        password: 'AdminResetPass9',
        rememberMe: false,
        ip: '127.0.0.1',
        userAgent: 'TestSuite',
      }).ok,
      true
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Short-link ad placements, html_embed validation, and linkearn.qd.je domain/brand controls', () => {
  const { dir, store } = createTempVault();
  try {
    // 1. Default homepage daily earning highlight, canonical domain & branding update
    assert.equal(store.getWebsiteSettings().dailyEarningHighlight, 'Up to ₹3,000/day');
    assert.equal(store.getWebsiteSettings().siteDomain, 'linkearn.qd.je');
    const updatedBrand = store.updateWebsiteSettings(
      {
        siteName: 'VoltLinks',
        siteDomain: 'https://VoltLinks.qd.je/',
        heroHeadline: 'Shorten links and earn daily INR.',
        dailyEarningHighlight: 'Up to ₹3,500/day',
        logoUrl: '/api/public/brand-asset/brand_1234.png',
      },
      'adm_1',
      'admin@linkearn.in'
    );
    assert.equal(updatedBrand.siteName, 'VoltLinks');
    assert.equal(updatedBrand.siteDomain, 'voltlinks.qd.je');
    assert.equal(updatedBrand.heroHeadline, 'Shorten links and earn daily INR.');
    assert.equal(updatedBrand.dailyEarningHighlight, 'Up to ₹3,500/day');
    assert.equal(updatedBrand.logoUrl, '/api/public/brand-asset/brand_1234.png');

    // 2. Reject empty html_embed
    const badEmbed = store.upsertRedirectAd(
      {
        title: 'Broken Embed',
        adType: 'html_embed',
        customHtml: '   ',
        placements: ['redirect_steps'],
      },
      'adm_1',
      'admin@linkearn.in'
    );
    assert.equal(badEmbed.ok, false);

    // 3. Create valid html_embed ad and ensure general website placements remain blocked
    const htmlAd = store.upsertRedirectAd(
      {
        title: 'Short-Link Partner Banner',
        adType: 'html_embed',
        customHtml: '<div data-ad="1"><a href="https://partner.example">Visit</a></div>',
        placements: ['home_mid', 'user_dashboard', 'global_footer', 'redirect_steps', 'final_page'],
        active: true,
      },
      'adm_1',
      'admin@linkearn.in'
    );
    assert.equal(htmlAd.ok, true);
    assert.equal(store.listPublicAdsForPlacement('home_mid').length, 0);
    assert.equal(store.listPublicAdsForPlacement('user_dashboard').length, 0);
    assert.equal(store.listPublicAdsForPlacement('global_footer').length, 0);
    assert.equal(store.listPublicAdsForPlacement('public_pages').length, 0);
    assert.deepEqual(
      store.listPublicAdsForPlacement('redirect_steps').map((a) => a.adId),
      [htmlAd.ad!.adId]
    );
    assert.deepEqual(
      store.listPublicAdsForPlacement('final_page').map((a) => a.adId),
      [htmlAd.ad!.adId]
    );

    // 4. Impression & click counters persist
    store.recordAdImpression(htmlAd.ad!.adId);
    store.recordAdClick(htmlAd.ad!.adId);
    const reloadedAd = store.listRedirectAds().find((a) => a.adId === htmlAd.ad!.adId);
    assert.equal(reloadedAd?.impressions, 1);
    assert.equal(reloadedAd?.clicks, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Passwordless Google Super Admin auto-login for avijit86259779@gmail.com rejects unverified/unauthorized and issues super_admin session', () => {
  const { dir, store } = createTempVault();
  try {
    assert.equal(DEFAULT_AUTHORIZED_GOOGLE_ADMIN_EMAIL, 'avijit86259779@gmail.com');
    assert.deepEqual(store.getAuthorizedGoogleAdminEmails(), ['avijit86259779@gmail.com']);
    assert.equal(store.isAuthorizedGoogleAdminEmail('AVIJIT86259779@GMAIL.COM'), true);
    assert.equal(store.isAuthorizedGoogleAdminEmail('someone@gmail.com'), false);

    // Reject unverified Google email
    const unverified = store.authenticateAdminByVerifiedGoogle({
      email: 'avijit86259779@gmail.com',
      emailVerified: false,
      name: 'Avijit',
      ip: '127.0.0.1',
      userAgent: 'TestSuite',
    });
    assert.equal(unverified.ok, false);
    assert.equal(unverified.statusCode, 403);

    // Reject non-authorized verified email
    const outsider = store.authenticateAdminByVerifiedGoogle({
      email: 'randomuser@gmail.com',
      emailVerified: true,
      name: 'Random',
      ip: '127.0.0.1',
      userAgent: 'TestSuite',
    });
    assert.equal(outsider.ok, false);
    assert.equal(outsider.statusCode, 403);

    // Accept verified authorized Google email with zero password
    const authorized = store.authenticateAdminByVerifiedGoogle({
      email: 'Avijit86259779@gmail.com',
      emailVerified: true,
      name: 'Avijit Owner',
      ip: '127.0.0.1',
      userAgent: 'TestSuite',
    });
    assert.equal(authorized.ok, true);
    assert.equal(authorized.admin?.role, 'super_admin');
    assert.equal(authorized.admin?.email, 'avijit86259779@gmail.com');
    assert.ok(authorized.sessionToken);

    // Token must verify as admin session and NEVER as normal user session
    const verifiedAdmin = store.verifyAdminSessionToken(authorized.sessionToken!);
    assert.ok(verifiedAdmin);
    assert.equal(verifiedAdmin?.admin.role, 'super_admin');
    assert.equal(store.verifyUserSessionToken(authorized.sessionToken!), null);

    // Reject invalid email update and accept valid list update
    const badList = store.updateAuthorizedGoogleAdminEmails(['not-an-email'], 'adm_1', 'avijit86259779@gmail.com');
    assert.equal(badList.ok, false);

    const updatedList = store.updateAuthorizedGoogleAdminEmails(
      ['avijit86259779@gmail.com', 'backup@example.com'],
      authorized.admin!.id,
      authorized.admin!.email
    );
    assert.equal(updatedList.ok, true);
    assert.deepEqual(updatedList.emails, ['avijit86259779@gmail.com', 'backup@example.com']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Unified single-login credential routing authenticates Admin by username or email, isolates User role, and enforces brute-force lockout', () => {
  const { dir, store } = createTempVault();
  try {
    const setup = store.completeOneTimeAdminSetup({
      name: 'Platform Admin',
      username: 'chiefadmin',
      email: 'chief@linkearn.in',
      password: 'ChiefPassword99!',
      confirmPassword: 'ChiefPassword99!',
      expectedSetupToken: '',
    });
    assert.equal(setup.ok, true);

    // 1. Register normal user -> strictly non-admin session
    const userReg = store.registerUser({
      fullName: 'Riya Sen',
      username: 'riya_user',
      email: 'riya@example.com',
      mobileNumber: '9876543211',
      password: 'RiyaUserPass1',
      confirmPassword: 'RiyaUserPass1',
      ip: '127.0.0.1',
      userAgent: 'TestSuite',
    });
    assert.equal(userReg.ok, true);
    assert.equal(store.verifyAdminSessionToken(userReg.sessionToken!), null);

    // 2. Normal user identifier returns matchedAdmin: false on admin check and authenticates as USER
    const nonAdminCheck = store.authenticateAdminByIdentifier({
      identifier: 'riya_user',
      password: 'RiyaUserPass1',
      ip: '127.0.0.1',
      userAgent: 'TestSuite',
    });
    assert.equal(nonAdminCheck.ok, false);
    assert.equal(nonAdminCheck.matchedAdmin, false);

    const userLogin = store.authenticateUser({
      identifier: 'riya@example.com',
      password: 'RiyaUserPass1',
      ip: '127.0.0.1',
      userAgent: 'TestSuite',
    });
    assert.equal(userLogin.ok, true);
    assert.equal(store.verifyAdminSessionToken(userLogin.sessionToken!), null);
    assert.ok(store.verifyUserSessionToken(userLogin.sessionToken!));

    // 3. Admin authenticates through unified login via USERNAME or EMAIL
    const adminByUsername = store.authenticateAdminByIdentifier({
      identifier: 'chiefadmin',
      password: 'ChiefPassword99!',
      ip: '127.0.0.1',
      userAgent: 'TestSuite',
    });
    assert.equal(adminByUsername.ok, true);
    assert.equal(adminByUsername.matchedAdmin, true);
    assert.equal(adminByUsername.admin?.role, 'super_admin');
    assert.ok(store.verifyAdminSessionToken(adminByUsername.sessionToken!));
    assert.equal(store.verifyUserSessionToken(adminByUsername.sessionToken!), null);

    const adminByEmail = store.authenticateAdminByIdentifier({
      identifier: 'CHIEF@LINKEARN.IN',
      password: 'ChiefPassword99!',
      ip: '127.0.0.1',
      userAgent: 'TestSuite',
    });
    assert.equal(adminByEmail.ok, true);
    assert.equal(adminByEmail.admin?.username, 'chiefadmin');

    // 4. 5 consecutive bad passwords trigger 429 rate limit lockout
    for (let i = 0; i < 5; i++) {
      const bad = store.authenticateAdminByIdentifier({
        identifier: 'chiefadmin',
        password: 'WrongPassword123',
        ip: '127.0.0.2',
        userAgent: 'TestSuite',
      });
      assert.equal(bad.ok, false);
      assert.equal(bad.statusCode, 401);
    }
    const lockedOut = store.authenticateAdminByIdentifier({
      identifier: 'chief@linkearn.in',
      password: 'ChiefPassword99!',
      ip: '127.0.0.2',
      userAgent: 'TestSuite',
    });
    assert.equal(lockedOut.ok, false);
    assert.equal(lockedOut.statusCode, 429);

    // 5. Server-side env bootstrap preserves existing user accounts and sets super_admin role
    assert.equal(store.getUserById(userReg.user!.id)?.username, 'riya_user');
    const envConfiguredAdmin = store.ensurePreconfiguredAdmin({
      name: 'Platform Owner',
      username: 'envowner',
      email: 'envowner@linkearn.in',
      passwordHash: hashAdminPassword('EnvOwnerPass99!'),
      forceUpdate: true,
    });
    assert.equal(envConfiguredAdmin?.role, 'super_admin');
    assert.equal(store.getUserById(userReg.user!.id)?.username, 'riya_user');
    assert.equal(
      store.authenticateUser({
        identifier: 'riya_user',
        password: 'RiyaUserPass1',
        ip: '127.0.0.3',
        userAgent: 'TestSuite',
      }).ok,
      true
    );

    const envLogin = store.authenticateAdminByIdentifier({
      identifier: 'envowner@linkearn.in',
      password: 'EnvOwnerPass99!',
      ip: '127.0.0.3',
      userAgent: 'TestSuite',
    });
    assert.equal(envLogin.ok, true);
    assert.equal(envLogin.admin?.role, 'super_admin');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Session cookies emit CHIPS Partitioned attribute on HTTPS and SameSite=Lax on HTTP', () => {
  const appendedHttps: string[] = [];
  const httpsReq = {
    secure: false,
    protocol: 'http',
    headers: { 'x-forwarded-proto': 'https, http' },
  } as unknown as Parameters<typeof setSessionCookie>[0];
  const httpsRes = {
    append: (_name: string, value: string) => {
      appendedHttps.push(value);
    },
  } as unknown as Parameters<typeof setSessionCookie>[1];

  setSessionCookie(httpsReq, httpsRes, 'linkearn_user_session', 'tok_user_1', 3600);
  clearSessionCookie(httpsReq, httpsRes, 'linkearn_admin_session');

  assert.equal(appendedHttps.length, 2);
  assert.match(appendedHttps[0], /HttpOnly/);
  assert.match(appendedHttps[0], /SameSite=None/);
  assert.match(appendedHttps[0], /Secure/);
  assert.match(appendedHttps[0], /Partitioned/);
  assert.match(appendedHttps[1], /Max-Age=0/);
  assert.match(appendedHttps[1], /Partitioned/);

  const appendedHttp: string[] = [];
  const httpReq = {
    secure: false,
    protocol: 'http',
    headers: {},
  } as unknown as Parameters<typeof setSessionCookie>[0];
  const httpRes = {
    append: (_name: string, value: string) => {
      appendedHttp.push(value);
    },
  } as unknown as Parameters<typeof setSessionCookie>[1];

  setSessionCookie(httpReq, httpRes, 'linkearn_user_session', 'tok_user_2', 3600);
  assert.match(appendedHttp[0], /SameSite=Lax/);
  assert.doesNotMatch(appendedHttp[0], /Partitioned/);
});

test('In-memory session helper handles getter-only window.fetch cleanly and isolates user vs admin tokens', () => {
  const originalWindow = (globalThis as { window?: unknown }).window;
  try {
    const fakeWindow: Record<string, unknown> = {
      location: { origin: 'https://ais-dev-preview.run.app' },
    };
    Object.defineProperty(fakeWindow, 'fetch', {
      get: () => () => Promise.resolve(new Response('{}')),
      configurable: false,
    });
    (globalThis as { window?: unknown }).window = fakeWindow;

    assert.doesNotThrow(() => installInMemoryAuthFetchInterceptor());

    setInMemoryUserToken('usr_tok_abc');
    setInMemoryAdminToken('adm_tok_xyz');

    const adminHeaders = buildInMemoryAuthHeaders('/api/admin/me');
    assert.equal(adminHeaders.get('Authorization'), 'Bearer adm_tok_xyz');

    const userHeaders = buildInMemoryAuthHeaders('/api/links');
    assert.equal(userHeaders.get('Authorization'), 'Bearer usr_tok_abc');

    const publicHeaders = buildInMemoryAuthHeaders('/api/public/settings');
    assert.equal(publicHeaders.get('Authorization'), null);
  } finally {
    clearInMemorySessionTokens();
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = originalWindow;
    }
  }
});

test('Google AdSense config enforces validation, persists all 16 placements, and projects only safe active slots publicly', () => {
  const { dir, store } = createTempVault();
  try {
    // 1. Default state is disabled with empty Publisher ID across all 16 placements
    const def = store.getAdSenseConfig();
    assert.equal(def.enabled, false);
    assert.equal(def.publisherId, '');
    assert.equal(Object.keys(def.placements).length, 16);
    assert.equal(def.placements.header_banner?.enabled, false);
    assert.equal(def.placements.dashboard_top?.enabled, false);
    assert.equal(def.placements.footer_banner?.enabled, false);
    assert.equal(store.getPublicAdSenseConfig().enabled, false);

    // 2. Reject enabling without valid Publisher ID
    const badEnable = store.updateAdSenseConfig({ enabled: true, publisherId: '' }, 'adm1', 'admin@linkearn.in');
    assert.equal(badEnable.ok, false);

    // 3. Reject malformed Publisher ID
    const badPub = store.updateAdSenseConfig({ publisherId: 'invalid-pub' }, 'adm1', 'admin@linkearn.in');
    assert.equal(badPub.ok, false);

    // 4. Reject malformed Ad Unit ID
    const badSlot = store.updateAdSenseConfig(
      {
        publisherId: 'ca-pub-1234567890123456',
        placements: {
          ...def.placements,
          homepage: { ...def.placements.homepage, enabled: true, adUnitId: 'not-numeric' },
        },
      },
      'adm1',
      'admin@linkearn.in'
    );
    assert.equal(badSlot.ok, false);

    // 5. Save valid configuration across Homepage, Redirect Steps 1-8, and Final Download Page
    const validSave = store.updateAdSenseConfig(
      {
        enabled: true,
        publisherId: 'ca-pub-1234567890123456',
        autoAdsEnabled: true,
        consentNoticeEnabled: true,
        consentMessage: 'Custom CMP consent notice.',
        placements: {
          ...def.placements,
          homepage: {
            enabled: true,
            adUnitId: '1111222233',
            responsive: true,
            adFormat: 'auto',
            visibleDesktop: true,
            visibleMobile: true,
          },
          redirect_step_1: {
            enabled: true,
            adUnitId: '4444555566',
            responsive: true,
            adFormat: 'horizontal',
            visibleDesktop: true,
            visibleMobile: false,
          },
          final_download_page: {
            enabled: false,
            adUnitId: '7777888899',
            responsive: false,
            adFormat: 'rectangle',
            visibleDesktop: true,
            visibleMobile: true,
          },
        },
      },
      'adm1',
      'admin@linkearn.in'
    );
    assert.equal(validSave.ok, true);
    assert.equal(store.getWebsiteSettings().adsensePublisherId, 'ca-pub-1234567890123456');

    // 6. Public payload includes ONLY enabled valid placements
    const pub = store.getPublicAdSenseConfig();
    assert.equal(pub.enabled, true);
    assert.equal(pub.publisherId, 'ca-pub-1234567890123456');
    assert.equal(pub.placements.homepage?.adUnitId, '1111222233');
    assert.equal(pub.placements.redirect_step_1?.visibleMobile, false);
    assert.equal(pub.placements.final_download_page, undefined);

    // 7. Re-load VaultStore from disk and verify persistence
    const reloaded = new VaultStore(dir);
    assert.equal(reloaded.getAdSenseConfig().placements.homepage.adUnitId, '1111222233');
    assert.equal(reloaded.getAdSenseConfig().placements.final_download_page.adUnitId, '7777888899');
    assert.equal(isSectionPermitted('ad_manager', 'adsense'), true);
    assert.equal(isSectionPermitted('finance_manager', 'adsense'), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('seedDefaultAdSenseIfUnset seeds default ca-pub-1456212294349191 when unset and respects subsequent admin edits', () => {
  const { dir, store } = createTempVault();
  try {
    const firstSeed = store.seedDefaultAdSenseIfUnset('ca-pub-1456212294349191');
    assert.equal(firstSeed, true);
    const seeded = store.getAdSenseConfig();
    assert.equal(seeded.enabled, true);
    assert.equal(seeded.publisherId, 'ca-pub-1456212294349191');
    assert.equal(seeded.autoAdsEnabled, true);
    assert.equal(store.getPublicAdSenseConfig().publisherId, 'ca-pub-1456212294349191');

    // Admin disables or edits Publisher ID later -> re-seeding on server reboot must NOT overwrite
    const adminEdit = store.updateAdSenseConfig(
      { enabled: false, publisherId: 'ca-pub-9999888877776666' },
      'adm1',
      'admin@linkearn.in'
    );
    assert.equal(adminEdit.ok, true);

    const reloaded = new VaultStore(dir);
    const secondSeed = reloaded.seedDefaultAdSenseIfUnset('ca-pub-1456212294349191');
    assert.equal(secondSeed, false);
    assert.equal(reloaded.getAdSenseConfig().enabled, false);
    assert.equal(reloaded.getAdSenseConfig().publisherId, 'ca-pub-9999888877776666');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('seedDefaultPartnerAdsIfUnset seeds the 4 partner ads, supports multi-ad steps/final page, and preserves admin edits/deletions across reloads', () => {
  const { dir, store } = createTempVault();
  try {
    const firstSeed = store.seedDefaultPartnerAdsIfUnset();
    assert.equal(firstSeed, true);

    const allAds = store.listRedirectAds();
    assert.equal(allAds.length, 4);
    assert.equal(
      allAds.some((a) => a.targetUrl === 'https://araplhn.org/4/102930d4d01b94725e9fbc961c00d82e'),
      true
    );
    assert.equal(
      allAds.some((a) => (a.customHtml || '').includes('https://abscloud.org/1/972e32886ca3f8545dbaf2dd2684b8c7')),
      true
    );
    assert.equal(
      allAds.some((a) => (a.customHtml || '').includes('https://bauval.org/14/9c6b1d397c7c12c1adeeeb6d11ac453a')),
      true
    );
    assert.equal(
      allAds.some((a) => (a.customHtml || '').includes('container-79eeb45f0d7aa9e99d83c9a9b74c5229')),
      true
    );

    assert.equal(store.listPublicAdsForPlacement('home_mid').length, 0);
    assert.equal(store.listPublicAdsForPlacement('redirect_steps').length, 4);
    assert.equal(store.listPublicAdsForPlacement('final_page').length, 4);
    assert.equal(store.getAdsForStep(1).length, 4);
    assert.equal(store.getAdsForFinalPage().length, 4);

    // Reject dangerous object/javascript script src embeds
    const badScript = store.upsertRedirectAd(
      {
        title: 'Bad Script',
        adType: 'html_embed',
        customHtml: '<script src="javascript:alert(1)"></script>',
        placements: ['redirect_steps'],
      },
      'adm1',
      'admin@linkearn.in'
    );
    assert.equal(badScript.ok, false);

    // Admin edits one ad and deletes another -> restart must NOT overwrite or re-seed deleted ad
    const edited = store.upsertRedirectAd(
      {
        adId: 'rad_seed_abscloud_zone1',
        title: 'AbsCloud Updated Zone',
        adType: 'html_embed',
        customHtml: '<script data-cfasync="false" src="https://abscloud.org/1/updated"></script>',
        placements: ['redirect_steps', 'final_page'],
        active: false,
      },
      'adm1',
      'admin@linkearn.in'
    );
    assert.equal(edited.ok, true);
    assert.equal(store.deleteRedirectAd('rad_seed_bauval_zone14', 'adm1', 'admin@linkearn.in'), true);

    const reloaded = new VaultStore(dir);
    assert.equal(reloaded.seedDefaultPartnerAdsIfUnset(), false);
    assert.equal(reloaded.listRedirectAds().length, 3);
    assert.equal(reloaded.listPublicAdsForPlacement('home_mid').length, 0);
    assert.equal(reloaded.listPublicAdsForPlacement('redirect_steps').length, 2);
    assert.equal(reloaded.listPublicAdsForPlacement('final_page').length, 2);
    const updatedZone1 = reloaded.listRedirectAds().find((a) => a.adId === 'rad_seed_abscloud_zone1');
    assert.equal(updatedZone1?.title, 'AbsCloud Updated Zone');
    assert.equal(updatedZone1?.active, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});


