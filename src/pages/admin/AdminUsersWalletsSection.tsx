import React, { useState } from 'react';
import {
  Ban,
  Banknote,
  Calendar,
  CheckCircle2,
  Copy,
  Eye,
  FileText,
  KeyRound,
  Link2,
  Mail,
  MessageCircle,
  MinusCircle,
  Phone,
  PlusCircle,
  Search,
  ShieldAlert,
  TrendingUp,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  buildMailtoHref,
  buildTelHref,
  buildWhatsAppHref,
  formatSignupDate,
} from '../../lib/core/contactLinks';
import { formatINR, getActiveSiteCurrency, getCurrencyMeta } from '../../lib/core/economics';
import { useToast } from '../../components/ToastProvider';
import { apiFetch } from '../../lib/sessionMemory';
import type {
  BankAccountSummary,
  PayoutTransactionRecord,
  RegisteredUserView,
  UpiAccountSummary,
  UploadedFileRecord,
  UserWalletSummary,
  WalletTransactionRecord,
  WithdrawalRecord,
} from '../../types/linkearn';

export type AdminWalletRow = UserWalletSummary & {
  userName: string;
  userEmail: string;
  username: string;
};

interface AdminShortLinkItem {
  shortCode: string;
  destinationUrl: string;
  title: string;
  targetType?: 'url' | 'file';
  fileName?: string;
  status: string;
  totalClicks?: number;
  eligibleClicks?: number;
  invalidClicks?: number;
  downloadCount?: number;
  earningsPaise?: number;
  createdAt: string;
}

interface AdminUserActivitySummary {
  totalFiles: number;
  totalFileDownloads: number;
  totalEligibleFileDownloads: number;
  fileEarningsPaise: number;
  totalShortLinks: number;
  urlShortLinksCount: number;
  fileShortLinksCount: number;
  totalClicks: number;
  totalValidClicks: number;
  totalValidUrlClicks: number;
  combinedValidEvents: number;
  linkEarningsPaise: number;
  urlLinkEarningsPaise: number;
  ratePerValidDownloadPaise: number;
  globalCpmPaise: number;
  estimatedEarningsFromValidEventsPaise: number;
  creditedActivityEarningsPaise: number;
}

interface InspectUserPayload {
  user: RegisteredUserView;
  wallet: UserWalletSummary;
  upiAccounts: UpiAccountSummary[];
  bankAccounts: BankAccountSummary[];
  withdrawals: WithdrawalRecord[];
  payouts?: PayoutTransactionRecord[];
  transactions: WalletTransactionRecord[];
  uploadedFiles?: UploadedFileRecord[];
  shortLinks?: AdminShortLinkItem[];
  activitySummary?: AdminUserActivitySummary;
}

