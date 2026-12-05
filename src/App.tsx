import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AuthProvider, useAuth } from './lib/authContext';
import { apiFetch } from './lib/sessionMemory';
import { LanguageProvider } from './lib/core/i18n';
import { RouterProvider, useRouter, AppLink } from './lib/router';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider, useToast } from './components/ToastProvider';
import { usePublicAdSenseConfig } from './lib/adsenseManager';
import { isShortLinkAdRoute } from './lib/core/adRouteGuard';
import { PublicLayout } from './components/PublicLayout';
import { AppShell } from './components/AppShell';
import { clearInjectedPartnerAdScripts } from './components/SiteAdSlot';
import { PublicHome } from './pages/PublicHome';
import {
  AboutPage,
  ContactPage,
  FaqPage,
  FeaturesPage,
  HelpCenterPage,
  HowItWorksPage,
  PolicyPage,
  PricingPage,
} from './pages/PublicPages';
import {
  ForgotPasswordPage,
  LoginPage,
  RegisterPage,
  ResetPasswordPage,
  VerifyEmailPage,
} from './pages/AuthPages';
import { AdminSetupPage } from './pages/AdminAuthPages';
import { RedirectEntryPage } from './pages/redirect/RedirectEntryPage';
import { RedirectStepRoutePage } from './pages/redirect/RedirectStepPages';
import { DownloadLandingPage } from './pages/DownloadLandingPage';
import { DashboardOverview } from './pages/DashboardOverview';
import { CpmTradingDashboardPage } from './pages/CpmTradingDashboardPage';
import { LinksManager } from './pages/LinksManager';
import { UploadCreateLinkPage } from './pages/UploadCreateLinkPage';
import { MyUploadsPage } from './pages/MyUploadsPage';
import { EarningsAndWithdrawals } from './pages/EarningsAndWithdrawals';
import { ReferralsPage } from './pages/ReferralsPage';
import { ProfileAndSecurityPage, SupportPage } from './pages/SupportAndProfile';
import { DeveloperApiPage } from './pages/DeveloperApiPage';
import { QuickLinkGatewayPage, FullPageScriptPage } from './pages/DeveloperToolsPages';
import { AdminPanel } from './pages/AdminPanel';
import type { AdminAccountView } from './types/linkearn';

function ProtectedWorkspace({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const { registeredUser, firebaseUser, loading, isGoogleAdminRedirect } = useAuth();
  const { navigate } = useRouter();

  useEffect(() => {
    if (!loading && !registeredUser && isGoogleAdminRedirect) {
      navigate('/admin/dashboard');
    }
  }, [loading, registeredUser, isGoogleAdminRedirect, navigate]);

  if (loading || (!registeredUser && isGoogleAdminRedirect)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0b0914] text-sm text-slate-600 dark:text-[#9c94b3]">
        {isGoogleAdminRedirect ? 'Opening Admin Dashboard...' : 'Loading workspace...'}
      </div>
    );
  }

  if (!registeredUser && !firebaseUser) {
    return (
      <PublicLayout>
        <div className="max-w-md mx-auto px-4 py-16 text-center space-y-4">
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-[#f5f7ff]">
            Sign in required
          </h1>
          <p className="text-sm text-slate-600 dark:text-[#8b849b]">
            Please sign in to access your LinkEarn publisher workspace.
          </p>
          <AppLink
            href="/login"
            className="inline-flex items-center px-5 py-2.5 text-sm font-semibold text-white bg-gradient-to-r from-[#8a2be2] to-[#3977ff] hover:opacity-95 rounded-lg"
          >
            Go to Sign In
          </AppLink>
        </div>
      </PublicLayout>
    );
  }

  return <AppShell title={title}>{children}</AppShell>;
}

function RedirectTo({ to, label = 'Redirecting...' }: { to: string; label?: string }) {
  const { navigate } = useRouter();
  useEffect(() => {
    navigate(to);
  }, [to, navigate]);
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0b0914] text-sm text-slate-600 dark:text-[#9c94b3]">
      {label}
    </div>
  );
}

function AdminUnauthorizedRedirect() {
  const { registeredUser, firebaseUser, loading, clearAdminRedirect } = useAuth();
  const { navigate } = useRouter();
  const { pushToast } = useToast();
  const redirectedRef = useRef(false);

  useEffect(() => {
    if (loading || redirectedRef.current) return;
    redirectedRef.current = true;
    clearAdminRedirect();
    if (registeredUser || firebaseUser) {
      pushToast('Access denied. Administrator privileges required.', 'error');
      navigate('/user/dashboard');
    } else {
      navigate('/login');
    }
  }, [loading, registeredUser, firebaseUser, clearAdminRedirect, navigate, pushToast]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0b0914] text-sm text-slate-600 dark:text-[#9c94b3]">
      Redirecting...
    </div>
  );
}

