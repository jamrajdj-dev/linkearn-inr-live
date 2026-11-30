const ALPHABET = '23456789abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ';

export const RESERVED_SLUGS = new Set([
  'api',
  'admin',
  'dashboard',
  'login',
  'register',
  'forgot-password',
  'verify-email',
  'about',
  'how-it-works',
  'features',
  'pricing',
  'contact',
  'faq',
  'help',
  'terms',
  'privacy',
  'cookies',
  'publisher-policy',
  'advertiser-policy',
  'r',
  's',
  'go',
  'health',
  'static',
  'assets',
  'src',
]);

export function generateShortCode(length = 7): string {
  const bytes = new Uint8Array(length);
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let code = '';
  for (let i = 0; i < length; i++) {
    code += ALPHABET[bytes[i] % ALPHABET.length];
  }
  return RESERVED_SLUGS.has(code.toLowerCase()) ? generateShortCode(length) : code;
}

export function validateCustomAlias(alias: string): { valid: boolean; normalized?: string; reason?: string } {
  const trimmed = alias.trim();
  if (trimmed.length < 3 || trimmed.length > 32) {
    return { valid: false, reason: 'Custom alias must be between 3 and 32 characters.' };
  }
  if (!/^[a-zA-Z0-9_-]+$/.test(trimmed)) {
    return { valid: false, reason: 'Only letters, numbers, hyphens (-), and underscores (_) are allowed.' };
  }
  if (RESERVED_SLUGS.has(trimmed.toLowerCase())) {
    return { valid: false, reason: `"${trimmed}" is a reserved platform route.` };
  }
  return { valid: true, normalized: trimmed };
}
