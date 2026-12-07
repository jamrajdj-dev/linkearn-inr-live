import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  CreditCard,
  Database,
  Download,
  FileCheck,
  FileText,
  FileUp,
  Globe,
  HelpCircle,
  ImagePlus,
  Inbox,
  IndianRupee,
  Landmark,
  Layers,
  LayoutDashboard,
  Link2,
  Lock,
  LogOut,
  Mail,
  Megaphone,
  Menu,
  Moon,
  Plug,
  QrCode,
  Receipt,
  RefreshCw,
  Settings,
  Shield,
  Sparkles,
  Sun,
  TrendingUp,
  UserCog,
  Users,
  Wallet,
  Webhook,
  X,
} from 'lucide-react';
import { useAuth } from '../lib/authContext';
import { apiFetch } from '../lib/sessionMemory';
import { formatINR } from '../lib/core/economics';
import { formatBytes } from '../lib/core/fileValidator';
import { buildCsv } from '../lib/core/sanitize';
import {
  ADMIN_ROLE_LABELS,
  hasAdminPermission,
  isSectionPermitted,
} from '../lib/core/rbac';
import { AppLink, useRouter } from '../lib/router';
import {
  BrandLogo,
  DEFAULT_BRAND_ICON_URL,
  DEFAULT_BRAND_LOGO_URL,
  isBuiltinBrandLockup,
  resolveEffectiveFaviconUrl,
} from '../components/BrandLogo';
import { useToast } from '../components/ToastProvider';
import { PageTransition } from '../components/PageMotion';
import { AdminIntegrationsSection } from './AdminIntegrationsSection';
import {
  AdminOverviewSection,
  type AdminAuditPreview,
  type AdminLoginAttemptPreview,
} from './admin/AdminOverviewSection';
import {
  AdminUsersWalletsSection,
  type AdminWalletRow,
} from './admin/AdminUsersWalletsSection';
import { AdminBankingUpiSection } from './admin/AdminBankingUpiSection';
import {
  AdminWithdrawalsPaymentsSection,
  type RevenueAnalyticsPayload,
} from './admin/AdminWithdrawalsPaymentsSection';
import {
  AdminLinksFilesSupportSection,
  type AdminShortLinkRow,
} from './admin/AdminLinksFilesSupportSection';
import { AdminRedirectManagementSection } from './admin/AdminRedirectManagementSection';
import { AdminContactInboxSection } from './admin/AdminContactInboxSection';
import { AdminEarningsRatesSection } from './admin/AdminEarningsRatesSection';
import { AdminAdSenseManager } from '../components/admin/AdminAdSenseManager';
import { AdminSiteAdsManager } from '../components/admin/AdminSiteAdsManager';
import type {
  AdPlatformSettings,
  AdminAccountView,
  AdminOverviewMetrics,
  AdminRole,
  AdminSessionView,
  BankAccountSummary,
  ContactMessageRecord,
  FileDownloadEvent,
  IntegrationConfigSummary,
  IntegrationHealthLog,
  PayoutTransactionRecord,
  RegisteredUserView,
  SupportTicketSummary,
  UpiAccountSummary,
  UploadedFileRecord,
  WalletTransactionRecord,
  WebhookEventRecord,
  WithdrawalRecord,
} from '../types/linkearn';

type AdminSectionId =
  | 'overview'
  | 'users'
  | 'wallets'
  | 'urls'
  | 'uploads'
  | 'downloads'
  | 'redirect_management'
  | 'withdrawals'
  | 'upi_accounts'
  | 'bank_accounts'
  | 'payments'
  | 'transactions'
  | 'revenue'
  | 'earnings_settings'
  | 'referrals'
  | 'ads'
  | 'adsense'
  | 'integrations'
  | 'storage'
  | 'email'
  | 'payment'
  | 'webhooks'
  | 'website'
  | 'seo'
  | 'notifications'
  | 'contact_messages'
  | 'support'
  | 'security'
  | 'reports'
  | 'health'
  | 'account'
  | 'audit';

interface AdminServerOverview {
  uploadsCount: number;
  activeUploadsCount: number;
  quarantinedUploadsCount: number;
  totalStorageBytes: number;
  totalDownloadsCount: number;
  validDownloadsCount: number;
  blockedDownloadsCount: number;
  integrationsCount: number;
  healthyIntegrationsCount: number;
  webhookEventsCount: number;
  recentAuditLogs: AdminAuditPreview[];
  recentLoginAttempts: AdminLoginAttemptPreview[];
  adminAccounts: AdminAccountView[];
  migrations?: {
    schemaVersion: number;
    appliedMigrations: Array<{ version: number; id: string; description: string; appliedAt: string }>;
  };
}

