import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Building2,
  CheckCircle2,
  Clock,
  Download,
  IndianRupee,
  Landmark,
  Plus,
  ShieldCheck,
  Smartphone,
  Star,
  Trash2,
  Wallet,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../lib/authContext';
import { subscribeWalletUpdates } from '../lib/walletSync';
import { formatCurrency, formatINR, getCurrencyMeta } from '../lib/core/economics';
import {
  sumDailyNonRejectedWithdrawals,
  validateWithdrawalBounds,
} from '../lib/core/accountValidators';
import { buildCsv } from '../lib/core/sanitize';
import { AnimatedTabPanel, MotionCard, StaggerGrid, StaggerItem } from '../components/PageMotion';
import { LiveCpmBanner } from '../components/LiveCpmBanner';
import { useToast } from '../components/ToastProvider';
import { AppLink } from '../lib/router';
import type {
  BankAccountSummary,
  UpiAccountSummary,
  UserWalletSummary,
  WalletTransactionRecord,
  WithdrawalRecord,
} from '../types/linkearn';

interface WalletLimits {
  minWithdrawalPaise: number;
  maxWithdrawalPaise: number;
  dailyWithdrawalLimitPaise: number;
  todayWithdrawnPaise: number;
  upiWithdrawalEnabled: boolean;
  bankWithdrawalEnabled: boolean;
  clickRatePaise: number;
  globalCpmPaise: number;
}

const UPI_PROVIDERS: UpiAccountSummary['provider'][] = [
  'Google Pay',
  'PhonePe',
  'Paytm',
  'BHIM',
  'Other',
];

