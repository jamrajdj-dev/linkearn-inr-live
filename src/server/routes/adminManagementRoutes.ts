import express from 'express';
import type { AuthRequest, RouteDeps } from './routeContext.ts';
import type { SupportTicketSummary } from '../../types/linkearn.ts';
import { testAndOptionallySendEmail } from '../emailAdapters.ts';
import { validateDestinationUrl } from '../../lib/core/urlValidator.ts';
import { resolveUploadsDir } from '../storagePaths.ts';

export function registerAdminManagementRoutes(app: express.Express, deps: RouteDeps): void {
  const { vault, requireAdminAccess, requirePermission, getActorIdentity } = deps;

  app.get(
    '/api/admin/dashboard/overview',
    requireAdminAccess,
    requirePermission('overview:read'),
    (_req, res) => {
      res.json({
        overview: vault.getAdminDashboardOverview(),
        recentWithdrawals: vault.adminListWithdrawals().slice(0, 8),
        recentUsers: vault.adminListUsers().slice(0, 8),
        recentAuditLogs: vault.listAuditLogs().slice(0, 12),
      });
    }
  );

  // ==========================================
  // Users & Wallets Control
  // ==========================================
  app.get(
    '/api/admin/users',
    requireAdminAccess,
    requirePermission('users:read'),
    (req, res) => {
      const search = typeof req.query.search === 'string' ? req.query.search : '';
      const status = typeof req.query.status === 'string' ? req.query.status : 'all';
      res.json({ users: vault.adminListUsers({ search, status }) });
    }
  );

  app.get(
    '/api/admin/users/:id',
    requireAdminAccess,
    requirePermission('users:read'),
    (req, res) => {
      const id = String(req.params.id || '');
      const user = vault.getUserById(id);
      if (!user) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      const detail = vault.getAdminUserActivityDetail(user.id);
      res.json({
        user,
        wallet: vault.getUserWallet(user.id),
        upiAccounts: vault.listUserUpiAccounts(user.id),
        bankAccounts: vault.listUserBankAccounts(user.id),
        withdrawals: vault.listUserWithdrawals(user.id),
        payouts: detail.payouts,
        transactions: vault.listWalletTransactions(user.id, 100),
        uploadedFiles: detail.uploadedFiles,
        shortLinks: detail.shortLinks,
        activitySummary: detail.activitySummary,
      });
    }
  );

  app.patch(
    '/api/admin/users/:id/status',
    requireAdminAccess,
    requirePermission('users:write'),
    (req: AuthRequest, res) => {
      const actor = getActorIdentity(req);
      const status = String(req.body?.status || '').trim();
      if (!['active', 'suspended', 'blocked', 'deleted'].includes(status)) {
        res.status(400).json({ error: 'Status must be active, suspended, blocked, or deleted.' });
        return;
      }
      const result = vault.adminUpdateUserStatus({
        userId: String(req.params.id || ''),
        status: status as 'active' | 'suspended' | 'blocked' | 'deleted',
        actorId: actor.uid,
        actorEmail: actor.email,
        reason: typeof req.body?.reason === 'string' ? req.body.reason : undefined,
      });
      if (!result.ok) {
        res.status(404).json({ error: result.error });
        return;
      }
      res.json({ ok: true, user: result.user });
    }
  );

  app.post(
    '/api/admin/users/:id/reset-link',
    requireAdminAccess,
    requirePermission('users:write'),
    async (req: AuthRequest, res) => {
      const actor = getActorIdentity(req);
      const created = vault.adminCreatePasswordResetForUser({
        userId: String(req.params.id || ''),
        actorId: actor.uid,
        actorEmail: actor.email,
      });
      if (!created.ok || !created.resetToken) {
        res.status(404).json({ error: created.error || 'User account not found.' });
        return;
      }

      const protoHeader = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
      const proto = protoHeader || req.protocol || 'https';
      const origin =
        process.env.APP_URL?.replace(/\/$/, '') ||
        `${proto}://${req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000'}`;
      const resetUrl = `${origin}/reset-password?token=${encodeURIComponent(created.resetToken)}`;

      let emailDispatched = false;
      const activeEmail = vault
        .listIntegrations()
        .find((i) => i.category === 'email' && i.enabled);
      if (activeEmail && created.email) {
        const dec = vault.getIntegrationDecrypted(activeEmail.id);
        if (dec) {
          const emailSettings = vault.getEmailSettings();
          const siteName = vault.getWebsiteSettings().siteName || 'LinkEarn';
          const mailResult = await testAndOptionallySendEmail({
            providerId: dec.config.providerId,
            publicConfig: dec.config.publicConfig,
            secrets: dec.secrets,
            testRecipient: created.email,
            fromName: emailSettings.fromName || siteName,
            fromEmailOverride: emailSettings.fromEmail,
            subject: emailSettings.templates.passwordResetSubject || `${siteName} Password Reset Request`,
            textBody: `Hello ${created.userName || 'Publisher'},\n\nAn administrator issued a single-use password reset link for your ${siteName} account (valid for 30 minutes):\n${resetUrl}\n`,
          });
          emailDispatched = mailResult.ok;
        }
      }

      res.json({
        ok: true,
        resetUrl,
        expiresAt: created.expiresAt,
        emailDispatched,
      });
    }
  );

  app.get(
    '/api/admin/wallets',
    requireAdminAccess,
    requirePermission('wallets:read'),
    (_req, res) => {
      res.json({ wallets: vault.adminListWallets() });
    }
  );

  app.post(
    '/api/admin/users/:id/wallet-adjust',
    requireAdminAccess,
    requirePermission('wallets:write'),
    (req: AuthRequest, res) => {
      const actor = getActorIdentity(req);
      const { action, amountPaise, amountRupees, note } = req.body || {};
      const computedPaise =
        typeof amountPaise === 'number' && Number.isFinite(amountPaise)
          ? Math.round(amountPaise)
          : Math.round(Number(amountRupees || 0) * 100);

      const result = vault.adminAdjustUserWallet({
        userId: String(req.params.id || ''),
        action: action === 'debit' ? 'debit' : 'credit',
        amountPaise: computedPaise,
        note: String(note || ''),
        actorId: actor.uid,
        actorEmail: actor.email,
      });
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.json({ ok: true, wallet: result.wallet });
    }
  );

  app.post(
    '/api/admin/users/:id/direct-pay',
    requireAdminAccess,
    requirePermission('wallets:write'),
    (req: AuthRequest, res) => {
      const actor = getActorIdentity(req);
      const { amountPaise, amountRupees, method, destinationLabel, utrReference, payoutDate, notes } =
        req.body || {};
      const computedPaise =
        typeof amountPaise === 'number' && Number.isFinite(amountPaise)
          ? Math.round(amountPaise)
          : Math.round(Number(amountRupees || 0) * 100);

      const result = vault.adminDirectPayUser({
        userId: String(req.params.id || ''),
        amountPaise: computedPaise,
        method: method === 'bank_transfer' ? 'bank_transfer' : 'upi',
        destinationLabel: typeof destinationLabel === 'string' ? destinationLabel : undefined,
        utrReference: typeof utrReference === 'string' ? utrReference : undefined,
        payoutDate: typeof payoutDate === 'string' ? payoutDate : undefined,
        notes: typeof notes === 'string' ? notes : undefined,
        actorId: actor.uid,
        actorEmail: actor.email,
      });
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.json({
        ok: true,
        wallet: result.wallet,
        withdrawal: result.withdrawal,
        payout: result.payout,
      });
    }
  );

  app.get(
    '/api/admin/transactions',
    requireAdminAccess,
    requirePermission('transactions:read'),
    (req, res) => {
      const userId = typeof req.query.userId === 'string' && req.query.userId ? req.query.userId : undefined;
      res.json({
        transactions: vault.listWalletTransactions(userId, 500),
      });
    }
  );

  // ==========================================
  // Short Links Moderation
  // ==========================================
  app.get(
    '/api/admin/links',
    requireAdminAccess,
    requirePermission('links:read'),
    (_req, res) => {
      const users = new Map(vault.adminListUsers().map((u) => [u.id, u]));
      const links = vault.listApiShortLinks().map((l) => {
        const owner = users.get(l.ownerId);
        return {
          ...l,
          ownerEmail: owner?.email || '',
          ownerName: owner?.fullName || l.ownerId,
          totalClicks: l.totalClicks || 0,
          eligibleClicks: l.eligibleClicks || 0,
          invalidClicks: l.invalidClicks || 0,
          earningsPaise: l.earningsPaise || 0,
        };
      });
      res.json({ links });
    }
  );

  app.patch(
    '/api/admin/links/:shortCode',
    requireAdminAccess,
    requirePermission('links:write'),
    (req: AuthRequest, res) => {
      const actor = getActorIdentity(req);
      const shortCode = String(req.params.shortCode || '').trim();
      const existing = vault.getApiShortLinkByCode(shortCode);
      if (!existing) {
        res.status(404).json({ error: 'Short link not found.' });
        return;
      }
      const updates: {
        status?: 'active' | 'paused' | 'disabled';
        title?: string;
        destinationUrl?: string;
        expiresAt?: string;
      } = {};
      if (req.body?.status !== undefined) {
        if (!['active', 'paused', 'disabled'].includes(req.body.status)) {
          res.status(400).json({ error: 'Invalid link status.' });
          return;
        }
        updates.status = req.body.status;
      }
      if (typeof req.body?.title === 'string') {
        updates.title = req.body.title.trim().slice(0, 120);
      }
      if (typeof req.body?.destinationUrl === 'string' && existing.targetType !== 'file') {
        const urlCheck = validateDestinationUrl(req.body.destinationUrl.trim());
        if (!urlCheck.valid || !urlCheck.normalizedUrl) {
          res.status(400).json({ error: urlCheck.reason || 'Invalid destination URL.' });
          return;
        }
        updates.destinationUrl = urlCheck.normalizedUrl;
      }
      if (req.body?.expiresAt !== undefined) {
        const exp = String(req.body.expiresAt || '').trim();
        if (exp && Number.isNaN(Date.parse(exp))) {
          res.status(400).json({ error: 'Invalid expiry date format.' });
          return;
        }
        updates.expiresAt = exp || undefined;
      }

      const updated = vault.updateApiShortLink(shortCode, updates);
      if (!updated) {
        res.status(404).json({ error: 'Short link not found.' });
        return;
      }
      vault.appendAuditLog({
        actorId: actor.uid,
        actorEmail: actor.email,
        action: `admin_link_updated`,
        targetType: 'short_link',
        targetId: shortCode,
        summary: `Updated short link /go/${shortCode}${updates.status ? ` status=${updates.status}` : ''}`,
      });
      res.json({ ok: true, link: updated });
    }
  );

  app.delete(
    '/api/admin/links/:shortCode',
    requireAdminAccess,
    requirePermission('links:write'),
    (req: AuthRequest, res) => {
      const actor = getActorIdentity(req);
      const shortCode = String(req.params.shortCode || '').trim();
      const ok = vault.deleteApiShortLink(shortCode);
      if (!ok) {
        res.status(404).json({ error: 'Short link not found.' });
        return;
      }
      vault.appendAuditLog({
        actorId: actor.uid,
        actorEmail: actor.email,
        action: 'admin_link_deleted',
        targetType: 'short_link',
        targetId: shortCode,
        summary: `Deleted short link /r/${shortCode}`,
      });
      res.json({ ok: true });
    }
  );

  // ==========================================
  // Withdrawals Queue & UTR Settlement
  // ==========================================
  app.get(
    '/api/admin/withdrawals',
    requireAdminAccess,
    requirePermission('withdrawals:read'),
    (req, res) => {
      const status = typeof req.query.status === 'string' ? req.query.status : 'all';
      res.json({ withdrawals: vault.adminListWithdrawals(status) });
    }
  );

  app.patch(
    '/api/admin/withdrawals/:id/status',
    requireAdminAccess,
    requirePermission('withdrawals:write'),
    (req: AuthRequest, res) => {
      const actor = getActorIdentity(req);
      const { status, rejectionReason, adminNote, utrReference } = req.body || {};
      if (!['under_review', 'approved', 'processing', 'rejected'].includes(status)) {
        res.status(400).json({ error: 'Status must be under_review, approved, processing, or rejected.' });
        return;
      }
      const result = vault.adminUpdateWithdrawalStatus({
        withdrawalId: String(req.params.id || ''),
        status,
        rejectionReason: typeof rejectionReason === 'string' ? rejectionReason : undefined,
        adminNote: typeof adminNote === 'string' ? adminNote : undefined,
        utrReference: typeof utrReference === 'string' ? utrReference : undefined,
        actorId: actor.uid,
        actorEmail: actor.email,
      });
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.json({ ok: true, withdrawal: result.withdrawal });
    }
  );

  app.post(
    '/api/admin/withdrawals/:id/confirm-paid',
    requireAdminAccess,
    requirePermission('withdrawals:write'),
    (req: AuthRequest, res) => {
      const actor = getActorIdentity(req);
      const { utrReference, payoutDate, notes } = req.body || {};
      const result = vault.adminConfirmWithdrawalPaid({
        withdrawalId: String(req.params.id || ''),
        utrReference: String(utrReference || ''),
        payoutDate: typeof payoutDate === 'string' ? payoutDate : undefined,
        notes: typeof notes === 'string' ? notes : undefined,
        actorId: actor.uid,
        actorEmail: actor.email,
      });
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.json({ ok: true, withdrawal: result.withdrawal, payout: result.payout });
    }
  );

  app.get(
    '/api/admin/payouts',
    requireAdminAccess,
    requirePermission('payments:read'),
    (_req, res) => {
      res.json({
        payouts: vault.adminListPayoutTransactions(),
        paymentSettings: vault.getPaymentSettings(),
      });
    }
  );

  // ==========================================
  // UPI & Encrypted Bank Accounts Inspection
  // ==========================================
  app.get(
    '/api/admin/upi-accounts',
    requireAdminAccess,
    requirePermission('upi_accounts:read'),
    (_req, res) => {
      res.json({ upiAccounts: vault.adminListUpiAccounts() });
    }
  );

  app.patch(
    '/api/admin/upi-accounts/:id/verify',
    requireAdminAccess,
    requirePermission('upi_accounts:write'),
    (req: AuthRequest, res) => {
      const actor = getActorIdentity(req);
      const status = req.body?.status;
      if (!['verified', 'rejected', 'pending'].includes(status)) {
        res.status(400).json({ error: 'Invalid verification status.' });
        return;
      }
      const result = vault.adminVerifyUpiAccount({
        upiAccountId: String(req.params.id || ''),
        status,
        actorId: actor.uid,
        actorEmail: actor.email,
      });
      if (!result.ok) {
        res.status(404).json({ error: result.error });
        return;
      }
      res.json({ ok: true, account: result.account });
    }
  );

  app.get(
    '/api/admin/bank-accounts',
    requireAdminAccess,
    requirePermission('bank_accounts:read'),
    (_req, res) => {
      res.json({ bankAccounts: vault.adminListBankAccounts() });
    }
  );

  app.post(
    '/api/admin/bank-accounts/:id/reveal',
    requireAdminAccess,
    requirePermission('bank_accounts:read'),
    (req: AuthRequest, res) => {
      const actor = getActorIdentity(req);
      const result = vault.adminRevealBankAccount({
        bankAccountId: String(req.params.id || ''),
        actorId: actor.uid,
        actorEmail: actor.email,
      });
      if (!result.ok) {
        res.status(404).json({ error: result.error });
        return;
      }
      res.json({ ok: true, accountNumber: result.accountNumber, account: result.summary });
    }
  );

  app.patch(
    '/api/admin/bank-accounts/:id/verify',
    requireAdminAccess,
    requirePermission('bank_accounts:write'),
    (req: AuthRequest, res) => {
      const actor = getActorIdentity(req);
      const status = req.body?.status;
      if (!['verified', 'rejected', 'pending'].includes(status)) {
        res.status(400).json({ error: 'Invalid verification status.' });
        return;
      }
      const result = vault.adminVerifyBankAccount({
        bankAccountId: String(req.params.id || ''),
        status,
        actorId: actor.uid,
        actorEmail: actor.email,
      });
      if (!result.ok) {
        res.status(404).json({ error: result.error });
        return;
      }
      res.json({ ok: true, account: result.account });
    }
  );

  // ==========================================
  // Support Tickets & Revenue Analytics
  // ==========================================
  app.get(
    '/api/admin/tickets',
    requireAdminAccess,
    requirePermission('support:read'),
    (_req, res) => {
      res.json({ tickets: vault.listSupportTickets() });
    }
  );

  app.get(
    '/api/admin/tickets/:id/messages',
    requireAdminAccess,
    requirePermission('support:read'),
    (req, res) => {
      res.json({ messages: vault.getSupportTicketMessages(String(req.params.id || '')) });
    }
  );

  app.post(
    '/api/admin/tickets/:id/reply',
    requireAdminAccess,
    requirePermission('support:write'),
    (req: AuthRequest, res) => {
      const actor = getActorIdentity(req);
      const result = vault.replySupportTicket({
        ticketId: String(req.params.id || ''),
        senderId: actor.uid,
        senderRole: 'admin',
        senderName: req.vaultAdmin?.name || 'Admin Support',
        body: String(req.body?.body || ''),
      });
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.status(201).json({ ok: true, message: result.message });
    }
  );

  app.patch(
    '/api/admin/tickets/:id/status',
    requireAdminAccess,
    requirePermission('support:write'),
    (req: AuthRequest, res) => {
      const actor = getActorIdentity(req);
      const status = req.body?.status as SupportTicketSummary['status'];
      if (!['open', 'in_progress', 'resolved', 'closed'].includes(status)) {
        res.status(400).json({ error: 'Invalid ticket status.' });
        return;
      }
      const updated = vault.adminUpdateSupportTicketStatus({
        ticketId: String(req.params.id || ''),
        status,
        actorId: actor.uid,
        actorEmail: actor.email,
      });
      if (!updated) {
        res.status(404).json({ error: 'Ticket not found.' });
        return;
      }
      res.json({ ok: true, ticket: updated });
    }
  );

  // ==========================================
  // Public Contact Inbox Management
  // ==========================================
  app.get(
    '/api/admin/contact-messages',
    requireAdminAccess,
    requirePermission('support:read'),
    (req, res) => {
      const status = typeof req.query.status === 'string' ? req.query.status : 'all';
      res.json({
        messages: vault.listContactMessages(status),
      });
    }
  );

  app.patch(
    '/api/admin/contact-messages/:id',
    requireAdminAccess,
    requirePermission('support:write'),
    async (req: AuthRequest, res) => {
      const actor = getActorIdentity(req);
      const messageId = String(req.params.id || '').trim();
      const rawStatus = req.body?.status;
      const status =
        rawStatus === 'unread' || rawStatus === 'read' || rawStatus === 'resolved'
          ? rawStatus
          : undefined;
      const adminNote = typeof req.body?.adminNote === 'string' ? req.body.adminNote : undefined;
      const sendReplyEmail = Boolean(req.body?.sendReplyEmail);

      const updated = vault.updateContactMessage({
        messageId,
        status: sendReplyEmail && !status ? 'resolved' : status,
        adminNote,
        actorId: actor.uid,
        actorEmail: actor.email,
      });

      if (!updated.ok || !updated.contactMessage) {
        res.status(404).json({ error: updated.error || 'Contact message not found.' });
        return;
      }

      let savedMessage = updated.contactMessage;
      let emailDispatched = false;
      let emailError: string | undefined;

      if (sendReplyEmail && adminNote?.trim()) {
        const activeEmail = vault
          .listIntegrations()
          .find((i) => i.category === 'email' && i.enabled);
        if (!activeEmail) {
          emailError =
            'Note saved, but no Email provider is enabled in API & Integrations to dispatch an email reply.';
        } else {
          const dec = vault.getIntegrationDecrypted(activeEmail.id);
          if (dec) {
            const emailSettings = vault.getEmailSettings();
            const siteName = vault.getWebsiteSettings().siteName || 'LinkEarn';
            const mailResult = await testAndOptionallySendEmail({
              providerId: dec.config.providerId,
              publicConfig: dec.config.publicConfig,
              secrets: dec.secrets,
              testRecipient: savedMessage.email,
              fromName: emailSettings.fromName || siteName,
              fromEmailOverride: emailSettings.fromEmail,
              subject: `Re: ${savedMessage.subject} (${siteName} Support)`,
              textBody: `Hello ${savedMessage.name},\n\n${adminNote.trim()}\n\nRegards,\n${siteName} Support Team`,
            });
            emailDispatched = mailResult.ok;
            if (mailResult.ok) {
              const marked = vault.updateContactMessage({
                messageId,
                emailReplySent: true,
                actorId: actor.uid,
                actorEmail: actor.email,
              });
              if (marked.ok && marked.contactMessage) {
                savedMessage = marked.contactMessage;
              }
            } else {
              emailError = mailResult.detail;
            }
          }
        }
      }

      res.json({
        ok: true,
        message: savedMessage,
        emailDispatched,
        emailError,
      });
    }
  );

  app.delete(
    '/api/admin/contact-messages/:id',
    requireAdminAccess,
    requirePermission('support:write'),
    (req: AuthRequest, res) => {
      const actor = getActorIdentity(req);
      const messageId = String(req.params.id || '').trim();
      const deleted = vault.deleteContactMessage({
        messageId,
        actorId: actor.uid,
        actorEmail: actor.email,
      });
      if (!deleted) {
        res.status(404).json({ error: 'Contact message not found.' });
        return;
      }
      res.json({ ok: true });
    }
  );

  app.get(
    '/api/admin/revenue',
    requireAdminAccess,
    requirePermission('revenue:read'),
    (_req, res) => {
      const overview = vault.getAdminDashboardOverview();
      const website = vault.getWebsiteSettings();
      const ads = vault.getAdSettings();
      const txs = vault.listWalletTransactions(undefined, 200);
      res.json({
        overview,
        clickRatePaise: website.clickRatePaise,
        platformCommissionPct: website.platformCommissionPct,
        referralCommissionPct: website.referralCommissionPct,
        globalCpmPaise: ads.globalCpmPaise,
        recentEarningTransactions: txs.filter((t) =>
          ['link_earning', 'file_earning', 'referral_bonus', 'admin_credit'].includes(t.type)
        ),
        payoutTransactions: vault.adminListPayoutTransactions().slice(0, 50),
      });
    }
  );

  // ==========================================
  // Admin Redirect Management (8 Steps, Final Page, Ads, Analytics)
  // ==========================================
  app.get(
    '/api/admin/redirect/config',
    requireAdminAccess,
    requirePermission('redirect:read'),
    (_req, res) => {
      res.json({
        steps: vault.getRedirectStepConfigs(),
        finalDownloadConfig: vault.getFinalDownloadConfig(),
        ads: vault.listRedirectAds(),
        analytics: vault.getRedirectAnalyticsSummary(),
      });
    }
  );

  app.put(
    '/api/admin/redirect/steps/:stepNumber',
    requireAdminAccess,
    requirePermission('redirect:write'),
    (req: AuthRequest, res) => {
      const actor = getActorIdentity(req);
      const stepNumber = Number(req.params.stepNumber);
      const result = vault.updateRedirectStepConfig(stepNumber, req.body || {}, actor.uid, actor.email);
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.json({ ok: true, steps: result.steps });
    }
  );

  app.put(
    '/api/admin/redirect/final-page',
    requireAdminAccess,
    requirePermission('redirect:write'),
    (req: AuthRequest, res) => {
      const actor = getActorIdentity(req);
      const updated = vault.updateFinalDownloadConfig(req.body || {}, actor.uid, actor.email);
      res.json({ ok: true, finalDownloadConfig: updated });
    }
  );

  app.post(
    '/api/admin/redirect/ads',
    requireAdminAccess,
    requirePermission('redirect:write'),
    (req: AuthRequest, res) => {
      const actor = getActorIdentity(req);
      const result = vault.upsertRedirectAd(req.body || {}, actor.uid, actor.email);
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.status(201).json({ ok: true, ad: result.ad });
    }
  );

  app.put(
    '/api/admin/redirect/ads/:adId',
    requireAdminAccess,
    requirePermission('redirect:write'),
    (req: AuthRequest, res) => {
      const actor = getActorIdentity(req);
      const adId = String(req.params.adId || '').trim();
      const result = vault.upsertRedirectAd({ ...(req.body || {}), adId }, actor.uid, actor.email);
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.json({ ok: true, ad: result.ad });
    }
  );

  app.post(
    '/api/admin/redirect/ads/:adId/reorder',
    requireAdminAccess,
    requirePermission('redirect:write'),
    (req: AuthRequest, res) => {
      const actor = getActorIdentity(req);
      const adId = String(req.params.adId || '').trim();
      const direction = req.body?.direction === 'up' ? 'up' : req.body?.direction === 'down' ? 'down' : null;
      if (!direction) {
        res.status(400).json({ error: 'Direction must be "up" or "down".' });
        return;
      }
      const result = vault.reorderRedirectAd(adId, direction, actor.uid, actor.email);
      if (!result.ok) {
        res.status(404).json({ error: result.error || 'Advertisement not found.' });
        return;
      }
      res.json({ ok: true, ads: result.ads });
    }
  );

  app.get(
    '/api/admin/vault/export',
    requireAdminAccess,
    requirePermission('overview:read'),
    (_req, res) => {
      const snapshot = vault.exportSafeStateBackup();
      const filename = `linkearn-vault-backup-${new Date().toISOString().slice(0, 10)}.json`;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(JSON.stringify(snapshot, null, 2));
    }
  );

  app.get(
    '/api/admin/storage/info',
    requireAdminAccess,
    requirePermission('overview:read'),
    (_req, res) => {
      res.json({
        ok: true,
        vaultDir: vault.vaultDir,
        uploadsDir: resolveUploadsDir(),
        isCustomDataDir: Boolean(
          process.env.LINKEARN_DATA_DIR ||
            process.env.LINKEARN_VAULT_DIR ||
            process.env.RENDER_DISK_PATH ||
            vault.vaultDir.startsWith('/var/data')
        ),
      });
    }
  );

  app.delete(
    '/api/admin/redirect/ads/:adId',
    requireAdminAccess,
    requirePermission('redirect:write'),
    (req: AuthRequest, res) => {
      const actor = getActorIdentity(req);
      const adId = String(req.params.adId || '').trim();
      const ok = vault.deleteRedirectAd(adId, actor.uid, actor.email);
      if (!ok) {
        res.status(404).json({ error: 'Advertisement not found.' });
        return;
      }
      res.json({ ok: true });
    }
  );

  app.get(
    '/api/admin/redirect/analytics',
    requireAdminAccess,
    requirePermission('redirect:read'),
    (_req, res) => {
      res.json({
        analytics: vault.getRedirectAnalyticsSummary(),
      });
    }
  );

  // ==========================================
  // Admin Google AdSense Management (Account & 13 Placements)
  // ==========================================
  app.get(
    '/api/admin/settings/adsense',
    requireAdminAccess,
    requirePermission('ads:read'),
    (_req, res) => {
      const adsense = vault.getAdSenseConfig();
      const pubValid = /^ca-pub-\d{10,20}$/.test(adsense.publisherId);
      const enabledPlacementsCount = Object.values(adsense.placements).filter(
        (p) => p.enabled && /^\d{6,20}$/.test(p.adUnitId)
      ).length;
      res.json({
        ok: true,
        adsense,
        statusSummary: {
          configuredPublisherId: pubValid,
          enabled: adsense.enabled,
          enabledPlacementsCount,
          totalPlacementsCount: 13,
          adsTxtUrl: '/ads.txt',
          readyForGoogleApproval: pubValid && enabledPlacementsCount > 0,
        },
      });
    }
  );

  app.put(
    '/api/admin/settings/adsense',
    requireAdminAccess,
    requirePermission('ads:write'),
    (req: AuthRequest, res) => {
      const actor = getActorIdentity(req);
      const result = vault.updateAdSenseConfig(req.body || {}, actor.uid, actor.email);
      if (!result.ok || !result.adsense) {
        res.status(400).json({ error: result.error || 'Invalid Google AdSense configuration.' });
        return;
      }
      const adsense = result.adsense;
      const pubValid = /^ca-pub-\d{10,20}$/.test(adsense.publisherId);
      const enabledPlacementsCount = Object.values(adsense.placements).filter(
        (p) => p.enabled && /^\d{6,20}$/.test(p.adUnitId)
      ).length;
      res.json({
        ok: true,
        adsense,
        statusSummary: {
          configuredPublisherId: pubValid,
          enabled: adsense.enabled,
          enabledPlacementsCount,
          totalPlacementsCount: 13,
          adsTxtUrl: '/ads.txt',
          readyForGoogleApproval: pubValid && enabledPlacementsCount > 0,
        },
      });
    }
  );
}

