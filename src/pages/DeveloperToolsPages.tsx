import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  FileCode2,
  Globe,
  Info,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { useAuth } from '../lib/authContext';
import { MotionCard } from '../components/PageMotion';
import { useToast } from '../components/ToastProvider';

function useDeveloperToken() {
  const { getIdToken } = useAuth();
  const [token, setToken] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [rotating, setRotating] = useState(false);

  const loadToken = useCallback(async () => {
    try {
      const idToken = await getIdToken();
      const headers: Record<string, string> = {};
      if (idToken) headers.Authorization = `Bearer ${idToken}`;
      const res = await fetch('/api/developer/key?init=1', {
        headers,
        credentials: 'include',
      });
      const data = await res.json();
      if (res.ok && data.token) {
        setToken(data.token);
      }
    } catch {
      // Non-fatal
    } finally {
      setLoading(false);
    }
  }, [getIdToken]);

  useEffect(() => {
    void loadToken();
  }, [loadToken]);

  const rotateToken = async () => {
    setRotating(true);
    try {
      const idToken = await getIdToken();
      const headers: Record<string, string> = {};
      if (idToken) headers.Authorization = `Bearer ${idToken}`;
      const res = await fetch('/api/developer/key', {
        method: 'POST',
        headers,
        credentials: 'include',
      });
      const data = await res.json();
      if (res.ok && data.token) {
        setToken(data.token);
      }
    } finally {
      setRotating(false);
    }
  };

  return { token, loading, rotating, rotateToken };
}

