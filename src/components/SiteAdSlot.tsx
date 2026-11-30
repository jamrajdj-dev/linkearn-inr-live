import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, Megaphone } from 'lucide-react';
import type { RedirectAdvertisement, SiteAdPlacement } from '../types/linkearn';

function buildSandboxedAdHtml(rawHtml: string): string {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: transparent;
    font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 100%;
    overflow-x: hidden;
  }
  img, iframe { max-width: 100%; height: auto; }
</style>
</head>
<body>${rawHtml}</body>
</html>`;
}

export function AdUnitCard({
  ad,
  darkSurface = false,
  trackImpression = false,
}: {
  ad: RedirectAdvertisement;
  darkSurface?: boolean;
  trackImpression?: boolean;
}) {
  const impressionSentRef = useRef<string | null>(null);

  useEffect(() => {
    if (!trackImpression || !ad?.adId) return;
    if (impressionSentRef.current === ad.adId) return;
    impressionSentRef.current = ad.adId;
    try {
      void fetch(`/api/public/ads/${encodeURIComponent(ad.adId)}/impression`, {
        method: 'POST',
        keepalive: true,
      });
    } catch {
      // Ignore impression beacon errors
    }
  }, [ad?.adId, trackImpression]);

  const handleAdClick = () => {
    try {
      void fetch(`/api/public/ads/${encodeURIComponent(ad.adId)}/click`, {
        method: 'POST',
        credentials: 'include',
        keepalive: true,
      });
    } catch {
      // Ignore click beacon errors
    }
  };

  if (ad.adType === 'html_embed' && ad.customHtml) {
    return (
      <div
        data-testid={`site-ad-${ad.adId}`}
        className={`rounded-2xl border p-3.5 sm:p-4 space-y-2 ${
          darkSurface
            ? 'border-white/15 bg-white/10 text-white'
            : 'border-slate-200 dark:border-[#2a2342] bg-white dark:bg-[#1a1528] text-slate-900 dark:text-[#f5f7ff]'
        }`}
      >
        <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider opacity-70 px-1">
          <span className="inline-flex items-center gap-1.5">
            <Megaphone className="w-3 h-3" />
            <span>{ad.placementLabel || 'Sponsored'}</span>
          </span>
          {ad.badgeText && <span>{ad.badgeText}</span>}
        </div>
        <iframe
          title={ad.title}
          sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
          srcDoc={buildSandboxedAdHtml(ad.customHtml)}
          className="w-full min-h-[120px] rounded-xl border-0 bg-transparent"
          loading="lazy"
        />
      </div>
    );
  }

  if (ad.adType === 'image_banner' && ad.imageUrl) {
    const content = (
      <div
        data-testid={`site-ad-${ad.adId}`}
        className={`rounded-2xl border overflow-hidden transition-colors ${
          darkSurface
            ? 'border-white/15 bg-white/10 text-white'
            : 'border-slate-200 dark:border-[#2a2342] bg-white dark:bg-[#1a1528] text-slate-900 dark:text-[#f5f7ff]'
        }`}
      >
        <div className="px-4 py-2 border-b border-slate-100 dark:border-[#2a2342]/80 flex items-center justify-between gap-2 text-[11px] font-mono uppercase tracking-wider opacity-75">
          <span>{ad.placementLabel || 'Sponsored Banner'}</span>
          {ad.badgeText && <span>{ad.badgeText}</span>}
        </div>
        <div className="p-3 sm:p-4 space-y-3">
          <img
            src={ad.imageUrl}
            alt={ad.headline || ad.title}
            referrerPolicy="no-referrer"
            className="w-full max-h-56 object-cover rounded-xl border border-slate-200 dark:border-[#2a2342]"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-display text-sm sm:text-base font-bold truncate">{ad.headline}</p>
              {ad.bodyText && (
                <p
                  className={`text-xs truncate ${
                    darkSurface ? 'text-slate-200' : 'text-slate-600 dark:text-[#8b849b]'
                  }`}
                >
                  {ad.bodyText}
                </p>
              )}
            </div>
            {ad.targetUrl && (
              <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white text-xs font-semibold shrink-0">
                <span>{ad.ctaText || 'Learn More'}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </span>
            )}
          </div>
        </div>
      </div>
    );

    if (ad.targetUrl) {
      return (
        <a
          href={ad.targetUrl}
          target="_blank"
          rel="noopener noreferrer sponsored"
          onClick={handleAdClick}
          className="block hover:opacity-95 transition-opacity"
        >
          {content}
        </a>
      );
    }
    return content;
  }

  return (
    <div
      data-testid={`site-ad-${ad.adId}`}
      className={`rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
        darkSurface
          ? 'border-white/15 bg-white/10 text-white'
          : 'border-slate-200 dark:border-[#2a2342] bg-white dark:bg-[#1a1528] text-slate-900 dark:text-[#f5f7ff]'
      }`}
    >
      <div className="flex items-start gap-3.5 min-w-0">
        {ad.imageUrl && (
          <img
            src={ad.imageUrl}
            alt={ad.headline}
            referrerPolicy="no-referrer"
            className="w-16 h-16 rounded-lg object-cover border border-slate-200 dark:border-[#2a2342] shrink-0"
          />
        )}
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-wider opacity-75">
            <span>{ad.placementLabel || 'Sponsored'}</span>
            {ad.badgeText && (
              <>
                <span aria-hidden="true">·</span>
                <span>{ad.badgeText}</span>
              </>
            )}
          </div>
          <p className="font-display text-sm sm:text-base font-bold truncate">{ad.headline}</p>
          {ad.bodyText && (
            <p
              className={`text-xs line-clamp-2 ${
                darkSurface ? 'text-slate-200' : 'text-slate-600 dark:text-[#8b849b]'
              }`}
            >
              {ad.bodyText}
            </p>
          )}
        </div>
      </div>

      {ad.targetUrl && (
        <a
          href={ad.targetUrl}
          target="_blank"
          rel="noopener noreferrer sponsored"
          onClick={handleAdClick}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white text-xs font-semibold whitespace-nowrap shrink-0 hover:opacity-95"
        >
          <span>{ad.ctaText || 'Visit Partner'}</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      )}
    </div>
  );
}

export function SiteAdSlot({
  placement,
  darkSurface = false,
  maxAds = 2,
  className = '',
}: {
  placement: SiteAdPlacement;
  darkSurface?: boolean;
  maxAds?: number;
  className?: string;
}) {
  const [ads, setAds] = useState<RedirectAdvertisement[]>([]);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/public/ads?placement=${encodeURIComponent(placement)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data && Array.isArray(data.ads)) {
          setAds((data.ads as RedirectAdvertisement[]).slice(0, maxAds));
        }
      })
      .catch(() => {
        // Ignore transient network errors for optional ad slots
      });
    return () => {
      cancelled = true;
    };
  }, [placement, maxAds]);

  if (ads.length === 0) return null;

  return (
    <aside aria-label="Sponsored partner placements" className={`space-y-4 ${className}`}>
      {ads.map((ad) => (
        <AdUnitCard key={ad.adId} ad={ad} darkSurface={darkSurface} trackImpression />
      ))}
    </aside>
  );
}
