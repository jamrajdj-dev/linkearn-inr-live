import React, { useCallback, useEffect, useState } from 'react';
import { Copy, Gift, IndianRupee, ShieldCheck, Users } from 'lucide-react';
import { useAuth } from '../lib/authContext';
import { formatINR, getCurrencyMeta } from '../lib/core/economics';
import { MotionCard, StaggerGrid, StaggerItem } from '../components/PageMotion';
import { useToast } from '../components/ToastProvider';

interface ReferralView {
  referralId: string;
  referrerUid: string;
  referredUid: string;
  referredDisplayName?: string;
  status: string;
  commissionPct: number;
  totalEarnedPaise: number;
  createdAt?: string;
}

export function ReferralsPage() {
  const { registeredUser, wallet, settings, getIdToken } = useAuth();
  const { pushToast } = useToast();
  const currencyMeta = getCurrencyMeta('INR');
  const CurrencyIcon = IndianRupee;
  const [referrals, setReferrals] = useState<ReferralView[]>([]);
  const [referralCode, setReferralCode] = useState(registeredUser?.referralCode || 'PENDING');
  const [commissionPct, setCommissionPct] = useState<number>(settings.referralCommissionPct ?? 10);

  const loadReferrals = useCallback(async () => {
    try {
      const token = await getIdToken();
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch('/api/user/referrals', {
        headers,
        credentials: 'include',
      });
      if (res.ok) {
        const data = await res.json();
        if (data.referralCode) setReferralCode(data.referralCode);
        if (typeof data.commissionPct === 'number') setCommissionPct(data.commissionPct);
        setReferrals(Array.isArray(data.referrals) ? data.referrals : []);
      }
    } catch {
      // Non-fatal
    }
  }, [getIdToken]);

  useEffect(() => {
    void loadReferrals();
  }, [loadReferrals]);

  const refUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/register?ref=${referralCode}` : '';

  const copyRefLink = async () => {
    try {
      await navigator.clipboard.writeText(refUrl);
      pushToast('Referral invite link copied.', 'success');
    } catch {
      pushToast('Copy failed; select the URL manually.', 'error');
    }
  };

  const qualifiedCount = referrals.filter((r) => r.status === 'qualified').length;

  return (
    <div className="space-y-6">
      {/* Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-[#f5f7ff]">
            Affiliate &amp; Referral Network
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#8b849b]">
            Invite publishers to {settings.siteName || 'LinkEarn'} and earn lifetime revenue share in {currencyMeta.label} on every validated click.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#8a2be2]/15 text-[#7c3aed] dark:text-[#c084fc] border border-[#8a2be2]/30 text-[11px] font-semibold">
          {commissionPct}% Passive Lifetime Share
        </span>
      </div>

      {/* Hero Commission & Copy Banner */}
      <MotionCard delay={0.04} highlight className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 space-y-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#8a2be2] to-[#3977ff] text-white flex items-center justify-center shrink-0 shadow-md shadow-[#8a2be2]/25">
            <Gift className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-[#f5f7ff]">
              Earn {commissionPct}% Lifetime Commission
            </h3>
            <p className="text-xs text-slate-600 dark:text-[#8b849b] leading-relaxed">
              Share your unique referral URL with creators, communities, or social channels. You earn {commissionPct}% on all qualified publisher earnings, credited directly to your {currencyMeta.code} wallet.
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            readOnly
            aria-label="Referral link"
            value={refUrl}
            className="flex-1 h-10 px-3.5 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-xs font-mono text-slate-800 dark:text-slate-200"
          />
          <button
            type="button"
            onClick={() => void copyRefLink()}
            className="le-wipe-btn-primary le-btn-shine inline-flex items-center justify-center gap-1.5 px-5 h-10 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white text-xs font-semibold shrink-0"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Copy Referral Link</span>
          </button>
        </div>
      </MotionCard>

      {/* 2 Summary KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <MotionCard delay={0.1} wipe className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 flex items-start justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#8b849b]">
              Total Active Referrals
            </p>
            <p className="mt-2 font-display text-2xl font-bold text-slate-900 dark:text-[#f5f7ff] tabular-nums">
              {referrals.length}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-[#8b849b]">
              {qualifiedCount} qualified publishers registered with code <span className="font-mono">{referralCode}</span>
            </p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-[#8a2be2]/15 text-[#7c3aed] dark:text-[#c084fc] flex items-center justify-center shrink-0">
            <Users className="w-4 h-4" />
          </div>
        </MotionCard>

        <MotionCard delay={0.14} wipe className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 flex items-start justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#8b849b]">
              Referral Commission
            </p>
            <p className="mt-2 font-display text-2xl font-bold text-[#16a36a] dark:text-[#2ecc71] tabular-nums">
              {formatINR(wallet?.referralEarningsPaise ?? 0)}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-[#8b849b]">
              Directly credited to your {currencyMeta.code} wallet
            </p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-[#2ecc71]/15 text-[#16a36a] dark:text-[#2ecc71] flex items-center justify-center shrink-0">
            <CurrencyIcon className="w-4 h-4" />
          </div>
        </MotionCard>
      </div>

      {/* Affiliate Publishers List */}
      <MotionCard delay={0.18} className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-sm font-semibold uppercase tracking-wider text-slate-900 dark:text-[#f5f7ff]">
            Affiliate Publishers List
          </h3>
          <span className="px-2.5 py-0.5 rounded-md bg-slate-100 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342] text-[11px] font-mono text-slate-600 dark:text-[#8b849b]">
            {referrals.length} Joined
          </span>
        </div>

        {referrals.length === 0 ? (
          <div className="py-10 text-center space-y-1.5">
            <Users className="w-7 h-7 mx-auto text-slate-400 dark:text-[#8b849b]" />
            <p className="text-xs font-semibold text-slate-700 dark:text-[#f5f7ff]">
              No referred publishers yet
            </p>
            <p className="text-xs text-slate-500 dark:text-[#8b849b]">
              Share your link to begin accumulating {commissionPct}% passive {currencyMeta.code} income.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#2a2342] text-slate-500 dark:text-[#8b849b]">
                  <th className="py-2 pr-3 font-medium">Referred Publisher</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 pr-3 font-medium text-right">Revenue Tier</th>
                  <th className="py-2 font-medium text-right">Commission Earned</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#2a2342]">
                {referrals.map((r) => (
                  <tr key={r.referralId}>
                    <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-[#f5f7ff]">
                      {r.referredDisplayName || r.referredUid}
                    </td>
                    <td className="py-2.5 pr-3 capitalize text-slate-600 dark:text-[#8b849b]">
                      {r.status.replace('_', ' ')}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-slate-700 dark:text-slate-300">
                      {r.commissionPct}%
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums font-semibold text-[#16a36a] dark:text-[#2ecc71]">
                      {formatINR(r.totalEarnedPaise)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </MotionCard>

      {/* 3-Step Referral Earnings Engine */}
      <MotionCard delay={0.22} className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-sm font-semibold uppercase tracking-wider text-slate-900 dark:text-[#f5f7ff]">
            Referral Earnings Engine
          </h3>
          <span className="inline-flex items-center gap-1 text-[11px] text-[#16a36a] dark:text-[#2ecc71] font-medium">
            <ShieldCheck className="w-3.5 h-3.5" /> Self-Referral Guard Active
          </span>
        </div>
        <StaggerGrid stagger={0.07} className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <StaggerItem>
            <div className="le-wipe-card le-structured-box h-full p-4 rounded-xl bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342] space-y-1.5">
              <p className="font-semibold text-[#7c3aed] dark:text-[#c084fc]">1. Share Unique Link</p>
              <p className="text-slate-600 dark:text-[#8b849b] leading-relaxed">
                Send your invite link to website owners, Telegram bot developers, and content creators.
              </p>
            </div>
          </StaggerItem>
          <StaggerItem>
            <div className="le-wipe-card le-structured-box h-full p-4 rounded-xl bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342] space-y-1.5">
              <p className="font-semibold text-[#3977ff]">2. Publisher Sign-Up</p>
              <p className="text-slate-600 dark:text-[#8b849b] leading-relaxed">
                When they sign up through your referral URL, their account is mapped under yours automatically.
              </p>
            </div>
          </StaggerItem>
          <StaggerItem>
            <div className="le-wipe-card le-structured-box h-full p-4 rounded-xl bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342] space-y-1.5">
              <p className="font-semibold text-[#16a36a] dark:text-[#2ecc71]">3. Lifetime Passive Payout</p>
              <p className="text-slate-600 dark:text-[#8b849b] leading-relaxed">
                Receive {commissionPct}% of their verified link &amp; file earnings added straight to your {currencyMeta.code} wallet.
              </p>
            </div>
          </StaggerItem>
        </StaggerGrid>
      </MotionCard>
    </div>
  );
}

