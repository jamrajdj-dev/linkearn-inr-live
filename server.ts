import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import express from 'express';
import multer from 'multer';
import path from 'node:path';
import QRCode from 'qrcode';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };
import { validateDestinationUrl } from './src/lib/core/urlValidator.ts';
import {
  resolveEffectiveGoogleRedirectUri,
  validateGoogleOAuthRedirectUri,
} from './src/lib/core/googleOAuthConfig.ts';
import {
  inferFaviconMimeType,
  resolveEffectiveFaviconUrl,
  sanitizeBrandSvg,
} from './src/lib/core/brandLogoValidator.ts';
import { applyBrandHeadToHtml } from './src/lib/core/brandSeoHtml.ts';
import { generateShortCode, validateCustomAlias } from './src/lib/core/shortCode.ts';
import {
  cleanOriginalFilename,
  formatContentDispositionAttachment,
  getExtension,
  hasExecutableMagicBytes,
  validateUploadedFile,
  verifyMagicSignature,
} from './src/lib/core/fileValidator.ts';
import {
  INTEGRATION_PROVIDER_CATALOG,
  validateIntegrationPayload,
} from './src/lib/core/integrationCatalog.ts';
import { getNextEnabledStepNumber } from './src/lib/core/redirectConfig.ts';
import {
  detectProxyTraffic,
  isMaintenanceBlockedForActor,
} from './src/lib/core/trafficRules.ts';
import {
  extractCaptchaToken,
  verifyCaptchaToken,
} from './src/lib/core/captchaVerifier.ts';
import { hasAdminPermission, type AdminPermission } from './src/lib/core/rbac.ts';
import {
  hashLinkPassword,
  signPayload,
  verifyLinkPassword,
  verifySignedToken,
} from './src/server/cryptoUtils.ts';
import {
  buildOtpAuthUri,
  generateTotpSecret,
  hashAdminPassword,
  verifyTotpCode,
} from './src/server/cryptoVault.ts';
import { RedirectEngine } from './src/server/redirectEngine.ts';
import { isValidBrandLogoUrl, VaultStore } from './src/server/vaultStore.ts';
import {
  LocalPrivateVaultStorage,
  deleteFileFromStorage,
  storeFileUsingActiveAdapter,
  streamFileFromStorage,
  testCloudStorageConnection,
} from './src/server/storageAdapters.ts';
import { testAndOptionallySendEmail } from './src/server/emailAdapters.ts';
import {
  ADMIN_SESSION_COOKIE,
  clearSessionCookie,
  getClientIp,
  isSameOriginRequest,
  parseCookies,
  setSessionCookie,
  USER_SESSION_COOKIE,
  type AuthRequest,
  type RouteDeps,
} from './src/server/routes/routeContext.ts';
import { registerUserAuthRoutes } from './src/server/routes/userAuthRoutes.ts';
import { registerWalletWithdrawalRoutes } from './src/server/routes/walletWithdrawalRoutes.ts';
import { registerAdminManagementRoutes } from './src/server/routes/adminManagementRoutes.ts';
import {
  applyAdSenseScriptToHtml,
  DEFAULT_ADSENSE_PUBLISHER_ID,
} from './src/lib/core/adsenseHtml.ts';
import {
  DEFAULT_SITE_DOMAIN,
  isShortLinkAdRoute,
  isShortLinkSiteAdPlacement,
  normalizeSiteDomain,
} from './src/lib/core/adRouteGuard.ts';
import type { UploadedFileRecord } from './src/types/linkearn.ts';

if (!getApps().length && firebaseConfig.projectId) {
  initializeApp({ projectId: firebaseConfig.projectId });
}

const adminAuth = getAuth();
const redirectEngine = new RedirectEngine();
const vault = new VaultStore();
vault.seedDefaultAdSenseIfUnset(DEFAULT_ADSENSE_PUBLISHER_ID);
vault.seedDefaultPartnerAdsIfUnset();
vault.seedGoogleAuthIfUnconfigured(
  process.env.GOOGLE_OAUTH_CLIENT_ID,
  process.env.GOOGLE_OAUTH_CLIENT_SECRET,
  process.env.GOOGLE_OAUTH_REDIRECT_URI
);
vault.seedBrandLogoIfDefault(process.env.WEBSITE_LOGO_URL || process.env.BRAND_LOGO_URL);
vault.seedBrandFaviconIfDefault(process.env.WEBSITE_FAVICON_URL || process.env.BRAND_FAVICON_URL);
const localStorageVault = new LocalPrivateVaultStorage();
const adNetworkSecrets = new Map<string, string>();
const usedDownloadTokens = new Set<string>();
const usedUnlockSessionIds = new Set<string>();
const pendingTwoFactorSecrets = new Map<string, string>();
const REDIRECT_FLOW_COOKIE = 'le_rflow';

const envAdminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const envAdminPassword = process.env.ADMIN_PASSWORD?.trim();
const rawEnvAdminUsername = process.env.ADMIN_USERNAME?.trim().toLowerCase();
const derivedEnvAdminUsername =
  rawEnvAdminUsername ||
  (envAdminEmail ? envAdminEmail.split('@')[0].replace(/[^a-z0-9_.-]/g, '') : '');
const envAdminUsername = /^[a-z0-9_.-]{3,32}$/.test(derivedEnvAdminUsername)
  ? derivedEnvAdminUsername
  : envAdminEmail
    ? 'superadmin'
    : '';
if (envAdminUsername && envAdminEmail && envAdminPassword && envAdminPassword.length >= 8) {
  vault.ensurePreconfiguredAdmin({
    name: process.env.ADMIN_NAME?.trim() || 'Platform Owner',
    username: envAdminUsername,
    email: envAdminEmail,
    passwordHash: hashAdminPassword(envAdminPassword),
    forceUpdate: true,
  });
}

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 100 * 1024 * 1024, // Enforced dynamically against admin storageSettings below
    files: 1,
  },
});

const publicDemoLinks = new Map<
  string,
  {
    shortCode: string;
    ownerId: string;
    destinationUrl: string;
    title: string;
    status: string;
  }
>([
  [
    'demo-guide',
    {
      shortCode: 'demo-guide',
      ownerId: 'platform-sample',
      destinationUrl: 'https://developer.mozilla.org/en-US/docs/Web/HTTP',
      title: 'LinkEarn Sample Interstitial — HTTP Routing Guide',
      status: 'active',
    },
  ],
]);

async function requireUserSession(
  req: AuthRequest,
  res: express.Response,
  next: express.NextFunction
) {
  const cookies = parseCookies(req.headers.cookie);
  const userToken = cookies[USER_SESSION_COOKIE];
  if (userToken) {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !isSameOriginRequest(req)) {
      res.status(403).json({ error: 'Cross-origin mutation blocked.' });
      return;
    }
    const verified = vault.verifyUserSessionToken(userToken);
    if (verified) {
      req.registeredUser = verified.user;
      next();
      return;
    }
  }

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !isSameOriginRequest(req)) {
      res.status(403).json({ error: 'Cross-origin mutation blocked.' });
      return;
    }
    const verifiedBearerUser = vault.verifyUserSessionToken(token);
    if (verifiedBearerUser) {
      req.registeredUser = verifiedBearerUser.user;
      next();
      return;
    }
    try {
      const decoded = await adminAuth.verifyIdToken(token);
      req.authUser = decoded;
      const synced = vault.syncFirebaseUser({
        firebaseUid: decoded.uid,
        email: decoded.email || '',
        fullName: decoded.name || decoded.email?.split('@')[0] || 'Publisher',
        avatarUrl: decoded.picture,
        emailVerified: Boolean(decoded.email_verified),
        ip: getClientIp(req),
        userAgent: String(req.headers['user-agent'] || ''),
      });
      if (!synced.ok || !synced.user) {
        res.status(synced.statusCode).json({ error: synced.error || 'Account unavailable.' });
        return;
      }
      req.registeredUser = synced.user;
      next();
      return;
    } catch {
      // Fall through to 401
    }
  }

  res.status(401).json({ error: 'Unauthorized: Please sign in to your publisher account.' });
}

async function requireAuth(
  req: AuthRequest,
  res: express.Response,
  next: express.NextFunction
) {
  const cookies = parseCookies(req.headers.cookie);
  const userToken = cookies[USER_SESSION_COOKIE];
  if (userToken) {
    const verified = vault.verifyUserSessionToken(userToken);
    if (verified) {
      req.registeredUser = verified.user;
      next();
      return;
    }
  }

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    const verifiedBearerUser = vault.verifyUserSessionToken(token);
    if (verifiedBearerUser) {
      req.registeredUser = verifiedBearerUser.user;
      next();
      return;
    }
    try {
      const decoded = await adminAuth.verifyIdToken(token);
      req.authUser = decoded;
      next();
      return;
    } catch {
      res.status(401).json({ error: 'Unauthorized: Invalid or expired token.' });
      return;
    }
  }

  res.status(401).json({ error: 'Unauthorized: Authentication required.' });
}

async function requireAdminAccess(
  req: AuthRequest,
  res: express.Response,
  next: express.NextFunction
) {
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[ADMIN_SESSION_COOKIE];
  if (cookieToken) {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !isSameOriginRequest(req)) {
      res.status(403).json({ error: 'Cross-origin mutation blocked.' });
      return;
    }
    const verified = vault.verifyAdminSessionToken(cookieToken);
    if (verified) {
      req.vaultAdmin = verified.admin;
      req.adminSessionId = verified.session.sessionId;
      next();
      return;
    }
  }

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !isSameOriginRequest(req)) {
      res.status(403).json({ error: 'Cross-origin mutation blocked.' });
      return;
    }
    const bearerToken = authHeader.slice('Bearer '.length).trim();
    const verified = vault.verifyAdminSessionToken(bearerToken);
    if (verified) {
      req.vaultAdmin = verified.admin;
      req.adminSessionId = verified.session.sessionId;
      next();
      return;
    }
  }

  res.status(401).json({ error: 'Admin authentication required at /login.' });
}

function requirePermission(permission: AdminPermission) {
  return (req: AuthRequest, res: express.Response, next: express.NextFunction) => {
    const role = req.vaultAdmin?.role;
    if (!hasAdminPermission(role, permission)) {
      res.status(403).json({
        error: `Forbidden: Role "${role || 'unknown'}" does not have "${permission}" permission.`,
      });
      return;
    }
    next();
  };
}

async function requirePublisherOrAdmin(
  req: AuthRequest,
  res: express.Response,
  next: express.NextFunction
) {
  const cookies = parseCookies(req.headers.cookie);

  const userToken = cookies[USER_SESSION_COOKIE];
  if (userToken) {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !isSameOriginRequest(req)) {
      res.status(403).json({ error: 'Cross-origin mutation blocked.' });
      return;
    }
    const verifiedUser = vault.verifyUserSessionToken(userToken);
    if (verifiedUser) {
      req.registeredUser = verifiedUser.user;
      next();
      return;
    }
  }

  const adminToken = cookies[ADMIN_SESSION_COOKIE];
  if (adminToken) {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !isSameOriginRequest(req)) {
      res.status(403).json({ error: 'Cross-origin mutation blocked.' });
      return;
    }
    const verified = vault.verifyAdminSessionToken(adminToken);
    if (verified) {
      req.vaultAdmin = verified.admin;
      req.adminSessionId = verified.session.sessionId;
      next();
      return;
    }
  }

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !isSameOriginRequest(req)) {
      res.status(403).json({ error: 'Cross-origin mutation blocked.' });
      return;
    }
    const token = authHeader.slice('Bearer '.length).trim();
    const verifiedBearerUser = vault.verifyUserSessionToken(token);
    if (verifiedBearerUser) {
      req.registeredUser = verifiedBearerUser.user;
      next();
      return;
    }
    const verifiedBearerAdmin = vault.verifyAdminSessionToken(token);
    if (verifiedBearerAdmin) {
      req.vaultAdmin = verifiedBearerAdmin.admin;
      req.adminSessionId = verifiedBearerAdmin.session.sessionId;
      next();
      return;
    }
    try {
      const decoded = await adminAuth.verifyIdToken(token);
      req.authUser = decoded;
      const synced = vault.syncFirebaseUser({
        firebaseUid: decoded.uid,
        email: decoded.email || '',
        fullName: decoded.name || decoded.email?.split('@')[0] || 'Publisher',
        avatarUrl: decoded.picture,
        emailVerified: Boolean(decoded.email_verified),
        ip: getClientIp(req),
        userAgent: String(req.headers['user-agent'] || ''),
      });
      if (synced.ok && synced.user) {
        req.registeredUser = synced.user;
        next();
        return;
      }
      res.status(synced.statusCode).json({ error: synced.error || 'Account unavailable.' });
      return;
    } catch {
      // Fall through to 401
    }
  }

  res.status(401).json({ error: 'Authentication required.' });
}

function getActorIdentity(req: AuthRequest): { uid: string; email: string; isAdmin: boolean } {
  if (req.vaultAdmin) {
    return { uid: req.vaultAdmin.id, email: req.vaultAdmin.email, isAdmin: true };
  }
  if (req.registeredUser) {
    return { uid: req.registeredUser.id, email: req.registeredUser.email, isAdmin: false };
  }
  if (req.authUser) {
    return {
      uid: req.authUser.uid,
      email: req.authUser.email || 'publisher@linkearn.in',
      isAdmin: false,
    };
  }
  return { uid: 'anonymous', email: '', isAdmin: false };
}

async function verifyActiveCaptcha(req: express.Request): Promise<{ ok: boolean; error?: string }> {
  const active = vault.getActiveCaptchaFull();
  if (!active) return { ok: true };
  const token = extractCaptchaToken(
    (req.body || {}) as Record<string, unknown>,
    req.headers as Record<string, string | string[] | undefined>
  );
  return verifyCaptchaToken({
    providerId: active.providerId,
    secretKey: active.secretKey,
    token,
    remoteIp: getClientIp(req),
  });
}

