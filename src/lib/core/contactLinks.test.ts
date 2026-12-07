import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMailtoHref,
  buildTelHref,
  buildWhatsAppHref,
  formatPhoneE164,
  formatSignupDate,
  normalizePhoneDigits,
} from './contactLinks.ts';

test('normalizePhoneDigits & formatPhoneE164 normalize Indian 10-digit, 0-prefixed, and E.164 numbers', () => {
  assert.equal(normalizePhoneDigits('9876543210'), '919876543210');
  assert.equal(normalizePhoneDigits('09876543210'), '919876543210');
  assert.equal(normalizePhoneDigits('+91 98765-43210'), '919876543210');
  assert.equal(normalizePhoneDigits('+1 (415) 555-0199'), '14155550199');
  assert.equal(normalizePhoneDigits(''), '');
  assert.equal(normalizePhoneDigits('not-a-phone'), '');
  assert.equal(formatPhoneE164('9876543210'), '+919876543210');
});

test('buildMailtoHref, buildTelHref, and buildWhatsAppHref build safe direct contact URLs', () => {
  assert.equal(buildMailtoHref('user@gmail.com'), 'mailto:user@gmail.com');
  assert.equal(
    buildMailtoHref('user@gmail.com', 'LinkEarn Account Support'),
    'mailto:user@gmail.com?subject=LinkEarn%20Account%20Support'
  );
  assert.equal(buildMailtoHref('invalid-email'), '');

  assert.equal(buildTelHref('+91 9876543210'), 'tel:+919876543210');
  assert.equal(buildTelHref(''), '');

  assert.equal(buildWhatsAppHref('9876543210'), 'https://wa.me/919876543210');
  assert.equal(
    buildWhatsAppHref('+919876543210', 'Hi from LinkEarn'),
    'https://wa.me/919876543210?text=Hi%20from%20LinkEarn'
  );
  assert.equal(buildWhatsAppHref(''), '');
});

test('formatSignupDate formats valid ISO dates and falls back gracefully', () => {
  const formatted = formatSignupDate('2026-12-07T08:00:00.000Z');
  assert.ok(formatted.includes('2026'));
  assert.equal(formatSignupDate(''), '—');
  assert.equal(formatSignupDate('invalid-date'), '—');
});
