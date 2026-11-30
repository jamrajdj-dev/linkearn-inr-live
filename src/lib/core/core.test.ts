import test from 'node:test';
import assert from 'node:assert/strict';
import { validateDestinationUrl } from './urlValidator';
import { generateShortCode, validateCustomAlias } from './shortCode';
import {
  calculateRewardSplit,
  formatINR,
  reconcileLedgerBalance,
  validateUpiId,
  validateWithdrawalRequest,
} from './economics';
import { buildCsv, escapeCsvCell, sortByCreatedAtDesc, validateSupportAttachment } from './sanitize';

test('URL validator allows valid HTTPS URLs and blocks SSRF/XSS/phishing', () => {
  const ok = validateDestinationUrl('https://docs.example.com/guide?ref=1');
  assert.equal(ok.valid, true);
  assert.equal(ok.hostname, 'docs.example.com');

  assert.equal(validateDestinationUrl('javascript:alert(1)').valid, false);
  assert.equal(validateDestinationUrl('http://127.0.0.1:3000/admin').valid, false);
  assert.equal(validateDestinationUrl('http://169.254.169.254/latest/meta-data').valid, false);
  assert.equal(validateDestinationUrl('http://192.168.1.10/router').valid, false);
  assert.equal(validateDestinationUrl('https://sub.custom-blocked.in/login', ['custom-blocked.in']).valid, false);
});

test('Short code generator and alias validator block reserved slugs', () => {
  const code = generateShortCode(7);
  assert.equal(code.length, 7);
  assert.match(code, /^[a-zA-Z0-9]+$/);

  assert.equal(validateCustomAlias('admin').valid, false);
  assert.equal(validateCustomAlias('a').valid, false);
  assert.equal(validateCustomAlias('my-promo_2026').valid, true);
});

test('INR reward split enforces integer conservation and anti-self-referral', () => {
  const split = calculateRewardSplit({
    grossPaise: 1000,
    publisherSharePct: 70,
    referralCommissionPct: 10,
    hasQualifiedReferrer: true,
    referrerUid: 'user-ref-1',
    publisherUid: 'user-pub-1',
  });
  assert.equal(split.publisherPaise, 700);
  assert.equal(split.referralPaise, 70);
  assert.equal(split.platformPaise, 230);
  assert.equal(split.publisherPaise + split.referralPaise + split.platformPaise, 1000);
  assert.equal(split.selfReferralBlocked, false);

  const selfRef = calculateRewardSplit({
    grossPaise: 1000,
    publisherSharePct: 70,
    referralCommissionPct: 10,
    hasQualifiedReferrer: true,
    referrerUid: 'same-user',
    publisherUid: 'same-user',
  });
  assert.equal(selfRef.referralPaise, 0);
  assert.equal(selfRef.selfReferralBlocked, true);
  assert.equal(selfRef.publisherPaise + selfRef.platformPaise, 1000);
});

test('UPI validation, withdrawal guardrails, and ledger reconciliation work accurately', () => {
  assert.equal(validateUpiId('creator@okicici').valid, true);
  assert.equal(validateUpiId('bad-upi').valid, false);

  const validWd = validateWithdrawalRequest({
    amountPaise: 25000,
    availableBalancePaise: 50000,
    minWithdrawalPaise: 10000,
    upiId: 'creator@ybl',
  });
  assert.equal(validWd.valid, true);

  const overBalance = validateWithdrawalRequest({
    amountPaise: 60000,
    availableBalancePaise: 50000,
    minWithdrawalPaise: 10000,
    upiId: 'creator@ybl',
  });
  assert.equal(overBalance.valid, false);

  const ledger = reconcileLedgerBalance([
    { direction: 'credit', amountPaise: 15000 },
    { direction: 'credit', amountPaise: 5000 },
    { direction: 'debit', amountPaise: 10000 },
  ]);
  assert.equal(ledger.netBalancePaise, 10000);
  assert.match(formatINR(10000), /100\.00/);
});

test('CSV export prevents formula injection and attachment validator blocks unsafe files', () => {
  assert.equal(escapeCsvCell('=CMD()'), "'=CMD()");
  const csv = buildCsv(['User', 'Amount'], [['=HYPERLINK("x")', '100.00']]);
  assert.ok(csv.includes("'=HYPERLINK"));

  assert.equal(
    validateSupportAttachment({ name: 'receipt.pdf', size: 1024, type: 'application/pdf' }).valid,
    true
  );
  assert.equal(
    validateSupportAttachment({ name: '../../payload.exe', size: 1024, type: 'application/octet-stream' }).valid,
    false
  );
  assert.equal(
    validateSupportAttachment({ name: 'xss.svg', size: 512, type: 'image/svg+xml' }).valid,
    false
  );
});

test('sortByCreatedAtDesc sorts mixed Firestore-style timestamps descending', () => {
  const sorted = sortByCreatedAtDesc([
    { id: 'old', createdAt: { toMillis: () => 1000 } },
    { id: 'mid', createdAt: { seconds: 5 } },
    { id: 'new', createdAt: 9000 },
    { id: 'missing' },
  ]);
  assert.deepEqual(
    sorted.map((x) => x.id),
    ['new', 'mid', 'old', 'missing']
  );
});
