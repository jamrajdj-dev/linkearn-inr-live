import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { collection, doc, onSnapshot, query, updateDoc, where } from 'firebase/firestore';
import {
  BarChart3,
  Bell,
  CandlestickChart,
  ChevronDown,
  Code2,
  FileCode2,
  FileUp,
  FolderOpen,
  Headset,
  IndianRupee,
  LayoutDashboard,
  Link2,
  LogOut,
  Menu,
  Moon,
  Plus,
  Scissors,
  ShieldCheck,
  Sun,
  UserCheck,
  Users,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../lib/authContext';
import { formatCurrency, formatINR, getCurrencyMeta } from '../lib/core/economics';
import { useI18n } from '../lib/core/i18n';
import { AppLink, useRouter } from '../lib/router';
import { sortByCreatedAtDesc } from '../lib/core/sanitize';
import { apiFetch } from '../lib/sessionMemory';
import { BrandLogo, isBuiltinBrandLockup, UserAvatar } from './BrandLogo';
import { GoogleAdSenseSlot } from './GoogleAdSenseSlot';
import { PageTransition } from './PageMotion';
import { PayoutCelebrationModal } from './PayoutCelebrationModal';
import { SiteAdSlot } from './SiteAdSlot';
import type { NotificationItem, UserNotificationRecord } from '../types/linkearn';

export function AppShell({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const { firebaseUser, registeredUser, wallet, appUser, darkMode, toggleDarkMode, logout, settings } =
    useAuth();
  const { t } = useI18n();
  const { pathname, search, navigate } = useRouter();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [vaultNotifications, setVaultNotifications] = useState<UserNotificationRecord[]>([]);
  const [pendingCelebration, setPendingCelebration] = useState<UserNotificationRecord | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [openGroups, setOpenGroups] = useState<{
    files: boolean;
    developer: boolean;
    account: boolean;
  }>({
    files: true,
    developer: true,
    account: true,
  });

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname, search]);

  const loadVaultNotifications = useCallback(async () => {
    if (!registeredUser?.id) {
      setVaultNotifications([]);
      setPendingCelebration(null);
      return;
    }
    try {
      const res = await apiFetch('/api/user/notifications', { credentials: 'include' });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.notifications)) {
        setVaultNotifications(data.notifications as UserNotificationRecord[]);
      }
      if (data.pendingCelebration) {
        setPendingCelebration(data.pendingCelebration as UserNotificationRecord);
      } else {
        setPendingCelebration(null);
      }
    } catch {
      // Preserve current notifications on transient network error
    }
  }, [registeredUser?.id]);

  useEffect(() => {
    void loadVaultNotifications();
  }, [loadVaultNotifications, pathname]);

  useEffect(() => {
    if (!registeredUser?.id) return;
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadVaultNotifications();
      }
    }, 45000);
    return () => window.clearInterval(interval);
  }, [registeredUser?.id, loadVaultNotifications]);

  useEffect(() => {
    if (!firebaseUser) {
      setNotifications([]);
      return;
    }
    const q = query(
      collection(db, 'notifications'),
      where('userId', '==', firebaseUser.uid)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setNotifications(
          sortByCreatedAtDesc(snap.docs.map((d) => d.data() as NotificationItem)).slice(0, 15)
        );
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'notifications');
      }
    );
    return () => unsub();
  }, [firebaseUser]);

  const vaultUnreadCount = vaultNotifications.filter((n) => !n.read).length;
  const fbUnreadCount = notifications.filter((n) => !n.read).length;
  const unreadCount = vaultUnreadCount + fbUnreadCount;

  const markVaultAsRead = async (notificationId: string) => {
    setVaultNotifications((prev) =>
      prev.map((n) => (n.notificationId === notificationId ? { ...n, read: true } : n))
    );
    try {
      await apiFetch(`/api/user/notifications/${encodeURIComponent(notificationId)}/read`, {
        method: 'PATCH',
        credentials: 'include',
      });
    } catch {
      // Ignore network hiccup
    }
  };

  const markAllVaultAsRead = async () => {
    setVaultNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    try {
      await apiFetch('/api/user/notifications/read-all', {
        method: 'POST',
        credentials: 'include',
      });
    } catch {
      // Ignore network hiccup
    }
  };

  const handleDismissCelebration = async (notificationId: string) => {
    setPendingCelebration(null);
    setVaultNotifications((prev) =>
      prev.map((n) =>
        n.notificationId === notificationId
          ? { ...n, celebrationPending: false, read: true }
          : n
      )
    );
    try {
      await apiFetch(`/api/user/notifications/${encodeURIComponent(notificationId)}/celebrated`, {
        method: 'POST',
        credentials: 'include',
      });
    } catch {
      // Ignore transient network error
    }
  };

  const markAsRead = async (notificationId: string) => {
    try {
      await updateDoc(doc(db, 'notifications', notificationId), { read: true });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `notifications/${notificationId}`);
    }
  };

  const handleSignOut = async () => {
    await logout();
    navigate('/login');
  };

  const isNavActive = (href: string) => {
    if (href === '/dashboard/links?mode=bulk') {
      return pathname === '/dashboard/links' && new URLSearchParams(search).get('mode') === 'bulk';
    }
    if (href === '/dashboard/links') {
      return pathname === '/dashboard/links' && new URLSearchParams(search).get('mode') !== 'bulk';
    }
    if (href === '/dashboard') {
      return pathname === '/dashboard' || pathname === '/user/dashboard';
    }
    return pathname === href;
  };

  const toggleGroup = (key: 'files' | 'developer' | 'account') => {
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const coreItems = [
    { label: t('sidebar_overview'), href: '/dashboard', icon: LayoutDashboard },
    { label: t('sidebar_analytics'), href: '/dashboard/analytics', icon: BarChart3 },
    { label: t('sidebar_cpm_dashboard'), href: '/dashboard/cpm', icon: CandlestickChart },
    { label: t('sidebar_upload'), href: '/dashboard/upload', icon: FileUp },
  ];

  const currencyMeta = getCurrencyMeta('INR');
  const CurrencyIcon = IndianRupee;

  const filesItems = [
    { label: t('sidebar_links'), href: '/dashboard/links', icon: Link2 },
    { label: t('sidebar_uploads'), href: '/dashboard/uploads', icon: FolderOpen },
    { label: t('sidebar_earnings'), href: '/dashboard/earnings', icon: CurrencyIcon },
  ];

  const developerItems = [
    { label: t('sidebar_quick_link'), href: '/dashboard/quick-link', icon: Zap },
    { label: t('sidebar_mass_shrinker'), href: '/dashboard/links?mode=bulk', icon: Scissors },
    { label: t('sidebar_full_page_script'), href: '/dashboard/full-page-script', icon: FileCode2 },
    { label: t('sidebar_developer'), href: '/dashboard/developer', icon: Code2 },
  ];

  const accountItems = [
    { label: t('sidebar_profile'), href: '/dashboard/profile', icon: UserCheck },
    { label: t('sidebar_security'), href: '/dashboard/security', icon: ShieldCheck },
  ];

  const renderLinkItem = (
    item: { label: string; href: string; icon: React.ComponentType<{ className?: string }> },
    nested = false,
    withMotionPill = true
  ) => {
    const Icon = item.icon;
    const active = isNavActive(item.href);
    return (
      <AppLink
        key={item.href}
        href={item.href}
        className={`relative flex items-center gap-2.5 ${nested ? 'pl-4 pr-3 py-1.5' : 'px-3 py-2'} rounded-lg text-[13px] font-medium transition-colors ${
          active
            ? 'text-[#7c3aed] dark:text-[#c084fc]'
            : 'text-slate-600 dark:text-[#8b849b] hover:bg-slate-100/80 dark:hover:bg-[#1a1528] hover:text-slate-900 dark:hover:text-white'
        }`}
      >
        {active && withMotionPill && (
          <motion.span
            layoutId="sidebar-active-bg"
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            className="absolute inset-0 rounded-lg bg-[#7c3aed]/10 dark:bg-[#8a2be2]/20 border border-[#8a2be2]/25 dark:border-[#8a2be2]/40 pointer-events-none"
          />
        )}
        {active && !withMotionPill && (
          <span className="absolute inset-0 rounded-lg bg-[#7c3aed]/10 dark:bg-[#8a2be2]/20 border border-[#8a2be2]/25 dark:border-[#8a2be2]/40 pointer-events-none" />
        )}
        <Icon className="w-4 h-4 shrink-0 relative z-10" />
        <span className="truncate relative z-10">{item.label}</span>
      </AppLink>
    );
  };

  const displayName =
    registeredUser?.fullName || appUser?.displayName || firebaseUser?.email || 'Publisher';
  const usernameLabel = registeredUser?.username ? `@${registeredUser.username}` : 'Publisher';
  const avatarSrc = registeredUser?.avatarUrl || appUser?.avatarUrl || '';
  const availableInr = formatINR(wallet?.availableBalancePaise ?? 0);

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#0b0914] text-slate-900 dark:text-[#f5f7ff]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 border-r border-slate-200 dark:border-[#2a2342] bg-white dark:bg-[#120e1f] shrink-0 sticky top-0 h-screen">
        <div className="h-16 px-5 border-b border-slate-200 dark:border-[#2a2342] flex items-center justify-between gap-2">
          <AppLink
            href="/"
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-[#f5f7ff] flex items-center gap-2 min-w-0"
          >
            <BrandLogo
              logoUrl={settings.logoUrl}
              siteName={settings.siteName || 'LinkEarn'}
              heightClass="h-8"
            />
            {isBuiltinBrandLockup(settings.logoUrl, settings.siteName || 'LinkEarn') ? (
              <span className="sr-only">{settings.siteName || 'LinkEarn'}</span>
            ) : (
              <span className="truncate">{settings.siteName || 'LinkEarn'}</span>
            )}
          </AppLink>
          <span className="px-1.5 py-0.5 rounded bg-[#8a2be2]/15 text-[#7c3aed] dark:text-[#c084fc] text-[10px] font-bold uppercase tracking-wider shrink-0">
            {currencyMeta.code}
          </span>
        </div>

        <nav aria-label="Dashboard navigation" className="flex-1 overflow-y-auto px-3 py-3 space-y-2.5">
          <div className="space-y-0.5">
            <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-[#8b849b]">
              {t('sidebar_group_core')}
            </p>
            {coreItems.map((item) => renderLinkItem(item))}
          </div>

          <div className="space-y-1">
            <button
              type="button"
              onClick={() => toggleGroup('files')}
              aria-expanded={openGroups.files}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-[13px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1a1528]"
            >
              <span className="flex items-center gap-2.5">
                <Link2 className="w-4 h-4 text-[#8a2be2]" />
                <span>{t('sidebar_group_files')}</span>
              </span>
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${openGroups.files ? 'rotate-180' : ''}`} />
            </button>
            {openGroups.files && (
              <div className="space-y-0.5 pl-2">
                {filesItems.map((item) => renderLinkItem(item, true))}
              </div>
            )}
          </div>

          <div>
            {renderLinkItem({ label: t('sidebar_withdrawals'), href: '/dashboard/withdrawals', icon: Wallet })}
          </div>

          <div className="space-y-1">
            <button
              type="button"
              onClick={() => toggleGroup('developer')}
              aria-expanded={openGroups.developer}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-[13px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1a1528]"
            >
              <span className="flex items-center gap-2.5">
                <Code2 className="w-4 h-4 text-[#3977ff]" />
                <span>{t('sidebar_group_developer')}</span>
              </span>
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${openGroups.developer ? 'rotate-180' : ''}`} />
            </button>
            {openGroups.developer && (
              <div className="space-y-0.5 pl-2">
                {developerItems.map((item) => renderLinkItem(item, true))}
              </div>
            )}
          </div>

          <div>
            {renderLinkItem({ label: t('sidebar_referrals'), href: '/dashboard/referrals', icon: Users })}
          </div>

          <div className="space-y-1">
            <button
              type="button"
              onClick={() => toggleGroup('account')}
              aria-expanded={openGroups.account}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-[13px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1a1528]"
            >
              <span className="flex items-center gap-2.5">
                <UserCheck className="w-4 h-4 text-[#8b849b]" />
                <span>{t('sidebar_group_account')}</span>
              </span>
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${openGroups.account ? 'rotate-180' : ''}`} />
            </button>
            {openGroups.account && (
              <div className="space-y-0.5 pl-2">
                {accountItems.map((item) => renderLinkItem(item, true))}
              </div>
            )}
          </div>

          <div>
            {renderLinkItem({ label: t('sidebar_support'), href: '/dashboard/support', icon: Headset })}
          </div>
        </nav>

        <div className="p-3.5 border-t border-slate-200 dark:border-[#2a2342] space-y-2.5">
          <AppLink
            href="/dashboard/profile"
            title="View Profile Details"
            className={`group flex items-center gap-2.5 p-2.5 rounded-xl border transition-all ${
              pathname === '/dashboard/profile' || pathname === '/dashboard/security'
                ? 'bg-[#8a2be2]/10 dark:bg-[#8a2be2]/18 border-[#8a2be2]/45 shadow-sm shadow-[#8a2be2]/15'
                : 'bg-slate-50 dark:bg-[#1a1528] border-slate-200 dark:border-[#2a2342] hover:border-[#8a2be2]/45 hover:bg-[#8a2be2]/5 dark:hover:bg-[#231c38]'
            }`}
          >
            <UserAvatar
              avatarUrl={avatarSrc}
              displayName={displayName}
              sizeClass="w-8 h-8"
              className="border-2 border-[#8a2be2]/40"
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold truncate text-slate-900 dark:text-[#f5f7ff] group-hover:text-[#7c3aed] dark:group-hover:text-[#d8b4fe] transition-colors">
                {displayName}
              </p>
              <p className="text-[10px] font-medium text-[#16a36a] dark:text-[#2ecc71] truncate">
                {usernameLabel} · {availableInr}
              </p>
            </div>
          </AppLink>

          <button
            type="button"
            onClick={toggleDarkMode}
            className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#1a1528]"
            title="Toggle theme"
          >
            {darkMode ? <Sun className="w-3.5 h-3.5 text-[#f1c40f]" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-semibold rounded-lg border border-rose-200 dark:border-[#e74c3c]/30 bg-rose-50 dark:bg-[#e74c3c]/10 text-rose-600 dark:text-[#e74c3c] hover:bg-rose-100 dark:hover:bg-[#e74c3c]/20 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Viewport */}
      <div className="flex-1 flex flex-col min-w-0 overflow-x-clip pb-16 lg:pb-0 relative">
        <div
          aria-hidden="true"
          className="le-ambient-aurora pointer-events-none absolute top-0 inset-x-0 h-72 bg-[radial-gradient(ellipse_at_top_right,rgba(124,58,237,0.08),transparent_60%),radial-gradient(ellipse_at_top_left,rgba(57,119,255,0.06),transparent_55%)] dark:bg-[radial-gradient(ellipse_at_top_right,rgba(138,43,226,0.16),transparent_60%),radial-gradient(ellipse_at_top_left,rgba(57,119,255,0.12),transparent_55%)]"
        />
        <header className="h-16 border-b border-slate-200 dark:border-[#2a2342] bg-white/90 dark:bg-[#120e1f]/90 backdrop-blur-md px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sticky top-0 z-30">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open dashboard menu"
              className="lg:hidden w-8 h-8 sm:w-9 sm:h-9 rounded-lg border border-slate-200 dark:border-[#2a2342] flex items-center justify-center text-slate-700 dark:text-slate-200 shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
            <AppLink href="/" className="lg:hidden font-display text-base font-bold text-slate-900 dark:text-[#f5f7ff] flex items-center gap-2 shrink-0">
              <BrandLogo
                logoUrl={settings.logoUrl}
                siteName={settings.siteName || 'LinkEarn'}
                heightClass="h-6 sm:h-8"
              />
              {isBuiltinBrandLockup(settings.logoUrl, settings.siteName || 'LinkEarn') ? (
                <span className="sr-only">{settings.siteName || 'LinkEarn'}</span>
              ) : (
                <span className="truncate max-w-[110px]">{settings.siteName || 'LinkEarn'}</span>
              )}
            </AppLink>
            <span className="hidden sm:inline lg:hidden text-slate-300 dark:text-[#2a2342]">/</span>
            <h1 className="hidden sm:block font-display text-base sm:text-lg font-semibold text-slate-900 dark:text-[#f5f7ff] truncate">
              {title}
            </h1>
          </div>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0 relative">
            <AppLink
              href="/dashboard/withdrawals"
              className="hidden sm:inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg border border-emerald-200 dark:border-[#2ecc71]/30 bg-emerald-50/70 dark:bg-[#2ecc71]/10 text-xs font-mono font-semibold text-[#16a36a] dark:text-[#2ecc71] tabular-nums"
              title={`Available ${currencyMeta.code} Balance`}
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>{availableInr}</span>
            </AppLink>

            <button
              type="button"
              onClick={toggleDarkMode}
              aria-label="Toggle color theme"
              className="lg:hidden w-8 h-8 sm:w-9 sm:h-9 rounded-lg border border-slate-200 dark:border-[#2a2342] flex items-center justify-center text-slate-600 dark:text-[#8b849b] shrink-0"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              aria-label={`Notifications (${unreadCount} unread)`}
              onClick={() => setNotifOpen((v) => !v)}
              className="relative w-8 h-8 sm:w-9 sm:h-9 rounded-lg border border-slate-200 dark:border-[#2a2342] flex items-center justify-center text-slate-600 dark:text-[#8b849b] hover:bg-slate-100 dark:hover:bg-[#1a1528] shrink-0"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#8a2be2] text-white text-[10px] font-mono flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            <AppLink
              href="/dashboard/profile"
              aria-label="View profile"
              title="View profile"
              className={`inline-flex items-center gap-2 h-8 sm:h-9 px-1.5 sm:px-2.5 rounded-lg border text-xs font-semibold transition-all shrink-0 ${
                pathname === '/dashboard/profile'
                  ? 'border-[#8a2be2]/50 bg-[#8a2be2]/12 text-[#7c3aed] dark:text-[#d8b4fe]'
                  : 'border-slate-200 dark:border-[#2a2342] bg-slate-50/70 dark:bg-[#1a1528] text-slate-700 dark:text-slate-200 hover:border-[#8a2be2]/45'
              }`}
            >
              <UserAvatar
                avatarUrl={avatarSrc}
                displayName={displayName}
                sizeClass="w-5 h-5"
                className="border border-[#8a2be2]/40"
              />
              <span className="hidden md:inline max-w-[110px] truncate">{displayName}</span>
            </AppLink>

            <AppLink
              href="/dashboard/upload"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#1a1528] rounded-lg whitespace-nowrap shrink-0"
            >
              <FileUp className="w-3.5 h-3.5 text-[#8a2be2]" />
              <span>Upload &amp; Shorten</span>
            </AppLink>

            <AppLink
              href="/dashboard/links"
              className="le-btn-shine inline-flex items-center gap-1 px-2 sm:px-3.5 h-8 sm:h-9 text-xs font-semibold text-white bg-gradient-to-r from-[#8a2be2] to-[#3977ff] hover:opacity-95 rounded-lg whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Shorten<span className="hidden sm:inline"> URL</span></span>
            </AppLink>

            {notifOpen && (
              <div className="absolute right-0 top-12 w-80 sm:w-96 bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl shadow-xl p-4 z-50 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-[#f5f7ff]">
                    Notifications {unreadCount > 0 ? `(${unreadCount} unread)` : ''}
                  </span>
                  <div className="flex items-center gap-2.5">
                    {vaultUnreadCount > 0 && (
                      <button
                        type="button"
                        onClick={() => void markAllVaultAsRead()}
                        className="text-[11px] font-semibold text-[#7c3aed] dark:text-[#c084fc] hover:underline"
                      >
                        Mark all read
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                    >
                      Close
                    </button>
                  </div>
                </div>
                {vaultNotifications.length === 0 && notifications.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-[#8b849b] py-4 text-center">
                    No notifications yet.
                  </p>
                ) : (
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-[#2a2342]">
                    {vaultNotifications.map((n) => {
                      const statusClass =
                        n.payoutStatus === 'paid' || n.payoutStatus === 'approved'
                          ? 'bg-[#16a36a]/15 text-[#16a36a] dark:text-[#2ecc71]'
                          : n.payoutStatus === 'rejected'
                          ? 'bg-rose-500/15 text-rose-600 dark:text-[#f87171]'
                          : 'bg-[#3977ff]/15 text-[#3977ff]';
                      return (
                        <button
                          key={n.notificationId}
                          type="button"
                          onClick={() => {
                            void markVaultAsRead(n.notificationId);
                            if (n.withdrawalId) {
                              setNotifOpen(false);
                              navigate('/dashboard/withdrawals');
                            }
                          }}
                          className={`w-full text-left py-3 px-1 space-y-1 transition-opacity ${
                            n.read ? 'opacity-65' : 'bg-[#8a2be2]/[0.03]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {!n.read && (
                                <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#8a2be2] mr-1.5 align-middle" />
                              )}
                              {n.title}
                            </span>
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase shrink-0 ${statusClass}`}>
                              {n.payoutStatus}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-[#9c94b3] leading-relaxed">
                            {n.message}
                          </p>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-slate-400">
                            <span>
                              {typeof n.amountPaise === 'number'
                                ? formatCurrency(n.amountPaise, n.currency || settings.currency)
                                : ''}
                              {n.utrReference ? ` · UTR: ${n.utrReference}` : ''}
                            </span>
                            <span>{new Date(n.createdAt).toLocaleString()}</span>
                          </div>
                        </button>
                      );
                    })}
                    {notifications.map((n) => (
                      <button
                        key={n.notificationId}
                        type="button"
                        onClick={() => void markAsRead(n.notificationId)}
                        className={`w-full text-left py-2.5 px-1 space-y-0.5 ${
                          n.read ? 'opacity-65' : 'font-medium'
                        }`}
                      >
                        <p className="text-xs text-slate-900 dark:text-slate-100">{n.title}</p>
                        <p className="text-xs text-slate-500 dark:text-[#8b849b]">{n.message}</p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </header>

        <main className="relative flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <PageTransition routeKey={pathname + search} className="space-y-6 min-w-0 w-full">
            {settings.maintenanceMode && (
              <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-700/60 text-sm text-amber-900 dark:text-amber-200">
                Scheduled maintenance is active: creating or editing links, uploading files, and submitting withdrawals are temporarily paused while existing short links remain operational.
              </div>
            )}
            {registeredUser?.status === 'suspended' && (
              <div className="p-4 rounded-xl bg-rose-50 dark:bg-[#e74c3c]/15 border border-rose-200 dark:border-[#e74c3c]/40 text-sm text-rose-800 dark:text-rose-200">
                Your account is currently suspended. Payouts and new links are paused; please open a Support ticket to appeal.
              </div>
            )}
            <GoogleAdSenseSlot placement="dashboard_top" className="pb-1" />
            {children}
            <SiteAdSlot placement="user_dashboard" maxAds={2} className="pt-2" />
            <GoogleAdSenseSlot placement="user_dashboard" className="pt-2" />
          </PageTransition>
        </main>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-slate-950/70 flex"
          role="dialog"
          aria-modal="true"
          aria-label="Dashboard mobile menu"
        >
          <aside className="w-72 max-w-[85vw] h-full bg-white dark:bg-[#120e1f] border-r border-slate-200 dark:border-[#2a2342] flex flex-col">
            <div className="h-16 px-4 border-b border-slate-200 dark:border-[#2a2342] flex items-center justify-between">
              <AppLink
                href="/"
                className="font-display text-base font-bold text-slate-900 dark:text-[#f5f7ff] flex items-center gap-2 min-w-0"
              >
                <BrandLogo
                  logoUrl={settings.logoUrl}
                  siteName={settings.siteName || 'LinkEarn'}
                  heightClass="h-8"
                />
                {isBuiltinBrandLockup(settings.logoUrl, settings.siteName || 'LinkEarn') ? (
                  <span className="sr-only">{settings.siteName || 'LinkEarn'}</span>
                ) : (
                  <span className="truncate">{settings.siteName || 'LinkEarn'}</span>
                )}
              </AppLink>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close dashboard menu"
                className="w-8 h-8 rounded-lg border border-slate-200 dark:border-[#2a2342] flex items-center justify-center text-slate-600 dark:text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-3">
              <div className="space-y-0.5">{coreItems.map((item) => renderLinkItem(item, false, false))}</div>
              <div className="space-y-0.5 pt-2 border-t border-slate-100 dark:border-[#2a2342]">
                {filesItems.map((item) => renderLinkItem(item, false, false))}
                {renderLinkItem({ label: t('sidebar_withdrawals'), href: '/dashboard/withdrawals', icon: Wallet }, false, false)}
              </div>
              <div className="space-y-0.5 pt-2 border-t border-slate-100 dark:border-[#2a2342]">
                <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-[#8b849b]">
                  {t('sidebar_group_developer')}
                </p>
                {developerItems.map((item) => renderLinkItem(item, false, false))}
              </div>
              <div className="space-y-0.5 pt-2 border-t border-slate-100 dark:border-[#2a2342]">
                {renderLinkItem({ label: t('sidebar_referrals'), href: '/dashboard/referrals', icon: Users }, false, false)}
                {accountItems.map((item) => renderLinkItem(item, false, false))}
                {renderLinkItem({ label: t('sidebar_support'), href: '/dashboard/support', icon: Headset }, false, false)}
              </div>
            </div>

            <div className="p-3 border-t border-slate-200 dark:border-[#2a2342] space-y-2">
              <AppLink
                href="/dashboard/profile"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-2.5 p-2 rounded-lg border border-slate-200 dark:border-[#2a2342] bg-slate-50 dark:bg-[#1a1528]"
              >
                <UserAvatar
                  avatarUrl={avatarSrc}
                  displayName={displayName}
                  sizeClass="w-7 h-7"
                  className="border border-[#8a2be2]/40"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold truncate text-slate-900 dark:text-[#f5f7ff]">
                    {displayName}
                  </p>
                  <p className="text-[10px] text-[#7c3aed] dark:text-[#c084fc]">{availableInr} · Profile</p>
                </div>
              </AppLink>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-semibold rounded-lg border border-rose-200 dark:border-[#e74c3c]/30 bg-rose-50 dark:bg-[#e74c3c]/10 text-rose-600 dark:text-[#e74c3c]"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
          <button
            type="button"
            aria-label="Close mobile overlay"
            className="flex-1"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile dashboard navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-white dark:bg-[#120e1f] border-t border-slate-200 dark:border-[#2a2342] grid grid-cols-5"
      >
        {[
          { label: 'Stats', href: '/dashboard', icon: LayoutDashboard },
          { label: 'Links', href: '/dashboard/links', icon: Link2 },
          { label: 'Upload', href: '/dashboard/upload', icon: FileUp },
          { label: 'API', href: '/dashboard/developer', icon: Code2 },
          { label: 'Payouts', href: '/dashboard/withdrawals', icon: Wallet },
        ].map((m) => {
          const Icon = m.icon;
          const active = pathname === m.href;
          return (
            <AppLink
              key={m.href}
              href={m.href}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                active ? 'text-[#8a2be2] dark:text-[#c084fc]' : 'text-slate-500 dark:text-[#8b849b]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{m.label}</span>
            </AppLink>
          );
        })}
      </nav>

      <PayoutCelebrationModal
        notification={pendingCelebration}
        onDismiss={(id) => void handleDismissCelebration(id)}
      />
    </div>
  );
}
