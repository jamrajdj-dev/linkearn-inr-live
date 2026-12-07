import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Check,
  Copy,
  ExternalLink,
  FileAudio,
  FileImage,
  FileText,
  FileUp,
  FileVideo,
  HardDrive,
  Info,
  Link2,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Search,
  Share2,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../lib/authContext';
import { subscribeWalletUpdates } from '../lib/walletSync';
import { formatBytes } from '../lib/core/fileValidator';
import { shareShortLink } from '../lib/core/shareUtils';
import { AppLink } from '../lib/router';
import { MotionCard } from '../components/PageMotion';
import { LiveCpmBanner } from '../components/LiveCpmBanner';
import { useToast } from '../components/ToastProvider';
import type { UploadedFileRecord } from '../types/linkearn';

interface QuotaInfo {
  usedBytes: number;
  maxQuotaBytes: number;
  maxFileSizeBytes: number;
  activeProvider: string;
}

function FileIconBadge({ category }: { category: UploadedFileRecord['category'] }) {
  switch (category) {
    case 'archives':
      return <Archive className="w-4 h-4 text-amber-600 dark:text-amber-400" />;
    case 'android':
      return <Smartphone className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
    case 'images':
      return <FileImage className="w-4 h-4 text-sky-600 dark:text-sky-400" />;
    case 'audio':
      return <FileAudio className="w-4 h-4 text-violet-600 dark:text-violet-400" />;
    case 'video':
      return <FileVideo className="w-4 h-4 text-rose-600 dark:text-rose-400" />;
    case 'documents':
      return <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400" />;
    default:
      return <HardDrive className="w-4 h-4 text-slate-500" />;
  }
}

