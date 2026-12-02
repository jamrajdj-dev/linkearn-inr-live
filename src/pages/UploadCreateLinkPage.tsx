import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  FileUp,
  Lock,
  Pause,
  Play,
  QrCode,
  RefreshCw,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { useAuth } from '../lib/authContext';
import { formatBytes } from '../lib/core/fileValidator';
import { formatDurationSeconds, shareShortLink } from '../lib/core/shareUtils';
import { AppLink } from '../lib/router';
import { MotionCard } from '../components/PageMotion';
import { GoogleAdSenseSlot } from '../components/GoogleAdSenseSlot';
import { LiveCpmBanner } from '../components/LiveCpmBanner';
import { useToast } from '../components/ToastProvider';
import type { UploadedFileRecord } from '../types/linkearn';

interface QuotaInfo {
  usedBytes: number;
  maxQuotaBytes: number;
  maxFileSizeBytes: number;
  activeProvider: string;
  allowedExtraExtensions: string[];
}

interface LiveUploadMetrics {
  loadedBytes: number;
  totalBytes: number;
  pct: number;
  speedBps: number;
  etaSeconds: number;
  phase: 'uploading' | 'verifying' | 'completed';
}

export function UploadCreateLinkPage() {
  const { getIdToken } = useAuth();
  const { pushToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeXhrRef = useRef<XMLHttpRequest | null>(null);
  const uploadLockRef = useRef(false);

  const [files, setFiles] = useState<UploadedFileRecord[]>([]);
  const [quota, setQuota] = useState<QuotaInfo>({
    usedBytes: 0,
    maxQuotaBytes: 500 * 1024 * 1024,
    maxFileSizeBytes: 50 * 1024 * 1024,
    activeProvider: 'local_private',
    allowedExtraExtensions: [],
  });
  const [loading, setLoading] = useState(true);
  const [dragActive, setDragActive] = useState(false);

  const [showOptions, setShowOptions] = useState(false);
  const [customAlias, setCustomAlias] = useState('');
  const [filePassword, setFilePassword] = useState('');
  const [expiresAt, setExpiresAt] = useState('');

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [justUploaded, setJustUploaded] = useState<UploadedFileRecord | null>(null);

  const [uploading, setUploading] = useState(false);
  const [metrics, setMetrics] = useState<LiveUploadMetrics>({
    loadedBytes: 0,
    totalBytes: 0,
    pct: 0,
    speedBps: 0,
    etaSeconds: 0,
    phase: 'uploading',
  });
  const [uploadError, setUploadError] = useState('');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [qrModal, setQrModal] = useState<{ code: string; url: string; dataUrl: string } | null>(null);
  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState<UploadedFileRecord | null>(null);

  const loadMine = useCallback(async () => {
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
      pushToast('Unable to fetch your uploaded files.', 'error');
    } finally {
      setLoading(false);
    }
  }, [getIdToken, pushToast]);

  useEffect(() => {
    void loadMine();
  }, [loadMine]);

  const startUpload = async (fileToUpload?: File) => {
    if (uploading || uploadLockRef.current) return;
    const targetFile = fileToUpload || selectedFile;
    if (!targetFile) {
      setUploadError('Choose a file first.');
      return;
    }

    uploadLockRef.current = true;
    setUploadError('');
    setJustUploaded(null);
    setUploading(true);
    setMetrics({
      loadedBytes: 0,
      totalBytes: targetFile.size,
      pct: 0,
      speedBps: 0,
      etaSeconds: 0,
      phase: 'uploading',
    });

    const startTimeMs = Date.now();

    try {
      const token = await getIdToken();
      const formData = new FormData();
      formData.append('file', targetFile);
      if (customAlias.trim()) formData.append('customAlias', customAlias.trim());
      if (filePassword.trim()) formData.append('password', filePassword.trim());
      if (expiresAt.trim()) formData.append('expiresAt', new Date(expiresAt).toISOString());

      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        activeXhrRef.current = xhr;
        xhr.open('POST', '/api/uploads/create');
        xhr.withCredentials = true;
        xhr.timeout = 15 * 60 * 1000;
        if (token) {
          xhr.setRequestHeader('Authorization', `Bearer ${token}`);
        }

        xhr.upload.onprogress = (ev) => {
          const total = ev.lengthComputable && ev.total > 0 ? ev.total : targetFile.size;
          const loaded = Math.min(total, ev.loaded);
          const elapsedSec = Math.max(0.15, (Date.now() - startTimeMs) / 1000);
          const speedBps = loaded / elapsedSec;
          const remainingBytes = Math.max(0, total - loaded);
          const etaSeconds = speedBps > 0 ? remainingBytes / speedBps : 0;

          if (loaded >= total) {
            setMetrics({
              loadedBytes: total,
              totalBytes: total,
              pct: 99,
              speedBps,
              etaSeconds: 0,
              phase: 'verifying',
            });
          } else {
            const pct = Math.min(98, Math.max(1, Math.round((loaded / total) * 100)));
            setMetrics({
              loadedBytes: loaded,
              totalBytes: total,
              pct,
              speedBps,
              etaSeconds,
              phase: 'uploading',
            });
          }
        };

        xhr.upload.onloadend = () => {
          setMetrics((prev) =>
            prev.phase === 'completed'
              ? prev
              : {
                  ...prev,
                  loadedBytes: prev.totalBytes || targetFile.size,
                  pct: Math.max(prev.pct, 99),
                  etaSeconds: 0,
                  phase: 'verifying',
                }
          );
        };

        xhr.onload = () => {
          activeXhrRef.current = null;
          let parsed: { error?: string; file?: UploadedFileRecord; shortUrl?: string } = {};
          try {
            parsed = JSON.parse(xhr.responseText);
          } catch {
            // ignore JSON parse failure
          }
          if (xhr.status >= 200 && xhr.status < 300 && parsed.file) {
            setMetrics({
              loadedBytes: targetFile.size,
              totalBytes: targetFile.size,
              pct: 100,
              speedBps: targetFile.size / Math.max(0.2, (Date.now() - startTimeMs) / 1000),
              etaSeconds: 0,
              phase: 'completed',
            });
            pushToast(`Short link /go/${parsed.file.shortCode} created!`, 'success');
            setJustUploaded(parsed.file);
            setSelectedFile(null);
            setCustomAlias('');
            setFilePassword('');
            setExpiresAt('');
            void loadMine();
            resolve();
          } else {
            reject(new Error(parsed.error || `Upload failed (HTTP ${xhr.status}).`));
          }
        };

        xhr.onerror = () => {
          activeXhrRef.current = null;
          reject(new Error('Network error during file upload.'));
        };

        xhr.ontimeout = () => {
          activeXhrRef.current = null;
          reject(new Error('Upload timed out. Click Retry Upload to try again.'));
        };

        xhr.onabort = () => {
          activeXhrRef.current = null;
          reject(new Error('Upload cancelled by user.'));
        };

        xhr.send(formData);
      });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      uploadLockRef.current = false;
      setUploading(false);
    }
  };

  const cancelUpload = () => {
    if (activeXhrRef.current) {
      activeXhrRef.current.abort();
    }
  };

  const handleCopy = async (shortCode: string) => {
    const fullUrl = `${window.location.origin}/go/${shortCode}`;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedCode(shortCode);
      pushToast(`Copied ${fullUrl}`, 'success');
      setTimeout(() => setCopiedCode(null), 2000);
    } catch {
      pushToast('Clipboard copy blocked by browser.', 'error');
    }
  };

  const handleShare = async (item: UploadedFileRecord) => {
    const res = await shareShortLink({
      shortCode: item.shortCode,
      title: item.originalName || item.sanitizedName,
      getIdToken,
    });
    if (res.method === 'cancelled') return;
    if (!res.ok) {
      pushToast('Could not share or copy short link.', 'error');
      return;
    }
    pushToast(
      res.method === 'native' ? `Shared /go/${item.shortCode}` : `Link /go/${item.shortCode} copied for sharing.`,
      'success'
    );
    if (typeof res.shareCount === 'number') {
      setFiles((prev) =>
        prev.map((f) => (f.shortCode === item.shortCode ? { ...f, shareCount: res.shareCount } : f))
      );
      if (justUploaded?.shortCode === item.shortCode) {
        setJustUploaded((prev) => (prev ? { ...prev, shareCount: res.shareCount } : prev));
      }
    }
  };

  const handleQr = async (shortCode: string) => {
    const fullUrl = `${window.location.origin}/go/${shortCode}`;
    try {
      const res = await fetch(`/api/qr?url=${encodeURIComponent(fullUrl)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'QR failed');
      setQrModal({ code: shortCode, url: fullUrl, dataUrl: data.dataUrl });
    } catch {
      pushToast('Unable to generate QR code.', 'error');
    }
  };

  const handleTogglePause = async (item: UploadedFileRecord) => {
    const nextStatus = item.status === 'active' ? 'paused' : 'active';
    try {
      const token = await getIdToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(`/api/uploads/${encodeURIComponent(item.shortCode)}`, {
        method: 'PATCH',
        headers,
        credentials: 'include',
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Update failed');
      pushToast(`File link /go/${item.shortCode} is now ${nextStatus}.`, 'success');
      void loadMine();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Status update failed.', 'error');
    }
  };

  const confirmDelete = async () => {
    if (!deleteConfirmTarget) return;
    const target = deleteConfirmTarget;
    try {
      const token = await getIdToken();
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(`/api/uploads/${encodeURIComponent(target.shortCode)}`, {
        method: 'DELETE',
        headers,
        credentials: 'include',
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Delete failed');
      }
      pushToast(`Deleted file & short link /go/${target.shortCode}. Storage quota freed.`, 'success');
      if (justUploaded?.shortCode === target.shortCode) setJustUploaded(null);
      setDeleteConfirmTarget(null);
      void loadMine();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to delete file.', 'error');
    }
  };

  const usedPct = Math.min(100, Math.round((quota.usedBytes / Math.max(1, quota.maxQuotaBytes)) * 100));

  return (
    <div className="space-y-6">
      {/* Header & Storage Quota Strip */}
      <MotionCard delay={0.03} className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#8a2be2]">
            <FileUp className="w-4 h-4" />
            <span>Upload &amp; Auto Short Link</span>
          </div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-[#F5F7FF]">
            Real-time file upload with automatic 8-step short link
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Supported: ZIP, RAR, 7Z, APK, PDF, DOCX, XLSX, PPTX, JPG, PNG, WEBP, MP3, WAV, MP4, WEBM, MKV · Max:{' '}
            <span className="font-mono font-medium">{formatBytes(quota.maxFileSizeBytes)}</span>
          </p>
        </div>

        <div className="w-full md:w-72 bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342] rounded-xl p-3.5 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400">Storage Used</span>
            <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
              {formatBytes(quota.usedBytes)} / {formatBytes(quota.maxQuotaBytes)}
            </span>
          </div>
          <svg viewBox="0 0 100 3" preserveAspectRatio="none" className="w-full h-2 rounded overflow-hidden" aria-hidden="true">
            <rect x="0" y="0" width="100" height="3" className="fill-slate-200 dark:fill-[#2a2342]" />
            <rect x="0" y="0" width={usedPct} height="3" className="fill-[#7c3aed]" />
          </svg>
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span>Vault: <span className="font-mono uppercase">{quota.activeProvider}</span></span>
            <AppLink href="/dashboard/uploads" className="text-[#3977FF] font-semibold hover:underline">
              Open My Uploads →
            </AppLink>
          </div>
        </div>
      </MotionCard>

      <LiveCpmBanner />

      {/* Dropzone + Optional Link Controls */}
      <MotionCard delay={0.08} highlight className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            disabled={uploading}
            onClick={() => setShowOptions((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-[#8b849b] hover:text-[#7c3aed] dark:hover:text-[#c084fc] disabled:opacity-50"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Optional Custom Alias, Password &amp; Expiry</span>
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showOptions ? 'rotate-180' : ''}`} />
          </button>
          <span className="text-[11px] text-slate-500 dark:text-[#8b849b]">
            Auto-connects to <span className="font-mono">/go/:shortCode</span>
          </span>
        </div>

        {showOptions && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="upload-alias" className="block text-[11px] font-medium text-slate-500 mb-1">
                Custom Alias (optional)
              </label>
              <input
                id="upload-alias"
                type="text"
                disabled={uploading}
                value={customAlias}
                onChange={(e) => setCustomAlias(e.target.value)}
                placeholder="my-pack-2026"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-xs font-mono"
              />
            </div>
            <div>
              <label htmlFor="upload-pw" className="block text-[11px] font-medium text-slate-500 mb-1">
                Download Password (optional)
              </label>
              <input
                id="upload-pw"
                type="password"
                disabled={uploading}
                value={filePassword}
                onChange={(e) => setFilePassword(e.target.value)}
                placeholder="Min 4 chars"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-xs"
              />
            </div>
            <div>
              <label htmlFor="upload-exp" className="block text-[11px] font-medium text-slate-500 mb-1">
                Expiration Date (optional)
              </label>
              <input
                id="upload-exp"
                type="datetime-local"
                disabled={uploading}
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-xs"
              />
            </div>
          </div>
        )}

        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!uploading) setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            const dropped = e.dataTransfer.files?.[0];
            if (dropped && !uploading) {
              setSelectedFile(dropped);
              setUploadError('');
              void startUpload(dropped);
            }
          }}
          onClick={() => !uploading && fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          aria-label="Upload file immediately to create a short link"
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && !uploading) fileInputRef.current?.click();
          }}
          className={`border-2 border-dashed rounded-xl p-8 sm:p-10 text-center transition-colors ${
            uploading
              ? 'border-[#3977FF]/60 bg-slate-50 dark:bg-[#120e1f] cursor-wait'
              : dragActive
                ? 'border-[#3977FF] bg-[#3977FF]/10 cursor-pointer'
                : 'border-slate-300 dark:border-[#2a2342] hover:border-[#8a2be2]/70 bg-slate-50/70 dark:bg-[#120e1f] cursor-pointer'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            aria-label="Select file to upload"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f && !uploading) {
                setSelectedFile(f);
                setUploadError('');
                void startUpload(f);
              }
            }}
          />
          <UploadCloud className="w-10 h-10 mx-auto text-[#3977FF] mb-3" />
          {uploading && selectedFile ? (
            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-900 dark:text-white break-all">
                {metrics.phase === 'verifying'
                  ? `Verifying & saving ${selectedFile.name}...`
                  : `Uploading ${selectedFile.name}...`}
              </p>
              <p className="text-xs font-mono text-[#3977FF] tabular-nums">
                {metrics.pct}% · {formatBytes(metrics.loadedBytes)} / {formatBytes(metrics.totalBytes)}
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                Drop a file here or click to select — your /go/ short link creates automatically
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Real byte progress, magic-byte safety verification, and 8-step monetized redirect routing.
              </p>
            </div>
          )}
        </div>

        {/* Real-Time Progress Panel */}
        {uploading && (
          <div className="space-y-3 p-4 sm:p-5 rounded-xl bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342]">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="space-y-0.5">
                <p className="font-semibold text-slate-900 dark:text-white">
                  {metrics.phase === 'verifying'
                    ? 'Verifying & saving file on server...'
                    : 'Transferring file bytes...'}
                </p>
                <p className="font-mono text-slate-500 dark:text-[#8b849b] tabular-nums">
                  {formatBytes(metrics.loadedBytes)} / {formatBytes(metrics.totalBytes)} ·{' '}
                  {metrics.speedBps > 0 ? `${formatBytes(metrics.speedBps)}/s` : 'Calculating speed...'} ·{' '}
                  {metrics.phase === 'verifying'
                    ? 'Finalizing record...'
                    : `ETA: ${formatDurationSeconds(metrics.etaSeconds)}`}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono text-base font-bold text-[#3977FF] tabular-nums">
                  {metrics.pct}%
                </span>
                <button
                  type="button"
                  onClick={cancelUpload}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#E05252] border border-[#E05252]/40 rounded-md hover:bg-[#E05252]/10"
                >
                  <X className="w-3.5 h-3.5" />
                  Cancel
                </button>
              </div>
            </div>
            <svg viewBox="0 0 100 3" preserveAspectRatio="none" className="w-full h-2.5 rounded overflow-hidden" aria-hidden="true">
              <rect x="0" y="0" width="100" height="3" className="fill-slate-200 dark:fill-[#2a2342]" />
              <rect x="0" y="0" width={metrics.pct} height="3" className="fill-[#3977ff]" />
            </svg>
          </div>
        )}

        {uploadError && (
          <div
            role="alert"
            className="p-3.5 rounded-lg bg-rose-50 dark:bg-[#E05252]/15 border border-rose-200 dark:border-[#E05252]/40 flex items-center justify-between gap-3 text-xs text-rose-800 dark:text-rose-200"
          >
            <span>{uploadError}</span>
            {selectedFile && !uploading && (
              <button
                type="button"
                onClick={() => void startUpload()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#E05252] text-white font-semibold shrink-0"
              >
                <RefreshCw className="w-3 h-3" />
                Retry Upload
              </button>
            )}
          </div>
        )}

        {justUploaded && (
          <div className="p-4 sm:p-5 rounded-xl bg-emerald-50 dark:bg-[#16A36A]/15 border border-emerald-200 dark:border-[#16A36A]/40 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800 dark:text-[#2ecc71]">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Upload Completed (100%) · Short Link Ready</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                {justUploaded.originalName || justUploaded.sanitizedName} ({formatBytes(justUploaded.sizeBytes)})
              </p>
              <a
                href={`/go/${justUploaded.shortCode}`}
                target="_blank"
                rel="noreferrer"
                className="block font-mono text-sm font-bold text-emerald-900 dark:text-white hover:underline break-all"
              >
                {typeof window !== 'undefined' ? window.location.origin : ''}/go/{justUploaded.shortCode}
              </a>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleCopy(justUploaded.shortCode)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#16A36A] hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                {copiedCode === justUploaded.shortCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedCode === justUploaded.shortCode ? 'Copied' : 'Copy Link'}
              </button>
              <button
                type="button"
                onClick={() => void handleShare(justUploaded)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-300 dark:border-[#16A36A]/50 text-xs font-semibold text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-[#16A36A]/20"
              >
                <Share2 className="w-3.5 h-3.5" />
                Share
              </button>
              <a
                href={`/go/${justUploaded.shortCode}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-300 dark:border-[#16A36A]/50 text-xs font-semibold text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-[#16A36A]/20"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open
              </a>
              <button
                type="button"
                onClick={() => void handleQr(justUploaded.shortCode)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-300 dark:border-[#16A36A]/50 text-xs font-semibold text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-[#16A36A]/20"
              >
                <QrCode className="w-3.5 h-3.5" />
                QR
              </button>
            </div>
          </div>
        )}
      </MotionCard>

      <GoogleAdSenseSlot placement="upload_page" />

      {/* Recent Uploads Table */}
      <MotionCard delay={0.14} className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-[#2a2342] flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-[#F5F7FF]">
            Recent Uploaded Files ({files.length})
          </h3>
          <AppLink href="/dashboard/uploads" className="text-xs font-semibold text-[#7c3aed] dark:text-[#c084fc] hover:underline">
            Manage All in My Uploads →
          </AppLink>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading uploaded files...</div>
        ) : files.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No files uploaded yet. Drop a permitted file above to create your first `/go/` short link.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-[#120e1f] text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-[#2a2342]">
                <tr>
                  <th className="px-5 py-3 font-medium">File &amp; Short Link</th>
                  <th className="px-4 py-3 font-medium">Size</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Downloads</th>
                  <th className="px-4 py-3 font-medium text-right">Shares</th>
                  <th className="px-5 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#2a2342]/70">
                {files.slice(0, 8).map((item) => (
                  <tr key={item.shortCode} className="hover:bg-slate-50/70 dark:hover:bg-[#120e1f]/60">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-slate-900 dark:text-white truncate max-w-[220px]">
                          {item.originalName || item.sanitizedName}
                        </span>
                        {item.hasPassword && <Lock className="w-3.5 h-3.5 text-[#E7A23B]" />}
                      </div>
                      {item.shortLinkDeleted ? (
                        <span className="text-xs font-mono text-amber-600 dark:text-amber-400">
                          Short link removed
                        </span>
                      ) : (
                        <a
                          href={`/go/${item.shortCode}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs font-mono text-[#3977FF] hover:underline"
                        >
                          /go/{item.shortCode}
                        </a>
                      )}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                      {formatBytes(item.sizeBytes)}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center px-2 py-1 rounded text-xs font-medium capitalize ${
                          item.status === 'active'
                            ? 'bg-emerald-50 dark:bg-[#16A36A]/15 text-[#16A36A]'
                            : 'bg-amber-50 dark:bg-[#E7A23B]/15 text-[#E7A23B]'
                        }`}
                      >
                        {item.status}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums">
                      {item.downloadCount}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums">
                      {item.shareCount || 0}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        {!item.shortLinkDeleted && (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleCopy(item.shortCode)}
                              aria-label={`Copy ${item.shortCode}`}
                              title="Copy short link"
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#120e1f]"
                            >
                              {copiedCode === item.shortCode ? (
                                <Check className="w-3.5 h-3.5 text-[#16A36A]" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleShare(item)}
                              aria-label={`Share ${item.shortCode}`}
                              title="Share short link"
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#120e1f]"
                            >
                              <Share2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleQr(item.shortCode)}
                              aria-label={`QR ${item.shortCode}`}
                              title="QR Code"
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#120e1f]"
                            >
                              <QrCode className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleTogglePause(item)}
                          aria-label={item.status === 'active' ? `Pause ${item.shortCode}` : `Activate ${item.shortCode}`}
                          title={item.status === 'active' ? 'Pause link' : 'Activate link'}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#120e1f]"
                        >
                          {item.status === 'active' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteConfirmTarget(item)}
                          aria-label={`Delete uploaded file ${item.sanitizedName}`}
                          title="Delete uploaded file"
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-[#2a2342] text-[#E05252] hover:bg-rose-50 dark:hover:bg-[#E05252]/10"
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

      {qrModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-6 max-w-sm w-full text-center space-y-4">
            <h4 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              QR Code · /go/{qrModal.code}
            </h4>
            <img src={qrModal.dataUrl} alt={`QR for /go/${qrModal.code}`} className="mx-auto w-56 h-56 rounded-lg bg-white p-2" />
            <p className="text-xs font-mono text-slate-500 break-all">{qrModal.url}</p>
            <div className="flex gap-2 justify-center">
              <a
                href={qrModal.dataUrl}
                download={`linkearn-go-${qrModal.code}.png`}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#3977FF] rounded-lg"
              >
                Download PNG
              </a>
              <button
                type="button"
                onClick={() => setQrModal(null)}
                className="px-4 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteConfirmTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-6 max-w-md w-full space-y-4">
            <h4 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Delete Uploaded File &amp; Short Link?
            </h4>
            <p className="text-xs text-slate-600 dark:text-[#8b849b]">
              Permanently deleting <span className="font-semibold text-slate-900 dark:text-white">{deleteConfirmTarget.originalName || deleteConfirmTarget.sanitizedName}</span> removes the stored file from vault storage, deletes its database record, removes <span className="font-mono">/go/{deleteConfirmTarget.shortCode}</span>, and frees <span className="font-mono">{formatBytes(deleteConfirmTarget.sizeBytes)}</span> of quota.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmTarget(null)}
                className="px-4 py-2 text-xs rounded-lg border border-slate-300 dark:border-[#2a2342]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmDelete()}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-rose-600 text-white"
              >
                Delete File Permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
