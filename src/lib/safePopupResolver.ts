import { browserPopupRedirectResolver, type PopupRedirectResolver } from 'firebase/auth';

export interface PopupConsumerLike {
  pendingPromise: { resolve: (value: unknown) => void; reject: (err: unknown) => void } | null;
  resolve?: (value: unknown) => void;
  reject?: (err: unknown) => void;
  onError?: (err: unknown) => void;
  cancel?: () => void;
  onAuthEvent?: (event: unknown) => Promise<void> | void;
}

export interface EventManagerLike {
  registerConsumer: (consumer: PopupConsumerLike) => void;
  unregisterConsumer?: (consumer: PopupConsumerLike) => void;
}

export interface IframeLike {
  send?: (
    type: string,
    data: Record<string, unknown>,
    cb: (result: Array<Record<string, unknown>> | undefined) => void,
    filter?: unknown
  ) => void;
}

export interface AuthKeyHolder {
  _key: () => string;
}

const CONSUMER_WRAPPED_SYMBOL = Symbol('SafePopupConsumerWrapped');
const MANAGER_WRAPPED_SYMBOL = Symbol('SafeEventManagerWrapped');
const WEB_STORAGE_SUPPORT_KEY = 'webStorageSupport';

function isPendingPromiseAssertion(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err ?? '');
  return message.includes('Pending promise was never set');
}

/**
 * Wraps a Firebase PopupOperation / RedirectAction consumer so concurrent
 * settlement callbacks (`reject`, `cancel`, `onError`, and `async onAuthEvent`
 * resuming after an awaited network task) become safe no-ops once
 * `pendingPromise` has already settled and been cleared to `null`.
 */
export function wrapPopupConsumer<T extends PopupConsumerLike>(consumer: T): T {
  if (!consumer || typeof consumer !== 'object') return consumer;
  const tagged = consumer as T & { [CONSUMER_WRAPPED_SYMBOL]?: boolean };
  if (tagged[CONSUMER_WRAPPED_SYMBOL]) return consumer;
  tagged[CONSUMER_WRAPPED_SYMBOL] = true;

  const originalResolve =
    typeof consumer.resolve === 'function' ? consumer.resolve : undefined;
  const originalReject =
    typeof consumer.reject === 'function' ? consumer.reject : undefined;
  const originalOnError =
    typeof consumer.onError === 'function' ? consumer.onError : undefined;
  const originalCancel =
    typeof consumer.cancel === 'function' ? consumer.cancel : undefined;
  const originalOnAuthEvent =
    typeof consumer.onAuthEvent === 'function' ? consumer.onAuthEvent : undefined;

  if (originalResolve) {
    consumer.resolve = function safeResolve(this: T, value: unknown) {
      if (!this.pendingPromise) return;
      try {
        return originalResolve.call(this, value);
      } catch (err) {
        if (!this.pendingPromise || isPendingPromiseAssertion(err)) return;
        throw err;
      }
    };
  }

  if (originalReject) {
    consumer.reject = function safeReject(this: T, err: unknown) {
      if (!this.pendingPromise) return;
      try {
        return originalReject.call(this, err);
      } catch (innerErr) {
        if (!this.pendingPromise || isPendingPromiseAssertion(innerErr)) return;
        throw innerErr;
      }
    };
  }

  if (originalOnError) {
    consumer.onError = function safeOnError(this: T, err: unknown) {
      if (!this.pendingPromise) return;
      try {
        return originalOnError.call(this, err);
      } catch (innerErr) {
        if (!this.pendingPromise || isPendingPromiseAssertion(innerErr)) return;
        throw innerErr;
      }
    };
  }

  if (originalCancel) {
    consumer.cancel = function safeCancel(this: T) {
      if (!this.pendingPromise) return;
      try {
        return originalCancel.call(this);
      } catch (err) {
        if (!this.pendingPromise || isPendingPromiseAssertion(err)) return;
        throw err;
      }
    };
  }

  if (originalOnAuthEvent) {
    consumer.onAuthEvent = async function safeOnAuthEvent(this: T, event: unknown) {
      if (!this.pendingPromise) return;
      try {
        await originalOnAuthEvent.call(this, event);
      } catch (err) {
        if (!this.pendingPromise || isPendingPromiseAssertion(err)) return;
        if (typeof this.reject === 'function') {
          this.reject(err);
        }
      }
    };
  }

  return consumer;
}

export function wrapEventManager<T extends EventManagerLike>(manager: T): T {
  if (!manager || typeof manager !== 'object') return manager;
  const tagged = manager as T & { [MANAGER_WRAPPED_SYMBOL]?: boolean };
  if (tagged[MANAGER_WRAPPED_SYMBOL]) return manager;
  tagged[MANAGER_WRAPPED_SYMBOL] = true;

  const originalRegister = manager.registerConsumer;
  if (typeof originalRegister === 'function') {
    manager.registerConsumer = function safeRegisterConsumer(
      this: T,
      consumer: PopupConsumerLike
    ) {
      wrapPopupConsumer(consumer);
      return originalRegister.call(this, consumer);
    };
  }
  return manager;
}

