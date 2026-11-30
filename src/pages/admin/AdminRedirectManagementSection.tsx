import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BarChart3,
  Check,
  ExternalLink,
  FileText,
  HardDrive,
  Layers,
  Link2,
  Megaphone,
  Pencil,
  Save,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { formatBytes } from '../../lib/core/fileValidator';
import { AdminSiteAdsManager } from '../../components/admin/AdminSiteAdsManager';
import { useToast } from '../../components/ToastProvider';
import { apiFetch } from '../../lib/sessionMemory';
import type { AdminShortLinkRow } from './AdminLinksFilesSupportSection';
import type {
  FinalDownloadPageConfig,
  RedirectAdvertisement,
  RedirectAnalyticsSummary,
  RedirectStepConfig,
  RedirectStepLayoutVariant,
  UploadedFileRecord,
} from '../../types/linkearn';

type RedirectMgmtTab =
  | 'steps'
  | 'final_page'
  | 'short_links'
  | 'files'
  | 'ads'
  | 'analytics';

const LAYOUT_VARIANTS: Array<{ id: RedirectStepLayoutVariant; label: string }> = [
  { id: 'aurora_split', label: 'Aurora Split (Step 1 Default)' },
  { id: 'minimal_editorial', label: 'Minimal Editorial (Step 2 Default)' },
  { id: 'bento_telemetry', label: 'Bento Telemetry (Step 3 Default)' },
  { id: 'obsidian_spotlight', label: 'Obsidian Spotlight (Step 4 Default)' },
  { id: 'timeline_rail', label: 'Timeline Rail (Step 5 Default)' },
  { id: 'saas_console', label: 'SaaS Console (Step 6 Default)' },
  { id: 'emerald_vault', label: 'Emerald Vault (Step 7 Default)' },
  { id: 'royal_gate', label: 'Royal Gate (Step 8 Default)' },
];

const PROGRESS_STYLES: Array<{ id: RedirectStepConfig['progressStyle']; label: string }> = [
  { id: 'bar', label: 'Linear Progress Bar' },
  { id: 'ring', label: 'Circular Ring Gauge' },
  { id: 'segmented', label: '8-Step Segmented Bar' },
  { id: 'stepper', label: 'Interactive Step Badges' },
];

