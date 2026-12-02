import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  IndianRupee,
  Search,
  TrendingUp,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { formatINR } from '../../lib/core/economics';
import { buildCsv } from '../../lib/core/sanitize';
import { useToast } from '../../components/ToastProvider';
import { apiFetch } from '../../lib/sessionMemory';
import type {
  AdminOverviewMetrics,
  PayoutTransactionRecord,
  WalletTransactionRecord,
  WithdrawalRecord,
} from '../../types/linkearn';

export interface RevenueAnalyticsPayload {
  overview: AdminOverviewMetrics;
  clickRatePaise: number;
  platformCommissionPct: number;
  referralCommissionPct: number;
  globalCpmPaise: number;
  recentEarningTransactions: WalletTransactionRecord[];
  payoutTransactions: PayoutTransactionRecord[];
}

export function AdminWithdrawalsPaymentsSection({
  mode,
  withdrawals,
  payouts,
  transactions,
  revenueData,
  canWriteWithdrawals,
  onReload,
}: {
  mode: 'withdrawals' | 'payments' | 'transactions' | 'earnings' | 'revenue';
  withdrawals: WithdrawalRecord[];
  payouts: PayoutTransactionRecord[];
  transactions: WalletTransactionRecord[];
  revenueData: RevenueAnalyticsPayload | null;
  canWriteWithdrawals: boolean;
  onReload: () => Promise<void>;
}) {
  const { pushToast } = useToast();
  const [search, setSearch] = useState('');
  const [wdFilter, setWdFilter] = useState<string>('all');
  const [txTypeFilter, setTxTypeFilter] = useState<string>('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Confirm Paid Modal (optional UTR / Transaction Reference + Payout Date)
  const [payTarget, setPayTarget] = useState<WithdrawalRecord | null>(null);
  const [utrInput, setUtrInput] = useState('');
  const [payoutDateInput, setPayoutDateInput] = useState(() => new Date().toISOString().slice(0, 10));
  const [payNotesInput, setPayNotesInput] = useState('');

  // Approve Modal (optional UTR / Transaction ID)
  const [approveTarget, setApproveTarget] = useState<WithdrawalRecord | null>(null);
  const [approveUtrInput, setApproveUtrInput] = useState('');

  // Reject Modal (requires rejection reason; triggers atomic wallet refund)
  const [rejectTarget, setRejectTarget] = useState<WithdrawalRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const updateStatus = async (
    w: WithdrawalRecord,
    status: 'under_review' | 'approved' | 'processing',
    utrReference?: string
  ) => {
    if (!canWriteWithdrawals) return;
    const trimmedUtr = utrReference?.trim() || '';
    if (trimmedUtr && (trimmedUtr.length < 6 || trimmedUtr.length > 64)) {
      pushToast('Optional Transaction / UTR ID must be between 6 and 64 characters if entered.', 'error');
      return;
    }
    setBusyId(w.withdrawalId);
    try {
      const res = await apiFetch(
        `/api/admin/withdrawals/${encodeURIComponent(w.withdrawalId)}/status`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            status,
            ...(trimmedUtr ? { utrReference: trimmedUtr } : {}),
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        pushToast(data.error || 'Status update failed.', 'error');
        return;
      }
      pushToast(`Withdrawal ${w.withdrawalId} moved to ${status.replace('_', ' ')}.`, 'success');
      if (status === 'approved') {
        setApproveTarget(null);
        setApproveUtrInput('');
      }
      await onReload();
    } catch {
      pushToast('Network error updating withdrawal status.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const confirmPaid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget || !canWriteWithdrawals) return;
    const trimmedUtr = utrInput.trim();
    if (trimmedUtr && (trimmedUtr.length < 6 || trimmedUtr.length > 64)) {
      pushToast('Optional Transaction / UTR ID must be between 6 and 64 characters if entered.', 'error');
      return;
    }
    setBusyId(payTarget.withdrawalId);
    try {
      const res = await apiFetch(
        `/api/admin/withdrawals/${encodeURIComponent(payTarget.withdrawalId)}/confirm-paid`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            utrReference: trimmedUtr,
            payoutDate: payoutDateInput,
            notes: payNotesInput.trim(),
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        pushToast(data.error || 'Unable to confirm payout.', 'error');
        return;
      }
      pushToast(
        trimmedUtr
          ? `Marked ${payTarget.withdrawalId} Paid (UTR: ${trimmedUtr}).`
          : `Marked ${payTarget.withdrawalId} Paid.`,
        'success'
      );
      setPayTarget(null);
      setUtrInput('');
      setPayNotesInput('');
      await onReload();
    } catch {
      pushToast('Network error confirming payout.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const confirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget || !canWriteWithdrawals) return;
    if (rejectReason.trim().length < 3) {
      pushToast('Please provide a clear rejection reason.', 'error');
      return;
    }
    setBusyId(rejectTarget.withdrawalId);
    try {
      const res = await apiFetch(
        `/api/admin/withdrawals/${encodeURIComponent(rejectTarget.withdrawalId)}/status`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            status: 'rejected',
            rejectionReason: rejectReason.trim(),
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        pushToast(data.error || 'Rejection failed.', 'error');
        return;
      }
      pushToast(
        `Rejected ${rejectTarget.withdrawalId} and refunded ${formatINR(rejectTarget.amountPaise)} to user wallet.`,
        'info'
      );
      setRejectTarget(null);
      setRejectReason('');
      await onReload();
    } catch {
      pushToast('Network error rejecting withdrawal.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const q = search.trim().toLowerCase();

  if (mode === 'withdrawals') {
    const filtered = withdrawals.filter((w) => {
      if (wdFilter !== 'all' && w.status !== wdFilter) return false;
      if (!q) return true;
      return (
        w.withdrawalId.toLowerCase().includes(q) ||
        w.userEmail.toLowerCase().includes(q) ||
        w.userName.toLowerCase().includes(q) ||
        w.destinationLabel.toLowerCase().includes(q) ||
        (w.utrReference || '').toLowerCase().includes(q)
      );
    });

    return (
      <div className="space-y-4">
        <div className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search ID, email, UPI/bank, UTR..."
                  className="h-9 pl-8 pr-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-xs w-64"
                />
              </div>
              <select
                value={wdFilter}
                onChange={(e) => setWdFilter(e.target.value)}
                aria-label="Filter withdrawals by status"
                className="h-9 px-2.5 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-xs"
              >
                <option value="all">All Statuses</option>
                <option value="pending">Pending</option>
                <option value="under_review">Under Review</option>
                <option value="approved">Approved</option>
                <option value="processing">Processing</option>
                <option value="paid">Paid</option>
                <option value="rejected">Rejected</option>
              </select>
            </div>
            <span className="text-xs text-slate-500 font-mono">{filtered.length} requests</span>
          </div>

          {filtered.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">No withdrawal requests match your filter.</p>
          ) : (
            <div className="space-y-3">
              {filtered.map((w) => {
                const isFinal = w.status === 'paid' || w.status === 'rejected';
                return (
                  <div
                    key={w.withdrawalId}
                    className="p-4 rounded-xl border border-slate-200 dark:border-[#2a2342] bg-slate-50/70 dark:bg-[#120e1f]/70 flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-slate-900 dark:text-white">
                          {w.withdrawalId}
                        </span>
                        <span className="font-mono font-bold text-sm text-[#16A36A]">
                          {formatINR(w.amountPaise)}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-[#3977ff]/15 text-[#3977ff] font-semibold uppercase text-[10px]">
                          {w.method === 'upi' ? 'UPI' : 'Bank Transfer'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded font-semibold uppercase text-[10px] ${
                            w.status === 'paid'
                              ? 'bg-[#16A36A]/15 text-[#16A36A]'
                              : w.status === 'rejected'
                              ? 'bg-[#E05252]/15 text-[#E05252]'
                              : 'bg-[#E7A23B]/15 text-[#E7A23B]'
                          }`}
                        >
                          {w.status.replace('_', ' ')}
                        </span>
                      </div>
                      <p className="text-slate-700 dark:text-slate-200 font-medium">
                        {w.userName} ({w.userEmail}) → <span className="font-mono">{w.destinationLabel}</span> ({w.maskedDestination})
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Submitted: {w.createdAt.slice(0, 19).replace('T', ' ')}
                        {w.utrReference ? ` · UTR: ${w.utrReference} (${w.payoutDate || ''})` : ''}
                        {w.rejectionReason ? ` · Reason: ${w.rejectionReason}` : ''}
                      </p>
                    </div>

                    {!isFinal && canWriteWithdrawals && (
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {w.status === 'pending' && (
                          <button
                            type="button"
                            disabled={busyId === w.withdrawalId}
                            onClick={() => void updateStatus(w, 'under_review')}
                            className="px-2.5 h-8 rounded-lg border border-slate-300 dark:border-[#2a2342] hover:bg-white dark:hover:bg-[#1a1528] font-medium"
                          >
                            Under Review
                          </button>
                        )}
                        {(w.status === 'pending' || w.status === 'under_review') && (
                          <button
                            type="button"
                            disabled={busyId === w.withdrawalId}
                            onClick={() => {
                              setApproveTarget(w);
                              setApproveUtrInput(w.utrReference || '');
                            }}
                            className="px-2.5 h-8 rounded-lg bg-[#3977ff]/15 text-[#3977ff] font-semibold"
                          >
                            Approve
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyId === w.withdrawalId}
                          onClick={() => {
                            setPayTarget(w);
                            setUtrInput(w.utrReference || '');
                            setPayNotesInput('');
                          }}
                          className="px-3 h-8 rounded-lg bg-[#16A36A] text-white font-semibold inline-flex items-center gap-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Mark Paid
                        </button>
                        <button
                          type="button"
                          disabled={busyId === w.withdrawalId}
                          onClick={() => {
                            setRejectTarget(w);
                            setRejectReason('');
                          }}
                          className="px-2.5 h-8 rounded-lg border border-[#E05252] text-[#E05252] font-semibold inline-flex items-center gap-1"
                        >
                          <XCircle className="w-3.5 h-3.5" /> Reject &amp; Refund
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Approve Modal (Optional Transaction / UTR ID) */}
        {approveTarget && (
          <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void updateStatus(approveTarget, 'approved', approveUtrInput);
              }}
              className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl max-w-md w-full p-6 space-y-4 text-xs"
            >
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="font-display text-base font-bold text-[#3977ff]">Approve Withdrawal</h3>
                  <p className="text-slate-500">
                    {approveTarget.withdrawalId} · {formatINR(approveTarget.amountPaise)} → {approveTarget.destinationLabel}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setApproveTarget(null)}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-[#2a2342]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div>
                <label className="block font-medium mb-1">
                  UTR / Transaction ID (Optional)
                </label>
                <input
                  type="text"
                  maxLength={64}
                  value={approveUtrInput}
                  onChange={(e) => setApproveUtrInput(e.target.value)}
                  placeholder="Optional reference (e.g. UTR432198765432)"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setApproveTarget(null)}
                  className="px-4 h-9 rounded-lg border border-slate-300 dark:border-[#2a2342]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyId === approveTarget.withdrawalId}
                  className="px-4 h-9 rounded-lg bg-[#3977ff] text-white font-semibold"
                >
                  Approve &amp; Notify User
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Confirm Paid Modal */}
        {payTarget && (
          <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
            <form
              onSubmit={confirmPaid}
              className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl max-w-md w-full p-6 space-y-4 text-xs"
            >
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="font-display text-base font-bold">Confirm Settled Payout</h3>
                  <p className="text-slate-500">
                    {payTarget.withdrawalId} · {formatINR(payTarget.amountPaise)} → {payTarget.destinationLabel}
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
              <div>
                <label className="block font-medium mb-1">Bank / UPI UTR / Transaction ID (Optional)</label>
                <input
                  type="text"
                  maxLength={64}
                  value={utrInput}
                  onChange={(e) => setUtrInput(e.target.value)}
                  placeholder="Optional UTR / Transaction ID (e.g. UTR432198765432)"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Payout Settlement Date</label>
                <input
                  type="date"
                  required
                  value={payoutDateInput}
                  onChange={(e) => setPayoutDateInput(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Admin Settlement Note (Optional)</label>
                <input
                  type="text"
                  value={payNotesInput}
                  onChange={(e) => setPayNotesInput(e.target.value)}
                  placeholder="e.g. Disbursed via IMPS / UPI"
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
                  disabled={busyId === payTarget.withdrawalId}
                  className="px-4 h-9 rounded-lg bg-[#16A36A] text-white font-semibold"
                >
                  Confirm &amp; Mark Paid
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Reject & Refund Modal */}
        {rejectTarget && (
          <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
            <form
              onSubmit={confirmReject}
              className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl max-w-md w-full p-6 space-y-4 text-xs"
            >
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="font-display text-base font-bold text-[#E05252]">Reject &amp; Refund Withdrawal</h3>
                  <p className="text-slate-500">
                    {formatINR(rejectTarget.amountPaise)} will be atomically refunded to {rejectTarget.userEmail}&apos;s available wallet.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRejectTarget(null)}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-[#2a2342]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div>
                <label className="block font-medium mb-1">Rejection Reason (Visible to User)</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="e.g. Invalid IFSC / name mismatch"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRejectTarget(null)}
                  className="px-4 h-9 rounded-lg border border-slate-300 dark:border-[#2a2342]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyId === rejectTarget.withdrawalId}
                  className="px-4 h-9 rounded-lg bg-[#E05252] text-white font-semibold"
                >
                  Reject &amp; Refund Wallet
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  if (mode === 'payments') {
    const filtered = payouts.filter(
      (p) =>
        !q ||
        p.utrReference.toLowerCase().includes(q) ||
        p.userEmail.toLowerCase().includes(q) ||
        p.withdrawalId.toLowerCase().includes(q)
    );

    return (
      <div className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold flex items-center gap-2">
              <Wallet className="w-4 h-4 text-[#16A36A]" /> Reconciled Payouts &amp; UTR Ledger ({payouts.length})
            </h2>
            <p className="text-xs text-slate-500">Completed UPI and Bank disbursements with immutable UTR proofs.</p>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search UTR or email..."
                className="h-9 pl-8 pr-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-xs w-56"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                const csv = buildCsv(
                  ['PayoutId', 'WithdrawalId', 'UserEmail', 'Method', 'Destination', 'AmountINR', 'UTR', 'PayoutDate', 'ProcessedBy'],
                  filtered.map((p) => [
                    p.payoutId,
                    p.withdrawalId,
                    p.userEmail,
                    p.method,
                    p.destinationLabel,
                    (p.amountPaise / 100).toFixed(2),
                    p.utrReference,
                    p.payoutDate,
                    p.processedByEmail,
                  ])
                );
                const a = document.createElement('a');
                a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
                a.download = 'linkearn-payouts-utr.csv';
                a.click();
              }}
              className="h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
          </div>
        </div>

        {filtered.length === 0 ? (
          <p className="text-xs text-slate-500 py-8 text-center">No settled payouts recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#2a2342] text-slate-500">
                  <th className="py-2 pr-3">Payout / UTR</th>
                  <th className="py-2 pr-3">User</th>
                  <th className="py-2 pr-3">Destination</th>
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#2a2342]">
                {filtered.map((p) => (
                  <tr key={p.payoutId}>
                    <td className="py-2.5 pr-3 font-mono">
                      <p className="font-bold text-[#16A36A]">{p.utrReference}</p>
                      <p className="text-[11px] text-slate-500">{p.payoutId}</p>
                    </td>
                    <td className="py-2.5 pr-3">
                      <p>{p.userEmail}</p>
                      <p className="text-[11px] text-slate-500">By {p.processedByEmail}</p>
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px]">{p.destinationLabel}</td>
                    <td className="py-2.5 pr-3 font-mono">{p.payoutDate}</td>
                    <td className="py-2.5 text-right font-mono font-bold">{formatINR(p.amountPaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  if (mode === 'revenue') {
    const ov = revenueData?.overview;
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Total Distributed Earnings', value: formatINR(ov?.totalEarningsDistributedPaise ?? 0) },
            { label: "Today's Earnings", value: formatINR(ov?.todayRevenuePaise ?? 0) },
            { label: 'Monthly Earnings', value: formatINR(ov?.monthlyRevenuePaise ?? 0) },
            { label: 'Total Paid Withdrawals', value: formatINR(ov?.totalPaidWithdrawalsPaise ?? 0) },
          ].map((k) => (
            <div
              key={k.label}
              className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-4"
            >
              <p className="text-xs text-slate-500">{k.label}</p>
              <p className="mt-1 font-display text-xl font-bold font-mono">{k.value}</p>
            </div>
          ))}
        </div>

        <div className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
          <div>
            <p className="text-slate-500">Global CPM Rate</p>
            <p className="font-mono font-bold text-sm">{formatINR(revenueData?.globalCpmPaise ?? 20000)} / 1K</p>
          </div>
          <div>
            <p className="text-slate-500">Per-Click Credited Rate</p>
            <p className="font-mono font-bold text-sm">{formatINR(revenueData?.clickRatePaise ?? 20)}</p>
          </div>
          <div>
            <p className="text-slate-500">Platform Commission</p>
            <p className="font-mono font-bold text-sm">{revenueData?.platformCommissionPct ?? 30}%</p>
          </div>
          <div>
            <p className="text-slate-500">Referral Commission</p>
            <p className="font-mono font-bold text-sm">{revenueData?.referralCommissionPct ?? 10}%</p>
          </div>
        </div>

        <div className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-3">
          <h3 className="font-display text-sm font-bold flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-[#8a2be2]" /> Recent Credited Revenue Transactions
          </h3>
          {(revenueData?.recentEarningTransactions || []).length === 0 ? (
            <p className="text-xs text-slate-500 py-4">No revenue credits recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-[#2a2342] text-xs">
              {(revenueData?.recentEarningTransactions || []).slice(0, 20).map((t) => (
                <div key={t.transactionId} className="py-2.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold capitalize">
                      {t.type.replace('_', ' ')} · <span className="font-mono text-slate-500">{t.userEmail || t.userId}</span>
                    </p>
                    <p className="text-slate-500">{t.note}</p>
                  </div>
                  <span className="font-mono font-bold text-[#16A36A]">+{formatINR(t.amountPaise)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // 'transactions' OR 'earnings'
  const filteredTx = transactions.filter((t) => {
    if (txTypeFilter !== 'all' && t.type !== txTypeFilter) return false;
    if (!q) return true;
    return (
      t.transactionId.toLowerCase().includes(q) ||
      (t.userEmail || '').toLowerCase().includes(q) ||
      t.reference.toLowerCase().includes(q) ||
      t.note.toLowerCase().includes(q)
    );
  });

  const LedgerCurrencyIcon = IndianRupee;

  return (
    <div className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold flex items-center gap-2">
            <LedgerCurrencyIcon className="w-4 h-4 text-[#3977ff]" /> Platform Financial Transaction Ledger ({filteredTx.length})
          </h2>
          <p className="text-xs text-slate-500">Every link earning, referral bonus, admin adjustment, and withdrawal movement.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search user, ref, note..."
              className="h-9 pl-8 pr-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-xs w-52"
            />
          </div>
          <select
            value={txTypeFilter}
            onChange={(e) => setTxTypeFilter(e.target.value)}
            aria-label="Filter transactions by type"
            className="h-9 px-2.5 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-xs"
          >
            <option value="all">All Types</option>
            <option value="link_earning">Link Earning</option>
            <option value="file_earning">File Earning</option>
            <option value="referral_bonus">Referral Bonus</option>
            <option value="admin_credit">Admin Credit</option>
            <option value="admin_debit">Admin Debit</option>
            <option value="withdrawal_reserve">Withdrawal Reserve</option>
            <option value="withdrawal_settled">Withdrawal Settled</option>
            <option value="withdrawal_refund">Withdrawal Refund</option>
          </select>
          <button
            type="button"
            onClick={() => {
              const csv = buildCsv(
                ['TxId', 'UserEmail', 'Type', 'Direction', 'AmountINR', 'BalanceAfterINR', 'Reference', 'Note', 'CreatedAt'],
                filteredTx.map((t) => [
                  t.transactionId,
                  t.userEmail || t.userId,
                  t.type,
                  t.direction,
                  (t.amountPaise / 100).toFixed(2),
                  (t.balanceAfterPaise / 100).toFixed(2),
                  t.reference,
                  t.note,
                  t.createdAt,
                ])
              );
              const a = document.createElement('a');
              a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
              a.download = 'linkearn-transactions-ledger.csv';
              a.click();
            }}
            className="h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
        </div>
      </div>

      {filteredTx.length === 0 ? (
        <p className="text-xs text-slate-500 py-8 text-center">No transactions recorded yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-[#2a2342] text-slate-500">
                <th className="py-2 pr-3">ID / Date</th>
                <th className="py-2 pr-3">User</th>
                <th className="py-2 pr-3">Type</th>
                <th className="py-2 pr-3">Note &amp; Reference</th>
                <th className="py-2 pr-3 text-right">Amount</th>
                <th className="py-2 text-right">Balance After</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#2a2342]">
              {filteredTx.map((t) => (
                <tr key={t.transactionId}>
                  <td className="py-2.5 pr-3 font-mono">
                    <p>{t.transactionId}</p>
                    <p className="text-[11px] text-slate-500">{t.createdAt.slice(0, 16).replace('T', ' ')}</p>
                  </td>
                  <td className="py-2.5 pr-3 text-[11px]">{t.userEmail || t.userId}</td>
                  <td className="py-2.5 pr-3 capitalize">{t.type.replace(/_/g, ' ')}</td>
                  <td className="py-2.5 pr-3">
                    <p>{t.note}</p>
                    <p className="font-mono text-[11px] text-slate-500">Ref: {t.reference}</p>
                  </td>
                  <td
                    className={`py-2.5 pr-3 text-right font-mono font-bold ${
                      t.direction === 'credit' ? 'text-[#16A36A]' : 'text-[#E05252]'
                    }`}
                  >
                    {t.direction === 'credit' ? '+' : '-'}
                    {formatINR(t.amountPaise)}
                  </td>
                  <td className="py-2.5 text-right font-mono">{formatINR(t.balanceAfterPaise)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
