import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileAudio,
  FileImage,
  FileText,
  FileVideo,
  Globe,
  HardDrive,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { formatBytes } from '../lib/core/fileValidator';
import { useAuth } from '../lib/authContext';
import { notifyWalletUpdated } from '../lib/walletSync';
import { AppLink, useRouter } from '../lib/router';
import { BrandLogo } from '../components/BrandLogo';
import { GoogleAdSenseSlot } from '../components/GoogleAdSenseSlot';
import { AdUnitCard } from '../components/SiteAdSlot';
import { REDIRECT_FLOW_STORAGE_KEY } from './redirect/RedirectEntryPage';
import type { FinalDownloadPageConfig, RedirectAdvertisement } from '../types/linkearn';

interface FinalFileInfo {
  fileId: string;
  fileName: string;
  sanitizedName: string;
  extension: string;
  category: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  scanStatus: string;
  scanDetails: string;
  downloadCount: number;
}

interface FinalDestinationInfo {
  title: string;
  destinationUrl: string;
  hostname: string;
}

interface FinalPageResponse {
  ok: boolean;
  targetType: 'file' | 'url';
  shortCode: string;
  finalConfig: FinalDownloadPageConfig;
  ad: RedirectAdvertisement | null;
  ads?: RedirectAdvertisement[];
  rewardCredited?: boolean;
  creditedPaise?: number;
  file?: FinalFileInfo;
  destination?: FinalDestinationInfo;
}

