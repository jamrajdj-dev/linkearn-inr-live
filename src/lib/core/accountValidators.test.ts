import test from 'node:test';
import assert from 'node:assert/strict';
import {
  maskBankAccountNumber,
  sumDailyNonRejectedWithdrawals,
  validateBankAccountNumber,
  validateEmailAddress,
  validateFullName,
  validateIfscCode,
  validateMobileNumber,
  validateUpiVpa,
  validateUsername,
  validateWithdrawalBounds,
} from './accountValidators';

test('validateFullName accepts multi-word names and collapses spaces', () => {
  const ok = validateFullName('  Rohan   Kumar  ');
  assert.equal(ok.valid, true);
  assert.equal(ok.normalized, 'Rohan Kumar');
  assert.equal(validateFullName('A').valid, false);
});

test('validateUsername enforces lowercase format and blocks reserved identifiers', () => {
  const ok = validateUsername('Creator_One99');
  assert.equal(ok.valid, true);
  assert.equal(ok.normalized, 'creator_one99');
  assert.equal(validateUsername('admin').valid, false);
  assert.equal(validateUsername('9invalid').valid, false);
});

test('validateMobileNumber normalizes Indian 10-digit numbers to +91 format', () => {
  const ok1 = validateMobileNumber('98765 43210');
  assert.equal(ok1.valid, true);
  assert.equal(ok1.normalized, '+919876543210');

  const ok2 = validateMobileNumber('+91-9876543210');
  assert.equal(ok2.valid, true);
  assert.equal(ok2.normalized, '+919876543210');

  assert.equal(validateMobileNumber('12345').valid, false);
});

test('validateEmailAddress normalizes email', () => {
  const ok = validateEmailAddress('User.Test@Example.IN');
  assert.equal(ok.valid, true);
  assert.equal(ok.normalized, 'user.test@example.in');
  assert.equal(validateEmailAddress('bad-email').valid, false);
});

test('validateUpiVpa accepts valid VPAs and rejects invalid handles', () => {
  assert.equal(validateUpiVpa('creator@okicici').valid, true);
  assert.equal(validateUpiVpa('9876543210@ybl').valid, true);
  assert.equal(validateUpiVpa('invalidhandle').valid, false);
  assert.equal(validateUpiVpa('user@').valid, false);
});

test('validateIfscCode & validateBankAccountNumber + maskBankAccountNumber work accurately', () => {
  const ifsc = validateIfscCode('hdfc0001234');
  assert.equal(ifsc.valid, true);
  assert.equal(ifsc.normalized, 'HDFC0001234');
  assert.equal(validateIfscCode('HDFC1001234').valid, false);

  const acc = validateBankAccountNumber('1234 5678 9012');
  assert.equal(acc.valid, true);
  assert.equal(acc.normalized, '123456789012');
  assert.equal(maskBankAccountNumber(acc.normalized!), '••••••••9012');
  assert.equal(validateBankAccountNumber('123456').valid, false);
});

test('validateWithdrawalBounds prevents over-withdrawals and below-minimum payouts', () => {
  assert.equal(
    validateWithdrawalBounds({
      amountPaise: 5000,
      availableBalancePaise: 50000,
      minWithdrawalPaise: 10000,
      maxWithdrawalPaise: 500000,
    }).valid,
    false
  );
  assert.equal(
    validateWithdrawalBounds({
      amountPaise: 60000,
      availableBalancePaise: 50000,
      minWithdrawalPaise: 10000,
      maxWithdrawalPaise: 500000,
    }).valid,
    false
  );
  assert.equal(
    validateWithdrawalBounds({
      amountPaise: 25000,
      availableBalancePaise: 50000,
      minWithdrawalPaise: 10000,
      maxWithdrawalPaise: 500000,
    }).valid,
    true
  );

  const overInrMax = validateWithdrawalBounds({
    amountPaise: 500100,
    availableBalancePaise: 1000000,
    minWithdrawalPaise: 10000,
    maxWithdrawalPaise: 500000,
  });
  assert.equal(overInrMax.valid, false);
  assert.equal(overInrMax.reason, 'Maximum withdrawal limit is ₹5,000.00 per request.');

  const exactInrMax = validateWithdrawalBounds({
    amountPaise: 500000,
    availableBalancePaise: 1000000,
    minWithdrawalPaise: 10000,
    maxWithdrawalPaise: 500000,
  });
  assert.equal(exactInrMax.valid, true);

  const now = new Date('2026-11-29T10:00:00.000Z');
  const summed = sumDailyNonRejectedWithdrawals(
    [
      { createdAt: '2026-11-29T01:00:00.000Z', amountPaise: 50000, status: 'pending' },
      { createdAt: '2026-11-29T02:00:00.000Z', amountPaise: 100000, status: 'paid' },
      { createdAt: '2026-11-29T03:00:00.000Z', amountPaise: 200000, status: 'rejected' },
      { createdAt: '2026-11-28T23:59:59.000Z', amountPaise: 300000, status: 'paid' },
    ],
    now
  );
  assert.equal(summed, 150000);

  const overDaily = validateWithdrawalBounds({
    amountPaise: 400000,
    availableBalancePaise: 1000000,
    minWithdrawalPaise: 10000,
    maxWithdrawalPaise: 500000,
    dailyWithdrawalLimitPaise: 500000,
    todayWithdrawnPaise: summed,
  });
  assert.equal(overDaily.valid, false);
  assert.match(overDaily.reason || '', /Daily withdrawal limit is ₹5,000\.00 per day/);
  assert.match(overDaily.reason || '', /Remaining limit today: ₹3,500\.00/);
});
