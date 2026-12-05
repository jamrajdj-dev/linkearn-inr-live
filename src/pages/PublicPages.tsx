import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { CheckCircle2, ChevronDown, HelpCircle, Mail, Search, Shield } from 'lucide-react';
import { db } from '../lib/firebase';
import { useAuth } from '../lib/authContext';
import { formatINR, getCurrencyMeta } from '../lib/core/economics';
import { AppLink } from '../lib/router';
import { CaptchaWidget } from '../components/CaptchaWidget';
import { LiveCpmBanner } from '../components/LiveCpmBanner';
import {
  LinkFlowDiagram,
  MotionCard,
  ScrollRevealBlock,
  StaggerGrid,
  StaggerItem,
} from '../components/PageMotion';
import { useToast } from '../components/ToastProvider';
import type { FaqItem } from '../types/linkearn';

const BASELINE_FAQS: FaqItem[] = [
  {
    faqId: 'faq-1',
    category: 'Earnings & Ad Policy',
    question: 'How are publisher rewards calculated and verified?',
    answer:
      'Rewards are calculated server-side in INR paise only after an approved incentivized advertising partner sends a cryptographically signed HMAC-SHA256 completion callback. Browser timers alone never credit earnings.',
    order: 1,
    published: true,
  },
  {
    faqId: 'faq-2',
    category: 'Earnings & Ad Policy',
    question: 'Can Google AdSense be used to reward clicks?',
    answer:
      'No. LinkEarn strictly prohibits incentivizing clicks or views on Google AdSense placements. Google AdSense may only run in non-incentivized informational contexts.',
    order: 2,
    published: true,
  },
  {
    faqId: 'faq-3',
    category: 'UPI Withdrawals',
    question: 'What is the minimum withdrawal amount and payout method?',
    answer:
      'The default minimum withdrawal threshold is ₹100.00 (configurable by administrators) via UPI VPA (for example, name@okicici or mobile@ybl). Requests are only marked paid once confirmed with a UTR reference.',
    order: 3,
    published: true,
  },
  {
    faqId: 'faq-4',
    category: 'Links & Security',
    question: 'What happens if a destination URL is unsafe or flagged?',
    answer:
      'Our validator blocks javascript:/data: payloads, private/loopback SSRF IP ranges, phishing keywords, and admin-blocked domains. Users and visitors can also submit abuse reports from any interstitial page.',
    order: 4,
    published: true,
  },
  {
    faqId: 'faq-5',
    category: 'Referrals',
    question: 'How does the referral program prevent self-referral abuse?',
    answer:
      'Every account receives a unique referral code. Self-referrals (matching referrer and publisher UID), duplicate accounts, and flagged click rings are automatically blocked from earning commissions.',
    order: 5,
    published: true,
  },
];

export function AboutPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div>
        <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400 mb-2">About LinkEarn</p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 dark:text-white">
          Transparent link management built for Indian creators and publishers
        </h1>
        <p className="mt-4 text-base text-slate-600 dark:text-slate-300 leading-relaxed">
          LinkEarn was engineered to solve two problems in URL monetization: opaque revenue math and
          unverified traffic claims. We separate public routing, bot filtering, server-verified partner
          callbacks, and double-entry INR accounting into auditable layers.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {[
          {
            title: 'Server-First Accounting',
            body: 'All calculations run in integer INR paise with immutable financial ledger rows and strict role permissions.',
          },
          {
            title: 'Policy-Safe Monetization',
            body: 'We enforce zero incentivization for Google AdSense and require explicit partner approval for rewarded flows.',
          },
          {
            title: 'UPI-Native Settlements',
            body: 'Designed around India’s UPI ecosystem with UTR reconciliation, KYC verification states, and clear status history.',
          },
        ].map((item) => (
          <MotionCard
            key={item.title}
            wipe
            className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6"
          >
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {item.title}
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{item.body}</p>
          </MotionCard>
        ))}
      </div>
    </div>
  );
}

