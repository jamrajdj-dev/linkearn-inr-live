import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import { auth } from './firebase';
import { mapGooglePopupError, SafePopupRedirectResolver } from './safePopupResolver';
import {
  DEFAULT_BRAND_ICON_URL,
  DEFAULT_BRAND_LOGO_URL,
  inferFaviconMimeType,
  resolveEffectiveFaviconUrl,
  resolveEffectiveLogoUrl,
} from '../components/BrandLogo';
import {
  apiFetch,
  clearInMemorySessionTokens,
  getInMemoryAdminToken,
  getInMemoryUserToken,
  installInMemoryAuthFetchInterceptor,
  setInMemoryAdminToken,
  setInMemoryUserToken,
} from './sessionMemory';
import { resolveCanonicalSiteBase } from './core/brandSeoHtml';
import { setAuthorizedDocumentTitle } from './core/titleGuard';
import { setActiveSiteCurrency } from './core/economics';
import { subscribeWalletUpdates } from './walletSync';
import type {
  AdminAccountView,
  AdminSettings,
  LinkEarnUser,
  PublicCaptchaConfig,
  PublicGoogleAuthConfig,
  RegisteredUserView,
  UserProfile,
  UserWalletSummary,
} from '../types/linkearn';

if (typeof window !== 'undefined') {
  installInMemoryAuthFetchInterceptor();
}

export const DEFAULT_ADMIN_SETTINGS: AdminSettings = {
  siteName: 'LinkEarn',
  siteDomain: 'linkearn.qd.je',
  tagline: 'Shorten • Share • Earn',
  heroHeadline: 'Turn links and permitted files into instant INR revenue.',
  heroSubtitle:
    'Create protected short links, upload shareable files, and track verified clicks & downloads with instant INR payouts.',
  dailyEarningHighlight: 'Up to ₹3,000/day',
  logoUrl: DEFAULT_BRAND_LOGO_URL,
  faviconUrl: DEFAULT_BRAND_ICON_URL,
  currency: 'INR',
  defaultRedirectSeconds: 10,
  redirectStepsCount: 8,
  redirectStepSeconds: 5,
  downloadCountdownSeconds: 10,
  minWithdrawalPaise: 10000,
  maxWithdrawalPaise: 500000,
  dailyWithdrawalLimitPaise: 500000,
  upiWithdrawalEnabled: true,
  bankWithdrawalEnabled: true,
  clickRatePaise: 20,
  platformCommissionPct: 30,
  referralCommissionPct: 10,
  referralEnabled: true,
  registrationEnabled: true,
  requireRegistrationApproval: false,
  maintenanceMode: false,
  supportEmail: 'support@linkearn.in',
  whatsappUrl: '',
  telegramUrl: '',
  announcementBanner: '',
  seoTitle: 'LinkEarn — URL Shortener & Publisher Rewards Platform',
  seoDescription:
    'Shorten links, host verified files, analyze audience traffic, and earn INR payouts via UPI and Bank Transfer.',
};

interface RegisterCredentialsParams {
  fullName: string;
  username: string;
  email: string;
  mobileNumber: string;
  password: string;
  confirmPassword: string;
  referralCode?: string;
  captchaToken?: string;
}

export interface PublicAdRateSettings {
  globalCpmPaise: number;
  countryRatesPaise: Record<string, number>;
}