function requireNotMaintenance(
  req: AuthRequest,
  res: express.Response,
  allowAdminBypass = true
): boolean {
  const maintenanceMode = vault.getWebsiteSettings().maintenanceMode;
  const isAdmin = allowAdminBypass && Boolean(req.vaultAdmin);
  if (isMaintenanceBlockedForActor({ maintenanceMode, isAdmin })) {
    res.status(503).json({
      error:
        'Platform is currently under scheduled maintenance. New signups, link changes, and payouts are temporarily paused while existing short links remain operational.',
    });
    return false;
  }
  return true;
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT || 3000);

  app.set('trust proxy', true);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    })
  );

  // ==========================================
  // Public Health, Stats, SEO & Redirects
  // ==========================================
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'linkearn-api',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/public/stats', (_req, res) => {
    const files = vault.listUploadedFiles();
    const downloads = vault.listDownloadEvents();
    const website = vault.getWebsiteSettings();
    res.json({
      uploadedFilesCount: files.filter((f) => f.status === 'active').length,
      verifiedDownloadsCount: downloads.filter((d) => d.status === 'valid').length,
      activeRedirectSeconds: website.defaultRedirectSeconds,
      downloadCountdownSeconds: website.downloadCountdownSeconds,
      currency: 'INR',
      minWithdrawalPaise: website.minWithdrawalPaise,
    });
  });

  app.get('/api/public/settings', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const website = vault.getWebsiteSettings();
    const storage = vault.getStorageSettings();
    const adSettings = vault.getAdSettings();
    const activeAdProviders = vault
      .listIntegrations()
      .filter((i) => i.category === 'ad_providers' && i.enabled)
      .map((i) => ({
        providerId: i.providerId,
        name: i.name,
        environment: i.environment,
        publisherId: i.publicConfig.publisherId || '',
      }));
    res.json({
      website,
      storage: {
        maxFileSizeMb: storage.maxFileSizeMb,
        defaultUserQuotaMb: storage.defaultUserQuotaMb,
        downloadCountdownSeconds: storage.downloadCountdownSeconds,
        allowedExtraExtensions: storage.allowedExtraExtensions,
      },
      ads: {
        globalCpmPaise: adSettings.globalCpmPaise,
        countryRatesPaise: adSettings.countryRatesPaise,
        adFrequencyPerVisit: adSettings.adFrequencyPerVisit,
        showDesktopAds: adSettings.showDesktopAds,
        showMobileAds: adSettings.showMobileAds,
        showBannerAds: adSettings.showBannerAds,
        showNativeAds: adSettings.showNativeAds,
        showInterstitialAds: adSettings.showInterstitialAds,
        showApprovedRewardedAds: adSettings.showApprovedRewardedAds,
      },
      activeAdProviders,
      activeCaptcha: vault.getActiveCaptchaPublicConfig(),
      googleAuth: vault.getPublicGoogleAuthConfig(),
    });
  });

  app.post('/api/public/contact', async (req, res) => {
    const captchaCheck = await verifyActiveCaptcha(req);
    if (!captchaCheck.ok) {
      res.status(400).json({ error: captchaCheck.error || 'Security CAPTCHA verification failed.' });
      return;
    }

    const { name, email, subject, message } = req.body || {};
    const ip = getClientIp(req);
    const created = vault.createContactMessage({
      name: String(name || ''),
      email: String(email || ''),
      subject: String(subject || ''),
      message: String(message || ''),
      ip,
    });

    if (!created.ok || !created.contactMessage) {
      res.status(400).json({ error: created.error || 'Invalid contact submission.' });
      return;
    }

    const savedContact = created.contactMessage;
    let adminNotified = false;
    const activeEmail = vault
      .listIntegrations()
      .find((i) => i.category === 'email' && i.enabled);
    const websiteSettings = vault.getWebsiteSettings();
    const supportRecipient = websiteSettings.supportEmail?.trim();
    if (activeEmail && supportRecipient && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supportRecipient)) {
      const dec = vault.getIntegrationDecrypted(activeEmail.id);
      if (dec) {
        const emailSettings = vault.getEmailSettings();
        const siteName = websiteSettings.siteName || 'LinkEarn';
        const mailRes = await testAndOptionallySendEmail({
          providerId: dec.config.providerId,
          publicConfig: dec.config.publicConfig,
          secrets: dec.secrets,
          testRecipient: supportRecipient,
          fromName: emailSettings.fromName || siteName,
          fromEmailOverride: emailSettings.fromEmail,
          subject: `[${siteName} Contact] ${savedContact.subject}`,
          textBody: `New contact message received:\n\nFrom: ${savedContact.name} <${savedContact.email}>\nSubject: ${savedContact.subject}\nMessage ID: ${savedContact.messageId}\n\n${savedContact.message}`,
        });
        adminNotified = mailRes.ok;
      }
    }

    res.status(201).json({
      ok: true,
      messageId: savedContact.messageId,
      adminNotified,
      message: 'Your inquiry has been received and saved for our support team.',
    });
  });

  app.get('/api/public/ads', (req, res) => {
    const rawPlacement = String(req.query.placement || '').trim();
    if (!isShortLinkSiteAdPlacement(rawPlacement)) {
      res.json({ ok: true, ads: [] });
      return;
    }
    const ads = vault.listPublicAdsForPlacement(rawPlacement);
    res.json({ ok: true, ads });
  });

  app.post('/api/public/ads/:adId/impression', (req, res) => {
    const adId = String(req.params.adId || '').trim();
    vault.recordAdImpression(adId);
    res.json({ ok: true });
  });

  app.post('/api/public/ads/:adId/click', (req, res) => {
    const adId = String(req.params.adId || '').trim();
    const clickRes = vault.recordAdClick(adId);
    if (!clickRes.ok) {
      res.status(404).json({ error: 'Advertisement not found.' });
      return;
    }
    res.json({ ok: true, targetUrl: clickRes.targetUrl });
  });

  const BRAND_ASSET_MIME_MAP: Record<string, string> = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    gif: 'image/gif',
    svg: 'image/svg+xml',
    ico: 'image/x-icon',
  };

  app.get('/api/public/brand-asset/:key', (req, res) => {
    const key = String(req.params.key || '').trim();
    const match = /^brand_[a-f0-9-]+\.(png|jpg|jpeg|webp|gif|svg|ico)$/i.exec(key);
    if (!match) {
      res.status(404).json({ error: 'Brand asset not found.' });
      return;
    }
    try {
      const ext = match[1].toLowerCase();
      const mime = BRAND_ASSET_MIME_MAP[ext] || 'application/octet-stream';
      const fullPath = localStorageVault.resolveSafePath(key);
      const sendHeaders = (resolvedMime: string) => {
        res.setHeader(
          'Content-Type',
          ext === 'svg' ? 'image/svg+xml; charset=utf-8' : resolvedMime
        );
        if (ext === 'svg') {
          res.setHeader(
            'Content-Security-Policy',
            "sandbox; default-src 'none'; style-src 'unsafe-inline'"
          );
        }
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'public, max-age=86400');
      };

      if (fs.existsSync(fullPath)) {
        sendHeaders(mime);
        fs.createReadStream(fullPath).pipe(res);
        return;
      }

      const stored = vault.getBrandAsset(key);
      if (stored) {
        try {
          fs.writeFileSync(fullPath, stored.buffer, { mode: 0o600 });
        } catch {
          // Serve directly from vault memory if disk is read-only
        }
        sendHeaders(stored.mimeType || mime);
        res.send(stored.buffer);
        return;
      }

      res.status(404).json({ error: 'Brand asset not found.' });
    } catch {
      res.status(404).json({ error: 'Brand asset not found.' });
    }
  });

  app.get('/favicon.ico', (_req, res) => {
    const website = vault.getWebsiteSettings();
    const effectiveFavicon = resolveEffectiveFaviconUrl(website.logoUrl, website.faviconUrl);

    if (/^https?:\/\//i.test(effectiveFavicon)) {
      res.redirect(302, effectiveFavicon);
      return;
    }

    if (effectiveFavicon.startsWith('data:image/')) {
      const match =
        /^data:(image\/(?:png|jpeg|jpg|webp|gif|svg\+xml|x-icon|vnd\.microsoft\.icon))(?:;charset=utf-8)?(;base64)?,([\s\S]+)$/i.exec(
          effectiveFavicon
        );
      if (match) {
        const mime = match[1].toLowerCase();
        const buf = match[2]
          ? Buffer.from(match[3], 'base64')
          : Buffer.from(decodeURIComponent(match[3]), 'utf8');
        res.setHeader('Content-Type', mime === 'image/svg+xml' ? 'image/svg+xml; charset=utf-8' : mime);
        if (mime === 'image/svg+xml') {
          res.setHeader(
            'Content-Security-Policy',
            "sandbox; default-src 'none'; style-src 'unsafe-inline'"
          );
        }
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'public, max-age=300');
        res.send(buf);
        return;
      }
    }

    const brandAssetPrefix = '/api/public/brand-asset/';
    if (effectiveFavicon.startsWith(brandAssetPrefix)) {
      const key = effectiveFavicon.slice(brandAssetPrefix.length).split(/[?#]/)[0];
      if (/^brand_[a-f0-9-]+\.(png|jpg|jpeg|webp|gif|svg|ico)$/i.test(key)) {
        const mime = inferFaviconMimeType(key);
        const fullPath = localStorageVault.resolveSafePath(key);
        if (fs.existsSync(fullPath)) {
          res.setHeader('Content-Type', mime === 'image/svg+xml' ? 'image/svg+xml; charset=utf-8' : mime);
          if (mime === 'image/svg+xml') {
            res.setHeader(
              'Content-Security-Policy',
              "sandbox; default-src 'none'; style-src 'unsafe-inline'"
            );
          }
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res.setHeader('Cache-Control', 'public, max-age=300');
          fs.createReadStream(fullPath).pipe(res);
          return;
        }
        const stored = vault.getBrandAsset(key);
        if (stored) {
          res.setHeader(
            'Content-Type',
            stored.mimeType === 'image/svg+xml' ? 'image/svg+xml; charset=utf-8' : stored.mimeType || mime
          );
          if (stored.mimeType === 'image/svg+xml') {
            res.setHeader(
              'Content-Security-Policy',
              "sandbox; default-src 'none'; style-src 'unsafe-inline'"
            );
          }
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res.setHeader('Cache-Control', 'public, max-age=300');
          res.send(stored.buffer);
          return;
        }
      }
    }

    const publicDir = path.resolve(process.cwd(), 'public');
    const relPath = (effectiveFavicon.startsWith('/') ? effectiveFavicon : '/assets/linkearn-icon.png').replace(
      /^\/+/,
      ''
    );
    const resolvedPublicFile = path.resolve(publicDir, relPath);
    const defaultIconFile = path.resolve(publicDir, 'assets/linkearn-icon.png');
    const targetFile =
      resolvedPublicFile.startsWith(publicDir + path.sep) && fs.existsSync(resolvedPublicFile)
        ? resolvedPublicFile
        : defaultIconFile;

    if (fs.existsSync(targetFile)) {
      const targetMime = inferFaviconMimeType(targetFile);
      res.setHeader('Content-Type', targetMime === 'image/svg+xml' ? 'image/svg+xml; charset=utf-8' : targetMime);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=300');
      fs.createReadStream(targetFile).pipe(res);
      return;
    }

    res.status(404).end();
  });

  app.get('/api/public/adsense', (_req, res) => {
    res.json({
      ok: true,
      adsense: vault.getPublicAdSenseConfig(),
    });
  });

  app.get('/ads.txt', (_req, res) => {
    const dedicatedAdSense = vault.getAdSenseConfig();
    const adsense = vault.findActiveIntegrationByProvider('google_adsense');
    const customEntry =
      dedicatedAdSense.adsTxtCustomEntry?.trim() ||
      adsense?.config.publicConfig.adsTxtEntry?.trim();
    if (customEntry) {
      res.type('text/plain').send(`${customEntry}\n`);
      return;
    }
    const pubId =
      dedicatedAdSense.publisherId?.trim() ||
      adsense?.config.publicConfig.publisherId?.trim() ||
      vault.getWebsiteSettings().adsensePublisherId?.trim();
    if (pubId && /^ca-pub-\d{10,20}$/.test(pubId)) {
      const normalizedPub = pubId.replace(/^ca-/, '');
      res.type('text/plain').send(`google.com, ${normalizedPub}, DIRECT, f08c47fec0942fa0\n`);
      return;
    }
    res.type('text/plain').send('# LinkEarn ads.txt — configure Google AdSense in Admin -> Google AdSense\n');
  });

  const getCanonicalSiteBaseUrl = (req: express.Request): string => {
    const rawConfiguredDomain = vault.getWebsiteSettings().siteDomain;
    const domain = normalizeSiteDomain(rawConfiguredDomain, DEFAULT_SITE_DOMAIN);
    if (domain) {
      return `https://${domain}`;
    }
    const envUrl = process.env.APP_URL?.trim().replace(/\/$/, '');
    if (envUrl) {
      return envUrl;
    }
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000')
      .split(',')[0]
      .trim();
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
      .split(',')[0]
      .trim();
    return `${proto}://${host}`;
  };

  app.get('/sitemap.xml', (req, res) => {
    const base = getCanonicalSiteBaseUrl(req);
    const urls = [
      '/',
      '/about',
      '/how-it-works',
      '/features',
      '/faq',
      '/contact',
      '/login',
      '/signup',
      '/register',
      '/privacy',
      '/terms',
      '/cookies',
      '/acceptable-use',
    ];
    const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
      .map((u) => `  <url><loc>${base}${u}</loc></url>`)
      .join('\n')}\n</urlset>`;
    res.type('application/xml').send(body);
  });

  app.get('/robots.txt', (req, res) => {
    const base = getCanonicalSiteBaseUrl(req);
    res
      .type('text/plain')
      .send(
        `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /dashboard\nDisallow: /api/\nSitemap: ${base}/sitemap.xml\n`
      );
  });

  app.get('/api/integrations/status', (_req, res) => {
    const integrations = vault.listIntegrations();
    const adPartnerConfigured =
      Boolean(process.env.AD_PARTNER_WEBHOOK_SECRET) ||
      adNetworkSecrets.size > 0 ||
      integrations.some((i) => i.providerId === 'custom_ad_partner' && i.enabled);
    const payoutConfigured =
      Boolean(process.env.PAYOUT_PROVIDER_API_KEY) ||
      integrations.some((i) => i.category === 'payment' && i.enabled);
    res.json({
      firebaseAuthConfigured: Boolean(firebaseConfig.projectId),
      adPartnerWebhookConfigured: adPartnerConfigured,
      payoutProviderConfigured: payoutConfigured,
      activeStorageProvider: vault.getStorageSettings().activeProvider,
      currency: 'INR',
      defaultCountdownSeconds: vault.getWebsiteSettings().defaultRedirectSeconds,
      adsensePolicyNotice:
        'Google AdSense is strictly non-incentivized. Rewarded completions require an approved partner webhook signature.',
    });
  });

  app.get('/api/public/link/:code', (req, res) => {
    const code = String(req.params.code || '').trim();
    const demo = publicDemoLinks.get(code);
    if (demo) {
      res.json(demo);
      return;
    }
    const apiLink = vault.getApiShortLinkByCode(code);
    if (apiLink) {
      if (apiLink.status !== 'active') {
        res.status(403).json({
          error:
            apiLink.status === 'paused'
              ? 'This short link is currently paused by its owner.'
              : 'This short link has been disabled.',
        });
        return;
      }
      if (apiLink.expiresAt && Date.parse(apiLink.expiresAt) < Date.now()) {
        res.status(403).json({ error: 'This short link has expired.' });
        return;
      }
      res.json({
        shortCode: apiLink.shortCode,
        ownerId: apiLink.ownerId,
        destinationUrl: apiLink.destinationUrl,
        title: apiLink.title,
        status: apiLink.status,
        hasPassword: Boolean(apiLink.hasPassword),
        expiresAt: apiLink.expiresAt,
      });
      return;
    }
    res.status(404).json({ error: 'Short code not found.' });
  });

  // ==========================================
  // Publisher & Vault Admin Short Links CRUD (/api/links) + Stats
  // ==========================================
  app.get('/api/user/dashboard-stats', requirePublisherOrAdmin, (req: AuthRequest, res) => {
    const actor = getActorIdentity(req);
    res.json({ stats: vault.getUserDashboardStats(actor.uid) });
  });

  app.get('/api/links', requirePublisherOrAdmin, (req: AuthRequest, res) => {
    const actor = getActorIdentity(req);
    const items = vault.listApiShortLinks(actor.uid).map((l) => ({
      shortCode: l.shortCode,
      ownerId: l.ownerId,
      destinationUrl: l.destinationUrl,
      title: l.title || '',
      targetType: l.targetType || (l.fileId ? 'file' : 'url'),
      fileId: l.fileId,
      fileName: l.fileName,
      fileSizeBytes: l.fileSizeBytes,
      source: l.source,
      status: l.expiresAt && Date.parse(l.expiresAt) < Date.now() ? ('expired' as const) : l.status,
      hasPassword: Boolean(l.hasPassword),
      expiresAt: l.expiresAt,
      totalClicks: l.totalClicks || 0,
      eligibleClicks: l.eligibleClicks || 0,
      invalidClicks: l.invalidClicks || 0,
      shareCount: l.shareCount || 0,
      downloadCount: l.downloadCount || 0,
      earningsPaise: l.earningsPaise || 0,
      createdAt: l.createdAt,
      updatedAt: l.updatedAt || l.createdAt,
    }));
    res.json({ links: items });
  });

  app.post('/api/links/:shortCode/share', requirePublisherOrAdmin, (req: AuthRequest, res) => {
    if (req.vaultAdmin && !req.authUser && !isSameOriginRequest(req)) {
      res.status(403).json({ error: 'Cross-origin mutation blocked.' });
      return;
    }
    const actor = getActorIdentity(req);
    const shortCode = String(req.params.shortCode || '').trim();
    const resShare = vault.incrementShareCount(shortCode, actor.isAdmin ? undefined : actor.uid);
    if (!resShare.ok) {
      res.status(404).json({ error: 'Short link or file not found.' });
      return;
    }
    res.json({ ok: true, shareCount: resShare.shareCount });
  });

  app.post('/api/links', requirePublisherOrAdmin, (req: AuthRequest, res) => {
    if (req.vaultAdmin && !req.authUser && !isSameOriginRequest(req)) {
      res.status(403).json({ error: 'Cross-origin mutation blocked.' });
      return;
    }
    if (!requireNotMaintenance(req, res, true)) return;
    const actor = getActorIdentity(req);
    const { url, customAlias, title, password, expiresAt } = req.body || {};
    if (typeof url !== 'string' || !url.trim()) {
      res.status(400).json({ error: 'Destination URL is required.' });
      return;
    }
    const urlCheck = validateDestinationUrl(url.trim());
    if (!urlCheck.valid || !urlCheck.normalizedUrl) {
      res.status(400).json({ error: urlCheck.reason || 'Destination URL failed safety validation.' });
      return;
    }

    const rawPassword = typeof password === 'string' ? password.trim() : '';
    if (rawPassword && (rawPassword.length < 4 || rawPassword.length > 64)) {
      res.status(400).json({ error: 'Link password must be 4 to 64 characters.' });
      return;
    }
    const cleanExpiry = typeof expiresAt === 'string' && expiresAt.trim() ? expiresAt.trim() : undefined;
    if (cleanExpiry && Number.isNaN(Date.parse(cleanExpiry))) {
      res.status(400).json({ error: 'Invalid link expiry date format.' });
      return;
    }

    let shortCode = '';
    if (typeof customAlias === 'string' && customAlias.trim()) {
      const aliasCheck = validateCustomAlias(customAlias.trim());
      if (!aliasCheck.valid || !aliasCheck.normalized) {
        res.status(400).json({ error: aliasCheck.reason || 'Invalid custom alias.' });
        return;
      }
      shortCode = aliasCheck.normalized;
      if (
        publicDemoLinks.has(shortCode) ||
        vault.getApiShortLinkByCode(shortCode) ||
        vault.getUploadedFileByCode(shortCode)
      ) {
        res.status(409).json({ error: `Short code "${shortCode}" is already in use.` });
        return;
      }
    } else {
      shortCode = generateShortCode(7);
      if (
        publicDemoLinks.has(shortCode) ||
        vault.getApiShortLinkByCode(shortCode) ||
        vault.getUploadedFileByCode(shortCode)
      ) {
        shortCode = generateShortCode(8);
      }
    }

    const now = new Date().toISOString();
    const saved = {
      shortCode,
      ownerId: actor.uid,
      destinationUrl: urlCheck.normalizedUrl,
      title: typeof title === 'string' ? title.trim().slice(0, 120) : '',
      targetType: 'url' as const,
      status: 'active' as const,
      hasPassword: Boolean(rawPassword),
      passwordHash: rawPassword ? hashLinkPassword(rawPassword) : undefined,
      expiresAt: cleanExpiry,
      totalClicks: 0,
      eligibleClicks: 0,
      invalidClicks: 0,
      shareCount: 0,
      downloadCount: 0,
      earningsPaise: 0,
      source: 'dashboard' as const,
      createdAt: now,
      updatedAt: now,
    };
    vault.saveApiShortLink(saved);

    res.status(201).json({
      ok: true,
      shortUrl: `/go/${saved.shortCode}`,
      link: {
        shortCode: saved.shortCode,
        ownerId: saved.ownerId,
        destinationUrl: saved.destinationUrl,
        title: saved.title || '',
        targetType: 'url',
        status: saved.status,
        hasPassword: saved.hasPassword,
        expiresAt: saved.expiresAt,
        totalClicks: 0,
        eligibleClicks: 0,
        invalidClicks: 0,
        shareCount: 0,
        downloadCount: 0,
        earningsPaise: 0,
        createdAt: saved.createdAt,
        updatedAt: saved.updatedAt,
      },
    });
  });

  app.patch('/api/links/:shortCode', requirePublisherOrAdmin, (req: AuthRequest, res) => {
    if (req.vaultAdmin && !req.authUser && !isSameOriginRequest(req)) {
      res.status(403).json({ error: 'Cross-origin mutation blocked.' });
      return;
    }
    if (!requireNotMaintenance(req, res, true)) return;
    const actor = getActorIdentity(req);
    const shortCode = String(req.params.shortCode || '').trim();
    const existing = vault.getApiShortLinkByCode(shortCode);
    if (!existing) {
      res.status(404).json({ error: 'Short link not found.' });
      return;
    }
    if (!vault.isOwnedByActor(existing.ownerId, actor.uid, actor.email, existing.ownerEmail) && !actor.isAdmin) {
      res.status(403).json({ error: 'You do not have permission to edit this short link.' });
      return;
    }

    const updates: { destinationUrl?: string; title?: string; status?: 'active' | 'paused' | 'disabled' } = {};
    if (typeof req.body?.destinationUrl === 'string') {
      const check = validateDestinationUrl(req.body.destinationUrl.trim());
      if (!check.valid || !check.normalizedUrl) {
        res.status(400).json({ error: check.reason || 'Invalid destination URL.' });
        return;
      }
      updates.destinationUrl = check.normalizedUrl;
    }
    if (typeof req.body?.title === 'string') {
      updates.title = req.body.title.trim().slice(0, 120);
    }
    if (req.body?.status === 'active' || req.body?.status === 'paused') {
      if (existing.status === 'disabled' && !actor.isAdmin) {
        res.status(403).json({ error: 'Disabled links cannot be self-reactivated.' });
        return;
      }
      updates.status = req.body.status;
    }

    const updated = vault.updateApiShortLink(shortCode, updates);
    res.json({ ok: true, link: updated });
  });

  app.delete('/api/links/:shortCode', requirePublisherOrAdmin, (req: AuthRequest, res) => {
    if (req.vaultAdmin && !req.authUser && !isSameOriginRequest(req)) {
      res.status(403).json({ error: 'Cross-origin mutation blocked.' });
      return;
    }
    if (!requireNotMaintenance(req, res, true)) return;
    const actor = getActorIdentity(req);
    const shortCode = String(req.params.shortCode || '').trim();
    const existing = vault.getApiShortLinkByCode(shortCode);
    if (!existing) {
      res.status(404).json({ error: 'Short link not found.' });
      return;
    }
    if (!vault.isOwnedByActor(existing.ownerId, actor.uid, actor.email, existing.ownerEmail) && !actor.isAdmin) {
      res.status(403).json({ error: 'You do not have permission to delete this short link.' });
      return;
    }
    vault.deleteApiShortLink(shortCode);
    res.json({ ok: true });
  });

  // ==========================================
  // Publisher Developer REST API Keys & Shortening
  // ==========================================
  app.get('/api/developer/key', requirePublisherOrAdmin, (req: AuthRequest, res) => {
    const actor = getActorIdentity(req);
    let current = vault.getUserApiKey(actor.uid);
    if (!current.exists && req.query.init === '1') {
      const generated = vault.generateOrRotateUserApiKey(actor.uid, actor.email);
      current = {
        exists: true,
        keyId: generated.keyId,
        token: generated.token,
        maskedToken: generated.maskedToken,
        createdAt: generated.createdAt,
      };
    }
    res.json({
      ...current,
      recentApiLinks: vault.listApiShortLinks(actor.uid).slice(0, 15),
    });
  });

  app.post('/api/developer/key', requirePublisherOrAdmin, (req: AuthRequest, res) => {
    const actor = getActorIdentity(req);
    const created = vault.generateOrRotateUserApiKey(actor.uid, actor.email);
    res.status(201).json({
      ok: true,
      exists: true,
      ...created,
    });
  });

  app.delete('/api/developer/key', requirePublisherOrAdmin, (req: AuthRequest, res) => {
    const actor = getActorIdentity(req);
    const revoked = vault.revokeUserApiKey(actor.uid, actor.email);
    res.json({ ok: true, revoked });
  });

  const handleProgrammaticShorten = (req: express.Request, res: express.Response) => {
    if (vault.getWebsiteSettings().maintenanceMode) {
      res.status(503).json({
        status: 'error',
        message: 'Platform is currently under scheduled maintenance. New link shortening is temporarily paused.',
      });
      return;
    }
    const apiToken = String(
      req.query.api || req.body?.api || req.headers['x-api-key'] || ''
    ).trim();
    const targetUrl = String(req.query.url || req.body?.url || '').trim();
    const requestedAlias = String(req.query.alias || req.body?.alias || '').trim();
    const requestedTitle = String(req.query.title || req.body?.title || '').trim();

    if (!apiToken) {
      res.status(401).json({ status: 'error', message: 'Missing api parameter or X-API-Key header.' });
      return;
    }

    const verified = vault.verifyUserApiKey(apiToken);
    if (!verified) {
      res.status(401).json({ status: 'error', message: 'Invalid or revoked Developer API secret.' });
      return;
    }

    if (!targetUrl) {
      res.status(400).json({ status: 'error', message: 'Destination url parameter is required.' });
      return;
    }

    const urlCheck = validateDestinationUrl(targetUrl);
    if (!urlCheck.valid || !urlCheck.normalizedUrl) {
      res.status(400).json({
        status: 'error',
        message: urlCheck.reason || 'Destination URL failed safety validation.',
      });
      return;
    }

    let shortCode = '';
    if (requestedAlias) {
      const aliasCheck = validateCustomAlias(requestedAlias);
      if (!aliasCheck.valid || !aliasCheck.normalized) {
        res.status(400).json({
          status: 'error',
          message: aliasCheck.reason || 'Invalid custom alias.',
        });
        return;
      }
      shortCode = aliasCheck.normalized;
    } else {
      shortCode = generateShortCode(7);
    }

    if (
      publicDemoLinks.has(shortCode) ||
      vault.getApiShortLinkByCode(shortCode) ||
      vault.getUploadedFileByCode(shortCode)
    ) {
      res.status(409).json({
        status: 'error',
        message: `Short code "${shortCode}" is already in use.`,
      });
      return;
    }

    const record = {
      shortCode,
      ownerId: verified.ownerId,
      destinationUrl: urlCheck.normalizedUrl,
      title: requestedTitle.slice(0, 120) || 'Developer API Link',
      targetType: 'url' as const,
      status: 'active' as const,
      source: 'developer_api' as const,
      shareCount: 0,
      downloadCount: 0,
      createdAt: new Date().toISOString(),
    };
    vault.saveApiShortLink(record);

    const origin =
      process.env.APP_URL?.replace(/\/$/, '') ||
      `${req.protocol}://${req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000'}`;

    res.status(201).json({
      status: 'success',
      shortCode,
      shortenedUrl: `${origin}/go/${shortCode}`,
      destinationUrl: record.destinationUrl,
      message: 'URL shortened successfully',
    });
  };

  app.get('/api/v1/shorten', handleProgrammaticShorten);
  app.post('/api/v1/shorten', handleProgrammaticShorten);
  app.get('/api', (req, res, next) => {
    if (req.query.api || req.query.url) {
      handleProgrammaticShorten(req, res);
      return;
    }
    next();
  });

  // Quick Link Direct Gateway (HTTP 302 redirect directly to /go/:shortCode)
  app.get('/st', (req, res) => {
    if (vault.getWebsiteSettings().maintenanceMode) {
      res
        .status(503)
        .type('text/plain')
        .send('LinkEarn is currently under scheduled maintenance. New quick links are temporarily paused.');
      return;
    }
    const apiToken = String(req.query.api || '').trim();
    const targetUrl = String(req.query.url || '').trim();
    const requestedAlias = String(req.query.alias || '').trim();
    const requestedTitle = String(req.query.title || '').trim();

    if (!apiToken) {
      res.status(401).type('text/plain').send('LinkEarn Quick Link Error: Missing api query parameter.');
      return;
    }
    const verified = vault.verifyUserApiKey(apiToken);
    if (!verified) {
      res.status(401).type('text/plain').send('LinkEarn Quick Link Error: Invalid or revoked API secret.');
      return;
    }
    if (!targetUrl) {
      res.status(400).type('text/plain').send('LinkEarn Quick Link Error: Missing destination url query parameter.');
      return;
    }
    const urlCheck = validateDestinationUrl(targetUrl);
    if (!urlCheck.valid || !urlCheck.normalizedUrl) {
      res
        .status(400)
        .type('text/plain')
        .send(`LinkEarn Quick Link Error: ${urlCheck.reason || 'Destination URL blocked.'}`);
      return;
    }

    let shortCode = '';
    if (requestedAlias) {
      const aliasCheck = validateCustomAlias(requestedAlias);
      if (!aliasCheck.valid || !aliasCheck.normalized) {
        res.status(400).type('text/plain').send(`LinkEarn Quick Link Error: ${aliasCheck.reason || 'Invalid alias.'}`);
        return;
      }
      shortCode = aliasCheck.normalized;
    } else {
      shortCode = generateShortCode(7);
    }

    if (
      publicDemoLinks.has(shortCode) ||
      vault.getApiShortLinkByCode(shortCode) ||
      vault.getUploadedFileByCode(shortCode)
    ) {
      shortCode = generateShortCode(8);
    }

    vault.saveApiShortLink({
      shortCode,
      ownerId: verified.ownerId,
      destinationUrl: urlCheck.normalizedUrl,
      title: requestedTitle.slice(0, 120) || 'Quick Link Gateway',
      targetType: 'url',
      status: 'active',
      source: 'developer_api',
      shareCount: 0,
      downloadCount: 0,
      createdAt: new Date().toISOString(),
    });

    res.redirect(302, `/go/${shortCode}`);
  });

  // Full Page Auto-Monetizer Script (/fullpage.js)
  app.get('/fullpage.js', (req, res) => {
    const origin =
      process.env.APP_URL?.replace(/\/$/, '') ||
      `${req.protocol}://${req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000'}`;

    const js = `(function () {
  var api = typeof window.linkearn_api === 'string' ? window.linkearn_api.trim() : '';
  if (!api) return;
  var mode = window.linkearn_mode === 'include' ? 'include' : 'exclude';
  var list = Array.isArray(window.linkearn_domains) ? window.linkearn_domains : [];
  var normalized = list.map(function (d) { return String(d || '').toLowerCase().replace(/^www\\./, '').trim(); }).filter(Boolean);
  function matchesDomain(host) {
    var h = String(host || '').toLowerCase().replace(/^www\\./, '');
    return normalized.some(function (d) { return h === d || h.endsWith('.' + d); });
  }
  document.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!el) return;
    if (el.getAttribute('data-linkearn-ignore') === 'true') return;
    var rawHref = el.getAttribute('href') || '';
    if (!rawHref || rawHref.charAt(0) === '#') return;
    var parsed;
    try { parsed = new URL(el.href, window.location.href); } catch (_) { return; }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return;
    if (parsed.hostname === window.location.hostname) return;
    var inList = matchesDomain(parsed.hostname);
    if (mode === 'exclude' && inList) return;
    if (mode === 'include' && !inList) return;
    var gatewayUrl = ${JSON.stringify(origin)} + '/st?api=' + encodeURIComponent(api) + '&url=' + encodeURIComponent(parsed.href);
    el.href = gatewayUrl;
  }, true);
})();
`;
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(js);
  });

  app.post('/api/links/validate-url', (req, res) => {
    const { url, customAlias, extraBlockedDomains } = req.body || {};
    if (typeof url !== 'string') {
      res.status(400).json({ valid: false, reason: 'Destination URL is required.' });
      return;
    }

    const urlResult = validateDestinationUrl(
      url,
      Array.isArray(extraBlockedDomains) ? extraBlockedDomains : []
    );
    if (!urlResult.valid) {
      res.status(400).json(urlResult);
      return;
    }

    if (typeof customAlias === 'string' && customAlias.trim().length > 0) {
      const aliasResult = validateCustomAlias(customAlias);
      if (!aliasResult.valid) {
        res.status(400).json({ valid: false, reason: aliasResult.reason });
        return;
      }
      res.json({
        valid: true,
        normalizedUrl: urlResult.normalizedUrl,
        hostname: urlResult.hostname,
        normalizedAlias: aliasResult.normalized,
      });
      return;
    }

    res.json(urlResult);
  });

  app.post('/api/links/hash-password', requireAuth, (req, res) => {
    const { password } = req.body || {};
    if (typeof password !== 'string' || password.length < 4 || password.length > 64) {
      res.status(400).json({ error: 'Link password must be 4 to 64 characters.' });
      return;
    }
    res.json({ passwordHash: hashLinkPassword(password) });
  });

  app.post('/api/links/verify-password', (req, res) => {
    const { password, passwordHash, shortCode } = req.body || {};
    if (typeof password !== 'string') {
      res.status(400).json({ valid: false, error: 'Password is required.' });
      return;
    }
    let targetHash = typeof passwordHash === 'string' ? passwordHash : '';
    if (!targetHash && typeof shortCode === 'string' && shortCode.trim()) {
      const apiLink = vault.getApiShortLinkByCode(shortCode.trim());
      if (apiLink?.passwordHash) targetHash = apiLink.passwordHash;
    }
    if (!targetHash) {
      res.status(400).json({ valid: false, error: 'Password verification target missing.' });
      return;
    }
    const valid = verifyLinkPassword(password, targetHash);
    res.status(valid ? 200 : 403).json({ valid });
  });

  app.get('/api/qr', async (req, res) => {
    const target = String(req.query.url || '').trim();
    const check = validateDestinationUrl(target);
    if (!check.valid || !check.normalizedUrl) {
      res.status(400).json({ error: check.reason || 'Invalid QR target URL.' });
      return;
    }
    try {
      const dataUrl = await QRCode.toDataURL(check.normalizedUrl, {
        width: 320,
        margin: 2,
        color: { dark: '#0f172a', light: '#ffffff' },
      });
      res.json({ dataUrl, url: check.normalizedUrl });
    } catch {
      res.status(500).json({ error: 'Failed to generate QR code.' });
    }
  });

  app.post('/api/redirect/session', (req, res) => {
    const ip = getClientIp(req);
    if (!redirectEngine.checkRateLimit(ip)) {
      res.status(429).json({ error: 'Too many redirect requests. Please wait a minute.' });
      return;
    }

    const { shortCode, ownerId, destinationUrl } = req.body || {};
    if (typeof shortCode !== 'string' || typeof destinationUrl !== 'string') {
      res.status(400).json({ error: 'shortCode and destinationUrl are required.' });
      return;
    }

    const urlCheck = validateDestinationUrl(destinationUrl);
    if (!urlCheck.valid || !urlCheck.normalizedUrl) {
      res.status(400).json({ error: urlCheck.reason || 'Unsafe destination URL blocked.' });
      return;
    }

    const website = vault.getWebsiteSettings();
    const adSettings = vault.getAdSettings();
    const totalSteps = Math.min(8, Math.max(1, Math.round(website.redirectStepsCount ?? 8)));
    const stepWaitSeconds = Math.min(30, Math.max(2, Math.round(website.redirectStepSeconds ?? 5)));
    const proxyDetected = detectProxyTraffic(req.headers as Record<string, string | string[] | undefined>);
    const dailyCapExceeded = vault.hasReachedDailyClickCap(ip);
    const cooldownExceeded = vault.isWithinClickCooldown(ip, shortCode);
    const cooldownMinutes = adSettings.replayWindowMinutes || 15;

    const session = redirectEngine.issueSession({
      shortCode,
      ownerId: typeof ownerId === 'string' && ownerId ? ownerId : 'platform-sample',
      destinationUrl: urlCheck.normalizedUrl,
      ip,
      userAgent: String(req.headers['user-agent'] || ''),
      requiredWaitSeconds: website.defaultRedirectSeconds,
      totalSteps,
      stepWaitSeconds,
      blockProxyTraffic: adSettings.blockProxyTraffic,
      proxyDetected,
      dailyCapExceeded,
      cooldownExceeded,
      cooldownMinutes,
    });

    res.json(session);
  });

  app.post('/api/redirect/step', (req, res) => {
    const { sessionToken } = req.body || {};
    if (typeof sessionToken !== 'string' || !sessionToken.trim()) {
      res.status(400).json({ error: 'sessionToken is required.' });
      return;
    }

    const result = redirectEngine.advanceStep({ sessionToken });
    if (!result.ok) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }

    res.json(result);
  });

  app.post('/api/redirect/complete', (req, res) => {
    const { sessionToken } = req.body || {};
    if (typeof sessionToken !== 'string') {
      res.status(400).json({ error: 'sessionToken is required.' });
      return;
    }

    const result = redirectEngine.completeSession({ sessionToken });
    if (!result.ok) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }

    const decoded = verifySignedToken<{
      shortCode: string;
      isEligible: boolean;
      fraudReason: string | null;
    }>(sessionToken);

    if (decoded && vault.getApiShortLinkByCode(decoded.shortCode)) {
      const ua = String(req.headers['user-agent'] || '');
      const device = /mobile|android|iphone/i.test(ua)
        ? 'Mobile'
        : /ipad|tablet/i.test(ua)
          ? 'Tablet'
          : 'Desktop';
      const browser = /edg/i.test(ua)
        ? 'Edge'
        : /firefox/i.test(ua)
          ? 'Firefox'
          : /safari/i.test(ua) && !/chrome/i.test(ua)
            ? 'Safari'
            : /chrome/i.test(ua)
              ? 'Chrome'
              : 'Other';
      const clickStatus = decoded.isEligible
        ? 'valid'
        : /bot|headless|proxy|anonymizer/i.test(decoded.fraudReason || '')
          ? 'bot_blocked'
          : 'duplicate';

      vault.recordShortLinkClick({
        shortCode: decoded.shortCode,
        status: clickStatus,
        device,
        browser,
        country: String(req.headers['cf-ipcountry'] || 'IN').slice(0, 2).toUpperCase(),
        ip: getClientIp(req),
        enforceCooldown: true,
      });
    }

    res.json(result);
  });

  // ==========================================
  // Multi-Page 8-Step Redirect Funnel Public APIs
  // ==========================================
  const getFlowSessionFromReq = (req: express.Request) => {
    const cookies = parseCookies(req.headers.cookie);
    const headerToken = String(req.headers['x-redirect-flow'] || '').trim();
    const queryToken = typeof req.query.flowToken === 'string' ? req.query.flowToken.trim() : '';
    const token = headerToken || queryToken || cookies[REDIRECT_FLOW_COOKIE] || '';
    if (!token) return null;
    const decoded = verifySignedToken<{ sessionId: string; shortCode: string; exp: number }>(token);
    if (!decoded || Date.now() > decoded.exp) return null;
    const session = vault.getRedirectFlowSession(decoded.sessionId);
    if (!session || session.shortCode !== decoded.shortCode) return null;
    return session;
  };

  app.post('/api/redirect/start', async (req, res) => {
    const ip = getClientIp(req);
    if (!redirectEngine.checkRateLimit(ip, Date.now(), 60)) {
      res.status(429).json({ error: 'Too many redirect requests. Please wait a minute.' });
      return;
    }

    const shortCode = String(req.body?.shortCode || '').trim();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!shortCode) {
      res.status(400).json({ error: 'Short code is required.' });
      return;
    }

    const demo = publicDemoLinks.get(shortCode);
    const apiLink = vault.getApiShortLinkByCode(shortCode);
    const file = vault.getUploadedFileByCode(shortCode);

    let targetType: 'url' | 'file' = 'url';
    let ownerId = 'platform-sample';
    let destinationUrl = '';
    let fileId: string | undefined;
    let title = '';

    if (demo) {
      targetType = 'url';
      ownerId = demo.ownerId;
      destinationUrl = demo.destinationUrl;
      title = demo.title;
    } else if (apiLink) {
      if (apiLink.status !== 'active') {
        res.status(403).json({
          error:
            apiLink.status === 'paused'
              ? 'This short link is currently paused by its owner.'
              : 'This short link has been disabled.',
        });
        return;
      }
      if (apiLink.expiresAt && Date.parse(apiLink.expiresAt) < Date.now()) {
        res.status(410).json({ error: 'This short link has expired.' });
        return;
      }
      if (apiLink.hasPassword && apiLink.passwordHash) {
        if (!password || !verifyLinkPassword(password, apiLink.passwordHash)) {
          res.status(403).json({
            requiresPassword: true,
            error: password ? 'Incorrect password for this link.' : 'This short link is password protected.',
          });
          return;
        }
      }

      if ((apiLink.targetType === 'file' || apiLink.fileId) && file) {
        if (file.scanStatus === 'quarantined' || file.status === 'quarantined') {
          res.status(403).json({ error: 'This file has been quarantined for safety review.' });
          return;
        }
        if (file.status !== 'active') {
          res.status(403).json({ error: `This download link is currently ${file.status}.` });
          return;
        }
        targetType = 'file';
        ownerId = file.ownerId;
        fileId = file.fileId;
        destinationUrl = `/download/${file.shortCode}`;
        title = file.originalName || file.sanitizedName;
      } else {
        targetType = 'url';
        ownerId = apiLink.ownerId;
        destinationUrl = apiLink.destinationUrl;
        title = apiLink.title || 'Protected Destination';
      }
    } else if (file) {
      if (file.shortLinkDeleted) {
        res.status(404).json({ error: 'This short link has been removed by its owner.' });
        return;
      }
      if (file.scanStatus === 'quarantined' || file.status === 'quarantined') {
        res.status(403).json({ error: 'This file has been quarantined for safety review.' });
        return;
      }
      if (file.status !== 'active') {
        res.status(403).json({ error: `This download link is currently ${file.status}.` });
        return;
      }
      if (file.expiresAt && Date.parse(file.expiresAt) < Date.now()) {
        res.status(410).json({ error: 'This download short link has expired.' });
        return;
      }
      if (file.hasPassword) {
        const storedHash = (file as UploadedFileRecord & { passwordHash?: string }).passwordHash || '';
        if (!password || !verifyLinkPassword(password, storedHash)) {
          res.status(403).json({
            requiresPassword: true,
            error: password ? 'Incorrect download password.' : 'This download link is password protected.',
          });
          return;
        }
      }
      targetType = 'file';
      ownerId = file.ownerId;
      fileId = file.fileId;
      destinationUrl = `/download/${file.shortCode}`;
      title = file.originalName || file.sanitizedName;
    } else {
      res.status(404).json({ error: 'Short link not found or expired.' });
      return;
    }

    const captchaCheck = await verifyActiveCaptcha(req);
    if (!captchaCheck.ok) {
      res.status(400).json({ error: captchaCheck.error || 'Security CAPTCHA verification failed.' });
      return;
    }

    const stepConfigs = vault.getRedirectStepConfigs();
    const adSettings = vault.getAdSettings();
    const proxyDetected = detectProxyTraffic(req.headers as Record<string, string | string[] | undefined>);
    const dailyCapExceeded = vault.hasReachedDailyClickCap(ip);
    const cooldownExceeded = vault.isWithinClickCooldown(ip, shortCode);
    const cooldownMinutes = adSettings.replayWindowMinutes || 15;
    const { session, flowToken, enabledSteps, redirectTo } = redirectEngine.startFlow({
      shortCode,
      targetType,
      ownerId,
      destinationUrl,
      fileId,
      title,
      stepConfigs,
      ip,
      userAgent: String(req.headers['user-agent'] || ''),
      blockProxyTraffic: adSettings.blockProxyTraffic,
      proxyDetected,
      dailyCapExceeded,
      cooldownExceeded,
      cooldownMinutes,
    });

    vault.saveRedirectFlowSession(session);
    vault.recordRedirectVisitStart({
      shortCode,
      targetType,
      ownerId,
      sessionId: session.sessionId,
      initialStep: session.currentStep,
    });

    setSessionCookie(req, res, REDIRECT_FLOW_COOKIE, flowToken, 1800);
    res.json({
      ok: true,
      shortCode,
      targetType,
      title,
      currentStep: session.currentStep,
      enabledStepsCount: enabledSteps.length,
      redirectTo,
      flowToken,
    });
  });

  app.get('/api/redirect/step/:stepNumber', (req, res) => {
    const requestedStep = Number(req.params.stepNumber);
    if (!Number.isInteger(requestedStep) || requestedStep < 1 || requestedStep > 8) {
      res.status(404).json({ error: 'Invalid redirect step route.', redirectTo: '/' });
      return;
    }

    const session = getFlowSessionFromReq(req);
    if (!session) {
      res.status(403).json({
        ok: false,
        error: 'No active redirect session. Please start from a valid short link.',
        redirectTo: '/',
      });
      return;
    }

    const stepConfigs = vault.getRedirectStepConfigs();
    const state = redirectEngine.getFlowStepState({
      session,
      requestedStep,
      stepConfigs,
    });

    if (state.sessionMutated) {
      vault.saveRedirectFlowSession(session);
    }

    if (!state.ok || !state.stepConfig) {
      res.status(state.statusCode).json({
        ok: false,
        error: state.error,
        expectedStep: state.expectedStep,
        completed: state.completed,
        redirectTo: state.redirectTo || '/',
      });
      return;
    }

    const ads = vault.getAdsForStep(state.stepConfig.stepNumber, state.stepConfig);
    const ad = ads[0] || null;
    if (ads.length > 0 && !session.adImpressionsRecordedSteps.includes(state.stepConfig.stepNumber)) {
      for (const item of ads) {
        vault.recordAdImpression(item.adId);
      }
      session.adImpressionsRecordedSteps.push(state.stepConfig.stepNumber);
      vault.saveRedirectFlowSession(session);
    }

    res.json({
      ok: true,
      shortCode: session.shortCode,
      targetType: session.targetType,
      title: session.title,
      stepConfig: state.stepConfig,
      enabledSteps: (state.enabledSteps || []).map((s) => ({
        stepNumber: s.stepNumber,
        title: s.title,
        progressStyle: s.progressStyle,
      })),
      completedSteps: session.completedSteps,
      remainingSeconds: state.remainingSeconds ?? 0,
      ad,
      ads,
    });
  });

  app.post('/api/redirect/step/advance', async (req, res) => {
    const session = getFlowSessionFromReq(req);
    if (!session) {
      res.status(403).json({
        ok: false,
        error: 'No active redirect session. Please reopen the short link.',
        redirectTo: '/',
      });
      return;
    }

    const currentStep = Number(req.body?.currentStep);
    if (!Number.isInteger(currentStep) || currentStep < 1 || currentStep > 8) {
      res.status(400).json({ error: 'Invalid step number.' });
      return;
    }

    const stepConfigs = vault.getRedirectStepConfigs();
    const isFinalEnabledStep = getNextEnabledStepNumber(stepConfigs, currentStep) === null;
    if (isFinalEnabledStep) {
      const captchaCheck = await verifyActiveCaptcha(req);
      if (!captchaCheck.ok) {
        res.status(400).json({
          ok: false,
          error: captchaCheck.error || 'Please complete the security CAPTCHA verification before continuing.',
        });
        return;
      }
    }

    const adv = redirectEngine.advanceFlowStep({
      session,
      currentStep,
      stepConfigs,
    });

    if (!adv.ok) {
      res.status(adv.statusCode).json({
        ok: false,
        error: adv.error,
        expectedStep: adv.expectedStep,
        remainingSeconds: adv.remainingSeconds,
        redirectTo: adv.redirectTo,
      });
      return;
    }

    vault.saveRedirectFlowSession(session);
    vault.updateRedirectVisitProgress({
      sessionId: session.sessionId,
      highestStepReached: adv.completed ? 8 : adv.nextStep || currentStep,
      completed: Boolean(adv.completed),
    });

    res.json({
      ok: true,
      completed: Boolean(adv.completed),
      nextStep: adv.nextStep ?? null,
      redirectTo: adv.redirectTo,
    });
  });

  app.get('/api/redirect/final/:shortCode', (req, res) => {
    const shortCode = String(req.params.shortCode || '').trim();
    const session = getFlowSessionFromReq(req);
    const gate = redirectEngine.verifyFinalAccess({ session, shortCode });
    if (!gate.ok || !session) {
      res.status(gate.statusCode).json({
        ok: false,
        error: gate.error,
        expectedStep: gate.expectedStep,
        redirectTo: gate.redirectTo || `/go/${shortCode}`,
      });
      return;
    }

    const finalConfig = vault.getFinalDownloadConfig();
    const ads = vault.getAdsForFinalPage(finalConfig);
    const ad = ads[0] || null;
    if (ads.length > 0 && !session.adImpressionsRecordedSteps.includes(0)) {
      for (const item of ads) {
        vault.recordAdImpression(item.adId);
      }
      session.adImpressionsRecordedSteps.push(0);
    }

    let urlRewardCredited = false;
    let urlCreditedPaise = 0;

    if (session.targetType === 'url' && !session.rewardCredited && !usedUnlockSessionIds.has(session.sessionId)) {
      if (vault.getApiShortLinkByCode(shortCode)) {
        usedUnlockSessionIds.add(session.sessionId);
        const ua = String(req.headers['user-agent'] || '');
        const device = /mobile|android|iphone/i.test(ua)
          ? 'Mobile'
          : /ipad|tablet/i.test(ua)
            ? 'Tablet'
            : 'Desktop';
        const browser = /edg/i.test(ua)
          ? 'Edge'
          : /firefox/i.test(ua)
            ? 'Firefox'
            : /safari/i.test(ua) && !/chrome/i.test(ua)
              ? 'Safari'
              : /chrome/i.test(ua)
                ? 'Chrome'
                : 'Other';
        const clickStatus = session.isEligible
          ? 'valid'
          : session.fraudStatus === 'bot_blocked' || /bot|headless|proxy|anonymizer/i.test(session.fraudReason || '')
            ? 'bot_blocked'
            : 'duplicate';
        const clickOutcome = vault.recordShortLinkClick({
          shortCode,
          status: clickStatus,
          device,
          browser,
          country: String(req.headers['cf-ipcountry'] || 'IN').slice(0, 2).toUpperCase(),
          ip: getClientIp(req),
          enforceCooldown: true,
          transactionType: 'link_earning',
        });
        urlRewardCredited = clickOutcome.earnedPaise > 0;
        urlCreditedPaise = clickOutcome.earnedPaise;
        session.rewardCredited = true;
      }
    }
    vault.saveRedirectFlowSession(session);

    if (session.targetType === 'file') {
      const file = vault.getUploadedFileByCode(shortCode);
      if (!file || file.status !== 'active' || file.scanStatus === 'quarantined') {
        res.status(404).json({ error: 'Uploaded file is no longer available.' });
        return;
      }
      res.json({
        ok: true,
        targetType: 'file',
        shortCode,
        finalConfig,
        ad,
        ads,
        file: {
          fileId: file.fileId,
          fileName: file.originalName || file.sanitizedName,
          sanitizedName: file.sanitizedName,
          extension: file.extension,
          category: file.category,
          mimeType: file.mimeType,
          sizeBytes: file.sizeBytes,
          sha256: file.sha256,
          scanStatus: file.scanStatus,
          scanDetails: file.scanDetails,
          downloadCount: file.downloadCount,
        },
      });
      return;
    }

    let hostname = '';
    try {
      hostname = new URL(session.destinationUrl).hostname;
    } catch {
      hostname = '';
    }
    res.json({
      ok: true,
      targetType: 'url',
      shortCode,
      finalConfig,
      ad,
      ads,
      rewardCredited: urlRewardCredited,
      creditedPaise: urlCreditedPaise,
      destination: {
        title: session.title,
        destinationUrl: session.destinationUrl,
        hostname,
      },
    });
  });

  app.post('/api/redirect/final-download/:shortCode', (req, res) => {
    const shortCode = String(req.params.shortCode || '').trim();
    const session = getFlowSessionFromReq(req);
    const gate = redirectEngine.verifyFinalAccess({ session, shortCode });
    if (!gate.ok || !session) {
      res.status(gate.statusCode).json({
        ok: false,
        error: gate.error,
        expectedStep: gate.expectedStep,
        redirectTo: gate.redirectTo || `/go/${shortCode}`,
      });
      return;
    }

    vault.updateRedirectVisitProgress({
      sessionId: session.sessionId,
      highestStepReached: 8,
      completed: true,
      downloaded: true,
    });

    if (session.targetType === 'file') {
      const file = vault.getUploadedFileByCode(shortCode);
      if (!file || file.status !== 'active' || file.scanStatus === 'quarantined') {
        res.status(404).json({ error: 'File unavailable for download.' });
        return;
      }

      const clientIp = getClientIp(req);
      const ua = String(req.headers['user-agent'] || '');
      const device = /mobile|android|iphone/i.test(ua)
        ? 'Mobile'
        : /ipad|tablet/i.test(ua)
          ? 'Tablet'
          : 'Desktop';
      const browser = /edg/i.test(ua)
        ? 'Edge'
        : /firefox/i.test(ua)
          ? 'Firefox'
          : /safari/i.test(ua) && !/chrome/i.test(ua)
            ? 'Safari'
            : /chrome/i.test(ua)
              ? 'Chrome'
              : 'Other';
      const country = String(req.headers['cf-ipcountry'] || 'IN').slice(0, 2).toUpperCase();

      let rewardCredited = false;
      let creditedPaise = 0;
      let rewardStatus: 'valid' | 'invalid' | 'duplicate' | 'bot_blocked' | 'already_credited' =
        'already_credited';

      if (!session.rewardCredited && !usedUnlockSessionIds.has(session.sessionId)) {
        usedUnlockSessionIds.add(session.sessionId);
        session.rewardCredited = true;
        vault.saveRedirectFlowSession(session);

        const baseStatus: 'valid' | 'duplicate' | 'bot_blocked' = session.isEligible
          ? 'valid'
          : session.fraudStatus === 'bot_blocked' ||
              /bot|headless|proxy|anonymizer/i.test(session.fraudReason || '')
            ? 'bot_blocked'
            : 'duplicate';

        const creditOutcome = vault.recordFileDownloadCredit({
          shortCode: file.shortCode,
          fileId: file.fileId,
          ownerId: file.ownerId,
          status: baseStatus,
          reason: session.fraudReason || 'Verified download unlocked after steps',
          device,
          browser,
          country,
          ip: clientIp,
          eventId: `dl_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
          enforceCooldown: true,
        });
        rewardCredited = creditOutcome.earnedPaise > 0;
        creditedPaise = creditOutcome.earnedPaise;
        rewardStatus = creditOutcome.recordedStatus;
      }

      const downloadNonce = crypto.randomBytes(12).toString('hex');
      const downloadToken = signPayload({
        type: 'signed_download',
        shortCode: file.shortCode,
        fileId: file.fileId,
        nonce: downloadNonce,
        expiresAt: Date.now() + 5 * 60_000,
      });

      res.json({
        ok: true,
        targetType: 'file',
        downloadUrl: `/api/download/file/${encodeURIComponent(downloadToken)}`,
        fileName: file.originalName || file.sanitizedName,
        sanitizedName: file.sanitizedName,
        expiresInSeconds: 300,
        rewardCredited,
        creditedPaise,
        rewardStatus,
      });
      return;
    }

    let urlRewardCredited = false;
    let urlCreditedPaise = 0;
    if (!session.rewardCredited && !usedUnlockSessionIds.has(session.sessionId)) {
      usedUnlockSessionIds.add(session.sessionId);
      if (vault.getApiShortLinkByCode(shortCode)) {
        const ua = String(req.headers['user-agent'] || '');
        const device = /mobile|android|iphone/i.test(ua)
          ? 'Mobile'
          : /ipad|tablet/i.test(ua)
            ? 'Tablet'
            : 'Desktop';
        const browser = /edg/i.test(ua)
          ? 'Edge'
          : /firefox/i.test(ua)
            ? 'Firefox'
            : /safari/i.test(ua) && !/chrome/i.test(ua)
              ? 'Safari'
              : /chrome/i.test(ua)
                ? 'Chrome'
                : 'Other';
        const clickStatus = session.isEligible
          ? 'valid'
          : session.fraudStatus === 'bot_blocked' || /bot|headless|proxy|anonymizer/i.test(session.fraudReason || '')
            ? 'bot_blocked'
            : 'duplicate';
        const outcome = vault.recordShortLinkClick({
          shortCode,
          status: clickStatus,
          device,
          browser,
          country: String(req.headers['cf-ipcountry'] || 'IN').slice(0, 2).toUpperCase(),
          ip: getClientIp(req),
          enforceCooldown: true,
          transactionType: 'link_earning',
        });
        urlRewardCredited = outcome.earnedPaise > 0;
        urlCreditedPaise = outcome.earnedPaise;
      }
      session.rewardCredited = true;
      vault.saveRedirectFlowSession(session);
    }

    res.json({
      ok: true,
      targetType: 'url',
      destinationUrl: session.destinationUrl,
      rewardCredited: urlRewardCredited,
      creditedPaise: urlCreditedPaise,
    });
  });

  app.post('/api/redirect/ad-click/:adId', (req, res) => {
    const adId = String(req.params.adId || '').trim();
    const clickRes = vault.recordAdClick(adId);
    if (!clickRes.ok) {
      res.status(404).json({ error: 'Advertisement not found.' });
      return;
    }
    res.json({ ok: true, targetUrl: clickRes.targetUrl });
  });

  // ==========================================
  // Upload & Create Short Link + Download Gate
  // ==========================================
  app.post(
    '/api/uploads/create',
    requirePublisherOrAdmin,
    uploadMiddleware.single('file'),
    async (req: AuthRequest, res) => {
      if (!requireNotMaintenance(req, res, true)) return;
      const actor = getActorIdentity(req);
      const uploaded = req.file;
      if (!uploaded) {
        res.status(400).json({ error: 'No file uploaded. Attach a file in the "file" field.' });
        return;
      }

      const storageSettings = vault.getStorageSettings();
      const maxFileSizeBytes = storageSettings.maxFileSizeMb * 1024 * 1024;
      const maxUserQuotaBytes = storageSettings.defaultUserQuotaMb * 1024 * 1024;
      const usedQuotaBytes = vault.getUsedBytesForOwner(actor.uid);

      const validation = validateUploadedFile({
        originalName: uploaded.originalname,
        sizeBytes: uploaded.size,
        buffer: uploaded.buffer,
        maxFileSizeBytes,
        extraAllowedExtensions: storageSettings.allowedExtraExtensions,
        usedQuotaBytes,
        maxUserQuotaBytes,
      });

      const requestedAlias = String(req.body?.customAlias || '').trim();
      let shortCode = '';
      if (requestedAlias) {
        const aliasCheck = validateCustomAlias(requestedAlias);
        if (!aliasCheck.valid || !aliasCheck.normalized) {
          res.status(400).json({ error: aliasCheck.reason || 'Invalid custom alias.' });
          return;
        }
        shortCode = aliasCheck.normalized;
      } else {
        shortCode = generateShortCode(7);
        if (
          publicDemoLinks.has(shortCode) ||
          vault.getApiShortLinkByCode(shortCode) ||
          vault.getUploadedFileByCode(shortCode)
        ) {
          shortCode = generateShortCode(8);
        }
      }

      if (
        publicDemoLinks.has(shortCode) ||
        vault.getApiShortLinkByCode(shortCode) ||
        vault.getUploadedFileByCode(shortCode)
      ) {
        res.status(409).json({ error: `Short code "${shortCode}" is already in use.` });
        return;
      }

      if (!validation.valid) {
        res.status(400).json({
          error: validation.reason,
          scanStatus: validation.scanStatus,
          scanDetails: validation.scanDetails,
        });
        return;
      }

      const rawPassword = String(req.body?.password || '').trim();
      if (rawPassword && (rawPassword.length < 4 || rawPassword.length > 64)) {
        res.status(400).json({ error: 'Download password must be 4 to 64 characters.' });
        return;
      }

      const expiresAt = String(req.body?.expiresAt || '').trim() || undefined;
      if (expiresAt && Number.isNaN(Date.parse(expiresAt))) {
        res.status(400).json({ error: 'Invalid expiry date format.' });
        return;
      }

      try {
        const sha256 = crypto.createHash('sha256').update(uploaded.buffer).digest('hex');
        const stored = await storeFileUsingActiveAdapter({
          vault,
          localVault: localStorageVault,
          buffer: uploaded.buffer,
          extension: validation.extension,
          mimeType: uploaded.mimetype,
        });

        const now = new Date().toISOString();
        const passwordHash = rawPassword ? hashLinkPassword(rawPassword) : undefined;
        const record: UploadedFileRecord = {
          fileId: `fil_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
          shortCode,
          ownerId: actor.uid,
          ownerEmail: actor.email,
          originalName: cleanOriginalFilename(uploaded.originalname, validation.sanitizedName),
          sanitizedName: validation.sanitizedName,
          extension: validation.extension,
          category: validation.category,
          mimeType: uploaded.mimetype || 'application/octet-stream',
          sizeBytes: uploaded.size,
          sha256,
          storageProvider: stored.storageProvider,
          storageKey: stored.storageKey,
          scanStatus: 'clean',
          scanDetails: validation.scanDetails,
          status: 'active',
          hasPassword: Boolean(rawPassword),
          expiresAt,
          downloadCount: 0,
          eligibleDownloads: 0,
          blockedDownloads: 0,
          shareCount: 0,
          shortLinkDeleted: false,
          earningsPaise: 0,
          createdAt: now,
          updatedAt: now,
        };

        if (passwordHash) {
          (record as UploadedFileRecord & { passwordHash?: string }).passwordHash = passwordHash;
        }

        vault.saveUploadedFileRecord(record);

        // Automatically generate and connect unified short link (/go/:shortCode)
        vault.saveApiShortLink({
          shortCode,
          ownerId: actor.uid,
          destinationUrl: `/download/${shortCode}`,
          title: record.originalName,
          targetType: 'file',
          fileId: record.fileId,
          fileName: record.originalName,
          fileSizeBytes: record.sizeBytes,
          status: 'active',
          source: 'file_upload',
          hasPassword: Boolean(rawPassword),
          passwordHash,
          expiresAt,
          totalClicks: 0,
          eligibleClicks: 0,
          invalidClicks: 0,
          shareCount: 0,
          downloadCount: 0,
          earningsPaise: 0,
          createdAt: now,
          updatedAt: now,
        });

        const publicRecord = { ...record } as UploadedFileRecord & { passwordHash?: string };
        delete publicRecord.passwordHash;
        res.status(201).json({
          file: publicRecord,
          shortUrl: `/go/${shortCode}`,
        });
      } catch (err) {
        res.status(503).json({
          error:
            err instanceof Error
              ? err.message
              : 'Storage adapter failed to store the uploaded file.',
        });
      }
    }
  );

  app.post('/api/uploads/:shortCode/restore-link', requirePublisherOrAdmin, (req: AuthRequest, res) => {
    const actor = getActorIdentity(req);
    const code = String(req.params.shortCode || '').trim();
    const file = vault.getUploadedFileByCode(code);
    if (!file) {
      res.status(404).json({ error: 'Uploaded file not found.' });
      return;
    }
    if (!vault.isOwnedByActor(file.ownerId, actor.uid, actor.email, file.ownerEmail) && !actor.isAdmin) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const existing = vault.getApiShortLinkByCode(code);
    if (existing) {
      res.json({ ok: true, link: existing });
      return;
    }
    const now = new Date().toISOString();
    const passwordHash = (file as UploadedFileRecord & { passwordHash?: string }).passwordHash;
    const restored = {
      shortCode: file.shortCode,
      ownerId: file.ownerId,
      destinationUrl: `/download/${file.shortCode}`,
      title: file.originalName || file.sanitizedName,
      targetType: 'file' as const,
      fileId: file.fileId,
      fileName: file.originalName,
      fileSizeBytes: file.sizeBytes,
      status: file.status === 'quarantined' || file.status === 'disabled' ? ('disabled' as const) : file.status,
      source: 'file_upload' as const,
      hasPassword: file.hasPassword,
      passwordHash,
      expiresAt: file.expiresAt,
      totalClicks: file.downloadCount || 0,
      eligibleClicks: file.eligibleDownloads || 0,
      invalidClicks: file.blockedDownloads || 0,
      shareCount: file.shareCount || 0,
      downloadCount: file.downloadCount || 0,
      earningsPaise: file.earningsPaise || 0,
      createdAt: file.createdAt,
      updatedAt: now,
    };
    vault.saveApiShortLink(restored);
    file.shortLinkDeleted = false;
    file.updatedAt = now;
    vault.saveUploadedFileRecord(file);
    res.json({ ok: true, link: restored });
  });

  app.get('/api/uploads/mine', requirePublisherOrAdmin, (req: AuthRequest, res) => {
    const actor = getActorIdentity(req);
    const files = vault.listUploadedFiles(actor.uid).map((f) => {
      const clean = { ...f } as UploadedFileRecord & { passwordHash?: string };
      delete clean.passwordHash;
      return clean;
    });
    const storageSettings = vault.getStorageSettings();
    res.json({
      files,
      quota: {
        usedBytes: vault.getUsedBytesForOwner(actor.uid),
        maxQuotaBytes: storageSettings.defaultUserQuotaMb * 1024 * 1024,
        maxFileSizeBytes: storageSettings.maxFileSizeMb * 1024 * 1024,
        activeProvider: storageSettings.activeProvider,
        allowedExtraExtensions: storageSettings.allowedExtraExtensions,
      },
    });
  });

  app.patch('/api/uploads/:shortCode', requirePublisherOrAdmin, (req: AuthRequest, res) => {
    const actor = getActorIdentity(req);
    const code = String(req.params.shortCode || '').trim();
    const file = vault.getUploadedFileByCode(code);
    if (!file) {
      res.status(404).json({ error: 'Uploaded short link not found.' });
      return;
    }
    if (!vault.isOwnedByActor(file.ownerId, actor.uid, actor.email, file.ownerEmail) && !actor.isAdmin) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const nextStatus = req.body?.status;
    if (nextStatus === 'active' || nextStatus === 'paused') {
      if (file.scanStatus === 'quarantined' && !actor.isAdmin) {
        res.status(403).json({ error: 'Quarantined files require administrator review.' });
        return;
      }
      file.status = nextStatus;
    }
    if (typeof req.body?.expiresAt === 'string') {
      file.expiresAt = req.body.expiresAt || undefined;
    }
    file.updatedAt = new Date().toISOString();
    vault.saveUploadedFileRecord(file);

    const linked = vault.getApiShortLinkByCode(code);
    if (linked) {
      vault.updateApiShortLink(code, {
        status: file.status === 'active' || file.status === 'paused' ? file.status : linked.status,
        expiresAt: file.expiresAt,
      });
    }

    res.json({ ok: true, file });
  });

  app.delete('/api/uploads/:shortCode', requirePublisherOrAdmin, async (req: AuthRequest, res) => {
    const actor = getActorIdentity(req);
    const code = String(req.params.shortCode || '').trim();
    const file = vault.getUploadedFileByCode(code);
    if (!file) {
      res.status(404).json({ error: 'Uploaded short link not found.' });
      return;
    }
    if (!vault.isOwnedByActor(file.ownerId, actor.uid, actor.email, file.ownerEmail) && !actor.isAdmin) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    await deleteFileFromStorage({
      vault,
      localVault: localStorageVault,
      storageProvider: file.storageProvider,
      storageKey: file.storageKey,
    });
    vault.deleteUploadedFileRecord(code);
    res.json({ ok: true });
  });

  app.get('/api/download/meta/:code', (req, res) => {
    const code = String(req.params.code || '').trim();
    const file = vault.getUploadedFileByCode(code);
    if (!file) {
      res.status(404).json({ error: 'Download short link not found.' });
      return;
    }
    const isExpired = Boolean(file.expiresAt && Date.parse(file.expiresAt) < Date.now());
    const storageSettings = vault.getStorageSettings();
    const websiteSettings = vault.getWebsiteSettings();
    res.json({
      shortCode: file.shortCode,
      fileId: file.fileId,
      fileName: file.originalName || file.sanitizedName,
      sanitizedName: file.sanitizedName,
      extension: file.extension,
      category: file.category,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
      sha256Prefix: file.sha256.slice(0, 16),
      scanStatus: file.scanStatus,
      scanDetails: file.scanDetails,
      status: isExpired ? 'expired' : file.status,
      hasPassword: file.hasPassword,
      expiresAt: file.expiresAt,
      downloadCount: file.downloadCount,
      countdownSeconds:
        storageSettings.downloadCountdownSeconds || websiteSettings.downloadCountdownSeconds || 10,
    });
  });

  app.post('/api/download/session', (req, res) => {
    const ip = getClientIp(req);
    if (!redirectEngine.checkRateLimit(ip)) {
      res.status(429).json({ error: 'Too many download requests. Please wait a minute.' });
      return;
    }
    const { shortCode, password } = req.body || {};
    const file = vault.getUploadedFileByCode(String(shortCode || '').trim());
    if (!file) {
      res.status(404).json({ error: 'Download short link not found.' });
      return;
    }
    if (file.scanStatus === 'quarantined' || file.status === 'quarantined') {
      res.status(403).json({ error: 'This file has been quarantined for safety review.' });
      return;
    }
    if (file.status !== 'active') {
      res.status(403).json({ error: `This download link is currently ${file.status}.` });
      return;
    }
    if (file.expiresAt && Date.parse(file.expiresAt) < Date.now()) {
      res.status(410).json({ error: 'This download short link has expired.' });
      return;
    }
    if (file.hasPassword) {
      const storedHash = (file as UploadedFileRecord & { passwordHash?: string }).passwordHash || '';
      if (!password || !verifyLinkPassword(String(password), storedHash)) {
        res.status(403).json({ error: 'Incorrect download password.' });
        return;
      }
    }

    const waitSeconds =
      vault.getStorageSettings().downloadCountdownSeconds ||
      vault.getWebsiteSettings().downloadCountdownSeconds ||
      10;

    const adSettings = vault.getAdSettings();
    const proxyDetected = detectProxyTraffic(req.headers as Record<string, string | string[] | undefined>);
    const dailyCapExceeded = vault.hasReachedDailyClickCap(ip);
    const cooldownExceeded = vault.isWithinClickCooldown(ip, file.shortCode);
    const cooldownMinutes = adSettings.replayWindowMinutes || 15;

    const session = redirectEngine.issueSession({
      shortCode: file.shortCode,
      ownerId: file.ownerId,
      destinationUrl: `https://linkearn.local/download/${file.shortCode}`,
      ip,
      userAgent: String(req.headers['user-agent'] || ''),
      requiredWaitSeconds: waitSeconds,
      blockProxyTraffic: adSettings.blockProxyTraffic,
      proxyDetected,
      dailyCapExceeded,
      cooldownExceeded,
      cooldownMinutes,
    });

    res.json(session);
  });

  app.post('/api/download/unlock', (req, res) => {
    const { sessionToken } = req.body || {};
    if (typeof sessionToken !== 'string') {
      res.status(400).json({ error: 'sessionToken is required.' });
      return;
    }
    const result = redirectEngine.completeSession({ sessionToken });
    if (!result.ok) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }

    const decodedSession = verifySignedToken<{
      sessionId: string;
      shortCode: string;
      ownerId: string;
      isEligible: boolean;
      fraudReason: string | null;
    }>(sessionToken);

    if (!decodedSession) {
      res.status(400).json({ error: 'Invalid session token.' });
      return;
    }

    if (usedUnlockSessionIds.has(decodedSession.sessionId)) {
      res.status(409).json({ error: 'Download unlock already completed for this session.' });
      return;
    }
    usedUnlockSessionIds.add(decodedSession.sessionId);

    const file = vault.getUploadedFileByCode(decodedSession.shortCode);
    if (!file || file.status !== 'active' || file.scanStatus === 'quarantined') {
      res.status(403).json({ error: 'File unavailable for download.' });
      return;
    }

    const clientIp = getClientIp(req);
    const ua = String(req.headers['user-agent'] || '');
    const device = /mobile|android|iphone/i.test(ua)
      ? 'Mobile'
      : /ipad|tablet/i.test(ua)
      ? 'Tablet'
      : 'Desktop';
    const browser = /edg/i.test(ua)
      ? 'Edge'
      : /firefox/i.test(ua)
        ? 'Firefox'
        : /safari/i.test(ua) && !/chrome/i.test(ua)
          ? 'Safari'
          : /chrome/i.test(ua)
            ? 'Chrome'
            : 'Other';
    const baseStatus: 'valid' | 'duplicate' | 'bot_blocked' = decodedSession.isEligible
      ? 'valid'
      : /bot|headless|proxy|anonymizer/i.test(decodedSession.fraudReason || '')
      ? 'bot_blocked'
      : 'duplicate';

    const creditOutcome = vault.recordFileDownloadCredit({
      shortCode: file.shortCode,
      fileId: file.fileId,
      ownerId: file.ownerId,
      status: baseStatus,
      reason: decodedSession.fraudReason || 'Verified download unlocked after countdown',
      device,
      browser,
      country: String(req.headers['cf-ipcountry'] || 'IN').slice(0, 2).toUpperCase(),
      ip: clientIp,
      eventId: `dl_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      enforceCooldown: true,
    });

    const downloadNonce = crypto.randomBytes(12).toString('hex');
    const downloadToken = signPayload({
      type: 'signed_download',
      shortCode: file.shortCode,
      fileId: file.fileId,
      nonce: downloadNonce,
      expiresAt: Date.now() + 5 * 60_000,
    });

    res.json({
      ok: true,
      downloadUrl: `/api/download/file/${encodeURIComponent(downloadToken)}`,
      fileName: file.originalName || file.sanitizedName,
      sanitizedName: file.sanitizedName,
      expiresInSeconds: 300,
      rewardCredited: creditOutcome.earnedPaise > 0,
      creditedPaise: creditOutcome.earnedPaise,
      rewardStatus: creditOutcome.recordedStatus,
    });
  });

  app.get('/api/download/file/:token', async (req, res) => {
    const token = String(req.params.token || '');
    const payload = verifySignedToken<{
      type: string;
      shortCode: string;
      fileId: string;
      nonce: string;
      expiresAt: number;
    }>(token);

    if (!payload || payload.type !== 'signed_download') {
      res.status(400).json({ error: 'Invalid download token.' });
      return;
    }
    if (Date.now() > payload.expiresAt) {
      res.status(410).json({ error: 'Signed download link expired. Please refresh /d/' + payload.shortCode });
      return;
    }
    if (usedDownloadTokens.has(payload.nonce)) {
      res.status(409).json({ error: 'Download token already consumed.' });
      return;
    }

    const file = vault.getUploadedFileByCode(payload.shortCode);
    if (!file || file.fileId !== payload.fileId || file.status !== 'active' || file.scanStatus === 'quarantined') {
      res.status(404).json({ error: 'File no longer available.' });
      return;
    }

    try {
      const stream = await streamFileFromStorage({
        vault,
        localVault: localStorageVault,
        storageProvider: file.storageProvider,
        storageKey: file.storageKey,
      });
      usedDownloadTokens.add(payload.nonce);
      res.setHeader('Content-Type', file.mimeType || 'application/octet-stream');
      res.setHeader(
        'Content-Disposition',
        formatContentDispositionAttachment(file.originalName, file.sanitizedName)
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      stream.pipe(res);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to stream file from storage.',
      });
    }
  });

  // ==========================================
  // Dedicated Admin One-Time Setup & Auth
  // ==========================================
  app.get('/api/admin/setup/status', (_req, res) => {
    res.json({
      ...vault.getSetupStatus(),
      envBootstrapActive: Boolean(envAdminUsername && envAdminEmail && envAdminPassword),
    });
  });

  app.post('/api/admin/setup', (req, res) => {
    const { name, username, email, password, confirmPassword, setupToken } = req.body || {};
    const result = vault.completeOneTimeAdminSetup({
      name: String(name || ''),
      username: typeof username === 'string' ? username : undefined,
      email: String(email || ''),
      password: String(password || ''),
      confirmPassword: String(confirmPassword || ''),
      setupToken: typeof setupToken === 'string' ? setupToken : undefined,
    });
    if (!result.ok) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }
    res.status(201).json({ ok: true, admin: result.admin });
  });

  app.post('/api/admin/login', (req, res) => {
    const { username, email, password, totpCode } = req.body || {};
    const result = vault.authenticateAdmin({
      username: String(username || ''),
      email: String(email || ''),
      password: String(password || ''),
      totpCode: typeof totpCode === 'string' ? totpCode : undefined,
      ip: getClientIp(req),
      userAgent: String(req.headers['user-agent'] || ''),
    });

    if (result.requiresTwoFactor) {
      res.status(200).json({
        ok: false,
        requiresTwoFactor: true,
        error: result.error,
      });
      return;
    }
    if (!result.ok || !result.sessionToken) {
      res.status(result.statusCode).json({
        error: result.error,
      });
      return;
    }

    setSessionCookie(req, res, ADMIN_SESSION_COOKIE, result.sessionToken, 43200);
    res.json({
      ok: true,
      admin: result.admin,
      sessionId: result.sessionId,
      sessionToken: result.sessionToken,
    });
  });

  app.post('/api/admin/google-login', async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Firebase Google ID token is required.' });
      return;
    }
    try {
      const decoded = await adminAuth.verifyIdToken(authHeader.slice('Bearer '.length).trim());
      const result = vault.authenticateAdminByVerifiedGoogle({
        email: String(decoded.email || ''),
        emailVerified: Boolean(decoded.email_verified),
        name: decoded.name || undefined,
        ip: getClientIp(req),
        userAgent: String(req.headers['user-agent'] || ''),
      });
      if (!result.ok || !result.sessionToken || !result.admin) {
        res.status(result.statusCode).json({ error: result.error || 'Admin access denied.' });
        return;
      }
      setSessionCookie(req, res, ADMIN_SESSION_COOKIE, result.sessionToken, 43200);
      res.json({
        ok: true,
        admin: result.admin,
        sessionId: result.sessionId,
        sessionToken: result.sessionToken,
      });
    } catch {
      res.status(401).json({ error: 'Invalid or expired Google authentication token.' });
    }
  });

  app.get('/api/admin/google-admin-emails', requireAdminAccess, requirePermission('staff:manage'), (_req, res) => {
    res.json({ ok: true, emails: vault.getAuthorizedGoogleAdminEmails() });
  });

  app.put('/api/admin/google-admin-emails', requireAdminAccess, requirePermission('staff:manage'), (req: AuthRequest, res) => {
    const actor = getActorIdentity(req);
    const rawEmails = Array.isArray(req.body?.emails)
      ? req.body.emails
      : String(req.body?.emails || '')
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean);
    const result = vault.updateAuthorizedGoogleAdminEmails(rawEmails, actor.uid, actor.email);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true, emails: result.emails });
  });

  // ==========================================
  // No-Code Google OAuth 2.0 Admin Config & Auth Endpoints
  // ==========================================
  const resolvePublicOrigin = (req: express.Request): string => {
    const hostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim();
    const protoHeader = String(req.headers['x-forwarded-proto'] || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const originHeader = String(req.headers.origin || '').trim();
    if (hostHeader) {
      const isLocal = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(hostHeader);
      const proto =
        protoHeader === 'https' || protoHeader === 'http'
          ? protoHeader
          : isLocal
            ? originHeader.startsWith('https://')
              ? 'https'
              : 'http'
            : 'https';
      return `${proto}://${hostHeader}`;
    }
    return process.env.APP_URL?.replace(/\/$/, '') || 'http://localhost:3000';
  };

  const renderOAuthPopupHtml = (payload: Record<string, unknown>, targetOrigin: string): string => {
    const safePayloadJson = JSON.stringify(payload)
      .replace(/</g, '\\u003c')
      .replace(/>/g, '\\u003e')
      .replace(/&/g, '\\u0026')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');
    const safeOriginJson = JSON.stringify(targetOrigin)
      .replace(/</g, '\\u003c')
      .replace(/>/g, '\\u003e')
      .replace(/&/g, '\\u0026');
    const ok = Boolean(payload.ok);
    const title = ok ? 'Sign-in Complete' : 'Google Sign-In Error';
    const message = ok
      ? 'Signed in with Google. Closing window...'
      : String(payload.error || 'Unable to complete Google sign-in.');
    const safeText = message
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><title>${title}</title></head>
<body style="font-family:system-ui,-apple-system,sans-serif;background:#0f172a;color:#f8fafc;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center;">
  <div style="max-width:420px;background:#1e293b;border:1px solid #334155;border-radius:16px;padding:24px;">
    <h1 style="font-size:18px;margin:0 0 8px;">${title}</h1>
    <p style="font-size:14px;color:#cbd5e1;margin:0 0 16px;">${safeText}</p>
    <script>
      (function () {
        var payload = ${safePayloadJson};
        var targetOrigin = ${safeOriginJson};
        try {
          if (window.opener && !window.opener.closed) {
            window.opener.postMessage(payload, targetOrigin);
          }
        } catch (e) {}
        setTimeout(function () { window.close(); }, 180);
      })();
    </script>
  </div>
</body>
</html>`;
  };

  app.get('/api/auth/google/url', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const publicCfg = vault.getPublicGoogleAuthConfig();
    if (!publicCfg.enabled || publicCfg.mode !== 'oauth_active') {
      res.status(403).json({
        error:
          publicCfg.mode === 'disabled'
            ? 'Continue with Google is currently disabled by the site administrator.'
            : 'No-code Google OAuth is not configured yet.',
      });
      return;
    }
    const creds = vault.getGoogleAuthCredentials();
    if (!creds) {
      res.status(503).json({ error: 'Google OAuth credentials are missing or invalid.' });
      return;
    }

    const origin = resolvePublicOrigin(req);
    const { redirectUri } = resolveEffectiveGoogleRedirectUri({
      customRedirectUri: creds.redirectUri,
      envRedirectUri: process.env.GOOGLE_OAUTH_REDIRECT_URI,
      requestOrigin: origin,
    });
    const referralCode =
      typeof req.query.referralCode === 'string'
        ? req.query.referralCode.trim().toUpperCase().slice(0, 24)
        : '';

    const state = signPayload({
      type: 'google_oauth_state',
      nonce: crypto.randomBytes(12).toString('hex'),
      redirectUri,
      origin,
      referralCode,
      expiresAt: Date.now() + 10 * 60_000,
    });

    const params = new URLSearchParams({
      client_id: creds.clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      access_type: 'online',
      prompt: 'select_account',
      state,
    });

    res.json({
      ok: true,
      url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
      redirectUri,
    });
  });

  app.get(['/api/auth/google/callback', '/api/auth/google/callback/'], async (req, res) => {
    const fallbackOrigin = resolvePublicOrigin(req);
    const oauthErr = typeof req.query.error === 'string' ? req.query.error : '';
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const rawState = typeof req.query.state === 'string' ? req.query.state : '';

    const verifiedState = verifySignedToken<{
      type: string;
      nonce: string;
      redirectUri: string;
      origin: string;
      referralCode?: string;
      expiresAt: number;
    }>(rawState);

    const targetOrigin = verifiedState?.origin || fallbackOrigin;

    if (oauthErr) {
      res.status(400).send(
        renderOAuthPopupHtml(
          {
            type: 'LE_GOOGLE_OAUTH_RESULT',
            ok: false,
            error:
              oauthErr === 'access_denied'
                ? 'Google sign-in was cancelled.'
                : `Google OAuth error: ${oauthErr}`,
          },
          targetOrigin
        )
      );
      return;
    }

    if (
      !verifiedState ||
      verifiedState.type !== 'google_oauth_state' ||
      Date.now() > verifiedState.expiresAt ||
      !code
    ) {
      res.status(400).send(
        renderOAuthPopupHtml(
          {
            type: 'LE_GOOGLE_OAUTH_RESULT',
            ok: false,
            error: 'Invalid or expired Google OAuth verification state. Please try again.',
          },
          targetOrigin
        )
      );
      return;
    }

    const creds = vault.getGoogleAuthCredentials();
    if (!creds || !creds.enabled) {
      res.status(403).send(
        renderOAuthPopupHtml(
          {
            type: 'LE_GOOGLE_OAUTH_RESULT',
            ok: false,
            error: 'Google OAuth sign-in is disabled or not configured.',
          },
          targetOrigin
        )
      );
      return;
    }

    try {
      const effectiveCallbackRedirectUri =
        verifiedState.redirectUri ||
        resolveEffectiveGoogleRedirectUri({
          customRedirectUri: creds.redirectUri,
          envRedirectUri: process.env.GOOGLE_OAUTH_REDIRECT_URI,
          requestOrigin: fallbackOrigin,
        }).redirectUri;

      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: creds.clientId,
          client_secret: creds.clientSecret,
          redirect_uri: effectiveCallbackRedirectUri,
          grant_type: 'authorization_code',
        }),
      });

      const tokenData = (await tokenRes.json().catch(() => ({}))) as {
        access_token?: string;
        error?: string;
        error_description?: string;
      };

      if (!tokenRes.ok || !tokenData.access_token) {
        res.status(400).send(
          renderOAuthPopupHtml(
            {
              type: 'LE_GOOGLE_OAUTH_RESULT',
              ok: false,
              error:
                tokenData.error_description ||
                tokenData.error ||
                'Failed to exchange Google authorization code.',
            },
            targetOrigin
          )
        );
        return;
      }

      const profileRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      const profile = (await profileRes.json().catch(() => ({}))) as {
        sub?: string;
        email?: string;
        email_verified?: boolean;
        name?: string;
        picture?: string;
      };

      if (!profileRes.ok || !profile.sub || !profile.email) {
        res.status(400).send(
          renderOAuthPopupHtml(
            {
              type: 'LE_GOOGLE_OAUTH_RESULT',
              ok: false,
              error: 'Unable to retrieve verified Google profile information.',
            },
            targetOrigin
          )
        );
        return;
      }

      const authOutcome = vault.authenticateOrSyncGoogleOAuthUser({
        googleSub: String(profile.sub),
        email: String(profile.email),
        emailVerified: Boolean(profile.email_verified),
        fullName: String(profile.name || profile.email.split('@')[0] || 'Publisher'),
        avatarUrl: typeof profile.picture === 'string' ? profile.picture : undefined,
        referralCode: verifiedState.referralCode,
        ip: getClientIp(req),
        userAgent: String(req.headers['user-agent'] || ''),
      });

      if (!authOutcome.ok) {
        res.status(authOutcome.statusCode).send(
          renderOAuthPopupHtml(
            {
              type: 'LE_GOOGLE_OAUTH_RESULT',
              ok: false,
              error: authOutcome.error || 'Google sign-in rejected.',
            },
            targetOrigin
          )
        );
        return;
      }

      if (authOutcome.isAdmin && authOutcome.adminSessionToken && authOutcome.admin) {
        clearSessionCookie(req, res, USER_SESSION_COOKIE);
        setSessionCookie(req, res, ADMIN_SESSION_COOKIE, authOutcome.adminSessionToken, 43200);
        res.send(
          renderOAuthPopupHtml(
            {
              type: 'LE_GOOGLE_OAUTH_RESULT',
              ok: true,
              isAdmin: true,
              role: 'ADMIN',
              redirectTo: '/admin/dashboard',
              admin: authOutcome.admin,
              adminSessionToken: authOutcome.adminSessionToken,
            },
            targetOrigin
          )
        );
        return;
      }

      if (authOutcome.sessionToken && authOutcome.user) {
        clearSessionCookie(req, res, ADMIN_SESSION_COOKIE);
        setSessionCookie(req, res, USER_SESSION_COOKIE, authOutcome.sessionToken, 30 * 24 * 3600);
        res.send(
          renderOAuthPopupHtml(
            {
              type: 'LE_GOOGLE_OAUTH_RESULT',
              ok: true,
              isAdmin: false,
              role: 'USER',
              redirectTo: '/user/dashboard',
              user: authOutcome.user,
              sessionToken: authOutcome.sessionToken,
              wallet: vault.getUserWallet(authOutcome.user.id),
            },
            targetOrigin
          )
        );
        return;
      }

      res.status(500).send(
        renderOAuthPopupHtml(
          {
            type: 'LE_GOOGLE_OAUTH_RESULT',
            ok: false,
            error: 'Session initialization failed after Google authentication.',
          },
          targetOrigin
        )
      );
    } catch {
      res.status(500).send(
        renderOAuthPopupHtml(
          {
            type: 'LE_GOOGLE_OAUTH_RESULT',
            ok: false,
            error: 'Network failure communicating with Google OAuth.',
          },
          targetOrigin
        )
      );
    }
  });

  app.get('/api/admin/google-oauth', requireAdminAccess, requirePermission('integrations:read'), (_req, res) => {
    const envUriCheck = validateGoogleOAuthRedirectUri(process.env.GOOGLE_OAUTH_REDIRECT_URI);
    res.json({
      ok: true,
      googleOAuth: {
        ...vault.getGoogleAuthAdminView(),
        envRedirectUri: envUriCheck.valid ? envUriCheck.normalized : '',
      },
    });
  });

  app.put('/api/admin/google-oauth', requireAdminAccess, requirePermission('integrations:write'), (req: AuthRequest, res) => {
    const actor = getActorIdentity(req);
    const { enabled, clientId, clientSecret, redirectUri } = req.body || {};
    const result = vault.updateGoogleAuthSettings(
      {
        enabled: Boolean(enabled),
        clientId: String(clientId || ''),
        clientSecret: typeof clientSecret === 'string' ? clientSecret : undefined,
        redirectUri: typeof redirectUri === 'string' ? redirectUri : undefined,
      },
      actor.uid,
      actor.email
    );
    if (!result.ok || !result.view) {
      res.status(400).json({ error: result.error || 'Invalid Google OAuth settings.' });
      return;
    }
    const envUriCheck = validateGoogleOAuthRedirectUri(process.env.GOOGLE_OAUTH_REDIRECT_URI);
    res.json({
      ok: true,
      googleOAuth: {
        ...result.view,
        envRedirectUri: envUriCheck.valid ? envUriCheck.normalized : '',
      },
      publicGoogleAuth: vault.getPublicGoogleAuthConfig(),
    });
  });

  app.post('/api/admin/logout', (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    const cookieToken = cookies[ADMIN_SESSION_COOKIE];
    if (cookieToken) {
      const verified = vault.verifyAdminSessionToken(cookieToken);
      if (verified) {
        vault.revokeAdminSession(verified.session.sessionId, verified.admin);
      }
    }
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const bearerToken = authHeader.slice('Bearer '.length).trim();
      const verified = vault.verifyAdminSessionToken(bearerToken);
      if (verified) {
        vault.revokeAdminSession(verified.session.sessionId, verified.admin);
      }
    }
    clearSessionCookie(req, res, ADMIN_SESSION_COOKIE);
    res.json({ ok: true });
  });

  app.get('/api/admin/me', (req: AuthRequest, res) => {
    const cookies = parseCookies(req.headers.cookie);
    const cookieToken = cookies[ADMIN_SESSION_COOKIE];
    if (cookieToken) {
      const verified = vault.verifyAdminSessionToken(cookieToken);
      if (verified) {
        res.json({
          ok: true,
          authenticated: true,
          admin: verified.admin,
          sessionId: verified.session.sessionId,
        });
        return;
      }
    }
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const bearerToken = authHeader.slice('Bearer '.length).trim();
      const verified = vault.verifyAdminSessionToken(bearerToken);
      if (verified) {
        res.json({
          ok: true,
          authenticated: true,
          admin: verified.admin,
          sessionId: verified.session.sessionId,
        });
        return;
      }
    }
    res.json({
      ok: false,
      authenticated: false,
      admin: null,
      sessionId: null,
    });
  });

  app.post('/api/admin/change-password', requireAdminAccess, (req: AuthRequest, res) => {
    const admin = req.vaultAdmin!;
    if (!req.adminSessionId) {
      res.status(400).json({
        error: 'Password changes apply to vault administrator sessions.',
      });
      return;
    }
    const { currentPassword, newPassword } = req.body || {};
    const result = vault.changeAdminPassword({
      adminId: admin.id,
      currentPassword: String(currentPassword || ''),
      newPassword: String(newPassword || ''),
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true });
  });

  app.put('/api/admin/account', requireAdminAccess, (req: AuthRequest, res) => {
    const admin = req.vaultAdmin!;
    if (!req.adminSessionId) {
      res.status(400).json({ error: 'Profile updates apply to vault administrator sessions.' });
      return;
    }
    const { name, email } = req.body || {};
    const result = vault.updateAdminAccountProfile({
      adminId: admin.id,
      name: typeof name === 'string' ? name : undefined,
      email: typeof email === 'string' ? email : undefined,
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true, admin: result.admin });
  });

  app.post('/api/admin/2fa/generate', requireAdminAccess, (req: AuthRequest, res) => {
    const admin = req.vaultAdmin!;
    const secret = generateTotpSecret();
    pendingTwoFactorSecrets.set(admin.id, secret);
    res.json({
      secret,
      otpauthUri: buildOtpAuthUri(admin.email, secret),
    });
  });

  app.post('/api/admin/2fa/enable', requireAdminAccess, (req: AuthRequest, res) => {
    const admin = req.vaultAdmin!;
    const pending = pendingTwoFactorSecrets.get(admin.id);
    const { code } = req.body || {};
    if (!pending) {
      res.status(400).json({ error: 'Generate a 2FA secret first.' });
      return;
    }
    if (!verifyTotpCode(pending, String(code || ''))) {
      res.status(400).json({ error: 'Invalid 6-digit authenticator code.' });
      return;
    }
    vault.configureAdminTotp({ adminId: admin.id, secret: pending, enabled: true });
    pendingTwoFactorSecrets.delete(admin.id);
    res.json({ ok: true, twoFactorEnabled: true });
  });

  app.post('/api/admin/2fa/disable', requireAdminAccess, (req: AuthRequest, res) => {
    const admin = req.vaultAdmin!;
    vault.configureAdminTotp({ adminId: admin.id, enabled: false });
    res.json({ ok: true, twoFactorEnabled: false });
  });

  app.get('/api/admin/sessions', requireAdminAccess, (req: AuthRequest, res) => {
    res.json({ sessions: vault.listAdminSessions(req.adminSessionId) });
  });

  app.delete('/api/admin/sessions/:sessionId', requireAdminAccess, (req: AuthRequest, res) => {
    const ok = vault.revokeAdminSession(String(req.params.sessionId || ''), req.vaultAdmin);
    if (!ok) {
      res.status(404).json({ error: 'Session not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // ==========================================
  // Admin Dashboard Data & Moderation APIs
  // ==========================================
  app.get('/api/admin/overview', requireAdminAccess, requirePermission('overview:read'), (_req, res) => {
    const uploads = vault.listUploadedFiles();
    const downloads = vault.listDownloadEvents();
    const totalStorageBytes = uploads.reduce((sum, u) => sum + u.sizeBytes, 0);
    const integrations = vault.listIntegrations();
    res.json({
      uploadsCount: uploads.length,
      activeUploadsCount: uploads.filter((u) => u.status === 'active').length,
      quarantinedUploadsCount: uploads.filter((u) => u.scanStatus === 'quarantined').length,
      totalStorageBytes,
      totalDownloadsCount: downloads.length,
      validDownloadsCount: downloads.filter((d) => d.status === 'valid').length,
      blockedDownloadsCount: downloads.filter((d) => d.status !== 'valid').length,
      integrationsCount: integrations.length,
      healthyIntegrationsCount: integrations.filter((i) => i.enabled && i.lastTestStatus === 'ok').length,
      webhookEventsCount: vault.listWebhookEvents().length,
      recentAuditLogs: vault.listAuditLogs().slice(0, 20),
      recentLoginAttempts: vault.listLoginAttempts().slice(0, 20),
      adminAccounts: vault.listAdminAccounts(),
      migrations: vault.getMigrationStatus(),
    });
  });

  app.post('/api/admin/staff', requireAdminAccess, requirePermission('staff:manage'), (req: AuthRequest, res) => {
    const actor = getActorIdentity(req);
    const { name, username, email, password, role } = req.body || {};
    const result = vault.createStaffAdminAccount({
      name: String(name || ''),
      username: typeof username === 'string' ? username : undefined,
      email: String(email || ''),
      password: String(password || ''),
      role: role || 'viewer',
      actorId: actor.uid,
      actorEmail: actor.email,
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ ok: true, admin: result.admin });
  });

  app.patch('/api/admin/staff/:adminId', requireAdminAccess, requirePermission('staff:manage'), (req: AuthRequest, res) => {
    const actor = getActorIdentity(req);
    const targetAdminId = String(req.params.adminId || '').trim();
    const { role, active } = req.body || {};
    const result = vault.updateStaffAdmin({
      targetAdminId,
      role,
      active: typeof active === 'boolean' ? active : undefined,
      actorId: actor.uid,
      actorEmail: actor.email,
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true, admin: result.admin });
  });

  app.get('/api/admin/uploads', requireAdminAccess, requirePermission('uploads:read'), (_req, res) => {
    const files = vault.listUploadedFiles().map((f) => {
      const clean = { ...f } as UploadedFileRecord & { passwordHash?: string };
      delete clean.passwordHash;
      return clean;
    });
    res.json({ files });
  });

  app.post('/api/admin/uploads/:shortCode/moderate', requireAdminAccess, requirePermission('uploads:write'), async (req: AuthRequest, res) => {
    const code = String(req.params.shortCode || '').trim();
    const action = String(req.body?.action || '').trim();
    const file = vault.getUploadedFileByCode(code);
    if (!file) {
      res.status(404).json({ error: 'Uploaded file not found.' });
      return;
    }
    const actor = getActorIdentity(req);

    if (action === 'delete') {
      await deleteFileFromStorage({
        vault,
        localVault: localStorageVault,
        storageProvider: file.storageProvider,
        storageKey: file.storageKey,
      });
      vault.deleteUploadedFileRecord(code);
      vault.appendAuditLog({
        actorId: actor.uid,
        actorEmail: actor.email,
        action: 'upload_deleted',
        targetType: 'uploaded_file',
        targetId: code,
        summary: `Deleted uploaded file "${file.sanitizedName}" (/d/${code})`,
      });
      res.json({ ok: true });
      return;
    }

    if (action === 'quarantine') {
      file.scanStatus = 'quarantined';
      file.status = 'quarantined';
    } else if (action === 'approve_safe') {
      file.scanStatus = 'clean';
      file.status = 'active';
    } else if (action === 'disable') {
      file.status = 'disabled';
    } else if (action === 'enable') {
      file.status = 'active';
    } else {
      res.status(400).json({ error: 'Invalid moderation action.' });
      return;
    }

    file.updatedAt = new Date().toISOString();
    vault.saveUploadedFileRecord(file);
    vault.appendAuditLog({
      actorId: actor.uid,
      actorEmail: actor.email,
      action: `upload_${action}`,
      targetType: 'uploaded_file',
      targetId: code,
      summary: `Moderation "${action}" applied to "${file.sanitizedName}" (/d/${code})`,
    });
    res.json({ ok: true, file });
  });

  app.get('/api/admin/downloads', requireAdminAccess, requirePermission('uploads:read'), (_req, res) => {
    res.json({ events: vault.listDownloadEvents() });
  });

  // ==========================================
  // Centralized API & Integration Manager
  // ==========================================
  app.get('/api/admin/integrations', requireAdminAccess, requirePermission('integrations:read'), (_req, res) => {
    res.json({
      integrations: vault.listIntegrations(),
      healthLogs: vault.listIntegrationHealthLogs(50),
      catalog: INTEGRATION_PROVIDER_CATALOG,
    });
  });

  app.get('/api/admin/integrations/health-logs', requireAdminAccess, requirePermission('integrations:read'), (_req, res) => {
    res.json({ logs: vault.listIntegrationHealthLogs(100) });
  });

  app.post('/api/admin/integrations', requireAdminAccess, requirePermission('integrations:write'), (req: AuthRequest, res) => {
    const actor = getActorIdentity(req);
    const { id, category, providerId, name, enabled, environment, publicConfig, secrets } = req.body || {};
    if (!category || !providerId || !name) {
      res.status(400).json({ error: 'category, providerId, and name are required.' });
      return;
    }

    const existing = typeof id === 'string' && id ? vault.getIntegrationDecrypted(id) : null;
    const cleanPublicConfig =
      typeof publicConfig === 'object' && publicConfig ? (publicConfig as Record<string, string>) : {};
    const cleanSecrets =
      typeof secrets === 'object' && secrets ? (secrets as Record<string, string>) : {};

    const validation = validateIntegrationPayload({
      providerId: String(providerId),
      category,
      name: String(name).trim(),
      publicConfig: cleanPublicConfig,
      secretUpdates: cleanSecrets,
      hasExistingSecretKeys: existing ? Object.keys(existing.config.maskedSecrets) : [],
    });
    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const saved = vault.upsertIntegration({
      id: typeof id === 'string' && id ? id : undefined,
      category,
      providerId: String(providerId),
      name: String(name).trim(),
      enabled: Boolean(enabled),
      environment: environment === 'live' ? 'live' : 'test',
      publicConfig: cleanPublicConfig,
      secretUpdates: cleanSecrets,
      actorId: actor.uid,
      actorEmail: actor.email,
    });

    res.json({ ok: true, integration: saved });
  });

  app.patch('/api/admin/integrations/:id/toggle', requireAdminAccess, requirePermission('integrations:write'), (req: AuthRequest, res) => {
    const actor = getActorIdentity(req);
    const enabled = Boolean(req.body?.enabled);
    const updated = vault.toggleIntegrationEnabled(
      String(req.params.id || ''),
      enabled,
      actor.uid,
      actor.email
    );
    if (!updated) {
      res.status(404).json({ error: 'Integration configuration not found.' });
      return;
    }
    res.json({ ok: true, integration: updated });
  });

  app.post('/api/admin/integrations/:id/rotate', requireAdminAccess, requirePermission('integrations:write'), (req: AuthRequest, res) => {
    const actor = getActorIdentity(req);
    const { secrets, autoGenerateKeys } = req.body || {};
    const result = vault.rotateIntegrationSecrets({
      id: String(req.params.id || ''),
      secretUpdates: typeof secrets === 'object' && secrets ? secrets : {},
      autoGenerateKeys: Array.isArray(autoGenerateKeys) ? autoGenerateKeys.map(String) : undefined,
      actorId: actor.uid,
      actorEmail: actor.email,
    });
    if (!result.ok) {
      res.status(result.error === 'Integration not found.' ? 404 : 400).json({ error: result.error });
      return;
    }
    res.json({ ok: true, integration: result.integration });
  });

  app.delete('/api/admin/integrations/:id', requireAdminAccess, requirePermission('integrations:write'), (req: AuthRequest, res) => {
    const actor = getActorIdentity(req);
    const ok = vault.deleteIntegration(String(req.params.id || ''), actor.uid, actor.email);
    if (!ok) {
      res.status(404).json({ error: 'Integration configuration not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/admin/integrations/:id/test', requireAdminAccess, requirePermission('integrations:write'), async (req: AuthRequest, res) => {
    const id = String(req.params.id || '');
    const record = vault.getIntegrationDecrypted(id);
    if (!record) {
      res.status(404).json({ error: 'Integration not found.' });
      return;
    }

    const startedAt = Date.now();
    const { config, secrets } = record;
    let testResult: { ok: boolean; detail: string } = {
      ok: false,
      detail: 'No verification runner implemented for this provider.',
    };

    if (
      ['cloudflare_r2', 'amazon_s3', 'backblaze_b2', 'supabase_storage'].includes(config.providerId)
    ) {
      testResult = await testCloudStorageConnection(config.providerId, config.publicConfig, secrets);
    } else if (['smtp', 'resend', 'sendgrid', 'mailgun'].includes(config.providerId)) {
      testResult = await testAndOptionallySendEmail({
        providerId: config.providerId,
        publicConfig: config.publicConfig,
        secrets,
        testRecipient:
          typeof req.body?.testRecipient === 'string' ? req.body.testRecipient : undefined,
      });
    } else if (config.providerId === 'google_adsense') {
      const pubId = (config.publicConfig.publisherId || '').trim();
      const slotId = (config.publicConfig.slotId || '').trim();
      testResult =
        /^ca-pub-\d{10,20}$/.test(pubId) && /^\d{6,16}$/.test(slotId)
          ? { ok: true, detail: `Publisher ID ${pubId} and Slot ${slotId} format validated.` }
          : { ok: false, detail: 'Valid ca-pub-... Publisher ID and numeric Slot ID required.' };
    } else if (config.providerId === 'adsterra' || config.providerId === 'monetag') {
      const pubId = (config.publicConfig.publisherId || '').trim();
      const zoneId = (config.publicConfig.zoneId || '').trim();
      const hasSecret = (secrets.webhookSecret || '').length >= 16;
      testResult =
        pubId && zoneId && hasSecret
          ? {
              ok: true,
              detail: `${config.providerId} Publisher "${pubId}", Zone "${zoneId}", and HMAC webhook secret verified.`,
            }
          : {
              ok: false,
              detail: 'Publisher ID, Zone ID, and a 16+ char Webhook Secret are required.',
            };
    } else if (config.providerId === 'custom_ad_partner') {
      testResult =
        (secrets.webhookSecret || '').length >= 16
          ? { ok: true, detail: 'HMAC-SHA256 webhook secret configured (16+ chars).' }
          : { ok: false, detail: 'Webhook secret must be at least 16 characters.' };
    } else if (config.providerId === 'razorpay') {
      const keyId = (config.publicConfig.keyId || '').trim();
      const keySecret = (secrets.keySecret || '').trim();
      if (!keyId || !keySecret) {
        testResult = { ok: false, detail: 'Razorpay Key ID and Key Secret are required.' };
      } else {
        try {
          const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
          const r = await fetch('https://api.razorpay.com/v1/payments?count=1', {
            headers: { Authorization: `Basic ${auth}` },
          });
          testResult = r.ok
            ? { ok: true, detail: 'Razorpay API credentials authenticated successfully.' }
            : { ok: false, detail: `Razorpay API returned HTTP ${r.status}.` };
        } catch (err) {
          testResult = {
            ok: false,
            detail: err instanceof Error ? err.message : 'Razorpay network check failed.',
          };
        }
      }
    } else if (config.providerId === 'cashfree') {
      const clientId = (config.publicConfig.clientId || '').trim();
      const clientSecret = (secrets.clientSecret || '').trim();
      if (!clientId || clientSecret.length < 8) {
        testResult = { ok: false, detail: 'Cashfree Client ID and Client Secret are required.' };
      } else {
        const base =
          config.environment === 'live'
            ? 'https://payout-api.cashfree.com/payout/v1/authorize'
            : 'https://payout-gamma.cashfree.com/payout/v1/authorize';
        try {
          const r = await fetch(base, {
            method: 'POST',
            headers: {
              'X-Client-Id': clientId,
              'X-Client-Secret': clientSecret,
            },
          });
          testResult = r.ok
            ? { ok: true, detail: `Cashfree Payouts (${config.environment}) authorized successfully.` }
            : { ok: false, detail: `Cashfree Payouts returned HTTP ${r.status}.` };
        } catch (err) {
          testResult = {
            ok: false,
            detail: err instanceof Error ? err.message : 'Cashfree network check failed.',
          };
        }
      }
    } else if (config.providerId === 'turnstile' || config.providerId === 'recaptcha') {
      testResult =
        (config.publicConfig.siteKey || '').length >= 8 && (secrets.secretKey || '').length >= 8
          ? { ok: true, detail: `${config.name} Site Key and encrypted Secret Key verified.` }
          : { ok: false, detail: 'Both Site Key and Secret Key are required.' };
    } else if (config.providerId === 'virustotal') {
      const apiKey = (secrets.apiKey || '').trim();
      if (apiKey.length < 16) {
        testResult = { ok: false, detail: 'Valid VirusTotal v3 API key required.' };
      } else {
        try {
          const r = await fetch(
            'https://www.virustotal.com/api/v3/files/44d88612fea8a8f36de82e1278abb02f',
            { headers: { 'x-apikey': apiKey } }
          );
          testResult = r.ok
            ? { ok: true, detail: 'VirusTotal v3 API key authenticated (EICAR lookup passed).' }
            : { ok: false, detail: `VirusTotal API returned HTTP ${r.status}.` };
        } catch (err) {
          testResult = {
            ok: false,
            detail: err instanceof Error ? err.message : 'VirusTotal API unreachable.',
          };
        }
      }
    } else if (config.providerId === 'google_analytics') {
      testResult = /^G-[A-Z0-9]{6,14}$/i.test((config.publicConfig.measurementId || '').trim())
        ? { ok: true, detail: 'GA4 Measurement ID format valid.' }
        : { ok: false, detail: 'GA4 Measurement ID must look like G-XXXXXXXXXX.' };
    } else if (config.providerId === 'plausible') {
      const dom = (config.publicConfig.domain || '').trim();
      testResult =
        dom.includes('.') && dom.length >= 4
          ? { ok: true, detail: `Plausible analytics configured for ${dom}.` }
          : { ok: false, detail: 'Valid site domain required for Plausible.' };
    } else if (config.providerId === 'custom_rest_api' || config.providerId === 'outbound_webhook') {
      const url = (config.publicConfig.baseUrl || config.publicConfig.targetUrl || '').trim();
      const check = validateDestinationUrl(url);
      if (!check.valid) {
        testResult = { ok: false, detail: check.reason || 'Valid HTTPS endpoint URL required.' };
      } else {
        try {
          const healthPath = (config.publicConfig.healthPath || '').trim();
          const target = healthPath ? `${url.replace(/\/$/, '')}${healthPath}` : url;
          const r = await fetch(target, {
            method: config.providerId === 'outbound_webhook' ? 'HEAD' : 'GET',
            headers: secrets.apiKey ? { Authorization: `Bearer ${secrets.apiKey}` } : {},
          });
          testResult = {
            ok: r.status < 500,
            detail: `Endpoint responded with HTTP ${r.status}.`,
          };
        } catch (err) {
          testResult = {
            ok: false,
            detail: err instanceof Error ? err.message : 'Endpoint unreachable.',
          };
        }
      }
    }

    const latencyMs = Math.max(1, Date.now() - startedAt);
    vault.recordIntegrationTestResult(id, testResult.ok, testResult.detail, latencyMs);
    res.json({ ok: testResult.ok, detail: testResult.detail, latencyMs });
  });

  app.post('/api/admin/webhooks/test', requireAdminAccess, requirePermission('integrations:write'), async (req: AuthRequest, res) => {
    const requestedId = String(req.body?.integrationId || '').trim();
    const webhookList = vault
      .listIntegrations()
      .filter((i) => i.providerId === 'outbound_webhook' && (requestedId ? i.id === requestedId : i.enabled));

    if (webhookList.length === 0) {
      res.status(404).json({
        ok: false,
        detail: 'No enabled Outbound Event Webhook integration found in API & Integrations.',
      });
      return;
    }

    const dec = vault.getIntegrationDecrypted(webhookList[0].id);
    if (!dec) {
      res.status(500).json({ ok: false, detail: 'Unable to load webhook configuration.' });
      return;
    }
    const targetUrl = (dec.config.publicConfig.targetUrl || '').trim();
    const secret = (dec.secrets.signingSecret || '').trim();
    const check = validateDestinationUrl(targetUrl);
    if (!check.valid) {
      res.status(400).json({ ok: false, detail: check.reason || 'Invalid webhook destination URL.' });
      return;
    }

    const payload = JSON.stringify({
      event: 'linkearn.webhook.test',
      timestamp: new Date().toISOString(),
      environment: dec.config.environment,
      integrationId: dec.config.id,
    });
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = crypto
      .createHmac('sha256', secret || 'linkearn-unconfigured')
      .update(`${ts}.${payload}`)
      .digest('hex');

    try {
      const r = await fetch(targetUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-LinkEarn-Timestamp': ts,
          'X-LinkEarn-Signature': `v1=${sig}`,
        },
        body: payload,
      });
      const ok = r.ok;
      vault.recordWebhookEvent({
        eventId: `wh_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
        provider: 'outbound_webhook',
        eventType: 'admin_test_dispatch',
        replayId: ts,
        status: ok ? 'verified' : 'failed',
        attempts: 1,
        payloadSummary: `POST ${targetUrl} -> HTTP ${r.status}`,
        lastError: ok ? undefined : `HTTP ${r.status}`,
        createdAt: new Date().toISOString(),
      });
      res.status(ok ? 200 : 502).json({
        ok,
        statusCode: r.status,
        detail: `Webhook endpoint responded HTTP ${r.status}.`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Outbound webhook dispatch failed.';
      vault.recordWebhookEvent({
        eventId: `wh_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
        provider: 'outbound_webhook',
        eventType: 'admin_test_dispatch',
        replayId: ts,
        status: 'failed',
        attempts: 1,
        payloadSummary: `POST ${targetUrl}`,
        lastError: msg,
        createdAt: new Date().toISOString(),
      });
      res.status(502).json({ ok: false, detail: msg });
    }
  });

  app.post('/api/admin/email/test', requireAdminAccess, requirePermission('email:write'), async (req: AuthRequest, res) => {
    const recipient = String(req.body?.to || req.vaultAdmin?.email || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
      res.status(400).json({ ok: false, detail: 'Valid recipient email address is required.' });
      return;
    }
    const activeEmail = vault
      .listIntegrations()
      .find((i) => i.category === 'email' && i.enabled);
    if (!activeEmail) {
      res.status(503).json({
        ok: false,
        detail:
          'No active Email integration configured. Add SMTP, Resend, SendGrid, or Mailgun in API & Integrations first.',
      });
      return;
    }
    const dec = vault.getIntegrationDecrypted(activeEmail.id);
    if (!dec) {
      res.status(500).json({ ok: false, detail: 'Unable to load encrypted email credentials.' });
      return;
    }
    const emailSettings = vault.getEmailSettings();
    const siteName = vault.getWebsiteSettings().siteName || 'LinkEarn';
    const result = await testAndOptionallySendEmail({
      providerId: dec.config.providerId,
      publicConfig: dec.config.publicConfig,
      secrets: dec.secrets,
      testRecipient: recipient,
      fromName: emailSettings.fromName || siteName,
      fromEmailOverride: emailSettings.fromEmail,
    });
    res.status(result.ok ? 200 : 502).json({ ...result, emailSettings });
  });

  // ==========================================
  // Storage, Website, Email, Payment, Ad Settings
  // ==========================================
  app.get('/api/admin/settings/all', requireAdminAccess, requirePermission('overview:read'), (_req, res) => {
    res.json({
      storage: vault.getStorageSettings(),
      website: vault.getWebsiteSettings(),
      email: vault.getEmailSettings(),
      payment: vault.getPaymentSettings(),
      adSettings: vault.getAdSettings(),
      webhooks: vault.listWebhookEvents(),
      security: {
        loginAttempts: vault.listLoginAttempts().slice(0, 100),
        sessions: vault.listAdminSessions(undefined),
        auditLogs: vault.listAuditLogs().slice(0, 100),
      },
    });
  });

  app.get('/api/admin/settings/ads', requireAdminAccess, requirePermission('ads:read'), (_req, res) => {
    res.json({ adSettings: vault.getAdSettings() });
  });

  app.put('/api/admin/settings/ads', requireAdminAccess, requirePermission('ads:write'), (req: AuthRequest, res) => {
    const actor = getActorIdentity(req);
    const updated = vault.updateAdSettings(req.body || {}, actor.uid, actor.email);
    res.json({ ok: true, adSettings: updated });
  });

  app.put('/api/admin/settings/storage', requireAdminAccess, requirePermission('storage:write'), (req: AuthRequest, res) => {
    const actor = getActorIdentity(req);
    const updated = vault.updateStorageSettings(req.body || {}, actor.uid, actor.email);
    res.json({ ok: true, storage: updated });
  });

  app.put('/api/admin/settings/website', requireAdminAccess, requirePermission('website:write'), (req: AuthRequest, res) => {
    const actor = getActorIdentity(req);
    const body = req.body || {};
    if (body.logoUrl !== undefined && !isValidBrandLogoUrl(String(body.logoUrl))) {
      res.status(400).json({
        error:
          'Logo URL must be a valid https://, http://, site-relative /path, or safe data:image/... URL (or blank).',
      });
      return;
    }
    if (body.faviconUrl !== undefined && !isValidBrandLogoUrl(String(body.faviconUrl))) {
      res.status(400).json({
        error:
          'Favicon URL must be a valid https://, http://, site-relative /path, or safe data:image/... URL (or blank).',
      });
      return;
    }
    const updated = vault.updateWebsiteSettings(body, actor.uid, actor.email);
    res.json({ ok: true, website: updated });
  });

  app.put('/api/admin/settings/currency-rates', requireAdminAccess, requirePermission('finance:write'), (req: AuthRequest, res) => {
    const actor = getActorIdentity(req);
    const {
      currency,
      clickRatePaise,
      globalCpmPaise,
      countryRatesPaise,
      referralCommissionPct,
      referralEnabled,
      minWithdrawalPaise,
      maxWithdrawalPaise,
      dailyWithdrawalLimitPaise,
      dailyEarningHighlight,
    } = req.body || {};
    const result = vault.updateCurrencyAndRatesSettings(
      {
        currency,
        clickRatePaise,
        globalCpmPaise,
        countryRatesPaise,
        referralCommissionPct,
        referralEnabled,
        minWithdrawalPaise,
        maxWithdrawalPaise,
        dailyWithdrawalLimitPaise,
        dailyEarningHighlight,
      },
      actor.uid,
      actor.email
    );
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({
      ok: true,
      website: result.website,
      adSettings: result.adSettings,
    });
  });

  app.post(
    '/api/admin/brand/upload-asset',
    requireAdminAccess,
    uploadMiddleware.single('file'),
    (req: AuthRequest, res) => {
      const actor = getActorIdentity(req);
      const role = req.vaultAdmin?.role;
      if (
        !hasAdminPermission(role, 'website:write') &&
        !hasAdminPermission(role, 'redirect:write') &&
        !hasAdminPermission(role, 'ads:write')
      ) {
        res.status(403).json({ error: 'Insufficient admin permissions to upload brand/ad images.' });
        return;
      }

      const uploaded = req.file;
      if (!uploaded) {
        res.status(400).json({ error: 'No image uploaded. Select a PNG, SVG, WEBP, ICO, JPG, or GIF image.' });
        return;
      }

      const ext = getExtension(uploaded.originalname);
      const allowedExts = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'ico']);
      if (!allowedExts.has(ext)) {
        res.status(400).json({ error: 'Only PNG, SVG, WEBP, ICO, JPG, or GIF images are allowed.' });
        return;
      }

      if (uploaded.size <= 0 || uploaded.size > 3 * 1024 * 1024) {
        res.status(400).json({ error: 'Brand/ad image must be between 1 byte and 3 MB.' });
        return;
      }

      const bytes = new Uint8Array(uploaded.buffer);
      if (hasExecutableMagicBytes(bytes)) {
        res.status(400).json({ error: 'Uploaded image failed security validation.' });
        return;
      }

      let finalBuffer: Buffer;
      if (ext === 'svg') {
        const svgResult = sanitizeBrandSvg(uploaded.buffer.toString('utf8'));
        if (!svgResult.ok || !svgResult.sanitized) {
          res.status(400).json({ error: svgResult.error || 'SVG image failed security sanitization.' });
          return;
        }
        finalBuffer = Buffer.from(svgResult.sanitized, 'utf8');
      } else {
        if (!verifyMagicSignature(ext, bytes)) {
          res.status(400).json({ error: 'Image failed magic-byte signature validation.' });
          return;
        }
        finalBuffer = uploaded.buffer;
      }

      const mime = BRAND_ASSET_MIME_MAP[ext] || 'image/png';
      const key = `brand_${crypto.randomUUID()}.${ext}`;
      const fullPath = localStorageVault.resolveSafePath(key);
      fs.writeFileSync(fullPath, finalBuffer, { mode: 0o600 });
      vault.saveBrandAsset(key, mime, finalBuffer);

      const assetUrl = `/api/public/brand-asset/${key}`;
      const kind = String(req.body?.kind || 'asset');
      if (kind === 'logo' && hasAdminPermission(role, 'website:write')) {
        vault.updateWebsiteSettings({ logoUrl: assetUrl }, actor.uid, actor.email);
      } else if (kind === 'favicon' && hasAdminPermission(role, 'website:write')) {
        vault.updateWebsiteSettings({ faviconUrl: assetUrl }, actor.uid, actor.email);
      }
      vault.appendAuditLog({
        actorId: actor.uid,
        actorEmail: actor.email,
        action: 'brand_asset_uploaded',
        targetType: 'brand_asset',
        targetId: key,
        summary: `Uploaded ${kind} image (${key})`,
      });
      const portableDataUrl =
        finalBuffer.length <= 256 * 1024
          ? `data:${mime};base64,${finalBuffer.toString('base64')}`
          : undefined;
      res.status(201).json({
        ok: true,
        url: assetUrl,
        key,
        mimeType: mime,
        portableDataUrl,
      });
    }
  );

  app.put('/api/admin/settings/email', requireAdminAccess, requirePermission('email:write'), (req: AuthRequest, res) => {
    const actor = getActorIdentity(req);
    const updated = vault.updateEmailSettings(req.body || {}, actor.uid, actor.email);
    res.json({ ok: true, email: updated });
  });

  app.put('/api/admin/settings/payment', requireAdminAccess, requirePermission('finance:write'), (req: AuthRequest, res) => {
    const actor = getActorIdentity(req);
    const updated = vault.updatePaymentSettings(req.body || {}, actor.uid, actor.email);
    res.json({ ok: true, payment: updated });
  });

  app.get('/api/admin/health', requireAdminAccess, requirePermission('overview:read'), (_req, res) => {
    res.json({
      ok: true,
      uptimeSeconds: Math.round(process.uptime()),
      nodeVersion: process.version,
      memoryRssMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
      firebaseProjectId: firebaseConfig.projectId,
      storageProvider: vault.getStorageSettings().activeProvider,
      encryptionKeyReady: true,
      migrations: vault.getMigrationStatus(),
      timestamp: new Date().toISOString(),
    });
  });

  // ==========================================
  // Existing Ad Network Secrets, Webhooks & Payouts
  // ==========================================
  app.post('/api/admin/ad-networks/:networkId/secret', requireAdminAccess, requirePermission('ads:write'), (req, res) => {
    const networkId = String(req.params.networkId || '').trim();
    const { webhookSecret } = req.body || {};
    if (!networkId || typeof webhookSecret !== 'string' || webhookSecret.trim().length < 16) {
      res.status(400).json({ error: 'Webhook secret must be at least 16 characters.' });
      return;
    }
    adNetworkSecrets.set(networkId, webhookSecret.trim());
    res.json({ ok: true, networkId, hasSecretConfigured: true });
  });

  app.post('/api/webhooks/ad-partner/:partnerId', (req, res) => {
    const partnerId = String(req.params.partnerId || '').trim();
    const signatureHeader = String(req.headers['x-linkearn-signature'] || '');
    const rawBody = (req as express.Request & { rawBody?: string }).rawBody || JSON.stringify(req.body || {});
    const partnerInt = vault.findActiveIntegrationByProvider(partnerId);
    const customInt = vault.findActiveIntegrationByProvider('custom_ad_partner');
    const configuredSecret =
      adNetworkSecrets.get(partnerId) ||
      partnerInt?.secrets.webhookSecret ||
      customInt?.secrets.webhookSecret ||
      process.env.AD_PARTNER_WEBHOOK_SECRET ||
      '';

    const {
      sessionId,
      shortCode,
      ownerId,
      modelType,
      supportsIncentivized,
      grossPaise,
      publisherSharePct,
      referralCommissionPct,
      hasQualifiedReferrer,
      referrerUid,
    } = req.body || {};

    const result = redirectEngine.processPartnerCallback({
      partnerId,
      modelType: modelType || 'approved_incentivized_partner',
      supportsIncentivized: Boolean(supportsIncentivized),
      sessionId: String(sessionId || ''),
      shortCode: String(shortCode || ''),
      ownerId: String(ownerId || ''),
      grossPaise: Number(grossPaise || 0),
      publisherSharePct: Number(publisherSharePct ?? 70),
      referralCommissionPct: Number(referralCommissionPct ?? 10),
      hasQualifiedReferrer: Boolean(hasQualifiedReferrer),
      referrerUid: typeof referrerUid === 'string' ? referrerUid : undefined,
      rawBody,
      signatureHeader,
      configuredSecret,
    });

    vault.recordWebhookEvent({
      eventId: `wh_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      provider: partnerId,
      eventType: 'ad_partner_callback',
      replayId: String(sessionId || 'none'),
      status: result.ok ? 'verified' : 'failed',
      attempts: 1,
      payloadSummary: `shortCode=${String(shortCode || '')} grossPaise=${Number(grossPaise || 0)}`,
      lastError: result.error,
      createdAt: new Date().toISOString(),
    });

    if (!result.ok) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  app.get('/api/events/recent', requirePublisherOrAdmin, (req: AuthRequest, res) => {
    const actor = getActorIdentity(req);
    const logs = redirectEngine.getLogsForOwner(actor.isAdmin ? undefined : actor.uid);
    res.json({ logs });
  });

  app.post('/api/admin/payouts/initiate', requireAdminAccess, requirePermission('finance:write'), (_req, res) => {
    const paymentInt = vault
      .listIntegrations()
      .find((i) => i.category === 'payment' && i.enabled);
    const payoutKey = process.env.PAYOUT_PROVIDER_API_KEY?.trim();
    if (!payoutKey && !paymentInt) {
      res.status(503).json({
        configured: false,
        requiresExternalProvider: true,
        error:
          'Automated UPI payout gateway is not configured in API & Integrations or PAYOUT_PROVIDER_API_KEY. Payments cannot be marked Paid automatically without external confirmation; use manual UPI transfer + UTR reconciliation after verifying settlement.',
      });
      return;
    }
    res.json({
      configured: true,
      status: 'submitted_to_provider',
      note: 'Awaiting payment gateway webhook confirmation before marking paid.',
    });
  });

  // ==========================================
  // Mount Modular User Auth, Wallet/UPI/Bank & Admin Management Routes
  // ==========================================
  const routeDeps: RouteDeps = {
    vault,
    adminAuth,
    requireUserSession,
    requirePublisherOrAdmin,
    requireAdminAccess,
    requirePermission,
    getActorIdentity,
    verifyActiveCaptcha,
    requireNotMaintenance,
  };
  registerUserAuthRoutes(app, routeDeps);
  registerWalletWithdrawalRoutes(app, routeDeps);
  registerAdminManagementRoutes(app, routeDeps);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      if (req.path.startsWith('/assets/')) {
        res.status(404).end();
        return;
      }
      const indexPath = path.join(distDir, 'index.html');
      if (!fs.existsSync(indexPath)) {
        res.status(503).send('Production build not found.');
        return;
      }
      const rawHtml = fs.readFileSync(indexPath, 'utf8');
      const forwardedProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
        .split(',')[0]
        .trim();
      const forwardedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
        .split(',')[0]
        .trim();
      const requestOrigin =
        process.env.APP_URL?.trim() ||
        (forwardedHost ? `${forwardedProto}://${forwardedHost}` : undefined);
      const brandedHtml = applyBrandHeadToHtml(rawHtml, vault.getWebsiteSettings(), requestOrigin);
      const renderedHtml = isShortLinkAdRoute(req.path)
        ? applyAdSenseScriptToHtml(brandedHtml, vault.getPublicAdSenseConfig())
        : applyAdSenseScriptToHtml(brandedHtml, { enabled: false, publisherId: '' });
      res.type('html').send(renderedHtml);
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`LinkEarn server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
