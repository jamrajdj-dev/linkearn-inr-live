import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AdPlatformSettings,
  AdSenseConfig,
  AdSenseFormat,
  AdSensePlacementConfig,
  AdSensePlacementKey,
  AdminAccountView,
  AdminOverviewMetrics,
  AdminRole,
  AdminSessionView,
  BankAccountSummary,
  ContactMessageRecord,
  FileDownloadEvent,
  FinalDownloadPageConfig,
  GoogleOAuthAdminView,
  IntegrationCategoryId,
  IntegrationConfigSummary,
  IntegrationHealthLog,
  PayoutTransactionRecord,
  PublicAdSenseConfig,
  PublicCaptchaConfig,
  PublicGoogleAuthConfig,
  RedirectAdvertisement,
  RedirectAnalyticsSummary,
  RedirectStepConfig,
  RedirectVisitLog,
  RegisteredUserView,
  SiteAdPlacement,
  SiteCurrency,
  SupportMessageRecord,
  SupportTicketSummary,
  UploadedFileRecord,
  UpiAccountSummary,
  UserDashboardStats,
  UserNotificationRecord,
  UserWalletSummary,
  WalletTransactionRecord,
  WebhookEventRecord,
  WithdrawalRecord,
} from '../types/linkearn.ts';
import {
  formatCurrency,
} from '../lib/core/economics.ts';
import {
  computeEffectiveClickPaise,
  isIpDailyCapExceeded,
  isIpShortCodeCooldownActive,
} from '../lib/core/trafficRules.ts';
import {
  DEFAULT_FINAL_DOWNLOAD_CONFIG,
  DEFAULT_REDIRECT_STEP_CONFIGS,
  getEnabledSteps,
  normalizeStepConfigs,
} from '../lib/core/redirectConfig.ts';
import {
  maskBankAccountNumber,
  sumDailyNonRejectedWithdrawals,
  validateBankAccountNumber,
  validateEmailAddress,
  validateFullName,
  validateIfscCode,
  validateMobileNumber,
  validateUpiVpa,
  validateUsername,
  validateWithdrawalBounds,
  type UpiProviderApp,
} from '../lib/core/accountValidators.ts';
import { validateGoogleOAuthRedirectUri } from '../lib/core/googleOAuthConfig.ts';
import { isLegacyBrandUrl, isValidBrandLogoUrl } from '../lib/core/brandLogoValidator.ts';
import {
  DEFAULT_SITE_DOMAIN,
  filterShortLinkPlacements,
  isShortLinkSiteAdPlacement,
  normalizeSiteDomain,
} from '../lib/core/adRouteGuard.ts';
import {
  CURRENT_VAULT_SCHEMA_VERSION,
  runVaultMigrations,
  type VaultMigrationRecord,
} from './migrations.ts';
import { resolveVaultDir } from './storagePaths.ts';
import {
  decryptSecret,
  encryptSecret,
  hashAdminPassword,
  maskSecretValue,
  timingSafeEqualsString,
  validateStrongPassword,
  verifyAdminPassword,
  verifyTotpCode,
} from './cryptoVault.ts';

export const DEFAULT_BRAND_LOGO_URL = '/assets/linkearn-logo.png';
export const DEFAULT_BRAND_ICON_URL = '/assets/linkearn-icon.png';

export const DEFAULT_AUTHORIZED_GOOGLE_ADMIN_EMAIL = 'avijit86259779@gmail.com';

export function normalizeAccountEmail(email: string): string {
  const clean = String(email || '').trim().toLowerCase();
  const atIdx = clean.lastIndexOf('@');
  if (atIdx <= 0) return clean;
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);
  if (domain === 'googlemail.com') {
    return `${local}@gmail.com`;
  }
  return clean;
}

export { isValidBrandLogoUrl };

export interface StoredBrandAsset {
  key: string;
  mimeType: string;
  dataBase64: string;
  updatedAt: string;
}

export interface StoredAdminAccount {
  id: string;
  name: string;
  username: string;
  email: string;
  passwordHash: string;
  role: AdminRole;
  twoFactorEnabled: boolean;
  twoFactorSecretEnc?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
}

export interface StoredAdminSession {
  sessionId: string;
  tokenHash: string;
  adminId: string;
  email: string;
  role: AdminRole;
  ipHash: string;
  userAgent: string;
  createdAt: string;
  expiresAt: string;
  revoked: boolean;
}

export interface StoredIntegrationConfig {
  id: string;
  category: IntegrationCategoryId;
  providerId: string;
  name: string;
  enabled: boolean;
  environment: 'test' | 'live';
  publicConfig: Record<string, string>;
  encryptedSecrets: Record<string, string>;
  maskedSecrets: Record<string, string>;
  lastTestStatus: 'untested' | 'ok' | 'error';
  lastTestedAt?: string;
  lastError?: string;
  updatedAt: string;
}

export interface LoginAttemptRecord {
  attemptId: string;
  email: string;
  ipHash: string;
  success: boolean;
  reason: string;
  createdAt: string;
}

export interface AdminAuditRecord {
  logId: string;
  actorId: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt: string;
}

export interface ServerStorageSettings {
  activeProvider: 'local_private' | 'r2' | 's3' | 'b2' | 'supabase';
  maxFileSizeMb: number;
  defaultUserQuotaMb: number;
  allowedExtraExtensions: string[];
  downloadCountdownSeconds: number;
}

export interface ServerWebsiteSettings {
  siteName: string;
  siteDomain: string;
  tagline: string;
  heroHeadline: string;
  heroSubtitle: string;
  dailyEarningHighlight: string;
  logoUrl: string;
  faviconUrl: string;
  currency: SiteCurrency;
  defaultRedirectSeconds: number;
  redirectStepsCount: number;
  redirectStepSeconds: number;
  downloadCountdownSeconds: number;
  minWithdrawalPaise: number;
  maxWithdrawalPaise: number;
  dailyWithdrawalLimitPaise: number;
  upiWithdrawalEnabled: boolean;
  bankWithdrawalEnabled: boolean;
  clickRatePaise: number;
  platformCommissionPct: number;
  referralCommissionPct: number;
  referralEnabled: boolean;
  registrationEnabled: boolean;
  requireRegistrationApproval: boolean;
  maintenanceMode: boolean;
  supportEmail: string;
  whatsappUrl: string;
  telegramUrl: string;
  announcementBanner: string;
  seoTitle: string;
  seoDescription: string;
  adsensePublisherId: string;
}

export interface ServerEmailSettings {
  provider: 'none' | 'smtp' | 'resend' | 'sendgrid' | 'mailgun';
  fromName: string;
  fromEmail: string;
  templates: {
    welcomeSubject: string;
    verificationSubject: string;
    passwordResetSubject: string;
    withdrawalSubject: string;
  };
}

export interface ServerPaymentSettings {
  provider: 'manual_upi' | 'razorpay' | 'cashfree';
  mode: 'test' | 'live';
  minWithdrawalPaise: number;
  maxDailyWithdrawalPaise: number;
  upiWithdrawalEnabled: boolean;
  bankWithdrawalEnabled: boolean;
}

export interface StoredUserApiKey {
  keyId: string;
  ownerId: string;
  ownerEmail: string;
  tokenHash: string;
  encryptedToken: string;
  maskedToken: string;
  active: boolean;
  createdAt: string;
  lastUsedAt?: string;
}

export interface StoredApiShortLink {
  shortCode: string;
  ownerId: string;
  ownerEmail?: string;
  destinationUrl: string;
  title: string;
  targetType?: 'url' | 'file';
  fileId?: string;
  fileName?: string;
  fileSizeBytes?: number;
  status: 'active' | 'paused' | 'disabled' | 'expired';
  source: 'dashboard' | 'developer_api' | 'quick_link' | 'file_upload';
  hasPassword?: boolean;
  passwordHash?: string;
  expiresAt?: string;
  totalClicks?: number;
  eligibleClicks?: number;
  invalidClicks?: number;
  shareCount?: number;
  downloadCount?: number;
  earningsPaise?: number;
  createdAt: string;
  updatedAt?: string;
}

export interface StoredRedirectFlowSession {
  sessionId: string;
  shortCode: string;
  targetType: 'url' | 'file';
  ownerId: string;
  destinationUrl: string;
  fileId?: string;
  title: string;
  currentStep: number;
  stepStartedAt: number;
  completedSteps: number[];
  completed: boolean;
  completedAt?: number;
  expiresAt: number;
  fraudStatus: 'valid' | 'duplicate' | 'bot_blocked';
  fraudReason: string | null;
  isEligible: boolean;
  rewardCredited: boolean;
  adImpressionsRecordedSteps: number[];
  createdAt: string;
}

export interface StoredRegisteredUser {
  id: string;
  fullName: string;
  username: string;
  email: string;
  mobileNumber: string;
  passwordHash: string;
  avatarUrl?: string;
  referralCode: string;
  referredByUid?: string;
  firebaseUid?: string;
  historicalIds?: string[];
  status: 'active' | 'suspended' | 'blocked' | 'deleted';
  emailVerified: boolean;
  twoFactorEnabled: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
}

export interface StoredUserSession {
  sessionId: string;
  tokenHash: string;
  userId: string;
  ipHash: string;
  userAgent: string;
  rememberMe: boolean;
  createdAt: string;
  expiresAt: string;
  revoked: boolean;
}

export interface StoredPasswordReset {
  resetId: string;
  userId: string;
  tokenHash: string;
  createdAt: string;
  expiresAt: string;
  used: boolean;
}

export interface StoredUserWallet {
  walletId: string;
  userId: string;
  userEmail?: string;
  currency: SiteCurrency;
  availableBalancePaise: number;
  pendingBalancePaise: number;
  totalEarningsPaise: number;
  totalWithdrawalsPaise: number;
  todayEarningsPaise: number;
  todayDate: string;
  referralEarningsPaise: number;
  updatedAt: string;
}

export interface StoredWalletTransaction {
  transactionId: string;
  userId: string;
  userEmail: string;
  amountPaise: number;
  direction: 'credit' | 'debit';
  type: WalletTransactionRecord['type'];
  status: WalletTransactionRecord['status'];
  reference: string;
  note: string;
  balanceAfterPaise: number;
  createdAt: string;
}