export function AdminRedirectManagementSection({
  links,
  uploadedFiles,
  canWriteRedirect,
  canWriteLinks,
  canWriteUploads,
  onReloadAll,
  onModerateUpload,
}: {
  links: AdminShortLinkRow[];
  uploadedFiles: UploadedFileRecord[];
  canWriteRedirect: boolean;
  canWriteLinks: boolean;
  canWriteUploads: boolean;
  onReloadAll: () => Promise<void>;
  onModerateUpload: (shortCode: string, action: string) => Promise<void>;
}) {
  const { pushToast } = useToast();
  const [tab, setTab] = useState<RedirectMgmtTab>('steps');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [steps, setSteps] = useState<RedirectStepConfig[]>([]);
  const [selectedStepNum, setSelectedStepNum] = useState(1);
  const [stepDraft, setStepDraft] = useState<RedirectStepConfig | null>(null);

  const [finalDraft, setFinalDraft] = useState<FinalDownloadPageConfig | null>(null);
  const [ads, setAds] = useState<RedirectAdvertisement[]>([]);
  const [analytics, setAnalytics] = useState<RedirectAnalyticsSummary | null>(null);

  // Short links edit/filter state
  const [linkSearch, setLinkSearch] = useState('');
  const [editingLink, setEditingLink] = useState<AdminShortLinkRow | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDest, setEditDest] = useState('');
  const [editStatus, setEditStatus] = useState<'active' | 'paused' | 'disabled'>('active');

  // File management search
  const [fileSearch, setFileSearch] = useState('');

  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/admin/redirect/config', { credentials: 'include' });
      if (res.ok) {
        const data = await res.json();
        const loadedSteps = Array.isArray(data.steps) ? (data.steps as RedirectStepConfig[]) : [];
        setSteps(loadedSteps);
        const match = loadedSteps.find((s) => s.stepNumber === selectedStepNum) || loadedSteps[0] || null;
        setStepDraft(match ? { ...match } : null);
        if (data.finalDownloadConfig) setFinalDraft({ ...data.finalDownloadConfig });
        setAds(Array.isArray(data.ads) ? (data.ads as RedirectAdvertisement[]) : []);
        if (data.analytics) setAnalytics(data.analytics as RedirectAnalyticsSummary);
      }
    } catch {
      pushToast('Failed to load redirect configuration.', 'error');
    } finally {
      setLoading(false);
    }
  }, [pushToast, selectedStepNum]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const selectStep = (num: number) => {
    setSelectedStepNum(num);
    const match = steps.find((s) => s.stepNumber === num);
    if (match) setStepDraft({ ...match });
  };

  const handleSaveStep = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stepDraft || !canWriteRedirect) return;
    setSaving(true);
    try {
      const res = await apiFetch(`/api/admin/redirect/steps/${stepDraft.stepNumber}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(stepDraft),
      });
      const data = await res.json();
      if (!res.ok) {
        pushToast(data.error || 'Failed to save step configuration.', 'error');
        return;
      }
      if (Array.isArray(data.steps)) {
        setSteps(data.steps);
        const updated = data.steps.find((s: RedirectStepConfig) => s.stepNumber === stepDraft.stepNumber);
        if (updated) setStepDraft({ ...updated });
      }
      pushToast(`Saved Redirect Step ${stepDraft.stepNumber}.`, 'success');
    } catch {
      pushToast('Network error saving redirect step.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveFinalPage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!finalDraft || !canWriteRedirect) return;
    setSaving(true);
    try {
      const res = await apiFetch('/api/admin/redirect/final-page', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(finalDraft),
      });
      const data = await res.json();
      if (!res.ok) {
        pushToast(data.error || 'Failed to update final download page.', 'error');
        return;
      }
      if (data.finalDownloadConfig) setFinalDraft(data.finalDownloadConfig);
      pushToast('Final Download Page configuration saved.', 'success');
    } catch {
      pushToast('Network error updating final page.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAdminLinkEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLink || !canWriteLinks) return;
    const res = await apiFetch(`/api/admin/links/${encodeURIComponent(editingLink.shortCode)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        title: editTitle,
        status: editStatus,
        ...(editingLink.destinationUrl.startsWith('/download/') ? {} : { destinationUrl: editDest }),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      pushToast(data.error || 'Failed to update link.', 'error');
      return;
    }
    pushToast(`Updated /go/${editingLink.shortCode}.`, 'success');
    setEditingLink(null);
    await onReloadAll();
  };

  const handleDeleteAdminLink = async (shortCode: string) => {
    if (!canWriteLinks) return;
    const res = await apiFetch(`/api/admin/links/${encodeURIComponent(shortCode)}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (res.ok) {
      pushToast(`Deleted /go/${shortCode}.`, 'info');
      await onReloadAll();
    }
  };

  const filteredLinks = useMemo(() => {
    const q = linkSearch.toLowerCase().trim();
    if (!q) return links;
    return links.filter(
      (l) =>
        l.shortCode.toLowerCase().includes(q) ||
        l.destinationUrl.toLowerCase().includes(q) ||
        (l.title || '').toLowerCase().includes(q) ||
        (l.ownerEmail || '').toLowerCase().includes(q)
    );
  }, [linkSearch, links]);

  const filteredFiles = useMemo(() => {
    const q = fileSearch.toLowerCase().trim();
    if (!q) return uploadedFiles;
    return uploadedFiles.filter(
      (f) =>
        f.shortCode.toLowerCase().includes(q) ||
        f.originalName.toLowerCase().includes(q) ||
        (f.ownerEmail || '').toLowerCase().includes(q)
    );
  }, [fileSearch, uploadedFiles]);

  const totalStorageBytes = useMemo(
    () => uploadedFiles.reduce((sum, f) => sum + (f.sizeBytes || 0), 0),
    [uploadedFiles]
  );

  return (
    <div className="space-y-6">
      {/* Section Header & Sub-Navigation Tabs */}
      <div className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#8a2be2] to-[#3977ff] text-white flex items-center justify-center shrink-0">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-[#f5f7ff]">
                Redirect Management Suite
              </h2>
              <p className="text-xs text-slate-500 dark:text-[#8b849b]">
                Configure all 8 redirect checkpoints, Final Download Page, user short links, files, ads, and conversion analytics.
              </p>
            </div>
          </div>
          <a
            href="/go/demo-guide"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-[#2a2342] text-xs font-semibold hover:bg-slate-100 dark:hover:bg-[#120e1f]"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Preview 8-Step Flow</span>
          </a>
        </div>

        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-200 dark:border-[#2a2342]">
          {(
            [
              { id: 'steps', label: 'Redirect Pages (1–8)', icon: Layers },
              { id: 'final_page', label: 'Final Download Page', icon: ShieldCheck },
              { id: 'short_links', label: `Short Links (${links.length})`, icon: Link2 },
              { id: 'files', label: `File Management (${uploadedFiles.length})`, icon: HardDrive },
              { id: 'ads', label: `Advertisements (${ads.length})`, icon: Megaphone },
              { id: 'analytics', label: 'Redirect Analytics', icon: BarChart3 },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white'
                    : 'bg-slate-100 dark:bg-[#120e1f] text-slate-600 dark:text-[#8b849b] hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {loading && (
        <div className="p-8 text-center text-xs text-slate-500">Loading redirect configuration...</div>
      )}

      {/* TAB 1: Redirect Pages (1-8) */}
      {!loading && tab === 'steps' && stepDraft && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 text-xs">
          <div className="lg:col-span-4 space-y-2">
            {steps.map((s) => {
              const selected = s.stepNumber === selectedStepNum;
              return (
                <button
                  key={s.stepNumber}
                  type="button"
                  onClick={() => selectStep(s.stepNumber)}
                  className={`w-full text-left p-3.5 rounded-xl border transition-colors flex items-center justify-between gap-3 ${
                    selected
                      ? 'bg-[#7c3aed]/10 border-[#7c3aed] text-slate-900 dark:text-white'
                      : 'bg-white dark:bg-[#1a1528] border-slate-200 dark:border-[#2a2342] hover:bg-slate-50 dark:hover:bg-[#120e1f]'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="font-mono font-bold text-[#7c3aed] dark:text-[#c084fc]">
                      Step {s.stepNumber} · {s.countdownSeconds}s
                    </p>
                    <p className="font-semibold truncate mt-0.5">{s.title}</p>
                    <p className="text-[11px] text-slate-500 font-mono">{s.layoutVariant}</p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded font-semibold text-[10px] uppercase shrink-0 ${
                      s.enabled
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                    }`}
                  >
                    {s.enabled ? 'Enabled' : 'Skipped'}
                  </span>
                </button>
              );
            })}
          </div>

          <form
            onSubmit={handleSaveStep}
            className="lg:col-span-8 bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-6 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-[#2a2342] pb-4">
              <div>
                <h3 className="font-display text-base font-bold">
                  Configure /redirect/step/{stepDraft.stepNumber}
                </h3>
                <p className="text-slate-500">
                  Changes apply immediately to all live /go/ short link sessions.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={stepDraft.enabled}
                  disabled={!canWriteRedirect}
                  onChange={(e) => setStepDraft({ ...stepDraft, enabled: e.target.checked })}
                />
                <span>Step Enabled</span>
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block font-medium mb-1">Step Heading Title</label>
                <input
                  type="text"
                  required
                  value={stepDraft.title}
                  onChange={(e) => setStepDraft({ ...stepDraft, title: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                />
              </div>

              <div>
                <label className="block font-medium mb-1">Countdown Timer (seconds: 1–600)</label>
                <input
                  type="number"
                  min={1}
                  max={600}
                  required
                  value={stepDraft.countdownSeconds}
                  onChange={(e) =>
                    setStepDraft({ ...stepDraft, countdownSeconds: Number(e.target.value) })
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
                />
                <div className="flex flex-wrap gap-1.5 mt-1.5">
                  {[10, 15, 30, 60, 365].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setStepDraft({ ...stepDraft, countdownSeconds: preset })}
                      className={`px-2 py-0.5 rounded border font-mono text-[10px] ${
                        stepDraft.countdownSeconds === preset
                          ? 'bg-[#7c3aed] border-[#7c3aed] text-white'
                          : 'border-slate-300 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#120e1f]'
                      }`}
                    >
                      {preset}s
                    </button>
                  ))}
                </div>
              </div>

              <div className="md:col-span-2">
                <label className="block font-medium mb-1">Step Description / Instructions</label>
                <textarea
                  rows={2}
                  required
                  value={stepDraft.description}
                  onChange={(e) => setStepDraft({ ...stepDraft, description: e.target.value })}
                  className="w-full p-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                />
              </div>

              <div>
                <label className="block font-medium mb-1">Continue Button Label</label>
                <input
                  type="text"
                  required
                  value={stepDraft.continueButtonText}
                  onChange={(e) => setStepDraft({ ...stepDraft, continueButtonText: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                />
              </div>

              <div>
                <label className="block font-medium mb-1">Unique Design Variant</label>
                <select
                  value={stepDraft.layoutVariant}
                  onChange={(e) =>
                    setStepDraft({
                      ...stepDraft,
                      layoutVariant: e.target.value as RedirectStepLayoutVariant,
                    })
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                >
                  {LAYOUT_VARIANTS.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-medium mb-1">Progress Indicator Style</label>
                <select
                  value={stepDraft.progressStyle}
                  onChange={(e) =>
                    setStepDraft({
                      ...stepDraft,
                      progressStyle: e.target.value as RedirectStepConfig['progressStyle'],
                    })
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                >
                  {PROGRESS_STYLES.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-medium mb-1">Pinned Advertisement (Optional)</label>
                <select
                  value={stepDraft.adId || ''}
                  onChange={(e) =>
                    setStepDraft({ ...stepDraft, adId: e.target.value || undefined })
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                >
                  <option value="">Auto-match active step ad</option>
                  {ads.map((a) => (
                    <option key={a.adId} value={a.adId}>
                      {a.title} ({a.active ? 'Active' : 'Paused'})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {canWriteRedirect && (
              <div className="pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="le-btn-shine inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white font-semibold disabled:opacity-60"
                >
                  <Save className="w-4 h-4" />
                  <span>{saving ? 'Saving...' : `Save Step ${stepDraft.stepNumber} Config`}</span>
                </button>
              </div>
            )}
          </form>
        </div>
      )}

      {/* TAB 2: Final Download Page */}
      {!loading && tab === 'final_page' && finalDraft && (
        <form
          onSubmit={handleSaveFinalPage}
          className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-6 space-y-5 text-xs"
        >
          <div>
            <h3 className="font-display text-base font-bold">
              Final Download Page Configuration (/download/:shortCode)
            </h3>
            <p className="text-slate-500">
              Controls the unlocked file &amp; destination handover screen shown after all enabled steps complete.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block font-medium mb-1">Final Page Heading</label>
              <input
                type="text"
                required
                value={finalDraft.title}
                onChange={(e) => setFinalDraft({ ...finalDraft, title: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Download Button Label</label>
              <input
                type="text"
                required
                value={finalDraft.buttonText}
                onChange={(e) => setFinalDraft({ ...finalDraft, buttonText: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block font-medium mb-1">Subtitle / Instructions</label>
              <textarea
                rows={2}
                required
                value={finalDraft.subtitle}
                onChange={(e) => setFinalDraft({ ...finalDraft, subtitle: e.target.value })}
                className="w-full p-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Optional Final Page Wait (0–120s)</label>
              <input
                type="number"
                min={0}
                max={120}
                value={finalDraft.countdownSeconds}
                onChange={(e) =>
                  setFinalDraft({ ...finalDraft, countdownSeconds: Number(e.target.value) })
                }
                className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Assigned Final Page Ad</label>
              <select
                value={finalDraft.adId || ''}
                onChange={(e) =>
                  setFinalDraft({ ...finalDraft, adId: e.target.value || undefined })
                }
                className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
              >
                <option value="">Auto-match active Final Page ad</option>
                {ads.map((a) => (
                  <option key={a.adId} value={a.adId}>
                    {a.title} ({a.active ? 'Active' : 'Paused'})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-6 pt-1">
            <label className="inline-flex items-center gap-2 font-medium">
              <input
                type="checkbox"
                checked={finalDraft.showChecksum}
                onChange={(e) => setFinalDraft({ ...finalDraft, showChecksum: e.target.checked })}
              />
              <span>Display SHA-256 Verification Checksum</span>
            </label>
            <label className="inline-flex items-center gap-2 font-medium">
              <input
                type="checkbox"
                checked={finalDraft.showFileSize}
                onChange={(e) => setFinalDraft({ ...finalDraft, showFileSize: e.target.checked })}
              />
              <span>Display File Size</span>
            </label>
          </div>

          {canWriteRedirect && (
            <button
              type="submit"
              disabled={saving}
              className="le-btn-shine inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white font-semibold"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Saving...' : 'Save Final Download Page'}</span>
            </button>
          )}
        </form>
      )}

      {/* TAB 3: Short Links Control */}
      {!loading && tab === 'short_links' && (
        <div className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-display text-base font-bold">
              All Platform Short Links ({filteredLinks.length})
            </h3>
            <div className="relative w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="search"
                value={linkSearch}
                onChange={(e) => setLinkSearch(e.target.value)}
                placeholder="Search code, owner, or target..."
                className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#2a2342] text-slate-500">
                  <th className="py-2 pr-3 font-medium">Short Link</th>
                  <th className="py-2 pr-3 font-medium">Owner</th>
                  <th className="py-2 pr-3 font-medium">Target</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 pr-3 font-medium text-right">Clicks</th>
                  <th className="py-2 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#2a2342]">
                {filteredLinks.map((l) => (
                  <tr key={l.shortCode}>
                    <td className="py-2.5 pr-3 font-mono font-semibold text-[#3977FF]">
                      <a href={`/go/${l.shortCode}`} target="_blank" rel="noreferrer" className="hover:underline">
                        /go/{l.shortCode}
                      </a>
                    </td>
                    <td className="py-2.5 pr-3 truncate max-w-[160px] text-slate-500">
                      {l.ownerEmail || l.ownerId}
                    </td>
                    <td className="py-2.5 pr-3 truncate max-w-[220px]">{l.title || l.destinationUrl}</td>
                    <td className="py-2.5 pr-3 capitalize font-semibold">{l.status}</td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums">{l.totalClicks}</td>
                    <td className="py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {canWriteLinks && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingLink(l);
                                setEditTitle(l.title || '');
                                setEditDest(l.destinationUrl);
                                setEditStatus(l.status);
                              }}
                              aria-label={`Edit ${l.shortCode}`}
                              className="p-1.5 rounded border border-slate-200 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#120e1f]"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteAdminLink(l.shortCode)}
                              aria-label={`Delete ${l.shortCode}`}
                              className="p-1.5 rounded border border-slate-200 dark:border-[#2a2342] text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: File Management */}
      {!loading && tab === 'files' && (
        <div className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold">
                Uploaded File Vault ({filteredFiles.length})
              </h3>
              <p className="text-slate-500">
                Total Storage Used Across Users: <span className="font-mono font-semibold">{formatBytes(totalStorageBytes)}</span>
              </p>
            </div>
            <div className="relative w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="search"
                value={fileSearch}
                onChange={(e) => setFileSearch(e.target.value)}
                placeholder="Search file, /go/ code, or owner..."
                className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#2a2342] text-slate-500">
                  <th className="py-2 pr-3 font-medium">File &amp; Short Link</th>
                  <th className="py-2 pr-3 font-medium">Owner</th>
                  <th className="py-2 pr-3 font-medium">Size</th>
                  <th className="py-2 pr-3 font-medium">Scan / Status</th>
                  <th className="py-2 pr-3 font-medium text-right">Downloads</th>
                  <th className="py-2 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#2a2342]">
                {filteredFiles.map((f) => (
                  <tr key={f.fileId}>
                    <td className="py-2.5 pr-3">
                      <p className="font-semibold truncate max-w-[200px]">{f.originalName}</p>
                      <a href={`/go/${f.shortCode}`} target="_blank" rel="noreferrer" className="font-mono text-[#3977FF] hover:underline">
                        /go/{f.shortCode}
                      </a>
                    </td>
                    <td className="py-2.5 pr-3 truncate max-w-[160px] text-slate-500">{f.ownerEmail || f.ownerId}</td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums">{formatBytes(f.sizeBytes)}</td>
                    <td className="py-2.5 pr-3 capitalize">
                      {f.scanStatus} · {f.status}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums">{f.downloadCount}</td>
                    <td className="py-2.5 text-right">
                      {canWriteUploads && (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              void onModerateUpload(
                                f.shortCode,
                                f.status === 'active'
                                  ? 'quarantine'
                                  : f.status === 'disabled'
                                    ? 'enable'
                                    : 'approve_safe'
                              )
                            }
                            className="px-2.5 py-1 rounded border border-slate-300 dark:border-[#2a2342]"
                          >
                            {f.status === 'active' ? 'Quarantine' : 'Approve'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void onModerateUpload(f.shortCode, 'delete')}
                            className="px-2.5 py-1 rounded border border-rose-300 text-rose-600"
                          >
                            Delete
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: Advertisements */}
      {!loading && tab === 'ads' && (
        <AdminSiteAdsManager
          canWrite={canWriteRedirect}
          initialAds={ads}
          onChanged={(nextAds) => setAds(nextAds)}
        />
      )}

      {/* TAB 6: Redirect Analytics */}
      {!loading && tab === 'analytics' && analytics && (
        <div className="space-y-6 text-xs">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5">
              <p className="text-slate-500">Total Funnel Starts</p>
              <p className="font-mono text-2xl font-bold tabular-nums mt-1">{analytics.totalStarts}</p>
              <p className="text-[11px] text-slate-500 mt-1">{analytics.todayStarts} Today</p>
            </div>
            <div className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5">
              <p className="text-slate-500">Completed All Steps</p>
              <p className="font-mono text-2xl font-bold tabular-nums text-emerald-600 mt-1">
                {analytics.totalCompletions}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">{analytics.todayCompletions} Today</p>
            </div>
            <div className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5">
              <p className="text-slate-500">Completion Rate</p>
              <p className="font-mono text-2xl font-bold tabular-nums text-[#7c3aed] mt-1">
                {analytics.completionRatePct}%
              </p>
              <p className="text-[11px] text-slate-500 mt-1">Server-verified sessions</p>
            </div>
            <div className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5">
              <p className="text-slate-500">Final File Downloads</p>
              <p className="font-mono text-2xl font-bold tabular-nums text-[#3977ff] mt-1">
                {analytics.totalDownloads}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">{analytics.todayDownloads} Today</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-5 space-y-3">
              <h3 className="font-display text-sm font-bold">Step 1–8 Funnel Drop-Off</h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.stepFunnel} margin={{ top: 10, right: 10, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.15} />
                    <XAxis dataKey="stepNumber" tickFormatter={(v) => `S${v}`} tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="reachedCount" name="Visitors Reached" fill="#7c3aed" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-5 space-y-3">
              <h3 className="font-display text-sm font-bold">Daily Funnel Completions &amp; Downloads</h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.dailySeries} margin={{ top: 10, right: 10, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.15} />
                    <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="starts" name="Starts" fill="#3977ff" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                    <Bar dataKey="completions" name="Completions" fill="#16a36a" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                    <Bar dataKey="downloads" name="Downloads" fill="#8a2be2" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Admin Edit Short Link Modal */}
      {editingLink && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 text-xs">
          <form
            onSubmit={handleSaveAdminLinkEdit}
            className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-6 max-w-md w-full space-y-4"
          >
            <h3 className="font-display text-base font-bold">Edit Short Link /go/{editingLink.shortCode}</h3>
            <div>
              <label className="block font-medium mb-1">Title</label>
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
              />
            </div>
            {!editingLink.destinationUrl.startsWith('/download/') && (
              <div>
                <label className="block font-medium mb-1">Destination URL</label>
                <input
                  type="url"
                  required
                  value={editDest}
                  onChange={(e) => setEditDest(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                />
              </div>
            )}
            <div>
              <label className="block font-medium mb-1">Status</label>
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as typeof editStatus)}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
              >
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="disabled">Disabled</option>
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingLink(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-[#2a2342]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-4 py-2 rounded-lg bg-[#3977ff] text-white font-semibold"
              >
                <Check className="w-3.5 h-3.5" /> Save
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
