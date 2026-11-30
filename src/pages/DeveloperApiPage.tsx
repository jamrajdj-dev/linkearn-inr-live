import React, { useCallback, useEffect, useState } from 'react';
import { Check, Code2, Copy, ExternalLink, KeyRound, RefreshCw, ShieldAlert, Trash2 } from 'lucide-react';
import { useAuth } from '../lib/authContext';
import { MotionCard } from '../components/PageMotion';
import { useToast } from '../components/ToastProvider';
import { AppLink } from '../lib/router';

interface ApiShortLinkSummary {
  shortCode: string;
  destinationUrl: string;
  title: string;
  status: string;
  createdAt: string;
}

export function DeveloperApiPage() {
  const { getIdToken } = useAuth();
  const { pushToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [mutating, setMutating] = useState(false);
  const [token, setToken] = useState<string>('');
  const [maskedToken, setMaskedToken] = useState<string>('');
  const [createdAt, setCreatedAt] = useState<string>('');
  const [lastUsedAt, setLastUsedAt] = useState<string>('');
  const [recentApiLinks, setRecentApiLinks] = useState<ApiShortLinkSummary[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://your-linkearn-domain.com';

  const authHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const idToken = await getIdToken();
    return idToken ? { Authorization: `Bearer ${idToken}` } : {};
  }, [getIdToken]);

  const loadKeyState = useCallback(
    async (initIfMissing = false) => {
      try {
        const headers = await authHeaders();
        const res = await fetch(`/api/developer/key${initIfMissing ? '?init=1' : ''}`, {
          headers,
          credentials: 'include',
        });
        const data = await res.json();
        if (res.ok) {
          setToken(data.exists && data.token ? data.token : '');
          setMaskedToken(data.exists && data.maskedToken ? data.maskedToken : '');
          setCreatedAt(data.createdAt || '');
          setLastUsedAt(data.lastUsedAt || '');
          setRecentApiLinks(Array.isArray(data.recentApiLinks) ? data.recentApiLinks : []);
        }
      } catch {
        // Keep empty state cleanly
      } finally {
        setLoading(false);
      }
    },
    [authHeaders]
  );

  useEffect(() => {
    void loadKeyState(true);
  }, [loadKeyState]);

  const handleRotateKey = async () => {
    setMutating(true);
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/developer/key', {
        method: 'POST',
        headers,
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) {
        pushToast(data.error || 'Could not generate API key.', 'error');
        return;
      }
      setToken(data.token || '');
      setMaskedToken(data.maskedToken || '');
      setCreatedAt(data.createdAt || '');
      pushToast('Personal API secret generated and encrypted in vault.', 'success');
    } finally {
      setMutating(false);
    }
  };

  const handleRevokeKey = async () => {
    setMutating(true);
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/developer/key', {
        method: 'DELETE',
        headers,
        credentials: 'include',
      });
      if (res.ok) {
        setToken('');
        setMaskedToken('');
        setCreatedAt('');
        setLastUsedAt('');
        pushToast('Personal API secret revoked immediately.', 'info');
      } else {
        pushToast('Unable to revoke API secret.', 'error');
      }
    } finally {
      setMutating(false);
    }
  };

  const copyText = async (id: string, value: string, label: string) => {
    if (!value) {
      pushToast('Generate an active API secret first.', 'error');
      return;
    }
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      pushToast(`${label} copied to clipboard.`, 'success');
      window.setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1800);
    } catch {
      pushToast('Clipboard access blocked by browser.', 'error');
    }
  };

  const displayToken = token || 'YOUR_API_KEY';
  const endpointExample = `${origin}/api?api=${displayToken}&url=https://example.com`;
  const nodeSnippet = `const apiToken = "${displayToken}";
const targetUrl = encodeURIComponent("https://example.com");

fetch(\`${origin}/api?api=\${apiToken}&url=\${targetUrl}\`)
  .then((res) => res.json())
  .then((data) => console.log(data));`;

  const phpSnippet = `$apiToken = "${displayToken}";
$targetUrl = urlencode("https://example.com");
$apiUrl = "${origin}/api?api={$apiToken}&url={$targetUrl}";

$response = file_get_contents($apiUrl);
$data = json_decode($response, true);`;

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <div className="flex items-center gap-2.5">
          <Code2 className="w-5 h-5 text-[#7c3aed] dark:text-[#8a2be2]" />
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-[#f5f7ff]">
            Developer REST API
          </h2>
        </div>
        <p className="text-xs text-slate-600 dark:text-[#8b849b]">
          Automate short link creation and Telegram/webhook integrations using your personal authenticated endpoint.
        </p>
      </div>

      {/* Personal Authentication Secret */}
      <MotionCard delay={0.04} highlight className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-[#8b849b]">
            <KeyRound className="w-4 h-4 text-[#7c3aed] dark:text-[#8a2be2]" />
            <span>Personal Authentication Secret</span>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#dc2626] dark:text-[#e74c3c]">
            <ShieldAlert className="w-3.5 h-3.5" />
            Keep Confidential
          </span>
        </div>

        {loading ? (
          <div className="h-11 rounded-lg bg-slate-100 dark:bg-[#120e1f] animate-pulse" />
        ) : (
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              readOnly
              aria-label="Personal API Secret"
              value={token || 'No active API secret — generate a new key'}
              className="flex-1 h-11 px-3.5 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono text-xs text-slate-900 dark:text-[#f5f7ff]"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!token || mutating}
                onClick={() => void copyText('token', token, 'API secret')}
                className="le-btn-shine inline-flex items-center justify-center gap-1.5 px-4 h-11 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] hover:opacity-95 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap"
              >
                {copiedId === 'token' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedId === 'token' ? 'Copied' : 'Copy Secret'}</span>
              </button>
              <button
                type="button"
                disabled={mutating}
                onClick={() => void handleRotateKey()}
                className="inline-flex items-center justify-center gap-1.5 px-4 h-11 rounded-lg border border-slate-300 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#120e1f] text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${mutating ? 'animate-spin' : ''}`} />
                <span>{token ? 'Rotate Key' : 'Generate Key'}</span>
              </button>
              {token && (
                <button
                  type="button"
                  disabled={mutating}
                  onClick={() => void handleRevokeKey()}
                  className="inline-flex items-center justify-center gap-1.5 px-4 h-11 rounded-lg border border-rose-200 dark:border-[#e74c3c]/35 bg-rose-50 dark:bg-[#e74c3c]/10 text-[#dc2626] dark:text-[#e74c3c] text-xs font-semibold hover:bg-rose-100 dark:hover:bg-[#e74c3c]/20 whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Revoke</span>
                </button>
              )}
            </div>
          </div>
        )}

        {(maskedToken || createdAt) && (
          <p className="text-[11px] text-slate-500 dark:text-[#8b849b]">
            Active Key: <span className="font-mono">{maskedToken}</span>
            {createdAt ? ` · Issued ${new Date(createdAt).toLocaleDateString()}` : ''}
            {lastUsedAt ? ` · Last used ${new Date(lastUsedAt).toLocaleString()}` : ''}
          </p>
        )}
      </MotionCard>

      {/* Programmatic Endpoint + JSON Response */}
      <MotionCard delay={0.1} className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 space-y-5">
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-[#8b849b]">
              Programmatic Endpoint Request (GET / POST)
            </span>
            <button
              type="button"
              onClick={() => void copyText('endpoint', endpointExample, 'Endpoint URL')}
              className="text-xs font-medium text-[#7c3aed] dark:text-[#a855f7] hover:underline inline-flex items-center gap-1"
            >
              <Copy className="w-3 h-3" />
              Copy URL
            </button>
          </div>
          <div className="rounded-lg bg-[#0d1117] border border-slate-800 dark:border-[#2a2342] p-4 font-mono text-xs text-slate-200 overflow-x-auto">
            <span className="text-emerald-400">{origin}/api?api=</span>
            <span className="text-sky-300">{displayToken}</span>
            <span className="text-emerald-400">&amp;url=</span>
            <span>https://example.com</span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-[#8b849b]">
            Also accepts optional <code className="font-mono">&amp;alias=custom-name</code> and{' '}
            <code className="font-mono">&amp;title=Campaign</code> parameters, or{' '}
            <code className="font-mono">POST /api/v1/shorten</code> with JSON body.
          </p>
        </div>

        <div className="space-y-2">
          <span className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-[#8b849b]">
            Standard JSON Schema Output
          </span>
          <div className="rounded-lg bg-[#0a0e17] border border-slate-800 dark:border-[#2a2342] p-4 space-y-2.5 overflow-x-auto">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#ff5f56]" />
              <span className="w-2.5 h-2.5 rounded-full bg-[#ffbd2e]" />
              <span className="w-2.5 h-2.5 rounded-full bg-[#27c93f]" />
            </div>
            <pre className="font-mono text-xs text-sky-200 leading-relaxed m-0">{`{
  "status": "success",
  "shortCode": "x7k9m2p",
  "shortenedUrl": "${origin}/r/x7k9m2p",
  "destinationUrl": "https://example.com/",
  "message": "URL shortened successfully"
}`}</pre>
          </div>
        </div>
      </MotionCard>

      {/* Node.js & PHP Snippets */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <MotionCard delay={0.15} className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-[#8b849b]">
              Node.js / JavaScript
            </span>
            <button
              type="button"
              onClick={() => void copyText('node', nodeSnippet, 'Node.js snippet')}
              className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-[#2a2342] text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-[#120e1f]"
            >
              {copiedId === 'node' ? 'Copied' : 'Copy'}
            </button>
          </div>
          <pre className="rounded-lg bg-[#0d1117] border border-slate-800 dark:border-[#2a2342] p-4 font-mono text-xs text-slate-200 overflow-x-auto leading-relaxed">
            {nodeSnippet}
          </pre>
        </MotionCard>

        <MotionCard delay={0.19} className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-[#8b849b]">
              PHP Backend
            </span>
            <button
              type="button"
              onClick={() => void copyText('php', phpSnippet, 'PHP snippet')}
              className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-[#2a2342] text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-[#120e1f]"
            >
              {copiedId === 'php' ? 'Copied' : 'Copy'}
            </button>
          </div>
          <pre className="rounded-lg bg-[#0d1117] border border-slate-800 dark:border-[#2a2342] p-4 font-mono text-xs text-slate-200 overflow-x-auto leading-relaxed">
            {phpSnippet}
          </pre>
        </MotionCard>
      </div>

      {/* Recent API Links */}
      {recentApiLinks.length > 0 && (
        <MotionCard delay={0.23} className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 space-y-4">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-[#f5f7ff]">
            Recent Links Created via REST API
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#2a2342] text-slate-500 dark:text-[#8b849b]">
                  <th className="py-2 pr-3 font-medium">Short URL</th>
                  <th className="py-2 pr-3 font-medium">Destination</th>
                  <th className="py-2 pr-3 font-medium">Created</th>
                  <th className="py-2 font-medium text-right">Open</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#2a2342]">
                {recentApiLinks.map((item) => (
                  <tr key={item.shortCode}>
                    <td className="py-2.5 pr-3 font-mono font-semibold text-slate-900 dark:text-[#f5f7ff]">
                      /r/{item.shortCode}
                    </td>
                    <td className="py-2.5 pr-3 max-w-xs truncate text-slate-600 dark:text-[#8b849b]">
                      {item.destinationUrl}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-500 dark:text-[#8b849b] tabular-nums">
                      {new Date(item.createdAt).toLocaleDateString()}
                    </td>
                    <td className="py-2.5 text-right">
                      <AppLink
                        href={`/r/${item.shortCode}`}
                        className="inline-flex items-center gap-1 text-[#7c3aed] dark:text-[#a855f7] hover:underline"
                      >
                        <span>Visit</span>
                        <ExternalLink className="w-3 h-3" />
                      </AppLink>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </MotionCard>
      )}

      {/* Quick Redirect Alternative Callout */}
      <MotionCard delay={0.25} className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-[#f5f7ff]">
            Need a Direct Browser Redirect Instead of JSON?
          </h3>
          <p className="text-xs text-slate-600 dark:text-[#8b849b]">
            Use the <code className="font-mono">/st</code> Quick Link gateway to automatically create links and redirect visitors with HTTP 302 in one hop.
          </p>
        </div>
        <AppLink
          href="/dashboard/quick-link"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#120e1f] text-xs font-semibold text-slate-800 dark:text-[#f5f7ff] whitespace-nowrap shrink-0"
        >
          <span>Open Quick Link Gateway</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </AppLink>
      </MotionCard>
    </div>
  );
}
