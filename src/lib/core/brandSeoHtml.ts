import {
  BUILTIN_BRAND_ICON_URL,
  BUILTIN_BRAND_LOGO_URL,
  inferFaviconMimeType,
  resolveEffectiveFaviconUrl,
  resolveEffectiveLogoUrl,
} from './brandLogoValidator.ts';

export interface BrandHeadSettings {
  siteName?: string;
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

function resolveAbsoluteAssetUrl(assetUrl: string, origin?: string): string {
  const cleanAsset = String(assetUrl || '').trim();
  if (!cleanAsset) return '';
  if (/^https?:\/\//i.test(cleanAsset) || cleanAsset.startsWith('data:')) {
    return cleanAsset;
  }
  const cleanOrigin = String(origin || '').trim().replace(/\/+$/, '');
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
  const effectiveLogo = resolveEffectiveLogoUrl(settings.logoUrl);
  const effectiveFavicon = resolveEffectiveFaviconUrl(settings.logoUrl, settings.faviconUrl);
  const iconOrLogoUrl = resolveAbsoluteAssetUrl(
    effectiveFavicon || effectiveLogo || BUILTIN_BRAND_ICON_URL,
    origin
  );
  const brandImageUrl = resolveAbsoluteAssetUrl(
    effectiveLogo || BUILTIN_BRAND_LOGO_URL,
    origin
  );
  const cleanOrigin = String(origin || '').trim().replace(/\/+$/, '');
  const siteUrl = /^https?:\/\//i.test(cleanOrigin) ? cleanOrigin : '/';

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

function upsertLinkTag(html: string, rel: string, href: string, extraAttrs = ''): string {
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

  const effectiveLogo = resolveEffectiveLogoUrl(settings.logoUrl);
  const effectiveFavicon = resolveEffectiveFaviconUrl(settings.logoUrl, settings.faviconUrl);
  const faviconMime = inferFaviconMimeType(effectiveFavicon);
  const ogImageUrl = resolveAbsoluteAssetUrl(effectiveLogo, origin);

  let out = html;

  if (/<title>[\s\S]*?<\/title>/i.test(out)) {
    out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtmlText(title)}</title>`);
  } else {
    out = out.replace(/<\/head>/i, `    <title>${escapeHtmlText(title)}</title>\n  </head>`);
  }

  out = upsertMetaTag(out, 'name', 'description', description);
  out = upsertMetaTag(out, 'property', 'og:site_name', siteName);
  out = upsertMetaTag(out, 'property', 'og:title', title);
  out = upsertMetaTag(out, 'property', 'og:description', description);
  out = upsertMetaTag(out, 'property', 'og:image', ogImageUrl);
  out = upsertMetaTag(out, 'name', 'twitter:title', title);
  out = upsertMetaTag(out, 'name', 'twitter:description', description);
  out = upsertMetaTag(out, 'name', 'twitter:image', ogImageUrl);

  // Strip old icon / shortcut icon / apple-touch-icon / brand JSON-LD before injecting clean synchronized set
  out = out.replace(
    /\s*<link\b[^>]*rel=["'](?:icon|shortcut icon|apple-touch-icon)["'][^>]*>/gi,
    ''
  );
  out = out.replace(
    /\s*<script\b[^>]*id=["']linkearn-ld-json["'][^>]*>[\s\S]*?<\/script>/gi,
    ''
  );

  const iconHref = effectiveFavicon || BUILTIN_BRAND_ICON_URL;
  const iconTags = [
    upsertLinkTag(out, 'icon', iconHref, `type="${escapeHtmlAttr(faviconMime)}"`),
    upsertLinkTag(out, 'icon', iconHref, `type="${escapeHtmlAttr(faviconMime)}" sizes="48x48"`),
    upsertLinkTag(out, 'shortcut icon', iconHref, `type="${escapeHtmlAttr(faviconMime)}"`),
    upsertLinkTag(out, 'apple-touch-icon', iconHref),
  ].join('\n    ');

  const jsonLdPayload = JSON.stringify(buildBrandStructuredData(settings, origin)).replace(
    /</g,
    '\\u003c'
  );
  const jsonLdTag = `<script id="linkearn-ld-json" type="application/ld+json">${jsonLdPayload}</script>`;

  if (/<\/head>/i.test(out)) {
    return out.replace(/<\/head>/i, `    ${iconTags}\n    ${jsonLdTag}\n  </head>`);
  }
  return out;
}
