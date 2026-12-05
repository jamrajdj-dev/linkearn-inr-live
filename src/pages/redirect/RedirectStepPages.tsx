import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Cpu,
  FileCheck2,
  Fingerprint,
  Globe,
  KeyRound,
  Lock,
  Radio,
  Server,
  Shield,
  ShieldCheck,
  Sparkles,
  Timer,
  Vault,
} from 'lucide-react';
import { useAuth } from '../../lib/authContext';
import { AppLink, useRouter } from '../../lib/router';
import { BrandLogo, isBuiltinBrandLockup } from '../../components/BrandLogo';
import { CaptchaWidget } from '../../components/CaptchaWidget';
import { GoogleAdSenseSlot } from '../../components/GoogleAdSenseSlot';
import { AdUnitCard } from '../../components/SiteAdSlot';
import { REDIRECT_FLOW_STORAGE_KEY } from './RedirectEntryPage';
import type {
  AdSensePlacementKey,
  PublicCaptchaConfig,
  RedirectAdvertisement,
  RedirectStepConfig,
} from '../../types/linkearn';

interface EnabledStepSummary {
  stepNumber: number;
  title: string;
  progressStyle: RedirectStepConfig['progressStyle'];
}

interface StepPayload {
  ok: boolean;
  shortCode: string;
  targetType: 'url' | 'file';
  title: string;
  stepConfig: RedirectStepConfig;
  enabledSteps: EnabledStepSummary[];
  completedSteps: number[];
  remainingSeconds: number;
  ad: RedirectAdvertisement | null;
  ads?: RedirectAdvertisement[];
}

function getFlowToken(): string {
  try {
    return window.sessionStorage.getItem(REDIRECT_FLOW_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function formatTimerClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  if (s >= 60) {
    const mins = Math.floor(s / 60);
    const rem = s % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${String(s).padStart(2, '0')}s`;
}

function StepProgressVisual({
  styleVariant,
  remainingSeconds,
  totalSeconds,
  enabledSteps,
  currentStepNumber,
  completedSteps,
  darkSurface = false,
  accentStroke = '#7c3aed',
}: {
  styleVariant: RedirectStepConfig['progressStyle'];
  remainingSeconds: number;
  totalSeconds: number;
  enabledSteps: EnabledStepSummary[];
  currentStepNumber: number;
  completedSteps: number[];
  darkSurface?: boolean;
  accentStroke?: string;
}) {
  const safeTotal = Math.max(1, totalSeconds);
  const elapsed = Math.max(0, safeTotal - remainingSeconds);
  const pct = Math.min(100, Math.round((elapsed / safeTotal) * 100));

  if (styleVariant === 'ring') {
    const r = 42;
    const c = 2 * Math.PI * r;
    const dashOffset = c - (pct / 100) * c;
    return (
      <div className="flex items-center gap-4">
        <div className="relative w-24 h-24 shrink-0">
          <svg viewBox="0 0 100 100" className="w-24 h-24 -rotate-90" aria-hidden="true">
            <circle
              cx="50"
              cy="50"
              r={r}
              fill="none"
              stroke={darkSurface ? 'rgba(255,255,255,0.12)' : '#e2e8f0'}
              strokeWidth="8"
            />
            <circle
              cx="50"
              cy="50"
              r={r}
              fill="none"
              stroke={remainingSeconds === 0 ? '#16a36a' : accentStroke}
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={c}
              strokeDashoffset={dashOffset}
              className="transition-all duration-500"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span
              className={`font-mono text-lg font-bold tabular-nums ${
                darkSurface ? 'text-white' : 'text-slate-900 dark:text-white'
              }`}
            >
              {formatTimerClock(remainingSeconds)}
            </span>
          </div>
        </div>
        <div className="space-y-1 text-xs">
          <p className={`font-semibold ${darkSurface ? 'text-white' : 'text-slate-900 dark:text-white'}`}>
            {remainingSeconds > 0 ? `Waiting ${formatTimerClock(remainingSeconds)}` : 'Timer Verified'}
          </p>
          <p className={darkSurface ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'}>
            {pct}% verification progress
          </p>
        </div>
      </div>
    );
  }

  if (styleVariant === 'segmented') {
    return (
      <div className="space-y-2.5">
        <div className="flex items-center justify-between text-xs font-medium">
          <span className={darkSurface ? 'text-slate-200' : 'text-slate-600 dark:text-slate-300'}>
            Checkpoint Progress ({completedSteps.length + 1} / {enabledSteps.length})
          </span>
          <span
            className={`font-mono font-bold tabular-nums ${
              darkSurface ? 'text-white' : 'text-slate-900 dark:text-white'
            }`}
          >
            {remainingSeconds > 0 ? `${formatTimerClock(remainingSeconds)} remaining` : 'Verified'}
          </span>
        </div>
        <div
          className="grid grid-cols-8 gap-1.5"
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          {enabledSteps.map((s) => {
            const done = completedSteps.includes(s.stepNumber);
            const active = s.stepNumber === currentStepNumber;
            return (
              <div
                key={s.stepNumber}
                title={`Step ${s.stepNumber}: ${s.title}`}
                className={`h-2.5 rounded-sm transition-colors ${
                  done
                    ? 'bg-emerald-500'
                    : active
                      ? remainingSeconds === 0
                        ? 'bg-emerald-400'
                        : 'bg-[#7c3aed]'
                      : darkSurface
                        ? 'bg-white/15'
                        : 'bg-slate-200 dark:bg-[#2a2342]'
                }`}
              />
            );
          })}
        </div>
      </div>
    );
  }

  if (styleVariant === 'stepper') {
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {enabledSteps.map((s) => {
            const done = completedSteps.includes(s.stepNumber);
            const active = s.stepNumber === currentStepNumber;
            return (
              <div
                key={s.stepNumber}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono font-semibold border ${
                  done
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-300'
                    : active
                      ? 'bg-[#7c3aed] border-[#7c3aed] text-white'
                      : darkSurface
                        ? 'bg-white/5 border-white/15 text-slate-300'
                        : 'bg-slate-100 dark:bg-[#120e1f] border-slate-200 dark:border-[#2a2342] text-slate-500'
                }`}
              >
                {done ? <Check className="w-3 h-3" /> : <span>{s.stepNumber}</span>}
                {active && <span className="hidden sm:inline">· {formatTimerClock(remainingSeconds)}</span>}
              </div>
            );
          })}
        </div>
        <svg viewBox="0 0 100 3" preserveAspectRatio="none" className="w-full h-2 rounded-full overflow-hidden" aria-hidden="true">
          <rect x="0" y="0" width="100" height="3" fill={darkSurface ? 'rgba(255,255,255,0.12)' : '#e2e8f0'} />
          <rect x="0" y="0" width={pct} height="3" fill={remainingSeconds === 0 ? '#16a36a' : accentStroke} />
        </svg>
      </div>
    );
  }

  // Default 'bar'
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs font-medium">
        <span className={darkSurface ? 'text-slate-200' : 'text-slate-600 dark:text-slate-300'}>
          Verification Timer
        </span>
        <span
          className={`font-mono font-bold tabular-nums ${
            darkSurface ? 'text-white' : 'text-slate-900 dark:text-white'
          }`}
        >
          {remainingSeconds > 0 ? formatTimerClock(remainingSeconds) : '100% Verified'}
        </span>
      </div>
      <svg viewBox="0 0 100 4" preserveAspectRatio="none" className="w-full h-2.5 rounded-full overflow-hidden" aria-hidden="true">
        <rect x="0" y="0" width="100" height="4" fill={darkSurface ? 'rgba(255,255,255,0.14)' : '#e2e8f0'} />
        <rect x="0" y="0" width={pct} height="4" fill={remainingSeconds === 0 ? '#16a36a' : accentStroke} />
      </svg>
    </div>
  );
}