export function HowItWorksPage() {
  const steps = [
    {
      step: '01. Create & Configure Short Links',
      detail:
        'Paste any valid HTTPS/HTTP destination. Choose a random 7-character code or custom alias, attach an optional password, set an expiry date, and generate a high-contrast QR code.',
    },
    {
      step: '02. Visitor Arrives at Safe Interstitial',
      detail:
        'When a visitor opens /r/your-code, LinkEarn issues an HMAC-signed session token, verifies rate limits, filters known automated crawlers, and checks duplicate cooldowns.',
    },
    {
      step: '03. 10-Second Countdown & Partner Attestation',
      detail:
        'Visitors view destination transparency details and approved ad placements during the configurable 10-second timer. Only approved incentivized partner callbacks with valid webhook signatures can trigger a reward split.',
    },
    {
      step: '04. Ledger Credit & UPI Withdrawal',
      detail:
        'Verified rewards split cleanly between publisher share, referral commission, and platform fee. Once your approved balance crosses the minimum threshold, submit a UPI withdrawal request.',
    },
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
      <ScrollRevealBlock className="max-w-2xl">
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 dark:text-white">
          How LinkEarn Works
        </h1>
        <p className="mt-3 text-base text-slate-600 dark:text-slate-300">
          From link creation to verified UPI settlement in four deterministic steps.
        </p>
      </ScrollRevealBlock>

      <LinkFlowDiagram />

      <StaggerGrid stagger={0.07} className="space-y-4">
        {steps.map((s, idx) => (
          <StaggerItem key={s.step}>
            <div
              className={`${
                idx === 0 ? 'le-highlight-card' : 'le-wipe-card'
              } le-structured-box bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6`}
            >
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">{s.step}</h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{s.detail}</p>
            </div>
          </StaggerItem>
        ))}
      </StaggerGrid>

      <div>
        <AppLink
          href="/r/demo-guide"
          className="le-wipe-btn-primary le-btn-shine inline-flex items-center px-5 py-2.5 text-sm font-semibold text-white bg-gradient-to-r from-[#8a2be2] to-[#3977ff] rounded-lg"
        >
          Launch Live 10-Second Interstitial Demo
        </AppLink>
      </div>
    </div>
  );
}

export function FeaturesPage() {
  const groups = [
    {
      title: 'URL Shortener & Protection',
      items: [
        'Custom aliases & cryptographically random short codes',
        'Optional scrypt-hashed password protection per link',
        'Automatic link expiration & instant pause/reactivate toggles',
        'High-resolution PNG QR code generator for every link',
        'Phishing, malware, spam & SSRF destination blocking',
      ],
    },
    {
      title: 'Publisher Analytics & Finance',
      items: [
        'Daily, weekly, monthly & yearly click and revenue charts',
        'Valid vs. duplicate vs. bot-blocked visit classification',
        'Double-entry immutable financial ledger in INR paise',
        'Per-link earnings attribution & formula-safe CSV exports',
        'Referral tracking with anti-self-referral enforcement',
      ],
    },
    {
      title: 'UPI Payouts & Administration',
      items: [
        'UPI VPA verification & KYC status workflow',
        'Minimum payout validation & UTR reference tracking',
        'Centralized Admin Control Panel across users, links & ads',
        'Support ticket system with safe attachment validation',
        'Full audit logs, login history & blocked domain management',
      ],
    },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
      <div className="max-w-2xl">
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 dark:text-white">
          Platform Features
        </h1>
        <p className="mt-3 text-base text-slate-600 dark:text-slate-300">
          Every tool needed to shorten links safely, track genuine traffic, and manage publisher payouts.
        </p>
      </div>

      <StaggerGrid stagger={0.07} className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {groups.map((group, idx) => (
          <StaggerItem key={group.title}>
            <div
              className={`${
                idx === 1 ? 'le-highlight-card' : 'le-wipe-card'
              } le-structured-box h-full bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 space-y-4`}
            >
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                {group.title}
              </h2>
              <ul className="space-y-2.5 text-sm text-slate-600 dark:text-slate-400">
                {group.items.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </StaggerItem>
        ))}
      </StaggerGrid>
    </div>
  );
}

export function PricingPage() {
  const { settings, activeCpmPaise, perCompletionPaise } = useAuth();
  const publisherShare = 100 - settings.platformCommissionPct;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
      <div className="max-w-2xl">
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 dark:text-white">
          Publisher Economics &amp; Rates
        </h1>
        <p className="mt-3 text-base text-slate-600 dark:text-slate-300">
          Free for publishers to shorten links and track analytics. Revenue sharing applies strictly to
          verified ad-partner completions.
        </p>
      </div>

      <LiveCpmBanner />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <MotionCard delay={0.04} highlight className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-7 space-y-4">
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Standard Publisher Account
          </h2>
          <p className="font-display text-3xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
            {formatINR(activeCpmPaise)} <span className="text-sm font-normal text-slate-500 dark:text-slate-400">/ 1,000 valid clicks &amp; downloads</span>
          </p>
          <ul className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300 pt-2">
            <li>Per valid completion credit: {formatINR(perCompletionPaise)}</li>
            <li>Publisher revenue share: {publisherShare}% of verified partner revenue</li>
            <li>Platform commission: {settings.platformCommissionPct}%</li>
            <li>Referral bonus: {settings.referralCommissionPct}% of referred publisher earnings</li>
            <li>Minimum withdrawal: {formatINR(settings.minWithdrawalPaise)}</li>
            <li>Default interstitial countdown: {settings.defaultRedirectSeconds} seconds</li>
          </ul>
          <div className="pt-3">
            <AppLink
              href="/register"
              className="le-wipe-btn-primary le-btn-shine inline-flex items-center px-4 py-2.5 text-sm font-semibold text-white bg-gradient-to-r from-[#8a2be2] to-[#3977ff] rounded-lg"
            >
              Start as Publisher
            </AppLink>
          </div>
        </MotionCard>

        <MotionCard delay={0.1} wipe className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-7 space-y-4">
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Monetization &amp; Payout Transparency
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            LinkEarn does not fabricate CPM guarantees or artificial clicks. Earnings accrue exclusively
            when an approved ad network confirms a valid non-bot completion via signed webhook.
          </p>
          <div className="border-t border-slate-200 dark:border-[#2a2342] pt-4 text-sm space-y-2 text-slate-600 dark:text-slate-300">
            <div className="flex justify-between">
              <span>Currency</span>
              <span className="font-mono font-medium">{getCurrencyMeta(settings.currency).label}</span>
            </div>
            <div className="flex justify-between">
              <span>Primary Payout Rail</span>
              <span className="font-mono font-medium">UPI (VPA)</span>
            </div>
            <div className="flex justify-between">
              <span>Settlement Proof</span>
              <span className="font-mono font-medium">Bank UTR Reference</span>
            </div>
          </div>
        </MotionCard>
      </div>
    </div>
  );
}