export function EarningsAndWithdrawals({ mode }: { mode: 'earnings' | 'withdrawals' }) {
  const { getIdToken, refreshUserSession, settings } = useAuth();
  const { pushToast } = useToast();
  const currencyMeta = getCurrencyMeta('INR');
  const CurrencyIcon = IndianRupee;

  const [loading, setLoading] = useState(true);
  const [wallet, setWallet] = useState<UserWalletSummary | null>(null);
  const [limits, setLimits] = useState<WalletLimits>({
    minWithdrawalPaise: settings.minWithdrawalPaise || 10000,
    maxWithdrawalPaise: settings.maxWithdrawalPaise || 500000,
    dailyWithdrawalLimitPaise: settings.dailyWithdrawalLimitPaise || 500000,
    todayWithdrawnPaise: 0,
    upiWithdrawalEnabled: true,
    bankWithdrawalEnabled: true,
    clickRatePaise: 20,
    globalCpmPaise: 20000,
  });
  const [transactions, setTransactions] = useState<WalletTransactionRecord[]>([]);
  const [upiAccounts, setUpiAccounts] = useState<UpiAccountSummary[]>([]);
  const [bankAccounts, setBankAccounts] = useState<BankAccountSummary[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRecord[]>([]);

  // Add UPI form state (NEVER UPI PIN / OTP)
  const [showUpiForm, setShowUpiForm] = useState(false);
  const [upiHolderName, setUpiHolderName] = useState('');
  const [upiId, setUpiId] = useState('');
  const [confirmUpiId, setConfirmUpiId] = useState('');
  const [upiProvider, setUpiProvider] = useState<UpiAccountSummary['provider']>('Google Pay');
  const [upiDefault, setUpiDefault] = useState(true);
  const [savingUpi, setSavingUpi] = useState(false);

  // Add Bank Account form state (AES-256-GCM encrypted server-side)
  const [showBankForm, setShowBankForm] = useState(false);
  const [bankHolderName, setBankHolderName] = useState('');
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [confirmAccountNumber, setConfirmAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [accountType, setAccountType] = useState<'Savings' | 'Current'>('Savings');
  const [branchName, setBranchName] = useState('');
  const [bankDefault, setBankDefault] = useState(true);
  const [savingBank, setSavingBank] = useState(false);

  // Request Withdrawal form state
  const [wdMethod, setWdMethod] = useState<'upi' | 'bank_transfer'>('upi');
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [amountRupees, setAmountRupees] = useState('');
  const [wdError, setWdError] = useState<string | null>(null);
  const [submittingWd, setSubmittingWd] = useState(false);

  const authHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const token = await getIdToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, [getIdToken]);

  const loadFinanceData = useCallback(async () => {
    try {
      const headers = await authHeaders();
      const opts: RequestInit = { headers, credentials: 'include' };
      const [wRes, txRes, upiRes, bankRes, wdRes] = await Promise.all([
        fetch('/api/user/wallet', opts),
        fetch('/api/user/transactions', opts),
        fetch('/api/user/upi', opts),
        fetch('/api/user/bank-accounts', opts),
        fetch('/api/user/withdrawals', opts),
      ]);

      if (wRes.ok) {
        const d = await wRes.json();
        if (d.wallet) setWallet(d.wallet);
        if (d.limits) {
          setLimits((prev) => ({
            ...prev,
            ...d.limits,
            dailyWithdrawalLimitPaise:
              d.limits.dailyWithdrawalLimitPaise ?? prev.dailyWithdrawalLimitPaise,
            todayWithdrawnPaise: d.limits.todayWithdrawnPaise ?? 0,
          }));
        }
      }
      if (txRes.ok) {
        const d = await txRes.json();
        setTransactions(Array.isArray(d.transactions) ? d.transactions : []);
      }
      if (upiRes.ok) {
        const d = await upiRes.json();
        setUpiAccounts(Array.isArray(d.upiAccounts) ? d.upiAccounts : []);
      }
      if (bankRes.ok) {
        const d = await bankRes.json();
        setBankAccounts(Array.isArray(d.bankAccounts) ? d.bankAccounts : []);
      }
      if (wdRes.ok) {
        const d = await wdRes.json();
        setWithdrawals(Array.isArray(d.withdrawals) ? d.withdrawals : []);
      }
    } catch {
      // Preserve UI state on transient failure
    } finally {
      setLoading(false);
    }
  }, [authHeaders]);

  useEffect(() => {
    void loadFinanceData();
    return subscribeWalletUpdates(() => {
      void loadFinanceData();
    });
  }, [loadFinanceData]);

  // Keep selected payout destination synced with active method & default accounts
  useEffect(() => {
    if (wdMethod === 'upi') {
      const stillValid = upiAccounts.some((u) => u.upiAccountId === selectedAccountId);
      if (!stillValid) {
        const def = upiAccounts.find((u) => u.isDefault) || upiAccounts[0];
        setSelectedAccountId(def?.upiAccountId || '');
      }
    } else {
      const stillValid = bankAccounts.some((b) => b.bankAccountId === selectedAccountId);
      if (!stillValid) {
        const def = bankAccounts.find((b) => b.isDefault) || bankAccounts[0];
        setSelectedAccountId(def?.bankAccountId || '');
      }
    }
  }, [wdMethod, upiAccounts, bankAccounts, selectedAccountId]);

  const handleAddUpi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (upiId.trim().toLowerCase() !== confirmUpiId.trim().toLowerCase()) {
      pushToast('UPI ID and Confirm UPI ID do not match.', 'error');
      return;
    }
    setSavingUpi(true);
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/user/upi', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          accountHolderName: upiHolderName.trim(),
          upiId: upiId.trim(),
          confirmUpiId: confirmUpiId.trim(),
          provider: upiProvider,
          isDefault: upiDefault,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        pushToast(data.error || 'Could not save UPI account.', 'error');
        return;
      }
      pushToast(`Saved UPI ID ${data.account?.upiId || upiId}.`, 'success');
      setUpiHolderName('');
      setUpiId('');
      setConfirmUpiId('');
      setShowUpiForm(false);
      await loadFinanceData();
    } catch {
      pushToast('Network error saving UPI ID.', 'error');
    } finally {
      setSavingUpi(false);
    }
  };

  const handleSetDefaultUpi = async (id: string) => {
    const headers = await authHeaders();
    const res = await fetch(`/api/user/upi/${encodeURIComponent(id)}/default`, {
      method: 'PATCH',
      headers,
      credentials: 'include',
    });
    if (res.ok) {
      pushToast('Default UPI account updated.', 'success');
      await loadFinanceData();
    }
  };

  const handleDeleteUpi = async (id: string) => {
    const headers = await authHeaders();
    const res = await fetch(`/api/user/upi/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers,
      credentials: 'include',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      pushToast(data.error || 'Unable to delete UPI account.', 'error');
      return;
    }
    pushToast('UPI account removed.', 'info');
    await loadFinanceData();
  };

  const handleAddBank = async (e: React.FormEvent) => {
    e.preventDefault();
    if (accountNumber.trim() !== confirmAccountNumber.trim()) {
      pushToast('Account Number and Confirm Account Number do not match.', 'error');
      return;
    }
    setSavingBank(true);
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/user/bank-accounts', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          accountHolderName: bankHolderName.trim(),
          bankName: bankName.trim(),
          accountNumber: accountNumber.trim(),
          confirmAccountNumber: confirmAccountNumber.trim(),
          ifscCode: ifscCode.trim().toUpperCase(),
          accountType,
          branchName: branchName.trim(),
          isDefault: bankDefault,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        pushToast(data.error || 'Could not save bank account.', 'error');
        return;
      }
      pushToast(
        `Bank account ${data.account?.maskedAccountNumber || 'saved'} encrypted & linked.`,
        'success'
      );
      setBankHolderName('');
      setBankName('');
      setAccountNumber('');
      setConfirmAccountNumber('');
      setIfscCode('');
      setBranchName('');
      setShowBankForm(false);
      await loadFinanceData();
    } catch {
      pushToast('Network error saving bank account.', 'error');
    } finally {
      setSavingBank(false);
    }
  };

  const handleSetDefaultBank = async (id: string) => {
    const headers = await authHeaders();
    const res = await fetch(`/api/user/bank-accounts/${encodeURIComponent(id)}/default`, {
      method: 'PATCH',
      headers,
      credentials: 'include',
    });
    if (res.ok) {
      pushToast('Default Bank Account updated.', 'success');
      await loadFinanceData();
    }
  };

  const handleDeleteBank = async (id: string) => {
    const headers = await authHeaders();
    const res = await fetch(`/api/user/bank-accounts/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers,
      credentials: 'include',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      pushToast(data.error || 'Unable to delete bank account.', 'error');
      return;
    }
    pushToast('Bank account removed.', 'info');
    await loadFinanceData();
  };

  const submitWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault();
    setWdError(null);
    if (!selectedAccountId) {
      const msg =
        wdMethod === 'upi'
          ? 'Add and select a UPI ID before requesting payout.'
          : 'Add and select a Bank Account before requesting payout.';
      setWdError(msg);
      pushToast(msg, 'error');
      return;
    }
    const rupees = Number(amountRupees);
    if (!amountRupees.trim() || !Number.isFinite(rupees) || rupees <= 0) {
      const msg = `Enter a valid withdrawal amount in ${currencyMeta.code}.`;
      setWdError(msg);
      pushToast(msg, 'error');
      return;
    }
    const amountPaise = Math.round(rupees * 100);
    const computedTodayWithdrawn = Math.max(
      limits.todayWithdrawnPaise || 0,
      sumDailyNonRejectedWithdrawals(withdrawals)
    );
    const bounds = validateWithdrawalBounds({
      amountPaise,
      availableBalancePaise: wallet?.availableBalancePaise ?? 0,
      minWithdrawalPaise: limits.minWithdrawalPaise,
      maxWithdrawalPaise: limits.maxWithdrawalPaise,
      dailyWithdrawalLimitPaise: limits.dailyWithdrawalLimitPaise,
      todayWithdrawnPaise: computedTodayWithdrawn,
      currency: currencyMeta.code,
    });
    if (!bounds.valid) {
      const msg =
        bounds.reason ||
        `Maximum withdrawal limit is ${formatCurrency(limits.maxWithdrawalPaise, currencyMeta.code)} per request.`;
      setWdError(msg);
      pushToast(msg, 'error');
      return;
    }

    setSubmittingWd(true);
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/user/withdrawals', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          method: wdMethod,
          amountPaise,
          accountId: selectedAccountId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || 'Withdrawal request failed.';
        setWdError(msg);
        pushToast(msg, 'error');
        return;
      }
      pushToast(
        `Withdrawal ${data.withdrawal?.withdrawalId} requested for ${formatINR(amountPaise)}.`,
        'success'
      );
      setWdError(null);
      setAmountRupees('');
      await Promise.all([loadFinanceData(), refreshUserSession()]);
    } catch {
      const msg = 'Network error submitting withdrawal request.';
      setWdError(msg);
      pushToast(msg, 'error');
    } finally {
      setSubmittingWd(false);
    }
  };

  const exportLedgerCsv = () => {
    const csv = buildCsv(
      ['TransactionID', 'Type', 'Direction', `Amount${currencyMeta.code}`, `BalanceAfter${currencyMeta.code}`, 'Status', 'Reference', 'Note', 'Date'],
      transactions.map((t) => [
        t.transactionId,
        t.type,
        t.direction,
        (t.amountPaise / 100).toFixed(2),
        (t.balanceAfterPaise / 100).toFixed(2),
        t.status,
        t.reference,
        t.note,
        t.createdAt,
      ])
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `linkearn-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <LiveCpmBanner />

      {/* Top 5 INR Wallet Summary Cards */}
      <StaggerGrid stagger={0.05} className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <StaggerItem>
          <div className="le-wipe-card le-structured-box h-full bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-4">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#8b849b]">
              <span>Available</span>
              <Wallet className="w-4 h-4 text-[#16a36a] dark:text-[#2ecc71]" />
            </div>
            <p className="mt-1.5 font-display text-xl font-bold text-[#16a36a] dark:text-[#2ecc71] tabular-nums">
              {formatINR(wallet?.availableBalancePaise ?? 0)}
            </p>
          </div>
        </StaggerItem>

        <StaggerItem>
          <div className="le-wipe-card le-structured-box h-full bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-4">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#8b849b]">
              <span>Pending Clearance</span>
              <Clock className="w-4 h-4 text-amber-500" />
            </div>
            <p className="mt-1.5 font-display text-xl font-bold text-slate-900 dark:text-[#f5f7ff] tabular-nums">
              {formatINR(wallet?.pendingBalancePaise ?? 0)}
            </p>
          </div>
        </StaggerItem>

        <StaggerItem>
          <div className="le-wipe-card le-structured-box h-full bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-4">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#8b849b]">
              <span>Total Paid</span>
              <CheckCircle2 className="w-4 h-4 text-[#0ea5e9] dark:text-[#00d2ff]" />
            </div>
            <p className="mt-1.5 font-display text-xl font-bold text-slate-900 dark:text-[#f5f7ff] tabular-nums">
              {formatINR(wallet?.totalWithdrawalsPaise ?? 0)}
            </p>
          </div>
        </StaggerItem>

        <StaggerItem>
          <div className="le-wipe-card le-structured-box h-full bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-4">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#8b849b]">
              <span>Total Earnings</span>
              <CurrencyIcon className="w-4 h-4 text-[#7c3aed] dark:text-[#c084fc]" />
            </div>
            <p className="mt-1.5 font-display text-xl font-bold text-slate-900 dark:text-[#f5f7ff] tabular-nums">
              {formatINR(wallet?.totalEarningsPaise ?? 0)}
            </p>
          </div>
        </StaggerItem>

        <StaggerItem className="col-span-2 lg:col-span-1">
          <div className="le-wipe-card le-structured-box h-full bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-4">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#8b849b]">
              <span>Today&apos;s Earnings</span>
              <ShieldCheck className="w-4 h-4 text-[#3977ff]" />
            </div>
            <p className="mt-1.5 font-display text-xl font-bold text-slate-900 dark:text-[#f5f7ff] tabular-nums">
              {formatINR(wallet?.todayEarningsPaise ?? 0)}
            </p>
          </div>
        </StaggerItem>
      </StaggerGrid>

      {/* Mode Switcher */}
      <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342]">
        <AppLink
          href="/dashboard/withdrawals"
          className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
            mode === 'withdrawals'
              ? 'bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white'
              : 'text-slate-600 dark:text-[#8b849b] hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          Payout Accounts &amp; Withdrawals
        </AppLink>
        <AppLink
          href="/dashboard/earnings"
          className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
            mode === 'earnings'
              ? 'bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white'
              : 'text-slate-600 dark:text-[#8b849b] hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          Earnings &amp; Transaction Ledger
        </AppLink>
      </div>

      <AnimatedTabPanel tabKey={mode}>
      {mode === 'withdrawals' ? (
        <div className="space-y-6">
          {/* Payout Accounts Management: Saved UPI IDs + Encrypted Bank Accounts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Saved UPI IDs Card */}
            <MotionCard delay={0.05} wipe className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-[#7c3aed] dark:text-[#c084fc]" />
                  <div>
                    <h3 className="font-display text-sm font-bold text-slate-900 dark:text-[#f5f7ff]">
                      Saved UPI Accounts ({upiAccounts.length})
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-[#8b849b]">
                      We never ask for your UPI PIN or OTP.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowUpiForm((v) => !v)}
                  className="le-wipe-btn inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#8a2be2]/30 bg-[#8a2be2]/10 text-xs font-semibold text-[#7c3aed] dark:text-[#d8b4fe]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{showUpiForm ? 'Close' : 'Add UPI'}</span>
                </button>
              </div>

              <AnimatePresence initial={false}>
              {showUpiForm && (
                <motion.form
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  onSubmit={handleAddUpi}
                  className="p-4 rounded-xl bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342] space-y-3 text-xs"
                >
                  <div>
                    <label htmlFor="upi-holder" className="block font-medium mb-1">Account Holder Name</label>
                    <input
                      id="upi-holder"
                      type="text"
                      required
                      value={upiHolderName}
                      onChange={(e) => setUpiHolderName(e.target.value)}
                      placeholder="Aarav Sharma"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-white dark:bg-[#1a1528]"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="upi-vpa" className="block font-medium mb-1">UPI ID</label>
                      <input
                        id="upi-vpa"
                        type="text"
                        required
                        value={upiId}
                        onChange={(e) => setUpiId(e.target.value)}
                        placeholder="name@okicici"
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-white dark:bg-[#1a1528] font-mono"
                      />
                    </div>
                    <div>
                      <label htmlFor="upi-vpa-confirm" className="block font-medium mb-1">Confirm UPI ID</label>
                      <input
                        id="upi-vpa-confirm"
                        type="text"
                        required
                        value={confirmUpiId}
                        onChange={(e) => setConfirmUpiId(e.target.value)}
                        placeholder="name@okicici"
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-white dark:bg-[#1a1528] font-mono"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                    <div>
                      <label htmlFor="upi-provider" className="block font-medium mb-1">Provider App</label>
                      <select
                        id="upi-provider"
                        value={upiProvider}
                        onChange={(e) => setUpiProvider(e.target.value as UpiAccountSummary['provider'])}
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-white dark:bg-[#1a1528]"
                      >
                        {UPI_PROVIDERS.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    </div>
                    <label className="flex items-center gap-2 pt-4">
                      <input
                        type="checkbox"
                        checked={upiDefault}
                        onChange={(e) => setUpiDefault(e.target.checked)}
                      />
                      <span>Set as Default UPI</span>
                    </label>
                  </div>
                  <button
                    type="submit"
                    disabled={savingUpi}
                    className="le-wipe-btn-primary w-full h-9 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white font-semibold disabled:opacity-50"
                  >
                    {savingUpi ? 'Saving UPI ID...' : 'Save UPI Account'}
                  </button>
                </motion.form>
              )}
              </AnimatePresence>

              {upiAccounts.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500 dark:text-[#8b849b]">
                  No UPI IDs added yet. Add Google Pay, PhonePe, Paytm, or BHIM to enable instant payouts.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {upiAccounts.map((u) => (
                    <div
                      key={u.upiAccountId}
                      className="p-3 rounded-xl border border-slate-200 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-bold text-slate-900 dark:text-[#f5f7ff]">{u.upiId}</span>
                          <span className="text-[11px] text-slate-500">{u.provider}</span>
                          {u.isDefault && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#7c3aed] dark:text-[#c084fc]">
                              <Star className="w-3 h-3 fill-current" /> Default
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-[#8b849b]">
                          {u.accountHolderName} · <span className="capitalize">{u.verificationStatus}</span>
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {!u.isDefault && (
                          <button
                            type="button"
                            onClick={() => void handleSetDefaultUpi(u.upiAccountId)}
                            className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-[#2a2342] text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-[#1a1528]"
                          >
                            Set Default
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label={`Delete UPI ${u.upiId}`}
                          onClick={() => void handleDeleteUpi(u.upiAccountId)}
                          className="p-1.5 rounded-md text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </MotionCard>

            {/* Encrypted Bank Accounts Card */}
            <MotionCard delay={0.09} wipe className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Landmark className="w-4 h-4 text-[#3977ff]" />
                  <div>
                    <h3 className="font-display text-sm font-bold text-slate-900 dark:text-[#f5f7ff]">
                      Saved Bank Accounts ({bankAccounts.length})
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-[#8b849b]">
                      Account numbers are encrypted server-side with AES-256-GCM.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowBankForm((v) => !v)}
                  className="le-wipe-btn inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#3977ff]/30 bg-[#3977ff]/10 text-xs font-semibold text-[#2563eb] dark:text-[#60a5fa]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{showBankForm ? 'Close' : 'Add Bank'}</span>
                </button>
              </div>

              <AnimatePresence initial={false}>
              {showBankForm && (
                <motion.form
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  onSubmit={handleAddBank}
                  className="p-4 rounded-xl bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342] space-y-3 text-xs"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="bank-holder" className="block font-medium mb-1">Account Holder Name</label>
                      <input
                        id="bank-holder"
                        type="text"
                        required
                        value={bankHolderName}
                        onChange={(e) => setBankHolderName(e.target.value)}
                        placeholder="Aarav Sharma"
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-white dark:bg-[#1a1528]"
                      />
                    </div>
                    <div>
                      <label htmlFor="bank-name" className="block font-medium mb-1">Bank Name</label>
                      <input
                        id="bank-name"
                        type="text"
                        required
                        value={bankName}
                        onChange={(e) => setBankName(e.target.value)}
                        placeholder="State Bank of India"
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-white dark:bg-[#1a1528]"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="bank-acct" className="block font-medium mb-1">Account Number</label>
                      <input
                        id="bank-acct"
                        type="password"
                        required
                        value={accountNumber}
                        onChange={(e) => setAccountNumber(e.target.value)}
                        placeholder="9-18 digits"
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-white dark:bg-[#1a1528] font-mono"
                      />
                    </div>
                    <div>
                      <label htmlFor="bank-acct-conf" className="block font-medium mb-1">Confirm Account Number</label>
                      <input
                        id="bank-acct-conf"
                        type="text"
                        required
                        value={confirmAccountNumber}
                        onChange={(e) => setConfirmAccountNumber(e.target.value)}
                        placeholder="Re-enter account number"
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-white dark:bg-[#1a1528] font-mono"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="bank-ifsc" className="block font-medium mb-1">IFSC Code</label>
                      <input
                        id="bank-ifsc"
                        type="text"
                        required
                        value={ifscCode}
                        onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                        placeholder="SBIN0001234"
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-white dark:bg-[#1a1528] font-mono uppercase"
                      />
                    </div>
                    <div>
                      <label htmlFor="bank-type" className="block font-medium mb-1">Account Type</label>
                      <select
                        id="bank-type"
                        value={accountType}
                        onChange={(e) => setAccountType(e.target.value === 'Current' ? 'Current' : 'Savings')}
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-white dark:bg-[#1a1528]"
                      >
                        <option value="Savings">Savings</option>
                        <option value="Current">Current</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="bank-branch" className="block font-medium mb-1">Branch (Optional)</label>
                      <input
                        id="bank-branch"
                        type="text"
                        value={branchName}
                        onChange={(e) => setBranchName(e.target.value)}
                        placeholder="Main Branch"
                        className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-white dark:bg-[#1a1528]"
                      />
                    </div>
                  </div>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={bankDefault}
                      onChange={(e) => setBankDefault(e.target.checked)}
                    />
                    <span>Set as Default Bank Account</span>
                  </label>
                  <button
                    type="submit"
                    disabled={savingBank}
                    className="le-wipe-btn-primary w-full h-9 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white font-semibold disabled:opacity-50"
                  >
                    {savingBank ? 'Encrypting & Saving...' : 'Save Encrypted Bank Account'}
                  </button>
                </motion.form>
              )}
              </AnimatePresence>

              {bankAccounts.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500 dark:text-[#8b849b]">
                  No Bank Accounts linked yet. Add an IMPS/NEFT bank account for direct {currencyMeta.code} settlement.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {bankAccounts.map((b) => (
                    <div
                      key={b.bankAccountId}
                      className="p-3 rounded-xl border border-slate-200 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-slate-900 dark:text-[#f5f7ff]">{b.bankName}</span>
                          <span className="font-mono text-slate-700 dark:text-slate-200">{b.maskedAccountNumber}</span>
                          {b.isDefault && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#3977ff]">
                              <Star className="w-3 h-3 fill-current" /> Default
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-[#8b849b] font-mono">
                          {b.accountHolderName} · IFSC {b.ifscCode} · {b.accountType} · {b.verificationStatus}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {!b.isDefault && (
                          <button
                            type="button"
                            onClick={() => void handleSetDefaultBank(b.bankAccountId)}
                            className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-[#2a2342] text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-[#1a1528]"
                          >
                            Set Default
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label={`Delete bank account ${b.maskedAccountNumber}`}
                          onClick={() => void handleDeleteBank(b.bankAccountId)}
                          className="p-1.5 rounded-md text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </MotionCard>
          </div>

          {/* Request Withdrawal Form + Status Reference */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <MotionCard delay={0.14} highlight className="lg:col-span-7 bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-[#7c3aed] dark:text-[#8a2be2]" />
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-[#f5f7ff]">
                    Request Withdrawal ({currencyMeta.label})
                  </h3>
                </div>
                <span className="text-xs font-mono text-slate-600 dark:text-[#c9c3d8]">
                  Min {formatCurrency(limits.minWithdrawalPaise, currencyMeta.code)} · Max{' '}
                  {formatCurrency(limits.maxWithdrawalPaise, currencyMeta.code)} per withdrawal
                </span>
              </div>

              {(() => {
                const todayUsed = Math.max(
                  limits.todayWithdrawnPaise || 0,
                  sumDailyNonRejectedWithdrawals(withdrawals)
                );
                const remainingDaily = Math.max(0, limits.dailyWithdrawalLimitPaise - todayUsed);
                return (
                  <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342] text-xs">
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-[#8b849b]">
                        Daily Limit
                      </p>
                      <p className="font-mono font-bold text-slate-900 dark:text-[#f5f7ff] tabular-nums">
                        {formatCurrency(limits.dailyWithdrawalLimitPaise, currencyMeta.code)} / day
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-[#8b849b]">
                        Withdrawn Today
                      </p>
                      <p className="font-mono font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                        {formatCurrency(todayUsed, currencyMeta.code)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-[#8b849b]">
                        Remaining Today
                      </p>
                      <p className="font-mono font-bold text-[#16a36a] dark:text-[#2ecc71] tabular-nums">
                        {formatCurrency(remainingDaily, currencyMeta.code)}
                      </p>
                    </div>
                  </div>
                );
              })()}

              <form onSubmit={submitWithdrawal} noValidate className="space-y-4">
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={!limits.upiWithdrawalEnabled}
                    onClick={() => setWdMethod('upi')}
                    className={`h-10 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-colors ${
                      wdMethod === 'upi'
                        ? 'border-[#8a2be2] bg-[#8a2be2]/15 text-[#7c3aed] dark:text-[#d8b4fe]'
                        : 'border-slate-200 dark:border-[#2a2342] text-slate-600 dark:text-[#8b849b]'
                    }`}
                  >
                    <Smartphone className="w-4 h-4" />
                    <span>UPI Payout</span>
                  </button>
                  <button
                    type="button"
                    disabled={!limits.bankWithdrawalEnabled}
                    onClick={() => setWdMethod('bank_transfer')}
                    className={`h-10 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-colors ${
                      wdMethod === 'bank_transfer'
                        ? 'border-[#3977ff] bg-[#3977ff]/15 text-[#2563eb] dark:text-[#60a5fa]'
                        : 'border-slate-200 dark:border-[#2a2342] text-slate-600 dark:text-[#8b849b]'
                    }`}
                  >
                    <Building2 className="w-4 h-4" />
                    <span>Bank Transfer</span>
                  </button>
                </div>

                <div>
                  <label htmlFor="wd-dest" className="block text-xs font-medium text-slate-600 dark:text-[#8b849b] mb-1">
                    Select {wdMethod === 'upi' ? 'Saved UPI ID' : 'Saved Bank Account'}
                  </label>
                  {wdMethod === 'upi' ? (
                    upiAccounts.length === 0 ? (
                      <p className="text-xs text-amber-600 dark:text-amber-400">
                        Add a UPI account above to unlock UPI payouts.
                      </p>
                    ) : (
                      <select
                        id="wd-dest"
                        value={selectedAccountId}
                        onChange={(e) => setSelectedAccountId(e.target.value)}
                        className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-xs font-mono"
                      >
                        {upiAccounts.map((u) => (
                          <option key={u.upiAccountId} value={u.upiAccountId}>
                            {u.upiId} ({u.provider} · {u.accountHolderName})
                          </option>
                        ))}
                      </select>
                    )
                  ) : bankAccounts.length === 0 ? (
                    <p className="text-xs text-amber-600 dark:text-amber-400">
                      Add a Bank Account above to unlock IMPS / NEFT payouts.
                    </p>
                  ) : (
                    <select
                      id="wd-dest"
                      value={selectedAccountId}
                      onChange={(e) => setSelectedAccountId(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-xs font-mono"
                    >
                      {bankAccounts.map((b) => (
                        <option key={b.bankAccountId} value={b.bankAccountId}>
                          {b.bankName} {b.maskedAccountNumber} (IFSC {b.ifscCode})
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div>
                  <label htmlFor="wd-amount" className="block text-xs font-medium text-slate-600 dark:text-[#8b849b] mb-1">
                    Amount in {currencyMeta.code} (Available: {formatINR(wallet?.availableBalancePaise ?? 0)})
                  </label>
                  <input
                    id="wd-amount"
                    type="number"
                    min={(limits.minWithdrawalPaise / 100).toFixed(2)}
                    max={(limits.maxWithdrawalPaise / 100).toFixed(2)}
                    step="0.01"
                    required
                    value={amountRupees}
                    onChange={(e) => {
                      const next = e.target.value;
                      setAmountRupees(next);
                      const parsed = Number(next);
                      if (next.trim() && Number.isFinite(parsed) && parsed > 0) {
                        const paise = Math.round(parsed * 100);
                        if (paise > limits.maxWithdrawalPaise) {
                          setWdError(
                            `Maximum withdrawal limit is ${formatCurrency(limits.maxWithdrawalPaise, currencyMeta.code)} per request.`
                          );
                          return;
                        }
                        if (paise < limits.minWithdrawalPaise) {
                          setWdError(
                            `Minimum withdrawal is ${formatCurrency(limits.minWithdrawalPaise, currencyMeta.code)}.`
                          );
                          return;
                        }
                        const todayUsed = Math.max(
                          limits.todayWithdrawnPaise || 0,
                          sumDailyNonRejectedWithdrawals(withdrawals)
                        );
                        if (todayUsed + paise > limits.dailyWithdrawalLimitPaise) {
                          const rem = Math.max(0, limits.dailyWithdrawalLimitPaise - todayUsed);
                          setWdError(
                            `Daily withdrawal limit is ${formatCurrency(limits.dailyWithdrawalLimitPaise, currencyMeta.code)} per day. Remaining limit today: ${formatCurrency(rem, currencyMeta.code)}.`
                          );
                          return;
                        }
                      }
                      setWdError(null);
                    }}
                    placeholder={(Math.min(limits.maxWithdrawalPaise, Math.max(limits.minWithdrawalPaise, 50000)) / 100).toFixed(2)}
                    className="w-full h-11 px-3.5 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-sm font-mono text-slate-900 dark:text-[#f5f7ff]"
                  />
                  <p className="mt-1.5 text-[11px] text-slate-500 dark:text-[#8b849b] font-mono">
                    Minimum: {formatCurrency(limits.minWithdrawalPaise, currencyMeta.code)} · Maximum:{' '}
                    {formatCurrency(limits.maxWithdrawalPaise, currencyMeta.code)} per withdrawal · Daily Limit:{' '}
                    {formatCurrency(limits.dailyWithdrawalLimitPaise, currencyMeta.code)}/day
                  </p>
                  {wdError && (
                    <div
                      role="alert"
                      className="mt-2 px-3 py-2 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs font-medium text-rose-600 dark:text-rose-400"
                    >
                      {wdError}
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submittingWd || !selectedAccountId}
                  className="le-wipe-btn-primary le-btn-shine w-full h-11 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] disabled:opacity-50 text-white text-sm font-semibold"
                >
                  {submittingWd ? 'Reserving Funds...' : 'Submit Withdrawal Request'}
                </button>
              </form>
            </MotionCard>

            <MotionCard delay={0.18} className="lg:col-span-5 bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-3 self-start">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-[#8b849b]">
                Withdrawal Settlement Flow
              </h3>
              <div className="space-y-2.5 text-xs">
                <div className="p-3 rounded-lg border border-amber-200/80 dark:border-[#f1c40f]/25 bg-amber-50/50 dark:bg-[#f1c40f]/8 flex items-start gap-2.5">
                  <Clock className="w-4 h-4 text-amber-600 dark:text-[#f1c40f] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-[#f5f7ff]">Pending / Under Review / Processing</p>
                    <p className="text-slate-600 dark:text-[#8b849b]">
                      Requested funds move atomically to Pending Clearance while traffic compliance is verified.
                    </p>
                  </div>
                </div>
                <div className="p-3 rounded-lg border border-emerald-200/80 dark:border-[#2ecc71]/25 bg-emerald-50/50 dark:bg-[#2ecc71]/8 flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-[#2ecc71] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-[#f5f7ff]">Paid (UTR Confirmed)</p>
                    <p className="text-slate-600 dark:text-[#8b849b]">
                      Settled by finance admin with a real bank/UPI UTR reference recorded on ledger.
                    </p>
                  </div>
                </div>
                <div className="p-3 rounded-lg border border-rose-200/80 dark:border-[#e74c3c]/25 bg-rose-50/50 dark:bg-[#e74c3c]/8 flex items-start gap-2.5">
                  <XCircle className="w-4 h-4 text-rose-600 dark:text-[#e74c3c] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-[#f5f7ff]">Rejected (Auto-Refunded)</p>
                    <p className="text-slate-600 dark:text-[#8b849b]">
                      Amount is atomically refunded back to Available Balance with reason displayed below.
                    </p>
                  </div>
                </div>
              </div>
            </MotionCard>
          </div>

          {/* Withdrawal History Table */}
          <MotionCard delay={0.22} className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-[#f5f7ff]">
                Withdrawal History ({withdrawals.length})
              </h3>
            </div>
            {loading ? (
              <p className="py-8 text-center text-xs text-slate-500">Loading withdrawal history...</p>
            ) : withdrawals.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-500 dark:text-[#8b849b]">
                No withdrawal requests submitted yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-[#2a2342] text-[10px] uppercase tracking-wider text-slate-500 dark:text-[#8b849b]">
                      <th className="py-2 font-semibold">Date &amp; ID</th>
                      <th className="py-2 font-semibold">Method &amp; Destination</th>
                      <th className="py-2 font-semibold text-right">Amount</th>
                      <th className="py-2 font-semibold">Status</th>
                      <th className="py-2 font-semibold">UTR Reference / Note</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#2a2342]">
                    {withdrawals.map((w) => (
                      <tr key={w.withdrawalId}>
                        <td className="py-2.5">
                          <p className="font-mono font-semibold">{w.withdrawalId}</p>
                          <p className="text-[11px] text-slate-400">{new Date(w.createdAt).toLocaleString()}</p>
                        </td>
                        <td className="py-2.5">
                          <p className="font-medium capitalize">{w.method.replace('_', ' ')}</p>
                          <p className="font-mono text-[11px] text-slate-500 dark:text-[#8b849b]">
                            {w.maskedDestination} ({w.destinationLabel})
                          </p>
                        </td>
                        <td className="py-2.5 text-right font-mono tabular-nums font-semibold">
                          {formatINR(w.amountPaise)}
                        </td>
                        <td className="py-2.5 capitalize font-semibold">
                          <span
                            className={
                              w.status === 'paid'
                                ? 'text-[#16a36a] dark:text-[#2ecc71]'
                                : w.status === 'rejected'
                                  ? 'text-rose-600 dark:text-[#f87171]'
                                  : 'text-amber-600 dark:text-[#f1c40f]'
                            }
                          >
                            {w.status.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="py-2.5 font-mono text-slate-600 dark:text-[#8b849b]">
                          {w.status === 'paid' ? (
                            <div className="space-y-0.5">
                              <p className="text-[#16a36a] dark:text-[#2ecc71] font-semibold">
                                {w.utrReference ? `UTR: ${w.utrReference}` : 'Paid by Admin'}
                                {w.payoutDate ? ` · ${w.payoutDate}` : ''}
                              </p>
                              {w.adminNote && (
                                <p className="text-[11px] font-sans text-slate-500 dark:text-[#8b849b]">
                                  {w.adminNote}
                                </p>
                              )}
                            </div>
                          ) : w.rejectionReason ? (
                            `Rejected: ${w.rejectionReason}`
                          ) : (
                            'Awaiting finance verification'
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </MotionCard>
        </div>
      ) : (
        /* Earnings & Ledger Tab */
        <MotionCard delay={0.12} highlight className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-[#f5f7ff]">
                Wallet Transaction Ledger ({transactions.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-[#8b849b]">
                Real-time {currencyMeta.label} audit trail of link earnings, file downloads, referral bonuses, adjustments, and withdrawals.
              </p>
            </div>
            <button
              type="button"
              onClick={exportLedgerCsv}
              className="le-wipe-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-[#2a2342] text-xs font-medium"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Ledger CSV</span>
            </button>
          </div>

          {loading ? (
            <p className="py-8 text-center text-xs text-slate-500">Loading transaction ledger...</p>
          ) : transactions.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-500 dark:text-[#8b849b]">
              No wallet transactions yet. Share short links or uploaded files to start earning {currencyMeta.code}.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-[#2a2342] text-slate-500 dark:text-[#8b849b]">
                    <th className="py-2 font-medium">Transaction ID</th>
                    <th className="py-2 font-medium">Type &amp; Note</th>
                    <th className="py-2 font-medium">Reference</th>
                    <th className="py-2 font-medium text-right">Amount</th>
                    <th className="py-2 font-medium text-right">Balance After</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#2a2342]">
                  {transactions.map((t) => (
                    <tr key={t.transactionId}>
                      <td className="py-2.5 font-mono">
                        <p>{t.transactionId}</p>
                        <p className="text-[11px] text-slate-400">{new Date(t.createdAt).toLocaleString()}</p>
                      </td>
                      <td className="py-2.5">
                        <p className="capitalize font-medium">{t.type.replace(/_/g, ' ')}</p>
                        <p className="text-[11px] text-slate-500 dark:text-[#8b849b]">{t.note}</p>
                      </td>
                      <td className="py-2.5 font-mono text-slate-500 dark:text-[#8b849b]">{t.reference}</td>
                      <td
                        className={`py-2.5 text-right font-mono tabular-nums font-semibold ${
                          t.direction === 'credit'
                            ? 'text-[#16a36a] dark:text-[#2ecc71]'
                            : 'text-rose-600 dark:text-[#e74c3c]'
                        }`}
                      >
                        {t.direction === 'credit' ? '+' : '-'}
                        {formatINR(t.amountPaise)}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums">
                        {formatINR(t.balanceAfterPaise)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </MotionCard>
      )}
      </AnimatedTabPanel>
    </div>
  );
}
