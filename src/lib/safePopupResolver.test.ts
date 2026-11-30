import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createSafePopupRedirectResolverClass,
  guardIframeWebStorageCallback,
  mapGooglePopupError,
  wrapEventManager,
  wrapPopupConsumer,
  type PopupConsumerLike,
} from './safePopupResolver';

function createBuggyPopupConsumer(options?: {
  onTask?: () => Promise<unknown>;
}): {
  consumer: PopupConsumerLike;
  resolved: unknown[];
  rejected: unknown[];
  promise: Promise<unknown>;
} {
  const resolved: unknown[] = [];
  const rejected: unknown[] = [];
  let pendingResolve!: (val: unknown) => void;
  let pendingReject!: (err: unknown) => void;

  const promise = new Promise((res, rej) => {
    pendingResolve = res;
    pendingReject = rej;
  });

  const consumer: PopupConsumerLike = {
    pendingPromise: {
      resolve: (val: unknown) => {
        resolved.push(val);
        pendingResolve(val);
      },
      reject: (err: unknown) => {
        rejected.push(err);
        pendingReject(err);
      },
    },
    resolve(val: unknown) {
      if (!this.pendingPromise) {
        throw new Error('INTERNAL ASSERTION FAILED: Pending promise was never set');
      }
      this.pendingPromise.resolve(val);
      this.pendingPromise = null;
    },
    reject(err: unknown) {
      if (!this.pendingPromise) {
        throw new Error('INTERNAL ASSERTION FAILED: Pending promise was never set');
      }
      this.pendingPromise.reject(err);
      this.pendingPromise = null;
    },
    onError(err: unknown) {
      this.reject?.(err);
    },
    cancel() {
      this.reject?.(new Error('auth/cancelled-popup-request'));
    },
    async onAuthEvent() {
      if (!this.pendingPromise) return;
      try {
        const result = options?.onTask ? await options.onTask() : { ok: true };
        this.resolve?.(result);
      } catch (err) {
        this.reject?.(err);
      }
    },
  };

  return { consumer, resolved, rejected, promise };
}

describe('safePopupResolver', () => {
  it('swallows concurrent reject/cancel calls after pendingPromise has settled', async () => {
    const { consumer, rejected, promise } = createBuggyPopupConsumer();
    wrapPopupConsumer(consumer);

    consumer.reject?.(new Error('auth/popup-closed-by-user'));
    await assert.rejects(promise, /popup-closed-by-user/);

    // Subsequent calls must be no-ops rather than throwing "Pending promise was never set"
    consumer.reject?.(new Error('auth/web-storage-unsupported'));
    consumer.cancel?.();
    consumer.onError?.(new Error('auth/internal-error'));
    consumer.resolve?.({ user: 'late' });

    assert.equal(rejected.length, 1);
  });

  it('prevents unhandled assertion when pendingPromise clears mid-flight during async onAuthEvent', async () => {
    let releaseTask!: () => void;
    const taskGate = new Promise<void>((res) => {
      releaseTask = res;
    });

    const { consumer, rejected, promise } = createBuggyPopupConsumer({
      onTask: async () => {
        await taskGate;
        throw new Error('auth/network-request-failed');
      },
    });
    wrapPopupConsumer(consumer);

    // Start async onAuthEvent (which awaits taskGate)
    const eventPromise = consumer.onAuthEvent?.({ type: 'signInViaPopup' });

    // Before task completes, another callback rejects/cancels the popup
    consumer.cancel?.();
    await assert.rejects(promise, /cancelled-popup-request/);

    // Task completes & throws -> onAuthEvent calls this.reject(err) while pendingPromise is null.
    // Must not reject with INTERNAL ASSERTION FAILED: Pending promise was never set.
    releaseTask();
    await eventPromise;
    assert.equal(rejected.length, 1);
  });

  it('resolves cleanly when no race occurs and wraps consumers via event manager', async () => {
    const { consumer, resolved, promise } = createBuggyPopupConsumer({
      onTask: async () => ({ uid: 'u_123' }),
    });
    const registered: PopupConsumerLike[] = [];
    const manager = wrapEventManager({
      registerConsumer(c) {
        registered.push(c);
      },
    });
    manager.registerConsumer(consumer);

    assert.equal(registered.length, 1);
    await consumer.onAuthEvent?.({ type: 'signInViaPopup' });
    const out = await promise;
    assert.deepEqual(out, { uid: 'u_123' });
    assert.equal(resolved.length, 1);

    // Late duplicate reject after resolve is a safe no-op
    consumer.reject?.(new Error('late'));
    assert.equal(consumer.pendingPromise, null);
  });

  it('handles iframe webStorageSupport response without throwing internal-error', () => {
    const results: boolean[] = [];
    const fakeIframes = {
      appKey: {
        send: (
          _type: string,
          _data: Record<string, unknown>,
          cb: (res: Array<Record<string, unknown>>) => void
        ) => {
          cb([{ webStorageSupport: true }]);
        },
      },
      blockedKey: {
        send: (
          _type: string,
          _data: Record<string, unknown>,
          cb: (res: Array<Record<string, unknown>>) => void
        ) => {
          cb([{ webStorageSupport: false }]);
        },
      },
    };

    guardIframeWebStorageCallback(fakeIframes, { _key: () => 'appKey' }, (v) => results.push(v), {});
    guardIframeWebStorageCallback(
      fakeIframes,
      { _key: () => 'blockedKey' },
      (v) => results.push(v),
      {}
    );
    guardIframeWebStorageCallback(
      fakeIframes,
      { _key: () => 'missingKey' },
      (v) => results.push(v),
      {}
    );

    assert.deepEqual(results, [true, false, true]);
  });

  it('creates a class subclassing a base resolver whose _initialize wraps registered consumers', async () => {
    class MockBaseResolver {
      iframes = {
        auth1: {
          send: (
            _t: string,
            _d: Record<string, unknown>,
            cb: (r: Array<Record<string, unknown>>) => void
          ) => cb([{ webStorageSupport: true }]),
        },
      };
      async _initialize() {
        return {
          registerConsumer: () => {},
        };
      }
    }

    const SafeResolverClass = createSafePopupRedirectResolverClass(
      MockBaseResolver
    ) as unknown as new () => {
      _initialize: (auth: { _key: () => string }) => Promise<{
        registerConsumer: (c: PopupConsumerLike) => void;
      }>;
      _isIframeWebStorageSupported: (
        auth: { _key: () => string },
        cb: (supported: boolean) => void
      ) => void;
    };

    const instance = new SafeResolverClass();
    const manager = await instance._initialize({ _key: () => 'auth1' });
    const { consumer, promise } = createBuggyPopupConsumer();
    manager.registerConsumer(consumer);

    consumer.reject?.(new Error('first'));
    consumer.reject?.(new Error('second'));
    await assert.rejects(promise, /first/);

    let storageSupported: boolean | null = null;
    instance._isIframeWebStorageSupported({ _key: () => 'auth1' }, (v) => {
      storageSupported = v;
    });
    assert.equal(storageSupported, true);
  });

  it('maps Firebase popup errors into clear user-facing messages', () => {
    assert.match(
      mapGooglePopupError({ code: 'auth/popup-closed-by-user' }).message,
      /closed before completing/i
    );
    assert.match(
      mapGooglePopupError(
        new Error('INTERNAL ASSERTION FAILED: Pending promise was never set')
      ).message,
      /popup session/i
    );
    assert.match(
      mapGooglePopupError({ code: 'auth/web-storage-unsupported' }).message,
      /storage is blocked/i
    );
  });
});
