import type { FinalDownloadPageConfig, RedirectStepConfig } from '../../types/linkearn.ts';

export const DEFAULT_REDIRECT_STEP_CONFIGS: RedirectStepConfig[] = [
  {
    stepNumber: 1,
    enabled: true,
    title: 'Security & Protocol Verification',
    description:
      'Checking destination link integrity, TLS certificate compliance, and anti-phishing safety rules.',
    countdownSeconds: 10,
    continueButtonText: 'Continue',
    backgroundPreset: 'aurora_violet',
    accentColor: '#7c3aed',
    layoutVariant: 'aurora_split',
    progressStyle: 'bar',
  },
  {
    stepNumber: 2,
    enabled: true,
    title: 'Human Session Checkpoint',
    description:
      'Confirming genuine visitor session metrics and filtering automated scraper traffic.',
    countdownSeconds: 10,
    continueButtonText: 'Continue',
    backgroundPreset: 'minimal_slate',
    accentColor: '#2563eb',
    layoutVariant: 'minimal_editorial',
    progressStyle: 'ring',
  },
  {
    stepNumber: 3,
    enabled: true,
    title: 'Edge Routing & Node Telemetry',
    description:
      'Allocating low-latency routing path and verifying server-signed session token metadata.',
    countdownSeconds: 10,
    continueButtonText: 'Continue',
    backgroundPreset: 'cyber_grid',
    accentColor: '#06b6d4',
    layoutVariant: 'bento_telemetry',
    progressStyle: 'segmented',
  },
  {
    stepNumber: 4,
    enabled: true,
    title: 'Sponsored Partner Showcase',
    description:
      'Supporting free link hosting through transparent, non-intrusive publisher placements.',
    countdownSeconds: 10,
    continueButtonText: 'Continue',
    backgroundPreset: 'obsidian_glass',
    accentColor: '#a855f7',
    layoutVariant: 'obsidian_spotlight',
    progressStyle: 'stepper',
  },
  {
    stepNumber: 5,
    enabled: true,
    title: 'Cryptographic Token Binding',
    description:
      'Binding one-time HMAC-SHA256 anti-replay nonce to your verified browser session.',
    countdownSeconds: 10,
    continueButtonText: 'Continue',
    backgroundPreset: 'ocean_wave',
    accentColor: '#0284c7',
    layoutVariant: 'timeline_rail',
    progressStyle: 'bar',
  },
  {
    stepNumber: 6,
    enabled: true,
    title: 'Quality & Integrity Console',
    description:
      'Auditing download integrity, abuse policies, and origin reputation before final unlock.',
    countdownSeconds: 10,
    continueButtonText: 'Continue',
    backgroundPreset: 'saas_surface',
    accentColor: '#4f46e5',
    layoutVariant: 'saas_console',
    progressStyle: 'segmented',
  },
  {
    stepNumber: 7,
    enabled: true,
    title: 'Pre-Download Vault Clearance',
    description:
      'Preparing encrypted handover signature for your requested file or destination link.',
    countdownSeconds: 10,
    continueButtonText: 'Continue',
    backgroundPreset: 'emerald_vault',
    accentColor: '#059669',
    layoutVariant: 'emerald_vault',
    progressStyle: 'ring',
  },
  {
    stepNumber: 8,
    enabled: true,
    title: 'Final Destination Gate',
    description:
      'Complete this final timer to unlock your verified resource and continue to the download page.',
    countdownSeconds: 10,
    continueButtonText: 'Continue',
    backgroundPreset: 'royal_gate',
    accentColor: '#d97706',
    layoutVariant: 'royal_gate',
    progressStyle: 'stepper',
  },
];

export const DEFAULT_FINAL_DOWNLOAD_CONFIG: FinalDownloadPageConfig = {
  title: 'Your Verified Resource Is Ready',
  subtitle:
    'All redirect checkpoints have been verified on our server. Use the secure action button below.',
  buttonText: 'Download',
  countdownSeconds: 0,
  showChecksum: true,
  showFileSize: true,
  themePreset: 'aurora_vault',
};

export function normalizeStepConfigs(
  rawConfigs?: Partial<RedirectStepConfig>[] | null
): RedirectStepConfig[] {
  const byStep = new Map<number, Partial<RedirectStepConfig>>();
  if (Array.isArray(rawConfigs)) {
    for (const item of rawConfigs) {
      if (item && typeof item.stepNumber === 'number') {
        byStep.set(item.stepNumber, item);
      }
    }
  }
  return DEFAULT_REDIRECT_STEP_CONFIGS.map((def) => {
    const custom = byStep.get(def.stepNumber);
    if (!custom) return { ...def };
    const countdown = Number(custom.countdownSeconds);
    return {
      ...def,
      ...custom,
      stepNumber: def.stepNumber,
      enabled: typeof custom.enabled === 'boolean' ? custom.enabled : def.enabled,
      countdownSeconds: Number.isFinite(countdown)
        ? Math.min(600, Math.max(1, Math.round(countdown)))
        : def.countdownSeconds,
      title: String(custom.title || def.title).trim().slice(0, 120) || def.title,
      description:
        String(custom.description || def.description).trim().slice(0, 400) || def.description,
      continueButtonText:
        String(custom.continueButtonText || def.continueButtonText).trim().slice(0, 60) ||
        def.continueButtonText,
    };
  });
}

export function getEnabledSteps(configs: RedirectStepConfig[]): RedirectStepConfig[] {
  const normalized = normalizeStepConfigs(configs);
  const enabled = normalized.filter((s) => s.enabled);
  if (enabled.length === 0) {
    // Safety fallback: never lock visitors out if an admin disables all 8 steps accidentally
    return [normalized[7]];
  }
  return enabled;
}

export function getNextEnabledStepNumber(
  configs: RedirectStepConfig[],
  currentStepNumber: number
): number | null {
  const enabled = getEnabledSteps(configs);
  const idx = enabled.findIndex((s) => s.stepNumber === currentStepNumber);
  if (idx === -1) {
    const higher = enabled.find((s) => s.stepNumber > currentStepNumber);
    return higher ? higher.stepNumber : null;
  }
  return idx + 1 < enabled.length ? enabled[idx + 1].stepNumber : null;
}