export interface StoredUpiAccount {
  upiAccountId: string;
  userId: string;
  accountHolderName: string;
  upiId: string;
  provider: UpiProviderApp;
  verificationStatus: 'pending' | 'verified' | 'rejected';
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StoredBankAccount {
  bankAccountId: string;
  userId: string;
  accountHolderName: string;
  bankName: string;
  accountNumberEnc: string;
  maskedAccountNumber: string;
  ifscCode: string;
  accountType: 'Savings' | 'Current';
  branchName: string;
  verificationStatus: 'pending' | 'verified' | 'rejected';
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StoredLinkClick {
  clickId: string;
  shortCode: string;
  ownerId: string;
  status: 'valid' | 'invalid' | 'duplicate' | 'bot_blocked';
  device: string;
  browser: string;
  country: string;
  earnedPaise: number;
  ipHash: string;
  createdAt: string;
}

export interface StoredSupportTicket {
  ticketId: string;
  userId: string;
  userEmail: string;
  userName: string;
  subject: string;
  category: SupportTicketSummary['category'];
  priority: SupportTicketSummary['priority'];
  status: SupportTicketSummary['status'];
  createdAt: string;
  updatedAt: string;
}

export interface StoredGoogleAuthSettings {
  enabled: boolean;
  configured: boolean;
  clientId: string;
  redirectUri?: string;
  clientSecretEnc?: string;
  maskedClientSecret?: string;
  updatedAt?: string;
}

export interface VaultDatabaseState {
  schemaVersion: number;
  appliedMigrations: VaultMigrationRecord[];
  adminSetupLocked: boolean;
  authorizedGoogleAdminEmails: string[];
  adminAccounts: StoredAdminAccount[];
  adminSessions: StoredAdminSession[];
  loginAttempts: LoginAttemptRecord[];
  integrations: StoredIntegrationConfig[];
  integrationHealthLogs: IntegrationHealthLog[];
  uploadedFiles: UploadedFileRecord[];
  downloadEvents: FileDownloadEvent[];
  webhookEvents: WebhookEventRecord[];
  auditLogs: AdminAuditRecord[];
  userApiKeys: StoredUserApiKey[];
  apiShortLinks: StoredApiShortLink[];
  users: StoredRegisteredUser[];
  userSessions: StoredUserSession[];
  passwordResets: StoredPasswordReset[];
  userWallets: StoredUserWallet[];
  walletTransactions: StoredWalletTransaction[];
  upiAccounts: StoredUpiAccount[];
  bankAccounts: StoredBankAccount[];
  withdrawals: WithdrawalRecord[];
  payoutTransactions: PayoutTransactionRecord[];
  linkClicks: StoredLinkClick[];
  supportTickets: StoredSupportTicket[];
  supportMessages: SupportMessageRecord[];
  contactMessages: ContactMessageRecord[];
  userNotifications: UserNotificationRecord[];
  redirectStepConfigs: RedirectStepConfig[];
  finalDownloadConfig: FinalDownloadPageConfig;
  redirectAds: RedirectAdvertisement[];
  defaultPartnerAdsSeeded?: boolean;
  redirectVisitLogs: RedirectVisitLog[];
  redirectFlowSessions: StoredRedirectFlowSession[];
  storageSettings: ServerStorageSettings;
  websiteSettings: ServerWebsiteSettings;
  emailSettings: ServerEmailSettings;
  paymentSettings: ServerPaymentSettings;
  adSettings: AdPlatformSettings;
  adsenseConfig: AdSenseConfig;
  googleAuthSettings: StoredGoogleAuthSettings;
  brandAssets?: Record<string, StoredBrandAsset>;
}

const ADSENSE_PLACEMENT_KEYS: AdSensePlacementKey[] = [
  'header_banner',
  'homepage',
  'dashboard_top',
  'user_dashboard',
  'upload_page',
  'short_link_page',
  'redirect_step_1',
  'redirect_step_2',
  'redirect_step_3',
  'redirect_step_4',
  'redirect_step_5',
  'redirect_step_6',
  'redirect_step_7',
  'redirect_step_8',
  'final_download_page',
  'footer_banner',
];

const ADSENSE_PLACEMENT_LABELS: Record<AdSensePlacementKey, string> = {
  header_banner: 'Header Banner',
  homepage: 'Homepage Banner',
  dashboard_top: 'Dashboard Top',
  user_dashboard: 'Dashboard Bottom',
  upload_page: 'Upload Page',
  short_link_page: 'Short Link Pages',
  redirect_step_1: 'Redirect Step 1 Banner',
  redirect_step_2: 'Redirect Step 2 Banner',
  redirect_step_3: 'Redirect Step 3 Banner',
  redirect_step_4: 'Redirect Step 4 Banner',
  redirect_step_5: 'Redirect Step 5 Banner',
  redirect_step_6: 'Redirect Step 6 Banner',
  redirect_step_7: 'Redirect Step 7 Banner',
  redirect_step_8: 'Redirect Step 8 Banner',
  final_download_page: 'Download Page Banner',
  footer_banner: 'Footer Banner',
};

function createDefaultAdSenseConfig(): AdSenseConfig {
  const placements = {} as Record<AdSensePlacementKey, AdSensePlacementConfig>;
  for (const key of ADSENSE_PLACEMENT_KEYS) {
    placements[key] = {
      enabled: false,
      adUnitId: '',
      responsive: true,
      adFormat: 'auto',
      visibleDesktop: true,
      visibleMobile: true,
      label: ADSENSE_PLACEMENT_LABELS[key],
    };
  }
  return {
    enabled: false,
    publisherId: '',
    autoAdsEnabled: false,
    consentNoticeEnabled: false,
    consentMessage:
      'Google AdSense uses cookies to personalize ads and support free LinkEarn downloads.',
    adsTxtCustomEntry: '',
    placements,
    updatedAt: new Date(0).toISOString(),
  };
}

function normalizeAdSenseConfig(raw?: Partial<AdSenseConfig> | null): AdSenseConfig {
  const base = createDefaultAdSenseConfig();
  const rawPlacements = raw?.placements || ({} as Partial<Record<AdSensePlacementKey, Partial<AdSensePlacementConfig>>>);
  const normalizedPlacements = {} as Record<AdSensePlacementKey, AdSensePlacementConfig>;
  const validFormats = new Set<AdSenseFormat>(['auto', 'horizontal', 'rectangle', 'vertical', 'fluid']);

  for (const key of ADSENSE_PLACEMENT_KEYS) {
    const incoming = rawPlacements[key];
    const def = base.placements[key];
    const fmt = incoming?.adFormat && validFormats.has(incoming.adFormat) ? incoming.adFormat : def.adFormat;
    normalizedPlacements[key] = {
      enabled: typeof incoming?.enabled === 'boolean' ? incoming.enabled : def.enabled,
      adUnitId: typeof incoming?.adUnitId === 'string' ? incoming.adUnitId.trim() : def.adUnitId,
      responsive: typeof incoming?.responsive === 'boolean' ? incoming.responsive : def.responsive,
      adFormat: fmt,
      visibleDesktop:
        typeof incoming?.visibleDesktop === 'boolean' ? incoming.visibleDesktop : def.visibleDesktop,
      visibleMobile:
        typeof incoming?.visibleMobile === 'boolean' ? incoming.visibleMobile : def.visibleMobile,
      label: ADSENSE_PLACEMENT_LABELS[key],
    };
  }

  return {
    enabled: Boolean(raw?.enabled),
    publisherId: typeof raw?.publisherId === 'string' ? raw.publisherId.trim() : base.publisherId,
    autoAdsEnabled: Boolean(raw?.autoAdsEnabled),
    consentNoticeEnabled: Boolean(raw?.consentNoticeEnabled),
    consentMessage:
      typeof raw?.consentMessage === 'string' && raw.consentMessage.trim()
        ? raw.consentMessage.trim().slice(0, 280)
        : base.consentMessage,
    adsTxtCustomEntry:
      typeof raw?.adsTxtCustomEntry === 'string' ? raw.adsTxtCustomEntry.trim().slice(0, 500) : '',
    placements: normalizedPlacements,
    updatedAt: typeof raw?.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : base.updatedAt,
  };
}

function createInitialState(): VaultDatabaseState {
  const initial: VaultDatabaseState = {
    schemaVersion: CURRENT_VAULT_SCHEMA_VERSION,
    appliedMigrations: [],
    adminSetupLocked: false,
    authorizedGoogleAdminEmails: [DEFAULT_AUTHORIZED_GOOGLE_ADMIN_EMAIL],
    adminAccounts: [],
    adminSessions: [],
    loginAttempts: [],
    integrations: [],
    integrationHealthLogs: [],
    uploadedFiles: [],
    downloadEvents: [],
    webhookEvents: [],
    auditLogs: [],
    userApiKeys: [],
    apiShortLinks: [],
    users: [],
    userSessions: [],
    passwordResets: [],
    userWallets: [],
    walletTransactions: [],
    upiAccounts: [],
    bankAccounts: [],
    withdrawals: [],
    payoutTransactions: [],
    linkClicks: [],
    supportTickets: [],
    supportMessages: [],
    contactMessages: [],
    userNotifications: [],
    redirectStepConfigs: normalizeStepConfigs(DEFAULT_REDIRECT_STEP_CONFIGS),
    finalDownloadConfig: { ...DEFAULT_FINAL_DOWNLOAD_CONFIG },
    redirectAds: [],
    defaultPartnerAdsSeeded: false,
    redirectVisitLogs: [],
    redirectFlowSessions: [],
    storageSettings: {
      activeProvider: 'local_private',
      maxFileSizeMb: 50,
      defaultUserQuotaMb: 500,
      allowedExtraExtensions: [],
      downloadCountdownSeconds: 10,
    },
    websiteSettings: {
      siteName: 'LinkEarn',
      siteDomain: DEFAULT_SITE_DOMAIN,
      tagline: 'Shorten • Share • Earn',
      heroHeadline: 'Turn links and permitted files into instant INR revenue.',
      heroSubtitle:
        'Create protected short links, upload shareable files, and track verified clicks & downloads with instant INR payouts.',
      dailyEarningHighlight: 'Up to ₹3,000/day',
      logoUrl: DEFAULT_BRAND_LOGO_URL,
      faviconUrl: DEFAULT_BRAND_ICON_URL,
      currency: 'INR',
      defaultRedirectSeconds: 10,
      redirectStepsCount: 8,
      redirectStepSeconds: 5,
      downloadCountdownSeconds: 10,
      minWithdrawalPaise: 10000,
      maxWithdrawalPaise: 500000,
      dailyWithdrawalLimitPaise: 500000,
      upiWithdrawalEnabled: true,
      bankWithdrawalEnabled: true,
      clickRatePaise: 20,
      platformCommissionPct: 30,
      referralCommissionPct: 10,
      referralEnabled: true,
      registrationEnabled: true,
      requireRegistrationApproval: false,
      maintenanceMode: false,
      supportEmail: 'support@linkearn.in',
      whatsappUrl: '',
      telegramUrl: '',
      announcementBanner: '',
      seoTitle: 'LinkEarn — URL Shortener & Upload-to-Short-Link Rewards Platform',
      seoDescription:
        'Shorten URLs or upload permitted files to generate protected short download links and earn verified INR rewards paid via UPI.',
      adsensePublisherId: '',
    },
    emailSettings: {
      provider: 'none',
      fromName: 'LinkEarn',
      fromEmail: 'no-reply@linkearn.in',
      templates: {
        welcomeSubject: 'Welcome to LinkEarn Publisher Network',
        verificationSubject: 'Verify your LinkEarn account email',
        passwordResetSubject: 'Reset your LinkEarn password',
        withdrawalSubject: 'LinkEarn UPI Withdrawal Update',
      },
    },
    paymentSettings: {
      provider: 'manual_upi',
      mode: 'test',
      minWithdrawalPaise: 10000,
      maxDailyWithdrawalPaise: 500000,
      upiWithdrawalEnabled: true,
      bankWithdrawalEnabled: true,
    },
    adSettings: {
      globalCpmPaise: 20000,
      countryRatesPaise: {
        IN: 20000,
        US: 75000,
        GB: 60000,
        BD: 20000,
        GLOBAL: 20000,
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
    },
    adsenseConfig: createDefaultAdSenseConfig(),
    googleAuthSettings: {
      enabled: false,
      configured: false,
      clientId: '',
      redirectUri: '',
    },
    brandAssets: {},
  };
  runVaultMigrations(initial);
  return initial;
}

export class VaultStore {
  readonly vaultDir: string;
  private readonly statePath: string;
  private readonly backupStatePath: string;
  private state: VaultDatabaseState;

  constructor(vaultDir = resolveVaultDir()) {
    this.vaultDir = vaultDir;
    this.statePath = path.join(this.vaultDir, 'state.json');
    this.backupStatePath = path.join(this.vaultDir, 'state.backup.json');
    fs.mkdirSync(this.vaultDir, { recursive: true, mode: 0o700 });
    this.state = this.loadState();
  }

  private parseStateFile(filePath: string): VaultDatabaseState | null {
    if (!fs.existsSync(filePath)) return null;
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      if (!raw.trim()) return null;
      const parsed = JSON.parse(raw) as Partial<VaultDatabaseState>;
      const base = createInitialState();
      return {
        ...base,
        ...parsed,
        storageSettings: { ...base.storageSettings, ...(parsed.storageSettings || {}) },
        websiteSettings: {
          ...base.websiteSettings,
          ...(parsed.websiteSettings || {}),
          faviconUrl:
            typeof parsed.websiteSettings?.faviconUrl === 'string'
              ? parsed.websiteSettings.faviconUrl
              : DEFAULT_BRAND_ICON_URL,
        },
        emailSettings: {
          ...base.emailSettings,
          ...(parsed.emailSettings || {}),
          templates: {
            ...base.emailSettings.templates,
            ...(parsed.emailSettings?.templates || {}),
          },
        },
        paymentSettings: { ...base.paymentSettings, ...(parsed.paymentSettings || {}) },
        adSettings: {
          ...base.adSettings,
          ...(parsed.adSettings || {}),
          countryRatesPaise: {
            ...base.adSettings.countryRatesPaise,
            ...(parsed.adSettings?.countryRatesPaise || {}),
          },
        },
        adsenseConfig: normalizeAdSenseConfig(parsed.adsenseConfig),
        redirectStepConfigs: normalizeStepConfigs(parsed.redirectStepConfigs),
        finalDownloadConfig: {
          ...base.finalDownloadConfig,
          ...(parsed.finalDownloadConfig || {}),
        },
        redirectAds: Array.isArray(parsed.redirectAds) ? parsed.redirectAds : [],
        defaultPartnerAdsSeeded: Boolean(parsed.defaultPartnerAdsSeeded),
        redirectVisitLogs: Array.isArray(parsed.redirectVisitLogs) ? parsed.redirectVisitLogs : [],
        redirectFlowSessions: Array.isArray(parsed.redirectFlowSessions)
          ? parsed.redirectFlowSessions
          : [],
        userNotifications: Array.isArray(parsed.userNotifications) ? parsed.userNotifications : [],
        googleAuthSettings: {
          enabled: Boolean(parsed.googleAuthSettings?.enabled),
          configured: Boolean(parsed.googleAuthSettings?.configured),
          clientId: String(parsed.googleAuthSettings?.clientId || ''),
          redirectUri:
            typeof parsed.googleAuthSettings?.redirectUri === 'string'
              ? parsed.googleAuthSettings.redirectUri
              : '',
          clientSecretEnc: parsed.googleAuthSettings?.clientSecretEnc,
          maskedClientSecret: parsed.googleAuthSettings?.maskedClientSecret,
          updatedAt: parsed.googleAuthSettings?.updatedAt,
        },
        authorizedGoogleAdminEmails:
          Array.isArray(parsed.authorizedGoogleAdminEmails) &&
          parsed.authorizedGoogleAdminEmails.length > 0
            ? parsed.authorizedGoogleAdminEmails
            : [DEFAULT_AUTHORIZED_GOOGLE_ADMIN_EMAIL],
        brandAssets:
          parsed.brandAssets && typeof parsed.brandAssets === 'object' && !Array.isArray(parsed.brandAssets)
            ? parsed.brandAssets
            : {},
      };
    } catch {
      return null;
    }
  }

  private loadState(): VaultDatabaseState {
    const primary = this.parseStateFile(this.statePath);
    const loaded = primary || this.parseStateFile(this.backupStatePath);
    if (!loaded) {
      const initial = createInitialState();
      this.persist(initial);
      return initial;
    }
    const migResult = runVaultMigrations(loaded);
    const consolidated = this.consolidateUsersByNormalizedEmail(loaded);
    if (!primary || migResult.changed || consolidated) {
      this.persist(loaded);
    }
    return loaded;
  }

  private persist(nextState = this.state): void {
    const serialized = JSON.stringify(nextState, null, 2);
    const tmpPath = `${this.statePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, serialized, { mode: 0o600 });
    fs.renameSync(tmpPath, this.statePath);

    try {
      const backupTmp = `${this.backupStatePath}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(backupTmp, serialized, { mode: 0o600 });
      fs.renameSync(backupTmp, this.backupStatePath);
    } catch {
      // Primary state.json succeeded; ignore transient backup copy error
    }
  }

  private findUserByAnyId(rawId: string, stateRef = this.state): StoredRegisteredUser | undefined {
    const cleanId = String(rawId || '').trim();
    if (!cleanId) return undefined;
    return stateRef.users.find(
      (u) =>
        u.status !== 'deleted' &&
        (u.id === cleanId ||
          u.firebaseUid === cleanId ||
          (Array.isArray(u.historicalIds) && u.historicalIds.includes(cleanId)))
    );
  }

  private getUserKnownIds(user: StoredRegisteredUser): Set<string> {
    const ids = new Set<string>([user.id]);
    if (user.firebaseUid) ids.add(user.firebaseUid);
    if (Array.isArray(user.historicalIds)) {
      for (const hid of user.historicalIds) {
        if (hid) ids.add(hid);
      }
    }
    return ids;
  }

  private findUserByNormalizedEmail(
    email?: string,
    stateRef = this.state
  ): StoredRegisteredUser | undefined {
    const cleanEmail = normalizeAccountEmail(email || '');
    if (!cleanEmail || !cleanEmail.includes('@')) return undefined;
    return stateRef.users.find(
      (u) => u.status !== 'deleted' && normalizeAccountEmail(u.email) === cleanEmail
    );
  }

  private getIdentityMatcher(rawId: string, emailHint?: string) {
    const cleanId = String(rawId || '').trim();
    const owner =
      (cleanId ? this.findUserByAnyId(cleanId) : undefined) ||
      this.findUserByNormalizedEmail(emailHint);
    const validIds = owner ? this.getUserKnownIds(owner) : new Set<string>(cleanId ? [cleanId] : []);
    if (cleanId) validIds.add(cleanId);
    const normalizedEmail = owner
      ? normalizeAccountEmail(owner.email)
      : normalizeAccountEmail(emailHint || '');
    return {
      canonicalUser: owner,
      canonicalId: owner?.id || cleanId,
      validIds,
      normalizedEmail,
      matchesOwner: (candidateId?: string, candidateEmail?: string) => {
        if (candidateId && validIds.has(candidateId)) return true;
        if (
          normalizedEmail &&
          candidateEmail &&
          normalizeAccountEmail(candidateEmail) === normalizedEmail
        ) {
          return true;
        }
        return false;
      },
    };
  }

  isOwnedByActor(
    recordOwnerId: string,
    actorUid: string,
    actorEmail?: string,
    recordOwnerEmail?: string
  ): boolean {
    const matcher = this.getIdentityMatcher(actorUid, actorEmail);
    return matcher.matchesOwner(recordOwnerId, recordOwnerEmail);
  }

  consolidateUsersByNormalizedEmail(stateRef = this.state): boolean {
    let changed = false;
    const todayKey = new Date().toISOString().slice(0, 10);
    const groups = new Map<string, StoredRegisteredUser[]>();

    for (const user of stateRef.users) {
      if (user.status === 'deleted') continue;
      const normEmail = normalizeAccountEmail(user.email);
      if (!normEmail || !normEmail.includes('@')) continue;
      if (user.email !== normEmail) {
        user.email = normEmail;
        changed = true;
      }
      const list = groups.get(normEmail) || [];
      list.push(user);
      groups.set(normEmail, list);
    }

    const removedDuplicateUserIds = new Set<string>();
    const idRemap = new Map<string, string>();
    const emailToCanonical = new Map<string, StoredRegisteredUser>();

    for (const [normEmail, group] of groups.entries()) {
      const sorted = [...group].sort((a, b) => {
        const aTime = Date.parse(a.createdAt || '') || Number.MAX_SAFE_INTEGER;
        const bTime = Date.parse(b.createdAt || '') || Number.MAX_SAFE_INTEGER;
        if (aTime !== bTime) return aTime - bTime;
        return a.id.localeCompare(b.id);
      });
      const canonical = sorted[0];
      emailToCanonical.set(normEmail, canonical);

      const historySet = new Set<string>(
        Array.isArray(canonical.historicalIds) ? canonical.historicalIds : []
      );
      if (canonical.firebaseUid && canonical.firebaseUid !== canonical.id) {
        historySet.add(canonical.firebaseUid);
      }

      if (sorted.length > 1) {
        for (let i = 1; i < sorted.length; i += 1) {
          const dup = sorted[i];
          removedDuplicateUserIds.add(dup.id);
          idRemap.set(dup.id, canonical.id);
          historySet.add(dup.id);
          if (dup.firebaseUid) {
            idRemap.set(dup.firebaseUid, canonical.id);
            historySet.add(dup.firebaseUid);
          }
          if (Array.isArray(dup.historicalIds)) {
            for (const hid of dup.historicalIds) {
              if (hid) {
                idRemap.set(hid, canonical.id);
                historySet.add(hid);
              }
            }
          }
          if (dup.emailVerified && !canonical.emailVerified) {
            canonical.emailVerified = true;
          }
          if (!canonical.avatarUrl && dup.avatarUrl) {
            canonical.avatarUrl = dup.avatarUrl;
          }
          if (!canonical.passwordHash && dup.passwordHash) {
            canonical.passwordHash = dup.passwordHash;
          }
          if (!canonical.mobileNumber && dup.mobileNumber) {
            canonical.mobileNumber = dup.mobileNumber;
          }
          if (!canonical.firebaseUid && dup.firebaseUid) {
            canonical.firebaseUid = dup.firebaseUid;
          }
          if (dup.lastLoginAt && (!canonical.lastLoginAt || dup.lastLoginAt > canonical.lastLoginAt)) {
            canonical.lastLoginAt = dup.lastLoginAt;
          }
        }
        changed = true;
      }

      for (const hid of historySet) {
        if (hid && hid !== canonical.id) {
          idRemap.set(hid, canonical.id);
        }
      }
      const nextHistory = Array.from(historySet).filter((hid) => hid && hid !== canonical.id);
      if (
        nextHistory.length !== (canonical.historicalIds?.length || 0) ||
        nextHistory.some((v, idx) => canonical.historicalIds?.[idx] !== v)
      ) {
        canonical.historicalIds = nextHistory;
        changed = true;
      }
    }

    if (removedDuplicateUserIds.size > 0) {
      stateRef.users = stateRef.users.filter((u) => !removedDuplicateUserIds.has(u.id));
    }

    const resolveTargetUid = (rawId: string | undefined, emailHint?: string): string | undefined => {
      if (rawId && idRemap.has(rawId)) return idRemap.get(rawId);
      if (emailHint) {
        const match = emailToCanonical.get(normalizeAccountEmail(emailHint));
        if (match) return match.id;
      }
      if (rawId) {
        const user = this.findUserByAnyId(rawId, stateRef);
        if (user) return user.id;
      }
      return undefined;
    };

    const userEmailMap = new Map<string, string>();
    for (const u of stateRef.users) {
      if (u.status !== 'deleted') {
        userEmailMap.set(u.id, normalizeAccountEmail(u.email));
      }
    }

    // Re-attach & merge wallets cleanly by canonical userId / normalized Gmail
    const canonicalWallets = new Map<string, StoredUserWallet>();
    const keptWallets: StoredUserWallet[] = [];

    for (const wallet of stateRef.userWallets) {
      const targetUid = resolveTargetUid(wallet.userId, wallet.userEmail) || wallet.userId;
      const targetEmail = userEmailMap.get(targetUid) || normalizeAccountEmail(wallet.userEmail || '');
      if (wallet.userId !== targetUid) {
        wallet.userId = targetUid;
        changed = true;
      }
      if (targetEmail && wallet.userEmail !== targetEmail) {
        wallet.userEmail = targetEmail;
        changed = true;
      }

      const existing = canonicalWallets.get(targetUid);
      if (!existing) {
        canonicalWallets.set(targetUid, wallet);
        keptWallets.push(wallet);
      } else {
        existing.availableBalancePaise += Number(wallet.availableBalancePaise || 0);
        existing.pendingBalancePaise += Number(wallet.pendingBalancePaise || 0);
        existing.totalEarningsPaise += Number(wallet.totalEarningsPaise || 0);
        existing.totalWithdrawalsPaise += Number(wallet.totalWithdrawalsPaise || 0);
        existing.referralEarningsPaise += Number(wallet.referralEarningsPaise || 0);
        if (wallet.todayDate === todayKey) {
          existing.todayEarningsPaise =
            (existing.todayDate === todayKey ? existing.todayEarningsPaise : 0) +
            Number(wallet.todayEarningsPaise || 0);
          existing.todayDate = todayKey;
        }
        if (wallet.updatedAt > existing.updatedAt) {
          existing.updatedAt = wallet.updatedAt;
        }
        changed = true;
      }
    }
    if (keptWallets.length !== stateRef.userWallets.length) {
      stateRef.userWallets = keptWallets;
      changed = true;
    }

    // Re-attach ownerId + backfill ownerEmail on short links
    for (const link of stateRef.apiShortLinks) {
      const targetUid = resolveTargetUid(link.ownerId, link.ownerEmail);
      if (targetUid && link.ownerId !== targetUid) {
        link.ownerId = targetUid;
        changed = true;
      }
      const resolvedEmail = userEmailMap.get(link.ownerId);
      if (resolvedEmail && link.ownerEmail !== resolvedEmail) {
        link.ownerEmail = resolvedEmail;
        changed = true;
      }
    }

    // Re-attach ownerId + backfill ownerEmail on uploaded files
    for (const file of stateRef.uploadedFiles) {
      const targetUid = resolveTargetUid(file.ownerId, file.ownerEmail);
      if (targetUid && file.ownerId !== targetUid) {
        file.ownerId = targetUid;
        changed = true;
      }
      const resolvedEmail = userEmailMap.get(file.ownerId);
      if (resolvedEmail && file.ownerEmail !== resolvedEmail) {
        file.ownerEmail = resolvedEmail;
        changed = true;
      }
    }

    // Re-attach userId + backfill userEmail on wallet transactions & withdrawals
    for (const tx of stateRef.walletTransactions) {
      const targetUid = resolveTargetUid(tx.userId, tx.userEmail);
      if (targetUid && tx.userId !== targetUid) {
        tx.userId = targetUid;
        changed = true;
      }
      const resolvedEmail = userEmailMap.get(tx.userId);
      if (resolvedEmail && tx.userEmail !== resolvedEmail) {
        tx.userEmail = resolvedEmail;
        changed = true;
      }
    }

    for (const wd of stateRef.withdrawals) {
      const targetUid = resolveTargetUid(wd.userId, wd.userEmail);
      if (targetUid && wd.userId !== targetUid) {
        wd.userId = targetUid;
        changed = true;
      }
      const resolvedEmail = userEmailMap.get(wd.userId);
      if (resolvedEmail && wd.userEmail !== resolvedEmail) {
        wd.userEmail = resolvedEmail;
        changed = true;
      }
    }

    for (const pay of stateRef.payoutTransactions) {
      const targetUid = resolveTargetUid(pay.userId, pay.userEmail);
      if (targetUid && pay.userId !== targetUid) {
        pay.userId = targetUid;
        changed = true;
      }
      const resolvedEmail = userEmailMap.get(pay.userId);
      if (resolvedEmail && pay.userEmail !== resolvedEmail) {
        pay.userEmail = resolvedEmail;
        changed = true;
      }
    }

    const remapOwnerField = (items: Array<{ ownerId: string }>) => {
      for (const item of items) {
        const targetUid = resolveTargetUid(item.ownerId);
        if (targetUid && item.ownerId !== targetUid) {
          item.ownerId = targetUid;
          changed = true;
        }
      }
    };
    const remapUserField = (items: Array<{ userId: string }>) => {
      for (const item of items) {
        const targetUid = resolveTargetUid(item.userId);
        if (targetUid && item.userId !== targetUid) {
          item.userId = targetUid;
          changed = true;
        }
      }
    };

    remapUserField(stateRef.upiAccounts);
    remapUserField(stateRef.bankAccounts);
    remapUserField(stateRef.supportTickets);
    remapUserField(stateRef.userNotifications);
    remapUserField(stateRef.userSessions);
    remapUserField(stateRef.passwordResets);
    remapOwnerField(stateRef.linkClicks);
    remapOwnerField(stateRef.downloadEvents);
    remapOwnerField(stateRef.userApiKeys);
    remapOwnerField(stateRef.redirectVisitLogs);
    remapOwnerField(stateRef.redirectFlowSessions);

    for (const u of stateRef.users) {
      if (u.referredByUid && idRemap.has(u.referredByUid)) {
        u.referredByUid = idRemap.get(u.referredByUid);
        changed = true;
      }
    }

    return changed;
  }

  private hashToken(rawToken: string): string {
    return crypto.createHash('sha256').update(rawToken).digest('hex');
  }

  private hashIp(ip: string): string {
    return crypto.createHash('sha256').update(ip || '127.0.0.1').digest('hex').slice(0, 16);
  }

  appendAuditLog(params: {
    actorId: string;
    actorEmail: string;
    action: string;
    targetType: string;
    targetId: string;
    summary: string;
  }): void {
    this.state.auditLogs.unshift({
      logId: `aud_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: params.action,
      targetType: params.targetType,
      targetId: params.targetId,
      summary: params.summary,
      createdAt: new Date().toISOString(),
    });
    if (this.state.auditLogs.length > 500) {
      this.state.auditLogs.length = 500;
    }
    this.persist();
  }

  getSetupStatus(): {
    setupLocked: boolean;
    hasAdmin: boolean;
    requiresSetupToken: boolean;
  } {
    const envToken = process.env.ADMIN_SETUP_TOKEN?.trim() || '';
    const hasAdmin = this.state.adminAccounts.length > 0;
    return {
      setupLocked: this.state.adminSetupLocked || hasAdmin,
      hasAdmin,
      requiresSetupToken: envToken.length > 0,
    };
  }

  completeOneTimeAdminSetup(params: {
    name: string;
    username?: string;
    email: string;
    password: string;
    confirmPassword: string;
    setupToken?: string;
    expectedSetupToken?: string;
  }): { ok: boolean; statusCode: number; error?: string; admin?: AdminAccountView } {
    if (this.state.adminSetupLocked || this.state.adminAccounts.length > 0) {
      return {
        ok: false,
        statusCode: 403,
        error: 'Initial admin setup is already locked. Please sign in at /login.',
      };
    }

    const configuredToken =
      (params.expectedSetupToken !== undefined
        ? params.expectedSetupToken
        : process.env.ADMIN_SETUP_TOKEN)?.trim() || '';
    if (configuredToken.length > 0) {
      const provided = String(params.setupToken || '').trim();
      if (!provided || !timingSafeEqualsString(provided, configuredToken)) {
        return {
          ok: false,
          statusCode: 403,
          error: 'Invalid or missing Admin Setup Token.',
        };
      }
    }

    const cleanName = String(params.name || '').trim();
    const cleanEmail = String(params.email || '').trim().toLowerCase();
    const rawUsername = String(params.username || cleanEmail.split('@')[0] || 'superadmin')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_.-]/g, '');
    if (cleanName.length < 2 || cleanName.length > 100) {
      return { ok: false, statusCode: 400, error: 'Admin name must be 2 to 100 characters.' };
    }
    if (!/^[a-z0-9_.-]{3,32}$/.test(rawUsername)) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Admin username must be 3 to 32 lowercase characters (letters, numbers, _, ., -).',
      };
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { ok: false, statusCode: 400, error: 'Please enter a valid admin email address.' };
    }
    if (params.password !== params.confirmPassword) {
      return { ok: false, statusCode: 400, error: 'Password and confirmation do not match.' };
    }
    const strength = validateStrongPassword(params.password);
    if (!strength.valid) {
      return { ok: false, statusCode: 400, error: strength.reason };
    }

    const now = new Date().toISOString();
    const admin: StoredAdminAccount = {
      id: `adm_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      name: cleanName,
      username: rawUsername,
      email: cleanEmail,
      passwordHash: hashAdminPassword(params.password),
      role: 'super_admin',
      twoFactorEnabled: false,
      active: true,
      createdAt: now,
      updatedAt: now,
    };

    this.state.adminAccounts.push(admin);
    this.state.adminSetupLocked = true;
    this.appendAuditLog({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'admin_bootstrap_setup',
      targetType: 'admin_account',
      targetId: admin.id,
      summary: `Initial super_admin account (${admin.username} / ${admin.email}) created and /admin/setup permanently locked.`,
    });

    return {
      ok: true,
      statusCode: 201,
      admin: this.toAdminView(admin),
    };
  }

  ensurePreconfiguredAdmin(params: {
    name: string;
    username: string;
    email: string;
    passwordHash: string;
    forceUpdate?: boolean;
  }): AdminAccountView | null {
    const cleanEmail = String(params.email || '').trim().toLowerCase();
    const cleanUsername = String(params.username || '').trim().toLowerCase();
    const cleanName = String(params.name || 'Super Admin').trim() || 'Super Admin';
    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) ||
      !/^[a-z0-9_.-]{3,32}$/.test(cleanUsername) ||
      !params.passwordHash.startsWith('scrypt:')
    ) {
      return null;
    }

    const existing = this.state.adminAccounts.find(
      (a) => a.email === cleanEmail || a.username === cleanUsername
    );
    const now = new Date().toISOString();
    if (existing) {
      if (!params.forceUpdate) {
        return this.toAdminView(existing);
      }
      existing.name = cleanName;
      existing.username = cleanUsername;
      existing.email = cleanEmail;
      existing.passwordHash = params.passwordHash;
      existing.active = true;
      existing.role = 'super_admin';
      existing.updatedAt = now;
      this.state.adminSetupLocked = true;
      this.persist();
      return this.toAdminView(existing);
    }

    if (this.state.adminAccounts.length > 0 && !params.forceUpdate) {
      return null;
    }

    const admin: StoredAdminAccount = {
      id: `adm_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      name: cleanName,
      username: cleanUsername,
      email: cleanEmail,
      passwordHash: params.passwordHash,
      role: 'super_admin',
      twoFactorEnabled: false,
      active: true,
      createdAt: now,
      updatedAt: now,
    };
    this.state.adminAccounts.push(admin);
    this.state.adminSetupLocked = true;
    this.persist();
    return this.toAdminView(admin);
  }

  private toAdminView(a: StoredAdminAccount): AdminAccountView {
    return {
      id: a.id,
      name: a.name,
      username: a.username,
      email: a.email,
      role: a.role,
      twoFactorEnabled: a.twoFactorEnabled,
      active: a.active,
      createdAt: a.createdAt,
      lastLoginAt: a.lastLoginAt,
    };
  }

  authenticateAdmin(params: {
    username: string;
    email: string;
    password: string;
    totpCode?: string;
    ip: string;
    userAgent: string;
    nowMs?: number;
  }): {
    ok: boolean;
    statusCode: number;
    requiresTwoFactor?: boolean;
    error?: string;
    sessionToken?: string;
    sessionId?: string;
    admin?: AdminAccountView;
  } {
    const nowMs = params.nowMs ?? Date.now();
    const cleanUsername = String(params.username || '').trim().toLowerCase();
    const cleanEmail = String(params.email || '').trim().toLowerCase();
    const ipHash = this.hashIp(params.ip);
    const windowStartIso = new Date(nowMs - 15 * 60_000).toISOString();

    const recentFailures = this.state.loginAttempts.filter(
      (a) =>
        !a.success &&
        (a.email === cleanEmail || a.ipHash === ipHash) &&
        a.createdAt >= windowStartIso
    );
    if (recentFailures.length >= 5) {
      return {
        ok: false,
        statusCode: 429,
        error: 'Too many failed admin login attempts. Please wait 15 minutes before retrying.',
      };
    }

    const recordAttempt = (success: boolean, reason: string) => {
      this.state.loginAttempts.unshift({
        attemptId: `att_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
        email: cleanEmail || cleanUsername || 'unknown',
        ipHash,
        success,
        reason,
        createdAt: new Date(nowMs).toISOString(),
      });
      if (this.state.loginAttempts.length > 500) {
        this.state.loginAttempts.length = 500;
      }
    };

    if (!cleanUsername || !cleanEmail || !params.password) {
      recordAttempt(false, 'Missing admin username, email, or password');
      this.persist();
      return {
        ok: false,
        statusCode: 400,
        error: 'Admin username, email, and password are all required.',
      };
    }

    const account = this.state.adminAccounts.find(
      (a) => a.email === cleanEmail && a.username === cleanUsername
    );

    if (!account || !account.active || !verifyAdminPassword(params.password, account.passwordHash)) {
      recordAttempt(false, !account ? 'Unknown admin username/email pair' : 'Invalid admin password');
      this.persist();
      return {
        ok: false,
        statusCode: 401,
        error: 'Invalid admin credentials.',
      };
    }

    if (account.twoFactorEnabled && account.twoFactorSecretEnc) {
      if (!params.totpCode) {
        return {
          ok: false,
          statusCode: 200,
          requiresTwoFactor: true,
          error: 'Enter the 6-digit 2FA verification code.',
        };
      }
      const secret = decryptSecret(account.twoFactorSecretEnc, this.vaultDir);
      if (!verifyTotpCode(secret, params.totpCode, nowMs)) {
        recordAttempt(false, 'Invalid 2FA code');
        this.persist();
        return {
          ok: false,
          statusCode: 401,
          requiresTwoFactor: true,
          error: 'Invalid or expired 2FA code.',
        };
      }
    }

    const rawToken = crypto.randomBytes(32).toString('base64url');
    const sessionId = `ases_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const nowIso = new Date(nowMs).toISOString();
    const expiresIso = new Date(nowMs + 12 * 60 * 60_000).toISOString();

    this.state.adminSessions.unshift({
      sessionId,
      tokenHash: this.hashToken(rawToken),
      adminId: account.id,
      email: account.email,
      role: account.role,
      ipHash,
      userAgent: (params.userAgent || 'Browser').slice(0, 160),
      createdAt: nowIso,
      expiresAt: expiresIso,
      revoked: false,
    });
    if (this.state.adminSessions.length > 100) {
      this.state.adminSessions.length = 100;
    }

    account.lastLoginAt = nowIso;
    recordAttempt(true, 'Admin sign-in verified');
    this.appendAuditLog({
      actorId: account.id,
      actorEmail: account.email,
      action: 'admin_login',
      targetType: 'admin_session',
      targetId: sessionId,
      summary: `Admin ${account.username} (${account.email}) signed in via /admin/login`,
    });

    return {
      ok: true,
      statusCode: 200,
      sessionToken: rawToken,
      sessionId,
      admin: this.toAdminView(account),
    };
  }

  authenticateAdminByIdentifier(params: {
    identifier: string;
    password: string;
    totpCode?: string;
    ip: string;
    userAgent: string;
    nowMs?: number;
  }): {
    ok: boolean;
    matchedAdmin: boolean;
    statusCode: number;
    requiresTwoFactor?: boolean;
    error?: string;
    sessionToken?: string;
    sessionId?: string;
    admin?: AdminAccountView;
  } {
    const nowMs = params.nowMs ?? Date.now();
    const cleanId = String(params.identifier || '').trim().toLowerCase();
    if (!cleanId || !params.password) {
      return {
        ok: false,
        matchedAdmin: false,
        statusCode: 400,
        error: 'Username/Email and password are required.',
      };
    }

    const account = this.state.adminAccounts.find(
      (a) => a.email === cleanId || a.username === cleanId
    );
    if (!account) {
      return {
        ok: false,
        matchedAdmin: false,
        statusCode: 401,
      };
    }

    const ipHash = this.hashIp(params.ip);
    const windowStartIso = new Date(nowMs - 15 * 60_000).toISOString();
    const recentFailures = this.state.loginAttempts.filter(
      (a) =>
        !a.success &&
        (a.email === account.email || a.ipHash === ipHash) &&
        a.createdAt >= windowStartIso
    );
    if (recentFailures.length >= 5) {
      return {
        ok: false,
        matchedAdmin: true,
        statusCode: 429,
        error: 'Too many failed admin login attempts. Please wait 15 minutes before retrying.',
      };
    }

    const recordAttempt = (success: boolean, reason: string) => {
      this.state.loginAttempts.unshift({
        attemptId: `att_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
        email: account.email,
        ipHash,
        success,
        reason,
        createdAt: new Date(nowMs).toISOString(),
      });
      if (this.state.loginAttempts.length > 500) {
        this.state.loginAttempts.length = 500;
      }
    };

    if (!account.active) {
      recordAttempt(false, 'Admin account deactivated');
      this.persist();
      return {
        ok: false,
        matchedAdmin: true,
        statusCode: 403,
        error: 'This administrator account is currently deactivated.',
      };
    }

    if (!verifyAdminPassword(params.password, account.passwordHash)) {
      recordAttempt(false, 'Invalid password on unified login');
      this.persist();
      return {
        ok: false,
        matchedAdmin: true,
        statusCode: 401,
        error: 'Invalid email/username or password.',
      };
    }

    if (account.twoFactorEnabled && account.twoFactorSecretEnc) {
      if (!params.totpCode) {
        return {
          ok: false,
          matchedAdmin: true,
          statusCode: 200,
          requiresTwoFactor: true,
          error: 'Enter your 6-digit authenticator 2FA code.',
        };
      }
      const secret = decryptSecret(account.twoFactorSecretEnc, this.vaultDir);
      if (!verifyTotpCode(secret, params.totpCode, nowMs)) {
        recordAttempt(false, 'Invalid 2FA code on unified login');
        this.persist();
        return {
          ok: false,
          matchedAdmin: true,
          statusCode: 401,
          requiresTwoFactor: true,
          error: 'Invalid or expired 2FA code.',
        };
      }
    }

    const rawToken = crypto.randomBytes(32).toString('base64url');
    const sessionId = `ases_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const nowIso = new Date(nowMs).toISOString();
    const expiresIso = new Date(nowMs + 12 * 60 * 60_000).toISOString();

    this.state.adminSessions.unshift({
      sessionId,
      tokenHash: this.hashToken(rawToken),
      adminId: account.id,
      email: account.email,
      role: account.role,
      ipHash,
      userAgent: (params.userAgent || 'Browser').slice(0, 160),
      createdAt: nowIso,
      expiresAt: expiresIso,
      revoked: false,
    });
    if (this.state.adminSessions.length > 100) {
      this.state.adminSessions.length = 100;
    }

    account.lastLoginAt = nowIso;
    recordAttempt(true, 'Admin sign-in verified via unified /login');
    this.appendAuditLog({
      actorId: account.id,
      actorEmail: account.email,
      action: 'admin_login',
      targetType: 'admin_session',
      targetId: sessionId,
      summary: `Admin ${account.username} (${account.email}) signed in via common /login`,
    });

    return {
      ok: true,
      matchedAdmin: true,
      statusCode: 200,
      sessionToken: rawToken,
      sessionId,
      admin: this.toAdminView(account),
    };
  }

  getAuthorizedGoogleAdminEmails(): string[] {
    const stored = Array.isArray(this.state.authorizedGoogleAdminEmails)
      ? this.state.authorizedGoogleAdminEmails
      : [DEFAULT_AUTHORIZED_GOOGLE_ADMIN_EMAIL];
    const envRaw = process.env.ADMIN_GOOGLE_EMAIL || '';
    const envEmails = envRaw
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
    return Array.from(
      new Set([
        ...stored.map((e) => String(e || '').trim().toLowerCase()).filter(Boolean),
        ...envEmails,
      ])
    );
  }

  isAuthorizedGoogleAdminEmail(email: string): boolean {
    const clean = String(email || '').trim().toLowerCase();
    if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return false;
    return this.getAuthorizedGoogleAdminEmails().includes(clean);
  }

  updateAuthorizedGoogleAdminEmails(
    emails: string[],
    actorId: string,
    actorEmail: string
  ): { ok: boolean; error?: string; emails?: string[] } {
    const cleaned = Array.from(
      new Set(
        emails
          .map((e) => String(e || '').trim().toLowerCase())
          .filter(Boolean)
      )
    );
    if (cleaned.length === 0) {
      return { ok: false, error: 'At least one valid authorized Google admin email is required.' };
    }
    for (const email of cleaned) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return { ok: false, error: `Invalid email address: ${email}` };
      }
    }
    this.state.authorizedGoogleAdminEmails = cleaned;
    this.appendAuditLog({
      actorId,
      actorEmail,
      action: 'google_admin_emails_updated',
      targetType: 'settings',
      targetId: 'authorizedGoogleAdminEmails',
      summary: `Updated passwordless Google Admin emails (${cleaned.join(', ')})`,
    });
    return { ok: true, emails: this.getAuthorizedGoogleAdminEmails() };
  }

  authenticateAdminByVerifiedGoogle(params: {
    email: string;
    emailVerified: boolean;
    name?: string;
    ip: string;
    userAgent: string;
    nowMs?: number;
  }): {
    ok: boolean;
    statusCode: number;
    error?: string;
    sessionToken?: string;
    sessionId?: string;
    admin?: AdminAccountView;
  } {
    const nowMs = params.nowMs ?? Date.now();
    const cleanEmail = String(params.email || '').trim().toLowerCase();
    const ipHash = this.hashIp(params.ip);

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { ok: false, statusCode: 400, error: 'A valid Google email address is required.' };
    }
    if (!params.emailVerified) {
      return {
        ok: false,
        statusCode: 403,
        error: 'Google account email must be verified for Super Admin access.',
      };
    }
    if (!this.isAuthorizedGoogleAdminEmail(cleanEmail)) {
      return {
        ok: false,
        statusCode: 403,
        error: 'This Google account is not authorized for Super Admin access.',
      };
    }

    const nowIso = new Date(nowMs).toISOString();
    let account = this.state.adminAccounts.find((a) => a.email === cleanEmail);
    if (!account) {
      const baseLocal =
        cleanEmail
          .split('@')[0]
          .toLowerCase()
          .replace(/[^a-z0-9_.-]/g, '')
          .slice(0, 24) || 'superadmin';
      let candidateUsername = baseLocal.length >= 3 ? baseLocal : `${baseLocal}_admin`;
      let suffix = 1;
      while (this.state.adminAccounts.some((a) => a.username === candidateUsername)) {
        candidateUsername = `${baseLocal.slice(0, 20)}_${suffix++}`;
      }
      account = {
        id: `adm_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
        name: (params.name || 'Super Admin').trim().slice(0, 100) || 'Super Admin',
        username: candidateUsername,
        email: cleanEmail,
        passwordHash: hashAdminPassword(crypto.randomBytes(24).toString('base64url')),
        role: 'super_admin',
        twoFactorEnabled: false,
        active: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      this.state.adminAccounts.push(account);
      this.state.adminSetupLocked = true;
    } else if (!account.active) {
      return {
        ok: false,
        statusCode: 403,
        error: 'This administrator account is currently disabled.',
      };
    } else if (account.role !== 'super_admin' && this.isAuthorizedGoogleAdminEmail(cleanEmail)) {
      account.role = 'super_admin';
      account.updatedAt = nowIso;
    }

    const rawToken = crypto.randomBytes(32).toString('base64url');
    const sessionId = `ases_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const expiresIso = new Date(nowMs + 12 * 60 * 60_000).toISOString();

    this.state.adminSessions.unshift({
      sessionId,
      tokenHash: this.hashToken(rawToken),
      adminId: account.id,
      email: account.email,
      role: account.role,
      ipHash,
      userAgent: (params.userAgent || 'Browser').slice(0, 160),
      createdAt: nowIso,
      expiresAt: expiresIso,
      revoked: false,
    });
    if (this.state.adminSessions.length > 100) {
      this.state.adminSessions.length = 100;
    }

    account.lastLoginAt = nowIso;
    this.state.loginAttempts.unshift({
      attemptId: `att_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      email: account.email,
      ipHash,
      success: true,
      reason: 'Google OAuth Super Admin sign-in verified',
      createdAt: nowIso,
    });
    if (this.state.loginAttempts.length > 500) {
      this.state.loginAttempts.length = 500;
    }

    this.appendAuditLog({
      actorId: account.id,
      actorEmail: account.email,
      action: 'admin_google_login',
      targetType: 'admin_session',
      targetId: sessionId,
      summary: `Super Admin ${account.email} signed in automatically via verified Google Sign-In`,
    });

    return {
      ok: true,
      statusCode: 200,
      sessionToken: rawToken,
      sessionId,
      admin: this.toAdminView(account),
    };
  }

  verifyAdminSessionToken(rawToken: string, nowMs = Date.now()): {
    admin: AdminAccountView;
    session: StoredAdminSession;
  } | null {
    if (!rawToken) return null;
    const hash = this.hashToken(rawToken);
    const session = this.state.adminSessions.find((s) => s.tokenHash === hash);
    if (!session || session.revoked) return null;
    if (Date.parse(session.expiresAt) <= nowMs) return null;
    const admin = this.state.adminAccounts.find((a) => a.id === session.adminId && a.active);
    if (!admin) return null;
    return { admin: this.toAdminView(admin), session };
  }

  revokeAdminSession(sessionId: string, actor?: AdminAccountView): boolean {
    const s = this.state.adminSessions.find((item) => item.sessionId === sessionId);
    if (!s) return false;
    s.revoked = true;
    this.appendAuditLog({
      actorId: actor?.id || s.adminId,
      actorEmail: actor?.email || s.email,
      action: 'admin_session_revoked',
      targetType: 'admin_session',
      targetId: sessionId,
      summary: `Admin session ${sessionId} revoked`,
    });
    return true;
  }

  listAdminSessions(currentSessionId?: string): AdminSessionView[] {
    return this.state.adminSessions.map((s) => ({
      sessionId: s.sessionId,
      adminId: s.adminId,
      email: s.email,
      userAgent: s.userAgent,
      createdAt: s.createdAt,
      expiresAt: s.expiresAt,
      revoked: s.revoked,
      current: s.sessionId === currentSessionId,
    }));
  }

  listAdminAccounts(): AdminAccountView[] {
    return this.state.adminAccounts.map((a) => this.toAdminView(a));
  }

  getMigrationStatus(): { schemaVersion: number; appliedMigrations: VaultMigrationRecord[] } {
    return {
      schemaVersion: this.state.schemaVersion,
      appliedMigrations: [...this.state.appliedMigrations],
    };
  }

  createStaffAdminAccount(params: {
    name: string;
    username?: string;
    email: string;
    password: string;
    role: AdminRole;
    actorId: string;
    actorEmail: string;
  }): { ok: boolean; error?: string; admin?: AdminAccountView } {
    const cleanName = String(params.name || '').trim();
    const cleanEmail = String(params.email || '').trim().toLowerCase();
    const cleanUsername = String(
      params.username || cleanEmail.split('@')[0].replace(/[^a-z0-9_.-]/g, '')
    )
      .trim()
      .toLowerCase();
    if (cleanName.length < 2 || cleanName.length > 100) {
      return { ok: false, error: 'Staff name must be 2 to 100 characters.' };
    }
    if (!/^[a-z0-9_.-]{3,32}$/.test(cleanUsername)) {
      return { ok: false, error: 'Staff username must be 3 to 32 lowercase characters.' };
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { ok: false, error: 'Valid staff email address is required.' };
    }
    if (this.state.adminAccounts.some((a) => a.email === cleanEmail || a.username === cleanUsername)) {
      return { ok: false, error: 'An admin account with this email or username already exists.' };
    }
    const strength = validateStrongPassword(params.password);
    if (!strength.valid) {
      return { ok: false, error: strength.reason };
    }
    const allowedRoles: AdminRole[] = [
      'super_admin',
      'admin',
      'finance_manager',
      'ad_manager',
      'support_manager',
      'viewer',
    ];
    if (!allowedRoles.includes(params.role)) {
      return { ok: false, error: 'Invalid admin role.' };
    }
    const now = new Date().toISOString();
    const staff: StoredAdminAccount = {
      id: `adm_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      name: cleanName,
      username: cleanUsername,
      email: cleanEmail,
      passwordHash: hashAdminPassword(params.password),
      role: params.role,
      twoFactorEnabled: false,
      active: true,
      createdAt: now,
      updatedAt: now,
    };
    this.state.adminAccounts.push(staff);
    this.appendAuditLog({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: 'staff_admin_created',
      targetType: 'admin_account',
      targetId: staff.id,
      summary: `Created staff account ${staff.username} (${staff.email}) with role=${staff.role}`,
    });
    return { ok: true, admin: this.toAdminView(staff) };
  }

  updateStaffAdmin(params: {
    targetAdminId: string;
    role?: AdminRole;
    active?: boolean;
    actorId: string;
    actorEmail: string;
  }): { ok: boolean; error?: string; admin?: AdminAccountView } {
    const acc = this.state.adminAccounts.find((a) => a.id === params.targetAdminId);
    if (!acc) return { ok: false, error: 'Admin account not found.' };
    if (params.targetAdminId === params.actorId && params.active === false) {
      return { ok: false, error: 'You cannot deactivate your own active super_admin session.' };
    }
    if (params.role) acc.role = params.role;
    if (typeof params.active === 'boolean') {
      acc.active = params.active;
      if (!acc.active) {
        for (const s of this.state.adminSessions) {
          if (s.adminId === acc.id) s.revoked = true;
        }
      }
    }
    acc.updatedAt = new Date().toISOString();
    this.appendAuditLog({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: 'staff_admin_updated',
      targetType: 'admin_account',
      targetId: acc.id,
      summary: `Updated staff ${acc.email} (role=${acc.role}, active=${acc.active})`,
    });
    return { ok: true, admin: this.toAdminView(acc) };
  }

  updateAdminAccountProfile(params: {
    adminId: string;
    name?: string;
    email?: string;
  }): { ok: boolean; error?: string; admin?: AdminAccountView } {
    const acc = this.state.adminAccounts.find((a) => a.id === params.adminId);
    if (!acc) return { ok: false, error: 'Admin account not found.' };
    if (params.name && params.name.trim().length >= 2) {
      acc.name = params.name.trim().slice(0, 100);
    }
    if (params.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(params.email.trim())) {
      acc.email = params.email.trim().toLowerCase();
    }
    acc.updatedAt = new Date().toISOString();
    this.appendAuditLog({
      actorId: acc.id,
      actorEmail: acc.email,
      action: 'admin_profile_updated',
      targetType: 'admin_account',
      targetId: acc.id,
      summary: `Updated admin profile (${acc.email})`,
    });
    return { ok: true, admin: this.toAdminView(acc) };
  }

  changeAdminPassword(params: {
    adminId: string;
    currentPassword: string;
    newPassword: string;
  }): { ok: boolean; error?: string } {
    const acc = this.state.adminAccounts.find((a) => a.id === params.adminId);
    if (!acc) return { ok: false, error: 'Admin account not found.' };
    if (!verifyAdminPassword(params.currentPassword, acc.passwordHash)) {
      return { ok: false, error: 'Current admin password is incorrect.' };
    }
    const check = validateStrongPassword(params.newPassword);
    if (!check.valid) return { ok: false, error: check.reason };
    acc.passwordHash = hashAdminPassword(params.newPassword);
    acc.updatedAt = new Date().toISOString();
    this.appendAuditLog({
      actorId: acc.id,
      actorEmail: acc.email,
      action: 'admin_password_changed',
      targetType: 'admin_account',
      targetId: acc.id,
      summary: 'Admin password rotated',
    });
    return { ok: true };
  }

  configureAdminTotp(params: { adminId: string; secret?: string; enabled: boolean }): boolean {
    const acc = this.state.adminAccounts.find((a) => a.id === params.adminId);
    if (!acc) return false;
    acc.twoFactorEnabled = params.enabled;
    acc.twoFactorSecretEnc =
      params.enabled && params.secret ? encryptSecret(params.secret, this.vaultDir) : undefined;
    acc.updatedAt = new Date().toISOString();
    this.appendAuditLog({
      actorId: acc.id,
      actorEmail: acc.email,
      action: params.enabled ? 'admin_2fa_enabled' : 'admin_2fa_disabled',
      targetType: 'admin_account',
      targetId: acc.id,
      summary: `Admin TOTP 2FA ${params.enabled ? 'enabled' : 'disabled'}`,
    });
    return true;
  }

  // Integrations (Centralized API & Integration Manager)
  listIntegrations(): IntegrationConfigSummary[] {
    return this.state.integrations.map((item) => ({
      id: item.id,
      category: item.category,
      providerId: item.providerId,
      name: item.name,
      enabled: item.enabled,
      environment: item.environment,
      publicConfig: item.publicConfig,
      maskedSecrets: item.maskedSecrets,
      lastTestStatus: item.lastTestStatus,
      lastTestedAt: item.lastTestedAt,
      lastError: item.lastError,
      updatedAt: item.updatedAt,
    }));
  }

  getIntegrationDecrypted(id: string): {
    config: StoredIntegrationConfig;
    secrets: Record<string, string>;
  } | null {
    const found = this.state.integrations.find((i) => i.id === id);
    if (!found) return null;
    const secrets: Record<string, string> = {};
    for (const [k, enc] of Object.entries(found.encryptedSecrets)) {
      try {
        secrets[k] = decryptSecret(enc, this.vaultDir);
      } catch {
        secrets[k] = '';
      }
    }
    return { config: found, secrets };
  }

  findActiveIntegrationByProvider(providerId: string): {
    config: StoredIntegrationConfig;
    secrets: Record<string, string>;
  } | null {
    const found = this.state.integrations.find((i) => i.providerId === providerId && i.enabled);
    if (!found) return null;
    return this.getIntegrationDecrypted(found.id);
  }

  getActiveCaptchaFull(): {
    providerId: 'turnstile' | 'recaptcha';
    siteKey: string;
    secretKey: string;
  } | null {
    const candidate = this.state.integrations.find(
      (i) =>
        i.category === 'security' &&
        i.enabled &&
        (i.providerId === 'turnstile' || i.providerId === 'recaptcha') &&
        Boolean((i.publicConfig?.siteKey || '').trim())
    );
    if (!candidate) return null;
    const dec = this.getIntegrationDecrypted(candidate.id);
    if (!dec) return null;
    const siteKey = (dec.config.publicConfig.siteKey || '').trim();
    const secretKey = (dec.secrets.secretKey || '').trim();
    if (!siteKey || !secretKey) return null;
    return {
      providerId: candidate.providerId as 'turnstile' | 'recaptcha',
      siteKey,
      secretKey,
    };
  }

  getActiveCaptchaPublicConfig(): PublicCaptchaConfig | null {
    const full = this.getActiveCaptchaFull();
    if (!full) return null;
    return {
      providerId: full.providerId,
      siteKey: full.siteKey,
    };
  }

  private syncEmailSettingsFromIntegration(item: StoredIntegrationConfig): void {
    if (item.category !== 'email' || !item.enabled) return;
    if (
      item.providerId === 'smtp' ||
      item.providerId === 'resend' ||
      item.providerId === 'sendgrid' ||
      item.providerId === 'mailgun'
    ) {
      this.state.emailSettings.provider = item.providerId;
      const fromEmail = (item.publicConfig?.fromEmail || '').trim();
      if (
        fromEmail &&
        (!this.state.emailSettings.fromEmail ||
          this.state.emailSettings.fromEmail === 'no-reply@linkearn.in')
      ) {
        this.state.emailSettings.fromEmail = fromEmail;
      }
    }
  }

  upsertIntegration(params: {
    id?: string;
    category: IntegrationCategoryId;
    providerId: string;
    name: string;
    enabled: boolean;
    environment: 'test' | 'live';
    publicConfig: Record<string, string>;
    secretUpdates: Record<string, string>;
    actorId: string;
    actorEmail: string;
  }): IntegrationConfigSummary {
    const now = new Date().toISOString();
    const existing = params.id ? this.state.integrations.find((i) => i.id === params.id) : undefined;
    const encryptedSecrets: Record<string, string> = existing ? { ...existing.encryptedSecrets } : {};
    const maskedSecrets: Record<string, string> = existing ? { ...existing.maskedSecrets } : {};

    for (const [k, val] of Object.entries(params.secretUpdates)) {
      if (typeof val === 'string' && val.trim().length > 0) {
        encryptedSecrets[k] = encryptSecret(val.trim(), this.vaultDir);
        maskedSecrets[k] = maskSecretValue(val.trim());
      }
    }

    if (existing) {
      existing.category = params.category;
      existing.providerId = params.providerId;
      existing.name = params.name;
      existing.enabled = params.enabled;
      existing.environment = params.environment;
      existing.publicConfig = params.publicConfig;
      existing.encryptedSecrets = encryptedSecrets;
      existing.maskedSecrets = maskedSecrets;
      existing.updatedAt = now;
      this.syncEmailSettingsFromIntegration(existing);
      this.appendAuditLog({
        actorId: params.actorId,
        actorEmail: params.actorEmail,
        action: 'integration_updated',
        targetType: 'integration',
        targetId: existing.id,
        summary: `Updated ${params.providerId} integration (${params.environment}, enabled=${params.enabled})`,
      });
      return this.listIntegrations().find((i) => i.id === existing.id)!;
    }

    const created: StoredIntegrationConfig = {
      id: `int_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      category: params.category,
      providerId: params.providerId,
      name: params.name,
      enabled: params.enabled,
      environment: params.environment,
      publicConfig: params.publicConfig,
      encryptedSecrets,
      maskedSecrets,
      lastTestStatus: 'untested',
      updatedAt: now,
    };
    this.state.integrations.unshift(created);
    this.syncEmailSettingsFromIntegration(created);
    this.appendAuditLog({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: 'integration_created',
      targetType: 'integration',
      targetId: created.id,
      summary: `Added ${params.providerId} integration (${params.environment})`,
    });
    return this.listIntegrations().find((i) => i.id === created.id)!;
  }

  recordIntegrationTestResult(
    id: string,
    ok: boolean,
    detail?: string,
    latencyMs = 0
  ): void {
    const found = this.state.integrations.find((i) => i.id === id);
    if (!found) return;
    const now = new Date().toISOString();
    found.lastTestStatus = ok ? 'ok' : 'error';
    found.lastTestedAt = now;
    found.lastError = ok ? undefined : detail;
    found.updatedAt = now;

    this.state.integrationHealthLogs.unshift({
      logId: `ih_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      integrationId: found.id,
      providerId: found.providerId,
      ok,
      latencyMs,
      detail: detail || (ok ? 'Connection verified' : 'Check failed'),
      createdAt: now,
    });
    if (this.state.integrationHealthLogs.length > 200) {
      this.state.integrationHealthLogs.length = 200;
    }
    this.persist();
  }

  listIntegrationHealthLogs(limitCount = 50): IntegrationHealthLog[] {
    return this.state.integrationHealthLogs.slice(0, limitCount);
  }

  toggleIntegrationEnabled(
    id: string,
    enabled: boolean,
    actorId: string,
    actorEmail: string
  ): IntegrationConfigSummary | null {
    const found = this.state.integrations.find((i) => i.id === id);
    if (!found) return null;
    found.enabled = enabled;
    found.updatedAt = new Date().toISOString();
    this.syncEmailSettingsFromIntegration(found);
    this.appendAuditLog({
      actorId,
      actorEmail,
      action: enabled ? 'integration_enabled' : 'integration_disabled',
      targetType: 'integration',
      targetId: id,
      summary: `${enabled ? 'Enabled' : 'Disabled'} ${found.providerId} (${found.name})`,
    });
    return this.listIntegrations().find((i) => i.id === id) || null;
  }

  rotateIntegrationSecrets(params: {
    id: string;
    secretUpdates: Record<string, string>;
    autoGenerateKeys?: string[];
    actorId: string;
    actorEmail: string;
  }): { ok: boolean; error?: string; integration?: IntegrationConfigSummary } {
    const found = this.state.integrations.find((i) => i.id === params.id);
    if (!found) return { ok: false, error: 'Integration not found.' };

    const keysRotated: string[] = [];
    for (const [k, rawVal] of Object.entries(params.secretUpdates || {})) {
      const clean = String(rawVal || '').trim();
      if (clean.length > 0) {
        if (clean.length < 8) {
          return { ok: false, error: `Secret field ${k} must be at least 8 characters.` };
        }
        found.encryptedSecrets[k] = encryptSecret(clean, this.vaultDir);
        found.maskedSecrets[k] = maskSecretValue(clean);
        keysRotated.push(k);
      }
    }

    for (const keyName of params.autoGenerateKeys || []) {
      const generated = `lk_${crypto.randomBytes(24).toString('base64url')}`;
      found.encryptedSecrets[keyName] = encryptSecret(generated, this.vaultDir);
      found.maskedSecrets[keyName] = maskSecretValue(generated);
      keysRotated.push(`${keyName} (auto-generated)`);
    }

    if (keysRotated.length === 0) {
      return { ok: false, error: 'Provide at least one new secret value or enable auto-generation.' };
    }

    found.updatedAt = new Date().toISOString();
    this.appendAuditLog({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: 'integration_secret_rotated',
      targetType: 'integration',
      targetId: found.id,
      summary: `Rotated encrypted secret(s) [${keysRotated.join(', ')}] on ${found.providerId}`,
    });

    return {
      ok: true,
      integration: this.listIntegrations().find((i) => i.id === found.id),
    };
  }

  deleteIntegration(id: string, actorId: string, actorEmail: string): boolean {
    const idx = this.state.integrations.findIndex((i) => i.id === id);
    if (idx === -1) return false;
    const [removed] = this.state.integrations.splice(idx, 1);
    this.appendAuditLog({
      actorId,
      actorEmail,
      action: 'integration_deleted',
      targetType: 'integration',
      targetId: id,
      summary: `Removed ${removed.providerId} integration`,
    });
    return true;
  }

  // Uploaded Files & Short Download Links
  listUploadedFiles(ownerId?: string): UploadedFileRecord[] {
    if (!ownerId) return [...this.state.uploadedFiles];
    const owner = this.findUserByAnyId(ownerId);
    const validIds = owner ? this.getUserKnownIds(owner) : new Set([ownerId]);
    const ownerEmail = owner ? normalizeAccountEmail(owner.email) : '';
    return this.state.uploadedFiles.filter(
      (f) =>
        validIds.has(f.ownerId) ||
        (ownerEmail && f.ownerEmail && normalizeAccountEmail(f.ownerEmail) === ownerEmail)
    );
  }

  getUploadedFileByCode(shortCode: string): UploadedFileRecord | undefined {
    return this.state.uploadedFiles.find((f) => f.shortCode === shortCode);
  }

  getUsedBytesForOwner(ownerId: string): number {
    return this.listUploadedFiles(ownerId)
      .filter((f) => f.status !== 'disabled')
      .reduce((sum, f) => sum + f.sizeBytes, 0);
  }

  saveUploadedFileRecord(record: UploadedFileRecord): void {
    const owner = this.findUserByAnyId(record.ownerId);
    if (owner) {
      record.ownerId = owner.id;
      record.ownerEmail = normalizeAccountEmail(owner.email);
    } else if (record.ownerEmail) {
      record.ownerEmail = normalizeAccountEmail(record.ownerEmail);
    }
    const idx = this.state.uploadedFiles.findIndex((f) => f.shortCode === record.shortCode);
    if (idx >= 0) {
      this.state.uploadedFiles[idx] = record;
    } else {
      this.state.uploadedFiles.unshift(record);
    }
    this.persist();
  }

  deleteUploadedFileRecord(shortCode: string): UploadedFileRecord | undefined {
    const idx = this.state.uploadedFiles.findIndex((f) => f.shortCode === shortCode);
    if (idx === -1) return undefined;
    const [removed] = this.state.uploadedFiles.splice(idx, 1);
    // When deleting the uploaded file itself, also clean up its associated short link
    this.state.apiShortLinks = this.state.apiShortLinks.filter(
      (l) => l.shortCode !== shortCode && l.fileId !== removed.fileId
    );
    this.persist();
    return removed;
  }

  recordDownloadEvent(event: FileDownloadEvent): void {
    this.state.downloadEvents.unshift(event);
    if (this.state.downloadEvents.length > 500) {
      this.state.downloadEvents.length = 500;
    }
    const file = this.state.uploadedFiles.find((f) => f.shortCode === event.shortCode);
    if (file) {
      file.downloadCount += 1;
      if (event.status === 'valid') {
        file.eligibleDownloads += 1;
      } else {
        file.blockedDownloads += 1;
      }
      file.updatedAt = new Date().toISOString();
    }
    const link = this.state.apiShortLinks.find((l) => l.shortCode === event.shortCode);
    if (link) {
      link.downloadCount = (link.downloadCount || 0) + 1;
      link.updatedAt = new Date().toISOString();
    }
    this.persist();
  }

  listDownloadEvents(ownerId?: string): FileDownloadEvent[] {
    if (!ownerId) return [...this.state.downloadEvents];
    const matcher = this.getIdentityMatcher(ownerId);
    return this.state.downloadEvents.filter((e) => matcher.matchesOwner(e.ownerId));
  }

  // Webhooks, Settings, Audit & Attempts
  recordWebhookEvent(event: WebhookEventRecord): void {
    this.state.webhookEvents.unshift(event);
    if (this.state.webhookEvents.length > 300) {
      this.state.webhookEvents.length = 300;
    }
    this.persist();
  }

  listWebhookEvents(): WebhookEventRecord[] {
    return [...this.state.webhookEvents];
  }

  listLoginAttempts(): LoginAttemptRecord[] {
    return [...this.state.loginAttempts];
  }

  listAuditLogs(): AdminAuditRecord[] {
    return [...this.state.auditLogs];
  }

  getStorageSettings(): ServerStorageSettings {
    return { ...this.state.storageSettings };
  }

  updateStorageSettings(
    partial: Partial<ServerStorageSettings>,
    actorId: string,
    actorEmail: string
  ): ServerStorageSettings {
    this.state.storageSettings = { ...this.state.storageSettings, ...partial };
    this.appendAuditLog({
      actorId,
      actorEmail,
      action: 'storage_settings_updated',
      targetType: 'settings',
      targetId: 'storage',
      summary: `Updated storage provider=${this.state.storageSettings.activeProvider}, maxSize=${this.state.storageSettings.maxFileSizeMb}MB`,
    });
    return this.getStorageSettings();
  }

  getWebsiteSettings(): ServerWebsiteSettings {
    return {
      ...this.state.websiteSettings,
      siteDomain: normalizeSiteDomain(this.state.websiteSettings.siteDomain, DEFAULT_SITE_DOMAIN),
    };
  }

  updateWebsiteSettings(
    partial: Partial<ServerWebsiteSettings>,
    actorId: string,
    actorEmail: string
  ): ServerWebsiteSettings {
    const sanitized: Partial<ServerWebsiteSettings> = { ...partial };
    if (typeof sanitized.siteName === 'string') {
      sanitized.siteName = sanitized.siteName.trim().slice(0, 80) || this.state.websiteSettings.siteName;
    }
    if (typeof sanitized.siteDomain === 'string') {
      sanitized.siteDomain = normalizeSiteDomain(
        sanitized.siteDomain,
        this.state.websiteSettings.siteDomain || DEFAULT_SITE_DOMAIN
      );
    }
    if (typeof sanitized.tagline === 'string') {
      sanitized.tagline = sanitized.tagline.trim().slice(0, 140);
    }
    if (typeof sanitized.heroHeadline === 'string') {
      sanitized.heroHeadline = sanitized.heroHeadline.trim().slice(0, 180);
    }
    if (typeof sanitized.heroSubtitle === 'string') {
      sanitized.heroSubtitle = sanitized.heroSubtitle.trim().slice(0, 400);
    }
    if (typeof sanitized.dailyEarningHighlight === 'string') {
      sanitized.dailyEarningHighlight = sanitized.dailyEarningHighlight.trim().slice(0, 80);
    }
    if (typeof sanitized.seoTitle === 'string') {
      sanitized.seoTitle = sanitized.seoTitle.trim().slice(0, 160);
    }
    if (typeof sanitized.seoDescription === 'string') {
      sanitized.seoDescription = sanitized.seoDescription.trim().slice(0, 320);
    }
    if (typeof sanitized.announcementBanner === 'string') {
      sanitized.announcementBanner = sanitized.announcementBanner.trim().slice(0, 240);
    }
    if (typeof sanitized.logoUrl === 'string') {
      sanitized.logoUrl = sanitized.logoUrl.trim();
    }
    if (typeof sanitized.faviconUrl === 'string') {
      sanitized.faviconUrl = sanitized.faviconUrl.trim();
    }
    sanitized.currency = 'INR';
    if (sanitized.redirectStepsCount !== undefined) {
      const steps = Number(sanitized.redirectStepsCount);
      sanitized.redirectStepsCount = Number.isFinite(steps)
        ? Math.min(8, Math.max(1, Math.round(steps)))
        : 8;
    }
    if (sanitized.redirectStepSeconds !== undefined) {
      const sec = Number(sanitized.redirectStepSeconds);
      sanitized.redirectStepSeconds = Number.isFinite(sec)
        ? Math.min(30, Math.max(2, Math.round(sec)))
        : 5;
    }
    if (sanitized.minWithdrawalPaise !== undefined) {
      const minW = Math.round(Number(sanitized.minWithdrawalPaise));
      sanitized.minWithdrawalPaise = Number.isFinite(minW) && minW >= 100 ? minW : 10000;
    }
    if (sanitized.maxWithdrawalPaise !== undefined) {
      const maxW = Math.round(Number(sanitized.maxWithdrawalPaise));
      const minBound =
        sanitized.minWithdrawalPaise ?? this.state.websiteSettings.minWithdrawalPaise;
      sanitized.maxWithdrawalPaise =
        Number.isFinite(maxW) && maxW >= minBound ? maxW : Math.max(500000, minBound);
    }
    if (sanitized.dailyWithdrawalLimitPaise !== undefined) {
      const dailyW = Math.round(Number(sanitized.dailyWithdrawalLimitPaise));
      const minBound =
        sanitized.minWithdrawalPaise ?? this.state.websiteSettings.minWithdrawalPaise;
      sanitized.dailyWithdrawalLimitPaise =
        Number.isFinite(dailyW) && dailyW >= minBound ? dailyW : Math.max(500000, minBound);
    }
    const prevClickRate = this.state.websiteSettings.clickRatePaise;
    const prevGlobalCpm = this.state.adSettings.globalCpmPaise;
    if (sanitized.clickRatePaise !== undefined) {
      const rate = Math.round(Number(sanitized.clickRatePaise));
      sanitized.clickRatePaise =
        Number.isFinite(rate) && rate >= 1 && rate <= 1_000_000 ? rate : prevClickRate;
    }
    this.state.websiteSettings = { ...this.state.websiteSettings, ...sanitized };
    if (
      sanitized.clickRatePaise !== undefined &&
      sanitized.clickRatePaise !== prevClickRate
    ) {
      const syncedCpm = Math.max(100, sanitized.clickRatePaise * 1000);
      this.state.adSettings.globalCpmPaise = syncedCpm;
      this.state.adSettings.countryRatesPaise = {
        ...this.state.adSettings.countryRatesPaise,
        GLOBAL: syncedCpm,
        ...(this.state.adSettings.countryRatesPaise.IN === prevGlobalCpm
          ? { IN: syncedCpm }
          : {}),
      };
    }
    this.state.paymentSettings.minWithdrawalPaise = this.state.websiteSettings.minWithdrawalPaise;
    this.state.paymentSettings.maxDailyWithdrawalPaise =
      this.state.websiteSettings.dailyWithdrawalLimitPaise;
    this.appendAuditLog({
      actorId,
      actorEmail,
      action: 'website_settings_updated',
      targetType: 'settings',
      targetId: 'website',
      summary: 'Updated global website, branding, homepage copy, countdown, and SEO settings',
    });
    return this.getWebsiteSettings();
  }

  saveBrandAsset(key: string, mimeType: string, buffer: Buffer): StoredBrandAsset {
    if (!this.state.brandAssets || typeof this.state.brandAssets !== 'object') {
      this.state.brandAssets = {};
    }
    const entry: StoredBrandAsset = {
      key,
      mimeType,
      dataBase64: buffer.toString('base64'),
      updatedAt: new Date().toISOString(),
    };
    this.state.brandAssets[key] = entry;

    const entries = Object.values(this.state.brandAssets);
    if (entries.length > 20) {
      const activeLogoUrl = String(this.state.websiteSettings.logoUrl || '');
      const activeFaviconUrl = String(this.state.websiteSettings.faviconUrl || '');
      entries
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(20)
        .forEach((stale) => {
          if (!activeLogoUrl.includes(stale.key) && !activeFaviconUrl.includes(stale.key)) {
            delete this.state.brandAssets![stale.key];
          }
        });
    }

    this.persist();
    return entry;
  }

  getBrandAsset(key: string): { mimeType: string; buffer: Buffer; updatedAt: string } | null {
    const rec = this.state.brandAssets?.[key];
    if (!rec || !rec.dataBase64) return null;
    try {
      return {
        mimeType: rec.mimeType || 'image/png',
        buffer: Buffer.from(rec.dataBase64, 'base64'),
        updatedAt: rec.updatedAt,
      };
    } catch {
      return null;
    }
  }

  seedBrandLogoIfDefault(envLogoUrl?: string): boolean {
    const clean = String(envLogoUrl || '').trim();
    if (!clean || isLegacyBrandUrl(clean) || !isValidBrandLogoUrl(clean)) {
      return false;
    }
    const currentLogo = String(this.state.websiteSettings.logoUrl || '').trim();
    const isUsingDefault =
      !currentLogo || currentLogo === DEFAULT_BRAND_LOGO_URL || isLegacyBrandUrl(currentLogo);
    if (!isUsingDefault || currentLogo === clean) {
      return false;
    }
    this.state.websiteSettings.logoUrl = clean;
    this.persist();
    return true;
  }

  seedBrandFaviconIfDefault(envFaviconUrl?: string): boolean {
    const clean = String(envFaviconUrl || '').trim();
    if (!clean || isLegacyBrandUrl(clean) || !isValidBrandLogoUrl(clean)) {
      return false;
    }
    const currentFavicon = String(this.state.websiteSettings.faviconUrl || '').trim();
    const isUsingDefault =
      !currentFavicon || currentFavicon === DEFAULT_BRAND_ICON_URL || isLegacyBrandUrl(currentFavicon);
    if (!isUsingDefault || currentFavicon === clean) {
      return false;
    }
    this.state.websiteSettings.faviconUrl = clean;
    this.persist();
    return true;
  }

  // ==========================================
  // No-Code Currency & Earnings Rate Control
  // ==========================================
  updateCurrencyAndRatesSettings(
    params: {
      currency?: SiteCurrency;
      clickRatePaise?: number;
      globalCpmPaise?: number;
      countryRatesPaise?: Record<string, number>;
      referralCommissionPct?: number;
      referralEnabled?: boolean;
      minWithdrawalPaise?: number;
      maxWithdrawalPaise?: number;
      dailyWithdrawalLimitPaise?: number;
      dailyEarningHighlight?: string;
    },
    actorId: string,
    actorEmail: string
  ): {
    ok: boolean;
    error?: string;
    website?: ServerWebsiteSettings;
    adSettings?: AdPlatformSettings;
  } {
    const nextCurrency: SiteCurrency = 'INR';

    const prevClickRate = this.state.websiteSettings.clickRatePaise;
    const prevGlobalCpm = this.state.adSettings.globalCpmPaise;

    let nextClickRate =
      params.clickRatePaise !== undefined
        ? Math.round(Number(params.clickRatePaise))
        : prevClickRate;
    let nextGlobalCpm =
      params.globalCpmPaise !== undefined
        ? Math.round(Number(params.globalCpmPaise))
        : this.state.adSettings.globalCpmPaise;

    if (params.clickRatePaise !== undefined && params.globalCpmPaise === undefined) {
      nextGlobalCpm = Math.max(100, nextClickRate * 1000);
    } else if (params.globalCpmPaise !== undefined && params.clickRatePaise === undefined) {
      nextClickRate = Math.max(1, Math.round(nextGlobalCpm / 1000));
    }

    if (!Number.isFinite(nextClickRate) || nextClickRate < 1 || nextClickRate > 1_000_000) {
      return { ok: false, error: 'Per-click reward must be greater than zero.' };
    }
    if (!Number.isFinite(nextGlobalCpm) || nextGlobalCpm < 1 || nextGlobalCpm > 100_000_000) {
      return { ok: false, error: 'Global CPM rate must be a positive number.' };
    }

    const nextReferralPct =
      params.referralCommissionPct !== undefined
        ? Number(params.referralCommissionPct)
        : this.state.websiteSettings.referralCommissionPct;
    if (!Number.isFinite(nextReferralPct) || nextReferralPct < 0 || nextReferralPct > 50) {
      return { ok: false, error: 'Referral commission percentage must be between 0% and 50%.' };
    }

    const nextMinWithdrawal =
      params.minWithdrawalPaise !== undefined
        ? Math.round(Number(params.minWithdrawalPaise))
        : this.state.websiteSettings.minWithdrawalPaise;
    const nextMaxWithdrawal =
      params.maxWithdrawalPaise !== undefined
        ? Math.round(Number(params.maxWithdrawalPaise))
        : this.state.websiteSettings.maxWithdrawalPaise;
    const nextDailyLimit =
      params.dailyWithdrawalLimitPaise !== undefined
        ? Math.round(Number(params.dailyWithdrawalLimitPaise))
        : this.state.websiteSettings.dailyWithdrawalLimitPaise;

    if (!Number.isFinite(nextMinWithdrawal) || nextMinWithdrawal < 100) {
      return {
        ok: false,
        error: `Minimum withdrawal threshold must be at least ${formatCurrency(100, nextCurrency)}.`,
      };
    }
    if (!Number.isFinite(nextMaxWithdrawal) || nextMaxWithdrawal < nextMinWithdrawal) {
      return {
        ok: false,
        error: 'Maximum withdrawal limit must be greater than or equal to the minimum withdrawal threshold.',
      };
    }
    if (!Number.isFinite(nextDailyLimit) || nextDailyLimit < nextMinWithdrawal) {
      return {
        ok: false,
        error: 'Daily withdrawal limit per user must be greater than or equal to the minimum withdrawal threshold.',
      };
    }

    const nextCountryRates = { ...this.state.adSettings.countryRatesPaise };
    if (params.countryRatesPaise && typeof params.countryRatesPaise === 'object') {
      for (const [code, val] of Object.entries(params.countryRatesPaise)) {
        const cleanCode = String(code || '').trim().toUpperCase().slice(0, 8);
        const num = Math.round(Number(val));
        if (cleanCode && Number.isFinite(num) && num >= 0) {
          nextCountryRates[cleanCode] = num;
        }
      }
    } else if (nextCountryRates.IN === prevGlobalCpm) {
      nextCountryRates.IN = nextGlobalCpm;
    }
    nextCountryRates.GLOBAL = nextGlobalCpm;

    this.state.websiteSettings.currency = nextCurrency;
    const prevHeadline = this.state.websiteSettings.heroHeadline || '';
    if (/Turn links and permitted files into instant (INR|USD) revenue\.?/i.test(prevHeadline)) {
      this.state.websiteSettings.heroHeadline = `Turn links and permitted files into instant ${nextCurrency} revenue.`;
    }
    const prevSubtitle = this.state.websiteSettings.heroSubtitle || '';
    if (/instant (INR|USD) payouts\.?/i.test(prevSubtitle)) {
      this.state.websiteSettings.heroSubtitle = prevSubtitle.replace(/\b(INR|USD) payouts/i, `${nextCurrency} payouts`);
    }
    this.state.websiteSettings.clickRatePaise = nextClickRate;
    this.state.websiteSettings.referralCommissionPct = Math.round(nextReferralPct * 100) / 100;
    if (typeof params.referralEnabled === 'boolean') {
      this.state.websiteSettings.referralEnabled = params.referralEnabled;
    }
    this.state.websiteSettings.minWithdrawalPaise = nextMinWithdrawal;
    this.state.websiteSettings.maxWithdrawalPaise = nextMaxWithdrawal;
    this.state.websiteSettings.dailyWithdrawalLimitPaise = nextDailyLimit;
    if (typeof params.dailyEarningHighlight === 'string' && params.dailyEarningHighlight.trim()) {
      this.state.websiteSettings.dailyEarningHighlight = params.dailyEarningHighlight.trim().slice(0, 80);
    }

    this.state.paymentSettings.minWithdrawalPaise = nextMinWithdrawal;
    this.state.paymentSettings.maxDailyWithdrawalPaise = nextDailyLimit;

    this.state.adSettings.globalCpmPaise = nextGlobalCpm;
    this.state.adSettings.countryRatesPaise = nextCountryRates;

    this.appendAuditLog({
      actorId,
      actorEmail,
      action: 'currency_rates_updated',
      targetType: 'settings',
      targetId: 'currency_rates',
      summary: `Updated site currency=${nextCurrency}, click=${formatCurrency(nextClickRate, nextCurrency)}, globalCPM=${formatCurrency(nextGlobalCpm, nextCurrency)}, minWithdrawal=${formatCurrency(nextMinWithdrawal, nextCurrency)}, maxWithdrawal=${formatCurrency(nextMaxWithdrawal, nextCurrency)}, dailyLimit=${formatCurrency(nextDailyLimit, nextCurrency)}, ref=${this.state.websiteSettings.referralCommissionPct}%`,
    });

    return {
      ok: true,
      website: this.getWebsiteSettings(),
      adSettings: this.getAdSettings(),
    };
  }

  // ==========================================
  // No-Code Google OAuth 2.0 Vault Configuration
  // ==========================================
  getGoogleAuthAdminView(): GoogleOAuthAdminView {
    const g = this.state.googleAuthSettings || {
      enabled: false,
      configured: false,
      clientId: '',
      redirectUri: '',
    };
    const hasSecret = Boolean(g.clientSecretEnc);
    return {
      enabled: Boolean(g.enabled),
      configured: Boolean(g.configured),
      clientId: g.clientId || '',
      redirectUri: typeof g.redirectUri === 'string' ? g.redirectUri : '',
      hasClientSecret: hasSecret,
      maskedClientSecret: hasSecret ? g.maskedClientSecret || '••••••••' : undefined,
      updatedAt: g.updatedAt,
    };
  }

  getGoogleAuthCredentials(): {
    enabled: boolean;
    configured: boolean;
    clientId: string;
    clientSecret: string;
    redirectUri: string;
  } | null {
    const g = this.state.googleAuthSettings;
    if (!g || !g.configured) return null;
    const clientId = String(g.clientId || '').trim();
    if (!clientId || !g.clientSecretEnc) return null;
    try {
      const clientSecret = decryptSecret(g.clientSecretEnc, this.vaultDir).trim();
      if (!clientSecret) return null;
      return {
        enabled: Boolean(g.enabled),
        configured: Boolean(g.configured),
        clientId,
        clientSecret,
        redirectUri: typeof g.redirectUri === 'string' ? g.redirectUri.trim() : '',
      };
    } catch {
      return null;
    }
  }

  getPublicGoogleAuthConfig(): PublicGoogleAuthConfig {
    const g = this.state.googleAuthSettings;
    if (!g || !g.configured) {
      return { mode: 'firebase_fallback', enabled: true };
    }
    const creds = this.getGoogleAuthCredentials();
    if (g.enabled && creds) {
      return { mode: 'oauth_active', enabled: true };
    }
    return { mode: 'disabled', enabled: false };
  }

  updateGoogleAuthSettings(
    params: {
      enabled: boolean;
      clientId: string;
      clientSecret?: string;
      redirectUri?: string;
    },
    actorId: string,
    actorEmail: string
  ): { ok: boolean; error?: string; view?: GoogleOAuthAdminView } {
    const cleanClientId = String(params.clientId || '').trim();
    const newSecret = typeof params.clientSecret === 'string' ? params.clientSecret.trim() : '';
    const existingEnc = this.state.googleAuthSettings?.clientSecretEnc;
    const existingMasked = this.state.googleAuthSettings?.maskedClientSecret;

    let nextRedirectUri =
      typeof this.state.googleAuthSettings?.redirectUri === 'string'
        ? this.state.googleAuthSettings.redirectUri.trim()
        : '';
    if (params.redirectUri !== undefined) {
      const uriCheck = validateGoogleOAuthRedirectUri(params.redirectUri);
      if (!uriCheck.valid) {
        return {
          ok: false,
          error: uriCheck.error || 'Invalid Google OAuth Authorized Redirect URI.',
        };
      }
      nextRedirectUri = uriCheck.normalized;
    }

    if (params.enabled) {
      if (!cleanClientId || !cleanClientId.includes('.apps.googleusercontent.com')) {
        return {
          ok: false,
          error:
            'Enter a valid Google OAuth Client ID (typically ending in .apps.googleusercontent.com) before enabling.',
        };
      }
      if (!newSecret && !existingEnc) {
        return {
          ok: false,
          error: 'Google OAuth Client Secret is required when enabling Continue with Google.',
        };
      }
    }

    if (cleanClientId && cleanClientId.length < 12) {
      return { ok: false, error: 'Google OAuth Client ID appears too short.' };
    }
    if (newSecret && newSecret.length < 8) {
      return { ok: false, error: 'Google OAuth Client Secret must be at least 8 characters.' };
    }

    const clientSecretEnc = newSecret ? encryptSecret(newSecret, this.vaultDir) : existingEnc;
    const maskedClientSecret = newSecret ? maskSecretValue(newSecret) : existingMasked;

    this.state.googleAuthSettings = {
      enabled: Boolean(params.enabled),
      configured: true,
      clientId: cleanClientId,
      redirectUri: nextRedirectUri,
      clientSecretEnc,
      maskedClientSecret,
      updatedAt: new Date().toISOString(),
    };

    this.appendAuditLog({
      actorId,
      actorEmail,
      action: 'google_oauth_settings_updated',
      targetType: 'settings',
      targetId: 'google_oauth',
      summary: `Updated no-code Google OAuth settings (enabled=${Boolean(params.enabled)}, clientId=${cleanClientId ? cleanClientId.slice(0, 16) + '...' : 'unset'}, redirectUri=${nextRedirectUri ? 'custom' : 'auto_default'})`,
    });

    return { ok: true, view: this.getGoogleAuthAdminView() };
  }

  seedGoogleAuthIfUnconfigured(
    clientId?: string,
    clientSecret?: string,
    redirectUri?: string
  ): boolean {
    const cleanId = String(clientId || '').trim();
    const cleanSecret = String(clientSecret || '').trim();
    if (!cleanId.includes('.apps.googleusercontent.com') || cleanSecret.length < 8) {
      return false;
    }
    if (this.state.googleAuthSettings?.configured) {
      return false;
    }
    const uriCheck = validateGoogleOAuthRedirectUri(redirectUri);
    const res = this.updateGoogleAuthSettings(
      {
        enabled: true,
        clientId: cleanId,
        clientSecret,
        redirectUri: uriCheck.valid ? uriCheck.normalized : '',
      },
      'system',
      'system@linkearn.in'
    );
    if (res.ok) {
      this.persist();
      return true;
    }
    return false;
  }

  authenticateOrSyncGoogleOAuthUser(params: {
    googleSub: string;
    email: string;
    emailVerified: boolean;
    fullName: string;
    avatarUrl?: string;
    referralCode?: string;
    ip: string;
    userAgent: string;
  }): {
    ok: boolean;
    statusCode: number;
    error?: string;
    isAdmin?: boolean;
    admin?: AdminAccountView;
    adminSessionToken?: string;
    user?: RegisteredUserView;
    sessionToken?: string;
  } {
    const cleanEmail = String(params.email || '').trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { ok: false, statusCode: 400, error: 'Google account did not return a valid email address.' };
    }
    if (!params.emailVerified) {
      return {
        ok: false,
        statusCode: 403,
        error: 'Your Google account email address must be verified before signing in.',
      };
    }

    // Preserve admin isolation & automatic super_admin routing for authorized emails or existing active admins
    const isAdminEmail =
      this.isAuthorizedGoogleAdminEmail(cleanEmail) ||
      this.state.adminAccounts.some((a) => a.email === cleanEmail && a.active);
    if (isAdminEmail) {
      const adminRes = this.authenticateAdminByVerifiedGoogle({
        email: cleanEmail,
        emailVerified: true,
        name: params.fullName || cleanEmail.split('@')[0] || 'Super Admin',
        ip: params.ip,
        userAgent: params.userAgent,
      });
      if (!adminRes.ok || !adminRes.admin || !adminRes.sessionToken) {
        return {
          ok: false,
          statusCode: adminRes.statusCode,
          error: adminRes.error || 'Admin sign-in unavailable.',
        };
      }
      return {
        ok: true,
        statusCode: 200,
        isAdmin: true,
        admin: adminRes.admin,
        adminSessionToken: adminRes.sessionToken,
      };
    }

    const synced = this.syncFirebaseUser({
      firebaseUid: `google_${params.googleSub}`,
      email: cleanEmail,
      fullName: params.fullName || cleanEmail.split('@')[0] || 'Publisher',
      avatarUrl: params.avatarUrl,
      emailVerified: true,
      referralCode: params.referralCode,
      ip: params.ip,
      userAgent: params.userAgent,
    });

    if (!synced.ok || !synced.user || !synced.sessionToken) {
      return {
        ok: false,
        statusCode: synced.statusCode,
        error: synced.error || 'Unable to sign in with Google.',
      };
    }

    return {
      ok: true,
      statusCode: 200,
      isAdmin: false,
      user: synced.user,
      sessionToken: synced.sessionToken,
    };
  }

  getEmailSettings(): ServerEmailSettings {
    return {
      ...this.state.emailSettings,
      templates: { ...this.state.emailSettings.templates },
    };
  }

  updateEmailSettings(
    partial: Partial<ServerEmailSettings>,
    actorId: string,
    actorEmail: string
  ): ServerEmailSettings {
    const allowedProviders = new Set(['none', 'smtp', 'resend', 'sendgrid', 'mailgun']);
    const nextProvider =
      typeof partial.provider === 'string' && allowedProviders.has(partial.provider)
        ? (partial.provider as ServerEmailSettings['provider'])
        : this.state.emailSettings.provider;

    this.state.emailSettings = {
      ...this.state.emailSettings,
      provider: nextProvider,
      fromName:
        typeof partial.fromName === 'string'
          ? partial.fromName.trim().slice(0, 80) || this.state.emailSettings.fromName
          : this.state.emailSettings.fromName,
      fromEmail:
        typeof partial.fromEmail === 'string'
          ? partial.fromEmail.trim().slice(0, 120)
          : this.state.emailSettings.fromEmail,
      templates: {
        welcomeSubject:
          typeof partial.templates?.welcomeSubject === 'string'
            ? partial.templates.welcomeSubject.trim().slice(0, 160) ||
              this.state.emailSettings.templates.welcomeSubject
            : this.state.emailSettings.templates.welcomeSubject,
        verificationSubject:
          typeof partial.templates?.verificationSubject === 'string'
            ? partial.templates.verificationSubject.trim().slice(0, 160) ||
              this.state.emailSettings.templates.verificationSubject
            : this.state.emailSettings.templates.verificationSubject,
        passwordResetSubject:
          typeof partial.templates?.passwordResetSubject === 'string'
            ? partial.templates.passwordResetSubject.trim().slice(0, 160) ||
              this.state.emailSettings.templates.passwordResetSubject
            : this.state.emailSettings.templates.passwordResetSubject,
        withdrawalSubject:
          typeof partial.templates?.withdrawalSubject === 'string'
            ? partial.templates.withdrawalSubject.trim().slice(0, 160) ||
              this.state.emailSettings.templates.withdrawalSubject
            : this.state.emailSettings.templates.withdrawalSubject,
      },
    };
    this.appendAuditLog({
      actorId,
      actorEmail,
      action: 'email_settings_updated',
      targetType: 'settings',
      targetId: 'email',
      summary: `Updated email delivery provider=${this.state.emailSettings.provider}`,
    });
    return this.getEmailSettings();
  }

  getPaymentSettings(): ServerPaymentSettings {
    return { ...this.state.paymentSettings };
  }

  updatePaymentSettings(
    partial: Partial<ServerPaymentSettings>,
    actorId: string,
    actorEmail: string
  ): ServerPaymentSettings {
    this.state.paymentSettings = { ...this.state.paymentSettings, ...partial };
    this.appendAuditLog({
      actorId,
      actorEmail,
      action: 'payment_settings_updated',
      targetType: 'settings',
      targetId: 'payment',
      summary: `Updated payment provider=${this.state.paymentSettings.provider} (${this.state.paymentSettings.mode})`,
    });
    return this.getPaymentSettings();
  }

  getAdSettings(): AdPlatformSettings {
    return {
      ...this.state.adSettings,
      countryRatesPaise: { ...this.state.adSettings.countryRatesPaise },
    };
  }

  updateAdSettings(
    partial: Partial<AdPlatformSettings>,
    actorId: string,
    actorEmail: string
  ): AdPlatformSettings {
    const prevGlobalCpm = this.state.adSettings.globalCpmPaise;
    const nextGlobalCpm =
      typeof partial.globalCpmPaise === 'number' && Number.isFinite(partial.globalCpmPaise) && partial.globalCpmPaise >= 100
        ? Math.round(partial.globalCpmPaise)
        : prevGlobalCpm;
    const mergedRates: Record<string, number> = {
      ...this.state.adSettings.countryRatesPaise,
      ...(partial.countryRatesPaise || {}),
    };
    if (nextGlobalCpm !== prevGlobalCpm) {
      if (partial.countryRatesPaise?.GLOBAL === undefined) {
        mergedRates.GLOBAL = nextGlobalCpm;
      }
      if (partial.countryRatesPaise?.IN === undefined && this.state.adSettings.countryRatesPaise.IN === prevGlobalCpm) {
        mergedRates.IN = nextGlobalCpm;
      }
      this.state.websiteSettings.clickRatePaise = Math.max(1, Math.round(nextGlobalCpm / 1000));
    }

    this.state.adSettings = {
      ...this.state.adSettings,
      ...partial,
      globalCpmPaise: nextGlobalCpm,
      countryRatesPaise: mergedRates,
    };
    this.appendAuditLog({
      actorId,
      actorEmail,
      action: 'ad_settings_updated',
      targetType: 'settings',
      targetId: 'ads',
      summary: `Updated global CPM (${this.state.adSettings.globalCpmPaise} paise), formats & anti-fraud callback policy`,
    });
    return this.getAdSettings();
  }

  getAdSenseConfig(): AdSenseConfig {
    return normalizeAdSenseConfig(this.state.adsenseConfig);
  }

  getPublicAdSenseConfig(): PublicAdSenseConfig {
    const cfg = this.getAdSenseConfig();
    const validPub = /^ca-pub-\d{10,20}$/.test(cfg.publisherId);
    if (!cfg.enabled || !validPub) {
      return {
        enabled: false,
        publisherId: '',
        autoAdsEnabled: false,
        consentNoticeEnabled: false,
        consentMessage: '',
        placements: {},
      };
    }

    const activePlacements: Partial<Record<AdSensePlacementKey, AdSensePlacementConfig>> = {};
    for (const key of ADSENSE_PLACEMENT_KEYS) {
      const p = cfg.placements[key];
      if (p && p.enabled && /^\d{6,20}$/.test(p.adUnitId)) {
        activePlacements[key] = { ...p };
      }
    }

    return {
      enabled: true,
      publisherId: cfg.publisherId,
      autoAdsEnabled: cfg.autoAdsEnabled,
      consentNoticeEnabled: cfg.consentNoticeEnabled,
      consentMessage: cfg.consentMessage,
      placements: activePlacements,
    };
  }

  updateAdSenseConfig(
    partial: Partial<AdSenseConfig>,
    actorId: string,
    actorEmail: string
  ): { ok: boolean; error?: string; adsense?: AdSenseConfig } {
    const current = this.getAdSenseConfig();
    const merged = normalizeAdSenseConfig({
      ...current,
      ...partial,
      placements: {
        ...current.placements,
        ...(partial.placements || {}),
      } as Record<AdSensePlacementKey, AdSensePlacementConfig>,
      updatedAt: new Date().toISOString(),
    });

    if (merged.publisherId && !/^ca-pub-\d{10,20}$/.test(merged.publisherId)) {
      return {
        ok: false,
        error: 'Publisher ID must follow Google AdSense format: ca-pub-1234567890123456.',
      };
    }

    if (merged.enabled && !/^ca-pub-\d{10,20}$/.test(merged.publisherId)) {
      return {
        ok: false,
        error: 'Enter a valid Google AdSense Publisher ID (ca-pub-...) before enabling Google AdSense.',
      };
    }

    for (const key of ADSENSE_PLACEMENT_KEYS) {
      const p = merged.placements[key];
      if (p.adUnitId && !/^\d{6,20}$/.test(p.adUnitId)) {
        return {
          ok: false,
          error: `${ADSENSE_PLACEMENT_LABELS[key]} Ad Unit ID must be a numeric AdSense slot ID (6–20 digits).`,
        };
      }
      if (merged.enabled && p.enabled && !/^\d{6,20}$/.test(p.adUnitId)) {
        return {
          ok: false,
          error: `Enter a valid Ad Unit ID for ${ADSENSE_PLACEMENT_LABELS[key]} before enabling that placement.`,
        };
      }
    }

    this.state.adsenseConfig = merged;
    if (merged.publisherId) {
      this.state.websiteSettings.adsensePublisherId = merged.publisherId;
    } else if (partial.publisherId === '') {
      this.state.websiteSettings.adsensePublisherId = '';
    }

    this.appendAuditLog({
      actorId,
      actorEmail,
      action: 'adsense_settings_updated',
      targetType: 'settings',
      targetId: 'adsense',
      summary: `Updated Google AdSense (enabled=${merged.enabled}, publisher=${merged.publisherId || 'none'})`,
    });
    return { ok: true, adsense: this.getAdSenseConfig() };
  }

  seedDefaultAdSenseIfUnset(publisherId: string): boolean {
    const clean = String(publisherId || '').trim();
    if (!/^ca-pub-\d{10,20}$/.test(clean)) {
      return false;
    }
    const current = this.getAdSenseConfig();
    const neverConfigured =
      !current.publisherId &&
      current.updatedAt === new Date(0).toISOString();
    if (!neverConfigured) {
      return false;
    }

    const updated = normalizeAdSenseConfig({
      ...current,
      enabled: true,
      publisherId: clean,
      autoAdsEnabled: true,
      updatedAt: new Date().toISOString(),
    });
    this.state.adsenseConfig = updated;
    this.state.websiteSettings.adsensePublisherId = clean;
    this.persist();
    return true;
  }

  // Publisher Developer REST API Keys & Programmatic Short Links
  getUserApiKey(ownerId: string): {
    exists: boolean;
    keyId?: string;
    token?: string;
    maskedToken?: string;
    createdAt?: string;
    lastUsedAt?: string;
  } {
    const matcher = this.getIdentityMatcher(ownerId);
    const rec = this.state.userApiKeys.find(
      (k) => k.active && matcher.matchesOwner(k.ownerId, k.ownerEmail)
    );
    if (!rec) {
      return { exists: false };
    }
    let token: string | undefined;
    try {
      token = decryptSecret(rec.encryptedToken, this.vaultDir);
    } catch {
      token = undefined;
    }
    return {
      exists: true,
      keyId: rec.keyId,
      token,
      maskedToken: rec.maskedToken,
      createdAt: rec.createdAt,
      lastUsedAt: rec.lastUsedAt,
    };
  }

  generateOrRotateUserApiKey(ownerId: string, ownerEmail: string): {
    keyId: string;
    token: string;
    maskedToken: string;
    createdAt: string;
  } {
    const matcher = this.getIdentityMatcher(ownerId, ownerEmail);
    const canonicalOwnerId = matcher.canonicalId || ownerId;
    const canonicalOwnerEmail = matcher.normalizedEmail || normalizeAccountEmail(ownerEmail);
    for (const k of this.state.userApiKeys) {
      if (matcher.matchesOwner(k.ownerId, k.ownerEmail)) {
        k.active = false;
      }
    }
    const rawToken = `le_live_${crypto.randomBytes(20).toString('hex')}`;
    const now = new Date().toISOString();
    const record: StoredUserApiKey = {
      keyId: `key_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      ownerId: canonicalOwnerId,
      ownerEmail: canonicalOwnerEmail,
      tokenHash: this.hashToken(rawToken),
      encryptedToken: encryptSecret(rawToken, this.vaultDir),
      maskedToken: maskSecretValue(rawToken),
      active: true,
      createdAt: now,
    };
    this.state.userApiKeys.unshift(record);
    this.appendAuditLog({
      actorId: canonicalOwnerId,
      actorEmail: canonicalOwnerEmail,
      action: 'developer_api_key_rotated',
      targetType: 'developer_api_key',
      targetId: record.keyId,
      summary: `Issued personal REST API secret (${record.maskedToken})`,
    });
    return {
      keyId: record.keyId,
      token: rawToken,
      maskedToken: record.maskedToken,
      createdAt: record.createdAt,
    };
  }

  revokeUserApiKey(ownerId: string, ownerEmail: string): boolean {
    const matcher = this.getIdentityMatcher(ownerId, ownerEmail);
    const canonicalOwnerId = matcher.canonicalId || ownerId;
    const canonicalOwnerEmail = matcher.normalizedEmail || normalizeAccountEmail(ownerEmail);
    let revokedAny = false;
    for (const k of this.state.userApiKeys) {
      if (k.active && matcher.matchesOwner(k.ownerId, k.ownerEmail)) {
        k.active = false;
        revokedAny = true;
      }
    }
    if (revokedAny) {
      this.appendAuditLog({
        actorId: canonicalOwnerId,
        actorEmail: canonicalOwnerEmail,
        action: 'developer_api_key_revoked',
        targetType: 'developer_api_key',
        targetId: canonicalOwnerId,
        summary: 'Revoked personal REST API secret',
      });
    }
    return revokedAny;
  }

  verifyUserApiKey(rawToken: string): { ownerId: string; ownerEmail: string; keyId: string } | null {
    const clean = String(rawToken || '').trim();
    if (!clean) return null;
    const hash = this.hashToken(clean);
    const found = this.state.userApiKeys.find((k) => k.active && k.tokenHash === hash);
    if (!found) return null;
    found.lastUsedAt = new Date().toISOString();
    this.persist();
    return { ownerId: found.ownerId, ownerEmail: found.ownerEmail, keyId: found.keyId };
  }

  saveApiShortLink(record: StoredApiShortLink): void {
    const owner = this.findUserByAnyId(record.ownerId);
    if (owner) {
      record.ownerId = owner.id;
      record.ownerEmail = normalizeAccountEmail(owner.email);
    } else if (record.ownerEmail) {
      record.ownerEmail = normalizeAccountEmail(record.ownerEmail);
    }
    const idx = this.state.apiShortLinks.findIndex((l) => l.shortCode === record.shortCode);
    if (idx >= 0) {
      this.state.apiShortLinks[idx] = record;
    } else {
      this.state.apiShortLinks.unshift(record);
    }
    this.persist();
  }

  getApiShortLinkByCode(shortCode: string): StoredApiShortLink | undefined {
    return this.state.apiShortLinks.find((l) => l.shortCode === shortCode);
  }

  listApiShortLinks(ownerId?: string): StoredApiShortLink[] {
    if (!ownerId) return [...this.state.apiShortLinks];
    const owner = this.findUserByAnyId(ownerId);
    const validIds = owner ? this.getUserKnownIds(owner) : new Set([ownerId]);
    const ownerEmail = owner ? normalizeAccountEmail(owner.email) : '';
    return this.state.apiShortLinks.filter(
      (l) =>
        validIds.has(l.ownerId) ||
        (ownerEmail && l.ownerEmail && normalizeAccountEmail(l.ownerEmail) === ownerEmail)
    );
  }

  updateApiShortLink(
    shortCode: string,
    updates: Partial<
      Pick<
        StoredApiShortLink,
        'destinationUrl' | 'title' | 'status' | 'hasPassword' | 'passwordHash' | 'expiresAt'
      >
    >
  ): StoredApiShortLink | null {
    const rec = this.state.apiShortLinks.find((l) => l.shortCode === shortCode);
    if (!rec) return null;
    if (typeof updates.destinationUrl === 'string') rec.destinationUrl = updates.destinationUrl;
    if (typeof updates.title === 'string') rec.title = updates.title;
    if (updates.status) rec.status = updates.status;
    if (typeof updates.hasPassword === 'boolean') rec.hasPassword = updates.hasPassword;
    if (updates.passwordHash !== undefined) rec.passwordHash = updates.passwordHash;
    if (updates.expiresAt !== undefined) rec.expiresAt = updates.expiresAt;
    rec.updatedAt = new Date().toISOString();
    this.persist();
    return rec;
  }

  deleteApiShortLink(shortCode: string): boolean {
    const prevLen = this.state.apiShortLinks.length;
    this.state.apiShortLinks = this.state.apiShortLinks.filter((l) => l.shortCode !== shortCode);
    if (this.state.apiShortLinks.length === prevLen) return false;
    // Deleting a short link MUST preserve the underlying uploaded file record & storage object
    const matchingFile = this.state.uploadedFiles.find((f) => f.shortCode === shortCode);
    if (matchingFile) {
      matchingFile.shortLinkDeleted = true;
      matchingFile.updatedAt = new Date().toISOString();
    }
    this.persist();
    return true;
  }

  incrementShareCount(
    shortCode: string,
    ownerId?: string
  ): { ok: boolean; shareCount: number } {
    const link = this.state.apiShortLinks.find((l) => l.shortCode === shortCode);
    const file = this.state.uploadedFiles.find((f) => f.shortCode === shortCode);
    if (!link && !file) {
      return { ok: false, shareCount: 0 };
    }
    if (ownerId) {
      const targetOwner = link?.ownerId || file?.ownerId;
      const targetEmail = link?.ownerEmail || file?.ownerEmail;
      if (targetOwner && !this.getIdentityMatcher(ownerId).matchesOwner(targetOwner, targetEmail)) {
        return { ok: false, shareCount: 0 };
      }
    }
    const nextCount = Math.max(link?.shareCount || 0, file?.shareCount || 0) + 1;
    const now = new Date().toISOString();
    if (link) {
      link.shareCount = nextCount;
      link.updatedAt = now;
    }
    if (file) {
      file.shareCount = nextCount;
      file.updatedAt = now;
    }
    this.persist();
    return { ok: true, shareCount: nextCount };
  }

  getUserDashboardStats(ownerId: string): UserDashboardStats {
    const matcher = this.getIdentityMatcher(ownerId);
    const myFiles = this.listUploadedFiles(ownerId);
    const myLinks = this.listApiShortLinks(ownerId);

    const urlShortLinksCount = myLinks.filter((l) => (l.targetType || (l.fileId ? 'file' : 'url')) === 'url').length;
    const fileShortLinksCount = myLinks.filter((l) => (l.targetType || (l.fileId ? 'file' : 'url')) === 'file').length;

    const totalShareActions =
      myLinks.reduce((s, l) => s + (l.shareCount || 0), 0) +
      myFiles
        .filter((f) => f.shortLinkDeleted || !myLinks.some((l) => l.shortCode === f.shortCode))
        .reduce((s, f) => s + (f.shareCount || 0), 0);

    const totalClicks = myLinks.reduce((s, l) => s + (l.totalClicks || 0), 0);
    const totalDownloads = myFiles.reduce((s, f) => s + (f.downloadCount || 0), 0);

    const storageUsedBytes = this.getUsedBytesForOwner(ownerId);
    const storageMaxBytes = Math.max(10, this.state.storageSettings.defaultUserQuotaMb || 500) * 1024 * 1024;
    const storageAvailableBytes = Math.max(0, storageMaxBytes - storageUsedBytes);

    const nowMs = Date.now();
    const todayKey = new Date(nowMs).toISOString().slice(0, 10);
    const weekCutoffMs = nowMs - 7 * 86_400_000;
    const monthKey = todayKey.slice(0, 7);

    const myClicks = this.state.linkClicks.filter((c) => matcher.matchesOwner(c.ownerId));
    const myDownloads = this.state.downloadEvents.filter((d) => matcher.matchesOwner(d.ownerId));

    const todayClicks = myClicks.filter((c) => c.createdAt.startsWith(todayKey)).length;
    const weeklyClicks = myClicks.filter((c) => Date.parse(c.createdAt) >= weekCutoffMs).length;
    const monthlyClicks = myClicks.filter((c) => c.createdAt.startsWith(monthKey)).length;

    const todayDownloads = myDownloads.filter((d) => d.createdAt.startsWith(todayKey)).length;
    const weeklyDownloads = myDownloads.filter((d) => Date.parse(d.createdAt) >= weekCutoffMs).length;
    const monthlyDownloads = myDownloads.filter((d) => d.createdAt.startsWith(monthKey)).length;

    return {
      totalUploadedFiles: myFiles.length,
      activeUploadedFiles: myFiles.filter((f) => f.status === 'active').length,
      totalShortLinks: myLinks.length,
      urlShortLinksCount,
      fileShortLinksCount,
      totalShareActions,
      totalClicks,
      totalDownloads,
      storageUsedBytes,
      storageMaxBytes,
      storageAvailableBytes,
      todayClicks,
      todayDownloads,
      weeklyClicks,
      weeklyDownloads,
      monthlyClicks,
      monthlyDownloads,
    };
  }

  // ==========================================
  // Authoritative Normal User Auth, Sessions & Profile
  // ==========================================
  private generateReferralCodeForUser(username: string): string {
    const prefix = username.replace(/[^a-z0-9]/gi, '').slice(0, 4).toUpperCase() || 'LE';
    const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
    return `${prefix}${rand}`;
  }

  private toRegisteredUserView(u: StoredRegisteredUser, includeStats = false): RegisteredUserView {
    const wallet = this.getOrCreateWallet(u.id);
    const view: RegisteredUserView = {
      id: u.id,
      fullName: u.fullName,
      username: u.username,
      email: u.email,
      mobileNumber: u.mobileNumber,
      avatarUrl: u.avatarUrl,
      referralCode: u.referralCode,
      referredByUid: u.referredByUid,
      status: u.status,
      emailVerified: u.emailVerified,
      twoFactorEnabled: u.twoFactorEnabled,
      hasPassword: Boolean(u.passwordHash),
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
      lastLoginAt: u.lastLoginAt,
      wallet: this.toWalletSummary(wallet),
    };
    if (includeStats) {
      const matcher = this.getIdentityMatcher(u.id, u.email);
      view.linksCount = this.listApiShortLinks(u.id).length;
      view.filesCount = this.listUploadedFiles(u.id).length;
      view.withdrawalsCount = this.state.withdrawals.filter((w) =>
        matcher.matchesOwner(w.userId, w.userEmail)
      ).length;
    }
    return view;
  }

  private createUserSessionRecord(params: {
    userId: string;
    ip: string;
    userAgent: string;
    rememberMe: boolean;
    nowMs?: number;
  }): { rawToken: string; sessionId: string } {
    const nowMs = params.nowMs ?? Date.now();
    const rawToken = crypto.randomBytes(32).toString('base64url');
    const sessionId = `uses_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const ttlMs = params.rememberMe ? 30 * 24 * 60 * 60_000 : 24 * 60 * 60_000;
    this.state.userSessions.unshift({
      sessionId,
      tokenHash: this.hashToken(rawToken),
      userId: params.userId,
      ipHash: this.hashIp(params.ip),
      userAgent: (params.userAgent || 'Browser').slice(0, 160),
      rememberMe: params.rememberMe,
      createdAt: new Date(nowMs).toISOString(),
      expiresAt: new Date(nowMs + ttlMs).toISOString(),
      revoked: false,
    });
    if (this.state.userSessions.length > 500) {
      this.state.userSessions.length = 500;
    }
    return { rawToken, sessionId };
  }

  registerUser(params: {
    fullName: string;
    username: string;
    email: string;
    mobileNumber: string;
    password: string;
    confirmPassword: string;
    referralCode?: string;
    ip: string;
    userAgent: string;
  }): {
    ok: boolean;
    statusCode: number;
    error?: string;
    user?: RegisteredUserView;
    sessionToken?: string;
  } {
    if (!this.state.websiteSettings.registrationEnabled) {
      return {
        ok: false,
        statusCode: 403,
        error: 'New publisher registrations are currently disabled by the administrator.',
      };
    }

    const nameCheck = validateFullName(params.fullName);
    if (!nameCheck.valid || !nameCheck.normalized) {
      return { ok: false, statusCode: 400, error: nameCheck.reason };
    }
    const usernameCheck = validateUsername(params.username);
    if (!usernameCheck.valid || !usernameCheck.normalized) {
      return { ok: false, statusCode: 400, error: usernameCheck.reason };
    }
    const emailCheck = validateEmailAddress(params.email);
    if (!emailCheck.valid || !emailCheck.normalized) {
      return { ok: false, statusCode: 400, error: emailCheck.reason };
    }
    const mobileCheck = validateMobileNumber(params.mobileNumber);
    if (!mobileCheck.valid || !mobileCheck.normalized) {
      return { ok: false, statusCode: 400, error: mobileCheck.reason };
    }
    if (params.password !== params.confirmPassword) {
      return { ok: false, statusCode: 400, error: 'Password and Confirm Password do not match.' };
    }
    const pwCheck = validateStrongPassword(params.password);
    if (!pwCheck.valid) {
      return { ok: false, statusCode: 400, error: pwCheck.reason };
    }

    const canonicalEmail = normalizeAccountEmail(emailCheck.normalized);
    if (
      this.state.users.some(
        (u) => normalizeAccountEmail(u.email) === canonicalEmail && u.status !== 'deleted'
      )
    ) {
      return { ok: false, statusCode: 409, error: 'An account with this email address already exists.' };
    }
    if (this.state.users.some((u) => u.username === usernameCheck.normalized && u.status !== 'deleted')) {
      return { ok: false, statusCode: 409, error: 'This username is already taken.' };
    }
    if (
      this.state.users.some((u) => u.mobileNumber === mobileCheck.normalized && u.status !== 'deleted')
    ) {
      return {
        ok: false,
        statusCode: 409,
        error: 'This mobile number is already registered with another account.',
      };
    }

    let referredByUid: string | undefined;
    const refInput = String(params.referralCode || '').trim().toUpperCase();
    if (refInput) {
      const referrer = this.state.users.find(
        (u) => u.referralCode.toUpperCase() === refInput && u.status === 'active'
      );
      if (referrer) {
        referredByUid = referrer.id;
      }
    }

    const now = new Date().toISOString();
    const userId = `usr_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const user: StoredRegisteredUser = {
      id: userId,
      fullName: nameCheck.normalized,
      username: usernameCheck.normalized,
      email: canonicalEmail,
      mobileNumber: mobileCheck.normalized,
      passwordHash: hashAdminPassword(params.password),
      referralCode: this.generateReferralCodeForUser(usernameCheck.normalized),
      referredByUid,
      status: this.state.websiteSettings.requireRegistrationApproval ? 'suspended' : 'active',
      emailVerified: false,
      twoFactorEnabled: false,
      createdAt: now,
      updatedAt: now,
      lastLoginAt: now,
    };

    this.state.users.unshift(user);
    this.getOrCreateWallet(userId);

    const session = this.createUserSessionRecord({
      userId,
      ip: params.ip,
      userAgent: params.userAgent,
      rememberMe: true,
    });
    this.persist();

    return {
      ok: true,
      statusCode: 201,
      user: this.toRegisteredUserView(user),
      sessionToken: session.rawToken,
    };
  }

  authenticateUser(params: {
    identifier: string;
    password: string;
    rememberMe?: boolean;
    ip: string;
    userAgent: string;
  }): {
    ok: boolean;
    statusCode: number;
    error?: string;
    user?: RegisteredUserView;
    sessionToken?: string;
  } {
    const cleanId = String(params.identifier || '').trim().toLowerCase();
    const normEmail = normalizeAccountEmail(cleanId);
    if (!cleanId || !params.password) {
      return { ok: false, statusCode: 400, error: 'Email/Username and Password are required.' };
    }

    const user = this.state.users.find(
      (u) =>
        (normalizeAccountEmail(u.email) === normEmail || u.username === cleanId) &&
        u.status !== 'deleted'
    );
    if (!user || !verifyAdminPassword(params.password, user.passwordHash)) {
      return { ok: false, statusCode: 401, error: 'Invalid email/username or password.' };
    }
    if (user.status === 'blocked') {
      return {
        ok: false,
        statusCode: 403,
        error: 'This account has been blocked by an administrator.',
      };
    }
    if (user.status === 'suspended') {
      return {
        ok: false,
        statusCode: 403,
        error: 'Your account is currently suspended or pending approval.',
      };
    }

    const now = new Date().toISOString();
    user.lastLoginAt = now;
    user.updatedAt = now;
    this.consolidateUsersByNormalizedEmail();

    const session = this.createUserSessionRecord({
      userId: user.id,
      ip: params.ip,
      userAgent: params.userAgent,
      rememberMe: Boolean(params.rememberMe),
    });
    this.persist();

    return {
      ok: true,
      statusCode: 200,
      user: this.toRegisteredUserView(user),
      sessionToken: session.rawToken,
    };
  }

  syncFirebaseUser(params: {
    firebaseUid: string;
    email: string;
    fullName: string;
    mobileNumber?: string;
    avatarUrl?: string;
    emailVerified: boolean;
    referralCode?: string;
    ip: string;
    userAgent: string;
  }): {
    ok: boolean;
    statusCode: number;
    error?: string;
    user?: RegisteredUserView;
    sessionToken?: string;
  } {
    const cleanEmail = normalizeAccountEmail(params.email);
    const mobileCheck = params.mobileNumber ? validateMobileNumber(params.mobileNumber) : null;
    const cleanMobile = mobileCheck?.valid && mobileCheck.normalized ? mobileCheck.normalized : '';
    let user = this.state.users.find(
      (u) =>
        u.status !== 'deleted' &&
        (u.firebaseUid === params.firebaseUid ||
          u.id === params.firebaseUid ||
          (Array.isArray(u.historicalIds) && u.historicalIds.includes(params.firebaseUid)) ||
          (cleanEmail && normalizeAccountEmail(u.email) === cleanEmail))
    );
    const now = new Date().toISOString();

    if (!user) {
      if (!this.state.websiteSettings.registrationEnabled) {
        return { ok: false, statusCode: 403, error: 'New user registrations are currently paused.' };
      }
      const baseHandle = (cleanEmail.split('@')[0] || 'publisher')
        .toLowerCase()
        .replace(/[^a-z0-9_.-]/g, '')
        .replace(/^[^a-z]+/, 'u');
      let username = baseHandle.length >= 3 ? baseHandle.slice(0, 22) : `pub${crypto.randomBytes(2).toString('hex')}`;
      while (this.state.users.some((u) => u.username === username)) {
        username = `${baseHandle.slice(0, 18)}${crypto.randomBytes(2).toString('hex')}`;
      }
      let referredByUid: string | undefined;
      const refInput = String(params.referralCode || '').trim().toUpperCase();
      if (refInput) {
        const refUser = this.state.users.find(
          (u) => u.referralCode.toUpperCase() === refInput && u.status === 'active'
        );
        if (refUser) referredByUid = refUser.id;
      }

      user = {
        id: params.firebaseUid,
        firebaseUid: params.firebaseUid,
        historicalIds: [],
        fullName: (params.fullName || username).trim().slice(0, 80),
        username,
        email: cleanEmail || `${params.firebaseUid}@users.linkearn.local`,
        mobileNumber: cleanMobile,
        passwordHash: '',
        avatarUrl: params.avatarUrl,
        referralCode: this.generateReferralCodeForUser(username),
        referredByUid,
        status: 'active',
        emailVerified: params.emailVerified,
        twoFactorEnabled: false,
        createdAt: now,
        updatedAt: now,
        lastLoginAt: now,
      };
      this.state.users.unshift(user);
      this.getOrCreateWallet(user.id);
    } else {
      if (user.status === 'blocked' || user.status === 'suspended') {
        return {
          ok: false,
          statusCode: 403,
          error: `Account status is ${user.status}. Please contact support.`,
        };
      }
      const hist = new Set<string>(Array.isArray(user.historicalIds) ? user.historicalIds : []);
      if (user.firebaseUid && user.firebaseUid !== user.id) {
        hist.add(user.firebaseUid);
      }
      if (params.firebaseUid && params.firebaseUid !== user.id) {
        hist.add(params.firebaseUid);
      }
      user.historicalIds = Array.from(hist);
      user.firebaseUid = params.firebaseUid;
      if (cleanEmail && (!user.email || user.email.endsWith('@users.linkearn.local'))) {
        user.email = cleanEmail;
      }
      if (cleanMobile && !user.mobileNumber) {
        user.mobileNumber = cleanMobile;
      }
      if (params.emailVerified) user.emailVerified = true;
      if (params.avatarUrl && !user.avatarUrl) user.avatarUrl = params.avatarUrl;
      user.lastLoginAt = now;
      user.updatedAt = now;
    }

    this.consolidateUsersByNormalizedEmail();
    const canonicalUser =
      (cleanEmail
        ? this.state.users.find(
            (u) => u.status !== 'deleted' && normalizeAccountEmail(u.email) === cleanEmail
          )
        : undefined) || user;

    const session = this.createUserSessionRecord({
      userId: canonicalUser.id,
      ip: params.ip,
      userAgent: params.userAgent,
      rememberMe: true,
    });
    this.persist();

    return {
      ok: true,
      statusCode: 200,
      user: this.toRegisteredUserView(canonicalUser),
      sessionToken: session.rawToken,
    };
  }

  verifyUserSessionToken(rawToken: string, nowMs = Date.now()): {
    user: RegisteredUserView;
    session: StoredUserSession;
  } | null {
    if (!rawToken) return null;
    const hash = this.hashToken(rawToken);
    const session = this.state.userSessions.find((s) => s.tokenHash === hash);
    if (!session || session.revoked || Date.parse(session.expiresAt) <= nowMs) return null;
    const user = this.state.users.find((u) => u.id === session.userId && u.status === 'active');
    if (!user) return null;
    return { user: this.toRegisteredUserView(user), session };
  }

  getUserById(userId: string): RegisteredUserView | null {
    const user = this.state.users.find((u) => u.id === userId && u.status !== 'deleted');
    return user ? this.toRegisteredUserView(user, true) : null;
  }

  revokeUserSessionByToken(rawToken: string): void {
    if (!rawToken) return;
    const hash = this.hashToken(rawToken);
    const session = this.state.userSessions.find((s) => s.tokenHash === hash);
    if (session) {
      session.revoked = true;
      this.persist();
    }
  }

  createPasswordResetToken(identifier: string): {
    ok: boolean;
    resetToken?: string;
    email?: string;
    userName?: string;
  } {
    const clean = String(identifier || '').trim().toLowerCase();
    const user = this.state.users.find(
      (u) => (u.email === clean || u.username === clean) && u.status === 'active'
    );
    if (!user) {
      return { ok: true };
    }
    const rawToken = crypto.randomBytes(24).toString('base64url');
    const nowMs = Date.now();
    this.state.passwordResets.unshift({
      resetId: `rst_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      userId: user.id,
      tokenHash: this.hashToken(rawToken),
      createdAt: new Date(nowMs).toISOString(),
      expiresAt: new Date(nowMs + 30 * 60_000).toISOString(),
      used: false,
    });
    if (this.state.passwordResets.length > 200) {
      this.state.passwordResets.length = 200;
    }
    this.persist();
    return { ok: true, resetToken: rawToken, email: user.email, userName: user.fullName };
  }

  completePasswordReset(params: {
    token: string;
    newPassword: string;
    confirmPassword: string;
  }): { ok: boolean; error?: string } {
    const cleanToken = String(params.token || '').trim();
    if (!cleanToken) return { ok: false, error: 'Missing password reset token.' };
    if (params.newPassword !== params.confirmPassword) {
      return { ok: false, error: 'Password and confirmation do not match.' };
    }
    const check = validateStrongPassword(params.newPassword);
    if (!check.valid) return { ok: false, error: check.reason };

    const hash = this.hashToken(cleanToken);
    const rec = this.state.passwordResets.find(
      (r) => r.tokenHash === hash && !r.used && Date.parse(r.expiresAt) > Date.now()
    );
    if (!rec) {
      return { ok: false, error: 'Reset link is invalid or has expired.' };
    }
    const user = this.state.users.find((u) => u.id === rec.userId && u.status !== 'deleted');
    if (!user) return { ok: false, error: 'User account not found.' };

    user.passwordHash = hashAdminPassword(params.newPassword);
    user.updatedAt = new Date().toISOString();
    rec.used = true;
    this.persist();
    return { ok: true };
  }

  adminCreatePasswordResetForUser(params: {
    userId: string;
    actorId: string;
    actorEmail: string;
  }): {
    ok: boolean;
    error?: string;
    resetToken?: string;
    email?: string;
    userName?: string;
    expiresAt?: string;
  } {
    const user = this.state.users.find((u) => u.id === params.userId && u.status !== 'deleted');
    if (!user) {
      return { ok: false, error: 'User account not found.' };
    }
    const rawToken = crypto.randomBytes(24).toString('base64url');
    const nowMs = Date.now();
    const expiresAt = new Date(nowMs + 30 * 60_000).toISOString();
    this.state.passwordResets.unshift({
      resetId: `rst_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      userId: user.id,
      tokenHash: this.hashToken(rawToken),
      createdAt: new Date(nowMs).toISOString(),
      expiresAt,
      used: false,
    });
    if (this.state.passwordResets.length > 200) {
      this.state.passwordResets.length = 200;
    }
    this.appendAuditLog({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: 'admin_password_reset_issued',
      targetType: 'user',
      targetId: user.id,
      summary: `Issued single-use 30m password reset link for ${user.email}`,
    });
    this.persist();
    return {
      ok: true,
      resetToken: rawToken,
      email: user.email,
      userName: user.fullName,
      expiresAt,
    };
  }

  updateUserProfile(params: {
    userId: string;
    fullName?: string;
    mobileNumber?: string;
    avatarUrl?: string;
    twoFactorEnabled?: boolean;
  }): { ok: boolean; error?: string; user?: RegisteredUserView } {
    const user = this.state.users.find((u) => u.id === params.userId && u.status !== 'deleted');
    if (!user) return { ok: false, error: 'User account not found.' };

    if (typeof params.fullName === 'string' && params.fullName.trim()) {
      const check = validateFullName(params.fullName);
      if (!check.valid || !check.normalized) return { ok: false, error: check.reason };
      user.fullName = check.normalized;
    }
    if (typeof params.mobileNumber === 'string' && params.mobileNumber.trim()) {
      const mobCheck = validateMobileNumber(params.mobileNumber);
      if (!mobCheck.valid || !mobCheck.normalized) return { ok: false, error: mobCheck.reason };
      const dup = this.state.users.some(
        (u) => u.id !== user.id && u.mobileNumber === mobCheck.normalized && u.status !== 'deleted'
      );
      if (dup) {
        return { ok: false, error: 'This mobile number is already used by another account.' };
      }
      user.mobileNumber = mobCheck.normalized;
    }
    if (typeof params.avatarUrl === 'string') {
      user.avatarUrl = params.avatarUrl.trim().slice(0, 300) || undefined;
    }
    if (typeof params.twoFactorEnabled === 'boolean') {
      user.twoFactorEnabled = params.twoFactorEnabled;
    }
    user.updatedAt = new Date().toISOString();
    this.persist();
    return { ok: true, user: this.toRegisteredUserView(user, true) };
  }

  changeUserPassword(params: {
    userId: string;
    currentPassword: string;
    newPassword: string;
  }): { ok: boolean; error?: string } {
    const user = this.state.users.find((u) => u.id === params.userId && u.status !== 'deleted');
    if (!user) return { ok: false, error: 'User not found.' };
    if (user.passwordHash && !verifyAdminPassword(params.currentPassword, user.passwordHash)) {
      return { ok: false, error: 'Current password is incorrect.' };
    }
    const check = validateStrongPassword(params.newPassword);
    if (!check.valid) return { ok: false, error: check.reason };
    user.passwordHash = hashAdminPassword(params.newPassword);
    user.updatedAt = new Date().toISOString();
    this.persist();
    return { ok: true };
  }

  listUserReferrals(userId: string): Array<{
    id: string;
    fullName: string;
    username: string;
    status: string;
    createdAt: string;
    commissionEarnedPaise: number;
  }> {
    const pct = this.state.websiteSettings.referralCommissionPct ?? 10;
    return this.state.users
      .filter((u) => u.referredByUid === userId && u.status !== 'deleted')
      .map((u) => {
        const w = this.getOrCreateWallet(u.id);
        return {
          id: u.id,
          fullName: u.fullName,
          username: u.username,
          status: u.status === 'active' ? 'qualified' : u.status,
          createdAt: u.createdAt,
          commissionEarnedPaise: Math.round((w.totalEarningsPaise * pct) / 100),
        };
      });
  }

  adminListUsers(filters?: { search?: string; status?: string }): RegisteredUserView[] {
    const search = String(filters?.search || '').trim().toLowerCase();
    const status = String(filters?.status || 'all').trim();
    return this.state.users
      .filter((u) => {
        if (status !== 'all' && u.status !== status) return false;
        if (search) {
          return (
            u.fullName.toLowerCase().includes(search) ||
            u.username.toLowerCase().includes(search) ||
            u.email.toLowerCase().includes(search) ||
            u.mobileNumber.toLowerCase().includes(search)
          );
        }
        return true;
      })
      .map((u) => this.toRegisteredUserView(u, true));
  }

  adminUpdateUserStatus(params: {
    userId: string;
    status: 'active' | 'suspended' | 'blocked' | 'deleted';
    actorId: string;
    actorEmail: string;
    reason?: string;
  }): { ok: boolean; error?: string; user?: RegisteredUserView } {
    const user = this.state.users.find((u) => u.id === params.userId);
    if (!user) return { ok: false, error: 'User not found.' };
    user.status = params.status;
    user.updatedAt = new Date().toISOString();
    if (params.status !== 'active') {
      for (const s of this.state.userSessions) {
        if (s.userId === user.id) s.revoked = true;
      }
    }
    this.appendAuditLog({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: `admin_user_status_${params.status}`,
      targetType: 'user',
      targetId: user.id,
      summary: `Set user ${user.username} (${user.email}) status -> ${params.status}${
        params.reason ? `: ${params.reason}` : ''
      }`,
    });
    return { ok: true, user: this.toRegisteredUserView(user, true) };
  }

  // ==========================================
  // Wallets & Atomic Financial Ledger (INR Paise)
  // ==========================================
  private toWalletSummary(w: StoredUserWallet): UserWalletSummary {
    const todayKey = new Date().toISOString().slice(0, 10);
    const activeCurrency: SiteCurrency = 'INR';
    return {
      walletId: w.walletId,
      userId: w.userId,
      currency: activeCurrency,
      availableBalancePaise: w.availableBalancePaise,
      pendingBalancePaise: w.pendingBalancePaise,
      totalEarningsPaise: w.totalEarningsPaise,
      totalWithdrawalsPaise: w.totalWithdrawalsPaise,
      todayEarningsPaise: w.todayDate === todayKey ? w.todayEarningsPaise : 0,
      referralEarningsPaise: w.referralEarningsPaise,
      updatedAt: w.updatedAt,
    };
  }

  private getOrCreateWallet(userId: string): StoredUserWallet {
    const owner = this.findUserByAnyId(userId);
    const canonicalUserId = owner?.id || userId;
    const canonicalEmail = owner ? normalizeAccountEmail(owner.email) : '';
    let wallet = this.state.userWallets.find(
      (w) =>
        w.userId === canonicalUserId ||
        w.userId === userId ||
        (canonicalEmail && w.userEmail && normalizeAccountEmail(w.userEmail) === canonicalEmail)
    );
    const todayKey = new Date().toISOString().slice(0, 10);
    const activeCurrency: SiteCurrency = 'INR';
    if (!wallet) {
      wallet = {
        walletId: `wal_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
        userId: canonicalUserId,
        userEmail: canonicalEmail || undefined,
        currency: activeCurrency,
        availableBalancePaise: 0,
        pendingBalancePaise: 0,
        totalEarningsPaise: 0,
        totalWithdrawalsPaise: 0,
        todayEarningsPaise: 0,
        todayDate: todayKey,
        referralEarningsPaise: 0,
        updatedAt: new Date().toISOString(),
      };
      this.state.userWallets.push(wallet);
    } else {
      if (wallet.userId !== canonicalUserId) {
        wallet.userId = canonicalUserId;
      }
      if (canonicalEmail && wallet.userEmail !== canonicalEmail) {
        wallet.userEmail = canonicalEmail;
      }
      if (wallet.todayDate !== todayKey) {
        wallet.todayDate = todayKey;
        wallet.todayEarningsPaise = 0;
      }
    }
    return wallet;
  }

  getUserWallet(userId: string): UserWalletSummary {
    return this.toWalletSummary(this.getOrCreateWallet(userId));
  }

  listWalletTransactions(userId?: string, limit = 150): WalletTransactionRecord[] {
    if (!userId) return this.state.walletTransactions.slice(0, limit);
    const matcher = this.getIdentityMatcher(userId);
    const items = this.state.walletTransactions.filter((t) =>
      matcher.matchesOwner(t.userId, t.userEmail)
    );
    return items.slice(0, limit);
  }

  private appendWalletTx(tx: Omit<StoredWalletTransaction, 'transactionId' | 'createdAt'>): void {
    this.state.walletTransactions.unshift({
      transactionId: `tx_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      ...tx,
      createdAt: new Date().toISOString(),
    });
    if (this.state.walletTransactions.length > 2000) {
      this.state.walletTransactions.length = 2000;
    }
  }

  creditUserWallet(params: {
    userId: string;
    amountPaise: number;
    type: 'link_earning' | 'file_earning' | 'referral_bonus';
    reference: string;
    note: string;
  }): UserWalletSummary {
    const amount = Math.max(0, Math.round(params.amountPaise));
    const wallet = this.getOrCreateWallet(params.userId);
    if (amount === 0) return this.toWalletSummary(wallet);
    const user = this.findUserByAnyId(params.userId) || this.findUserByAnyId(wallet.userId);
    const canonicalUserId = user?.id || wallet.userId || params.userId;
    const canonicalEmail = normalizeAccountEmail(user?.email || wallet.userEmail || '');
    const now = new Date().toISOString();
    wallet.userId = canonicalUserId;
    if (canonicalEmail) wallet.userEmail = canonicalEmail;
    wallet.availableBalancePaise += amount;
    wallet.totalEarningsPaise += amount;
    wallet.todayEarningsPaise += amount;
    if (params.type === 'referral_bonus') {
      wallet.referralEarningsPaise += amount;
    }
    wallet.updatedAt = now;
    this.appendWalletTx({
      userId: canonicalUserId,
      userEmail: canonicalEmail,
      amountPaise: amount,
      direction: 'credit',
      type: params.type,
      status: 'completed',
      reference: params.reference,
      note: params.note,
      balanceAfterPaise: wallet.availableBalancePaise,
    });
    this.persist();
    return this.toWalletSummary(wallet);
  }

  adminAdjustUserWallet(params: {
    userId: string;
    action: 'credit' | 'debit';
    amountPaise: number;
    note: string;
    actorId: string;
    actorEmail: string;
  }): { ok: boolean; error?: string; wallet?: UserWalletSummary } {
    const amount = Math.round(params.amountPaise);
    if (!Number.isInteger(amount) || amount <= 0) {
      return { ok: false, error: 'Adjustment amount must be a positive INR amount.' };
    }
    const cleanNote = String(params.note || '').trim();
    if (cleanNote.length < 3) {
      return { ok: false, error: 'Please provide an audit note for wallet adjustments.' };
    }
    const user = this.state.users.find((u) => u.id === params.userId && u.status !== 'deleted');
    if (!user) return { ok: false, error: 'User not found.' };

    const wallet = this.getOrCreateWallet(user.id);
    if (params.action === 'debit' && wallet.availableBalancePaise < amount) {
      return { ok: false, error: 'Cannot debit more than user available balance.' };
    }

    const now = new Date().toISOString();
    if (params.action === 'credit') {
      wallet.availableBalancePaise += amount;
      wallet.totalEarningsPaise += amount;
      wallet.todayEarningsPaise += amount;
    } else {
      wallet.availableBalancePaise -= amount;
    }
    wallet.updatedAt = now;

    this.appendWalletTx({
      userId: user.id,
      userEmail: user.email,
      amountPaise: amount,
      direction: params.action,
      type: params.action === 'credit' ? 'admin_credit' : 'admin_debit',
      status: 'completed',
      reference: `adj_${Date.now()}`,
      note: cleanNote,
      balanceAfterPaise: wallet.availableBalancePaise,
    });
    const activeCurrency: SiteCurrency = 'INR';
    this.appendAuditLog({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: `admin_wallet_${params.action}`,
      targetType: 'user_wallet',
      targetId: user.id,
      summary: `${params.action === 'credit' ? 'Credited' : 'Debited'} ${formatCurrency(amount, activeCurrency)} ${
        params.action === 'credit' ? 'to' : 'from'
      } ${user.email}: ${cleanNote}`,
    });

    return { ok: true, wallet: this.toWalletSummary(wallet) };
  }

  adminListWallets(): Array<UserWalletSummary & { userName: string; userEmail: string; username: string }> {
    return this.state.users
      .filter((u) => u.status !== 'deleted')
      .map((u) => ({
        ...this.toWalletSummary(this.getOrCreateWallet(u.id)),
        userName: u.fullName,
        userEmail: u.email,
        username: u.username,
      }));
  }

  // ==========================================
  // Multi-UPI Accounts Management (Zero PIN/OTP)
  // ==========================================
  private toUpiSummary(u: StoredUpiAccount): UpiAccountSummary {
    const owner = this.state.users.find((usr) => usr.id === u.userId);
    return {
      ...u,
      userEmail: owner?.email,
      userName: owner?.fullName,
    };
  }

  listUserUpiAccounts(userId: string): UpiAccountSummary[] {
    const matcher = this.getIdentityMatcher(userId);
    return this.state.upiAccounts
      .filter((u) => matcher.matchesOwner(u.userId))
      .map((u) => this.toUpiSummary(u));
  }

  addUpiAccount(params: {
    userId: string;
    accountHolderName: string;
    upiId: string;
    confirmUpiId?: string;
    provider: UpiProviderApp;
    isDefault?: boolean;
  }): { ok: boolean; error?: string; account?: UpiAccountSummary } {
    const nameCheck = validateFullName(params.accountHolderName);
    if (!nameCheck.valid || !nameCheck.normalized) return { ok: false, error: nameCheck.reason };
    const vpaCheck = validateUpiVpa(params.upiId);
    if (!vpaCheck.valid || !vpaCheck.normalized) return { ok: false, error: vpaCheck.reason };
    if (
      params.confirmUpiId !== undefined &&
      String(params.confirmUpiId || '').trim().toLowerCase() !== vpaCheck.normalized
    ) {
      return { ok: false, error: 'UPI ID and confirmation do not match.' };
    }

    const userUpis = this.state.upiAccounts.filter((u) => u.userId === params.userId);
    if (userUpis.some((u) => u.upiId === vpaCheck.normalized)) {
      return { ok: false, error: 'This UPI ID is already saved to your profile.' };
    }

    const shouldDefault = params.isDefault || userUpis.length === 0;
    if (shouldDefault) {
      for (const existing of userUpis) existing.isDefault = false;
    }

    const now = new Date().toISOString();
    const record: StoredUpiAccount = {
      upiAccountId: `upi_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      userId: params.userId,
      accountHolderName: nameCheck.normalized,
      upiId: vpaCheck.normalized,
      provider: params.provider || 'Other',
      verificationStatus: 'pending',
      isDefault: shouldDefault,
      createdAt: now,
      updatedAt: now,
    };
    this.state.upiAccounts.unshift(record);
    this.persist();
    return { ok: true, account: this.toUpiSummary(record) };
  }

  setDefaultUpiAccount(userId: string, upiAccountId: string): boolean {
    const target = this.state.upiAccounts.find(
      (u) => u.upiAccountId === upiAccountId && u.userId === userId
    );
    if (!target) return false;
    for (const u of this.state.upiAccounts) {
      if (u.userId === userId) u.isDefault = u.upiAccountId === upiAccountId;
    }
    target.updatedAt = new Date().toISOString();
    this.persist();
    return true;
  }

  deleteUpiAccount(userId: string, upiAccountId: string): { ok: boolean; error?: string } {
    const idx = this.state.upiAccounts.findIndex(
      (u) => u.upiAccountId === upiAccountId && u.userId === userId
    );
    if (idx === -1) return { ok: false, error: 'UPI account not found.' };
    const hasPendingWithdrawal = this.state.withdrawals.some(
      (w) =>
        w.upiAccountId === upiAccountId &&
        ['pending', 'under_review', 'approved', 'processing'].includes(w.status)
    );
    if (hasPendingWithdrawal) {
      return {
        ok: false,
        error: 'Cannot delete a UPI ID linked to an active pending withdrawal request.',
      };
    }
    const [removed] = this.state.upiAccounts.splice(idx, 1);
    if (removed.isDefault) {
      const next = this.state.upiAccounts.find((u) => u.userId === userId);
      if (next) next.isDefault = true;
    }
    this.persist();
    return { ok: true };
  }

  adminListUpiAccounts(): UpiAccountSummary[] {
    return this.state.upiAccounts.map((u) => this.toUpiSummary(u));
  }

  adminVerifyUpiAccount(params: {
    upiAccountId: string;
    status: 'verified' | 'rejected' | 'pending';
    actorId: string;
    actorEmail: string;
  }): { ok: boolean; error?: string; account?: UpiAccountSummary } {
    const rec = this.state.upiAccounts.find((u) => u.upiAccountId === params.upiAccountId);
    if (!rec) return { ok: false, error: 'UPI account not found.' };
    rec.verificationStatus = params.status;
    rec.updatedAt = new Date().toISOString();
    this.appendAuditLog({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: `upi_account_${params.status}`,
      targetType: 'upi_account',
      targetId: rec.upiAccountId,
      summary: `Marked UPI ${rec.upiId} as ${params.status}`,
    });
    return { ok: true, account: this.toUpiSummary(rec) };
  }

  // ==========================================
  // AES-256-GCM Encrypted Bank Accounts Management
  // ==========================================
  private toBankSummary(b: StoredBankAccount): BankAccountSummary {
    const owner = this.state.users.find((usr) => usr.id === b.userId);
    return {
      bankAccountId: b.bankAccountId,
      userId: b.userId,
      userEmail: owner?.email,
      userName: owner?.fullName,
      accountHolderName: b.accountHolderName,
      bankName: b.bankName,
      maskedAccountNumber: b.maskedAccountNumber,
      ifscCode: b.ifscCode,
      accountType: b.accountType,
      branchName: b.branchName,
      verificationStatus: b.verificationStatus,
      isDefault: b.isDefault,
      createdAt: b.createdAt,
      updatedAt: b.updatedAt,
    };
  }

  listUserBankAccounts(userId: string): BankAccountSummary[] {
    const matcher = this.getIdentityMatcher(userId);
    return this.state.bankAccounts
      .filter((b) => matcher.matchesOwner(b.userId))
      .map((b) => this.toBankSummary(b));
  }

  addBankAccount(params: {
    userId: string;
    accountHolderName: string;
    bankName: string;
    accountNumber: string;
    confirmAccountNumber: string;
    ifscCode: string;
    accountType: 'Savings' | 'Current';
    branchName?: string;
    isDefault?: boolean;
  }): { ok: boolean; error?: string; account?: BankAccountSummary } {
    const holderCheck = validateFullName(params.accountHolderName);
    if (!holderCheck.valid || !holderCheck.normalized) return { ok: false, error: holderCheck.reason };
    const cleanBank = String(params.bankName || '').trim();
    if (cleanBank.length < 2 || cleanBank.length > 80) {
      return { ok: false, error: 'Bank name must be between 2 and 80 characters.' };
    }
    const accCheck = validateBankAccountNumber(params.accountNumber);
    if (!accCheck.valid || !accCheck.normalized) return { ok: false, error: accCheck.reason };
    const confClean = String(params.confirmAccountNumber || '').replace(/[\s-]/g, '');
    if (confClean !== accCheck.normalized) {
      return { ok: false, error: 'Account Number and Confirm Account Number do not match.' };
    }
    const ifscCheck = validateIfscCode(params.ifscCode);
    if (!ifscCheck.valid || !ifscCheck.normalized) return { ok: false, error: ifscCheck.reason };

    const masked = maskBankAccountNumber(accCheck.normalized);
    const userBanks = this.state.bankAccounts.filter((b) => b.userId === params.userId);
    const shouldDefault = params.isDefault || userBanks.length === 0;
    if (shouldDefault) {
      for (const b of userBanks) b.isDefault = false;
    }

    const now = new Date().toISOString();
    const rec: StoredBankAccount = {
      bankAccountId: `bnk_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      userId: params.userId,
      accountHolderName: holderCheck.normalized,
      bankName: cleanBank,
      accountNumberEnc: encryptSecret(accCheck.normalized, this.vaultDir),
      maskedAccountNumber: masked,
      ifscCode: ifscCheck.normalized,
      accountType: params.accountType === 'Current' ? 'Current' : 'Savings',
      branchName: String(params.branchName || '').trim().slice(0, 80),
      verificationStatus: 'pending',
      isDefault: shouldDefault,
      createdAt: now,
      updatedAt: now,
    };

    this.state.bankAccounts.unshift(rec);
    this.persist();
    return { ok: true, account: this.toBankSummary(rec) };
  }

  setDefaultBankAccount(userId: string, bankAccountId: string): boolean {
    const target = this.state.bankAccounts.find(
      (b) => b.bankAccountId === bankAccountId && b.userId === userId
    );
    if (!target) return false;
    for (const b of this.state.bankAccounts) {
      if (b.userId === userId) b.isDefault = b.bankAccountId === bankAccountId;
    }
    target.updatedAt = new Date().toISOString();
    this.persist();
    return true;
  }

  deleteBankAccount(userId: string, bankAccountId: string): { ok: boolean; error?: string } {
    const idx = this.state.bankAccounts.findIndex(
      (b) => b.bankAccountId === bankAccountId && b.userId === userId
    );
    if (idx === -1) return { ok: false, error: 'Bank account not found.' };
    const hasPending = this.state.withdrawals.some(
      (w) =>
        w.bankAccountId === bankAccountId &&
        ['pending', 'under_review', 'approved', 'processing'].includes(w.status)
    );
    if (hasPending) {
      return {
        ok: false,
        error: 'Cannot delete a bank account linked to an active pending withdrawal.',
      };
    }
    const [removed] = this.state.bankAccounts.splice(idx, 1);
    if (removed.isDefault) {
      const next = this.state.bankAccounts.find((b) => b.userId === userId);
      if (next) next.isDefault = true;
    }
    this.persist();
    return { ok: true };
  }

  adminListBankAccounts(): BankAccountSummary[] {
    return this.state.bankAccounts.map((b) => this.toBankSummary(b));
  }

  adminRevealBankAccount(params: {
    bankAccountId: string;
    actorId: string;
    actorEmail: string;
  }): { ok: boolean; error?: string; accountNumber?: string; summary?: BankAccountSummary } {
    const rec = this.state.bankAccounts.find((b) => b.bankAccountId === params.bankAccountId);
    if (!rec) return { ok: false, error: 'Bank account not found.' };
    try {
      const accountNumber = decryptSecret(rec.accountNumberEnc, this.vaultDir);
      this.appendAuditLog({
        actorId: params.actorId,
        actorEmail: params.actorEmail,
        action: 'bank_account_revealed',
        targetType: 'bank_account',
        targetId: rec.bankAccountId,
        summary: `Audited full bank account decrypt (${rec.bankName} / ${rec.maskedAccountNumber}) for payout inspection`,
      });
      return { ok: true, accountNumber, summary: this.toBankSummary(rec) };
    } catch {
      return { ok: false, error: 'Unable to decrypt stored bank account number.' };
    }
  }

  adminVerifyBankAccount(params: {
    bankAccountId: string;
    status: 'verified' | 'rejected' | 'pending';
    actorId: string;
    actorEmail: string;
  }): { ok: boolean; error?: string; account?: BankAccountSummary } {
    const rec = this.state.bankAccounts.find((b) => b.bankAccountId === params.bankAccountId);
    if (!rec) return { ok: false, error: 'Bank account not found.' };
    rec.verificationStatus = params.status;
    rec.updatedAt = new Date().toISOString();
    this.appendAuditLog({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: `bank_account_${params.status}`,
      targetType: 'bank_account',
      targetId: rec.bankAccountId,
      summary: `Marked Bank Account (${rec.bankName} ${rec.maskedAccountNumber}) as ${params.status}`,
    });
    return { ok: true, account: this.toBankSummary(rec) };
  }

  // ==========================================
  // Atomic Withdrawals & Manual UTR Settlement
  // ==========================================
  submitWithdrawalRequest(params: {
    userId: string;
    method: 'upi' | 'bank_transfer';
    amountPaise: number;
    accountId: string;
  }): { ok: boolean; statusCode: number; error?: string; withdrawal?: WithdrawalRecord } {
    const user = this.state.users.find((u) => u.id === params.userId && u.status === 'active');
    if (!user) {
      return { ok: false, statusCode: 403, error: 'Active account required to withdraw.' };
    }

    const settings = this.state.websiteSettings;
    if (params.method === 'upi' && !settings.upiWithdrawalEnabled) {
      return { ok: false, statusCode: 403, error: 'UPI withdrawals are temporarily disabled.' };
    }
    if (params.method === 'bank_transfer' && !settings.bankWithdrawalEnabled) {
      return { ok: false, statusCode: 403, error: 'Bank transfer withdrawals are temporarily disabled.' };
    }

    const wallet = this.getOrCreateWallet(user.id);
    const todayWithdrawnPaise = this.getUserTodayWithdrawnPaise(user.id);
    const bounds = validateWithdrawalBounds({
      amountPaise: Math.round(params.amountPaise),
      availableBalancePaise: wallet.availableBalancePaise,
      minWithdrawalPaise: settings.minWithdrawalPaise,
      maxWithdrawalPaise: settings.maxWithdrawalPaise,
      dailyWithdrawalLimitPaise: settings.dailyWithdrawalLimitPaise,
      todayWithdrawnPaise,
      currency: settings.currency,
    });
    if (!bounds.valid) {
      return { ok: false, statusCode: 400, error: bounds.reason };
    }

    let destinationLabel = '';
    let maskedDestination = '';
    let upiAccountId: string | undefined;
    let bankAccountId: string | undefined;

    if (params.method === 'upi') {
      const upi = this.state.upiAccounts.find(
        (u) => u.upiAccountId === params.accountId && u.userId === user.id
      );
      if (!upi) return { ok: false, statusCode: 400, error: 'Select a valid saved UPI ID.' };
      upiAccountId = upi.upiAccountId;
      destinationLabel = `${upi.provider} (${upi.upiId})`;
      maskedDestination = upi.upiId;
    } else {
      const bank = this.state.bankAccounts.find(
        (b) => b.bankAccountId === params.accountId && b.userId === user.id
      );
      if (!bank) return { ok: false, statusCode: 400, error: 'Select a valid saved bank account.' };
      bankAccountId = bank.bankAccountId;
      destinationLabel = `${bank.bankName} · ${bank.ifscCode}`;
      maskedDestination = bank.maskedAccountNumber;
    }

    const amount = Math.round(params.amountPaise);
    const now = new Date().toISOString();
    const withdrawalId = `wd_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;

    // Atomic balance lock: move from availableBalancePaise -> pendingBalancePaise
    wallet.availableBalancePaise -= amount;
    wallet.pendingBalancePaise += amount;
    wallet.updatedAt = now;

    const withdrawal: WithdrawalRecord = {
      withdrawalId,
      userId: user.id,
      userEmail: user.email,
      userName: user.fullName,
      username: user.username,
      amountPaise: amount,
      method: params.method,
      upiAccountId,
      bankAccountId,
      destinationLabel,
      maskedDestination,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    };
    this.state.withdrawals.unshift(withdrawal);
    this.appendWalletTx({
      userId: user.id,
      userEmail: user.email,
      amountPaise: amount,
      direction: 'debit',
      type: 'withdrawal_reserve',
      status: 'pending',
      reference: withdrawalId,
      note: `Reserved for ${params.method === 'upi' ? 'UPI' : 'Bank'} payout (${maskedDestination})`,
      balanceAfterPaise: wallet.availableBalancePaise,
    });
    this.persist();

    return { ok: true, statusCode: 201, withdrawal };
  }

  getUserTodayWithdrawnPaise(userId: string): number {
    const matcher = this.getIdentityMatcher(userId);
    return sumDailyNonRejectedWithdrawals(
      this.state.withdrawals.filter((w) => matcher.matchesOwner(w.userId, w.userEmail))
    );
  }

  listUserWithdrawals(userId: string): WithdrawalRecord[] {
    const matcher = this.getIdentityMatcher(userId);
    return this.state.withdrawals.filter((w) => matcher.matchesOwner(w.userId, w.userEmail));
  }

  adminListWithdrawals(status?: string): WithdrawalRecord[] {
    if (!status || status === 'all') return [...this.state.withdrawals];
    return this.state.withdrawals.filter((w) => w.status === status);
  }

  private createUserPayoutNotification(params: {
    userId: string;
    withdrawal: WithdrawalRecord;
    payoutStatus: 'approved' | 'paid' | 'rejected';
    utrReference?: string;
    rejectionReason?: string;
  }): UserNotificationRecord {
    if (!Array.isArray(this.state.userNotifications)) {
      this.state.userNotifications = [];
    }
    const curr: SiteCurrency = 'INR';
    const formattedAmt = formatCurrency(params.withdrawal.amountPaise, curr);
    const cleanUtr = params.utrReference?.trim() || undefined;

    if (params.payoutStatus === 'approved' || params.payoutStatus === 'paid') {
      // Avoid double-triggering celebration for the same withdrawal if admin first Approved then Marked Paid
      for (const existing of this.state.userNotifications) {
        if (existing.userId === params.userId && existing.withdrawalId === params.withdrawal.withdrawalId) {
          existing.celebrationPending = false;
        }
      }
    }

    const title =
      params.payoutStatus === 'paid'
        ? `Payment Successful — ${formattedAmt}`
        : params.payoutStatus === 'approved'
          ? `Withdrawal Approved — ${formattedAmt}`
          : `Withdrawal Rejected — ${formattedAmt}`;

    const message =
      params.payoutStatus === 'paid'
        ? `Your withdrawal of ${formattedAmt} to ${params.withdrawal.destinationLabel} has been marked Paid.${cleanUtr ? ` Transaction / UTR ID: ${cleanUtr}.` : ''}`
        : params.payoutStatus === 'approved'
          ? `Great news! Your withdrawal request of ${formattedAmt} to ${params.withdrawal.destinationLabel} was approved by Admin.${cleanUtr ? ` Reference: ${cleanUtr}.` : ''}`
          : `Your withdrawal of ${formattedAmt} was rejected and refunded to your available balance. Reason: ${params.rejectionReason || 'Contact support'}.`;

    const note: UserNotificationRecord = {
      notificationId: `ntf_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      userId: params.userId,
      category: 'withdrawal',
      title,
      message,
      amountPaise: params.withdrawal.amountPaise,
      currency: curr,
      payoutStatus: params.payoutStatus,
      withdrawalId: params.withdrawal.withdrawalId,
      utrReference: cleanUtr,
      read: false,
      celebrationPending: params.payoutStatus === 'paid' || params.payoutStatus === 'approved',
      createdAt: new Date().toISOString(),
    };

    this.state.userNotifications.unshift(note);
    if (this.state.userNotifications.length > 2000) {
      this.state.userNotifications.length = 2000;
    }
    return note;
  }

  listUserNotifications(userId: string, limit = 50): {
    notifications: UserNotificationRecord[];
    unreadCount: number;
    pendingCelebration: UserNotificationRecord | null;
  } {
    const matcher = this.getIdentityMatcher(userId);
    const list = (Array.isArray(this.state.userNotifications) ? this.state.userNotifications : []).filter(
      (n) => matcher.matchesOwner(n.userId)
    );
    const unreadCount = list.filter((n) => !n.read).length;
    const pendingCelebration = list.find((n) => n.celebrationPending && !n.celebratedAt) || null;
    return {
      notifications: list.slice(0, limit).map((n) => ({ ...n })),
      unreadCount,
      pendingCelebration: pendingCelebration ? { ...pendingCelebration } : null,
    };
  }

  markUserNotificationRead(userId: string, notificationId: string): boolean {
    if (!Array.isArray(this.state.userNotifications)) return false;
    const matcher = this.getIdentityMatcher(userId);
    const found = this.state.userNotifications.find(
      (n) => n.notificationId === notificationId && matcher.matchesOwner(n.userId)
    );
    if (!found) return false;
    found.read = true;
    this.persist();
    return true;
  }

  markAllUserNotificationsRead(userId: string): number {
    if (!Array.isArray(this.state.userNotifications)) return 0;
    const matcher = this.getIdentityMatcher(userId);
    let updated = 0;
    for (const n of this.state.userNotifications) {
      if (matcher.matchesOwner(n.userId) && !n.read) {
        n.read = true;
        updated += 1;
      }
    }
    if (updated > 0) this.persist();
    return updated;
  }

  markUserNotificationCelebrated(userId: string, notificationId: string): boolean {
    if (!Array.isArray(this.state.userNotifications)) return false;
    const matcher = this.getIdentityMatcher(userId);
    const found = this.state.userNotifications.find(
      (n) => n.notificationId === notificationId && matcher.matchesOwner(n.userId)
    );
    if (!found) return false;
    found.celebrationPending = false;
    found.celebratedAt = new Date().toISOString();
    found.read = true;
    this.persist();
    return true;
  }

  adminUpdateWithdrawalStatus(params: {
    withdrawalId: string;
    status: 'under_review' | 'approved' | 'processing' | 'rejected';
    rejectionReason?: string;
    adminNote?: string;
    utrReference?: string;
    actorId: string;
    actorEmail: string;
  }): { ok: boolean; error?: string; withdrawal?: WithdrawalRecord } {
    const w = this.state.withdrawals.find((item) => item.withdrawalId === params.withdrawalId);
    if (!w) return { ok: false, error: 'Withdrawal request not found.' };
    if (w.status === 'paid' || w.status === 'rejected') {
      return { ok: false, error: `Withdrawal is already finalized (${w.status}).` };
    }

    const curr: SiteCurrency = 'INR';
    const now = new Date().toISOString();
    if (params.status === 'rejected') {
      const reason = String(params.rejectionReason || '').trim();
      if (reason.length < 3) {
        return { ok: false, error: 'Please specify a rejection reason so the user understands.' };
      }
      // Atomic refund from pendingBalancePaise back to availableBalancePaise
      const wallet = this.getOrCreateWallet(w.userId);
      wallet.pendingBalancePaise = Math.max(0, wallet.pendingBalancePaise - w.amountPaise);
      wallet.availableBalancePaise += w.amountPaise;
      wallet.updatedAt = now;

      w.status = 'rejected';
      w.rejectionReason = reason;
      w.adminNote = params.adminNote?.trim();
      w.reviewedBy = params.actorEmail;
      w.updatedAt = now;

      this.appendWalletTx({
        userId: w.userId,
        userEmail: w.userEmail,
        amountPaise: w.amountPaise,
        direction: 'credit',
        type: 'withdrawal_refund',
        status: 'reversed',
        reference: w.withdrawalId,
        note: `Refunded rejected withdrawal: ${reason}`,
        balanceAfterPaise: wallet.availableBalancePaise,
      });
      this.createUserPayoutNotification({
        userId: w.userId,
        withdrawal: w,
        payoutStatus: 'rejected',
        rejectionReason: reason,
      });
      this.appendAuditLog({
        actorId: params.actorId,
        actorEmail: params.actorEmail,
        action: 'withdrawal_rejected',
        targetType: 'withdrawal',
        targetId: w.withdrawalId,
        summary: `Rejected ${formatCurrency(w.amountPaise, curr)} withdrawal for ${w.userEmail} & refunded wallet: ${reason}`,
      });
      return { ok: true, withdrawal: w };
    }

    w.status = params.status;
    if (params.adminNote) w.adminNote = params.adminNote.trim();
    const optionalUtr = typeof params.utrReference === 'string' ? params.utrReference.trim() : '';
    if (optionalUtr) {
      if (optionalUtr.length < 6 || optionalUtr.length > 64) {
        return { ok: false, error: 'Optional Transaction / UTR Reference must be 6-64 characters.' };
      }
      w.utrReference = optionalUtr;
    }
    w.reviewedBy = params.actorEmail;
    w.updatedAt = now;

    if (params.status === 'approved') {
      this.createUserPayoutNotification({
        userId: w.userId,
        withdrawal: w,
        payoutStatus: 'approved',
        utrReference: w.utrReference,
      });
    }

    this.appendAuditLog({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: `withdrawal_${params.status}`,
      targetType: 'withdrawal',
      targetId: w.withdrawalId,
      summary: `Moved withdrawal ${w.withdrawalId} (${w.userEmail}) to ${params.status}`,
    });
    return { ok: true, withdrawal: w };
  }

  adminConfirmWithdrawalPaid(params: {
    withdrawalId: string;
    utrReference?: string;
    payoutDate?: string;
    notes?: string;
    actorId: string;
    actorEmail: string;
  }): {
    ok: boolean;
    error?: string;
    withdrawal?: WithdrawalRecord;
    payout?: PayoutTransactionRecord;
  } {
    const w = this.state.withdrawals.find((item) => item.withdrawalId === params.withdrawalId);
    if (!w) return { ok: false, error: 'Withdrawal request not found.' };
    if (w.status === 'paid' || w.status === 'rejected') {
      return { ok: false, error: `Withdrawal is already ${w.status}.` };
    }
    const cleanUtr = String(params.utrReference || '').trim();
    if (cleanUtr.length > 0 && (cleanUtr.length < 6 || cleanUtr.length > 64)) {
      return { ok: false, error: 'UTR / Bank Transaction Reference must be 6-64 characters when provided.' };
    }

    const curr: SiteCurrency = 'INR';
    const now = new Date().toISOString();
    const payoutDate = String(params.payoutDate || now.slice(0, 10)).trim();
    const wallet = this.getOrCreateWallet(w.userId);
    wallet.pendingBalancePaise = Math.max(0, wallet.pendingBalancePaise - w.amountPaise);
    wallet.totalWithdrawalsPaise += w.amountPaise;
    wallet.updatedAt = now;

    w.status = 'paid';
    w.utrReference = cleanUtr || w.utrReference || undefined;
    w.payoutDate = payoutDate;
    w.reviewedBy = params.actorEmail;
    if (params.notes) w.adminNote = params.notes.trim();
    w.updatedAt = now;

    const effectiveRef = w.utrReference || `PAYOUT-${w.withdrawalId.slice(-6).toUpperCase()}`;

    const payout: PayoutTransactionRecord = {
      payoutId: `pay_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      withdrawalId: w.withdrawalId,
      userId: w.userId,
      userEmail: w.userEmail,
      method: w.method,
      destinationLabel: `${w.destinationLabel} · ${w.maskedDestination}`,
      amountPaise: w.amountPaise,
      utrReference: effectiveRef,
      payoutDate,
      processedByAdminId: params.actorId,
      processedByEmail: params.actorEmail,
      notes: params.notes?.trim(),
      createdAt: now,
    };
    this.state.payoutTransactions.unshift(payout);

    this.appendWalletTx({
      userId: w.userId,
      userEmail: w.userEmail,
      amountPaise: w.amountPaise,
      direction: 'debit',
      type: 'withdrawal_settled',
      status: 'completed',
      reference: effectiveRef,
      note: w.utrReference
        ? `Paid via ${w.method === 'upi' ? 'UPI' : 'Bank'} (UTR: ${w.utrReference})`
        : `Paid via ${w.method === 'upi' ? 'UPI' : 'Bank'}`,
      balanceAfterPaise: wallet.availableBalancePaise,
    });
    this.createUserPayoutNotification({
      userId: w.userId,
      withdrawal: w,
      payoutStatus: 'paid',
      utrReference: w.utrReference,
    });
    this.appendAuditLog({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: 'withdrawal_confirmed_paid',
      targetType: 'withdrawal',
      targetId: w.withdrawalId,
      summary: `Confirmed Paid ${formatCurrency(w.amountPaise, curr)} for ${w.userEmail}${w.utrReference ? ` with UTR ${w.utrReference}` : ''}`,
    });
    return { ok: true, withdrawal: w, payout };
  }

  adminListPayoutTransactions(): PayoutTransactionRecord[] {
    return [...this.state.payoutTransactions];
  }

  listUserPayoutTransactions(userId: string): PayoutTransactionRecord[] {
    const matcher = this.getIdentityMatcher(userId);
    return this.state.payoutTransactions.filter((p) =>
      matcher.matchesOwner(p.userId, p.userEmail)
    );
  }

  getAdminUserActivityDetail(userId: string): {
    uploadedFiles: UploadedFileRecord[];
    shortLinks: Array<Omit<StoredApiShortLink, 'passwordHash'>>;
    payouts: PayoutTransactionRecord[];
    activitySummary: {
      totalFiles: number;
      totalFileDownloads: number;
      totalEligibleFileDownloads: number;
      fileEarningsPaise: number;
      totalShortLinks: number;
      urlShortLinksCount: number;
      fileShortLinksCount: number;
      totalClicks: number;
      totalValidClicks: number;
      totalValidUrlClicks: number;
      combinedValidEvents: number;
      linkEarningsPaise: number;
      urlLinkEarningsPaise: number;
      ratePerValidDownloadPaise: number;
      globalCpmPaise: number;
      estimatedEarningsFromValidEventsPaise: number;
      creditedActivityEarningsPaise: number;
    };
  } {
    const uploadedFiles = this.listUploadedFiles(userId);
    const shortLinks = this.listApiShortLinks(userId).map((link) => {
      const { passwordHash: _passwordHash, ...safeLink } = link;
      return safeLink;
    });
    const payouts = this.listUserPayoutTransactions(userId);

    const fileCodes = new Set(uploadedFiles.map((f) => f.shortCode));
    const urlOnlyLinks = shortLinks.filter(
      (l) => !fileCodes.has(l.shortCode) && (l.targetType || (l.fileId ? 'file' : 'url')) === 'url'
    );
    const fileShortLinksCount = shortLinks.length - urlOnlyLinks.length;

    const totalFileDownloads = uploadedFiles.reduce((s, f) => s + (f.downloadCount || 0), 0);
    const totalEligibleFileDownloads = uploadedFiles.reduce(
      (s, f) => s + (f.eligibleDownloads || 0),
      0
    );
    const fileEarningsPaise = uploadedFiles.reduce((s, f) => s + (f.earningsPaise || 0), 0);

    const totalClicks = shortLinks.reduce((s, l) => s + (l.totalClicks || 0), 0);
    const totalValidClicks = shortLinks.reduce((s, l) => s + (l.eligibleClicks || 0), 0);
    const totalValidUrlClicks = urlOnlyLinks.reduce((s, l) => s + (l.eligibleClicks || 0), 0);
    const linkEarningsPaise = shortLinks.reduce((s, l) => s + (l.earningsPaise || 0), 0);
    const urlLinkEarningsPaise = urlOnlyLinks.reduce((s, l) => s + (l.earningsPaise || 0), 0);

    const combinedValidEvents = totalEligibleFileDownloads + totalValidUrlClicks;
    const ratePerValidDownloadPaise = Math.max(
      1,
      Math.round(Number(this.state.websiteSettings.clickRatePaise || 20))
    );
    const globalCpmPaise = Math.max(
      100,
      Math.round(Number(this.state.adSettings.globalCpmPaise || ratePerValidDownloadPaise * 1000))
    );

    return {
      uploadedFiles,
      shortLinks,
      payouts,
      activitySummary: {
        totalFiles: uploadedFiles.length,
        totalFileDownloads,
        totalEligibleFileDownloads,
        fileEarningsPaise,
        totalShortLinks: shortLinks.length,
        urlShortLinksCount: urlOnlyLinks.length,
        fileShortLinksCount,
        totalClicks,
        totalValidClicks,
        totalValidUrlClicks,
        combinedValidEvents,
        linkEarningsPaise,
        urlLinkEarningsPaise,
        ratePerValidDownloadPaise,
        globalCpmPaise,
        estimatedEarningsFromValidEventsPaise: combinedValidEvents * ratePerValidDownloadPaise,
        creditedActivityEarningsPaise: fileEarningsPaise + urlLinkEarningsPaise,
      },
    };
  }

  adminDirectPayUser(params: {
    userId: string;
    amountPaise: number;
    method?: 'upi' | 'bank_transfer';
    destinationLabel?: string;
    utrReference?: string;
    payoutDate?: string;
    notes?: string;
    actorId: string;
    actorEmail: string;
  }): {
    ok: boolean;
    error?: string;
    wallet?: UserWalletSummary;
    withdrawal?: WithdrawalRecord;
    payout?: PayoutTransactionRecord;
  } {
    const amount = Math.round(params.amountPaise);
    if (!Number.isInteger(amount) || amount <= 0) {
      return { ok: false, error: 'Payment amount must be a positive INR amount.' };
    }
    const cleanUtr = String(params.utrReference || '').trim();
    if (cleanUtr.length > 0 && (cleanUtr.length < 6 || cleanUtr.length > 64)) {
      return { ok: false, error: 'UTR / Transaction ID must be 6-64 characters when provided.' };
    }

    const user = this.findUserByAnyId(params.userId);
    if (!user || user.status === 'deleted') {
      return { ok: false, error: 'User not found.' };
    }

    const wallet = this.getOrCreateWallet(user.id);
    if (wallet.availableBalancePaise < amount) {
      return {
        ok: false,
        error: `Payment exceeds available balance (${formatCurrency(wallet.availableBalancePaise, 'INR')}).`,
      };
    }

    const method: 'upi' | 'bank_transfer' =
      params.method === 'bank_transfer' ? 'bank_transfer' : 'upi';
    const cleanNote = String(params.notes || '').trim().slice(0, 240);
    const now = new Date().toISOString();
    const rawDate = String(params.payoutDate || '').trim();
    const payoutDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : now.slice(0, 10);
    const normalizedEmail = normalizeAccountEmail(user.email);

    let defaultDest = method === 'upi' ? 'Direct UPI Payout' : 'Direct Bank Transfer';
    let maskedDest = normalizedEmail;
    if (method === 'upi') {
      const linkedUpi =
        this.listUserUpiAccounts(user.id).find((u) => u.isDefault) ||
        this.listUserUpiAccounts(user.id)[0];
      if (linkedUpi) {
        defaultDest = linkedUpi.upiId;
        maskedDest = linkedUpi.upiId;
      }
    } else {
      const linkedBank =
        this.listUserBankAccounts(user.id).find((b) => b.isDefault) ||
        this.listUserBankAccounts(user.id)[0];
      if (linkedBank) {
        defaultDest = `${linkedBank.bankName} (${linkedBank.ifscCode})`;
        maskedDest = linkedBank.maskedAccountNumber;
      }
    }

    const destinationLabel = String(params.destinationLabel || '').trim().slice(0, 120) || defaultDest;
    const maskedDestination = params.destinationLabel?.trim()
      ? destinationLabel
      : maskedDest;

    // Atomically deduct from available balance and increment Total Paid (totalWithdrawalsPaise)
    wallet.availableBalancePaise -= amount;
    wallet.totalWithdrawalsPaise += amount;
    wallet.updatedAt = now;

    const withdrawalId = `wd_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
    const effectiveRef = cleanUtr || `PAYOUT-${withdrawalId.slice(-6).toUpperCase()}`;

    const withdrawal: WithdrawalRecord = {
      withdrawalId,
      userId: user.id,
      userEmail: normalizedEmail,
      userName: user.fullName,
      username: user.username,
      amountPaise: amount,
      method,
      destinationLabel,
      maskedDestination,
      status: 'paid',
      utrReference: cleanUtr || undefined,
      payoutDate,
      adminNote: cleanNote || 'Paid directly by Admin',
      reviewedBy: params.actorEmail,
      createdAt: now,
      updatedAt: now,
    };
    this.state.withdrawals.unshift(withdrawal);

    const payout: PayoutTransactionRecord = {
      payoutId: `pay_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      withdrawalId,
      userId: user.id,
      userEmail: normalizedEmail,
      method,
      destinationLabel:
        maskedDestination === destinationLabel
          ? destinationLabel
          : `${destinationLabel} · ${maskedDestination}`,
      amountPaise: amount,
      utrReference: effectiveRef,
      payoutDate,
      processedByAdminId: params.actorId,
      processedByEmail: params.actorEmail,
      notes: cleanNote || 'Paid directly by Admin',
      createdAt: now,
    };
    this.state.payoutTransactions.unshift(payout);

    const methodLabel = method === 'upi' ? 'UPI' : 'Bank';
    const noteParts = [
      `Paid via ${methodLabel} (Direct Admin Settlement)`,
      cleanUtr ? `UTR: ${cleanUtr}` : '',
      cleanNote ? cleanNote : '',
    ].filter(Boolean);

    this.appendWalletTx({
      userId: user.id,
      userEmail: normalizedEmail,
      amountPaise: amount,
      direction: 'debit',
      type: 'withdrawal_settled',
      status: 'completed',
      reference: effectiveRef,
      note: noteParts.join(' · '),
      balanceAfterPaise: wallet.availableBalancePaise,
    });

    this.createUserPayoutNotification({
      userId: user.id,
      withdrawal,
      payoutStatus: 'paid',
      utrReference: cleanUtr || undefined,
    });

    this.appendAuditLog({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: 'admin_direct_pay_user',
      targetType: 'user_wallet',
      targetId: user.id,
      summary: `Direct paid & deducted ${formatCurrency(amount, 'INR')} for ${normalizedEmail} (${methodLabel}${cleanUtr ? `, UTR ${cleanUtr}` : ''})`,
    });

    return {
      ok: true,
      wallet: this.toWalletSummary(wallet),
      withdrawal,
      payout,
    };
  }

  // ==========================================
  // ShortLink Click Telemetry & Revenue Recording
  // ==========================================
  hasReachedDailyClickCap(ip: string): boolean {
    const ipHash = this.hashIp(ip);
    const todayUtcPrefix = new Date().toISOString().slice(0, 10);
    return isIpDailyCapExceeded({
      clicks: this.state.linkClicks,
      ipHash,
      todayUtcPrefix,
      maxDailyClicksPerIp: this.state.adSettings?.maxDailyClicksPerIp,
    });
  }

  isWithinClickCooldown(ip: string, shortCode: string, nowMs = Date.now()): boolean {
    const ipHash = this.hashIp(ip);
    const cooldownMinutes = this.state.adSettings?.replayWindowMinutes ?? 15;
    return (
      isIpShortCodeCooldownActive({
        events: this.state.linkClicks,
        ipHash,
        shortCode,
        cooldownMinutes,
        nowMs,
      }) ||
      isIpShortCodeCooldownActive({
        events: this.state.downloadEvents,
        ipHash,
        shortCode,
        cooldownMinutes,
        nowMs,
      })
    );
  }

  recordShortLinkClick(params: {
    shortCode: string;
    status: 'valid' | 'invalid' | 'duplicate' | 'bot_blocked';
    device: string;
    browser: string;
    country: string;
    ip: string;
    enforceCooldown?: boolean;
    transactionType?: 'link_earning' | 'file_earning';
  }): { earnedPaise: number; recordedStatus: 'valid' | 'invalid' | 'duplicate' | 'bot_blocked' } {
    const link = this.state.apiShortLinks.find((l) => l.shortCode === params.shortCode);
    if (!link) return { earnedPaise: 0, recordedStatus: 'invalid' };

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const todayUtcPrefix = nowIso.slice(0, 10);
    const ipHash = this.hashIp(params.ip);

    let effectiveStatus = params.status;
    if (
      effectiveStatus === 'valid' &&
      isIpDailyCapExceeded({
        clicks: this.state.linkClicks,
        ipHash,
        todayUtcPrefix,
        maxDailyClicksPerIp: this.state.adSettings?.maxDailyClicksPerIp,
      })
    ) {
      effectiveStatus = 'duplicate';
    }
    if (
      effectiveStatus === 'valid' &&
      params.enforceCooldown &&
      this.isWithinClickCooldown(params.ip, link.shortCode, nowMs)
    ) {
      effectiveStatus = 'duplicate';
    }

    const isValid = effectiveStatus === 'valid';
    const ratePaise = computeEffectiveClickPaise({
      country: params.country,
      websiteClickRatePaise: this.state.websiteSettings.clickRatePaise,
      adSettings: this.state.adSettings,
    });
    const earnedPaise = isValid ? ratePaise : 0;

    link.totalClicks = (link.totalClicks || 0) + 1;
    if (isValid) {
      link.eligibleClicks = (link.eligibleClicks || 0) + 1;
      link.earningsPaise = (link.earningsPaise || 0) + earnedPaise;
    } else {
      link.invalidClicks = (link.invalidClicks || 0) + 1;
    }

    const file = this.state.uploadedFiles.find((f) => f.shortCode === link.shortCode);
    if (isValid && file && earnedPaise > 0) {
      file.earningsPaise = (file.earningsPaise || 0) + earnedPaise;
      file.updatedAt = nowIso;
    }

    const txType: 'link_earning' | 'file_earning' =
      params.transactionType ?? (link.targetType === 'file' || file ? 'file_earning' : 'link_earning');
    const cleanCountry = (params.country || 'IN').slice(0, 2).toUpperCase();

    const owner =
      this.findUserByAnyId(link.ownerId) || this.findUserByNormalizedEmail(link.ownerEmail);
    const canonicalOwnerId = owner?.id || link.ownerId;
    if (owner && link.ownerId !== owner.id) {
      link.ownerId = owner.id;
      link.ownerEmail = normalizeAccountEmail(owner.email);
    }

    this.state.linkClicks.unshift({
      clickId: `clk_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      shortCode: link.shortCode,
      ownerId: canonicalOwnerId,
      status: effectiveStatus,
      device: params.device || 'Desktop',
      browser: params.browser || 'Chrome',
      country: cleanCountry,
      earnedPaise,
      ipHash,
      createdAt: nowIso,
    });
    if (this.state.linkClicks.length > 2000) {
      this.state.linkClicks.length = 2000;
    }

    if (earnedPaise > 0) {
      const canCredit = owner
        ? owner.status === 'active'
        : Boolean(canonicalOwnerId && canonicalOwnerId !== 'platform-sample' && canonicalOwnerId !== 'anonymous');
      if (canCredit) {
        const targetUid = canonicalOwnerId;
        this.creditUserWallet({
          userId: targetUid,
          amountPaise: earnedPaise,
          type: txType,
          reference: link.shortCode,
          note:
            txType === 'file_earning'
              ? `Verified file download earning (${cleanCountry}) on /go/${link.shortCode}`
              : `Verified click earning (${cleanCountry}) on /go/${link.shortCode}`,
        });
        if (owner?.referredByUid && this.state.websiteSettings.referralEnabled) {
          const refPct = this.state.websiteSettings.referralCommissionPct ?? 10;
          const bonus = Math.floor((earnedPaise * refPct) / 100);
          if (bonus > 0) {
            this.creditUserWallet({
              userId: owner.referredByUid,
              amountPaise: bonus,
              type: 'referral_bonus',
              reference: link.shortCode,
              note: `Referral commission (${refPct}%) from ${owner.username}`,
            });
          }
        }
      } else {
        this.persist();
      }
    } else {
      this.persist();
    }

    return { earnedPaise, recordedStatus: effectiveStatus };
  }

  /**
   * Records a verified file download attempt and immediately credits the creator/uploader wallet
   * when traffic passes eligibility, daily-cap, and cooldown validation (default ₹0.20 for ₹200 CPM),
   * regardless of whether an apiShortLinks companion record is present.
   */
  recordFileDownloadCredit(params: {
    shortCode: string;
    fileId: string;
    ownerId: string;
    status: 'valid' | 'invalid' | 'duplicate' | 'bot_blocked';
    reason: string;
    device: string;
    browser: string;
    country: string;
    ip: string;
    eventId?: string;
    enforceCooldown?: boolean;
  }): { earnedPaise: number; recordedStatus: 'valid' | 'invalid' | 'duplicate' | 'bot_blocked' } {
    const file =
      this.state.uploadedFiles.find((f) => f.shortCode === params.shortCode) ||
      this.state.uploadedFiles.find((f) => f.fileId === params.fileId);
    const link = this.state.apiShortLinks.find((l) => l.shortCode === params.shortCode);
    const rawOwnerId = file?.ownerId || link?.ownerId || params.ownerId;
    const owner =
      this.findUserByAnyId(rawOwnerId) ||
      this.findUserByNormalizedEmail(file?.ownerEmail || link?.ownerEmail);
    const resolvedOwnerId = owner?.id || rawOwnerId;
    if (owner) {
      const normalizedEmail = normalizeAccountEmail(owner.email);
      if (file && (file.ownerId !== owner.id || !file.ownerEmail)) {
        file.ownerId = owner.id;
        file.ownerEmail = normalizedEmail;
      }
      if (link && (link.ownerId !== owner.id || !link.ownerEmail)) {
        link.ownerId = owner.id;
        link.ownerEmail = normalizedEmail;
      }
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const todayUtcPrefix = nowIso.slice(0, 10);
    const ipHash = this.hashIp(params.ip);
    const enforceCooldown = params.enforceCooldown ?? true;

    let effectiveStatus: 'valid' | 'invalid' | 'duplicate' | 'bot_blocked' = params.status;
    let effectiveReason = params.reason || 'Verified download unlocked';

    if (
      effectiveStatus === 'valid' &&
      isIpDailyCapExceeded({
        clicks: this.state.linkClicks,
        ipHash,
        todayUtcPrefix,
        maxDailyClicksPerIp: this.state.adSettings?.maxDailyClicksPerIp,
      })
    ) {
      effectiveStatus = 'duplicate';
      effectiveReason = 'Daily click limit per IP address reached.';
    }

    if (
      effectiveStatus === 'valid' &&
      enforceCooldown &&
      this.isWithinClickCooldown(params.ip, params.shortCode, nowMs)
    ) {
      effectiveStatus = 'duplicate';
      effectiveReason = 'Duplicate visitor session within cooldown window.';
    }

    const isValid = effectiveStatus === 'valid';
    const cleanCountry = (params.country || 'IN').slice(0, 2).toUpperCase();
    const ratePaise = computeEffectiveClickPaise({
      country: cleanCountry,
      websiteClickRatePaise: this.state.websiteSettings.clickRatePaise,
      adSettings: this.state.adSettings,
    });
    const earnedPaise = isValid ? ratePaise : 0;

    if (file) {
      file.downloadCount = (file.downloadCount || 0) + 1;
      if (isValid) {
        file.eligibleDownloads = (file.eligibleDownloads || 0) + 1;
        file.earningsPaise = (file.earningsPaise || 0) + earnedPaise;
      } else {
        file.blockedDownloads = (file.blockedDownloads || 0) + 1;
      }
      file.updatedAt = nowIso;
    }

    if (link) {
      link.totalClicks = (link.totalClicks || 0) + 1;
      link.downloadCount = (link.downloadCount || 0) + 1;
      if (isValid) {
        link.eligibleClicks = (link.eligibleClicks || 0) + 1;
        link.earningsPaise = (link.earningsPaise || 0) + earnedPaise;
      } else {
        link.invalidClicks = (link.invalidClicks || 0) + 1;
      }
      link.updatedAt = nowIso;
    }

    this.state.downloadEvents.unshift({
      eventId: params.eventId || `dl_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      shortCode: params.shortCode,
      fileId: file?.fileId || params.fileId,
      ownerId: resolvedOwnerId,
      status: effectiveStatus === 'invalid' ? 'duplicate' : effectiveStatus,
      reason: effectiveReason,
      ipHash,
      device: params.device || 'Desktop',
      createdAt: nowIso,
    });
    if (this.state.downloadEvents.length > 500) {
      this.state.downloadEvents.length = 500;
    }

    this.state.linkClicks.unshift({
      clickId: `clk_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      shortCode: params.shortCode,
      ownerId: resolvedOwnerId,
      status: effectiveStatus,
      device: params.device || 'Desktop',
      browser: params.browser || 'Chrome',
      country: cleanCountry,
      earnedPaise,
      ipHash,
      createdAt: nowIso,
    });
    if (this.state.linkClicks.length > 2000) {
      this.state.linkClicks.length = 2000;
    }

    if (earnedPaise > 0) {
      const canCredit = owner
        ? owner.status === 'active'
        : Boolean(
            resolvedOwnerId &&
              resolvedOwnerId !== 'platform-sample' &&
              resolvedOwnerId !== 'anonymous'
          );

      if (canCredit) {
        const targetUid = resolvedOwnerId;
        this.creditUserWallet({
          userId: targetUid,
          amountPaise: earnedPaise,
          type: 'file_earning',
          reference: params.shortCode,
          note: `Verified file download earning (${cleanCountry}) on /go/${params.shortCode}`,
        });
        if (owner?.referredByUid && this.state.websiteSettings.referralEnabled) {
          const refPct = this.state.websiteSettings.referralCommissionPct ?? 10;
          const bonus = Math.floor((earnedPaise * refPct) / 100);
          if (bonus > 0) {
            this.creditUserWallet({
              userId: owner.referredByUid,
              amountPaise: bonus,
              type: 'referral_bonus',
              reference: params.shortCode,
              note: `Referral commission (${refPct}%) from ${owner.username}`,
            });
          }
        }
      } else {
        this.persist();
      }
    } else {
      this.persist();
    }

    return { earnedPaise, recordedStatus: effectiveStatus };
  }

  listUserLinkClicks(ownerId: string, limit = 100): StoredLinkClick[] {
    const matcher = this.getIdentityMatcher(ownerId);
    return this.state.linkClicks.filter((c) => matcher.matchesOwner(c.ownerId)).slice(0, limit);
  }

  // ==========================================
  // Support Tickets & Messages
  // ==========================================
  private toTicketSummary(t: StoredSupportTicket): SupportTicketSummary {
    const msgs = this.state.supportMessages.filter((m) => m.ticketId === t.ticketId);
    const last = msgs[msgs.length - 1];
    return {
      ...t,
      messagesCount: msgs.length,
      lastMessagePreview: last ? last.body.slice(0, 140) : '',
    };
  }

  createSupportTicket(params: {
    userId: string;
    subject: string;
    category: SupportTicketSummary['category'];
    priority: SupportTicketSummary['priority'];
    message: string;
  }): { ok: boolean; error?: string; ticket?: SupportTicketSummary } {
    const user = this.state.users.find((u) => u.id === params.userId && u.status !== 'deleted');
    if (!user) return { ok: false, error: 'User account not found.' };
    const cleanSubject = String(params.subject || '').trim();
    const cleanBody = String(params.message || '').trim();
    if (cleanSubject.length < 4 || cleanSubject.length > 140) {
      return { ok: false, error: 'Ticket subject must be 4 to 140 characters.' };
    }
    if (cleanBody.length < 10 || cleanBody.length > 2000) {
      return { ok: false, error: 'Ticket message must be 10 to 2000 characters.' };
    }

    const now = new Date().toISOString();
    const ticketId = `tkt_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const ticket: StoredSupportTicket = {
      ticketId,
      userId: user.id,
      userEmail: user.email,
      userName: user.fullName,
      subject: cleanSubject,
      category: params.category || 'technical',
      priority: params.priority || 'medium',
      status: 'open',
      createdAt: now,
      updatedAt: now,
    };
    this.state.supportTickets.unshift(ticket);
    this.state.supportMessages.push({
      messageId: `msg_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
      ticketId,
      senderId: user.id,
      senderRole: 'user',
      senderName: user.fullName,
      body: cleanBody,
      createdAt: now,
    });
    this.persist();
    return { ok: true, ticket: this.toTicketSummary(ticket) };
  }

  replySupportTicket(params: {
    ticketId: string;
    senderId: string;
    senderRole: 'user' | 'admin';
    senderName: string;
    body: string;
  }): { ok: boolean; error?: string; message?: SupportMessageRecord } {
    const t = this.state.supportTickets.find((item) => item.ticketId === params.ticketId);
    if (!t) return { ok: false, error: 'Support ticket not found.' };
    if (
      params.senderRole === 'user' &&
      !this.getIdentityMatcher(params.senderId).matchesOwner(t.userId, t.userEmail)
    ) {
      return { ok: false, error: 'Forbidden.' };
    }
    const cleanBody = String(params.body || '').trim();
    if (cleanBody.length < 2 || cleanBody.length > 2000) {
      return { ok: false, error: 'Reply must be 2 to 2000 characters.' };
    }
    const now = new Date().toISOString();
    const msg: SupportMessageRecord = {
      messageId: `msg_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
      ticketId: t.ticketId,
      senderId: params.senderId,
      senderRole: params.senderRole,
      senderName: params.senderName,
      body: cleanBody,
      createdAt: now,
    };
    this.state.supportMessages.push(msg);
    if (params.senderRole === 'admin' && t.status === 'open') {
      t.status = 'in_progress';
    }
    t.updatedAt = now;
    this.persist();
    return { ok: true, message: msg };
  }

  adminUpdateSupportTicketStatus(params: {
    ticketId: string;
    status: SupportTicketSummary['status'];
    actorId: string;
    actorEmail: string;
  }): SupportTicketSummary | null {
    const t = this.state.supportTickets.find((item) => item.ticketId === params.ticketId);
    if (!t) return null;
    t.status = params.status;
    t.updatedAt = new Date().toISOString();
    this.appendAuditLog({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: `ticket_status_${params.status}`,
      targetType: 'support_ticket',
      targetId: t.ticketId,
      summary: `Updated support ticket "${t.subject}" -> ${params.status}`,
    });
    return this.toTicketSummary(t);
  }

  listSupportTickets(userId?: string): SupportTicketSummary[] {
    if (!userId) return this.state.supportTickets.map((t) => this.toTicketSummary(t));
    const matcher = this.getIdentityMatcher(userId);
    const list = this.state.supportTickets.filter((t) =>
      matcher.matchesOwner(t.userId, t.userEmail)
    );
    return list.map((t) => this.toTicketSummary(t));
  }

  getSupportTicketMessages(ticketId: string): SupportMessageRecord[] {
    return this.state.supportMessages.filter((m) => m.ticketId === ticketId);
  }

  // ==========================================
  // Public Contact Form Inbox Messages
  // ==========================================
  createContactMessage(params: {
    name: string;
    email: string;
    subject: string;
    message: string;
    ip?: string;
  }): { ok: boolean; error?: string; contactMessage?: ContactMessageRecord } {
    const cleanName = String(params.name || '').trim().slice(0, 100);
    const cleanEmail = String(params.email || '').trim().toLowerCase().slice(0, 140);
    const cleanSubject = String(params.subject || '').trim().slice(0, 160);
    const cleanMessage = String(params.message || '').trim().slice(0, 3000);

    if (cleanName.length < 2) {
      return { ok: false, error: 'Please enter your full name (at least 2 characters).' };
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { ok: false, error: 'Please provide a valid email address.' };
    }
    if (cleanSubject.length < 3) {
      return { ok: false, error: 'Please provide a brief subject (at least 3 characters).' };
    }
    if (cleanMessage.length < 10) {
      return { ok: false, error: 'Message must be at least 10 characters.' };
    }

    const now = new Date().toISOString();
    const record: ContactMessageRecord = {
      messageId: `msg_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
      name: cleanName,
      email: cleanEmail,
      subject: cleanSubject,
      message: cleanMessage,
      status: 'unread',
      ipHash: params.ip ? this.hashIp(params.ip) : undefined,
      createdAt: now,
      updatedAt: now,
    };

    if (!Array.isArray(this.state.contactMessages)) {
      this.state.contactMessages = [];
    }
    this.state.contactMessages.unshift(record);
    if (this.state.contactMessages.length > 1000) {
      this.state.contactMessages.length = 1000;
    }
    this.persist();
    return { ok: true, contactMessage: { ...record } };
  }

  listContactMessages(statusFilter?: string): ContactMessageRecord[] {
    const list = Array.isArray(this.state.contactMessages) ? this.state.contactMessages : [];
    const filtered =
      statusFilter && ['unread', 'read', 'resolved'].includes(statusFilter)
        ? list.filter((m) => m.status === statusFilter)
        : list;
    return filtered.map((m) => ({ ...m }));
  }

  updateContactMessage(params: {
    messageId: string;
    status?: ContactMessageRecord['status'];
    adminNote?: string;
    emailReplySent?: boolean;
    actorId: string;
    actorEmail: string;
  }): { ok: boolean; error?: string; contactMessage?: ContactMessageRecord } {
    if (!Array.isArray(this.state.contactMessages)) {
      this.state.contactMessages = [];
    }
    const found = this.state.contactMessages.find((m) => m.messageId === params.messageId);
    if (!found) {
      return { ok: false, error: 'Contact message not found.' };
    }

    const now = new Date().toISOString();
    if (params.status && ['unread', 'read', 'resolved'].includes(params.status)) {
      found.status = params.status;
    }
    if (typeof params.adminNote === 'string') {
      found.adminNote = params.adminNote.trim().slice(0, 2000);
      if (found.adminNote) {
        found.repliedAt = now;
      }
    }
    if (params.emailReplySent) {
      found.emailReplySent = true;
      found.repliedAt = now;
    }
    found.updatedAt = now;

    this.appendAuditLog({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: 'contact_message_updated',
      targetType: 'contact_message',
      targetId: found.messageId,
      summary: `Updated contact message from ${found.email} -> ${found.status}`,
    });
    return { ok: true, contactMessage: { ...found } };
  }

  deleteContactMessage(params: {
    messageId: string;
    actorId: string;
    actorEmail: string;
  }): boolean {
    if (!Array.isArray(this.state.contactMessages)) return false;
    const idx = this.state.contactMessages.findIndex((m) => m.messageId === params.messageId);
    if (idx === -1) return false;
    const [removed] = this.state.contactMessages.splice(idx, 1);
    this.appendAuditLog({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: 'contact_message_deleted',
      targetType: 'contact_message',
      targetId: params.messageId,
      summary: `Deleted contact inbox message from ${removed.email}`,
    });
    return true;
  }

  // ==========================================
  // Comprehensive Admin Dashboard Overview Metrics
  // ==========================================
  getAdminDashboardOverview(): AdminOverviewMetrics {
    const todayKey = new Date().toISOString().slice(0, 10);
    const monthKey = todayKey.slice(0, 7);

    const activeUsers = this.state.users.filter((u) => u.status === 'active');
    const suspendedUsers = this.state.users.filter((u) => u.status === 'suspended');
    const blockedUsers = this.state.users.filter((u) => u.status === 'blocked');

    const totalClicksCount =
      this.state.apiShortLinks.reduce((s, l) => s + (l.totalClicks || 0), 0) +
      this.state.linkClicks.length;
    const todayClicksCount = this.state.linkClicks.filter((c) => c.createdAt.startsWith(todayKey)).length;

    const earningTxs = this.state.walletTransactions.filter(
      (t) =>
        t.direction === 'credit' &&
        ['link_earning', 'file_earning', 'referral_bonus', 'admin_credit'].includes(t.type)
    );
    const totalEarningsDistributedPaise = earningTxs.reduce((s, t) => s + t.amountPaise, 0);
    const todayRevenuePaise = earningTxs
      .filter((t) => t.createdAt.startsWith(todayKey))
      .reduce((s, t) => s + t.amountPaise, 0);
    const monthlyRevenuePaise = earningTxs
      .filter((t) => t.createdAt.startsWith(monthKey))
      .reduce((s, t) => s + t.amountPaise, 0);

    const pendingWds = this.state.withdrawals.filter((w) =>
      ['pending', 'under_review', 'approved', 'processing'].includes(w.status)
    );
    const paidWds = this.state.withdrawals.filter((w) => w.status === 'paid');
    const unreadContactMessagesCount = (this.state.contactMessages || []).filter(
      (m) => m.status === 'unread'
    ).length;

    return {
      totalUsersCount: this.state.users.filter((u) => u.status !== 'deleted').length,
      activeUsersCount: activeUsers.length,
      suspendedUsersCount: suspendedUsers.length,
      blockedUsersCount: blockedUsers.length,
      totalLinksCount: this.state.apiShortLinks.length,
      activeLinksCount: this.state.apiShortLinks.filter((l) => l.status === 'active').length,
      totalFilesCount: this.state.uploadedFiles.length,
      activeUploadsCount: this.state.uploadedFiles.filter((u) => u.status === 'active').length,
      quarantinedUploadsCount: this.state.uploadedFiles.filter((u) => u.scanStatus === 'quarantined').length,
      totalStorageBytes: this.state.uploadedFiles.reduce((sum, u) => sum + u.sizeBytes, 0),
      totalClicksCount,
      todayClicksCount,
      totalDownloadsCount: this.state.downloadEvents.length,
      validDownloadsCount: this.state.downloadEvents.filter((d) => d.status === 'valid').length,
      blockedDownloadsCount: this.state.downloadEvents.filter((d) => d.status !== 'valid').length,
      totalEarningsDistributedPaise,
      todayRevenuePaise,
      monthlyRevenuePaise,
      pendingWithdrawalsCount: pendingWds.length,
      pendingWithdrawalsAmountPaise: pendingWds.reduce((s, w) => s + w.amountPaise, 0),
      totalPaidWithdrawalsCount: paidWds.length,
      totalPaidWithdrawalsPaise: paidWds.reduce((s, w) => s + w.amountPaise, 0),
      upiAccountsCount: this.state.upiAccounts.length,
      bankAccountsCount: this.state.bankAccounts.length,
      openTicketsCount: this.state.supportTickets.filter((t) =>
        ['open', 'in_progress'].includes(t.status)
      ).length,
      unreadContactMessagesCount,
      integrationsCount: this.state.integrations.length,
      healthyIntegrationsCount: this.state.integrations.filter(
        (i) => i.enabled && i.lastTestStatus === 'ok'
      ).length,
      webhookEventsCount: this.state.webhookEvents.length,
    };
  }

  // ==========================================
  // 8-Step Redirect Funnel, Ads, Sessions & Analytics
  // ==========================================
  getRedirectStepConfigs(): RedirectStepConfig[] {
    return normalizeStepConfigs(this.state.redirectStepConfigs);
  }

  updateRedirectStepConfig(
    stepNumber: number,
    partial: Partial<RedirectStepConfig>,
    actorId: string,
    actorEmail: string
  ): { ok: boolean; error?: string; steps?: RedirectStepConfig[] } {
    if (!Number.isInteger(stepNumber) || stepNumber < 1 || stepNumber > 8) {
      return { ok: false, error: 'Step number must be between 1 and 8.' };
    }
    const current = normalizeStepConfigs(this.state.redirectStepConfigs);
    const updated = current.map((step) => {
      if (step.stepNumber !== stepNumber) return step;
      const nextCountdown =
        partial.countdownSeconds !== undefined
          ? Math.min(600, Math.max(1, Math.round(Number(partial.countdownSeconds) || step.countdownSeconds)))
          : step.countdownSeconds;
      return {
        ...step,
        ...partial,
        stepNumber: step.stepNumber,
        enabled: typeof partial.enabled === 'boolean' ? partial.enabled : step.enabled,
        countdownSeconds: nextCountdown,
        title:
          partial.title !== undefined
            ? String(partial.title).trim().slice(0, 120) || step.title
            : step.title,
        description:
          partial.description !== undefined
            ? String(partial.description).trim().slice(0, 400) || step.description
            : step.description,
        continueButtonText:
          partial.continueButtonText !== undefined
            ? String(partial.continueButtonText).trim().slice(0, 60) || step.continueButtonText
            : step.continueButtonText,
        adId: partial.adId !== undefined ? (partial.adId ? String(partial.adId) : undefined) : step.adId,
      };
    });

    if (updated.filter((s) => s.enabled).length === 0) {
      return {
        ok: false,
        error: 'At least one redirect step must stay enabled so visitors can reach the final download page.',
      };
    }

    this.state.redirectStepConfigs = updated;
    this.appendAuditLog({
      actorId,
      actorEmail,
      action: 'redirect_step_updated',
      targetType: 'redirect_step',
      targetId: `step_${stepNumber}`,
      summary: `Updated Redirect Step ${stepNumber} configuration`,
    });
    return { ok: true, steps: this.getRedirectStepConfigs() };
  }

  getFinalDownloadConfig(): FinalDownloadPageConfig {
    return {
      ...DEFAULT_FINAL_DOWNLOAD_CONFIG,
      ...(this.state.finalDownloadConfig || {}),
    };
  }

  updateFinalDownloadConfig(
    partial: Partial<FinalDownloadPageConfig>,
    actorId: string,
    actorEmail: string
  ): FinalDownloadPageConfig {
    const current = this.getFinalDownloadConfig();
    const nextCountdown =
      partial.countdownSeconds !== undefined
        ? Math.min(120, Math.max(0, Math.round(Number(partial.countdownSeconds) || 0)))
        : current.countdownSeconds;
    this.state.finalDownloadConfig = {
      ...current,
      ...partial,
      countdownSeconds: nextCountdown,
      title:
        partial.title !== undefined
          ? String(partial.title).trim().slice(0, 120) || current.title
          : current.title,
      subtitle:
        partial.subtitle !== undefined
          ? String(partial.subtitle).trim().slice(0, 400) || current.subtitle
          : current.subtitle,
      buttonText:
        partial.buttonText !== undefined
          ? String(partial.buttonText).trim().slice(0, 60) || current.buttonText
          : current.buttonText,
      adId: partial.adId !== undefined ? (partial.adId ? String(partial.adId) : undefined) : current.adId,
    };
    this.appendAuditLog({
      actorId,
      actorEmail,
      action: 'final_download_config_updated',
      targetType: 'redirect_final',
      targetId: 'final_download',
      summary: 'Updated Final Download Page layout and settings',
    });
    return this.getFinalDownloadConfig();
  }

  private normalizeAdPlacements(ad: RedirectAdvertisement): SiteAdPlacement[] {
    const filtered = filterShortLinkPlacements(ad.placements);
    const set = new Set<SiteAdPlacement>(filtered);
    if (Array.isArray(ad.assignedSteps) && ad.assignedSteps.length > 0) {
      set.add('redirect_steps');
    }
    if (ad.showOnFinalPage) {
      set.add('final_page');
    }
    return Array.from(set);
  }

  private normalizeRedirectAdSlots(): void {
    if (!Array.isArray(this.state.redirectAds)) {
      this.state.redirectAds = [];
      return;
    }
    this.state.redirectAds.sort((a, b) => {
      const ao = typeof a.slotOrder === 'number' && a.slotOrder > 0 ? a.slotOrder : Number.MAX_SAFE_INTEGER;
      const bo = typeof b.slotOrder === 'number' && b.slotOrder > 0 ? b.slotOrder : Number.MAX_SAFE_INTEGER;
      if (ao !== bo) return ao - bo;
      return Date.parse(a.createdAt || '') - Date.parse(b.createdAt || '');
    });
    this.state.redirectAds.forEach((ad, idx) => {
      ad.slotOrder = idx + 1;
    });
  }

  listRedirectAds(activeOnly = false): RedirectAdvertisement[] {
    const list = Array.isArray(this.state.redirectAds) ? [...this.state.redirectAds] : [];
    list.sort((a, b) => {
      const ao = typeof a.slotOrder === 'number' && a.slotOrder > 0 ? a.slotOrder : Number.MAX_SAFE_INTEGER;
      const bo = typeof b.slotOrder === 'number' && b.slotOrder > 0 ? b.slotOrder : Number.MAX_SAFE_INTEGER;
      if (ao !== bo) return ao - bo;
      return Date.parse(a.createdAt || '') - Date.parse(b.createdAt || '');
    });
    const filtered = activeOnly ? list.filter((a) => a.active) : list;
    const defaultWebsiteSource = (this.state.websiteSettings.siteDomain || 'linkearn.qd.je').trim();
    return filtered.map((a, idx) => ({
      ...a,
      websiteSource: (a.websiteSource || defaultWebsiteSource).trim(),
      slotOrder: typeof a.slotOrder === 'number' && a.slotOrder > 0 ? a.slotOrder : idx + 1,
      placements: this.normalizeAdPlacements(a),
    }));
  }

  listPublicAdsForPlacement(placement?: SiteAdPlacement): RedirectAdvertisement[] {
    if (!placement || !isShortLinkSiteAdPlacement(placement)) {
      return [];
    }
    const active = this.listRedirectAds(true);
    return active.filter((a) => (a.placements || []).includes(placement));
  }

  getAdsForStep(stepNumber: number, stepConfig?: RedirectStepConfig): RedirectAdvertisement[] {
    const activeAds = this.listRedirectAds(true);
    const matches: RedirectAdvertisement[] = [];
    const seen = new Set<string>();
    const pushIfNew = (ad: RedirectAdvertisement | undefined) => {
      if (!ad || seen.has(ad.adId)) return;
      seen.add(ad.adId);
      matches.push(ad);
    };

    if (stepConfig?.adId) {
      pushIfNew(activeAds.find((a) => a.adId === stepConfig.adId));
    }
    for (const ad of activeAds) {
      if (Array.isArray(ad.assignedSteps) && ad.assignedSteps.includes(stepNumber)) {
        pushIfNew(ad);
      }
    }
    return matches;
  }

  getAdForStep(stepNumber: number, stepConfig?: RedirectStepConfig): RedirectAdvertisement | null {
    return this.getAdsForStep(stepNumber, stepConfig)[0] || null;
  }

  getAdsForFinalPage(finalConfig?: FinalDownloadPageConfig): RedirectAdvertisement[] {
    const activeAds = this.listRedirectAds(true);
    const matches: RedirectAdvertisement[] = [];
    const seen = new Set<string>();
    const pushIfNew = (ad: RedirectAdvertisement | undefined) => {
      if (!ad || seen.has(ad.adId)) return;
      seen.add(ad.adId);
      matches.push(ad);
    };

    if (finalConfig?.adId) {
      pushIfNew(activeAds.find((a) => a.adId === finalConfig.adId));
    }
    for (const ad of activeAds) {
      if (ad.showOnFinalPage || (ad.placements || []).includes('final_page')) {
        pushIfNew(ad);
      }
    }
    return matches;
  }

  getAdForFinalPage(finalConfig?: FinalDownloadPageConfig): RedirectAdvertisement | null {
    return this.getAdsForFinalPage(finalConfig)[0] || null;
  }

  seedDefaultPartnerAdsIfUnset(): boolean {
    if (this.state.defaultPartnerAdsSeeded) {
      return false;
    }
    const existingIds = new Set(this.state.redirectAds.map((a) => a.adId));
    const now = new Date().toISOString();
    const defaultPlacements: SiteAdPlacement[] = ['redirect_steps', 'final_page'];
    const allSteps = [1, 2, 3, 4, 5, 6, 7, 8];

    const defaultWebsiteSource = (this.state.websiteSettings.siteDomain || 'linkearn.qd.je').trim();
    const seeds: RedirectAdvertisement[] = [
      {
        adId: 'rad_seed_araplhn_direct',
        title: 'Partner Direct Promotion (araplhn.org)',
        adType: 'sponsor_card',
        websiteSource: defaultWebsiteSource,
        placements: [...defaultPlacements],
        placementLabel: 'Sponsored Partner',
        headline: 'Featured Partner Offer',
        bodyText: 'Explore verified partner deals and sponsor resources.',
        ctaText: 'Open Offer',
        targetUrl: 'https://araplhn.org/4/102930d4d01b94725e9fbc961c00d82e',
        badgeText: 'Sponsored',
        active: true,
        slotOrder: 1,
        assignedSteps: [...allSteps],
        showOnFinalPage: true,
        impressions: 0,
        clicks: 0,
        createdAt: now,
        updatedAt: now,
      },
      {
        adId: 'rad_seed_abscloud_zone1',
        title: 'AbsCloud Ad Script (Zone 1)',
        adType: 'html_embed',
        websiteSource: defaultWebsiteSource,
        placements: [...defaultPlacements],
        placementLabel: 'Partner Ad Tag',
        headline: 'AbsCloud Ad Script (Zone 1)',
        bodyText: '',
        ctaText: 'Visit Partner',
        targetUrl: '',
        customHtml: '<script data-cfasync="false" src="https://abscloud.org/1/972e32886ca3f8545dbaf2dd2684b8c7"></script>',
        badgeText: 'Ad',
        active: true,
        slotOrder: 2,
        assignedSteps: [...allSteps],
        showOnFinalPage: true,
        impressions: 0,
        clicks: 0,
        createdAt: now,
        updatedAt: now,
      },
      {
        adId: 'rad_seed_bauval_zone14',
        title: 'Bauval Ad Script (Zone 14)',
        adType: 'html_embed',
        websiteSource: defaultWebsiteSource,
        placements: [...defaultPlacements],
        placementLabel: 'Partner Ad Tag',
        headline: 'Bauval Ad Script (Zone 14)',
        bodyText: '',
        ctaText: 'Visit Partner',
        targetUrl: '',
        customHtml: '<script data-cfasync="false" src="https://bauval.org/14/9c6b1d397c7c12c1adeeeb6d11ac453a"></script>',
        badgeText: 'Ad',
        active: true,
        slotOrder: 3,
        assignedSteps: [...allSteps],
        showOnFinalPage: true,
        impressions: 0,
        clicks: 0,
        createdAt: now,
        updatedAt: now,
      },
      {
        adId: 'rad_seed_bauval_container21',
        title: 'Bauval Native Banner (Zone 21)',
        adType: 'html_embed',
        websiteSource: defaultWebsiteSource,
        placements: [...defaultPlacements],
        placementLabel: 'Sponsored Banner',
        headline: 'Bauval Native Banner (Zone 21)',
        bodyText: '',
        ctaText: 'Visit Partner',
        targetUrl: '',
        customHtml:
          '<script async fetchpriority="high" data-cfasync="false" src="https://bauval.org/21/79eeb45f0d7aa9e99d83c9a9b74c5229"></script>\n<div id="container-79eeb45f0d7aa9e99d83c9a9b74c5229"></div>',
        badgeText: 'Sponsored',
        active: true,
        slotOrder: 4,
        assignedSteps: [...allSteps],
        showOnFinalPage: true,
        impressions: 0,
        clicks: 0,
        createdAt: now,
        updatedAt: now,
      },
    ];

    for (const seed of seeds) {
      if (!existingIds.has(seed.adId)) {
        this.state.redirectAds.push(seed);
      }
    }
    this.normalizeRedirectAdSlots();
    this.state.defaultPartnerAdsSeeded = true;
    this.persist();
    return true;
  }

  upsertRedirectAd(
    input: {
      adId?: string;
      title: string;
      adType?: RedirectAdvertisement['adType'];
      websiteSource?: string;
      slotOrder?: number;
      placements?: SiteAdPlacement[];
      placementLabel?: string;
      headline?: string;
      bodyText?: string;
      ctaText?: string;
      targetUrl?: string;
      imageUrl?: string;
      customHtml?: string;
      badgeText?: string;
      active?: boolean;
      assignedSteps?: number[];
      showOnFinalPage?: boolean;
    },
    actorId: string,
    actorEmail: string
  ): { ok: boolean; error?: string; ad?: RedirectAdvertisement } {
    const adType: RedirectAdvertisement['adType'] =
      input.adType &&
      ['banner', 'native', 'sponsor_card', 'script_notice', 'image_banner', 'html_embed'].includes(
        input.adType
      )
        ? input.adType
        : 'sponsor_card';

    const title = String(input.title || '').trim();
    const headline = String(input.headline || (adType === 'html_embed' ? title : '')).trim();
    const bodyText = String(input.bodyText || '').trim();
    const ctaText = String(input.ctaText || 'Visit Partner').trim();
    const targetUrl = String(input.targetUrl || '').trim();
    const customHtml = String(input.customHtml || '').trim();

    if (title.length < 2) {
      return { ok: false, error: 'Ad title must be at least 2 characters.' };
    }
    if (adType === 'html_embed') {
      if (customHtml.length < 5) {
        return { ok: false, error: 'Provide HTML or ad script embed code (at least 5 characters).' };
      }
      if (customHtml.length > 12000) {
        return { ok: false, error: 'Custom ad embed code exceeds 12,000 characters.' };
      }
      if (/<\s*(?:object|embed|applet|base)\b/i.test(customHtml)) {
        return { ok: false, error: 'Legacy object, embed, applet, and base tags are not allowed in ad snippets.' };
      }
      if (/<script\b[^>]*\bsrc\s*=\s*(?:"\s*(?:javascript|data|vbscript):|'\s*(?:javascript|data|vbscript):|(?:javascript|data|vbscript):)/i.test(customHtml)) {
        return { ok: false, error: 'Ad script src must use a valid http(s):// or relative URL.' };
      }
    } else if (headline.length < 2) {
      return { ok: false, error: 'Ad headline must be at least 2 characters.' };
    }

    if (targetUrl) {
      try {
        const parsed = new URL(targetUrl);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          return { ok: false, error: 'Ad target URL must use http:// or https://.' };
        }
      } catch {
        return { ok: false, error: 'Please provide a valid Ad target URL (https://...).' };
      }
    }
    const imageUrl = String(input.imageUrl || '').trim();
    if (imageUrl && !isValidBrandLogoUrl(imageUrl)) {
      return { ok: false, error: 'Ad image URL must be a valid http(s) or relative path.' };
    }

    const requestedPlacements = Array.isArray(input.placements)
      ? filterShortLinkPlacements(input.placements)
      : [];

    let assignedSteps = Array.isArray(input.assignedSteps)
      ? Array.from(
          new Set(
            input.assignedSteps
              .map((n) => Number(n))
              .filter((n) => Number.isInteger(n) && n >= 1 && n <= 8)
          )
        ).sort((a, b) => a - b)
      : [];

    if (requestedPlacements.includes('redirect_steps') && assignedSteps.length === 0) {
      assignedSteps = [1, 2, 3, 4, 5, 6, 7, 8];
    }

    const finalPlacementSet = new Set<SiteAdPlacement>(requestedPlacements);
    if (assignedSteps.length > 0) {
      finalPlacementSet.add('redirect_steps');
    }
    const showOnFinalPage = Boolean(input.showOnFinalPage || finalPlacementSet.has('final_page'));
    if (showOnFinalPage) {
      finalPlacementSet.add('final_page');
    }
    const placements = Array.from(finalPlacementSet);

    const defaultWebsiteSource = (this.state.websiteSettings.siteDomain || 'linkearn.qd.je').trim();
    const cleanedWebsiteSource =
      typeof input.websiteSource === 'string'
        ? input.websiteSource.replace(/[<>]/g, '').trim().slice(0, 120)
        : '';

    this.state.defaultPartnerAdsSeeded = true;
    const now = new Date().toISOString();
    const existingIdx = input.adId
      ? this.state.redirectAds.findIndex((a) => a.adId === input.adId)
      : -1;
    const existing = existingIdx >= 0 ? this.state.redirectAds[existingIdx] : undefined;

    if (existing) {
      existing.title = title.slice(0, 100);
      existing.adType = adType;
      existing.websiteSource = cleanedWebsiteSource || existing.websiteSource || defaultWebsiteSource;
      existing.placements = placements;
      existing.placementLabel = String(input.placementLabel || existing.placementLabel || 'Sponsored').slice(0, 60);
      existing.headline = headline.slice(0, 140);
      existing.bodyText = bodyText.slice(0, 400);
      existing.ctaText = ctaText.slice(0, 40);
      existing.targetUrl = targetUrl;
      existing.imageUrl = imageUrl || undefined;
      existing.customHtml = adType === 'html_embed' ? customHtml : undefined;
      existing.badgeText = input.badgeText ? String(input.badgeText).trim().slice(0, 30) : 'Sponsored';
      existing.active = typeof input.active === 'boolean' ? input.active : existing.active;
      existing.assignedSteps = assignedSteps;
      existing.showOnFinalPage = showOnFinalPage;
      existing.updatedAt = now;

      if (typeof input.slotOrder === 'number' && Number.isFinite(input.slotOrder) && input.slotOrder >= 1) {
        const clampedIndex = Math.max(
          0,
          Math.min(this.state.redirectAds.length - 1, Math.floor(input.slotOrder) - 1)
        );
        this.state.redirectAds.splice(existingIdx, 1);
        this.state.redirectAds.splice(clampedIndex, 0, existing);
        this.state.redirectAds.forEach((a, idx) => {
          a.slotOrder = idx + 1;
        });
      } else {
        this.normalizeRedirectAdSlots();
      }

      this.appendAuditLog({
        actorId,
        actorEmail,
        action: 'redirect_ad_updated',
        targetType: 'redirect_ad',
        targetId: existing.adId,
        summary: `Updated advertisement Slot ${existing.slotOrder} "${existing.title}" (${placements.join(', ') || 'unassigned'})`,
      });
      return { ok: true, ad: existing };
    }

    const desiredSlot =
      typeof input.slotOrder === 'number' && Number.isFinite(input.slotOrder) && input.slotOrder >= 1
        ? Math.floor(input.slotOrder)
        : this.state.redirectAds.length + 1;
    const insertIdx = Math.max(0, Math.min(this.state.redirectAds.length, desiredSlot - 1));

    const created: RedirectAdvertisement = {
      adId: `rad_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
      title: title.slice(0, 100),
      adType,
      websiteSource: cleanedWebsiteSource || defaultWebsiteSource,
      placements,
      placementLabel: String(input.placementLabel || 'Sponsored Placement').slice(0, 60),
      headline: headline.slice(0, 140),
      bodyText: bodyText.slice(0, 400),
      ctaText: ctaText.slice(0, 40),
      targetUrl,
      imageUrl: imageUrl || undefined,
      customHtml: adType === 'html_embed' ? customHtml : undefined,
      badgeText: input.badgeText ? String(input.badgeText).trim().slice(0, 30) : 'Sponsored',
      active: typeof input.active === 'boolean' ? input.active : true,
      slotOrder: insertIdx + 1,
      assignedSteps,
      showOnFinalPage,
      impressions: 0,
      clicks: 0,
      createdAt: now,
      updatedAt: now,
    };
    this.normalizeRedirectAdSlots();
    this.state.redirectAds.splice(insertIdx, 0, created);
    this.state.redirectAds.forEach((a, idx) => {
      a.slotOrder = idx + 1;
    });
    this.appendAuditLog({
      actorId,
      actorEmail,
      action: 'redirect_ad_created',
      targetType: 'redirect_ad',
      targetId: created.adId,
      summary: `Created advertisement Slot ${created.slotOrder} "${created.title}" (${placements.join(', ') || 'redirect steps'})`,
    });
    return { ok: true, ad: created };
  }

  reorderRedirectAd(
    adId: string,
    direction: 'up' | 'down',
    actorId: string,
    actorEmail: string
  ): { ok: boolean; error?: string; ads: RedirectAdvertisement[] } {
    this.normalizeRedirectAdSlots();
    const idx = this.state.redirectAds.findIndex((a) => a.adId === adId);
    if (idx === -1) {
      return { ok: false, error: 'Advertisement not found.', ads: this.listRedirectAds() };
    }
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= this.state.redirectAds.length) {
      return { ok: true, ads: this.listRedirectAds() };
    }
    const [moved] = this.state.redirectAds.splice(idx, 1);
    this.state.redirectAds.splice(targetIdx, 0, moved);
    this.state.redirectAds.forEach((a, i) => {
      a.slotOrder = i + 1;
    });
    moved.updatedAt = new Date().toISOString();
    this.appendAuditLog({
      actorId,
      actorEmail,
      action: 'redirect_ad_reordered',
      targetType: 'redirect_ad',
      targetId: adId,
      summary: `Moved "${moved.title}" to Slot ${moved.slotOrder}`,
    });
    return { ok: true, ads: this.listRedirectAds() };
  }

  deleteRedirectAd(adId: string, actorId: string, actorEmail: string): boolean {
    const idx = this.state.redirectAds.findIndex((a) => a.adId === adId);
    if (idx === -1) return false;
    this.state.defaultPartnerAdsSeeded = true;
    const [removed] = this.state.redirectAds.splice(idx, 1);
    this.normalizeRedirectAdSlots();
    for (const step of this.state.redirectStepConfigs) {
      if (step.adId === adId) step.adId = undefined;
    }
    if (this.state.finalDownloadConfig?.adId === adId) {
      this.state.finalDownloadConfig.adId = undefined;
    }
    this.appendAuditLog({
      actorId,
      actorEmail,
      action: 'redirect_ad_deleted',
      targetType: 'redirect_ad',
      targetId: adId,
      summary: `Deleted advertisement "${removed.title}"`,
    });
    return true;
  }

  exportSafeStateBackup() {
    return {
      exportedAt: new Date().toISOString(),
      schemaVersion: this.state.schemaVersion,
      websiteSettings: this.getWebsiteSettings(),
      adSettings: this.getAdSettings(),
      adsenseConfig: this.getAdSenseConfig(),
      redirectStepConfigs: this.getRedirectStepConfigs(),
      finalDownloadConfig: this.getFinalDownloadConfig(),
      redirectAds: this.listRedirectAds(),
      users: this.state.users
        .filter((u) => u.status !== 'deleted')
        .map((u) => ({
          id: u.id,
          email: normalizeAccountEmail(u.email),
          fullName: u.fullName,
          username: u.username,
          status: u.status,
          emailVerified: u.emailVerified,
          referralCode: u.referralCode,
          historicalIds: u.historicalIds || [],
          createdAt: u.createdAt,
        })),
      userWallets: this.state.userWallets.map((w) => ({ ...w })),
      apiShortLinks: this.state.apiShortLinks.map((l) => ({
        ...l,
        passwordHash: undefined,
      })),
      uploadedFiles: this.state.uploadedFiles.map((f) => ({ ...f })),
      withdrawals: this.state.withdrawals.map((w) => ({ ...w })),
      walletTransactions: this.state.walletTransactions.slice(0, 500),
    };
  }

  recordAdImpression(adId: string): void {
    const ad = this.state.redirectAds.find((a) => a.adId === adId);
    if (!ad) return;
    ad.impressions = (ad.impressions || 0) + 1;
    this.persist();
  }

  recordAdClick(adId: string): { ok: boolean; targetUrl?: string } {
    const ad = this.state.redirectAds.find((a) => a.adId === adId);
    if (!ad) return { ok: false };
    ad.clicks = (ad.clicks || 0) + 1;
    this.persist();
    return { ok: true, targetUrl: ad.targetUrl };
  }

  // Flow Session State Persistence
  saveRedirectFlowSession(session: StoredRedirectFlowSession): void {
    const now = Date.now();
    this.state.redirectFlowSessions = this.state.redirectFlowSessions.filter(
      (s) => s.expiresAt > now - 300_000
    );
    const idx = this.state.redirectFlowSessions.findIndex((s) => s.sessionId === session.sessionId);
    if (idx >= 0) {
      this.state.redirectFlowSessions[idx] = session;
    } else {
      this.state.redirectFlowSessions.unshift(session);
    }
    if (this.state.redirectFlowSessions.length > 500) {
      this.state.redirectFlowSessions.length = 500;
    }
    this.persist();
  }

  getRedirectFlowSession(sessionId: string): StoredRedirectFlowSession | undefined {
    return this.state.redirectFlowSessions.find((s) => s.sessionId === sessionId);
  }

  recordRedirectVisitStart(params: {
    shortCode: string;
    targetType: 'url' | 'file';
    ownerId: string;
    sessionId: string;
    initialStep: number;
  }): void {
    const log: RedirectVisitLog = {
      visitId: `vis_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      shortCode: params.shortCode,
      targetType: params.targetType,
      ownerId: params.ownerId,
      sessionId: params.sessionId,
      highestStepReached: params.initialStep,
      completed: false,
      downloaded: false,
      createdAt: new Date().toISOString(),
    };
    this.state.redirectVisitLogs.unshift(log);
    if (this.state.redirectVisitLogs.length > 3000) {
      this.state.redirectVisitLogs.length = 3000;
    }
    this.persist();
  }

  updateRedirectVisitProgress(params: {
    sessionId: string;
    highestStepReached: number;
    completed?: boolean;
    downloaded?: boolean;
  }): void {
    const found = this.state.redirectVisitLogs.find((v) => v.sessionId === params.sessionId);
    if (!found) return;
    if (params.highestStepReached > found.highestStepReached) {
      found.highestStepReached = params.highestStepReached;
    }
    if (params.completed && !found.completed) {
      found.completed = true;
      found.completedAt = new Date().toISOString();
    }
    if (params.downloaded) {
      found.downloaded = true;
    }
    this.persist();
  }

  getRedirectAnalyticsSummary(): RedirectAnalyticsSummary {
    const logs = Array.isArray(this.state.redirectVisitLogs) ? this.state.redirectVisitLogs : [];
    const totalStarts = logs.length;
    const totalCompletions = logs.filter((l) => l.completed).length;
    const totalDownloads = logs.filter((l) => l.downloaded).length;
    const completionRatePct =
      totalStarts > 0 ? Math.round((totalCompletions / totalStarts) * 100) : 0;

    const todayDate = new Date();
    const todayKey = todayDate.toISOString().slice(0, 10);
    const todayLogs = logs.filter((l) => l.createdAt.startsWith(todayKey));

    const dailySeries: RedirectAnalyticsSummary['dailySeries'] = [];
    for (let i = 13; i >= 0; i -= 1) {
      const d = new Date(todayDate.getTime() - i * 86_400_000);
      const dateStr = d.toISOString().slice(0, 10);
      const dayLogs = logs.filter((l) => l.createdAt.startsWith(dateStr));
      dailySeries.push({
        date: dateStr,
        label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        starts: dayLogs.length,
        completions: dayLogs.filter((l) => l.completed).length,
        downloads: dayLogs.filter((l) => l.downloaded).length,
      });
    }

    const monthlySeries: RedirectAnalyticsSummary['monthlySeries'] = [];
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(Date.UTC(todayDate.getUTCFullYear(), todayDate.getUTCMonth() - i, 1));
      const monthKey = d.toISOString().slice(0, 7);
      const monthLogs = logs.filter((l) => l.createdAt.startsWith(monthKey));
      monthlySeries.push({
        month: monthKey,
        label: d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
        starts: monthLogs.length,
        completions: monthLogs.filter((l) => l.completed).length,
        downloads: monthLogs.filter((l) => l.downloaded).length,
      });
    }

    const steps = this.getRedirectStepConfigs();
    const enabledSet = new Set(getEnabledSteps(steps).map((s) => s.stepNumber));
    const stepFunnel = steps.map((step) => ({
      stepNumber: step.stepNumber,
      title: step.title,
      enabled: enabledSet.has(step.stepNumber),
      reachedCount: logs.filter((l) => l.highestStepReached >= step.stepNumber).length,
    }));

    return {
      totalStarts,
      totalCompletions,
      totalDownloads,
      completionRatePct,
      todayStarts: todayLogs.length,
      todayCompletions: todayLogs.filter((l) => l.completed).length,
      todayDownloads: todayLogs.filter((l) => l.downloaded).length,
      dailySeries,
      monthlySeries,
      stepFunnel,
    };
  }
}
