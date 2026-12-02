import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  Check,
  Copy,
  FileUp,
  IndianRupee,
  Link2,
  QrCode,
  ShieldCheck,
  Timer,
  Users,
} from 'lucide-react';
import { useAuth } from '../lib/authContext';
import { useI18n } from '../lib/core/i18n';
import { formatINR, getCurrencyMeta } from '../lib/core/economics';
import { AppLink, useRouter } from '../lib/router';
import { BrandLogo } from '../components/BrandLogo';
import { GoogleAdSenseSlot } from '../components/GoogleAdSenseSlot';
import { LiveCpmBanner } from '../components/LiveCpmBanner';
import {
  AnimatedTabPanel,
  EarningsSparkAccent,
  LinkFlowDiagram,
  ScrollRevealBlock,
  StaggerGrid,
  StaggerItem,
} from '../components/PageMotion';
import { SiteAdSlot } from '../components/SiteAdSlot';
import { useToast } from '../components/ToastProvider';

interface PublicStats {
  uploadedFilesCount: number;
  verifiedDownloadsCount: number;
  activeRedirectSeconds: number;
  downloadCountdownSeconds: number;
  currency: string;
  minWithdrawalPaise: number;
}

type HeroMode = 'url' | 'upload';

export function PublicHome() {
  const { firebaseUser, registeredUser, settings, activeCpmPaise, perCompletionPaise } = useAuth();
  const isAuthenticatedUser = Boolean(registeredUser || firebaseUser);
  const { t } = useI18n();
  const { navigate } = useRouter();
  const { pushToast } = useToast();
  const reduceMotion = useReducedMotion();
  const currencyMeta = getCurrencyMeta('INR');
  const CurrencyIcon = IndianRupee;

  const [heroMode, setHeroMode] = useState<HeroMode>('url');
  const [urlInput, setUrlInput] = useState('');
  const [checking, setChecking] = useState(false);
  const [validationError, setValidationError] = useState('');
  const [validatedPreview, setValidatedPreview] = useState<{
    normalizedUrl: string;
    hostname: string;
  } | null>(null);
  const [copiedSample, setCopiedSample] = useState(false);
  const [stats, setStats] = useState<PublicStats | null>(null);

  useEffect(() => {
    fetch('/api/public/stats')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setStats(data as PublicStats);
      })
      .catch(() => {
        // Ignore transient network errors
      });
  }, []);

  const handleShortenPreview = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError('');
    setValidatedPreview(null);

    if (!urlInput.trim()) {
      setValidationError('Enter a destination URL starting with https:// or http://.');
      return;
    }

    setChecking(true);
    try {
      const res = await fetch('/api/links/validate-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: urlInput.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.valid) {
        setValidationError(data.reason || 'URL did not pass safety validation.');
        return;
      }

      if (isAuthenticatedUser) {
        try {
          window.sessionStorage.setItem(
            'linkearn_prefill_link',
            JSON.stringify({ url: data.normalizedUrl })
          );
        } catch {
          // Ignore storage error
        }
        navigate('/dashboard/links');
        return;
      }

      setValidatedPreview({
        normalizedUrl: data.normalizedUrl,
        hostname: data.hostname,
      });
      pushToast('Destination passed safety checks. Sign in to save and earn.', 'success');
    } catch {
      setValidationError('Unable to reach validation service. Please try again.');
    } finally {
      setChecking(false);
    }
  };

  const handleCopyDemo = async () => {
    const sampleUrl = `${window.location.origin}/go/demo-guide`;
    try {
      await navigator.clipboard.writeText(sampleUrl);
      setCopiedSample(true);
      pushToast('Copied sample short link to clipboard.', 'success');
      setTimeout(() => setCopiedSample(false), 2000);
    } catch {
      pushToast('Copy failed; select the URL manually.', 'error');
    }
  };

  const fadeUp = (delay = 0) =>
    reduceMotion
      ? {}
      : {
          initial: { opacity: 0, y: 16 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.42, delay, ease: [0.22, 1, 0.36, 1] as const },
        };

  return (
    <div className="bg-slate-50 dark:bg-[#0b0914] overflow-x-hidden">
      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-12 lg:pt-16 lg:pb-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          <motion.div {...fadeUp(0)} className="lg:col-span-7 space-y-6">
            <div className="space-y-4">
              <p className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-[#7c3aed] dark:text-[#c084fc]">
                {settings.tagline && settings.tagline !== t('hero_title')
                  ? settings.tagline
                  : 'Shorten • Share • Earn'}{' '}
                · {currencyMeta.label} Publisher Network
              </p>
              <h1 className="font-display text-[clamp(2.25rem,4.2vw,3.5rem)] font-bold tracking-tight text-slate-900 dark:text-[#f5f7ff] leading-[1.08] max-w-2xl [text-wrap:balance]">
                {(settings.heroHeadline || `Turn links and permitted files into instant ${currencyMeta.code} revenue.`).replace(
                  /instant (INR|USD) revenue/i,
                  `instant ${currencyMeta.code} revenue`
                )}
              </h1>
              <p className="text-base sm:text-lg text-slate-600 dark:text-[#8b849b] leading-relaxed max-w-xl">
                {(settings.heroSubtitle || t('hero_subtitle')).replace(
                  /instant (INR|USD) payouts/i,
                  `instant ${currencyMeta.code} payouts`
                )}
              </p>
            </div>

            {/* Structured Bordered Hero Workspace Card */}
            <div className="le-highlight-card le-structured-box bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-4 sm:p-5 shadow-lg shadow-slate-200/50 dark:shadow-black/40 space-y-4">
              <div
                role="tablist"
                aria-label="Choose link creation mode"
                className="flex flex-wrap sm:inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342] w-full sm:w-auto gap-1"
              >
                {(
                  [
                    { id: 'url', label: 'Shorten URL', icon: Link2 },
                    { id: 'upload', label: 'Upload & Create Short Link', icon: FileUp },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = heroMode === tab.id;
                  return (
                    <button
                      key={tab.id}
                      role="tab"
                      type="button"
                      aria-selected={active}
                      onClick={() => setHeroMode(tab.id)}
                      className={`relative flex-1 sm:flex-initial px-2.5 sm:px-3.5 py-2 rounded-lg text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                        active
                          ? 'text-white'
                          : 'text-slate-600 dark:text-[#8b849b] hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="hero-mode-pill"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff]"
                        />
                      )}
                      <Icon className="w-3.5 h-3.5 relative z-10 shrink-0" />
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              <AnimatedTabPanel tabKey={heroMode}>
                {heroMode === 'url' ? (
                  <form onSubmit={handleShortenPreview} className="space-y-3">
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <div className="flex-1">
                        <label htmlFor="hero-url" className="sr-only">
                          Destination URL
                        </label>
                        <input
                          id="hero-url"
                          type="text"
                          inputMode="url"
                          value={urlInput}
                          onChange={(e) => setUrlInput(e.target.value)}
                          placeholder={t('shorten_placeholder')}
                          className="w-full h-11 px-3.5 rounded-xl border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-sm text-slate-900 dark:text-[#f5f7ff] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#8a2be2]"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={checking}
                        className="le-wipe-btn-primary le-btn-shine h-11 px-6 inline-flex items-center justify-center gap-2 text-sm font-semibold text-white bg-gradient-to-r from-[#8a2be2] to-[#3977ff] disabled:opacity-60 rounded-xl whitespace-nowrap shrink-0"
                      >
                        <Link2 className="w-4 h-4" />
                        <span>
                          {checking ? 'Validating...' : isAuthenticatedUser ? 'Shorten in Dashboard' : t('shorten_cta')}
                        </span>
                      </button>
                    </div>

                    {validationError && (
                      <p role="alert" className="text-xs font-medium text-[#E05252]">
                        {validationError}
                      </p>
                    )}

                    {validatedPreview && (
                      <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-[#16A36A]/15 border border-emerald-200 dark:border-[#16A36A]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="text-xs text-emerald-900 dark:text-emerald-200 space-y-0.5 min-w-0">
                          <p className="font-semibold">URL Verified Safe ({validatedPreview.hostname})</p>
                          <p className="truncate opacity-85">{validatedPreview.normalizedUrl}</p>
                        </div>
                        <AppLink
                          href="/register"
                          className="le-wipe-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#16A36A] rounded-lg whitespace-nowrap shrink-0"
                        >
                          <span>Create Free Account to Save</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </AppLink>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-slate-500 dark:text-[#8b849b]">
                      <span>Every link runs through SSRF, phishing &amp; 10s gate checks.</span>
                      <div className="flex items-center gap-3">
                        <AppLink
                          href="/go/demo-guide"
                          className="font-medium text-slate-700 dark:text-slate-200 hover:text-[#3977ff] underline underline-offset-4"
                        >
                          Try 8-Step Demo
                        </AppLink>
                        <span aria-hidden="true">·</span>
                        <button
                          type="button"
                          onClick={handleCopyDemo}
                          className="le-wipe-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#2a2342] font-medium text-slate-700 dark:text-slate-200"
                        >
                          {copiedSample ? <Check className="w-3.5 h-3.5 text-[#16a36a]" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>Copy Sample</span>
                        </button>
                      </div>
                    </div>
                  </form>
                ) : (
                  <div className="space-y-4 py-1">
                    <p className="text-sm text-slate-600 dark:text-[#8b849b] leading-relaxed">
                      Drop a ZIP, APK, PDF, image, or media file in your dashboard and get a{' '}
                      <span className="font-mono text-slate-900 dark:text-white">/go/</span> short link immediately.
                      Verified downloads credit {currencyMeta.code} automatically.
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="text-xs font-mono text-slate-500 dark:text-[#8b849b]">
                        ZIP · APK · PDF · PNG · MP4 · Magic-Byte Verified
                      </span>
                      <AppLink
                        href={isAuthenticatedUser ? '/dashboard/upload' : '/register'}
                        className="le-wipe-btn-primary le-btn-shine h-10 px-5 inline-flex items-center gap-2 text-xs font-semibold text-white bg-gradient-to-r from-[#8a2be2] to-[#3977ff] rounded-xl whitespace-nowrap shrink-0"
                      >
                        <FileUp className="w-4 h-4" />
                        <span>{t('upload_feature_cta')}</span>
                      </AppLink>
                    </div>
                  </div>
                )}
              </AnimatedTabPanel>
            </div>
          </motion.div>

          <motion.div {...fadeUp(0.1)} className="lg:col-span-5">
            <div className="le-highlight-card le-structured-box rounded-2xl border border-slate-200 dark:border-[#2a2342] bg-white dark:bg-[#1a1528] p-6 sm:p-7 shadow-xl shadow-slate-200/40 dark:shadow-black/50 space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[#7c3aed] dark:text-[#c084fc]">
                    Publisher Daily Potential
                  </p>
                  <p className="mt-1.5 font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-[#f5f7ff] tabular-nums">
                    {settings.dailyEarningHighlight && !settings.dailyEarningHighlight.includes('$')
                      ? settings.dailyEarningHighlight
                      : 'Up to ₹3,000/day'}
                  </p>
                </div>
                <div className="w-11 h-11 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-500/20">
                  <CurrencyIcon className="w-5 h-5" />
                </div>
              </div>

              <p className="text-xs sm:text-sm text-slate-600 dark:text-[#8b849b] leading-relaxed">
                Every verified short link click and file download credits {currencyMeta.code} directly to your wallet at{' '}
                <span className="font-mono font-semibold text-slate-900 dark:text-white">
                  {formatINR(perCompletionPaise)}
                </span>{' '}
                per valid completion ({formatINR(activeCpmPaise)} per 1,000), paid via UPI or Bank Transfer.
              </p>

              <div className="divide-y divide-slate-100 dark:divide-[#2a2342] border border-slate-200 dark:border-[#2a2342] rounded-xl bg-slate-50/80 dark:bg-[#120e1f] px-4">
                {[
                  {
                    views: '1,000 verified clicks & downloads',
                    amount: formatINR(activeCpmPaise),
                  },
                  {
                    views: '5,000 verified clicks & downloads',
                    amount: formatINR(5 * activeCpmPaise),
                  },
                  {
                    views: '10,000 verified clicks / day',
                    amount: formatINR(10 * activeCpmPaise),
                  },
                ].map((tier) => (
                  <div key={tier.views} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-600 dark:text-[#8b849b]">{tier.views}</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-[#f5f7ff] tabular-nums">
                      {tier.amount}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <AppLink
                  href={isAuthenticatedUser ? '/dashboard' : '/register'}
                  className="le-wipe-btn-primary le-btn-shine flex-1 h-11 px-5 inline-flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold text-white bg-gradient-to-r from-[#8a2be2] to-[#3977ff] rounded-xl whitespace-nowrap"
                >
                  <span>{isAuthenticatedUser ? 'Open Publisher Dashboard' : 'Create Free Account'}</span>
                  <ArrowRight className="w-4 h-4" />
                </AppLink>
              </div>
            </div>
          </motion.div>
        </div>

        {/* Live CPM Payout Rate Banner */}
        <LiveCpmBanner className="mt-8" />

        {/* Structured Staggered 4-Metric Strip */}
        <StaggerGrid stagger={0.07} className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StaggerItem>
            <div className="le-wipe-card le-structured-box h-full bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-[#8b849b]">Countdown Gate</p>
              <p className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-[#f5f7ff] tabular-nums">
                {stats?.activeRedirectSeconds ?? settings.defaultRedirectSeconds}s
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-[#8b849b]">Server-signed URL &amp; file timer</p>
            </div>
          </StaggerItem>
          <StaggerItem>
            <div className="le-wipe-card le-structured-box h-full bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-[#8b849b]">Minimum UPI Payout</p>
              <p className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-[#f5f7ff] tabular-nums">
                {formatINR(stats?.minWithdrawalPaise ?? settings.minWithdrawalPaise)}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-[#8b849b]">Settled to verified UPI VPA</p>
            </div>
          </StaggerItem>
          <StaggerItem>
            <div className="le-wipe-card le-structured-box h-full bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-[#8b849b]">Active File Short Links</p>
              <p className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-[#f5f7ff] tabular-nums">
                {stats?.uploadedFilesCount ?? 0}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-[#8b849b]">Live count from storage vault</p>
            </div>
          </StaggerItem>
          <StaggerItem>
            <div className="le-wipe-card le-structured-box h-full bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-[#8b849b]">Verified Downloads</p>
              <p className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-[#f5f7ff] tabular-nums">
                {stats?.verifiedDownloadsCount ?? 0}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-[#8b849b]">Anti-bot &amp; countdown verified</p>
            </div>
          </StaggerItem>
        </StaggerGrid>

        {/* Admin-Managed Homepage Advertisement Slot */}
        <SiteAdSlot placement="home_mid" className="mt-8" />
        <GoogleAdSenseSlot placement="homepage" className="mt-6" />
      </section>

      {/* Sleek 3-Step Animated Workflow */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 border-t border-slate-200 dark:border-[#2a2342]">
        <ScrollRevealBlock className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-8">
          <div className="max-w-2xl">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-[#f5f7ff]">
              {t('how_it_works_title')}
            </h2>
            <p className="mt-2 text-sm sm:text-base text-slate-600 dark:text-[#8b849b]">
              One clean workflow from link creation or file upload to verified {currencyMeta.code} payout.
            </p>
          </div>
          <LinkFlowDiagram className="w-full lg:w-auto lg:min-w-[540px] lg:shrink-0" />
        </ScrollRevealBlock>

        <StaggerGrid inView stagger={0.08} className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[
            {
              num: '01. Shorten or Upload',
              icon: ShieldCheck,
              desc: 'Paste a URL or drop a file to receive a clean /go/ link after automatic safety and magic-byte verification.',
            },
            {
              num: '02. Safe 10s Gate',
              icon: Timer,
              desc: 'Visitors clear a server-signed 10-second verification timer alongside compliant placements.',
            },
            {
              num: `03. Instant ${currencyMeta.code} Payouts`,
              icon: CurrencyIcon,
              desc: `Verified visits and downloads credit your ${currencyMeta.code} wallet ledger for settlement to your payout account.`,
            },
          ].map((step) => {
            const Icon = step.icon;
            return (
              <StaggerItem key={step.num}>
                <div className="le-wipe-card le-structured-box h-full bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-6">
                  <div className="w-10 h-10 rounded-xl bg-[#8a2be2]/15 text-[#7c3aed] dark:text-[#c084fc] border border-[#8a2be2]/20 flex items-center justify-center mb-4">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-[#f5f7ff]">
                    {step.num}
                  </h3>
                  <p className="mt-2 text-sm text-slate-600 dark:text-[#8b849b] leading-relaxed">
                    {step.desc}
                  </p>
                </div>
              </StaggerItem>
            );
          })}
        </StaggerGrid>
      </section>

      {/* Capabilities Bento */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 border-t border-slate-200 dark:border-[#2a2342]">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <ScrollRevealBlock className="lg:col-span-5 flex">
            <div className="le-wipe-card le-structured-box w-full rounded-2xl border border-slate-200 dark:border-[#2a2342] bg-white dark:bg-[#1a1528] p-6 sm:p-7 flex flex-col justify-between gap-5">
              <div className="space-y-2">
                <p className="font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[#3977ff]">
                  Daily &amp; Monthly Payout Math
                </p>
                <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-[#f5f7ff]">
                  Earn{' '}
                  {settings.dailyEarningHighlight && !settings.dailyEarningHighlight.includes('$')
                    ? settings.dailyEarningHighlight
                    : 'Up to ₹3,000/day'}{' '}
                  from shared traffic
                </h2>
                <p className="text-sm text-slate-600 dark:text-[#8b849b] leading-relaxed">
                  Track every click, file download, referral bonus, and UTR withdrawal settlement in real time.
                </p>
              </div>

              <EarningsSparkAccent />

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]">
                  <p className="text-slate-500 dark:text-[#8b849b]">Monthly Potential</p>
                  <p className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-[#f5f7ff] tabular-nums">
                    {formatINR(300 * activeCpmPaise)}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]">
                  <p className="text-slate-500 dark:text-[#8b849b]">Min UPI Payout</p>
                  <p className="mt-1 font-display text-lg font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {formatINR(stats?.minWithdrawalPaise ?? settings.minWithdrawalPaise)}
                  </p>
                </div>
              </div>
            </div>
          </ScrollRevealBlock>

          <StaggerGrid inView stagger={0.08} className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-5">
            <StaggerItem className="sm:col-span-2">
              <div className="le-highlight-card le-structured-box h-full bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-6">
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-[#f5f7ff]">
                  Transparent Publisher Earnings in {currencyMeta.label}
                </h2>
                <p className="mt-2 text-sm text-slate-600 dark:text-[#8b849b] leading-relaxed">
                  Publishers earn {100 - settings.platformCommissionPct}% of server-verified partner revenue tracked on
                  an immutable {currencyMeta.label} wallet ledger with fast UPI &amp; Bank withdrawals.
                </p>
              </div>
            </StaggerItem>

            <StaggerItem>
              <div className="le-wipe-card le-structured-box h-full bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-6">
                <QrCode className="w-5 h-5 text-[#3977ff] mb-3" />
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-[#f5f7ff]">
                  Developer Tools &amp; QR
                </h3>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-[#8b849b]">
                  Quick Link (/st), Mass Link Shrinker, Full Page Script, and instant PNG QR downloads.
                </p>
              </div>
            </StaggerItem>

            <StaggerItem>
              <div className="le-wipe-card le-structured-box h-full bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-6">
                <Users className="w-5 h-5 text-[#8a2be2] mb-3" />
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-[#f5f7ff]">
                  {t('referral_title')} ({settings.referralCommissionPct}%)
                </h3>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-[#8b849b]">
                  Earn {settings.referralCommissionPct}% lifetime commission on qualified referred publisher earnings.
                </p>
              </div>
            </StaggerItem>
          </StaggerGrid>
        </div>
      </section>

      {/* Quiet Final CTA Strip */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16">
        <ScrollRevealBlock>
          <div className="le-highlight-card le-structured-box bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="max-w-xl space-y-2.5">
              <BrandLogo
                logoUrl={settings.logoUrl}
                siteName={settings.siteName || 'LinkEarn'}
                heightClass="h-8"
              />
              <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-[#f5f7ff]">
                {t('cta_title')}
              </h2>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-[#8b849b]">
                Create a free account in seconds—no username hoops, start shortening URLs or uploading files right away.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <AppLink
                href="/register"
                className="le-wipe-btn-primary le-btn-shine inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-gradient-to-r from-[#8a2be2] to-[#3977ff] rounded-xl whitespace-nowrap shrink-0"
              >
                <span>{t('cta_button')}</span>
                <ArrowRight className="w-4 h-4" />
              </AppLink>
              <AppLink
                href="/faq"
                className="le-wipe-btn inline-flex items-center px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-[#2a2342] rounded-xl whitespace-nowrap shrink-0"
              >
                Read FAQ
              </AppLink>
            </div>
          </div>
        </ScrollRevealBlock>
      </section>
    </div>
  );
}

