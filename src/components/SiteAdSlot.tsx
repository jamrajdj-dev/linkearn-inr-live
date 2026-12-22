import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, Megaphone } from 'lucide-react';
import { parseAdEmbed, type ParsedAdScript } from '../lib/core/adEmbedParser';
import { isShortLinkAdRoute, isShortLinkSiteAdPlacement } from '../lib/core/adRouteGuard';
import { installDocumentTitleGuard } from '../lib/core/titleGuard';
import { useRouter } from '../lib/router';
import type { RedirectAdvertisement, SiteAdPlacement } from '../types/linkearn';

function isAdExecutionAllowed(): boolean {
  if (typeof window === 'undefined') return false;
  return isShortLinkAdRoute(window.location.pathname);
}

export function clearInjectedPartnerAdScripts(): void {
  if (typeof document === 'undefined') return;
  document
    .querySelectorAll<HTMLScriptElement>('script[data-linkearn-ad-script]')
    .forEach((el) => el.remove());
}

function safeCssEscape(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/[^a-zA-Z0-9_-]/g, '\\$&');
}

function createScriptElement(
  scriptDef: ParsedAdScript,
  markerKey: string,
  signature: string,
  onError?: () => void
): HTMLScriptElement {
  const el = document.createElement('script');
  el.setAttribute('data-linkearn-ad-script', markerKey);
  el.setAttribute('data-linkearn-ad-sig', signature);
  if (scriptDef.type) el.type = scriptDef.type;
  // External ad scripts default to async when defer is not explicitly set so blocked/slow networks never stall page rendering or clicks.
  if (scriptDef.async || (Boolean(scriptDef.src) && !scriptDef.defer)) {
    el.async = true;
  }
  if (scriptDef.defer) el.defer = true;
  if (scriptDef.fetchPriority) el.setAttribute('fetchpriority', scriptDef.fetchPriority);
  if (scriptDef.crossOrigin) el.crossOrigin = scriptDef.crossOrigin;
  if (scriptDef.referrerPolicy) el.referrerPolicy = scriptDef.referrerPolicy;
  for (const [k, v] of Object.entries(scriptDef.dataAttrs)) {
    try {
      el.setAttribute(k, v);
    } catch {
      // Ignore malformed attribute names from pasted snippets
    }
  }
  el.addEventListener('error', () => {
    el.setAttribute('data-linkearn-ad-failed', 'true');
    onError?.();
  });
  if (scriptDef.src) {
    el.src = scriptDef.src;
  } else if (scriptDef.inlineCode) {
    el.textContent = scriptDef.inlineCode;
  }
  return el;
}

export function isScriptOnlyHtmlAd(ad: RedirectAdvertisement): boolean {
  if (ad.adType !== 'html_embed' || !ad.customHtml) return false;
  const parsed = parseAdEmbed(ad.customHtml);
  return parsed.scripts.length > 0 && !parsed.hasVisibleMarkup;
}

