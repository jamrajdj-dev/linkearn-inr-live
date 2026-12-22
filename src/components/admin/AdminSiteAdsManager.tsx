import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Code2,
  Copy,
  Eye,
  EyeOff,
  Globe,
  ImagePlus,
  Megaphone,
  Pencil,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../lib/authContext';
import { useToast } from '../ToastProvider';
import { detectPastedAdSnippet, parseAdEmbed } from '../../lib/core/adEmbedParser';
import { DEFAULT_SITE_DOMAIN, filterShortLinkPlacements } from '../../lib/core/adRouteGuard';
import { apiFetch } from '../../lib/sessionMemory';
import type { RedirectAdvertisement, SiteAdPlacement } from '../../types/linkearn';

const PLACEMENT_OPTIONS: Array<{ id: SiteAdPlacement; label: string; hint: string }> = [
  {
    id: 'redirect_steps',
    label: 'Short Link & Redirect Steps (1–8)',
    hint: 'Runs on /go/:code & verification steps 1–8',
  },
  {
    id: 'final_page',
    label: 'Final Download / Target Page',
    hint: 'Runs beside Download / Unlock button (/download/:code)',
  },
];

function classifyAdSlotKind(ad: RedirectAdvertisement): string {
  if (ad.adType === 'sponsor_card') return 'Smartlink';
  if (ad.adType === 'image_banner') return 'Image Banner';
  if (ad.adType === 'banner') return 'Banner';
  if (ad.adType === 'native') return 'Native Ad';
  if (ad.adType === 'script_notice') return 'Notice';
  if (ad.adType === 'html_embed') {
    const parsed = parseAdEmbed(ad.customHtml || '');
    if (parsed.scripts.length > 0 && !parsed.hasVisibleMarkup) {
      return 'Social Bar / Popunder Script';
    }
    return 'Native Embed / Script';
  }
  return ad.adType;
}

function getRawAdCode(ad: RedirectAdvertisement): string {
  if (ad.adType === 'html_embed') {
    return ad.customHtml || '';
  }
  return ad.targetUrl || ad.headline || '';
}

function copyTextFallback(text: string): boolean {
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    textarea.remove();
    return ok;
  } catch {
    return false;
  }
}