export function MyUploadsPage() {
  const { getIdToken } = useAuth();
  const { pushToast } = useToast();

  const [files, setFiles] = useState<UploadedFileRecord[]>([]);
  const [quota, setQuota] = useState<QuotaInfo>({
    usedBytes: 0,
    maxQuotaBytes: 500 * 1024 * 1024,
    maxFileSizeBytes: 50 * 1024 * 1024,
    activeProvider: 'local_private',
  });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'paused' | 'link_deleted'>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'largest' | 'downloads' | 'shares'>('newest');

  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [infoTarget, setInfoTarget] = useState<UploadedFileRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<UploadedFileRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadFiles = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getIdToken();
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch('/api/uploads/mine', {
        headers,
        credentials: 'include',
      });
      if (res.ok) {
        const data = await res.json();
        setFiles(Array.isArray(data.files) ? data.files : []);
        if (data.quota) setQuota(data.quota);
      }
    } catch {
      pushToast('Failed to load uploaded files.', 'error');
    } finally {
      setLoading(false);
    }
  }, [getIdToken, pushToast]);

  useEffect(() => {
    void loadFiles();
    return subscribeWalletUpdates(() => {
      void loadFiles();
    });
  }, [loadFiles]);

  const handleCopy = async (shortCode: string) => {
    const url = `${window.location.origin}/go/${shortCode}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedCode(shortCode);
      pushToast(`Copied ${url}`, 'success');
      setTimeout(() => setCopiedCode(null), 2000);
    } catch {
      pushToast('Clipboard copy blocked.', 'error');
    }
  };

  const handleShare = async (file: UploadedFileRecord) => {
    const res = await shareShortLink({
      shortCode: file.shortCode,
      title: file.originalName || file.sanitizedName,
      getIdToken,
    });
    if (res.method === 'cancelled') return;
    if (!res.ok) {
      pushToast('Unable to share link.', 'error');
      return;
    }
    pushToast(
      res.method === 'native' ? `Shared /go/${file.shortCode}` : `Link /go/${file.shortCode} copied for sharing.`,
      'success'
    );
    if (typeof res.shareCount === 'number') {
      setFiles((prev) =>
        prev.map((item) =>
          item.shortCode === file.shortCode ? { ...item, shareCount: res.shareCount } : item
        )
      );
    }
  };

  const handleTogglePause = async (file: UploadedFileRecord) => {
    const nextStatus = file.status === 'active' ? 'paused' : 'active';
    try {
      const token = await getIdToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(`/api/uploads/${encodeURIComponent(file.shortCode)}`, {
        method: 'PATCH',
        headers,
        credentials: 'include',
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Status update failed');
      pushToast(`${file.originalName} is now ${nextStatus}.`, 'success');
      void loadFiles();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to update status.', 'error');
    }
  };

  const handleRestoreLink = async (file: UploadedFileRecord) => {
    try {
      const token = await getIdToken();
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(`/api/uploads/${encodeURIComponent(file.shortCode)}/restore-link`, {
        method: 'POST',
        headers,
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Restore failed');
      pushToast(`Restored short link /go/${file.shortCode}.`, 'success');
      void loadFiles();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to restore short link.', 'error');
    }
  };

  const confirmDeleteFile = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const token = await getIdToken();
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(`/api/uploads/${encodeURIComponent(deleteTarget.shortCode)}`, {
        method: 'DELETE',
        headers,
        credentials: 'include',
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Delete failed');
      }
      pushToast(`Deleted ${deleteTarget.originalName} & freed ${formatBytes(deleteTarget.sizeBytes)}.`, 'success');
      setDeleteTarget(null);
      await loadFiles();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to delete file.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const filtered = useMemo(() => {
    return files
      .filter((f) => {
        if (statusFilter === 'link_deleted' && !f.shortLinkDeleted) return false;
        if (statusFilter === 'active' && f.status !== 'active') return false;
        if (statusFilter === 'paused' && f.status !== 'paused') return false;
        if (!search.trim()) return true;
        const q = search.toLowerCase();
        return (
          (f.originalName || '').toLowerCase().includes(q) ||
          f.sanitizedName.toLowerCase().includes(q) ||
          f.shortCode.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'largest') return b.sizeBytes - a.sizeBytes;
        if (sortBy === 'downloads') return (b.downloadCount || 0) - (a.downloadCount || 0);
        if (sortBy === 'shares') return (b.shareCount || 0) - (a.shareCount || 0);
        return Date.parse(b.createdAt) - Date.parse(a.createdAt);
      });
  }, [files, search, sortBy, statusFilter]);

  const usedPct = Math.min(100, Math.round((quota.usedBytes / Math.max(1, quota.maxQuotaBytes)) * 100));
  const availableBytes = Math.max(0, quota.maxQuotaBytes - quota.usedBytes);

  return (
    <div className="space-y-6">
      <LiveCpmBanner />
      <MotionCard delay={0.03} className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1">
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-[#f5f7ff]">
            My Uploaded Files ({files.length})
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#8b849b]">
            Manage hosted files, share <span className="font-mono">/go/</span> short links, restore removed links, or permanently delete files to free quota.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-4">
          <div className="w-full sm:w-64 p-3.5 rounded-xl bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342] space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">Used / Available</span>
              <span className="font-mono font-semibold tabular-nums">
                {formatBytes(quota.usedBytes)} / {formatBytes(availableBytes)} free
              </span>
            </div>
            <svg viewBox="0 0 100 3" preserveAspectRatio="none" className="w-full h-2 rounded overflow-hidden" aria-hidden="true">
              <rect x="0" y="0" width="100" height="3" className="fill-slate-200 dark:fill-[#2a2342]" />
              <rect x="0" y="0" width={usedPct} height="3" className="fill-[#7c3aed]" />
            </svg>
          </div>
          <AppLink
            href="/dashboard/upload"
            className="le-btn-shine inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <FileUp className="w-4 h-4" />
            <span>Upload New File</span>
          </AppLink>
        </div>
      </MotionCard>

      <MotionCard delay={0.08} className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search filename or short code..."
              aria-label="Search uploaded files"
              className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              aria-label="Filter uploaded files"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className="h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
            >
              <option value="all">All Files</option>
              <option value="active">Active</option>
              <option value="paused">Paused</option>
              <option value="link_deleted">Short Link Removed</option>
            </select>

            <select
              aria-label="Sort uploaded files"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
            >
              <option value="newest">Sort: Newest</option>
              <option value="largest">Sort: Largest Size</option>
              <option value="downloads">Sort: Most Downloads</option>
              <option value="shares">Sort: Most Shares</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="py-10 text-center text-sm text-slate-500">Loading your uploaded files...</div>
        ) : filtered.length === 0 ? (
          <div className="py-12 text-center space-y-3">
            <p className="text-sm text-slate-500 dark:text-[#8b849b]">
              No matching uploaded files found.
            </p>
            <AppLink
              href="/dashboard/upload"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white text-xs font-semibold"
            >
              <FileUp className="w-3.5 h-3.5" />
              Upload Your First File
            </AppLink>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#2a2342] text-slate-500 dark:text-[#8b849b]">
                  <th className="py-2.5 pr-3 font-medium">File</th>
                  <th className="py-2.5 pr-3 font-medium">Short Link</th>
                  <th className="py-2.5 pr-3 font-medium">Size</th>
                  <th className="py-2.5 pr-3 font-medium">Uploaded</th>
                  <th className="py-2.5 pr-3 font-medium text-right">Downloads</th>
                  <th className="py-2.5 pr-3 font-medium text-right">Shares</th>
                  <th className="py-2.5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#2a2342]">
                {filtered.map((f) => (
                  <tr key={f.fileId} className="hover:bg-slate-50 dark:hover:bg-[#120e1f]/60">
                    <td className="py-3 pr-3">
                      <div className="flex items-center gap-2.5">
                        <span className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342] flex items-center justify-center shrink-0">
                          <FileIconBadge category={f.category} />
                        </span>
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-white truncate max-w-[210px] inline-flex items-center gap-1.5">
                            <span>{f.originalName || f.sanitizedName}</span>
                            {f.hasPassword && <Lock className="w-3 h-3 text-amber-500 shrink-0" />}
                          </p>
                          <p className="text-[11px] text-slate-500 uppercase font-mono">
                            .{f.extension} · {f.status}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 pr-3">
                      {f.shortLinkDeleted ? (
                        <button
                          type="button"
                          onClick={() => void handleRestoreLink(f)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-700/50 text-amber-700 dark:text-amber-300 font-semibold"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Restore /go/{f.shortCode}
                        </button>
                      ) : (
                        <a
                          href={`/go/${f.shortCode}`}
                          target="_blank"
                          rel="noreferrer"
                          className="font-mono font-semibold text-[#3977FF] hover:underline inline-flex items-center gap-1"
                        >
                          <Link2 className="w-3 h-3" />
                          /go/{f.shortCode}
                        </a>
                      )}
                    </td>
                    <td className="py-3 pr-3 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {formatBytes(f.sizeBytes)}
                    </td>
                    <td className="py-3 pr-3 font-mono text-slate-500 whitespace-nowrap">
                      {f.createdAt.slice(0, 10)}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono tabular-nums font-semibold">
                      {f.downloadCount}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono tabular-nums font-semibold">
                      {f.shareCount || 0}
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {!f.shortLinkDeleted && (
                          <>
                            <button
                              type="button"
                              aria-label={`Copy /go/${f.shortCode}`}
                              title="Copy link"
                              onClick={() => void handleCopy(f.shortCode)}
                              className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                            >
                              {copiedCode === f.shortCode ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              type="button"
                              aria-label={`Share /go/${f.shortCode}`}
                              title="Share link"
                              onClick={() => void handleShare(f)}
                              className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                            >
                              <Share2 className="w-3.5 h-3.5" />
                            </button>
                            <a
                              href={`/go/${f.shortCode}`}
                              target="_blank"
                              rel="noreferrer"
                              aria-label={`Open /go/${f.shortCode}`}
                              title="Open redirect link"
                              className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          </>
                        )}
                        <button
                          type="button"
                          aria-label={`Info for ${f.originalName}`}
                          title="File details"
                          onClick={() => setInfoTarget(f)}
                          className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                        >
                          <Info className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={f.status === 'active' ? `Pause ${f.originalName}` : `Activate ${f.originalName}`}
                          title={f.status === 'active' ? 'Pause' : 'Activate'}
                          onClick={() => void handleTogglePause(f)}
                          className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                        >
                          {f.status === 'active' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete uploaded file ${f.originalName}`}
                          title="Delete uploaded file"
                          onClick={() => setDeleteTarget(f)}
                          className="p-1.5 rounded hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </MotionCard>

      {infoTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-6 max-w-md w-full space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                File Metadata
              </h3>
              <button type="button" onClick={() => setInfoTarget(null)} className="text-slate-500">
                Close
              </button>
            </div>
            <div className="space-y-2 divide-y divide-slate-100 dark:divide-[#2a2342]">
              <div className="pt-1 flex justify-between gap-2">
                <span className="text-slate-500">Filename</span>
                <span className="font-semibold break-all text-right">{infoTarget.originalName}</span>
              </div>
              <div className="pt-2 flex justify-between gap-2">
                <span className="text-slate-500">Short Code</span>
                <span className="font-mono font-semibold">/go/{infoTarget.shortCode}</span>
              </div>
              <div className="pt-2 flex justify-between gap-2">
                <span className="text-slate-500">Size / MIME</span>
                <span className="font-mono">{formatBytes(infoTarget.sizeBytes)} · {infoTarget.mimeType}</span>
              </div>
              <div className="pt-2 flex justify-between gap-2">
                <span className="text-slate-500">Vault Provider</span>
                <span className="font-mono uppercase">{infoTarget.storageProvider}</span>
              </div>
              <div className="pt-2 flex justify-between gap-2">
                <span className="text-slate-500">Downloads / Shares</span>
                <span className="font-mono tabular-nums">{infoTarget.downloadCount} / {infoTarget.shareCount || 0}</span>
              </div>
              <div className="pt-2 space-y-1">
                <span className="text-slate-500">SHA-256 Checksum</span>
                <p className="font-mono text-[11px] break-all bg-slate-50 dark:bg-[#120e1f] p-2 rounded">
                  {infoTarget.sha256}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-6 max-w-md w-full space-y-4">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Delete Uploaded File Permanently?
            </h3>
            <p className="text-xs text-slate-600 dark:text-[#8b849b]">
              Deleting <span className="font-semibold text-slate-900 dark:text-white">{deleteTarget.originalName || deleteTarget.sanitizedName}</span> removes the actual stored file, its database record, and the connected short link <span className="font-mono">/go/{deleteTarget.shortCode}</span>, freeing <span className="font-mono">{formatBytes(deleteTarget.sizeBytes)}</span> of quota.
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
                disabled={deleting}
                onClick={() => void confirmDeleteFile()}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-rose-600 text-white disabled:opacity-60"
              >
                {deleting ? 'Deleting...' : 'Delete File'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
