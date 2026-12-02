import React from 'react';
import { IndianRupee, TrendingUp } from 'lucide-react';
import { useAuth } from '../lib/authContext';
import { formatINR } from '../lib/core/economics';

export function LiveCpmBanner({
  compact = false,
  className = '',
}: {
  compact?: boolean;
  className?: string;
}) {
  const { activeCpmPaise, perCompletionPaise } = useAuth();
  const cpmFormatted = formatINR(activeCpmPaise);
  const perClickFormatted = formatINR(perCompletionPaise);

  if (compact) {
    return (
      <div
        data-testid="live-cpm-indicator"
        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 dark:bg-emerald-500/10 px-3.5 py-2 text-xs ${className}`}
      >
        <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
          <IndianRupee className="w-3.5 h-3.5 shrink-0" />
          <span>
            Active CPM: <span className="font-mono font-bold tabular-nums">{cpmFormatted}</span> / 1,000 clicks &amp; downloads
          </span>
        </span>
        <span className="font-mono font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
          ({perClickFormatted} per valid completion)
        </span>
      </div>
    );
  }

  return (
    <div
      data-testid="live-cpm-banner"
      className={`le-structured-box rounded-2xl border border-emerald-500/30 bg-white dark:bg-[#1a1528] px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shadow-sm ${className}`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/25 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
          <TrendingUp className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <p className="text-[11px] font-mono uppercase tracking-wider font-semibold text-emerald-600 dark:text-emerald-400">
            Live Publisher Payout Rate
          </p>
          <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-[#f5f7ff]">
            Active CPM:{' '}
            <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {cpmFormatted}
            </span>{' '}
            / 1,000 clicks &amp; downloads{' '}
            <span className="font-mono text-slate-600 dark:text-[#8b849b] tabular-nums">
              ({perClickFormatted} per valid completion)
            </span>
          </p>
        </div>
      </div>

      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-500/12 border border-emerald-500/25 text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
        <IndianRupee className="w-3 h-3" />
        <span>Instant INR Credit</span>
      </span>
    </div>
  );
}
