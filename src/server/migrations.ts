import type { VaultDatabaseState } from './vaultStore.ts';
import {
  DEFAULT_FINAL_DOWNLOAD_CONFIG,
  normalizeStepConfigs,
} from '../lib/core/redirectConfig.ts';
import {
  DEFAULT_SITE_DOMAIN,
  filterShortLinkPlacements,
  normalizeSiteDomain,
} from '../lib/core/adRouteGuard.ts';
import { isLegacyBrandUrl } from '../lib/core/brandLogoValidator.ts';

export interface VaultMigrationRecord {
  version: number;
  id: string;
  description: string;
  appliedAt: string;
}

export const CURRENT_VAULT_SCHEMA_VERSION = 21;

interface MigrationStep {
  version: number;
  id: string;
  description: string;
  apply: (state: VaultDatabaseState) => void;
}

const MIGRATIONS: MigrationStep[] = [
  {
    version: 1,
    id: '001_initial_vault_schema',
    description: 'Initialize encrypted admin accounts, sessions, integrations, uploads, downloads, and settings.',
    apply: (state) => {
      if (!Array.isArray(state.adminAccounts)) state.adminAccounts = [];
      if (!Array.isArray(state.adminSessions)) state.adminSessions = [];
      if (!Array.isArray(state.loginAttempts)) state.loginAttempts = [];
      if (!Array.isArray(state.integrations)) state.integrations = [];
      if (!Array.isArray(state.uploadedFiles)) state.uploadedFiles = [];
      if (!Array.isArray(state.downloadEvents)) state.downloadEvents = [];
      if (!Array.isArray(state.webhookEvents)) state.webhookEvents = [];
      if (!Array.isArray(state.auditLogs)) state.auditLogs = [];
    },
  },
  {
    version: 2,
    id: '002_integration_health_logs',
    description: 'Add integrationHealthLogs array for connection test diagnostics and latency metrics.',
    apply: (state) => {
      if (!Array.isArray(state.integrationHealthLogs)) {
        state.integrationHealthLogs = [];
      }
    },
  },
  {
    version: 3,
    id: '003_ad_cpm_country_and_rbac',
    description: 'Add adSettings (global/country CPM, ad formats, desktop/mobile placements, fraud/callback rules) and support channels.',
    apply: (state) => {
      if (!state.adSettings) {
        state.adSettings = {
          globalCpmPaise: 30000,
          countryRatesPaise: {
            IN: 25000,
            US: 75000,
            GB: 60000,
            BD: 20000,
            GLOBAL: 30000,
          },
          adFrequencyPerVisit: 2,
          showDesktopAds: true,
          showMobileAds: true,
          showBannerAds: true,
          showNativeAds: true,
          showInterstitialAds: true,
          showApprovedRewardedAds: false,
          blockProxyTraffic: true,
          maxDailyClicksPerIp: 5,
          replayWindowMinutes: 15,
          strictHmacCallbacks: true,
        };
      }
      if (state.websiteSettings) {
        if (state.websiteSettings.whatsappUrl === undefined) state.websiteSettings.whatsappUrl = '';
        if (state.websiteSettings.telegramUrl === undefined) state.websiteSettings.telegramUrl = '';
        if (state.websiteSettings.announcementBanner === undefined) {
          state.websiteSettings.announcementBanner = '';
        }
      }
    },
  },
  {
    version: 4,
    id: '004_developer_api_keys_and_links',
    description: 'Add encrypted publisher Developer REST API tokens (userApiKeys) and programmatic short link records (apiShortLinks).',
    apply: (state) => {
      if (!Array.isArray(state.userApiKeys)) {
        state.userApiKeys = [];
      }
      if (!Array.isArray(state.apiShortLinks)) {
        state.apiShortLinks = [];
      }
    },
  },
  {
    version: 5,
    id: '005_user_auth_wallets_upi_bank_withdrawals_support',
    description:
      'Add authoritative user accounts, user sessions, wallets, ledger transactions, multi-UPI, AES-256-GCM bank accounts, withdrawals, payout records, shortLink stats, and support tickets.',
    apply: (state) => {
      if (!Array.isArray(state.users)) state.users = [];
      if (!Array.isArray(state.userSessions)) state.userSessions = [];
      if (!Array.isArray(state.passwordResets)) state.passwordResets = [];
      if (!Array.isArray(state.userWallets)) state.userWallets = [];
      if (!Array.isArray(state.walletTransactions)) state.walletTransactions = [];
      if (!Array.isArray(state.upiAccounts)) state.upiAccounts = [];
      if (!Array.isArray(state.bankAccounts)) state.bankAccounts = [];
      if (!Array.isArray(state.withdrawals)) state.withdrawals = [];
      if (!Array.isArray(state.payoutTransactions)) state.payoutTransactions = [];
      if (!Array.isArray(state.linkClicks)) state.linkClicks = [];
      if (!Array.isArray(state.supportTickets)) state.supportTickets = [];
      if (!Array.isArray(state.supportMessages)) state.supportMessages = [];

      // Backfill username on existing admin accounts safely without altering credentials
      if (Array.isArray(state.adminAccounts)) {
        const envAdminUsername = process.env.ADMIN_USERNAME?.trim().toLowerCase();
        const usedUsernames = new Set(
          state.adminAccounts
            .map((a) => a.username?.trim().toLowerCase())
            .filter(Boolean)
        );
        for (const acc of state.adminAccounts) {
          if (!acc.username) {
            const base =
              envAdminUsername ||
              acc.email
                .split('@')[0]
                .toLowerCase()
                .replace(/[^a-z0-9_.-]/g, '') ||
              'admin';
            let candidate = base;
            let suffix = 1;
            while (usedUsernames.has(candidate)) {
              candidate = `${base}${suffix}`;
              suffix += 1;
            }
            acc.username = candidate;
            usedUsernames.add(candidate);
          }
        }
      }

      // Normalize existing apiShortLinks click/earnings counters cleanly
      if (Array.isArray(state.apiShortLinks)) {
        for (const link of state.apiShortLinks) {
          if (typeof link.totalClicks !== 'number') link.totalClicks = 0;
          if (typeof link.eligibleClicks !== 'number') link.eligibleClicks = 0;
          if (typeof link.invalidClicks !== 'number') link.invalidClicks = 0;
          if (typeof link.earningsPaise !== 'number') link.earningsPaise = 0;
          if (typeof link.hasPassword !== 'boolean') link.hasPassword = false;
        }
      }

      if (state.websiteSettings) {
        if (state.websiteSettings.logoUrl === undefined) state.websiteSettings.logoUrl = '';
        if (typeof state.websiteSettings.maxWithdrawalPaise !== 'number') {
          state.websiteSettings.maxWithdrawalPaise = 500000;
        }
        if (typeof state.websiteSettings.upiWithdrawalEnabled !== 'boolean') {
          state.websiteSettings.upiWithdrawalEnabled = true;
        }
        if (typeof state.websiteSettings.bankWithdrawalEnabled !== 'boolean') {
          state.websiteSettings.bankWithdrawalEnabled = true;
        }
        if (typeof state.websiteSettings.clickRatePaise !== 'number') {
          state.websiteSettings.clickRatePaise = 30;
        }
      }
      if (state.paymentSettings) {
        if (typeof state.paymentSettings.upiWithdrawalEnabled !== 'boolean') {
          state.paymentSettings.upiWithdrawalEnabled = true;
        }
        if (typeof state.paymentSettings.bankWithdrawalEnabled !== 'boolean') {
          state.paymentSettings.bankWithdrawalEnabled = true;
        }
      }
    },
  },
  {
    version: 6,
    id: '006_website_brand_logo_default',
    description: 'Set default brand logo URL in websiteSettings when not explicitly configured.',
    apply: (state) => {
      if (state.websiteSettings && !state.websiteSettings.logoUrl) {
        state.websiteSettings.logoUrl = '/assets/linkearn-logo.png';
      }
    },
  },
  {
    version: 7,
    id: '007_eight_step_redirect_settings',
    description: 'Configure 8-step redirect gate defaults (redirectStepsCount=8, redirectStepSeconds=5).',
    apply: (state) => {
      if (state.websiteSettings) {
        if (typeof state.websiteSettings.redirectStepsCount !== 'number') {
          state.websiteSettings.redirectStepsCount = 8;
        }
        if (typeof state.websiteSettings.redirectStepSeconds !== 'number') {
          state.websiteSettings.redirectStepSeconds = 5;
        }
      }
    },
  },
  {
    version: 8,
    id: '008_redirect_funnel_ads_and_file_links',
    description:
      'Initialize per-step 8-page redirect configurations, final download page config, redirect ads, funnel analytics logs, flow sessions, and file short-link synchronization.',
    apply: (state) => {
      state.redirectStepConfigs = normalizeStepConfigs(state.redirectStepConfigs);
      state.finalDownloadConfig = state.finalDownloadConfig
        ? { ...DEFAULT_FINAL_DOWNLOAD_CONFIG, ...state.finalDownloadConfig }
        : { ...DEFAULT_FINAL_DOWNLOAD_CONFIG };
      if (!Array.isArray(state.redirectAds)) state.redirectAds = [];
      if (!Array.isArray(state.redirectVisitLogs)) state.redirectVisitLogs = [];
      if (!Array.isArray(state.redirectFlowSessions)) state.redirectFlowSessions = [];
      if (!Array.isArray(state.apiShortLinks)) state.apiShortLinks = [];
      if (!Array.isArray(state.uploadedFiles)) state.uploadedFiles = [];

      const existingLinkCodes = new Set(state.apiShortLinks.map((l) => l.shortCode));
      for (const link of state.apiShortLinks) {
        if (!link.targetType) link.targetType = link.fileId ? 'file' : 'url';
        if (typeof link.shareCount !== 'number') link.shareCount = 0;
        if (typeof link.downloadCount !== 'number') link.downloadCount = 0;
      }

      for (const file of state.uploadedFiles) {
        if (typeof file.shareCount !== 'number') file.shareCount = 0;
        if (typeof file.shortLinkDeleted !== 'boolean') file.shortLinkDeleted = false;
        if (!file.shortLinkDeleted && !existingLinkCodes.has(file.shortCode)) {
          state.apiShortLinks.push({
            shortCode: file.shortCode,
            ownerId: file.ownerId,
            destinationUrl: `/download/${file.shortCode}`,
            title: file.originalName || file.sanitizedName || `File ${file.shortCode}`,
            targetType: 'file',
            fileId: file.fileId,
            fileName: file.originalName,
            fileSizeBytes: file.sizeBytes,
            status: file.status === 'quarantined' || file.status === 'disabled' ? 'disabled' : file.status,
            source: 'file_upload',
            hasPassword: file.hasPassword,
            expiresAt: file.expiresAt,
            totalClicks: file.downloadCount || 0,
            eligibleClicks: file.eligibleDownloads || 0,
            invalidClicks: file.blockedDownloads || 0,
            shareCount: file.shareCount || 0,
            downloadCount: file.downloadCount || 0,
            earningsPaise: file.earningsPaise || 0,
            createdAt: file.createdAt,
            updatedAt: file.updatedAt,
          });
          existingLinkCodes.add(file.shortCode);
        }
      }
    },
  },
  {
    version: 9,
    id: '009_site_ads_and_homepage_brand_copy',
    description:
      'Backfill editable homepage headline, subtitle, daily earning highlight ("Up to ₹3,000/day"), and multi-surface site ad placements.',
    apply: (state) => {
      if (state.websiteSettings) {
        if (!state.websiteSettings.heroHeadline) {
          state.websiteSettings.heroHeadline =
            'Turn links and permitted files into instant INR revenue.';
        }
        if (!state.websiteSettings.heroSubtitle) {
          state.websiteSettings.heroSubtitle =
            'Create protected short links, upload shareable files, and track verified clicks & downloads with instant INR payouts.';
        }
        if (!state.websiteSettings.dailyEarningHighlight) {
          state.websiteSettings.dailyEarningHighlight = 'Up to ₹3,000/day';
        }
      }
      if (Array.isArray(state.redirectAds)) {
        for (const ad of state.redirectAds) {
          if (!Array.isArray(ad.placements) || ad.placements.length === 0) {
            const derived: Array<
              'home_mid' | 'public_pages' | 'user_dashboard' | 'global_footer' | 'redirect_steps' | 'final_page'
            > = [];
            if (Array.isArray(ad.assignedSteps) && ad.assignedSteps.length > 0) {
              derived.push('redirect_steps');
            }
            if (ad.showOnFinalPage) {
              derived.push('final_page');
            }
            ad.placements = derived;
          }
        }
      }
    },
  },
  {
    version: 10,
    id: '010_authorized_google_admin_email',
    description: 'Initialize authorized Google Sign-In Super Admin email allowlist.',
    apply: (state) => {
      if (
        !Array.isArray(state.authorizedGoogleAdminEmails) ||
        state.authorizedGoogleAdminEmails.length === 0
      ) {
        state.authorizedGoogleAdminEmails = ['avijit86259779@gmail.com'];
      }
    },
  },
  {
    version: 11,
    id: '011_contact_messages_inbox',
    description: 'Initialize persistent public /contact form inbox messages array.',
    apply: (state) => {
      if (!Array.isArray(state.contactMessages)) {
        state.contactMessages = [];
      }
    },
  },
  {
    version: 12,
    id: '012_currency_google_oauth_notifications',
    description:
      'Initialize site currency preference, no-code Google OAuth vault settings, and persistent user payment notifications.',
    apply: (state) => {
      if (state.websiteSettings) {
        state.websiteSettings.currency = 'INR';
      }
      if (!state.googleAuthSettings || typeof state.googleAuthSettings !== 'object') {
        state.googleAuthSettings = {
          enabled: false,
          configured: false,
          clientId: '',
          redirectUri: '',
        };
      }
      if (!Array.isArray(state.userNotifications)) {
        state.userNotifications = [];
      }
    },
  },
  {
    version: 13,
    id: '013_max_withdrawal_limit_default',
    description:
      'Set default maximum withdrawal limit per request to 5 units (500 minor units) and align uncustomized default minimum threshold.',
    apply: (state) => {
      if (state.websiteSettings) {
        if (
          typeof state.websiteSettings.maxWithdrawalPaise !== 'number' ||
          state.websiteSettings.maxWithdrawalPaise === 500000
        ) {
          state.websiteSettings.maxWithdrawalPaise = 500;
        }
        if (
          typeof state.websiteSettings.minWithdrawalPaise !== 'number' ||
          state.websiteSettings.minWithdrawalPaise === 10000 ||
          state.websiteSettings.minWithdrawalPaise > state.websiteSettings.maxWithdrawalPaise
        ) {
          state.websiteSettings.minWithdrawalPaise = Math.min(
            100,
            state.websiteSettings.maxWithdrawalPaise
          );
        }
      }
      if (state.paymentSettings) {
        if (
          typeof state.paymentSettings.maxDailyWithdrawalPaise !== 'number' ||
          state.paymentSettings.maxDailyWithdrawalPaise === 500000
        ) {
          state.paymentSettings.maxDailyWithdrawalPaise =
            state.websiteSettings?.maxWithdrawalPaise ?? 500;
        }
        if (
          typeof state.paymentSettings.minWithdrawalPaise !== 'number' ||
          state.paymentSettings.minWithdrawalPaise === 10000 ||
          state.paymentSettings.minWithdrawalPaise > state.paymentSettings.maxDailyWithdrawalPaise
        ) {
          state.paymentSettings.minWithdrawalPaise =
            state.websiteSettings?.minWithdrawalPaise ?? 100;
        }
      }
    },
  },
  {
    version: 14,
    id: '014_daily_withdrawal_limit_per_user',
    description:
      'Initialize per-user daily withdrawal limit default to 3,000 units (300000 minor units) and align paymentSettings.maxDailyWithdrawalPaise.',
    apply: (state) => {
      if (state.websiteSettings) {
        if (
          typeof state.websiteSettings.dailyWithdrawalLimitPaise !== 'number' ||
          state.websiteSettings.dailyWithdrawalLimitPaise <= 0
        ) {
          state.websiteSettings.dailyWithdrawalLimitPaise = 300000;
        }
      }
      if (state.paymentSettings) {
        state.paymentSettings.maxDailyWithdrawalPaise =
          state.websiteSettings?.dailyWithdrawalLimitPaise ?? 300000;
      }
    },
  },
  {
    version: 15,
    id: '015_inr_only_5000_daily_limit',
    description:
      'Enforce INR (₹) as the sole platform currency and set default withdrawal limits to ₹100 min (10000 paise), ₹5,000 max per request (500000 paise), and ₹5,000 daily limit (500000 paise).',
    apply: (state) => {
      if (state.websiteSettings) {
        state.websiteSettings.currency = 'INR';
        if (
          typeof state.websiteSettings.heroHeadline === 'string' &&
          /\bUSD\b/i.test(state.websiteSettings.heroHeadline)
        ) {
          state.websiteSettings.heroHeadline = state.websiteSettings.heroHeadline.replace(/\bUSD\b/gi, 'INR');
        }
        if (
          typeof state.websiteSettings.heroSubtitle === 'string' &&
          /\bUSD\b/i.test(state.websiteSettings.heroSubtitle)
        ) {
          state.websiteSettings.heroSubtitle = state.websiteSettings.heroSubtitle.replace(/\bUSD\b/gi, 'INR');
        }
        if (
          typeof state.websiteSettings.dailyEarningHighlight === 'string' &&
          /\$/.test(state.websiteSettings.dailyEarningHighlight)
        ) {
          state.websiteSettings.dailyEarningHighlight = 'Up to ₹3,000/day';
        }
        if (
          typeof state.websiteSettings.minWithdrawalPaise !== 'number' ||
          state.websiteSettings.minWithdrawalPaise <= 0 ||
          state.websiteSettings.minWithdrawalPaise === 100
        ) {
          state.websiteSettings.minWithdrawalPaise = 10000;
        }
        if (
          typeof state.websiteSettings.maxWithdrawalPaise !== 'number' ||
          state.websiteSettings.maxWithdrawalPaise <= 0 ||
          state.websiteSettings.maxWithdrawalPaise === 500
        ) {
          state.websiteSettings.maxWithdrawalPaise = 500000;
        }
        if (
          typeof state.websiteSettings.dailyWithdrawalLimitPaise !== 'number' ||
          state.websiteSettings.dailyWithdrawalLimitPaise <= 0 ||
          state.websiteSettings.dailyWithdrawalLimitPaise === 300000
        ) {
          state.websiteSettings.dailyWithdrawalLimitPaise = 500000;
        }
      }
      if (state.paymentSettings) {
        state.paymentSettings.minWithdrawalPaise =
          state.websiteSettings?.minWithdrawalPaise ?? 10000;
        state.paymentSettings.maxDailyWithdrawalPaise =
          state.websiteSettings?.dailyWithdrawalLimitPaise ?? 500000;
      }
      if (Array.isArray(state.userWallets)) {
        for (const w of state.userWallets) {
          w.currency = 'INR';
        }
      }
    },
  },
  {
    version: 16,
    id: '016_default_200_inr_cpm_rate',
    description:
      'Set default platform CPM payout rate to ₹200.00 per 1,000 valid clicks/downloads (20000 paise) and ₹0.20 per valid completion (20 paise) when untouched legacy defaults are present.',
    apply: (state) => {
      if (state.websiteSettings) {
        if (
          typeof state.websiteSettings.clickRatePaise !== 'number' ||
          state.websiteSettings.clickRatePaise <= 0 ||
          state.websiteSettings.clickRatePaise === 30
        ) {
          state.websiteSettings.clickRatePaise = 20;
        }
      }
      if (state.adSettings) {
        if (
          typeof state.adSettings.globalCpmPaise !== 'number' ||
          state.adSettings.globalCpmPaise <= 0 ||
          state.adSettings.globalCpmPaise === 30000
        ) {
          state.adSettings.globalCpmPaise = 20000;
        }
        if (!state.adSettings.countryRatesPaise) {
          state.adSettings.countryRatesPaise = {};
        }
        if (
          typeof state.adSettings.countryRatesPaise.IN !== 'number' ||
          state.adSettings.countryRatesPaise.IN <= 0 ||
          state.adSettings.countryRatesPaise.IN === 25000
        ) {
          state.adSettings.countryRatesPaise.IN = 20000;
        }
        if (
          typeof state.adSettings.countryRatesPaise.GLOBAL !== 'number' ||
          state.adSettings.countryRatesPaise.GLOBAL <= 0 ||
          state.adSettings.countryRatesPaise.GLOBAL === 30000
        ) {
          state.adSettings.countryRatesPaise.GLOBAL = state.adSettings.globalCpmPaise || 20000;
        }
      }
    },
  },
  {
    version: 17,
    id: '017_transparent_png_brand_logo',
    description:
      'Upgrade untouched legacy WebP brand logo defaults to the transparent PNG /assets/linkearn-logo.png while keeping custom admin logos intact.',
    apply: (state) => {
      if (state.websiteSettings) {
        const currentLogo = (state.websiteSettings.logoUrl || '').trim();
        if (
          !currentLogo ||
          currentLogo === 'https://i.ibb.co/wNXsQkK8/Picsart-26-11-24-21-07-53-933.webp' ||
          currentLogo === 'https://i.ibb.co/6R7jnVmm/Screenshot-20261202-222935.webp'
        ) {
          state.websiteSettings.logoUrl = '/assets/linkearn-logo.png';
        }
      }
    },
  },
  {
    version: 18,
    id: '018_domain_linkearn_qd_je_and_shortlink_only_ads',
    description:
      'Set canonical website domain to linkearn.qd.je, ensure LinkEarn branding spelling, and restrict partner ad placements exclusively to short-link redirect steps and final download pages.',
    apply: (state) => {
      if (state.websiteSettings) {
        const currentName = String(state.websiteSettings.siteName || '').trim();
        if (!currentName || /^linkeam$/i.test(currentName)) {
          state.websiteSettings.siteName = 'LinkEarn';
        }
        state.websiteSettings.siteDomain = normalizeSiteDomain(
          state.websiteSettings.siteDomain,
          DEFAULT_SITE_DOMAIN
        );
      }
      if (Array.isArray(state.redirectAds)) {
        for (const ad of state.redirectAds) {
          const kept = filterShortLinkPlacements(ad.placements);
          if (
            Array.isArray(ad.assignedSteps) &&
            ad.assignedSteps.length > 0 &&
            !kept.includes('redirect_steps')
          ) {
            kept.push('redirect_steps');
          }
          if (ad.showOnFinalPage && !kept.includes('final_page')) {
            kept.push('final_page');
          }
          if (kept.length === 0) {
            kept.push('redirect_steps', 'final_page');
            if (!Array.isArray(ad.assignedSteps) || ad.assignedSteps.length === 0) {
              ad.assignedSteps = [1, 2, 3, 4, 5, 6, 7, 8];
            }
            ad.showOnFinalPage = true;
          }
          ad.placements = kept;
        }
      }
    },
  },
  {
    version: 19,
    id: '019_transparent_hd_linkearn_logo_and_icon',
    description:
      'Upgrade white-box screenshot ibb.co logo and favicon URLs to crisp transparent HD LinkEarn assets while preserving any custom admin-uploaded brand assets.',
    apply: (state) => {
      if (!state.websiteSettings) return;
      const legacyUrls = new Set([
        'https://i.ibb.co/wNXsQkK8/Picsart-26-11-24-21-07-53-933.webp',
        'https://i.ibb.co/6R7jnVmm/Screenshot-20261202-222935.webp',
        'https://i.ibb.co/1tWp9BL4/Screenshot-20261203-224940.webp',
        'https://i.ibb.co/MDp4vkKj/Screenshot-20261203-232746.webp',
      ]);
      const rawLogo = String(state.websiteSettings.logoUrl || '').trim();
      const rawFavicon = String(state.websiteSettings.faviconUrl || '').trim();
      const logoWasLegacy = !rawLogo || legacyUrls.has(rawLogo);
      if (logoWasLegacy) {
        state.websiteSettings.logoUrl = '/assets/linkearn-logo.png';
      }
      if (
        !rawFavicon ||
        legacyUrls.has(rawFavicon) ||
        (logoWasLegacy && rawFavicon === rawLogo)
      ) {
        state.websiteSettings.faviconUrl = '/assets/linkearn-icon.png';
      }
    },
  },
  {
    version: 20,
    id: '020_reclean_env_seeded_legacy_brand_urls',
    description:
      'Clean persisted legacy screenshot logo/favicon URLs seeded by environment fallbacks back to transparent HD LinkEarn assets.',
    apply: (state) => {
      if (!state.websiteSettings) return;
      const rawLogo = String(state.websiteSettings.logoUrl || '').trim();
      const rawFavicon = String(state.websiteSettings.faviconUrl || '').trim();
      if (!rawLogo || isLegacyBrandUrl(rawLogo)) {
        state.websiteSettings.logoUrl = '/assets/linkearn-logo.png';
      }
      if (!rawFavicon || isLegacyBrandUrl(rawFavicon)) {
        state.websiteSettings.faviconUrl = '/assets/linkearn-icon.png';
      }
    },
  },
  {
    version: 21,
    id: '021_ad_slot_order_and_gmail_persistence',
    description:
      'Ensure sequential Slot 1..N ordering on short-link advertisements and normalize LinkEarn brand & domain.',
    apply: (state) => {
      if (state.websiteSettings) {
        const currentSite = String(state.websiteSettings.siteName || '').trim();
        if (!currentSite || /^linkeam$/i.test(currentSite)) {
          state.websiteSettings.siteName = 'LinkEarn';
        }
        const currentDomain = normalizeSiteDomain(state.websiteSettings.siteDomain);
        state.websiteSettings.siteDomain =
          !currentDomain || currentDomain === 'linkeam.qd.je'
            ? DEFAULT_SITE_DOMAIN
            : currentDomain;
      }
      if (Array.isArray(state.redirectAds)) {
        state.redirectAds.sort((a, b) => {
          const ao = typeof a.slotOrder === 'number' && a.slotOrder > 0 ? a.slotOrder : Number.MAX_SAFE_INTEGER;
          const bo = typeof b.slotOrder === 'number' && b.slotOrder > 0 ? b.slotOrder : Number.MAX_SAFE_INTEGER;
          if (ao !== bo) return ao - bo;
          return Date.parse(a.createdAt || '') - Date.parse(b.createdAt || '');
        });
        state.redirectAds.forEach((ad, idx) => {
          ad.slotOrder = idx + 1;
          ad.placements = filterShortLinkPlacements(ad.placements);
        });
      }
    },
  },
];

export function runVaultMigrations(state: VaultDatabaseState): {
  changed: boolean;
  fromVersion: number;
  toVersion: number;
  appliedCount: number;
} {
  const startVersion = Number(state.schemaVersion || 0);
  if (!Array.isArray(state.appliedMigrations)) {
    state.appliedMigrations = [];
  }
  const appliedIds = new Set(state.appliedMigrations.map((m) => m.id));
  let appliedCount = 0;

  for (const step of MIGRATIONS) {
    if (startVersion < step.version || !appliedIds.has(step.id)) {
      step.apply(state);
      if (!appliedIds.has(step.id)) {
        state.appliedMigrations.push({
          version: step.version,
          id: step.id,
          description: step.description,
          appliedAt: new Date().toISOString(),
        });
        appliedIds.add(step.id);
      }
      appliedCount += 1;
    }
  }

  const changed = appliedCount > 0 || state.schemaVersion !== CURRENT_VAULT_SCHEMA_VERSION;
  state.schemaVersion = CURRENT_VAULT_SCHEMA_VERSION;
  return {
    changed,
    fromVersion: startVersion,
    toVersion: CURRENT_VAULT_SCHEMA_VERSION,
    appliedCount,
  };
}
