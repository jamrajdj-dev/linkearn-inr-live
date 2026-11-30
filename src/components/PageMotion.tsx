import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

export function PageTransition({
  routeKey,
  children,
  className = '',
}: {
  routeKey: string;
  children: React.ReactNode;
  className?: string;
}) {
  const reduceMotion = useReducedMotion();

  if (reduceMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      key={routeKey}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function MotionCard({
  delay = 0,
  highlight = false,
  wipe = false,
  className = '',
  children,
}: {
  delay?: number;
  highlight?: boolean;
  wipe?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const reduceMotion = useReducedMotion();
  const surfaceEffect = highlight
    ? 'le-highlight-card'
    : wipe
      ? 'le-wipe-card le-structured-box'
      : 'le-glow-card le-structured-box';

  if (reduceMotion) {
    return <div className={`${surfaceEffect} ${className}`}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32, delay, ease: [0.22, 1, 0.36, 1] }}
      className={`${surfaceEffect} ${className}`}
    >
      {children}
    </motion.div>
  );
}

export function ScrollRevealBlock({
  delay = 0,
  className = '',
  children,
}: {
  delay?: number;
  className?: string;
  children: React.ReactNode;
}) {
  const reduceMotion = useReducedMotion();

  if (reduceMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.08 }}
      transition={{ duration: 0.42, delay, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

const staggerContainerVariants = {
  hidden: {},
  visible: (staggerDelay: number) => ({
    transition: {
      staggerChildren: staggerDelay,
      delayChildren: 0.04,
    },
  }),
};

const staggerItemVariants = {
  hidden: { opacity: 0, y: 14 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.34,
      ease: [0.22, 1, 0.36, 1] as const,
    },
  },
};

export function StaggerGrid({
  className = '',
  stagger = 0.06,
  inView = false,
  children,
}: {
  className?: string;
  stagger?: number;
  inView?: boolean;
  children: React.ReactNode;
}) {
  const reduceMotion = useReducedMotion();

  if (reduceMotion) {
    return <div className={className}>{children}</div>;
  }

  if (inView) {
    return (
      <motion.div
        variants={staggerContainerVariants}
        custom={stagger}
        initial="hidden"
        whileInView="visible"
        viewport={{ once: true, amount: 0.08 }}
        className={className}
      >
        {children}
      </motion.div>
    );
  }

  return (
    <motion.div
      variants={staggerContainerVariants}
      custom={stagger}
      initial="hidden"
      animate="visible"
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({
  className = '',
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  const reduceMotion = useReducedMotion();

  if (reduceMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div variants={staggerItemVariants} className={className}>
      {children}
    </motion.div>
  );
}

export function AnimatedTabPanel({
  tabKey,
  className = '',
  children,
}: {
  tabKey: string;
  className?: string;
  children: React.ReactNode;
}) {
  const reduceMotion = useReducedMotion();

  if (reduceMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={tabKey}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -4 }}
        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        className={className}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

export function LinkFlowDiagram({ className = '' }: { className?: string }) {
  const reduceMotion = useReducedMotion();

  return (
    <div
      aria-hidden="true"
      className={`rounded-xl border border-slate-200 dark:border-[#2a2342] bg-white/80 dark:bg-[#120e1f]/90 px-4 py-3 ${className}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 text-[11px] font-mono">
        <div className="flex items-center gap-2 shrink-0">
          <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-[#7c3aed]/15 text-[#7c3aed] dark:text-[#c084fc] font-bold shrink-0">
            01
          </span>
          <span className="text-slate-700 dark:text-slate-200 font-semibold whitespace-nowrap">
            URL / File Intake
          </span>
        </div>

        <svg
          className="hidden sm:block flex-1 min-w-[20px] h-3"
          viewBox="0 0 40 12"
          preserveAspectRatio="none"
          fill="none"
        >
          <line
            x1="0"
            y1="6"
            x2="40"
            y2="6"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeDasharray="4 4"
            className={`text-[#7c3aed] dark:text-[#c084fc] ${reduceMotion ? '' : 'le-flow-dash'}`}
          />
        </svg>

        <div className="flex items-center gap-2 shrink-0">
          <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-[#3977ff]/15 text-[#3977ff] font-bold shrink-0">
            02
          </span>
          <span className="text-slate-700 dark:text-slate-200 font-semibold whitespace-nowrap">
            10s Signed Gate
          </span>
        </div>

        <svg
          className="hidden sm:block flex-1 min-w-[20px] h-3"
          viewBox="0 0 40 12"
          preserveAspectRatio="none"
          fill="none"
        >
          <line
            x1="0"
            y1="6"
            x2="40"
            y2="6"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeDasharray="4 4"
            className={`text-[#16a36a] dark:text-[#2ecc71] ${reduceMotion ? '' : 'le-flow-dash'}`}
          />
        </svg>

        <div className="flex items-center gap-2 shrink-0">
          <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-[#16a36a]/15 text-[#16a36a] dark:text-[#2ecc71] font-bold shrink-0">
            03
          </span>
          <span className="text-slate-700 dark:text-slate-200 font-semibold whitespace-nowrap">
            INR Wallet Credit
          </span>
        </div>
      </div>
    </div>
  );
}

export function EarningsSparkAccent({ className = '' }: { className?: string }) {
  const reduceMotion = useReducedMotion();

  return (
    <div
      aria-hidden="true"
      className={`rounded-xl border border-slate-200 dark:border-[#2a2342] bg-slate-50/90 dark:bg-[#120e1f] px-3.5 py-2.5 ${className}`}
    >
      <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-[#8b849b] mb-1.5">
        <span>Verified Traffic Yield</span>
        <span className="text-[#16a36a] dark:text-[#2ecc71] font-semibold">INR Ledger</span>
      </div>
      <svg viewBox="0 0 240 42" className="w-full h-9 overflow-visible" fill="none">
        <defs>
          <linearGradient id="le-spark-stroke" x1="0" y1="0" x2="240" y2="0" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#7c3aed" />
            <stop offset="55%" stopColor="#3977ff" />
            <stop offset="100%" stopColor="#16a36a" />
          </linearGradient>
          <linearGradient id="le-spark-fill" x1="0" y1="0" x2="0" y2="42" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#3977ff" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#3977ff" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          d="M2 36 L44 30 L84 32 L126 20 L166 22 L204 10 L238 4 L238 40 L2 40 Z"
          fill="url(#le-spark-fill)"
        />
        {reduceMotion ? (
          <path
            d="M2 36 L44 30 L84 32 L126 20 L166 22 L204 10 L238 4"
            stroke="url(#le-spark-stroke)"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : (
          <motion.path
            d="M2 36 L44 30 L84 32 L126 20 L166 22 L204 10 L238 4"
            stroke="url(#le-spark-stroke)"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: 0 }}
            whileInView={{ pathLength: 1 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
          />
        )}
      </svg>
    </div>
  );
}
