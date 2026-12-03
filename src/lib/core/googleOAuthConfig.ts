export interface RedirectUriValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
}

export type EffectiveRedirectUriSource = 'admin_custom' | 'env_default' | 'auto_origin';

export interface EffectiveRedirectUriResolution {
  redirectUri: string;
  source: EffectiveRedirectUriSource;
}

const MAX_REDIRECT_URI_LENGTH = 500;
const CONTROL_CHAR_REGEX = /[\u0000-\u001F\u007F]/;

export function buildDefaultGoogleRedirectUri(origin: string): string {
  const cleanOrigin = String(origin || '').trim().replace(/\/+$/, '');
  return cleanOrigin ? `${cleanOrigin}/api/auth/google/callback` : '/api/auth/google/callback';
}

export function validateGoogleOAuthRedirectUri(raw?: string | null): RedirectUriValidationResult {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) {
    return { valid: true, normalized: '' };
  }

  if (trimmed.length > MAX_REDIRECT_URI_LENGTH) {
    return {
      valid: false,
      normalized: '',
      error: `Authorized Redirect URI must be ${MAX_REDIRECT_URI_LENGTH} characters or fewer.`,
    };
  }

  if (/\s/.test(trimmed) || CONTROL_CHAR_REGEX.test(trimmed)) {
    return {
      valid: false,
      normalized: '',
      error: 'Authorized Redirect URI cannot contain spaces or control characters.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      normalized: '',
      error:
        'Enter a valid HTTP or HTTPS callback URL (for example, https://linkearn-inr-live.onrender.com/api/auth/google/callback).',
    };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      valid: false,
      normalized: '',
      error: 'Authorized Redirect URI must start with https:// or http://.',
    };
  }

  if (!parsed.hostname) {
    return {
      valid: false,
      normalized: '',
      error: 'Authorized Redirect URI must include a valid host name.',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      valid: false,
      normalized: '',
      error: 'Authorized Redirect URI cannot include embedded username or password credentials.',
    };
  }

  if (parsed.hash) {
    return {
      valid: false,
      normalized: '',
      error: 'Authorized Redirect URI must not include a # fragment.',
    };
  }

  const host = parsed.hostname.toLowerCase();
  const isIpv4 = /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
  const isBracketedIpv6 = host.startsWith('[') && host.endsWith(']');
  if (host !== 'localhost' && !isIpv4 && !isBracketedIpv6 && !host.includes('.')) {
    return {
      valid: false,
      normalized: '',
      error: 'Authorized Redirect URI must use a valid domain name or localhost.',
    };
  }

  return {
    valid: true,
    normalized: trimmed,
  };
}

export function resolveEffectiveGoogleRedirectUri(options: {
  customRedirectUri?: string | null;
  envRedirectUri?: string | null;
  requestOrigin: string;
}): EffectiveRedirectUriResolution {
  const customCheck = validateGoogleOAuthRedirectUri(options.customRedirectUri);
  if (customCheck.valid && customCheck.normalized) {
    return {
      redirectUri: customCheck.normalized,
      source: 'admin_custom',
    };
  }

  const envCheck = validateGoogleOAuthRedirectUri(options.envRedirectUri);
  if (envCheck.valid && envCheck.normalized) {
    return {
      redirectUri: envCheck.normalized,
      source: 'env_default',
    };
  }

  return {
    redirectUri: buildDefaultGoogleRedirectUri(options.requestOrigin),
    source: 'auto_origin',
  };
}