export function AdminUsersWalletsSection({
  mode,
  users,
  wallets,
  canWriteUsers,
  canWriteWallets,
  onReload,
}: {
  mode: 'users' | 'wallets';
  users: RegisteredUserView[];
  wallets: AdminWalletRow[];
  canWriteUsers: boolean;
  canWriteWallets: boolean;
  onReload: () => Promise<void>;
}) {
  const { pushToast } = useToast();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended' | 'blocked' | 'deleted'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  // User Detail Modal
  const [inspectData, setInspectData] = useState<InspectUserPayload | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [issuingReset, setIssuingReset] = useState(false);
  const [issuedReset, setIssuedReset] = useState<{
    resetUrl: string;
    expiresAt?: string;
    emailDispatched: boolean;
  } | null>(null);

  // Wallet Adjustment Modal
  const [adjustTarget, setAdjustTarget] = useState<{
    userId: string;
    userName: string;
    userEmail: string;
    availableBalancePaise: number;
  } | null>(null);
  const [adjustAction, setAdjustAction] = useState<'credit' | 'debit'>('credit');
  const [adjustRupees, setAdjustRupees] = useState('');
  const [adjustNote, setAdjustNote] = useState('');
  const [adjustSaving, setAdjustSaving] = useState(false);

  // Direct Pay & Deduct ("Mark as Paid") Modal
  const [payTarget, setPayTarget] = useState<{
    userId: string;
    userName: string;
    userEmail: string;
    availableBalancePaise: number;
    totalWithdrawalsPaise: number;
    defaultUpi?: string;
    defaultBank?: string;
  } | null>(null);
  const [payRupees, setPayRupees] = useState('');
  const [payMethod, setPayMethod] = useState<'upi' | 'bank_transfer'>('upi');
  const [payDestination, setPayDestination] = useState('');
  const [payUtr, setPayUtr] = useState('');
  const [payDate, setPayDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [payNote, setPayNote] = useState('');
  const [paySaving, setPaySaving] = useState(false);

  // Quick Mark Pending Withdrawal Paid state inside User Detail modal
  const [pendingPayBusyId, setPendingPayBusyId] = useState<string | null>(null);

  const openDirectPay = (target: {
    userId: string;
    userName: string;
    userEmail: string;
    availableBalancePaise: number;
    totalWithdrawalsPaise: number;
    defaultUpi?: string;
    defaultBank?: string;
  }) => {
    setPayTarget(target);
    setPayRupees(
      target.availableBalancePaise > 0
        ? (target.availableBalancePaise / 100).toFixed(2)
        : ''
    );
    setPayMethod(target.defaultUpi ? 'upi' : target.defaultBank ? 'bank_transfer' : 'upi');
    setPayDestination(target.defaultUpi || target.defaultBank || '');
    setPayUtr('');
    setPayDate(new Date().toISOString().slice(0, 10));
    setPayNote('');
  };

  const openInspect = async (userId: string) => {
    setInspectLoading(true);
    setIssuedReset(null);
    try {
      const res = await apiFetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) {
        pushToast(data.error || 'Failed to load user details.', 'error');
        return;
      }
      setInspectData(data);
    } catch {
      pushToast('Network error loading user details.', 'error');
    } finally {
      setInspectLoading(false);
    }
  };

  const copyContactValue = async (value: string, label: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      pushToast(`${label} copied: ${value}`, 'success');
    } catch {
      pushToast(`${label}: ${value}`, 'info');
    }
  };

  const handleGenerateResetLink = async (userId: string) => {
    setIssuingReset(true);
    try {
      const res = await apiFetch(`/api/admin/users/${encodeURIComponent(userId)}/reset-link`, {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok || !data.resetUrl) {
        pushToast(data.error || 'Unable to generate password reset link.', 'error');
        return;
      }
      setIssuedReset({
        resetUrl: data.resetUrl,
        expiresAt: data.expiresAt,
        emailDispatched: Boolean(data.emailDispatched),
      });
      pushToast(
        data.emailDispatched
          ? '1-time reset link generated and emailed to user.'
          : '1-time reset link generated (copy & share securely with user).',
        'success'
      );
    } catch {
      pushToast('Network error generating reset link.', 'error');
    } finally {
      setIssuingReset(false);
    }
  };

  const updateUserStatus = async (
    user: RegisteredUserView,
    nextStatus: 'active' | 'suspended' | 'blocked' | 'deleted'
  ) => {
    if (!canWriteUsers) {
      pushToast('Your admin role does not have permission to modify user status.', 'error');
      return;
    }
    setBusyId(user.id);
    try {
      const res = await apiFetch(`/api/admin/users/${encodeURIComponent(user.id)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          status: nextStatus,
          reason: `Updated via Admin Users panel -> ${nextStatus}`,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        pushToast(data.error || 'Failed to update user status.', 'error');
        return;
      }
      pushToast(`${user.email} is now ${nextStatus}.`, 'success');
      await onReload();
      if (inspectData?.user.id === user.id) {
        await openInspect(user.id);
      }
    } catch {
      pushToast('Network error updating user status.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const submitWalletAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget || !canWriteWallets) return;
    const currMeta = getCurrencyMeta(getActiveSiteCurrency());
    const rupees = Number(adjustRupees);
    if (!Number.isFinite(rupees) || rupees <= 0) {
      pushToast(`Enter a positive ${currMeta.code} amount.`, 'error');
      return;
    }
    if (adjustNote.trim().length < 3) {
      pushToast('Provide an audit note (at least 3 characters).', 'error');
      return;
    }
    setAdjustSaving(true);
    try {
      const res = await apiFetch(
        `/api/admin/users/${encodeURIComponent(adjustTarget.userId)}/wallet-adjust`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            action: adjustAction,
            amountRupees: rupees,
            note: adjustNote.trim(),
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        pushToast(data.error || 'Wallet adjustment failed.', 'error');
        return;
      }
      pushToast(
        `${adjustAction === 'credit' ? 'Credited' : 'Debited'} ${currMeta.symbol}${rupees.toFixed(2)} for ${adjustTarget.userEmail}.`,
        'success'
      );
      setAdjustTarget(null);
      setAdjustRupees('');
      setAdjustNote('');
      await onReload();
      if (inspectData?.user.id === adjustTarget.userId) {
        await openInspect(adjustTarget.userId);
      }
    } catch {
      pushToast('Network error adjusting wallet.', 'error');
    } finally {
      setAdjustSaving(false);
    }
  };

  const submitDirectPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget || !canWriteWallets) return;
    const rupees = Number(payRupees);
    const amountPaise = Math.round(rupees * 100);
    if (!Number.isFinite(rupees) || amountPaise <= 0) {
      pushToast('Enter a valid positive INR payment amount.', 'error');
      return;
    }
    if (amountPaise > payTarget.availableBalancePaise) {
      pushToast(
        `Amount cannot exceed available balance (${formatINR(payTarget.availableBalancePaise)}).`,
        'error'
      );
      return;
    }
    const cleanUtr = payUtr.trim();
    if (cleanUtr && (cleanUtr.length < 6 || cleanUtr.length > 64)) {
      pushToast('Optional UTR / Transaction ID must be between 6 and 64 characters.', 'error');
      return;
    }
    setPaySaving(true);
    try {
      const res = await apiFetch(
        `/api/admin/users/${encodeURIComponent(payTarget.userId)}/direct-pay`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            amountPaise,
            method: payMethod,
            destinationLabel: payDestination.trim() || undefined,
            utrReference: cleanUtr || undefined,
            payoutDate: payDate,
            notes: payNote.trim() || undefined,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        pushToast(data.error || 'Failed to mark payment as paid.', 'error');
        return;
      }
      pushToast(
        `Paid & deducted ${formatINR(amountPaise)} for ${payTarget.userEmail}. New balance: ${formatINR(
          data.wallet?.availableBalancePaise ?? 0
        )}.`,
        'success'
      );
      const refreshedUserId = payTarget.userId;
      setPayTarget(null);
      await onReload();
      if (inspectData?.user.id === refreshedUserId) {
        await openInspect(refreshedUserId);
      }
    } catch {
      pushToast('Network error recording payout.', 'error');
    } finally {
      setPaySaving(false);
    }
  };

  const markPendingWithdrawalPaid = async (w: WithdrawalRecord) => {
    if (!canWriteWallets) return;
    setPendingPayBusyId(w.withdrawalId);
    try {
      const res = await apiFetch(
        `/api/admin/withdrawals/${encodeURIComponent(w.withdrawalId)}/confirm-paid`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            payoutDate: new Date().toISOString().slice(0, 10),
            notes: 'Marked Paid from User Details',
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        pushToast(data.error || 'Failed to mark withdrawal paid.', 'error');
        return;
      }
      pushToast(`Marked ${w.withdrawalId} (${formatINR(w.amountPaise)}) as Paid.`, 'success');
      await onReload();
      if (inspectData?.user.id) {
        await openInspect(inspectData.user.id);
      }
    } catch {
      pushToast('Network error confirming withdrawal payout.', 'error');
    } finally {
      setPendingPayBusyId(null);
    }
  };

  const filteredUsers = users.filter((u) => {
    if (statusFilter !== 'all' && u.status !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      u.fullName.toLowerCase().includes(q) ||
      u.username.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.mobileNumber || '').toLowerCase().includes(q)
    );
  });

  const filteredWallets = wallets.filter((w) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      w.userName.toLowerCase().includes(q) ||
      w.username.toLowerCase().includes(q) ||
      w.userEmail.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {mode === 'users' ? (
        <div
          data-testid="admin-users-subscribers-section"
          className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-[#2a2342] pb-3.5">
            <div>
              <h2 className="font-display text-base font-bold flex items-center gap-2">
                <Users className="w-4 h-4 text-[#8a2be2]" />
                <span>Users / Subscribers</span>
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-[#8b849b]">
                Registered accounts stored in server database with Name, Gmail/Email, Phone Number, Sign-up Date, Current Balance, and one-click Mail / Call / WhatsApp contact actions.
              </p>
            </div>
            <span className="text-xs text-slate-500 font-mono">
              Showing {filteredUsers.length} of {users.length} subscribers
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, @username, email, mobile..."
                  className="h-9 pl-8 pr-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-xs w-64 sm:w-72"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                aria-label="Filter users by status"
                className="h-9 px-2.5 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-xs"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
                <option value="blocked">Blocked</option>
                <option value="deleted">Deleted</option>
              </select>
            </div>
          </div>

          {filteredUsers.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">No matching subscribers found.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-[#2a2342] text-slate-500">
                    <th className="py-2.5 pr-3">Subscriber</th>
                    <th className="py-2.5 pr-3">Email &amp; Phone (Direct Contact)</th>
                    <th className="py-2.5 pr-3">Signed Up</th>
                    <th className="py-2.5 pr-3">Activity</th>
                    <th className="py-2.5 pr-3">Status</th>
                    <th className="py-2.5 pr-3 text-right">Balance ({getActiveSiteCurrency()})</th>
                    <th className="py-2.5 text-right">Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#2a2342]">
                  {filteredUsers.map((u) => {
                    const mailHref = buildMailtoHref(u.email, `LinkEarn Support — ${u.fullName}`);
                    const telHref = buildTelHref(u.mobileNumber);
                    const waHref = buildWhatsAppHref(
                      u.mobileNumber,
                      `Hello ${u.fullName}, contacting you from LinkEarn Support.`
                    );
                    return (
                    <tr
                      key={u.id}
                      data-testid={`admin-user-row-${u.id}`}
                      className="hover:bg-slate-50/70 dark:hover:bg-[#120e1f]/60 align-top"
                    >
                      <td className="py-3 pr-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => void openInspect(u.id)}
                          className="text-left group"
                        >
                          <p className="font-semibold text-slate-900 dark:text-white group-hover:text-[#7c3aed] dark:group-hover:text-[#c084fc] underline-offset-2 group-hover:underline">
                            {u.fullName}
                          </p>
                          <p className="font-mono text-[#3977ff]">@{u.username}</p>
                        </button>
                      </td>
                      <td className="py-3 pr-3 space-y-1.5 min-w-[290px]">
                        <div className="flex items-center gap-1.5 whitespace-nowrap">
                          <span className="text-slate-800 dark:text-slate-200 font-medium">
                            {u.email}
                          </span>
                          {mailHref && (
                            <a
                              href={mailHref}
                              aria-label={`Email ${u.fullName}`}
                              title={`Send Email to ${u.email}`}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#3977ff]/12 text-[#2563eb] dark:text-[#60a5fa] hover:bg-[#3977ff]/20 font-medium text-[10px] shrink-0"
                            >
                              <Mail className="w-3 h-3" />
                              <span>Mail</span>
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => void copyContactValue(u.email, 'Email')}
                            aria-label={`Copy email for ${u.fullName}`}
                            title="Copy Email"
                            className="inline-flex items-center justify-center p-1 rounded border border-slate-200 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#120e1f] text-slate-500 shrink-0"
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                        </div>
                        <div className="flex items-center gap-1.5 whitespace-nowrap">
                          {u.mobileNumber && telHref ? (
                            <>
                              <span className="text-[11px] font-mono text-slate-600 dark:text-slate-300">
                                {u.mobileNumber}
                              </span>
                              <a
                                href={telHref}
                                aria-label={`Call ${u.fullName}`}
                                title={`Call ${u.mobileNumber}`}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-500/12 text-sky-700 dark:text-sky-300 hover:bg-sky-500/20 font-medium text-[10px] shrink-0"
                              >
                                <Phone className="w-3 h-3" />
                                <span>Call</span>
                              </a>
                              {waHref && (
                                <a
                                  href={waHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  aria-label={`WhatsApp ${u.fullName}`}
                                  title={`WhatsApp ${u.mobileNumber}`}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25 font-medium text-[10px] shrink-0"
                                >
                                  <MessageCircle className="w-3 h-3" />
                                  <span>WhatsApp</span>
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => void copyContactValue(u.mobileNumber, 'Phone number')}
                                aria-label={`Copy phone for ${u.fullName}`}
                                title="Copy Phone Number"
                                className="inline-flex items-center justify-center p-1 rounded border border-slate-200 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#120e1f] text-slate-500 shrink-0"
                              >
                                <Copy className="w-3 h-3" />
                              </button>
                            </>
                          ) : (
                            <span className="text-[11px] font-mono text-slate-400">
                              No phone saved
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 pr-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                          <Calendar className="w-3 h-3 text-slate-400" />
                          <span>{formatSignupDate(u.createdAt)}</span>
                        </span>
                      </td>
                      <td className="py-3 pr-3 text-[11px] text-slate-500 font-mono whitespace-nowrap">
                        {u.linksCount ?? 0} links · {u.filesCount ?? 0} files · {u.withdrawalsCount ?? 0} wd
                      </td>
                      <td className="py-3 pr-3 whitespace-nowrap">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded text-[11px] font-semibold capitalize ${
                            u.status === 'active'
                              ? 'bg-[#16A36A]/15 text-[#16A36A]'
                              : u.status === 'suspended'
                              ? 'bg-[#E7A23B]/15 text-[#E7A23B]'
                              : 'bg-[#E05252]/15 text-[#E05252]'
                          }`}
                        >
                          {u.status}
                        </span>
                      </td>
                      <td className="py-3 pr-3 text-right font-mono font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                        {formatINR(u.wallet?.availableBalancePaise ?? 0)}
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => void openInspect(u.id)}
                            className="px-2 py-1 rounded border border-slate-300 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#120e1f] inline-flex items-center gap-1 text-[11px]"
                          >
                            <Eye className="w-3 h-3" /> Details
                          </button>
                          {canWriteWallets && u.status !== 'deleted' && (u.wallet?.availableBalancePaise ?? 0) > 0 && (
                            <button
                              type="button"
                              data-testid={`admin-pay-user-${u.id}`}
                              onClick={() =>
                                openDirectPay({
                                  userId: u.id,
                                  userName: u.fullName,
                                  userEmail: u.email,
                                  availableBalancePaise: u.wallet?.availableBalancePaise ?? 0,
                                  totalWithdrawalsPaise: u.wallet?.totalWithdrawalsPaise ?? 0,
                                })
                              }
                              className="px-2 py-1 rounded bg-[#16A36A] hover:bg-[#138c5a] text-white font-semibold inline-flex items-center gap-1 text-[11px]"
                            >
                              <Banknote className="w-3 h-3" /> Pay
                            </button>
                          )}
                          {canWriteWallets && u.status !== 'deleted' && (
                            <button
                              type="button"
                              onClick={() =>
                                setAdjustTarget({
                                  userId: u.id,
                                  userName: u.fullName,
                                  userEmail: u.email,
                                  availableBalancePaise: u.wallet?.availableBalancePaise ?? 0,
                                })
                              }
                              className="px-2 py-1 rounded bg-[#3977ff]/10 text-[#3977ff] font-semibold inline-flex items-center gap-1 text-[11px]"
                            >
                              <Wallet className="w-3 h-3" /> Wallet
                            </button>
                          )}
                          {canWriteUsers && u.status !== 'active' && u.status !== 'deleted' && (
                            <button
                              type="button"
                              disabled={busyId === u.id}
                              onClick={() => void updateUserStatus(u, 'active')}
                              className="px-2 py-1 rounded bg-[#16A36A] text-white font-semibold inline-flex items-center gap-1 text-[11px]"
                            >
                              <UserCheck className="w-3 h-3" /> Activate
                            </button>
                          )}
                          {canWriteUsers && u.status === 'active' && (
                            <button
                              type="button"
                              disabled={busyId === u.id}
                              onClick={() => void updateUserStatus(u, 'suspended')}
                              className="px-2 py-1 rounded bg-[#E7A23B]/15 text-[#E7A23B] font-semibold inline-flex items-center gap-1 text-[11px]"
                            >
                              <ShieldAlert className="w-3 h-3" /> Suspend
                            </button>
                          )}
                          {canWriteUsers && u.status !== 'blocked' && u.status !== 'deleted' && (
                            <button
                              type="button"
                              disabled={busyId === u.id}
                              onClick={() => void updateUserStatus(u, 'blocked')}
                              className="px-2 py-1 rounded bg-[#E05252]/15 text-[#E05252] font-semibold inline-flex items-center gap-1 text-[11px]"
                            >
                              <Ban className="w-3 h-3" /> Block
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold">User Wallets &amp; Balance Control</h2>
              <p className="text-xs text-slate-500">
                All wallet credits and debits are atomically recorded in the immutable transaction ledger.
              </p>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search wallet holder..."
                className="h-9 pl-8 pr-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-xs w-64"
              />
            </div>
          </div>

          {filteredWallets.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">No user wallets available yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-[#2a2342] text-slate-500">
                    <th className="py-2.5 pr-3">Account</th>
                    <th className="py-2.5 pr-3 text-right">Available</th>
                    <th className="py-2.5 pr-3 text-right">Pending Lock</th>
                    <th className="py-2.5 pr-3 text-right">Total Earnings</th>
                    <th className="py-2.5 pr-3 text-right">Total Paid</th>
                    <th className="py-2.5 pr-3 text-right">Referral Bonus</th>
                    <th className="py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#2a2342]">
                  {filteredWallets.map((w) => (
                    <tr key={w.walletId} className="hover:bg-slate-50/70 dark:hover:bg-[#120e1f]/60">
                      <td className="py-3 pr-3">
                        <button
                          type="button"
                          onClick={() => void openInspect(w.userId)}
                          className="text-left group"
                        >
                          <p className="font-semibold group-hover:text-[#7c3aed] dark:group-hover:text-[#c084fc] group-hover:underline">
                            {w.userName} <span className="font-mono text-[#3977ff]">@{w.username}</span>
                          </p>
                          <p className="text-[11px] text-slate-500">{w.userEmail}</p>
                        </button>
                      </td>
                      <td className="py-3 pr-3 text-right font-mono font-bold text-[#16A36A]">
                        {formatINR(w.availableBalancePaise)}
                      </td>
                      <td className="py-3 pr-3 text-right font-mono text-[#E7A23B]">
                        {formatINR(w.pendingBalancePaise)}
                      </td>
                      <td className="py-3 pr-3 text-right font-mono">{formatINR(w.totalEarningsPaise)}</td>
                      <td className="py-3 pr-3 text-right font-mono">{formatINR(w.totalWithdrawalsPaise)}</td>
                      <td className="py-3 pr-3 text-right font-mono">{formatINR(w.referralEarningsPaise)}</td>
                      <td className="py-3 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => void openInspect(w.userId)}
                            className="px-2 py-1 rounded border border-slate-300 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#120e1f] inline-flex items-center gap-1"
                          >
                            <Eye className="w-3 h-3" /> Details
                          </button>
                          {canWriteWallets && w.availableBalancePaise > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                openDirectPay({
                                  userId: w.userId,
                                  userName: w.userName,
                                  userEmail: w.userEmail,
                                  availableBalancePaise: w.availableBalancePaise,
                                  totalWithdrawalsPaise: w.totalWithdrawalsPaise,
                                })
                              }
                              className="px-2.5 py-1 rounded bg-[#16A36A] hover:bg-[#138c5a] text-white font-semibold inline-flex items-center gap-1"
                            >
                              <Banknote className="w-3 h-3" /> Pay &amp; Deduct
                            </button>
                          )}
                          {canWriteWallets && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setAdjustAction('credit');
                                  setAdjustTarget({
                                    userId: w.userId,
                                    userName: w.userName,
                                    userEmail: w.userEmail,
                                    availableBalancePaise: w.availableBalancePaise,
                                  });
                                }}
                                className="px-2.5 py-1 rounded bg-[#16A36A]/15 text-[#16A36A] font-semibold inline-flex items-center gap-1"
                              >
                                <PlusCircle className="w-3 h-3" /> Credit
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setAdjustAction('debit');
                                  setAdjustTarget({
                                    userId: w.userId,
                                    userName: w.userName,
                                    userEmail: w.userEmail,
                                    availableBalancePaise: w.availableBalancePaise,
                                  });
                                }}
                                className="px-2.5 py-1 rounded bg-[#E05252]/15 text-[#E05252] font-semibold inline-flex items-center gap-1"
                              >
                                <MinusCircle className="w-3 h-3" /> Debit
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* User Inspection Modal */}
      {(inspectLoading || inspectData) && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl max-w-4xl w-full max-h-[88vh] overflow-y-auto p-6 space-y-5 text-xs">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-display text-lg font-bold">
                  {inspectLoading ? 'Loading User Account...' : inspectData?.user.fullName}
                </h3>
                {inspectData && (
                  <div className="space-y-1.5 mt-1">
                    <p className="text-slate-500 font-mono">
                      @{inspectData.user.username} · {inspectData.user.email} ·{' '}
                      {inspectData.user.mobileNumber || 'No phone saved'} · Signed up{' '}
                      {formatSignupDate(inspectData.user.createdAt)}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      {buildMailtoHref(
                        inspectData.user.email,
                        `LinkEarn Support — ${inspectData.user.fullName}`
                      ) && (
                        <a
                          href={buildMailtoHref(
                            inspectData.user.email,
                            `LinkEarn Support — ${inspectData.user.fullName}`
                          )}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#3977ff]/12 text-[#2563eb] dark:text-[#60a5fa] font-semibold hover:bg-[#3977ff]/20"
                        >
                          <Mail className="w-3.5 h-3.5" />
                          <span>Email User</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => void copyContactValue(inspectData.user.email, 'Email')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#120e1f] font-medium"
                      >
                        <Copy className="w-3 h-3" />
                        <span>Copy Email</span>
                      </button>
                      {buildTelHref(inspectData.user.mobileNumber) && (
                        <a
                          href={buildTelHref(inspectData.user.mobileNumber)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-500/12 text-sky-700 dark:text-sky-300 font-semibold hover:bg-sky-500/20"
                        >
                          <Phone className="w-3.5 h-3.5" />
                          <span>Call ({inspectData.user.mobileNumber})</span>
                        </a>
                      )}
                      {buildWhatsAppHref(
                        inspectData.user.mobileNumber,
                        `Hello ${inspectData.user.fullName}, contacting you from LinkEarn Support.`
                      ) && (
                        <a
                          href={buildWhatsAppHref(
                            inspectData.user.mobileNumber,
                            `Hello ${inspectData.user.fullName}, contacting you from LinkEarn Support.`
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold hover:bg-emerald-500/25"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>WhatsApp</span>
                        </a>
                      )}
                      {inspectData.user.mobileNumber && (
                        <button
                          type="button"
                          onClick={() =>
                            void copyContactValue(inspectData.user.mobileNumber, 'Phone number')
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#120e1f] font-medium"
                        >
                          <Copy className="w-3 h-3" />
                          <span>Copy Phone</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
              <button
                type="button"
                aria-label="Close user details"
                onClick={() => {
                  setInspectData(null);
                  setIssuedReset(null);
                }}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-[#2a2342]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {inspectData && (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342]">
                    <p className="text-slate-500">Available Balance</p>
                    <p className="font-mono font-bold text-sm text-[#16A36A]">
                      {formatINR(inspectData.wallet.availableBalancePaise)}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342]">
                    <p className="text-slate-500">Pending Lock</p>
                    <p className="font-mono font-bold text-sm text-[#E7A23B]">
                      {formatINR(inspectData.wallet.pendingBalancePaise)}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342]">
                    <p className="text-slate-500">Total Earned</p>
                    <p className="font-mono font-bold text-sm">
                      {formatINR(inspectData.wallet.totalEarningsPaise)}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342]">
                    <p className="text-slate-500">Total Paid</p>
                    <p className="font-mono font-bold text-sm text-sky-600 dark:text-sky-400">
                      {formatINR(inspectData.wallet.totalWithdrawalsPaise)}
                    </p>
                  </div>
                </div>

                {canWriteWallets && inspectData.user.status !== 'deleted' && (
                  <div className="p-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/5 dark:bg-emerald-950/20 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-display font-bold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Banknote className="w-4 h-4 text-[#16A36A]" />
                        <span>Direct Payout &amp; Balance Deduction</span>
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">
                        Paying marks the amount as <span className="font-semibold text-[#16A36A]">Paid</span>, deducts it from the user&apos;s available wallet, adds it to Total Paid, and records it in both Admin &amp; User Payout History.
                      </p>
                    </div>
                    <button
                      type="button"
                      data-testid="inspect-direct-pay-btn"
                      disabled={inspectData.wallet.availableBalancePaise <= 0}
                      onClick={() => {
                        const defUpi =
                          inspectData.upiAccounts.find((u) => u.isDefault) ||
                          inspectData.upiAccounts[0];
                        const defBank =
                          inspectData.bankAccounts.find((b) => b.isDefault) ||
                          inspectData.bankAccounts[0];
                        openDirectPay({
                          userId: inspectData.user.id,
                          userName: inspectData.user.fullName,
                          userEmail: inspectData.user.email,
                          availableBalancePaise: inspectData.wallet.availableBalancePaise,
                          totalWithdrawalsPaise: inspectData.wallet.totalWithdrawalsPaise,
                          defaultUpi: defUpi?.upiId,
                          defaultBank: defBank
                            ? `${defBank.bankName} ${defBank.maskedAccountNumber}`
                            : undefined,
                        });
                      }}
                      className="px-4 h-9 rounded-lg bg-[#16A36A] hover:bg-[#138c5a] disabled:opacity-45 text-white font-semibold inline-flex items-center gap-1.5 shrink-0"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        Mark as Paid / Pay &amp; Deduct (
                        {formatINR(inspectData.wallet.availableBalancePaise)})
                      </span>
                    </button>
                  </div>
                )}

                {inspectData.activitySummary && (
                  <div className="p-4 rounded-xl border border-[#8a2be2]/25 bg-[#8a2be2]/5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-display font-bold flex items-center gap-1.5">
                        <TrendingUp className="w-4 h-4 text-[#8a2be2]" />
                        <span>Earnings Calculation (Rate &amp; Valid Activity)</span>
                      </h4>
                      <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-white/80 dark:bg-[#120e1f] border border-[#8a2be2]/25 text-[#7c3aed] dark:text-[#d8b4fe]">
                        {formatINR(inspectData.activitySummary.ratePerValidDownloadPaise)} / valid download ·{' '}
                        {formatINR(inspectData.activitySummary.globalCpmPaise)} CPM
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono text-[11px]">
                      <div className="p-2.5 rounded-lg bg-white/75 dark:bg-[#120e1f] border border-slate-200/70 dark:border-[#2a2342]">
                        <p className="text-slate-500">Uploaded Files</p>
                        <p className="font-bold text-sm">{inspectData.activitySummary.totalFiles}</p>
                        <p className="text-[10px] text-slate-500">
                          {inspectData.activitySummary.totalFileDownloads} dl ({inspectData.activitySummary.totalEligibleFileDownloads} valid)
                        </p>
                      </div>
                      <div className="p-2.5 rounded-lg bg-white/75 dark:bg-[#120e1f] border border-slate-200/70 dark:border-[#2a2342]">
                        <p className="text-slate-500">Short Links</p>
                        <p className="font-bold text-sm">{inspectData.activitySummary.totalShortLinks}</p>
                        <p className="text-[10px] text-slate-500">
                          {inspectData.activitySummary.totalClicks} clicks ({inspectData.activitySummary.totalValidClicks} valid)
                        </p>
                      </div>
                      <div className="p-2.5 rounded-lg bg-white/75 dark:bg-[#120e1f] border border-slate-200/70 dark:border-[#2a2342]">
                        <p className="text-slate-500">Valid Events × Rate</p>
                        <p className="font-bold text-sm text-[#7c3aed] dark:text-[#c084fc]">
                          {formatINR(inspectData.activitySummary.estimatedEarningsFromValidEventsPaise)}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {inspectData.activitySummary.combinedValidEvents} × {formatINR(inspectData.activitySummary.ratePerValidDownloadPaise)}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-lg bg-white/75 dark:bg-[#120e1f] border border-slate-200/70 dark:border-[#2a2342]">
                        <p className="text-slate-500">Credited Activity</p>
                        <p className="font-bold text-sm text-[#16A36A]">
                          {formatINR(inspectData.activitySummary.creditedActivityEarningsPaise)}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          Files: {formatINR(inspectData.activitySummary.fileEarningsPaise)}
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                <div className="p-4 rounded-xl border border-slate-200 dark:border-[#2a2342] space-y-2">
                  <h4 className="font-display font-bold flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-[#3977ff]" />
                    <span>Uploaded Files ({inspectData.uploadedFiles?.length || 0})</span>
                  </h4>
                  {!inspectData.uploadedFiles || inspectData.uploadedFiles.length === 0 ? (
                    <p className="text-slate-500">No files uploaded by this user yet.</p>
                  ) : (
                    <div className="overflow-x-auto max-h-52 overflow-y-auto">
                      <table className="w-full text-left text-[11px]">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-[#2a2342] text-slate-500">
                            <th className="py-1.5 pr-2">File Name</th>
                            <th className="py-1.5 pr-2">Code</th>
                            <th className="py-1.5 pr-2 text-right">Downloads</th>
                            <th className="py-1.5 pr-2 text-right">Valid</th>
                            <th className="py-1.5 pr-2 text-right">Earned</th>
                            <th className="py-1.5 text-right">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-[#2a2342]">
                          {inspectData.uploadedFiles.map((f) => (
                            <tr key={f.fileId}>
                              <td className="py-2 pr-2 font-medium max-w-[240px] truncate" title={f.originalName}>
                                {f.originalName}
                              </td>
                              <td className="py-2 pr-2 font-mono text-[#3977ff]">/{f.shortCode}</td>
                              <td className="py-2 pr-2 text-right font-mono">{f.downloadCount || 0}</td>
                              <td className="py-2 pr-2 text-right font-mono text-[#16A36A] font-semibold">
                                {f.eligibleDownloads || 0}
                              </td>
                              <td className="py-2 pr-2 text-right font-mono font-semibold">
                                {formatINR(f.earningsPaise || 0)}
                              </td>
                              <td className="py-2 text-right capitalize">{f.status}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div className="p-4 rounded-xl border border-slate-200 dark:border-[#2a2342] space-y-2">
                  <h4 className="font-display font-bold flex items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5 text-[#8a2be2]" />
                    <span>Short Links ({inspectData.shortLinks?.length || 0})</span>
                  </h4>
                  {!inspectData.shortLinks || inspectData.shortLinks.length === 0 ? (
                    <p className="text-slate-500">No short links created by this user yet.</p>
                  ) : (
                    <div className="overflow-x-auto max-h-52 overflow-y-auto">
                      <table className="w-full text-left text-[11px]">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-[#2a2342] text-slate-500">
                            <th className="py-1.5 pr-2">Title / Code</th>
                            <th className="py-1.5 pr-2">Type</th>
                            <th className="py-1.5 pr-2 text-right">Clicks</th>
                            <th className="py-1.5 pr-2 text-right">Valid</th>
                            <th className="py-1.5 pr-2 text-right">Earned</th>
                            <th className="py-1.5 text-right">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-[#2a2342]">
                          {inspectData.shortLinks.map((l) => (
                            <tr key={l.shortCode}>
                              <td className="py-2 pr-2 max-w-[260px]">
                                <p className="font-medium truncate" title={l.title || l.destinationUrl}>
                                  {l.title || l.fileName || l.destinationUrl}
                                </p>
                                <p className="font-mono text-[10px] text-[#3977ff] truncate">
                                  /go/{l.shortCode}
                                </p>
                              </td>
                              <td className="py-2 pr-2 uppercase font-mono text-[10px]">
                                {l.targetType || (l.fileName ? 'file' : 'url')}
                              </td>
                              <td className="py-2 pr-2 text-right font-mono">{l.totalClicks || 0}</td>
                              <td className="py-2 pr-2 text-right font-mono text-[#16A36A] font-semibold">
                                {l.eligibleClicks || 0}
                              </td>
                              <td className="py-2 pr-2 text-right font-mono font-semibold">
                                {formatINR(l.earningsPaise || 0)}
                              </td>
                              <td className="py-2 text-right capitalize">{l.status}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-[#2a2342] space-y-2">
                    <h4 className="font-display font-bold">Saved UPI Handles ({inspectData.upiAccounts.length})</h4>
                    {inspectData.upiAccounts.length === 0 ? (
                      <p className="text-slate-500">No UPI IDs linked.</p>
                    ) : (
                      inspectData.upiAccounts.map((u) => (
                        <div key={u.upiAccountId} className="flex justify-between items-center py-1 border-b border-slate-100 dark:border-[#2a2342] last:border-0">
                          <div>
                            <p className="font-mono font-semibold">{u.upiId}</p>
                            <p className="text-[11px] text-slate-500">{u.provider} · {u.accountHolderName}</p>
                          </div>
                          <span className="capitalize text-[11px] font-semibold">{u.verificationStatus}</span>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="p-4 rounded-xl border border-slate-200 dark:border-[#2a2342] space-y-2">
                    <h4 className="font-display font-bold">Encrypted Bank Accounts ({inspectData.bankAccounts.length})</h4>
                    {inspectData.bankAccounts.length === 0 ? (
                      <p className="text-slate-500">No bank accounts linked.</p>
                    ) : (
                      inspectData.bankAccounts.map((b) => (
                        <div key={b.bankAccountId} className="flex justify-between items-center py-1 border-b border-slate-100 dark:border-[#2a2342] last:border-0">
                          <div>
                            <p className="font-mono font-semibold">{b.bankName} · {b.maskedAccountNumber}</p>
                            <p className="text-[11px] text-slate-500">IFSC {b.ifscCode} · {b.accountHolderName}</p>
                          </div>
                          <span className="capitalize text-[11px] font-semibold">{b.verificationStatus}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <h4 className="font-display font-bold">
                    Payout &amp; Withdrawal History ({inspectData.withdrawals.length})
                  </h4>
                  {inspectData.withdrawals.length === 0 ? (
                    <p className="text-slate-500">No withdrawal or payout history yet.</p>
                  ) : (
                    <div className="space-y-1.5 max-h-56 overflow-y-auto">
                      {inspectData.withdrawals.map((w) => {
                        const isFinal = w.status === 'paid' || w.status === 'rejected';
                        return (
                          <div
                            key={w.withdrawalId}
                            className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#120e1f] border border-slate-200/70 dark:border-[#2a2342] flex flex-wrap items-center justify-between gap-2"
                          >
                            <div className="space-y-0.5 min-w-0">
                              <p className="font-mono font-semibold">
                                {w.withdrawalId} · {w.destinationLabel}
                                {w.utrReference ? ` · UTR ${w.utrReference}` : ''}
                              </p>
                              <p className="text-[10px] text-slate-500">
                                {w.payoutDate || w.createdAt.slice(0, 10)} · {w.method.replace('_', ' ').toUpperCase()}
                                {w.adminNote ? ` · ${w.adminNote}` : ''}
                                {w.rejectionReason ? ` · Rejected: ${w.rejectionReason}` : ''}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-mono font-bold">{formatINR(w.amountPaise)}</span>
                              <span
                                className={`px-2 py-0.5 rounded uppercase text-[10px] font-bold ${
                                  w.status === 'paid'
                                    ? 'bg-[#16A36A]/15 text-[#16A36A]'
                                    : w.status === 'rejected'
                                    ? 'bg-[#E05252]/15 text-[#E05252]'
                                    : 'bg-[#E7A23B]/15 text-[#E7A23B]'
                                }`}
                              >
                                {w.status.replace('_', ' ')}
                              </span>
                              {canWriteWallets && !isFinal && (
                                <button
                                  type="button"
                                  disabled={pendingPayBusyId === w.withdrawalId}
                                  onClick={() => void markPendingWithdrawalPaid(w)}
                                  className="px-2 py-1 rounded bg-[#16A36A] text-white text-[10px] font-semibold"
                                >
                                  {pendingPayBusyId === w.withdrawalId ? '...' : 'Mark Paid'}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {canWriteUsers && inspectData.user.status !== 'deleted' && (
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <h4 className="font-display font-bold flex items-center gap-1.5">
                          <KeyRound className="w-3.5 h-3.5 text-[#8a2be2]" />
                          Account Password Recovery
                        </h4>
                        <p className="text-[11px] text-slate-500 dark:text-[#8b849b]">
                          Generate an audited 30-minute single-use password reset link for this publisher.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={issuingReset}
                        onClick={() => void handleGenerateResetLink(inspectData.user.id)}
                        className="px-3.5 py-2 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] hover:opacity-95 disabled:opacity-50 text-white font-semibold shrink-0"
                      >
                        {issuingReset ? 'Generating...' : 'Generate 1-Time Password Reset Link'}
                      </button>
                    </div>

                    {issuedReset && (
                      <div className="p-3 rounded-lg bg-white dark:bg-[#1a1528] border border-emerald-200 dark:border-[#2ecc71]/35 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#16A36A] dark:text-[#2ecc71]">
                            {issuedReset.emailDispatched
                              ? 'Reset link generated & emailed'
                              : 'Reset link ready (copy securely)'}
                          </span>
                          {issuedReset.expiresAt && (
                            <span className="text-[11px] text-slate-500">
                              Expires {new Date(issuedReset.expiresAt).toLocaleTimeString()}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            readOnly
                            aria-label="Generated 1-time reset URL"
                            value={issuedReset.resetUrl}
                            className="flex-1 h-8 px-2.5 rounded border border-slate-200 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono text-[11px]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard.writeText(issuedReset.resetUrl);
                              pushToast('Reset link copied to clipboard.', 'success');
                            }}
                            className="h-8 px-2.5 rounded border border-slate-200 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#120e1f] inline-flex items-center gap-1 font-semibold"
                          >
                            <Copy className="w-3.5 h-3.5" /> Copy
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Wallet Adjustment Modal */}
      {adjustTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={submitWalletAdjust}
            className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl max-w-md w-full p-6 space-y-4 text-xs"
          >
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-display text-base font-bold">Adjust User Wallet</h3>
                <p className="text-slate-500">
                  {adjustTarget.userName} ({adjustTarget.userEmail})
                </p>
                <p className="mt-1 font-mono text-[#16A36A] font-semibold">
                  Current Available: {formatINR(adjustTarget.availableBalancePaise)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-[#2a2342]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAdjustAction('credit')}
                className={`h-9 rounded-lg font-semibold border ${
                  adjustAction === 'credit'
                    ? 'bg-[#16A36A] text-white border-[#16A36A]'
                    : 'border-slate-300 dark:border-[#2a2342]'
                }`}
              >
                + Credit Bonus
              </button>
              <button
                type="button"
                onClick={() => setAdjustAction('debit')}
                className={`h-9 rounded-lg font-semibold border ${
                  adjustAction === 'debit'
                    ? 'bg-[#E05252] text-white border-[#E05252]'
                    : 'border-slate-300 dark:border-[#2a2342]'
                }`}
              >
                - Debit Adjustment
              </button>
            </div>

            <div>
              <label className="block font-medium mb-1">Amount ({getCurrencyMeta(getActiveSiteCurrency()).label})</label>
              <input
                type="number"
                required
                min="1"
                step="0.01"
                value={adjustRupees}
                onChange={(e) => setAdjustRupees(e.target.value)}
                placeholder="e.g. 500"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
              />
            </div>

            <div>
              <label className="block font-medium mb-1">Mandatory Audit Note</label>
              <input
                type="text"
                required
                minLength={3}
                value={adjustNote}
                onChange={(e) => setAdjustNote(e.target.value)}
                placeholder="Reason visible in financial ledger & audit log"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="px-4 h-9 rounded-lg border border-slate-300 dark:border-[#2a2342]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={adjustSaving}
                className="px-4 h-9 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white font-semibold inline-flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {adjustSaving ? 'Applying...' : 'Commit Adjustment'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Direct Pay & Deduct ("Mark as Paid") Modal */}
      {payTarget && (() => {
        const payPaise = Number.isFinite(Number(payRupees))
          ? Math.round(Number(payRupees) * 100)
          : 0;
        const remainingPaise = Math.max(0, payTarget.availableBalancePaise - Math.max(0, payPaise));
        const nextTotalPaidPaise = payTarget.totalWithdrawalsPaise + Math.max(0, payPaise);
        const overBalance = payPaise > payTarget.availableBalancePaise;
        return (
          <div className="fixed inset-0 z-[60] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
            <form
              onSubmit={submitDirectPay}
              className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl max-w-md w-full p-6 space-y-4 text-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-bold text-[#16A36A] flex items-center gap-1.5">
                    <Banknote className="w-4 h-4" />
                    <span>Mark as Paid / Pay &amp; Deduct</span>
                  </h3>
                  <p className="text-slate-500 mt-0.5">
                    {payTarget.userName} ({payTarget.userEmail})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPayTarget(null)}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-[#2a2342]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342] font-mono text-center">
                <div>
                  <p className="text-[10px] text-slate-500">Current</p>
                  <p className="font-bold text-slate-900 dark:text-white">
                    {formatINR(payTarget.availableBalancePaise)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-500">After Pay</p>
                  <p className={`font-bold ${overBalance ? 'text-rose-500' : 'text-[#16A36A]'}`}>
                    {overBalance ? 'Invalid' : formatINR(remainingPaise)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-500">Total Paid</p>
                  <p className="font-bold text-sky-600 dark:text-sky-400">
                    {formatINR(nextTotalPaidPaise)}
                  </p>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="direct-pay-amount" className="font-medium">
                    Payment Amount (INR ₹)
                  </label>
                  <button
                    type="button"
                    onClick={() => setPayRupees((payTarget.availableBalancePaise / 100).toFixed(2))}
                    className="text-[11px] font-semibold text-[#3977ff] hover:underline"
                  >
                    Pay Full ({formatINR(payTarget.availableBalancePaise)})
                  </button>
                </div>
                <input
                  id="direct-pay-amount"
                  type="number"
                  required
                  min="0.01"
                  max={(payTarget.availableBalancePaise / 100).toFixed(2)}
                  step="0.01"
                  value={payRupees}
                  onChange={(e) => setPayRupees(e.target.value)}
                  placeholder="e.g. 200"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPayMethod('upi');
                    if (payTarget.defaultUpi) setPayDestination(payTarget.defaultUpi);
                  }}
                  className={`h-9 rounded-lg font-semibold border ${
                    payMethod === 'upi'
                      ? 'bg-[#3977ff] text-white border-[#3977ff]'
                      : 'border-slate-300 dark:border-[#2a2342]'
                  }`}
                >
                  UPI Payout
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPayMethod('bank_transfer');
                    if (payTarget.defaultBank) setPayDestination(payTarget.defaultBank);
                  }}
                  className={`h-9 rounded-lg font-semibold border ${
                    payMethod === 'bank_transfer'
                      ? 'bg-[#3977ff] text-white border-[#3977ff]'
                      : 'border-slate-300 dark:border-[#2a2342]'
                  }`}
                >
                  Bank Transfer
                </button>
              </div>

              <div>
                <label htmlFor="direct-pay-dest" className="block font-medium mb-1">
                  Paid To (UPI ID / Bank, Optional)
                </label>
                <input
                  id="direct-pay-dest"
                  type="text"
                  maxLength={120}
                  value={payDestination}
                  onChange={(e) => setPayDestination(e.target.value)}
                  placeholder={payMethod === 'upi' ? 'e.g. name@okaxis' : 'e.g. SBI ****1234'}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="direct-pay-utr" className="block font-medium mb-1">
                    UTR / Txn ID (Optional)
                  </label>
                  <input
                    id="direct-pay-utr"
                    type="text"
                    maxLength={64}
                    value={payUtr}
                    onChange={(e) => setPayUtr(e.target.value)}
                    placeholder="6–64 chars"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="direct-pay-date" className="block font-medium mb-1">
                    Payment Date
                  </label>
                  <input
                    id="direct-pay-date"
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="direct-pay-note" className="block font-medium mb-1">
                  Note (Visible to User &amp; History)
                </label>
                <input
                  id="direct-pay-note"
                  type="text"
                  maxLength={240}
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  placeholder="e.g. Paid via PhonePe / 1,000 downloads settlement"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayTarget(null)}
                  className="px-4 h-9 rounded-lg border border-slate-300 dark:border-[#2a2342]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={paySaving || overBalance || payPaise <= 0}
                  className="px-4 h-9 rounded-lg bg-[#16A36A] hover:bg-[#138c5a] disabled:opacity-50 text-white font-semibold inline-flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{paySaving ? 'Processing...' : 'Confirm & Mark as Paid'}</span>
                </button>
              </div>
            </form>
          </div>
        );
      })()}
    </div>
  );
}