const DEFAULT_AD_RATE_SETTINGS: PublicAdRateSettings = {
  globalCpmPaise: 20000,
  countryRatesPaise: {
    IN: 20000,
    US: 75000,
    GB: 60000,
    BD: 20000,
    GLOBAL: 20000,
  },
};

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  registeredUser: RegisteredUserView | null;
  wallet: UserWalletSummary | null;
  appUser: LinkEarnUser | null;
  profile: UserProfile | null;
  settings: AdminSettings;
  adSettings: PublicAdRateSettings;
  activeCpmPaise: number;
  perCompletionPaise: number;
  activeCaptcha: PublicCaptchaConfig | null;
  publicSettingsLoaded: boolean;
  googleAuth: PublicGoogleAuthConfig;
  loading: boolean;
  isGoogleAdminRedirect: boolean;
  clearAdminRedirect: () => void;
  darkMode: boolean;
  toggleDarkMode: () => void;
  getIdToken: () => Promise<string | null>;
  refreshUserSession: () => Promise<void>;
  refreshPublicSettings: () => Promise<PublicGoogleAuthConfig | null>;
  signInWithCredentials: (
    identifier: string,
    password: string,
    rememberMe?: boolean,
    totpCode?: string,
    captchaToken?: string
  ) => Promise<{
    role: 'ADMIN' | 'USER';
    redirectTo: string;
    requiresTwoFactor?: boolean;
    error?: string;
    user?: RegisteredUserView;
    admin?: AdminAccountView;
  }>;
  registerWithCredentials: (params: RegisterCredentialsParams) => Promise<{
    user: RegisteredUserView;
    pendingApproval: boolean;
  }>;
  signInWithGoogle: (referralCode?: string) => Promise<{ isAdmin: boolean; redirectTo: string }>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  sendResetEmail: (email: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function deriveAppUser(
  user: RegisteredUserView | null,
  wallet: UserWalletSummary | null
): LinkEarnUser | null {
  if (!user) return null;
  const w = wallet || user.wallet;
  return {
    uid: user.id,
    email: user.email,
    displayName: user.fullName,
    username: user.username,
    mobileNumber: user.mobileNumber,
    avatarUrl: user.avatarUrl || undefined,
    role: 'publisher',
    accountStatus: user.status,
    isVerified: user.emailVerified,
    emailVerified: user.emailVerified,
    referralCode: user.referralCode,
    referredByUid: user.referredByUid,
    availableBalancePaise: w?.availableBalancePaise ?? 0,
    pendingEarningsPaise: w?.pendingBalancePaise ?? 0,
    approvedEarningsPaise: w?.totalEarningsPaise ?? 0,
    totalPaidPaise: w?.totalWithdrawalsPaise ?? 0,
    referralEarningsPaise: w?.referralEarningsPaise ?? 0,
    twoFactorEnabled: user.twoFactorEnabled,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [registeredUser, setRegisteredUser] = useState<RegisteredUserView | null>(null);
  const [wallet, setWallet] = useState<UserWalletSummary | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<AdminSettings>(DEFAULT_ADMIN_SETTINGS);
  const [adSettings, setAdSettings] = useState<PublicAdRateSettings>(DEFAULT_AD_RATE_SETTINGS);
  const [activeCaptcha, setActiveCaptcha] = useState<PublicCaptchaConfig | null>(null);
  const [publicSettingsLoaded, setPublicSettingsLoaded] = useState(false);
  const [googleAuth, setGoogleAuth] = useState<PublicGoogleAuthConfig>({
    mode: 'firebase_fallback',
    enabled: true,
  });
  const [sessionBootstrapped, setSessionBootstrapped] = useState(false);
  const [firebaseChecked, setFirebaseChecked] = useState(false);
  const [isGoogleAdminRedirect, setIsGoogleAdminRedirect] = useState(false);
  const googleSignInInFlightRef = useRef<Promise<{ isAdmin: boolean; redirectTo: string }> | null>(null);
  const skipAuthStateSyncRef = useRef(false);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return document.documentElement.classList.contains('dark');
    }
    return false;
  });

  const toggleDarkMode = useCallback(() => {
    setDarkMode((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle('dark', next);
      try {
        window.localStorage.setItem('linkearn_theme', next ? 'dark' : 'light');
      } catch {
        // Ignore storage restriction
      }
      return next;
    });
  }, []);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('linkearn_theme');
      if (saved === 'dark') {
        document.documentElement.classList.add('dark');
        setDarkMode(true);
      } else {
        document.documentElement.classList.remove('dark');
        setDarkMode(false);
      }
    } catch {
      // Ignore storage restriction
    }
  }, []);

  const refreshPublicSettings = useCallback(async (): Promise<PublicGoogleAuthConfig | null> => {
    try {
      const res = await fetch('/api/public/settings', { cache: 'no-store' });
      if (!res.ok) return null;
      const data = await res.json();
      if (data?.website) {
        setActiveSiteCurrency(data.website.currency);
        setSettings((prev) => ({ ...prev, ...data.website }));
      }
      if (data?.ads && typeof data.ads.globalCpmPaise === 'number') {
        setAdSettings({
          globalCpmPaise: data.ads.globalCpmPaise,
          countryRatesPaise: {
            ...(data.ads.countryRatesPaise || {}),
          },
        });
      }
      setActiveCaptcha(data?.activeCaptcha ?? null);
      if (data?.googleAuth) {
        const cfg = data.googleAuth as PublicGoogleAuthConfig;
        setGoogleAuth(cfg);
        return cfg;
      }
      return null;
    } catch {
      return null;
    } finally {
      setPublicSettingsLoaded(true);
    }
  }, []);

  useEffect(() => {
    setActiveSiteCurrency(settings.currency);
  }, [settings.currency]);

  useEffect(() => {
    void refreshPublicSettings();
    const handleFocus = () => {
      if (typeof document === 'undefined' || document.visibilityState !== 'hidden') {
        void refreshPublicSettings();
      }
    };
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleFocus);
    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleFocus);
    };
  }, [refreshPublicSettings]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const effectiveLogo = resolveEffectiveLogoUrl(settings.logoUrl);
    const iconHref = resolveEffectiveFaviconUrl(settings.logoUrl, settings.faviconUrl);
    const faviconMime = inferFaviconMimeType(iconHref);
    const siteName = (settings.siteName || 'LinkEarn').trim() || 'LinkEarn';
    const title =
      (settings.seoTitle || '').trim() ||
      `${siteName} — URL Shortener & Publisher Rewards Platform`;
    const description =
      (settings.seoDescription || '').trim() ||
      'Shorten links, host verified files, analyze audience traffic, and earn INR payouts via UPI and Bank Transfer.';
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const siteBase = resolveCanonicalSiteBase(settings, origin);
    const canonicalUrl = `${siteBase}/`;
    const toAbsoluteUrl = (val: string) => {
      if (!val) return '';
      if (/^https?:\/\//i.test(val) || val.startsWith('data:')) return val;
      if (siteBase && val.startsWith('/')) return `${siteBase}${val}`;
      return val;
    };

    const upsertHeadLink = (selector: string, rel: string, sizes?: string, includeType = true) => {
      let el = document.querySelector<HTMLLinkElement>(selector);
      if (!el) {
        el = document.createElement('link');
        el.rel = rel;
        if (sizes) el.setAttribute('sizes', sizes);
        document.head.appendChild(el);
      }
      el.href = iconHref;
      if (includeType) {
        el.type = faviconMime;
      } else {
        el.removeAttribute('type');
      }
    };

    const upsertHeadMeta = (attr: 'name' | 'property', key: string, content: string) => {
      let el = document.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.content = content;
    };

    let canonicalEl = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonicalEl) {
      canonicalEl = document.createElement('link');
      canonicalEl.rel = 'canonical';
      document.head.appendChild(canonicalEl);
    }
    canonicalEl.href = canonicalUrl;

    if (iconHref) {
      upsertHeadLink('link[rel="icon"]:not([sizes])', 'icon', undefined, true);
      upsertHeadLink('link[rel="icon"][sizes="48x48"]', 'icon', '48x48', true);
      upsertHeadLink('link[rel="shortcut icon"]', 'shortcut icon', undefined, true);
      upsertHeadLink('link[rel="apple-touch-icon"]', 'apple-touch-icon', undefined, false);
    }

    setAuthorizedDocumentTitle(title, siteName);
    upsertHeadMeta('name', 'description', description);
    upsertHeadMeta('property', 'og:site_name', siteName);
    upsertHeadMeta('property', 'og:url', canonicalUrl);
    upsertHeadMeta('property', 'og:title', title);
    upsertHeadMeta('property', 'og:description', description);
    upsertHeadMeta('property', 'og:image', toAbsoluteUrl(effectiveLogo));
    upsertHeadMeta('name', 'twitter:title', title);
    upsertHeadMeta('name', 'twitter:description', description);
    upsertHeadMeta('name', 'twitter:image', toAbsoluteUrl(effectiveLogo));

    const ldScript = document.getElementById('linkearn-ld-json');
    if (ldScript) {
      const structured = {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'Organization',
            name: siteName,
            url: siteBase,
            logo: {
              '@type': 'ImageObject',
              url: toAbsoluteUrl(iconHref || effectiveLogo),
            },
            image: toAbsoluteUrl(effectiveLogo),
          },
          {
            '@type': 'WebSite',
            name: siteName,
            url: siteBase,
            description,
          },
          {
            '@type': 'WebApplication',
            name: title,
            url: siteBase,
            applicationCategory: 'BusinessApplication',
            operatingSystem: 'All',
            description,
            image: toAbsoluteUrl(effectiveLogo),
            offers: {
              '@type': 'Offer',
              price: '0',
              priceCurrency: 'INR',
            },
          },
        ],
      };
      ldScript.textContent = JSON.stringify(structured);
    }
  }, [
    settings.logoUrl,
    settings.faviconUrl,
    settings.siteName,
    settings.siteDomain,
    settings.seoTitle,
    settings.seoDescription,
  ]);

  const clearAdminRedirect = useCallback(() => {
    setInMemoryAdminToken(null);
    setIsGoogleAdminRedirect(false);
  }, []);

  const refreshUserSession = useCallback(async () => {
    try {
      const headers: Record<string, string> = {};
      const memUserToken = getInMemoryUserToken();
      const memAdminToken = getInMemoryAdminToken();
      if (memUserToken) {
        headers.Authorization = `Bearer ${memUserToken}`;
      } else if (memAdminToken) {
        headers.Authorization = `Bearer ${memAdminToken}`;
      } else if (auth.currentUser) {
        try {
          const token = await auth.currentUser.getIdToken();
          if (token) headers.Authorization = `Bearer ${token}`;
        } catch {
          // Proceed with cookie-only check
        }
      }
      const res = await apiFetch('/api/auth/me', {
        credentials: 'include',
        headers,
      });
      if (res.ok) {
        const data = await res.json();
        if (data.isAdmin) {
          if (typeof data.adminSessionToken === 'string') {
            setInMemoryAdminToken(data.adminSessionToken);
          }
          setInMemoryUserToken(null);
          setIsGoogleAdminRedirect(true);
          setRegisteredUser(null);
          setWallet(null);
          setProfile(null);
          return;
        }
        setIsGoogleAdminRedirect(false);
        if (data.authenticated && data.user) {
          if (typeof data.sessionToken === 'string') {
            setInMemoryUserToken(data.sessionToken);
          }
          setInMemoryAdminToken(null);
          setRegisteredUser(data.user);
          setWallet(data.wallet || data.user.wallet || null);
          setProfile({
            userId: data.user.id,
            fullName: data.user.fullName,
            phone: data.user.mobileNumber || '',
            country: 'India',
            upiStatus: 'unlinked',
            kycStatus: 'not_submitted',
            emailNotifications: true,
          });
          return;
        }
      }
      setIsGoogleAdminRedirect(false);
      setRegisteredUser(null);
      setWallet(null);
      setProfile(null);
    } catch {
      // Preserve current state on transient network errors
    } finally {
      setSessionBootstrapped(true);
    }
  }, []);

  useEffect(() => {
    void refreshUserSession();
    return subscribeWalletUpdates(() => {
      void refreshUserSession();
    });
  }, [refreshUserSession]);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (fbUser && skipAuthStateSyncRef.current) {
        setFirebaseChecked(true);
        return;
      }
      if (fbUser) {
        try {
          const token = await fbUser.getIdToken();
          let pendingRef: string | undefined;
          try {
            pendingRef = window.sessionStorage.getItem('linkearn_ref') || undefined;
            if (pendingRef) window.sessionStorage.removeItem('linkearn_ref');
          } catch {
            pendingRef = undefined;
          }
          const res = await fetch('/api/user/sync', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            credentials: 'include',
            body: JSON.stringify({
              referralCode: pendingRef,
              fullName: fbUser.displayName || undefined,
            }),
          });
          if (res.ok) {
            const data = await res.json();
            if (data.isAdmin) {
              setInMemoryUserToken(null);
              if (typeof data.adminSessionToken === 'string') {
                setInMemoryAdminToken(data.adminSessionToken);
              }
              setIsGoogleAdminRedirect(true);
              setRegisteredUser(null);
              setWallet(null);
            } else if (data.user) {
              setInMemoryAdminToken(null);
              if (typeof data.sessionToken === 'string') {
                setInMemoryUserToken(data.sessionToken);
              }
              setIsGoogleAdminRedirect(false);
              setRegisteredUser(data.user);
              setWallet(data.wallet || data.user.wallet || null);
            }
          }
        } catch {
          // Fall back cleanly
        }
      } else if (!getInMemoryAdminToken()) {
        setIsGoogleAdminRedirect(false);
      }
      setFirebaseChecked(true);
    });

    return () => unsubAuth();
  }, []);

  const signInWithCredentials = useCallback(
    async (
      identifier: string,
      password: string,
      rememberMe = false,
      totpCode?: string,
      captchaToken?: string
    ): Promise<{
      role: 'ADMIN' | 'USER';
      redirectTo: string;
      requiresTwoFactor?: boolean;
      error?: string;
      user?: RegisteredUserView;
      admin?: AdminAccountView;
    }> => {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          identifier: identifier.trim(),
          password,
          rememberMe,
          totpCode: totpCode?.trim() || undefined,
          captchaToken: captchaToken || undefined,
        }),
      });
      const data = await res.json();
      if (data?.requiresTwoFactor) {
        return {
          role: 'ADMIN',
          redirectTo: '/admin/dashboard',
          requiresTwoFactor: true,
          error: data.error || 'Enter your 6-digit authenticator 2FA code.',
        };
      }
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Invalid email/username or password.');
      }
      if (data.role === 'ADMIN') {
        setInMemoryUserToken(null);
        setInMemoryAdminToken(typeof data.adminSessionToken === 'string' ? data.adminSessionToken : null);
        setIsGoogleAdminRedirect(true);
        setRegisteredUser(null);
        setWallet(null);
        setProfile(null);
        return {
          role: 'ADMIN',
          redirectTo: data.redirectTo || '/admin/dashboard',
          admin: data.admin as AdminAccountView,
        };
      }
      if (!data.user) {
        throw new Error(data?.error || 'Invalid email/username or password.');
      }
      setInMemoryAdminToken(null);
      setInMemoryUserToken(typeof data.sessionToken === 'string' ? data.sessionToken : null);
      setIsGoogleAdminRedirect(false);
      setRegisteredUser(data.user);
      setWallet(data.wallet || data.user.wallet || null);
      setProfile({
        userId: data.user.id,
        fullName: data.user.fullName,
        phone: data.user.mobileNumber || '',
        country: 'India',
        upiStatus: 'unlinked',
        kycStatus: 'not_submitted',
        emailNotifications: true,
      });
      await refreshUserSession();
      return {
        role: 'USER',
        redirectTo: data.redirectTo || '/user/dashboard',
        user: data.user as RegisteredUserView,
      };
    },
    [refreshUserSession]
  );

  const registerWithCredentials = useCallback(
    async (
      params: RegisterCredentialsParams
    ): Promise<{ user: RegisteredUserView; pendingApproval: boolean }> => {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(params),
      });
      const data = await res.json();
      if (!res.ok || !data.user) {
        throw new Error(data.error || 'Unable to create account.');
      }
      if (!data.pendingApproval) {
        setInMemoryAdminToken(null);
        setInMemoryUserToken(typeof data.sessionToken === 'string' ? data.sessionToken : null);
        setIsGoogleAdminRedirect(false);
        setRegisteredUser(data.user);
        setWallet(data.user.wallet || null);
        setProfile({
          userId: data.user.id,
          fullName: data.user.fullName,
          phone: data.user.mobileNumber || '',
          country: 'India',
          upiStatus: 'unlinked',
          kycStatus: 'not_submitted',
          emailNotifications: true,
        });
        await refreshUserSession();
      }
      return {
        user: data.user as RegisteredUserView,
        pendingApproval: Boolean(data.pendingApproval),
      };
    },
    [refreshUserSession]
  );

  const signInWithGoogle = useCallback(
    async (referralCode?: string): Promise<{ isAdmin: boolean; redirectTo: string }> => {
      if (referralCode) {
        try {
          window.sessionStorage.setItem('linkearn_ref', referralCode.trim());
        } catch {
          // Ignore storage error
        }
      }

      const openPopupWindow = (initialUrl: string): Window | null => {
        const width = 520;
        const height = 640;
        const left = Math.max(0, Math.round((window.screen.width - width) / 2));
        const top = Math.max(0, Math.round((window.screen.height - height) / 2));
        return window.open(
          initialUrl,
          'linkearn_google_oauth',
          `width=${width},height=${height},left=${left},top=${top},noopener=no`
        );
      };

      const startCustomOAuthFlow = async (preOpenedPopup?: Window | null): Promise<{
        isAdmin: boolean;
        redirectTo: string;
      }> => {
        const query = referralCode?.trim()
          ? `?referralCode=${encodeURIComponent(referralCode.trim())}`
          : '';
        let urlRes: Response;
        let urlData: { url?: string; error?: string } | null = null;
        try {
          urlRes = await fetch(`/api/auth/google/url${query}`, {
            credentials: 'include',
            cache: 'no-store',
          });
          urlData = await urlRes.json().catch(() => null);
        } catch (err) {
          if (preOpenedPopup && !preOpenedPopup.closed) {
            preOpenedPopup.close();
          }
          throw err;
        }

        if (!urlRes.ok || !urlData?.url) {
          if (preOpenedPopup && !preOpenedPopup.closed) {
            preOpenedPopup.close();
          }
          await refreshPublicSettings();
          throw new Error(urlData?.error || 'Could not initialize Google OAuth sign-in.');
        }

        const popup = preOpenedPopup && !preOpenedPopup.closed
          ? preOpenedPopup
          : openPopupWindow(urlData.url);
        if (!popup) {
          throw new Error('Popup blocked by browser. Please allow popups to sign in with Google.');
        }
        if (preOpenedPopup && !preOpenedPopup.closed) {
          try {
            preOpenedPopup.location.replace(urlData.url);
          } catch {
            preOpenedPopup.location.href = urlData.url;
          }
        }

        return await new Promise<{ isAdmin: boolean; redirectTo: string }>((resolve, reject) => {
          let settled = false;
          let closeTimer: number | undefined;
          let graceTimeout: number | undefined;

          const cleanup = () => {
            window.removeEventListener('message', onMessage);
            if (closeTimer) window.clearInterval(closeTimer);
            if (graceTimeout) window.clearTimeout(graceTimeout);
          };

          const onMessage = (event: MessageEvent) => {
            if (event.origin !== window.location.origin) return;
            const payload = event.data as {
              type?: string;
              ok?: boolean;
              error?: string;
              isAdmin?: boolean;
              redirectTo?: string;
              adminSessionToken?: string;
              sessionToken?: string;
              user?: RegisteredUserView;
              wallet?: UserWalletSummary;
            } | null;
            if (!payload || payload.type !== 'LE_GOOGLE_OAUTH_RESULT') return;
            if (settled) return;
            settled = true;
            cleanup();

            if (!payload.ok) {
              reject(new Error(payload.error || 'Google sign-in failed.'));
              return;
            }
            if (payload.isAdmin) {
              setInMemoryUserToken(null);
              setInMemoryAdminToken(
                typeof payload.adminSessionToken === 'string' ? payload.adminSessionToken : null
              );
              setIsGoogleAdminRedirect(true);
              setRegisteredUser(null);
              setWallet(null);
              setProfile(null);
              resolve({ isAdmin: true, redirectTo: payload.redirectTo || '/admin/dashboard' });
              return;
            }
            if (!payload.user) {
              reject(new Error('Google sign-in did not return an account record.'));
              return;
            }
            setInMemoryAdminToken(null);
            setInMemoryUserToken(
              typeof payload.sessionToken === 'string' ? payload.sessionToken : null
            );
            setIsGoogleAdminRedirect(false);
            setRegisteredUser(payload.user);
            setWallet(payload.wallet || payload.user.wallet || null);
            setProfile({
              userId: payload.user.id,
              fullName: payload.user.fullName,
              phone: payload.user.mobileNumber || '',
              country: 'India',
              upiStatus: 'unlinked',
              kycStatus: 'not_submitted',
              emailNotifications: true,
            });
            resolve({ isAdmin: false, redirectTo: payload.redirectTo || '/user/dashboard' });
          };

          window.addEventListener('message', onMessage);
          closeTimer = window.setInterval(() => {
            if (popup.closed && !settled && !graceTimeout) {
              graceTimeout = window.setTimeout(() => {
                if (!settled) {
                  settled = true;
                  cleanup();
                  reject(new Error('Google sign-in window was closed before completing.'));
                }
              }, 600);
            }
          }, 350);
        });
      };

      if (googleAuth.mode === 'disabled' || !googleAuth.enabled) {
        const refreshed = await refreshPublicSettings();
        if (!refreshed || refreshed.mode === 'disabled' || !refreshed.enabled) {
          throw new Error('Continue with Google is currently disabled by the site administrator.');
        }
        if (refreshed.mode === 'oauth_active') {
          return await startCustomOAuthFlow();
        }
      }

      if (googleAuth.mode === 'oauth_active') {
        const syncPopup = openPopupWindow('about:blank');
        return await startCustomOAuthFlow(syncPopup);
      }

      // Re-verify live server Google Auth configuration before ever attempting Firebase Auth fallback
      const liveGoogleConfig = await refreshPublicSettings();
      if (liveGoogleConfig) {
        if (liveGoogleConfig.mode === 'disabled' || !liveGoogleConfig.enabled) {
          throw new Error('Continue with Google is currently disabled by the site administrator.');
        }
        if (liveGoogleConfig.mode === 'oauth_active') {
          return await startCustomOAuthFlow();
        }
      }

      if (googleSignInInFlightRef.current) {
        return googleSignInInFlightRef.current;
      }

      const runFirebasePopup = async (): Promise<{ isAdmin: boolean; redirectTo: string }> => {
        skipAuthStateSyncRef.current = true;
        try {
          const provider = new GoogleAuthProvider();
          provider.setCustomParameters({ prompt: 'select_account' });
          let cred;
          try {
            cred = await signInWithPopup(auth, provider, SafePopupRedirectResolver);
          } catch (err) {
            throw mapGooglePopupError(err);
          }
          const token = await cred.user.getIdToken();
          const res = await fetch('/api/user/sync', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            credentials: 'include',
            body: JSON.stringify({
              referralCode: referralCode?.trim() || undefined,
              fullName: cred.user.displayName || undefined,
            }),
          });
          if (!res.ok) {
            const err = await res.json().catch(() => null);
            throw new Error(err?.error || 'Could not sign in with Google.');
          }
          const data = await res.json();
          if (data.isAdmin) {
            setInMemoryUserToken(null);
            setInMemoryAdminToken(
              typeof data.adminSessionToken === 'string' ? data.adminSessionToken : null
            );
            setIsGoogleAdminRedirect(true);
            setRegisteredUser(null);
            setWallet(null);
            return { isAdmin: true, redirectTo: data.redirectTo || '/admin/dashboard' };
          }
          setInMemoryAdminToken(null);
          setInMemoryUserToken(typeof data.sessionToken === 'string' ? data.sessionToken : null);
          setIsGoogleAdminRedirect(false);
          setRegisteredUser(data.user);
          setWallet(data.wallet || data.user?.wallet || null);
          return { isAdmin: false, redirectTo: data.redirectTo || '/user/dashboard' };
        } finally {
          skipAuthStateSyncRef.current = false;
        }
      };

      const pending = runFirebasePopup();
      googleSignInInFlightRef.current = pending;
      try {
        return await pending;
      } finally {
        if (googleSignInInFlightRef.current === pending) {
          googleSignInInFlightRef.current = null;
        }
      }
    },
    [googleAuth, refreshPublicSettings]
  );

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email.trim(), password);
  }, []);

  const sendResetEmail = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const resendVerification = useCallback(async () => {
    if (auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    } catch {
      // Ignore network glitch during sign out
    }
    try {
      if (getInMemoryAdminToken()) {
        await apiFetch('/api/admin/logout', { method: 'POST', credentials: 'include' });
      }
    } catch {
      // Ignore network glitch during admin sign out
    }
    clearInMemorySessionTokens();
    if (auth.currentUser) {
      try {
        await signOut(auth);
      } catch {
        // Ignore
      }
    }
    setIsGoogleAdminRedirect(false);
    setRegisteredUser(null);
    setWallet(null);
    setProfile(null);
  }, []);

  const getIdToken = useCallback(async () => {
    const memUserToken = getInMemoryUserToken();
    if (memUserToken) return memUserToken;
    if (!auth.currentUser) return null;
    try {
      return await auth.currentUser.getIdToken();
    } catch {
      return null;
    }
  }, []);

  const appUser = deriveAppUser(registeredUser, wallet);
  const loading = !sessionBootstrapped || !firebaseChecked;
  const activeCpmPaise =
    adSettings.globalCpmPaise > 0
      ? adSettings.globalCpmPaise
      : Math.max(100, (settings.clickRatePaise || 20) * 1000);
  const perCompletionPaise = Math.max(1, Math.round(activeCpmPaise / 1000));

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        registeredUser,
        wallet,
        appUser,
        profile,
        settings,
        adSettings,
        activeCpmPaise,
        perCompletionPaise,
        activeCaptcha,
        publicSettingsLoaded,
        googleAuth,
        loading,
        isGoogleAdminRedirect,
        clearAdminRedirect,
        darkMode,
        toggleDarkMode,
        getIdToken,
        refreshUserSession,
        refreshPublicSettings,
        signInWithCredentials,
        registerWithCredentials,
        signInWithGoogle,
        signInWithEmail,
        sendResetEmail,
        resendVerification,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
