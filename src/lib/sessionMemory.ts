let inMemoryUserSessionToken: string | null = null;
let inMemoryAdminSessionToken: string | null = null;
let fetchInterceptorInstalled = false;

export function setInMemoryUserToken(token: string | null): void {
  inMemoryUserSessionToken = token && token.trim() ? token.trim() : null;
}

export function getInMemoryUserToken(): string | null {
  return inMemoryUserSessionToken;
}

export function setInMemoryAdminToken(token: string | null): void {
  inMemoryAdminSessionToken = token && token.trim() ? token.trim() : null;
}

export function getInMemoryAdminToken(): string | null {
  return inMemoryAdminSessionToken;
}

export function clearInMemorySessionTokens(): void {
  inMemoryUserSessionToken = null;
  inMemoryAdminSessionToken = null;
}

function extractApiPath(input: RequestInfo | URL): string {
  if (typeof window === 'undefined') return '';
  const rawUrl =
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.pathname + input.search
        : input.url;

  if (rawUrl.startsWith('/')) {
    return rawUrl;
  }
  try {
    const parsed = new URL(rawUrl, window.location.origin);
    if (parsed.origin === window.location.origin) {
      return parsed.pathname + parsed.search;
    }
  } catch {
    return '';
  }
  return '';
}

export function buildInMemoryAuthHeaders(
  input: RequestInfo | URL,
  existingHeaders?: HeadersInit
): Headers {
  const headers = new Headers(
    existingHeaders || (input instanceof Request ? input.headers : undefined)
  );
  const path = extractApiPath(input);
  if (!path.startsWith('/api/') || headers.has('Authorization')) {
    return headers;
  }

  if (path.startsWith('/api/admin/')) {
    if (inMemoryAdminSessionToken) {
      headers.set('Authorization', `Bearer ${inMemoryAdminSessionToken}`);
    }
  } else if (
    path.startsWith('/api/user/') ||
    path.startsWith('/api/auth/') ||
    path.startsWith('/api/links') ||
    path.startsWith('/api/uploads') ||
    path.startsWith('/api/withdrawals') ||
    path.startsWith('/api/upi-accounts') ||
    path.startsWith('/api/bank-accounts') ||
    path.startsWith('/api/support') ||
    path.startsWith('/api/developer')
  ) {
    if (inMemoryUserSessionToken) {
      headers.set('Authorization', `Bearer ${inMemoryUserSessionToken}`);
    }
  }
  return headers;
}

export function getAdminAuthHeaders(): Record<string, string> {
  return inMemoryAdminSessionToken
    ? { Authorization: `Bearer ${inMemoryAdminSessionToken}` }
    : {};
}

export function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const headers = buildInMemoryAuthHeaders(input, init?.headers);
  return window.fetch(input, {
    credentials: init?.credentials ?? 'include',
    ...init,
    headers,
  });
}

export function installInMemoryAuthFetchInterceptor(): void {
  if (typeof window === 'undefined' || fetchInterceptorInstalled) return;
  fetchInterceptorInstalled = true;

  try {
    const ownDesc = Object.getOwnPropertyDescriptor(window, 'fetch');
    if (ownDesc && !ownDesc.configurable && !ownDesc.writable) {
      return;
    }
    const nativeFetch = window.fetch.bind(window);
    const wrappedFetch: typeof window.fetch = (
      input: RequestInfo | URL,
      init?: RequestInit
    ): Promise<Response> => {
      const path = extractApiPath(input);
      if (!path.startsWith('/api/')) {
        return nativeFetch(input, init);
      }
      const headers = buildInMemoryAuthHeaders(input, init?.headers);
      return nativeFetch(input, { ...init, headers });
    };

    Object.defineProperty(window, 'fetch', {
      value: wrappedFetch,
      configurable: true,
      writable: true,
    });
  } catch {
    // Some preview iframes expose window.fetch as getter-only/non-configurable;
    // explicit apiFetch() and getIdToken() handle Bearer auth without patching window.fetch.
  }
}
