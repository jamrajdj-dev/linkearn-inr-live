import type { AdSensePlacementKey, SiteAdPlacement } from '../../types/linkearn.ts';

export const SHORT_LINK_AD_ROUTE_PREFIXES = [
  '/go/',
  '/r/',
  '/s/',
  '/d/',
  '/redirect/step/',
  '/redirect/final/',
  '/download/',
] as const;

export const SHORT_LINK_SITE_AD_PLACEMENTS: ReadonlyArray<'redirect_steps' | 'final_page'> = [
  'redirect_steps',
  'final_page',
];

export const SHORT_LINK_ADSENSE_PLACEMENTS: ReadonlySet<AdSensePlacementKey> = new Set<AdSensePlacementKey>([
  'short_link_page',
  'redirect_step_1',
  'redirect_step_2',
  'redirect_step_3',
  'redirect_step_4',
  'redirect_step_5',
  'redirect_step_6',
  'redirect_step_7',
  'redirect_step_8',
  'final_download_page',
]);

export const DEFAULT_SITE_DOMAIN = 'linkearn.qd.je';

export function isShortLinkAdRoute(rawPath: string): boolean {
  const pathOnly = String(rawPath || '').split(/[?#]/)[0].trim();
  if (!pathOnly) return false;
  const normalized = pathOnly.startsWith('/') ? pathOnly : `/${pathOnly}`;

  if (normalized.startsWith('/redirect/step/')) {
    const stepStr = normalized.slice('/redirect/step/'.length).split('/')[0] || '';
    const stepNum = Number(stepStr);
    return Number.isInteger(stepNum) && stepNum >= 1 && stepNum <= 8;
  }

  if (normalized.startsWith('/redirect/final/')) {
    const code = normalized.slice('/redirect/final/'.length).split('/')[0] || '';
    return code.trim().length > 0;
  }

  for (const prefix of ['/go/', '/r/', '/s/', '/d/', '/download/'] as const) {
    if (normalized.startsWith(prefix)) {
      const code = normalized.slice(prefix.length).split('/')[0] || '';
      return code.trim().length > 0;
    }
  }

  return false;
}

export function isShortLinkSiteAdPlacement(
  placement?: string
): placement is 'redirect_steps' | 'final_page' {
  return placement === 'redirect_steps' || placement === 'final_page';
}

export function filterShortLinkPlacements(
  placements?: ReadonlyArray<SiteAdPlacement>
): SiteAdPlacement[] {
  if (!Array.isArray(placements)) return [];
  const out: SiteAdPlacement[] = [];
  const seen = new Set<SiteAdPlacement>();
  for (const p of placements) {
    if (isShortLinkSiteAdPlacement(p) && !seen.has(p)) {
      seen.add(p);
      out.push(p);
    }
  }
  return out;
}

export function isShortLinkAdSensePlacement(key?: string): key is AdSensePlacementKey {
  return Boolean(key && SHORT_LINK_ADSENSE_PLACEMENTS.has(key as AdSensePlacementKey));
}

export function normalizeSiteDomain(
  raw?: string,
  fallback: string = DEFAULT_SITE_DOMAIN
): string {
  const trimmed = String(raw || '').trim().toLowerCase();
  if (!trimmed) return fallback;
  const stripped = trimmed
    .replace(/^https?:\/\//i, '')
    .split('/')[0]
    .split('?')[0]
    .split('#')[0]
    .replace(/:\d+$/, '')
    .trim();
  if (!stripped || stripped.length > 253) return fallback;
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(stripped)) {
    return fallback;
  }
  return stripped;
}
