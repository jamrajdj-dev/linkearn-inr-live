import React, { createContext, useCallback, useContext, useEffect } from 'react';

export type LanguageCode = 'en';

const EN_DICTIONARY: Record<string, string> = {
  brand: 'LinkEarn',
  nav_how_it_works: 'How It Works',
  nav_features: 'Features',
  nav_faq: 'FAQ',
  nav_contact: 'Contact',
  nav_sign_in: 'Sign In',
  nav_get_started: 'Get Started',
  nav_dashboard: 'Dashboard',
  hero_badge: 'INR (₹) Publisher Rewards · 10s Gate · UPI Payouts',
  hero_title: 'Shorten links & turn permitted files into verified INR rewards.',
  hero_subtitle:
    'Create clean short links for URLs or upload permitted files to generate instant short download links with a transparent 10-second verification flow and direct UPI withdrawals.',
  shorten_placeholder: 'https://example.com/your-long-url',
  shorten_cta: 'Shorten URL',
  upload_feature_title: 'Upload & Create Short Link',
  upload_feature_desc:
    'Upload archives, APKs, PDFs, media, or documents and receive a protected short download link with malware scanning, QR code, and verified traffic analytics.',
  upload_feature_cta: 'Upload a File Now',
  how_it_works_title: 'How LinkEarn Works',
  earnings_title: 'Transparent Publisher Earnings in INR (₹)',
  referral_title: 'Referral Program Benefits',
  live_stats_title: 'Live Platform Activity',
  cta_title: 'Ready to monetize your links responsibly?',
  cta_button: 'Create Free Publisher Account',
  sidebar_group_core: 'Core Overview',
  sidebar_group_files: 'Files & Links',
  sidebar_group_developer: 'Developer Tools',
  sidebar_group_account: 'Account Config',
  sidebar_overview: 'Statistics',
  sidebar_links: 'My Short Links',
  sidebar_uploads: 'My Uploads',
  sidebar_upload: 'Upload & Create Short Link',
  sidebar_analytics: 'Analytics',
  sidebar_cpm_dashboard: 'CPM Dashboard',
  sidebar_earnings: 'Earnings & Ledger',
  sidebar_withdrawals: 'Withdraw',
  sidebar_referrals: 'Referral Network',
  sidebar_quick_link: 'Quick Link',
  sidebar_developer: 'Developers API',
  sidebar_full_page_script: 'Full Page Script',
  sidebar_mass_shrinker: 'Mass Shrinker',
  sidebar_profile: 'Profile Details',
  sidebar_security: 'Password & Security',
  sidebar_support: 'Support Suite',
  download_ready: 'Download Ready',
  download_button: 'Download File',
  download_wait: 'Preparing your verified download...',
  language_label: 'English',
};

interface I18nContextValue {
  lang: LanguageCode;
  t: (key: string) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    document.documentElement.lang = 'en';
    try {
      window.localStorage.setItem('linkearn_lang', 'en');
    } catch {
      // Ignore storage restrictions
    }
  }, []);

  const t = useCallback((key: string) => EN_DICTIONARY[key] ?? key, []);

  return (
    <I18nContext.Provider value={{ lang: 'en', t }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside LanguageProvider');
  return ctx;
}
