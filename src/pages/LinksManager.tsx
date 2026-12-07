import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Globe,
  Lock,
  Pause,
  Pencil,
  Play,
  QrCode,
  Search,
  Share2,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../lib/authContext';
import { subscribeWalletUpdates } from '../lib/walletSync';
import { buildCsv } from '../lib/core/sanitize';
import { formatINR } from '../lib/core/economics';
import { formatBytes } from '../lib/core/fileValidator';
import { shareShortLink } from '../lib/core/shareUtils';
import { AppLink, useRouter } from '../lib/router';
import { LiveCpmBanner } from '../components/LiveCpmBanner';
import { AnimatedTabPanel, MotionCard } from '../components/PageMotion';
import { useToast } from '../components/ToastProvider';
import type { ShortLink } from '../types/linkearn';

function formatShortDate(ts: unknown): string {
  if (!ts) return '—';
  const str = String(ts);
  return str.length >= 10 ? str.slice(0, 10) : str;
}

export function LinksManager() {
  const { getIdToken } = useAuth();
  const { search: queryString } = useRouter();
  const { pushToast } = useToast();

  const [links, setLinks] = useState<ShortLink[]>([]);
  const [loading, setLoading] = useState(true);

  const [destinationUrl, setDestinationUrl] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [customAlias, setCustomAlias] = useState('');
  const [linkTitle, setLinkTitle] = useState('');
  const [linkPassword, setLinkPassword] = useState('');
  const [linkExpiresAt, setLinkExpiresAt] = useState('');
  const [creating, setCreating] = useState(false);
  const [justCreatedCode, setJustCreatedCode] = useState<string | null>(null);

  const [createMode, setCreateMode] = useState<'single' | 'bulk'>(() =>
    new URLSearchParams(queryString).get('mode') === 'bulk' ? 'bulk' : 'single'
  );
  const [bulkUrlsText, setBulkUrlsText] = useState('');
  const [bulkCreating, setBulkCreating] = useState(false);
  const [bulkResults, setBulkResults] = useState<Array<{ input: string; shortCode?: string; error?: string }>>([]);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'url' | 'file'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'paused' | 'disabled'>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'clicks' | 'downloads' | 'shares' | 'earnings'>('newest');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [qrModal, setQrModal] = useState<{ shortCode: string; dataUrl: string } | null>(null);
  const [editingLink, setEditingLink] = useState<ShortLink | null>(null);
  const [editDest, setEditDest] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<ShortLink | null>(null);
  const [analyticsTarget, setAnalyticsTarget] = useState<ShortLink | null>(null);

  const createInFlightRef = useRef(false);

  const authHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const token = await getIdToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, [getIdToken]);

  useEffect(() => {
    const requestedMode = new URLSearchParams(queryString).get('mode');
    setCreateMode(requestedMode === 'bulk' ? 'bulk' : 'single');
  }, [queryString]);

  useEffect(() => {
    try {
      const prefillRaw = window.sessionStorage.getItem('linkearn_prefill_link');
      if (prefillRaw) {
        const parsed = JSON.parse(prefillRaw);
        if (parsed.url) setDestinationUrl(parsed.url);
        window.sessionStorage.removeItem('linkearn_prefill_link');
      }
    } catch {
      // Ignore storage failures
    }
  }, []);

  const loadServerLinks = useCallback(async () => {
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/links', {
        headers,
        credentials: 'include',
      });
      if (res.ok) {
        const data = await res.json();
        setLinks(Array.isArray(data.links) ? (data.links as ShortLink[]) : []);
      }
    } catch {
      // Ignore transient network errors
    } finally {
      setLoading(false);
    }
  }, [authHeaders]);

  useEffect(() => {
    void loadServerLinks();
    return subscribeWalletUpdates(() => {
      void loadServerLinks();
    });
  }, [loadServerLinks]);

  const shortenUrlValue = useCallback(
    async (rawUrl: string) => {
      const trimmed = rawUrl.trim();
      if (!trimmed || createInFlightRef.current) return;
      createInFlightRef.current = true;
      setCreating(true);
      setJustCreatedCode(null);
      try {
        const headers = await authHeaders();
        const res = await fetch('/api/links', {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            url: trimmed,
            customAlias: customAlias.trim() || undefined,
            title: linkTitle.trim() || undefined,
            password: linkPassword.trim() || undefined,
            expiresAt: linkExpiresAt ? new Date(linkExpiresAt).toISOString() : undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.link) {
          pushToast(data.error || 'Destination URL failed safety validation.', 'error');
          return;
        }
        const createdLink = data.link as ShortLink;
        setLinks((prev) => [
          createdLink,
          ...prev.filter((item) => item.shortCode !== createdLink.shortCode),
        ]);
        setJustCreatedCode(createdLink.shortCode);
        setDestinationUrl('');
        setCustomAlias('');
        setLinkTitle('');
        setLinkPassword('');
        setLinkExpiresAt('');
        try {
          await navigator.clipboard?.writeText(`${window.location.origin}/go/${createdLink.shortCode}`);
        } catch {
          // Clipboard permission optional
        }
        pushToast(`Short link ready: /go/${createdLink.shortCode}`, 'success');
      } catch {
        pushToast('Could not create short link.', 'error');
      } finally {
        createInFlightRef.current = false;
        setCreating(false);
      }
    },
    [authHeaders, customAlias, linkExpiresAt, linkPassword, linkTitle, pushToast]
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await shortenUrlValue(destinationUrl);
  };

  const handleBulkCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawLines = bulkUrlsText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (rawLines.length === 0) {
      pushToast('Paste at least 1 URL (one per line).', 'error');
      return;
    }
    if (rawLines.length > 20) {
      pushToast('Maximum 20 URLs allowed per bulk shortening batch.', 'error');
      return;
    }

    setBulkCreating(true);
    setBulkResults([]);
    const results: Array<{ input: string; shortCode?: string; error?: string }> = [];

    try {
      const headers = await authHeaders();
      for (const rawUrl of rawLines) {
        try {
          const res = await fetch('/api/links', {
            method: 'POST',
            headers: { ...headers, 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ url: rawUrl }),
          });
          const data = await res.json();
          if (!res.ok || !data.link) {
            results.push({ input: rawUrl, error: data.error || 'Invalid or blocked URL' });
            continue;
          }
          const created = data.link as ShortLink;
          setLinks((prev) => [created, ...prev.filter((l) => l.shortCode !== created.shortCode)]);
          results.push({ input: rawUrl, shortCode: created.shortCode });
        } catch (err) {
          results.push({
            input: rawUrl,
            error: err instanceof Error ? err.message : 'Failed to create link',
          });
        }
      }
      setBulkResults(results);
      const okCount = results.filter((r) => Boolean(r.shortCode)).length;
      if (okCount > 0) {
        pushToast(`Created ${okCount} of ${rawLines.length} short links.`, 'success');
      } else {
        pushToast('No URLs passed validation in bulk batch.', 'error');
      }
    } finally {
      setBulkCreating(false);
    }
  };

  const togglePause = async (link: ShortLink) => {
    if (link.status === 'disabled') {
      pushToast('This link was disabled by moderation and cannot be self-reactivated.', 'error');
      return;
    }
    const nextStatus = link.status === 'active' ? 'paused' : 'active';
    try {
      const headers = await authHeaders();
      const res = await fetch(`/api/links/${encodeURIComponent(link.shortCode)}`, {
        method: 'PATCH',
        headers: { ...headers, 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        pushToast(data?.error || 'Failed to update status.', 'error');
        return;
      }
      setLinks((prev) =>
        prev.map((item) =>
          item.shortCode === link.shortCode ? { ...item, status: nextStatus } : item
        )
      );
      pushToast(`Link /go/${link.shortCode} is now ${nextStatus}.`, 'info');
    } catch {
      pushToast('Unable to update link status.', 'error');
    }
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLink) return;
    const isFileLink = editingLink.targetType === 'file' || Boolean(editingLink.fileId);
    try {
      const headers = await authHeaders();
      const res = await fetch(`/api/links/${encodeURIComponent(editingLink.shortCode)}`, {
        method: 'PATCH',
        headers: { ...headers, 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          ...(isFileLink ? {} : { destinationUrl: editDest.trim() }),
          title: editTitle.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        pushToast(data.error || 'Invalid destination URL.', 'error');
        return;
      }
      setLinks((prev) =>
        prev.map((item) =>
          item.shortCode === editingLink.shortCode
            ? {
                ...item,
                destinationUrl: data.link?.destinationUrl || item.destinationUrl,
                title: data.link?.title ?? editTitle.trim(),
              }
            : item
        )
      );
      pushToast(`Updated /go/${editingLink.shortCode}.`, 'success');
      setEditingLink(null);
    } catch {
      pushToast('Unable to update short link.', 'error');
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      const headers = await authHeaders();
      const res = await fetch(`/api/links/${encodeURIComponent(deleteTarget.shortCode)}`, {
        method: 'DELETE',
        headers,
        credentials: 'include',
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        pushToast(data?.error || 'Could not delete link.', 'error');
        return;
      }
      setLinks((prev) => prev.filter((item) => item.shortCode !== deleteTarget.shortCode));
      pushToast(
        deleteTarget.targetType === 'file'
          ? `Deleted short link /go/${deleteTarget.shortCode}. Your uploaded file remains safe in My Uploads.`
          : `Deleted short link /go/${deleteTarget.shortCode}.`,
        'info'
      );
      setDeleteTarget(null);
    } catch {
      pushToast('Could not delete link.', 'error');
    }
  };

  const handleShare = async (link: ShortLink) => {
    const res = await shareShortLink({
      shortCode: link.shortCode,
      title: link.title || link.fileName || link.shortCode,
      getIdToken,
    });
    if (res.method === 'cancelled') return;
    if (!res.ok) {
      pushToast('Unable to share or copy link.', 'error');
      return;
    }
    pushToast(
      res.method === 'native' ? `Shared /go/${link.shortCode}` : `Link /go/${link.shortCode} copied for sharing.`,
      'success'
    );
    if (typeof res.shareCount === 'number') {
      setLinks((prev) =>
        prev.map((item) =>
          item.shortCode === link.shortCode ? { ...item, shareCount: res.shareCount } : item
        )
      );
    }
  };

  const openQr = async (shortCode: string) => {
    const fullUrl = `${window.location.origin}/go/${shortCode}`;
    try {
      const res = await fetch(`/api/qr?url=${encodeURIComponent(fullUrl)}`);
      const data = await res.json();
      if (res.ok && data.dataUrl) {
        setQrModal({ shortCode, dataUrl: data.dataUrl });
      } else {
        pushToast(data.error || 'Could not generate QR code.', 'error');
      }
    } catch {
      pushToast('QR generator unavailable.', 'error');
    }
  };

  const exportCsv = () => {
    const csv = buildCsv(
      [
        'ShortCode',
        'Type',
        'Title',
        'DestinationUrl',
        'Status',
        'TotalClicks',
        'Downloads',
        'Shares',
        'EarningsINR',
      ],
      filtered.map((l) => [
        l.shortCode,
        l.targetType || 'url',
        l.title || '',
        l.destinationUrl,
        l.status,
        l.totalClicks,
        l.downloadCount || 0,
        l.shareCount || 0,
        (l.earningsPaise / 100).toFixed(2),
      ])
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `linkearn-short-links-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filtered = useMemo(() => {
    return links
      .filter((l) => {
        const resolvedType = l.targetType || (l.fileId ? 'file' : 'url');
        if (typeFilter !== 'all' && resolvedType !== typeFilter) return false;
        if (statusFilter !== 'all' && l.status !== statusFilter) return false;
        if (!search.trim()) return true;
        const s = search.toLowerCase();
        return (
          l.shortCode.toLowerCase().includes(s) ||
          l.destinationUrl.toLowerCase().includes(s) ||
          (l.title || '').toLowerCase().includes(s) ||
          (l.fileName || '').toLowerCase().includes(s)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'clicks') return (b.totalClicks || 0) - (a.totalClicks || 0);
        if (sortBy === 'downloads') return (b.downloadCount || 0) - (a.downloadCount || 0);
        if (sortBy === 'shares') return (b.shareCount || 0) - (a.shareCount || 0);
        if (sortBy === 'earnings') return (b.earningsPaise || 0) - (a.earningsPaise || 0);
        return 0;
      });
  }, [links, search, statusFilter, sortBy, typeFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className="space-y-6">
      <LiveCpmBanner />

      {/* Create Short Link / Mass Link Shrinker */}
      <MotionCard delay={0.04} highlight className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-[#f5f7ff]">
              {createMode === 'single' ? 'Create New Short Link (/go/)' : 'Mass Link Shrinker'}
            </h2>
            {createMode === 'bulk' && (
              <p className="text-xs text-slate-500 dark:text-[#8b849b] mt-0.5">
                Batch process up to 20 URLs simultaneously with automated 8-step funnel routing.
              </p>
            )}
          </div>
          {createMode === 'bulk' && (
            <span className="hidden sm:inline-flex px-2.5 py-1 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-[#2ecc71] border border-emerald-500/20 text-[11px] font-medium">
              Batch Engine Active (Max 20)
            </span>
          )}
        </div>

        <AnimatedTabPanel tabKey={createMode}>
        {createMode === 'single' ? (
          <div className="space-y-4">
            <form onSubmit={handleCreate} className="space-y-3">
              <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
                <div className="flex-1">
                  <label htmlFor="create-dest" className="block text-xs font-medium text-slate-600 dark:text-[#8b849b] mb-1">
                    Destination URL
                  </label>
                  <input
                    id="create-dest"
                    type="url"
                    required
                    value={destinationUrl}
                    onChange={(e) => setDestinationUrl(e.target.value)}
                    onPaste={(e) => {
                      const pasted = e.clipboardData?.getData('text')?.trim() || '';
                      if (/^https?:\/\/\S+/i.test(pasted) && !showAdvanced) {
                        e.preventDefault();
                        setDestinationUrl(pasted);
                        void shortenUrlValue(pasted);
                      }
                    }}
                    placeholder="https://example.com/resource"
                    className="w-full h-11 px-3.5 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-sm text-slate-900 dark:text-[#f5f7ff]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={creating}
                  className="le-wipe-btn-primary le-btn-shine h-11 px-6 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] disabled:opacity-60 text-white text-sm font-semibold whitespace-nowrap shrink-0"
                >
                  {creating ? 'Creating...' : 'Shorten URL'}
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-[#8b849b] hover:text-[#7c3aed] dark:hover:text-[#c084fc]"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Optional Alias, Password Protection &amp; Expiry</span>
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showAdvanced ? 'rotate-180' : ''}`} />
              </button>

              {showAdvanced && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                  <div>
                    <label htmlFor="create-alias" className="block text-[11px] font-medium text-slate-500 mb-1">
                      Custom Alias
                    </label>
                    <input
                      id="create-alias"
                      type="text"
                      value={customAlias}
                      onChange={(e) => setCustomAlias(e.target.value)}
                      placeholder="my-guide-2026"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="create-title" className="block text-[11px] font-medium text-slate-500 mb-1">
                      Label / Title
                    </label>
                    <input
                      id="create-title"
                      type="text"
                      value={linkTitle}
                      onChange={(e) => setLinkTitle(e.target.value)}
                      placeholder="Campaign title"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="create-pw" className="block text-[11px] font-medium text-slate-500 mb-1">
                      Link Password
                    </label>
                    <input
                      id="create-pw"
                      type="password"
                      value={linkPassword}
                      onChange={(e) => setLinkPassword(e.target.value)}
                      placeholder="Optional access lock"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="create-exp" className="block text-[11px] font-medium text-slate-500 mb-1">
                      Expiration Date
                    </label>
                    <input
                      id="create-exp"
                      type="datetime-local"
                      value={linkExpiresAt}
                      onChange={(e) => setLinkExpiresAt(e.target.value)}
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-xs"
                    />
                  </div>
                </div>
              )}
            </form>

            {justCreatedCode && (
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg bg-emerald-50 dark:bg-[#2ecc71]/15 border border-emerald-200 dark:border-[#2ecc71]/35 text-xs">
                <span className="font-mono font-semibold text-emerald-800 dark:text-emerald-200 break-all">
                  Ready: {typeof window !== 'undefined' ? window.location.origin : ''}/go/{justCreatedCode}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(`${window.location.origin}/go/${justCreatedCode}`);
                      pushToast(`Copied /go/${justCreatedCode}.`, 'success');
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-emerald-600 text-white font-semibold"
                  >
                    <Copy className="w-3 h-3" />
                    Copy Link
                  </button>
                  <button
                    type="button"
                    onClick={() => void openQr(justCreatedCode)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-emerald-300 dark:border-[#2ecc71]/40 text-emerald-800 dark:text-emerald-200 font-semibold"
                  >
                    <QrCode className="w-3 h-3" />
                    QR
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <form
                onSubmit={handleBulkCreate}
                className="bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342] rounded-xl p-4 space-y-3 flex flex-col justify-between"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="bulk-urls-input"
                      className="text-[11px] font-semibold uppercase tracking-wider text-slate-700 dark:text-[#f5f7ff]"
                    >
                      Source URLs (One Per Line)
                    </label>
                    <span className="px-2 py-0.5 rounded bg-slate-200 dark:bg-[#1a1528] text-[11px] font-mono text-slate-600 dark:text-[#8b849b] tabular-nums">
                      {bulkUrlsText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).length} / 20 Links
                    </span>
                  </div>
                  <textarea
                    id="bulk-urls-input"
                    rows={7}
                    value={bulkUrlsText}
                    onChange={(e) => setBulkUrlsText(e.target.value)}
                    placeholder={'https://example.com/file1\nhttps://example.com/file2'}
                    className="w-full p-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-white dark:bg-[#0d1117] text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#8a2be2]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={bulkCreating}
                  className="le-wipe-btn-primary le-btn-shine w-full h-10 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] disabled:opacity-60 text-white text-xs font-semibold"
                >
                  {bulkCreating ? 'Processing Batch...' : 'Shrink All Links'}
                </button>
              </form>

              <div className="bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342] rounded-xl p-4 space-y-3 flex flex-col justify-between">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-700 dark:text-[#f5f7ff]">
                      Shortened Output
                    </span>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-[#8b849b]">
                      {bulkResults.filter((r) => Boolean(r.shortCode)).length} Generated
                    </span>
                  </div>
                  <div className="rounded-lg bg-[#0d1117] border border-slate-800 dark:border-[#2a2342] overflow-hidden">
                    <div className="px-3 py-2 border-b border-slate-800 flex items-center gap-2">
                      <span className="text-[11px] font-mono text-slate-400">shortlinks.txt</span>
                    </div>
                    <div className="p-3 min-h-[154px] max-h-[178px] overflow-y-auto font-mono text-xs text-slate-200 space-y-1">
                      {bulkResults.length === 0 ? (
                        <p className="text-slate-500">Generated /go/ short links will appear here...</p>
                      ) : (
                        bulkResults.map((r, i) => (
                          <div key={i} className="flex items-center justify-between gap-2">
                            {r.shortCode ? (
                              <span className="text-[#2ecc71] truncate">
                                {typeof window !== 'undefined' ? window.location.origin : ''}/go/{r.shortCode}
                              </span>
                            ) : (
                              <span className="text-[#e74c3c] truncate">
                                ERR: {r.input} ({r.error})
                              </span>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={bulkResults.filter((r) => Boolean(r.shortCode)).length === 0}
                  onClick={() => {
                    const text = bulkResults
                      .filter((r) => Boolean(r.shortCode))
                      .map((r) => `${window.location.origin}/go/${r.shortCode}`)
                      .join('\n');
                    if (!text) return;
                    void navigator.clipboard.writeText(text);
                    pushToast('Copied all generated short links.', 'success');
                  }}
                  className="le-wipe-btn w-full h-10 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-white dark:bg-[#1a1528] disabled:opacity-45 text-xs font-semibold text-slate-800 dark:text-[#f5f7ff] inline-flex items-center justify-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Shortened Links</span>
                </button>
              </div>
            </div>
          </div>
        )}
        </AnimatedTabPanel>
      </MotionCard>

      {/* Unified Links Manager (URL Links + Uploaded File Links) */}
      <MotionCard delay={0.1} className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search code, filename, title, or URL..."
              aria-label="Search links"
              className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center p-0.5 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-xs">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'url', label: 'URL Links' },
                  { id: 'file', label: 'File Links' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setTypeFilter(tab.id);
                    setPage(1);
                  }}
                  className={`px-2.5 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
                    typeFilter === tab.id
                      ? 'bg-[#7c3aed] text-white'
                      : 'text-slate-600 dark:text-[#8b849b] hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className="h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-xs"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="paused">Paused</option>
              <option value="disabled">Disabled</option>
            </select>

            <select
              aria-label="Sort links"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-xs"
            >
              <option value="newest">Sort: Newest</option>
              <option value="clicks">Sort: Most Clicks</option>
              <option value="downloads">Sort: Most Downloads</option>
              <option value="shares">Sort: Most Shares</option>
              <option value="earnings">Sort: Highest Earnings</option>
            </select>

            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] text-xs font-medium hover:bg-slate-100 dark:hover:bg-[#120e1f]"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
        </div>

        {loading ? (
          <div className="space-y-2 animate-pulse py-4">
            <div className="h-10 bg-slate-100 dark:bg-[#120e1f] rounded" />
            <div className="h-10 bg-slate-100 dark:bg-[#120e1f] rounded" />
          </div>
        ) : paginated.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500 dark:text-[#8b849b]">
            No matching short links found.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#2a2342] text-slate-500 dark:text-[#8b849b]">
                  <th className="py-2.5 pr-3 font-medium">Short Link &amp; Type</th>
                  <th className="py-2.5 pr-3 font-medium">Target</th>
                  <th className="py-2.5 pr-3 font-medium">Created</th>
                  <th className="py-2.5 pr-3 font-medium">Status</th>
                  <th className="py-2.5 pr-3 font-medium text-right">Clicks</th>
                  <th className="py-2.5 pr-3 font-medium text-right">Downloads</th>
                  <th className="py-2.5 pr-3 font-medium text-right">Shares</th>
                  <th className="py-2.5 pr-3 font-medium text-right">Earnings</th>
                  <th className="py-2.5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#2a2342]">
                {paginated.map((link) => {
                  const isFile = link.targetType === 'file' || Boolean(link.fileId);
                  return (
                    <tr key={link.shortCode} className="hover:bg-slate-50 dark:hover:bg-[#120e1f]/60">
                      <td className="py-3 pr-3">
                        <div className="flex items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${
                              isFile
                                ? 'bg-violet-500/15 text-[#7c3aed] dark:text-[#c084fc]'
                                : 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                            }`}
                          >
                            {isFile ? <FileText className="w-2.5 h-2.5" /> : <Globe className="w-2.5 h-2.5" />}
                            {isFile ? 'File' : 'URL'}
                          </span>
                          <button
                            type="button"
                            onClick={() => setAnalyticsTarget(link)}
                            className="font-mono font-semibold text-slate-900 dark:text-white hover:text-[#7c3aed] text-left inline-flex items-center gap-1"
                          >
                            <span>/go/{link.shortCode}</span>
                            {link.hasPassword && <Lock className="w-3 h-3 text-amber-500" />}
                          </button>
                        </div>
                        {link.title && <p className="text-[11px] text-slate-500 truncate max-w-[200px] mt-0.5">{link.title}</p>}
                      </td>
                      <td className="py-3 pr-3 max-w-[220px] truncate text-slate-600 dark:text-slate-400">
                        {isFile
                          ? `${link.fileName || link.title || 'Uploaded File'}${link.fileSizeBytes ? ` (${formatBytes(link.fileSizeBytes)})` : ''}`
                          : link.destinationUrl}
                      </td>
                      <td className="py-3 pr-3 font-mono text-slate-500 whitespace-nowrap">
                        {formatShortDate(link.createdAt)}
                      </td>
                      <td className="py-3 pr-3 capitalize">
                        <span
                          className={`font-medium ${
                            link.status === 'active'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : link.status === 'paused'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {link.status}
                        </span>
                      </td>
                      <td className="py-3 pr-3 text-right font-mono tabular-nums">{link.totalClicks}</td>
                      <td className="py-3 pr-3 text-right font-mono tabular-nums">{link.downloadCount || 0}</td>
                      <td className="py-3 pr-3 text-right font-mono tabular-nums">{link.shareCount || 0}</td>
                      <td className="py-3 pr-3 text-right font-mono tabular-nums">
                        {formatINR(link.earningsPaise)}
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            aria-label={`Copy ${link.shortCode}`}
                            title="Copy short link"
                            onClick={() => {
                              void navigator.clipboard.writeText(`${window.location.origin}/go/${link.shortCode}`);
                              pushToast(`Copied /go/${link.shortCode}.`, 'success');
                            }}
                            className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Share ${link.shortCode}`}
                            title="Share link"
                            onClick={() => void handleShare(link)}
                            className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`QR code for ${link.shortCode}`}
                            title="QR Code"
                            onClick={() => void openQr(link.shortCode)}
                            className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Edit ${link.shortCode}`}
                            title="Edit link"
                            onClick={() => {
                              setEditingLink(link);
                              setEditDest(link.destinationUrl);
                              setEditTitle(link.title || '');
                            }}
                            className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={link.status === 'active' ? `Pause ${link.shortCode}` : `Activate ${link.shortCode}`}
                            title={link.status === 'active' ? 'Pause' : 'Activate'}
                            onClick={() => void togglePause(link)}
                            className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                          >
                            {link.status === 'active' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                          </button>
                          <AppLink
                            href={`/go/${link.shortCode}`}
                            aria-label={`Open /go/${link.shortCode}`}
                            className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </AppLink>
                          <button
                            type="button"
                            aria-label={`Delete ${link.shortCode}`}
                            title="Delete short link"
                            onClick={() => setDeleteTarget(link)}
                            className="p-1.5 rounded hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-between pt-2 text-xs text-slate-500">
            <span>
              Page {page} of {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="px-3 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </MotionCard>

      {/* QR Code Modal */}
      {qrModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 max-w-xs w-full text-center space-y-4">
            <h3 className="font-display text-base font-semibold">QR Code · /go/{qrModal.shortCode}</h3>
            <img src={qrModal.dataUrl} alt={`QR for ${qrModal.shortCode}`} className="w-56 h-56 mx-auto rounded-lg border border-slate-200 dark:border-[#2a2342]" />
            <div className="flex gap-2">
              <a
                href={qrModal.dataUrl}
                download={`linkearn-${qrModal.shortCode}.png`}
                className="flex-1 py-2 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white text-xs font-semibold"
              >
                Download PNG
              </a>
              <button
                type="button"
                onClick={() => setQrModal(null)}
                className="flex-1 py-2 rounded-lg border border-slate-300 dark:border-[#2a2342] text-xs font-medium"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Link Modal */}
      {editingLink && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={saveEdit}
            className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 max-w-md w-full space-y-4"
          >
            <h3 className="font-display text-base font-semibold">Edit /go/{editingLink.shortCode}</h3>
            <div>
              <label className="block text-xs font-medium mb-1">Title / Label</label>
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                placeholder="Optional label"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-sm"
              />
            </div>
            {editingLink.targetType !== 'file' && !editingLink.fileId && (
              <div>
                <label className="block text-xs font-medium mb-1">Destination URL</label>
                <input
                  type="url"
                  required
                  value={editDest}
                  onChange={(e) => setEditDest(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-sm"
                />
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingLink(null)}
                className="px-4 py-2 text-xs rounded-lg border border-slate-300 dark:border-[#2a2342]"
              >
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white">
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Short Link Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 max-w-md w-full space-y-4">
            <h3 className="font-display text-base font-semibold">Delete Short Link /go/{deleteTarget.shortCode}?</h3>
            <p className="text-xs text-slate-600 dark:text-[#8b849b]">
              {deleteTarget.targetType === 'file' || deleteTarget.fileId
                ? 'Deleting this short link deactivates /go/' +
                  deleteTarget.shortCode +
                  ' only. Your uploaded file stays safely stored in My Uploads and can be restored anytime.'
                : 'Visitors will no longer be able to resolve this short link. Financial history remains preserved in your ledger.'}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 text-xs rounded-lg border border-slate-300 dark:border-[#2a2342]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmDelete()}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-rose-600 text-white"
              >
                Delete Short Link
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Link Analytics Detail Modal */}
      {analyticsTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 max-w-md w-full space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold">Link Analytics · /go/{analyticsTarget.shortCode}</h3>
              <button type="button" onClick={() => setAnalyticsTarget(null)} className="text-xs text-slate-500">
                Close
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342]">
                <p className="text-slate-500">Total Clicks</p>
                <p className="font-mono text-lg font-bold tabular-nums">{analyticsTarget.totalClicks}</p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342]">
                <p className="text-slate-500">Downloads</p>
                <p className="font-mono text-lg font-bold text-[#7c3aed] dark:text-[#c084fc] tabular-nums">{analyticsTarget.downloadCount || 0}</p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342]">
                <p className="text-slate-500">Share Actions</p>
                <p className="font-mono text-lg font-bold text-sky-600 tabular-nums">{analyticsTarget.shareCount || 0}</p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342]">
                <p className="text-slate-500">Link Earnings</p>
                <p className="font-mono text-lg font-bold tabular-nums">{formatINR(analyticsTarget.earningsPaise)}</p>
              </div>
            </div>
            <p className="text-xs text-slate-500 break-all">Target: {analyticsTarget.destinationUrl}</p>
          </div>
        </div>
      )}
    </div>
  );
}
