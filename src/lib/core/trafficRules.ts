import type { AdPlatformSettings } from '../../types/linkearn.ts';

export interface EffectiveClickRateInput {
  country?: string;
  websiteClickRatePaise?: number;
  adSettings?: Pick<AdPlatformSettings, 'globalCpmPaise' | 'countryRatesPaise'>;
}

/**
 * Resolves per-click publisher earning in paise from country-wise CPM rates
 * (paise per 1,000 verified visits) with fallback to global CPM or website clickRatePaise.
 */
export function computeEffectiveClickPaise(input: EffectiveClickRateInput): number {
  const fallback = Math.max(0, Math.round(input.websiteClickRatePaise ?? 20));
  const country = String(input.country || 'IN').trim().toUpperCase();
  const rates = input.adSettings?.countryRatesPaise;

  if (rates) {
    const specificCpm = rates[country];
    if (typeof specificCpm === 'number' && Number.isFinite(specificCpm) && specificCpm > 0) {
      return Math.max(1, Math.round(specificCpm / 1000));
    }
    const globalRateCpm = rates.GLOBAL;
    if (typeof globalRateCpm === 'number' && Number.isFinite(globalRateCpm) && globalRateCpm > 0) {
      return Math.max(1, Math.round(globalRateCpm / 1000));
    }
  }

  const globalCpm = input.adSettings?.globalCpmPaise;
  if (typeof globalCpm === 'number' && Number.isFinite(globalCpm) && globalCpm > 0) {
    return Math.max(1, Math.round(globalCpm / 1000));
  }

  return fallback;
}

export function countTodayValidIpClicks(
  clicks: ReadonlyArray<{ ipHash: string; status: string; createdAt: string }>,
  ipHash: string,
  todayUtcPrefix: string
): number {
  let count = 0;
  for (const c of clicks) {
    if (c.ipHash === ipHash && c.status === 'valid' && c.createdAt.startsWith(todayUtcPrefix)) {
      count += 1;
    }
  }
  return count;
}

export function isIpDailyCapExceeded(params: {
  clicks: ReadonlyArray<{ ipHash: string; status: string; createdAt: string }>;
  ipHash: string;
  todayUtcPrefix: string;
  maxDailyClicksPerIp?: number;
}): boolean {
  const cap = Math.max(1, Math.round(params.maxDailyClicksPerIp ?? 5));
  return countTodayValidIpClicks(params.clicks, params.ipHash, params.todayUtcPrefix) >= cap;
}

export function isIpShortCodeCooldownActive(params: {
  events: ReadonlyArray<{ ipHash: string; shortCode: string; status: string; createdAt: string }>;
  ipHash: string;
  shortCode: string;
  cooldownMinutes?: number;
  nowMs?: number;
}): boolean {
  const cooldownMin = Math.max(0, Number(params.cooldownMinutes ?? 15));
  if (cooldownMin <= 0) return false;
  const nowMs = params.nowMs ?? Date.now();
  const cutoffMs = nowMs - cooldownMin * 60_000;

  for (const evt of params.events) {
    if (evt.ipHash !== params.ipHash || evt.shortCode !== params.shortCode) continue;
    if (evt.status !== 'valid') continue;
    const ts = Date.parse(evt.createdAt);
    if (Number.isFinite(ts) && ts > cutoffMs) {
      return true;
    }
  }
  return false;
}

const TRUSTED_PAAS_VIA_PATTERN =
  /^(?:\d+\.\d+\s+(?:google|cloudflare|vegur|caddy|render|fly|heroku|fastly|cloudfront)(?:\s*\([^)]*\))?(?:,\s*)?)+$/i;

/**
 * Inspects HTTP request headers for explicit proxy/VPN/anonymizer signatures without
 * falsely flagging standard CDN/PaaS reverse proxies (such as Cloud Run, Render, or Cloudflare).
 */
export function detectProxyTraffic(
  headers: Record<string, string | string[] | undefined>
): { isProxy: boolean; reason?: string } {
  const getHeader = (name: string): string => {
    const raw = headers[name] ?? headers[name.toLowerCase()];
    if (Array.isArray(raw)) return raw.join(', ').trim();
    return typeof raw === 'string' ? raw.trim() : '';
  };

  // Explicit VPN / Tor / anonymizer headers are always flagged
  const explicitAnonymizerHeaders = [
    'proxy-connection',
    'x-proxy-id',
    'x-tor',
    'x-vpn',
    'x-anonymous-proxy',
  ];

  for (const h of explicitAnonymizerHeaders) {
    const val = getHeader(h);
    if (val.length > 0) {
      return {
        isProxy: true,
        reason: `Proxy or anonymizer traffic header detected (${h}).`,
      };
    }
  }

  const viaVal = getHeader('via');
  const hasTrustedVia = viaVal.length > 0 && TRUSTED_PAAS_VIA_PATTERN.test(viaVal);
  if (viaVal.length > 0 && !hasTrustedVia) {
    return {
      isProxy: true,
      reason: 'Proxy or anonymizer traffic header detected (via).',
    };
  }

  const hasTrustedEdgeHeader =
    getHeader('cf-ray').length > 0 ||
    getHeader('cf-connecting-ip').length > 0 ||
    getHeader('true-client-ip').length > 0 ||
    getHeader('x-render-origin-server').length > 0 ||
    getHeader('render-proxy').length > 0 ||
    getHeader('x-cloud-trace-context').length > 0 ||
    getHeader('fly-request-id').length > 0 ||
    getHeader('x-vercel-id').length > 0 ||
    hasTrustedVia;

  const forwardedVal = getHeader('forwarded');
  if (forwardedVal.length > 0 && !hasTrustedEdgeHeader) {
    return {
      isProxy: true,
      reason: 'Proxy or anonymizer traffic header detected (forwarded).',
    };
  }

  const xff = getHeader('x-forwarded-for');
  if (xff) {
    const hops = xff
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && s !== '127.0.0.1' && s !== '::1');
    const maxAllowedHops = hasTrustedEdgeHeader ? 4 : 2;
    if (hops.length > maxAllowedHops) {
      return {
        isProxy: true,
        reason: 'Multi-hop proxy chain detected in forwarded traffic.',
      };
    }
  }

  return { isProxy: false };
}

export function isMaintenanceBlockedForActor(params: {
  maintenanceMode: boolean;
  isAdmin: boolean;
}): boolean {
  return Boolean(params.maintenanceMode) && !params.isAdmin;
}