function getPartnerHostname(rawUrl?: string): string {
  if (!rawUrl) return '';
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function useAdImpressionBeacon(adId: string | undefined, trackImpression: boolean) {
  const sentRef = useRef<string | null>(null);

  useEffect(() => {
    if (!trackImpression || !adId || !isAdExecutionAllowed()) return;
    if (sentRef.current === adId) return;
    sentRef.current = adId;
    try {
      void fetch(`/api/public/ads/${encodeURIComponent(adId)}/impression`, {
        method: 'POST',
        keepalive: true,
      });
    } catch {
      // Ignore impression beacon errors
    }
  }, [adId, trackImpression]);
}

function ScriptOnlyAdInjector({
  ad,
  trackImpression,
}: {
  ad: RedirectAdvertisement;
  trackImpression: boolean;
}) {
  useAdImpressionBeacon(ad.adId, trackImpression);

  const parsed = useMemo(() => parseAdEmbed(ad.customHtml || ''), [ad.customHtml]);

  useEffect(() => {
    if (typeof document === 'undefined' || !isAdExecutionAllowed()) return;
    installDocumentTitleGuard();
    const body = document.body;
    if (!body || parsed.scripts.length === 0) return;

    const sig = String(ad.customHtml || '');
    parsed.scripts.forEach((scriptDef, idx) => {
      const markerKey = `${ad.adId}:${idx}`;
      try {
        const existing = body.querySelector<HTMLScriptElement>(
          `script[data-linkearn-ad-script="${safeCssEscape(markerKey)}"]`
        );
        if (existing) {
          if (existing.getAttribute('data-linkearn-ad-sig') === sig) {
            return;
          }
          existing.remove();
        }
        const scriptEl = createScriptElement(scriptDef, markerKey, sig);
        body.appendChild(scriptEl);
      } catch {
        // Isolate malformed or blocked partner scripts so they never disrupt page clicks
      }
    });

    return () => {
      parsed.scripts.forEach((_scriptDef, idx) => {
        const markerKey = `${ad.adId}:${idx}`;
        try {
          body
            .querySelectorAll<HTMLScriptElement>(
              `script[data-linkearn-ad-script="${safeCssEscape(markerKey)}"]`
            )
            .forEach((el) => el.remove());
        } catch {
          // Ignore cleanup errors
        }
      });
    };
  }, [ad.adId, ad.customHtml, parsed]);

  return null;
}

function getVisibleBadge(placementLabel?: string, badgeText?: string): string {
  const cleanBadge = String(badgeText || '').trim();
  if (!cleanBadge) return '';
  const cleanLabel = String(placementLabel || 'Sponsored').trim().toLowerCase();
  if (cleanLabel.includes(cleanBadge.toLowerCase())) return '';
  return cleanBadge;
}

function hasRenderedEmbedContent(host: HTMLElement): boolean {
  const tree = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  let textNode: Node | null;
  while ((textNode = tree.nextNode())) {
    const parentTag = textNode.parentElement?.tagName.toLowerCase();
    if (parentTag !== 'script' && parentTag !== 'style' && (textNode.textContent || '').trim().length > 0) {
      return true;
    }
  }
  const elements = host.querySelectorAll('*');
  for (let i = 0; i < elements.length; i += 1) {
    const el = elements[i] as HTMLElement;
    const tag = el.tagName.toLowerCase();
    if (tag === 'script' || tag === 'style') continue;
    if (tag === 'img' || tag === 'iframe' || tag === 'svg' || tag === 'canvas' || tag === 'video') {
      return true;
    }
    const rect = el.getBoundingClientRect();
    if (rect.height >= 12 && rect.width >= 12) {
      return true;
    }
  }
  return false;
}

function VisibleHtmlEmbedCard({
  ad,
  darkSurface,
}: {
  ad: RedirectAdvertisement;
  darkSurface: boolean;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const parsed = useMemo(() => parseAdEmbed(ad.customHtml || ''), [ad.customHtml]);
  const [hasContent, setHasContent] = useState<boolean>(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || typeof document === 'undefined') return;
    host.replaceChildren();

    if (!isAdExecutionAllowed()) {
      setHasContent(false);
      return;
    }

    installDocumentTitleGuard();

    if (parsed.markupHtml) {
      const conflictId = parsed.containerIds.find((id) => {
        const existing = document.getElementById(id);
        return Boolean(existing && !host.contains(existing));
      });
      if (conflictId) {
        setHasContent(false);
        return;
      }

      try {
        const doc = new DOMParser().parseFromString(parsed.markupHtml, 'text/html');
        const frag = document.createDocumentFragment();
        while (doc.body.firstChild) {
          frag.appendChild(doc.body.firstChild);
        }
        host.appendChild(frag);
      } catch {
        setHasContent(false);
        return;
      }
    }

    const sig = String(ad.customHtml || '');
    const syncVisibility = () => {
      setHasContent(hasRenderedEmbedContent(host));
    };

    parsed.scripts.forEach((scriptDef, idx) => {
      const markerKey = `${ad.adId}:embed:${idx}`;
      try {
        const scriptEl = createScriptElement(scriptDef, markerKey, sig, syncVisibility);
        host.appendChild(scriptEl);
      } catch {
        // Isolate failing partner embed scripts
      }
    });

    syncVisibility();

    const mutObserver = new MutationObserver(syncVisibility);
    mutObserver.observe(host, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(syncVisibility)
        : null;
    resizeObserver?.observe(host);

    return () => {
      mutObserver.disconnect();
      resizeObserver?.disconnect();
      host.replaceChildren();
    };
  }, [ad.adId, ad.customHtml, parsed]);

  const badge = getVisibleBadge(ad.placementLabel, ad.badgeText);

  return (
    <div
      data-testid={`site-ad-${ad.adId}`}
      data-ad-populated={hasContent ? 'true' : 'false'}
      className={
        hasContent
          ? `pointer-events-auto rounded-2xl border p-3.5 sm:p-4 space-y-2.5 ${
              darkSurface
                ? 'border-white/15 bg-white/10 text-white'
                : 'border-slate-200 dark:border-[#2a2342] bg-white dark:bg-[#1a1528] text-slate-900 dark:text-[#f5f7ff]'
            }`
          : 'pointer-events-none w-full h-0 overflow-hidden !mt-0'
      }
    >
      {hasContent && (
        <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider opacity-70 px-1">
          <span className="inline-flex items-center gap-1.5">
            <Megaphone className="w-3 h-3" />
            <span>{ad.placementLabel || 'Sponsored'}</span>
          </span>
          {badge && <span>{badge}</span>}
        </div>
      )}
      <div
        ref={hostRef}
        data-testid={`ad-embed-host-${ad.adId}`}
        className={
          hasContent
            ? `w-full rounded-xl overflow-x-auto flex flex-col items-center justify-center ${
                darkSurface
                  ? 'bg-black/25 border border-white/10'
                  : 'bg-slate-50/70 dark:bg-[#120e1f]/70 border border-slate-100 dark:border-[#2a2342]/70'
              } p-2 sm:p-3`
            : 'pointer-events-none w-full flex flex-col items-center justify-center'
        }
      />
    </div>
  );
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
  useAdImpressionBeacon(ad?.adId, trackImpression);

  if (!isAdExecutionAllowed()) {
    return null;
  }

  if (isScriptOnlyHtmlAd(ad)) {
    return <ScriptOnlyAdInjector ad={ad} trackImpression={false} />;
  }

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
    return <VisibleHtmlEmbedCard ad={ad} darkSurface={darkSurface} />;
  }

  const badge = getVisibleBadge(ad.placementLabel, ad.badgeText);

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
          {badge && <span>{badge}</span>}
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

  const hostHint = getPartnerHostname(ad.targetUrl);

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
        {ad.imageUrl ? (
          <img
            src={ad.imageUrl}
            alt={ad.headline}
            referrerPolicy="no-referrer"
            className="w-16 h-16 rounded-lg object-cover border border-slate-200 dark:border-[#2a2342] shrink-0"
          />
        ) : (
          <div
            className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
              darkSurface
                ? 'bg-white/15 text-purple-200'
                : 'bg-gradient-to-br from-[#8a2be2]/15 to-[#3977ff]/15 text-[#7c3aed] dark:text-[#c084fc]'
            }`}
          >
            <Megaphone className="w-5 h-5" />
          </div>
        )}
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono uppercase tracking-wider opacity-75">
            <span>{ad.placementLabel || 'Sponsored'}</span>
            {badge && (
              <>
                <span aria-hidden="true">·</span>
                <span>{badge}</span>
              </>
            )}
            {hostHint && (
              <>
                <span aria-hidden="true">·</span>
                <span className="normal-case">{hostHint}</span>
              </>
            )}
          </div>
          <p className="font-display text-sm sm:text-base font-bold truncate">{ad.headline || ad.title}</p>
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
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white text-xs font-semibold whitespace-nowrap shrink-0 hover:opacity-95"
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
  maxAds = 20,
  className = '',
}: {
  placement: SiteAdPlacement;
  darkSurface?: boolean;
  maxAds?: number;
  className?: string;
}) {
  const { pathname } = useRouter();
  const routeAllowed = isShortLinkAdRoute(pathname) && isShortLinkSiteAdPlacement(placement);
  const [ads, setAds] = useState<RedirectAdvertisement[]>([]);

  useEffect(() => {
    if (!routeAllowed) {
      setAds([]);
      return;
    }
    let cancelled = false;
    fetch(`/api/public/ads?placement=${encodeURIComponent(placement)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data && Array.isArray(data.ads)) {
          setAds(data.ads as RedirectAdvertisement[]);
        }
      })
      .catch(() => {
        // Ignore transient network errors for optional ad slots
      });
    return () => {
      cancelled = true;
    };
  }, [placement, routeAllowed]);

  const scriptOnlyAds = useMemo(() => ads.filter((a) => isScriptOnlyHtmlAd(a)), [ads]);
  const visualAds = useMemo(
    () => ads.filter((a) => !isScriptOnlyHtmlAd(a)).slice(0, maxAds),
    [ads, maxAds]
  );

  if (!routeAllowed || ads.length === 0) return null;

  return (
    <>
      {scriptOnlyAds.map((ad) => (
        <ScriptOnlyAdInjector key={ad.adId} ad={ad} trackImpression />
      ))}
      {visualAds.length > 0 && (
        <aside aria-label="Sponsored partner placements" className={`space-y-4 ${className}`}>
          {visualAds.map((ad) => (
            <AdUnitCard key={ad.adId} ad={ad} darkSurface={darkSurface} trackImpression />
          ))}
        </aside>
      )}
    </>
  );
}
