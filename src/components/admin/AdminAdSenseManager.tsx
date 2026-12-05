import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Eye,
  Monitor,
  Save,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../../lib/authContext';
import { useToast } from '../ToastProvider';
import { apiFetch } from '../../lib/sessionMemory';
import {
  isValidAdSensePublisherId,
  isValidAdSenseSlotId,
  refreshAdSenseConfig,
} from '../../lib/adsenseManager';
import { DEFAULT_SITE_DOMAIN, isShortLinkAdSensePlacement } from '../../lib/core/adRouteGuard';
import { buildAdSenseScriptTag } from '../../lib/core/adsenseHtml';
import type {
  AdSenseConfig,
  AdSenseFormat,
  AdSensePlacementConfig,
  AdSensePlacementKey,
} from '../../types/linkearn';

interface PlacementMeta {
  key: AdSensePlacementKey;
  title: string;
  location: string;
  group: 'Core Pages' | 'Redirect Funnel' | 'Final Delivery';
}

const PLACEMENT_META: PlacementMeta[] = [
  { key: 'header_banner', title: 'Header Banner', location: 'Below top navigation bar on public pages', group: 'Core Pages' },
  { key: 'homepage', title: 'Homepage Banner', location: 'Mid-page below metrics strip (/)', group: 'Core Pages' },
  { key: 'dashboard_top', title: 'Dashboard Top', location: 'Top banner inside user dashboard (/dashboard)', group: 'Core Pages' },
  { key: 'user_dashboard', title: 'Dashboard Bottom', location: 'Footer inside user dashboard (/dashboard)', group: 'Core Pages' },
  { key: 'upload_page', title: 'Upload Page', location: 'Below upload dropzone (/dashboard/upload)', group: 'Core Pages' },
  { key: 'short_link_page', title: 'Short Link Pages', location: 'Short link entry & manager (/go/:code)', group: 'Core Pages' },
  { key: 'redirect_step_1', title: 'Redirect Step 1 Banner', location: '/redirect/step/1 (Aurora Split)', group: 'Redirect Funnel' },
  { key: 'redirect_step_2', title: 'Redirect Step 2 Banner', location: '/redirect/step/2 (Minimal Editorial)', group: 'Redirect Funnel' },
  { key: 'redirect_step_3', title: 'Redirect Step 3 Banner', location: '/redirect/step/3 (Bento Telemetry)', group: 'Redirect Funnel' },
  { key: 'redirect_step_4', title: 'Redirect Step 4 Banner', location: '/redirect/step/4 (Obsidian Spotlight)', group: 'Redirect Funnel' },
  { key: 'redirect_step_5', title: 'Redirect Step 5 Banner', location: '/redirect/step/5 (Timeline Rail)', group: 'Redirect Funnel' },
  { key: 'redirect_step_6', title: 'Redirect Step 6 Banner', location: '/redirect/step/6 (SaaS Console)', group: 'Redirect Funnel' },
  { key: 'redirect_step_7', title: 'Redirect Step 7 Banner', location: '/redirect/step/7 (Emerald Vault)', group: 'Redirect Funnel' },
  { key: 'redirect_step_8', title: 'Redirect Step 8 Banner', location: '/redirect/step/8 (Royal Gate)', group: 'Redirect Funnel' },
  { key: 'final_download_page', title: 'Download Page Banner', location: 'Below verified card (/download/:code)', group: 'Final Delivery' },
  { key: 'footer_banner', title: 'Footer Banner', location: 'Above site footer on public pages', group: 'Core Pages' },
];

const AD_FORMAT_OPTIONS: Array<{ id: AdSenseFormat; label: string }> = [
  { id: 'auto', label: 'Auto (Responsive)' },
  { id: 'horizontal', label: 'Horizontal Leaderboard' },
  { id: 'rectangle', label: 'Rectangle / Medium' },
  { id: 'vertical', label: 'Vertical Skyscraper' },
  { id: 'fluid', label: 'In-Feed Fluid' },
];

function ToggleSwitch({
  checked,
  disabled,
  ariaLabel,
  onToggle,
}: {
  checked: boolean;
  disabled?: boolean;
  ariaLabel: string;
  onToggle: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onToggle(!checked)}
      className={`inline-flex items-center gap-2 px-1.5 py-1 rounded-lg border transition-colors disabled:opacity-50 ${
        checked
          ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
          : 'border-slate-300 dark:border-[#2a2342] bg-slate-100 dark:bg-[#120e1f] text-slate-500 dark:text-[#8b849b]'
      }`}
    >
      <span
        className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
          checked ? 'bg-emerald-500' : 'bg-slate-400 dark:bg-slate-600'
        }`}
      >
        <span
          className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
            checked ? 'translate-x-3.5' : 'translate-x-0.5'
          }`}
        />
      </span>
      <span className="text-[10px] font-bold uppercase tracking-wider min-w-[20px]">
        {checked ? 'On' : 'Off'}
      </span>
    </button>
  );
}

