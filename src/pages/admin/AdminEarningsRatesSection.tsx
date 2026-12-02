import React, { useEffect, useState } from 'react';
import { Globe2, IndianRupee, Percent, Save, Users } from 'lucide-react';
import { useAuth } from '../../lib/authContext';
import { getCurrencyMeta } from '../../lib/core/economics';
import { apiFetch } from '../../lib/sessionMemory';
import { useToast } from '../../components/ToastProvider';
import type { AdPlatformSettings, AdminSettings } from '../../types/linkearn';

function minorToMajorInput(minor: number): string {
  const safe = Number.isFinite(minor) ? minor : 0;
  return (safe / 100).toFixed(2);
}

function majorInputToMinor(val: string, fallback = 0): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return Math.round(num * 100);
}

export function AdminEarningsRatesSection({
  websiteSettings,
  adSettings,
  canWrite = true,
  onReload,
}: {
  websiteSettings: Pick<
    AdminSettings,
    | 'currency'
    | 'clickRatePaise'
    | 'referralCommissionPct'
    | 'referralEnabled'
    | 'minWithdrawalPaise'
    | 'maxWithdrawalPaise'
    | 'dailyWithdrawalLimitPaise'
    | 'dailyEarningHighlight'
  >;
  adSettings: AdPlatformSettings;
  canWrite?: boolean;
  onReload: () => Promise<void>;
}) {
  const { pushToast } = useToast();
  const { refreshPublicSettings } = useAuth();

  const [clickRateMajor, setClickRateMajor] = useState(() =>
    minorToMajorInput(websiteSettings.clickRatePaise ?? 20)
  );
  const [globalCpmMajor, setGlobalCpmMajor] = useState(() =>
    minorToMajorInput(adSettings.globalCpmPaise ?? 20000)
  );
  const [countryInMajor, setCountryInMajor] = useState(() =>
    minorToMajorInput(adSettings.countryRatesPaise?.IN ?? 20000)
  );
  const [countryUsMajor, setCountryUsMajor] = useState(() =>
    minorToMajorInput(adSettings.countryRatesPaise?.US ?? 75000)
  );
  const [countryGbMajor, setCountryGbMajor] = useState(() =>
    minorToMajorInput(adSettings.countryRatesPaise?.GB ?? 60000)
  );
  const [countryBdMajor, setCountryBdMajor] = useState(() =>
    minorToMajorInput(adSettings.countryRatesPaise?.BD ?? 20000)
  );
  const [referralPct, setReferralPct] = useState(
    String(websiteSettings.referralCommissionPct ?? 10)
  );
  const [referralEnabled, setReferralEnabled] = useState(
    websiteSettings.referralEnabled !== false
  );
  const [minWithdrawalMajor, setMinWithdrawalMajor] = useState(() =>
    minorToMajorInput(websiteSettings.minWithdrawalPaise ?? 10000)
  );
  const [maxWithdrawalMajor, setMaxWithdrawalMajor] = useState(() =>
    minorToMajorInput(websiteSettings.maxWithdrawalPaise ?? 500000)
  );
  const [dailyWithdrawalLimitMajor, setDailyWithdrawalLimitMajor] = useState(() =>
    minorToMajorInput(websiteSettings.dailyWithdrawalLimitPaise ?? 500000)
  );
  const [dailyHighlight, setDailyHighlight] = useState(
    websiteSettings.dailyEarningHighlight && !websiteSettings.dailyEarningHighlight.includes('$')
      ? websiteSettings.dailyEarningHighlight
      : 'Up to ₹3,000/day'
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setClickRateMajor(minorToMajorInput(websiteSettings.clickRatePaise ?? 20));
    setGlobalCpmMajor(minorToMajorInput(adSettings.globalCpmPaise ?? 20000));
    setCountryInMajor(minorToMajorInput(adSettings.countryRatesPaise?.IN ?? 20000));
    setCountryUsMajor(minorToMajorInput(adSettings.countryRatesPaise?.US ?? 75000));
    setCountryGbMajor(minorToMajorInput(adSettings.countryRatesPaise?.GB ?? 60000));
    setCountryBdMajor(minorToMajorInput(adSettings.countryRatesPaise?.BD ?? 20000));
    setReferralPct(String(websiteSettings.referralCommissionPct ?? 10));
    setReferralEnabled(websiteSettings.referralEnabled !== false);
    setMinWithdrawalMajor(minorToMajorInput(websiteSettings.minWithdrawalPaise ?? 10000));
    setMaxWithdrawalMajor(minorToMajorInput(websiteSettings.maxWithdrawalPaise ?? 500000));
    setDailyWithdrawalLimitMajor(
      minorToMajorInput(websiteSettings.dailyWithdrawalLimitPaise ?? 500000)
    );
    setDailyHighlight(
      websiteSettings.dailyEarningHighlight && !websiteSettings.dailyEarningHighlight.includes('$')
        ? websiteSettings.dailyEarningHighlight
        : 'Up to ₹3,000/day'
    );
  }, [websiteSettings, adSettings]);

  const meta = getCurrencyMeta('INR');

  const handleClickRateChange = (val: string) => {
    setClickRateMajor(val);
    const num = Number(val);
    if (Number.isFinite(num) && num > 0) {
      const nextCpmStr = (num * 1000).toFixed(2);
      if (countryInMajor === globalCpmMajor) {
        setCountryInMajor(nextCpmStr);
      }
      setGlobalCpmMajor(nextCpmStr);
    }
  };

  const handleGlobalCpmChange = (val: string) => {
    setGlobalCpmMajor(val);
    const num = Number(val);
    if (Number.isFinite(num) && num > 0) {
      const nextClickStr = (num / 1000).toFixed(2);
      setClickRateMajor(nextClickStr);
      if (countryInMajor === globalCpmMajor) {
        setCountryInMajor(val);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) {
      pushToast('Current admin role is read-only for payout settings.', 'error');
      return;
    }

    const clickRatePaise = Math.max(1, majorInputToMinor(clickRateMajor, 20));
    const globalCpmPaise = Math.max(100, majorInputToMinor(globalCpmMajor, 20000));
    const minWithdrawalPaise = majorInputToMinor(minWithdrawalMajor, -1);
    if (!Number.isFinite(minWithdrawalPaise) || minWithdrawalPaise < 100) {
      pushToast(`Minimum withdrawal threshold must be at least ${meta.symbol}1.00.`, 'error');
      return;
    }
    const maxWithdrawalPaise = majorInputToMinor(maxWithdrawalMajor, -1);
    if (!Number.isFinite(maxWithdrawalPaise) || maxWithdrawalPaise < minWithdrawalPaise) {
      pushToast(
        'Maximum Withdrawal Limit must be greater than or equal to the Minimum Withdrawal Limit.',
        'error'
      );
      return;
    }
    const dailyWithdrawalLimitPaise = majorInputToMinor(dailyWithdrawalLimitMajor, -1);
    if (!Number.isFinite(dailyWithdrawalLimitPaise) || dailyWithdrawalLimitPaise < minWithdrawalPaise) {
      pushToast(
        'Daily Withdrawal Limit Per User must be greater than or equal to the Minimum Withdrawal Limit.',
        'error'
      );
      return;
    }

    setSaving(true);
    try {
      const res = await apiFetch('/api/admin/settings/currency-rates', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          currency: 'INR',
          clickRatePaise,
          globalCpmPaise,
          countryRatesPaise: {
            IN: Math.max(100, majorInputToMinor(countryInMajor, 20000)),
            US: Math.max(100, majorInputToMinor(countryUsMajor, 75000)),
            GB: Math.max(100, majorInputToMinor(countryGbMajor, 60000)),
            BD: Math.max(100, majorInputToMinor(countryBdMajor, 20000)),
            GLOBAL: globalCpmPaise,
          },
          referralCommissionPct: Math.min(50, Math.max(0, Number(referralPct) || 0)),
          referralEnabled,
          minWithdrawalPaise,
          maxWithdrawalPaise,
          dailyWithdrawalLimitPaise,
          dailyEarningHighlight: dailyHighlight.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        pushToast(data.error || 'Failed to save currency & earning rates.', 'error');
        return;
      }
      await Promise.all([refreshPublicSettings(), onReload()]);
      pushToast(`Saved site currency (${meta.label}) and payout rates.`, 'success');
    } catch {
      pushToast('Network error saving currency and rates.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6 text-xs">
      {/* Standard INR Currency Banner */}
      <div className="le-highlight-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-[#f5f7ff]">
              INR (₹) Earnings &amp; Withdrawal Rate Control
            </h2>
            <p className="mt-1 text-slate-500 dark:text-[#8b849b]">
              Manage platform-wide Indian Rupee (₹) publisher click rewards, country CPM rates, referral commission, and withdrawal thresholds without editing code.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#8a2be2]/15 text-[#7c3aed] dark:text-[#c084fc] font-mono font-bold">
            <IndianRupee className="w-3.5 h-3.5" />
            <span>Standard Currency: {meta.label}</span>
          </span>
        </div>
      </div>

      {/* Rewards & Payout Limits */}
      <div className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 space-y-5">
        <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
          Publisher Click Rewards, Referrals &amp; Withdrawal Limits ({meta.label})
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label htmlFor="rate-per-click" className="block font-medium mb-1">
              Per-Click Reward ({meta.symbol})
            </label>
            <input
              id="rate-per-click"
              type="number"
              step="0.01"
              min="0.01"
              required
              disabled={!canWrite}
              value={clickRateMajor}
              onChange={(e) => handleClickRateChange(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
            />
            <p className="mt-1 text-[11px] text-slate-500">Default {meta.symbol}0.20 per valid click/download (= {meta.symbol}200.00 / 1,000).</p>
          </div>

          <div>
            <label htmlFor="rate-min-withdrawal" className="block font-medium mb-1">
              Minimum Withdrawal Limit ({meta.symbol})
            </label>
            <input
              id="rate-min-withdrawal"
              type="number"
              step="0.01"
              min="1"
              required
              disabled={!canWrite}
              value={minWithdrawalMajor}
              onChange={(e) => setMinWithdrawalMajor(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Minimum allowed per payout request (default 100.00 = {meta.symbol}100.00).
            </p>
          </div>

          <div>
            <label htmlFor="rate-max-withdrawal" className="block font-medium mb-1">
              Maximum Withdrawal Limit ({meta.symbol})
            </label>
            <input
              id="rate-max-withdrawal"
              type="number"
              step="0.01"
              min="1"
              required
              disabled={!canWrite}
              value={maxWithdrawalMajor}
              onChange={(e) => setMaxWithdrawalMajor(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Maximum allowed per request (default 5000.00 = {meta.symbol}5,000.00).
            </p>
          </div>

          <div>
            <label htmlFor="rate-daily-withdrawal" className="block font-medium mb-1">
              Daily Withdrawal Limit Per User ({meta.symbol})
            </label>
            <input
              id="rate-daily-withdrawal"
              type="number"
              step="0.01"
              min="1"
              required
              disabled={!canWrite}
              value={dailyWithdrawalLimitMajor}
              onChange={(e) => setDailyWithdrawalLimitMajor(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Max total withdrawn per user per day (default 5000.00 = {meta.symbol}5,000.00).
            </p>
          </div>

          <div>
            <label htmlFor="rate-referral-pct" className="flex items-center gap-1 font-medium mb-1">
              <Percent className="w-3.5 h-3.5 text-[#8a2be2]" />
              <span>Referral Commission (%)</span>
            </label>
            <input
              id="rate-referral-pct"
              type="number"
              min={0}
              max={50}
              step={1}
              required
              disabled={!canWrite}
              value={referralPct}
              onChange={(e) => setReferralPct(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
            />
          </div>

          <div>
            <label htmlFor="rate-daily-highlight" className="block font-medium mb-1">
              Homepage Earning Highlight Text
            </label>
            <input
              id="rate-daily-highlight"
              type="text"
              disabled={!canWrite}
              value={dailyHighlight}
              onChange={(e) => setDailyHighlight(e.target.value)}
              placeholder="Up to ₹3,000/day"
              className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
            />
          </div>
        </div>

        <label className="inline-flex items-center gap-2.5 cursor-pointer pt-1">
          <input
            type="checkbox"
            disabled={!canWrite}
            checked={referralEnabled}
            onChange={(e) => setReferralEnabled(e.target.checked)}
          />
          <Users className="w-4 h-4 text-[#8a2be2]" />
          <span className="font-medium">Enable Publisher Referral Commission Program</span>
        </label>
      </div>

      {/* Country CPM Rates */}
      <div className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 space-y-4">
        <div>
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Globe2 className="w-4 h-4 text-[#3977ff]" />
            <span>Country CPM Rates (Per 1,000 Views in {meta.label})</span>
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-[#8b849b] mt-0.5">
            Automatically converts 1,000-view CPM into per-visit server credit based on visitor country.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div>
            <label htmlFor="cpm-global" className="block font-medium mb-1">
              Global Default ({meta.symbol})
            </label>
            <input
              id="cpm-global"
              type="number"
              step="0.01"
              min="1"
              disabled={!canWrite}
              value={globalCpmMajor}
              onChange={(e) => handleGlobalCpmChange(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
            />
          </div>
          <div>
            <label htmlFor="cpm-in" className="block font-medium mb-1">
              India (IN) ({meta.symbol})
            </label>
            <input
              id="cpm-in"
              type="number"
              step="0.01"
              min="1"
              disabled={!canWrite}
              value={countryInMajor}
              onChange={(e) => setCountryInMajor(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
            />
          </div>
          <div>
            <label htmlFor="cpm-us" className="block font-medium mb-1">
              United States (US) ({meta.symbol})
            </label>
            <input
              id="cpm-us"
              type="number"
              step="0.01"
              min="1"
              disabled={!canWrite}
              value={countryUsMajor}
              onChange={(e) => setCountryUsMajor(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
            />
          </div>
          <div>
            <label htmlFor="cpm-gb" className="block font-medium mb-1">
              UK (GB) ({meta.symbol})
            </label>
            <input
              id="cpm-gb"
              type="number"
              step="0.01"
              min="1"
              disabled={!canWrite}
              value={countryGbMajor}
              onChange={(e) => setCountryGbMajor(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
            />
          </div>
          <div>
            <label htmlFor="cpm-bd" className="block font-medium mb-1">
              Bangladesh (BD) ({meta.symbol})
            </label>
            <input
              id="cpm-bd"
              type="number"
              step="0.01"
              min="1"
              disabled={!canWrite}
              value={countryBdMajor}
              onChange={(e) => setCountryBdMajor(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
            />
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving || !canWrite}
            className="le-btn-shine inline-flex items-center gap-2 px-5 h-10 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] hover:opacity-95 disabled:opacity-50 text-white font-semibold"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving Rates...' : 'Save Rates & Limits'}</span>
          </button>
        </div>
      </div>
    </form>
  );
}