export function ContactPage() {
  const { settings, activeCaptcha, darkMode } = useAuth();
  const { pushToast } = useToast();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaResetNonce, setCaptchaResetNonce] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submittedName, setSubmittedName] = useState('');
  const [sentId, setSentId] = useState('');
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!name.trim() || !email.includes('@') || subject.trim().length < 2 || message.trim().length < 10) {
      const msg = 'Please complete your name, a valid email, a subject, and at least 10 characters.';
      setErrorMsg(msg);
      pushToast(msg, 'error');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/public/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          subject: subject.trim(),
          message: message.trim(),
          captchaToken: captchaToken || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        setCaptchaResetNonce((n) => n + 1);
        const err = data?.error || 'Could not send your message. Please try again.';
        setErrorMsg(err);
        pushToast(err, 'error');
        return;
      }
      setSubmittedName(name.trim());
      setSentId(String(data.messageId || ''));
      setName('');
      setEmail('');
      setSubject('');
      setMessage('');
      setCaptchaToken('');
      setSent(true);
      pushToast('Message saved to our support inbox. Thank you!', 'success');
    } catch {
      setCaptchaResetNonce((n) => n + 1);
      const err = 'Network error sending your message. Please try again.';
      setErrorMsg(err);
      pushToast(err, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div>
        <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">Contact Us</h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Direct support email: <span className="font-mono">{settings.supportEmail || 'support@linkearn.qd.je'}</span>
        </p>
      </div>

      {sent ? (
        <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-semibold">
            <Mail className="w-5 h-5" />
            Inquiry Received
          </div>
          <p className="text-sm text-emerald-900 dark:text-emerald-200">
            Thank you, {submittedName}. Your message{sentId ? ` (${sentId})` : ''} has been saved for our team.
            For account-specific payout or link reviews, you can also sign in and open a support ticket in your dashboard.
          </p>
          <button
            type="button"
            onClick={() => {
              setSent(false);
              setSentId('');
              setErrorMsg('');
            }}
            className="inline-flex items-center px-4 py-2 text-xs font-semibold rounded-lg border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/40"
          >
            Send Another Message
          </button>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="le-highlight-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="contact-name" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Full Name
              </label>
              <input
                id="contact-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-sm"
              />
            </div>
            <div>
              <label htmlFor="contact-email" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Email Address
              </label>
              <input
                id="contact-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="contact-subject" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Subject
            </label>
            <input
              id="contact-subject"
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-sm"
            />
          </div>

          <div>
            <label htmlFor="contact-message" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Message
            </label>
            <textarea
              id="contact-message"
              rows={5}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full p-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-sm"
            />
          </div>

          {activeCaptcha && (
            <CaptchaWidget
              activeCaptcha={activeCaptcha}
              onToken={setCaptchaToken}
              resetNonce={captchaResetNonce}
              action="contact"
              darkMode={darkMode}
            />
          )}

          {errorMsg && (
            <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
              {errorMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting || (activeCaptcha?.providerId === 'turnstile' && !captchaToken)}
            className="le-wipe-btn-primary le-btn-shine px-5 py-2.5 text-sm font-semibold text-white bg-gradient-to-r from-[#8a2be2] to-[#3977ff] disabled:opacity-60 rounded-lg"
          >
            {submitting ? 'Sending...' : 'Send Message'}
          </button>
        </form>
      )}
    </div>
  );
}

export function FaqPage() {
  const [faqs, setFaqs] = useState<FaqItem[]>(BASELINE_FAQS);
  const [openId, setOpenId] = useState<string>('faq-1');
  const [search, setSearch] = useState('');

  useEffect(() => {
    const loadFaqs = async () => {
      try {
        const snap = await getDocs(query(collection(db, 'faqs'), where('published', '==', true)));
        if (!snap.empty) {
          const items = snap.docs
            .map((d) => d.data() as FaqItem)
            .sort((a, b) => a.order - b.order);
          setFaqs(items);
        }
      } catch {
        // Keep baseline FAQs if none published yet
      }
    };
    void loadFaqs();
  }, []);

  const filtered = faqs.filter(
    (f) =>
      f.question.toLowerCase().includes(search.toLowerCase()) ||
      f.answer.toLowerCase().includes(search.toLowerCase()) ||
      f.category.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div>
        <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
          Frequently Asked Questions
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Clear answers on link shortening, ad compliance, referrals, and UPI payouts.
        </p>
      </div>

      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search questions..."
          aria-label="Search FAQ"
          className="w-full h-10 pl-10 pr-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
        />
      </div>

      <StaggerGrid stagger={0.05} className="space-y-3">
        {filtered.map((item) => {
          const isOpen = openId === item.faqId;
          return (
            <StaggerItem key={item.faqId}>
              <div className="le-wipe-card le-structured-box bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl overflow-hidden">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenId(isOpen ? '' : item.faqId)}
                  className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                >
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mb-0.5">{item.category}</p>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">{item.question}</p>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-500 shrink-0 transition-transform duration-200 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                      className="px-5 pb-4 text-sm text-slate-600 dark:text-slate-300 border-t border-slate-100 dark:border-slate-800 pt-3 leading-relaxed"
                    >
                      {item.answer}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </StaggerItem>
          );
        })}
      </StaggerGrid>
    </div>
  );
}

export function HelpCenterPage() {
  const guides = [
    {
      title: 'Getting Started with Link Shortening',
      category: 'Links',
      summary:
        'Sign in, paste an HTTPS destination URL, set an optional custom alias or password, and share your /r/shortCode link.',
    },
    {
      title: 'Setting Up & Verifying Your UPI Handle',
      category: 'Payouts',
      summary:
        'Open Withdrawals or Profile, enter your UPI VPA (e.g., name@okaxis), complete KYC details, and request payout once above ₹100.00.',
    },
    {
      title: 'Understanding Ad Compliance & Partner Callbacks',
      category: 'Ad Policy',
      summary:
        'Google AdSense is strictly non-incentivized. Monetized rewards only trigger on approved partner callbacks with valid HMAC signatures.',
    },
    {
      title: 'Account Security & Two-Factor Authentication',
      category: 'Security',
      summary:
        'Verify your email address, review login history in Profile & Security, and enable optional 2FA confirmation.',
    },
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">Help Center</h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Documentation for publishers, visitors, and platform administrators.
          </p>
        </div>
        <AppLink
          href="/dashboard/support"
          className="le-wipe-btn-primary le-btn-shine inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-gradient-to-r from-[#8a2be2] to-[#3977ff] rounded-lg shrink-0"
        >
          <HelpCircle className="w-4 h-4" />
          <span>Open Support Ticket</span>
        </AppLink>
      </div>

      <StaggerGrid stagger={0.06} className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {guides.map((g) => (
          <StaggerItem key={g.title}>
            <div className="le-wipe-card le-structured-box h-full bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 space-y-2">
              <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">{g.category}</p>
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">{g.title}</h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{g.summary}</p>
            </div>
          </StaggerItem>
        ))}
      </StaggerGrid>
    </div>
  );
}

export function PolicyPage({
  type,
}: {
  type: 'terms' | 'privacy' | 'cookies' | 'publisher' | 'advertiser' | 'acceptable-use';
}) {
  const content: Record<
    typeof type,
    { title: string; updated: string; sections: Array<{ heading: string; text: string }> }
  > = {
    terms: {
      title: 'Terms and Conditions',
      updated: 'November 2026',
      sections: [
        {
          heading: '1. Platform Usage',
          text: 'LinkEarn provides URL shortening, Upload & Create Short Link tools, analytics, and compliant publisher monetization. Users may not distribute phishing, malware, spam, illegal content, or self-referential loops.',
        },
        {
          heading: '2. Earnings & Ledger Integrity',
          text: 'All earnings are calculated server-side in INR paise. LinkEarn reserves the right to reject or reverse rewards linked to automated traffic, duplicate clicks, or fraudulent referrals.',
        },
        {
          heading: '3. Account Suspension & Termination',
          text: 'Accounts violating safety, anti-fraud, or advertising compliance policies may be suspended or permanently terminated with full audit logging.',
        },
      ],
    },
    privacy: {
      title: 'Privacy Policy',
      updated: 'November 2026',
      sections: [
        {
          heading: '1. Data We Collect',
          text: 'We store account profile fields (email, display name, optional KYC/UPI handle), uploaded file metadata, and hashed IP/device metadata for bot detection and rate limiting.',
        },
        {
          heading: '2. Data Isolation & Security',
          text: 'Private user profiles, uploaded files, and financial records are restricted by row-level security rules and AES-256-GCM server encryption.',
        },
        {
          heading: '3. Account Deletion',
          text: 'Publishers may initiate an account deletion request from Profile & Security at any time, subject to statutory financial audit retention.',
        },
      ],
    },
    cookies: {
      title: 'Cookie Policy',
      updated: 'November 2026',
      sections: [
        {
          heading: '1. Essential Storage',
          text: 'LinkEarn uses essential browser storage strictly for authentication session state, dark/light theme preference, and referral attribution.',
        },
        {
          heading: '2. Advertising Partner Cookies',
          text: 'Approved advertising partners displayed on interstitial or download landing pages may use session-scoped identifiers subject to their respective disclosures.',
        },
      ],
    },
    publisher: {
      title: 'Publisher Policy',
      updated: 'November 2026',
      sections: [
        {
          heading: '1. Prohibited Traffic Sources',
          text: 'Publishers must never use bots, traffic exchanges, forced redirects, invisible iframes, or paid-to-click rings to inflate impressions, clicks, or downloads.',
        },
        {
          heading: '2. Never Incentivize AdSense',
          text: 'Publishers must never ask visitors to click on Google AdSense advertisements or imply rewards for ad interaction.',
        },
        {
          heading: '3. KYC & Tax Compliance',
          text: 'Payouts via UPI require an accurate VPA and may require identity/PAN verification prior to settlement.',
        },
      ],
    },
    advertiser: {
      title: 'Advertiser Policy',
      updated: 'November 2026',
      sections: [
        {
          heading: '1. Partner Approval & Traffic Model',
          text: 'Rewarded interstitial inventory is exclusively enabled for advertising partners that have explicitly approved incentivized web traffic.',
        },
        {
          heading: '2. Server-to-Server Verification',
          text: 'All partner completion callbacks must be signed with HMAC-SHA256 using server-stored webhook secrets and single-use session IDs.',
        },
      ],
    },
    'acceptable-use': {
      title: 'Acceptable Use Policy',
      updated: 'November 2026',
      sections: [
        {
          heading: '1. Permitted URLs & Uploaded Files',
          text: 'Users may shorten lawful destinations and upload permitted files (archives, Android APKs, documents, images, audio, and video) for personal or community distribution via Upload & Create Short Link.',
        },
        {
          heading: '2. Strictly Prohibited Content',
          text: 'Malware, ransomware, trojans, phishing kits, disguised executables (.exe/.bat/.sh/.ps1/.dll), copyright-infringing piracy, adult/explicit material, and CSAM are strictly prohibited and quarantined automatically.',
        },
        {
          heading: '3. Enforcement & Reporting',
          text: 'Suspicious uploads or destinations can be reported immediately from any interstitial or download page. Administrators audit flagged items and revoke offending accounts.',
        },
      ],
    },
  };

  const docData = content[type];

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div className="border-b border-slate-200 dark:border-slate-800 pb-6">
        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mb-2">
          <Shield className="w-3.5 h-3.5 text-[#3977FF]" />
          <span>LinkEarn Legal &amp; Compliance</span>
          <span aria-hidden="true">·</span>
          <span>Updated {docData.updated}</span>
        </div>
        <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-[#F5F7FF]">
          {docData.title}
        </h1>
      </div>

      <div className="space-y-4">
        {docData.sections.map((sec, idx) => (
          <MotionCard
            key={sec.heading}
            delay={0.04 + idx * 0.04}
            className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 space-y-2"
          >
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              {sec.heading}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{sec.text}</p>
          </MotionCard>
        ))}
      </div>
    </div>
  );
}

