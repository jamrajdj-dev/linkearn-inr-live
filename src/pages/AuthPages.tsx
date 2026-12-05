import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  AtSign,
  Bolt,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  User,
  Users,
} from 'lucide-react';
import { useAuth } from '../lib/authContext';
import { getCurrencyMeta } from '../lib/core/economics';
import { apiFetch } from '../lib/sessionMemory';
import { AppLink, useRouter } from '../lib/router';
import { BrandLogo, isBuiltinBrandLockup } from '../components/BrandLogo';
import { CaptchaWidget } from '../components/CaptchaWidget';
import { MotionCard } from '../components/PageMotion';
import { useToast } from '../components/ToastProvider';

const REMEMBER_IDENTIFIER_KEY = 'linkearn_remember_identifier';

function GoogleBrandIcon({ className = 'w-4 h-4 shrink-0' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

export function LoginPage() {
  const {
    registeredUser,
    isGoogleAdminRedirect,
    clearAdminRedirect,
    loading,
    settings,
    activeCaptcha,
    googleAuth,
    signInWithCredentials,
    signInWithGoogle,
    refreshPublicSettings,
    darkMode,
    toggleDarkMode,
  } = useAuth();
  const currencyMeta = getCurrencyMeta(settings.currency);
  const { navigate } = useRouter();
  const { pushToast } = useToast();

  useEffect(() => {
    void refreshPublicSettings();
  }, [refreshPublicSettings]);

  const [identifier, setIdentifier] = useState(() => {
    try {
      return window.localStorage.getItem(REMEMBER_IDENTIFIER_KEY) || '';
    } catch {
      return '';
    }
  });
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(() => {
    try {
      return Boolean(window.localStorage.getItem(REMEMBER_IDENTIFIER_KEY));
    } catch {
      return false;
    }
  });
  const [totpCode, setTotpCode] = useState('');
  const [needsTwoFactor, setNeedsTwoFactor] = useState(false);
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaResetNonce, setCaptchaResetNonce] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (loading) return;
    if (registeredUser) {
      navigate('/user/dashboard');
      return;
    }
    if (!isGoogleAdminRedirect) return;
    let cancelled = false;
    void apiFetch('/api/admin/me', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (data?.authenticated && data?.admin) {
          navigate('/admin/dashboard');
        } else {
          clearAdminRedirect();
        }
      })
      .catch(() => {
        if (!cancelled) clearAdminRedirect();
      });
    return () => {
      cancelled = true;
    };
  }, [loading, isGoogleAdminRedirect, registeredUser, clearAdminRedirect, navigate]);

  const handleGoogle = async () => {
    setErrorMsg('');
    setSubmitting(true);
    try {
      const result = await signInWithGoogle();
      if (result.isAdmin) {
        pushToast('Signed in via Google. Opening Admin Dashboard.', 'success');
        navigate('/admin/dashboard');
      } else {
        pushToast('Signed in with Google.', 'success');
        navigate('/user/dashboard');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Google sign-in was cancelled or blocked.';
      setErrorMsg(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      try {
        if (rememberMe && identifier.trim()) {
          window.localStorage.setItem(REMEMBER_IDENTIFIER_KEY, identifier.trim());
        } else {
          window.localStorage.removeItem(REMEMBER_IDENTIFIER_KEY);
        }
      } catch {
        // Ignore storage limitations
      }

      const authRes = await signInWithCredentials(
        identifier,
        password,
        rememberMe,
        needsTwoFactor ? totpCode : undefined,
        captchaToken || undefined
      );
      if (authRes.requiresTwoFactor) {
        setNeedsTwoFactor(true);
        setCaptchaResetNonce((n) => n + 1);
        setErrorMsg(authRes.error || 'Enter your 6-digit authenticator 2FA code.');
        return;
      }
      if (authRes.role === 'ADMIN') {
        pushToast('Signed in. Opening Admin Dashboard.', 'success');
        navigate('/admin/dashboard');
      } else {
        pushToast(`Welcome back, ${authRes.user?.fullName || 'Publisher'}.`, 'success');
        navigate('/user/dashboard');
      }
    } catch (err: unknown) {
      setCaptchaResetNonce((n) => n + 1);
      setErrorMsg(err instanceof Error ? err.message : 'Invalid email/username or password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative overflow-hidden min-h-screen flex flex-col justify-between px-4 py-6 sm:px-6 bg-gradient-to-br from-slate-50 via-violet-50/45 to-sky-50/60 dark:from-[#080511] dark:via-[#120b29] dark:to-[#071124]">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="le-orb-float absolute -top-28 -left-24 w-80 h-80 sm:w-[480px] sm:h-[480px] rounded-full blur-3xl bg-gradient-to-br from-[#8a2be2]/28 via-[#d946ef]/18 to-transparent dark:from-[#8a2be2]/42 dark:via-[#c026d3]/26 dark:to-transparent" />
        <div className="le-orb-float-alt absolute top-1/4 -right-28 w-80 h-80 sm:w-[440px] sm:h-[440px] rounded-full blur-3xl bg-gradient-to-bl from-[#00d2ff]/26 via-[#3977ff]/20 to-transparent dark:from-[#00d2ff]/36 dark:via-[#3977ff]/28 dark:to-transparent" />
        <div className="le-ambient-aurora absolute -bottom-24 left-1/2 -translate-x-1/2 w-[520px] h-64 rounded-full blur-3xl bg-gradient-to-t from-[#2ecc71]/16 via-[#00d2ff]/12 to-transparent dark:from-[#2ecc71]/22 dark:via-[#00d2ff]/16 dark:to-transparent" />
      </div>

      {/* Top Floating Navigation Bar */}
      <div className="relative z-10 max-w-6xl w-full mx-auto flex items-center justify-between gap-3">
        <AppLink
          href="/"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-[#2a2342] bg-white/85 dark:bg-[#161126]/85 backdrop-blur-md text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#8a2be2]/45 hover:shadow-md hover:shadow-[#8a2be2]/10 transition-all"
        >
          <span>← Return Home</span>
        </AppLink>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleDarkMode}
            aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-[#2a2342] bg-white/85 dark:bg-[#161126]/85 backdrop-blur-md text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#3977ff]/50 transition-colors"
          >
            {darkMode ? 'Light' : 'Dark'}
          </button>
          <AppLink
            href="/signup"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#8a2be2]/40 bg-gradient-to-r from-[#8a2be2]/15 to-[#3977ff]/15 dark:from-[#8a2be2]/25 dark:to-[#00d2ff]/20 text-xs font-semibold text-[#7c3aed] dark:text-[#d8b4fe] hover:border-[#00d2ff]/60 hover:shadow-md hover:shadow-[#8a2be2]/20 transition-all"
          >
            <span>Sign Up Free →</span>
          </AppLink>
        </div>
      </div>

      {/* Centered Login Console Card */}
      <div className="relative z-10 w-full max-w-[430px] mx-auto my-8 space-y-6">
        <MotionCard
          highlight
          className="le-neon-frame bg-white/92 dark:bg-[#161126]/90 backdrop-blur-xl border border-slate-200 dark:border-[#352b54] rounded-2xl p-8 sm:p-9 space-y-6"
        >
          <div className="text-center space-y-2.5">
            <BrandLogo
              logoUrl={settings.logoUrl}
              siteName={settings.siteName || 'LinkEarn'}
              heightClass="h-11 sm:h-12"
              className="mx-auto"
            />
            {isBuiltinBrandLockup(settings.logoUrl, settings.siteName || 'LinkEarn') ? (
              <h1 className="sr-only">{settings.siteName || 'LinkEarn'}</h1>
            ) : (
              <h1
                className="font-display text-2xl sm:text-3xl font-extrabold tracking-[0.02em] bg-gradient-to-r from-[#7c3aed] via-[#3977ff] to-[#0ea5e9] dark:from-[#e9d5ff] dark:via-[#60a5fa] dark:to-[#22d3ee] bg-clip-text text-transparent"
                style={{ fontKerning: 'none' }}
              >
                {settings.siteName || 'LinkEarn'}
              </h1>
            )}
            <p className="text-xs text-slate-600 dark:text-[#9c94b3] leading-relaxed">
              Welcome back. Sign in to manage your short links, uploads, and {currencyMeta.code} payouts.
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label
                htmlFor="login-identifier"
                className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-[#9c94b3] mb-1.5"
              >
                Username or Email Address
              </label>
              <div className="le-input-glow flex items-center h-11 px-3.5 rounded-lg border border-slate-300 dark:border-[#2f264d] bg-slate-50/90 dark:bg-[#100c1c]">
                <User className="w-4 h-4 text-[#7c3aed] dark:text-[#c084fc] mr-2.5 shrink-0" />
                <input
                  id="login-identifier"
                  type="text"
                  required
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="username or email@example.com"
                  className="w-full bg-transparent text-sm text-slate-900 dark:text-[#f5f7ff] placeholder:text-slate-400 dark:placeholder:text-[#8b849b]/70 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-[#9c94b3] mb-1.5"
              >
                Password
              </label>
              <div className="le-input-glow flex items-center h-11 px-3.5 rounded-lg border border-slate-300 dark:border-[#2f264d] bg-slate-50/90 dark:bg-[#100c1c]">
                <Lock className="w-4 h-4 text-[#3977ff] dark:text-[#60a5fa] mr-2.5 shrink-0" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full bg-transparent text-sm text-slate-900 dark:text-[#f5f7ff] placeholder:text-slate-400 dark:placeholder:text-[#8b849b]/70 focus:outline-none"
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((v) => !v)}
                  className="ml-2 text-slate-400 hover:text-slate-700 dark:text-[#8b849b] dark:hover:text-white"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-[#9c94b3]">
              <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 dark:border-[#2a2342] bg-white dark:bg-[#120e1f] accent-[#8a2be2]"
                />
                <span>Remember me</span>
              </label>
              <AppLink
                href="/forgot-password"
                className="text-[#7c3aed] dark:text-[#c084fc] font-medium hover:underline"
              >
                Forgot password?
              </AppLink>
            </div>

            {needsTwoFactor && (
              <div>
                <label
                  htmlFor="login-totp"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-[#7c3aed] dark:text-[#c084fc] mb-1.5"
                >
                  Authenticator 2FA Code (6 digits)
                </label>
                <div className="le-input-glow flex items-center h-11 px-3.5 rounded-lg border border-[#8a2be2] bg-slate-50/90 dark:bg-[#100c1c]">
                  <KeyRound className="w-4 h-4 text-[#8a2be2] mr-2.5 shrink-0" />
                  <input
                    id="login-totp"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    placeholder="123456"
                    className="w-full bg-transparent text-sm font-mono tracking-widest text-slate-900 dark:text-[#f5f7ff] focus:outline-none"
                  />
                </div>
              </div>
            )}

            {activeCaptcha && (
              <CaptchaWidget
                activeCaptcha={activeCaptcha}
                onToken={setCaptchaToken}
                resetNonce={captchaResetNonce}
                action="login"
                darkMode={darkMode}
              />
            )}

            {errorMsg && (
              <p role="alert" className="text-xs text-[#dc2626] dark:text-[#f87171] leading-relaxed">
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting || (activeCaptcha?.providerId === 'turnstile' && !captchaToken)}
              className="le-btn-shine le-gradient-flow w-full h-11 rounded-lg bg-gradient-to-r from-[#8a2be2] via-[#3977ff] to-[#00d2ff] hover:opacity-95 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-lg shadow-[#8a2be2]/30"
            >
              <span>{submitting ? 'Signing in...' : 'Access Dashboard'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {googleAuth.enabled && (
            <>
              <div className="flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200 dark:bg-[#2a2342]" />
                <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-[#8b849b] whitespace-nowrap shrink-0">
                  or continue with
                </span>
                <div className="h-px flex-1 bg-slate-200 dark:bg-[#2a2342]" />
              </div>

              <button
                type="button"
                onClick={handleGoogle}
                disabled={submitting}
                className="w-full h-11 flex items-center justify-center gap-2.5 rounded-lg border border-slate-300 dark:border-[#2f264d] bg-white dark:bg-[#100c1c] hover:bg-slate-50 dark:hover:bg-[#1f1836] hover:border-[#16a36a]/50 dark:hover:border-[#2ecc71]/50 text-sm font-semibold text-slate-800 dark:text-[#f5f7ff] transition-all"
              >
                <GoogleBrandIcon className="w-4 h-4 shrink-0" />
                <span>Continue with Google</span>
              </button>
            </>
          )}

          <div className="text-center">
            <p className="text-xs text-slate-600 dark:text-[#9c94b3]">
              Don&apos;t have an account?{' '}
              <AppLink
                href="/signup"
                className="text-[#7c3aed] dark:text-[#c084fc] font-semibold hover:underline"
              >
                Register now
              </AppLink>
            </p>
          </div>
        </MotionCard>
      </div>

      {/* 4 Platform Highlight Feature Tiles */}
      <div className="relative z-10 max-w-3xl w-full mx-auto pb-2 grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          {
            label: `${currencyMeta.label} Payouts`,
            icon: Users,
            color: 'text-[#7c3aed] dark:text-[#d8b4fe]',
            chip: 'bg-[#8a2be2]/12 dark:bg-[#8a2be2]/22 shadow-sm shadow-[#8a2be2]/25',
          },
          {
            label: '10s Safety Gate',
            icon: Link2,
            color: 'text-[#0284c7] dark:text-[#38bdf8]',
            chip: 'bg-[#0ea5e9]/12 dark:bg-[#00d2ff]/20 shadow-sm shadow-[#00d2ff]/25',
          },
          {
            label: 'Anti-Fraud Guard',
            icon: ShieldCheck,
            color: 'text-[#16a36a] dark:text-[#4ade80]',
            chip: 'bg-[#16a36a]/12 dark:bg-[#2ecc71]/20 shadow-sm shadow-[#2ecc71]/25',
          },
          {
            label: 'UPI & Bank Ready',
            icon: Bolt,
            color: 'text-[#d97706] dark:text-[#fbbf24]',
            chip: 'bg-[#d97706]/12 dark:bg-[#f1c40f]/20 shadow-sm shadow-[#f1c40f]/25',
          },
        ].map((tile, idx) => {
          const Icon = tile.icon;
          return (
            <MotionCard
              key={tile.label}
              delay={0.05 + idx * 0.04}
              className="le-glow-card flex flex-col items-center justify-center gap-2 py-3.5 px-3 rounded-xl border border-slate-200 dark:border-[#2a2342] bg-white/85 dark:bg-[#161126]/85 backdrop-blur-md text-center"
            >
              <span className={`w-8 h-8 rounded-lg inline-flex items-center justify-center ${tile.chip}`}>
                <Icon className={`w-4 h-4 ${tile.color}`} />
              </span>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-700 dark:text-[#d5d0e6]">
                {tile.label}
              </span>
            </MotionCard>
          );
        })}
      </div>
    </div>
  );
}

export function RegisterPage() {
  const {
    registeredUser,
    loading,
    settings,
    activeCaptcha,
    googleAuth,
    darkMode,
    signInWithGoogle,
    registerWithCredentials,
    refreshPublicSettings,
  } = useAuth();
  const currencyMeta = getCurrencyMeta(settings.currency);
  const { navigate, search } = useRouter();
  const { pushToast } = useToast();

  useEffect(() => {
    void refreshPublicSettings();
  }, [refreshPublicSettings]);

  const initialRef = new URLSearchParams(search).get('ref') || '';
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [referralCode, setReferralCode] = useState(initialRef);
  const [showReferralInput, setShowReferralInput] = useState(Boolean(initialRef));
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaResetNonce, setCaptchaResetNonce] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [pendingNotice, setPendingNotice] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!loading && registeredUser) {
      navigate('/user/dashboard');
    }
  }, [loading, registeredUser, navigate]);

  const handleGoogle = async () => {
    setErrorMsg('');
    setSubmitting(true);
    try {
      const result = await signInWithGoogle(referralCode);
      if (result.isAdmin) {
        pushToast('Signed in via Google. Opening Admin Dashboard.', 'success');
        navigate('/admin/dashboard');
      } else {
        pushToast('Account created and signed in.', 'success');
        navigate('/user/dashboard');
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Google sign-up failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (settings.maintenanceMode) {
      setErrorMsg('Platform is under scheduled maintenance. New registrations are temporarily paused.');
      return;
    }
    if (!settings.registrationEnabled) {
      setErrorMsg('New registrations are currently paused.');
      return;
    }
    if (fullName.trim().length < 2) {
      setErrorMsg('Please enter your full name.');
      return;
    }
    if (username.trim().length < 3) {
      setErrorMsg('Username must be at least 3 characters.');
      return;
    }
    if (mobileNumber.trim().length < 10) {
      setErrorMsg('Please enter a valid 10-digit Indian mobile number.');
      return;
    }
    if (password.length < 8) {
      setErrorMsg('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Password and Confirm Password do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await registerWithCredentials({
        fullName: fullName.trim(),
        username: username.trim().toLowerCase(),
        email: email.trim().toLowerCase(),
        mobileNumber: mobileNumber.trim(),
        password,
        confirmPassword,
        referralCode: referralCode.trim() || undefined,
        captchaToken: captchaToken || undefined,
      });
      if (res.pendingApproval) {
        setPendingNotice(true);
        pushToast('Account registered. Pending administrator approval.', 'info');
      } else {
        pushToast('Publisher account created. Welcome to LinkEarn.', 'success');
        navigate('/user/dashboard');
      }
    } catch (err: unknown) {
      setCaptchaResetNonce((n) => n + 1);
      setErrorMsg(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative overflow-hidden min-h-[calc(100vh-4rem)] flex flex-col items-center justify-center px-4 py-10 bg-gradient-to-br from-slate-50 via-violet-50/45 to-sky-50/60 dark:from-[#080511] dark:via-[#120b29] dark:to-[#071124]">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="le-orb-float absolute -top-24 -left-24 w-80 h-80 sm:w-[440px] sm:h-[440px] rounded-full blur-3xl bg-gradient-to-br from-[#8a2be2]/26 via-[#d946ef]/16 to-transparent dark:from-[#8a2be2]/38 dark:via-[#c026d3]/24 dark:to-transparent" />
        <div className="le-orb-float-alt absolute bottom-0 -right-24 w-80 h-80 sm:w-[420px] sm:h-[420px] rounded-full blur-3xl bg-gradient-to-tl from-[#00d2ff]/24 via-[#3977ff]/18 to-transparent dark:from-[#00d2ff]/32 dark:via-[#3977ff]/24 dark:to-transparent" />
      </div>

      <MotionCard
        highlight
        className="le-neon-frame relative z-10 w-full max-w-lg bg-white/92 dark:bg-[#161126]/90 backdrop-blur-xl border border-slate-200 dark:border-[#352b54] rounded-2xl p-7 sm:p-8 space-y-5"
      >
        <div className="text-center space-y-2.5">
          <BrandLogo
            logoUrl={settings.logoUrl}
            siteName={settings.siteName || 'LinkEarn'}
            heightClass="h-10 sm:h-11"
            className="mx-auto"
          />
          <h1 className="font-display text-2xl font-bold bg-gradient-to-r from-[#7c3aed] via-[#3977ff] to-[#0ea5e9] dark:from-[#e9d5ff] dark:via-[#60a5fa] dark:to-[#22d3ee] bg-clip-text text-transparent">
            Create Publisher Account
          </h1>
          <p className="text-xs text-slate-600 dark:text-[#9c94b3]">
            Shorten URLs, upload files to short links, and earn {currencyMeta.code} payouts via UPI &amp; Bank.
          </p>
        </div>

        {settings.maintenanceMode && (
          <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200">
            Platform is under scheduled maintenance. New account creation is temporarily paused while existing short links remain active.
          </div>
        )}

        {!settings.registrationEnabled && !settings.maintenanceMode && (
          <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200">
            New user registration is currently paused.
          </div>
        )}

        {pendingNotice ? (
          <div className="p-5 rounded-xl bg-emerald-50 dark:bg-[#2ecc71]/15 border border-emerald-200 dark:border-[#2ecc71]/35 text-sm text-emerald-900 dark:text-emerald-200 space-y-3 text-center">
            <CheckCircle2 className="w-8 h-8 mx-auto text-[#16a36a] dark:text-[#2ecc71]" />
            <p className="font-semibold">Registration Submitted</p>
            <p className="text-xs leading-relaxed">
              Your account is pending administrator activation. Once approved, sign in using your username or email.
            </p>
            <AppLink
              href="/login"
              className="inline-flex items-center px-4 py-2 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white text-xs font-semibold"
            >
              Go to Sign In
            </AppLink>
          </div>
        ) : (
          <>
            {googleAuth.enabled && (
              <>
                <button
                  type="button"
                  onClick={handleGoogle}
                  disabled={submitting || !settings.registrationEnabled || settings.maintenanceMode}
                  className="w-full h-11 flex items-center justify-center gap-2.5 rounded-lg border border-slate-300 dark:border-[#2f264d] bg-white dark:bg-[#100c1c] hover:bg-slate-50 dark:hover:bg-[#1f1836] disabled:opacity-50 text-sm font-semibold text-slate-800 dark:text-[#f5f7ff] transition-colors"
                >
                  <GoogleBrandIcon className="w-4 h-4 shrink-0" />
                  <span>Continue with Google</span>
                </button>

                <div className="flex items-center gap-3">
                  <div className="h-px flex-1 bg-slate-200 dark:bg-[#2a2342]" />
                  <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-[#8b849b] whitespace-nowrap shrink-0">
                    or register with your details
                  </span>
                  <div className="h-px flex-1 bg-slate-200 dark:bg-[#2a2342]" />
                </div>
              </>
            )}

            <form onSubmit={handleRegister} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="reg-fullname" className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-[#9c94b3] mb-1">
                    Full Name *
                  </label>
                  <div className="le-input-glow flex items-center h-10 px-3 rounded-lg border border-slate-300 dark:border-[#2f264d] bg-slate-50/90 dark:bg-[#100c1c]">
                    <User className="w-4 h-4 text-[#7c3aed] dark:text-[#c084fc] mr-2 shrink-0" />
                    <input
                      id="reg-fullname"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Aarav Sharma"
                      className="w-full bg-transparent text-sm text-slate-900 dark:text-[#f5f7ff] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="reg-username" className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-[#9c94b3] mb-1">
                    Username *
                  </label>
                  <div className="le-input-glow flex items-center h-10 px-3 rounded-lg border border-slate-300 dark:border-[#2f264d] bg-slate-50/90 dark:bg-[#100c1c]">
                    <AtSign className="w-4 h-4 text-[#0ea5e9] dark:text-[#38bdf8] mr-2 shrink-0" />
                    <input
                      id="reg-username"
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                      placeholder="aarav_links"
                      className="w-full bg-transparent text-sm font-mono text-slate-900 dark:text-[#f5f7ff] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="reg-email" className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-[#9c94b3] mb-1">
                    Email Address *
                  </label>
                  <div className="le-input-glow flex items-center h-10 px-3 rounded-lg border border-slate-300 dark:border-[#2f264d] bg-slate-50/90 dark:bg-[#100c1c]">
                    <Mail className="w-4 h-4 text-[#3977ff] dark:text-[#60a5fa] mr-2 shrink-0" />
                    <input
                      id="reg-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full bg-transparent text-sm text-slate-900 dark:text-[#f5f7ff] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="reg-mobile" className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-[#9c94b3] mb-1">
                    Mobile Number *
                  </label>
                  <div className="le-input-glow flex items-center h-10 px-3 rounded-lg border border-slate-300 dark:border-[#2f264d] bg-slate-50/90 dark:bg-[#100c1c]">
                    <Phone className="w-4 h-4 text-[#16a36a] dark:text-[#2ecc71] mr-2 shrink-0" />
                    <input
                      id="reg-mobile"
                      type="tel"
                      required
                      value={mobileNumber}
                      onChange={(e) => setMobileNumber(e.target.value)}
                      placeholder="+91 9876543210"
                      className="w-full bg-transparent text-sm font-mono text-slate-900 dark:text-[#f5f7ff] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="reg-password" className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-[#9c94b3] mb-1">
                    Password (8+ chars) *
                  </label>
                  <div className="le-input-glow flex items-center h-10 px-3 rounded-lg border border-slate-300 dark:border-[#2f264d] bg-slate-50/90 dark:bg-[#100c1c]">
                    <Lock className="w-4 h-4 text-slate-400 dark:text-[#8b849b] mr-2 shrink-0" />
                    <input
                      id="reg-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Upper, lower & number"
                      className="w-full bg-transparent text-sm text-slate-900 dark:text-[#f5f7ff] focus:outline-none"
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      onClick={() => setShowPassword((v) => !v)}
                      className="ml-1.5 text-slate-400 hover:text-slate-700 dark:text-[#8b849b] dark:hover:text-white"
                    >
                      {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="reg-confirm-password" className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-[#9c94b3] mb-1">
                    Confirm Password *
                  </label>
                  <div className="le-input-glow flex items-center h-10 px-3 rounded-lg border border-slate-300 dark:border-[#2f264d] bg-slate-50/90 dark:bg-[#100c1c]">
                    <Lock className="w-4 h-4 text-slate-400 dark:text-[#8b849b] mr-2 shrink-0" />
                    <input
                      id="reg-confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full bg-transparent text-sm text-slate-900 dark:text-[#f5f7ff] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {showReferralInput ? (
                <div>
                  <label htmlFor="reg-ref" className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-[#9c94b3] mb-1">
                    Referral Code (optional)
                  </label>
                  <input
                    id="reg-ref"
                    type="text"
                    value={referralCode}
                    onChange={(e) => setReferralCode(e.target.value)}
                    placeholder="LEABC123"
                    className="le-input-glow w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-[#2f264d] bg-slate-50/90 dark:bg-[#100c1c] text-sm font-mono uppercase text-slate-900 dark:text-[#f5f7ff] focus:outline-none"
                  />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowReferralInput(true)}
                  className="text-xs font-medium text-[#7c3aed] dark:text-[#c084fc] hover:underline"
                >
                  Have a referral code?
                </button>
              )}

              {activeCaptcha && (
                <CaptchaWidget
                  activeCaptcha={activeCaptcha}
                  onToken={setCaptchaToken}
                  resetNonce={captchaResetNonce}
                  action="signup"
                  darkMode={darkMode}
                />
              )}

              {errorMsg && (
                <p role="alert" className="text-xs text-[#dc2626] dark:text-[#f87171] leading-relaxed">
                  {errorMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={
                  submitting ||
                  !settings.registrationEnabled ||
                  settings.maintenanceMode ||
                  (activeCaptcha?.providerId === 'turnstile' && !captchaToken)
                }
                className="le-btn-shine le-gradient-flow w-full h-11 rounded-lg bg-gradient-to-r from-[#8a2be2] via-[#3977ff] to-[#00d2ff] hover:opacity-95 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-lg shadow-[#8a2be2]/30"
              >
                <span>{submitting ? 'Creating Account...' : 'Create Publisher Account'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </>
        )}

        <p className="text-xs text-center text-slate-600 dark:text-[#9c94b3]">
          Already registered?{' '}
          <AppLink href="/login" className="text-[#7c3aed] dark:text-[#c084fc] font-semibold hover:underline">
            Sign in
          </AppLink>
        </p>
      </MotionCard>
    </div>
  );
}

export function ForgotPasswordPage() {
  const { settings, sendResetEmail } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [sent, setSent] = useState(false);
  const [emailDispatched, setEmailDispatched] = useState(false);
  const [serverNote, setServerNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: identifier.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Could not initiate password reset.');
        return;
      }
      let dispatched = Boolean(data.emailDispatched);
      if (!dispatched && identifier.includes('@')) {
        try {
          await sendResetEmail(identifier);
          dispatched = true;
        } catch {
          // Ignore Firebase client fallback error if user exists only in local vault
        }
      }
      setEmailDispatched(dispatched);
      setServerNote(
        dispatched
          ? 'Password reset instructions have been sent. Check your inbox and spam folder.'
          : data.message ||
              'Reset request recorded. If email delivery is not configured on this server, ask an admin for a 1-time reset link.'
      );
      setSent(true);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not send reset request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center px-4 py-12 bg-slate-50 dark:bg-[radial-gradient(circle_at_center,#1a153a_0%,#0b0914_100%)]">
      <MotionCard highlight className="w-full max-w-md bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-8 space-y-5 shadow-xl shadow-slate-200/60 dark:shadow-black/40">
        <BrandLogo
          logoUrl={settings.logoUrl}
          siteName={settings.siteName || 'LinkEarn'}
          heightClass="h-9"
        />
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-[#f5f7ff]">Reset Password</h1>
          <p className="mt-1 text-xs text-slate-600 dark:text-[#8b849b]">
            Enter your registered email address or username to receive a password reset link.
          </p>
        </div>

        {sent ? (
          <div className="space-y-4">
            <div
              className={`p-4 rounded-lg border text-sm ${
                emailDispatched
                  ? 'bg-emerald-50 dark:bg-[#2ecc71]/15 border-emerald-200 dark:border-[#2ecc71]/35 text-emerald-900 dark:text-emerald-200'
                  : 'bg-amber-50 dark:bg-[#f1c40f]/15 border-amber-200 dark:border-[#f1c40f]/35 text-amber-900 dark:text-amber-200'
              }`}
            >
              {serverNote}
            </div>
            <AppLink
              href="/reset-password"
              className="block w-full text-center py-2.5 rounded-lg border border-[#8a2be2]/40 bg-[#8a2be2]/10 text-xs font-semibold text-[#7c3aed] dark:text-[#d8b4fe] hover:bg-[#8a2be2]/20"
            >
              Have a reset token or link? Set new password →
            </AppLink>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="reset-identifier" className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-[#8b849b] mb-1.5">
                Email Address or Username
              </label>
              <div className="flex items-center h-11 px-3.5 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] focus-within:border-[#8a2be2]">
                <Mail className="w-4 h-4 text-slate-400 dark:text-[#8b849b] mr-2.5 shrink-0" />
                <input
                  id="reset-identifier"
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="username or email@example.com"
                  className="w-full bg-transparent text-sm text-slate-900 dark:text-[#f5f7ff] focus:outline-none"
                />
              </div>
            </div>
            {errorMsg && <p role="alert" className="text-xs text-[#dc2626] dark:text-[#e74c3c]">{errorMsg}</p>}
            <button
              type="submit"
              disabled={submitting}
              className="le-btn-shine w-full h-11 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] hover:opacity-95 disabled:opacity-50 text-white text-sm font-semibold"
            >
              {submitting ? 'Sending...' : 'Send Reset Link'}
            </button>
          </form>
        )}

        <div className="flex items-center justify-between text-xs pt-1">
          <AppLink href="/login" className="text-slate-500 dark:text-[#8b849b] hover:text-slate-900 dark:hover:text-white">
            ← Back to Sign In
          </AppLink>
          <AppLink href="/reset-password" className="text-[#7c3aed] dark:text-[#c084fc] font-medium hover:underline">
            Use Reset Token →
          </AppLink>
        </div>
      </MotionCard>
    </div>
  );
}

export function VerifyEmailPage() {
  const { registeredUser, firebaseUser, settings, resendVerification } = useAuth();
  const { pushToast } = useToast();
  const [sending, setSending] = useState(false);
  const isVerified = Boolean(registeredUser?.emailVerified || firebaseUser?.emailVerified);
  const displayEmail = registeredUser?.email || firebaseUser?.email || 'your email address';

  const handleResend = async () => {
    setSending(true);
    try {
      await resendVerification();
      pushToast('Verification email sent.', 'success');
    } catch (err: unknown) {
      pushToast(err instanceof Error ? err.message : 'Unable to send verification email.', 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center px-4 py-12 bg-slate-50 dark:bg-[radial-gradient(circle_at_center,#1a153a_0%,#0b0914_100%)]">
      <MotionCard highlight className="w-full max-w-md bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-8 space-y-5 text-center shadow-xl shadow-slate-200/60 dark:shadow-black/40">
        <BrandLogo
          logoUrl={settings.logoUrl}
          siteName={settings.siteName || 'LinkEarn'}
          heightClass="h-9"
          className="mx-auto"
        />
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-[#f5f7ff]">
          {isVerified ? 'Email Verified' : 'Account Ready'}
        </h1>
        <p className="text-sm text-slate-600 dark:text-[#8b849b]">
          {isVerified
            ? `Your email address is confirmed. You have full access to ${settings.siteName || 'LinkEarn'}.`
            : `Your publisher account (${displayEmail}) is active. You can begin shortening links and managing payouts right away.`}
        </p>

        {!isVerified && firebaseUser && (
          <button
            type="button"
            onClick={handleResend}
            disabled={sending}
            className="le-btn-shine w-full h-11 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] hover:opacity-95 disabled:opacity-50 text-white text-sm font-semibold"
          >
            {sending ? 'Sending...' : 'Resend Verification Email'}
          </button>
        )}

        <AppLink
          href={registeredUser || firebaseUser ? '/dashboard' : '/login'}
          className="inline-block text-sm font-medium text-[#7c3aed] dark:text-[#a855f7] hover:underline"
        >
          {registeredUser || firebaseUser ? 'Go to Dashboard' : 'Return to Sign In'}
        </AppLink>
      </MotionCard>
    </div>
  );
}

export function ResetPasswordPage() {
  const { settings } = useAuth();
  const { search, navigate } = useRouter();
  const { pushToast } = useToast();
  const params = new URLSearchParams(search);
  const urlResetToken = params.get('token') || '';
  const oobCode = params.get('oobCode') || '';

  const [manualToken, setManualToken] = useState(urlResetToken);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfPw, setShowConfPw] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (urlResetToken) {
      setManualToken(urlResetToken);
    }
  }, [urlResetToken]);

  const effectiveToken = manualToken.trim();

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!effectiveToken && !oobCode) {
      setErrorMsg('Enter the reset token or open the full reset link sent to you.');
      return;
    }
    if (newPassword.length < 8) {
      setErrorMsg('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      if (effectiveToken) {
        const res = await fetch('/api/auth/reset-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: effectiveToken, newPassword, confirmPassword }),
        });
        const data = await res.json();
        if (!res.ok) {
          setErrorMsg(data.error || 'Unable to complete password reset.');
          return;
        }
      } else {
        const { confirmPasswordReset } = await import('firebase/auth');
        const { auth } = await import('../lib/firebase');
        await confirmPasswordReset(auth, oobCode, newPassword);
      }
      setDone(true);
      pushToast('Password reset complete. You can now sign in.', 'success');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to complete password reset.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center px-4 py-12 bg-slate-50 dark:bg-[radial-gradient(circle_at_center,#1a153a_0%,#0b0914_100%)]">
      <MotionCard highlight className="w-full max-w-md bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-8 space-y-5 shadow-xl shadow-slate-200/60 dark:shadow-black/40">
        <BrandLogo
          logoUrl={settings.logoUrl}
          siteName={settings.siteName || 'LinkEarn'}
          heightClass="h-9"
        />
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-[#f5f7ff]">
            Set New Password
          </h1>
          <p className="mt-1 text-xs text-slate-600 dark:text-[#8b849b]">
            Complete your password reset using your single-use verification link or reset token.
          </p>
        </div>

        {done ? (
          <div className="space-y-4">
            <div className="p-4 rounded-lg bg-emerald-50 dark:bg-[#2ecc71]/15 border border-emerald-200 dark:border-[#2ecc71]/40 text-sm text-emerald-900 dark:text-emerald-200">
              Your password has been updated cleanly.
            </div>
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="w-full h-11 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white text-sm font-semibold"
            >
              Continue to Sign In
            </button>
          </div>
        ) : (
          <form onSubmit={handleReset} className="space-y-4">
            {!urlResetToken && !oobCode && (
              <div>
                <label htmlFor="rp-token" className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-[#8b849b] mb-1.5">
                  Reset Token
                </label>
                <div className="flex items-center h-10 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]">
                  <KeyRound className="w-4 h-4 text-slate-400 mr-2 shrink-0" />
                  <input
                    id="rp-token"
                    type="text"
                    required
                    value={manualToken}
                    onChange={(e) => setManualToken(e.target.value)}
                    placeholder="Paste your 1-time reset token"
                    className="w-full bg-transparent text-sm font-mono text-slate-900 dark:text-[#f5f7ff] focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="rp-pass" className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-[#8b849b] mb-1.5">
                New Password
              </label>
              <div className="relative">
                <input
                  id="rp-pass"
                  type={showNewPw ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Create strong password"
                  className="w-full h-10 pl-3 pr-10 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-sm text-slate-900 dark:text-[#f5f7ff]"
                />
                <button
                  type="button"
                  aria-label={showNewPw ? 'Hide new password' : 'Show new password'}
                  onClick={() => setShowNewPw((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  {showNewPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-[#8b849b]">
                At least 8 characters with uppercase, lowercase, and a number or symbol.
              </p>
            </div>

            <div>
              <label htmlFor="rp-confirm" className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-[#8b849b] mb-1.5">
                Confirm New Password
              </label>
              <div className="relative">
                <input
                  id="rp-confirm"
                  type={showConfPw ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repeat new password"
                  className="w-full h-10 pl-3 pr-10 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-sm text-slate-900 dark:text-[#f5f7ff]"
                />
                <button
                  type="button"
                  aria-label={showConfPw ? 'Hide confirm password' : 'Show confirm password'}
                  onClick={() => setShowConfPw((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  {showConfPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {errorMsg && (
              <p role="alert" className="text-xs text-[#dc2626] dark:text-[#e74c3c]">
                {errorMsg}
              </p>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="le-btn-shine w-full h-11 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] hover:opacity-95 disabled:opacity-50 text-white text-sm font-semibold"
            >
              {submitting ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        )}

        <AppLink href="/forgot-password" className="block text-xs text-center text-slate-500 dark:text-[#8b849b] hover:text-slate-900 dark:hover:text-white">
          Need a new reset link? Request Reset Email
        </AppLink>
      </MotionCard>
    </div>
  );
}
