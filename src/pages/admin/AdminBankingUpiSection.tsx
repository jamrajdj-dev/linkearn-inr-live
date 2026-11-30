import React, { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Landmark,
  Lock,
  QrCode,
  Search,
  XCircle,
} from 'lucide-react';
import { useToast } from '../../components/ToastProvider';
import { apiFetch } from '../../lib/sessionMemory';
import type { BankAccountSummary, UpiAccountSummary } from '../../types/linkearn';

export function AdminBankingUpiSection({
  mode,
  upiAccounts,
  bankAccounts,
  canWriteUpi,
  canWriteBank,
  onReload,
}: {
  mode: 'upi_accounts' | 'bank_accounts';
  upiAccounts: UpiAccountSummary[];
  bankAccounts: BankAccountSummary[];
  canWriteUpi: boolean;
  canWriteBank: boolean;
  onReload: () => Promise<void>;
}) {
  const { pushToast } = useToast();
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [revealedNumbers, setRevealedNumbers] = useState<Record<string, string>>({});

  const verifyUpi = async (id: string, status: 'verified' | 'rejected' | 'pending') => {
    if (!canWriteUpi) return;
    setBusyId(id);
    try {
      const res = await apiFetch(`/api/admin/upi-accounts/${encodeURIComponent(id)}/verify`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) {
        pushToast(data.error || 'Failed to update UPI verification.', 'error');
        return;
      }
      pushToast(`UPI account marked ${status}.`, 'success');
      await onReload();
    } catch {
      pushToast('Network error verifying UPI.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const revealBankNumber = async (id: string) => {
    if (revealedNumbers[id]) {
      setRevealedNumbers((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      return;
    }
    setBusyId(id);
    try {
      const res = await apiFetch(`/api/admin/bank-accounts/${encodeURIComponent(id)}/reveal`, {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) {
        pushToast(data.error || 'Unable to decrypt bank account number.', 'error');
        return;
      }
      setRevealedNumbers((prev) => ({ ...prev, [id]: data.accountNumber }));
      pushToast('Bank account decrypted and recorded in audit logs.', 'info');
    } catch {
      pushToast('Network error revealing bank account.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const verifyBank = async (id: string, status: 'verified' | 'rejected' | 'pending') => {
    if (!canWriteBank) return;
    setBusyId(id);
    try {
      const res = await apiFetch(`/api/admin/bank-accounts/${encodeURIComponent(id)}/verify`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) {
        pushToast(data.error || 'Failed to update bank verification.', 'error');
        return;
      }
      pushToast(`Bank account marked ${status}.`, 'success');
      await onReload();
    } catch {
      pushToast('Network error updating bank status.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const q = search.trim().toLowerCase();

  if (mode === 'upi_accounts') {
    const filtered = upiAccounts.filter(
      (u) =>
        !q ||
        u.upiId.toLowerCase().includes(q) ||
        u.accountHolderName.toLowerCase().includes(q) ||
        (u.userEmail || '').toLowerCase().includes(q) ||
        u.provider.toLowerCase().includes(q)
    );

    return (
      <div className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold flex items-center gap-2">
              <QrCode className="w-4 h-4 text-[#8a2be2]" /> Saved User UPI Handles ({upiAccounts.length})
            </h2>
            <p className="text-xs text-slate-500">
              Review and verify publisher UPI VPAs prior to manual UPI payouts. PIN/OTP is never requested.
            </p>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search UPI ID, holder, email..."
              className="h-9 pl-8 pr-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-xs w-64"
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <p className="text-xs text-slate-500 py-8 text-center">No UPI accounts linked yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#2a2342] text-slate-500">
                  <th className="py-2.5 pr-3">Publisher</th>
                  <th className="py-2.5 pr-3">Account Holder</th>
                  <th className="py-2.5 pr-3">UPI ID (VPA)</th>
                  <th className="py-2.5 pr-3">App</th>
                  <th className="py-2.5 pr-3">Status</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#2a2342]">
                {filtered.map((u) => (
                  <tr key={u.upiAccountId}>
                    <td className="py-3 pr-3">
                      <p className="font-semibold">{u.userName || 'User'}</p>
                      <p className="text-[11px] text-slate-500">{u.userEmail}</p>
                    </td>
                    <td className="py-3 pr-3">{u.accountHolderName}</td>
                    <td className="py-3 pr-3 font-mono font-semibold text-[#3977ff]">
                      {u.upiId}
                      {u.isDefault && (
                        <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-[#3977ff]/15 text-[#3977ff]">
                          Default
                        </span>
                      )}
                    </td>
                    <td className="py-3 pr-3">{u.provider}</td>
                    <td className="py-3 pr-3">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded text-[11px] font-semibold capitalize ${
                          u.verificationStatus === 'verified'
                            ? 'bg-[#16A36A]/15 text-[#16A36A]'
                            : u.verificationStatus === 'rejected'
                            ? 'bg-[#E05252]/15 text-[#E05252]'
                            : 'bg-[#E7A23B]/15 text-[#E7A23B]'
                        }`}
                      >
                        {u.verificationStatus}
                      </span>
                    </td>
                    <td className="py-3 text-right">
                      {canWriteUpi && (
                        <div className="inline-flex gap-1.5">
                          <button
                            type="button"
                            disabled={busyId === u.upiAccountId}
                            onClick={() => void verifyUpi(u.upiAccountId, 'verified')}
                            className="px-2.5 py-1 rounded bg-[#16A36A] text-white font-semibold inline-flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3 h-3" /> Verify
                          </button>
                          <button
                            type="button"
                            disabled={busyId === u.upiAccountId}
                            onClick={() => void verifyUpi(u.upiAccountId, 'rejected')}
                            className="px-2.5 py-1 rounded border border-[#E05252] text-[#E05252] font-semibold inline-flex items-center gap-1"
                          >
                            <XCircle className="w-3 h-3" /> Reject
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  const filteredBanks = bankAccounts.filter(
    (b) =>
      !q ||
      b.bankName.toLowerCase().includes(q) ||
      b.ifscCode.toLowerCase().includes(q) ||
      b.accountHolderName.toLowerCase().includes(q) ||
      (b.userEmail || '').toLowerCase().includes(q)
  );

  return (
    <div className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold flex items-center gap-2">
            <Landmark className="w-4 h-4 text-[#3977ff]" /> Encrypted User Bank Accounts ({bankAccounts.length})
          </h2>
          <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
            <Lock className="w-3.5 h-3.5 text-[#16A36A]" /> Account numbers are encrypted with AES-256-GCM at rest. Every reveal is recorded in Admin Audit Logs.
          </p>
        </div>
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search bank, IFSC, holder, email..."
            className="h-9 pl-8 pr-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-xs w-64"
          />
        </div>
      </div>

      {filteredBanks.length === 0 ? (
        <p className="text-xs text-slate-500 py-8 text-center">No user bank accounts stored yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-[#2a2342] text-slate-500">
                <th className="py-2.5 pr-3">Publisher</th>
                <th className="py-2.5 pr-3">Holder &amp; Bank</th>
                <th className="py-2.5 pr-3">Account Number</th>
                <th className="py-2.5 pr-3">IFSC / Branch</th>
                <th className="py-2.5 pr-3">Status</th>
                <th className="py-2.5 text-right">Security &amp; Verification</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#2a2342]">
              {filteredBanks.map((b) => {
                const plain = revealedNumbers[b.bankAccountId];
                return (
                  <tr key={b.bankAccountId}>
                    <td className="py-3 pr-3">
                      <p className="font-semibold">{b.userName || 'User'}</p>
                      <p className="text-[11px] text-slate-500">{b.userEmail}</p>
                    </td>
                    <td className="py-3 pr-3">
                      <p className="font-semibold">{b.accountHolderName}</p>
                      <p className="text-[11px] text-slate-500">
                        {b.bankName} ({b.accountType})
                      </p>
                    </td>
                    <td className="py-3 pr-3 font-mono font-semibold">
                      <div className="inline-flex items-center gap-1.5">
                        <span className={plain ? 'text-[#8a2be2]' : ''}>
                          {plain || b.maskedAccountNumber}
                        </span>
                        {plain && (
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(plain);
                              pushToast('Copied full account number.', 'info');
                            }}
                            title="Copy Full Account Number"
                            className="p-1 rounded hover:bg-slate-200 dark:hover:bg-[#120e1f]"
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="py-3 pr-3 font-mono">
                      <p>{b.ifscCode}</p>
                      <p className="text-[11px] text-slate-500">{b.branchName || 'Main Branch'}</p>
                    </td>
                    <td className="py-3 pr-3">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded text-[11px] font-semibold capitalize ${
                          b.verificationStatus === 'verified'
                            ? 'bg-[#16A36A]/15 text-[#16A36A]'
                            : b.verificationStatus === 'rejected'
                            ? 'bg-[#E05252]/15 text-[#E05252]'
                            : 'bg-[#E7A23B]/15 text-[#E7A23B]'
                        }`}
                      >
                        {b.verificationStatus}
                      </span>
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        <button
                          type="button"
                          disabled={busyId === b.bankAccountId}
                          onClick={() => void revealBankNumber(b.bankAccountId)}
                          className="px-2.5 py-1 rounded border border-slate-300 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#120e1f] inline-flex items-center gap-1 font-medium"
                        >
                          {plain ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                          {plain ? 'Hide' : 'Reveal Full Number'}
                        </button>
                        {canWriteBank && (
                          <>
                            <button
                              type="button"
                              disabled={busyId === b.bankAccountId}
                              onClick={() => void verifyBank(b.bankAccountId, 'verified')}
                              className="px-2.5 py-1 rounded bg-[#16A36A] text-white font-semibold"
                            >
                              Verify
                            </button>
                            <button
                              type="button"
                              disabled={busyId === b.bankAccountId}
                              onClick={() => void verifyBank(b.bankAccountId, 'rejected')}
                              className="px-2.5 py-1 rounded border border-[#E05252] text-[#E05252] font-semibold"
                            >
                              Reject
                            </button>
                          </>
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
  );
}