/**
 * Replaces Firebase Auth 13.4.0's buggy `_isIframeWebStorageSupported` callback
 * (which omitted `return` after calling `cb(!!isSupported)` and unconditionally
 * called `_fail(auth, 'internal-error')`).
 */
export function guardIframeWebStorageCallback(
  iframesMap: Record<string, IframeLike | undefined> | undefined,
  auth: AuthKeyHolder,
  cb: (isSupported: boolean) => void,
  filter?: unknown
): void {
  const key = typeof auth?._key === 'function' ? auth._key() : '';
  const iframe = key ? iframesMap?.[key] : undefined;
  if (!iframe || typeof iframe.send !== 'function') {
    cb(true);
    return;
  }

  const gapiFilter =
    filter ??
    (
      globalThis as {
        gapi?: { iframes?: { CROSS_ORIGIN_IFRAMES_FILTER?: unknown } };
      }
    ).gapi?.iframes?.CROSS_ORIGIN_IFRAMES_FILTER;

  let settled = false;
  try {
    iframe.send(
      WEB_STORAGE_SUPPORT_KEY,
      { type: WEB_STORAGE_SUPPORT_KEY },
      (result) => {
        if (settled) return;
        settled = true;
        const isSupported = result?.[0]?.[WEB_STORAGE_SUPPORT_KEY];
        if (isSupported !== undefined) {
          cb(Boolean(isSupported));
          return;
        }
        cb(true);
      },
      gapiFilter
    );
  } catch {
    if (!settled) {
      settled = true;
      cb(true);
    }
  }
}

interface BaseBrowserResolverInstance {
  iframes?: Record<string, IframeLike | undefined>;
  _initialize(auth: AuthKeyHolder): Promise<EventManagerLike>;
  _isIframeWebStorageSupported?(
    auth: AuthKeyHolder,
    cb: (isSupported: boolean) => void
  ): void;
}

type BaseResolverConstructor = new () => BaseBrowserResolverInstance;

export function createSafePopupRedirectResolverClass(
  BaseResolver: unknown
): PopupRedirectResolver {
  if (typeof BaseResolver === 'function') {
    const BaseClass = BaseResolver as BaseResolverConstructor;
    class SafePopupRedirectResolverImpl extends BaseClass {
      override async _initialize(auth: AuthKeyHolder): Promise<EventManagerLike> {
        const manager = await super._initialize(auth);
        return wrapEventManager(manager);
      }

      override _isIframeWebStorageSupported(
        auth: AuthKeyHolder,
        cb: (isSupported: boolean) => void
      ): void {
        guardIframeWebStorageCallback(this.iframes, auth, cb);
      }
    }
    return SafePopupRedirectResolverImpl as unknown as PopupRedirectResolver;
  }
  return BaseResolver as PopupRedirectResolver;
}

export const SafePopupRedirectResolver: PopupRedirectResolver =
  createSafePopupRedirectResolverClass(browserPopupRedirectResolver);

export function mapGooglePopupError(err: unknown): Error {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';
  const rawMessage = err instanceof Error ? err.message : String(err ?? '');

  if (code === 'auth/popup-closed-by-user') {
    return new Error('Google sign-in popup was closed before completing.');
  }
  if (code === 'auth/cancelled-popup-request') {
    return new Error('Previous Google sign-in request was cancelled. Please try again.');
  }
  if (code === 'auth/popup-blocked') {
    return new Error('Google sign-in popup was blocked by your browser. Please allow popups and try again.');
  }
  if (code === 'auth/unauthorized-domain') {
    const host =
      typeof window !== 'undefined' && window.location?.hostname
        ? ` (${window.location.hostname})`
        : '';
    return new Error(
      `This domain${host} is not authorized in Firebase Authentication settings. Add it in Firebase Console or enable No-Code Google OAuth in Admin Panel → API & Integrations.`
    );
  }
  if (code === 'auth/web-storage-unsupported') {
    return new Error(
      'Browser storage is blocked in this window. Enable third-party cookies/storage or use email and password.'
    );
  }
  if (
    isPendingPromiseAssertion(err) ||
    code === 'auth/internal-error' ||
    rawMessage.includes('INTERNAL ASSERTION FAILED')
  ) {
    return new Error('Google sign-in could not complete in this popup session. Please try again.');
  }
  if (err instanceof Error) {
    return err;
  }
  return new Error(rawMessage || 'Google sign-in failed. Please try again.');
}
