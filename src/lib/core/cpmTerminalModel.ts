import type {
  ClickEventRecord,
  ShortLink,
  UploadedFileRecord,
  UserWalletSummary,
  WalletTransactionRecord,
} from '../../types/linkearn';

export type CpmTimeframe = '24h' | '7d' | '30d';
export type CpmChartMode = 'candlestick' | 'stepped';
export type CpmSeriesMetric = 'cpm' | 'earnings';
export type GeoRateCode = 'IN' | 'GLOBAL' | 'US' | 'GB' | 'BD';

export interface CpmCandlePoint {
  index: number;
  label: string;
  fullTimestampLabel: string;
  openPaise: number;
  highPaise: number;
  lowPaise: number;
  closePaise: number;
  volumeCount: number;
  validCount: number;
  blockedCount: number;
  earnedPaise: number;
  effectiveCpmPaise: number;
  isRealBucket: boolean;
}

export interface GeoRateLadderItem {
  code: GeoRateCode;
  label: string;
  cpmPaise: number;
  perCompletionPaise: number;
  deltaVsBasePct: number;
}

export interface PayoutTierRow {
  completions: number;
  grossCreditPaise: number;
  perCompletionPaise: number;
}

export interface CreatorYieldItem {
  shortCode: string;
  title: string;
  kind: 'file' | 'url';
  originalFileName?: string;
  validCount: number;
  totalCount: number;
  blockedCount: number;
  earningsPaise: number;
  effectiveCpmPaise: number;
  status: string;
}

export interface CpmTerminalInput {
  nowMs?: number;
  timeframe: CpmTimeframe;
  metric: CpmSeriesMetric;
  selectedGeo: GeoRateCode;
  activeCpmPaise: number;
  perCompletionPaise: number;
  countryRatesPaise?: Record<string, number>;
  wallet?: UserWalletSummary | null;
  links?: ShortLink[];
  uploads?: UploadedFileRecord[];
  clicks?: ClickEventRecord[];
  transactions?: WalletTransactionRecord[];
}

export interface CpmTerminalDataset {
  activeCpmPaise: number;
  benchmarkCpmPaise: number;
  perCompletionPaise: number;
  candles: CpmCandlePoint[];
  yMinPaise: number;
  yMaxPaise: number;
  highPaise: number;
  lowPaise: number;
  openPaise: number;
  closePaise: number;
  changePct: number;
  totalValidCount: number;
  totalEventsCount: number;
  blockedCount: number;
  validRatioPct: number;
  windowEarningsPaise: number;
  lifetimeEarningsPaise: number;
  todayEarningsPaise: number;
  geoLadder: GeoRateLadderItem[];
  payoutTiers: PayoutTierRow[];
  topAssets: CreatorYieldItem[];
  hasLiveActivity: boolean;
}

const GEO_META: Array<{ code: GeoRateCode; label: string; fallbackCpmPaise: number }> = [
  { code: 'IN', label: 'India (IN)', fallbackCpmPaise: 20000 },
  { code: 'GLOBAL', label: 'Global Tier (ALL)', fallbackCpmPaise: 20000 },
  { code: 'US', label: 'United States (US)', fallbackCpmPaise: 75000 },
  { code: 'GB', label: 'United Kingdom (GB)', fallbackCpmPaise: 60000 },
  { code: 'BD', label: 'Bangladesh (BD)', fallbackCpmPaise: 20000 },
];

export function toEpochMs(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (value && typeof value === 'object' && 'seconds' in value) {
    const sec = Number((value as { seconds?: number }).seconds);
    return Number.isFinite(sec) ? sec * 1000 : 0;
  }
  return 0;
}

