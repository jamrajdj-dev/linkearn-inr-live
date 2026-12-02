import React, { useEffect, useState } from 'react';
import { Link2, ShieldCheck, User } from 'lucide-react';

export const DEFAULT_BRAND_LOGO_URL = '/assets/linkearn-logo.png';
export const DEFAULT_BRAND_LOGO_LIGHT_URL = '/assets/linkearn-logo-light.png';
export const DEFAULT_BRAND_ICON_URL = '/assets/linkearn-icon.png';

export const LEGACY_BRAND_LOGO_URLS = [
  'https://i.ibb.co/wNXsQkK8/Picsart-26-11-24-21-07-53-933.webp',
  'https://i.ibb.co/6R7jnVmm/Screenshot-20261202-222935.webp',
] as const;

export function isBuiltinBrandLockup(logoUrl?: string, siteName = 'LinkEarn'): boolean {
  const effectiveUrl = (logoUrl ?? DEFAULT_BRAND_LOGO_URL).trim();
  const isDefaultUrl =
    effectiveUrl === DEFAULT_BRAND_LOGO_URL ||
    effectiveUrl === DEFAULT_BRAND_LOGO_LIGHT_URL;
  const isDefaultName = siteName.trim().toLowerCase() === 'linkearn';
  return isDefaultUrl && isDefaultName;
}

export function BrandLogo({
  logoUrl,
  siteName = 'LinkEarn',
  heightClass = 'h-8 sm:h-9',
  sizeClass,
  roundedClass = 'rounded-lg',
  variant = 'brand',
  layout = 'lockup',
  forceDark = false,
  className = '',
}: {
  logoUrl?: string;
  siteName?: string;
  heightClass?: string;
  sizeClass?: string;
  roundedClass?: string;
  variant?: 'brand' | 'admin';
  layout?: 'lockup' | 'icon';
  forceDark?: boolean;
  className?: string;
}) {
  const rawUrl = (logoUrl ?? DEFAULT_BRAND_LOGO_URL).trim();
  const effectiveUrl = LEGACY_BRAND_LOGO_URLS.includes(
    rawUrl as (typeof LEGACY_BRAND_LOGO_URLS)[number]
  )
    ? DEFAULT_BRAND_LOGO_URL
    : rawUrl;
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [effectiveUrl]);

  const resolvedHeightClass =
    sizeClass && !heightClass ? sizeClass : heightClass;

  if (effectiveUrl && !imgFailed) {
    const isDefaultAsset = effectiveUrl === DEFAULT_BRAND_LOGO_URL;

    if (isDefaultAsset) {
      if (layout === 'icon') {
        return (
          <span
            className={`inline-flex items-center justify-center shrink-0 select-none ${className}`}
          >
            <img
              src={DEFAULT_BRAND_ICON_URL}
              alt={`${siteName} icon`}
              onError={() => setImgFailed(true)}
              className={`${resolvedHeightClass} w-auto max-w-full object-contain`}
            />
          </span>
        );
      }

      if (forceDark) {
        return (
          <span
            className={`inline-flex items-center justify-center shrink-0 select-none ${className}`}
          >
            <img
              src={DEFAULT_BRAND_LOGO_URL}
              alt={`${siteName} logo`}
              onError={() => setImgFailed(true)}
              className={`${resolvedHeightClass} w-auto max-w-full object-contain`}
            />
          </span>
        );
      }

      return (
        <span
          className={`inline-flex items-center justify-center shrink-0 select-none ${className}`}
        >
          <img
            src={DEFAULT_BRAND_LOGO_LIGHT_URL}
            alt={`${siteName} logo`}
            onError={() => setImgFailed(true)}
            className={`${resolvedHeightClass} w-auto max-w-full object-contain block dark:hidden`}
          />
          <img
            src={DEFAULT_BRAND_LOGO_URL}
            alt={`${siteName} logo`}
            onError={() => setImgFailed(true)}
            className={`${resolvedHeightClass} w-auto max-w-full object-contain hidden dark:block`}
          />
        </span>
      );
    }

    return (
      <span
        className={`inline-flex items-center justify-center shrink-0 select-none ${className}`}
      >
        <img
          src={effectiveUrl}
          alt={`${siteName} logo`}
          onError={() => setImgFailed(true)}
          className={`${resolvedHeightClass} w-auto max-w-[200px] object-contain`}
          referrerPolicy="no-referrer"
        />
      </span>
    );
  }

  return (
    <span
      className={`w-8 h-8 ${roundedClass} bg-gradient-to-br from-[#8a2be2] to-[#3977ff] inline-flex items-center justify-center text-white shrink-0 ${className}`}
    >
      {variant === 'admin' ? (
        <ShieldCheck className="w-4 h-4" />
      ) : (
        <Link2 className="w-4 h-4" />
      )}
    </span>
  );
}

export function UserAvatar({
  avatarUrl,
  displayName = 'Publisher',
  sizeClass = 'w-8 h-8',
  roundedClass = 'rounded-full',
  className = '',
}: {
  avatarUrl?: string;
  displayName?: string;
  sizeClass?: string;
  roundedClass?: string;
  className?: string;
}) {
  const trimmed = (avatarUrl || '').trim();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [trimmed]);

  if (trimmed && !failed) {
    return (
      <img
        src={trimmed}
        alt={displayName}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${sizeClass} ${roundedClass} object-cover shrink-0 ${className}`}
      />
    );
  }

  const initial = displayName.trim().charAt(0).toUpperCase();
  return (
    <span
      aria-label={displayName}
      className={`${sizeClass} ${roundedClass} bg-gradient-to-br from-[#8a2be2] to-[#3977ff] inline-flex items-center justify-center text-white font-semibold text-xs shrink-0 ${className}`}
    >
      {initial && /[A-Z0-9]/.test(initial) ? initial : <User className="w-1/2 h-1/2" />}
    </span>
  );
}