function AppRoutes() {
  const { pathname, navigate } = useRouter();
  const { clearAdminRedirect } = useAuth();
  const [vaultAdmin, setVaultAdmin] = useState<AdminAccountView | null>(null);
  const vaultAdminRef = useRef<AdminAccountView | null>(null);
  vaultAdminRef.current = vaultAdmin;
  const [adminChecking, setAdminChecking] = useState(false);
  const [checkedAdminPath, setCheckedAdminPath] = useState<string>('');

  const isAdminSessionRoute = pathname.startsWith('/admin') && pathname !== '/admin/setup';

  const refreshVaultAdmin = useCallback(async (showSpinner = false, targetPath = '') => {
    if (showSpinner) setAdminChecking(true);
    try {
      const res = await apiFetch('/api/admin/me', { credentials: 'include' });
      if (res.ok) {
        const data = await res.json();
        setVaultAdmin(data.authenticated && data.admin ? data.admin : null);
      } else {
        setVaultAdmin(null);
      }
    } catch {
      setVaultAdmin(null);
    } finally {
      if (targetPath) setCheckedAdminPath(targetPath);
      setAdminChecking(false);
    }
  }, []);

  useEffect(() => {
    if (isAdminSessionRoute) {
      void refreshVaultAdmin(vaultAdminRef.current === null, pathname);
    } else {
      setAdminChecking(false);
    }
  }, [isAdminSessionRoute, pathname, refreshVaultAdmin]);

  if (
    pathname.startsWith('/go/') ||
    pathname.startsWith('/r/') ||
    pathname.startsWith('/s/') ||
    pathname.startsWith('/d/')
  ) {
    const code = pathname.replace(/^\/(go|r|s|d)\//, '').split('/')[0] || '';
    return <RedirectEntryPage shortCode={code} />;
  }

  if (pathname.startsWith('/redirect/step/')) {
    const rawStep = pathname.replace(/^\/redirect\/step\//, '').split('/')[0] || '';
    const parsedStep = Number(rawStep);
    if (Number.isInteger(parsedStep) && parsedStep >= 1 && parsedStep <= 8) {
      return <RedirectStepRoutePage stepNumber={parsedStep} />;
    }
  }

  if (pathname.startsWith('/download/') || pathname.startsWith('/redirect/final/')) {
    const code = pathname.replace(/^\/(download|redirect\/final)\//, '').split('/')[0] || '';
    return (
      <PublicLayout>
        <DownloadLandingPage shortCode={code} />
      </PublicLayout>
    );
  }

  if (pathname === '/login') {
    return <LoginPage />;
  }

  if (pathname === '/admin/setup') {
    return <AdminSetupPage />;
  }

  if (pathname === '/admin/login') {
    if (adminChecking || (vaultAdmin === null && checkedAdminPath !== pathname)) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0b0914] text-sm text-slate-600 dark:text-[#9c94b3]">
          Checking session...
        </div>
      );
    }
    if (vaultAdmin) {
      return <RedirectTo to="/admin/dashboard" label="Opening Admin Dashboard..." />;
    }
    return <RedirectTo to="/login" label="Redirecting to Sign In..." />;
  }

  if (pathname.startsWith('/admin')) {
    if (adminChecking || (vaultAdmin === null && checkedAdminPath !== pathname)) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0b0914] text-sm text-slate-600 dark:text-[#9c94b3]">
          Verifying administrator session...
        </div>
      );
    }
    if (!vaultAdmin) {
      return <AdminUnauthorizedRedirect />;
    }
    return (
      <AdminPanel
        vaultAdmin={vaultAdmin}
        onAdminLoggedOut={() => {
          setVaultAdmin(null);
          setCheckedAdminPath('');
          clearAdminRedirect();
          navigate('/login');
        }}
      />
    );
  }

  const workspacePath =
    pathname === '/user/dashboard'
      ? '/dashboard'
      : pathname.startsWith('/user/dashboard/')
      ? pathname.replace('/user/dashboard', '/dashboard')
      : pathname;

  if (workspacePath === '/dashboard') {
    return (
      <ProtectedWorkspace title="Statistics Overview">
        <DashboardOverview />
      </ProtectedWorkspace>
    );
  }
  if (workspacePath === '/dashboard/links') {
    return (
      <ProtectedWorkspace title="URL Shortener & Links">
        <LinksManager />
      </ProtectedWorkspace>
    );
  }
  if (workspacePath === '/dashboard/upload') {
    return (
      <ProtectedWorkspace title="Upload & Create Short Link">
        <UploadCreateLinkPage />
      </ProtectedWorkspace>
    );
  }
  if (workspacePath === '/dashboard/uploads') {
    return (
      <ProtectedWorkspace title="My Uploads">
        <MyUploadsPage />
      </ProtectedWorkspace>
    );
  }
  if (workspacePath === '/dashboard/analytics') {
    return (
      <ProtectedWorkspace title="Advanced Analytics">
        <DashboardOverview analyticsMode />
      </ProtectedWorkspace>
    );
  }
  if (workspacePath === '/dashboard/cpm') {
    return (
      <ProtectedWorkspace title="CPM Trading Dashboard">
        <CpmTradingDashboardPage />
      </ProtectedWorkspace>
    );
  }
  if (workspacePath === '/dashboard/earnings') {
    return (
      <ProtectedWorkspace title="Earnings & Financial Ledger">
        <EarningsAndWithdrawals mode="earnings" />
      </ProtectedWorkspace>
    );
  }
  if (workspacePath === '/dashboard/withdrawals') {
    return (
      <ProtectedWorkspace title="Withdraw Funds">
        <EarningsAndWithdrawals mode="withdrawals" />
      </ProtectedWorkspace>
    );
  }
  if (workspacePath === '/dashboard/referrals') {
    return (
      <ProtectedWorkspace title="Affiliate & Referral Network">
        <ReferralsPage />
      </ProtectedWorkspace>
    );
  }
  if (workspacePath === '/dashboard/quick-link') {
    return (
      <ProtectedWorkspace title="Quick Link Direct Gateway">
        <QuickLinkGatewayPage />
      </ProtectedWorkspace>
    );
  }
  if (workspacePath === '/dashboard/full-page-script') {
    return (
      <ProtectedWorkspace title="Full Page Script Automation">
        <FullPageScriptPage />
      </ProtectedWorkspace>
    );
  }
  if (workspacePath === '/dashboard/developer') {
    return (
      <ProtectedWorkspace title="Developer API Hub">
        <DeveloperApiPage />
      </ProtectedWorkspace>
    );
  }
  if (workspacePath === '/dashboard/support') {
    return (
      <ProtectedWorkspace title="Support Suite">
        <SupportPage />
      </ProtectedWorkspace>
    );
  }
  if (workspacePath === '/dashboard/profile') {
    return (
      <ProtectedWorkspace title="Profile Details">
        <ProfileAndSecurityPage section="profile" />
      </ProtectedWorkspace>
    );
  }
  if (workspacePath === '/dashboard/security') {
    return (
      <ProtectedWorkspace title="Password & Security">
        <ProfileAndSecurityPage section="security" />
      </ProtectedWorkspace>
    );
  }

  let publicView: React.ReactNode;
  switch (pathname) {
    case '/':
      publicView = <PublicHome />;
      break;
    case '/about':
      publicView = <AboutPage />;
      break;
    case '/how-it-works':
      publicView = <HowItWorksPage />;
      break;
    case '/features':
      publicView = <FeaturesPage />;
      break;
    case '/pricing':
      publicView = <PricingPage />;
      break;
    case '/contact':
      publicView = <ContactPage />;
      break;
    case '/faq':
      publicView = <FaqPage />;
      break;
    case '/help':
      publicView = <HelpCenterPage />;
      break;
    case '/terms':
      publicView = <PolicyPage type="terms" />;
      break;
    case '/privacy':
      publicView = <PolicyPage type="privacy" />;
      break;
    case '/cookies':
      publicView = <PolicyPage type="cookies" />;
      break;
    case '/publisher-policy':
      publicView = <PolicyPage type="publisher" />;
      break;
    case '/advertiser-policy':
      publicView = <PolicyPage type="advertiser" />;
      break;
    case '/acceptable-use':
      publicView = <PolicyPage type="acceptable-use" />;
      break;
    case '/signup':
    case '/register':
      publicView = <RegisterPage />;
      break;
    case '/forgot-password':
      publicView = <ForgotPasswordPage />;
      break;
    case '/reset-password':
      publicView = <ResetPasswordPage />;
      break;
    case '/verify-email':
      publicView = <VerifyEmailPage />;
      break;
    default:
      publicView = (
        <div className="max-w-lg mx-auto px-4 py-16 text-center space-y-4">
          <h1 className="font-display text-3xl font-bold">Page Not Found</h1>
          <p className="text-sm text-slate-600 dark:text-[#8b849b]">
            The route <span className="font-mono">{pathname}</span> does not exist.
          </p>
          <AppLink
            href="/"
            className="inline-flex items-center px-4 py-2 text-sm font-semibold text-white bg-gradient-to-r from-[#8a2be2] to-[#3977ff] hover:opacity-95 rounded-lg"
          >
            Back to Home
          </AppLink>
        </div>
      );
  }

  return <PublicLayout>{publicView}</PublicLayout>;
}

function AdSenseHeadBoot() {
  const { pathname } = useRouter();
  usePublicAdSenseConfig(pathname);
  useEffect(() => {
    if (!isShortLinkAdRoute(pathname)) {
      clearInjectedPartnerAdScripts();
    }
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <LanguageProvider>
          <AuthProvider>
            <RouterProvider>
              <AdSenseHeadBoot />
              <AppRoutes />
            </RouterProvider>
          </AuthProvider>
        </LanguageProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
