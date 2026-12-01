import type { PublicAdSenseConfig } from '../../types/linkearn.ts';

export const DEFAULT_ADSENSE_PUBLISHER_ID = 'ca-pub-1456212294349191';

const VALID_PUBLISHER_ID_RE = /^ca-pub-\d{10,20}$/;
const EXISTING_ADSENSE_SCRIPT_RE =
  /\s*<script\b[^>]*src=["']https:\/\/pagead2\.googlesyndication\.com\/pagead\/js\/adsbygoogle\.js[^"']*["'][^>]*>\s*<\/script>/gi;

export function isValidAdSensePublisherFormat(id: string): boolean {
  return VALID_PUBLISHER_ID_RE.test(String(id || '').trim());
}

export function buildAdSenseScriptTag(publisherId: string): string {
  const clean = String(publisherId || '').trim();
  if (!isValidAdSensePublisherFormat(clean)) {
    return '';
  }
  return `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${clean}" crossorigin="anonymous"></script>`;
}

export function applyAdSenseScriptToHtml(
  html: string,
  publicAdSense: Pick<PublicAdSenseConfig, 'enabled' | 'publisherId'>
): string {
  const stripped = html.replace(EXISTING_ADSENSE_SCRIPT_RE, '');
  if (!publicAdSense?.enabled || !isValidAdSensePublisherFormat(publicAdSense.publisherId)) {
    return stripped;
  }

  const tag = buildAdSenseScriptTag(publicAdSense.publisherId);
  if (!tag) return stripped;

  if (/<\/head>/i.test(stripped)) {
    return stripped.replace(/<\/head>/i, `    ${tag}\n  </head>`);
  }
  return `${tag}\n${stripped}`;
}
