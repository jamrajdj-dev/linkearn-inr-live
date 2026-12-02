import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart2,
  CandlestickChart,
  Calculator,
  ExternalLink,
  FileUp,
  FolderOpen,
  Globe2,
  Link2,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '../lib/authContext';
import { formatINR } from '../lib/core/economics';
import {
  buildCpmTerminalDataset,
  priceToSvgY,
  type CpmCandlePoint,
  type CpmChartMode,
  type CpmSeriesMetric,
  type CpmTimeframe,
  type GeoRateCode,
} from '../lib/core/cpmTerminalModel';
import { AppLink } from '../lib/router';
import type {
  ClickEventRecord,
  ShortLink,
  UploadedFileRecord,
  UserWalletSummary,
  WalletTransactionRecord,
} from '../types/linkearn';

const SVG_WIDTH = 880;
const SVG_HEIGHT = 380;
const PAD_LEFT = 18;
const PAD_RIGHT = 82;
const PAD_TOP = 28;
const PLOT_BOTTOM = 284;
const VOL_TOP = 298;
const VOL_BOTTOM = 342;
const X_AXIS_Y = 364;

function formatCompactAxisPrice(paise: number): string {
  const inr = paise / 100;
  if (Math.abs(inr) >= 1000) {
    return `₹${Math.round(inr).toLocaleString('en-IN')}`;
  }
  return `₹${inr.toFixed(2)}`;
}

