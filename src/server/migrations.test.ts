import test from 'node:test';
import assert from 'node:assert/strict';
import { CURRENT_VAULT_SCHEMA_VERSION, runVaultMigrations } from './migrations';
import { validateIntegrationPayload } from '../lib/core/integrationCatalog';
import { hasAdminPermission, isSectionPermitted } from '../lib/core/rbac';
import type { VaultDatabaseState } from './vaultStore';

test('runVaultMigrations upgrades legacy v0 state to current schema version idempotently', () => {
  const legacyState = {
    schemaVersion: 0,
    adminSetupLocked: true,
    adminAccounts: [
      {
        id: 'adm_legacy',
        name: 'Legacy Owner',
        email: 'legacy@linkearn.in',
        passwordHash: 'hash',
        role: 'super_admin' as const,
        twoFactorEnabled: false,
        active: true,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    websiteSettings: {
      siteName: 'LinkEarn',
      tagline: 'Shorten • Share • Earn',
      defaultRedirectSeconds: 10,
      downloadCountdownSeconds: 10,
      minWithdrawalPaise: 10000,
      platformCommissionPct: 20,
      referralCommissionPct: 10,
      referralEnabled: true,
      registrationEnabled: true,
      requireRegistrationApproval: false,
      maintenanceMode: false,
      supportEmail: 'support@linkearn.in',
      seoTitle: 'LinkEarn',
      seoDescription: 'Shorten links',
      adsensePublisherId: '',
    },
  } as unknown as VaultDatabaseState;

  const firstRun = runVaultMigrations(legacyState);
  assert.equal(firstRun.changed, true);
  assert.equal(firstRun.fromVersion, 0);
  assert.equal(firstRun.toVersion, CURRENT_VAULT_SCHEMA_VERSION);
  assert.equal(firstRun.appliedCount, CURRENT_VAULT_SCHEMA_VERSION);
  assert.equal(legacyState.schemaVersion, CURRENT_VAULT_SCHEMA_VERSION);
  assert.equal(legacyState.appliedMigrations.length, CURRENT_VAULT_SCHEMA_VERSION);
  assert.equal(legacyState.adminAccounts.length, 1);
  assert.equal(legacyState.adminAccounts[0].username, 'legacy');
  assert.ok(Array.isArray(legacyState.integrationHealthLogs));
  assert.ok(Array.isArray(legacyState.userApiKeys));
  assert.ok(Array.isArray(legacyState.apiShortLinks));
  assert.ok(Array.isArray(legacyState.users));
  assert.ok(Array.isArray(legacyState.userWallets));
  assert.ok(Array.isArray(legacyState.upiAccounts));
  assert.ok(Array.isArray(legacyState.bankAccounts));
  assert.ok(Array.isArray(legacyState.withdrawals));
  assert.ok(Array.isArray(legacyState.supportTickets));
  assert.ok(legacyState.adSettings);
  assert.equal(legacyState.adSettings.globalCpmPaise, 20000);
  assert.equal(legacyState.adSettings.countryRatesPaise.IN, 20000);
  assert.equal(legacyState.adSettings.countryRatesPaise.GLOBAL, 20000);
  assert.equal(legacyState.websiteSettings.clickRatePaise, 20);
  assert.equal(legacyState.websiteSettings.whatsappUrl, '');
  assert.equal(legacyState.websiteSettings.upiWithdrawalEnabled, true);
  assert.equal(legacyState.websiteSettings.bankWithdrawalEnabled, true);
  assert.equal(
    legacyState.websiteSettings.logoUrl,
    '/assets/linkearn-logo.png'
  );
  assert.equal(legacyState.websiteSettings.redirectStepsCount, 8);
  assert.equal(legacyState.websiteSettings.redirectStepSeconds, 5);
  assert.equal(legacyState.websiteSettings.currency, 'INR');
  assert.equal(legacyState.websiteSettings.maxWithdrawalPaise, 500000);
  assert.equal(legacyState.websiteSettings.minWithdrawalPaise, 10000);
  assert.equal(legacyState.websiteSettings.dailyWithdrawalLimitPaise, 500000);
  assert.deepEqual(legacyState.authorizedGoogleAdminEmails, ['avijit86259779@gmail.com']);

  // Second run must be completely idempotent
  const secondRun = runVaultMigrations(legacyState);
  assert.equal(secondRun.changed, false);
  assert.equal(secondRun.appliedCount, 0);
  assert.equal(legacyState.appliedMigrations.length, CURRENT_VAULT_SCHEMA_VERSION);
});

test('runVaultMigrations v16 preserves custom admin CPM while upgrading untouched v15 defaults to INR 200', () => {
  const customV15 = {
    schemaVersion: 15,
    appliedMigrations: [],
    adminSetupLocked: true,
    adminAccounts: [],
    websiteSettings: { clickRatePaise: 45 },
    adSettings: {
      globalCpmPaise: 45000,
      countryRatesPaise: { IN: 42000, GLOBAL: 45000 },
    },
  } as unknown as VaultDatabaseState;

  const res = runVaultMigrations(customV15);
  assert.equal(res.changed, true);
  assert.equal(customV15.schemaVersion, CURRENT_VAULT_SCHEMA_VERSION);
  assert.equal(customV15.websiteSettings.clickRatePaise, 45);
  assert.equal(customV15.adSettings.globalCpmPaise, 45000);
  assert.equal(customV15.adSettings.countryRatesPaise.IN, 42000);
});

test('runVaultMigrations v17 upgrades legacy Picsart URL to /assets/linkearn-logo.png and preserves custom admin logoUrl', () => {
  const legacyLogoState = {
    schemaVersion: 16,
    appliedMigrations: [],
    adminSetupLocked: true,
    adminAccounts: [],
    websiteSettings: {
      logoUrl: 'https://i.ibb.co/wNXsQkK8/Picsart-26-11-24-21-07-53-933.webp',
    },
  } as unknown as VaultDatabaseState;

  runVaultMigrations(legacyLogoState);
  assert.equal(legacyLogoState.websiteSettings.logoUrl, '/assets/linkearn-logo.png');

  const customLogoState = {
    schemaVersion: 16,
    appliedMigrations: [],
    adminSetupLocked: true,
    adminAccounts: [],
    websiteSettings: {
      logoUrl: 'https://cdn.example.com/custom-logo.png',
    },
  } as unknown as VaultDatabaseState;

  runVaultMigrations(customLogoState);
  assert.equal(customLogoState.websiteSettings.logoUrl, 'https://cdn.example.com/custom-logo.png');
});

test('runVaultMigrations v19 upgrades white-box screenshot ibb.co logo & favicon URLs while preserving custom admin assets', () => {
  const screenshotLogoState = {
    schemaVersion: 18,
    appliedMigrations: [],
    adminSetupLocked: true,
    adminAccounts: [],
    websiteSettings: {
      logoUrl: 'https://i.ibb.co/1tWp9BL4/Screenshot-20261203-224940.webp',
      faviconUrl: 'https://i.ibb.co/MDp4vkKj/Screenshot-20261203-232746.webp',
    },
  } as unknown as VaultDatabaseState;

  runVaultMigrations(screenshotLogoState);
  assert.equal(screenshotLogoState.websiteSettings.logoUrl, '/assets/linkearn-logo.png');
  assert.equal(screenshotLogoState.websiteSettings.faviconUrl, '/assets/linkearn-icon.png');

  const customAssetState = {
    schemaVersion: 18,
    appliedMigrations: [],
    adminSetupLocked: true,
    adminAccounts: [],
    websiteSettings: {
      logoUrl: '/api/public/brand-asset/brand_custom_1.png',
      faviconUrl: '/api/public/brand-asset/brand_custom_icon.png',
    },
  } as unknown as VaultDatabaseState;

  runVaultMigrations(customAssetState);
  assert.equal(customAssetState.websiteSettings.logoUrl, '/api/public/brand-asset/brand_custom_1.png');
  assert.equal(
    customAssetState.websiteSettings.faviconUrl,
    '/api/public/brand-asset/brand_custom_icon.png'
  );
});

test('isLegacyBrandUrl identifies deprecated ibb.co screenshot URLs while ignoring custom CDNs', async () => {
  const { isLegacyBrandUrl } = await import('../lib/core/brandLogoValidator');
  assert.equal(isLegacyBrandUrl('https://i.ibb.co/1tWp9BL4/Screenshot-20261203-224940.webp'), true);
  assert.equal(isLegacyBrandUrl('https://i.ibb.co/MDp4vkKj/Screenshot-20261203-232746.webp'), true);
  assert.equal(isLegacyBrandUrl('/assets/linkearn-logo.png'), false);
  assert.equal(isLegacyBrandUrl('https://cdn.example.com/custom-brand.png'), false);
});

test('validateIntegrationPayload validates required public fields, URLs, and secret lengths', () => {
  const unsupported = validateIntegrationPayload({
    providerId: 'unknown_provider',
    category: 'ad_providers',
    name: 'Test',
    publicConfig: {},
    secretUpdates: {},
  });
  assert.equal(unsupported.valid, false);

  const shortSecret = validateIntegrationPayload({
    providerId: 'adsterra',
    category: 'ad_providers',
    name: 'Adsterra Prod',
    publicConfig: { publisherId: 'pub_1', zoneId: 'zone_1' },
    secretUpdates: { webhookSecret: '123' },
  });
  assert.equal(shortSecret.valid, false);
  assert.match(shortSecret.error || '', /at least 8 characters/);

  const badUrl = validateIntegrationPayload({
    providerId: 'cloudflare_r2',
    category: 'cloud_storage',
    name: 'R2',
    publicConfig: {
      endpoint: 'javascript:alert(1)',
      bucket: 'bucket-1',
      accessKeyId: 'AKIA1234',
    },
    secretUpdates: { secretAccessKey: 'super-secret-value' },
  });
  assert.equal(badUrl.valid, false);

  const preservedExistingSecret = validateIntegrationPayload({
    providerId: 'cloudflare_r2',
    category: 'cloud_storage',
    name: 'R2 Updated',
    publicConfig: {
      endpoint: 'https://account.r2.cloudflarestorage.com',
      bucket: 'bucket-1',
      accessKeyId: 'AKIA1234',
    },
    secretUpdates: {},
    hasExistingSecretKeys: ['secretAccessKey'],
  });
  assert.equal(preservedExistingSecret.valid, true);
});

test('RBAC matrix enforces strict least-privilege permissions across 6 admin roles', () => {
  assert.equal(hasAdminPermission('super_admin', 'staff:manage'), true);
  assert.equal(hasAdminPermission('admin', 'staff:manage'), false);
  assert.equal(hasAdminPermission('admin', 'integrations:write'), true);

  assert.equal(hasAdminPermission('finance_manager', 'finance:write'), true);
  assert.equal(hasAdminPermission('finance_manager', 'ads:write'), false);

  assert.equal(hasAdminPermission('ad_manager', 'ads:write'), true);
  assert.equal(hasAdminPermission('ad_manager', 'finance:write'), false);

  assert.equal(hasAdminPermission('viewer', 'overview:read'), true);
  assert.equal(hasAdminPermission('viewer', 'integrations:read'), true);
  assert.equal(hasAdminPermission('viewer', 'integrations:write'), false);
  assert.equal(hasAdminPermission('viewer', 'website:write'), false);

  assert.equal(isSectionPermitted('viewer', 'integrations'), true);
  assert.equal(isSectionPermitted('viewer', 'website'), false);
  assert.equal(isSectionPermitted('finance_manager', 'withdrawals'), true);
  assert.equal(isSectionPermitted('finance_manager', 'ads'), false);
});
