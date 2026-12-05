import { verifyMagicSignature } from './fileValidator.ts';

const MAX_BRAND_URL_LENGTH = 1000;
const MAX_BRAND_DATA_URL_LENGTH = 750_000;
const MAX_BRAND_SVG_BYTES = 512 * 1024;

export interface SvgSanitizationResult {
  ok: boolean;
  sanitized?: string;
  error?: string;
}

/**
 * Validates and sanitizes an uploaded or data-URI SVG logo to prevent stored XSS.
 * Blocks scripts, event handlers, foreignObject/iframe/embed elements,
 * CSS expressions/@import, and external non-fragment references.
 */
export function sanitizeBrandSvg(rawSvg: string): SvgSanitizationResult {
  if (typeof rawSvg !== 'string') {
    return { ok: false, error: 'SVG payload must be UTF-8 text.' };
  }

  let cleaned = rawSvg.replace(/^\uFEFF/, '').trim();
  if (!cleaned) {
    return { ok: false, error: 'Uploaded SVG file is empty.' };
  }

  if (Buffer.byteLength(cleaned, 'utf8') > MAX_BRAND_SVG_BYTES) {
    return { ok: false, error: 'SVG logo must be 512 KB or smaller.' };
  }

  // Strip XML declarations / DOCTYPE / comments only after verifying no ENTITY bombs
  if (/<!(?:DOCTYPE|ENTITY)\b/i.test(cleaned)) {
    return { ok: false, error: 'SVG DOCTYPE and XML ENTITY declarations are not allowed.' };
  }
  cleaned = cleaned.replace(/<\?xml[\s\S]*?\?>/gi, '').replace(/<!--[\s\S]*?-->/g, '').trim();

  if (!/<svg\b/i.test(cleaned) || !/<\/svg\s*>/i.test(cleaned)) {
    return { ok: false, error: 'Invalid SVG markup: missing <svg>...</svg> root element.' };
  }

  // Reject trailing content outside the root </svg>
  const firstSvgIdx = cleaned.search(/<svg\b/i);
  const lastCloseIdx = cleaned.toLowerCase().lastIndexOf('</svg>');
  const afterClose = cleaned.slice(lastCloseIdx + 6).trim();
  if (firstSvgIdx !== 0 || afterClose.length > 0) {
    cleaned = cleaned.slice(firstSvgIdx, lastCloseIdx + 6).trim();
  }

  const forbiddenTagPattern =
    /<\s*(?:script|foreignObject|iframe|object|embed|applet|meta|base|link|audio|video)\b/i;
  if (forbiddenTagPattern.test(cleaned)) {
    return { ok: false, error: 'SVG contains forbidden active/embedded elements.' };
  }

  // Reject inline event handlers like onload=, onclick=, onmouseover=, etc.
  if (/(?:^|[\s/"'])on[a-z]+\s*=/i.test(cleaned)) {
    return { ok: false, error: 'SVG inline event handlers (on*) are not allowed.' };
  }

  // Reject dangerous URIs and CSS escapes
  if (
    /(?:javascript|vbscript)\s*:/i.test(cleaned) ||
    /data\s*:\s*(?:text\/html|application\/|image\/svg\+xml)/i.test(cleaned) ||
    /expression\s*\(|@import\b/i.test(cleaned)
  ) {
    return { ok: false, error: 'SVG contains forbidden script URIs or dynamic CSS rules.' };
  }

  // Block external href / xlink:href / src references (only local #fragment IDs allowed)
  const refAttrRegex = /\b(?:xlink:href|href|src)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
  let refMatch: RegExpExecArray | null;
  while ((refMatch = refAttrRegex.exec(cleaned)) !== null) {
    const target = (refMatch[1] ?? refMatch[2] ?? refMatch[3] ?? '').trim();
    if (target && !target.startsWith('#')) {
      return {
        ok: false,
        error: 'SVG external href/src references are not allowed; embed vector paths directly.',
      };
    }
  }

  // Block external url(...) references inside style/attributes (only url(#id) allowed)
  const cssUrlRegex = /url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi;
  let cssMatch: RegExpExecArray | null;
  while ((cssMatch = cssUrlRegex.exec(cleaned)) !== null) {
    const target = (cssMatch[2] ?? '').trim();
    if (target && !target.startsWith('#')) {
      return {
        ok: false,
        error: 'SVG external CSS url(...) references are not allowed.',
      };
    }
  }

  return { ok: true, sanitized: cleaned };
}

function decodeBase64Bytes(base64Payload: string): Uint8Array | null {
  const compact = base64Payload.replace(/\s+/g, '');
  if (!compact || !/^[A-Za-z0-9+/]+=*$/.test(compact)) {
    return null;
  }
  try {
    return Uint8Array.from(Buffer.from(compact, 'base64'));
  } catch {
    return null;
  }
}

export function isValidBrandLogoUrl(raw: string): boolean {
  const clean = String(raw || '').trim();
  if (!clean) return true;

  if (clean.startsWith('data:')) {
    if (clean.length > MAX_BRAND_DATA_URL_LENGTH) return false;
    const match =
      /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml|x-icon|vnd\.microsoft\.icon)(?:;charset=utf-8)?(;base64)?,([\s\S]+)$/i.exec(
        clean
      );
    if (!match) return false;

    const subtype = match[1].toLowerCase();
    const isBase64 = Boolean(match[2]);
    const payload = match[3] || '';

    if (subtype === 'svg+xml') {
      let decodedSvg = '';
      if (isBase64) {
        const bytes = decodeBase64Bytes(payload);
        if (!bytes || bytes.length === 0) return false;
        decodedSvg = Buffer.from(bytes).toString('utf8');
      } else {
        try {
          decodedSvg = decodeURIComponent(payload);
        } catch {
          return false;
        }
      }
      return sanitizeBrandSvg(decodedSvg).ok;
    }

    if (!isBase64) return false;
    const bytes = decodeBase64Bytes(payload);
    if (!bytes || bytes.length === 0) return false;
    const sigExt =
      subtype === 'jpg'
        ? 'jpg'
        : subtype === 'x-icon' || subtype === 'vnd.microsoft.icon'
          ? 'ico'
          : subtype;
    return verifyMagicSignature(sigExt, bytes);
  }

  if (clean.length > MAX_BRAND_URL_LENGTH) return false;
  if (clean.startsWith('/') && !clean.startsWith('//')) return true;

  try {
    const parsed = new URL(clean);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function inferFaviconMimeType(logoUrl: string): string {
  const clean = String(logoUrl || '').trim().toLowerCase();
  if (!clean) return 'image/png';
  if (clean.startsWith('data:image/svg+xml')) return 'image/svg+xml';
  if (clean.startsWith('data:image/webp')) return 'image/webp';
  if (clean.startsWith('data:image/x-icon') || clean.startsWith('data:image/vnd.microsoft.icon')) {
    return 'image/x-icon';
  }
  if (clean.startsWith('data:image/jpeg') || clean.startsWith('data:image/jpg')) {
    return 'image/jpeg';
  }
  if (clean.startsWith('data:image/gif')) return 'image/gif';
  if (clean.startsWith('data:image/png')) return 'image/png';

  const pathPart = clean.split(/[?#]/)[0] || '';
  if (pathPart.endsWith('.svg')) return 'image/svg+xml';
  if (pathPart.endsWith('.webp')) return 'image/webp';
  if (pathPart.endsWith('.ico')) return 'image/x-icon';
  if (pathPart.endsWith('.jpg') || pathPart.endsWith('.jpeg')) return 'image/jpeg';
  if (pathPart.endsWith('.gif')) return 'image/gif';
  return 'image/png';
}

export const BUILTIN_BRAND_LOGO_URL = '/assets/linkearn-logo.png';
export const BUILTIN_BRAND_ICON_URL = '/assets/linkearn-icon.png';
export const LEGACY_BRAND_URLS = new Set([
  'https://i.ibb.co/wNXsQkK8/Picsart-26-11-24-21-07-53-933.webp',
  'https://i.ibb.co/6R7jnVmm/Screenshot-20261202-222935.webp',
  'https://i.ibb.co/1tWp9BL4/Screenshot-20261203-224940.webp',
  'https://i.ibb.co/MDp4vkKj/Screenshot-20261203-232746.webp',
]);

export function isLegacyBrandUrl(url?: string): boolean {
  const raw = String(url || '').trim();
  return raw.length > 0 && LEGACY_BRAND_URLS.has(raw);
}

export function resolveEffectiveLogoUrl(logoUrl?: string): string {
  const raw = String(logoUrl || '').trim();
  if (!raw || LEGACY_BRAND_URLS.has(raw)) {
    return BUILTIN_BRAND_LOGO_URL;
  }
  return raw;
}

export function resolveEffectiveFaviconUrl(logoUrl?: string, faviconUrl?: string): string {
  const rawFavicon = String(faviconUrl || '').trim();
  if (rawFavicon && !LEGACY_BRAND_URLS.has(rawFavicon)) {
    return rawFavicon;
  }
  const effectiveLogo = resolveEffectiveLogoUrl(logoUrl);
  if (
    effectiveLogo === BUILTIN_BRAND_LOGO_URL ||
    effectiveLogo === '/assets/linkearn-logo-light.png'
  ) {
    return BUILTIN_BRAND_ICON_URL;
  }
  return effectiveLogo;
}

