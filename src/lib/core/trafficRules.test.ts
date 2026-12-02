import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeEffectiveClickPaise,
  countTodayValidIpClicks,
  detectProxyTraffic,
  isIpDailyCapExceeded,
  isIpShortCodeCooldownActive,
  isMaintenanceBlockedForActor,
} from './trafficRules';
import { extractCaptchaToken, verifyCaptchaToken } from './captchaVerifier';

test('computeEffectiveClickPaise resolves country CPM, GLOBAL fallback, and website fallback', () => {
  const adSettings = {
    globalCpmPaise: 32000,
    countryRatesPaise: {
      US: 75000,
      IN: 25000,
      GLOBAL: 20000,
    },
  };

  assert.equal(
    computeEffectiveClickPaise({ country: 'us', websiteClickRatePaise: 20, adSettings }),
    75
  );
  assert.equal(
    computeEffectiveClickPaise({ country: 'IN', websiteClickRatePaise: 20, adSettings }),
    25
  );
  // Unknown country falls back to countryRatesPaise.GLOBAL
  assert.equal(
    computeEffectiveClickPaise({ country: 'FR', websiteClickRatePaise: 20, adSettings }),
    20
  );
  // No countryRatesPaise falls back to globalCpmPaise
  assert.equal(
    computeEffectiveClickPaise({
      country: 'FR',
      websiteClickRatePaise: 20,
      adSettings: { globalCpmPaise: 45000, countryRatesPaise: {} },
    }),
    45
  );
  // No positive CPM falls back to website clickRatePaise or 20p default
  assert.equal(
    computeEffectiveClickPaise({
      country: 'FR',
      websiteClickRatePaise: 38,
      adSettings: { globalCpmPaise: 0, countryRatesPaise: {} },
    }),
    38
  );
  assert.equal(
    computeEffectiveClickPaise({
      country: 'IN',
      adSettings: { globalCpmPaise: 0, countryRatesPaise: {} },
    }),
    20
  );
});

test('isIpShortCodeCooldownActive blocks rapid duplicate rewards within cooldown and expires cleanly', () => {
  const now = Date.parse('2026-12-01T10:30:00Z');
  const events = [
    { ipHash: 'h1', shortCode: 'abc123', status: 'valid', createdAt: '2026-12-01T10:20:00Z' },
    { ipHash: 'h1', shortCode: 'other1', status: 'valid', createdAt: '2026-12-01T10:29:00Z' },
    { ipHash: 'h2', shortCode: 'abc123', status: 'duplicate', createdAt: '2026-12-01T10:29:30Z' },
  ];

  // 10 minutes elapsed < 15 min cooldown -> active
  assert.equal(
    isIpShortCodeCooldownActive({
      events,
      ipHash: 'h1',
      shortCode: 'abc123',
      cooldownMinutes: 15,
      nowMs: now,
    }),
    true
  );

  // Different shortCode -> not blocked
  assert.equal(
    isIpShortCodeCooldownActive({
      events,
      ipHash: 'h1',
      shortCode: 'fresh9',
      cooldownMinutes: 15,
      nowMs: now,
    }),
    false
  );

  // Non-valid status event does not lock out cooldown
  assert.equal(
    isIpShortCodeCooldownActive({
      events,
      ipHash: 'h2',
      shortCode: 'abc123',
      cooldownMinutes: 15,
      nowMs: now,
    }),
    false
  );

  // After 16 minutes -> cooldown expires
  assert.equal(
    isIpShortCodeCooldownActive({
      events,
      ipHash: 'h1',
      shortCode: 'abc123',
      cooldownMinutes: 15,
      nowMs: Date.parse('2026-12-01T10:36:00Z'),
    }),
    false
  );
});

test('countTodayValidIpClicks and isIpDailyCapExceeded count only today valid clicks', () => {
  const today = '2026-11-28';
  const clicks = [
    { ipHash: 'ip_a', status: 'valid', createdAt: '2026-11-28T01:00:00Z' },
    { ipHash: 'ip_a', status: 'valid', createdAt: '2026-11-28T02:00:00Z' },
    { ipHash: 'ip_a', status: 'duplicate', createdAt: '2026-11-28T03:00:00Z' },
    { ipHash: 'ip_a', status: 'valid', createdAt: '2026-11-27T23:59:59Z' },
    { ipHash: 'ip_b', status: 'valid', createdAt: '2026-11-28T04:00:00Z' },
  ];

  assert.equal(countTodayValidIpClicks(clicks, 'ip_a', today), 2);
  assert.equal(
    isIpDailyCapExceeded({ clicks, ipHash: 'ip_a', todayUtcPrefix: today, maxDailyClicksPerIp: 3 }),
    false
  );
  assert.equal(
    isIpDailyCapExceeded({ clicks, ipHash: 'ip_a', todayUtcPrefix: today, maxDailyClicksPerIp: 2 }),
    true
  );
});

