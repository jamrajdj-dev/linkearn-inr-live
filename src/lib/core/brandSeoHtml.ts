import { DEFAULT_SITE_DOMAIN, normalizeSiteDomain } from './adRouteGuard.ts';
import {
  BUILTIN_BRAND_ICON_URL,
  BUILTIN_BRAND_LOGO_URL,
  inferFaviconMimeType,
  resolveEffectiveFaviconUrl,
  resolveEffectiveLogoUrl,
} from './brandLogoValidator.ts';

export interface BrandHeadSettings {
  siteName?: string;
  siteDomain?: string;
  tagline?: string;
  seoTitle?: string;
  seoDescription?: string;
  logoUrl?: string;
  faviconUrl?: string;
}

function escapeHtmlAttr(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeHtmlText(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function isLocalhostOrigin(origin: string): boolean {
  try {
    const parsed = new URL(origin);
    return (
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '0.0.0.0'
    );
  } catch {
    return false;
  }
}

export function resolveCanonicalSiteBase(
  settings: BrandHeadSettings,
  origin?: string
): string {
  const cleanOrigin = String(origin || '').trim().replace(/\/+$/, '');
  const hasExplicitDomain = Boolean(String(settings.siteDomain || '').trim());
  const normalizedDomain = normalizeSiteDomain(settings.siteDomain, DEFAULT_SITE_DOMAIN);

  if (cleanOrigin && /^https?:\/\//i.test(cleanOrigin) && !isLocalhostOrigin(cleanOrigin)) {
    if (!hasExplicitDomain) {
      return cleanOrigin;
    }
    try {
      const originHost = new URL(cleanOrigin).hostname.toLowerCase();
      if (
        originHost === normalizedDomain ||
        originHost.endsWith('.onrender.com') ||
        originHost.endsWith('.run.app')
      ) {
        return hasExplicitDomain ? `https://${normalizedDomain}` : cleanOrigin;
      }
      return cleanOrigin;
    } catch {
      return `https://${normalizedDomain}`;
    }
  }

  return `https://${normalizedDomain}`;
}

function resolveAbsoluteAssetUrl(assetUrl: string, siteBase?: string): string {
  const cleanAsset = String(assetUrl || '').trim();
  if (!cleanAsset) return '';
  if (/^https?:\/\//i.test(cleanAsset) || cleanAsset.startsWith('data:')) {
    return cleanAsset;
  }
  const cleanOrigin = String(siteBase || '').trim().replace(/\/+$/, '');
  if (cleanOrigin && /^https?:\/\//i.test(cleanOrigin) && cleanAsset.startsWith('/')) {
    return `${cleanOrigin}${cleanAsset}`;
  }
  return cleanAsset;
}

export function buildBrandStructuredData(
  settings: BrandHeadSettings,
  origin?: string
): Record<string, unknown> {
  const siteName = String(settings.siteName || 'LinkEarn').trim() || 'LinkEarn';
  const title =
    String(settings.seoTitle || '').trim() ||
    `${siteName} — URL Shortener & Publisher Rewards Platform`;
  const description =
    String(settings.seoDescription || '').trim() ||
    'Shorten links, upload permitted files, and earn verified INR publisher rewards with transparent UPI payouts.';
  const siteUrl = resolveCanonicalSiteBase(settings, origin);
  const effectiveLogo = resolveEffectiveLogoUrl(settings.logoUrl);
  const effectiveFavicon = resolveEffectiveFaviconUrl(settings.logoUrl, settings.faviconUrl);
  const iconOrLogoUrl = resolveAbsoluteAssetUrl(
    effectiveFavicon || effectiveLogo || BUILTIN_BRAND_ICON_URL,
    siteUrl
  );
  const brandImageUrl = resolveAbsoluteAssetUrl(
    effectiveLogo || BUILTIN_BRAND_LOGO_URL,
    siteUrl
  );

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        name: siteName,
        url: siteUrl,
        logo: {
          '@type': 'ImageObject',
          url: iconOrLogoUrl,
        },
        image: brandImageUrl,
      },
      {
        '@type': 'WebSite',
        name: siteName,
        url: siteUrl,
        description,
      },
      {
        '@type': 'WebApplication',
        name: title,
        url: siteUrl,
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'All',
        description,
        image: brandImageUrl,
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'INR',
        },
      },
    ],
  };
}