export function AdminPanel({
  vaultAdmin,
  onAdminLoggedOut,
}: {
  vaultAdmin: AdminAccountView | null;
  onAdminLoggedOut?: () => void;
}) {
  const { darkMode, toggleDarkMode, settings, refreshPublicSettings, logout } = useAuth();
  const { navigate } = useRouter();
  const { pushToast } = useToast();

  const effectiveRole: AdminRole = vaultAdmin?.role || 'viewer';
  const [section, setSection] = useState<AdminSectionId>('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Authoritative Server-Backed State
  const [dashboardOverview, setDashboardOverview] = useState<AdminOverviewMetrics | null>(null);
  const [recentWithdrawals, setRecentWithdrawals] = useState<WithdrawalRecord[]>([]);
  const [recentUsers, setRecentUsers] = useState<RegisteredUserView[]>([]);
  const [serverOverview, setServerOverview] = useState<AdminServerOverview | null>(null);

  const [users, setUsers] = useState<RegisteredUserView[]>([]);
  const [wallets, setWallets] = useState<AdminWalletRow[]>([]);
  const [links, setLinks] = useState<AdminShortLinkRow[]>([]);
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFileRecord[]>([]);
  const [downloadEvents, setDownloadEvents] = useState<FileDownloadEvent[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRecord[]>([]);
  const [payouts, setPayouts] = useState<PayoutTransactionRecord[]>([]);
  const [transactions, setTransactions] = useState<WalletTransactionRecord[]>([]);
  const [upiAccounts, setUpiAccounts] = useState<UpiAccountSummary[]>([]);
  const [bankAccounts, setBankAccounts] = useState<BankAccountSummary[]>([]);
  const [tickets, setTickets] = useState<SupportTicketSummary[]>([]);
  const [contactMessages, setContactMessages] = useState<ContactMessageRecord[]>([]);
  const [revenueData, setRevenueData] = useState<RevenueAnalyticsPayload | null>(null);

  const [integrations, setIntegrations] = useState<IntegrationConfigSummary[]>([]);
  const [healthLogs, setHealthLogs] = useState<IntegrationHealthLog[]>([]);
  const [webhooks, setWebhooks] = useState<WebhookEventRecord[]>([]);
  const [adminSessions, setAdminSessions] = useState<AdminSessionView[]>([]);
  const [healthInfo, setHealthInfo] = useState<Record<string, unknown> | null>(null);

  const [storageForm, setStorageForm] = useState({
    activeProvider: 'local_private',
    maxFileSizeMb: 50,
    defaultUserQuotaMb: 500,
    allowedExtraExtensions: '',
    downloadCountdownSeconds: 10,
  });

  const [websiteForm, setWebsiteForm] = useState({
    siteName: settings.siteName || 'LinkEarn',
    siteDomain: settings.siteDomain || 'linkearn.qd.je',
    tagline: settings.tagline || 'Shorten • Share • Earn',
    heroHeadline:
      settings.heroHeadline || 'Turn links and permitted files into instant INR revenue.',
    heroSubtitle:
      settings.heroSubtitle ||
      'Create protected short links, upload shareable files, and track verified clicks & downloads with instant INR payouts.',
    dailyEarningHighlight: settings.dailyEarningHighlight || 'Up to ₹3,000/day',
    logoUrl: settings.logoUrl ?? DEFAULT_BRAND_LOGO_URL,
    faviconUrl: settings.faviconUrl ?? DEFAULT_BRAND_ICON_URL,
    currency: 'INR' as 'INR',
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
    supportEmail: 'support@linkearn.qd.je',
    whatsappUrl: '',
    telegramUrl: '',
    announcementBanner: '',
    seoTitle: '',
    seoDescription: '',
    adsensePublisherId: '',
  });
  const websiteFormDirtyRef = useRef(false);
  useEffect(() => {
    if (
      !websiteFormDirtyRef.current &&
      (settings.logoUrl !== undefined || settings.faviconUrl !== undefined || settings.siteDomain !== undefined)
    ) {
      setWebsiteForm((prev) => ({
        ...prev,
        siteDomain: settings.siteDomain || prev.siteDomain,
        logoUrl: settings.logoUrl ?? prev.logoUrl,
        faviconUrl: settings.faviconUrl ?? prev.faviconUrl,
      }));
    }
  }, [settings.logoUrl, settings.faviconUrl, settings.siteDomain]);
  const updateWebsiteField = useCallback(
    <K extends keyof typeof websiteForm>(key: K, value: (typeof websiteForm)[K]) => {
      websiteFormDirtyRef.current = true;
      setWebsiteForm((prev) => ({ ...prev, [key]: value }));
    },
    []
  );
  const [uploadingBrandLogo, setUploadingBrandLogo] = useState(false);
  const [portableLogoUrl, setPortableLogoUrl] = useState('');
  const [copiedPortableLogo, setCopiedPortableLogo] = useState(false);
  const [uploadingBrandFavicon, setUploadingBrandFavicon] = useState(false);
  const [portableFaviconUrl, setPortableFaviconUrl] = useState('');
  const [copiedPortableFavicon, setCopiedPortableFavicon] = useState(false);

  const [adSettingsForm, setAdSettingsForm] = useState<AdPlatformSettings>({
    globalCpmPaise: 20000,
    countryRatesPaise: { IN: 20000, US: 75000, GB: 60000, BD: 20000, GLOBAL: 20000 },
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
  });

  const [emailForm, setEmailForm] = useState({
    provider: 'none',
    fromName: 'LinkEarn',
    fromEmail: 'no-reply@linkearn.in',
    welcomeSubject: '',
    verificationSubject: '',
    passwordResetSubject: '',
    withdrawalSubject: '',
  });
  const [testEmailTo, setTestEmailTo] = useState('');

  const [paymentForm, setPaymentForm] = useState({
    provider: 'manual_upi',
    mode: 'test',
    minWithdrawalPaise: 10000,
    maxDailyWithdrawalPaise: 500000,
  });

  // Security / 2FA / Account / Staff forms
  const [totpSetupData, setTotpSetupData] = useState<{ secret: string; otpauthUri: string } | null>(null);
  const [totpVerifyCode, setTotpVerifyCode] = useState('');
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [accountName, setAccountName] = useState(vaultAdmin?.name || '');
  const [accountEmail, setAccountEmail] = useState(vaultAdmin?.email || '');
  const [staffName, setStaffName] = useState('');
  const [staffUsername, setStaffUsername] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffRole, setStaffRole] = useState<AdminRole>('finance_manager');
  const [googleAdminEmailsInput, setGoogleAdminEmailsInput] = useState('avijit86259779@gmail.com');
  const [savingGoogleAdminEmails, setSavingGoogleAdminEmails] = useState(false);
  const [testingWebhook, setTestingWebhook] = useState(false);

  const [uploadSearch, setUploadSearch] = useState('');
  const [bannerDraft, setBannerDraft] = useState('');
  const [customNetId, setCustomNetId] = useState('adsterra');
  const [customNetSecret, setCustomNetSecret] = useState('');

  const emptyHeaders = useCallback(async (): Promise<Record<string, string>> => ({}), []);

  const loadServerAdminData = useCallback(async () => {
    if (!vaultAdmin) return;
    setRefreshing(true);
    try {
      const opts: RequestInit = { credentials: 'include' };

      const [
        dashOvRes,
        ovRes,
        usersRes,
        walletsRes,
        linksRes,
        wdRes,
        payoutsRes,
        txRes,
        upiRes,
        bankRes,
        ticketsRes,
        contactMsgRes,
        revRes,
        upRes,
        dlRes,
        intRes,
        setRes,
        sesRes,
        hlRes,
        gAdminRes,
      ] = await Promise.all([
        apiFetch('/api/admin/dashboard/overview', opts),
        apiFetch('/api/admin/overview', opts),
        apiFetch('/api/admin/users', opts),
        apiFetch('/api/admin/wallets', opts),
        apiFetch('/api/admin/links', opts),
        apiFetch('/api/admin/withdrawals', opts),
        apiFetch('/api/admin/payouts', opts),
        apiFetch('/api/admin/transactions', opts),
        apiFetch('/api/admin/upi-accounts', opts),
        apiFetch('/api/admin/bank-accounts', opts),
        apiFetch('/api/admin/tickets', opts),
        apiFetch('/api/admin/contact-messages', opts),
        apiFetch('/api/admin/revenue', opts),
        apiFetch('/api/admin/uploads', opts),
        apiFetch('/api/admin/downloads', opts),
        apiFetch('/api/admin/integrations', opts),
        apiFetch('/api/admin/settings/all', opts),
        apiFetch('/api/admin/sessions', opts),
        apiFetch('/api/admin/health', opts),
        hasAdminPermission(vaultAdmin.role, 'staff:manage')
          ? apiFetch('/api/admin/google-admin-emails', opts)
          : Promise.resolve(null),
      ]);

      if (dashOvRes.ok) {
        const d = await dashOvRes.json();
        setDashboardOverview(d.overview || null);
        setRecentWithdrawals(d.recentWithdrawals || []);
        setRecentUsers(d.recentUsers || []);
      }
      if (ovRes.ok) setServerOverview(await ovRes.json());
      if (usersRes.ok) setUsers((await usersRes.json()).users || []);
      if (walletsRes.ok) setWallets((await walletsRes.json()).wallets || []);
      if (linksRes.ok) setLinks((await linksRes.json()).links || []);
      if (wdRes.ok) setWithdrawals((await wdRes.json()).withdrawals || []);
      if (payoutsRes.ok) setPayouts((await payoutsRes.json()).payouts || []);
      if (txRes.ok) setTransactions((await txRes.json()).transactions || []);
      if (upiRes.ok) setUpiAccounts((await upiRes.json()).upiAccounts || []);
      if (bankRes.ok) setBankAccounts((await bankRes.json()).bankAccounts || []);
      if (ticketsRes.ok) setTickets((await ticketsRes.json()).tickets || []);
      if (contactMsgRes.ok) setContactMessages((await contactMsgRes.json()).messages || []);
      if (revRes.ok) setRevenueData(await revRes.json());
      if (upRes.ok) setUploadedFiles((await upRes.json()).files || []);
      if (dlRes.ok) setDownloadEvents((await dlRes.json()).events || []);
      if (intRes.ok) {
        const d = await intRes.json();
        setIntegrations(d.integrations || []);
        setHealthLogs(d.healthLogs || []);
      }
      if (setRes.ok) {
        const d = await setRes.json();
        if (d.storage) {
          setStorageForm({
            activeProvider: d.storage.activeProvider || 'local_private',
            maxFileSizeMb: Number(d.storage.maxFileSizeMb || 50),
            defaultUserQuotaMb: Number(d.storage.defaultUserQuotaMb || 500),
            allowedExtraExtensions: Array.isArray(d.storage.allowedExtraExtensions)
              ? d.storage.allowedExtraExtensions.join(', ')
              : '',
            downloadCountdownSeconds: Number(d.storage.downloadCountdownSeconds || 10),
          });
        }
        if (d.website && !websiteFormDirtyRef.current) {
          setWebsiteForm((prev) => ({ ...prev, ...d.website }));
          setBannerDraft(d.website.announcementBanner || '');
        }
        if (d.adSettings) setAdSettingsForm(d.adSettings);
        if (d.email) {
          setEmailForm({
            provider: d.email.provider || 'none',
            fromName: d.email.fromName || 'LinkEarn',
            fromEmail: d.email.fromEmail || '',
            welcomeSubject: d.email.templates?.welcomeSubject || '',
            verificationSubject: d.email.templates?.verificationSubject || '',
            passwordResetSubject: d.email.templates?.passwordResetSubject || '',
            withdrawalSubject: d.email.templates?.withdrawalSubject || '',
          });
        }
        if (d.payment) setPaymentForm(d.payment);
        if (d.webhooks) setWebhooks(d.webhooks);
      }
      if (sesRes.ok) setAdminSessions((await sesRes.json()).sessions || []);
      if (hlRes.ok) setHealthInfo(await hlRes.json());
      if (gAdminRes && gAdminRes.ok) {
        const gd = await gAdminRes.json();
        if (Array.isArray(gd.emails) && gd.emails.length > 0) {
          setGoogleAdminEmailsInput(gd.emails.join(', '));
        }
      }
    } catch {
      // Transient fetch failure handled silently
    } finally {
      setRefreshing(false);
    }
  }, [vaultAdmin?.id]);

  useEffect(() => {
    void loadServerAdminData();
  }, [loadServerAdminData]);

  useEffect(() => {
    if (vaultAdmin) {
      setAccountName(vaultAdmin.name);
      setAccountEmail(vaultAdmin.email);
    }
  }, [vaultAdmin]);

  useEffect(() => {
    if (!vaultAdmin) {
      navigate('/login');
    }
  }, [vaultAdmin, navigate]);

  if (!vaultAdmin) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0b0914] text-sm text-slate-500 dark:text-[#8b849b]">
        Redirecting to login...
      </div>
    );
  }

  const handleAdminSignOut = async () => {
    await apiFetch('/api/admin/logout', { method: 'POST', credentials: 'include' });
    await logout().catch(() => {});
    onAdminLoggedOut?.();
    navigate('/login');
  };

  const moderateUpload = async (shortCode: string, action: string) => {
    const res = await apiFetch(`/api/admin/uploads/${shortCode}/moderate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ action }),
    });
    const data = await res.json();
    if (!res.ok) {
      pushToast(data.error || 'Moderation failed.', 'error');
      return;
    }
    pushToast(`Applied "${action}" to /d/${shortCode}.`, 'success');
    await loadServerAdminData();
  };

  const saveStorage = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/admin/settings/storage', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        ...storageForm,
        allowedExtraExtensions: storageForm.allowedExtraExtensions
          .split(',')
          .map((x) => x.trim().toLowerCase())
          .filter(Boolean),
      }),
    });
    if (res.ok) {
      pushToast('Storage settings saved.', 'success');
      await loadServerAdminData();
    } else {
      pushToast('Failed to save storage settings.', 'error');
    }
  };

  const saveWebsiteOrSeo = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/admin/settings/website', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(websiteForm),
    });
    const data = await res.json().catch(() => null);
    if (res.ok) {
      websiteFormDirtyRef.current = false;
      if (data?.website) {
        setWebsiteForm((prev) => ({ ...prev, ...data.website }));
        setBannerDraft(data.website.announcementBanner || '');
      }
      pushToast('Website, branding & SEO settings saved.', 'success');
      await refreshPublicSettings();
    } else {
      pushToast(data?.error || 'Failed to save website settings.', 'error');
    }
  };

  const handleUploadBrandLogo = async (file: File) => {
    setUploadingBrandLogo(true);
    setCopiedPortableLogo(false);
    try {
      const fd = new FormData();
      fd.append('kind', 'logo');
      fd.append('file', file);
      const res = await apiFetch('/api/admin/brand/upload-asset', {
        method: 'POST',
        credentials: 'include',
        body: fd,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.url) {
        pushToast(data?.error || 'Failed to upload brand logo.', 'error');
        return;
      }
      setWebsiteForm((prev) => ({ ...prev, logoUrl: data.url }));
      setPortableLogoUrl(typeof data.portableDataUrl === 'string' ? data.portableDataUrl : '');
      pushToast('Website logo uploaded and applied across the website.', 'success');
      await refreshPublicSettings();
    } catch {
      pushToast('Network error uploading logo image.', 'error');
    } finally {
      setUploadingBrandLogo(false);
    }
  };

  const handleUploadBrandFavicon = async (file: File) => {
    setUploadingBrandFavicon(true);
    setCopiedPortableFavicon(false);
    try {
      const fd = new FormData();
      fd.append('kind', 'favicon');
      fd.append('file', file);
      const res = await apiFetch('/api/admin/brand/upload-asset', {
        method: 'POST',
        credentials: 'include',
        body: fd,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.url) {
        pushToast(data?.error || 'Failed to upload favicon image.', 'error');
        return;
      }
      setWebsiteForm((prev) => ({ ...prev, faviconUrl: data.url }));
      setPortableFaviconUrl(typeof data.portableDataUrl === 'string' ? data.portableDataUrl : '');
      pushToast('Favicon uploaded and applied to browser tabs & search metadata.', 'success');
      await refreshPublicSettings();
    } catch {
      pushToast('Network error uploading favicon image.', 'error');
    } finally {
      setUploadingBrandFavicon(false);
    }
  };

  const saveEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/admin/settings/email', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        provider: emailForm.provider,
        fromName: emailForm.fromName,
        fromEmail: emailForm.fromEmail,
        templates: {
          welcomeSubject: emailForm.welcomeSubject,
          verificationSubject: emailForm.verificationSubject,
          passwordResetSubject: emailForm.passwordResetSubject,
          withdrawalSubject: emailForm.withdrawalSubject,
        },
      }),
    });
    if (res.ok) {
      pushToast('Email settings & templates saved.', 'success');
    }
  };

  const sendTestEmail = async () => {
    const res = await apiFetch('/api/admin/email/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ to: testEmailTo }),
    });
    const data = await res.json();
    pushToast(data.detail || 'Email check completed.', data.ok ? 'success' : 'error');
  };

  const savePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/admin/settings/payment', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(paymentForm),
    });
    if (res.ok) pushToast('Payment settings updated.', 'success');
  };

  const pendingWdBadge = withdrawals.filter((w) =>
    ['pending', 'under_review', 'approved', 'processing'].includes(w.status)
  ).length;
  const openTicketsBadge = tickets.filter((t) => ['open', 'in_progress'].includes(t.status)).length;
  const unreadContactBadge = contactMessages.filter((m) => m.status === 'unread').length;
  const activeEmailIntegration = integrations.find((i) => i.category === 'email' && i.enabled);

  const allNavItems: Array<{
    id: AdminSectionId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'users', label: 'Users / Subscribers', icon: Users },
    { id: 'wallets', label: 'User Wallets', icon: Wallet },
    { id: 'withdrawals', label: 'Withdrawals', icon: IndianRupee, badge: pendingWdBadge },
    { id: 'upi_accounts', label: 'UPI Accounts', icon: QrCode },
    { id: 'bank_accounts', label: 'Bank Accounts', icon: Landmark },
    { id: 'payments', label: 'Payouts (UTR)', icon: CreditCard },
    { id: 'transactions', label: 'Transactions', icon: Receipt },
    { id: 'revenue', label: 'Revenue Analytics', icon: TrendingUp },
    { id: 'earnings_settings', label: 'Earnings & Payouts', icon: IndianRupee },
    { id: 'urls', label: 'Short Links', icon: Link2 },
    { id: 'uploads', label: 'File Uploads', icon: FileUp },
    { id: 'downloads', label: 'Downloads Log', icon: Download },
    { id: 'redirect_management', label: 'Redirect Management', icon: Layers },
    { id: 'referrals', label: 'Referrals', icon: Users },
    { id: 'ads', label: 'Advertisement Manager', icon: Megaphone },
    { id: 'adsense', label: 'Google AdSense', icon: Sparkles },
    { id: 'integrations', label: 'API & Integrations', icon: Plug },
    { id: 'storage', label: 'Storage Settings', icon: Database },
    { id: 'email', label: 'Email Settings', icon: Mail },
    { id: 'payment', label: 'Payment Gateway', icon: CreditCard },
    { id: 'webhooks', label: 'Webhook Manager', icon: Webhook },
    { id: 'website', label: 'Website Settings', icon: Settings },
    { id: 'seo', label: 'SEO Settings', icon: Globe },
    { id: 'notifications', label: 'Announcements', icon: Bell },
    { id: 'contact_messages', label: 'Contact Inbox', icon: Inbox, badge: unreadContactBadge },
    { id: 'support', label: 'Support Tickets', icon: HelpCircle, badge: openTicketsBadge },
    { id: 'security', label: 'Security & 2FA', icon: Lock },
    { id: 'reports', label: 'Export Reports', icon: BarChart3 },
    { id: 'health', label: 'System Health', icon: Activity },
    { id: 'account', label: 'Admin Account & Roles', icon: UserCog },
    { id: 'audit', label: 'Audit Logs', icon: FileText },
  ];

  const navItems = allNavItems.filter((item) => isSectionPermitted(effectiveRole, item.id));
  const activeItem = navItems.find((n) => n.id === section) || navItems[0] || allNavItems[0];

  const renderSidebarList = (onPick?: () => void) => (
    <div className="space-y-0.5">
      {navItems.map((item) => {
        const Icon = item.icon;
        const active = section === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setSection(item.id);
              onPick?.();
            }}
            title={item.label}
            className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              active
                ? 'bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white shadow-sm'
                : 'text-slate-600 dark:text-[#8b849b] hover:bg-slate-100 dark:hover:bg-[#1a1528] hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Icon className="w-3.5 h-3.5 shrink-0" />
              {!sidebarCollapsed && <span className="truncate text-left">{item.label}</span>}
            </span>
            {!sidebarCollapsed && typeof item.badge === 'number' && item.badge > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${
                  active ? 'bg-white/20 text-white' : 'bg-[#8a2be2]/15 text-[#8a2be2] dark:text-[#c099ff]'
                }`}
              >
                {item.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#0b0914] text-slate-900 dark:text-[#f5f7ff]">
      {/* Collapsible Private Super Admin Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col border-r border-slate-200 dark:border-[#2a2342] bg-white dark:bg-[#120e1f] shrink-0 sticky top-0 h-screen transition-all ${
          sidebarCollapsed ? 'w-16' : 'w-64'
        }`}
      >
        <div className="h-16 px-3.5 border-b border-slate-200 dark:border-[#2a2342] flex items-center justify-between gap-2">
          {!sidebarCollapsed && (
            <AppLink
              href="/admin/dashboard"
              className="font-display text-sm font-bold tracking-[0.02em] flex items-center gap-1.5 flex-1 min-w-0 overflow-hidden"
              style={{ fontKerning: 'none' }}
            >
              <BrandLogo
                logoUrl={websiteForm.logoUrl || settings.logoUrl}
                siteName={websiteForm.siteName || 'LinkEarn'}
                heightClass={
                  isBuiltinBrandLockup(
                    websiteForm.logoUrl || settings.logoUrl,
                    websiteForm.siteName || 'LinkEarn'
                  )
                    ? 'h-8'
                    : 'h-6 sm:h-7'
                }
                maxWidthClass={
                  isBuiltinBrandLockup(
                    websiteForm.logoUrl || settings.logoUrl,
                    websiteForm.siteName || 'LinkEarn'
                  )
                    ? 'max-w-[155px]'
                    : 'max-w-[84px]'
                }
                variant="admin"
              />
              {!isBuiltinBrandLockup(
                websiteForm.logoUrl || settings.logoUrl,
                websiteForm.siteName || 'LinkEarn'
              ) && (
                <span className="truncate">{websiteForm.siteName || 'LinkEarn'}</span>
              )}
              <span className="px-1.5 py-0.5 rounded bg-[#8a2be2]/15 text-[#7c3aed] dark:text-[#c084fc] text-[10px] font-mono uppercase tracking-wider shrink-0">
                Admin
              </span>
            </AppLink>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? 'Expand admin sidebar' : 'Collapse admin sidebar'}
            className={`p-1.5 rounded-lg border border-slate-200 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#1a1528] shrink-0 ${
              sidebarCollapsed ? 'mx-auto' : ''
            }`}
          >
            {sidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        <nav aria-label="Super Admin navigation" className="flex-1 overflow-y-auto p-2.5">
          {renderSidebarList()}
        </nav>

        <div className="p-3 border-t border-slate-200 dark:border-[#2a2342] flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggleDarkMode}
            className="flex-1 h-9 rounded-lg border border-slate-200 dark:border-[#2a2342] flex items-center justify-center"
            title="Toggle Dark/Light Theme"
          >
            {darkMode ? <Sun className="w-4 h-4 text-[#E7A23B]" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => void handleAdminSignOut()}
            className="flex-1 h-9 rounded-lg border border-slate-200 dark:border-[#2a2342] text-[#E05252] flex items-center justify-center"
            title="Sign Out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 bg-white dark:bg-[#120e1f] h-full p-4 overflow-y-auto border-r border-slate-200 dark:border-[#2a2342]">
            <div className="flex items-center justify-between mb-4">
              <span
                className="font-display font-bold tracking-[0.02em] flex items-center gap-2 min-w-0"
                style={{ fontKerning: 'none' }}
              >
                <BrandLogo
                  logoUrl={websiteForm.logoUrl || settings.logoUrl}
                  siteName={websiteForm.siteName || 'LinkEarn'}
                  heightClass="h-7"
                  variant="admin"
                />
                {!isBuiltinBrandLockup(
                  websiteForm.logoUrl || settings.logoUrl,
                  websiteForm.siteName || 'LinkEarn'
                ) && (
                  <span className="truncate">{websiteForm.siteName || 'LinkEarn'}</span>
                )}
                <span className="px-1.5 py-0.5 rounded bg-[#8a2be2]/15 text-[#7c3aed] dark:text-[#c084fc] text-[10px] font-mono uppercase tracking-wider shrink-0">
                  Admin
                </span>
              </span>
              <button type="button" onClick={() => setMobileMenuOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            {renderSidebarList(() => setMobileMenuOpen(false))}
          </div>
          <div className="flex-1 bg-slate-950/60" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 border-b border-slate-200 dark:border-[#2a2342] bg-white dark:bg-[#120e1f] px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open admin navigation drawer"
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-[#2a2342]"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-base sm:text-lg font-bold truncate">
                {activeItem.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 text-xs">
            <span className="hidden md:inline font-mono text-slate-500 dark:text-[#8b849b]">
              @{vaultAdmin.username} · {ADMIN_ROLE_LABELS[vaultAdmin.role]}
            </span>
            <button
              type="button"
              onClick={() => void loadServerAdminData()}
              disabled={refreshing}
              className="p-1.5 rounded-lg border border-slate-200 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#1a1528]"
              title="Refresh Admin Data"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
            <AppLink
              href="/"
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#1a1528] font-medium whitespace-nowrap"
            >
              Public Site
            </AppLink>
            <button
              type="button"
              onClick={() => void handleAdminSignOut()}
              className="px-3 py-1.5 rounded-lg bg-[#E05252]/10 text-[#E05252] font-semibold whitespace-nowrap"
            >
              Sign Out
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-6">
          <PageTransition routeKey={section}>
            {section === 'overview' && (
              <AdminOverviewSection
                metrics={dashboardOverview}
                recentWithdrawals={recentWithdrawals}
                recentUsers={recentUsers}
                recentAuditLogs={serverOverview?.recentAuditLogs || []}
                recentLoginAttempts={serverOverview?.recentLoginAttempts || []}
                schemaVersion={serverOverview?.migrations?.schemaVersion ?? 5}
                onNavigateSection={(id) => setSection(id as AdminSectionId)}
              />
            )}

            {(section === 'users' || section === 'wallets') && (
              <AdminUsersWalletsSection
                mode={section}
                users={users}
                wallets={wallets}
                canWriteUsers={hasAdminPermission(effectiveRole, 'users:write')}
                canWriteWallets={hasAdminPermission(effectiveRole, 'wallets:write')}
                onReload={loadServerAdminData}
              />
            )}

            {(section === 'upi_accounts' || section === 'bank_accounts') && (
              <AdminBankingUpiSection
                mode={section}
                upiAccounts={upiAccounts}
                bankAccounts={bankAccounts}
                canWriteUpi={hasAdminPermission(effectiveRole, 'upi_accounts:write')}
                canWriteBank={hasAdminPermission(effectiveRole, 'bank_accounts:write')}
                onReload={loadServerAdminData}
              />
            )}

            {(section === 'withdrawals' ||
              section === 'payments' ||
              section === 'transactions' ||
              section === 'revenue') && (
              <AdminWithdrawalsPaymentsSection
                mode={section}
                withdrawals={withdrawals}
                payouts={payouts}
                transactions={transactions}
                revenueData={revenueData}
                canWriteWithdrawals={hasAdminPermission(effectiveRole, 'withdrawals:write')}
                onReload={loadServerAdminData}
              />
            )}

            {section === 'earnings_settings' && (
              <AdminEarningsRatesSection
                websiteSettings={websiteForm}
                adSettings={adSettingsForm}
                canWrite={hasAdminPermission(effectiveRole, 'finance:write')}
                onReload={loadServerAdminData}
              />
            )}

            {(section === 'urls' || section === 'referrals' || section === 'support') && (
              <AdminLinksFilesSupportSection
                mode={section}
                links={links}
                users={users}
                tickets={tickets}
                canWriteLinks={hasAdminPermission(effectiveRole, 'links:write')}
                canWriteSupport={hasAdminPermission(effectiveRole, 'support:write')}
                onReload={loadServerAdminData}
              />
            )}

            {section === 'redirect_management' && (
              <AdminRedirectManagementSection
                links={links}
                uploadedFiles={uploadedFiles}
                canWriteRedirect={hasAdminPermission(effectiveRole, 'redirect:write')}
                canWriteLinks={hasAdminPermission(effectiveRole, 'links:write')}
                canWriteUploads={hasAdminPermission(effectiveRole, 'uploads:write')}
                onReloadAll={loadServerAdminData}
                onModerateUpload={moderateUpload}
              />
            )}

            {section === 'uploads' && (
              <div className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-display text-base font-bold">
                    Hosted File Uploads ({uploadedFiles.length})
                  </h2>
                  <input
                    type="search"
                    value={uploadSearch}
                    onChange={(e) => setUploadSearch(e.target.value)}
                    placeholder="Search filename, /d/ code, or owner..."
                    className="h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-xs w-72"
                  />
                </div>

                {uploadedFiles.length === 0 ? (
                  <p className="text-xs text-slate-500 py-8 text-center">No uploaded files recorded yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-[#2a2342] text-slate-500">
                          <th className="py-2">File &amp; Code</th>
                          <th className="py-2">Owner</th>
                          <th className="py-2">Size</th>
                          <th className="py-2">Scan</th>
                          <th className="py-2">Status</th>
                          <th className="py-2 text-right">Moderation</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-[#2a2342]">
                        {uploadedFiles
                          .filter(
                            (f) =>
                              f.sanitizedName.toLowerCase().includes(uploadSearch.toLowerCase()) ||
                              f.shortCode.toLowerCase().includes(uploadSearch.toLowerCase()) ||
                              (f.ownerEmail || '').toLowerCase().includes(uploadSearch.toLowerCase())
                          )
                          .map((f) => (
                            <tr key={f.shortCode}>
                              <td className="py-2.5">
                                <p className="font-semibold">{f.sanitizedName}</p>
                                <p className="font-mono text-[#3977FF]">
                                  /d/{f.shortCode} · {f.storageProvider}
                                </p>
                              </td>
                              <td className="py-2.5 text-slate-500">{f.ownerEmail || f.ownerId.slice(0, 10)}</td>
                              <td className="py-2.5 font-mono">{formatBytes(f.sizeBytes)}</td>
                              <td className="py-2.5">{f.scanStatus}</td>
                              <td className="py-2.5 capitalize">{f.status}</td>
                              <td className="py-2.5 text-right space-x-1.5">
                                {hasAdminPermission(effectiveRole, 'uploads:write') && (
                                  <>
                                    {f.scanStatus === 'quarantined' ? (
                                      <button
                                        type="button"
                                        onClick={() => void moderateUpload(f.shortCode, 'approve_safe')}
                                        className="px-2 py-1 rounded bg-[#16A36A] text-white"
                                      >
                                        Approve Safe
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => void moderateUpload(f.shortCode, 'quarantine')}
                                        className="px-2 py-1 rounded bg-[#E7A23B] text-white"
                                      >
                                        Quarantine
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void moderateUpload(
                                          f.shortCode,
                                          f.status === 'disabled' ? 'enable' : 'disable'
                                        )
                                      }
                                      className="px-2 py-1 rounded border border-slate-300 dark:border-[#2a2342]"
                                    >
                                      {f.status === 'disabled' ? 'Enable' : 'Disable'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void moderateUpload(f.shortCode, 'delete')}
                                      className="px-2 py-1 rounded bg-[#E05252] text-white"
                                    >
                                      Delete
                                    </button>
                                  </>
                                )}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {section === 'downloads' && (
              <div className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-4">
                <h2 className="font-display text-base font-bold">
                  Download Verification &amp; Anti-Bot Event Logs ({downloadEvents.length})
                </h2>
                {downloadEvents.length === 0 ? (
                  <p className="text-xs text-slate-500 py-8 text-center">No download events recorded yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-[#2a2342] text-slate-500">
                          <th className="py-2">Event</th>
                          <th className="py-2">Code</th>
                          <th className="py-2">Status</th>
                          <th className="py-2">Device</th>
                          <th className="py-2">Reason</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-[#2a2342]">
                        {downloadEvents.map((ev) => (
                          <tr key={ev.eventId}>
                            <td className="py-2 font-mono">{ev.eventId}</td>
                            <td className="py-2 font-mono text-[#3977FF]">/d/{ev.shortCode}</td>
                            <td className="py-2 font-semibold">{ev.status}</td>
                            <td className="py-2">{ev.device}</td>
                            <td className="py-2 text-slate-500">{ev.reason}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {section === 'adsense' && (
              <AdminAdSenseManager
                canWrite={
                  hasAdminPermission(effectiveRole, 'ads:write') ||
                  hasAdminPermission(effectiveRole, 'redirect:write')
                }
              />
            )}

            {section === 'ads' && (
              <div className="space-y-6">
                <div className="rounded-xl border border-[#8a2be2]/30 bg-[#8a2be2]/5 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">
                      Google AdSense · {websiteForm.siteDomain || settings.siteDomain || 'linkearn.qd.je'}
                    </p>
                    <p className="text-slate-600 dark:text-[#8b849b]">
                      Configure Publisher ID (ca-pub-...) and Slot IDs for shortened links (/go/:code), Redirect Steps 1–8, and Final Download Pages. Main homepage and general pages stay ad-free.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSection('adsense')}
                    className="px-3.5 py-2 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white font-semibold shrink-0"
                  >
                    Open Google AdSense Manager →
                  </button>
                </div>

                <AdminSiteAdsManager
                  canWrite={
                    hasAdminPermission(effectiveRole, 'ads:write') ||
                    hasAdminPermission(effectiveRole, 'redirect:write')
                  }
                />

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const res = await apiFetch('/api/admin/settings/ads', {
                      method: 'PUT',
                      headers: { 'Content-Type': 'application/json' },
                      credentials: 'include',
                      body: JSON.stringify(adSettingsForm),
                    });
                    const d = await res.json();
                    if (!res.ok) {
                      pushToast(d.error || 'Failed to save CPM & placement settings.', 'error');
                      return;
                    }
                    pushToast('Global & country-wise CPM, ad placements, and fraud policy saved.', 'success');
                    await Promise.all([refreshPublicSettings(), loadServerAdminData()]);
                  }}
                  className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-4 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-base font-bold">
                        Global CPM Rates, Placements &amp; Callback Fraud Controls
                      </h2>
                      <p className="text-slate-500">
                        Configure INR CPM rates per 1,000 verified visits (paise), active formats &amp; replay protection.
                      </p>
                    </div>
                    <a href="/ads.txt" target="_blank" rel="noreferrer" className="text-[#3977FF] font-mono hover:underline">
                      View /ads.txt
                    </a>
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
                    <div>
                      <label className="block font-medium mb-1">Global CPM (paise / 1k)</label>
                      <input
                        type="number"
                        min={1000}
                        step={500}
                        value={adSettingsForm.globalCpmPaise}
                        onChange={(e) =>
                          setAdSettingsForm({ ...adSettingsForm, globalCpmPaise: Number(e.target.value) })
                        }
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
                      />
                      <span className="text-[11px] text-slate-500">{formatINR(adSettingsForm.globalCpmPaise)}</span>
                    </div>
                    {(['IN', 'US', 'GB', 'BD', 'GLOBAL'] as const).map((cc) => (
                      <div key={cc}>
                        <label className="block font-medium mb-1">{cc} Rate (paise)</label>
                        <input
                          type="number"
                          min={1000}
                          step={500}
                          value={adSettingsForm.countryRatesPaise[cc] ?? 20000}
                          onChange={(e) =>
                            setAdSettingsForm({
                              ...adSettingsForm,
                              countryRatesPaise: {
                                ...adSettingsForm.countryRatesPaise,
                                [cc]: Number(e.target.value),
                              },
                            })
                          }
                          className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
                        />
                        <span className="text-[11px] text-slate-500">
                          {formatINR(adSettingsForm.countryRatesPaise[cc] ?? 20000)}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-1">
                    <div>
                      <label className="block font-medium mb-1">Ad Units per Visit</label>
                      <input
                        type="number"
                        min={1}
                        max={6}
                        value={adSettingsForm.adFrequencyPerVisit}
                        onChange={(e) =>
                          setAdSettingsForm({ ...adSettingsForm, adFrequencyPerVisit: Number(e.target.value) })
                        }
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-medium mb-1">Max Daily Clicks / IP</label>
                      <input
                        type="number"
                        min={1}
                        max={50}
                        value={adSettingsForm.maxDailyClicksPerIp}
                        onChange={(e) =>
                          setAdSettingsForm({ ...adSettingsForm, maxDailyClicksPerIp: Number(e.target.value) })
                        }
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-medium mb-1">Replay Window (min)</label>
                      <input
                        type="number"
                        min={1}
                        max={120}
                        value={adSettingsForm.replayWindowMinutes}
                        onChange={(e) =>
                          setAdSettingsForm({ ...adSettingsForm, replayWindowMinutes: Number(e.target.value) })
                        }
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
                      />
                    </div>
                    <div className="flex items-end pb-1">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={adSettingsForm.strictHmacCallbacks}
                          onChange={(e) =>
                            setAdSettingsForm({ ...adSettingsForm, strictHmacCallbacks: e.target.checked })
                          }
                        />
                        <span>Strict HMAC S2S Callbacks</span>
                      </label>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-4 pt-1">
                    {[
                      { key: 'showDesktopAds', label: 'Desktop Placements' },
                      { key: 'showMobileAds', label: 'Mobile Placements' },
                      { key: 'showBannerAds', label: 'Banner Format' },
                      { key: 'showNativeAds', label: 'Native Format' },
                      { key: 'showInterstitialAds', label: 'Interstitial Format' },
                      { key: 'showApprovedRewardedAds', label: 'Approved Rewarded S2S' },
                      { key: 'blockProxyTraffic', label: 'Block Proxy/Bot Traffic' },
                    ].map((item) => (
                      <label key={item.key} className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(adSettingsForm[item.key as keyof AdPlatformSettings])}
                          onChange={(e) =>
                            setAdSettingsForm({
                              ...adSettingsForm,
                              [item.key]: e.target.checked,
                            })
                          }
                        />
                        <span>{item.label}</span>
                      </label>
                    ))}
                  </div>

                  {hasAdminPermission(effectiveRole, 'ads:write') && (
                    <button type="submit" className="px-4 py-2 rounded-lg bg-[#3977FF] text-white font-semibold">
                      Save CPM &amp; Placement Rules
                    </button>
                  )}
                </form>

                <div className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display text-sm font-bold">
                        Connected Ad Providers &amp; S2S Webhook Secrets
                      </h3>
                      <p className="text-slate-500">
                        Manage AdSense, Adsterra, Monetag, and Custom Ad Partners inside API &amp; Integrations.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSection('integrations')}
                      className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white font-semibold"
                    >
                      Configure Ad API Keys
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {integrations
                      .filter((i) => i.category === 'ad_providers')
                      .map((adInt) => (
                        <div
                          key={adInt.id}
                          className="p-3 rounded-lg border border-slate-200 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                        >
                          <p className="font-semibold">{adInt.name}</p>
                          <p className="text-slate-500 font-mono">
                            {adInt.providerId} · {adInt.enabled ? 'Enabled' : 'Disabled'}
                          </p>
                        </div>
                      ))}
                  </div>

                  {hasAdminPermission(effectiveRole, 'ads:write') && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const res = await apiFetch(
                          `/api/admin/ad-networks/${encodeURIComponent(customNetId)}/secret`,
                          {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            credentials: 'include',
                            body: JSON.stringify({ webhookSecret: customNetSecret.trim() }),
                          }
                        );
                        const d = await res.json();
                        if (!res.ok) {
                          pushToast(d.error || 'Failed to update network webhook secret.', 'error');
                          return;
                        }
                        setCustomNetSecret('');
                        pushToast(`Updated runtime S2S secret for ${customNetId}.`, 'success');
                      }}
                      className="flex flex-wrap gap-2 pt-2 border-t border-slate-200 dark:border-[#2a2342]"
                    >
                      <input
                        type="text"
                        required
                        value={customNetId}
                        onChange={(e) => setCustomNetId(e.target.value)}
                        placeholder="Network ID (e.g. adsterra)"
                        className="h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
                      />
                      <input
                        type="password"
                        required
                        minLength={16}
                        value={customNetSecret}
                        onChange={(e) => setCustomNetSecret(e.target.value)}
                        placeholder="S2S HMAC Webhook Secret (16+ chars)"
                        className="flex-1 min-w-[200px] h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                      />
                      <button type="submit" className="px-4 h-9 rounded-lg bg-[#3977FF] text-white font-semibold">
                        Update Partner Secret
                      </button>
                    </form>
                  )}
                </div>
              </div>
            )}

            {section === 'integrations' && (
              <AdminIntegrationsSection
                integrations={integrations}
                healthLogs={healthLogs}
                canWrite={hasAdminPermission(effectiveRole, 'integrations:write')}
                authHeaders={emptyHeaders}
                onReload={loadServerAdminData}
              />
            )}

            {section === 'storage' && (
              <form
                onSubmit={saveStorage}
                className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 space-y-4"
              >
                <h2 className="font-display text-base font-bold">Upload &amp; Short-Link Storage Settings</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="block font-medium mb-1">Active Storage Provider</label>
                    <select
                      value={storageForm.activeProvider}
                      onChange={(e) => setStorageForm({ ...storageForm, activeProvider: e.target.value })}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                    >
                      <option value="local_private">Local Private Vault (Built-in)</option>
                      <option value="r2">Cloudflare R2 (Requires R2 Integration)</option>
                      <option value="s3">Amazon S3 (Requires S3 Integration)</option>
                      <option value="b2">Backblaze B2 (Requires B2 Integration)</option>
                      <option value="supabase">Supabase Storage (Requires Supabase Integration)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Download Countdown (seconds)</label>
                    <input
                      type="number"
                      min={5}
                      max={60}
                      value={storageForm.downloadCountdownSeconds}
                      onChange={(e) =>
                        setStorageForm({ ...storageForm, downloadCountdownSeconds: Number(e.target.value) })
                      }
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Max File Size (MB)</label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={storageForm.maxFileSizeMb}
                      onChange={(e) => setStorageForm({ ...storageForm, maxFileSizeMb: Number(e.target.value) })}
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">User Storage Quota (MB)</label>
                    <input
                      type="number"
                      min={50}
                      max={50000}
                      value={storageForm.defaultUserQuotaMb}
                      onChange={(e) =>
                        setStorageForm({ ...storageForm, defaultUserQuotaMb: Number(e.target.value) })
                      }
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block font-medium mb-1">Extra Allowed Extensions (comma-separated)</label>
                    <input
                      type="text"
                      value={storageForm.allowedExtraExtensions}
                      onChange={(e) =>
                        setStorageForm({ ...storageForm, allowedExtraExtensions: e.target.value })
                      }
                      placeholder="epub, srt, csv"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <button type="submit" className="le-btn-shine px-5 py-2 rounded-lg bg-[#3977FF] text-white text-xs font-semibold">
                    Save Storage Configuration
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await apiFetch('/api/admin/vault/export', { credentials: 'include' });
                      if (!res.ok) {
                        pushToast('Failed to export backup.', 'error');
                        return;
                      }
                      const text = await res.text();
                      const blob = new Blob([text], { type: 'application/json' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `linkearn-vault-backup-${new Date().toISOString().slice(0, 10)}.json`;
                      a.click();
                      URL.revokeObjectURL(url);
                      pushToast('Vault backup downloaded.', 'success');
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-[#2a2342] text-xs font-semibold hover:bg-slate-50 dark:hover:bg-[#120e1f]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export Vault Backup (JSON)</span>
                  </button>
                </div>
              </form>
            )}

            {section === 'email' && (
              <div className="space-y-6">
                <div className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {activeEmailIntegration
                        ? `Active Delivery Provider: ${activeEmailIntegration.name} (${activeEmailIntegration.providerId.toUpperCase()})`
                        : 'No Email Transport Integration Enabled'}
                    </p>
                    <p className="text-slate-500 dark:text-[#8b849b] mt-0.5">
                      {activeEmailIntegration
                        ? 'Credentials and transport settings sync automatically between Email Settings and API & Integrations.'
                        : 'Configure SMTP, Resend, SendGrid, or Mailgun credentials in API & Integrations so password resets, test emails, and Contact Inbox replies send automatically.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSection('integrations')}
                    className="px-3.5 py-2 rounded-lg border border-[#8a2be2]/40 bg-[#8a2be2]/10 text-[#7c3aed] dark:text-[#d8b4fe] font-semibold"
                  >
                    Configure in API &amp; Integrations
                  </button>
                </div>

                <form
                  onSubmit={saveEmail}
                  className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 space-y-4 text-xs"
                >
                  <h2 className="font-display text-base font-bold">Email Provider &amp; Template Settings</h2>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="block font-medium mb-1">Active Provider</label>
                      <select
                        value={emailForm.provider}
                        onChange={(e) => setEmailForm({ ...emailForm, provider: e.target.value })}
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                      >
                        <option value="none">Unconfigured</option>
                        <option value="smtp">Custom SMTP</option>
                        <option value="resend">Resend</option>
                        <option value="sendgrid">SendGrid</option>
                        <option value="mailgun">Mailgun</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium mb-1">Sender Name</label>
                      <input
                        type="text"
                        value={emailForm.fromName}
                        onChange={(e) => setEmailForm({ ...emailForm, fromName: e.target.value })}
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                      />
                    </div>
                    <div>
                      <label className="block font-medium mb-1">From Email</label>
                      <input
                        type="email"
                        value={emailForm.fromEmail}
                        onChange={(e) => setEmailForm({ ...emailForm, fromEmail: e.target.value })}
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                      />
                    </div>
                    <div>
                      <label className="block font-medium mb-1">Welcome Subject Template</label>
                      <input
                        type="text"
                        value={emailForm.welcomeSubject}
                        onChange={(e) => setEmailForm({ ...emailForm, welcomeSubject: e.target.value })}
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                      />
                    </div>
                    <div>
                      <label className="block font-medium mb-1">Verification Email Subject</label>
                      <input
                        type="text"
                        value={emailForm.verificationSubject}
                        onChange={(e) => setEmailForm({ ...emailForm, verificationSubject: e.target.value })}
                        placeholder="Verify your LinkEarn email address"
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                      />
                    </div>
                    <div>
                      <label className="block font-medium mb-1">Password Reset Subject</label>
                      <input
                        type="text"
                        value={emailForm.passwordResetSubject}
                        onChange={(e) => setEmailForm({ ...emailForm, passwordResetSubject: e.target.value })}
                        placeholder="Reset your LinkEarn password"
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                      />
                    </div>
                    <div>
                      <label className="block font-medium mb-1">Withdrawal Status Subject</label>
                      <input
                        type="text"
                        value={emailForm.withdrawalSubject}
                        onChange={(e) => setEmailForm({ ...emailForm, withdrawalSubject: e.target.value })}
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                      />
                    </div>
                  </div>
                  <button type="submit" className="le-btn-shine px-5 py-2 rounded-lg bg-[#3977FF] text-white font-semibold">
                    Save Email Settings
                  </button>
                </form>

                <div className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 space-y-3 text-xs">
                  <h3 className="font-display text-sm font-bold">Send Real Verification Test Email</h3>
                  <div className="flex gap-2">
                    <input
                      type="email"
                      value={testEmailTo}
                      onChange={(e) => setTestEmailTo(e.target.value)}
                      placeholder="recipient@example.com"
                      className="flex-1 h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                    />
                    <button
                      type="button"
                      onClick={() => void sendTestEmail()}
                      className="px-4 h-9 rounded-lg bg-[#16A36A] text-white font-semibold"
                    >
                      Send Test Email
                    </button>
                  </div>
                </div>
              </div>
            )}

            {section === 'payment' && (
              <form
                onSubmit={savePayment}
                className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 space-y-4 text-xs"
              >
                <h2 className="font-display text-base font-bold">UPI &amp; Payment Gateway Settings</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-medium mb-1">Payout Provider</label>
                    <select
                      value={paymentForm.provider}
                      onChange={(e) => setPaymentForm({ ...paymentForm, provider: e.target.value })}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                    >
                      <option value="manual_upi">Manual UPI + Bank UTR Reconciliation</option>
                      <option value="razorpay">Razorpay / RazorpayX</option>
                      <option value="cashfree">Cashfree Payouts</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Gateway Mode</label>
                    <select
                      value={paymentForm.mode}
                      onChange={(e) => setPaymentForm({ ...paymentForm, mode: e.target.value })}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                    >
                      <option value="test">Test / Sandbox</option>
                      <option value="live">Live / Production</option>
                    </select>
                  </div>
                </div>
                <button type="submit" className="le-btn-shine px-5 py-2 rounded-lg bg-[#3977FF] text-white font-semibold">
                  Save Payment Settings
                </button>
              </form>
            )}

            {section === 'webhooks' && (
              <div className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-display text-base font-bold">Webhook Event &amp; Replay History ({webhooks.length})</h2>
                  {hasAdminPermission(effectiveRole, 'integrations:write') && (
                    <button
                      type="button"
                      disabled={testingWebhook}
                      onClick={async () => {
                        setTestingWebhook(true);
                        try {
                          const res = await apiFetch('/api/admin/webhooks/test', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            credentials: 'include',
                            body: JSON.stringify({}),
                          });
                          const data = await res.json();
                          pushToast(data.detail || 'Webhook test completed.', data.ok ? 'success' : 'error');
                          await loadServerAdminData();
                        } finally {
                          setTestingWebhook(false);
                        }
                      }}
                      className="px-4 py-1.5 rounded-lg bg-[#3977FF] text-white text-xs font-semibold disabled:opacity-50"
                    >
                      {testingWebhook ? 'Dispatching...' : 'Send Signed Outbound Webhook Test'}
                    </button>
                  )}
                </div>
                {webhooks.length === 0 ? (
                  <p className="text-xs text-slate-500 py-6 text-center">No webhook callbacks received yet.</p>
                ) : (
                  <div className="space-y-2 text-xs">
                    {webhooks.map((w) => (
                      <div key={w.eventId} className="p-3 rounded-lg bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342] flex justify-between">
                        <div>
                          <p className="font-mono font-semibold">{w.provider} · {w.eventType} · Replay {w.replayId}</p>
                          <p className="text-slate-500">{w.payloadSummary} {w.lastError ? `— ${w.lastError}` : ''}</p>
                        </div>
                        <span className={w.status === 'verified' ? 'text-[#16A36A] font-semibold' : 'text-[#E05252] font-semibold'}>
                          {w.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {section === 'website' && (
              <form
                onSubmit={saveWebsiteOrSeo}
                className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 space-y-4 text-xs"
              >
                <h2 className="font-display text-base font-bold">
                  Website Brand Logo, Withdrawal Limits, Click Rates &amp; Commission Settings
                </h2>
                <div className="p-4 rounded-xl border border-slate-200 dark:border-[#2a2342] bg-slate-50/80 dark:bg-[#120e1f] space-y-4">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div>
                      <p className="font-semibold text-sm text-slate-900 dark:text-[#f5f7ff]">
                        Website Logo
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-[#8b849b] mt-0.5">
                        Upload a transparent PNG, SVG, or WebP logo (or paste a logo URL). Applied globally to navbar, login screens, dashboard, /r/* steps, and browser favicon.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 shrink-0">
                      <div className="rounded-lg border border-slate-200 bg-white px-4 py-3 flex flex-col items-center justify-center gap-1.5 min-w-[190px] sm:min-w-[205px]">
                        <BrandLogo
                          logoUrl={websiteForm.logoUrl}
                          siteName={websiteForm.siteName || 'LinkEarn'}
                          heightClass="h-9 sm:h-10"
                          forceLight
                        />
                        <span className="text-[10px] font-medium text-slate-400 uppercase tracking-wider">
                          Light Mode Preview
                        </span>
                      </div>
                      <div className="rounded-lg border border-[#2a2342] bg-[#0b0914] px-4 py-3 flex flex-col items-center justify-center gap-1.5 min-w-[190px] sm:min-w-[205px]">
                        <BrandLogo
                          logoUrl={websiteForm.logoUrl}
                          siteName={websiteForm.siteName || 'LinkEarn'}
                          heightClass="h-9 sm:h-10"
                          forceDark
                        />
                        <span className="text-[10px] font-medium text-[#8b849b] uppercase tracking-wider">
                          Dark Mode Preview
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label htmlFor="admin-website-logo-url" className="block font-medium">
                      Website Logo URL (https://, http://, /path, or safe data:image/...)
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        id="admin-website-logo-url"
                        type="text"
                        value={websiteForm.logoUrl}
                        onChange={(e) => updateWebsiteField('logoUrl', e.target.value)}
                        placeholder={DEFAULT_BRAND_LOGO_URL}
                        className="flex-1 min-w-[220px] h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-white dark:bg-[#1a1528] font-mono text-[11px]"
                      />
                      <label className="h-9 px-3 rounded-lg border border-[#8a2be2]/40 bg-[#8a2be2]/10 text-[#7c3aed] dark:text-[#d8b4fe] hover:bg-[#8a2be2]/20 inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                        <ImagePlus className="w-3.5 h-3.5" />
                        <span>{uploadingBrandLogo ? 'Uploading...' : 'Upload Logo (PNG/SVG/WebP)'}</span>
                        <input
                          type="file"
                          accept=".png,.svg,.webp,.jpg,.jpeg,.gif,image/png,image/svg+xml,image/webp,image/jpeg,image/gif"
                          className="sr-only"
                          disabled={uploadingBrandLogo}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) void handleUploadBrandLogo(file);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setPortableLogoUrl('');
                          updateWebsiteField('logoUrl', DEFAULT_BRAND_LOGO_URL);
                        }}
                        className="h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#1a1528] font-semibold"
                      >
                        Use Default HD Logo
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPortableLogoUrl('');
                          updateWebsiteField('logoUrl', '');
                        }}
                        className="h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#1a1528] text-slate-600 dark:text-slate-300"
                      >
                        Clear
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-500 dark:text-[#8b849b]">
                      <span>
                        Saved inside server vault storage across restarts. Blank falls back cleanly to the default transparent HD LinkEarn logo.
                      </span>
                      {(portableLogoUrl || websiteForm.logoUrl.startsWith('data:image/')) && (
                        <button
                          type="button"
                          onClick={async () => {
                            const valueToCopy = portableLogoUrl || websiteForm.logoUrl;
                            try {
                              await navigator.clipboard.writeText(valueToCopy);
                              setCopiedPortableLogo(true);
                              pushToast('Portable logo copied. Set WEBSITE_LOGO_URL in Render env for ephemeral redeploys.', 'success');
                            } catch {
                              pushToast('Could not copy to clipboard.', 'error');
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-300 dark:border-[#2a2342] bg-white dark:bg-[#1a1528] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#221c35] font-medium"
                        >
                          {copiedPortableLogo ? (
                            <Check className="w-3 h-3 text-emerald-500" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{copiedPortableLogo ? 'Copied WEBSITE_LOGO_URL' : 'Copy WEBSITE_LOGO_URL for Render'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Browser Tab Favicon & Google Search Result Icon */}
                <div className="p-4 rounded-xl border border-slate-200 dark:border-[#2a2342] bg-slate-50/80 dark:bg-[#120e1f] space-y-4">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div>
                      <p className="font-semibold text-sm text-slate-900 dark:text-[#f5f7ff]">
                        Favicon &amp; Search Result Icon
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-[#8b849b] mt-0.5">
                        Square icon (recommended 512×512 PNG, SVG, WebP, or ICO) shown in browser tabs, /favicon.ico, Apple touch icons, and Google Search results.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 shrink-0">
                      {/* Browser Tab Preview */}
                      <div className="rounded-lg border border-slate-200 dark:border-[#2a2342] bg-white dark:bg-[#1a1528] px-3 py-2.5 flex flex-col justify-between gap-2 min-w-[205px]">
                        <div className="flex items-center gap-2 rounded-t-md bg-slate-100 dark:bg-[#0b0914] border border-slate-200/80 dark:border-[#2a2342] px-2.5 py-1.5">
                          <img
                            src={resolveEffectiveFaviconUrl(websiteForm.logoUrl, websiteForm.faviconUrl)}
                            alt={`${websiteForm.siteName || 'LinkEarn'} tab icon`}
                            className="w-4 h-4 rounded-sm object-contain shrink-0"
                            referrerPolicy="no-referrer"
                          />
                          <span className="text-[11px] font-medium text-slate-800 dark:text-slate-100 truncate">
                            {websiteForm.siteName || 'LinkEarn'}
                          </span>
                          <X className="w-3 h-3 text-slate-400 ml-auto shrink-0" />
                        </div>
                        <span className="text-[10px] font-medium text-slate-400 uppercase tracking-wider text-center">
                          Browser Tab Preview
                        </span>
                      </div>
                      {/* Search Result Preview */}
                      <div className="rounded-lg border border-slate-200 dark:border-[#2a2342] bg-white dark:bg-[#1a1528] px-3 py-2.5 flex flex-col justify-between gap-2 min-w-[225px]">
                        <div className="flex items-center gap-2.5">
                          <span className="w-7 h-7 rounded-full border border-slate-200 dark:border-[#2a2342] bg-slate-50 dark:bg-[#0b0914] flex items-center justify-center p-1 shrink-0 overflow-hidden">
                            <img
                              src={resolveEffectiveFaviconUrl(websiteForm.logoUrl, websiteForm.faviconUrl)}
                              alt={`${websiteForm.siteName || 'LinkEarn'} search icon`}
                              className="w-full h-full object-contain"
                              referrerPolicy="no-referrer"
                            />
                          </span>
                          <div className="min-w-0">
                            <p className="text-[11px] font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {websiteForm.siteName || 'LinkEarn'}
                            </p>
                            <p className="text-[10px] text-[#3977FF] truncate">
                              {websiteForm.seoTitle || 'URL Shortener & Publisher Rewards'}
                            </p>
                          </div>
                        </div>
                        <span className="text-[10px] font-medium text-slate-400 uppercase tracking-wider text-center">
                          Search Result Icon
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label htmlFor="admin-website-favicon-url" className="block font-medium">
                      Favicon URL (https://, http://, /path, or safe data:image/...)
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        id="admin-website-favicon-url"
                        type="text"
                        value={websiteForm.faviconUrl}
                        onChange={(e) => updateWebsiteField('faviconUrl', e.target.value)}
                        placeholder={DEFAULT_BRAND_ICON_URL}
                        className="flex-1 min-w-[220px] h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-white dark:bg-[#1a1528] font-mono text-[11px]"
                      />
                      <label className="h-9 px-3 rounded-lg border border-[#8a2be2]/40 bg-[#8a2be2]/10 text-[#7c3aed] dark:text-[#d8b4fe] hover:bg-[#8a2be2]/20 inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                        <ImagePlus className="w-3.5 h-3.5" />
                        <span>{uploadingBrandFavicon ? 'Uploading...' : 'Upload Favicon (PNG/SVG/WebP/ICO)'}</span>
                        <input
                          type="file"
                          accept=".png,.svg,.webp,.ico,.jpg,.jpeg,.gif,image/png,image/svg+xml,image/webp,image/x-icon,image/vnd.microsoft.icon,image/jpeg,image/gif"
                          className="sr-only"
                          disabled={uploadingBrandFavicon}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) void handleUploadBrandFavicon(file);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setPortableFaviconUrl('');
                          updateWebsiteField('faviconUrl', DEFAULT_BRAND_ICON_URL);
                        }}
                        className="h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#1a1528] font-semibold"
                      >
                        Use Default HD Icon
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPortableFaviconUrl('');
                          updateWebsiteField('faviconUrl', websiteForm.logoUrl || DEFAULT_BRAND_ICON_URL);
                        }}
                        className="h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#1a1528] font-semibold"
                      >
                        Match Website Logo
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPortableFaviconUrl('');
                          updateWebsiteField('faviconUrl', '');
                        }}
                        className="h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#1a1528] text-slate-600 dark:text-slate-300"
                      >
                        Clear
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-500 dark:text-[#8b849b]">
                      <span>
                        Served at /favicon.ico and embedded in Organization Schema.org JSON-LD. Blank falls back cleanly to the custom logo or default LinkEarn square mark.
                      </span>
                      {(portableFaviconUrl || websiteForm.faviconUrl.startsWith('data:image/')) && (
                        <button
                          type="button"
                          onClick={async () => {
                            const valueToCopy = portableFaviconUrl || websiteForm.faviconUrl;
                            try {
                              await navigator.clipboard.writeText(valueToCopy);
                              setCopiedPortableFavicon(true);
                              pushToast('Portable favicon copied. Set WEBSITE_FAVICON_URL in Render env for ephemeral redeploys.', 'success');
                            } catch {
                              pushToast('Could not copy to clipboard.', 'error');
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-300 dark:border-[#2a2342] bg-white dark:bg-[#1a1528] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#221c35] font-medium"
                        >
                          {copiedPortableFavicon ? (
                            <Check className="w-3 h-3 text-emerald-500" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{copiedPortableFavicon ? 'Copied WEBSITE_FAVICON_URL' : 'Copy WEBSITE_FAVICON_URL for Render'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label htmlFor="admin-website-site-name" className="block font-medium mb-1">
                      Site Name
                    </label>
                    <input
                      id="admin-website-site-name"
                      type="text"
                      value={websiteForm.siteName}
                      onChange={(e) => updateWebsiteField('siteName', e.target.value)}
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                    />
                  </div>
                  <div>
                    <label htmlFor="admin-website-domain" className="block font-medium mb-1">
                      Website Domain
                    </label>
                    <input
                      id="admin-website-domain"
                      type="text"
                      value={websiteForm.siteDomain}
                      onChange={(e) => updateWebsiteField('siteDomain', e.target.value)}
                      placeholder="linkearn.qd.je"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="admin-website-tagline" className="block font-medium mb-1">
                      Brand Tagline
                    </label>
                    <input
                      id="admin-website-tagline"
                      type="text"
                      value={websiteForm.tagline}
                      onChange={(e) => updateWebsiteField('tagline', e.target.value)}
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                    />
                  </div>
                  <div>
                    <label htmlFor="admin-website-daily-earning" className="block font-medium mb-1">
                      Homepage Daily Earning Highlight
                    </label>
                    <input
                      id="admin-website-daily-earning"
                      type="text"
                      value={websiteForm.dailyEarningHighlight}
                      onChange={(e) => updateWebsiteField('dailyEarningHighlight', e.target.value)}
                      placeholder="Up to ₹3,000/day"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                    />
                  </div>
                  <div className="md:col-span-2 lg:col-span-4">
                    <label htmlFor="admin-website-hero-headline" className="block font-medium mb-1">
                      Homepage Hero Headline
                    </label>
                    <input
                      id="admin-website-hero-headline"
                      type="text"
                      value={websiteForm.heroHeadline}
                      onChange={(e) => updateWebsiteField('heroHeadline', e.target.value)}
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                    />
                  </div>
                  <div className="md:col-span-2 lg:col-span-4">
                    <label htmlFor="admin-website-hero-subtitle" className="block font-medium mb-1">
                      Homepage Hero Subtitle
                    </label>
                    <input
                      id="admin-website-hero-subtitle"
                      type="text"
                      value={websiteForm.heroSubtitle}
                      onChange={(e) => updateWebsiteField('heroSubtitle', e.target.value)}
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                    />
                  </div>
                  <div>
                    <label htmlFor="admin-redirect-steps" className="block font-medium mb-1">
                      Redirect Verification Steps (1–8)
                    </label>
                    <input
                      id="admin-redirect-steps"
                      type="number"
                      min={1}
                      max={8}
                      value={websiteForm.redirectStepsCount}
                      onChange={(e) =>
                        setWebsiteForm({ ...websiteForm, redirectStepsCount: Number(e.target.value) })
                      }
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="admin-redirect-step-seconds" className="block font-medium mb-1">
                      Seconds Per Redirect Step (2–30s)
                    </label>
                    <input
                      id="admin-redirect-step-seconds"
                      type="number"
                      min={2}
                      max={30}
                      value={websiteForm.redirectStepSeconds}
                      onChange={(e) =>
                        setWebsiteForm({ ...websiteForm, redirectStepSeconds: Number(e.target.value) })
                      }
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Default URL Countdown (s)</label>
                    <input
                      type="number"
                      min={5}
                      max={60}
                      value={websiteForm.defaultRedirectSeconds}
                      onChange={(e) =>
                        setWebsiteForm({ ...websiteForm, defaultRedirectSeconds: Number(e.target.value) })
                      }
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">
                      Min Withdrawal (Paise — e.g. 10000 = ₹100.00)
                    </label>
                    <input
                      type="number"
                      min={100}
                      step={100}
                      value={websiteForm.minWithdrawalPaise}
                      onChange={(e) =>
                        setWebsiteForm({ ...websiteForm, minWithdrawalPaise: Number(e.target.value) })
                      }
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">
                      Max Withdrawal (Paise — e.g. 500000 = ₹5,000.00)
                    </label>
                    <input
                      type="number"
                      min={100}
                      step={100}
                      value={websiteForm.maxWithdrawalPaise}
                      onChange={(e) =>
                        setWebsiteForm({ ...websiteForm, maxWithdrawalPaise: Number(e.target.value) })
                      }
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">
                      Verified Click Rate (Paise — e.g. 20 = ₹0.20 / ₹200 per 1K)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={5000}
                      value={websiteForm.clickRatePaise}
                      onChange={(e) =>
                        setWebsiteForm({ ...websiteForm, clickRatePaise: Number(e.target.value) })
                      }
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Platform Commission %</label>
                    <input
                      type="number"
                      min={0}
                      max={80}
                      value={websiteForm.platformCommissionPct}
                      onChange={(e) =>
                        setWebsiteForm({ ...websiteForm, platformCommissionPct: Number(e.target.value) })
                      }
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Referral Commission %</label>
                    <input
                      type="number"
                      min={0}
                      max={50}
                      value={websiteForm.referralCommissionPct}
                      onChange={(e) =>
                        setWebsiteForm({ ...websiteForm, referralCommissionPct: Number(e.target.value) })
                      }
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Support Email</label>
                    <input
                      type="email"
                      value={websiteForm.supportEmail}
                      onChange={(e) => setWebsiteForm({ ...websiteForm, supportEmail: e.target.value })}
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">WhatsApp Support URL</label>
                    <input
                      type="url"
                      value={websiteForm.whatsappUrl}
                      onChange={(e) => setWebsiteForm({ ...websiteForm, whatsappUrl: e.target.value })}
                      placeholder="https://wa.me/919999999999"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Telegram Channel URL</label>
                    <input
                      type="url"
                      value={websiteForm.telegramUrl}
                      onChange={(e) => setWebsiteForm({ ...websiteForm, telegramUrl: e.target.value })}
                      placeholder="https://t.me/linkearn_official"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <label className="block font-medium mb-1">Global Top Announcement Banner (optional)</label>
                    <input
                      type="text"
                      value={websiteForm.announcementBanner}
                      onChange={(e) => setWebsiteForm({ ...websiteForm, announcementBanner: e.target.value })}
                      placeholder="e.g., Instant UPI & Bank withdrawals active 24/7 — Minimum payout ₹100."
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-5 pt-2">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={websiteForm.registrationEnabled}
                      onChange={(e) => setWebsiteForm({ ...websiteForm, registrationEnabled: e.target.checked })}
                    />
                    Enable Public Registrations
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={websiteForm.referralEnabled}
                      onChange={(e) => setWebsiteForm({ ...websiteForm, referralEnabled: e.target.checked })}
                    />
                    Enable Referral Program
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={websiteForm.upiWithdrawalEnabled}
                      onChange={(e) => setWebsiteForm({ ...websiteForm, upiWithdrawalEnabled: e.target.checked })}
                    />
                    Enable UPI Withdrawals
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={websiteForm.bankWithdrawalEnabled}
                      onChange={(e) => setWebsiteForm({ ...websiteForm, bankWithdrawalEnabled: e.target.checked })}
                    />
                    Enable Bank Withdrawals
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={websiteForm.maintenanceMode}
                      onChange={(e) => setWebsiteForm({ ...websiteForm, maintenanceMode: e.target.checked })}
                    />
                    Maintenance Mode
                  </label>
                </div>

                <button type="submit" className="le-btn-shine px-5 py-2 rounded-lg bg-[#3977FF] text-white font-semibold">
                  Save Website Settings
                </button>
              </form>
            )}

            {section === 'seo' && (
              <form
                onSubmit={saveWebsiteOrSeo}
                className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 space-y-4 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-base font-bold">SEO, Sitemap &amp; Robots Configuration</h2>
                  <span className="px-2.5 py-1 rounded-lg bg-[#8a2be2]/10 border border-[#8a2be2]/25 font-mono text-[11px] font-semibold text-[#7c3aed] dark:text-[#d8b4fe]">
                    Canonical: https://{websiteForm.siteDomain || settings.siteDomain || 'linkearn.qd.je'}/
                  </span>
                </div>
                <div>
                  <label className="block font-medium mb-1">Meta Title</label>
                  <input
                    type="text"
                    value={websiteForm.seoTitle}
                    onChange={(e) => setWebsiteForm({ ...websiteForm, seoTitle: e.target.value })}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Meta Description</label>
                  <textarea
                    rows={3}
                    value={websiteForm.seoDescription}
                    onChange={(e) => setWebsiteForm({ ...websiteForm, seoDescription: e.target.value })}
                    className="w-full p-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                  />
                </div>
                <div className="flex gap-4 text-xs">
                  <a href="/sitemap.xml" target="_blank" rel="noreferrer" className="text-[#3977FF] hover:underline font-mono">
                    Open /sitemap.xml
                  </a>
                  <a href="/robots.txt" target="_blank" rel="noreferrer" className="text-[#3977FF] hover:underline font-mono">
                    Open /robots.txt
                  </a>
                </div>
                <button type="submit" className="le-btn-shine px-5 py-2 rounded-lg bg-[#3977FF] text-white font-semibold">
                  Save SEO Settings
                </button>
              </form>
            )}

            {section === 'notifications' && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await apiFetch('/api/admin/settings/website', {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    credentials: 'include',
                    body: JSON.stringify({ ...websiteForm, announcementBanner: bannerDraft.trim() }),
                  });
                  if (!res.ok) {
                    pushToast('Failed to publish global announcement.', 'error');
                    return;
                  }
                  pushToast('Global publisher announcement banner updated.', 'success');
                  await Promise.all([refreshPublicSettings(), loadServerAdminData()]);
                }}
                className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 space-y-4 text-xs"
              >
                <h2 className="font-display text-base font-bold">Global Dashboard Announcement Banner</h2>
                <p className="text-slate-500">
                  Displayed prominently at the top of the User Dashboard. Leave blank and save to clear.
                </p>
                <textarea
                  rows={3}
                  value={bannerDraft}
                  onChange={(e) => setBannerDraft(e.target.value)}
                  placeholder="Enter announcement shown to all active users..."
                  className="w-full p-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                />
                <div className="flex gap-2">
                  <button type="submit" className="le-btn-shine px-5 py-2 rounded-lg bg-[#3977FF] text-white font-semibold">
                    Publish Banner
                  </button>
                  <button
                    type="button"
                    onClick={() => setBannerDraft('')}
                    className="px-4 py-2 rounded-lg border border-slate-300 dark:border-[#2a2342]"
                  >
                    Clear Text
                  </button>
                </div>
              </form>
            )}

            {section === 'contact_messages' && (
              <AdminContactInboxSection
                messages={contactMessages}
                canWrite={hasAdminPermission(effectiveRole, 'support:write')}
                emailConfigured={Boolean(activeEmailIntegration)}
                onReload={loadServerAdminData}
              />
            )}

            {section === 'security' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
                <div className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-4">
                  <h2 className="font-display text-base font-bold">Admin Two-Factor Authentication (TOTP)</h2>
                  <p className="text-slate-500">
                    Protect your administrator account with Google Authenticator / Authy 6-digit TOTP codes.
                  </p>
                  {!totpSetupData ? (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await apiFetch('/api/admin/2fa/generate', {
                            method: 'POST',
                            credentials: 'include',
                          });
                          if (res.ok) setTotpSetupData(await res.json());
                        }}
                        className="px-4 py-2 rounded-lg bg-[#3977FF] text-white font-semibold"
                      >
                        Generate 2FA Secret
                      </button>
                      {vaultAdmin.twoFactorEnabled && (
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch('/api/admin/2fa/disable', {
                              method: 'POST',
                              credentials: 'include',
                            });
                            pushToast('Admin 2FA disabled.', 'info');
                          }}
                          className="px-4 py-2 rounded-lg border border-[#E05252] text-[#E05252] font-semibold"
                        >
                          Disable 2FA
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-3 p-3 rounded-lg bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342]">
                      <p className="font-mono break-all">Secret: {totpSetupData.secret}</p>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={totpVerifyCode}
                          onChange={(e) => setTotpVerifyCode(e.target.value)}
                          placeholder="6-digit code"
                          className="h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-white dark:bg-[#1a1528] font-mono"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await apiFetch('/api/admin/2fa/enable', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              credentials: 'include',
                              body: JSON.stringify({ code: totpVerifyCode }),
                            });
                            const data = await res.json();
                            if (!res.ok) {
                              pushToast(data.error || 'Invalid code', 'error');
                              return;
                            }
                            setTotpSetupData(null);
                            setTotpVerifyCode('');
                            pushToast('Admin 2FA enabled.', 'success');
                          }}
                          className="px-4 h-9 rounded-lg bg-[#16A36A] text-white font-semibold"
                        >
                          Confirm &amp; Enable
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-3">
                  <h2 className="font-display text-base font-bold">Active Admin Sessions ({adminSessions.length})</h2>
                  {adminSessions.map((s) => (
                    <div key={s.sessionId} className="py-2 border-b border-slate-100 dark:border-[#2a2342] flex items-center justify-between">
                      <div>
                        <p className="font-mono">{s.email} {s.current ? '(Current)' : ''}</p>
                        <p className="text-slate-500">{s.revoked ? 'Revoked' : `Expires ${s.expiresAt.slice(0, 16)}`}</p>
                      </div>
                      {!s.revoked && (
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/admin/sessions/${s.sessionId}`, {
                              method: 'DELETE',
                              credentials: 'include',
                            });
                            await loadServerAdminData();
                          }}
                          className="px-2.5 py-1 rounded border border-[#E05252] text-[#E05252]"
                        >
                          Revoke
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {section === 'reports' && (
              <div className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 space-y-4 text-xs">
                <h2 className="font-display text-base font-bold">Export Platform Reports (Formula-Safe CSV)</h2>
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      const csv = buildCsv(
                        ['ShortCode', 'FileName', 'SizeBytes', 'ScanStatus', 'Status', 'Downloads'],
                        uploadedFiles.map((f) => [f.shortCode, f.sanitizedName, f.sizeBytes, f.scanStatus, f.status, f.downloadCount])
                      );
                      const a = document.createElement('a');
                      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
                      a.download = 'linkearn-uploads-report.csv';
                      a.click();
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#3977FF] text-white font-semibold"
                  >
                    <Download className="w-4 h-4" /> Export Uploads Report
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const csv = buildCsv(
                        ['EventId', 'ShortCode', 'Status', 'Device', 'CreatedAt'],
                        downloadEvents.map((d) => [d.eventId, d.shortCode, d.status, d.device, d.createdAt])
                      );
                      const a = document.createElement('a');
                      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
                      a.download = 'linkearn-downloads-report.csv';
                      a.click();
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-[#2a2342] font-semibold"
                  >
                    <FileCheck className="w-4 h-4" /> Export Downloads Report
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const csv = buildCsv(
                        ['UserId', 'Username', 'FullName', 'Email', 'Mobile', 'SignedUpAt', 'Status', 'AvailableINR'],
                        users.map((u) => [
                          u.id,
                          u.username,
                          u.fullName,
                          u.email,
                          u.mobileNumber || '',
                          u.createdAt,
                          u.status,
                          ((u.wallet?.availableBalancePaise ?? 0) / 100).toFixed(2),
                        ])
                      );
                      const a = document.createElement('a');
                      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
                      a.download = 'linkearn-users-report.csv';
                      a.click();
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-[#2a2342] font-semibold"
                  >
                    <Users className="w-4 h-4" /> Export Users &amp; Balances CSV
                  </button>
                </div>
              </div>
            )}

            {section === 'health' && (
              <div className="space-y-4 text-xs">
                <div className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-display text-base font-bold">System Health &amp; Schema Migrations</h2>
                    <span className="px-2.5 py-1 rounded bg-[#16A36A]/15 text-[#16A36A] font-mono font-semibold">
                      Schema v{serverOverview?.migrations?.schemaVersion ?? 5}
                    </span>
                  </div>
                  {serverOverview?.migrations?.appliedMigrations && (
                    <div className="divide-y divide-slate-100 dark:divide-[#2a2342]">
                      {serverOverview.migrations.appliedMigrations.map((m) => (
                        <div key={m.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="font-mono font-semibold">{m.id} (v{m.version})</p>
                            <p className="text-slate-500">{m.description}</p>
                          </div>
                          <span className="font-mono text-[11px] text-slate-400">{m.appliedAt.slice(0, 19)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  <pre className="p-4 rounded-lg bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342] font-mono overflow-x-auto">
                    {JSON.stringify(healthInfo || { status: 'loading' }, null, 2)}
                  </pre>
                </div>
              </div>
            )}

            {section === 'account' && (
              <div className="space-y-6 text-xs">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const res = await apiFetch('/api/admin/account', {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json' },
                        credentials: 'include',
                        body: JSON.stringify({ name: accountName, email: accountEmail }),
                      });
                      const d = await res.json();
                      if (!res.ok) {
                        pushToast(d.error || 'Update failed', 'error');
                        return;
                      }
                      pushToast('Admin account updated.', 'success');
                      await loadServerAdminData();
                    }}
                    className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 space-y-4"
                  >
                    <div className="flex items-center justify-between">
                      <h2 className="font-display text-base font-bold">Admin Account Profile</h2>
                      <span className="px-2 py-0.5 rounded bg-[#3977FF]/15 text-[#3977FF] font-semibold">
                        {ADMIN_ROLE_LABELS[effectiveRole]}
                      </span>
                    </div>
                    <div>
                      <label className="block font-medium mb-1">Admin Username</label>
                      <input
                        type="text"
                        disabled
                        value={`@${vaultAdmin.username}`}
                        className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-[#2a2342] bg-slate-100 dark:bg-[#120e1f] font-mono text-slate-500"
                      />
                    </div>
                    <div>
                      <label className="block font-medium mb-1">Admin Name</label>
                      <input
                        type="text"
                        value={accountName}
                        onChange={(e) => setAccountName(e.target.value)}
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                      />
                    </div>
                    <div>
                      <label className="block font-medium mb-1">Admin Email</label>
                      <input
                        type="email"
                        value={accountEmail}
                        onChange={(e) => setAccountEmail(e.target.value)}
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                      />
                    </div>
                    <button type="submit" className="px-4 py-2 rounded-lg bg-[#3977FF] text-white font-semibold">
                      Update Profile
                    </button>
                  </form>

                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const res = await apiFetch('/api/admin/change-password', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        credentials: 'include',
                        body: JSON.stringify({ currentPassword: currentPwd, newPassword: newPwd }),
                      });
                      const d = await res.json();
                      if (!res.ok) {
                        pushToast(d.error || 'Password change failed', 'error');
                        return;
                      }
                      setCurrentPwd('');
                      setNewPwd('');
                      pushToast('Admin password updated.', 'success');
                    }}
                    className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 space-y-4"
                  >
                    <h2 className="font-display text-base font-bold">Change Personal Admin Password</h2>
                    <div>
                      <label className="block font-medium mb-1">Current Password</label>
                      <input
                        type="password"
                        required
                        value={currentPwd}
                        onChange={(e) => setCurrentPwd(e.target.value)}
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                      />
                    </div>
                    <div>
                      <label className="block font-medium mb-1">
                        New Password (8+ chars, mixed case + number or symbol)
                      </label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={newPwd}
                        onChange={(e) => setNewPwd(e.target.value)}
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                      />
                    </div>
                    <button type="submit" className="px-4 py-2 rounded-lg bg-[#3977FF] text-white font-semibold">
                      Rotate Password
                    </button>
                  </form>
                </div>

                {hasAdminPermission(effectiveRole, 'staff:manage') && (
                  <div className="space-y-6">
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        setSavingGoogleAdminEmails(true);
                        try {
                          const emails = googleAdminEmailsInput
                            .split(',')
                            .map((item) => item.trim().toLowerCase())
                            .filter(Boolean);
                          const res = await apiFetch('/api/admin/google-admin-emails', {
                            method: 'PUT',
                            headers: { 'Content-Type': 'application/json' },
                            credentials: 'include',
                            body: JSON.stringify({ emails }),
                          });
                          const d = await res.json();
                          if (!res.ok) {
                            pushToast(d.error || 'Failed to update authorized Google admin emails', 'error');
                            return;
                          }
                          if (Array.isArray(d.emails)) {
                            setGoogleAdminEmailsInput(d.emails.join(', '));
                          }
                          pushToast('Authorized Google Super Admin email list updated.', 'success');
                        } finally {
                          setSavingGoogleAdminEmails(false);
                        }
                      }}
                      className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="font-display text-base font-bold">
                            Passwordless Google Super Admin Emails
                          </h3>
                          <p className="text-slate-500">
                            Any verified Gmail listed here opens the Admin Dashboard automatically when signing in with &ldquo;Continue with Google&rdquo; (no password required). Separate multiple emails with commas.
                          </p>
                        </div>
                        <span className="px-2.5 py-1 rounded bg-[#16A36A]/15 text-[#16A36A] font-semibold">
                          Google OAuth Active
                        </span>
                      </div>
                      <div className="flex flex-col sm:flex-row gap-2.5">
                        <input
                          type="text"
                          required
                          value={googleAdminEmailsInput}
                          onChange={(e) => setGoogleAdminEmailsInput(e.target.value)}
                          placeholder="avijit86259779@gmail.com"
                          className="flex-1 h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
                        />
                        <button
                          type="submit"
                          disabled={savingGoogleAdminEmails}
                          className="h-9 px-4 rounded-lg bg-[#8a2be2] text-white font-semibold disabled:opacity-60"
                        >
                          {savingGoogleAdminEmails ? 'Saving...' : 'Save Google Admin Emails'}
                        </button>
                      </div>
                    </form>

                    <div className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 space-y-4">
                    <div>
                      <h3 className="font-display text-base font-bold">
                        Staff Admin Accounts &amp; 6-Role RBAC Manager
                      </h3>
                      <p className="text-slate-500">
                        Only Super Admin can provision staff accounts with scoped roles (Admin, Finance Manager, Ad Manager, Support Manager, Viewer).
                      </p>
                    </div>

                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const res = await apiFetch('/api/admin/staff', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          credentials: 'include',
                          body: JSON.stringify({
                            name: staffName,
                            username: staffUsername || undefined,
                            email: staffEmail,
                            password: staffPassword,
                            role: staffRole,
                          }),
                        });
                        const d = await res.json();
                        if (!res.ok) {
                          pushToast(d.error || 'Failed to create staff admin', 'error');
                          return;
                        }
                        pushToast(`Created ${ADMIN_ROLE_LABELS[staffRole]} account (${staffEmail}).`, 'success');
                        setStaffName('');
                        setStaffUsername('');
                        setStaffEmail('');
                        setStaffPassword('');
                        await loadServerAdminData();
                      }}
                      className="grid grid-cols-1 md:grid-cols-6 gap-2.5"
                    >
                      <input
                        type="text"
                        required
                        value={staffName}
                        onChange={(e) => setStaffName(e.target.value)}
                        placeholder="Full Name"
                        className="h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                      />
                      <input
                        type="text"
                        value={staffUsername}
                        onChange={(e) => setStaffUsername(e.target.value)}
                        placeholder="Username (optional)"
                        className="h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                      />
                      <input
                        type="email"
                        required
                        value={staffEmail}
                        onChange={(e) => setStaffEmail(e.target.value)}
                        placeholder="staff@linkearn.in"
                        className="h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                      />
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={staffPassword}
                        onChange={(e) => setStaffPassword(e.target.value)}
                        placeholder="Password (8+)"
                        className="h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                      />
                      <select
                        value={staffRole}
                        onChange={(e) => setStaffRole(e.target.value as AdminRole)}
                        className="h-9 px-2.5 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                      >
                        {(Object.keys(ADMIN_ROLE_LABELS) as AdminRole[]).map((r) => (
                          <option key={r} value={r}>
                            {ADMIN_ROLE_LABELS[r]}
                          </option>
                        ))}
                      </select>
                      <button type="submit" className="h-9 px-4 rounded-lg bg-[#16A36A] text-white font-semibold">
                        Add Staff
                      </button>
                    </form>

                    <div className="divide-y divide-slate-100 dark:divide-[#2a2342]">
                      {(serverOverview?.adminAccounts || []).map((acc) => (
                        <div key={acc.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <p className="font-semibold">
                              {acc.name} · <span className="font-mono text-[#3977ff]">@{acc.username}</span> ·{' '}
                              <span className="font-mono">{acc.email}</span>
                            </p>
                            <p className="text-slate-500">
                              Role: {ADMIN_ROLE_LABELS[acc.role] || acc.role} · {acc.active ? 'Active' : 'Deactivated'}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <select
                              aria-label={`Change role for ${acc.email}`}
                              value={acc.role}
                              onChange={async (e) => {
                                const res = await apiFetch(`/api/admin/staff/${acc.id}`, {
                                  method: 'PATCH',
                                  headers: { 'Content-Type': 'application/json' },
                                  credentials: 'include',
                                  body: JSON.stringify({ role: e.target.value }),
                                });
                                if (res.ok) {
                                  pushToast(`Updated role for ${acc.email}.`, 'success');
                                  await loadServerAdminData();
                                }
                              }}
                              className="h-8 px-2 rounded border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                            >
                              {(Object.keys(ADMIN_ROLE_LABELS) as AdminRole[]).map((r) => (
                                <option key={r} value={r}>
                                  {ADMIN_ROLE_LABELS[r]}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await apiFetch(`/api/admin/staff/${acc.id}`, {
                                  method: 'PATCH',
                                  headers: { 'Content-Type': 'application/json' },
                                  credentials: 'include',
                                  body: JSON.stringify({ active: !acc.active }),
                                });
                                const d = await res.json();
                                if (!res.ok) {
                                  pushToast(d.error || 'Failed', 'error');
                                  return;
                                }
                                pushToast(`${acc.email} ${!acc.active ? 'activated' : 'deactivated'}.`, 'info');
                                await loadServerAdminData();
                              }}
                              className="px-2.5 h-8 rounded border border-slate-300 dark:border-[#2a2342]"
                            >
                              {acc.active ? 'Deactivate' : 'Activate'}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {section === 'audit' && (
              <div className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-3 text-xs">
                <h2 className="font-display text-base font-bold">Immutable Admin Audit Trail</h2>
                {(serverOverview?.recentAuditLogs || []).length === 0 ? (
                  <p className="text-slate-500">No audit events recorded yet.</p>
                ) : (
                  (serverOverview?.recentAuditLogs || []).map((log) => (
                    <div key={log.logId} className="py-2 border-b border-slate-100 dark:border-[#2a2342]">
                      <p className="font-semibold">
                        {log.action} · <span className="font-mono">{log.actorEmail}</span> ·{' '}
                        <span className="font-mono text-slate-400">{log.createdAt.slice(0, 19).replace('T', ' ')}</span>
                      </p>
                      <p className="text-slate-500">{log.summary}</p>
                    </div>
                  ))
                )}
              </div>
            )}
          </PageTransition>
        </main>
      </div>
    </div>
  );
}
