import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowRight, Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../lib/authContext';
import { AppLink, useRouter } from '../../lib/router';
import { BrandLogo, isBuiltinBrandLockup } from '../../components/BrandLogo';
import { CaptchaWidget } from '../../components/CaptchaWidget';
import { GoogleAdSenseSlot } from '../../components/GoogleAdSenseSlot';
import { SiteAdSlot } from '../../components/SiteAdSlot';

export const REDIRECT_FLOW_STORAGE_KEY = 'le_rflow_token';

export function RedirectEntryPage({ shortCode }: { shortCode: string }) {
  const { settings, activeCaptcha, publicSettingsLoaded, darkMode } = useAuth();
  const { navigate } = useRouter();

  const [loading, setLoading] = useState(true);
  const [needsCaptchaChallenge, setNeedsCaptchaChallenge] = useState(false);
  const [requiresPassword, setRequiresPassword] = useState(false);
  const [password, setPassword] = useState('');
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaResetNonce, setCaptchaResetNonce] = useState(0);
  const [submittingPwd, setSubmittingPwd] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const autoStartedRef = useRef(false);
  const startedCodeRef = useRef<string | null>(null);
  const lastResetCodeRef = useRef<string | null>(null);
  const inFlightRef = useRef(false);

  const startRedirectFunnel = useCallback(
    async (pwd?: string, tokenOverride?: string) => {
      if (!shortCode) {
        setErrorMsg('Short link code is missing.');
        setLoading(false);
        return;
      }
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      setErrorMsg('');
      const effectiveToken = tokenOverride ?? captchaToken;
      try {
        const res = await fetch('/api/redirect/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            shortCode,
            password: pwd || undefined,
            captchaToken: effectiveToken || undefined,
          }),
        });
        const data = await res.json().catch(() => ({}));

        if (res.status === 403 && data.requiresPassword) {
          setRequiresPassword(true);
          setNeedsCaptchaChallenge(false);
          if (pwd) {
            setErrorMsg(data.error || 'Incorrect password. Please try again.');
            setCaptchaResetNonce((n) => n + 1);
          }
          setLoading(false);
          return;
        }

        if (!res.ok || !data.redirectTo) {
          if (activeCaptcha) {
            setCaptchaResetNonce((n) => n + 1);
          }
          setErrorMsg(data.error || 'Short link is unavailable or expired.');
          setLoading(false);
          return;
        }

        if (typeof data.flowToken === 'string' && data.flowToken) {
          try {
            window.sessionStorage.setItem(REDIRECT_FLOW_STORAGE_KEY, data.flowToken);
          } catch {
            // HttpOnly cookie handles flow state when storage is unavailable
          }
        }
        navigate(String(data.redirectTo));
      } catch {
        setErrorMsg('Network error starting redirect verification. Please try again.');
        setLoading(false);
      } finally {
        inFlightRef.current = false;
      }
    },
    [navigate, shortCode, captchaToken, activeCaptcha]
  );

  useEffect(() => {
    if (lastResetCodeRef.current !== shortCode) {
      lastResetCodeRef.current = shortCode;
      autoStartedRef.current = false;
      startedCodeRef.current = null;
      inFlightRef.current = false;
      setRequiresPassword(false);
      setPassword('');
      setCaptchaToken('');
      setErrorMsg('');
    }

    if (!publicSettingsLoaded) {
      setLoading(true);
      return;
    }

    if (!activeCaptcha) {
      setNeedsCaptchaChallenge(false);
      if (startedCodeRef.current === shortCode) return;
      startedCodeRef.current = shortCode;
      setLoading(true);
      void startRedirectFunnel();
    } else {
      setNeedsCaptchaChallenge(true);
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shortCode, publicSettingsLoaded, activeCaptcha?.providerId, activeCaptcha?.siteKey]);

  useEffect(() => {
    if (!publicSettingsLoaded || !activeCaptcha || !captchaToken || requiresPassword || autoStartedRef.current) return;
    autoStartedRef.current = true;
    startedCodeRef.current = shortCode;
    setLoading(true);
    setNeedsCaptchaChallenge(false);
    void startRedirectFunnel(undefined, captchaToken);
  }, [shortCode, publicSettingsLoaded, activeCaptcha, captchaToken, requiresPassword, startRedirectFunnel]);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim() || submittingPwd) return;
    setSubmittingPwd(true);
    await startRedirectFunnel(password.trim(), captchaToken);
    setSubmittingPwd(false);
  };

  const handleManualCaptchaContinue = async () => {
    if (activeCaptcha?.providerId === 'turnstile' && !captchaToken) return;
    setLoading(true);
    await startRedirectFunnel(undefined, captchaToken);
  };

  return (
    <div className="min-h-[calc(100vh-8rem)] flex items-center justify-center px-4 py-12 bg-slate-50 dark:bg-[#0b0914]">
      <div className="w-full max-w-md bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-6 sm:p-8 shadow-sm space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandLogo
              logoUrl={settings.logoUrl}
              siteName={settings.siteName || 'LinkEarn'}
              heightClass="h-8 sm:h-9"
            />
            {!isBuiltinBrandLockup(settings.logoUrl, settings.siteName || 'LinkEarn') && (
              <p
                className="font-display text-base font-bold tracking-[0.02em] text-slate-900 dark:text-[#f5f7ff] truncate"
                style={{ fontKerning: 'none' }}
              >
                {settings.siteName || 'LinkEarn'}
              </p>
            )}
          </div>
          <p className="text-xs font-mono text-slate-500 dark:text-[#8b849b] shrink-0">
            /go/{shortCode}
          </p>
        </div>

        {loading ? (
          <div className="py-6 text-center space-y-3">
            <ShieldCheck className="w-9 h-9 mx-auto text-[#7c3aed] dark:text-[#c084fc] animate-pulse" />
            <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
              Initializing verified redirect sequence...
            </p>
            <p className="text-xs text-slate-500 dark:text-[#8b849b]">
              Running destination safety inspection and issuing session token.
            </p>
          </div>
        ) : requiresPassword ? (
          <form onSubmit={handlePasswordSubmit} className="space-y-4">
            <div className="flex items-start gap-3">
              <Lock className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              <div>
                <h1 className="font-display text-lg font-bold text-slate-900 dark:text-[#f5f7ff]">
                  Password Protected Link
                </h1>
                <p className="text-xs text-slate-600 dark:text-[#8b849b] mt-1">
                  Enter the owner password to start the verification funnel for /go/{shortCode}.
                </p>
              </div>
            </div>

            <div>
              <label htmlFor="entry-link-password" className="block text-xs font-medium mb-1.5 text-slate-700 dark:text-slate-200">
                Link Password
              </label>
              <input
                id="entry-link-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-sm text-slate-900 dark:text-white"
              />
            </div>

            {activeCaptcha && (
              <CaptchaWidget
                activeCaptcha={activeCaptcha}
                onToken={setCaptchaToken}
                resetNonce={captchaResetNonce}
                action="redirect_start"
                darkMode={darkMode}
              />
            )}

            {errorMsg && (
              <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={submittingPwd || (activeCaptcha?.providerId === 'turnstile' && !captchaToken)}
              className="le-btn-shine w-full h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white text-sm font-semibold disabled:opacity-60"
            >
              <span>{submittingPwd ? 'Verifying...' : 'Unlock & Continue'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        ) : needsCaptchaChallenge && activeCaptcha && !errorMsg ? (
          <div className="space-y-4 py-2">
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-[#7c3aed] dark:text-[#c084fc] shrink-0 mt-0.5" />
              <div>
                <h1 className="font-display text-lg font-bold text-slate-900 dark:text-[#f5f7ff]">
                  Human Security Check
                </h1>
                <p className="text-xs text-slate-600 dark:text-[#8b849b] mt-1">
                  Verify your browser session to continue to /go/{shortCode}.
                </p>
              </div>
            </div>

            <CaptchaWidget
              activeCaptcha={activeCaptcha}
              onToken={setCaptchaToken}
              resetNonce={captchaResetNonce}
              action="redirect_start"
              darkMode={darkMode}
            />

            <button
              type="button"
              onClick={() => void handleManualCaptchaContinue()}
              disabled={activeCaptcha.providerId === 'turnstile' && !captchaToken}
              className="le-btn-shine w-full h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white text-sm font-semibold disabled:opacity-60"
            >
              <span>Continue Verification</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="py-4 text-center space-y-4">
            <AlertTriangle className="w-10 h-10 mx-auto text-amber-500" />
            <div className="space-y-1">
              <h1 className="font-display text-xl font-bold text-slate-900 dark:text-[#f5f7ff]">
                Short Link Unavailable
              </h1>
              <p className="text-sm text-slate-600 dark:text-[#8b849b]">
                {errorMsg || 'This short link does not exist or is no longer active.'}
              </p>
            </div>
            <AppLink
              href="/"
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white text-sm font-semibold"
            >
              Back to Home
            </AppLink>
          </div>
        )}

        {(loading || requiresPassword || (needsCaptchaChallenge && activeCaptcha && !errorMsg)) && (
          <>
            <SiteAdSlot placement="redirect_steps" darkSurface={darkMode} maxAds={20} className="pt-1" />
            <GoogleAdSenseSlot placement="short_link_page" className="pt-2" />
          </>
        )}
      </div>
    </div>
  );
}