export function AdminAdSenseManager({ canWrite }: { canWrite: boolean }) {
  const { settings } = useAuth();
  const { pushToast } = useToast();
  const activeSiteName = settings.siteName || 'LinkEarn';
  const activeDomain = settings.siteDomain || DEFAULT_SITE_DOMAIN;
  const [config, setConfig] = useState<AdSenseConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);
  const [previewPlacement, setPreviewPlacement] = useState<AdSensePlacementKey>('short_link_page');
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');

  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/admin/settings/adsense', { credentials: 'include' });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.adsense) {
        setConfig(data.adsense as AdSenseConfig);
      } else {
        pushToast(data?.error || 'Failed to load Google AdSense configuration.', 'error');
      }
    } catch {
      pushToast('Network error loading Google AdSense settings.', 'error');
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const updatePlacement = (
    key: AdSensePlacementKey,
    patch: Partial<AdSensePlacementConfig>
  ) => {
    setConfig((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        placements: {
          ...prev.placements,
          [key]: {
            ...prev.placements[key],
            ...patch,
          },
        },
      };
    });
  };

  const applyAllPlacementsToggle = (enabled: boolean) => {
    setConfig((prev) => {
      if (!prev) return prev;
      const nextPlacements = { ...prev.placements };
      for (const meta of PLACEMENT_META) {
        nextPlacements[meta.key] = {
          ...nextPlacements[meta.key],
          enabled,
        };
      }
      return { ...prev, placements: nextPlacements };
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config || !canWrite || saving) return;
    setSaving(true);
    setSavedBanner(false);
    try {
      const res = await apiFetch('/api/admin/settings/adsense', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(config),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.adsense) {
        pushToast(data?.error || 'Failed to save Google AdSense settings.', 'error');
        return;
      }
      setConfig(data.adsense as AdSenseConfig);
      await refreshAdSenseConfig();
      setSavedBanner(true);
      pushToast('Ad settings saved!', 'success');
    } catch {
      pushToast('Network error saving Google AdSense settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading || !config) {
    return (
      <div className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-8 text-center text-xs text-slate-500">
        Loading Google AdSense management console...
      </div>
    );
  }

  const pubValid = isValidAdSensePublisherId(config.publisherId);
  const activePlacements = PLACEMENT_META.filter(
    (m) => config.placements[m.key]?.enabled && isValidAdSenseSlotId(config.placements[m.key]?.adUnitId || '')
  );
  const selectedMeta = PLACEMENT_META.find((m) => m.key === previewPlacement) || PLACEMENT_META[0];
  const selectedPlacementCfg = config.placements[selectedMeta.key];
  const generatedAdsTxtLine = pubValid
    ? `google.com, ${config.publisherId.replace(/^ca-/, '')}, DIRECT, f08c47fec0942fa0`
    : '# Enter valid Publisher ID (ca-pub-...) to generate ads.txt entry';
  const generatedHeadScriptTag = pubValid
    ? buildAdSenseScriptTag(config.publisherId)
    : '<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-XXXXXXXXXXXXXXXX" crossorigin="anonymous"></script>';
  const headScriptActive = Boolean(config.enabled && pubValid);

  const handleCopyHeadScript = async () => {
    try {
      await navigator.clipboard.writeText(generatedHeadScriptTag);
      setCopiedScript(true);
      pushToast('AdSense script tag copied!', 'success');
      window.setTimeout(() => setCopiedScript(false), 1800);
    } catch {
      pushToast('Could not copy automatically.', 'error');
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6 text-xs">
      {/* Status Banner (Honest AdSense Approval / Readiness State) */}
      <div
        className={`rounded-2xl border p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
          config.enabled && pubValid && activePlacements.length > 0
            ? 'bg-emerald-50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/50'
            : 'bg-amber-50 dark:bg-amber-950/20 border-amber-200 dark:border-amber-800/50'
        }`}
      >
        <div className="flex items-start gap-3">
          {config.enabled && pubValid && activePlacements.length > 0 ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          )}
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                {headScriptActive && activePlacements.length > 0
                  ? 'Google AdSense Active (Short Links & Downloads Only)'
                  : headScriptActive
                    ? 'Google AdSense Script Ready (Short Links & Downloads Only)'
                    : 'Google AdSense Pending Configuration'}
              </h2>
              <span className="px-2 py-0.5 rounded bg-emerald-500/15 font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                {activeSiteName} · {activeDomain}
              </span>
            </div>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed max-w-3xl">
              {headScriptActive && activePlacements.length > 0
                ? `Publisher ${config.publisherId} serves exclusively on ${activeDomain} shortened links (/go/*, Steps 1–8) and Download pages. Main homepage and general pages stay ad-free.`
                : headScriptActive
                  ? `Official Google AdSense script for ${config.publisherId} loads only on shortened link and download routes of ${activeDomain}. Enable manual Ad Unit Slot IDs below at any time.`
                  : `Enter your Google AdSense Publisher ID (ca-pub-XXXXXXXXXXXXXXXX) and Slot IDs below for ${activeDomain}. Main pages stay ad-free while short links can run configured slots.`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {savedBanner && (
            <span
              role="status"
              className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold text-xs"
            >
              Ad settings saved!
            </span>
          )}
          <a
            href="/ads.txt"
            target="_blank"
            rel="noreferrer"
            className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-white dark:bg-[#1a1528] font-mono font-semibold text-[#3977FF] hover:underline"
          >
            Inspect /ads.txt
          </a>
          {canWrite && (
            <button
              type="submit"
              disabled={saving}
              className="le-btn-shine inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white font-semibold disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save AdSense Settings'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Global AdSense Settings Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Global AdSense Settings
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-[#8b849b]">
                Automatically injects the official Google AdSense script into &lt;head&gt; when enabled with a valid Publisher ID.
              </p>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <span className="font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                Enable / Disable All Ads Globally
              </span>
              <ToggleSwitch
                checked={config.enabled}
                disabled={!canWrite}
                ariaLabel="Enable or Disable All Ads Globally"
                onToggle={(next) => setConfig({ ...config, enabled: next })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="adsense-publisher-id" className="block font-semibold mb-1">
                Google AdSense Publisher ID
              </label>
              <input
                id="adsense-publisher-id"
                type="text"
                disabled={!canWrite}
                value={config.publisherId}
                onChange={(e) => setConfig({ ...config, publisherId: e.target.value.trim() })}
                placeholder="ca-pub-XXXXXXXXXXXXXXXX"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
              />
              {config.publisherId && !pubValid && (
                <p className="text-[11px] text-rose-500 mt-1">
                  Must match ca-pub- followed by 10–20 digits.
                </p>
              )}
            </div>

            <div>
              <label htmlFor="adsense-adstxt-custom" className="block font-semibold mb-1">
                Custom /ads.txt Override (optional)
              </label>
              <input
                id="adsense-adstxt-custom"
                type="text"
                disabled={!canWrite}
                value={config.adsTxtCustomEntry}
                onChange={(e) => setConfig({ ...config, adsTxtCustomEntry: e.target.value })}
                placeholder={generatedAdsTxtLine}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
              />
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342] space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                <Code2 className="w-3.5 h-3.5 text-[#8a2be2]" />
                Website &lt;head&gt; Google AdSense Script Tag
              </span>
              <div className="flex items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                    headScriptActive
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {headScriptActive ? 'Active on Website' : 'Paused / Off'}
                </span>
                <button
                  type="button"
                  onClick={handleCopyHeadScript}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-300 dark:border-[#2a2342] bg-white dark:bg-[#1a1528] text-[10px] font-semibold hover:opacity-85"
                >
                  {copiedScript ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedScript ? 'Copied' : 'Copy Script'}</span>
                </button>
              </div>
            </div>
            <pre className="p-2.5 rounded-lg bg-slate-900 text-emerald-300 font-mono text-[11px] overflow-x-auto whitespace-pre-wrap break-all">
              {generatedHeadScriptTag}
            </pre>
            <p className="text-[11px] text-slate-500 dark:text-[#8b849b]">
              Update the Publisher ID above (or toggle All Ads Off) and click <strong>Save AdSense Settings</strong> to change or disable this tag across the entire website without editing code.
            </p>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342] space-y-1">
            <span className="text-[11px] font-semibold text-slate-500">Auto-Generated /ads.txt Output</span>
            <p className="font-mono text-[11px] text-slate-800 dark:text-slate-200 break-all">
              {config.adsTxtCustomEntry.trim() || generatedAdsTxtLine}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-[#2a2342] bg-slate-50/70 dark:bg-[#120e1f] cursor-pointer">
              <input
                type="checkbox"
                checked={config.autoAdsEnabled}
                disabled={!canWrite}
                onChange={(e) => setConfig({ ...config, autoAdsEnabled: e.target.checked })}
                className="mt-0.5 accent-[#8a2be2]"
              />
              <div>
                <span className="font-semibold block">Google Auto Ads Script Enabled</span>
                <span className="text-[11px] text-slate-500">
                  Allow AdSense Auto Ads on approved public pages.
                </span>
              </div>
            </label>

            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-[#2a2342] bg-slate-50/70 dark:bg-[#120e1f] cursor-pointer">
              <input
                type="checkbox"
                checked={config.consentNoticeEnabled}
                disabled={!canWrite}
                onChange={(e) => setConfig({ ...config, consentNoticeEnabled: e.target.checked })}
                className="mt-0.5 accent-[#8a2be2]"
              />
              <div>
                <span className="font-semibold block">Optional Cookie / CMP Notice</span>
                <span className="text-[11px] text-slate-500">
                  Shows subtle consent message below active ad units.
                </span>
              </div>
            </label>
          </div>

          {config.consentNoticeEnabled && (
            <div>
              <label htmlFor="adsense-consent-msg" className="block font-semibold mb-1">
                Consent / CMP Notice Message
              </label>
              <input
                id="adsense-consent-msg"
                type="text"
                disabled={!canWrite}
                value={config.consentMessage}
                onChange={(e) => setConfig({ ...config, consentMessage: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
              />
            </div>
          )}
        </div>

        {/* Policy & Readiness Checklist */}
        <div className="lg:col-span-5 bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-5 space-y-3.5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#16A36A]" />
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              AdSense Verification &amp; Policy Checklist
            </h3>
          </div>

          <ul className="space-y-2.5 text-[11px]">
            {[
              {
                ok: pubValid,
                label: 'Valid Publisher ID (ca-pub-...) configured',
              },
              {
                ok: pubValid || Boolean(config.adsTxtCustomEntry.trim()),
                label: 'Public /ads.txt endpoint serving authorized seller line',
              },
              {
                ok: activePlacements.length > 0,
                label: `At least 1 placement enabled with numeric Ad Unit ID (${activePlacements.length}/${PLACEMENT_META.length} active)`,
              },
              {
                ok: true,
                label: 'Script loads at most once in document head (no duplicate slot errors)',
              },
              {
                ok: true,
                label: 'Disabled or empty slots collapse completely (0px height, zero broken boxes)',
              },
            ].map((item) => (
              <li
                key={item.label}
                className="flex items-start gap-2.5 p-2.5 rounded-lg bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342]"
              >
                <span
                  className={`mt-0.5 w-2.5 h-2.5 rounded-full shrink-0 ${
                    item.ok ? 'bg-emerald-500' : 'bg-amber-400'
                  }`}
                />
                <span className="text-slate-700 dark:text-slate-200">{item.label}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Ad Placements / Slots Form + Live Layout Preview */}
      <div className="grid grid-cols-1 2xl:grid-cols-12 gap-6">
        <div className="2xl:col-span-8 bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Ad Placements / Slots Form ({PLACEMENT_META.length} Placements)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-[#8b849b]">
                Enter each Google AdSense Ad Unit ID / Slot ID (e.g. 1234567890) and switch individual slots On or Off.
              </p>
            </div>
            {canWrite && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => applyAllPlacementsToggle(false)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#120e1f] font-medium"
                >
                  Turn All Off
                </button>
              </div>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#2a2342] text-slate-500 dark:text-[#8b849b]">
                  <th className="py-2 pr-3 font-medium">Placement Name / Location</th>
                  <th className="py-2 pr-3 font-medium">On / Off</th>
                  <th className="py-2 pr-3 font-medium">Ad Unit ID / Slot ID</th>
                  <th className="py-2 pr-3 font-medium">Format</th>
                  <th className="py-2 pr-3 font-medium">Responsive</th>
                  <th className="py-2 pr-3 font-medium">Devices</th>
                  <th className="py-2 font-medium text-right">Preview</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#2a2342]">
                {PLACEMENT_META.map((meta) => {
                  const p = config.placements[meta.key];
                  const slotInvalid = Boolean(p?.adUnitId && !isValidAdSenseSlotId(p.adUnitId));
                  const shortLinkAllowed = isShortLinkAdSensePlacement(meta.key);
                  return (
                    <tr
                      key={meta.key}
                      className={`hover:bg-slate-50/70 dark:hover:bg-[#120e1f]/60 ${
                        previewPlacement === meta.key ? 'bg-violet-50/50 dark:bg-[#8a2be2]/10' : ''
                      } ${!shortLinkAllowed ? 'opacity-65' : ''}`}
                    >
                      <td className="py-2.5 pr-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="font-semibold text-slate-900 dark:text-white">{meta.title}</p>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-mono uppercase ${
                              shortLinkAllowed
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {shortLinkAllowed ? 'Short-Link Gate' : 'Blocked (Ad-Free Page)'}
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-500 font-mono">{meta.location}</p>
                      </td>
                      <td className="py-2.5 pr-3">
                        <ToggleSwitch
                          checked={Boolean(p?.enabled)}
                          disabled={!canWrite}
                          ariaLabel={`Enable ${meta.title}`}
                          onToggle={(next) => updatePlacement(meta.key, { enabled: next })}
                        />
                      </td>
                      <td className="py-2.5 pr-3">
                        <input
                          type="text"
                          aria-label={`${meta.title} Ad Unit ID / Slot ID`}
                          disabled={!canWrite}
                          value={p?.adUnitId || ''}
                          onChange={(e) => updatePlacement(meta.key, { adUnitId: e.target.value.trim() })}
                          placeholder="1234567890"
                          className={`w-32 h-8 px-2.5 rounded-lg border bg-slate-50 dark:bg-[#120e1f] font-mono text-[11px] ${
                            slotInvalid
                              ? 'border-rose-400 text-rose-600'
                              : 'border-slate-300 dark:border-[#2a2342]'
                          }`}
                        />
                      </td>
                      <td className="py-2.5 pr-3">
                        <select
                          aria-label={`${meta.title} Format`}
                          disabled={!canWrite}
                          value={p?.adFormat || 'auto'}
                          onChange={(e) =>
                            updatePlacement(meta.key, { adFormat: e.target.value as AdSenseFormat })
                          }
                          className="h-8 px-2 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-[11px]"
                        >
                          {AD_FORMAT_OPTIONS.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2.5 pr-3">
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={p?.responsive ?? true}
                            disabled={!canWrite}
                            onChange={(e) => updatePlacement(meta.key, { responsive: e.target.checked })}
                            className="accent-[#3977ff]"
                          />
                          <span>Auto</span>
                        </label>
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-2">
                          <label className="inline-flex items-center gap-1 cursor-pointer" title="Desktop visible">
                            <input
                              type="checkbox"
                              checked={p?.visibleDesktop ?? true}
                              disabled={!canWrite}
                              onChange={(e) =>
                                updatePlacement(meta.key, { visibleDesktop: e.target.checked })
                              }
                            />
                            <Monitor className="w-3.5 h-3.5 text-slate-500" />
                          </label>
                          <label className="inline-flex items-center gap-1 cursor-pointer" title="Mobile visible">
                            <input
                              type="checkbox"
                              checked={p?.visibleMobile ?? true}
                              disabled={!canWrite}
                              onChange={(e) =>
                                updatePlacement(meta.key, { visibleMobile: e.target.checked })
                              }
                            />
                            <Smartphone className="w-3.5 h-3.5 text-slate-500" />
                          </label>
                        </div>
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => setPreviewPlacement(meta.key)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-medium ${
                            previewPlacement === meta.key
                              ? 'border-[#8a2be2] bg-[#8a2be2]/15 text-[#7c3aed] dark:text-[#d8b4fe]'
                              : 'border-slate-300 dark:border-[#2a2342]'
                          }`}
                        >
                          <Eye className="w-3 h-3" />
                          <span>Preview</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {canWrite && (
            <div className="pt-2 border-t border-slate-200 dark:border-[#2a2342] flex flex-wrap items-center justify-between gap-3">
              <span className="text-[11px] text-slate-500 dark:text-[#8b849b]">
                Changes save permanently to the server and apply across every visitor device immediately.
              </span>
              <button
                type="submit"
                disabled={saving}
                className="le-btn-shine inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white font-semibold disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Saving...' : 'Save AdSense Settings'}</span>
              </button>
            </div>
          )}
        </div>

        {/* Live Layout Preview Panel */}
        <div className="2xl:col-span-4 bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#8a2be2]" />
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Live Layout Preview
              </h3>
            </div>
            <div className="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342]">
              <button
                type="button"
                onClick={() => setPreviewDevice('desktop')}
                className={`px-2 py-1 rounded text-[11px] font-semibold inline-flex items-center gap-1 ${
                  previewDevice === 'desktop' ? 'bg-white dark:bg-[#1a1528] shadow-sm' : 'opacity-70'
                }`}
              >
                <Monitor className="w-3 h-3" />
                Desktop
              </button>
              <button
                type="button"
                onClick={() => setPreviewDevice('mobile')}
                className={`px-2 py-1 rounded text-[11px] font-semibold inline-flex items-center gap-1 ${
                  previewDevice === 'mobile' ? 'bg-white dark:bg-[#1a1528] shadow-sm' : 'opacity-70'
                }`}
              >
                <Smartphone className="w-3 h-3" />
                Mobile
              </button>
            </div>
          </div>

          <div className="text-[11px] text-slate-500 dark:text-[#8b849b] space-y-0.5">
            <p className="font-semibold text-slate-900 dark:text-white">{selectedMeta.title}</p>
            <p className="font-mono">{selectedMeta.location}</p>
          </div>

          <div
            className={`mx-auto rounded-xl border border-slate-200 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] p-3.5 space-y-3 ${
              previewDevice === 'mobile' ? 'max-w-[260px]' : 'w-full'
            }`}
          >
            <div className="h-6 rounded bg-slate-200/80 dark:bg-white/10 flex items-center px-2.5 justify-between text-[10px] font-mono text-slate-500">
              <span>
                {activeSiteName} ({activeDomain})
              </span>
              <span>{previewDevice === 'mobile' ? '390px' : '1440px'}</span>
            </div>

            <div className="p-3 rounded-lg bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] space-y-1.5">
              <div className="h-3 w-2/3 rounded bg-slate-200 dark:bg-white/15" />
              <div className="h-2.5 w-full rounded bg-slate-100 dark:bg-white/10" />
              <div className="h-2.5 w-4/5 rounded bg-slate-100 dark:bg-white/10" />
            </div>

            {/* AdSense Placement Zone Preview */}
            {!config.enabled || !selectedPlacementCfg?.enabled ? (
              <div className="p-3 rounded-lg border border-dashed border-slate-300 dark:border-[#2a2342] text-center text-[11px] text-slate-400">
                Hidden cleanly when disabled or unconfigured (no empty gap).
              </div>
            ) : (previewDevice === 'desktop' && !selectedPlacementCfg.visibleDesktop) ||
              (previewDevice === 'mobile' && !selectedPlacementCfg.visibleMobile) ? (
              <div className="p-3 rounded-lg border border-dashed border-amber-300 dark:border-amber-700/50 text-center text-[11px] text-amber-600 dark:text-amber-300">
                Hidden on {previewDevice} by device visibility toggle.
              </div>
            ) : (
              <div className="p-3 rounded-lg border border-[#8a2be2]/40 bg-white dark:bg-[#1a1528] space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                  <span>Advertisement</span>
                  <span>Google AdSense</span>
                </div>
                <div className="py-4 px-2 rounded bg-gradient-to-r from-[#8a2be2]/10 to-[#3977ff]/10 border border-[#8a2be2]/20 text-center space-y-1">
                  <p className="font-mono text-[10px] font-semibold text-[#7c3aed] dark:text-[#d8b4fe]">
                    Client: {config.publisherId || 'ca-pub-not-set'}
                  </p>
                  <p className="font-mono text-[10px] text-slate-600 dark:text-slate-300">
                    Slot: {selectedPlacementCfg.adUnitId || 'unit-id-required'} ·{' '}
                    {selectedPlacementCfg.responsive ? 'Auto Responsive' : selectedPlacementCfg.adFormat}
                  </p>
                </div>
              </div>
            )}

            <div className="p-3 rounded-lg bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] flex items-center justify-between gap-2">
              <span className="text-[10px] text-slate-400">Clear spacing gap</span>
              <span className="px-3 py-1 rounded bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white text-[10px] font-bold">
                {selectedMeta.key === 'final_download_page' ? 'Download' : 'Continue →'}
              </span>
            </div>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-[#8b849b] leading-relaxed">
            Policy safety: AdSense slots always render with a clear &ldquo;Advertisement&rdquo; label, generous separation from Continue/Download actions, and never simulate fake revenue.
          </p>
        </div>
      </div>
    </form>
  );
}
