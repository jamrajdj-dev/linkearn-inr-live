import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Menu, Moon, Sun, X } from 'lucide-react';
import { useAuth } from '../lib/authContext';
import { getCurrencyMeta } from '../lib/core/economics';
import { useI18n } from '../lib/core/i18n';
import { AppLink, useRouter } from '../lib/router';
import { BrandLogo, isBuiltinBrandLockup } from './BrandLogo';
import { GoogleAdSenseSlot } from './GoogleAdSenseSlot';
import { PageTransition } from './PageMotion';
import { SiteAdSlot } from './SiteAdSlot';

export function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { registeredUser, firebaseUser, settings, darkMode, toggleDarkMode } = useAuth();
  const { t } = useI18n();
  const { pathname } = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isSignedIn = Boolean(registeredUser || firebaseUser);
  const primaryCtaHref = isSignedIn ? '/dashboard' : '/register';
  const primaryCtaLabel = isSignedIn ? t('nav_dashboard') : t('nav_get_started');

  const navItems = [
    { label: t('nav_how_it_works'), href: '/how-it-works' },
    { label: t('nav_features'), href: '/features' },
    { label: t('nav_faq'), href: '/faq' },
    { label: t('nav_contact'), href: '/contact' },
    ...(!isSignedIn ? [{ label: t('nav_sign_in'), href: '/login' }] : []),
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-[#0b0914] dark:text-[#f5f7ff]">
      <header className="sticky top-0 z-40 border-b border-slate-200 dark:border-[#2a2342] bg-white/95 dark:bg-[#120e1f]/95 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">
          <AppLink
            href="/"
            className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-[#f5f7ff] whitespace-nowrap shrink-0 flex items-center gap-2.5"
          >
            <BrandLogo
              logoUrl={settings.logoUrl}
              siteName={settings.siteName || 'LinkEarn'}
              heightClass="h-8 sm:h-9"
            />
            {isBuiltinBrandLockup(settings.logoUrl, settings.siteName || 'LinkEarn') ? (
              <span className="sr-only">{settings.siteName || 'LinkEarn'}</span>
            ) : (
              <span>{settings.siteName || 'LinkEarn'}</span>
            )}
          </AppLink>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-[#8b849b]"
          >
            {navItems.map((item) => {
              const active = pathname === item.href;
              return (
                <AppLink
                  key={item.href}
                  href={item.href}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors hover:text-slate-950 dark:hover:text-white ${
                    active ? 'text-[#7c3aed] dark:text-[#c084fc] font-semibold' : ''
                  }`}
                >
                  {item.label}
                  {active && (
                    <motion.span
                      layoutId="public-nav-underline"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute left-0 right-0 -bottom-0.5 h-0.5 rounded-full bg-gradient-to-r from-[#8a2be2] to-[#3977ff]"
                    />
                  )}
                </AppLink>
              );
            })}
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleDarkMode}
              aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
              className="le-wipe-btn inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-[#2a2342] text-slate-700 dark:text-slate-200"
            >
              {darkMode ? <Sun className="w-4 h-4 text-[#f1c40f]" /> : <Moon className="w-4 h-4" />}
            </button>

            <AppLink
              href={primaryCtaHref}
              className="le-wipe-btn-primary le-btn-shine hidden sm:inline-flex items-center justify-center px-4 py-2 text-sm font-semibold text-white bg-gradient-to-r from-[#8a2be2] to-[#3977ff] rounded-lg whitespace-nowrap shrink-0"
            >
              {primaryCtaLabel}
            </AppLink>

            <button
              type="button"
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen((v) => !v)}
              className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg border border-slate-200 dark:border-[#2a2342] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1a1528]"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        <AnimatePresence>
          {mobileOpen && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="md:hidden border-t border-slate-200 dark:border-[#2a2342] bg-white dark:bg-[#120e1f] px-4 py-4 space-y-2"
            >
              {navItems.map((item) => (
                <AppLink
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className="block py-2.5 px-3 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1a1528]"
                >
                  {item.label}
                </AppLink>
              ))}
              <div className="pt-2">
                <AppLink
                  href={primaryCtaHref}
                  onClick={() => setMobileOpen(false)}
                  className="le-wipe-btn-primary block w-full text-center py-2.5 px-4 rounded-lg text-xs font-semibold text-white bg-gradient-to-r from-[#8a2be2] to-[#3977ff]"
                >
                  {primaryCtaLabel}
                </AppLink>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {settings.announcementBanner && (
        <div className="bg-[#8a2be2]/10 border-b border-[#8a2be2]/25 px-4 py-2 text-center text-xs font-medium text-[#7c3aed] dark:text-[#c084fc]">
          {settings.announcementBanner}
        </div>
      )}

      {settings.maintenanceMode && (
        <div className="bg-amber-50 dark:bg-[#f1c40f]/15 border-b border-amber-200 dark:border-[#f1c40f]/30 px-4 py-2.5 text-center text-xs sm:text-sm text-amber-900 dark:text-[#f1c40f]">
          Scheduled platform maintenance is active. Existing short links remain operational.
        </div>
      )}

      <GoogleAdSenseSlot
        placement="header_banner"
        className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-4"
      />

      <main className="flex-1">
        <PageTransition routeKey={pathname}>
          {children}
          {pathname !== '/' && (
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-8">
              <SiteAdSlot placement="public_pages" />
            </div>
          )}
        </PageTransition>
      </main>

      <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-6">
        <SiteAdSlot placement="global_footer" maxAds={1} />
      </div>

      <GoogleAdSenseSlot
        placement="footer_banner"
        className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-4"
      />

      <footer className="border-t border-slate-200 dark:border-[#2a2342] bg-white dark:bg-[#120e1f] mt-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
            <div className="space-y-3">
              <div className="font-display text-lg font-bold text-slate-900 dark:text-[#f5f7ff] flex items-center gap-2.5">
                <BrandLogo
                  logoUrl={settings.logoUrl}
                  siteName={settings.siteName || 'LinkEarn'}
                  heightClass="h-9"
                />
                {isBuiltinBrandLockup(settings.logoUrl, settings.siteName || 'LinkEarn') ? (
                  <span className="sr-only">{settings.siteName || 'LinkEarn'}</span>
                ) : (
                  <span>{settings.siteName || 'LinkEarn'}</span>
                )}
              </div>
              <p className="text-sm text-slate-600 dark:text-[#8b849b] leading-relaxed">
                {settings.tagline ||
                  `Shorten URLs or upload permitted files to generate short download links and earn verified ${getCurrencyMeta(settings.currency).code} payouts via UPI.`}
              </p>
              <div className="pt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={toggleDarkMode}
                  aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#2a2342] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1a1528] transition-colors"
                >
                  {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                  {darkMode ? 'Light Mode' : 'Dark Mode'}
                </button>
              </div>
            </div>

            <div>
              <h2 className="text-xs font-semibold text-slate-900 dark:text-[#f5f7ff] mb-3">
                Platform
              </h2>
              <ul className="space-y-2 text-sm text-slate-600 dark:text-[#8b849b]">
                <li>
                  <AppLink href="/about" className="hover:text-slate-950 dark:hover:text-white">
                    About Us
                  </AppLink>
                </li>
                <li>
                  <AppLink href="/how-it-works" className="hover:text-slate-950 dark:hover:text-white">
                    How It Works
                  </AppLink>
                </li>
                <li>
                  <AppLink href="/features" className="hover:text-slate-950 dark:hover:text-white">
                    Features
                  </AppLink>
                </li>
                <li>
                  <AppLink href="/pricing" className="hover:text-slate-950 dark:hover:text-white">
                    Publisher Economics
                  </AppLink>
                </li>
              </ul>
            </div>

            <div>
              <h2 className="text-xs font-semibold text-slate-900 dark:text-[#f5f7ff] mb-3">
                Resources
              </h2>
              <ul className="space-y-2 text-sm text-slate-600 dark:text-[#8b849b]">
                <li>
                  <AppLink href="/faq" className="hover:text-slate-950 dark:hover:text-white">
                    FAQ
                  </AppLink>
                </li>
                <li>
                  <AppLink href="/help" className="hover:text-slate-950 dark:hover:text-white">
                    Help Center
                  </AppLink>
                </li>
                <li>
                  <AppLink href="/contact" className="hover:text-slate-950 dark:hover:text-white">
                    Contact Us
                  </AppLink>
                </li>
                <li>
                  <AppLink href="/r/demo-guide" className="hover:text-slate-950 dark:hover:text-white">
                    10s Interstitial Demo
                  </AppLink>
                </li>
              </ul>
            </div>

            <div>
              <h2 className="text-xs font-semibold text-slate-900 dark:text-[#f5f7ff] mb-3">
                Legal &amp; Compliance
              </h2>
              <ul className="space-y-2 text-sm text-slate-600 dark:text-[#8b849b]">
                <li>
                  <AppLink href="/terms" className="hover:text-slate-950 dark:hover:text-white">
                    Terms &amp; Conditions
                  </AppLink>
                </li>
                <li>
                  <AppLink href="/privacy" className="hover:text-slate-950 dark:hover:text-white">
                    Privacy Policy
                  </AppLink>
                </li>
                <li>
                  <AppLink href="/cookies" className="hover:text-slate-950 dark:hover:text-white">
                    Cookie Policy
                  </AppLink>
                </li>
                <li>
                  <AppLink href="/acceptable-use" className="hover:text-slate-950 dark:hover:text-white">
                    Acceptable Use Policy
                  </AppLink>
                </li>
                <li>
                  <AppLink href="/publisher-policy" className="hover:text-slate-950 dark:hover:text-white">
                    Publisher &amp; Ad Policy
                  </AppLink>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-10 pt-6 border-t border-slate-200 dark:border-[#2a2342] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500 dark:text-[#8b849b]">
            <p>
              © {new Date().getFullYear()} {settings.siteName || 'LinkEarn'} · Currency: {getCurrencyMeta(settings.currency).label} · Primary Payout: UPI &amp; Bank
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <span>Support: {settings.supportEmail || 'support@linkearn.in'}</span>
              {settings.whatsappUrl && (
                <a
                  href={settings.whatsappUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[#16a36a] dark:text-[#2ecc71] hover:underline font-medium"
                >
                  WhatsApp
                </a>
              )}
              {settings.telegramUrl && (
                <a
                  href={settings.telegramUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[#3977ff] hover:underline font-medium"
                >
                  Telegram
                </a>
              )}
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
