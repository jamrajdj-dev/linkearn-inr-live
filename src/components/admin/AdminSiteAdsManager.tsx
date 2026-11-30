import React, { useCallback, useEffect, useState } from 'react';
import { Eye, EyeOff, ImagePlus, Megaphone, Pencil, Plus, Trash2 } from 'lucide-react';
import { useToast } from '../ToastProvider';
import { apiFetch } from '../../lib/sessionMemory';
import type { RedirectAdvertisement, SiteAdPlacement } from '../../types/linkearn';

const PLACEMENT_OPTIONS: Array<{ id: SiteAdPlacement; label: string; hint: string }> = [
  { id: 'home_mid', label: 'Homepage', hint: 'Shown on main landing page' },
  { id: 'user_dashboard', label: 'User Dashboard', hint: 'Shown inside publisher workspace' },
  { id: 'public_pages', label: 'Public Pages', hint: 'About, Features, FAQ, Pricing' },
  { id: 'global_footer', label: 'Global Footer', hint: 'Bottom strip across public site' },
  { id: 'redirect_steps', label: 'Redirect Steps (1–8)', hint: 'Shown during link verification' },
  { id: 'final_page', label: 'Final Download Page', hint: 'Shown beside Download button' },
];

export function AdminSiteAdsManager({
  canWrite,
  initialAds,
  onChanged,
}: {
  canWrite: boolean;
  initialAds?: RedirectAdvertisement[];
  onChanged?: (ads: RedirectAdvertisement[]) => void;
}) {
  const { pushToast } = useToast();
  const [ads, setAds] = useState<RedirectAdvertisement[]>(initialAds || []);
  const [loading, setLoading] = useState(!initialAds);
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);

  const [editingAdId, setEditingAdId] = useState<string | null>(null);
  const [adTitle, setAdTitle] = useState('');
  const [adType, setAdType] = useState<RedirectAdvertisement['adType']>('sponsor_card');
  const [adPlacementLabel, setAdPlacementLabel] = useState('Sponsored Partner');
  const [adHeadline, setAdHeadline] = useState('');
  const [adBody, setAdBody] = useState('');
  const [adCta, setAdCta] = useState('Visit Partner');
  const [adTargetUrl, setAdTargetUrl] = useState('');
  const [adImageUrl, setAdImageUrl] = useState('');
  const [adCustomHtml, setAdCustomHtml] = useState('');
  const [adBadge, setAdBadge] = useState('Sponsored');
  const [adActive, setAdActive] = useState(true);
  const [adPlacements, setAdPlacements] = useState<SiteAdPlacement[]>([
    'home_mid',
    'redirect_steps',
    'final_page',
  ]);
  const [adSteps, setAdSteps] = useState<number[]>([1, 2, 3, 4, 5, 6, 7, 8]);

  const loadAds = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/admin/redirect/config', { credentials: 'include' });
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data.ads) ? (data.ads as RedirectAdvertisement[]) : [];
        setAds(list);
        onChanged?.(list);
      }
    } catch {
      pushToast('Failed to load site advertisements.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onChanged, pushToast]);

  useEffect(() => {
    if (initialAds) {
      setAds(initialAds);
      setLoading(false);
    } else {
      void loadAds();
    }
  }, [initialAds, loadAds]);

  const resetForm = () => {
    setEditingAdId(null);
    setAdTitle('');
    setAdType('sponsor_card');
    setAdPlacementLabel('Sponsored Partner');
    setAdHeadline('');
    setAdBody('');
    setAdCta('Visit Partner');
    setAdTargetUrl('');
    setAdImageUrl('');
    setAdCustomHtml('');
    setAdBadge('Sponsored');
    setAdActive(true);
    setAdPlacements(['home_mid', 'redirect_steps', 'final_page']);
    setAdSteps([1, 2, 3, 4, 5, 6, 7, 8]);
  };

  const startEdit = (ad: RedirectAdvertisement) => {
    setEditingAdId(ad.adId);
    setAdTitle(ad.title);
    setAdType(ad.adType);
    setAdPlacementLabel(ad.placementLabel || 'Sponsored');
    setAdHeadline(ad.headline || '');
    setAdBody(ad.bodyText || '');
    setAdCta(ad.ctaText || 'Visit Partner');
    setAdTargetUrl(ad.targetUrl || '');
    setAdImageUrl(ad.imageUrl || '');
    setAdCustomHtml(ad.customHtml || '');
    setAdBadge(ad.badgeText || 'Sponsored');
    setAdActive(ad.active);
    setAdPlacements(
      Array.isArray(ad.placements) && ad.placements.length > 0
        ? ad.placements
        : [
            ...(ad.assignedSteps?.length ? (['redirect_steps'] as const) : []),
            ...(ad.showOnFinalPage ? (['final_page'] as const) : []),
          ]
    );
    setAdSteps(ad.assignedSteps || []);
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
          placements: adPlacements,
          placementLabel: adPlacementLabel,
          headline: adHeadline || adTitle,
          bodyText: adBody,
          ctaText: adCta,
          targetUrl: adTargetUrl,
          imageUrl: adImageUrl || undefined,
          customHtml: adType === 'html_embed' ? adCustomHtml : undefined,
          badgeText: adBadge,
          active: adActive,
          assignedSteps: adPlacements.includes('redirect_steps') ? adSteps : [],
          showOnFinalPage: adPlacements.includes('final_page'),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        pushToast(data.error || 'Failed to save advertisement.', 'error');
        return;
      }
      pushToast(editingAdId ? 'Advertisement updated.' : 'Advertisement published.', 'success');
      resetForm();
      await loadAds();
    } catch {
      pushToast('Network error saving advertisement.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (ad: RedirectAdvertisement) => {
    if (!canWrite) return;
    const res = await apiFetch(`/api/admin/redirect/ads/${encodeURIComponent(ad.adId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        ...ad,
        active: !ad.active,
      }),
    });
    if (res.ok) {
      pushToast(!ad.active ? 'Advertisement activated.' : 'Advertisement paused.', 'success');
      await loadAds();
    } else {
      pushToast('Failed to update ad status.', 'error');
    }
  };

  const handleDelete = async (adId: string) => {
    if (!canWrite) return;
    const res = await apiFetch(`/api/admin/redirect/ads/${encodeURIComponent(adId)}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (res.ok) {
      pushToast('Advertisement deleted.', 'success');
      if (editingAdId === adId) resetForm();
      await loadAds();
    } else {
      pushToast('Failed to delete advertisement.', 'error');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 text-xs">
      <form
        onSubmit={handleSaveAd}
        className="lg:col-span-5 bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-5 space-y-3.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-bold flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-[#8a2be2]" />
              <span>{editingAdId ? 'Edit Website Ad' : 'Create Any Website Ad'}</span>
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-[#8b849b]">
              Place sponsor cards, image banners, or third-party HTML/AdSense codes anywhere.
            </p>
          </div>
          {editingAdId && (
            <button type="button" onClick={resetForm} className="text-[#3977FF] font-semibold shrink-0">
              + New Ad
            </button>
          )}
        </div>

        <div>
          <label htmlFor="site-ad-title" className="block font-medium mb-1">
            Internal Ad Title
          </label>
          <input
            id="site-ad-title"
            type="text"
            required
            value={adTitle}
            onChange={(e) => setAdTitle(e.target.value)}
            placeholder="e.g., Homepage Top Promo or AdSense Banner"
            className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
          />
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
              <option value="sponsor_card">Sponsor Card</option>
              <option value="banner">Banner Ad</option>
              <option value="image_banner">Image Banner (Upload / URL)</option>
              <option value="native">Native Ad</option>
              <option value="script_notice">Partner Notice</option>
              <option value="html_embed">Custom Ad Code / Script (HTML)</option>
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
              Rendered safely inside a sandboxed container so third-party scripts cannot touch sessions.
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
                placeholder="Earn Faster with Verified Cloud Tools"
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
          <span className="block font-medium">Where to Display Across Website</span>
          <div className="grid grid-cols-2 gap-2">
            {PLACEMENT_OPTIONS.map((opt) => {
              const selected = adPlacements.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => togglePlacement(opt.id)}
                  className={`p-2 rounded-lg border text-left transition-colors ${
                    selected
                      ? 'border-[#8a2be2] bg-[#8a2be2]/10 text-[#7c3aed] dark:text-[#d8b4fe]'
                      : 'border-slate-200 dark:border-[#2a2342] hover:bg-slate-50 dark:hover:bg-[#120e1f]'
                  }`}
                >
                  <p className="font-semibold text-[11px]">{opt.label}</p>
                  <p className="text-[10px] opacity-75 truncate">{opt.hint}</p>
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
            <span>Active (Live on Selected Pages)</span>
          </label>
        </div>

        {canWrite && (
          <button
            type="submit"
            disabled={saving}
            className="le-btn-shine w-full h-10 inline-flex items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white font-semibold"
          >
            <Plus className="w-4 h-4" />
            <span>{saving ? 'Saving...' : editingAdId ? 'Update Website Ad' : 'Publish Website Ad'}</span>
          </button>
        )}
      </form>

      <div className="lg:col-span-7 bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-base font-bold">
            Active &amp; Scheduled Website Ads ({ads.length})
          </h3>
        </div>
        {loading ? (
          <p className="py-10 text-center text-slate-500">Loading site advertisements...</p>
        ) : ads.length === 0 ? (
          <p className="py-10 text-center text-slate-500">
            No website ads published yet. Create one on the left to place ads on Homepage, Dashboard, Footer, or Redirect Steps.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-[#2a2342]">
            {ads.map((ad) => (
              <div key={ad.adId} className="py-3.5 flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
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
                      {ad.adType}
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-[#8b849b] truncate">
                    {ad.adType === 'html_embed'
                      ? 'Sandboxed HTML / Ad Script Embed'
                      : `${ad.headline}${ad.targetUrl ? ` · ${ad.targetUrl}` : ''}`}
                  </p>
                  <p className="font-mono text-[11px] text-slate-500">
                    Placements: {(ad.placements || []).join(', ') || 'none'}
                    {ad.assignedSteps?.length ? ` (Steps ${ad.assignedSteps.join(',')})` : ''} ·{' '}
                    {ad.impressions || 0} views · {ad.clicks || 0} clicks
                  </p>
                </div>

                {canWrite && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleToggleActive(ad)}
                      aria-label={ad.active ? `Pause ${ad.title}` : `Activate ${ad.title}`}
                      title={ad.active ? 'Pause ad' : 'Activate ad'}
                      className="p-1.5 rounded border border-slate-200 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#120e1f]"
                    >
                      {ad.active ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => startEdit(ad)}
                      aria-label={`Edit ${ad.title}`}
                      className="p-1.5 rounded border border-slate-200 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#120e1f]"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(ad.adId)}
                      aria-label={`Delete ${ad.title}`}
                      className="p-1.5 rounded border border-slate-200 dark:border-[#2a2342] text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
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
    </div>
  );
}
