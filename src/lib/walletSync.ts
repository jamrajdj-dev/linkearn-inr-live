const WALLET_SYNC_CHANNEL = 'linkearn_wallet_sync';
const WALLET_PULSE_KEY = 'linkearn_wallet_pulse';
const WALLET_DOM_EVENT = 'linkearn:wallet-updated';

/**
 * Broadcasts an ephemeral timestamp signal across browser tabs and within the active window
 * so publisher dashboards immediately re-fetch authoritative wallet balance and download stats
 * from the server VaultStore. Never stores financial balances in browser storage.
 */
export function notifyWalletUpdated(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(WALLET_DOM_EVENT));
  } catch {
    // Ignore CustomEvent failures in constrained environments
  }
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(WALLET_SYNC_CHANNEL);
      ch.postMessage({ type: 'wallet_updated', ts: Date.now() });
      ch.close();
    }
  } catch {
    // Ignore BroadcastChannel restriction
  }
  try {
    window.localStorage.setItem(WALLET_PULSE_KEY, String(Date.now()));
  } catch {
    // Ignore storage quota or privacy restrictions
  }
}

export function subscribeWalletUpdates(onUpdate: () => void, throttleMs = 1200): () => void {
  if (typeof window === 'undefined') return () => {};
  let lastRun = 0;
  const trigger = () => {
    const now = Date.now();
    if (now - lastRun < throttleMs) return;
    lastRun = now;
    onUpdate();
  };

  const handleDomEvent = () => trigger();
  const handleFocus = () => trigger();
  const handleVisibility = () => {
    if (document.visibilityState === 'visible') trigger();
  };
  const handleStorage = (e: StorageEvent) => {
    if (e.key === WALLET_PULSE_KEY) trigger();
  };

  window.addEventListener(WALLET_DOM_EVENT, handleDomEvent);
  window.addEventListener('focus', handleFocus);
  document.addEventListener('visibilitychange', handleVisibility);
  window.addEventListener('storage', handleStorage);

  let channel: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(WALLET_SYNC_CHANNEL);
      channel.onmessage = () => trigger();
    }
  } catch {
    channel = null;
  }

  return () => {
    window.removeEventListener(WALLET_DOM_EVENT, handleDomEvent);
    window.removeEventListener('focus', handleFocus);
    document.removeEventListener('visibilitychange', handleVisibility);
    window.removeEventListener('storage', handleStorage);
    if (channel) {
      try {
        channel.close();
      } catch {
        // Ignore close errors
      }
    }
  };
}
