import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { resolveVaultDir } from './storagePaths.ts';

let cachedSigningSecret: string | null = null;
let cachedSecretDir = '';

function getSigningSecret(): string {
  const envSecret = process.env.LINKEARN_SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }
  const vaultDir = resolveVaultDir();
  if (cachedSigningSecret && cachedSecretDir === vaultDir) {
    return cachedSigningSecret;
  }
  try {
    fs.mkdirSync(vaultDir, { recursive: true, mode: 0o700 });
    const secretFile = path.join(vaultDir, '.session.secret');
    if (fs.existsSync(secretFile)) {
      const existing = fs.readFileSync(secretFile, 'utf8').trim();
      if (existing.length >= 32) {
        cachedSigningSecret = existing;
        cachedSecretDir = vaultDir;
        return existing;
      }
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretFile, generated, { mode: 0o600 });
    cachedSigningSecret = generated;
    cachedSecretDir = vaultDir;
    return generated;
  } catch {
    if (!cachedSigningSecret) {
      cachedSigningSecret = crypto.randomBytes(32).toString('hex');
    }
    return cachedSigningSecret;
  }
}

export function signPayload(payload: Record<string, unknown>): string {
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(data)
    .digest('base64url');
  return `${data}.${sig}`;
}

export function verifySignedToken<T extends Record<string, unknown>>(token: string): T | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, providedSig] = parts;
  if (!data || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(data)
    .digest('base64url');

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    return parsed as T;
  } catch {
    return null;
  }
}

export function verifyWebhookHmac(
  rawBody: string,
  signatureHeader: string,
  secret: string
): boolean {
  if (!rawBody || !signatureHeader || !secret) return false;
  const normalizedSig = signatureHeader.replace(/^sha256=/i, '').trim().toLowerCase();
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');

  const a = Buffer.from(normalizedSig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function hashLinkPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyLinkPassword(password: string, storedHash: string): boolean {
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 32);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}
