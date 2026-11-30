import React, { useEffect, useState } from 'react';
import { Link2, ShieldCheck, User } from 'lucide-react';

export const DEFAULT_BRAND_LOGO_URL =
  'https://i.ibb.co/wNXsQkK8/Picsart-26-11-24-21-07-53-933.webp';

export function BrandLogo({
  logoUrl,
  siteName = 'LinkEarn',
  sizeClass = 'w-8 h-8',
  roundedClass = 'rounded-lg',
  variant = 'brand',
  className = '',
}: {
  logoUrl?: string;
  siteName?: string;
  sizeClass?: string;
  roundedClass?: string;
  variant?: 'brand' | 'admin';
  className?: string;
}) {
  const effectiveUrl = (logoUrl ?? DEFAULT_BRAND_LOGO_URL).trim();
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [effectiveUrl]);

  if (effectiveUrl && !imgFailed) {
    return (
      <span
        className={`${sizeClass} ${roundedClass} inline-flex items-center justify-center overflow-hidden bg-white/90 dark:bg-[#161126] border border-slate-200/80 dark:border-[#2a2342] shadow-sm shrink-0 ${className}`}
      >
        <img
          src={effectiveUrl}
          alt={`${siteName} logo`}
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
          referrerPolicy="no-referrer"
        />
      </span>
    );
  }

  return (
    <span
      className={`${sizeClass} ${roundedClass} bg-gradient-to-br from-[#8a2be2] to-[#3977ff] inline-flex items-center justify-center text-white shadow-sm shrink-0 ${className}`}
    >
      {variant === 'admin' ? (
        <ShieldCheck className="w-1/2 h-1/2" />
      ) : (
        <Link2 className="w-1/2 h-1/2" />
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
