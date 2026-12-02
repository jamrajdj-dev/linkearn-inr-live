import crypto from 'node:crypto';
import { calculateRewardSplit, type RewardSplitResult } from '../lib/core/economics.ts';
import {
  getEnabledSteps,
  getNextEnabledStepNumber,
  normalizeStepConfigs,
} from '../lib/core/redirectConfig.ts';
import type { RedirectStepConfig } from '../types/linkearn.ts';
import type { StoredRedirectFlowSession } from './vaultStore.ts';
import { signPayload, verifySignedToken, verifyWebhookHmac } from './cryptoUtils.ts';

export interface RedirectStepMetadata {
  step: number;
  title: string;
  description: string;
}

export const REDIRECT_STEP_CATALOG: RedirectStepMetadata[] = [
  {
    step: 1,
    title: 'Safety & Malware URL Screening',
    description: 'Scanning destination protocol, SSRF protection, and blocked domain policies.',
  },
  {
    step: 2,
    title: 'Anti-Bot & Rate Limit Verification',
    description: 'Validating genuine human browser session and IP rate-limit clearance.',
  },
  {
    step: 3,
    title: 'Destination Host Integrity Check',
    description: 'Inspecting destination domain reputation and phishing signature database.',
  },
  {
    step: 4,
    title: 'Publisher Ad Compliance Gate',
    description: 'Rendering non-incentivized compliant placements and partner status.',
  },
  {
    step: 5,
    title: 'Cryptographic Session Token Check',
    description: 'Verifying HMAC-SHA256 step signature and anti-replay nonce binding.',
  },
  {
    step: 6,
    title: 'Traffic Quality & Cooldown Audit',
    description: 'Evaluating duplicate-click cooldowns and publisher traffic eligibility.',
  },
  {
    step: 7,
    title: 'Final Human Security Clearance',
    description: 'Preparing encrypted destination handover token before final unlock.',
  },
  {
    step: 8,
    title: 'Final Destination Unlock',
    description: 'Complete this final verification step to unlock your destination link.',
  },
];

export function getRedirectStepInfo(step: number, totalSteps: number): RedirectStepMetadata {
  if (totalSteps <= 1) {
    return {
      step: 1,
      title: 'Safe Destination Verification',
      description: 'Verifying destination link safety and anti-bot session.',
    };
  }
  if (step >= totalSteps) {
    return {
      step,
      title: REDIRECT_STEP_CATALOG[7].title,
      description: REDIRECT_STEP_CATALOG[7].description,
    };
  }
  const found = REDIRECT_STEP_CATALOG[Math.max(0, Math.min(7, step - 1))];
  return {
    step,
    title: found.title,
    description: found.description,
  };
}

export interface RedirectSessionPayload {
  [key: string]: unknown;
  sessionId: string;
  shortCode: string;
  ownerId: string;
  destinationUrl: string;
  issuedAt: number;
  stepIssuedAt: number;
  expiresAt: number;
  requiredWaitSeconds: number;
  stepWaitSeconds: number;
  currentStep: number;
  totalSteps: number;
  isEligible: boolean;
  fraudReason: string | null;
  nonce: string;
}

export interface ServerClickLog {
  eventId: string;
  sessionId: string;
  shortCode: string;
  ownerId: string;
  status: 'valid' | 'invalid' | 'duplicate' | 'bot_blocked';
  reason: string;
  ipHash: string;
  device: string;
  createdAt: string;
  rewardVerified: boolean;
  rewardSplit?: RewardSplitResult;
}

export interface VerifiedRewardAttestation {
  eventId: string;
  sessionId: string;
  partnerId: string;
  shortCode: string;
  ownerId: string;
  split: RewardSplitResult;
  verifiedAt: string;
}

const BOT_UA_PATTERN =
  /(bot|crawler|spider|headless|puppeteer|playwright|selenium|curl|wget|python-requests|httpclient|scrapy|phantomjs)/i;

