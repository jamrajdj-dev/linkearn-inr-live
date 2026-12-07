import { formatCurrency, type SiteCurrency } from './economics.ts';

export interface ValidationOutcome {
  valid: boolean;
  normalized?: string;
  reason?: string;
}

export function validateFullName(raw: string): ValidationOutcome {
  const clean = String(raw || '').trim().replace(/\s+/g, ' ');
  if (clean.length < 2 || clean.length > 80) {
    return { valid: false, reason: 'Full name must be between 2 and 80 characters.' };
  }
  if (/[<>]/.test(clean)) {
    return { valid: false, reason: 'Full name contains unsupported characters.' };
  }
  return { valid: true, normalized: clean };
}

export function validateUsername(raw: string): ValidationOutcome {
  const clean = String(raw || '').trim().toLowerCase();
  if (!/^[a-z][a-z0-9_.-]{2,29}$/.test(clean)) {
    return {
      valid: false,
      reason:
        'Username must be 3 to 30 characters, start with a letter, and contain only lowercase letters, numbers, underscores, dots, or hyphens.',
    };
  }
  const reserved = new Set([
    'admin',
    'superadmin',
    'root',
    'support',
    'linkearn',
    'api',
    'dashboard',
    'login',
    'register',
    'system',
  ]);
  if (reserved.has(clean)) {
    return { valid: false, reason: 'This username is reserved by the platform.' };
  }
  return { valid: true, normalized: clean };
}

export function validateEmailAddress(raw: string): ValidationOutcome {
  const clean = String(raw || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean) || clean.length > 160) {
    return { valid: false, reason: 'Please enter a valid email address.' };
  }
  return { valid: true, normalized: clean };
}

export function validateMobileNumber(raw: string): ValidationOutcome {
  const stripped = String(raw || '')
    .trim()
    .replace(/[\s()-]/g, '');
  // Supports Indian 10-digit numbers (with or without 0 / +91 / 91) or E.164 international mobile numbers
  let normalized = stripped;
  if (/^0[6-9]\d{9}$/.test(stripped)) {
    normalized = `+91${stripped.slice(1)}`;
  } else if (/^[6-9]\d{9}$/.test(stripped)) {
    normalized = `+91${stripped}`;
  } else if (/^91[6-9]\d{9}$/.test(stripped)) {
    normalized = `+${stripped}`;
  } else if (!/^\+[1-9]\d{7,14}$/.test(stripped)) {
    return {
      valid: false,
      reason: 'Enter a valid 10-digit Indian mobile number or international format (+919876543210).',
    };
  }
  return { valid: true, normalized };
}

export type UpiProviderApp = 'Google Pay' | 'PhonePe' | 'Paytm' | 'BHIM' | 'Other';

export function validateUpiVpa(raw: string): ValidationOutcome {
  const clean = String(raw || '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{2,64}@[a-z0-9]{2,32}$/.test(clean)) {
    return {
      valid: false,
      reason: 'Enter a valid UPI ID (e.g. name@okicici, mobile@ybl, user@paytm).',
    };
  }
  return { valid: true, normalized: clean };
}

export function validateIfscCode(raw: string): ValidationOutcome {
  const clean = String(raw || '').trim().toUpperCase();
  if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(clean)) {
    return {
      valid: false,
      reason: 'IFSC code must be 11 characters (4 letters, 0, then 6 alphanumeric characters, e.g. HDFC0001234).',
    };
  }
  return { valid: true, normalized: clean };
}

export function validateBankAccountNumber(raw: string): ValidationOutcome {
  const clean = String(raw || '').replace(/[\s-]/g, '');
  if (!/^\d{9,18}$/.test(clean)) {
    return {
      valid: false,
      reason: 'Bank account number must contain 9 to 18 digits only.',
    };
  }
  return { valid: true, normalized: clean };
}

export function maskBankAccountNumber(accountNumber: string): string {
  const digits = String(accountNumber || '').replace(/\D/g, '');
  if (digits.length <= 4) {
    return '••••';
  }
  return `${'•'.repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
}

export function sumDailyNonRejectedWithdrawals(
  withdrawals: Array<{ createdAt?: string; amountPaise: number; status: string }>,
  now: Date = new Date()
): number {
  const todayKey = now.toISOString().slice(0, 10);
  let total = 0;
  for (const w of withdrawals) {
    if (!w || w.status === 'rejected') continue;
    if (typeof w.createdAt !== 'string' || !w.createdAt.startsWith(todayKey)) continue;
    const amt = Math.round(Number(w.amountPaise) || 0);
    if (Number.isFinite(amt) && amt > 0) {
      total += amt;
    }
  }
  return total;
}

export function validateWithdrawalBounds(params: {
  amountPaise: number;
  availableBalancePaise: number;
  minWithdrawalPaise: number;
  maxWithdrawalPaise?: number;
  dailyWithdrawalLimitPaise?: number;
  todayWithdrawnPaise?: number;
  currency?: SiteCurrency;
}): { valid: boolean; reason?: string } {
  const {
    amountPaise,
    availableBalancePaise,
    minWithdrawalPaise,
    maxWithdrawalPaise,
    dailyWithdrawalLimitPaise,
    todayWithdrawnPaise,
  } = params;
  const curr: SiteCurrency = 'INR';
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
    return { valid: false, reason: `Withdrawal amount must be a positive ${curr} amount.` };
  }
  if (amountPaise < minWithdrawalPaise) {
    return {
      valid: false,
      reason: `Minimum withdrawal is ${formatCurrency(minWithdrawalPaise, curr)}.`,
    };
  }
  if (maxWithdrawalPaise && maxWithdrawalPaise > 0 && amountPaise > maxWithdrawalPaise) {
    return {
      valid: false,
      reason: `Maximum withdrawal limit is ${formatCurrency(maxWithdrawalPaise, curr)} per request.`,
    };
  }
  if (dailyWithdrawalLimitPaise && dailyWithdrawalLimitPaise > 0) {
    const usedToday = Math.max(0, Math.round(todayWithdrawnPaise || 0));
    const remainingToday = Math.max(0, dailyWithdrawalLimitPaise - usedToday);
    if (usedToday + amountPaise > dailyWithdrawalLimitPaise) {
      return {
        valid: false,
        reason: `Daily withdrawal limit is ${formatCurrency(dailyWithdrawalLimitPaise, curr)} per day. Remaining limit today: ${formatCurrency(remainingToday, curr)}.`,
      };
    }
  }
  if (amountPaise > availableBalancePaise) {
    return {
      valid: false,
      reason: `Insufficient available ${curr} wallet balance for this withdrawal.`,
    };
  }
  return { valid: true };
}