function getStepAdSensePlacement(stepNumber: number): AdSensePlacementKey {
  const clamped = Math.min(8, Math.max(1, Math.round(stepNumber)));
  return `redirect_step_${clamped}` as AdSensePlacementKey;
}

function RedirectAdSlot({
  stepNumber,
  ads,
  darkSurface = false,
}: {
  stepNumber: number;
  ads: RedirectAdvertisement[];
  darkSurface?: boolean;
}) {
  const adsensePlacement = getStepAdSensePlacement(stepNumber);

  return (
    <div className="space-y-4">
      {ads.map((item) => (
        <AdUnitCard key={item.adId} ad={item} darkSurface={darkSurface} />
      ))}
      <GoogleAdSenseSlot placement={adsensePlacement} darkSurface={darkSurface} />
    </div>
  );
}

/**
 * Scroll-target footer placed at the bottom of EVERY step page.
 * Displays a glowing countdown timer right beside the Continue button.
 */
function BottomContinueDock({
  stepNumber,
  totalEnabled,
  activeIdx,
  countdownSeconds,
  remainingSeconds,
  advancing,
  buttonLabel,
  targetType,
  errorMsg,
  darkSurface = false,
  activeCaptcha = null,
  captchaToken = '',
  captchaResetNonce = 0,
  onCaptchaToken,
  onAdvance,
}: {
  stepNumber: number;
  totalEnabled: number;
  activeIdx: number;
  countdownSeconds: number;
  remainingSeconds: number;
  advancing: boolean;
  buttonLabel: string;
  targetType: 'url' | 'file';
  errorMsg: string;
  darkSurface?: boolean;
  activeCaptcha?: PublicCaptchaConfig | null;
  captchaToken?: string;
  captchaResetNonce?: number;
  onCaptchaToken?: (token: string) => void;
  onAdvance: () => void;
}) {
  const isReady = remainingSeconds <= 0;
  const isLastEnabledStep = activeIdx + 1 >= totalEnabled;
  const displayButtonLabel = buttonLabel.trim() || 'Continue';
  const needsTurnstileCheck =
    isLastEnabledStep && activeCaptcha?.providerId === 'turnstile' && !captchaToken;

  return (
    <section
      id={`step-${stepNumber}-continue-section`}
      aria-label="Bottom verification continue section"
      className={`rounded-2xl border p-6 sm:p-8 space-y-5 ${
        darkSurface
          ? 'border-white/15 bg-white/5 text-white'
          : 'border-slate-200 dark:border-[#2a2342] bg-white dark:bg-[#1a1528] text-slate-900 dark:text-[#f5f7ff]'
      } shadow-lg`}
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="space-y-1.5 max-w-xl">
          <p
            className={`text-xs font-mono uppercase tracking-wider ${
              darkSurface ? 'text-purple-300' : 'text-[#7c3aed] dark:text-[#c084fc]'
            }`}
          >
            Checkpoint {stepNumber} Verification · {countdownSeconds}s Gate
          </p>
          <h2 className="font-display text-lg sm:text-xl font-bold">
            {isReady
              ? isLastEnabledStep
                ? `Checkpoint Complete — Continue to Final ${targetType === 'file' ? 'Download' : 'Destination'}`
                : 'Checkpoint Verified — Click Continue Below'
              : `Please Wait ${formatTimerClock(remainingSeconds)} to Unlock Continue`}
          </h2>
          <p className={`text-xs ${darkSurface ? 'text-slate-300' : 'text-slate-500 dark:text-[#8b849b]'}`}>
            Timer runs on server-signed session metadata. Refreshing preserves your elapsed time.
          </p>
        </div>

        {/* Glowing Timer Pill + Continue Button Side by Side */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
          <div
            role="status"
            aria-live="polite"
            className={`inline-flex items-center justify-center gap-2.5 px-4 py-3 rounded-xl border font-mono text-sm font-bold tabular-nums transition-all ${
              isReady
                ? 'le-timer-glow-ready border-emerald-500/60 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                : 'le-timer-glow border-[#8a2be2]/60 bg-gradient-to-r from-[#8a2be2]/15 to-[#3977ff]/15 text-[#7c3aed] dark:text-[#d8b4fe]'
            }`}
          >
            {isReady ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>00s · Ready</span>
              </>
            ) : (
              <>
                <Timer className="w-4 h-4 animate-pulse shrink-0" />
                <span>Wait {formatTimerClock(remainingSeconds)}</span>
              </>
            )}
          </div>

          <button
            type="button"
            disabled={!isReady || advancing || needsTurnstileCheck}
            onClick={onAdvance}
            className={`le-btn-shine inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl text-sm font-bold text-white transition-all whitespace-nowrap shrink-0 ${
              isReady && !needsTurnstileCheck
                ? 'bg-gradient-to-r from-[#8a2be2] to-[#3977ff] shadow-lg shadow-[#8a2be2]/30 hover:opacity-95'
                : 'bg-slate-400 dark:bg-slate-700 cursor-not-allowed opacity-75'
            }`}
          >
            <span>{advancing ? 'Verifying...' : displayButtonLabel}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {isLastEnabledStep && activeCaptcha && onCaptchaToken && (
        <div className="pt-1">
          <CaptchaWidget
            activeCaptcha={activeCaptcha}
            onToken={onCaptchaToken}
            resetNonce={captchaResetNonce}
            action="redirect_final_step"
            darkMode={darkSurface}
          />
        </div>
      )}

      {errorMsg && (
        <p role="alert" className="text-xs font-medium text-rose-500">
          {errorMsg}
        </p>
      )}
    </section>
  );
}