export class RedirectEngine {
  private usedNonces = new Set<string>();
  private recentSessionDedupe = new Map<string, number>();
  private rateLimitBuckets = new Map<string, number[]>();
  private partnerRewardedSessions = new Map<string, VerifiedRewardAttestation>();
  private clickLogs: ServerClickLog[] = [];

  private hashIp(ip: string): string {
    return crypto.createHash('sha256').update(ip || 'unknown').digest('hex').slice(0, 16);
  }

  private detectDevice(ua: string): string {
    if (/mobile|android|iphone/i.test(ua)) return 'Mobile';
    if (/ipad|tablet/i.test(ua)) return 'Tablet';
    return 'Desktop';
  }

  checkRateLimit(ip: string, nowMs = Date.now(), maxPerMinute = 30): boolean {
    const key = this.hashIp(ip);
    const windowStart = nowMs - 60_000;
    const timestamps = (this.rateLimitBuckets.get(key) || []).filter((t) => t > windowStart);
    if (timestamps.length >= maxPerMinute) {
      this.rateLimitBuckets.set(key, timestamps);
      return false;
    }
    timestamps.push(nowMs);
    this.rateLimitBuckets.set(key, timestamps);
    return true;
  }

  issueSession(params: {
    shortCode: string;
    ownerId: string;
    destinationUrl: string;
    ip: string;
    userAgent: string;
    requiredWaitSeconds?: number;
    totalSteps?: number;
    stepWaitSeconds?: number;
    blockProxyTraffic?: boolean;
    proxyDetected?: { isProxy: boolean; reason?: string };
    dailyCapExceeded?: boolean;
    cooldownExceeded?: boolean;
    cooldownMinutes?: number;
    nowMs?: number;
  }): {
    sessionId: string;
    sessionToken: string;
    waitSeconds: number;
    stepWaitSeconds: number;
    currentStep: number;
    totalSteps: number;
    stepTitle: string;
    stepDescription: string;
    isEligible: boolean;
    fraudStatus: 'valid' | 'duplicate' | 'bot_blocked';
    fraudReason: string | null;
  } {
    const nowMs = params.nowMs ?? Date.now();
    const totalSteps = Math.min(8, Math.max(1, Math.round(params.totalSteps ?? 1)));
    const singleWaitSeconds = Math.min(60, Math.max(5, Math.round(params.requiredWaitSeconds ?? 10)));
    const stepWaitSeconds =
      totalSteps > 1
        ? Math.min(30, Math.max(2, Math.round(params.stepWaitSeconds ?? 5)))
        : singleWaitSeconds;
    const cooldownMinutes = Math.max(1, Math.round(params.cooldownMinutes ?? 15));

    const ipHash = this.hashIp(params.ip);
    const dedupeKey = `${ipHash}:${params.shortCode}`;
    const lastSeen = this.recentSessionDedupe.get(dedupeKey) ?? 0;

    let fraudStatus: 'valid' | 'duplicate' | 'bot_blocked' = 'valid';
    let fraudReason: string | null = null;

    if (!params.userAgent || BOT_UA_PATTERN.test(params.userAgent)) {
      fraudStatus = 'bot_blocked';
      fraudReason = 'Automated or headless user-agent detected.';
    } else if (params.blockProxyTraffic && params.proxyDetected?.isProxy) {
      fraudStatus = 'bot_blocked';
      fraudReason = params.proxyDetected.reason || 'Proxy or anonymizer traffic blocked.';
    } else if (params.dailyCapExceeded) {
      fraudStatus = 'duplicate';
      fraudReason = 'Daily click limit per IP address reached.';
    } else if (params.cooldownExceeded || nowMs - lastSeen < cooldownMinutes * 60_000) {
      fraudStatus = 'duplicate';
      fraudReason = `Duplicate visitor session within ${cooldownMinutes}-minute cooldown.`;
    } else {
      this.recentSessionDedupe.set(dedupeKey, nowMs);
    }

    const sessionId = `ses_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
    const nonce = crypto.randomBytes(12).toString('hex');
    const isEligible = fraudStatus === 'valid';
    const currentStep = 1;
    const stepInfo = getRedirectStepInfo(currentStep, totalSteps);

    const payload: RedirectSessionPayload = {
      sessionId,
      shortCode: params.shortCode,
      ownerId: params.ownerId,
      destinationUrl: params.destinationUrl,
      issuedAt: nowMs,
      stepIssuedAt: nowMs,
      expiresAt: nowMs + 15 * 60_000,
      requiredWaitSeconds: stepWaitSeconds,
      stepWaitSeconds,
      currentStep,
      totalSteps,
      isEligible,
      fraudReason,
      nonce,
    };

    const sessionToken = signPayload(payload);

    this.clickLogs.unshift({
      eventId: `clk_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      sessionId,
      shortCode: params.shortCode,
      ownerId: params.ownerId,
      status: fraudStatus,
      reason: fraudReason ?? `Genuine ${totalSteps}-step session initialized`,
      ipHash,
      device: this.detectDevice(params.userAgent),
      createdAt: new Date(nowMs).toISOString(),
      rewardVerified: false,
    });
    if (this.clickLogs.length > 500) {
      this.clickLogs.length = 500;
    }

    return {
      sessionId,
      sessionToken,
      waitSeconds: stepWaitSeconds,
      stepWaitSeconds,
      currentStep,
      totalSteps,
      stepTitle: stepInfo.title,
      stepDescription: stepInfo.description,
      isEligible,
      fraudStatus,
      fraudReason,
    };
  }

  advanceStep(params: {
    sessionToken: string;
    nowMs?: number;
  }): {
    ok: boolean;
    statusCode: number;
    error?: string;
    sessionId?: string;
    sessionToken?: string;
    currentStep?: number;
    totalSteps?: number;
    waitSeconds?: number;
    stepWaitSeconds?: number;
    stepTitle?: string;
    stepDescription?: string;
  } {
    const nowMs = params.nowMs ?? Date.now();
    const payload = verifySignedToken<RedirectSessionPayload>(params.sessionToken);
    if (!payload) {
      return { ok: false, statusCode: 400, error: 'Invalid or tampered redirect session token.' };
    }

    if (nowMs > payload.expiresAt) {
      return { ok: false, statusCode: 410, error: 'Redirect session expired. Please reload the link.' };
    }

    if (this.usedNonces.has(payload.nonce)) {
      return { ok: false, statusCode: 409, error: 'Duplicate step submission: token already consumed.' };
    }

    const totalSteps = Math.max(1, Number(payload.totalSteps || 1));
    const currentStep = Math.max(1, Number(payload.currentStep || 1));
    if (currentStep >= totalSteps) {
      return {
        ok: false,
        statusCode: 400,
        error: `Already on final step (${currentStep} of ${totalSteps}). Complete verification to unlock destination.`,
      };
    }

    const stepIssuedAt = Number(payload.stepIssuedAt ?? payload.issuedAt ?? 0);
    const stepWaitSeconds = Math.max(1, Number(payload.stepWaitSeconds ?? payload.requiredWaitSeconds ?? 5));
    const elapsedMs = nowMs - stepIssuedAt;
    const requiredMs = stepWaitSeconds * 1000;
    if (elapsedMs < requiredMs) {
      const remainingSec = Math.ceil((requiredMs - elapsedMs) / 1000);
      return {
        ok: false,
        statusCode: 425,
        error: `Please wait ${remainingSec} more second(s) on Step ${currentStep} of ${totalSteps}.`,
      };
    }

    this.usedNonces.add(payload.nonce);
    const nextStep = currentStep + 1;
    const nextNonce = crypto.randomBytes(12).toString('hex');
    const stepInfo = getRedirectStepInfo(nextStep, totalSteps);

    const nextPayload: RedirectSessionPayload = {
      sessionId: payload.sessionId,
      shortCode: payload.shortCode,
      ownerId: payload.ownerId,
      destinationUrl: payload.destinationUrl,
      issuedAt: payload.issuedAt,
      stepIssuedAt: nowMs,
      expiresAt: Math.max(payload.expiresAt, nowMs + 15 * 60_000),
      requiredWaitSeconds: stepWaitSeconds,
      stepWaitSeconds,
      currentStep: nextStep,
      totalSteps,
      isEligible: payload.isEligible,
      fraudReason: payload.fraudReason,
      nonce: nextNonce,
    };

    const nextToken = signPayload(nextPayload);
    return {
      ok: true,
      statusCode: 200,
      sessionId: payload.sessionId,
      sessionToken: nextToken,
      currentStep: nextStep,
      totalSteps,
      waitSeconds: stepWaitSeconds,
      stepWaitSeconds,
      stepTitle: stepInfo.title,
      stepDescription: stepInfo.description,
    };
  }

  completeSession(params: {
    sessionToken: string;
    nowMs?: number;
  }): {
    ok: boolean;
    error?: string;
    statusCode: number;
    destinationUrl?: string;
    eventId?: string;
    sessionId?: string;
    completedSteps?: number;
    totalSteps?: number;
    rewardStatus?: 'verified_partner_reward' | 'non_monetized';
    attestation?: VerifiedRewardAttestation | null;
  } {
    const nowMs = params.nowMs ?? Date.now();
    const payload = verifySignedToken<RedirectSessionPayload>(params.sessionToken);
    if (!payload) {
      return { ok: false, statusCode: 400, error: 'Invalid or tampered redirect session token.' };
    }

    if (nowMs > payload.expiresAt) {
      return { ok: false, statusCode: 410, error: 'Redirect session expired. Please reload the link.' };
    }

    if (this.usedNonces.has(payload.nonce)) {
      return { ok: false, statusCode: 409, error: 'Duplicate submission: redirect session already completed.' };
    }

    const totalSteps = Math.max(1, Number(payload.totalSteps || 1));
    const currentStep = Math.max(1, Number(payload.currentStep || 1));
    if (currentStep < totalSteps) {
      return {
        ok: false,
        statusCode: 403,
        error: `All ${totalSteps} verification steps must be completed before unlocking destination (currently on step ${currentStep} of ${totalSteps}).`,
      };
    }

    const stepIssuedAt = Number(payload.stepIssuedAt ?? payload.issuedAt ?? 0);
    const stepWaitSeconds = Math.max(1, Number(payload.stepWaitSeconds ?? payload.requiredWaitSeconds ?? 10));
    const elapsedMs = nowMs - stepIssuedAt;
    const requiredMs = stepWaitSeconds * 1000;
    if (elapsedMs < requiredMs) {
      const remainingSec = Math.ceil((requiredMs - elapsedMs) / 1000);
      return {
        ok: false,
        statusCode: 425,
        error: `Please wait ${remainingSec} more second(s) before continuing.`,
      };
    }

    this.usedNonces.add(payload.nonce);
    const attestation = this.partnerRewardedSessions.get(payload.sessionId) ?? null;

    return {
      ok: true,
      statusCode: 200,
      destinationUrl: payload.destinationUrl,
      sessionId: payload.sessionId,
      completedSteps: totalSteps,
      totalSteps,
      eventId: attestation?.eventId ?? `red_${payload.sessionId.slice(4)}`,
      rewardStatus: attestation ? 'verified_partner_reward' : 'non_monetized',
      attestation,
    };
  }

  processPartnerCallback(params: {
    partnerId: string;
    modelType: 'non_incentivized_adsense' | 'approved_incentivized_partner' | 'direct_sponsor';
    supportsIncentivized: boolean;
    sessionId: string;
    shortCode: string;
    ownerId: string;
    grossPaise: number;
    publisherSharePct: number;
    referralCommissionPct: number;
    hasQualifiedReferrer: boolean;
    referrerUid?: string;
    rawBody: string;
    signatureHeader: string;
    configuredSecret?: string;
  }): { ok: boolean; statusCode: number; error?: string; attestation?: VerifiedRewardAttestation } {
    if (params.modelType === 'non_incentivized_adsense' || !params.supportsIncentivized) {
      return {
        ok: false,
        statusCode: 403,
        error: 'Ad policy violation: this partner does not permit incentivized traffic rewards.',
      };
    }

    if (!params.configuredSecret) {
      return {
        ok: false,
        statusCode: 503,
        error: 'Ad partner webhook secret is not configured on the server.',
      };
    }

    if (!verifyWebhookHmac(params.rawBody, params.signatureHeader, params.configuredSecret)) {
      return {
        ok: false,
        statusCode: 401,
        error: 'Invalid ad partner webhook HMAC signature.',
      };
    }

    if (this.partnerRewardedSessions.has(params.sessionId)) {
      return {
        ok: false,
        statusCode: 409,
        error: 'Duplicate partner callback: reward already attested for this session.',
      };
    }

    const sessionLog = this.clickLogs.find((c) => c.sessionId === params.sessionId);
    if (sessionLog && sessionLog.status !== 'valid') {
      return {
        ok: false,
        statusCode: 422,
        error: `Traffic ineligible for reward (${sessionLog.status}: ${sessionLog.reason}).`,
      };
    }

    const split = calculateRewardSplit({
      grossPaise: params.grossPaise,
      publisherSharePct: params.publisherSharePct,
      referralCommissionPct: params.referralCommissionPct,
      hasQualifiedReferrer: params.hasQualifiedReferrer,
      referrerUid: params.referrerUid,
      publisherUid: params.ownerId,
    });

    const attestation: VerifiedRewardAttestation = {
      eventId: `adv_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      sessionId: params.sessionId,
      partnerId: params.partnerId,
      shortCode: params.shortCode,
      ownerId: params.ownerId,
      split,
      verifiedAt: new Date().toISOString(),
    };

    this.partnerRewardedSessions.set(params.sessionId, attestation);

    if (sessionLog) {
      sessionLog.rewardVerified = true;
      sessionLog.rewardSplit = split;
    }

    return { ok: true, statusCode: 200, attestation };
  }

  getLogsForOwner(ownerId?: string): ServerClickLog[] {
    if (!ownerId) return [...this.clickLogs];
    return this.clickLogs.filter((l) => l.ownerId === ownerId);
  }

  // ==========================================
  // Multi-Page 8-Step Funnel State Machine
  // ==========================================
  startFlow(params: {
    shortCode: string;
    targetType: 'url' | 'file';
    ownerId: string;
    destinationUrl: string;
    fileId?: string;
    title: string;
    stepConfigs: RedirectStepConfig[];
    ip: string;
    userAgent: string;
    blockProxyTraffic?: boolean;
    proxyDetected?: { isProxy: boolean; reason?: string };
    dailyCapExceeded?: boolean;
    cooldownExceeded?: boolean;
    cooldownMinutes?: number;
    nowMs?: number;
  }): {
    session: StoredRedirectFlowSession;
    flowToken: string;
    enabledSteps: RedirectStepConfig[];
    redirectTo: string;
  } {
    const nowMs = params.nowMs ?? Date.now();
    const normalized = normalizeStepConfigs(params.stepConfigs);
    const enabledSteps = getEnabledSteps(normalized);
    const firstStep = enabledSteps[0];
    const cooldownMinutes = Math.max(1, Math.round(params.cooldownMinutes ?? 15));

    const ipHash = this.hashIp(params.ip);
    const dedupeKey = `flow:${ipHash}:${params.shortCode}`;
    const lastSeen = this.recentSessionDedupe.get(dedupeKey) ?? 0;

    let fraudStatus: 'valid' | 'duplicate' | 'bot_blocked' = 'valid';
    let fraudReason: string | null = null;

    if (!params.userAgent || BOT_UA_PATTERN.test(params.userAgent)) {
      fraudStatus = 'bot_blocked';
      fraudReason = 'Automated or headless user-agent detected.';
    } else if (params.blockProxyTraffic && params.proxyDetected?.isProxy) {
      fraudStatus = 'bot_blocked';
      fraudReason = params.proxyDetected.reason || 'Proxy or anonymizer traffic blocked.';
    } else if (params.dailyCapExceeded) {
      fraudStatus = 'duplicate';
      fraudReason = 'Daily click limit per IP address reached.';
    } else if (params.cooldownExceeded || nowMs - lastSeen < cooldownMinutes * 60_000) {
      fraudStatus = 'duplicate';
      fraudReason = `Duplicate visitor session within ${cooldownMinutes}-minute cooldown.`;
    } else {
      this.recentSessionDedupe.set(dedupeKey, nowMs);
    }

    const sessionId = `rfl_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
    const session: StoredRedirectFlowSession = {
      sessionId,
      shortCode: params.shortCode,
      targetType: params.targetType,
      ownerId: params.ownerId,
      destinationUrl: params.destinationUrl,
      fileId: params.fileId,
      title: params.title,
      currentStep: firstStep.stepNumber,
      stepStartedAt: nowMs,
      completedSteps: [],
      completed: false,
      expiresAt: nowMs + 60 * 60_000,
      fraudStatus,
      fraudReason,
      isEligible: fraudStatus === 'valid',
      rewardCredited: false,
      adImpressionsRecordedSteps: [],
      createdAt: new Date(nowMs).toISOString(),
    };

    const flowToken = signPayload({
      sessionId,
      shortCode: params.shortCode,
      exp: session.expiresAt,
    });

    return {
      session,
      flowToken,
      enabledSteps,
      redirectTo: `/redirect/step/${firstStep.stepNumber}`,
    };
  }

  getFlowStepState(params: {
    session: StoredRedirectFlowSession;
    requestedStep: number;
    stepConfigs: RedirectStepConfig[];
    nowMs?: number;
  }): {
    ok: boolean;
    statusCode: number;
    error?: string;
    completed?: boolean;
    expectedStep?: number;
    redirectTo?: string;
    stepConfig?: RedirectStepConfig;
    enabledSteps?: RedirectStepConfig[];
    remainingSeconds?: number;
    elapsedSeconds?: number;
    sessionMutated?: boolean;
  } {
    const nowMs = params.nowMs ?? Date.now();
    const { session, requestedStep } = params;
    if (nowMs > session.expiresAt) {
      return {
        ok: false,
        statusCode: 410,
        error: 'Your redirect session expired. Please reopen the short link.',
        redirectTo: `/go/${session.shortCode}`,
      };
    }

    if (session.completed) {
      return {
        ok: false,
        statusCode: 302,
        completed: true,
        error: 'All steps already verified.',
        redirectTo: `/download/${session.shortCode}`,
      };
    }

    const enabledSteps = getEnabledSteps(params.stepConfigs);
    let activeStepConfig = enabledSteps.find((s) => s.stepNumber === session.currentStep);
    let sessionMutated = false;

    if (!activeStepConfig) {
      const nextValid = enabledSteps.find((s) => s.stepNumber > session.currentStep);
      if (!nextValid) {
        session.completed = true;
        session.completedAt = nowMs;
        return {
          ok: false,
          statusCode: 302,
          completed: true,
          redirectTo: `/download/${session.shortCode}`,
          sessionMutated: true,
        };
      }
      session.currentStep = nextValid.stepNumber;
      session.stepStartedAt = nowMs;
      activeStepConfig = nextValid;
      sessionMutated = true;
    }

    if (requestedStep !== activeStepConfig.stepNumber) {
      return {
        ok: false,
        statusCode: 403,
        expectedStep: activeStepConfig.stepNumber,
        redirectTo: `/redirect/step/${activeStepConfig.stepNumber}`,
        error: `Direct step jump blocked. Please complete Step ${activeStepConfig.stepNumber} first.`,
        sessionMutated,
      };
    }

    const requiredMs = activeStepConfig.countdownSeconds * 1000;
    const elapsedMs = Math.max(0, nowMs - session.stepStartedAt);
    const remainingSeconds = Math.max(0, Math.ceil((requiredMs - elapsedMs) / 1000));

    return {
      ok: true,
      statusCode: 200,
      stepConfig: activeStepConfig,
      enabledSteps,
      remainingSeconds,
      elapsedSeconds: Math.floor(elapsedMs / 1000),
      sessionMutated,
    };
  }

  advanceFlowStep(params: {
    session: StoredRedirectFlowSession;
    currentStep: number;
    stepConfigs: RedirectStepConfig[];
    nowMs?: number;
  }): {
    ok: boolean;
    statusCode: number;
    error?: string;
    completed?: boolean;
    nextStep?: number | null;
    expectedStep?: number;
    remainingSeconds?: number;
    redirectTo?: string;
  } {
    const nowMs = params.nowMs ?? Date.now();
    const { session, currentStep } = params;

    if (nowMs > session.expiresAt) {
      return {
        ok: false,
        statusCode: 410,
        error: 'Redirect session expired. Please reopen the link.',
        redirectTo: `/go/${session.shortCode}`,
      };
    }

    if (session.completed) {
      return {
        ok: true,
        statusCode: 200,
        completed: true,
        nextStep: null,
        redirectTo: `/download/${session.shortCode}`,
      };
    }

    const enabledSteps = getEnabledSteps(params.stepConfigs);
    const activeStepConfig = enabledSteps.find((s) => s.stepNumber === session.currentStep) || enabledSteps[0];

    if (currentStep !== activeStepConfig.stepNumber) {
      return {
        ok: false,
        statusCode: 403,
        expectedStep: activeStepConfig.stepNumber,
        redirectTo: `/redirect/step/${activeStepConfig.stepNumber}`,
        error: `Step mismatch: expected Step ${activeStepConfig.stepNumber}.`,
      };
    }

    const requiredMs = activeStepConfig.countdownSeconds * 1000;
    const elapsedMs = Math.max(0, nowMs - session.stepStartedAt);
    if (elapsedMs < requiredMs) {
      const remainingSeconds = Math.max(1, Math.ceil((requiredMs - elapsedMs) / 1000));
      return {
        ok: false,
        statusCode: 425,
        remainingSeconds,
        error: `Please wait ${remainingSeconds} more second(s) before continuing.`,
      };
    }

    if (!session.completedSteps.includes(activeStepConfig.stepNumber)) {
      session.completedSteps.push(activeStepConfig.stepNumber);
    }

    const nextStep = getNextEnabledStepNumber(params.stepConfigs, activeStepConfig.stepNumber);
    if (nextStep !== null) {
      session.currentStep = nextStep;
      session.stepStartedAt = nowMs;
      return {
        ok: true,
        statusCode: 200,
        completed: false,
        nextStep,
        redirectTo: `/redirect/step/${nextStep}`,
      };
    }

    session.completed = true;
    session.completedAt = nowMs;
    return {
      ok: true,
      statusCode: 200,
      completed: true,
      nextStep: null,
      redirectTo: `/download/${session.shortCode}`,
    };
  }

  verifyFinalAccess(params: {
    session?: StoredRedirectFlowSession | null;
    shortCode: string;
    nowMs?: number;
  }): {
    ok: boolean;
    statusCode: number;
    error?: string;
    redirectTo?: string;
    expectedStep?: number;
  } {
    const nowMs = params.nowMs ?? Date.now();
    const { session, shortCode } = params;
    if (!session || session.shortCode !== shortCode) {
      return {
        ok: false,
        statusCode: 403,
        error: 'Verification flow not started. Please begin from the short link.',
        redirectTo: `/go/${shortCode}`,
      };
    }
    if (nowMs > session.expiresAt) {
      return {
        ok: false,
        statusCode: 410,
        error: 'Verification session expired. Please reopen the short link.',
        redirectTo: `/go/${shortCode}`,
      };
    }
    if (!session.completed) {
      return {
        ok: false,
        statusCode: 403,
        error: `Please finish Step ${session.currentStep} before accessing the final download page.`,
        expectedStep: session.currentStep,
        redirectTo: `/redirect/step/${session.currentStep}`,
      };
    }
    return { ok: true, statusCode: 200 };
  }
}
