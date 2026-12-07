import express from 'express';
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
} from './routeContext.ts';
import { testAndOptionallySendEmail } from '../emailAdapters.ts';

export function registerUserAuthRoutes(app: express.Express, deps: RouteDeps): void {
  const { vault, adminAuth, requireUserSession, verifyActiveCaptcha, requireNotMaintenance } = deps;

  app.post('/api/auth/register', async (req, res) => {
    if (!requireNotMaintenance(req as AuthRequest, res, false)) {
      return;
    }
    const captchaCheck = await verifyActiveCaptcha(req);
    if (!captchaCheck.ok) {
      res.status(400).json({ error: captchaCheck.error || 'Security verification failed.' });
      return;
    }

    const {
      fullName,
      username,
      email,
      mobileNumber,
      password,
      confirmPassword,
      referralCode,
    } = req.body || {};

    const result = vault.registerUser({
      fullName: String(fullName || ''),
      username: String(username || ''),
      email: String(email || ''),
      mobileNumber: String(mobileNumber || ''),
      password: String(password || ''),
      confirmPassword: String(confirmPassword || ''),
      referralCode: typeof referralCode === 'string' ? referralCode : undefined,
      ip: getClientIp(req),
      userAgent: String(req.headers['user-agent'] || ''),
    });

    if (!result.ok || !result.user) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }

    if (result.user.status === 'active' && result.sessionToken) {
      setSessionCookie(req, res, USER_SESSION_COOKIE, result.sessionToken, 30 * 24 * 3600);
    }

    res.status(201).json({
      ok: true,
      role: 'USER',
      user: result.user,
      sessionToken: result.user.status === 'active' ? result.sessionToken : undefined,
      pendingApproval: result.user.status !== 'active',
    });
  });

  app.post('/api/auth/login', async (req, res) => {
    const captchaCheck = await verifyActiveCaptcha(req);
    if (!captchaCheck.ok) {
      res.status(400).json({ error: captchaCheck.error || 'Security verification failed.' });
      return;
    }

    const { identifier, email, username, password, rememberMe, totpCode } = req.body || {};
    const resolvedIdentifier = String(identifier || email || username || '').trim();
    const rawPassword = String(password || '');
    const clientIp = getClientIp(req);
    const ua = String(req.headers['user-agent'] || '');

    const adminResult = vault.authenticateAdminByIdentifier({
      identifier: resolvedIdentifier,
      password: rawPassword,
      totpCode: typeof totpCode === 'string' ? totpCode : undefined,
      ip: clientIp,
      userAgent: ua,
    });

    if (adminResult.requiresTwoFactor) {
      res.status(adminResult.statusCode).json({
        ok: false,
        requiresTwoFactor: true,
        error: adminResult.error || 'Enter your 6-digit authenticator 2FA code.',
      });
      return;
    }

    if (adminResult.ok && adminResult.sessionToken && adminResult.admin) {
      clearSessionCookie(req, res, USER_SESSION_COOKIE);
      setSessionCookie(req, res, ADMIN_SESSION_COOKIE, adminResult.sessionToken, 43200);
      res.json({
        ok: true,
        role: 'ADMIN',
        adminRole: adminResult.admin.role,
        redirectTo: '/admin/dashboard',
        admin: adminResult.admin,
        adminSessionToken: adminResult.sessionToken,
        user: null,
      });
      return;
    }

    if (adminResult.statusCode === 429 || adminResult.statusCode === 403) {
      res.status(adminResult.statusCode).json({ error: adminResult.error });
      return;
    }

    const result = vault.authenticateUser({
      identifier: resolvedIdentifier,
      password: rawPassword,
      rememberMe: Boolean(rememberMe),
      ip: clientIp,
      userAgent: ua,
    });

    if (!result.ok || !result.user || !result.sessionToken) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }

    clearSessionCookie(req, res, ADMIN_SESSION_COOKIE);
    const maxAge = rememberMe ? 30 * 24 * 3600 : 24 * 3600;
    setSessionCookie(req, res, USER_SESSION_COOKIE, result.sessionToken, maxAge);
    res.json({
      ok: true,
      role: 'USER',
      redirectTo: '/user/dashboard',
      user: result.user,
      sessionToken: result.sessionToken,
      wallet: vault.getUserWallet(result.user.id),
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[USER_SESSION_COOKIE];
    if (token) {
      vault.revokeUserSessionByToken(token);
    }
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const bearerToken = authHeader.slice('Bearer '.length).trim();
      vault.revokeUserSessionByToken(bearerToken);
    }
    clearSessionCookie(req, res, USER_SESSION_COOKIE);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', async (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[USER_SESSION_COOKIE];
    if (token) {
      const verified = vault.verifyUserSessionToken(token);
      if (verified) {
        res.json({
          ok: true,
          authenticated: true,
          role: 'USER',
          user: verified.user,
          wallet: vault.getUserWallet(verified.user.id),
        });
        return;
      }
    }

    const adminCookie = cookies[ADMIN_SESSION_COOKIE];
    if (adminCookie) {
      const verifiedAdmin = vault.verifyAdminSessionToken(adminCookie);
      if (verifiedAdmin) {
        res.json({
          ok: true,
          authenticated: false,
          isAdmin: true,
          role: 'ADMIN',
          adminRole: verifiedAdmin.admin.role,
          redirectTo: '/admin/dashboard',
          admin: verifiedAdmin.admin,
          user: null,
          wallet: null,
        });
        return;
      }
    }

    // Optional Bearer fallback for vault user/admin sessions or Firebase client sessions
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const bearerToken = authHeader.slice('Bearer '.length).trim();
      const verifiedBearerUser = vault.verifyUserSessionToken(bearerToken);
      if (verifiedBearerUser) {
        res.json({
          ok: true,
          authenticated: true,
          role: 'USER',
          user: verifiedBearerUser.user,
          wallet: vault.getUserWallet(verifiedBearerUser.user.id),
        });
        return;
      }
      const verifiedBearerAdmin = vault.verifyAdminSessionToken(bearerToken);
      if (verifiedBearerAdmin) {
        res.json({
          ok: true,
          authenticated: false,
          isAdmin: true,
          role: 'ADMIN',
          adminRole: verifiedBearerAdmin.admin.role,
          redirectTo: '/admin/dashboard',
          admin: verifiedBearerAdmin.admin,
          user: null,
          wallet: null,
        });
        return;
      }
      try {
        const decoded = await adminAuth.verifyIdToken(bearerToken);
        const verifiedEmail = String(decoded.email || '').trim().toLowerCase();
        if (decoded.email_verified && vault.isAuthorizedGoogleAdminEmail(verifiedEmail)) {
          const adminAuthRes = vault.authenticateAdminByVerifiedGoogle({
            email: verifiedEmail,
            emailVerified: Boolean(decoded.email_verified),
            name: decoded.name || verifiedEmail.split('@')[0] || 'Super Admin',
            ip: getClientIp(req),
            userAgent: String(req.headers['user-agent'] || ''),
          });
          if (adminAuthRes.ok && adminAuthRes.sessionToken && adminAuthRes.admin) {
            clearSessionCookie(req, res, USER_SESSION_COOKIE);
            setSessionCookie(req, res, ADMIN_SESSION_COOKIE, adminAuthRes.sessionToken, 43200);
            res.json({
              ok: true,
              authenticated: false,
              isAdmin: true,
              role: 'ADMIN',
              adminRole: adminAuthRes.admin.role,
              redirectTo: '/admin/dashboard',
              admin: adminAuthRes.admin,
              adminSessionToken: adminAuthRes.sessionToken,
              user: null,
              wallet: null,
            });
            return;
          }
        }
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
          res.json({
            ok: true,
            authenticated: true,
            role: 'USER',
            user: synced.user,
            sessionToken: synced.sessionToken,
            wallet: vault.getUserWallet(synced.user.id),
          });
          return;
        }
      } catch {
        // Fall through to unauthenticated response
      }
    }

    res.json({
      ok: false,
      authenticated: false,
      user: null,
      wallet: null,
    });
  });

  app.post('/api/user/sync', async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Firebase ID token is required to sync account.' });
      return;
    }
    try {
      const decoded = await adminAuth.verifyIdToken(authHeader.slice('Bearer '.length).trim());
      const verifiedEmail = String(decoded.email || '').trim().toLowerCase();
      if (decoded.email_verified && vault.isAuthorizedGoogleAdminEmail(verifiedEmail)) {
        const adminAuthRes = vault.authenticateAdminByVerifiedGoogle({
          email: verifiedEmail,
          emailVerified: Boolean(decoded.email_verified),
          name:
            (typeof req.body?.fullName === 'string' && req.body.fullName.trim()) ||
            decoded.name ||
            verifiedEmail.split('@')[0] ||
            'Super Admin',
          ip: getClientIp(req),
          userAgent: String(req.headers['user-agent'] || ''),
        });
        if (!adminAuthRes.ok || !adminAuthRes.sessionToken || !adminAuthRes.admin) {
          res.status(adminAuthRes.statusCode).json({ error: adminAuthRes.error || 'Admin access unavailable.' });
          return;
        }
        clearSessionCookie(req, res, USER_SESSION_COOKIE);
        setSessionCookie(req, res, ADMIN_SESSION_COOKIE, adminAuthRes.sessionToken, 43200);
        res.json({
          ok: true,
          isAdmin: true,
          role: 'ADMIN',
          adminRole: adminAuthRes.admin.role,
          redirectTo: '/admin/dashboard',
          admin: adminAuthRes.admin,
          adminSessionToken: adminAuthRes.sessionToken,
          user: null,
          wallet: null,
        });
        return;
      }

      const { referralCode, fullName, mobileNumber } = req.body || {};
      const synced = vault.syncFirebaseUser({
        firebaseUid: decoded.uid,
        email: decoded.email || '',
        fullName:
          (typeof fullName === 'string' && fullName.trim()) ||
          decoded.name ||
          decoded.email?.split('@')[0] ||
          'Publisher',
        mobileNumber:
          (typeof mobileNumber === 'string' && mobileNumber.trim()) ||
          decoded.phone_number ||
          undefined,
        avatarUrl: decoded.picture,
        emailVerified: Boolean(decoded.email_verified),
        referralCode: typeof referralCode === 'string' ? referralCode : undefined,
        ip: getClientIp(req),
        userAgent: String(req.headers['user-agent'] || ''),
      });
      if (!synced.ok || !synced.user || !synced.sessionToken) {
        res.status(synced.statusCode).json({ error: synced.error || 'Unable to sync account.' });
        return;
      }
      clearSessionCookie(req, res, ADMIN_SESSION_COOKIE);
      setSessionCookie(req, res, USER_SESSION_COOKIE, synced.sessionToken, 30 * 24 * 3600);
      res.json({
        ok: true,
        isAdmin: false,
        role: 'USER',
        redirectTo: '/user/dashboard',
        user: synced.user,
        sessionToken: synced.sessionToken,
        wallet: vault.getUserWallet(synced.user.id),
      });
    } catch {
      res.status(401).json({ error: 'Invalid or expired Firebase authentication token.' });
    }
  });

  app.post('/api/auth/forgot-password', async (req, res) => {
    const identifier = String(req.body?.identifier || req.body?.email || '').trim();
    if (!identifier) {
      res.status(400).json({ error: 'Enter your registered email address or username.' });
      return;
    }
    const created = vault.createPasswordResetToken(identifier);
    const activeEmail = vault
      .listIntegrations()
      .find((i) => i.category === 'email' && i.enabled);
    let emailDispatched = false;

    if (created.resetToken && created.email && activeEmail) {
      const dec = vault.getIntegrationDecrypted(activeEmail.id);
      if (dec) {
        const emailSettings = vault.getEmailSettings();
        const websiteSettings = vault.getWebsiteSettings();
        const protoHeader = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
        const proto = protoHeader || req.protocol || 'https';
        const origin =
          process.env.APP_URL?.replace(/\/$/, '') ||
          `${proto}://${req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000'}`;
        const resetUrl = `${origin}/reset-password?token=${encodeURIComponent(created.resetToken)}`;
        const siteName = websiteSettings.siteName || 'LinkEarn';
        const mailResult = await testAndOptionallySendEmail({
          providerId: dec.config.providerId,
          publicConfig: dec.config.publicConfig,
          secrets: dec.secrets,
          testRecipient: created.email,
          fromName: emailSettings.fromName || siteName,
          fromEmailOverride: emailSettings.fromEmail,
          subject: emailSettings.templates.passwordResetSubject || `${siteName} Password Reset Request`,
          textBody: `Hello ${created.userName || 'Publisher'},\n\nUse this link within 30 minutes to reset your ${siteName} password:\n${resetUrl}\n\nIf you did not request this, you can safely ignore this message.\n`,
        });
        emailDispatched = mailResult.ok;
      }
    }

    res.json({
      ok: true,
      emailDispatched,
      emailProviderConfigured: Boolean(activeEmail),
      message: emailDispatched
        ? 'Password reset instructions have been sent to your registered email.'
        : 'Reset request processed. If no transactional email service is active on this server, check Google reset delivery or contact an admin for a 1-time reset link.',
    });
  });

  app.post('/api/auth/reset-password', (req, res) => {
    const { token, newPassword, confirmPassword } = req.body || {};
    const result = vault.completePasswordReset({
      token: String(token || ''),
      newPassword: String(newPassword || ''),
      confirmPassword: String(confirmPassword || ''),
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true, message: 'Password updated successfully. You can sign in now.' });
  });

  app.patch('/api/user/profile', requireUserSession, (req: AuthRequest, res) => {
    if (!isSameOriginRequest(req)) {
      res.status(403).json({ error: 'Cross-origin mutation blocked.' });
      return;
    }
    const userId = req.registeredUser!.id;
    const { fullName, mobileNumber, avatarUrl, twoFactorEnabled } = req.body || {};
    const result = vault.updateUserProfile({
      userId,
      fullName: typeof fullName === 'string' ? fullName : undefined,
      mobileNumber: typeof mobileNumber === 'string' ? mobileNumber : undefined,
      avatarUrl: typeof avatarUrl === 'string' ? avatarUrl : undefined,
      twoFactorEnabled: typeof twoFactorEnabled === 'boolean' ? twoFactorEnabled : undefined,
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true, user: result.user });
  });

  app.post('/api/user/password', requireUserSession, (req: AuthRequest, res) => {
    if (!isSameOriginRequest(req)) {
      res.status(403).json({ error: 'Cross-origin mutation blocked.' });
      return;
    }
    const userId = req.registeredUser!.id;
    const { currentPassword, newPassword, confirmPassword } = req.body || {};
    if (typeof confirmPassword === 'string' && newPassword !== confirmPassword) {
      res.status(400).json({ error: 'New password and confirmation do not match.' });
      return;
    }
    const result = vault.changeUserPassword({
      userId,
      currentPassword: String(currentPassword || ''),
      newPassword: String(newPassword || ''),
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({
      ok: true,
      hasPassword: true,
      message: 'Account password updated successfully.',
    });
  });
}