function upsertMetaTag(html: string, attrName: 'name' | 'property', key: string, content: string): string {
  const escapedContent = escapeHtmlAttr(content);
  const tag = `<meta ${attrName}="${key}" content="${escapedContent}" />`;
  const re = new RegExp(`<meta\\b[^>]*${attrName}=["']${key}["'][^>]*>`, 'i');
  if (re.test(html)) {
    return html.replace(re, tag);
  }
  return html.replace(/<\/head>/i, `    ${tag}\n  </head>`);
}

function buildLinkTag(rel: string, href: string, extraAttrs = ''): string {
  const escapedHref = escapeHtmlAttr(href);
  const attrs = extraAttrs ? ` ${extraAttrs}` : '';
  return `<link rel="${rel}"${attrs} href="${escapedHref}" />`;
}

export function applyBrandHeadToHtml(
  html: string,
  settings: BrandHeadSettings,
  origin?: string
): string {
  const siteName = String(settings.siteName || 'LinkEarn').trim() || 'LinkEarn';
  const title =
    String(settings.seoTitle || '').trim() ||
    `${siteName} — URL Shortener & Publisher Rewards Platform`;
  const description =
    String(settings.seoDescription || '').trim() ||
    'Shorten links, upload permitted files, and earn verified INR publisher rewards with transparent UPI payouts.';

  const siteBase = resolveCanonicalSiteBase(settings, origin);
  const canonicalUrl = `${siteBase}/`;
  const effectiveLogo = resolveEffectiveLogoUrl(settings.logoUrl);
  const effectiveFavicon = resolveEffectiveFaviconUrl(settings.logoUrl, settings.faviconUrl);
  const faviconMime = inferFaviconMimeType(effectiveFavicon);
  const ogImageUrl = resolveAbsoluteAssetUrl(effectiveLogo, siteBase);

  let out = html;

  if (/<title>[\s\S]*?<\/title>/i.test(out)) {
    out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtmlText(title)}</title>`);
  } else {
    out = out.replace(/<\/head>/i, `    <title>${escapeHtmlText(title)}</title>\n  </head>`);
  }

  out = upsertMetaTag(out, 'name', 'description', description);
  out = upsertMetaTag(out, 'property', 'og:site_name', siteName);
  out = upsertMetaTag(out, 'property', 'og:url', canonicalUrl);
  out = upsertMetaTag(out, 'property', 'og:title', title);
  out = upsertMetaTag(out, 'property', 'og:description', description);
  out = upsertMetaTag(out, 'property', 'og:image', ogImageUrl);
  out = upsertMetaTag(out, 'name', 'twitter:title', title);
  out = upsertMetaTag(out, 'name', 'twitter:description', description);
  out = upsertMetaTag(out, 'name', 'twitter:image', ogImageUrl);

  // Strip old canonical / icon / shortcut icon / apple-touch-icon / brand JSON-LD before injecting clean synchronized set
  out = out.replace(
    /\s*<link\b[^>]*rel=["'](?:canonical|icon|shortcut icon|apple-touch-icon)["'][^>]*>/gi,
    ''
  );
  out = out.replace(
    /\s*<script\b[^>]*id=["']linkearn-ld-json["'][^>]*>[\s\S]*?<\/script>/gi,
    ''
  );

  const iconHref = effectiveFavicon || BUILTIN_BRAND_ICON_URL;
  const headTags = [
    buildLinkTag('canonical', canonicalUrl),
    buildLinkTag('icon', iconHref, `type="${escapeHtmlAttr(faviconMime)}"`),
    buildLinkTag('icon', iconHref, `type="${escapeHtmlAttr(faviconMime)}" sizes="48x48"`),
    buildLinkTag('shortcut icon', iconHref, `type="${escapeHtmlAttr(faviconMime)}"`),
    buildLinkTag('apple-touch-icon', iconHref),
  ].join('\n    ');

  const jsonLdPayload = JSON.stringify(buildBrandStructuredData(settings, origin)).replace(
    /</g,
    '\\u003c'
  );
  const jsonLdTag = `<script id="linkearn-ld-json" type="application/ld+json">${jsonLdPayload}</script>`;

  if (/<\/head>/i.test(out)) {
    return out.replace(/<\/head>/i, `    ${headTags}\n    ${jsonLdTag}\n  </head>`);
  }
  return out;
}
