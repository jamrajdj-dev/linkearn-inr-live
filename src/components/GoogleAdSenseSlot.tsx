import React, { useEffect, useRef, useState } from 'react';
import {
  isValidAdSensePublisherId,
  isValidAdSenseSlotId,
  usePublicAdSenseConfig,
} from '../lib/adsenseManager';
import { isShortLinkAdRoute, isShortLinkAdSensePlacement } from '../lib/core/adRouteGuard';
import { useRouter } from '../lib/router';
import type { AdSensePlacementKey } from '../types/linkearn';

declare global {
  interface Window {
    adsbygoogle?: Array<Record<string, unknown>>;
  }
}

const CONSENT_ACK_KEY = 'le_adsense_consent_ack';

export function GoogleAdSenseSlot({
  placement,
  darkSurface = false,
  className = '',
}: {
  placement: AdSensePlacementKey;
  darkSurface?: boolean;
  className?: string;
}) {
  const { pathname } = useRouter();
  const routeAllowed = isShortLinkAdRoute(pathname) && isShortLinkAdSensePlacement(placement);
  const { config, loaded, scriptFailed } = usePublicAdSenseConfig(pathname);
  const unitRef = useRef<HTMLModElement | null>(null);
  const pushedKeyRef = useRef<string>('');
  const [unfilled, setUnfilled] = useState(false);
  const [consentDismissed, setConsentDismissed] = useState(() => {
    try {
      return window.sessionStorage.getItem(CONSENT_ACK_KEY) === '1';
    } catch {
      return false;
    }
  });

  const placementCfg = config.placements?.[placement];
  const isRenderable =
    routeAllowed &&
    loaded &&
    !scriptFailed &&
    config.enabled &&
    isValidAdSensePublisherId(config.publisherId) &&
    Boolean(placementCfg?.enabled) &&
    Boolean(placementCfg && isValidAdSenseSlotId(placementCfg.adUnitId)) &&
    (Boolean(placementCfg?.visibleDesktop) || Boolean(placementCfg?.visibleMobile));

  useEffect(() => {
    if (!isRenderable || !placementCfg) return;
    const renderKey = `${config.publisherId}:${placement}:${placementCfg.adUnitId}`;
    if (pushedKeyRef.current === renderKey) return;

    const el = unitRef.current;
    if (!el) return;

    pushedKeyRef.current = renderKey;
    try {
      window.adsbygoogle = window.adsbygoogle || [];
      window.adsbygoogle.push({});
    } catch {
      // AdSense script blocked or duplicate slot ignored gracefully
    }

    const observer = new MutationObserver(() => {
      if (el.getAttribute('data-ad-status') === 'unfilled') {
        setUnfilled(true);
      }
    });
    observer.observe(el, { attributes: true, attributeFilter: ['data-ad-status'] });

    const fallbackTimer = window.setTimeout(() => {
      const status = el.getAttribute('data-ad-status');
      const hasIframe = Boolean(el.querySelector('iframe'));
      if (status === 'unfilled' || (!hasIframe && status !== 'filled')) {
        setUnfilled(true);
      }
    }, 2500);

    return () => {
      observer.disconnect();
      window.clearTimeout(fallbackTimer);
    };
  }, [config.publisherId, isRenderable, placement, placementCfg]);

  if (!isRenderable || !placementCfg || unfilled) {
    return null;
  }

  let visibilityClass = '';
  if (placementCfg.visibleDesktop && !placementCfg.visibleMobile) {
    visibilityClass = 'hidden md:block';
  } else if (!placementCfg.visibleDesktop && placementCfg.visibleMobile) {
    visibilityClass = 'block md:hidden';
  }

  return (
    <aside
      aria-label="Advertisement"
      data-adsense-placement={placement}
      className={`${visibilityClass} ${className}`.trim()}
    >
      <div
        className={`rounded-2xl border px-3 sm:px-4 py-3 space-y-2 ${
          darkSurface
            ? 'border-white/10 bg-white/[0.03] text-slate-300'
            : 'border-slate-200/80 dark:border-[#2a2342] bg-white/70 dark:bg-[#1a1528]/70 text-slate-500 dark:text-[#8b849b]'
        }`}
      >
        <div className="flex items-center justify-between gap-2 text-[10px] font-mono uppercase tracking-wider opacity-75">
          <span>Advertisement</span>
          <span>Google AdSense</span>
        </div>

        <div className="w-full overflow-hidden flex justify-center min-h-[50px]">
          <ins
            ref={unitRef}
            className="adsbygoogle"
            style={{ display: 'block', width: '100%' }}
            data-ad-client={config.publisherId}
            data-ad-slot={placementCfg.adUnitId}
            data-ad-format={placementCfg.responsive ? 'auto' : placementCfg.adFormat}
            data-full-width-responsive={placementCfg.responsive ? 'true' : 'false'}
          />
        </div>

        {config.consentNoticeEnabled && config.consentMessage && !consentDismissed && (
          <div className="pt-1.5 border-t border-slate-200/60 dark:border-[#2a2342] flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="opacity-85">{config.consentMessage}</span>
            <button
              type="button"
              onClick={() => {
                setConsentDismissed(true);
                try {
                  window.sessionStorage.setItem(CONSENT_ACK_KEY, '1');
                } catch {
                  // Ignore storage restrictions
                }
              }}
              className="px-2 py-0.5 rounded border border-current/25 font-semibold hover:opacity-80"
            >
              OK
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
