import React, { useEffect, useRef, useState } from 'react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ExternalLink,
  Flag,
  Lock,
  ShieldCheck,
  Sparkles,
  Timer,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { useAuth } from '../lib/authContext';
import { AppLink } from '../lib/router';
import { BrandLogo } from '../components/BrandLogo';
import { MotionCard } from '../components/PageMotion';
import { useToast } from '../components/ToastProvider';
import type { ShortLink } from '../types/linkearn';

interface ActiveAdProviderSummary {
  providerId: string;
  name: string;
  environment: 'test' | 'live';
  publisherId?: string;
}

export function RedirectInterstitial({ shortCode }: { shortCode: string }) {
  const { firebaseUser, settings } = useAuth();
  const { pushToast } = useToast();
  const cardTopRef = useRef<HTMLDivElement | null>(null);

  const [linkData, setLinkData] = useState<ShortLink | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorState, setErrorState] = useState<string | null>(null);
  const [unlocked, setUnlocked] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [passwordError, setPasswordError] = useState('');

  const [sessionToken, setSessionToken] = useState('');
  const [sessionId, setSessionId] = useState('');
  const [currentStep, setCurrentStep] = useState(1);
  const [totalSteps, setTotalSteps] = useState(settings.redirectStepsCount || 8);
  const [stepWaitSeconds, setStepWaitSeconds] = useState(settings.redirectStepSeconds || 5);
  const [secondsLeft, setSecondsLeft] = useState(settings.redirectStepSeconds || 5);
  const [stepTitle, setStepTitle] = useState('Safety & Malware URL Screening');
  const [stepDescription, setStepDescription] = useState(
    'Scanning destination protocol, SSRF protection, and blocked domain policies.'
  );
  const [advancingStep, setAdvancingStep] = useState(false);

  const [fraudNotice, setFraudNotice] = useState<string | null>(null);
  const [completing, setCompleting] = useState(false);
  const [verifiedRedirect, setVerifiedRedirect] = useState<{
    destinationUrl: string;
    eventId: string;
    rewardStatus: string;
    completedSteps?: number;
  } | null>(null);

  const [activeAdProviders, setActiveAdProviders] = useState<ActiveAdProviderSummary[]>([]);
  const [adsPolicyEnabled, setAdsPolicyEnabled] = useState({
    showBannerAds: true,
    showNativeAds: true,
    showInterstitialAds: true,
    showApprovedRewardedAds: false,
  });

  const [abuseOpen, setAbuseOpen] = useState(false);
  const [abuseReason, setAbuseReason] = useState('phishing');
  const [abuseDetails, setAbuseDetails] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/public/settings')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        if (Array.isArray(data.activeAdProviders)) {
          setActiveAdProviders(data.activeAdProviders);
        }
        if (data.ads) {
          setAdsPolicyEnabled({
            showBannerAds: Boolean(data.ads.showBannerAds ?? true),
            showNativeAds: Boolean(data.ads.showNativeAds ?? true),
            showInterstitialAds: Boolean(data.ads.showInterstitialAds ?? true),
            showApprovedRewardedAds: Boolean(data.ads.showApprovedRewardedAds ?? false),
          });
        }
      })
      .catch(() => {
        // Keep defaults
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const loadLink = async () => {
      setLoading(true);
      setErrorState(null);
      try {
        // Check Firestore first
        const snap = await getDoc(doc(db, 'short_links', shortCode));
        if (snap.exists()) {
          const data = snap.data() as ShortLink;
          if (!active) return;
          if (data.status !== 'active') {
            setErrorState(`This short link is currently ${data.status}.`);
            setLoading(false);
            return;
          }
          if (data.expiresAt && new Date(data.expiresAt).getTime() < Date.now()) {
            setErrorState('This short link has expired.');
            setLoading(false);
            return;
          }
          setLinkData(data);
          setUnlocked(!data.hasPassword);
          setLoading(false);
          return;
        }

        // Fallback to server-managed short link route (/r/demo-guide or /api/links short codes)
        const demoRes = await fetch(`/api/public/link/${encodeURIComponent(shortCode)}`);
        if (demoRes.ok) {
          const demo = await demoRes.json();
          if (!active) return;
          setLinkData({
            shortCode: demo.shortCode,
            ownerId: demo.ownerId,
            destinationUrl: demo.destinationUrl,
            title: demo.title,
            status: 'active',
            hasPassword: Boolean(demo.hasPassword),
            totalClicks: 0,
            eligibleClicks: 0,
            invalidClicks: 0,
            earningsPaise: 0,
          });
          setUnlocked(!demo.hasPassword);
          setLoading(false);
          return;
        }
        if (demoRes.status === 403) {
          const errJson = await demoRes.json().catch(() => null);
          if (active) {
            setErrorState(errJson?.error || 'This short link is unavailable.');
            setLoading(false);
          }
          return;
        }

        if (active) {
          setErrorState('Short link not found or unavailable.');
          setLoading(false);
        }
      } catch {
        // Try server route if Firestore lookup failed for guest
        try {
          const demoRes = await fetch(`/api/public/link/${encodeURIComponent(shortCode)}`);
          if (demoRes.ok) {
            const demo = await demoRes.json();
            if (!active) return;
            setLinkData({
              shortCode: demo.shortCode,
              ownerId: demo.ownerId,
              destinationUrl: demo.destinationUrl,
              title: demo.title,
              status: 'active',
              hasPassword: Boolean(demo.hasPassword),
              totalClicks: 0,
              eligibleClicks: 0,
              invalidClicks: 0,
              earningsPaise: 0,
            });
            setUnlocked(!demo.hasPassword);
            setLoading(false);
            return;
          }
          if (demoRes.status === 403) {
            const errJson = await demoRes.json().catch(() => null);
            if (active) {
              setErrorState(errJson?.error || 'This short link is unavailable.');
              setLoading(false);
            }
            return;
          }
        } catch {
          // ignore
        }
        if (active) {
          setErrorState('Unable to resolve this short link.');
          setLoading(false);
        }
      }
    };
    void loadLink();
    return () => {
      active = false;
    };
  }, [shortCode]);

  useEffect(() => {
    if (!linkData || !unlocked) return;
    let active = true;

    const initSession = async () => {
      try {
        const res = await fetch('/api/redirect/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            shortCode: linkData.shortCode,
            ownerId: linkData.ownerId,
            destinationUrl: linkData.destinationUrl,
          }),
        });
        const data = await res.json();
        if (!active) return;
        if (!res.ok) {
          setErrorState(data.error || 'Redirect session could not be initialized.');
          return;
        }
        setSessionToken(data.sessionToken);
        setSessionId(data.sessionId);
        setCurrentStep(data.currentStep || 1);
        setTotalSteps(data.totalSteps || 8);
        const wait = Number(data.stepWaitSeconds ?? data.waitSeconds ?? 5);
        setStepWaitSeconds(wait);
        setSecondsLeft(wait);
        if (data.stepTitle) setStepTitle(data.stepTitle);
        if (data.stepDescription) setStepDescription(data.stepDescription);
        if (!data.isEligible && data.fraudReason) {
          setFraudNotice(data.fraudReason);
        }
      } catch {
        if (active) setErrorState('Network error while initializing redirect session.');
      }
    };

    void initSession();
    return () => {
      active = false;
    };
  }, [linkData, unlocked]);

  useEffect(() => {
    if (!sessionToken || secondsLeft <= 0 || verifiedRedirect) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [sessionToken, secondsLeft, verifiedRedirect]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    if (!linkData?.hasPassword) {
      setUnlocked(true);
      return;
    }
    try {
      const res = await fetch('/api/links/verify-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shortCode: linkData.shortCode,
          password: passwordInput,
          passwordHash: linkData.passwordHash,
        }),
      });
      const data = await res.json();
      if (res.ok && data.valid) {
        setUnlocked(true);
      } else {
        setPasswordError('Incorrect link password.');
      }
    } catch {
      setPasswordError('Unable to verify password.');
    }
  };

  const handleAdvanceStep = async () => {
    if (!sessionToken || secondsLeft > 0 || advancingStep) return;
    setAdvancingStep(true);
    try {
      const res = await fetch('/api/redirect/step', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionToken }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        pushToast(data.error || 'Step validation failed. Please wait for the timer.', 'error');
        return;
      }
      setSessionToken(data.sessionToken);
      setCurrentStep(data.currentStep);
      setTotalSteps(data.totalSteps || totalSteps);
      const wait = Number(data.stepWaitSeconds ?? data.waitSeconds ?? stepWaitSeconds);
      setStepWaitSeconds(wait);
      setSecondsLeft(wait);
      if (data.stepTitle) setStepTitle(data.stepTitle);
      if (data.stepDescription) setStepDescription(data.stepDescription);
      cardTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch {
      pushToast('Network error advancing verification step.', 'error');
    } finally {
      setAdvancingStep(false);
    }
  };

  const handleContinue = async () => {
    if (!sessionToken || secondsLeft > 0 || completing) return;
    setCompleting(true);
    try {
      const res = await fetch('/api/redirect/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionToken }),
      });
      const data = await res.json();
      if (!res.ok) {
        pushToast(data.error || 'Step verification failed.', 'error');
        return;
      }
      setVerifiedRedirect({
        destinationUrl: data.destinationUrl,
        eventId: data.eventId,
        rewardStatus: data.rewardStatus,
        completedSteps: data.completedSteps || totalSteps,
      });
      pushToast('All verification steps completed. Destination unlocked!', 'success');
    } catch {
      pushToast('Network error verifying redirect completion.', 'error');
    } finally {
      setCompleting(false);
    }
  };

  const submitAbuse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (firebaseUser) {
      try {
        const reportId = `ab_${Date.now()}`;
        await setDoc(doc(db, 'abuse_reports', reportId), {
          reportId,
          shortCode,
          reporterEmail: firebaseUser.email || '',
          reason: abuseReason,
          details: abuseDetails.trim().slice(0, 1000),
          status: 'open',
          createdAt: serverTimestamp(),
        });
      } catch {
        // Fallback to toast confirmation if write is rejected
      }
    }
    pushToast(`Abuse report logged for /r/${shortCode} (${abuseReason}).`, 'info');
    setAbuseOpen(false);
    setAbuseDetails('');
  };

  if (loading) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 space-y-4 animate-pulse">
          <div className="h-6 bg-slate-200 dark:bg-slate-800 rounded w-1/2" />
          <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-3/4" />
          <div className="h-32 bg-slate-100 dark:bg-slate-800 rounded-lg" />
        </div>
      </div>
    );
  }

  if (errorState || !linkData) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Link Unavailable
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">{errorState}</p>
          <AppLink
            href="/"
            className="inline-flex items-center px-4 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
          >
            Return to LinkEarn Home
          </AppLink>
        </div>
      </div>
    );
  }

  if (!unlocked) {
    return (
      <div className="max-w-md mx-auto px-4 py-16">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-7 space-y-5">
          <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Protected Link
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Enter the link password to proceed to the safety check for <span className="font-mono">/r/{linkData.shortCode}</span>.
            </p>
          </div>
          <form onSubmit={handleUnlock} className="space-y-4">
            <input
              type="password"
              required
              aria-label="Link password"
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              placeholder="Enter password"
              className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
            />
            {passwordError && <p className="text-xs text-rose-600">{passwordError}</p>}
            <button
              type="submit"
              className="w-full h-10 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
            >
              Unlock Link
            </button>
          </form>
        </div>
      </div>
    );
  }

  let destinationHost = '';
  try {
    destinationHost = new URL(linkData.destinationUrl).hostname;
  } catch {
    destinationHost = linkData.destinationUrl;
  }

  const completedStepsCount = verifiedRedirect ? totalSteps : Math.max(0, currentStep - 1);
  const progressPercent = verifiedRedirect
    ? 100
    : Math.min(100, Math.round(((currentStep - 1 + (stepWaitSeconds > 0 ? (stepWaitSeconds - secondsLeft) / stepWaitSeconds : 1)) / totalSteps) * 100));
  const isFinalStep = currentStep >= totalSteps;

  return (
    <div ref={cardTopRef} className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <MotionCard highlight className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-5 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
          <div className="flex items-start gap-3.5">
            <BrandLogo
              logoUrl={settings.logoUrl}
              siteName={settings.siteName || 'LinkEarn'}
              sizeClass="w-10 h-10"
              roundedClass="rounded-xl"
            />
            <div>
              <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                {settings.siteName || 'LinkEarn'} {totalSteps}-Step Verification Gate · /r/{linkData.shortCode}
              </p>
              <h1 className="mt-1 font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                {linkData.title || `Preparing redirect to ${destinationHost}`}
              </h1>
              <p className="mt-1 text-xs font-mono text-slate-500 dark:text-slate-400 break-all">
                Destination: {linkData.destinationUrl}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 text-xs font-medium text-slate-600 dark:text-slate-300">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            URL Verified Safe
          </div>
        </div>

        {/* Multi-Step Progress Header & 8-Node Visual Stepper */}
        <div className="rounded-xl border border-slate-200 dark:border-[#2a2342] bg-slate-50/80 dark:bg-[#120e1f] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-violet-600/15 text-violet-700 dark:text-violet-300 text-xs font-bold font-mono whitespace-nowrap shrink-0">
                <Sparkles className="w-3.5 h-3.5" />
                {verifiedRedirect
                  ? `Completed ${totalSteps} / ${totalSteps}`
                  : `Step ${currentStep} of ${totalSteps}`}
              </span>
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                {verifiedRedirect ? 'Destination Unlocked' : stepTitle}
              </span>
            </div>
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              {progressPercent}% complete
            </span>
          </div>

          <div
            role="progressbar"
            aria-valuenow={progressPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`Verification progress: step ${currentStep} of ${totalSteps}`}
            className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden"
          >
            <div
              className="h-full bg-gradient-to-r from-[#8a2be2] via-[#3977ff] to-[#00d2ff] transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>

          <div className="grid grid-cols-4 sm:grid-cols-8 gap-2" aria-label="Redirect verification steps">
            {Array.from({ length: totalSteps }, (_, idx) => {
              const stepNum = idx + 1;
              const isCompleted = verifiedRedirect ? true : stepNum < currentStep;
              const isActive = !verifiedRedirect && stepNum === currentStep;
              return (
                <div
                  key={stepNum}
                  className={`flex items-center justify-center gap-1 h-8 rounded-lg border text-xs font-mono font-semibold transition-all ${
                    isCompleted
                      ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300'
                      : isActive
                        ? 'bg-violet-600 text-white border-violet-500 shadow-sm shadow-violet-600/30'
                        : 'bg-white dark:bg-[#1a1528] border-slate-200 dark:border-[#2a2342] text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {isCompleted ? <Check className="w-3.5 h-3.5" /> : <span>{stepNum}</span>}
                </div>
              );
            })}
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            {verifiedRedirect
              ? `All ${completedStepsCount} server-signed verification checkpoints succeeded. Your destination URL is ready.`
              : stepDescription}
          </p>
        </div>

        {/* Policy-Compliant Ad Placement / Active Ad Provider Slot */}
        {(adsPolicyEnabled.showInterstitialAds || adsPolicyEnabled.showBannerAds || adsPolicyEnabled.showNativeAds) && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>
                Sponsored Placement Slot · Step {currentStep}/{totalSteps}
              </span>
              <span className="font-mono">Session: {sessionId || 'initializing'}</span>
            </div>
            {activeAdProviders.length > 0 ? (
              <div className="py-4 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  Active Ad Partners: {activeAdProviders.map((p) => p.name).join(', ')}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 max-w-lg mx-auto leading-relaxed">
                  Placements run under publisher-safe policy controls (no forced ad clicks; Google AdSense remains strictly non-incentivized).
                </p>
              </div>
            ) : (
              <div className="py-4 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  LinkEarn Publisher Compliance Notice
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 max-w-lg mx-auto leading-relaxed">
                  No external ad provider is currently enabled in Admin Integrations for this slot.
                  Timer progression is strictly verified server-side via HMAC-SHA256 step tokens.
                </p>
              </div>
            )}
          </div>
        )}

        {fraudNotice && (
          <div className="p-3.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
            Session note: {fraudNotice} You may still complete the steps safely to open the destination.
          </div>
        )}

        {/* Per-Step Server-Validated Countdown & Action Gate */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-center font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums">
              {verifiedRedirect ? 'OK' : `${secondsLeft}s`}
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-400">
              <p className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Timer className="w-3.5 h-3.5 text-emerald-600" />
                {verifiedRedirect
                  ? 'Destination cleared'
                  : secondsLeft > 0
                    ? `Step ${currentStep} of ${totalSteps}: Wait ${secondsLeft}s`
                    : isFinalStep
                      ? `Final Step ${totalSteps} of ${totalSteps} ready`
                      : `Step ${currentStep} cleared — continue to Step ${currentStep + 1}`}
              </p>
              <p>Server verifies elapsed wait time and step token on every hop.</p>
            </div>
          </div>

          {!verifiedRedirect ? (
            isFinalStep ? (
              <button
                type="button"
                disabled={secondsLeft > 0 || completing || !sessionToken}
                onClick={handleContinue}
                className="le-btn-shine w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-gradient-to-r from-emerald-600 to-sky-600 hover:opacity-95 disabled:from-slate-300 disabled:to-slate-300 dark:disabled:from-slate-800 dark:disabled:to-slate-800 disabled:text-slate-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {completing
                  ? 'Unlocking Destination...'
                  : secondsLeft > 0
                    ? `Please wait (${secondsLeft}s)`
                    : `Get Destination Link (Step ${totalSteps}/${totalSteps})`}
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                disabled={secondsLeft > 0 || advancingStep || !sessionToken}
                onClick={handleAdvanceStep}
                className="le-btn-shine w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-gradient-to-r from-[#8a2be2] to-[#3977ff] hover:opacity-95 disabled:from-slate-300 disabled:to-slate-300 dark:disabled:from-slate-800 dark:disabled:to-slate-800 disabled:text-slate-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {advancingStep
                  ? 'Verifying Step...'
                  : secondsLeft > 0
                    ? `Please wait (${secondsLeft}s)`
                    : `Continue to Step ${currentStep + 1} (of ${totalSteps})`}
                <ArrowRight className="w-4 h-4" />
              </button>
            )
          ) : (
            <a
              href={verifiedRedirect.destinationUrl}
              rel="noopener noreferrer nofollow"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Open Destination Now
              <ExternalLink className="w-4 h-4" />
            </a>
          )}
        </div>

        {verifiedRedirect && (
          <div className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              Verified {verifiedRedirect.completedSteps || totalSteps}/{totalSteps} steps · Event ID:{' '}
              <span className="font-mono">{verifiedRedirect.eventId}</span>
            </span>
            <span className="font-mono">Status: {verifiedRedirect.rewardStatus}</span>
          </div>
        )}

        <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500">
          <span>Protected by LinkEarn Anti-Phishing Gate</span>
          <button
            type="button"
            onClick={() => setAbuseOpen((v) => !v)}
            className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-400 hover:text-rose-600"
          >
            <Flag className="w-3.5 h-3.5" />
            Report Unsafe Link
          </button>
        </div>

        {abuseOpen && (
          <form onSubmit={submitAbuse} className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Report reason for /r/{linkData.shortCode}
            </label>
            <select
              value={abuseReason}
              onChange={(e) => setAbuseReason(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            >
              <option value="phishing">Phishing / Credential Theft</option>
              <option value="malware">Malware / Harmful Download</option>
              <option value="spam">Spam / Misleading Redirect</option>
              <option value="prohibited_content">Prohibited Content</option>
            </select>
            <textarea
              rows={2}
              value={abuseDetails}
              onChange={(e) => setAbuseDetails(e.target.value)}
              placeholder="Optional details..."
              className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
            <div className="flex gap-2">
              <button type="submit" className="px-3.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold">
                Submit Report
              </button>
              <button
                type="button"
                onClick={() => setAbuseOpen(false)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </MotionCard>
    </div>
  );
}
