export interface RewardSplitInput {
  grossPaise: number;
  publisherSharePct: number;
  referralCommissionPct: number;
  hasQualifiedReferrer: boolean;
  referrerUid?: string;
  publisherUid: string;
}

export interface RewardSplitResult {
  grossPaise: number;
  publisherPaise: number;
  referralPaise: number;
  platformPaise: number;
  selfReferralBlocked: boolean;
}

export type SiteCurrency = 'INR';

let activeSiteCurrency: SiteCurrency = 'INR';

export function setActiveSiteCurrency(_currency?: string): SiteCurrency {
  activeSiteCurrency = 'INR';
  return activeSiteCurrency;
}

export function getActiveSiteCurrency(): SiteCurrency {
  return 'INR';
}

export function getCurrencyMeta(_currency?: string): {
  code: SiteCurrency;
  symbol: string;
  minorLabel: string;
  label: string;
} {
  return {
    code: 'INR',
    symbol: '₹',
    minorLabel: 'paise',
    label: 'INR (₹)',
  };
}

export function formatCurrency(minorUnits: number, _currency?: string): string {
  const safeMinor = Number.isFinite(minorUnits) ? Math.round(minorUnits) : 0;
  const major = safeMinor / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(major);
}

export function formatINR(paise: number, _currencyOverride?: string): string {
  return formatCurrency(paise, 'INR');
}

export function calculateRewardSplit(input: RewardSplitInput): RewardSplitResult {
  const gross = Math.max(0, Math.round(input.grossPaise));
  if (gross === 0) {
    return {
      grossPaise: 0,
      publisherPaise: 0,
      referralPaise: 0,
      platformPaise: 0,
      selfReferralBlocked: false,
    };
  }

  const pubSharePct = Math.min(100, Math.max(0, input.publisherSharePct));
  const refPct = Math.min(50, Math.max(0, input.referralCommissionPct));

  const selfReferralBlocked = Boolean(
    input.referrerUid && input.referrerUid === input.publisherUid
  );

  const publisherPaise = Math.floor((gross * pubSharePct) / 100);
  const eligibleForReferral =
    input.hasQualifiedReferrer && !selfReferralBlocked && Boolean(input.referrerUid);

  const rawReferralPaise = eligibleForReferral
    ? Math.floor((publisherPaise * refPct) / 100)
    : 0;

  const remainingForPlatform = gross - publisherPaise;
  const referralPaise = Math.min(rawReferralPaise, remainingForPlatform);
  const platformPaise = gross - publisherPaise - referralPaise;

  return {
    grossPaise: gross,
    publisherPaise,
    referralPaise,
    platformPaise,
    selfReferralBlocked,
  };
}

export function validateUpiId(upiId: string): { valid: boolean; normalized?: string; reason?: string } {
  const trimmed = upiId.trim().toLowerCase();
  if (trimmed.length < 5 || trimmed.length > 100) {
    return { valid: false, reason: 'UPI ID must be between 5 and 100 characters.' };
  }
  if (!/^[a-z0-9.\-_]{2,64}@[a-z0-9.\-]{2,32}$/.test(trimmed)) {
    return { valid: false, reason: 'Enter a valid UPI ID format (e.g., name@okicici or 9876543210@ybl).' };
  }
  return { valid: true, normalized: trimmed };
}

export function validateWithdrawalRequest(params: {
  amountPaise: number;
  availableBalancePaise: number;
  minWithdrawalPaise: number;
  maxWithdrawalPaise?: number;
  upiId: string;
  currency?: SiteCurrency;
}): { valid: boolean; reason?: string } {
  const curr = params.currency ?? activeSiteCurrency;
  if (!Number.isInteger(params.amountPaise) || params.amountPaise <= 0) {
    return { valid: false, reason: `Withdrawal amount must be a positive ${curr} amount.` };
  }
  if (params.amountPaise < params.minWithdrawalPaise) {
    return {
      valid: false,
      reason: `Minimum UPI withdrawal is ${formatCurrency(params.minWithdrawalPaise, curr)}.`,
    };
  }
  if (
    params.maxWithdrawalPaise &&
    params.maxWithdrawalPaise > 0 &&
    params.amountPaise > params.maxWithdrawalPaise
  ) {
    return {
      valid: false,
      reason: `Maximum withdrawal limit is ${formatCurrency(params.maxWithdrawalPaise, curr)} per request.`,
    };
  }
  if (params.amountPaise > params.availableBalancePaise) {
    return {
      valid: false,
      reason: `Insufficient available balance (${formatCurrency(params.availableBalancePaise, curr)}).`,
    };
  }
  const upiCheck = validateUpiId(params.upiId);
  if (!upiCheck.valid) {
    return { valid: false, reason: upiCheck.reason };
  }
  return { valid: true };
}

export function reconcileLedgerBalance(
  entries: Array<{ direction: 'credit' | 'debit'; amountPaise: number }>
): { creditsPaise: number; debitsPaise: number; netBalancePaise: number } {
  let creditsPaise = 0;
  let debitsPaise = 0;
  for (const entry of entries) {
    const amt = Math.max(0, Math.round(entry.amountPaise));
    if (entry.direction === 'credit') {
      creditsPaise += amt;
    } else {
      debitsPaise += amt;
    }
  }
  return {
    creditsPaise,
    debitsPaise,
    netBalancePaise: creditsPaise - debitsPaise,
  };
}
