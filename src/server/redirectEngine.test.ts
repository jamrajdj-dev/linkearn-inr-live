import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { RedirectEngine } from './redirectEngine';

test('RedirectEngine enforces 10-second countdown, rejects premature completion, and prevents replay', () => {
  const engine = new RedirectEngine();
  const t0 = 1_700_000_000_000;

  const session = engine.issueSession({
    shortCode: 'promo26',
    ownerId: 'pub-1',
    destinationUrl: 'https://example.com/article',
    ip: '203.0.113.10',
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0',
    requiredWaitSeconds: 10,
    nowMs: t0,
  });

  assert.equal(session.isEligible, true);

  // Premature at +4s -> rejected
  const early = engine.completeSession({ sessionToken: session.sessionToken, nowMs: t0 + 4000 });
  assert.equal(early.ok, false);
  assert.equal(early.statusCode, 425);

  // Complete at +10.5s -> succeeds, non_monetized since no ad callback occurred
  const ok = engine.completeSession({ sessionToken: session.sessionToken, nowMs: t0 + 10_500 });
  assert.equal(ok.ok, true);
  assert.equal(ok.rewardStatus, 'non_monetized');
  assert.equal(ok.destinationUrl, 'https://example.com/article');

  // Replay -> rejected
  const replay = engine.completeSession({ sessionToken: session.sessionToken, nowMs: t0 + 11_000 });
  assert.equal(replay.ok, false);
  assert.equal(replay.statusCode, 409);
});

test('RedirectEngine blocks bots and duplicate sessions from earning rewards', () => {
  const engine = new RedirectEngine();
  const t0 = 1_700_000_000_000;

  const bot = engine.issueSession({
    shortCode: 'promo26',
    ownerId: 'pub-1',
    destinationUrl: 'https://example.com',
    ip: '203.0.113.50',
    userAgent: 'curl/8.4.0',
    nowMs: t0,
  });
  assert.equal(bot.isEligible, false);
  assert.equal(bot.fraudStatus, 'bot_blocked');

  const human1 = engine.issueSession({
    shortCode: 'promo26',
    ownerId: 'pub-1',
    destinationUrl: 'https://example.com',
    ip: '203.0.113.51',
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X) Safari/605.1',
    nowMs: t0,
  });
  assert.equal(human1.isEligible, true);

  const dup = engine.issueSession({
    shortCode: 'promo26',
    ownerId: 'pub-1',
    destinationUrl: 'https://example.com',
    ip: '203.0.113.51',
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X) Safari/605.1',
    nowMs: t0 + 60_000,
  });
  assert.equal(dup.isEligible, false);
  assert.equal(dup.fraudStatus, 'duplicate');
});