export function buildGeoRateLadder(
  activeCpmPaise: number,
  countryRatesPaise?: Record<string, number>
): GeoRateLadderItem[] {
  const safeBase = Math.max(100, Math.round(activeCpmPaise || 20000));
  return GEO_META.map((item) => {
    const rawRate = countryRatesPaise?.[item.code];
    const resolvedCpm =
      typeof rawRate === 'number' && Number.isFinite(rawRate) && rawRate > 0
        ? Math.round(rawRate)
        : item.code === 'IN' || item.code === 'GLOBAL'
          ? safeBase
          : item.fallbackCpmPaise;
    const perCompletion = Math.round(resolvedCpm / 1000);
    const deltaPct = Number((((resolvedCpm - safeBase) / safeBase) * 100).toFixed(1));
    return {
      code: item.code,
      label: item.label,
      cpmPaise: resolvedCpm,
      perCompletionPaise: perCompletion,
      deltaVsBasePct: deltaPct,
    };
  });
}

export function buildPayoutTiers(cpmPaise: number): PayoutTierRow[] {
  const safeCpm = Math.max(0, Math.round(cpmPaise));
  const tiers = [100, 500, 1000, 5000, 10000];
  return tiers.map((completions) => ({
    completions,
    grossCreditPaise: Math.round((safeCpm * completions) / 1000),
    perCompletionPaise: Math.round(safeCpm / 1000),
  }));
}

export function buildCreatorYieldItems(
  links: ShortLink[],
  uploads: UploadedFileRecord[],
  defaultCpmPaise: number
): CreatorYieldItem[] {
  const uploadByCode = new Map<string, UploadedFileRecord>();
  for (const u of uploads) {
    if (u.shortCode) uploadByCode.set(u.shortCode, u);
  }

  const seenCodes = new Set<string>();
  const rows: CreatorYieldItem[] = [];

  for (const link of links) {
    seenCodes.add(link.shortCode);
    const matchedUpload = uploadByCode.get(link.shortCode);
    const isFile = link.targetType === 'file' || Boolean(matchedUpload);
    const validCount = isFile
      ? Math.max(link.eligibleClicks || 0, matchedUpload?.eligibleDownloads || 0)
      : Math.max(0, link.eligibleClicks || 0);
    const totalCount = isFile
      ? Math.max(link.totalClicks || 0, matchedUpload?.downloadCount || 0)
      : Math.max(0, link.totalClicks || 0);
    const blockedCount = isFile
      ? Math.max(link.invalidClicks || 0, matchedUpload?.blockedDownloads || 0)
      : Math.max(0, link.invalidClicks || 0);
    const earningsPaise = Math.max(link.earningsPaise || 0, matchedUpload?.earningsPaise || 0);
    const effectiveCpmPaise =
      validCount > 0 ? Math.round((earningsPaise * 1000) / validCount) : defaultCpmPaise;

    rows.push({
      shortCode: link.shortCode,
      title: matchedUpload?.originalName || link.fileName || link.title || link.destinationUrl || link.shortCode,
      kind: isFile ? 'file' : 'url',
      originalFileName: matchedUpload?.originalName || link.fileName,
      validCount,
      totalCount,
      blockedCount,
      earningsPaise,
      effectiveCpmPaise,
      status: matchedUpload?.status || link.status || 'active',
    });
  }

  for (const u of uploads) {
    if (seenCodes.has(u.shortCode)) continue;
    const validCount = Math.max(0, u.eligibleDownloads || 0);
    const earningsPaise = Math.max(0, u.earningsPaise || 0);
    rows.push({
      shortCode: u.shortCode,
      title: u.originalName || u.sanitizedName || u.shortCode,
      kind: 'file',
      originalFileName: u.originalName,
      validCount,
      totalCount: Math.max(0, u.downloadCount || 0),
      blockedCount: Math.max(0, u.blockedDownloads || 0),
      earningsPaise,
      effectiveCpmPaise: validCount > 0 ? Math.round((earningsPaise * 1000) / validCount) : defaultCpmPaise,
      status: u.shortLinkDeleted ? 'link_deleted' : u.status || 'active',
    });
  }

  rows.sort((a, b) => {
    if (b.earningsPaise !== a.earningsPaise) return b.earningsPaise - a.earningsPaise;
    if (b.validCount !== a.validCount) return b.validCount - a.validCount;
    return b.totalCount - a.totalCount;
  });

  return rows.slice(0, 12);
}

