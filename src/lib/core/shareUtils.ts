export interface ShareLinkResult {
  ok: boolean;
  method: 'native' | 'clipboard' | 'cancelled' | 'error';
  shareCount?: number;
  url: string;
}

async function copyTextFallback(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall back to execCommand inside restricted iframes or headless contexts
    }
  }
  if (typeof document !== 'undefined') {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.top = '-9999px';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      if (copied) return true;
    } catch {
      // Fall through
    }
  }
  return false;
}

export async function shareShortLink(params: {
  shortCode: string;
  title?: string;
  getIdToken?: () => Promise<string | null>;
}): Promise<ShareLinkResult> {
  const url = `${window.location.origin}/go/${params.shortCode}`;
  let method: 'native' | 'clipboard' = 'clipboard';

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: params.title ? `${params.title} — LinkEarn` : `LinkEarn Short Link /go/${params.shortCode}`,
        text: `Open this verified LinkEarn link: ${url}`,
        url,
      });
      method = 'native';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { ok: false, method: 'cancelled', url };
      }
      // Fall back to clipboard if navigator.share is blocked or unsupported in iframe
      const copied = await copyTextFallback(url);
      if (!copied) {
        return { ok: false, method: 'error', url };
      }
      method = 'clipboard';
    }
  } else {
    const copied = await copyTextFallback(url);
    if (!copied) {
      return { ok: false, method: 'error', url };
    }
    method = 'clipboard';
  }

  let shareCount: number | undefined;
  try {
    const token = params.getIdToken ? await params.getIdToken() : null;
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`/api/links/${encodeURIComponent(params.shortCode)}/share`, {
      method: 'POST',
      headers,
      credentials: 'include',
    });
    if (res.ok) {
      const data = await res.json();
      if (typeof data.shareCount === 'number') {
        shareCount = data.shareCount;
      }
    }
  } catch {
    // Non-fatal if counter sync fails offline
  }

  return { ok: true, method, shareCount, url };
}

export function formatDurationSeconds(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0s';
  const rounded = Math.ceil(seconds);
  if (rounded < 60) return `${rounded}s`;
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}
