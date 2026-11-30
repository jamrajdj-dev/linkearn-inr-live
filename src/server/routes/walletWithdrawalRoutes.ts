import express from 'express';
import { isSameOriginRequest, type AuthRequest, type RouteDeps } from './routeContext.ts';
import type { SupportTicketSummary, UpiProviderApp } from '../../types/linkearn.ts';

export function registerWalletWithdrawalRoutes(app: express.Express, deps: RouteDeps): void {
  const { vault, requireUserSession, requireNotMaintenance } = deps;

  app.get('/api/user/wallet', requireUserSession, (req: AuthRequest, res) => {
    const userId = req.registeredUser!.id;
    const website = vault.getWebsiteSettings();
    const ads = vault.getAdSettings();
    const dailyLimit = website.dailyWithdrawalLimitPaise ?? 500000;
    const todayWithdrawnPaise = vault.getUserTodayWithdrawnPaise(userId);
    res.json({
      wallet: vault.getUserWallet(userId),
      limits: {
        currency: 'INR',
        minWithdrawalPaise: website.minWithdrawalPaise,
        maxWithdrawalPaise: website.maxWithdrawalPaise,
        dailyWithdrawalLimitPaise: dailyLimit,
        todayWithdrawnPaise,
        remainingDailyWithdrawalPaise: Math.max(0, dailyLimit - todayWithdrawnPaise),
        upiWithdrawalEnabled: website.upiWithdrawalEnabled,
        bankWithdrawalEnabled: website.bankWithdrawalEnabled,
        clickRatePaise: website.clickRatePaise,
        globalCpmPaise: ads.globalCpmPaise,
      },
    });
  });

  app.get('/api/user/transactions', requireUserSession, (req: AuthRequest, res) => {
    const userId = req.registeredUser!.id;
    res.json({
      transactions: vault.listWalletTransactions(userId, 200),
    });
  });

  app.get('/api/user/clicks', requireUserSession, (req: AuthRequest, res) => {
    const userId = req.registeredUser!.id;
    res.json({
      clicks: vault.listUserLinkClicks(userId, 150),
    });
  });

  app.get('/api/user/referrals', requireUserSession, (req: AuthRequest, res) => {
    const user = req.registeredUser!;
    const website = vault.getWebsiteSettings();
    res.json({
      referralCode: user.referralCode,
      commissionPct: website.referralCommissionPct,
      referralEnabled: website.referralEnabled,
      referrals: vault.listUserReferrals(user.id),
    });
  });

  // ==========================================
  // Multi-UPI Payout Accounts (Zero PIN / OTP)
  // ==========================================
  app.get('/api/user/upi', requireUserSession, (req: AuthRequest, res) => {
    res.json({
      upiAccounts: vault.listUserUpiAccounts(req.registeredUser!.id),
    });
  });

  app.post('/api/user/upi', requireUserSession, (req: AuthRequest, res) => {
    if (!isSameOriginRequest(req)) {
      res.status(403).json({ error: 'Cross-origin mutation blocked.' });
      return;
    }
    if (!requireNotMaintenance(req, res, false)) return;
    const { accountHolderName, upiId, confirmUpiId, provider, isDefault } = req.body || {};
    const allowedProviders: UpiProviderApp[] = ['Google Pay', 'PhonePe', 'Paytm', 'BHIM', 'Other'];
    const cleanProvider: UpiProviderApp = allowedProviders.includes(provider) ? provider : 'Other';

    const result = vault.addUpiAccount({
      userId: req.registeredUser!.id,
      accountHolderName: String(accountHolderName || ''),
      upiId: String(upiId || ''),
      confirmUpiId: confirmUpiId !== undefined ? String(confirmUpiId || '') : undefined,
      provider: cleanProvider,
      isDefault: Boolean(isDefault),
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ ok: true, account: result.account });
  });

  app.patch('/api/user/upi/:id/default', requireUserSession, (req: AuthRequest, res) => {
    if (!isSameOriginRequest(req)) {
      res.status(403).json({ error: 'Cross-origin mutation blocked.' });
      return;
    }
    const ok = vault.setDefaultUpiAccount(req.registeredUser!.id, String(req.params.id || ''));
    if (!ok) {
      res.status(404).json({ error: 'UPI account not found.' });
      return;
    }
    res.json({ ok: true, upiAccounts: vault.listUserUpiAccounts(req.registeredUser!.id) });
  });

  app.delete('/api/user/upi/:id', requireUserSession, (req: AuthRequest, res) => {
    if (!isSameOriginRequest(req)) {
      res.status(403).json({ error: 'Cross-origin mutation blocked.' });
      return;
    }
    if (!requireNotMaintenance(req, res, false)) return;
    const result = vault.deleteUpiAccount(req.registeredUser!.id, String(req.params.id || ''));
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true });
  });

  // ==========================================
  // Encrypted Multi-Bank Payout Accounts
  // ==========================================
  app.get('/api/user/bank-accounts', requireUserSession, (req: AuthRequest, res) => {
    res.json({
      bankAccounts: vault.listUserBankAccounts(req.registeredUser!.id),
    });
  });

  app.post('/api/user/bank-accounts', requireUserSession, (req: AuthRequest, res) => {
    if (!isSameOriginRequest(req)) {
      res.status(403).json({ error: 'Cross-origin mutation blocked.' });
      return;
    }
    if (!requireNotMaintenance(req, res, false)) return;
    const {
      accountHolderName,
      bankName,
      accountNumber,
      confirmAccountNumber,
      ifscCode,
      accountType,
      branchName,
      isDefault,
    } = req.body || {};

    const result = vault.addBankAccount({
      userId: req.registeredUser!.id,
      accountHolderName: String(accountHolderName || ''),
      bankName: String(bankName || ''),
      accountNumber: String(accountNumber || ''),
      confirmAccountNumber: String(confirmAccountNumber || ''),
      ifscCode: String(ifscCode || ''),
      accountType: accountType === 'Current' ? 'Current' : 'Savings',
      branchName: typeof branchName === 'string' ? branchName : '',
      isDefault: Boolean(isDefault),
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ ok: true, account: result.account });
  });

  app.patch('/api/user/bank-accounts/:id/default', requireUserSession, (req: AuthRequest, res) => {
    if (!isSameOriginRequest(req)) {
      res.status(403).json({ error: 'Cross-origin mutation blocked.' });
      return;
    }
    const ok = vault.setDefaultBankAccount(req.registeredUser!.id, String(req.params.id || ''));
    if (!ok) {
      res.status(404).json({ error: 'Bank account not found.' });
      return;
    }
    res.json({ ok: true, bankAccounts: vault.listUserBankAccounts(req.registeredUser!.id) });
  });

  app.delete('/api/user/bank-accounts/:id', requireUserSession, (req: AuthRequest, res) => {
    if (!isSameOriginRequest(req)) {
      res.status(403).json({ error: 'Cross-origin mutation blocked.' });
      return;
    }
    if (!requireNotMaintenance(req, res, false)) return;
    const result = vault.deleteBankAccount(req.registeredUser!.id, String(req.params.id || ''));
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true });
  });

  // ==========================================
  // Atomic Withdrawals & Support Tickets
  // ==========================================
  app.get('/api/user/withdrawals', requireUserSession, (req: AuthRequest, res) => {
    res.json({
      withdrawals: vault.listUserWithdrawals(req.registeredUser!.id),
    });
  });

  app.post('/api/user/withdrawals', requireUserSession, (req: AuthRequest, res) => {
    if (!isSameOriginRequest(req)) {
      res.status(403).json({ error: 'Cross-origin mutation blocked.' });
      return;
    }
    if (!requireNotMaintenance(req, res, false)) return;
    const { method, amountPaise, amountRupees, accountId } = req.body || {};
    const resolvedMethod = method === 'bank_transfer' ? 'bank_transfer' : 'upi';
    const computedPaise =
      typeof amountPaise === 'number' && Number.isFinite(amountPaise)
        ? Math.round(amountPaise)
        : Math.round(Number(amountRupees || 0) * 100);

    const result = vault.submitWithdrawalRequest({
      userId: req.registeredUser!.id,
      method: resolvedMethod,
      amountPaise: computedPaise,
      accountId: String(accountId || ''),
    });

    if (!result.ok) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }

    res.status(201).json({
      ok: true,
      withdrawal: result.withdrawal,
      wallet: vault.getUserWallet(req.registeredUser!.id),
    });
  });

  app.get('/api/user/tickets', requireUserSession, (req: AuthRequest, res) => {
    res.json({
      tickets: vault.listSupportTickets(req.registeredUser!.id),
    });
  });

  app.post('/api/user/tickets', requireUserSession, (req: AuthRequest, res) => {
    if (!isSameOriginRequest(req)) {
      res.status(403).json({ error: 'Cross-origin mutation blocked.' });
      return;
    }
    if (!requireNotMaintenance(req, res, false)) return;
    const { subject, category, priority, message } = req.body || {};
    const validCategories: SupportTicketSummary['category'][] = [
      'payout',
      'links',
      'account',
      'ad_policy',
      'technical',
    ];
    const validPriorities: SupportTicketSummary['priority'][] = ['low', 'medium', 'high', 'urgent'];
    const result = vault.createSupportTicket({
      userId: req.registeredUser!.id,
      subject: String(subject || ''),
      category: validCategories.includes(category) ? category : 'technical',
      priority: validPriorities.includes(priority) ? priority : 'medium',
      message: String(message || ''),
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ ok: true, ticket: result.ticket });
  });

  app.get('/api/user/tickets/:id/messages', requireUserSession, (req: AuthRequest, res) => {
    const ticketId = String(req.params.id || '');
    const tickets = vault.listSupportTickets(req.registeredUser!.id);
    if (!tickets.some((t) => t.ticketId === ticketId)) {
      res.status(404).json({ error: 'Support ticket not found.' });
      return;
    }
    res.json({ messages: vault.getSupportTicketMessages(ticketId) });
  });

  app.post('/api/user/tickets/:id/reply', requireUserSession, (req: AuthRequest, res) => {
    if (!isSameOriginRequest(req)) {
      res.status(403).json({ error: 'Cross-origin mutation blocked.' });
      return;
    }
    if (!requireNotMaintenance(req, res, false)) return;
    const user = req.registeredUser!;
    const result = vault.replySupportTicket({
      ticketId: String(req.params.id || ''),
      senderId: user.id,
      senderRole: 'user',
      senderName: user.fullName,
      body: String(req.body?.body || ''),
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ ok: true, message: result.message });
  });

  // ==========================================
  // Persistent User Payment & Account Notifications
  // ==========================================
  app.get('/api/user/notifications', requireUserSession, (req: AuthRequest, res) => {
    const userId = req.registeredUser!.id;
    const data = vault.listUserNotifications(userId, 60);
    res.json({
      ok: true,
      notifications: data.notifications,
      unreadCount: data.unreadCount,
      pendingCelebration: data.pendingCelebration,
    });
  });

  app.patch('/api/user/notifications/:id/read', requireUserSession, (req: AuthRequest, res) => {
    if (!isSameOriginRequest(req)) {
      res.status(403).json({ error: 'Cross-origin mutation blocked.' });
      return;
    }
    const ok = vault.markUserNotificationRead(
      req.registeredUser!.id,
      String(req.params.id || '').trim()
    );
    if (!ok) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/user/notifications/read-all', requireUserSession, (req: AuthRequest, res) => {
    if (!isSameOriginRequest(req)) {
      res.status(403).json({ error: 'Cross-origin mutation blocked.' });
      return;
    }
    const updated = vault.markAllUserNotificationsRead(req.registeredUser!.id);
    res.json({ ok: true, updated });
  });

  app.post('/api/user/notifications/:id/celebrated', requireUserSession, (req: AuthRequest, res) => {
    if (!isSameOriginRequest(req)) {
      res.status(403).json({ error: 'Cross-origin mutation blocked.' });
      return;
    }
    const ok = vault.markUserNotificationCelebrated(
      req.registeredUser!.id,
      String(req.params.id || '').trim()
    );
    if (!ok) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    res.json({ ok: true });
  });
}