function getFlowToken(): string {
  try {
    return window.sessionStorage.getItem(REDIRECT_FLOW_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function FileCategoryIcon({ category }: { category?: string }) {
  switch (category) {
    case 'archives':
      return <Archive className="w-8 h-8 text-amber-600 dark:text-amber-400" />;
    case 'android':
      return <Smartphone className="w-8 h-8 text-emerald-600 dark:text-emerald-400" />;
    case 'images':
      return <FileImage className="w-8 h-8 text-sky-600 dark:text-sky-400" />;
    case 'audio':
      return <FileAudio className="w-8 h-8 text-violet-600 dark:text-violet-400" />;
    case 'video':
      return <FileVideo className="w-8 h-8 text-rose-600 dark:text-rose-400" />;
    case 'documents':
      return <FileText className="w-8 h-8 text-blue-600 dark:text-blue-400" />;
    default:
      return <HardDrive className="w-8 h-8 text-[#7c3aed] dark:text-[#c084fc]" />;
  }
}

export function DownloadLandingPage({ shortCode }: { shortCode: string }) {
  const { settings, refreshUserSession } = useAuth();
  const { navigate } = useRouter();

  const [data, setData] = useState<FinalPageResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [finalWait, setFinalWait] = useState(0);
  const [unlocking, setUnlocking] = useState(false);
  const [unlockedDownloadUrl, setUnlockedDownloadUrl] = useState('');
  const [unlockedExternalUrl, setUnlockedExternalUrl] = useState('');

  const loadFinalPage = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const flowToken = getFlowToken();
      const res = await fetch(`/api/redirect/final/${encodeURIComponent(shortCode)}`, {
        credentials: 'include',
        headers: flowToken ? { 'X-Redirect-Flow': flowToken } : {},
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        if (typeof json.redirectTo === 'string' && json.redirectTo) {
          navigate(json.redirectTo);
          return;
        }
        setErrorMsg(json.error || 'Redirect verification is required before opening this download.');
        setLoading(false);
        return;
      }
      const typed = json as FinalPageResponse;
      setData(typed);
      setFinalWait(Math.max(0, Number(typed.finalConfig?.countdownSeconds || 0)));
      setLoading(false);
      if (typed.rewardCredited) {
        notifyWalletUpdated();
        void refreshUserSession();
      }
    } catch {
      setErrorMsg('Unable to reach server download vault.');
      setLoading(false);
    }
  }, [navigate, refreshUserSession, shortCode]);

  useEffect(() => {
    void loadFinalPage();
  }, [loadFinalPage]);

  useEffect(() => {
    if (finalWait <= 0) return;
    const id = window.setInterval(() => {
      setFinalWait((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [finalWait]);

  const handleFinalAction = async () => {
    if (!data || finalWait > 0 || unlocking) return;
    setUnlocking(true);
    setErrorMsg('');
    try {
      const flowToken = getFlowToken();
      const res = await fetch(`/api/redirect/final-download/${encodeURIComponent(shortCode)}`, {
        method: 'POST',
        credentials: 'include',
        headers: flowToken ? { 'X-Redirect-Flow': flowToken } : {},
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        if (typeof json.redirectTo === 'string' && json.redirectTo) {
          navigate(json.redirectTo);
          return;
        }
        setErrorMsg(json.error || 'Failed to prepare verified download.');
        return;
      }

      if (json.targetType === 'file' && json.downloadUrl) {
        setUnlockedDownloadUrl(String(json.downloadUrl));
        if (json.rewardStatus !== 'already_credited') {
          setData((prev) =>
            prev && prev.file
              ? {
                  ...prev,
                  file: {
                    ...prev.file,
                    downloadCount: (prev.file.downloadCount || 0) + 1,
                  },
                }
              : prev
          );
        }
        const a = document.createElement('a');
        a.href = String(json.downloadUrl);
        a.download = String(json.fileName || 'download');
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } else if (json.destinationUrl) {
        setUnlockedExternalUrl(String(json.destinationUrl));
        window.location.assign(String(json.destinationUrl));
      }
      if (json.rewardCredited) {
        notifyWalletUpdated();
        void refreshUserSession();
      }
    } catch {
      setErrorMsg('Network error triggering download.');
    } finally {
      setUnlocking(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4 py-16 text-center">
        <div className="space-y-3">
          <Clock className="w-8 h-8 mx-auto text-[#7c3aed] animate-spin" />
          <p className="text-sm text-slate-600 dark:text-[#8b849b]">
            Verifying completed redirect checkpoints for /go/{shortCode}...
          </p>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16 text-center space-y-4">
        <AlertTriangle className="w-10 h-10 mx-auto text-amber-500" />
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-[#F5F7FF]">
          Verification Required
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {errorMsg || 'Please complete the redirect checkpoints starting from the short link.'}
        </p>
        <div className="flex justify-center gap-3">
          <AppLink
            href={`/go/${shortCode}`}
            className="inline-flex items-center px-5 py-2.5 text-sm font-semibold text-white bg-gradient-to-r from-[#8a2be2] to-[#3977ff] rounded-xl"
          >
            Start From /go/{shortCode}
          </AppLink>
          <AppLink
            href="/"
            className="inline-flex items-center px-4 py-2.5 text-sm font-medium border border-slate-300 dark:border-[#2a2342] rounded-xl"
          >
            Home
          </AppLink>
        </div>
      </div>
    );
  }

  const { finalConfig, ad, ads, file, destination, targetType } = data;
  const finalAds = ads && ads.length > 0 ? ads : ad ? [ad] : [];
  const isCleanFile = targetType === 'file' && file;

  return (
    <div className="bg-slate-50 dark:bg-[#0b0914] py-10 px-4 sm:px-6">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Unique Vault Completion Banner (Distinct from Steps 1-8) */}
        <section className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-3xl overflow-hidden shadow-lg shadow-slate-200/50 dark:shadow-black/40">
          <div className="px-6 sm:px-8 py-5 bg-gradient-to-r from-[#1e1b4b] via-[#312e81] to-[#1d4ed8] text-white flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4">
              <BrandLogo
                logoUrl={settings.logoUrl}
                siteName={settings.siteName || 'LinkEarn'}
                heightClass="h-8 sm:h-9"
                forceDark
              />
              <div>
                <p className="text-xs font-mono text-indigo-200">
                  Verified Delivery · /go/{shortCode}
                </p>
                <h1 className="font-display text-lg sm:text-xl font-bold">
                  {finalConfig.title}
                </h1>
              </div>
            </div>

            <div className="le-timer-glow-ready inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 text-xs font-semibold">
              <CheckCircle2 className="w-4 h-4" />
              <span>Verified · Ready for Download</span>
            </div>
          </div>

          <div className="p-6 sm:p-8 space-y-6">
            <p className="text-sm text-slate-600 dark:text-[#8b849b]">
              {finalConfig.subtitle}
            </p>

            {/* Primary File or Destination Showcase */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center p-5 sm:p-6 rounded-2xl bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342]">
              <div className="md:col-span-8 flex items-start gap-4 min-w-0">
                <div className="w-16 h-16 rounded-2xl bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] flex items-center justify-center shrink-0">
                  {isCleanFile ? (
                    <FileCategoryIcon category={file.category} />
                  ) : (
                    <Globe className="w-8 h-8 text-[#3977ff]" />
                  )}
                </div>

                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-[#8b849b]">
                    <span className="font-mono uppercase font-semibold text-[#7c3aed] dark:text-[#c084fc]">
                      {isCleanFile ? `${file.category} · .${file.extension}` : 'Verified Destination URL'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Status: Ready</span>
                  </div>

                  <h2
                    data-testid="final-download-filename"
                    className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white break-words"
                  >
                    {isCleanFile ? (
                      <>
                        <span className="block text-xs font-mono uppercase tracking-wider text-emerald-600 dark:text-emerald-400 mb-0.5">
                          File Ready to Download:
                        </span>
                        <span>{file.fileName}</span>
                      </>
                    ) : (
                      destination?.title || 'Verified External Destination'
                    )}
                  </h2>

                  {isCleanFile ? (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                      {finalConfig.showFileSize && (
                        <span>Size: {formatBytes(file.sizeBytes)}</span>
                      )}
                      <span>MIME: {file.mimeType}</span>
                      <span>Downloads: {file.downloadCount}</span>
                    </div>
                  ) : (
                    <p className="text-xs font-mono text-slate-600 dark:text-slate-300 break-all">
                      Host: {destination?.hostname} · {destination?.destinationUrl}
                    </p>
                  )}

                  {isCleanFile && finalConfig.showChecksum && (
                    <p className="text-[11px] font-mono text-slate-500 dark:text-[#8b849b] break-all pt-1">
                      SHA-256: {file.sha256}
                    </p>
                  )}
                </div>
              </div>

              <div className="md:col-span-4 flex flex-col gap-2.5">
                {finalWait > 0 && (
                  <div className="le-timer-glow inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-[#8a2be2]/50 bg-[#8a2be2]/10 text-xs font-mono font-bold text-[#7c3aed] dark:text-[#d8b4fe]">
                    <Clock className="w-3.5 h-3.5 animate-pulse" />
                    <span>Wait {finalWait}s</span>
                  </div>
                )}
                <button
                  type="button"
                  disabled={finalWait > 0 || unlocking}
                  onClick={() => void handleFinalAction()}
                  className="le-btn-shine w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-[#8a2be2] to-[#3977ff] hover:opacity-95 disabled:from-slate-400 disabled:to-slate-400 dark:disabled:from-slate-700 dark:disabled:to-slate-700 disabled:cursor-not-allowed transition-all shadow-lg shadow-[#8a2be2]/25"
                >
                  {isCleanFile ? <Download className="w-4 h-4" /> : <ExternalLink className="w-4 h-4" />}
                  <span>
                    {finalWait > 0
                      ? `Wait ${finalWait}s`
                      : unlocking
                        ? 'Preparing Download...'
                        : finalConfig.buttonText || 'Download'}
                  </span>
                </button>

                <div className="flex items-center justify-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{isCleanFile ? 'Verified Clean File' : 'Verified Destination Link'}</span>
                </div>
              </div>
            </div>

            {errorMsg && (
              <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {errorMsg}
              </p>
            )}

            {unlockedDownloadUrl && (
              <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 flex flex-wrap items-center justify-between gap-3 text-xs">
                <span className="text-emerald-800 dark:text-emerald-200 font-medium">
                  Signed file download started. If it did not start automatically, use the direct button:
                </span>
                <a
                  href={unlockedDownloadUrl}
                  download={file?.fileName || file?.sanitizedName || 'download'}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold"
                >
                  Save File Now
                </a>
              </div>
            )}

            {unlockedExternalUrl && (
              <div className="p-4 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 flex flex-wrap items-center justify-between gap-3 text-xs">
                <span className="text-blue-800 dark:text-blue-200 font-medium break-all">
                  Redirecting to {unlockedExternalUrl}
                </span>
                <a
                  href={unlockedExternalUrl}
                  className="px-3.5 py-1.5 rounded-lg bg-blue-600 text-white font-semibold shrink-0"
                >
                  Continue Now
                </a>
              </div>
            )}

            {/* Assigned Final Page Advertisements */}
            {finalAds.length > 0 && (
              <div className="space-y-4">
                {finalAds.map((item) => (
                  <AdUnitCard key={item.adId} ad={item} trackImpression />
                ))}
              </div>
            )}
          </div>
        </section>

        <GoogleAdSenseSlot placement="final_download_page" />
      </div>
    </div>
  );
}
