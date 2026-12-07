import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AreaChart as AreaChartIcon,
  BarChart2,
  Calculator,
  CandlestickChart,
  Crosshair,
  ExternalLink,
  FileUp,
  FolderOpen,
  Globe2,
  LineChart as LineChartIcon,
  Link2,
  RefreshCw,
  RotateCcw,
  Ruler,
  ShieldCheck,
  Slash,
  Wallet,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useAuth } from '../lib/authContext';
import { formatINR } from '../lib/core/economics';
import {
  buildCpmTerminalDataset,
  computeCandleMeasure,
  priceToSvgY,
  sliceZoomCandles,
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

const SVG_WIDTH = 860;
const SVG_HEIGHT = 390;
const PAD_LEFT = 16;
const PAD_RIGHT = 86;
const PAD_TOP = 28;
const PLOT_BOTTOM = 290;
const VOL_TOP = 304;
const VOL_BOTTOM = 348;
const X_AXIS_Y = 372;

type ChartToolMode = 'cursor' | 'trendline' | 'measure';

interface ChartAnchorPoint {
  candleIndex: number;
  pricePaise: number;
}

interface TrendlineSegment {
  a: ChartAnchorPoint;
  b: ChartAnchorPoint;
}

function formatCompactAxisPrice(paise: number): string {
  const inr = paise / 100;
  if (Math.abs(inr) >= 1000) {
    return `₹${Math.round(inr).toLocaleString('en-IN')}`;
  }
  return `₹${inr.toFixed(2)}`;
}

const TIMEFRAME_OPTIONS: Array<{ id: CpmTimeframe; label: string }> = [
  { id: '1h', label: '1h' },
  { id: '24h', label: '24h' },
  { id: '7d', label: '7D' },
  { id: '30d', label: '30D' },
];

export function CpmTradingDashboardPage({ embedded = false }: { embedded?: boolean }) {
  const {
    activeCpmPaise,
    perCompletionPaise,
    adSettings,
    settings,
    wallet: ctxWallet,
    darkMode,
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

  // TradingView-style interactive chart toolbar state
  const [crosshairEnabled, setCrosshairEnabled] = useState<boolean>(true);
  const [activeTool, setActiveTool] = useState<ChartToolMode>('cursor');
  const [zoomLevel, setZoomLevel] = useState<number>(0);
  const [trendlineDraftStart, setTrendlineDraftStart] = useState<ChartAnchorPoint | null>(null);
  const [trendline, setTrendline] = useState<TrendlineSegment | null>(null);
  const [measureAnchorA, setMeasureAnchorA] = useState<number | null>(null);
  const [measureAnchorB, setMeasureAnchorB] = useState<number | null>(null);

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
        minWithdrawalPaise: settings.minWithdrawalPaise || 10000,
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
      settings.minWithdrawalPaise,
      liveCountryRates,
      wallet,
      links,
      uploads,
      clicks,
      transactions,
    ]
  );

  const zoomed = useMemo(
    () => sliceZoomCandles(dataset.candles, zoomLevel, metric, dataset.benchmarkCpmPaise),
    [dataset.candles, zoomLevel, metric, dataset.benchmarkCpmPaise]
  );

  const candles = zoomed.visibleCandles;
  const yMinPaise = zoomed.yMinPaise;
  const yMaxPaise = zoomed.yMaxPaise;
  const viewHighPaise = zoomed.highPaise;
  const viewLowPaise = zoomed.lowPaise;

  const plotWidth = SVG_WIDTH - PAD_LEFT - PAD_RIGHT;
  const stepX = candles.length > 0 ? plotWidth / candles.length : plotWidth;
  const candleBodyWidth = Math.max(6, Math.min(24, Math.floor(stepX * 0.56)));

  const yTicks = useMemo(() => {
    const levels = 5;
    const step = (yMaxPaise - yMinPaise) / (levels - 1);
    return Array.from({ length: levels }, (_, i) => Math.round(yMinPaise + i * step));
  }, [yMinPaise, yMaxPaise]);

  const xLabelStep = useMemo(() => {
    if (candles.length <= 12) return 2;
    if (candles.length <= 18) return 3;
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
      ? priceToSvgY(dataset.benchmarkCpmPaise, yMinPaise, yMaxPaise, PAD_TOP, PLOT_BOTTOM)
      : null;

  const highGuideY =
    metric === 'cpm'
      ? priceToSvgY(viewHighPaise, yMinPaise, yMaxPaise, PAD_TOP, PLOT_BOTTOM)
      : null;

  const lowGuideY =
    metric === 'cpm'
      ? priceToSvgY(viewLowPaise, yMinPaise, yMaxPaise, PAD_TOP, PLOT_BOTTOM)
      : null;

  const lineAndAreaPaths = useMemo(() => {
    if (candles.length === 0) return { line: '', area: '' };
    const pts = candles.map((c, idx) => {
      const cx = PAD_LEFT + idx * stepX + stepX / 2;
      const cy = priceToSvgY(c.closePaise, yMinPaise, yMaxPaise, PAD_TOP, PLOT_BOTTOM);
      return { x: Number(cx.toFixed(2)), y: cy };
    });

    let line = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 1; i < pts.length; i += 1) {
      line += ` L ${pts[i].x} ${pts[i].y}`;
    }
    const lastX = pts[pts.length - 1].x;
    const area = `${line} L ${lastX} ${PLOT_BOTTOM} L ${pts[0].x} ${PLOT_BOTTOM} Z`;
    return { line, area };
  }, [candles, stepX, yMinPaise, yMaxPaise]);

  const resolvePointerCoords = useCallback(
    (clientX: number, clientY: number): { localIdx: number; pricePaise: number } | null => {
      if (!svgRef.current || candles.length === 0) return null;
      const rect = svgRef.current.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const svgX = ((clientX - rect.left) / rect.width) * SVG_WIDTH;
      const svgY = ((clientY - rect.top) / rect.height) * SVG_HEIGHT;
      const relX = svgX - PAD_LEFT;
      if (relX < 0 || relX > plotWidth) return null;
      const localIdx = Math.min(candles.length - 1, Math.max(0, Math.floor(relX / stepX)));
      const clampedY = Math.min(PLOT_BOTTOM, Math.max(PAD_TOP, svgY));
      const priceRatio = (PLOT_BOTTOM - clampedY) / Math.max(1, PLOT_BOTTOM - PAD_TOP);
      const pricePaise = Math.round(yMinPaise + priceRatio * (yMaxPaise - yMinPaise));
      return { localIdx, pricePaise };
    },
    [candles.length, plotWidth, stepX, yMinPaise, yMaxPaise]
  );

  const handleSvgPointerMove = useCallback(
    (clientX: number, clientY: number) => {
      const pos = resolvePointerCoords(clientX, clientY);
      if (!pos) {
        setHoverIdx(null);
        return;
      }
      setHoverIdx(pos.localIdx);
    },
    [resolvePointerCoords]
  );

  const handleSvgClick = useCallback(
    (e: React.MouseEvent<SVGSVGElement>) => {
      const pos = resolvePointerCoords(e.clientX, e.clientY);
      if (!pos) return;
      const clickedCandle = candles[pos.localIdx];
      if (!clickedCandle) return;

      if (activeTool === 'trendline') {
        const anchor: ChartAnchorPoint = {
          candleIndex: clickedCandle.index,
          pricePaise: pos.pricePaise,
        };
        if (!trendlineDraftStart) {
          setTrendline(null);
          setTrendlineDraftStart(anchor);
        } else {
          setTrendline({ a: trendlineDraftStart, b: anchor });
          setTrendlineDraftStart(null);
          setActiveTool('cursor');
        }
        return;
      }

      if (activeTool === 'measure') {
        if (measureAnchorA === null || measureAnchorB !== null) {
          setMeasureAnchorA(pos.localIdx);
          setMeasureAnchorB(null);
        } else {
          setMeasureAnchorB(pos.localIdx);
          setActiveTool('cursor');
        }
      }
    },
    [
      resolvePointerCoords,
      candles,
      activeTool,
      trendlineDraftStart,
      measureAnchorA,
      measureAnchorB,
    ]
  );

  const handleResetView = useCallback(() => {
    setZoomLevel(0);
    setActiveTool('cursor');
    setCrosshairEnabled(true);
    setTrendlineDraftStart(null);
    setTrendline(null);
    setMeasureAnchorA(null);
    setMeasureAnchorB(null);
    setHoverIdx(null);
  }, []);

  const customClicksNum = useMemo(() => {
    const parsed = Number.parseInt(customClicksInput.replace(/[^\d]/g, ''), 10);
    return Number.isFinite(parsed) && parsed > 0 ? Math.min(10_000_000, parsed) : 0;
  }, [customClicksInput]);

  const customProjectedPaise = Math.round((dataset.benchmarkCpmPaise * customClicksNum) / 1000);

  const hoveredPoint = crosshairEnabled && hoverIdx !== null && candles[hoverIdx] ? candles[hoverIdx] : null;
  const hoveredLocalIdx = crosshairEnabled && hoverIdx !== null && candles[hoverIdx] ? hoverIdx : null;
  const hoveredCenterX =
    hoveredLocalIdx !== null ? PAD_LEFT + hoveredLocalIdx * stepX + stepX / 2 : null;
  const hoveredCloseY = hoveredPoint
    ? priceToSvgY(hoveredPoint.closePaise, yMinPaise, yMaxPaise, PAD_TOP, PLOT_BOTTOM)
    : null;

  const activeMeasureTargetB =
    measureAnchorA !== null
      ? measureAnchorB !== null
        ? measureAnchorB
        : hoverIdx
      : null;

  const measureStats = useMemo(() => {
    if (measureAnchorA === null || activeMeasureTargetB === null) return null;
    return computeCandleMeasure(candles, measureAnchorA, activeMeasureTargetB);
  }, [candles, measureAnchorA, activeMeasureTargetB]);

  const trendlineSvgCoords = useMemo(() => {
    const startPt = trendline?.a || trendlineDraftStart;
    if (!startPt) return null;
    const endPt =
      trendline?.b ||
      (hoverIdx !== null && candles[hoverIdx]
        ? { candleIndex: candles[hoverIdx].index, pricePaise: candles[hoverIdx].closePaise }
        : startPt);

    const findLocalX = (globalCandleIdx: number) => {
      const foundIdx = candles.findIndex((c) => c.index === globalCandleIdx);
      if (foundIdx === -1) return null;
      return PAD_LEFT + foundIdx * stepX + stepX / 2;
    };

    const x1 = findLocalX(startPt.candleIndex);
    const x2 = findLocalX(endPt.candleIndex);
    if (x1 === null || x2 === null) return null;

    return {
      x1,
      y1: priceToSvgY(startPt.pricePaise, yMinPaise, yMaxPaise, PAD_TOP, PLOT_BOTTOM),
      x2,
      y2: priceToSvgY(endPt.pricePaise, yMinPaise, yMaxPaise, PAD_TOP, PLOT_BOTTOM),
      isDraft: !trendline?.b,
    };
  }, [trendline, trendlineDraftStart, hoverIdx, candles, stepX, yMinPaise, yMaxPaise]);

  // SVG palette dynamically synchronized with Light Mode / Dark Mode
  const svgPalette = useMemo(
    () => ({
      gridStroke: darkMode ? '#1e293b' : '#e2e8f0',
      guideStroke: darkMode ? '#334155' : '#cbd5e1',
      axisText: darkMode ? '#94a3b8' : '#475569',
      mutedAxisText: darkMode ? '#64748b' : '#64748b',
      bullBody: darkMode ? '#10b981' : '#059669',
      bullWick: darkMode ? '#34d399' : '#10b981',
      bearBody: darkMode ? '#f43f5e' : '#e11d48',
      bearWick: darkMode ? '#fb7185' : '#f43f5e',
      benchmarkLine: darkMode ? '#10b981' : '#059669',
      benchmarkText: darkMode ? '#04120c' : '#ffffff',
      crosshairStroke: darkMode ? '#38bdf8' : '#0284c7',
      crosshairDotStroke: darkMode ? '#070b14' : '#ffffff',
      crosshairPillBg: darkMode ? '#0ea5e9' : '#0284c7',
      crosshairPillText: darkMode ? '#04121b' : '#ffffff',
      volMuted: darkMode ? '#1e293b' : '#cbd5e1',
      volValid: darkMode ? '#059669' : '#10b981',
      volBlocked: darkMode ? '#e11d48' : '#f43f5e',
      lineColor: darkMode ? '#38bdf8' : '#0284c7',
      areaColor: darkMode ? '#10b981' : '#059669',
      trendlineStroke: darkMode ? '#f59e0b' : '#d97706',
      measureFill: darkMode ? 'rgba(56, 189, 248, 0.14)' : 'rgba(2, 132, 199, 0.12)',
      measureStroke: darkMode ? '#38bdf8' : '#0284c7',
      highTagBg: darkMode ? 'rgba(16, 185, 129, 0.16)' : '#ecfdf5',
      highTagText: darkMode ? '#34d399' : '#047857',
      lowTagBg: darkMode ? 'rgba(244, 63, 94, 0.16)' : '#fff1f2',
      lowTagText: darkMode ? '#fb7185' : '#be123c',
    }),
    [darkMode]
  );

  const changePositive = dataset.changePct >= 0;

  return (
    <div
      data-testid="cpm-trading-dashboard"
      className={`min-w-0 max-w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090e1a] text-slate-900 dark:text-slate-100 overflow-hidden ${
        embedded ? '' : 'shadow-sm dark:shadow-2xl dark:shadow-black/40'
      }`}
    >
      {/* Trading Ticker Header */}
      <div className="border-b border-slate-200 dark:border-slate-800/90 bg-slate-50/80 dark:bg-[#0d1424] px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/12 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
            <CandlestickChart className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono font-bold tracking-wide text-slate-900 dark:text-slate-100">
                LINK / INR · {selectedGeo} TIER
              </span>
              <span>·</span>
              <span className="text-emerald-600 dark:text-emerald-400 font-mono font-semibold">
                TradingView CPM Terminal
              </span>
            </div>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mt-0.5">
              <span
                data-testid="terminal-active-cpm"
                className="text-xl sm:text-2xl font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums"
              >
                {formatINR(dataset.benchmarkCpmPaise)}
              </span>
              <span className="text-xs font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                / 1,000 valid completions ({formatINR(Math.round(dataset.benchmarkCpmPaise / 1000))} per credit)
              </span>
              <span
                className={`text-xs font-mono font-semibold tabular-nums ${
                  changePositive
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {changePositive ? '+' : ''}
                {dataset.changePct.toFixed(2)}%
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="hidden sm:flex items-center gap-3 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#070b14] text-[11px] font-mono tabular-nums">
            <span className="text-slate-500 dark:text-slate-400">
              High <strong className="text-emerald-600 dark:text-emerald-400">{formatINR(viewHighPaise)}</strong>
            </span>
            <span className="text-slate-300 dark:text-slate-700">|</span>
            <span className="text-slate-500 dark:text-slate-400">
              Low <strong className="text-rose-600 dark:text-rose-400">{formatINR(viewLowPaise)}</strong>
            </span>
          </div>

          <button
            type="button"
            onClick={() => void loadTerminalFeed(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/90 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-mono font-semibold text-slate-700 dark:text-slate-200 transition-colors disabled:opacity-60"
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
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 border-b border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#0b111f] divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800/90">
        <div className="px-4 py-3">
          <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Current CPM Rate
          </p>
          <p className="text-sm font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
            {formatINR(dataset.benchmarkCpmPaise)}
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Per Valid Credit
          </p>
          <p className="text-sm font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
            {formatINR(Math.round(dataset.benchmarkCpmPaise / 1000))}
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Today&apos;s Earnings
          </p>
          <p className="text-sm font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
            {formatINR(dataset.todayEarningsPaise)}
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Clicks &amp; Downloads
          </p>
          <p className="text-sm font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
            {dataset.totalEventsCount.toLocaleString('en-IN')} · {dataset.totalDownloadsCount.toLocaleString('en-IN')}
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Valid Quality
          </p>
          <p className="text-sm font-mono font-bold text-sky-600 dark:text-sky-400 tabular-nums mt-0.5">
            {dataset.validRatioPct.toFixed(1)}%
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Lifetime Earned
          </p>
          <p className="text-sm font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
            {formatINR(dataset.lifetimeEarningsPaise)}
          </p>
        </div>
      </div>

      {/* Main Chart Terminal + Side Orderbook Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 min-w-0">
        {/* Left/Center Dominant Chart Terminal */}
        <div className="xl:col-span-8 min-w-0 p-4 sm:p-5 border-b xl:border-b-0 xl:border-r border-slate-200 dark:border-slate-800/90 space-y-3.5">
          {/* Chart Top Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            {/* Metric & Chart Visualization Mode */}
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Chart series metric"
                className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#0d1424] p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setMetric('cpm')}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-mono font-semibold transition-colors ${
                    metric === 'cpm'
                      ? 'bg-white dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-slate-200 dark:border-emerald-500/40 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  CPM Rate
                </button>
                <button
                  type="button"
                  onClick={() => setMetric('earnings')}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-mono font-semibold transition-colors ${
                    metric === 'earnings'
                      ? 'bg-white dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-slate-200 dark:border-emerald-500/40 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  Earnings INR
                </button>
              </div>

              <div
                role="group"
                aria-label="Chart visualization mode"
                className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#0d1424] p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setChartMode('candlestick')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-mono font-semibold transition-colors ${
                    chartMode === 'candlestick'
                      ? 'bg-white dark:bg-sky-500/20 text-sky-700 dark:text-sky-300 border border-slate-200 dark:border-sky-500/40 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <CandlestickChart className="w-3.5 h-3.5" />
                  <span>Candles</span>
                </button>
                <button
                  type="button"
                  onClick={() => setChartMode('line')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-mono font-semibold transition-colors ${
                    chartMode === 'line'
                      ? 'bg-white dark:bg-sky-500/20 text-sky-700 dark:text-sky-300 border border-slate-200 dark:border-sky-500/40 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <LineChartIcon className="w-3.5 h-3.5" />
                  <span>Line</span>
                </button>
                <button
                  type="button"
                  onClick={() => setChartMode('area')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-mono font-semibold transition-colors ${
                    chartMode === 'area'
                      ? 'bg-white dark:bg-sky-500/20 text-sky-700 dark:text-sky-300 border border-slate-200 dark:border-sky-500/40 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <AreaChartIcon className="w-3.5 h-3.5" />
                  <span>Area</span>
                </button>
              </div>
            </div>

            {/* Timeframe Selector (1h, 24h, 7D, 30D) */}
            <div
              role="group"
              aria-label="Chart timeframe"
              className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#0d1424] p-0.5"
            >
              {TIMEFRAME_OPTIONS.map((tf) => (
                <button
                  key={tf.id}
                  type="button"
                  onClick={() => {
                    setTimeframe(tf.id);
                    setZoomLevel(0);
                    setTrendline(null);
                    setTrendlineDraftStart(null);
                    setMeasureAnchorA(null);
                    setMeasureAnchorB(null);
                  }}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-mono font-semibold transition-colors ${
                    timeframe === tf.id
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tf.label}
                </button>
              ))}
            </div>
          </div>

          {/* OHLC Live Crosshair Readout Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800/80 bg-slate-50 dark:bg-[#0d1424] text-[11px] font-mono tabular-nums">
            {activeCandle ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600 dark:text-slate-300">
                <span className="text-slate-500 dark:text-slate-400">{activeCandle.fullTimestampLabel}</span>
                <span>
                  O <strong className="text-slate-900 dark:text-slate-100">{formatINR(activeCandle.openPaise)}</strong>
                </span>
                <span>
                  H <strong className="text-emerald-600 dark:text-emerald-400">{formatINR(activeCandle.highPaise)}</strong>
                </span>
                <span>
                  L <strong className="text-rose-600 dark:text-rose-400">{formatINR(activeCandle.lowPaise)}</strong>
                </span>
                <span>
                  C{' '}
                  <strong
                    className={
                      activeCandle.closePaise >= activeCandle.openPaise
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }
                  >
                    {formatINR(activeCandle.closePaise)}
                  </strong>
                </span>
                <span>
                  Valid <strong className="text-sky-600 dark:text-sky-300">{activeCandle.validCount}</strong>
                </span>
                <span>
                  Earned{' '}
                  <strong className="text-emerald-600 dark:text-emerald-400">{formatINR(activeCandle.earnedPaise)}</strong>
                </span>
              </div>
            ) : null}

            <span className="text-slate-500 dark:text-slate-400">
              {loading
                ? 'Loading terminal feed...'
                : activeTool === 'trendline'
                  ? trendlineDraftStart
                    ? 'Click 2nd point on chart to draw trendline'
                    : 'Click 1st point on chart to start trendline'
                  : activeTool === 'measure'
                    ? measureAnchorA !== null
                      ? 'Click 2nd bar to finish range measure'
                      : 'Click start bar to measure span'
                    : dataset.hasLiveActivity
                      ? 'Live publisher tape'
                      : 'Baseline Admin CPM tape'}
            </span>
          </div>

          {/* TradingView Workspace Frame: Left Vertical Toolbar + Interactive SVG Canvas */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#070b14] overflow-hidden">
            <div className="flex flex-col md:flex-row">
              {/* Left Chart Drawing & Navigation Rail */}
              <div
                role="toolbar"
                aria-label="Chart drawing and zoom tools"
                className="flex md:flex-col items-center justify-between md:justify-start gap-1.5 p-2 border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0b101d] shrink-0"
              >
                <div className="flex md:flex-col items-center gap-1">
                  <button
                    type="button"
                    aria-label="Toggle crosshair"
                    aria-pressed={crosshairEnabled}
                    title="Toggle Crosshair"
                    onClick={() => setCrosshairEnabled((v) => !v)}
                    className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                      crosshairEnabled
                        ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300 border border-sky-500/30'
                        : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Crosshair className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    aria-label="Draw trendline"
                    aria-pressed={activeTool === 'trendline'}
                    title="Draw Trendline (click 2 chart points)"
                    onClick={() => {
                      setActiveTool((prev) => (prev === 'trendline' ? 'cursor' : 'trendline'));
                      setTrendlineDraftStart(null);
                    }}
                    className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                      activeTool === 'trendline'
                        ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/35'
                        : trendline
                          ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                          : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Slash className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    aria-label="Measure price range"
                    aria-pressed={activeTool === 'measure'}
                    title="Measure Range (click 2 bars)"
                    onClick={() => {
                      setActiveTool((prev) => (prev === 'measure' ? 'cursor' : 'measure'));
                      setMeasureAnchorA(null);
                      setMeasureAnchorB(null);
                    }}
                    className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                      activeTool === 'measure'
                        ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300 border border-sky-500/35'
                        : measureStats
                          ? 'bg-sky-500/10 text-sky-600 dark:text-sky-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                          : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Ruler className="w-4 h-4" />
                  </button>
                </div>

                <div className="hidden md:block w-5 border-t border-slate-200 dark:border-slate-800 my-0.5" />

                <div className="flex md:flex-col items-center gap-1">
                  <button
                    type="button"
                    aria-label="Zoom in"
                    title="Zoom In"
                    disabled={zoomLevel >= 4}
                    onClick={() => setZoomLevel((z) => Math.min(4, z + 1))}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    aria-label="Zoom out"
                    title="Zoom Out"
                    disabled={zoomLevel <= 0}
                    onClick={() => setZoomLevel((z) => Math.max(0, z - 1))}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors"
                  >
                    <ZoomOut className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    aria-label="Reset chart view"
                    title="Reset Zoom & Drawings"
                    onClick={handleResetView}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Interactive SVG Canvas */}
              <div className="relative flex-1 min-w-0">
                {measureStats && (
                  <div
                    data-testid="chart-measure-readout"
                    className="absolute top-2.5 left-3 z-10 px-2.5 py-1.5 rounded-lg border border-sky-500/35 bg-white/95 dark:bg-[#0d1424]/95 text-[11px] font-mono tabular-nums text-slate-800 dark:text-slate-100 shadow-sm flex items-center gap-2.5"
                  >
                    <span>{measureStats.barsCount} bars</span>
                    <span
                      className={
                        measureStats.deltaPaise >= 0
                          ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                          : 'text-rose-600 dark:text-rose-400 font-semibold'
                      }
                    >
                      {measureStats.deltaPaise >= 0 ? '+' : ''}
                      {formatINR(measureStats.deltaPaise)} ({measureStats.deltaPct >= 0 ? '+' : ''}
                      {measureStats.deltaPct}%)
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      Valid: {measureStats.validSum}
                    </span>
                  </div>
                )}

                <svg
                  ref={svgRef}
                  viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
                  role="img"
                  aria-label="Interactive CPM Trading Terminal Chart"
                  onMouseMove={(e) => handleSvgPointerMove(e.clientX, e.clientY)}
                  onMouseLeave={() => setHoverIdx(null)}
                  onClick={handleSvgClick}
                  onTouchMove={(e) => {
                    if (e.touches[0]) handleSvgPointerMove(e.touches[0].clientX, e.touches[0].clientY);
                  }}
                  onTouchEnd={() => setHoverIdx(null)}
                  className={`w-full h-auto block select-none touch-pan-y ${
                    activeTool !== 'cursor' || crosshairEnabled ? 'cursor-crosshair' : 'cursor-default'
                  }`}
                >
                  <defs>
                    <linearGradient id={areaGradId} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={svgPalette.areaColor} stopOpacity={darkMode ? '0.28' : '0.20'} />
                      <stop offset="100%" stopColor={svgPalette.areaColor} stopOpacity="0.02" />
                    </linearGradient>
                  </defs>

                  {/* Horizontal Dashed Price Gridlines + Right Price Scale */}
                  {yTicks.map((tickVal, idx) => {
                    const y = priceToSvgY(tickVal, yMinPaise, yMaxPaise, PAD_TOP, PLOT_BOTTOM);
                    const nearBenchmark = benchmarkY !== null && Math.abs(y - benchmarkY) < 14;
                    const nearHigh = highGuideY !== null && Math.abs(y - highGuideY) < 13;
                    const nearLow = lowGuideY !== null && Math.abs(y - lowGuideY) < 13;
                    return (
                      <g key={`y-${idx}`}>
                        <line
                          x1={PAD_LEFT}
                          y1={y}
                          x2={SVG_WIDTH - PAD_RIGHT}
                          y2={y}
                          stroke={svgPalette.gridStroke}
                          strokeWidth="1"
                          strokeDasharray="4 4"
                        />
                        {!nearBenchmark && !nearHigh && !nearLow && (
                          <text
                            x={SVG_WIDTH - PAD_RIGHT + 8}
                            y={y + 3.5}
                            fill={svgPalette.axisText}
                            fontSize="10"
                            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                          >
                            {formatCompactAxisPrice(tickVal)}
                          </text>
                        )}
                      </g>
                    );
                  })}

                  {/* Vertical Dashed Time Gridlines + X-Axis Labels */}
                  {candles.map((c, idx) => {
                    const isPeriodic = idx % xLabelStep === 0;
                    const isLastAndSpaced =
                      idx === candles.length - 1 &&
                      idx % xLabelStep >= Math.max(2, Math.floor(xLabelStep / 2) + 1);
                    if (!isPeriodic && !isLastAndSpaced) return null;
                    const cx = PAD_LEFT + idx * stepX + stepX / 2;
                    return (
                      <g key={`x-${c.index}`}>
                        <line
                          x1={cx}
                          y1={PAD_TOP}
                          x2={cx}
                          y2={VOL_BOTTOM}
                          stroke={svgPalette.gridStroke}
                          strokeWidth="1"
                          strokeDasharray="4 4"
                        />
                        <text
                          x={cx}
                          y={X_AXIS_Y}
                          textAnchor="middle"
                          fill={svgPalette.mutedAxisText}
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
                    stroke={svgPalette.gridStroke}
                    strokeWidth="1"
                  />

                  {/* High & Low Horizontal Marker Guides */}
                  {highGuideY !== null && lowGuideY !== null && Math.abs(highGuideY - lowGuideY) > 22 && (
                    <g pointerEvents="none">
                      <line
                        x1={PAD_LEFT}
                        y1={highGuideY}
                        x2={SVG_WIDTH - PAD_RIGHT}
                        y2={highGuideY}
                        stroke={svgPalette.bullWick}
                        strokeWidth="0.9"
                        strokeDasharray="2 4"
                        opacity="0.7"
                      />
                      <rect
                        x={SVG_WIDTH - PAD_RIGHT + 4}
                        y={highGuideY - 8}
                        width={PAD_RIGHT - 8}
                        height={15}
                        rx={3}
                        fill={svgPalette.highTagBg}
                      />
                      <text
                        x={SVG_WIDTH - PAD_RIGHT + 8}
                        y={highGuideY + 3}
                        fill={svgPalette.highTagText}
                        fontSize="9"
                        fontWeight="700"
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                      >
                        H {formatCompactAxisPrice(viewHighPaise)}
                      </text>

                      <line
                        x1={PAD_LEFT}
                        y1={lowGuideY}
                        x2={SVG_WIDTH - PAD_RIGHT}
                        y2={lowGuideY}
                        stroke={svgPalette.bearWick}
                        strokeWidth="0.9"
                        strokeDasharray="2 4"
                        opacity="0.7"
                      />
                      <rect
                        x={SVG_WIDTH - PAD_RIGHT + 4}
                        y={lowGuideY - 8}
                        width={PAD_RIGHT - 8}
                        height={15}
                        rx={3}
                        fill={svgPalette.lowTagBg}
                      />
                      <text
                        x={SVG_WIDTH - PAD_RIGHT + 8}
                        y={lowGuideY + 3}
                        fill={svgPalette.lowTagText}
                        fontSize="9"
                        fontWeight="700"
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                      >
                        L {formatCompactAxisPrice(viewLowPaise)}
                      </text>
                    </g>
                  )}

                  {/* Measure Span Highlight Box */}
                  {measureStats && (
                    <g pointerEvents="none">
                      <rect
                        x={PAD_LEFT + measureStats.startIndex * stepX}
                        y={PAD_TOP}
                        width={Math.max(stepX, (measureStats.endIndex - measureStats.startIndex + 1) * stepX)}
                        height={PLOT_BOTTOM - PAD_TOP}
                        fill={svgPalette.measureFill}
                        stroke={svgPalette.measureStroke}
                        strokeWidth="1"
                        strokeDasharray="4 3"
                      />
                    </g>
                  )}

                  {/* Active Benchmark CPM Dashed Reference Line & Right Price Tag */}
                  {benchmarkY !== null && (
                    <g>
                      <line
                        x1={PAD_LEFT}
                        y1={benchmarkY}
                        x2={SVG_WIDTH - PAD_RIGHT}
                        y2={benchmarkY}
                        stroke={svgPalette.benchmarkLine}
                        strokeWidth="1.25"
                        strokeDasharray="6 4"
                      />
                      <rect
                        x={SVG_WIDTH - PAD_RIGHT + 4}
                        y={benchmarkY - 10}
                        width={PAD_RIGHT - 8}
                        height={20}
                        rx={4}
                        fill={svgPalette.benchmarkLine}
                      />
                      <text
                        x={SVG_WIDTH - PAD_RIGHT + 9}
                        y={benchmarkY + 3.5}
                        fill={svgPalette.benchmarkText}
                        fontSize="10"
                        fontWeight="700"
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                      >
                        {formatCompactAxisPrice(dataset.benchmarkCpmPaise)}
                      </text>
                    </g>
                  )}

                  {/* Chart Visualization: Candles / Line / Area */}
                  {chartMode === 'candlestick' ? (
                    <g>
                      {candles.map((c, idx) => {
                        const cx = PAD_LEFT + idx * stepX + stepX / 2;
                        const yOpen = priceToSvgY(c.openPaise, yMinPaise, yMaxPaise, PAD_TOP, PLOT_BOTTOM);
                        const yClose = priceToSvgY(c.closePaise, yMinPaise, yMaxPaise, PAD_TOP, PLOT_BOTTOM);
                        const yHigh = priceToSvgY(c.highPaise, yMinPaise, yMaxPaise, PAD_TOP, PLOT_BOTTOM);
                        const yLow = priceToSvgY(c.lowPaise, yMinPaise, yMaxPaise, PAD_TOP, PLOT_BOTTOM);
                        const bullish = c.closePaise >= c.openPaise;
                        const bodyColor = bullish ? svgPalette.bullBody : svgPalette.bearBody;
                        const wickColor = bullish ? svgPalette.bullWick : svgPalette.bearWick;
                        const bodyTop = Math.min(yOpen, yClose);
                        const bodyHeight = Math.max(4, Math.abs(yClose - yOpen));
                        const bodyOpacity = c.isRealBucket ? 1 : hoverIdx === idx ? 0.96 : 0.84;

                        return (
                          <g key={`candle-${c.index}`}>
                            <line
                              x1={cx}
                              y1={yHigh}
                              x2={cx}
                              y2={yLow}
                              stroke={wickColor}
                              strokeWidth="1.6"
                              opacity={bodyOpacity}
                            />
                            <rect
                              x={cx - candleBodyWidth / 2}
                              y={bodyTop}
                              width={candleBodyWidth}
                              height={bodyHeight}
                              rx={1.5}
                              fill={bodyColor}
                              opacity={bodyOpacity}
                            />
                          </g>
                        );
                      })}
                    </g>
                  ) : (
                    <g>
                      {chartMode === 'area' && lineAndAreaPaths.area && (
                        <path d={lineAndAreaPaths.area} fill={`url(#${areaGradId})`} />
                      )}
                      {lineAndAreaPaths.line && (
                        <path
                          d={lineAndAreaPaths.line}
                          fill="none"
                          stroke={chartMode === 'area' ? svgPalette.bullBody : svgPalette.lineColor}
                          strokeWidth="2.3"
                          strokeLinejoin="round"
                          strokeLinecap="round"
                        />
                      )}
                      {candles.map((c, idx) => {
                        const cx = PAD_LEFT + idx * stepX + stepX / 2;
                        const cy = priceToSvgY(c.closePaise, yMinPaise, yMaxPaise, PAD_TOP, PLOT_BOTTOM);
                        const isLast = idx === candles.length - 1;
                        if (!c.isRealBucket && !isLast && hoverIdx !== idx) return null;
                        return (
                          <circle
                            key={`pt-${c.index}`}
                            cx={cx}
                            cy={cy}
                            r={hoverIdx === idx ? 4.5 : 3}
                            fill={chartMode === 'area' ? svgPalette.bullBody : svgPalette.lineColor}
                            stroke={svgPalette.crosshairDotStroke}
                            strokeWidth="1.5"
                          />
                        );
                      })}
                    </g>
                  )}

                  {/* User-Drawn Trendline Overlay */}
                  {trendlineSvgCoords && (
                    <g pointerEvents="none">
                      <line
                        x1={trendlineSvgCoords.x1}
                        y1={trendlineSvgCoords.y1}
                        x2={trendlineSvgCoords.x2}
                        y2={trendlineSvgCoords.y2}
                        stroke={svgPalette.trendlineStroke}
                        strokeWidth="2"
                        strokeDasharray={trendlineSvgCoords.isDraft ? '4 4' : undefined}
                      />
                      <circle
                        cx={trendlineSvgCoords.x1}
                        cy={trendlineSvgCoords.y1}
                        r={4}
                        fill={svgPalette.trendlineStroke}
                        stroke={svgPalette.crosshairDotStroke}
                        strokeWidth="1.2"
                      />
                      {!trendlineSvgCoords.isDraft && (
                        <circle
                          cx={trendlineSvgCoords.x2}
                          cy={trendlineSvgCoords.y2}
                          r={4}
                          fill={svgPalette.trendlineStroke}
                          stroke={svgPalette.crosshairDotStroke}
                          strokeWidth="1.2"
                        />
                      )}
                    </g>
                  )}

                  {/* Bottom Click/Download Volume Histogram */}
                  {candles.map((c, idx) => {
                    const cx = PAD_LEFT + idx * stepX + stepX / 2;
                    const volHeight =
                      c.volumeCount > 0
                        ? Math.max(4, Math.round((c.volumeCount / maxBucketVolume) * (VOL_BOTTOM - VOL_TOP)))
                        : 3;
                    const yVol = VOL_BOTTOM - volHeight;
                    const volFill =
                      c.volumeCount === 0
                        ? svgPalette.volMuted
                        : c.validCount >= c.blockedCount
                          ? svgPalette.volValid
                          : svgPalette.volBlocked;
                    return (
                      <rect
                        key={`vol-${c.index}`}
                        x={cx - candleBodyWidth / 2}
                        y={yVol}
                        width={candleBodyWidth}
                        height={volHeight}
                        rx={1}
                        fill={volFill}
                        opacity={c.volumeCount > 0 ? 0.8 : 0.45}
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
                        stroke={svgPalette.crosshairStroke}
                        strokeWidth="1"
                        strokeDasharray="3 3"
                      />
                      <line
                        x1={PAD_LEFT}
                        y1={hoveredCloseY}
                        x2={SVG_WIDTH - PAD_RIGHT}
                        y2={hoveredCloseY}
                        stroke={svgPalette.crosshairStroke}
                        strokeWidth="1"
                        strokeDasharray="3 3"
                      />
                      <circle
                        cx={hoveredCenterX}
                        cy={hoveredCloseY}
                        r={4.5}
                        fill={svgPalette.crosshairStroke}
                        stroke={svgPalette.crosshairDotStroke}
                        strokeWidth="1.5"
                      />
                      <rect
                        x={SVG_WIDTH - PAD_RIGHT + 4}
                        y={hoveredCloseY - 9}
                        width={PAD_RIGHT - 8}
                        height={18}
                        rx={3}
                        fill={svgPalette.crosshairPillBg}
                      />
                      <text
                        x={SVG_WIDTH - PAD_RIGHT + 9}
                        y={hoveredCloseY + 3.5}
                        fill={svgPalette.crosshairPillText}
                        fontSize="10"
                        fontWeight="700"
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                      >
                        {formatCompactAxisPrice(hoveredPoint.closePaise)}
                      </text>
                    </g>
                  )}
                </svg>
              </div>
            </div>

            {/* Footer Legend Inside Terminal Canvas */}
            <div className="border-t border-slate-200 dark:border-slate-800/80 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400 bg-white dark:bg-[#090e1a]">
              <div className="flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" />
                  <span>Bullish Yield / Baseline</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-rose-500 inline-block" />
                  <span>Pullback / Filtered Traffic</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3.5 border-t border-dashed border-emerald-500 dark:border-emerald-400 inline-block" />
                  <span>{selectedGeo} CPM Benchmark</span>
                </span>
              </div>
              <span>
                {zoomLevel > 0 ? `Zoom ${zoomLevel}x (${candles.length} bars)` : 'Bottom Bars: Click & Download Volume'}
              </span>
            </div>
          </div>

          {!dataset.hasLiveActivity && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0d1424] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <Activity className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  No live completions recorded yet — candlesticks track the live Admin benchmark rate (
                  <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {formatINR(dataset.activeCpmPaise)} / 1,000
                  </span>
                  ). Share a short link or uploaded file to stream real-time traffic candles.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <AppLink
                  href="/dashboard/links"
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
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

        {/* Right Side Panel: Wallet Target + Geo CPM Ladder + Payout Simulator */}
        <div className="xl:col-span-4 min-w-0 p-4 sm:p-5 bg-slate-50/50 dark:bg-[#0b101d] space-y-5">
          {/* Payout Target Progress Card */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#070b14] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wallet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                  Payout Target
                </h2>
              </div>
              <AppLink
                href="/dashboard/withdrawals"
                className="text-[11px] font-mono font-semibold text-sky-600 dark:text-sky-400 hover:underline"
              >
                Withdraw →
              </AppLink>
            </div>

            <div className="flex items-baseline justify-between text-xs font-mono tabular-nums">
              <span className="font-bold text-slate-900 dark:text-slate-100">
                {formatINR(dataset.availableBalancePaise)}
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                Min {formatINR(dataset.minWithdrawalPaise)} ({dataset.payoutProgressPct}%)
              </span>
            </div>

            <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                style={{ width: `${dataset.payoutProgressPct}%` }}
                className="h-full rounded-full bg-emerald-500 transition-all duration-300"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1 text-[11px] font-mono tabular-nums border-t border-slate-100 dark:border-slate-800/80">
              <div>
                <span className="text-slate-500 dark:text-slate-400 block">Valid Credits</span>
                <strong className="text-slate-900 dark:text-slate-100">
                  {dataset.totalValidCount.toLocaleString('en-IN')}
                </strong>
              </div>
              <div className="text-right">
                <span className="text-slate-500 dark:text-slate-400 block">Filtered Attempts</span>
                <strong className="text-rose-600 dark:text-rose-400">
                  {dataset.blockedCount.toLocaleString('en-IN')}
                </strong>
              </div>
            </div>
          </div>

          {/* Geo CPM Orderbook Ladder */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Globe2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                  Geo CPM Rate Tiers
                </h2>
              </div>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">Click row to chart</span>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#070b14] divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
              {dataset.geoLadder.map((tier) => {
                const isSelected = tier.code === selectedGeo;
                return (
                  <button
                    key={tier.code}
                    type="button"
                    onClick={() => setSelectedGeo(tier.code)}
                    className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left transition-colors ${
                      isSelected
                        ? 'bg-emerald-50 dark:bg-emerald-500/12 text-slate-900 dark:text-white'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-900/80 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-mono font-bold flex items-center gap-2">
                        <span className={isSelected ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-900 dark:text-slate-100'}>
                          {tier.code}
                        </span>
                        <span className="text-slate-500 dark:text-slate-400 font-normal truncate">{tier.label}</span>
                      </p>
                      <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatINR(tier.perCompletionPaise)} / completion
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {formatINR(tier.cpmPaise)}
                      </p>
                      <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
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
              <Calculator className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                Payout Simulator ({selectedGeo})
              </h2>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#070b14] p-3.5 space-y-3">
              <div>
                <label
                  htmlFor="cpm-simulator-clicks"
                  className="block text-[11px] font-mono text-slate-500 dark:text-slate-400 mb-1"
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
                    className="w-32 h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0d1424] text-xs font-mono font-semibold text-slate-900 dark:text-white tabular-nums focus:outline-none focus:border-emerald-500"
                  />
                  <div className="text-right">
                    <p className="text-[10px] font-mono uppercase text-slate-500 dark:text-slate-400">
                      Projected Credit
                    </p>
                    <p className="text-sm font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {formatINR(customProjectedPaise)}
                    </p>
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-100 dark:border-slate-800/80 pt-2.5 space-y-1.5">
                {dataset.payoutTiers.map((row) => (
                  <div
                    key={row.completions}
                    className="flex items-center justify-between text-xs font-mono tabular-nums"
                  >
                    <span className="text-slate-500 dark:text-slate-400">
                      {row.completions.toLocaleString('en-IN')} valid completions
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {formatINR(row.grossCreditPaise)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0d1424] px-3.5 py-2.5 flex items-start gap-2.5 text-[11px] text-slate-600 dark:text-slate-400">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <span>
                Anti-farming cooldown protects creator payouts by filtering duplicate rapid refreshes from the same session/IP.
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Creator Short Links & Uploaded Files Yield Table */}
      <div className="min-w-0 border-t border-slate-200 dark:border-slate-800/90 p-4 sm:p-5 bg-white dark:bg-[#090e1a] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BarChart2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-sm font-mono font-bold text-slate-900 dark:text-slate-100">
              Creator Short Links &amp; Uploaded Files Yield
            </h2>
          </div>
          <div className="flex items-center gap-3 text-xs font-mono">
            <AppLink href="/dashboard/links" className="text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1">
              <span>All Links</span>
              <ExternalLink className="w-3 h-3" />
            </AppLink>
            <AppLink href="/dashboard/uploads" className="text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-1">
              <span>All Uploads</span>
              <ExternalLink className="w-3 h-3" />
            </AppLink>
          </div>
        </div>

        {dataset.topAssets.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0d1424] p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            No short links or uploaded files created yet. Create a link or upload a file to track per-asset realized CPM here.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#070b14]">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-[#0d1424]">
                  <th className="py-2.5 px-3.5">Asset / Original Filename</th>
                  <th className="py-2.5 px-3">Short Code</th>
                  <th className="py-2.5 px-3 text-right">Valid</th>
                  <th className="py-2.5 px-3 text-right">Blocked</th>
                  <th className="py-2.5 px-3 text-right">Effective CPM</th>
                  <th className="py-2.5 px-3.5 text-right">Credited INR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-mono tabular-nums">
                {dataset.topAssets.map((item) => (
                  <tr key={`${item.kind}-${item.shortCode}`} className="hover:bg-slate-50 dark:hover:bg-slate-900/60">
                    <td className="py-2.5 px-3.5 max-w-[260px]">
                      <div className="flex items-center gap-2 min-w-0">
                        {item.kind === 'file' ? (
                          <FolderOpen className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        ) : (
                          <Link2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                        )}
                        <span className="truncate font-sans font-medium text-slate-800 dark:text-slate-200" title={item.title}>
                          {item.title}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">/go/{item.shortCode}</td>
                    <td className="py-2.5 px-3 text-right text-emerald-600 dark:text-emerald-400">
                      {item.validCount.toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-3 text-right text-rose-600 dark:text-rose-400">
                      {item.blockedCount.toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-700 dark:text-slate-200">
                      {formatINR(item.effectiveCpmPaise)}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-bold text-emerald-600 dark:text-emerald-400">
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
