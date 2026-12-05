import { useEffect, useState } from 'react';
import { isShortLinkAdRoute } from './core/adRouteGuard';
import type { PublicAdSenseConfig } from '../types/linkearn';

const EMPTY_ADSENSE_CONFIG: PublicAdSenseConfig = {
  enabled: false,
  publisherId: '',
  autoAdsEnabled: false,
  consentNoticeEnabled: false,
  consentMessage: '',
  placements: {},
};

let cachedConfig: PublicAdSenseConfig = EMPTY_ADSENSE_CONFIG;
let configLoaded = false;
let fetchPromise: Promise<PublicAdSenseConfig> | null = null;
let loadedPublisherScriptId = '';
let scriptLoadFailed = false;
let scriptLoadReady = false;
const listeners = new Set<(cfg: PublicAdSenseConfig) => void>();

function resolveCurrentPath(explicitPathname?: string): string {
  if (typeof explicitPathname === 'string' && explicitPathname.trim()) {
    return explicitPathname;
  }
  if (typeof window !== 'undefined') {
    return window.location.pathname || '/';
  }
  return '/';
}

function notifyListeners(cfg: PublicAdSenseConfig): void {
  for (const listener of listeners) {
    try {
      listener(cfg);
    } catch {
      // Ignore individual subscriber errors
    }
  }
}

export function isValidAdSensePublisherId(id: string): boolean {
  return /^ca-pub-\d{10,20}$/.test(String(id || '').trim());
}

export function isValidAdSenseSlotId(id: string): boolean {
  return /^\d{6,20}$/.test(String(id || '').trim());
}

export function removeAdSenseScript(): void {
  if (typeof document === 'undefined') return;
  const scripts = document.querySelectorAll<HTMLScriptElement>(
    '#linkearn-google-adsense, script[src*="adsbygoogle.js"]'
  );
  scripts.forEach((el) => el.remove());
  loadedPublisherScriptId = '';
  scriptLoadFailed = false;
  scriptLoadReady = false;
}

export function ensureAdSenseScriptLoaded(publisherId: string, pathname?: string): void {
  const activePath = resolveCurrentPath(pathname);
  if (!isShortLinkAdRoute(activePath)) {
    removeAdSenseScript();
    return;
  }
  if (typeof document === 'undefined' || !isValidAdSensePublisherId(publisherId)) {
    return;
  }

  const trimmed = publisherId.trim();
  const existing =
    document.getElementById('linkearn-google-adsense') ||
    document.querySelector<HTMLScriptElement>('script[src*="adsbygoogle.js"]');
  if (existing) {
    if (loadedPublisherScriptId === trimmed || existing.getAttribute('src')?.includes(trimmed)) {
      loadedPublisherScriptId = trimmed;
      scriptLoadReady = true;
      scriptLoadFailed = false;
      return;
    }
    existing.remove();
  }

  loadedPublisherScriptId = trimmed;
  scriptLoadFailed = false;
  scriptLoadReady = false;

  const script = document.createElement('script');
  script.id = 'linkearn-google-adsense';
  script.async = true;
  script.crossOrigin = 'anonymous';
  script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(trimmed)}`;
  script.onload = () => {
    scriptLoadReady = true;
    scriptLoadFailed = false;
    notifyListeners({ ...cachedConfig });
  };
  script.onerror = () => {
    scriptLoadFailed = true;
    scriptLoadReady = false;
    notifyListeners({ ...cachedConfig });
  };

  document.head.appendChild(script);
}

export async function refreshAdSenseConfig(pathname?: string): Promise<PublicAdSenseConfig> {
  const activePath = resolveCurrentPath(pathname);
  fetchPromise = fetch('/api/public/adsense', { credentials: 'include' })
    .then(async (res) => {
      if (!res.ok) return EMPTY_ADSENSE_CONFIG;
      const data = await res.json().catch(() => null);
      if (data?.adsense) {
        return data.adsense as PublicAdSenseConfig;
      }
      return EMPTY_ADSENSE_CONFIG;
    })
    .catch(() => EMPTY_ADSENSE_CONFIG)
    .then((cfg) => {
      cachedConfig = cfg;
      configLoaded = true;
      if (
        isShortLinkAdRoute(activePath) &&
        cfg.enabled &&
        isValidAdSensePublisherId(cfg.publisherId)
      ) {
        ensureAdSenseScriptLoaded(cfg.publisherId, activePath);
      } else {
        removeAdSenseScript();
      }
      notifyListeners(cachedConfig);
      return cachedConfig;
    });

  return fetchPromise;
}

export function usePublicAdSenseConfig(pathname?: string): {
  config: PublicAdSenseConfig;
  loaded: boolean;
  scriptFailed: boolean;
  scriptReady: boolean;
} {
  const activePath = resolveCurrentPath(pathname);
  const routeAllowed = isShortLinkAdRoute(activePath);
  const [config, setConfig] = useState<PublicAdSenseConfig>(cachedConfig);
  const [loaded, setLoaded] = useState<boolean>(configLoaded);

  useEffect(() => {
    if (!routeAllowed) {
      removeAdSenseScript();
      return;
    }

    const handler = (next: PublicAdSenseConfig) => {
      setConfig(next);
      setLoaded(true);
    };
    listeners.add(handler);

    if (!configLoaded && !fetchPromise) {
      void refreshAdSenseConfig(activePath);
    } else if (fetchPromise) {
      void fetchPromise.then((cfg) => {
        setConfig(cachedConfig);
        setLoaded(true);
        if (cfg.enabled && isValidAdSensePublisherId(cfg.publisherId)) {
          ensureAdSenseScriptLoaded(cfg.publisherId, activePath);
        } else {
          removeAdSenseScript();
        }
      });
    } else if (cachedConfig.enabled && isValidAdSensePublisherId(cachedConfig.publisherId)) {
      ensureAdSenseScriptLoaded(cachedConfig.publisherId, activePath);
    } else {
      removeAdSenseScript();
    }

    return () => {
      listeners.delete(handler);
    };
  }, [activePath, routeAllowed]);

  return {
    config: routeAllowed ? config : EMPTY_ADSENSE_CONFIG,
    loaded: routeAllowed ? loaded : false,
    scriptFailed: routeAllowed ? scriptLoadFailed : false,
    scriptReady: routeAllowed ? scriptLoadReady : false,
  };
}
