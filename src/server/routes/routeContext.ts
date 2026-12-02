import type express from 'express';
import type { Auth, DecodedIdToken } from 'firebase-admin/auth';
import type { AdminPermission } from '../../lib/core/rbac.ts';
import type { VaultStore } from '../vaultStore.ts';
import type { AdminAccountView, RegisteredUserView } from '../../types/linkearn.ts';

export const USER_SESSION_COOKIE = 'linkearn_user_session';
export const ADMIN_SESSION_COOKIE = 'linkearn_admin_session';

export interface AuthRequest extends express.Request {
  authUser?: DecodedIdToken;
  registeredUser?: RegisteredUserView;
  vaultAdmin?: AdminAccountView;
  adminSessionId?: string;
}

export function parseCookies(header?: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!header) return result;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const val = decodeURIComponent(part.slice(eq + 1).trim());
    if (key) result[key] = val;
  }
  return result;
}

export function isSameOriginRequest(req: express.Request): boolean {
  const origin = req.headers.origin;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim();
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    return parsed.host === host;
  } catch {
    return false;
  }
}

export function getClientIp(req: express.Request): string {
  const cfIp = req.headers['cf-connecting-ip'];
  if (typeof cfIp === 'string' && cfIp.trim().length > 0) {
    return cfIp.split(',')[0].trim();
  }
  const trueClientIp = req.headers['true-client-ip'];
  if (typeof trueClientIp === 'string' && trueClientIp.trim().length > 0) {
    return trueClientIp.split(',')[0].trim();
  }
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress || '127.0.0.1';
}

function isHttpsRequest(req: express.Request): boolean {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return req.secure || req.protocol === 'https' || forwardedProto === 'https';
}

export function setSessionCookie(
  req: express.Request,
  res: express.Response,
  cookieName: string,
  token: string,
  maxAgeSeconds = 43200
): void {
  const isHttps = isHttpsRequest(req);
  const parts = [
    `${cookieName}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isHttps) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(
  req: express.Request,
  res: express.Response,
  cookieName: string
): void {
  const isHttps = isHttpsRequest(req);
  const parts = [`${cookieName}=`, 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (isHttps) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export interface RouteDeps {
  vault: VaultStore;
  adminAuth: Auth;
  requireUserSession: express.RequestHandler;
  requirePublisherOrAdmin: express.RequestHandler;
  requireAdminAccess: express.RequestHandler;
  requirePermission: (permission: AdminPermission) => express.RequestHandler;
  getActorIdentity: (req: AuthRequest) => { uid: string; email: string; isAdmin: boolean };
  verifyActiveCaptcha: (req: express.Request) => Promise<{ ok: boolean; error?: string }>;
  requireNotMaintenance: (req: AuthRequest, res: express.Response, allowAdminBypass?: boolean) => boolean;
}