export function CpmTradingDashboardPage() {
  const {
    activeCpmPaise,
    perCompletionPaise,
    adSettings,
    wallet: ctxWallet,
    getIdToken,
    refreshPublicSettings,
  } = useAuth();

  const areaGradId = useId();
  const svgRef = useRef<SVGSVGElement | null>(null);

  const [timeframe, setTimeframe] = useState<CpmTimeframe>('24h');
  const [chartMode, setChartMode] = useState<CpmChartMode>('candlestick');
  const [metric, setMetric] = useState<CpmSeriesMetric>('cpm');
  const [selectedGeo, setSelectedGeo] = useState<GeoRateCode>('IN');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [customClicksInput, setCustomClicksInput] = useState<string>('2500');

  const [liveGlobalCpmPaise, setLiveGlobalCpmPaise] = useState<number>(activeCpmPaise || 20000);
  const [liveCountryRates, setLiveCountryRates] = useState<Record<string, number>>(
    adSettings.countryRatesPaise
  );
  const [wallet, setWallet] = useState<UserWalletSummary | null>(ctxWallet);
  const [links, setLinks] = useState<ShortLink[]>([]);
  const [uploads, setUploads] = useState<UploadedFileRecord[]>([]);
  const [clicks, setClicks] = useState<ClickEventRecord[]>([]);
  const [transactions, setTransactions] = useState<WalletTransactionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    setWallet(ctxWallet);
  }, [ctxWallet]);

  useEffect(() => {
    if (activeCpmPaise > 0) setLiveGlobalCpmPaise(activeCpmPaise);
  }, [activeCpmPaise]);

  useEffect(() => {
    if (adSettings.countryRatesPaise) {
      setLiveCountryRates(adSettings.countryRatesPaise);
    }
  }, [adSettings.countryRatesPaise]);

  const loadTerminalFeed = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      try {
        const token = await getIdToken();
        const opts: RequestInit = {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          credentials: 'include',
        };
        const [pubRes, walletRes, linksRes, uploadsRes, clicksRes, txRes] = await Promise.all([
          fetch('/api/public/settings'),
          fetch('/api/user/wallet', opts),
          fetch('/api/links', opts),
          fetch('/api/uploads/mine', opts),
          fetch('/api/user/clicks', opts),
          fetch('/api/user/transactions', opts),
        ]);

        if (pubRes.ok) {
          const pubData = await pubRes.json();
          if (typeof pubData?.ads?.globalCpmPaise === 'number' && pubData.ads.globalCpmPaise > 0) {
            setLiveGlobalCpmPaise(pubData.ads.globalCpmPaise);
          }
          if (pubData?.ads?.countryRatesPaise && typeof pubData.ads.countryRatesPaise === 'object') {
            setLiveCountryRates(pubData.ads.countryRatesPaise as Record<string, number>);
          }
        }
        if (walletRes.ok) {
          const wData = await walletRes.json();
          if (wData.wallet) setWallet(wData.wallet as UserWalletSummary);
          if (typeof wData.limits?.globalCpmPaise === 'number' && wData.limits.globalCpmPaise > 0) {
            setLiveGlobalCpmPaise(wData.limits.globalCpmPaise);
          }
        }
        if (linksRes.ok) {
          const lData = await linksRes.json();
          setLinks(Array.isArray(lData.links) ? (lData.links as ShortLink[]) : []);
        }
        if (uploadsRes.ok) {
          const uData = await uploadsRes.json();
          setUploads(Array.isArray(uData.files) ? (uData.files as UploadedFileRecord[]) : []);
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
        if (isManual) {
          await refreshPublicSettings();
        }
      } catch {
        // Retain last known terminal dataset gracefully
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [getIdToken, refreshPublicSettings]
  );

  useEffect(() => {
    void loadTerminalFeed(false);
  }, [loadTerminalFeed]);

  const effectiveActiveCpmPaise = liveGlobalCpmPaise || activeCpmPaise || 20000;
  const effectivePerCompletionPaise = Math.max(
    1,
    Math.round(effectiveActiveCpmPaise / 1000) || perCompletionPaise || 20
  );

  const dataset = useMemo(
    () =>
      buildCpmTerminalDataset({
        timeframe,
        metric,
        selectedGeo,
        activeCpmPaise: effectiveActiveCpmPaise,
        perCompletionPaise: effectivePerCompletionPaise,
        countryRatesPaise: liveCountryRates,
        wallet,
        links,
        uploads,
        clicks,
        transactions,
      }),
    [
      timeframe,
      metric,
      selectedGeo,
      effectiveActiveCpmPaise,
      effectivePerCompletionPaise,
      liveCountryRates,
      wallet,
      links,
      uploads,
      clicks,
      transactions,
    ]
  );

  const plotWidth = SVG_WIDTH - PAD_LEFT - PAD_RIGHT;
  const candles = dataset.candles;
  const stepX = candles.length > 0 ? plotWidth / candles.length : plotWidth;
  const candleBodyWidth = Math.max(6, Math.min(20, Math.floor(stepX * 0.56)));

  const yTicks = useMemo(() => {
    const levels = 5;
    const step = (dataset.yMaxPaise - dataset.yMinPaise) / (levels - 1);
    return Array.from({ length: levels }, (_, i) => Math.round(dataset.yMinPaise + i * step));
  }, [dataset.yMinPaise, dataset.yMaxPaise]);

  const xLabelStep = useMemo(() => {
    if (candles.length <= 14) return 2;
    if (candles.length <= 24) return 4;
    return 5;
  }, [candles.length]);

  const maxBucketVolume = useMemo(
    () => Math.max(1, ...candles.map((c) => c.volumeCount)),
    [candles]
  );

  const activeCandle: CpmCandlePoint | null =
    hoverIdx !== null && candles[hoverIdx]
      ? candles[hoverIdx]
      : candles[candles.length - 1] ?? null;

  const benchmarkY =
    metric === 'cpm'
      ? priceToSvgY(
          dataset.benchmarkCpmPaise,
          dataset.yMinPaise,
          dataset.yMaxPaise,
          PAD_TOP,
          PLOT_BOTTOM
        )
      : null;

  const steppedPath = useMemo(() => {
    if (candles.length === 0) return { line: '', area: '' };
    const pts = candles.map((c, idx) => {
      const cx = PAD_LEFT + idx * stepX + stepX / 2;
      const cy = priceToSvgY(c.closePaise, dataset.yMinPaise, dataset.yMaxPaise, PAD_TOP, PLOT_BOTTOM);
      return { x: Number(cx.toFixed(2)), y: cy };
    });

    let line = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 1; i < pts.length; i += 1) {
      const prev = pts[i - 1];
      const curr = pts[i];
      line += ` H ${curr.x} V ${curr.y}`;
      if (i === pts.length - 1 && prev.x === curr.x) {
        line += ` L ${curr.x} ${curr.y}`;
      }
    }
    const lastX = pts[pts.length - 1].x;
    const area = `${line} L ${lastX} ${PLOT_BOTTOM} L ${pts[0].x} ${PLOT_BOTTOM} Z`;
    return { line, area };
  }, [candles, stepX, dataset.yMinPaise, dataset.yMaxPaise]);

  const updatePointerIndex = useCallback(
    (clientX: number) => {
      if (!svgRef.current || candles.length === 0) return;
      const rect = svgRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;
      const svgX = ((clientX - rect.left) / rect.width) * SVG_WIDTH;
      const relX = svgX - PAD_LEFT;
      if (relX < 0 || relX > plotWidth) {
        setHoverIdx(null);
        return;
      }
      const idx = Math.min(candles.length - 1, Math.max(0, Math.floor(relX / stepX)));
      setHoverIdx(idx);
    },
    [candles.length, plotWidth, stepX]
  );

  const customClicksNum = useMemo(() => {
    const parsed = Number.parseInt(customClicksInput.replace(/[^\d]/g, ''), 10);
    return Number.isFinite(parsed) && parsed > 0 ? Math.min(10_000_000, parsed) : 0;
  }, [customClicksInput]);

  const customProjectedPaise = Math.round((dataset.benchmarkCpmPaise * customClicksNum) / 1000);

  const hoveredPoint = hoverIdx !== null && candles[hoverIdx] ? candles[hoverIdx] : null;
  const hoveredCenterX = hoveredPoint ? PAD_LEFT + hoveredPoint.index * stepX + stepX / 2 : null;
  const hoveredCloseY = hoveredPoint
    ? priceToSvgY(hoveredPoint.closePaise, dataset.yMinPaise, dataset.yMaxPaise, PAD_TOP, PLOT_BOTTOM)
    : null;

  return (
    <div
      data-testid="cpm-trading-dashboard"
      className="min-w-0 max-w-full rounded-2xl border border-slate-800 bg-[#090e1a] text-slate-100 shadow-2xl shadow-black/40 overflow-hidden"
    >
      {/* Trading Ticker Header */}
      <div className="border-b border-slate-800/90 bg-[#0d1424] px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/12 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
            <CandlestickChart className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
              <span className="font-mono font-bold tracking-wide text-slate-100">
                LINK / INR · {selectedGeo} TIER
              </span>
              <span className="text-emerald-400 font-mono font-semibold">
                Creator &amp; Uploader CPM Terminal
              </span>
            </div>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mt-0.5">
              <span
                data-testid="terminal-active-cpm"
                className="text-xl sm:text-2xl font-mono font-bold text-emerald-400 tabular-nums"
              >
                {formatINR(dataset.activeCpmPaise)}
              </span>
              <span className="text-xs font-mono text-slate-300 tabular-nums">
                / 1,000 clicks &amp; downloads
              </span>
              <span className="text-xs font-mono text-sky-300 tabular-nums">
                ({formatINR(dataset.perCompletionPaise)} per valid completion)
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadTerminalFeed(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-700 bg-slate-900/90 hover:bg-slate-800 text-xs font-mono font-semibold text-slate-200 transition-colors disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Syncing...' : 'Sync Rate'}</span>
          </button>
          <AppLink
            href="/dashboard/upload"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-colors"
          >
            <FileUp className="w-3.5 h-3.5" />
            <span>Upload File</span>
          </AppLink>
        </div>
      </div>

      {/* Top Market Tape Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 border-b border-slate-800/90 bg-[#0b111f] divide-y sm:divide-y-0 sm:divide-x divide-slate-800/90">
        <div className="px-4 py-3">
          <p className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
            Selected Tier CPM
          </p>
          <p className="text-sm font-mono font-bold text-slate-100 tabular-nums mt-0.5">
            {formatINR(dataset.benchmarkCpmPaise)}
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
            Per Valid Credit
          </p>
          <p className="text-sm font-mono font-bold text-emerald-400 tabular-nums mt-0.5">
            {formatINR(Math.round(dataset.benchmarkCpmPaise / 1000))}
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
            Window Valid Clicks
          </p>
          <p className="text-sm font-mono font-bold text-slate-100 tabular-nums mt-0.5">
            {dataset.totalValidCount.toLocaleString('en-IN')}
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
            Valid Traffic Ratio
          </p>
          <p className="text-sm font-mono font-bold text-sky-400 tabular-nums mt-0.5">
            {dataset.validRatioPct.toFixed(1)}%
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
            Today Wallet Credit
          </p>
          <p className="text-sm font-mono font-bold text-emerald-400 tabular-nums mt-0.5">
            {formatINR(dataset.todayEarningsPaise)}
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
            Lifetime Earned
          </p>
          <p className="text-sm font-mono font-bold text-slate-100 tabular-nums mt-0.5">
            {formatINR(dataset.lifetimeEarningsPaise)}
          </p>
        </div>
      </div>

      {/* Main Chart + Orderbook Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 min-w-0">
        {/* Left/Center Dominant Chart Terminal */}
        <div className="xl:col-span-8 min-w-0 p-4 sm:p-5 border-b xl:border-b-0 xl:border-r border-slate-800/90 space-y-4">
          {/* Chart Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Metric & Chart Style */}
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Chart series metric"
                className="inline-flex rounded-lg border border-slate-800 bg-[#0d1424] p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setMetric('cpm')}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-mono font-semibold transition-colors ${
                    metric === 'cpm'
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  CPM Rate Curve
                </button>
                <button
                  type="button"
                  onClick={() => setMetric('earnings')}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-mono font-semibold transition-colors ${
                    metric === 'earnings'
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Cumulative INR
                </button>
              </div>

              <div
                role="group"
                aria-label="Chart visualization mode"
                className="inline-flex rounded-lg border border-slate-800 bg-[#0d1424] p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setChartMode('candlestick')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-mono font-semibold transition-colors ${
                    chartMode === 'candlestick'
                      ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <CandlestickChart className="w-3.5 h-3.5" />
                  <span>Candles</span>
                </button>
                <button
                  type="button"
                  onClick={() => setChartMode('stepped')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-mono font-semibold transition-colors ${
                    chartMode === 'stepped'
                      ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <TrendingUp className="w-3.5 h-3.5" />
                  <span>Stepped</span>
                </button>
              </div>
            </div>

            {/* Timeframe Selector */}
            <div
              role="group"
              aria-label="Chart timeframe"
              className="inline-flex rounded-lg border border-slate-800 bg-[#0d1424] p-0.5"
            >
              {(['24h', '7d', '30d'] as const).map((tf) => (
                <button
                  key={tf}
                  type="button"
                  onClick={() => setTimeframe(tf)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-mono font-semibold uppercase transition-colors ${
                    timeframe === tf
                      ? 'bg-slate-800 text-white border border-slate-700'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tf}
                </button>
              ))}
            </div>
          </div>

          {/* OHLC Live Crosshair Readout Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-800/80 bg-[#0d1424] text-[11px] font-mono tabular-nums">
            {activeCandle ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-300">
                <span className="text-slate-400">{activeCandle.fullTimestampLabel}</span>
                <span>
                  O <strong className="text-slate-100">{formatINR(activeCandle.openPaise)}</strong>
                </span>
                <span>
                  H <strong className="text-emerald-400">{formatINR(activeCandle.highPaise)}</strong>
                </span>
                <span>
                  L <strong className="text-rose-400">{formatINR(activeCandle.lowPaise)}</strong>
                </span>
                <span>
                  C{' '}
                  <strong
                    className={
                      activeCandle.closePaise >= activeCandle.openPaise
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }
                  >
                    {formatINR(activeCandle.closePaise)}
                  </strong>
                </span>
                <span>
                  Valid <strong className="text-sky-300">{activeCandle.validCount}</strong>
                </span>
                <span>
                  Earned{' '}
                  <strong className="text-emerald-400">{formatINR(activeCandle.earnedPaise)}</strong>
                </span>
              </div>
            ) : null}

            <span className="text-slate-400">
              {loading ? 'Loading terminal feed...' : dataset.hasLiveActivity ? 'Live publisher tape' : 'Baseline Admin CPM tape'}
            </span>
          </div>

          {/* Dark Obsidian Trading SVG Canvas */}
          <div className="relative rounded-xl border border-slate-800 bg-[#070b14] overflow-hidden">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
              role="img"
              aria-label="Interactive CPM Trading Terminal Chart"
              onMouseMove={(e) => updatePointerIndex(e.clientX)}
              onMouseLeave={() => setHoverIdx(null)}
              onTouchMove={(e) => {
                if (e.touches[0]) updatePointerIndex(e.touches[0].clientX);
              }}
              onTouchEnd={() => setHoverIdx(null)}
              className="w-full h-auto block select-none cursor-crosshair touch-pan-y"
            >
              <defs>
                <linearGradient id={areaGradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10b981" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#10b981" stopOpacity="0.02" />
                </linearGradient>
              </defs>

              {/* Dashed Horizontal Price Gridlines + Right Price Scale */}
              {yTicks.map((tickVal, idx) => {
                const y = priceToSvgY(tickVal, dataset.yMinPaise, dataset.yMaxPaise, PAD_TOP, PLOT_BOTTOM);
                return (
                  <g key={`y-${idx}`}>
                    <line
                      x1={PAD_LEFT}
                      y1={y}
                      x2={SVG_WIDTH - PAD_RIGHT}
                      y2={y}
                      stroke="#1e293b"
                      strokeWidth="1"
                      strokeDasharray="4 4"
                    />
                    <text
                      x={SVG_WIDTH - PAD_RIGHT + 8}
                      y={y + 4}
                      fill="#94a3b8"
                      fontSize="10"
                      fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                    >
                      {formatCompactAxisPrice(tickVal)}
                    </text>
                  </g>
                );
              })}

              {/* Dashed Vertical Time Gridlines + X-Axis Labels */}
              {candles.map((c, idx) => {
                const isPeriodic = idx % xLabelStep === 0;
                const isLastAndSpaced =
                  idx === candles.length - 1 && idx % xLabelStep >= Math.max(2, Math.floor(xLabelStep / 2) + 1);
                if (!isPeriodic && !isLastAndSpaced) return null;
                const cx = PAD_LEFT + idx * stepX + stepX / 2;
                return (
                  <g key={`x-${c.index}`}>
                    <line
                      x1={cx}
                      y1={PAD_TOP}
                      x2={cx}
                      y2={VOL_BOTTOM}
                      stroke="#1e293b"
                      strokeWidth="1"
                      strokeDasharray="4 4"
                    />
                    <text
                      x={cx}
                      y={X_AXIS_Y}
                      textAnchor="middle"
                      fill="#64748b"
                      fontSize="10"
                      fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                    >
                      {c.label}
                    </text>
                  </g>
                );
              })}

              {/* Plot-Volume Separator */}
              <line
                x1={PAD_LEFT}
                y1={VOL_TOP - 6}
                x2={SVG_WIDTH - PAD_RIGHT}
                y2={VOL_TOP - 6}
                stroke="#1e293b"
                strokeWidth="1"
              />

              {/* Active Benchmark CPM Dashed Reference Line & Right Price Tag */}
              {benchmarkY !== null && (
                <g>
                  <line
                    x1={PAD_LEFT}
                    y1={benchmarkY}
                    x2={SVG_WIDTH - PAD_RIGHT}
                    y2={benchmarkY}
                    stroke="#10b981"
                    strokeWidth="1.25"
                    strokeDasharray="6 4"
                  />
                  <rect
                    x={SVG_WIDTH - PAD_RIGHT + 4}
                    y={benchmarkY - 10}
                    width={PAD_RIGHT - 8}
                    height={20}
                    rx={4}
                    fill="#10b981"
                  />
                  <text
                    x={SVG_WIDTH - PAD_RIGHT + 10}
                    y={benchmarkY + 3.5}
                    fill="#04120c"
                    fontSize="10"
                    fontWeight="700"
                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                  >
                    {formatCompactAxisPrice(dataset.benchmarkCpmPaise)}
                  </text>
                </g>
              )}

              {/* Stepped Area/Line Series OR OHLC Candlesticks */}
              {chartMode === 'stepped' ? (
                <g>
                  {steppedPath.area && (
                    <path d={steppedPath.area} fill={`url(#${areaGradId})`} />
                  )}
                  {steppedPath.line && (
                    <path
                      d={steppedPath.line}
                      fill="none"
                      stroke="#10b981"
                      strokeWidth="2.2"
                      strokeLinejoin="round"
                    />
                  )}
                  {candles.map((c, idx) => {
                    const cx = PAD_LEFT + idx * stepX + stepX / 2;
                    const cy = priceToSvgY(
                      c.closePaise,
                      dataset.yMinPaise,
                      dataset.yMaxPaise,
                      PAD_TOP,
                      PLOT_BOTTOM
                    );
                    if (!c.isRealBucket && idx !== candles.length - 1) return null;
                    return (
                      <circle
                        key={`pt-${c.index}`}
                        cx={cx}
                        cy={cy}
                        r={hoverIdx === idx ? 4.5 : 3}
                        fill="#10b981"
                        stroke="#070b14"
                        strokeWidth="1.5"
                      />
                    );
                  })}
                </g>
              ) : (
                <g>
                  {candles.map((c, idx) => {
                    const cx = PAD_LEFT + idx * stepX + stepX / 2;
                    const yOpen = priceToSvgY(
                      c.openPaise,
                      dataset.yMinPaise,
                      dataset.yMaxPaise,
                      PAD_TOP,
                      PLOT_BOTTOM
                    );
                    const yClose = priceToSvgY(
                      c.closePaise,
                      dataset.yMinPaise,
                      dataset.yMaxPaise,
                      PAD_TOP,
                      PLOT_BOTTOM
                    );
                    const yHigh = priceToSvgY(
                      c.highPaise,
                      dataset.yMinPaise,
                      dataset.yMaxPaise,
                      PAD_TOP,
                      PLOT_BOTTOM
                    );
                    const yLow = priceToSvgY(
                      c.lowPaise,
                      dataset.yMinPaise,
                      dataset.yMaxPaise,
                      PAD_TOP,
                      PLOT_BOTTOM
                    );
                    const bullish = c.closePaise >= c.openPaise;
                    const bodyColor = c.isRealBucket
                      ? bullish
                        ? '#10b981'
                        : '#f43f5e'
                      : '#334155';
                    const wickColor = c.isRealBucket
                      ? bullish
                        ? '#34d399'
                        : '#fb7185'
                      : '#475569';
                    const bodyTop = Math.min(yOpen, yClose);
                    const bodyHeight = Math.max(3, Math.abs(yClose - yOpen));

                    return (
                      <g key={`candle-${c.index}`}>
                        <line
                          x1={cx}
                          y1={yHigh}
                          x2={cx}
                          y2={yLow}
                          stroke={wickColor}
                          strokeWidth="1.5"
                        />
                        <rect
                          x={cx - candleBodyWidth / 2}
                          y={bodyTop}
                          width={candleBodyWidth}
                          height={bodyHeight}
                          rx={1.5}
                          fill={bodyColor}
                          opacity={hoverIdx === idx ? 1 : 0.9}
                        />
                      </g>
                    );
                  })}
                </g>
              )}

              {/* Bottom Click/Download Volume Histogram */}
              {candles.map((c, idx) => {
                const cx = PAD_LEFT + idx * stepX + stepX / 2;
                const volHeight =
                  c.volumeCount > 0
                    ? Math.max(4, Math.round((c.volumeCount / maxBucketVolume) * (VOL_BOTTOM - VOL_TOP)))
                    : 2;
                const yVol = VOL_BOTTOM - volHeight;
                const volFill =
                  c.volumeCount === 0
                    ? '#1e293b'
                    : c.validCount >= c.blockedCount
                      ? '#059669'
                      : '#e11d48';
                return (
                  <rect
                    key={`vol-${c.index}`}
                    x={cx - candleBodyWidth / 2}
                    y={yVol}
                    width={candleBodyWidth}
                    height={volHeight}
                    rx={1}
                    fill={volFill}
                    opacity={0.75}
                  />
                );
              })}

              {/* Interactive Dashed Crosshair Overlay */}
              {hoveredPoint && hoveredCenterX !== null && hoveredCloseY !== null && (
                <g pointerEvents="none">
                  <line
                    x1={hoveredCenterX}
                    y1={PAD_TOP}
                    x2={hoveredCenterX}
                    y2={VOL_BOTTOM}
                    stroke="#38bdf8"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />
                  <line
                    x1={PAD_LEFT}
                    y1={hoveredCloseY}
                    x2={SVG_WIDTH - PAD_RIGHT}
                    y2={hoveredCloseY}
                    stroke="#38bdf8"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />
                  <circle
                    cx={hoveredCenterX}
                    cy={hoveredCloseY}
                    r={4.5}
                    fill="#38bdf8"
                    stroke="#070b14"
                    strokeWidth="1.5"
                  />
                  <rect
                    x={SVG_WIDTH - PAD_RIGHT + 4}
                    y={hoveredCloseY - 9}
                    width={PAD_RIGHT - 8}
                    height={18}
                    rx={3}
                    fill="#0ea5e9"
                  />
                  <text
                    x={SVG_WIDTH - PAD_RIGHT + 10}
                    y={hoveredCloseY + 3.5}
                    fill="#04121b"
                    fontSize="10"
                    fontWeight="700"
                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                  >
                    {formatCompactAxisPrice(hoveredPoint.closePaise)}
                  </text>
                </g>
              )}
            </svg>

            {/* Footer Legend Inside Terminal Canvas */}
            <div className="border-t border-slate-800/80 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
              <div className="flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" />
                  <span>Bullish / Benchmark Yield</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-rose-500 inline-block" />
                  <span>Blocked-Traffic Dilution</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3.5 border-t border-dashed border-emerald-400 inline-block" />
                  <span>Active {selectedGeo} CPM Benchmark</span>
                </span>
              </div>
              <span>Bottom Bars: Click / Download Volume</span>
            </div>
          </div>

          {!dataset.hasLiveActivity && (
            <div className="rounded-xl border border-slate-800 bg-[#0d1424] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <Activity className="w-4 h-4 text-sky-400 shrink-0" />
                <p className="text-xs text-slate-300">
                  Zero verified completions recorded in this account yet — chart is anchored to the live Admin rate (
                  <span className="font-mono font-semibold text-emerald-400 tabular-nums">
                    {formatINR(dataset.activeCpmPaise)} / 1,000
                  </span>
                  ). Share a short link or uploaded file to stream live OHLC bars.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <AppLink
                  href="/dashboard/links"
                  className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-semibold text-slate-200"
                >
                  Shorten Link
                </AppLink>
                <AppLink
                  href="/dashboard/upload"
                  className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-semibold text-white"
                >
                  Upload File
                </AppLink>
              </div>
            </div>
          )}
        </div>

        {/* Right Side: Geo CPM Ladder + Payout Simulator */}
        <div className="xl:col-span-4 min-w-0 p-4 sm:p-5 bg-[#0b101d] space-y-5">
          {/* Geo CPM Orderbook Ladder */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Globe2 className="w-4 h-4 text-emerald-400" />
                <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-200">
                  Geo CPM Rate Tiers
                </h2>
              </div>
              <span className="text-[11px] font-mono text-slate-400">Click row to chart</span>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#070b14] divide-y divide-slate-800/80 overflow-hidden">
              {dataset.geoLadder.map((tier) => {
                const isSelected = tier.code === selectedGeo;
                return (
                  <button
                    key={tier.code}
                    type="button"
                    onClick={() => setSelectedGeo(tier.code)}
                    className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left transition-colors ${
                      isSelected
                        ? 'bg-emerald-500/12 text-white'
                        : 'hover:bg-slate-900/80 text-slate-300'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-mono font-bold flex items-center gap-2">
                        <span className={isSelected ? 'text-emerald-400' : 'text-slate-100'}>
                          {tier.code}
                        </span>
                        <span className="text-slate-400 font-normal truncate">{tier.label}</span>
                      </p>
                      <p className="text-[11px] font-mono text-slate-400 tabular-nums">
                        {formatINR(tier.perCompletionPaise)} / completion
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-mono font-bold text-emerald-400 tabular-nums">
                        {formatINR(tier.cpmPaise)}
                      </p>
                      <p className="text-[10px] font-mono text-slate-400 tabular-nums">
                        {tier.deltaVsBasePct > 0
                          ? `+${tier.deltaVsBasePct}% vs base`
                          : tier.deltaVsBasePct === 0
                            ? 'Base Rate'
                            : `${tier.deltaVsBasePct}%`}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Payout Tier Ladder & Custom Yield Simulator */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <Calculator className="w-4 h-4 text-sky-400" />
              <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-200">
                Payout Simulator ({selectedGeo})
              </h2>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#070b14] p-3.5 space-y-3">
              <div>
                <label
                  htmlFor="cpm-simulator-clicks"
                  className="block text-[11px] font-mono text-slate-400 mb-1"
                >
                  Simulate Valid Clicks / Downloads
                </label>
                <div className="flex items-center justify-between gap-3">
                  <input
                    id="cpm-simulator-clicks"
                    type="text"
                    inputMode="numeric"
                    value={customClicksInput}
                    onChange={(e) => setCustomClicksInput(e.target.value)}
                    className="w-32 h-9 px-2.5 rounded-lg border border-slate-700 bg-[#0d1424] text-xs font-mono font-semibold text-white tabular-nums focus:outline-none focus:border-emerald-500"
                  />
                  <div className="text-right">
                    <p className="text-[10px] font-mono uppercase text-slate-400">
                      Projected Credit
                    </p>
                    <p className="text-sm font-mono font-bold text-emerald-400 tabular-nums">
                      {formatINR(customProjectedPaise)}
                    </p>
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-800/80 pt-2.5 space-y-1.5">
                {dataset.payoutTiers.map((row) => (
                  <div
                    key={row.completions}
                    className="flex items-center justify-between text-xs font-mono tabular-nums"
                  >
                    <span className="text-slate-400">
                      {row.completions.toLocaleString('en-IN')} valid completions
                    </span>
                    <span className="font-semibold text-slate-100">
                      {formatINR(row.grossCreditPaise)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0d1424] px-3.5 py-2.5 flex items-start gap-2.5 text-[11px] text-slate-400">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                Anti-farming cooldown protects creator payouts by blocking duplicate rapid refreshes from the same session/IP.
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Creator Short Links & Uploaded Files Yield Table */}
      <div className="min-w-0 border-t border-slate-800/90 p-4 sm:p-5 bg-[#090e1a] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BarChart2 className="w-4 h-4 text-emerald-400" />
            <h2 className="text-sm font-mono font-bold text-slate-100">
              Creator Short Links &amp; Uploaded Files Yield
            </h2>
          </div>
          <div className="flex items-center gap-3 text-xs font-mono">
            <AppLink href="/dashboard/links" className="text-sky-400 hover:text-sky-300 inline-flex items-center gap-1">
              <span>All Links</span>
              <ExternalLink className="w-3 h-3" />
            </AppLink>
            <AppLink href="/dashboard/uploads" className="text-emerald-400 hover:text-emerald-300 inline-flex items-center gap-1">
              <span>All Uploads</span>
              <ExternalLink className="w-3 h-3" />
            </AppLink>
          </div>
        </div>

        {dataset.topAssets.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-[#0d1424] p-6 text-center text-xs text-slate-400">
            No short links or uploaded files created yet. Create a link or upload a file to track per-asset realized CPM here.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#070b14]">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] font-mono uppercase tracking-wider text-slate-400 bg-[#0d1424]">
                  <th className="py-2.5 px-3.5">Asset / Original Filename</th>
                  <th className="py-2.5 px-3">Short Code</th>
                  <th className="py-2.5 px-3 text-right">Valid</th>
                  <th className="py-2.5 px-3 text-right">Blocked</th>
                  <th className="py-2.5 px-3 text-right">Effective CPM</th>
                  <th className="py-2.5 px-3.5 text-right">Credited INR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 font-mono tabular-nums">
                {dataset.topAssets.map((item) => (
                  <tr key={`${item.kind}-${item.shortCode}`} className="hover:bg-slate-900/60">
                    <td className="py-2.5 px-3.5 max-w-[260px]">
                      <div className="flex items-center gap-2 min-w-0">
                        {item.kind === 'file' ? (
                          <FolderOpen className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        ) : (
                          <Link2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                        )}
                        <span className="truncate font-sans font-medium text-slate-200" title={item.title}>
                          {item.title}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-300">/go/{item.shortCode}</td>
                    <td className="py-2.5 px-3 text-right text-emerald-400">
                      {item.validCount.toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-3 text-right text-rose-400">
                      {item.blockedCount.toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-200">
                      {formatINR(item.effectiveCpmPaise)}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-bold text-emerald-400">
                      {formatINR(item.earningsPaise)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