test('Ad partner callback verifies HMAC signature and rejects non-incentivized AdSense', () => {
  const engine = new RedirectEngine();
  const secret = 'test-webhook-secret-123456';
  const t0 = 1_700_000_000_000;

  const session = engine.issueSession({
    shortCode: 'guide01',
    ownerId: 'pub-1',
    destinationUrl: 'https://example.com/guide',
    ip: '203.0.113.77',
    userAgent: 'Mozilla/5.0 Chrome/125.0',
    nowMs: t0,
  });

  const body = JSON.stringify({ sessionId: session.sessionId, grossPaise: 500 });
  const sig = crypto.createHmac('sha256', secret).update(body).digest('hex');

  // Non-incentivized AdSense must be rejected even with valid signature
  const adsense = engine.processPartnerCallback({
    partnerId: 'google-adsense',
    modelType: 'non_incentivized_adsense',
    supportsIncentivized: false,
    sessionId: session.sessionId,
    shortCode: 'guide01',
    ownerId: 'pub-1',
    grossPaise: 500,
    publisherSharePct: 70,
    referralCommissionPct: 10,
    hasQualifiedReferrer: false,
    rawBody: body,
    signatureHeader: sig,
    configuredSecret: secret,
  });
  assert.equal(adsense.ok, false);
  assert.equal(adsense.statusCode, 403);

  // Bad signature rejected
  const badSig = engine.processPartnerCallback({
    partnerId: 'partner-x',
    modelType: 'approved_incentivized_partner',
    supportsIncentivized: true,
    sessionId: session.sessionId,
    shortCode: 'guide01',
    ownerId: 'pub-1',
    grossPaise: 500,
    publisherSharePct: 70,
    referralCommissionPct: 10,
    hasQualifiedReferrer: false,
    rawBody: body,
    signatureHeader: '0000',
    configuredSecret: secret,
  });
  assert.equal(badSig.ok, false);
  assert.equal(badSig.statusCode, 401);

  // Valid approved partner callback succeeds
  const valid = engine.processPartnerCallback({
    partnerId: 'partner-x',
    modelType: 'approved_incentivized_partner',
    supportsIncentivized: true,
    sessionId: session.sessionId,
    shortCode: 'guide01',
    ownerId: 'pub-1',
    grossPaise: 500,
    publisherSharePct: 70,
    referralCommissionPct: 10,
    hasQualifiedReferrer: true,
    referrerUid: 'ref-1',
    rawBody: body,
    signatureHeader: sig,
    configuredSecret: secret,
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.attestation?.split.publisherPaise, 350);
  assert.equal(valid.attestation?.split.referralPaise, 35);
  assert.equal(valid.attestation?.split.platformPaise, 115);

  const completed = engine.completeSession({
    sessionToken: session.sessionToken,
    nowMs: t0 + 10_200,
  });
  assert.equal(completed.ok, true);
  assert.equal(completed.rewardStatus, 'verified_partner_reward');
  assert.equal(completed.attestation?.split.publisherPaise, 350);
});

test('RedirectEngine enforces full 8-step progression, prevents skipping steps, and blocks replay', () => {
  const engine = new RedirectEngine();
  let t = 1_700_000_500_000;

  const init = engine.issueSession({
    shortCode: 'eightstep',
    ownerId: 'pub-8',
    destinationUrl: 'https://example.org/final-target',
    ip: '198.51.100.42',
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0',
    totalSteps: 8,
    stepWaitSeconds: 5,
    nowMs: t,
  });

  assert.equal(init.currentStep, 1);
  assert.equal(init.totalSteps, 8);
  assert.equal(init.waitSeconds, 5);
  assert.equal(init.isEligible, true);

  // Attempting to complete on Step 1 must fail with 403
  const skipAttempt = engine.completeSession({
    sessionToken: init.sessionToken,
    nowMs: t + 10_000,
  });
  assert.equal(skipAttempt.ok, false);
  assert.equal(skipAttempt.statusCode, 403);

  // Advancing Step 1 before 5 seconds elapse must fail with 425
  const earlyStep = engine.advanceStep({
    sessionToken: init.sessionToken,
    nowMs: t + 2_000,
  });
  assert.equal(earlyStep.ok, false);
  assert.equal(earlyStep.statusCode, 425);

  // Advance sequentially through steps 1 -> 2 -> 3 -> 4 -> 5 -> 6 -> 7 -> 8
  let currentToken = init.sessionToken;
  for (let step = 1; step < 8; step++) {
    t += 5_100;
    const prevToken = currentToken;
    const adv = engine.advanceStep({
      sessionToken: currentToken,
      nowMs: t,
    });
    assert.equal(adv.ok, true, `Step ${step} -> ${step + 1} should succeed`);
    assert.equal(adv.currentStep, step + 1);
    assert.equal(adv.totalSteps, 8);
    assert.ok(adv.sessionToken);

    // Replaying consumed token must return 409
    const replayStep = engine.advanceStep({
      sessionToken: prevToken,
      nowMs: t + 1_000,
    });
    assert.equal(replayStep.ok, false);
    assert.equal(replayStep.statusCode, 409);

    currentToken = adv.sessionToken!;
  }

  // Completing Step 8 before step timer elapses must fail with 425
  const earlyComplete = engine.completeSession({
    sessionToken: currentToken,
    nowMs: t + 1_500,
  });
  assert.equal(earlyComplete.ok, false);
  assert.equal(earlyComplete.statusCode, 425);

  // Completing Step 8 after wait unlocks destination URL
  t += 5_200;
  const done = engine.completeSession({
    sessionToken: currentToken,
    nowMs: t,
  });
  assert.equal(done.ok, true);
  assert.equal(done.statusCode, 200);
  assert.equal(done.completedSteps, 8);
  assert.equal(done.destinationUrl, 'https://example.org/final-target');
});

test('RedirectEngine multi-route 8-step flow skips disabled steps, blocks jumps, and preserves remaining timer on refresh', () => {
  const engine = new RedirectEngine();
  const baseSteps = Array.from({ length: 8 }, (_, idx) => ({
    stepNumber: idx + 1,
    enabled: idx + 1 !== 2 && idx + 1 !== 5, // Disable Steps 2 and 5
    title: `Step ${idx + 1}`,
    description: `Desc ${idx + 1}`,
    countdownSeconds: idx === 0 ? 10 : 5,
    continueButtonText: 'Continue',
    backgroundPreset: 'aurora_violet',
    accentColor: '#7c3aed',
    layoutVariant: 'aurora_split' as const,
    progressStyle: 'bar' as const,
  }));

  let t = 1_700_100_000_000;
  const started = engine.startFlow({
    shortCode: 'pdf99',
    targetType: 'file',
    ownerId: 'user_a',
    destinationUrl: '/download/pdf99',
    fileId: 'fil_123',
    title: 'report.pdf',
    stepConfigs: baseSteps,
    ip: '198.51.100.12',
    userAgent: 'Mozilla/5.0 Chrome/126.0',
    nowMs: t,
  });

  const session = started.session;
  assert.equal(session.currentStep, 1);

  // Direct jump to step 8 or disabled step 2 must be blocked with 403
  const jump8 = engine.getFlowStepState({
    session,
    requestedStep: 8,
    stepConfigs: baseSteps,
    nowMs: t + 2_000,
  });
  assert.equal(jump8.ok, false);
  assert.equal(jump8.statusCode, 403);
  assert.equal(jump8.expectedStep, 1);

  const jumpFinal = engine.verifyFinalAccess({ session, shortCode: 'pdf99', nowMs: t + 2_000 });
  assert.equal(jumpFinal.ok, false);
  assert.equal(jumpFinal.statusCode, 403);

  // Page refresh at +4s must preserve remaining 6s rather than resetting to 10s
  const refresh = engine.getFlowStepState({
    session,
    requestedStep: 1,
    stepConfigs: baseSteps,
    nowMs: t + 4_000,
  });
  assert.equal(refresh.ok, true);
  assert.equal(refresh.remainingSeconds, 6);

  // Advancing before 10s returns 425
  const early = engine.advanceFlowStep({
    session,
    currentStep: 1,
    stepConfigs: baseSteps,
    nowMs: t + 8_000,
  });
  assert.equal(early.ok, false);
  assert.equal(early.statusCode, 425);

  // Advancing Step 1 after 10s skips disabled Step 2 and lands on Step 3
  t += 10_100;
  const adv1 = engine.advanceFlowStep({
    session,
    currentStep: 1,
    stepConfigs: baseSteps,
    nowMs: t,
  });
  assert.equal(adv1.ok, true);
  assert.equal(adv1.nextStep, 3);
  assert.equal(adv1.redirectTo, '/redirect/step/3');

  // Step 3 -> Step 4 -> skips Step 5 -> Step 6 -> Step 7 -> Step 8 -> Final
  const expectedSequence = [4, 6, 7, 8];
  for (const expectedNext of expectedSequence) {
    t += 5_100;
    const adv = engine.advanceFlowStep({
      session,
      currentStep: session.currentStep,
      stepConfigs: baseSteps,
      nowMs: t,
    });
    assert.equal(adv.ok, true);
    assert.equal(adv.nextStep, expectedNext);
  }

  // Final Step 8 completion
  t += 5_100;
  const finish = engine.advanceFlowStep({
    session,
    currentStep: 8,
    stepConfigs: baseSteps,
    nowMs: t,
  });
  assert.equal(finish.ok, true);
  assert.equal(finish.completed, true);
  assert.equal(finish.redirectTo, '/download/pdf99');

  const finalGate = engine.verifyFinalAccess({ session, shortCode: 'pdf99', nowMs: t + 500 });
  assert.equal(finalGate.ok, true);
});

test('RedirectEngine marks cooldownExceeded and enforces custom cooldownMinutes on issueSession and startFlow', () => {
  const engine = new RedirectEngine();
  const baseSteps = Array.from({ length: 8 }, (_, idx) => ({
    stepNumber: idx + 1,
    enabled: true,
    title: `Step ${idx + 1}`,
    description: `Desc ${idx + 1}`,
    countdownSeconds: 5,
    continueButtonText: 'Continue',
    backgroundPreset: 'aurora_violet',
    accentColor: '#7c3aed',
    layoutVariant: 'aurora_split' as const,
    progressStyle: 'bar' as const,
  }));

  const t0 = 1_700_200_000_000;
  const externalCooldownSession = engine.issueSession({
    shortCode: 'cool1',
    ownerId: 'pub-1',
    destinationUrl: 'https://example.org',
    ip: '198.51.100.88',
    userAgent: 'Mozilla/5.0 Chrome/126.0',
    cooldownExceeded: true,
    cooldownMinutes: 20,
    nowMs: t0,
  });
  assert.equal(externalCooldownSession.isEligible, false);
  assert.equal(externalCooldownSession.fraudStatus, 'duplicate');

  const firstFlow = engine.startFlow({
    shortCode: 'cool2',
    targetType: 'file',
    ownerId: 'pub-1',
    destinationUrl: '/download/cool2',
    title: 'Cooldown Test File.pdf',
    stepConfigs: baseSteps,
    ip: '198.51.100.89',
    userAgent: 'Mozilla/5.0 Chrome/126.0',
    cooldownMinutes: 10,
    nowMs: t0,
  });
  assert.equal(firstFlow.session.isEligible, true);

  // Within 10 minutes from same IP -> flagged duplicate
  const repeatFlow = engine.startFlow({
    shortCode: 'cool2',
    targetType: 'file',
    ownerId: 'pub-1',
    destinationUrl: '/download/cool2',
    title: 'Cooldown Test File.pdf',
    stepConfigs: baseSteps,
    ip: '198.51.100.89',
    userAgent: 'Mozilla/5.0 Chrome/126.0',
    cooldownMinutes: 10,
    nowMs: t0 + 9 * 60_000,
  });
  assert.equal(repeatFlow.session.isEligible, false);
  assert.equal(repeatFlow.session.fraudStatus, 'duplicate');

  // Persisted external cooldown also marks startFlow ineligible
  const persistedFlow = engine.startFlow({
    shortCode: 'cool3',
    targetType: 'url',
    ownerId: 'pub-1',
    destinationUrl: 'https://example.org/3',
    title: 'Cooldown URL',
    stepConfigs: baseSteps,
    ip: '198.51.100.90',
    userAgent: 'Mozilla/5.0 Chrome/126.0',
    cooldownExceeded: true,
    nowMs: t0,
  });
  assert.equal(persistedFlow.session.isEligible, false);
  assert.equal(persistedFlow.session.fraudStatus, 'duplicate');
});


