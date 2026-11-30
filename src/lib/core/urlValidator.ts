export interface UrlValidationResult {
  valid: boolean;
  normalizedUrl?: string;
  hostname?: string;
  reason?: string;
}

const DEFAULT_BLOCKED_DOMAINS = [
  'bit.ly',
  'tinyurl.com',
  'malware-test.invalid',
  'phishing-login.example',
  'free-crypto-claim.xyz',
  'earn-instant-cash-scam.top',
];

const SUSPICIOUS_KEYWORDS = [
  'phishing',
  'malware',
  'ransomware',
  'credential-harvest',
  'steal-password',
];

function isPrivateOrLocalIp(hostname: string): boolean {
  const clean = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    clean === 'localhost' ||
    clean === '127.0.0.1' ||
    clean === '0.0.0.0' ||
    clean === '::1' ||
    clean.endsWith('.local') ||
    clean.endsWith('.internal') ||
    clean.endsWith('.localhost')
  ) {
    return true;
  }

  const ipv4Match = clean.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!ipv4Match) return false;

  const [, aStr, bStr] = ipv4Match;
  const a = Number(aStr);
  const b = Number(bStr);

  if (a === 10) return true;
  if (a === 127) return true;
  if (a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;

  return false;
}

export function validateDestinationUrl(
  rawUrl: string,
  extraBlockedDomains: string[] = []
): UrlValidationResult {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length < 10 || trimmed.length > 2048) {
    return { valid: false, reason: 'URL must be between 10 and 2048 characters.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: 'Invalid URL syntax. Include https:// or http://.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, reason: 'Only http:// and https:// URLs are allowed.' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, reason: 'URLs with embedded credentials are not permitted.' };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname || !hostname.includes('.')) {
    return { valid: false, reason: 'Destination must use a valid public domain name.' };
  }

  if (isPrivateOrLocalIp(hostname)) {
    return { valid: false, reason: 'Private, loopback, or local network addresses are blocked.' };
  }

  const allBlocked = [...DEFAULT_BLOCKED_DOMAINS, ...extraBlockedDomains].map((d) =>
    d.trim().toLowerCase()
  );

  for (const blocked of allBlocked) {
    if (!blocked) continue;
    if (hostname === blocked || hostname.endsWith(`.${blocked}`)) {
      return { valid: false, reason: `Domain "${hostname}" is on the LinkEarn blocklist.` };
    }
  }

  const lowerFull = parsed.href.toLowerCase();
  for (const keyword of SUSPICIOUS_KEYWORDS) {
    if (lowerFull.includes(keyword)) {
      return { valid: false, reason: 'URL flagged by automated anti-phishing and spam policy.' };
    }
  }

  return {
    valid: true,
    normalizedUrl: parsed.toString(),
    hostname,
  };
}
