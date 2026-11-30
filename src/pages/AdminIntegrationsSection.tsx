import React, { useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Copy,
  FlaskConical,
  KeyRound,
  Plus,
  Power,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  INTEGRATION_CATEGORIES,
  INTEGRATION_PROVIDER_CATALOG,
  findProviderSpec,
} from '../lib/core/integrationCatalog';
import { useToast } from '../components/ToastProvider';
import { AdminGoogleOAuthCard } from '../components/admin/AdminGoogleOAuthCard';
import { useAuth } from '../lib/authContext';
import { apiFetch } from '../lib/sessionMemory';
import type {
  IntegrationCategoryId,
  IntegrationConfigSummary,
  IntegrationHealthLog,
} from '../types/linkearn';

export function AdminIntegrationsSection({
  integrations,
  healthLogs = [],
  canWrite = true,
  authHeaders,
  onReload,
}: {
  integrations: IntegrationConfigSummary[];
  healthLogs?: IntegrationHealthLog[];
  canWrite?: boolean;
  authHeaders: () => Promise<Record<string, string>>;
  onReload: () => Promise<void>;
}) {
  const { pushToast } = useToast();
  const { refreshPublicSettings } = useAuth();

  const [selectedCategory, setSelectedCategory] = useState<IntegrationCategoryId | 'all'>('all');
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [providerId, setProviderId] = useState<string>('cloudflare_r2');
  const [name, setName] = useState<string>('Cloudflare R2 Primary');
  const [enabled, setEnabled] = useState<boolean>(true);
  const [environment, setEnvironment] = useState<'test' | 'live'>('test');
  const [publicConfig, setPublicConfig] = useState<Record<string, string>>({});
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Secret rotation modal state
  const [rotateTarget, setRotateTarget] = useState<IntegrationConfigSummary | null>(null);
  const [rotateValues, setRotateValues] = useState<Record<string, string>>({});
  const [autoGenerateKeys, setAutoGenerateKeys] = useState<Record<string, boolean>>({});
  const [rotating, setRotating] = useState(false);

  const spec = findProviderSpec(providerId) || INTEGRATION_PROVIDER_CATALOG[0];

  const handleProviderChange = (nextProviderId: string) => {
    const nextSpec = findProviderSpec(nextProviderId);
    setEditingId(undefined);
    setProviderId(nextProviderId);
    setName(nextSpec?.name || nextProviderId);
    setPublicConfig({});
    setSecrets({});
  };

  const handleLoadForEdit = (item: IntegrationConfigSummary) => {
    setEditingId(item.id);
    setProviderId(item.providerId);
    setName(item.name);
    setEnabled(item.enabled);
    setEnvironment(item.environment);
    setPublicConfig({ ...item.publicConfig });
    setSecrets({});
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) {
      pushToast('Current admin role is read-only for integrations.', 'error');
      return;
    }
    setSaving(true);
    try {
      const headers = await authHeaders();
      const res = await apiFetch('/api/admin/integrations', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          id: editingId,
          category: spec.category,
          providerId: spec.providerId,
          name: name.trim() || spec.name,
          enabled,
          environment,
          publicConfig,
          secrets,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save integration');
      pushToast(`Saved ${spec.name} integration (secrets encrypted with AES-256-GCM).`, 'success');
      setEditingId(undefined);
      setSecrets({});
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to save integration.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (item: IntegrationConfigSummary) => {
    if (!canWrite) {
      pushToast('Current admin role is read-only for integrations.', 'error');
      return;
    }
    setTogglingId(item.id);
    try {
      const headers = await authHeaders();
      const res = await apiFetch(`/api/admin/integrations/${item.id}/toggle`, {
        method: 'PATCH',
        headers: { ...headers, 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ enabled: !item.enabled }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Toggle failed');
      pushToast(
        `${item.name} ${!item.enabled ? 'enabled' : 'disabled'}.`,
        !item.enabled ? 'success' : 'info'
      );
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to toggle integration.', 'error');
    } finally {
      setTogglingId(null);
    }
  };

  const openRotateModal = (item: IntegrationConfigSummary) => {
    setRotateTarget(item);
    setRotateValues({});
    setAutoGenerateKeys({});
  };

  const handleRotateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rotateTarget) return;
    setRotating(true);
    try {
      const headers = await authHeaders();
      const autoList = Object.entries(autoGenerateKeys)
        .filter(([, checked]) => checked)
        .map(([k]) => k);
      const res = await apiFetch(`/api/admin/integrations/${rotateTarget.id}/rotate`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          secrets: rotateValues,
          autoGenerateKeys: autoList,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Secret rotation failed');
      pushToast(`Rotated encrypted secrets for ${rotateTarget.name}.`, 'success');
      setRotateTarget(null);
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Secret rotation failed.', 'error');
    } finally {
      setRotating(false);
    }
  };

  const handleTest = async (id: string) => {
    setTestingId(id);
    try {
      const headers = await authHeaders();
      const res = await apiFetch(`/api/admin/integrations/${id}/test`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({}),
      });
      const data = await res.json();
      pushToast(
        `${data.detail || (data.ok ? 'Connection test passed' : 'Connection test failed')}${
          data.latencyMs ? ` (${data.latencyMs}ms)` : ''
        }`,
        data.ok ? 'success' : 'error'
      );
      await onReload();
    } catch {
      pushToast('Connection test failed due to network error.', 'error');
    } finally {
      setTestingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    if (!canWrite) {
      pushToast('Current admin role is read-only for integrations.', 'error');
      return;
    }
    try {
      const headers = await authHeaders();
      const res = await apiFetch(`/api/admin/integrations/${id}`, {
        method: 'DELETE',
        headers,
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Delete failed');
      pushToast('Integration removed.', 'info');
      await onReload();
    } catch {
      pushToast('Failed to delete integration.', 'error');
    }
  };

  const visibleIntegrations =
    selectedCategory === 'all'
      ? integrations
      : integrations.filter((i) => i.category === selectedCategory);

  const rotateSpec = rotateTarget ? findProviderSpec(rotateTarget.providerId) : undefined;
  const rotateSecretFields = rotateSpec?.fields.filter((f) => f.isSecret) || [];

  return (
    <div className="space-y-6">
      <div className="le-highlight-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-[#F5F7FF]">
              Centralized API &amp; Integration Control Center
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Configure ad providers, cloud storage, email/SMTP, UPI payment gateways, analytics, security &amp; webhooks. All secrets are encrypted server-side with AES-256-GCM and masked after save.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#16A36A]/15 text-[#16A36A] text-xs font-semibold">
            <ShieldCheck className="w-3.5 h-3.5" />
            AES-256-GCM Vault Active
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
              selectedCategory === 'all'
                ? 'bg-[#3977FF] text-white'
                : 'bg-slate-100 dark:bg-[#120e1f] text-slate-600 dark:text-slate-300'
            }`}
          >
            All ({integrations.length})
          </button>
          {INTEGRATION_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                selectedCategory === cat.id
                  ? 'bg-[#3977FF] text-white'
                  : 'bg-slate-100 dark:bg-[#120e1f] text-slate-600 dark:text-slate-300'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {!canWrite && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl p-4 text-xs text-amber-800 dark:text-amber-300">
          Read-only access: your assigned admin role can inspect configured providers and health diagnostics, while creating, editing, rotating secrets, and deleting integrations require write permissions.
        </div>
      )}

      {/* No-Code Google OAuth Settings Card */}
      <AdminGoogleOAuthCard
        canWrite={canWrite}
        onSaved={async () => {
          await Promise.all([refreshPublicSettings(), onReload()]);
        }}
      />

      {/* Dynamic Provider-Specific Form */}
      {canWrite && (
        <form
          onSubmit={handleSave}
          className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Plus className="w-4 h-4 text-[#3977FF]" />
              {editingId ? `Edit Integration: ${name}` : 'Configure Provider Integration'}
            </h3>
            {editingId && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(undefined);
                  setPublicConfig({});
                  setSecrets({});
                }}
                className="text-xs text-slate-500 hover:underline"
              >
                Cancel Edit
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div>
              <label htmlFor="int-provider" className="block font-medium mb-1">Provider</label>
              <select
                id="int-provider"
                value={providerId}
                disabled={Boolean(editingId)}
                onChange={(e) => handleProviderChange(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
              >
                {INTEGRATION_PROVIDER_CATALOG.map((p) => (
                  <option key={p.providerId} value={p.providerId}>
                    {p.name} ({p.category.replace('_', ' ')})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="int-display-name" className="block font-medium mb-1">Display Label</label>
              <input
                id="int-display-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="int-environment" className="block font-medium mb-1">Environment</label>
                <select
                  id="int-environment"
                  value={environment}
                  onChange={(e) => setEnvironment(e.target.value as 'test' | 'live')}
                  className="w-full h-9 px-2 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                >
                  <option value="test">Test / Sandbox</option>
                  <option value="live">Live / Production</option>
                </select>
              </div>
              <label className="flex items-center gap-2 pt-5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                />
                <span className="font-medium">Enabled</span>
              </label>
            </div>
          </div>

          <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342] text-xs text-slate-600 dark:text-slate-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <p className="font-semibold text-slate-900 dark:text-white">{spec.description}</p>
              <p className="mt-0.5 text-slate-500">{spec.docsNote}</p>
            </div>
            {spec.category === 'ad_providers' && (
              <div className="flex items-center gap-2 shrink-0">
                {spec.providerId === 'google_adsense' ? (
                  <a
                    href="/ads.txt"
                    target="_blank"
                    rel="noreferrer"
                    className="px-2.5 py-1 rounded bg-[#3977FF]/15 text-[#3977FF] font-mono text-[11px] hover:underline"
                  >
                    Preview /ads.txt
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      const cbUrl = `${window.location.origin}/api/webhooks/ad-partner/${spec.providerId}`;
                      void navigator.clipboard.writeText(cbUrl);
                      pushToast(`Copied S2S Callback URL: ${cbUrl}`, 'success');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#8157FF]/15 text-[#8157FF] font-mono text-[11px]"
                  >
                    <Copy className="w-3 h-3" /> Copy S2S Callback URL
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            {spec.fields.map((field) => (
              <div key={field.key}>
                <label htmlFor={`int-field-${field.key}`} className="flex items-center justify-between font-medium mb-1">
                  <span>
                    {field.label}
                    {field.required && !editingId ? ' *' : ''}
                  </span>
                  {field.isSecret && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-[#8157FF]">
                      <KeyRound className="w-3 h-3" /> Encrypted Secret
                    </span>
                  )}
                </label>

                {field.type === 'select' && field.options ? (
                  <select
                    id={`int-field-${field.key}`}
                    value={publicConfig[field.key] || field.options[0] || ''}
                    onChange={(e) =>
                      setPublicConfig((prev) => ({ ...prev, [field.key]: e.target.value }))
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                  >
                    {field.options.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id={`int-field-${field.key}`}
                    type={field.isSecret ? 'password' : field.type === 'url' ? 'url' : 'text'}
                    required={field.required && !editingId}
                    placeholder={
                      editingId && field.isSecret
                        ? 'Leave blank to keep existing secret'
                        : field.placeholder || ''
                    }
                    value={field.isSecret ? secrets[field.key] || '' : publicConfig[field.key] || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (field.isSecret) {
                        setSecrets((prev) => ({ ...prev, [field.key]: val }));
                      } else {
                        setPublicConfig((prev) => ({ ...prev, [field.key]: val }));
                      }
                    }}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
                  />
                )}
              </div>
            ))}
          </div>

          <button
            type="submit"
            disabled={saving}
            className="le-btn-shine px-5 py-2 rounded-lg bg-[#3977FF] hover:bg-[#2B64E8] disabled:opacity-50 text-white text-xs font-semibold"
          >
            {saving ? 'Encrypting & Saving...' : editingId ? 'Update Integration' : 'Save Encrypted Integration'}
          </button>
        </form>
      )}

      {/* Saved Integrations List */}
      <div className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 space-y-3">
        <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
          Configured Integrations ({visibleIntegrations.length})
        </h3>
        {visibleIntegrations.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">
            No integrations saved in this category yet. Use the form above to add a provider.
          </p>
        ) : (
          <div className="space-y-3">
            {visibleIntegrations.map((item) => (
              <div
                key={item.id}
                className="p-4 rounded-xl border border-slate-200 dark:border-[#2a2342] bg-slate-50/70 dark:bg-[#120e1f] flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-sm text-slate-900 dark:text-white">{item.name}</span>
                    <span className="px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-800 font-mono text-[11px]">
                      {item.providerId}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#3977FF]/15 text-[#3977FF] font-semibold uppercase text-[11px]">
                      {item.environment}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded font-semibold text-[11px] ${
                        item.enabled
                          ? 'bg-[#16A36A]/15 text-[#16A36A]'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                      }`}
                    >
                      {item.enabled ? 'Enabled' : 'Disabled'}
                    </span>
                  </div>

                  {Object.keys(item.publicConfig).length > 0 && (
                    <div className="flex flex-wrap gap-3 text-[11px] text-slate-600 dark:text-slate-400">
                      {Object.entries(item.publicConfig)
                        .filter(([, v]) => Boolean(v))
                        .map(([k, v]) => (
                          <span key={k}>
                            <strong className="font-medium">{k}:</strong> <span className="font-mono">{v}</span>
                          </span>
                        ))}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-3 text-[11px] text-slate-500 font-mono">
                    {Object.entries(item.maskedSecrets).map(([k, v]) => (
                      <span key={k}>
                        {k}: {v}
                      </span>
                    ))}
                  </div>

                  <div className="flex items-center gap-2 text-[11px]">
                    {item.lastTestStatus === 'ok' ? (
                      <span className="inline-flex items-center gap-1 text-[#16A36A]">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Verified {item.lastTestedAt?.slice(0, 19)}
                      </span>
                    ) : item.lastTestStatus === 'error' ? (
                      <span className="inline-flex items-center gap-1 text-[#E05252]">
                        <XCircle className="w-3.5 h-3.5" /> {item.lastError || 'Test failed'}
                      </span>
                    ) : (
                      <span className="text-slate-400">Not tested yet</span>
                    )}
                  </div>
                </div>

                {canWrite && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={togglingId === item.id}
                      onClick={() => void handleToggle(item)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border font-medium ${
                        item.enabled
                          ? 'border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300'
                          : 'border-[#16A36A] text-[#16A36A]'
                      }`}
                    >
                      <Power className="w-3.5 h-3.5" />
                      {item.enabled ? 'Disable' : 'Enable'}
                    </button>
                    <button
                      type="button"
                      disabled={testingId === item.id}
                      onClick={() => void handleTest(item.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#3977FF] text-white font-semibold disabled:opacity-50"
                    >
                      <FlaskConical className="w-3.5 h-3.5" />
                      {testingId === item.id ? 'Testing...' : 'Test Connection'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openRotateModal(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#8157FF]/40 text-[#8157FF] dark:text-[#B59CFF] font-medium"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Rotate Secret
                    </button>
                    <button
                      type="button"
                      onClick={() => handleLoadForEdit(item)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-[#2a2342] font-medium"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(item.id)}
                      className="p-1.5 rounded-lg border border-slate-300 dark:border-[#2a2342] text-[#E05252]"
                      title="Delete Integration"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Integration Health Check Logs */}
      <div className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 space-y-3 text-xs">
        <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Activity className="w-4 h-4 text-[#3977FF]" />
          Integration Health &amp; Connection Logs ({healthLogs.length})
        </h3>
        {healthLogs.length === 0 ? (
          <p className="text-slate-500 py-4 text-center">
            Run &ldquo;Test Connection&rdquo; on any provider to record live health diagnostics.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#2a2342] text-slate-500">
                  <th className="py-2 pr-3">Provider</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Latency</th>
                  <th className="py-2 pr-3">Details</th>
                  <th className="py-2">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {healthLogs.slice(0, 15).map((log) => (
                  <tr key={log.logId}>
                    <td className="py-2 pr-3 font-mono font-semibold">{log.providerId}</td>
                    <td className="py-2 pr-3">
                      <span className={log.ok ? 'text-[#16A36A] font-semibold' : 'text-[#E05252] font-semibold'}>
                        {log.ok ? 'HEALTHY' : 'ERROR'}
                      </span>
                    </td>
                    <td className="py-2 pr-3 font-mono tabular-nums">{log.latencyMs}ms</td>
                    <td className="py-2 pr-3 text-slate-600 dark:text-slate-300">{log.detail}</td>
                    <td className="py-2 font-mono text-[11px] text-slate-500">{log.createdAt.slice(0, 19)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Secure Secret Rotation Modal */}
      {rotateTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleRotateSubmit}
            className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 max-w-md w-full space-y-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold flex items-center gap-2">
                <RefreshCw className="w-4 h-4 text-[#8157FF]" />
                Rotate Encrypted Secrets · {rotateTarget.name}
              </h3>
              <button type="button" onClick={() => setRotateTarget(null)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <p className="text-slate-500">
              Old secrets are permanently overwritten with AES-256-GCM ciphertexts and masked.
            </p>
            {rotateSecretFields.length === 0 ? (
              <p className="text-slate-500">This provider has no secret key fields.</p>
            ) : (
              rotateSecretFields.map((field) => (
                <div key={field.key} className="space-y-1.5 p-3 rounded-lg bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342]">
                  <div className="flex items-center justify-between">
                    <label className="font-semibold">{field.label}</label>
                    <label className="flex items-center gap-1.5 cursor-pointer text-[#8157FF]">
                      <input
                        type="checkbox"
                        checked={Boolean(autoGenerateKeys[field.key])}
                        onChange={(e) =>
                          setAutoGenerateKeys((prev) => ({ ...prev, [field.key]: e.target.checked }))
                        }
                      />
                      <span>Auto-generate key</span>
                    </label>
                  </div>
                  {!autoGenerateKeys[field.key] && (
                    <input
                      type="password"
                      minLength={8}
                      placeholder={`Current: ${rotateTarget.maskedSecrets[field.key] || 'none'} (enter new 8+ chars)`}
                      value={rotateValues[field.key] || ''}
                      onChange={(e) =>
                        setRotateValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                      }
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-white dark:bg-[#1a1528] font-mono"
                    />
                  )}
                </div>
              ))
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRotateTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-[#2a2342]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={rotating}
                className="px-4 py-2 rounded-lg bg-[#8157FF] text-white font-semibold disabled:opacity-50"
              >
                {rotating ? 'Rotating...' : 'Rotate Secrets Now'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