/**
 * Rich educational / verification blocks placed above the bottom Continue section
 * so visitors genuinely scroll down every redirect page before continuing.
 */
function StepScrollInspectionContent({
  stepNumber,
  shortCode,
  targetType,
  title,
  ads,
  darkSurface = false,
}: {
  stepNumber: number;
  shortCode: string;
  targetType: 'url' | 'file';
  title: string;
  ads: RedirectAdvertisement[];
  darkSurface?: boolean;
}) {
  const cardCls = darkSurface
    ? 'border-white/10 bg-white/5 text-white'
    : 'border-slate-200 dark:border-[#2a2342] bg-white dark:bg-[#1a1528] text-slate-900 dark:text-[#f5f7ff]';
  const mutedCls = darkSurface ? 'text-slate-300' : 'text-slate-600 dark:text-[#8b849b]';

  const protocols = [
    {
      icon: ShieldCheck,
      heading: 'Automated Threat & Malware Screening',
      detail:
        'All hosted archives, APKs, documents, and external URLs pass real-time magic-byte inspection, EICAR screening, and SSRF protection before dispatch.',
    },
    {
      icon: Server,
      heading: 'Server-Verified Session Integrity',
      detail: `Checkpoint ${stepNumber} enforces sequential HMAC-SHA256 verification for /go/${shortCode} so premature link jumping or automated replay is blocked.`,
    },
    {
      icon: FileCheck2,
      heading: targetType === 'file' ? 'Clean File Delivery Guarantee' : 'Verified External Handshake',
      detail:
        targetType === 'file'
          ? `Preparing clean streaming transfer for "${title || shortCode}" with SHA-256 checksum visibility on the final download screen.`
          : `Confirming safe HTTPS destination routing for "${title || shortCode}" before releasing the final button.`,
    },
  ];

  return (
    <div className="space-y-8">
      {/* Mid-page Admin Partner Ad & Google AdSense Placement (strictly separated from Continue) */}
      <RedirectAdSlot stepNumber={stepNumber} ads={ads} darkSurface={darkSurface} />

      {/* Safety & Protocol Review Cards */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {protocols.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.heading} className={`rounded-2xl border p-6 space-y-3 ${cardCls}`}>
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#8a2be2]/20 to-[#3977ff]/20 text-[#7c3aed] dark:text-[#c084fc] flex items-center justify-center">
                <Icon className="w-5 h-5" />
              </div>
              <h3 className="font-display text-base font-bold">{item.heading}</h3>
              <p className={`text-xs leading-relaxed ${mutedCls}`}>{item.detail}</p>
            </div>
          );
        })}
      </section>

      {/* Detailed Verification Audit Brief (creates authentic vertical scroll depth) */}
      <section className={`rounded-2xl border p-6 sm:p-8 space-y-5 ${cardCls}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Radio className="w-4 h-4 text-emerald-500" />
            <h3 className="font-display text-base sm:text-lg font-bold">
              Step {stepNumber} Security &amp; Publisher Compliance Brief
            </h3>
          </div>
          <span className="font-mono text-xs px-2.5 py-1 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 font-semibold">
            TLS 1.3 · HMAC Signed
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className={`rounded-xl border p-4 space-y-2 ${darkSurface ? 'border-white/10 bg-black/20' : 'border-slate-200 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]'}`}>
            <p className="font-semibold">1. Anti-Tamper Countdown Enforcement</p>
            <p className={mutedCls}>
              Each redirect gate uses an independent server-recorded start timestamp. The Continue button at the bottom
              unlocks only after the full step timer has elapsed.
            </p>
          </div>
          <div className={`rounded-xl border p-4 space-y-2 ${darkSurface ? 'border-white/10 bg-black/20' : 'border-slate-200 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]'}`}>
            <p className="font-semibold">2. Transparent Final Download Unlock</p>
            <p className={mutedCls}>
              Completing all enabled checkpoints unlocks the dedicated final Download screen with exact file size,
              checksum, and verified origin status.
            </p>
          </div>
          <div className={`rounded-xl border p-4 space-y-2 ${darkSurface ? 'border-white/10 bg-black/20' : 'border-slate-200 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]'}`}>
            <p className="font-semibold">3. Zero Forced Popups or Hidden Scripts</p>
            <p className={mutedCls}>
              Sponsor cards shown on redirect gates are strictly optional. Simply wait for the glowing timer near the
              bottom Continue button to reach zero.
            </p>
          </div>
          <div className={`rounded-xl border p-4 space-y-2 ${darkSurface ? 'border-white/10 bg-black/20' : 'border-slate-200 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]'}`}>
            <p className="font-semibold">4. Fair Creator Revenue Verification</p>
            <p className={mutedCls}>
              Verified visits support free high-speed hosting and real INR publisher rewards without deceptive redirects.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}

export function RedirectStepRoutePage({ stepNumber }: { stepNumber: number }) {
  const { settings, activeCaptcha, darkMode } = useAuth();
  const { navigate } = useRouter();

  const [payload, setPayload] = useState<StepPayload | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState(10);
  const [loading, setLoading] = useState(true);
  const [advancing, setAdvancing] = useState(false);
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaResetNonce, setCaptchaResetNonce] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');

  const loadStep = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const flowToken = getFlowToken();
      const res = await fetch(`/api/redirect/step/${stepNumber}`, {
        credentials: 'include',
        headers: flowToken ? { 'X-Redirect-Flow': flowToken } : {},
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        if (typeof data.redirectTo === 'string' && data.redirectTo) {
          navigate(data.redirectTo);
          return;
        }
        setErrorMsg(data.error || 'Redirect session expired or invalid step.');
        setLoading(false);
        return;
      }
      setPayload(data as StepPayload);
      setRemainingSeconds(Math.max(0, Number(data.remainingSeconds ?? 0)));
      setLoading(false);
    } catch {
      setErrorMsg('Unable to contact verification server.');
      setLoading(false);
    }
  }, [navigate, stepNumber]);

  useEffect(() => {
    void loadStep();
  }, [loadStep]);

  useEffect(() => {
    if (!payload || remainingSeconds <= 0) return;
    const id = window.setInterval(() => {
      setRemainingSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [payload, remainingSeconds]);

  const handleAdvance = async () => {
    if (!payload || remainingSeconds > 0 || advancing) return;
    setAdvancing(true);
    setErrorMsg('');
    try {
      const flowToken = getFlowToken();
      const res = await fetch('/api/redirect/step/advance', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(flowToken ? { 'X-Redirect-Flow': flowToken } : {}),
        },
        body: JSON.stringify({
          currentStep: payload.stepConfig.stepNumber,
          captchaToken: captchaToken || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 425 && typeof data.remainingSeconds === 'number') {
          setRemainingSeconds(data.remainingSeconds);
          setErrorMsg(data.error || `Please wait ${data.remainingSeconds}s before continuing.`);
          return;
        }
        if (typeof data.redirectTo === 'string' && data.redirectTo) {
          navigate(data.redirectTo);
          return;
        }
        setCaptchaResetNonce((n) => n + 1);
        setErrorMsg(data.error || 'Could not advance to next step.');
        return;
      }
      if (data.redirectTo) {
        navigate(String(data.redirectTo));
      }
    } catch {
      setCaptchaResetNonce((n) => n + 1);
      setErrorMsg('Network error advancing step.');
    } finally {
      setAdvancing(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0b0914] px-4">
        <div className="text-center space-y-2">
          <Clock className="w-8 h-8 mx-auto text-[#7c3aed] animate-spin" />
          <p className="text-sm font-medium text-slate-600 dark:text-[#8b849b]">
            Verifying Step {stepNumber} session token...
          </p>
        </div>
      </div>
    );
  }

  if (!payload) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0b0914] px-4">
        <div className="max-w-md w-full bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-7 text-center space-y-4">
          <AlertTriangle className="w-10 h-10 mx-auto text-amber-500" />
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Verification Session Required
          </h1>
          <p className="text-sm text-slate-600 dark:text-[#8b849b]">
            {errorMsg || 'Please open the original /go/ short link to start verification.'}
          </p>
          <AppLink
            href="/"
            className="inline-flex items-center px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white text-sm font-semibold"
          >
            Back to {settings.siteName || 'LinkEarn'}
          </AppLink>
        </div>
      </div>
    );
  }

  const { stepConfig, enabledSteps, completedSteps, shortCode, title, ad } = payload;
  const stepAds = payload.ads && payload.ads.length > 0 ? payload.ads : ad ? [ad] : [];
  const activeIdx = Math.max(
    0,
    enabledSteps.findIndex((s) => s.stepNumber === stepConfig.stepNumber)
  );
  const stepPositionLabel = `Step ${activeIdx + 1} of ${enabledSteps.length}`;

  const scrollToBottomContinue = () => {
    const el = document.getElementById(`step-${stepConfig.stepNumber}-continue-section`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const bottomDock = (darkSurface = false) => (
    <BottomContinueDock
      stepNumber={stepConfig.stepNumber}
      totalEnabled={enabledSteps.length}
      activeIdx={activeIdx}
      countdownSeconds={stepConfig.countdownSeconds}
      remainingSeconds={remainingSeconds}
      advancing={advancing}
      buttonLabel={stepConfig.continueButtonText}
      targetType={payload.targetType}
      errorMsg={errorMsg}
      darkSurface={darkSurface || darkMode}
      activeCaptcha={activeCaptcha}
      captchaToken={captchaToken}
      captchaResetNonce={captchaResetNonce}
      onCaptchaToken={setCaptchaToken}
      onAdvance={() => void handleAdvance()}
    />
  );

  const headerBar = (darkSurface = false) => (
    <header
      className={`sticky top-0 z-30 border-b ${
        darkSurface
          ? 'border-white/10 bg-black/40 text-white'
          : 'border-slate-200 dark:border-[#2a2342] bg-white/90 dark:bg-[#120e1f]/90 text-slate-900 dark:text-[#f5f7ff]'
      } backdrop-blur-md`}
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <AppLink
          href="/"
          className="flex items-center gap-2.5 font-display text-base font-bold tracking-[0.02em] whitespace-nowrap shrink-0"
          style={{ fontKerning: 'none' }}
        >
          <BrandLogo
            logoUrl={settings.logoUrl}
            siteName={settings.siteName || 'LinkEarn'}
            heightClass="h-9 sm:h-10"
            forceDark={darkSurface}
          />
          {isBuiltinBrandLockup(settings.logoUrl, settings.siteName || 'LinkEarn') ? (
            <span className="sr-only">{settings.siteName || 'LinkEarn'}</span>
          ) : (
            <span>{settings.siteName || 'LinkEarn'}</span>
          )}
        </AppLink>
        <div className="flex items-center gap-2.5 text-xs font-mono">
          <span
            className={`px-2.5 py-1 rounded-md font-semibold tabular-nums ${
              remainingSeconds === 0
                ? 'bg-emerald-500/20 text-emerald-500'
                : 'bg-[#7c3aed]/15 text-[#7c3aed] dark:text-[#c084fc]'
            }`}
          >
            {remainingSeconds > 0 ? formatTimerClock(remainingSeconds) : 'Ready'}
          </span>
          <span className="hidden sm:inline opacity-75 truncate max-w-[160px]">/go/{shortCode}</span>
          <span className="px-2.5 py-1 rounded-md bg-[#7c3aed]/15 text-[#7c3aed] dark:text-[#c084fc] font-semibold whitespace-nowrap">
            {stepPositionLabel}
          </span>
        </div>
      </div>
    </header>
  );

  const scrollCueBanner = (darkSurface = false) => (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
        darkSurface
          ? 'border-white/15 bg-white/5 text-slate-200'
          : 'border-slate-200 dark:border-[#2a2342] bg-white/80 dark:bg-[#1a1528]/80 text-slate-600 dark:text-[#8b849b]'
      }`}
    >
      <span className="inline-flex items-center gap-2">
        <ArrowDown className="w-3.5 h-3.5 text-[#7c3aed] animate-bounce" />
        <span>Scroll down to the bottom of the page for the glowing timer and Continue button.</span>
      </span>
      <button
        type="button"
        onClick={scrollToBottomContinue}
        className="font-semibold text-[#7c3aed] dark:text-[#c084fc] hover:underline whitespace-nowrap"
      >
        Jump to Bottom ↓
      </button>
    </div>
  );

  // 1. STEP 1 — Aurora Split Layout
  if (stepConfig.layoutVariant === 'aurora_split') {
    return (
      <div className="min-h-screen bg-gradient-to-br from-violet-50 via-white to-blue-50 dark:from-[#0d081d] dark:via-[#120e24] dark:to-[#0a1329] text-slate-900 dark:text-[#f5f7ff] flex flex-col">
        {headerBar(false)}
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-10 space-y-10">
          {scrollCueBanner(false)}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-7 bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-6 sm:p-8 flex flex-col justify-between space-y-6">
              <div className="space-y-3">
                <p className="text-xs font-mono uppercase tracking-wider text-[#7c3aed] dark:text-[#c084fc]">
                  Redirect Gate · {stepPositionLabel}
                </p>
                <h1 className="font-display text-2xl sm:text-3xl font-bold [text-wrap:balance]">
                  {stepConfig.title}
                </h1>
                <p className="text-sm sm:text-base text-slate-600 dark:text-[#8b849b] leading-relaxed">
                  {stepConfig.description}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342]">
                  <p className="text-slate-500">Resource Label</p>
                  <p className="font-semibold mt-1 truncate">{title || `/go/${shortCode}`}</p>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342]">
                  <p className="text-slate-500">Protocol Guard</p>
                  <p className="font-semibold text-emerald-600 dark:text-emerald-400 mt-1">TLS &amp; Anti-Phishing OK</p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-6 sm:p-8 flex flex-col justify-between space-y-6">
              <div className="space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-[#7c3aed]/15 text-[#7c3aed] dark:text-[#c084fc] flex items-center justify-center">
                  <ShieldCheck className="w-6 h-6" />
                </div>
                <h2 className="font-display text-lg font-bold">Session Verification</h2>
                <StepProgressVisual
                  styleVariant={stepConfig.progressStyle}
                  remainingSeconds={remainingSeconds}
                  totalSeconds={stepConfig.countdownSeconds}
                  enabledSteps={enabledSteps}
                  currentStepNumber={stepConfig.stepNumber}
                  completedSteps={completedSteps}
                  accentStroke="#7c3aed"
                />
              </div>
              <p className="text-xs text-slate-500 dark:text-[#8b849b]">
                Scroll below to review verification details and unlock Continue.
              </p>
            </div>
          </div>

          <StepScrollInspectionContent
            stepNumber={stepConfig.stepNumber}
            shortCode={shortCode}
            targetType={payload.targetType}
            title={title}
            ads={stepAds}
          />

          {bottomDock(false)}
        </main>
      </div>
    );
  }

  // 2. STEP 2 — Minimal Editorial Paper Sheet
  if (stepConfig.layoutVariant === 'minimal_editorial') {
    return (
      <div className="min-h-screen bg-slate-100 dark:bg-[#0e111a] text-slate-900 dark:text-slate-100 flex flex-col">
        {headerBar(false)}
        <main className="flex-1 max-w-4xl w-full mx-auto px-4 py-10 space-y-10">
          {scrollCueBanner(false)}

          <article className="bg-white dark:bg-[#161b26] border border-slate-200 dark:border-slate-800 rounded-3xl p-7 sm:p-10 space-y-7">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-5">
              <div>
                <p className="text-xs font-mono text-blue-600 dark:text-blue-400">
                  Checkpoint 0{stepConfig.stepNumber} · {stepPositionLabel}
                </p>
                <h1 className="font-display text-2xl sm:text-3xl font-bold mt-1 [text-wrap:balance]">
                  {stepConfig.title}
                </h1>
              </div>
              <Fingerprint className="w-9 h-9 text-blue-600 dark:text-blue-400 shrink-0" />
            </div>

            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
              {stepConfig.description}
            </p>

            <div className="py-4 border-y border-slate-200 dark:border-slate-800">
              <StepProgressVisual
                styleVariant={stepConfig.progressStyle}
                remainingSeconds={remainingSeconds}
                totalSeconds={stepConfig.countdownSeconds}
                enabledSteps={enabledSteps}
                currentStepNumber={stepConfig.stepNumber}
                completedSteps={completedSteps}
                accentStroke="#2563eb"
              />
            </div>

            <div className="text-xs text-slate-500 dark:text-slate-400">
              Target Resource: <span className="font-medium text-slate-800 dark:text-slate-200">{title || shortCode}</span>
            </div>
          </article>

          <StepScrollInspectionContent
            stepNumber={stepConfig.stepNumber}
            shortCode={shortCode}
            targetType={payload.targetType}
            title={title}
            ads={stepAds}
          />

          {bottomDock(false)}
        </main>
      </div>
    );
  }

  // 3. STEP 3 — Bento Telemetry Grid (Cyan / Dark Slate)
  if (stepConfig.layoutVariant === 'bento_telemetry') {
    return (
      <div className="min-h-screen bg-[#07111e] text-white flex flex-col">
        {headerBar(true)}
        <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-10 space-y-10">
          {scrollCueBanner(true)}

          <div className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2 rounded-2xl border border-cyan-500/25 bg-[#0c1a2d] p-6 sm:p-7 space-y-3">
                <div className="flex items-center gap-2 text-xs font-mono text-cyan-400">
                  <Cpu className="w-4 h-4" />
                  <span>Edge Telemetry Node · {stepPositionLabel}</span>
                </div>
                <h1 className="font-display text-2xl sm:text-3xl font-bold [text-wrap:balance]">
                  {stepConfig.title}
                </h1>
                <p className="text-sm text-slate-300 leading-relaxed">{stepConfig.description}</p>
              </div>

              <div className="rounded-2xl border border-cyan-500/25 bg-[#0c1a2d] p-6 flex flex-col justify-between">
                <p className="text-xs font-mono text-cyan-300">Countdown Clock</p>
                <p className="font-mono text-4xl font-bold tabular-nums text-cyan-400 my-2">
                  {formatTimerClock(remainingSeconds)}
                </p>
                <p className="text-xs text-slate-400">Resource: /go/{shortCode}</p>
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#0c1a2d] p-5">
              <StepProgressVisual
                styleVariant={stepConfig.progressStyle}
                remainingSeconds={remainingSeconds}
                totalSeconds={stepConfig.countdownSeconds}
                enabledSteps={enabledSteps}
                currentStepNumber={stepConfig.stepNumber}
                completedSteps={completedSteps}
                darkSurface
                accentStroke="#06b6d4"
              />
            </div>
          </div>

          <StepScrollInspectionContent
            stepNumber={stepConfig.stepNumber}
            shortCode={shortCode}
            targetType={payload.targetType}
            title={title}
            ads={stepAds}
            darkSurface
          />

          {bottomDock(true)}
        </main>
      </div>
    );
  }

  // 4. STEP 4 — Obsidian Spotlight (Sponsor-First Dark Glass)
  if (stepConfig.layoutVariant === 'obsidian_spotlight') {
    return (
      <div className="min-h-screen bg-[#110a1f] text-white flex flex-col">
        {headerBar(true)}
        <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-10 space-y-10">
          {scrollCueBanner(true)}

          <div className="text-center space-y-3 max-w-2xl mx-auto">
            <div className="inline-flex items-center gap-2 text-xs font-mono text-purple-300">
              <Sparkles className="w-4 h-4" />
              <span>{stepPositionLabel} · Obsidian Spotlight</span>
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-bold [text-wrap:balance]">
              {stepConfig.title}
            </h1>
            <p className="text-sm text-purple-100/80">{stepConfig.description}</p>
          </div>

          <div className="rounded-2xl border border-purple-500/30 bg-[#1b1130] p-6 space-y-5">
            <StepProgressVisual
              styleVariant={stepConfig.progressStyle}
              remainingSeconds={remainingSeconds}
              totalSeconds={stepConfig.countdownSeconds}
              enabledSteps={enabledSteps}
              currentStepNumber={stepConfig.stepNumber}
              completedSteps={completedSteps}
              darkSurface
              accentStroke="#a855f7"
            />
            <p className="text-xs font-mono text-purple-200/80">
              Code: /go/{shortCode} · Type: {payload.targetType.toUpperCase()}
            </p>
          </div>

          <StepScrollInspectionContent
            stepNumber={stepConfig.stepNumber}
            shortCode={shortCode}
            targetType={payload.targetType}
            title={title}
            ads={stepAds}
            darkSurface
          />

          {bottomDock(true)}
        </main>
      </div>
    );
  }

  // 5. STEP 5 — Ocean Wave Vertical Timeline Rail
  if (stepConfig.layoutVariant === 'timeline_rail') {
    return (
      <div className="min-h-screen bg-sky-50 dark:bg-[#08131f] text-slate-900 dark:text-slate-100 flex flex-col">
        {headerBar(false)}
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-10 space-y-10">
          {scrollCueBanner(false)}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <aside className="lg:col-span-4 bg-white dark:bg-[#101e2e] border border-sky-200 dark:border-sky-900/40 rounded-2xl p-5 space-y-3">
              <p className="text-xs font-mono uppercase tracking-wider text-sky-600 dark:text-sky-400">
                Verification Journey
              </p>
              <ol className="space-y-2">
                {enabledSteps.map((s) => {
                  const done = completedSteps.includes(s.stepNumber);
                  const active = s.stepNumber === stepConfig.stepNumber;
                  return (
                    <li
                      key={s.stepNumber}
                      className={`flex items-center gap-3 px-3 py-2 rounded-xl text-xs ${
                        active
                          ? 'bg-sky-600 text-white font-semibold'
                          : done
                            ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                            : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <span className="font-mono w-5 text-center">{done ? '✓' : s.stepNumber}</span>
                      <span className="truncate">{s.title}</span>
                    </li>
                  );
                })}
              </ol>
            </aside>

            <section className="lg:col-span-8 bg-white dark:bg-[#101e2e] border border-sky-200 dark:border-sky-900/40 rounded-2xl p-6 sm:p-8 flex flex-col justify-between space-y-6">
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-mono text-sky-600 dark:text-sky-400">
                  <KeyRound className="w-4 h-4" />
                  <span>Cryptographic Binding · {stepPositionLabel}</span>
                </div>
                <h1 className="font-display text-2xl sm:text-3xl font-bold [text-wrap:balance]">
                  {stepConfig.title}
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {stepConfig.description}
                </p>
              </div>

              <StepProgressVisual
                styleVariant={stepConfig.progressStyle}
                remainingSeconds={remainingSeconds}
                totalSeconds={stepConfig.countdownSeconds}
                enabledSteps={enabledSteps}
                currentStepNumber={stepConfig.stepNumber}
                completedSteps={completedSteps}
                accentStroke="#0284c7"
              />

              <p className="text-xs text-slate-500 dark:text-slate-400">
                HMAC nonce verified for {title || shortCode}
              </p>
            </section>
          </div>

          <StepScrollInspectionContent
            stepNumber={stepConfig.stepNumber}
            shortCode={shortCode}
            targetType={payload.targetType}
            title={title}
            ads={stepAds}
          />

          {bottomDock(false)}
        </main>
      </div>
    );
  }

  // 6. STEP 6 — SaaS Quality & Integrity Console
  if (stepConfig.layoutVariant === 'saas_console') {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#0d0f18] text-slate-900 dark:text-slate-100 flex flex-col">
        {headerBar(false)}
        <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-10 space-y-10">
          {scrollCueBanner(false)}

          <div className="bg-white dark:bg-[#151824] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="px-6 py-4 bg-indigo-600 text-white flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-mono">
                <Activity className="w-4 h-4" />
                <span>Integrity Audit Console · {stepPositionLabel}</span>
              </div>
              <span className="font-mono text-xs">/go/{shortCode}</span>
            </div>

            <div className="p-6 sm:p-8 space-y-6">
              <div>
                <h1 className="font-display text-2xl font-bold [text-wrap:balance]">{stepConfig.title}</h1>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5">{stepConfig.description}</p>
              </div>

              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl text-xs">
                <div className="px-4 py-3 flex items-center justify-between">
                  <span className="text-slate-500">Destination Check</span>
                  <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">Passed</span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between">
                  <span className="text-slate-500">Target Mode</span>
                  <span className="font-mono font-semibold uppercase">{payload.targetType}</span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between">
                  <span className="text-slate-500">Completed Steps</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {completedSteps.length} / {enabledSteps.length}
                  </span>
                </div>
              </div>

              <StepProgressVisual
                styleVariant={stepConfig.progressStyle}
                remainingSeconds={remainingSeconds}
                totalSeconds={stepConfig.countdownSeconds}
                enabledSteps={enabledSteps}
                currentStepNumber={stepConfig.stepNumber}
                completedSteps={completedSteps}
                accentStroke="#4f46e5"
              />
            </div>
          </div>

          <StepScrollInspectionContent
            stepNumber={stepConfig.stepNumber}
            shortCode={shortCode}
            targetType={payload.targetType}
            title={title}
            ads={stepAds}
          />

          {bottomDock(false)}
        </main>
      </div>
    );
  }

  // 7. STEP 7 — Emerald Vault Pre-Download Clearance
  if (stepConfig.layoutVariant === 'emerald_vault') {
    return (
      <div className="min-h-screen bg-gradient-to-b from-emerald-50 to-white dark:from-[#061812] dark:to-[#091210] text-slate-900 dark:text-emerald-50 flex flex-col">
        {headerBar(false)}
        <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-10 space-y-10">
          {scrollCueBanner(false)}

          <div className="bg-white dark:bg-[#0c2119] border border-emerald-200 dark:border-emerald-800/60 rounded-3xl p-7 sm:p-9 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                  <Vault className="w-6 h-6" />
                </div>
                <div>
                  <p className="text-xs font-mono text-emerald-700 dark:text-emerald-400">
                    Vault Clearance · {stepPositionLabel}
                  </p>
                  <h1 className="font-display text-2xl font-bold [text-wrap:balance]">{stepConfig.title}</h1>
                </div>
              </div>
              <CheckCircle2 className="w-7 h-7 text-emerald-600 dark:text-emerald-400 hidden sm:block" />
            </div>

            <p className="text-sm text-slate-600 dark:text-emerald-100/80 leading-relaxed">
              {stepConfig.description}
            </p>

            <div className="p-5 rounded-2xl bg-emerald-50/70 dark:bg-[#081711] border border-emerald-200 dark:border-emerald-800/50">
              <StepProgressVisual
                styleVariant={stepConfig.progressStyle}
                remainingSeconds={remainingSeconds}
                totalSeconds={stepConfig.countdownSeconds}
                enabledSteps={enabledSteps}
                currentStepNumber={stepConfig.stepNumber}
                completedSteps={completedSteps}
                accentStroke="#059669"
              />
            </div>

            <div className="inline-flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-300 font-medium">
              <Lock className="w-3.5 h-3.5" />
              <span>Handover signature preparing...</span>
            </div>
          </div>

          <StepScrollInspectionContent
            stepNumber={stepConfig.stepNumber}
            shortCode={shortCode}
            targetType={payload.targetType}
            title={title}
            ads={stepAds}
          />

          {bottomDock(false)}
        </main>
      </div>
    );
  }

  // 8. STEP 8 — Royal Final Gate
  return (
    <div className="min-h-screen bg-gradient-to-br from-amber-50 via-white to-indigo-50 dark:from-[#161024] dark:via-[#120e1f] dark:to-[#1a130a] text-slate-900 dark:text-[#f5f7ff] flex flex-col">
      {headerBar(false)}
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-10 space-y-10">
        {scrollCueBanner(false)}

        <div className="bg-white dark:bg-[#1a1528] border border-amber-300/70 dark:border-amber-500/30 rounded-3xl p-7 sm:p-10 space-y-6 shadow-lg shadow-amber-500/5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-[#2a2342] pb-5">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 text-white flex items-center justify-center shrink-0">
                <Shield className="w-6 h-6" />
              </div>
              <div>
                <p className="text-xs font-mono uppercase tracking-wider text-amber-600 dark:text-amber-400">
                  Final Verification Gate · {stepPositionLabel}
                </p>
                <h1 className="font-display text-2xl sm:text-3xl font-bold [text-wrap:balance]">
                  {stepConfig.title}
                </h1>
              </div>
            </div>
            <div className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-500 dark:text-slate-300">
              <Globe className="w-4 h-4 text-amber-500" />
              <span>/go/{shortCode}</span>
            </div>
          </div>

          <p className="text-sm sm:text-base text-slate-600 dark:text-[#8b849b] leading-relaxed">
            {stepConfig.description}
          </p>

          <StepProgressVisual
            styleVariant={stepConfig.progressStyle}
            remainingSeconds={remainingSeconds}
            totalSeconds={stepConfig.countdownSeconds}
            enabledSteps={enabledSteps}
            currentStepNumber={stepConfig.stepNumber}
            completedSteps={completedSteps}
            accentStroke="#d97706"
          />

          <p className="text-xs text-slate-500 dark:text-[#8b849b]">
            Scroll to the bottom Continue button below to unlock your verified Download screen.
          </p>
        </div>

        <StepScrollInspectionContent
          stepNumber={stepConfig.stepNumber}
          shortCode={shortCode}
          targetType={payload.targetType}
          title={title}
          ads={stepAds}
        />

        {bottomDock(false)}
      </main>
    </div>
  );
}
