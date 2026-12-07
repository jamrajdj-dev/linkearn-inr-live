export type UserRoleType = 'publisher' | 'moderator' | 'admin';
export type AccountStatus = 'active' | 'suspended' | 'blocked' | 'deleted' | 'pending_deletion';

export interface LinkEarnUser {
  uid: string;
  email: string;
  displayName: string;
  username?: string;
  mobileNumber?: string;
  avatarUrl?: string;
  role: UserRoleType;
  accountStatus: AccountStatus;
  isVerified: boolean;
  emailVerified?: boolean;
  referralCode: string;
  referredByUid?: string;
  availableBalancePaise: number;
  pendingEarningsPaise: number;
  approvedEarningsPaise: number;
  totalPaidPaise: number;
  referralEarningsPaise: number;
  twoFactorEnabled: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserProfile {
  userId: string;
  fullName?: string;
  phone?: string;
  country?: string;
  upiId?: string;
  upiStatus: 'unlinked' | 'pending_verification' | 'verified';
  kycStatus: 'not_submitted' | 'pending' | 'verified' | 'rejected';
  panLast4?: string;
  bio?: string;
  emailNotifications: boolean;
  updatedAt?: unknown;
}

export interface ShortLink {
  shortCode: string;
  ownerId: string;
  destinationUrl: string;
  title?: string;
  targetType?: 'url' | 'file';
  fileId?: string;
  fileName?: string;
  fileSizeBytes?: number;
  status: 'active' | 'paused' | 'disabled' | 'expired';
  hasPassword: boolean;
  passwordHash?: string;
  expiresAt?: string;
  totalClicks: number;
  eligibleClicks: number;
  invalidClicks: number;
  shareCount?: number;
  downloadCount?: number;
  earningsPaise: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ClickEventRecord {
  eventId: string;
  shortCode: string;
  ownerId: string;
  status: 'valid' | 'invalid' | 'duplicate' | 'bot_blocked';
  reason?: string;
  country?: string;
  device?: string;
  createdAt?: unknown;
}

export interface UploadedFileRecord {
  fileId: string;
  shortCode: string;
  ownerId: string;
  ownerEmail?: string;
  originalName: string;
  sanitizedName: string;
  extension: string;
  category: 'archives' | 'android' | 'documents' | 'images' | 'audio' | 'video' | 'other';
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  storageProvider: 'local_private' | 'r2' | 's3' | 'b2' | 'supabase';
  storageKey: string;
  scanStatus: 'clean' | 'quarantined' | 'pending_review';
  scanDetails: string;
  status: 'active' | 'paused' | 'disabled' | 'quarantined' | 'expired';
  hasPassword: boolean;
  expiresAt?: string;
  downloadCount: number;
  eligibleDownloads: number;
  blockedDownloads: number;
  shareCount?: number;
  shortLinkDeleted?: boolean;
  earningsPaise: number;
  createdAt: string;
  updatedAt: string;
}

export interface FileDownloadEvent {
  eventId: string;
  shortCode: string;
  fileId: string;
  ownerId: string;
  status: 'valid' | 'duplicate' | 'bot_blocked' | 'quarantined_blocked' | 'expired_blocked';
  reason: string;
  ipHash: string;
  device: string;
  createdAt: string;
}

export interface AdNetwork {
  networkId: string;
  name: string;
  modelType: 'non_incentivized_adsense' | 'approved_incentivized_partner' | 'direct_sponsor';
  enabled: boolean;
  supportsIncentivized: boolean;
  revenueSharePct: number;
  allowedTraffic?: string;
  healthStatus: 'healthy' | 'degraded' | 'paused' | 'unconfigured';
  hasSecretConfigured: boolean;
  impressions: number;
  verifiedCompletions: number;
  grossRevenuePaise: number;
  updatedAt?: unknown;
}

export interface AdPlacement {
  placementId: string;
  networkId: string;
  slotName: string;
  position: 'interstitial_top' | 'interstitial_mid' | 'interstitial_bottom';
  enabled: boolean;
  incentivizedAllowed: boolean;
  updatedAt?: unknown;
}

export interface EarningRecord {
  earningId: string;
  userId: string;
  shortCode?: string;
  type: 'publisher_reward' | 'referral_commission' | 'admin_adjustment';
  status: 'pending' | 'approved' | 'rejected' | 'reversed';
  grossPaise: number;
  amountPaise: number;
  platformPaise: number;
  createdAt?: unknown;
}

export interface FinancialLedgerEntry {
  entryId: string;
  userId: string;
  category:
    | 'ad_revenue'
    | 'publisher_credit'
    | 'referral_credit'
    | 'platform_commission'
    | 'withdrawal_debit'
    | 'reversal_debit'
    | 'admin_correction';
  direction: 'credit' | 'debit';
  amountPaise: number;
  balanceAfterPaise: number;
  referenceId: string;
  note?: string;
  createdAt?: unknown;
}

export interface ReferralRecord {
  referralId: string;
  referrerUid: string;
  referredUid: string;
  referredDisplayName?: string;
  status: 'pending' | 'qualified' | 'flagged_duplicate' | 'rejected';
  commissionPct: number;
  totalEarnedPaise: number;
  createdAt?: unknown;
}

export interface WithdrawalRequest {
  requestId: string;
  userId: string;
  userEmail?: string;
  upiId: string;
  amountPaise: number;
  status: 'pending' | 'under_review' | 'approved' | 'processing' | 'paid' | 'rejected' | 'failed';
  utrReference?: string;
  rejectionReason?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PayoutRecord {
  payoutId: string;
  requestId: string;
  userId: string;
  upiId: string;
  amountPaise: number;
  provider: string;
  utrReference: string;
  status: 'confirmed' | 'reconciled' | 'failed';
  processedBy: string;
  createdAt?: unknown;
}

export type SiteCurrency = 'INR';

export interface NotificationItem {
  notificationId: string;
  userId: string;
  category: 'withdrawal' | 'account' | 'referral' | 'announcement' | 'security';
  title: string;
  message: string;
  amountPaise?: number;
  currency?: SiteCurrency;
  payoutStatus?: 'approved' | 'paid' | 'rejected';
  withdrawalId?: string;
  utrReference?: string;
  read: boolean;
  celebrationPending?: boolean;
  celebratedAt?: string;
  createdAt?: unknown;
}

export interface UserNotificationRecord extends Omit<NotificationItem, 'createdAt'> {
  createdAt: string;
}

export interface PublicGoogleAuthConfig {
  mode: 'oauth_active' | 'firebase_fallback' | 'disabled';
  enabled: boolean;
}

export interface GoogleOAuthAdminView {
  enabled: boolean;
  configured: boolean;
  clientId: string;
  redirectUri?: string;
  envRedirectUri?: string;
  hasClientSecret: boolean;
  maskedClientSecret?: string;
  updatedAt?: string;
}

export interface SupportTicket {
  ticketId: string;
  userId: string;
  subject: string;
  category: 'payout' | 'links' | 'account' | 'ad_policy' | 'technical';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  message: string;
  attachmentName?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SupportReply {
  replyId: string;
  ticketId: string;
  authorId: string;
  authorRole: 'user' | 'admin';
  body: string;
  createdAt?: unknown;
}

export interface AbuseReport {
  reportId: string;
  shortCode: string;
  reporterEmail?: string;
  reason: 'phishing' | 'malware' | 'spam' | 'prohibited_content' | 'copyright';
  details?: string;
  status: 'open' | 'reviewed' | 'action_taken' | 'dismissed';
  createdAt?: unknown;
}

export interface BlockedDomain {
  domain: string;
  reason: string;
  addedBy: string;
  createdAt?: unknown;
}

export interface AdminSettings {
  siteName: string;
  siteDomain?: string;
  tagline?: string;
  heroHeadline?: string;
  heroSubtitle?: string;
  dailyEarningHighlight?: string;
  logoUrl?: string;
  faviconUrl?: string;
  currency: SiteCurrency;
  defaultRedirectSeconds: number;
  redirectStepsCount?: number;
  redirectStepSeconds?: number;
  downloadCountdownSeconds?: number;
  minWithdrawalPaise: number;
  maxWithdrawalPaise?: number;
  dailyWithdrawalLimitPaise?: number;
  upiWithdrawalEnabled?: boolean;
  bankWithdrawalEnabled?: boolean;
  clickRatePaise?: number;
  platformCommissionPct: number;
  referralCommissionPct: number;
  referralEnabled?: boolean;
  registrationEnabled: boolean;
  requireRegistrationApproval?: boolean;
  maintenanceMode: boolean;
  supportEmail: string;
  whatsappUrl?: string;
  telegramUrl?: string;
  announcementBanner?: string;
  seoTitle?: string;
  seoDescription?: string;
  updatedAt?: unknown;
}

export interface AdPlatformSettings {
  globalCpmPaise: number;
  countryRatesPaise: Record<string, number>;
  adFrequencyPerVisit: number;
  showDesktopAds: boolean;
  showMobileAds: boolean;
  showBannerAds: boolean;
  showNativeAds: boolean;
  showInterstitialAds: boolean;
  showApprovedRewardedAds: boolean;
  blockProxyTraffic: boolean;
  maxDailyClicksPerIp: number;
  replayWindowMinutes: number;
  strictHmacCallbacks: boolean;
}

export interface AuditLog {
  logId: string;
  actorUid: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt?: unknown;
}

export interface LoginHistoryItem {
  historyId: string;
  userId: string;
  provider: string;
  deviceInfo?: string;
  status: 'success' | 'suspicious_alert' | 'blocked';
  createdAt?: unknown;
}

export interface PlatformAnnouncement {
  announcementId: string;
  title: string;
  body: string;
  audience: 'all' | 'publishers' | 'admins';
  active: boolean;
  createdAt?: unknown;
}

export interface FaqItem {
  faqId: string;
  category: string;
  question: string;
  answer: string;
  order: number;
  published: boolean;
}

export type IntegrationCategoryId =
  | 'ad_providers'
  | 'cloud_storage'
  | 'email'
  | 'payment'
  | 'analytics'
  | 'security'
  | 'webhooks'
  | 'other';

export interface IntegrationFieldSpec {
  key: string;
  label: string;
  type: 'text' | 'password' | 'url' | 'select';
  required: boolean;
  isSecret: boolean;
  placeholder?: string;
  options?: string[];
  helperText?: string;
}

export interface IntegrationProviderSpec {
  providerId: string;
  category: IntegrationCategoryId;
  name: string;
  description: string;
  docsNote: string;
  fields: IntegrationFieldSpec[];
}

export interface IntegrationConfigSummary {
  id: string;
  category: IntegrationCategoryId;
  providerId: string;
  name: string;
  enabled: boolean;
  environment: 'test' | 'live';
  publicConfig: Record<string, string>;
  maskedSecrets: Record<string, string>;
  lastTestStatus: 'untested' | 'ok' | 'error';
  lastTestedAt?: string;
  lastError?: string;
  updatedAt: string;
}

export interface IntegrationHealthLog {
  logId: string;
  integrationId: string;
  providerId: string;
  ok: boolean;
  latencyMs: number;
  detail: string;
  createdAt: string;
}

export interface WebhookEventRecord {
  eventId: string;
  provider: string;
  eventType: string;
  replayId: string;
  status: 'verified' | 'failed' | 'retrying';
  attempts: number;
  payloadSummary: string;
  lastError?: string;
  createdAt: string;
}

export type AdminRole =
  | 'super_admin'
  | 'admin'
  | 'finance_manager'
  | 'ad_manager'
  | 'support_manager'
  | 'viewer';

export interface AdminAccountView {
  id: string;
  name: string;
  username: string;
  email: string;
  role: AdminRole;
  twoFactorEnabled: boolean;
  active: boolean;
  createdAt: string;
  lastLoginAt?: string;
}

export interface AdminSessionView {
  sessionId: string;
  adminId: string;
  email: string;
  userAgent: string;
  createdAt: string;
  expiresAt: string;
  revoked: boolean;
  current?: boolean;
}

export interface RegisteredUserView {
  id: string;
  fullName: string;
  username: string;
  email: string;
  mobileNumber: string;
  avatarUrl?: string;
  referralCode: string;
  referredByUid?: string;
  status: 'active' | 'suspended' | 'blocked' | 'deleted';
  emailVerified: boolean;
  twoFactorEnabled: boolean;
  hasPassword?: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
  wallet?: UserWalletSummary;
  linksCount?: number;
  filesCount?: number;
  withdrawalsCount?: number;
}

export interface UserWalletSummary {
  walletId: string;
  userId: string;
  currency: SiteCurrency;
  availableBalancePaise: number;
  pendingBalancePaise: number;
  totalEarningsPaise: number;
  totalWithdrawalsPaise: number;
  todayEarningsPaise: number;
  referralEarningsPaise: number;
  updatedAt: string;
}

export interface WalletTransactionRecord {
  transactionId: string;
  userId: string;
  userEmail?: string;
  amountPaise: number;
  direction: 'credit' | 'debit';
  type:
    | 'link_earning'
    | 'file_earning'
    | 'referral_bonus'
    | 'withdrawal_reserve'
    | 'withdrawal_refund'
    | 'withdrawal_settled'
    | 'admin_credit'
    | 'admin_debit';
  status: 'completed' | 'pending' | 'reversed' | 'failed';
  reference: string;
  note: string;
  balanceAfterPaise: number;
  createdAt: string;
}

export type UpiProviderApp = 'Google Pay' | 'PhonePe' | 'Paytm' | 'BHIM' | 'Other';

export interface UpiAccountSummary {
  upiAccountId: string;
  userId: string;
  userEmail?: string;
  userName?: string;
  accountHolderName: string;
  upiId: string;
  provider: UpiProviderApp;
  verificationStatus: 'pending' | 'verified' | 'rejected';
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BankAccountSummary {
  bankAccountId: string;
  userId: string;
  userEmail?: string;
  userName?: string;
  accountHolderName: string;
  bankName: string;
  maskedAccountNumber: string;
  ifscCode: string;
  accountType: 'Savings' | 'Current';
  branchName: string;
  verificationStatus: 'pending' | 'verified' | 'rejected';
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WithdrawalRecord {
  withdrawalId: string;
  userId: string;
  userEmail: string;
  userName: string;
  username?: string;
  amountPaise: number;
  method: 'upi' | 'bank_transfer';
  upiAccountId?: string;
  bankAccountId?: string;
  destinationLabel: string;
  maskedDestination: string;
  status: 'pending' | 'under_review' | 'approved' | 'processing' | 'paid' | 'rejected';
  utrReference?: string;
  payoutDate?: string;
  rejectionReason?: string;
  adminNote?: string;
  reviewedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PayoutTransactionRecord {
  payoutId: string;
  withdrawalId: string;
  userId: string;
  userEmail: string;
  method: 'upi' | 'bank_transfer';
  destinationLabel: string;
  amountPaise: number;
  utrReference: string;
  payoutDate: string;
  processedByAdminId: string;
  processedByEmail: string;
  notes?: string;
  createdAt: string;
}

export interface SupportTicketSummary {
  ticketId: string;
  userId: string;
  userEmail: string;
  userName: string;
  subject: string;
  category: 'payout' | 'links' | 'account' | 'ad_policy' | 'technical';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  createdAt: string;
  updatedAt: string;
  messagesCount: number;
  lastMessagePreview: string;
}

export interface SupportMessageRecord {
  messageId: string;
  ticketId: string;
  senderId: string;
  senderRole: 'user' | 'admin';
  senderName: string;
  body: string;
  createdAt: string;
}

export interface AdminOverviewMetrics {
  totalUsersCount: number;
  activeUsersCount: number;
  suspendedUsersCount: number;
  blockedUsersCount: number;
  totalLinksCount: number;
  activeLinksCount: number;
  totalFilesCount: number;
  activeUploadsCount: number;
  quarantinedUploadsCount: number;
  totalStorageBytes: number;
  totalClicksCount: number;
  todayClicksCount: number;
  totalDownloadsCount: number;
  validDownloadsCount: number;
  blockedDownloadsCount: number;
  totalEarningsDistributedPaise: number;
  todayRevenuePaise: number;
  monthlyRevenuePaise: number;
  pendingWithdrawalsCount: number;
  pendingWithdrawalsAmountPaise: number;
  totalPaidWithdrawalsCount: number;
  totalPaidWithdrawalsPaise: number;
  upiAccountsCount: number;
  bankAccountsCount: number;
  openTicketsCount: number;
  unreadContactMessagesCount?: number;
  integrationsCount: number;
  healthyIntegrationsCount: number;
  webhookEventsCount: number;
}

export interface PublicCaptchaConfig {
  providerId: 'turnstile' | 'recaptcha';
  siteKey: string;
}

export interface ContactMessageRecord {
  messageId: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: 'unread' | 'read' | 'resolved';
  adminNote?: string;
  repliedAt?: string;
  emailReplySent?: boolean;
  ipHash?: string;
  createdAt: string;
  updatedAt: string;
}

export type RedirectStepLayoutVariant =
  | 'aurora_split'
  | 'minimal_editorial'
  | 'bento_telemetry'
  | 'obsidian_spotlight'
  | 'timeline_rail'
  | 'saas_console'
  | 'emerald_vault'
  | 'royal_gate';

export interface RedirectStepConfig {
  stepNumber: number;
  enabled: boolean;
  title: string;
  description: string;
  countdownSeconds: number;
  continueButtonText: string;
  backgroundPreset: string;
  accentColor: string;
  layoutVariant: RedirectStepLayoutVariant;
  progressStyle: 'bar' | 'ring' | 'segmented' | 'stepper';
  adId?: string;
}

export interface FinalDownloadPageConfig {
  title: string;
  subtitle: string;
  buttonText: string;
  countdownSeconds: number;
  showChecksum: boolean;
  showFileSize: boolean;
  themePreset: string;
  adId?: string;
}

export type SiteAdPlacement =
  | 'home_mid'
  | 'public_pages'
  | 'user_dashboard'
  | 'global_footer'
  | 'redirect_steps'
  | 'final_page';

export interface RedirectAdvertisement {
  adId: string;
  title: string;
  adType: 'banner' | 'native' | 'sponsor_card' | 'script_notice' | 'image_banner' | 'html_embed';
  websiteSource?: string;
  placements?: SiteAdPlacement[];
  placementLabel: string;
  headline: string;
  bodyText: string;
  ctaText: string;
  targetUrl: string;
  imageUrl?: string;
  customHtml?: string;
  badgeText?: string;
  active: boolean;
  slotOrder?: number;
  assignedSteps: number[]; // e.g. [1, 3, 5] for redirect steps
  showOnFinalPage: boolean;
  impressions: number;
  clicks: number;
  createdAt: string;
  updatedAt: string;
}

export interface RedirectVisitLog {
  visitId: string;
  shortCode: string;
  targetType: 'url' | 'file';
  ownerId: string;
  sessionId: string;
  highestStepReached: number;
  completed: boolean;
  downloaded: boolean;
  adId?: string;
  createdAt: string;
  completedAt?: string;
}

export interface RedirectAnalyticsSummary {
  totalStarts: number;
  totalCompletions: number;
  totalDownloads: number;
  completionRatePct: number;
  todayStarts: number;
  todayCompletions: number;
  todayDownloads: number;
  dailySeries: Array<{
    date: string;
    label: string;
    starts: number;
    completions: number;
    downloads: number;
  }>;
  monthlySeries: Array<{
    month: string;
    label: string;
    starts: number;
    completions: number;
    downloads: number;
  }>;
  stepFunnel: Array<{
    stepNumber: number;
    title: string;
    enabled: boolean;
    reachedCount: number;
  }>;
}

export interface UserDashboardStats {
  totalUploadedFiles: number;
  activeUploadedFiles: number;
  totalShortLinks: number;
  urlShortLinksCount: number;
  fileShortLinksCount: number;
  totalShareActions: number;
  totalClicks: number;
  totalDownloads: number;
  storageUsedBytes: number;
  storageMaxBytes: number;
  storageAvailableBytes: number;
  todayClicks: number;
  todayDownloads: number;
  weeklyClicks: number;
  weeklyDownloads: number;
  monthlyClicks: number;
  monthlyDownloads: number;
}

export type AdSensePlacementKey =
  | 'header_banner'
  | 'homepage'
  | 'dashboard_top'
  | 'user_dashboard'
  | 'upload_page'
  | 'short_link_page'
  | 'redirect_step_1'
  | 'redirect_step_2'
  | 'redirect_step_3'
  | 'redirect_step_4'
  | 'redirect_step_5'
  | 'redirect_step_6'
  | 'redirect_step_7'
  | 'redirect_step_8'
  | 'final_download_page'
  | 'footer_banner';

export type AdSenseFormat = 'auto' | 'horizontal' | 'rectangle' | 'vertical' | 'fluid';

export interface AdSensePlacementConfig {
  enabled: boolean;
  adUnitId: string;
  responsive: boolean;
  adFormat: AdSenseFormat;
  visibleDesktop: boolean;
  visibleMobile: boolean;
  label?: string;
}

export interface AdSenseConfig {
  enabled: boolean;
  publisherId: string;
  autoAdsEnabled: boolean;
  consentNoticeEnabled: boolean;
  consentMessage: string;
  adsTxtCustomEntry: string;
  placements: Record<AdSensePlacementKey, AdSensePlacementConfig>;
  updatedAt: string;
}

export interface PublicAdSenseConfig {
  enabled: boolean;
  publisherId: string;
  autoAdsEnabled: boolean;
  consentNoticeEnabled: boolean;
  consentMessage: string;
  placements: Partial<Record<AdSensePlacementKey, AdSensePlacementConfig>>;
}