function getBucketSpec(timeframe: CpmTimeframe): {
  bucketCount: number;
  bucketMs: number;
} {
  if (timeframe === '24h') {
    return { bucketCount: 24, bucketMs: 60 * 60 * 1000 };
  }
  if (timeframe === '7d') {
    return { bucketCount: 14, bucketMs: 12 * 60 * 60 * 1000 };
  }
  return { bucketCount: 30, bucketMs: 24 * 60 * 60 * 1000 };
}

function formatBucketLabels(bucketEndMs: number, timeframe: CpmTimeframe): { short: string; full: string } {
  const d = new Date(bucketEndMs);
  if (timeframe === '24h') {
    const hh = String(d.getHours()).padStart(2, '0');
    return {
      short: `${hh}:00`,
      full: d.toLocaleString('en-IN', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
    };
  }
  if (timeframe === '7d') {
    const mon = d.toLocaleString('en-IN', { month: 'short' });
    const day = d.getDate();
    const hh = String(d.getHours()).padStart(2, '0');
    return {
      short: `${day} ${mon} ${hh}h`,
      full: d.toLocaleString('en-IN', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
    };
  }
  const mon = d.toLocaleString('en-IN', { month: 'short' });
  const day = d.getDate();
  return {
    short: `${day} ${mon}`,
    full: d.toLocaleDateString('en-IN', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }),
  };
}

export function buildCpmTerminalDataset(input: CpmTerminalInput): CpmTerminalDataset {
  const nowMs = input.nowMs ?? Date.now();
  const activeCpmPaise = Math.max(100, Math.round(input.activeCpmPaise || 20000));
  const perCompletionPaise = Math.max(1, Math.round(input.perCompletionPaise || activeCpmPaise / 1000));
  const geoLadder = buildGeoRateLadder(activeCpmPaise, input.countryRatesPaise);
  const selectedGeoItem = geoLadder.find((g) => g.code === input.selectedGeo) || geoLadder[0];
  const benchmarkCpmPaise = selectedGeoItem.cpmPaise;
  const benchmarkPerClickPaise = Math.max(1, Math.round(benchmarkCpmPaise / 1000));

  const links = input.links ?? [];
  const uploads = input.uploads ?? [];
  const clicks = input.clicks ?? [];
  const transactions = input.transactions ?? [];

  const { bucketCount, bucketMs } = getBucketSpec(input.timeframe);
  const windowStartMs = nowMs - bucketCount * bucketMs;

  const earningTxs = transactions.filter(
    (t) =>
      t.direction === 'credit' &&
      (t.type === 'link_earning' || t.type === 'file_earning' || t.type === 'referral_bonus')
  );

  const buckets = Array.from({ length: bucketCount }, (_, i) => {
    const endMs = windowStartMs + (i + 1) * bucketMs;
    const labels = formatBucketLabels(endMs, input.timeframe);
    return {
      index: i,
      startMs: windowStartMs + i * bucketMs,
      endMs,
      label: labels.short,
      fullTimestampLabel: labels.full,
      validCount: 0,
      blockedCount: 0,
      totalCount: 0,
      earnedPaise: 0,
    };
  });

  for (const c of clicks) {
    const ts = toEpochMs(c.createdAt);
    if (ts <= 0 || ts < windowStartMs || ts > nowMs + bucketMs) continue;
    const idx = Math.min(
      bucketCount - 1,
      Math.max(0, Math.floor((ts - windowStartMs) / bucketMs))
    );
    buckets[idx].totalCount += 1;
    if (c.status === 'valid') {
      buckets[idx].validCount += 1;
    } else {
      buckets[idx].blockedCount += 1;
    }
  }

  for (const tx of earningTxs) {
    const ts = toEpochMs(tx.createdAt);
    if (ts <= 0 || ts < windowStartMs || ts > nowMs + bucketMs) continue;
    const idx = Math.min(
      bucketCount - 1,
      Math.max(0, Math.floor((ts - windowStartMs) / bucketMs))
    );
    buckets[idx].earnedPaise += Math.max(0, Math.round(tx.amountPaise || 0));
  }

  let hasLiveActivity = buckets.some(
    (b) => b.totalCount > 0 || b.earnedPaise > 0
  );

  const linkTotalValid = links.reduce((sum, l) => sum + Math.max(0, l.eligibleClicks || 0), 0);
  const linkTotalBlocked = links.reduce((sum, l) => sum + Math.max(0, l.invalidClicks || 0), 0);
  const linkTotalClicks = links.reduce((sum, l) => sum + Math.max(0, l.totalClicks || 0), 0);
  const linkTotalEarnings = links.reduce((sum, l) => sum + Math.max(0, l.earningsPaise || 0), 0);

  if (!hasLiveActivity && (linkTotalClicks > 0 || (input.wallet?.totalEarningsPaise || 0) > 0)) {
    hasLiveActivity = true;
  }

  const candles: CpmCandlePoint[] = [];
  let prevClose = input.metric === 'earnings' ? 0 : benchmarkCpmPaise;
  let runningEarnings = 0;

  for (const b of buckets) {
    const realizedEarnings =
      b.earnedPaise > 0
        ? b.earnedPaise
        : b.validCount * benchmarkPerClickPaise;

    if (input.metric === 'earnings') {
      const openPaise = runningEarnings;
      const closePaise = runningEarnings + realizedEarnings;
      const highPaise = Math.max(openPaise, closePaise);
      const lowPaise = Math.min(openPaise, closePaise);
      runningEarnings = closePaise;
      const effCpm =
        b.validCount > 0
          ? Math.round((realizedEarnings * 1000) / b.validCount)
          : benchmarkCpmPaise;

      candles.push({
        index: b.index,
        label: b.label,
        fullTimestampLabel: b.fullTimestampLabel,
        openPaise,
        highPaise,
        lowPaise,
        closePaise,
        volumeCount: b.totalCount,
        validCount: b.validCount,
        blockedCount: b.blockedCount,
        earnedPaise: realizedEarnings,
        effectiveCpmPaise: effCpm,
        isRealBucket: b.totalCount > 0 || b.earnedPaise > 0,
      });
      prevClose = closePaise;
    } else {
      const isActiveBucket = b.validCount > 0 || b.blockedCount > 0 || b.earnedPaise > 0;
      const realizedCpm =
        b.validCount > 0
          ? Math.round((realizedEarnings * 1000) / b.validCount)
          : b.earnedPaise > 0
            ? benchmarkCpmPaise
            : benchmarkCpmPaise;

      const yieldQualityPenalty =
        b.totalCount > 0
          ? Math.max(0.4, b.validCount / b.totalCount)
          : 1;

      const openPaise = prevClose;
      const closePaise = isActiveBucket
        ? b.validCount > 0
          ? realizedCpm
          : Math.round(benchmarkCpmPaise * yieldQualityPenalty)
        : benchmarkCpmPaise;

      const highPaise = isActiveBucket
        ? Math.max(openPaise, closePaise, benchmarkCpmPaise)
        : benchmarkCpmPaise;
      const lowPaise = isActiveBucket
        ? Math.min(
            openPaise,
            closePaise,
            Math.round(benchmarkCpmPaise * yieldQualityPenalty)
          )
        : benchmarkCpmPaise;

      candles.push({
        index: b.index,
        label: b.label,
        fullTimestampLabel: b.fullTimestampLabel,
        openPaise,
        highPaise,
        lowPaise,
        closePaise,
        volumeCount: b.totalCount,
        validCount: b.validCount,
        blockedCount: b.blockedCount,
        earnedPaise: realizedEarnings,
        effectiveCpmPaise: realizedCpm,
        isRealBucket: isActiveBucket,
      });
      prevClose = closePaise;
    }
  }

  const windowValid = buckets.reduce((sum, b) => sum + b.validCount, 0);
  const windowTotal = buckets.reduce((sum, b) => sum + b.totalCount, 0);
  const windowBlocked = buckets.reduce((sum, b) => sum + b.blockedCount, 0);
  const windowEarnings = buckets.reduce(
    (sum, b) => sum + (b.earnedPaise > 0 ? b.earnedPaise : b.validCount * benchmarkPerClickPaise),
    0
  );

  const totalValidCount = windowTotal > 0 ? windowValid : linkTotalValid;
  const totalEventsCount = windowTotal > 0 ? windowTotal : linkTotalClicks;
  const blockedCount = windowTotal > 0 ? windowBlocked : linkTotalBlocked;
  const validRatioPct =
    totalEventsCount > 0
      ? Number(((totalValidCount / totalEventsCount) * 100).toFixed(1))
      : 100;

  const highPaise = candles.reduce((m, c) => Math.max(m, c.highPaise), candles[0]?.highPaise ?? benchmarkCpmPaise);
  const lowPaise = candles.reduce((m, c) => Math.min(m, c.lowPaise), candles[0]?.lowPaise ?? benchmarkCpmPaise);
  const openPaise = candles[0]?.openPaise ?? benchmarkCpmPaise;
  const closePaise = candles[candles.length - 1]?.closePaise ?? benchmarkCpmPaise;

  const rawMin = input.metric === 'cpm' ? Math.min(lowPaise, benchmarkCpmPaise) : 0;
  const rawMax =
    input.metric === 'cpm'
      ? Math.max(highPaise, benchmarkCpmPaise)
      : Math.max(highPaise, benchmarkPerClickPaise * 10, 500);

  let yMinPaise: number;
  let yMaxPaise: number;
  if (input.metric === 'cpm') {
    const spread = rawMax - rawMin;
    const padding = Math.max(Math.round(benchmarkCpmPaise * 0.22), Math.round(spread * 0.35), 1000);
    yMinPaise = Math.max(0, rawMin - padding);
    yMaxPaise = rawMax + padding;
  } else {
    yMinPaise = 0;
    yMaxPaise = Math.max(500, Math.ceil(rawMax * 1.18));
  }

  const changePct =
    openPaise > 0
      ? Number((((closePaise - openPaise) / openPaise) * 100).toFixed(2))
      : 0;

  return {
    activeCpmPaise,
    benchmarkCpmPaise,
    perCompletionPaise,
    candles,
    yMinPaise,
    yMaxPaise,
    highPaise,
    lowPaise,
    openPaise,
    closePaise,
    changePct,
    totalValidCount,
    totalEventsCount,
    blockedCount,
    validRatioPct,
    windowEarningsPaise: windowEarnings,
    lifetimeEarningsPaise: Math.max(input.wallet?.totalEarningsPaise || 0, linkTotalEarnings),
    todayEarningsPaise: Math.max(0, input.wallet?.todayEarningsPaise || 0),
    geoLadder,
    payoutTiers: buildPayoutTiers(benchmarkCpmPaise),
    topAssets: buildCreatorYieldItems(links, uploads, activeCpmPaise),
    hasLiveActivity,
  };
}

export function priceToSvgY(
  pricePaise: number,
  yMinPaise: number,
  yMaxPaise: number,
  plotTop: number,
  plotBottom: number
): number {
  const span = Math.max(1, yMaxPaise - yMinPaise);
  const ratio = (pricePaise - yMinPaise) / span;
  const clamped = Math.min(1, Math.max(0, ratio));
  return Number((plotBottom - clamped * (plotBottom - plotTop)).toFixed(2));
}