export function AdminSiteAdsManager({
  canWrite,
  initialAds,
  onChanged,
}: {
  canWrite: boolean;
  initialAds?: RedirectAdvertisement[];
  onChanged?: (ads: RedirectAdvertisement[]) => void;
}) {
  const { settings } = useAuth();
  const { pushToast } = useToast();
  const activeSiteName = settings.siteName || 'LinkEarn';
  const activeDomain = settings.siteDomain || DEFAULT_SITE_DOMAIN;

  const [ads, setAds] = useState<RedirectAdvertisement[]>(initialAds || []);
  const [loading, setLoading] = useState(!initialAds);
  const [saving, setSaving] = useState(false);
  const [reorderingId, setReorderingId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const formRef = useRef<HTMLFormElement | null>(null);
  const copiedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  const [editingAdId, setEditingAdId] = useState<string | null>(null);
  const [adTitle, setAdTitle] = useState('');
  const [adType, setAdType] = useState<RedirectAdvertisement['adType']>('sponsor_card');
  const [adWebsiteSource, setAdWebsiteSource] = useState(activeDomain);
  const [adPlacementLabel, setAdPlacementLabel] = useState('Sponsored Partner');
  const [adSlotOrder, setAdSlotOrder] = useState<number>(Math.max(1, (initialAds?.length || 0) + 1));
  const [adHeadline, setAdHeadline] = useState('');
  const [adBody, setAdBody] = useState('');
  const [adCta, setAdCta] = useState('Visit Partner');
  const [adTargetUrl, setAdTargetUrl] = useState('');
  const [adImageUrl, setAdImageUrl] = useState('');
  const [adCustomHtml, setAdCustomHtml] = useState('');
  const [adBadge, setAdBadge] = useState('Sponsored');
  const [adActive, setAdActive] = useState(true);
  const [adPlacements, setAdPlacements] = useState<SiteAdPlacement[]>([
    'redirect_steps',
    'final_page',
  ]);
  const [adSteps, setAdSteps] = useState<number[]>([1, 2, 3, 4, 5, 6, 7, 8]);
  const [quickPasteInput, setQuickPasteInput] = useState('');

  const loadAds = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/admin/redirect/config', { credentials: 'include' });
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data.ads) ? (data.ads as RedirectAdvertisement[]) : [];
        setAds(list);
        setAdSlotOrder((prev) => (editingAdId ? prev : Math.max(1, list.length + 1)));
        onChanged?.(list);
      }
    } catch {
      pushToast('Failed to load site advertisements.', 'error');
    } finally {
      setLoading(false);
    }
  }, [editingAdId, onChanged, pushToast]);

  useEffect(() => {
    if (initialAds) {
      setAds(initialAds);
      if (!editingAdId) {
        setAdSlotOrder(Math.max(1, initialAds.length + 1));
      }
      setLoading(false);
    } else {
      void loadAds();
    }
  }, [editingAdId, initialAds, loadAds]);

  const resetForm = (nextCount = ads.length) => {
    setEditingAdId(null);
    setAdTitle('');
    setAdType('sponsor_card');
    setAdWebsiteSource(activeDomain);
    setAdPlacementLabel('Sponsored Partner');
    setAdSlotOrder(Math.max(1, nextCount + 1));
    setAdHeadline('');
    setAdBody('');
    setAdCta('Visit Partner');
    setAdTargetUrl('');
    setAdImageUrl('');
    setAdCustomHtml('');
    setAdBadge('Sponsored');
    setAdActive(true);
    setAdPlacements(['redirect_steps', 'final_page']);
    setAdSteps([1, 2, 3, 4, 5, 6, 7, 8]);
    setQuickPasteInput('');
  };

  const handleQuickPasteFill = () => {
    const detected = detectPastedAdSnippet(quickPasteInput);
    if (!detected) {
      pushToast('Paste a valid https:// ad link or <script>/<div> HTML ad code.', 'error');
      return;
    }
    const currentSource = adWebsiteSource.trim().toLowerCase();
    const shouldSuggestSource =
      Boolean(detected.sourceHost) &&
      (!currentSource || currentSource === activeDomain.trim().toLowerCase());

    if (detected.kind === 'direct_url') {
      setAdType('sponsor_card');
      setAdTargetUrl(detected.targetUrl || '');
      if (!adTitle.trim()) setAdTitle(detected.suggestedTitle);
      if (!adHeadline.trim()) setAdHeadline('Featured Partner Offer');
      if (!adCta.trim()) setAdCta('Open Offer');
      if (shouldSuggestSource && detected.sourceHost) {
        setAdWebsiteSource(detected.sourceHost);
      }
      pushToast('Direct ad URL detected and filled into form.', 'success');
    } else {
      setAdType('html_embed');
      setAdCustomHtml(detected.customHtml || '');
      if (!adTitle.trim()) setAdTitle(detected.suggestedTitle);
      if (!adHeadline.trim()) setAdHeadline(detected.suggestedTitle);
      if (shouldSuggestSource && detected.sourceHost) {
        setAdWebsiteSource(detected.sourceHost);
      }
      pushToast('HTML / Script ad code detected and filled into form.', 'success');
    }
  };

  const handleCopyCode = async (ad: RedirectAdvertisement) => {
    const raw = getRawAdCode(ad);
    if (!raw) {
      pushToast('No ad code or URL found in this slot.', 'error');
      return;
    }
    let copied = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(raw);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      copied = copyTextFallback(raw);
    }
    if (copied) {
      setCopiedId(ad.adId);
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = window.setTimeout(() => setCopiedId(null), 1800);
      pushToast(
        ad.adType === 'html_embed'
          ? 'Full ad code copied to clipboard.'
          : 'Ad URL copied to clipboard.',
        'success'
      );
    } else {
      pushToast('Select the code box manually to copy.', 'error');
    }
  };

  const scrollToForm = () => {
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const titleInput = formRef.current?.querySelector<HTMLInputElement>('#site-ad-title');
    if (titleInput) {
      window.setTimeout(() => titleInput.focus(), 200);
    }
  };

  const startEdit = (ad: RedirectAdvertisement, fallbackSlot: number) => {
    setEditingAdId(ad.adId);
    setAdTitle(ad.title);
    setAdType(ad.adType);
    setAdWebsiteSource(ad.websiteSource || activeDomain);
    setAdPlacementLabel(ad.placementLabel || 'Sponsored');
    setAdSlotOrder(ad.slotOrder && ad.slotOrder > 0 ? ad.slotOrder : fallbackSlot);
    setAdHeadline(ad.headline || '');
    setAdBody(ad.bodyText || '');
    setAdCta(ad.ctaText || 'Visit Partner');
    setAdTargetUrl(ad.targetUrl || '');
    setAdImageUrl(ad.imageUrl || '');
    setAdCustomHtml(ad.customHtml || '');
    setAdBadge(ad.badgeText || 'Sponsored');
    setAdActive(ad.active);
    const derivedShortPlacements = filterShortLinkPlacements(
      Array.isArray(ad.placements) && ad.placements.length > 0
        ? ad.placements
        : [
            ...(ad.assignedSteps?.length ? (['redirect_steps'] as const) : []),
            ...(ad.showOnFinalPage ? (['final_page'] as const) : []),
          ]
    );
    setAdPlacements(
      derivedShortPlacements.length > 0 ? derivedShortPlacements : ['redirect_steps', 'final_page']
    );
    setAdSteps(ad.assignedSteps?.length ? ad.assignedSteps : [1, 2, 3, 4, 5, 6, 7, 8]);
    scrollToForm();
  };

  const togglePlacement = (placement: SiteAdPlacement) => {
    setAdPlacements((prev) =>
      prev.includes(placement) ? prev.filter((p) => p !== placement) : [...prev, placement]
    );
  };

  const handleUploadBannerImage = async (file: File) => {
    setUploadingImage(true);
    try {
      const fd = new FormData();
      fd.append('kind', 'ad_banner');
      fd.append('file', file);
      const res = await apiFetch('/api/admin/brand/upload-asset', {
        method: 'POST',
        credentials: 'include',
        body: fd,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.url) {
        pushToast(data?.error || 'Failed to upload banner image.', 'error');
        return;
      }
      setAdImageUrl(data.url);
      pushToast('Banner image uploaded and attached.', 'success');
    } catch {
      pushToast('Network error uploading banner image.', 'error');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSaveAd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) return;
    const cleanPlacements = filterShortLinkPlacements(adPlacements);
    if (cleanPlacements.length === 0) {
      pushToast('Select Redirect Steps (1–8) and/or Final Download Page.', 'error');
      return;
    }
    setSaving(true);
    try {
      const url = editingAdId
        ? `/api/admin/redirect/ads/${encodeURIComponent(editingAdId)}`
        : '/api/admin/redirect/ads';
      const method = editingAdId ? 'PUT' : 'POST';
      const res = await apiFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          title: adTitle,
          adType,
          websiteSource: adWebsiteSource.trim() || activeDomain,
          slotOrder: Number.isFinite(adSlotOrder) && adSlotOrder > 0 ? Math.floor(adSlotOrder) : undefined,
          placements: cleanPlacements,
          placementLabel: adPlacementLabel,
          headline: adHeadline || adTitle,
          bodyText: adBody,
          ctaText: adCta,
          targetUrl: adTargetUrl,
          imageUrl: adImageUrl || undefined,
          customHtml: adType === 'html_embed' ? adCustomHtml : undefined,
          badgeText: adBadge,
          active: adActive,
          assignedSteps: cleanPlacements.includes('redirect_steps') ? adSteps : [],
          showOnFinalPage: cleanPlacements.includes('final_page'),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        pushToast(data.error || 'Failed to save advertisement.', 'error');
        return;
      }
      pushToast(editingAdId ? 'Advertisement updated.' : 'Advertisement published.', 'success');
      resetForm(editingAdId ? ads.length : ads.length + 1);
      await loadAds();
    } catch {
      pushToast('Network error saving advertisement.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (ad: RedirectAdvertisement) => {
    if (!canWrite) return;
    setTogglingId(ad.adId);
    try {
      const res = await apiFetch(`/api/admin/redirect/ads/${encodeURIComponent(ad.adId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          ...ad,
          placements: filterShortLinkPlacements(ad.placements),
          active: !ad.active,
        }),
      });
      if (res.ok) {
        pushToast(!ad.active ? 'Advertisement activated.' : 'Advertisement paused.', 'success');
        await loadAds();
      } else {
        const data = await res.json().catch(() => null);
        pushToast(data?.error || 'Failed to update ad status.', 'error');
      }
    } catch {
      pushToast('Network error updating ad status.', 'error');
    } finally {
      setTogglingId(null);
    }
  };

  const handleReorder = async (adId: string, direction: 'up' | 'down') => {
    if (!canWrite) return;
    setReorderingId(adId);
    try {
      const res = await apiFetch(`/api/admin/redirect/ads/${encodeURIComponent(adId)}/reorder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ direction }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && Array.isArray(data?.ads)) {
        setAds(data.ads as RedirectAdvertisement[]);
        onChanged?.(data.ads as RedirectAdvertisement[]);
      } else {
        pushToast(data?.error || 'Unable to reorder slot.', 'error');
      }
    } catch {
      pushToast('Network error reordering slot.', 'error');
    } finally {
      setReorderingId(null);
    }
  };

  const handleDelete = async (adId: string) => {
    if (!canWrite) return;
    setDeletingId(adId);
    try {
      const res = await apiFetch(`/api/admin/redirect/ads/${encodeURIComponent(adId)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (res.ok) {
        pushToast('Advertisement deleted.', 'success');
        if (editingAdId === adId) resetForm(Math.max(0, ads.length - 1));
        await loadAds();
      } else {
        const data = await res.json().catch(() => null);
        pushToast(data?.error || 'Failed to delete advertisement.', 'error');
      }
    } catch {
      pushToast('Network error deleting advertisement.', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const activeCount = ads.filter((a) => a.active).length;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 text-xs">
      <div
        data-testid="admin-ads-domain-banner"
        className="lg:col-span-12 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 dark:bg-emerald-950/20 p-4 flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex items-start gap-3">
          <Globe className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Website: {activeSiteName}
              </p>
              <span
                data-testid="admin-ads-domain-badge"
                className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-300"
              >
                {activeDomain}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-[#8a2be2]/15 text-[#7c3aed] dark:text-[#d8b4fe] font-mono text-[11px] font-semibold">
                Shortened Links &amp; File Downloads Only
              </span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              Main homepage (/), public pages, user dashboard, and admin panels stay completely ad-free. All slots save persistently on server storage and execute in Slot 1 → Slot {Math.max(1, ads.length)} order exclusively inside shortened link gates (/go/*, /r/*, /s/*, /d/*, Steps 1–8) and Final Download pages (/download/*), with browser tab titles locked to {activeSiteName}.
            </p>
          </div>
        </div>
        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/80 dark:bg-[#120e1f] border border-emerald-500/25 font-mono text-[11px] text-slate-700 dark:text-slate-200 shrink-0">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
          <span>
            {activeCount} Active / {ads.length} Slots
          </span>
        </div>
      </div>

      <form
        ref={formRef}
        onSubmit={handleSaveAd}
        className="lg:col-span-5 bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-5 space-y-3.5 scroll-mt-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-bold flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-[#8a2be2]" />
              <span>{editingAdId ? 'Edit Short-Link Slot' : 'Add New Short-Link Slot'}</span>
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-[#8b849b]">
              Add Smartlink URLs, Popunder/Social Bar scripts, banners, or custom HTML for {activeDomain} link &amp; download gates.
            </p>
          </div>
          {editingAdId && (
            <button type="button" onClick={() => resetForm()} className="text-[#3977FF] font-semibold shrink-0">
              + New Slot
            </button>
          )}
        </div>

        <div className="rounded-xl border border-[#8a2be2]/25 bg-[#8a2be2]/5 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="quick-ad-paste" className="font-semibold text-[11px] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#8a2be2]" />
              <span>Quick Paste Ad Link or &lt;script&gt; / HTML Code</span>
            </label>
            <button
              type="button"
              onClick={handleQuickPasteFill}
              className="px-2.5 py-1 rounded-md bg-[#8a2be2] text-white text-[11px] font-semibold hover:opacity-95 shrink-0"
            >
              Auto-Fill Form
            </button>
          </div>
          <textarea
            id="quick-ad-paste"
            rows={2}
            value={quickPasteInput}
            onChange={(e) => setQuickPasteInput(e.target.value)}
            placeholder="Paste https://... direct ad URL or <script ...></script> + <div> ad code"
            className="w-full p-2 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-white dark:bg-[#120e1f] font-mono text-[11px]"
          />
        </div>

        <div className="grid grid-cols-4 gap-3">
          <div className="col-span-3">
            <label htmlFor="site-ad-title" className="block font-medium mb-1">
              Internal Ad Title
            </label>
            <input
              id="site-ad-title"
              type="text"
              required
              value={adTitle}
              onChange={(e) => setAdTitle(e.target.value)}
              placeholder="e.g., Bauval Native Banner (Zone 21)"
              className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
            />
          </div>
          <div>
            <label htmlFor="site-ad-slot-order" className="block font-medium mb-1">
              Slot #
            </label>
            <input
              id="site-ad-slot-order"
              type="number"
              min={1}
              max={99}
              value={adSlotOrder}
              onChange={(e) => setAdSlotOrder(Math.max(1, Number(e.target.value || 1)))}
              className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono text-center"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="site-ad-format" className="block font-medium mb-1">
              Ad Format
            </label>
            <select
              id="site-ad-format"
              value={adType}
              onChange={(e) => setAdType(e.target.value as RedirectAdvertisement['adType'])}
              className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
            >
              <option value="sponsor_card">Sponsor Card / Smartlink</option>
              <option value="banner">Banner Ad</option>
              <option value="image_banner">Image Banner (Upload / URL)</option>
              <option value="native">Native Ad</option>
              <option value="script_notice">Partner Notice</option>
              <option value="html_embed">Custom Ad Code / Script (Popunder / Social Bar / HTML)</option>
            </select>
          </div>
          <div>
            <label htmlFor="site-ad-label" className="block font-medium mb-1">
              Badge / Label
            </label>
            <input
              id="site-ad-label"
              type="text"
              value={adPlacementLabel}
              onChange={(e) => setAdPlacementLabel(e.target.value)}
              placeholder="Sponsored"
              className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
            />
          </div>
        </div>

        <div>
          <label htmlFor="site-ad-website-source" className="block font-medium mb-1">
            Website / Source
          </label>
          <input
            id="site-ad-website-source"
            type="text"
            value={adWebsiteSource}
            onChange={(e) => setAdWebsiteSource(e.target.value)}
            placeholder={`e.g., ${activeDomain} or ${activeDomain} · Adsterra`}
            className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono text-[11px]"
          />
          <p className="mt-1 text-[10px] text-slate-500 dark:text-[#8b849b]">
            Editable target website / ad network label shown alongside this slot (default: {activeDomain}).
          </p>
        </div>

        {adType === 'html_embed' ? (
          <div>
            <label htmlFor="site-ad-custom-html" className="block font-medium mb-1">
              Custom Ad HTML / Script Embed Code (AdSense, Adsterra, Monetag, HTML)
            </label>
            <textarea
              id="site-ad-custom-html"
              rows={5}
              required
              value={adCustomHtml}
              onChange={(e) => setAdCustomHtml(e.target.value)}
              placeholder='<a href="https://partner.example" target="_blank">Banner HTML or &lt;script&gt;...&lt;/script&gt;</a>'
              className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono text-[11px]"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Runs strictly inside shortened link redirect steps and download gate pages on {activeDomain}.
            </p>
          </div>
        ) : (
          <>
            <div>
              <label htmlFor="site-ad-headline" className="block font-medium mb-1">
                Visible Headline
              </label>
              <input
                id="site-ad-headline"
                type="text"
                required
                value={adHeadline}
                onChange={(e) => setAdHeadline(e.target.value)}
                placeholder="Featured Partner Offer"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
              />
            </div>

            <div>
              <label htmlFor="site-ad-body" className="block font-medium mb-1">
                Description Copy
              </label>
              <textarea
                id="site-ad-body"
                rows={2}
                value={adBody}
                onChange={(e) => setAdBody(e.target.value)}
                placeholder="Short description shown on the ad unit..."
                className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="site-ad-cta" className="block font-medium mb-1">
                  CTA Button Text
                </label>
                <input
                  id="site-ad-cta"
                  type="text"
                  value={adCta}
                  onChange={(e) => setAdCta(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                />
              </div>
              <div>
                <label htmlFor="site-ad-target-url" className="block font-medium mb-1">
                  Target URL
                </label>
                <input
                  id="site-ad-target-url"
                  type="url"
                  required
                  value={adTargetUrl}
                  onChange={(e) => setAdTargetUrl(e.target.value)}
                  placeholder="https://example.com"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="site-ad-image-url" className="block font-medium">
                Banner / Card Image URL or Upload (optional)
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="site-ad-image-url"
                  type="text"
                  value={adImageUrl}
                  onChange={(e) => setAdImageUrl(e.target.value)}
                  placeholder="https://... or upload an image"
                  className="flex-1 h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-mono text-[11px]"
                />
                {canWrite && (
                  <label className="h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] hover:bg-slate-100 dark:hover:bg-[#231c38] inline-flex items-center gap-1.5 cursor-pointer font-semibold shrink-0">
                    <ImagePlus className="w-3.5 h-3.5 text-[#8a2be2]" />
                    <span>{uploadingImage ? 'Uploading...' : 'Upload'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      className="sr-only"
                      disabled={uploadingImage}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleUploadBannerImage(file);
                        e.target.value = '';
                      }}
                    />
                  </label>
                )}
              </div>
            </div>
          </>
        )}

        <div className="space-y-2 pt-1">
          <span className="block font-medium">Short-Link Funnel Placements ({activeDomain})</span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {PLACEMENT_OPTIONS.map((opt) => {
              const selected = adPlacements.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => togglePlacement(opt.id)}
                  className={`p-2.5 rounded-lg border text-left transition-colors ${
                    selected
                      ? 'border-[#8a2be2] bg-[#8a2be2]/10 text-[#7c3aed] dark:text-[#d8b4fe]'
                      : 'border-slate-200 dark:border-[#2a2342] hover:bg-slate-50 dark:hover:bg-[#120e1f]'
                  }`}
                >
                  <p className="font-semibold text-[11px]">{opt.label}</p>
                  <p className="text-[10px] opacity-75">{opt.hint}</p>
                </button>
              );
            })}
          </div>
        </div>

        {adPlacements.includes('redirect_steps') && (
          <div className="space-y-1.5">
            <span className="block font-medium">Active on Redirect Steps</span>
            <div className="flex flex-wrap gap-1.5">
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => {
                const checked = adSteps.includes(n);
                return (
                  <button
                    key={n}
                    type="button"
                    onClick={() =>
                      setAdSteps((prev) =>
                        checked ? prev.filter((x) => x !== n) : [...prev, n].sort((a, b) => a - b)
                      )
                    }
                    className={`px-2 py-1 rounded border font-mono font-semibold ${
                      checked
                        ? 'bg-[#7c3aed] border-[#7c3aed] text-white'
                        : 'border-slate-300 dark:border-[#2a2342]'
                    }`}
                  >
                    Step {n}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex items-center justify-between pt-1">
          <label className="inline-flex items-center gap-2 font-medium">
            <input
              type="checkbox"
              checked={adActive}
              onChange={(e) => setAdActive(e.target.checked)}
            />
            <span>Active (Live on Shortened Links &amp; Download Gates)</span>
          </label>
        </div>

        {canWrite && (
          <button
            type="submit"
            disabled={saving}
            className="le-btn-shine w-full h-10 inline-flex items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white font-semibold"
          >
            <Plus className="w-4 h-4" />
            <span>{saving ? 'Saving...' : editingAdId ? 'Update Short-Link Slot' : 'Publish Short-Link Slot'}</span>
          </button>
        )}
      </form>

      <div className="lg:col-span-7 bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-bold">
              Short-Link &amp; Download Ad Slots ({ads.length})
            </h3>
            <span className="font-mono text-[11px] text-slate-500 dark:text-[#8b849b]">
              Website: {activeSiteName} · {activeDomain}
            </span>
          </div>
          {canWrite && (
            <button
              type="button"
              data-testid="admin-ads-add-new-btn"
              onClick={() => {
                resetForm(ads.length);
                scrollToForm();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#8a2be2]/10 border border-[#8a2be2]/30 text-[#7c3aed] dark:text-[#d8b4fe] font-semibold text-[11px] hover:bg-[#8a2be2]/20 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add New Slot</span>
            </button>
          )}
        </div>
        {loading ? (
          <p className="py-10 text-center text-slate-500">Loading site advertisements...</p>
        ) : ads.length === 0 ? (
          <p className="py-10 text-center text-slate-500">
            No short-link advertisements published yet. Add a Smartlink, script tag, or banner on the left to run ads on {activeDomain} redirect steps and final download pages.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-[#2a2342]">
            {ads.map((ad, index) => {
              const slotNum = ad.slotOrder && ad.slotOrder > 0 ? ad.slotOrder : index + 1;
              const embedSummary =
                ad.adType === 'html_embed' ? parseAdEmbed(ad.customHtml || '').summaryLabel : '';
              const rawCode = getRawAdCode(ad);
              const normalizedPlacements = filterShortLinkPlacements(ad.placements);
              const kindLabel = classifyAdSlotKind(ad);
              const isCopied = copiedId === ad.adId;
              const isToggling = togglingId === ad.adId;
              const isDeleting = deletingId === ad.adId;
              return (
                <div
                  key={ad.adId}
                  data-testid={`admin-ad-row-${ad.adId}`}
                  className="py-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2.5">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          data-testid={`ad-slot-badge-${ad.adId}`}
                          className="px-2 py-0.5 rounded bg-[#8a2be2]/15 text-[#7c3aed] dark:text-[#d8b4fe] font-mono text-[10px] font-bold"
                        >
                          Slot {slotNum}
                        </span>
                        <span className="font-semibold text-sm">{ad.title}</span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${
                            ad.active
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                              : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {ad.active ? 'Active' : 'Paused'}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-[#120e1f] font-mono text-[10px]">
                          {kindLabel}
                        </span>
                        <span
                          data-testid={`ad-website-source-${ad.adId}`}
                          className="px-2 py-0.5 rounded bg-sky-500/10 text-sky-700 dark:text-sky-300 font-mono text-[10px]"
                        >
                          Website / Source: {ad.websiteSource || activeDomain}
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-[#8b849b]">
                        {ad.adType === 'html_embed'
                          ? embedSummary
                          : `${ad.headline}${ad.ctaText ? ` · CTA: ${ad.ctaText}` : ''}`}
                      </p>
                    </div>

                    {canWrite && (
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={index === 0 || reorderingId === ad.adId}
                          onClick={() => void handleReorder(ad.adId, 'up')}
                          aria-label={`Move ${ad.title} up`}
                          title="Move Slot Up"
                          className="inline-flex items-center justify-center w-7 h-7 rounded border border-slate-200 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#120e1f] disabled:opacity-35"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={index === ads.length - 1 || reorderingId === ad.adId}
                          onClick={() => void handleReorder(ad.adId, 'down')}
                          aria-label={`Move ${ad.title} down`}
                          title="Move Slot Down"
                          className="inline-flex items-center justify-center w-7 h-7 rounded border border-slate-200 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#120e1f] disabled:opacity-35"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={isToggling}
                          onClick={() => void handleToggleActive(ad)}
                          aria-label={ad.active ? `Pause ${ad.title}` : `Activate ${ad.title}`}
                          title={ad.active ? 'Pause ad' : 'Activate ad'}
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded border border-slate-200 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#120e1f] text-[11px] font-medium disabled:opacity-50"
                        >
                          {ad.active ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          <span>{isToggling ? '...' : ad.active ? 'Pause' : 'Activate'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => startEdit(ad, slotNum)}
                          aria-label={`Edit ${ad.title}`}
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded border border-slate-200 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#120e1f] text-[11px] font-medium"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => void handleDelete(ad.adId)}
                          aria-label={`Delete ${ad.title}`}
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded border border-slate-200 dark:border-[#2a2342] text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-[11px] font-medium disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{isDeleting ? '...' : 'Delete'}</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {rawCode && (
                    <div className="rounded-lg border border-slate-200 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] overflow-hidden">
                      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 border-b border-slate-200/80 dark:border-[#2a2342] bg-slate-100/70 dark:bg-[#181326]">
                        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                          <Code2 className="w-3.5 h-3.5 text-[#8a2be2]" />
                          <span>
                            {ad.adType === 'html_embed' ? 'Full Ad Embed Code' : 'Full Direct URL'}
                          </span>
                          <span className="opacity-65">({rawCode.length} chars)</span>
                        </span>
                        <button
                          type="button"
                          data-testid={`ad-copy-code-${ad.adId}`}
                          onClick={() => void handleCopyCode(ad)}
                          aria-label={`Copy full code for ${ad.title}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 dark:border-[#2a2342] bg-white dark:bg-[#1a1528] hover:bg-slate-100 dark:hover:bg-[#231c38] text-[10px] font-semibold text-slate-700 dark:text-slate-200"
                        >
                          {isCopied ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-500" />
                              <span className="text-emerald-600 dark:text-emerald-400">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                      <pre
                        data-testid={`ad-full-code-${ad.adId}`}
                        className="p-2.5 font-mono text-[11px] leading-relaxed text-slate-700 dark:text-slate-200 whitespace-pre-wrap break-all select-all max-h-64 overflow-y-auto"
                      >
                        <code>{rawCode}</code>
                      </pre>
                    </div>
                  )}

                  <p className="font-mono text-[11px] text-slate-500">
                    Placements: {normalizedPlacements.join(', ') || 'none'}
                    {ad.assignedSteps?.length ? ` (Steps ${ad.assignedSteps.join(',')})` : ''} ·{' '}
                    {ad.impressions || 0} views · {ad.clicks || 0} clicks
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