test('detectProxyTraffic allows standard Cloud Run LB headers and flags explicit proxy/multi-hop chains', () => {
  assert.deepEqual(
    detectProxyTraffic({
      via: '1.1 google',
      'x-forwarded-for': '203.0.113.5, 34.117.1.2',
    }),
    { isProxy: false }
  );

  const vpnRes = detectProxyTraffic({ 'x-vpn': '1' });
  assert.equal(vpnRes.isProxy, true);

  const forwardRes = detectProxyTraffic({ forwarded: 'for=192.0.2.43' });
  assert.equal(forwardRes.isProxy, true);

  const squidRes = detectProxyTraffic({ via: '1.1 squid-proxy' });
  assert.equal(squidRes.isProxy, true);

  const multiHopRes = detectProxyTraffic({
    'x-forwarded-for': '198.51.100.1, 203.0.113.2, 192.0.2.3',
  });
  assert.equal(multiHopRes.isProxy, true);

  // Render + Cloudflare production reverse proxy headers must not falsely block real visitors
  assert.deepEqual(
    detectProxyTraffic({
      'cf-ray': '890123456789abcd-BOM',
      'cf-connecting-ip': '203.0.113.88',
      'x-render-origin-server': 'render',
      via: '1.1 vegur, 1.1 cloudflare',
      forwarded: 'for=203.0.113.88;proto=https',
      'x-forwarded-for': '203.0.113.88, 172.70.114.2, 10.20.30.40',
    }),
    { isProxy: false }
  );

  // Explicit VPN/Tor headers remain blocked even behind Cloudflare
  const cfWithVpn = detectProxyTraffic({
    'cf-ray': '890123456789abcd-BOM',
    'x-vpn': '1',
  });
  assert.equal(cfWithVpn.isProxy, true);
});

test('isMaintenanceBlockedForActor blocks regular/anon users and lets admins bypass', () => {
  assert.equal(isMaintenanceBlockedForActor({ maintenanceMode: false, isAdmin: false }), false);
  assert.equal(isMaintenanceBlockedForActor({ maintenanceMode: true, isAdmin: false }), true);
  assert.equal(isMaintenanceBlockedForActor({ maintenanceMode: true, isAdmin: true }), false);
});

test('extractCaptchaToken and verifyCaptchaToken validate Turnstile and reCAPTCHA v3 tokens', async () => {
  assert.equal(
    extractCaptchaToken({ captchaToken: 'tok_abc' }, {}),
    'tok_abc'
  );
  assert.equal(
    extractCaptchaToken(undefined, { 'x-captcha-token': 'hdr_xyz' }),
    'hdr_xyz'
  );

  const missingTokenRes = await verifyCaptchaToken({
    providerId: 'turnstile',
    secretKey: 'sec_123',
    token: '   ',
  });
  assert.equal(missingTokenRes.ok, false);

  const passTurnstile = await verifyCaptchaToken({
    providerId: 'turnstile',
    secretKey: 'sec_123',
    token: 'tok_good',
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ success: true }),
    }),
  });
  assert.equal(passTurnstile.ok, true);

  const lowRecaptcha = await verifyCaptchaToken({
    providerId: 'recaptcha',
    secretKey: 'sec_123',
    token: 'tok_bot',
    minRecaptchaScore: 0.5,
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ success: true, score: 0.2 }),
    }),
  });
  assert.equal(lowRecaptcha.ok, false);
  assert.equal(lowRecaptcha.score, 0.2);

  const passRecaptcha = await verifyCaptchaToken({
    providerId: 'recaptcha',
    secretKey: 'sec_123',
    token: 'tok_human',
    minRecaptchaScore: 0.5,
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ success: true, score: 0.9 }),
    }),
  });
  assert.equal(passRecaptcha.ok, true);
  assert.equal(passRecaptcha.score, 0.9);
});
