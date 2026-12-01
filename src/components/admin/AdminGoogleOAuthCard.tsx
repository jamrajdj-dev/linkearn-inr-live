import React, { useEffect, useState } from 'react';
import { Check, CheckCircle2, Copy, Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react';
import { useToast } from '../ToastProvider';
import { apiFetch } from '../../lib/sessionMemory';
import type { GoogleOAuthAdminView } from '../../types/linkearn';

export function AdminGoogleOAuthCard({
  canWrite = true,
  onSaved,
}: {
  canWrite?: boolean;
  onSaved?: () => Promise<void> | void;
}) {
  const { pushToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [meta, setMeta] = useState<GoogleOAuthAdminView | null>(null);
  const [copiedUri, setCopiedUri] = useState(false);

  const redirectUri =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/auth/google/callback`
      : '/api/auth/google/callback';

  const loadConfig = async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/admin/google-oauth', { credentials: 'include' });
      if (!res.ok) return;
      const data = await res.json();
      const cfg = (data?.googleOAuth || data?.config) as GoogleOAuthAdminView | undefined;
      if (cfg) {
        setMeta(cfg);
        setClientId(cfg.clientId || '');
        setEnabled(cfg.configured ? Boolean(cfg.enabled) : true);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadConfig();
  }, []);

  const handleCopyRedirectUri = async () => {
    try {
      await navigator.clipboard.writeText(redirectUri);
      setCopiedUri(true);
      pushToast('Authorized Redirect URI copied to clipboard.', 'success');
      setTimeout(() => setCopiedUri(false), 1800);
    } catch {
      pushToast('Unable to copy automatically; please select and copy the URI.', 'info');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) {
      pushToast('Current admin role is read-only for authentication settings.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        clientId: clientId.trim(),
        enabled,
      };
      if (clientSecret.trim()) {
        payload.clientSecret = clientSecret.trim();
      }
      const res = await apiFetch('/api/admin/google-oauth', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        pushToast(data.error || 'Could not save Google OAuth settings.', 'error');
        return;
      }
      const cfg = (data?.googleOAuth || data?.config) as GoogleOAuthAdminView | undefined;
      if (cfg) {
        setMeta(cfg);
        setClientId(cfg.clientId || '');
        setEnabled(Boolean(cfg.enabled));
      }
      setClientSecret('');
      pushToast('Google OAuth settings saved cleanly.', 'success');
      await onSaved?.();
    } catch {
      pushToast('Network error saving Google OAuth settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const isCustomOAuthReady = Boolean(meta?.hasClientSecret && clientId.trim());

  return (
    <form
      onSubmit={handleSave}
      className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 space-y-5 text-xs"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-[#f5f7ff] flex items-center gap-2">
            <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
              />
            </svg>
            <span>No-Code Google OAuth (&ldquo;Continue with Google&rdquo;)</span>
          </h2>
          <p className="mt-1 text-slate-500 dark:text-[#8b849b]">
            Enter your Google Cloud OAuth 2.0 Client ID and Client Secret directly from this panel so users can sign up and log in with Google without editing code or server environment files.
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded font-semibold ${
            !enabled
              ? 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              : isCustomOAuthReady
              ? 'bg-[#16A36A]/15 text-[#16A36A]'
              : 'bg-[#3977FF]/15 text-[#3977FF]'
          }`}
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          {!enabled
            ? 'Continue with Google Disabled'
            : isCustomOAuthReady
            ? 'Custom Google OAuth Active'
            : 'Enabled (Default Fallback)'}
        </span>
      </div>

      {/* Authorized Redirect URI Box */}
      <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="google-oauth-redirect-uri"
            className="font-semibold text-slate-900 dark:text-white"
          >
            Authorized Redirect URI (Paste into Google Cloud Console)
          </label>
          <span className="text-[11px] text-slate-500 dark:text-[#8b849b]">Read-only</span>
        </div>
        <div className="flex items-center gap-2">
          <input
            id="google-oauth-redirect-uri"
            type="text"
            readOnly
            value={redirectUri}
            onFocus={(e) => e.currentTarget.select()}
            className="flex-1 h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-white dark:bg-[#1a1528] font-mono text-[11px] text-slate-700 dark:text-slate-200 select-all"
          />
          <button
            type="button"
            onClick={() => void handleCopyRedirectUri()}
            className="h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-white dark:bg-[#1a1528] hover:border-[#8a2be2]/50 font-semibold inline-flex items-center gap-1.5 shrink-0"
          >
            {copiedUri ? <Check className="w-3.5 h-3.5 text-[#16a36a]" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedUri ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
        <p className="text-[11px] text-slate-500 dark:text-[#8b849b]">
          For persistent auto-setup across ephemeral cloud redeploys (e.g. Render), you can also set{' '}
          <code className="font-mono">GOOGLE_OAUTH_CLIENT_ID</code> and{' '}
          <code className="font-mono">GOOGLE_OAUTH_CLIENT_SECRET</code> in your host environment variables.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label htmlFor="google-oauth-client-id" className="block font-medium mb-1">
            Google OAuth Client ID
          </label>
          <input
            id="google-oauth-client-id"
            type="text"
            disabled={loading || !canWrite}
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
            placeholder="1234567890-abcdefg.apps.googleusercontent.com"
            className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono"
          />
        </div>

        <div>
          <label
            htmlFor="google-oauth-client-secret"
            className="flex items-center justify-between font-medium mb-1"
          >
            <span>Google OAuth Client Secret</span>
            {meta?.hasClientSecret && (
              <span className="inline-flex items-center gap-1 text-[11px] text-[#16A36A] font-mono">
                <ShieldCheck className="w-3 h-3" /> Encrypted ({meta.maskedClientSecret})
              </span>
            )}
          </label>
          <div className="flex items-center h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]">
            <input
              id="google-oauth-client-secret"
              type={showSecret ? 'text' : 'password'}
              disabled={loading || !canWrite}
              value={clientSecret}
              onChange={(e) => setClientSecret(e.target.value)}
              placeholder={
                meta?.hasClientSecret
                  ? 'Leave blank to keep saved encrypted secret'
                  : 'GOCSPX-xxxxxxxxxxxxxxxxxxxx'
              }
              className="w-full bg-transparent font-mono focus:outline-none"
            />
            <button
              type="button"
              aria-label={showSecret ? 'Hide client secret' : 'Show client secret'}
              onClick={() => setShowSecret((v) => !v)}
              className="ml-2 text-slate-400 hover:text-slate-700 dark:hover:text-white"
            >
              {showSecret ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 pt-1 border-t border-slate-200 dark:border-[#2a2342]">
        <div className="flex items-center gap-3 pt-2">
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label="Enable or Disable Continue with Google"
            disabled={loading || !canWrite}
            onClick={() => setEnabled((prev) => !prev)}
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
              enabled ? 'bg-[#16A36A]' : 'bg-slate-300 dark:bg-[#2a2342]'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                enabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
          <div>
            <p className="font-semibold text-slate-900 dark:text-white">
              Enable &ldquo;Continue with Google&rdquo; on Login &amp; Sign Up
            </p>
            <p className="text-[11px] text-slate-500 dark:text-[#8b849b]">
              Turn off anytime to hide Google login buttons across public auth screens.
            </p>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving || loading || !canWrite}
          className="le-btn-shine px-5 h-9 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] hover:opacity-95 disabled:opacity-50 text-white font-semibold"
        >
          {saving ? 'Encrypting & Saving...' : 'Save Google Auth Settings'}
        </button>
      </div>
    </form>
  );
}
