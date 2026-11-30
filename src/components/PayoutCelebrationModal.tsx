import React, { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Check, CheckCircle2, Copy, Sparkles, X } from 'lucide-react';
import { formatCurrency } from '../lib/core/economics';
import type { UserNotificationRecord } from '../types/linkearn';

interface ConfettiDot {
  id: number;
  x: number;
  y: number;
  color: string;
  size: number;
  delay: number;
  rotate: number;
}

const CONFETTI_PALETTE = ['#16a36a', '#8a2be2', '#3977ff', '#00d2ff', '#f1c40f', '#ec4899'];

export function PayoutCelebrationModal({
  notification,
  onDismiss,
}: {
  notification: UserNotificationRecord | null;
  onDismiss: (notificationId: string) => void;
}) {
  const reduceMotion = useReducedMotion();
  const [copiedUtr, setCopiedUtr] = useState(false);

  const confetti = useMemo<ConfettiDot[]>(() => {
    return Array.from({ length: 22 }, (_, i) => {
      const angle = (i / 22) * Math.PI * 2;
      const dist = 68 + ((i * 29) % 76);
      return {
        id: i,
        x: Math.round(Math.cos(angle) * dist),
        y: Math.round(Math.sin(angle) * dist) - 18,
        color: CONFETTI_PALETTE[i % CONFETTI_PALETTE.length],
        size: i % 3 === 0 ? 9 : 6,
        delay: (i % 5) * 0.04,
        rotate: (i * 45) % 360,
      };
    });
  }, []);

  if (!notification) return null;

  const formattedAmount = formatCurrency(notification.amountPaise ?? 0, 'INR');
  const isPaid = notification.payoutStatus === 'paid';
  const headline = isPaid ? 'Payment Successful!' : 'Withdrawal Approved!';

  const handleCopyUtr = async () => {
    if (!notification.utrReference) return;
    try {
      await navigator.clipboard.writeText(notification.utrReference);
      setCopiedUtr(true);
      setTimeout(() => setCopiedUtr(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="payout-celebration-title"
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <motion.div
        initial={reduceMotion ? false : { opacity: 0, scale: 0.88, y: 18 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 360, damping: 24 }}
        className="relative w-full max-w-md rounded-2xl border border-emerald-400/35 dark:border-[#2ecc71]/40 bg-white dark:bg-[#161126] p-7 text-center shadow-2xl shadow-emerald-950/30 overflow-hidden"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 inset-x-0 h-48 bg-[radial-gradient(circle_at_top,rgba(46,204,113,0.22),transparent_70%)]"
        />

        <button
          type="button"
          aria-label="Close payment notification"
          onClick={() => onDismiss(notification.notificationId)}
          className="absolute right-4 top-4 w-8 h-8 rounded-lg border border-slate-200 dark:border-[#2a2342] flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Animated Checkmark + Confetti Burst */}
        <div className="relative mx-auto w-24 h-24 flex items-center justify-center mb-4">
          {!reduceMotion &&
            confetti.map((dot) => (
              <motion.span
                key={dot.id}
                aria-hidden="true"
                initial={{ opacity: 1, x: 0, y: 0, scale: 0.4, rotate: 0 }}
                animate={{
                  opacity: [1, 1, 0],
                  x: dot.x,
                  y: dot.y,
                  scale: [0.5, 1.15, 0.8],
                  rotate: dot.rotate,
                }}
                transition={{
                  duration: 1.35,
                  delay: dot.delay,
                  ease: 'easeOut',
                }}
                style={{
                  width: dot.size,
                  height: dot.size,
                  backgroundColor: dot.color,
                }}
                className="pointer-events-none absolute rounded-sm"
              />
            ))}

          <motion.div
            initial={reduceMotion ? false : { scale: 0, rotate: -20 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 320, damping: 18, delay: 0.05 }}
            className="relative w-20 h-20 rounded-2xl bg-gradient-to-br from-[#16a36a] to-[#0ea5e9] text-white flex items-center justify-center shadow-lg shadow-emerald-500/35"
          >
            <CheckCircle2 className="w-10 h-10" />
          </motion.div>
        </div>

        <div className="relative space-y-2">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-widest text-[#16a36a] dark:text-[#2ecc71]">
            <Sparkles className="w-3.5 h-3.5" />
            <span>{isPaid ? 'Payout Settled' : 'Payout Approved'}</span>
          </div>

          <h2
            id="payout-celebration-title"
            className="font-display text-2xl font-extrabold text-slate-900 dark:text-[#f5f7ff]"
          >
            {headline}
          </h2>

          <p className="font-display text-3xl font-extrabold text-[#16a36a] dark:text-[#2ecc71] tabular-nums py-1">
            {formattedAmount}
          </p>

          <p className="text-xs text-slate-600 dark:text-[#9c94b3] leading-relaxed">
            {notification.message}
          </p>

          {notification.utrReference && (
            <div className="mt-3 p-3 rounded-xl border border-slate-200 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] flex items-center justify-between gap-2 text-xs">
              <div className="text-left min-w-0">
                <p className="text-[10px] uppercase tracking-wider font-semibold text-slate-500 dark:text-[#8b849b]">
                  UTR / Transaction ID
                </p>
                <p className="font-mono font-bold text-slate-900 dark:text-white truncate">
                  {notification.utrReference}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyUtr()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-white dark:bg-[#1a1528] text-[11px] font-semibold hover:border-[#16a36a]/50 shrink-0"
              >
                {copiedUtr ? (
                  <>
                    <Check className="w-3 h-3 text-[#16a36a]" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
          )}

          <div className="pt-4">
            <button
              type="button"
              onClick={() => onDismiss(notification.notificationId)}
              className="le-btn-shine w-full h-11 rounded-xl bg-gradient-to-r from-[#16a36a] to-[#3977ff] hover:opacity-95 text-white text-sm font-semibold shadow-lg shadow-emerald-600/25"
            >
              Awesome, Got It!
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
