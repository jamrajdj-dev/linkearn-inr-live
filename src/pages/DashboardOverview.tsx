import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Bolt,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileUp,
  HardDrive,
  Headset,
  Link2,
  Mail,
  Megaphone,
  MessageCircle,
  MonitorSmartphone,
  MousePointerClick,
  Send,
  Share2,
  ShieldAlert,
  TrendingUp,
  Trophy,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../lib/authContext';
import { formatINR, getCurrencyMeta } from '../lib/core/economics';
import { formatBytes } from '../lib/core/fileValidator';
import { shareShortLink } from '../lib/core/shareUtils';
import { AppLink } from '../lib/router';
import { LiveCpmBanner } from '../components/LiveCpmBanner';
import { AnimatedTabPanel, MotionCard, StaggerGrid, StaggerItem } from '../components/PageMotion';
import { useToast } from '../components/ToastProvider';
import type {
  ClickEventRecord,
  ShortLink,
  UserDashboardStats,
  UserWalletSummary,
  WalletTransactionRecord,
} from '../types/linkearn';

type AnalyticsWindow = 'today' | '7d' | '30d' | 'custom';
type TrendMetric = 'combined' | 'clicks' | 'earnings';

function toMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (typeof ts === 'string') return Date.parse(ts) || 0;
  if (typeof ts === 'object' && typeof (ts as { toMillis?: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  return 0;
}

export function DashboardOverview({ analyticsMode = false }: { analyticsMode?: boolean }) {
  const {
    firebaseUser,
    registeredUser,
    wallet: ctxWallet,
    settings,
    activeCpmPaise,
    getIdToken,
    resendVerification,
  } = useAuth();
  const { pushToast } = useToast();

  const [links, setLinks] = useState<ShortLink[]>([]);
  const [clicks, setClicks] = useState<ClickEventRecord[]>([]);
  const [transactions, setTransactions] = useState<WalletTransactionRecord[]>([]);
  const [wallet, setWallet] = useState<UserWalletSummary | null>(ctxWallet);
  const [dbStats, setDbStats] = useState<UserDashboardStats | null>(null);
  const [payoutLabel, setPayoutLabel] = useState<string>('Not linked');
  const [analyticsWindow, setAnalyticsWindow] = useState<AnalyticsWindow>('today');
  const [trendMetric, setTrendMetric] = useState<TrendMetric>('combined');
  const [loading, setLoading] = useState(true);
  const [globalCpmPaise, setGlobalCpmPaise] = useState(activeCpmPaise || 20000);

  const [quickUrl, setQuickUrl] = useState('');
  const [quickCreating, setQuickCreating] = useState(false);
  const [quickCreatedCode, setQuickCreatedCode] = useState<string | null>(null);
  const quickInFlightRef = useRef(false);

  const authHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const token = await getIdToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, [getIdToken]);

  useEffect(() => {
    setWallet(ctxWallet);
  }, [ctxWallet]);

  useEffect(() => {
    if (activeCpmPaise > 0) {
      setGlobalCpmPaise(activeCpmPaise);
    }
  }, [activeCpmPaise]);

  const refreshDashboardStats = useCallback(async () => {
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/user/dashboard-stats', { headers, credentials: 'include' });
      if (res.ok) {
        const data = await res.json();
        if (data.stats) setDbStats(data.stats as UserDashboardStats);
      }
    } catch {
      // Ignore transient error
    }
  }, [authHeaders]);

  useEffect(() => {
    let active = true;
    const loadOverview = async () => {
      try {
        const headers = await authHeaders();
        const opts: RequestInit = { headers, credentials: 'include' };
        const [pubRes, walletRes, linksRes, clicksRes, txRes, upiRes, bankRes, statsRes] = await Promise.all([
          fetch('/api/public/settings'),
          fetch('/api/user/wallet', opts),
          fetch('/api/links', opts),
          fetch('/api/user/clicks', opts),
          fetch('/api/user/transactions', opts),
          fetch('/api/user/upi', opts),
          fetch('/api/user/bank-accounts', opts),
          fetch('/api/user/dashboard-stats', opts),
        ]);

        if (!active) return;

        if (pubRes.ok) {
          const pubData = await pubRes.json();
          if (typeof pubData?.ads?.globalCpmPaise === 'number') {
            setGlobalCpmPaise(pubData.ads.globalCpmPaise);
          }
        }
        if (walletRes.ok) {
          const wData = await walletRes.json();
          if (wData.wallet) setWallet(wData.wallet);
          if (typeof wData.limits?.globalCpmPaise === 'number') {
            setGlobalCpmPaise(wData.limits.globalCpmPaise);
          }
        }
        if (linksRes.ok) {
          const lData = await linksRes.json();
          setLinks(Array.isArray(lData.links) ? (lData.links as ShortLink[]) : []);
        }
        if (clicksRes.ok) {
          const cData = await clicksRes.json();
          setClicks(Array.isArray(cData.clicks) ? (cData.clicks as ClickEventRecord[]) : []);
        }
        if (txRes.ok) {
          const tData = await txRes.json();
          setTransactions(
            Array.isArray(tData.transactions) ? (tData.transactions as WalletTransactionRecord[]) : []
          );
        }
        if (statsRes.ok) {
          const sData = await statsRes.json();
          if (sData.stats) setDbStats(sData.stats as UserDashboardStats);
        }

        let linkedLabel = 'Not linked';
        if (upiRes.ok) {
          const uData = await upiRes.json();
          const upis = Array.isArray(uData.upiAccounts) ? uData.upiAccounts : [];
          const defUpi = upis.find((u: { isDefault?: boolean }) => u.isDefault) || upis[0];
          if (defUpi?.upiId) linkedLabel = String(defUpi.upiId);
        }
        if (linkedLabel === 'Not linked' && bankRes.ok) {
          const bData = await bankRes.json();
          const banks = Array.isArray(bData.bankAccounts) ? bData.bankAccounts : [];
          const defBank = banks.find((b: { isDefault?: boolean }) => b.isDefault) || banks[0];
          if (defBank?.maskedAccountNumber) {
            linkedLabel = `${defBank.bankName} (${defBank.maskedAccountNumber})`;
          }
        }
        setPayoutLabel(linkedLabel);
      } catch {
        // Keep current dashboard UI gracefully
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadOverview();
    return () => {
      active = false;
    };
  }, [authHeaders]);

  const metrics = useMemo(() => {
    const totalLinks = dbStats?.totalShortLinks ?? links.length;
    const totalClicks = dbStats?.totalClicks ?? links.reduce((sum, l) => sum + (l.totalClicks || 0), 0);
    const validClicks = links.reduce((sum, l) => sum + (l.eligibleClicks || 0), 0);
    const invalidClicks = links.reduce((sum, l) => sum + (l.invalidClicks || 0), 0);

    const now = Date.now();
    const dayStart = now - 24 * 60 * 60 * 1000;
    const todayClicks = dbStats?.todayClicks ?? clicks.filter((c) => toMillis(c.createdAt) >= dayStart).length;

    return {
      totalLinks,
      totalClicks,
      validClicks,
      invalidClicks,
      todayClicks,
    };
  }, [dbStats, links, clicks]);

  const hourlyTrafficSeries = useMemo(() => {
    const now = Date.now();
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const startMs = startOfDay.getTime();
    const buckets = Array.from({ length: 24 }, (_, hour) => ({
      hourLabel:
        hour === 0 ? '12 AM' : hour < 12 ? `${hour} AM` : hour === 12 ? '12 PM' : `${hour - 12} PM`,
      clicks: 0,
    }));

    for (const c of clicks) {
      const ts = toMillis(c.createdAt);
      if (ts >= startMs && ts <= now) {
        const h = new Date(ts).getHours();
        if (buckets[h]) buckets[h].clicks += 1;
      }
    }
    return buckets;
  }, [clicks]);

  const filteredClicks = useMemo(() => {
    const now = Date.now();
    const cutoff =
      analyticsWindow === 'today'
        ? now - 24 * 60 * 60 * 1000
        : analyticsWindow === '7d'
          ? now - 7 * 24 * 60 * 60 * 1000
          : now - 30 * 24 * 60 * 60 * 1000;
    return clicks.filter((c) => {
      const ts = toMillis(c.createdAt);
      return ts === 0 || ts >= cutoff;
    });
  }, [clicks, analyticsWindow]);

  const analyticsSeries = useMemo(() => {
    const labels =
      analyticsWindow === 'today'
        ? ['12 AM', '4 AM', '8 AM', '12 PM', '4 PM', '8 PM', 'Now']
        : analyticsWindow === '7d'
          ? ['Day 1', 'Day 2', 'Day 3', 'Day 4', 'Day 5', 'Day 6', 'Today']
          : ['W1', 'W2', 'W3', 'W4'];

    const estEarningsRupees = Number(((wallet?.totalEarningsPaise ?? 0) / 100).toFixed(2));
    return labels.map((label, idx) => ({
      label,
      clicks: idx === labels.length - 1 ? filteredClicks.length || metrics.validClicks : 0,
      earnings: idx === labels.length - 1 ? estEarningsRupees : 0,
    }));
  }, [analyticsWindow, filteredClicks.length, metrics.validClicks, wallet?.totalEarningsPaise]);

  const topology = useMemo(() => {
    const counts = {
      mobile: 0,
      desktop: 0,
      tablet: 0,
      chrome: 0,
      safari: 0,
      firefox: 0,
      edge: 0,
      other: 0,
    };

    for (const c of filteredClicks) {
      const deviceStr = String(c.device || '').toLowerCase();
      if (deviceStr.includes('mobile') || deviceStr.includes('android') || deviceStr.includes('iphone')) {
        counts.mobile += 1;
      } else if (deviceStr.includes('tablet') || deviceStr.includes('ipad')) {
        counts.tablet += 1;
      } else {
        counts.desktop += 1;
      }

      const raw = `${deviceStr} ${String((c as unknown as { browser?: string }).browser || '')}`.toLowerCase();
      if (raw.includes('edg')) counts.edge += 1;
      else if (raw.includes('firefox')) counts.firefox += 1;
      else if (raw.includes('safari') && !raw.includes('chrome')) counts.safari += 1;
      else if (raw.includes('chrome')) counts.chrome += 1;
      else counts.other += 1;
    }

    const total = filteredClicks.length;
    const pct = (n: number) => (total === 0 ? 0 : Math.round((n / total) * 100));
    return {
      total,
      mobilePct: pct(counts.mobile),
      desktopPct: pct(counts.desktop),
      tabletPct: pct(counts.tablet),
      browsers: [
        { name: 'CHROME', count: counts.chrome },
        { name: 'SAFARI', count: counts.safari },
        { name: 'FIREFOX', count: counts.firefox },
        { name: 'EDGE', count: counts.edge },
        { name: 'OTHER', count: counts.other },
      ],
    };
  }, [filteredClicks]);

  const topLinks = useMemo(() => {
    return [...links]
      .filter((l) => (l.totalClicks || 0) > 0)
      .sort((a, b) => (b.totalClicks || 0) - (a.totalClicks || 0))
      .slice(0, 8);
  }, [links]);

  const copyShortLink = async (code: string) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/go/${code}`);
      pushToast(`Copied /go/${code} to clipboard.`, 'success');
    } catch {
      pushToast('Unable to copy automatically.', 'error');
    }
  };

  const handleShareLink = async (link: ShortLink) => {
    const res = await shareShortLink({
      shortCode: link.shortCode,
      title: link.title || link.shortCode,
      getIdToken,
    });
    if (res.method === 'cancelled') return;
    if (!res.ok) {
      pushToast('Unable to share link.', 'error');
      return;
    }
    pushToast(
      res.method === 'native' ? `Shared /go/${link.shortCode}` : `Link /go/${link.shortCode} copied for sharing.`,
      'success'
    );
    void refreshDashboardStats();
  };

  const shortenQuickValue = useCallback(
    async (rawUrl: string) => {
      const trimmed = rawUrl.trim();
      if (!trimmed || quickInFlightRef.current) return;
      quickInFlightRef.current = true;
      setQuickCreating(true);
      try {
        const headers = await authHeaders();
        const res = await fetch('/api/links', {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ url: trimmed }),
        });
        const data = await res.json();
        if (!res.ok || !data.link) {
          pushToast(data.error || 'Destination URL failed safety validation.', 'error');
          return;
        }
        const created = data.link as ShortLink;
        setLinks((prev) => [created, ...prev.filter((l) => l.shortCode !== created.shortCode)]);
        setQuickCreatedCode(created.shortCode);
        setQuickUrl('');
        pushToast(`Created short link /go/${created.shortCode}.`, 'success');
        void refreshDashboardStats();
      } catch {
        pushToast('Could not create short link.', 'error');
      } finally {
        quickInFlightRef.current = false;
        setQuickCreating(false);
      }
    },
    [authHeaders, pushToast, refreshDashboardStats]
  );

  const handleQuickShorten = async (e: React.FormEvent) => {
    e.preventDefault();
    await shortenQuickValue(quickUrl);
  };

  if (analyticsMode) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-[#7c3aed] dark:text-[#c084fc]" />
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-[#f5f7ff]">
                Advanced Analytics
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-[#8b849b]">
              Deep telemetry into traffic retention, verified earnings, and device topology.
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] self-start">
            {(
              [
                { id: 'today', label: 'Today' },
                { id: '7d', label: '7 Days' },
                { id: '30d', label: '30 Days' },
                { id: 'custom', label: 'Custom' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setAnalyticsWindow(tab.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                  analyticsWindow === tab.id
                    ? 'bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white'
                    : 'text-slate-600 dark:text-[#8b849b] hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <MotionCard delay={0.04} highlight className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-[#f5f7ff]">
                  Performance Trend
                </h3>
                <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-[#120e1f] text-[10px] font-medium text-slate-600 dark:text-[#8b849b] capitalize">
                  {analyticsWindow}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-[#8b849b] tabular-nums">
                Clicks: <span className="font-semibold text-slate-900 dark:text-white">{filteredClicks.length}</span> ·{' '}
                Total Earnings:{' '}
                <span className="font-semibold text-[#16a36a] dark:text-[#2ecc71]">
                  {formatINR(wallet?.totalEarningsPaise ?? 0)}
                </span>
              </p>
            </div>

            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342]">
              {(['combined', 'clicks', 'earnings'] as TrendMetric[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setTrendMetric(m)}
                  className={`px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider rounded transition-colors ${
                    trendMetric === m
                      ? 'bg-[#8a2be2]/20 text-[#7c3aed] dark:text-[#c084fc]'
                      : 'text-slate-500 dark:text-[#8b849b]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <AnimatedTabPanel tabKey={`${analyticsWindow}-${trendMetric}`}>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={analyticsSeries} margin={{ top: 10, right: 10, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.15} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="#64748b" />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} stroke="#64748b" />
                  <Tooltip />
                  {(trendMetric === 'combined' || trendMetric === 'clicks') && (
                    <Area
                      type="monotone"
                      dataKey="clicks"
                      name="Verified Clicks"
                      stroke="#8a2be2"
                      fill="#8a2be2"
                      fillOpacity={0.18}
                    />
                  )}
                  {(trendMetric === 'combined' || trendMetric === 'earnings') && (
                    <Area
                      type="monotone"
                      dataKey="earnings"
                      name={`Earnings (${getCurrencyMeta(settings.currency).code})`}
                      stroke="#2ecc71"
                      fill="#2ecc71"
                      fillOpacity={0.14}
                    />
                  )}
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </AnimatedTabPanel>
        </MotionCard>

        <MotionCard delay={0.1} wipe className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MonitorSmartphone className="w-4 h-4 text-[#0ea5e9] dark:text-[#00d2ff]" />
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-[#f5f7ff]">
                  Device &amp; Browser Topology
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-[#8b849b]">
                  Hardware and client distribution of validated clicks.
                </p>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-[11px] font-mono text-slate-600 dark:text-[#8b849b]">
              {topology.total} Samples
            </span>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-[#8b849b]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#8a2be2]" />
                Mobile ({topology.mobilePct}%)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#00d2ff]" />
                Desktop ({topology.desktopPct}%)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#f1c40f]" />
                Tablet ({topology.tabletPct}%)
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full overflow-hidden bg-slate-100 dark:bg-[#120e1f] flex">
              <div style={{ width: `${topology.mobilePct}%` }} className="bg-[#8a2be2]" />
              <div style={{ width: `${topology.desktopPct}%` }} className="bg-[#00d2ff]" />
              <div style={{ width: `${topology.tabletPct}%` }} className="bg-[#f1c40f]" />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {topology.browsers.map((b) => (
              <div
                key={b.name}
                className="p-3 rounded-lg border border-slate-200 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-center space-y-1"
              >
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#8b849b]">
                  {b.name}
                </p>
                <p className="font-mono text-base font-bold tabular-nums text-slate-900 dark:text-[#f5f7ff]">
                  {b.count}
                </p>
              </div>
            ))}
          </div>
        </MotionCard>

        <MotionCard delay={0.16} className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-4">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-[#f5f7ff]">
              Top Performing Assets
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-[#8b849b]">
              High-volume routing links sorted by validated traffic.
            </p>
          </div>
          {topLinks.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500 dark:text-[#8b849b]">
              No active link stats recorded for this timeframe.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-[#2a2342] text-[10px] uppercase tracking-wider text-slate-500 dark:text-[#8b849b]">
                    <th className="py-2 font-semibold">Resource / Destination</th>
                    <th className="py-2 font-semibold text-right">Clicks</th>
                    <th className="py-2 font-semibold text-right">Short Endpoint</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#2a2342]">
                  {topLinks.map((item) => (
                    <tr key={item.shortCode}>
                      <td className="py-2.5 max-w-xs truncate text-slate-700 dark:text-slate-200">
                        {item.title || item.destinationUrl}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums font-semibold">
                        {item.totalClicks}
                      </td>
                      <td className="py-2.5 text-right font-mono text-[#7c3aed] dark:text-[#c084fc]">
                        <AppLink href={`/go/${item.shortCode}`} className="hover:underline">
                          /go/{item.shortCode}
                        </AppLink>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </MotionCard>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {firebaseUser && !firebaseUser.emailVerified && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="text-sm text-amber-900 dark:text-amber-200">
              <p className="font-semibold">Email verification pending</p>
              <p className="text-xs opacity-85">Verify your email to unlock full publisher account trust and fast payouts.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void resendVerification().then(() => pushToast('Verification email sent.', 'success'))}
            className="px-3.5 py-2 text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white rounded-lg shrink-0"
          >
            Resend Verification
          </button>
        </div>
      )}

      {settings.announcementBanner && (
        <div className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-4 flex items-start gap-3">
          <Megaphone className="w-4 h-4 text-[#00d2ff] shrink-0 mt-0.5" />
          <div className="text-xs">
            <p className="font-bold uppercase tracking-wider text-[#0ea5e9] dark:text-[#00d2ff]">
              Announcement
            </p>
            <p className="text-slate-700 dark:text-slate-200 mt-0.5">{settings.announcementBanner}</p>
          </div>
        </div>
      )}

      <LiveCpmBanner />

      {/* Core 4-Card Wallet & Revenue Grid */}
      <StaggerGrid stagger={0.05} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StaggerItem>
          <div className="le-wipe-card le-structured-box h-full bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#8b849b]">
              <span>Wallet Balance</span>
              <span className="w-7 h-7 rounded-lg bg-[#16a36a]/12 dark:bg-[#2ecc71]/15 flex items-center justify-center">
                <Wallet className="w-4 h-4 text-[#16a36a] dark:text-[#2ecc71]" />
              </span>
            </div>
            <p className="mt-2 font-display text-2xl font-bold tabular-nums text-[#16a36a] dark:text-[#2ecc71]">
              {formatINR(wallet?.availableBalancePaise ?? 0)}
            </p>
          </div>
        </StaggerItem>

        <StaggerItem>
          <div className="le-wipe-card le-structured-box h-full bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#8b849b]">
              <span>Average CPM (1K)</span>
              <span className="w-7 h-7 rounded-lg bg-[#0ea5e9]/12 dark:bg-[#00d2ff]/15 flex items-center justify-center">
                <Bolt className="w-4 h-4 text-[#0ea5e9] dark:text-[#00d2ff]" />
              </span>
            </div>
            <p className="mt-2 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-[#f5f7ff]">
              {formatINR(globalCpmPaise)}
            </p>
          </div>
        </StaggerItem>

        <StaggerItem>
          <div className="le-wipe-card le-structured-box h-full bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#8b849b]">
              <span>Total Paid</span>
              <span className="w-7 h-7 rounded-lg bg-[#7c3aed]/12 dark:bg-[#8a2be2]/20 flex items-center justify-center">
                <CheckCircle2 className="w-4 h-4 text-[#7c3aed] dark:text-[#c084fc]" />
              </span>
            </div>
            <p className="mt-2 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-[#f5f7ff]">
              {formatINR(wallet?.totalWithdrawalsPaise ?? 0)}
            </p>
          </div>
        </StaggerItem>

        <StaggerItem>
          <div className="le-wipe-card le-structured-box h-full bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#8b849b]">
              <span>Total Earnings</span>
              <span className="w-7 h-7 rounded-lg bg-[#d97706]/12 dark:bg-[#f1c40f]/15 flex items-center justify-center">
                <Trophy className="w-4 h-4 text-[#d97706] dark:text-[#f1c40f]" />
              </span>
            </div>
            <p className="mt-2 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-[#f5f7ff]">
              {formatINR(wallet?.totalEarningsPaise ?? 0)}
            </p>
          </div>
        </StaggerItem>
      </StaggerGrid>

      {/* Real Database Counts: Uploads, Links, Shares, Clicks, Downloads, Storage */}
      <StaggerGrid stagger={0.04} className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <StaggerItem>
          <div className="le-structured-box h-full bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-4 space-y-1">
            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-[#8b849b]">
              <span>Uploaded Files</span>
              <FileUp className="w-3.5 h-3.5 text-[#7c3aed]" />
            </div>
            <p className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
              {dbStats?.totalUploadedFiles ?? 0}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-[#8b849b]">
              {dbStats?.activeUploadedFiles ?? 0} Active
            </p>
          </div>
        </StaggerItem>

        <StaggerItem>
          <div className="le-structured-box h-full bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-4 space-y-1">
            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-[#8b849b]">
              <span>Short Links</span>
              <Link2 className="w-3.5 h-3.5 text-[#3977ff]" />
            </div>
            <p className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
              {dbStats?.totalShortLinks ?? links.length}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-[#8b849b]">
              {dbStats?.urlShortLinksCount ?? 0} URL · {dbStats?.fileShortLinksCount ?? 0} File
            </p>
          </div>
        </StaggerItem>

        <StaggerItem>
          <div className="le-structured-box h-full bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-4 space-y-1">
            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-[#8b849b]">
              <span>Share Actions</span>
              <Share2 className="w-3.5 h-3.5 text-sky-500" />
            </div>
            <p className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
              {dbStats?.totalShareActions ?? 0}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-[#8b849b]">Verified shares</p>
          </div>
        </StaggerItem>

        <StaggerItem>
          <div className="le-structured-box h-full bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-4 space-y-1">
            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-[#8b849b]">
              <span>Total Clicks</span>
              <MousePointerClick className="w-3.5 h-3.5 text-amber-500" />
            </div>
            <p className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
              {dbStats?.totalClicks ?? metrics.totalClicks}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-[#8b849b]">
              {dbStats?.todayClicks ?? 0} Today · {dbStats?.monthlyClicks ?? 0} 30d
            </p>
          </div>
        </StaggerItem>

        <StaggerItem>
          <div className="le-structured-box h-full bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-4 space-y-1">
            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-[#8b849b]">
              <span>Downloads</span>
              <Download className="w-3.5 h-3.5 text-emerald-500" />
            </div>
            <p className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
              {dbStats?.totalDownloads ?? 0}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-[#8b849b]">
              {dbStats?.todayDownloads ?? 0} Today · {dbStats?.monthlyDownloads ?? 0} 30d
            </p>
          </div>
        </StaggerItem>

        <StaggerItem>
          <div className="le-structured-box h-full bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-4 space-y-1">
            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-[#8b849b]">
              <span>Storage Used</span>
              <HardDrive className="w-3.5 h-3.5 text-indigo-500" />
            </div>
            <p className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
              {formatBytes(dbStats?.storageUsedBytes ?? 0)}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-[#8b849b]">
              {formatBytes(dbStats?.storageAvailableBytes ?? 0)} Free
            </p>
          </div>
        </StaggerItem>
      </StaggerGrid>

      {/* Inline Quick Link Shortener */}
      <MotionCard delay={0.18} highlight className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-3">
        <div>
          <span className="text-xs font-semibold text-slate-900 dark:text-[#f5f7ff]">
            Quick Link Shortener {registeredUser ? `· @${registeredUser.username}` : ''}
          </span>
          <p className="text-[11px] text-slate-500 dark:text-[#8b849b]">
            Instant /go/ short link routed through the 8-step verified funnel.
          </p>
        </div>

        <form onSubmit={handleQuickShorten} className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="flex-1 flex items-center h-11 px-3.5 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] focus-within:border-[#8a2be2] transition-colors">
              <Link2 className="w-4 h-4 text-slate-400 dark:text-[#8b849b] mr-2.5 shrink-0" />
              <input
                type="url"
                required
                aria-label="Paste long destination URL"
                value={quickUrl}
                onChange={(e) => setQuickUrl(e.target.value)}
                onPaste={(e) => {
                  const pasted = e.clipboardData?.getData('text')?.trim() || '';
                  if (/^https?:\/\/\S+/i.test(pasted)) {
                    e.preventDefault();
                    setQuickUrl(pasted);
                    void shortenQuickValue(pasted);
                  }
                }}
                placeholder="Paste long destination URL (https://...)"
                className="w-full bg-transparent text-sm text-slate-900 dark:text-[#f5f7ff] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={quickCreating}
              className="le-wipe-btn-primary le-btn-shine h-11 px-6 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
            >
              <span>{quickCreating ? 'Shortening...' : 'Shorten URL'}</span>
              <Bolt className="w-4 h-4" />
            </button>
          </div>
        </form>

        {quickCreatedCode && (
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-emerald-50 dark:bg-[#2ecc71]/15 border border-emerald-200 dark:border-[#2ecc71]/35 text-xs">
            <span className="font-mono font-semibold text-emerald-800 dark:text-emerald-200">
              Ready: {typeof window !== 'undefined' ? window.location.origin : ''}/go/{quickCreatedCode}
            </span>
            <button
              type="button"
              onClick={() => void copyShortLink(quickCreatedCode)}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-md bg-emerald-600 text-white font-semibold"
            >
              <Copy className="w-3 h-3" />
              Copy Link
            </button>
          </div>
        )}
      </MotionCard>

      {/* Lifetime Traffic & Today's Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <MotionCard delay={0.22} className="lg:col-span-5 bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 flex flex-col justify-between space-y-5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#3977ff] inline-flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Total Lifetime Clicks</span>
            </p>
            <p className="mt-2 font-display text-3xl font-bold tabular-nums text-slate-900 dark:text-[#f5f7ff]">
              {metrics.totalClicks}
            </p>
          </div>

          <div className="space-y-2.5 text-xs pt-4 border-t border-slate-100 dark:border-[#2a2342]">
            <div className="flex items-center justify-between">
              <span className="text-slate-600 dark:text-[#8b849b]">Verified Impressions</span>
              <span className="font-mono font-semibold text-[#16a36a] dark:text-[#2ecc71] tabular-nums">
                {metrics.validClicks} Valid · {metrics.invalidClicks} Blocked
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600 dark:text-[#8b849b]">Weekly Activity</span>
              <span className="font-mono font-semibold tabular-nums">
                {dbStats?.weeklyClicks ?? 0} Clicks · {dbStats?.weeklyDownloads ?? 0} Downloads
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600 dark:text-[#8b849b]">Default Payout Destination</span>
              <span className="font-mono text-slate-900 dark:text-[#f5f7ff] truncate max-w-[180px]">
                {payoutLabel}
              </span>
            </div>
          </div>
        </MotionCard>

        <MotionCard delay={0.26} className="lg:col-span-7 bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-500 dark:text-[#e74c3c]">
                Today&apos;s Live Traffic
              </p>
              <p className="mt-0.5 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-[#f5f7ff]">
                {metrics.todayClicks}{' '}
                <span className="text-xs font-normal text-slate-500 dark:text-[#8b849b]">Total Today</span>
              </p>
            </div>
            <AppLink
              href="/dashboard/analytics"
              className="text-xs font-medium text-[#7c3aed] dark:text-[#c084fc] hover:underline"
            >
              Deep Analytics →
            </AppLink>
          </div>

          <div className="h-36 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={hourlyTrafficSeries} margin={{ top: 5, right: 5, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.12} vertical={false} />
                <XAxis dataKey="hourLabel" interval={5} tick={{ fontSize: 10 }} stroke="#64748b" />
                <YAxis allowDecimals={false} tick={{ fontSize: 10 }} stroke="#64748b" />
                <Tooltip />
                <Bar dataKey="clicks" name="Clicks" fill="#8a2be2" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </MotionCard>
      </div>

      {/* Priority Manager Support Banner */}
      <MotionCard delay={0.3} highlight className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#8a2be2] to-[#3977ff] text-white flex items-center justify-center shrink-0 shadow-md shadow-[#8a2be2]/25">
            <Headset className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-[#f5f7ff]">
                Priority Manager Support
              </h2>
              <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-[#2ecc71]/15 text-[#16a36a] dark:text-[#2ecc71] text-[10px] font-semibold">
                Active
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-[#8b849b] mt-0.5">
              Need custom CPM deals, developer integration assistance, or fast payout review?
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {settings.whatsappUrl && (
            <a
              href={settings.whatsappUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#16a36a] hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>WhatsApp</span>
            </a>
          )}
          {settings.telegramUrl && (
            <a
              href={settings.telegramUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0ea5e9] hover:bg-sky-600 text-white text-xs font-semibold"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Telegram</span>
            </a>
          )}
          <AppLink
            href="/dashboard/support"
            className="le-wipe-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-[#2a2342] text-xs font-semibold text-slate-800 dark:text-[#f5f7ff]"
          >
            <Mail className="w-3.5 h-3.5" />
            <span>Open Support Ticket</span>
          </AppLink>
        </div>
      </MotionCard>

      {/* Recent Short Links & Recent Wallet Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <MotionCard delay={0.34} className="lg:col-span-7 bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-[#f5f7ff]">
              Recent Short Links
            </h2>
            <AppLink href="/dashboard/links" className="text-xs font-medium text-[#7c3aed] dark:text-[#a855f7] hover:underline">
              Manage all
            </AppLink>
          </div>

          {loading ? (
            <div className="space-y-2 animate-pulse">
              <div className="h-10 bg-slate-100 dark:bg-[#120e1f] rounded-lg" />
              <div className="h-10 bg-slate-100 dark:bg-[#120e1f] rounded-lg" />
            </div>
          ) : links.length === 0 ? (
            <div className="py-8 text-center space-y-3">
              <p className="text-sm text-slate-600 dark:text-[#8b849b]">
                You haven&apos;t created any short links yet.
              </p>
              <AppLink
                href="/dashboard/links"
                className="le-btn-shine inline-flex items-center px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#8a2be2] to-[#3977ff] hover:opacity-95 rounded-lg"
              >
                Shorten Your First Link
              </AppLink>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-[#2a2342] text-slate-500 dark:text-[#8b849b]">
                    <th className="py-2 font-medium">Short Code</th>
                    <th className="py-2 font-medium">Target</th>
                    <th className="py-2 font-medium text-right">Clicks</th>
                    <th className="py-2 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#2a2342]">
                  {links.slice(0, 5).map((link) => (
                    <tr key={link.shortCode}>
                      <td className="py-2.5 font-mono font-medium text-slate-900 dark:text-[#f5f7ff]">
                        /go/{link.shortCode}
                      </td>
                      <td className="py-2.5 max-w-[200px] truncate text-slate-600 dark:text-[#8b849b]">
                        {link.targetType === 'file' ? link.fileName || link.title : link.destinationUrl}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums">{link.totalClicks}</td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            aria-label={`Copy link ${link.shortCode}`}
                            onClick={() => void copyShortLink(link.shortCode)}
                            className="text-slate-500 dark:text-[#8b849b] hover:text-[#7c3aed] dark:hover:text-[#a855f7]"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Share link ${link.shortCode}`}
                            onClick={() => void handleShareLink(link)}
                            className="text-slate-500 dark:text-[#8b849b] hover:text-[#3977ff]"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                          </button>
                          <AppLink
                            href={`/go/${link.shortCode}`}
                            aria-label={`Open /go/${link.shortCode}`}
                            className="text-slate-500 dark:text-[#8b849b] hover:text-[#3977ff]"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </AppLink>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </MotionCard>

        <MotionCard delay={0.38} className="lg:col-span-5 bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-[#f5f7ff]">
              Recent Wallet Activity
            </h2>
            <AppLink href="/dashboard/earnings" className="text-xs font-medium text-[#7c3aed] dark:text-[#a855f7] hover:underline">
              Full ledger
            </AppLink>
          </div>

          {transactions.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500 dark:text-[#8b849b]">
              No wallet transactions yet. Verified clicks and payouts appear here.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-[#2a2342]">
              {transactions.slice(0, 6).map((tx) => (
                <div key={tx.transactionId} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-medium text-slate-900 dark:text-[#f5f7ff] capitalize">
                      {tx.type.replace(/_/g, ' ')}
                    </p>
                    <p className="text-slate-500 dark:text-[#8b849b] font-mono">{tx.reference}</p>
                  </div>
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      tx.direction === 'credit'
                        ? 'text-[#16a36a] dark:text-[#2ecc71]'
                        : 'text-rose-600 dark:text-[#e74c3c]'
                    }`}
                  >
                    {tx.direction === 'credit' ? '+' : '-'}
                    {formatINR(tx.amountPaise)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </MotionCard>
      </div>
    </div>
  );
}