export function QuickLinkGatewayPage() {
  const { pushToast } = useToast();
  const { token, loading, rotating, rotateToken } = useDeveloperToken();
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://your-linkearn-domain.com';
  const displayToken = token || 'YOUR_API_KEY';
  const rawEndpoint = `${origin}/st?api=${displayToken}&url=https://your-destination.com`;

  const htmlSnippet = `<!-- Direct HTML Anchor Tag -->
<a href="${origin}/st?api=${displayToken}&url=https://your-destination.com">
  Instant Download Link
</a>`;

  const phpSnippet = `<?php
// Immediate Server-Side Header Redirect
$apiToken = "${displayToken}";
$targetUrl = urlencode("https://your-destination.com");
$quickLink = "${origin}/st?api={$apiToken}&url={$targetUrl}";

header("Location: " . $quickLink);
exit();
?>`;

  const nodeSnippet = `// Express.js Route Handler
const express = require('express');
const app = express();

app.get('/go-out', (req, res) => {
  const apiToken = "${displayToken}";
  const targetUrl = encodeURIComponent("https://your-destination.com");
  const quickLink = \`${origin}/st?api=\${apiToken}&url=\${targetUrl}\`;
  res.redirect(quickLink);
});`;

  const copyText = async (id: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      pushToast(`${label} copied to clipboard.`, 'success');
      window.setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 1800);
    } catch {
      pushToast('Clipboard access blocked.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Zap className="w-5 h-5 text-[#d97706] dark:text-[#f1c40f]" />
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-[#f5f7ff]">
              Quick Link Direct Gateway
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-600 dark:text-[#8b849b]">
            Instant background shortening with automated HTTP 302 redirection for seamless anchor and script integration.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-amber-300 dark:border-[#f1c40f]/35 bg-amber-50 dark:bg-[#f1c40f]/10 text-amber-800 dark:text-[#f1c40f] text-xs font-semibold">
          HTTP 302 Redirect Active
        </span>
      </div>

      {/* API Secret Token Card */}
      <MotionCard delay={0.04} highlight className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span className="inline-flex items-center gap-2 font-semibold uppercase tracking-wider text-slate-600 dark:text-[#8b849b]">
            <KeyRound className="w-3.5 h-3.5 text-[#8a2be2]" />
            Your API Secret Token
          </span>
          <span className="text-slate-500 dark:text-[#8b849b]">Used for auto-authentication</span>
        </div>
        {loading ? (
          <div className="h-10 rounded-lg bg-slate-100 dark:bg-[#120e1f] animate-pulse" />
        ) : (
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              readOnly
              value={displayToken}
              aria-label="API Secret Token"
              className="flex-1 h-10 px-3.5 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono text-xs text-slate-900 dark:text-[#f5f7ff]"
            />
            <button
              type="button"
              onClick={() => void copyText('key', displayToken, 'API token')}
              className="le-btn-shine inline-flex items-center justify-center gap-1.5 px-4 h-10 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] hover:opacity-95 text-white text-xs font-semibold shrink-0"
            >
              {copiedId === 'key' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedId === 'key' ? 'Copied' : 'Copy API Key'}</span>
            </button>
            <button
              type="button"
              disabled={rotating}
              onClick={() => void rotateToken().then(() => pushToast('API secret rotated.', 'success'))}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 h-10 rounded-lg border border-slate-300 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#120e1f] text-xs font-medium"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${rotating ? 'animate-spin' : ''}`} />
              <span>Rotate</span>
            </button>
          </div>
        )}
      </MotionCard>

      {/* Explanation Callout + Raw Endpoint */}
      <MotionCard delay={0.1} className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-5">
        <div className="p-4 rounded-xl border border-amber-200 dark:border-[#f1c40f]/30 bg-amber-50/70 dark:bg-[#f1c40f]/8 space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-[#f1c40f]">
            <Info className="w-4 h-4 shrink-0" />
            <span>How Quick Link Differs from REST API</span>
          </div>
          <p className="text-xs text-amber-800/90 dark:text-slate-300 leading-relaxed">
            The <code className="font-mono font-semibold text-[#f1c40f]">/st</code> endpoint does not output JSON. It creates a monetized short link on the fly and immediately issues an HTTP 302 redirect to the LinkEarn 10-second verification flow.
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-[#8b849b]">
              Raw GET Endpoint Structure
            </span>
            <button
              type="button"
              onClick={() => void copyText('raw', rawEndpoint, 'Quick Link endpoint')}
              className="text-xs font-medium text-[#7c3aed] dark:text-[#c084fc] hover:underline inline-flex items-center gap-1"
            >
              <Copy className="w-3 h-3" />
              <span>Copy Endpoint</span>
            </button>
          </div>
          <div className="rounded-lg bg-[#0d1117] border border-slate-800 dark:border-[#2a2342] p-3.5 font-mono text-xs text-amber-300 overflow-x-auto">
            {rawEndpoint}
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-[#8b849b]">
            <Code2 className="w-3.5 h-3.5 text-[#3977ff]" />
            <span>Language Integration Snippets</span>
          </div>

          <div className="rounded-xl bg-[#0a0e17] border border-slate-800 dark:border-[#2a2342] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs text-slate-300 font-mono">
                <span className="w-2.5 h-2.5 rounded-full bg-[#ff5f56]" />
                <span className="w-2.5 h-2.5 rounded-full bg-[#ffbd2e]" />
                <span className="w-2.5 h-2.5 rounded-full bg-[#27c93f]" />
                <span className="ml-2">index.html</span>
              </div>
              <button
                type="button"
                onClick={() => void copyText('html', htmlSnippet, 'HTML snippet')}
                className="text-[11px] text-slate-300 hover:text-white inline-flex items-center gap-1"
              >
                <Copy className="w-3 h-3" /> Copy
              </button>
            </div>
            <pre className="p-4 font-mono text-xs text-sky-200 overflow-x-auto leading-relaxed">
              {htmlSnippet}
            </pre>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl bg-[#0a0e17] border border-slate-800 dark:border-[#2a2342] overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between">
                <span className="text-xs font-mono text-violet-300">redirect.php</span>
                <button
                  type="button"
                  onClick={() => void copyText('php', phpSnippet, 'PHP redirect snippet')}
                  className="text-[11px] text-slate-300 hover:text-white inline-flex items-center gap-1"
                >
                  <Copy className="w-3 h-3" /> Copy
                </button>
              </div>
              <pre className="p-4 font-mono text-xs text-slate-200 overflow-x-auto leading-relaxed">
                {phpSnippet}
              </pre>
            </div>

            <div className="rounded-xl bg-[#0a0e17] border border-slate-800 dark:border-[#2a2342] overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between">
                <span className="text-xs font-mono text-emerald-300">server.js</span>
                <button
                  type="button"
                  onClick={() => void copyText('node', nodeSnippet, 'Express redirect snippet')}
                  className="text-[11px] text-slate-300 hover:text-white inline-flex items-center gap-1"
                >
                  <Copy className="w-3 h-3" /> Copy
                </button>
              </div>
              <pre className="p-4 font-mono text-xs text-slate-200 overflow-x-auto leading-relaxed">
                {nodeSnippet}
              </pre>
            </div>
          </div>
        </div>
      </MotionCard>
    </div>
  );
}

export function FullPageScriptPage() {
  const { pushToast } = useToast();
  const { token } = useDeveloperToken();

  const [mode, setMode] = useState<'exclude' | 'include'>('exclude');
  const [domainsInput, setDomainsInput] = useState('yourdomain.com, drive.google.com');
  const [copied, setCopied] = useState(false);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://your-linkearn-domain.com';
  const displayToken = token || 'YOUR_API_KEY';

  const domainArray = domainsInput
    .split(/[\n,]+/)
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);

  const snippetCode = `<script type="text/javascript">
  var linkearn_api = ${JSON.stringify(displayToken)};
  var linkearn_mode = ${JSON.stringify(mode)};
  var linkearn_domains = ${JSON.stringify(domainArray)};
</script>
<script src="${origin}/fullpage.js"></script>`;

  const copySnippet = async () => {
    try {
      await navigator.clipboard.writeText(snippetCode);
      setCopied(true);
      pushToast('Full Page Script copied to clipboard.', 'success');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      pushToast('Clipboard access blocked.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <FileCode2 className="w-5 h-5 text-[#16a36a] dark:text-[#2ecc71]" />
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-[#f5f7ff]">
              Full Page Auto-Monetizer
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-600 dark:text-[#8b849b]">
            Automatically convert external links across your entire blog or website without editing URLs one by one.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-emerald-300 dark:border-[#2ecc71]/35 bg-emerald-50 dark:bg-[#2ecc71]/10 text-emerald-700 dark:text-[#2ecc71] text-xs font-semibold">
          Automated JS Execution
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Domain Configuration */}
        <MotionCard delay={0.04} className="lg:col-span-5 bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-5 self-start">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-[#8b849b]">
            <Globe className="w-4 h-4 text-[#8a2be2]" />
            <span>Domain Configuration</span>
          </div>

          <div className="space-y-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#8b849b]">
              Filtering Mode
            </p>
            <label
              className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer text-xs ${
                mode === 'exclude'
                  ? 'border-[#8a2be2] bg-[#8a2be2]/10 dark:bg-[#8a2be2]/15 text-slate-900 dark:text-[#f5f7ff]'
                  : 'border-slate-200 dark:border-[#2a2342] text-slate-600 dark:text-[#8b849b]'
              }`}
            >
              <input
                type="radio"
                name="fp-mode"
                checked={mode === 'exclude'}
                onChange={() => setMode('exclude')}
                className="mt-0.5 accent-[#8a2be2]"
              />
              <div>
                <p className="font-semibold">Exclude specific domains (recommended)</p>
                <p className="text-[11px] opacity-80 mt-0.5">
                  Monetizes every outbound link except your own website or whitelisted domains.
                </p>
              </div>
            </label>

            <label
              className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer text-xs ${
                mode === 'include'
                  ? 'border-[#8a2be2] bg-[#8a2be2]/10 dark:bg-[#8a2be2]/15 text-slate-900 dark:text-[#f5f7ff]'
                  : 'border-slate-200 dark:border-[#2a2342] text-slate-600 dark:text-[#8b849b]'
              }`}
            >
              <input
                type="radio"
                name="fp-mode"
                checked={mode === 'include'}
                onChange={() => setMode('include')}
                className="mt-0.5 accent-[#8a2be2]"
              />
              <div>
                <p className="font-semibold">Monetize only these target domains</p>
                <p className="text-[11px] opacity-80 mt-0.5">
                  Only rewrites links matching file hosts or download mirrors listed below.
                </p>
              </div>
            </label>
          </div>

          <div>
            <label htmlFor="fp-domains" className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#8b849b] mb-1.5">
              Target Domains (Comma or Newline Separated)
            </label>
            <textarea
              id="fp-domains"
              rows={4}
              value={domainsInput}
              onChange={(e) => setDomainsInput(e.target.value)}
              placeholder="yourdomain.com, mediafire.com"
              className="w-full p-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono text-xs text-slate-900 dark:text-[#f5f7ff]"
            />
          </div>
        </MotionCard>

        {/* Generated JS Snippet */}
        <MotionCard delay={0.1} highlight className="lg:col-span-7 bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-[#8b849b]">
              Generated JavaScript Snippet
            </span>
            <span className="text-[11px] text-slate-500 dark:text-[#8b849b]">
              Paste inside <code className="font-mono">&lt;/body&gt;</code>
            </span>
          </div>

          <div className="rounded-xl bg-[#0a0e17] border border-slate-800 dark:border-[#2a2342] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-800 flex items-center gap-2 text-xs text-slate-400 font-mono">
              <span className="w-2.5 h-2.5 rounded-full bg-[#ff5f56]" />
              <span className="w-2.5 h-2.5 rounded-full bg-[#ffbd2e]" />
              <span className="w-2.5 h-2.5 rounded-full bg-[#27c93f]" />
              <span className="ml-2">fullpage.js</span>
            </div>
            <pre className="p-4 font-mono text-xs text-emerald-300 overflow-x-auto leading-relaxed">
              {snippetCode}
            </pre>
          </div>

          <button
            type="button"
            onClick={() => void copySnippet()}
            className="le-btn-shine w-full h-11 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] hover:opacity-95 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Embed Script Copied' : 'Copy Embed Script'}</span>
          </button>
        </MotionCard>
      </div>

      {/* Integration & Whitelisting Best Practices */}
      <MotionCard delay={0.16} className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-[#8b849b]">
          <ShieldCheck className="w-4 h-4 text-[#8a2be2]" />
          <span>Integration &amp; Whitelisting Best Practices</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342] space-y-1">
            <p className="font-semibold text-slate-900 dark:text-[#f5f7ff]">1. Placement Target</p>
            <p className="text-slate-600 dark:text-[#8b849b] leading-relaxed">
              Place this code snippet right before your closing <code className="font-mono">&lt;/body&gt;</code> tag in WordPress, Blogger, or static templates so page rendering stays instant.
            </p>
          </div>
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342] space-y-1">
            <p className="font-semibold text-slate-900 dark:text-[#f5f7ff]">2. Own-Domain Exclusion</p>
            <p className="text-slate-600 dark:text-[#8b849b] leading-relaxed">
              Always keep your primary website and subdomain hostnames excluded or add <code className="font-mono">data-linkearn-ignore="true"</code> to internal buttons so navigation links stay direct.
            </p>
          </div>
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342] space-y-1">
            <p className="font-semibold text-slate-900 dark:text-[#f5f7ff]">3. Exclusion vs Inclusion</p>
            <p className="text-slate-600 dark:text-[#8b849b] leading-relaxed">
              Use Exclusion Mode to monetize every outbound download link automatically, or Inclusion Mode to target only specific cloud storage domains.
            </p>
          </div>
        </div>
      </MotionCard>
    </div>
  );
}
