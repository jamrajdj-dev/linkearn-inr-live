import React, { useCallback, useEffect, useState } from 'react';
import { sendPasswordResetEmail } from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Copy,
  Eye,
  EyeOff,
  HelpCircle,
  KeyRound,
  LifeBuoy,
  Lock,
  LogOut,
  Mail,
  MessageCircle,
  Phone,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { useAuth } from '../lib/authContext';
import { AppLink, useRouter } from '../lib/router';
import { formatINR } from '../lib/core/economics';
import { UserAvatar } from '../components/BrandLogo';
import { MotionCard } from '../components/PageMotion';
import { useToast } from '../components/ToastProvider';
import type { SupportMessageRecord, SupportTicketSummary } from '../types/linkearn';

const SUPPORT_FAQS = [
  {
    id: 'withdrawal-time',
    q: 'How long does a withdrawal request take to settle?',
    a: 'All UPI and Bank Transfer requests undergo automated anti-bot traffic verification and are typically reviewed and settled within 24–48 hours. Once disbursed, your UTR or Bank Transaction Reference appears in Withdrawal History.',
  },
  {
    id: 'payment-proof',
    q: 'Where can I find my UTR / Bank Transaction Reference?',
    a: 'Open Withdrawals from the sidebar and view the UTR Reference column beside any Paid withdrawal, or download your full CSV transaction ledger from Earnings.',
  },
  {
    id: 'update-payout',
    q: 'How do I add UPI IDs or Bank Accounts for payout?',
    a: 'Open Withdrawals in the dashboard sidebar to add multiple UPI IDs (GPay, PhonePe, Paytm, BHIM) or AES-256-GCM encrypted Bank Accounts. We never request your UPI PIN or OTP.',
  },
  {
    id: 'click-validation',
    q: 'Why wasn’t a click or download counted toward my wallet?',
    a: 'Only verified human visits that complete the full 10-second verification countdown and pass anti-bot, proxy, and daily IP frequency checks are credited in INR paise.',
  },
  {
    id: 'acceptable-traffic',
    q: 'What traffic sources or destinations are prohibited?',
    a: 'Malware, phishing pages, adult content, fake bots, and incentivized AdSense clicks violate LinkEarn publisher policy and result in immediate link disabling and account suspension.',
  },
];

export function SupportPage() {
  const { getIdToken, settings } = useAuth();
  const { pushToast } = useToast();

  const [tickets, setTickets] = useState<SupportTicketSummary[]>([]);
  const [selectedTicket, setSelectedTicket] = useState<SupportTicketSummary | null>(null);
  const [messages, setMessages] = useState<SupportMessageRecord[]>([]);

  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<SupportTicketSummary['category']>('technical');
  const [priority, setPriority] = useState<SupportTicketSummary['priority']>('medium');
  const [message, setMessage] = useState('');
  const [replyBody, setReplyBody] = useState('');
  const [openFaqId, setOpenFaqId] = useState<string>(SUPPORT_FAQS[0].id);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);

  const authHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const token = await getIdToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, [getIdToken]);

  const loadTickets = useCallback(
    async (showToastOnDone = false) => {
      try {
        const headers = await authHeaders();
        const res = await fetch('/api/user/tickets', {
          headers,
          credentials: 'include',
        });
        if (res.ok) {
          const data = await res.json();
          const list = Array.isArray(data.tickets) ? (data.tickets as SupportTicketSummary[]) : [];
          setTickets(list);
          setSelectedTicket((prev) => list.find((item) => item.ticketId === prev?.ticketId) || list[0] || null);
          if (showToastOnDone) pushToast('Support tickets refreshed.', 'info');
        }
      } catch {
        // Ignore transient network errors
      } finally {
        setLoading(false);
      }
    },
    [authHeaders, pushToast]
  );

  const loadMessages = useCallback(
    async (ticketId: string) => {
      try {
        const headers = await authHeaders();
        const res = await fetch(`/api/user/tickets/${encodeURIComponent(ticketId)}/messages`, {
          headers,
          credentials: 'include',
        });
        if (res.ok) {
          const data = await res.json();
          setMessages(Array.isArray(data.messages) ? (data.messages as SupportMessageRecord[]) : []);
        }
      } catch {
        setMessages([]);
      }
    },
    [authHeaders]
  );

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  useEffect(() => {
    if (!selectedTicket) {
      setMessages([]);
      return;
    }
    void loadMessages(selectedTicket.ticketId);
  }, [selectedTicket, loadMessages]);

  const createTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (subject.trim().length < 3 || message.trim().length < 5) {
      pushToast('Enter a subject (3+ chars) and message details (5+ chars).', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/user/tickets', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          subject: subject.trim(),
          category,
          priority,
          message: message.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ticket) {
        pushToast(data.error || 'Could not submit support ticket.', 'error');
        return;
      }
      pushToast(`Support ticket ${data.ticket.ticketId} submitted.`, 'success');
      setSubject('');
      setMessage('');
      await loadTickets();
      setSelectedTicket(data.ticket as SupportTicketSummary);
    } catch {
      pushToast('Network error submitting ticket.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const sendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !replyBody.trim()) return;
    setSendingReply(true);
    try {
      const headers = await authHeaders();
      const res = await fetch(`/api/user/tickets/${encodeURIComponent(selectedTicket.ticketId)}/reply`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ body: replyBody.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        pushToast(data.error || 'Failed to send reply.', 'error');
        return;
      }
      setReplyBody('');
      pushToast('Reply sent to support team.', 'success');
      await loadMessages(selectedTicket.ticketId);
      await loadTickets();
    } catch {
      pushToast('Network error sending reply.', 'error');
    } finally {
      setSendingReply(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-6">
          <form
            onSubmit={createTicket}
            className="le-highlight-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center gap-2">
              <LifeBuoy className="w-4 h-4 text-[#7c3aed] dark:text-[#8a2be2]" />
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-[#f5f7ff]">
                New Support Ticket
              </h2>
            </div>

            <div>
              <label htmlFor="tkt-subject" className="block text-xs font-medium text-slate-600 dark:text-[#8b849b] mb-1">
                Subject
              </label>
              <input
                id="tkt-subject"
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Summarize your inquiry"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-sm text-slate-900 dark:text-[#f5f7ff]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="tkt-cat" className="block text-xs font-medium text-slate-600 dark:text-[#8b849b] mb-1">
                  Category
                </label>
                <select
                  id="tkt-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as SupportTicketSummary['category'])}
                  className="w-full h-10 px-2.5 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-xs text-slate-900 dark:text-[#f5f7ff]"
                >
                  <option value="payout">UPI / Bank Payouts</option>
                  <option value="links">Short Links</option>
                  <option value="account">Account &amp; Profile</option>
                  <option value="ad_policy">Ad Policy</option>
                  <option value="technical">Technical</option>
                </select>
              </div>
              <div>
                <label htmlFor="tkt-pri" className="block text-xs font-medium text-slate-600 dark:text-[#8b849b] mb-1">
                  Priority
                </label>
                <select
                  id="tkt-pri"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as SupportTicketSummary['priority'])}
                  className="w-full h-10 px-2.5 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-xs text-slate-900 dark:text-[#f5f7ff]"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="tkt-msg" className="block text-xs font-medium text-slate-600 dark:text-[#8b849b] mb-1">
                Details
              </label>
              <textarea
                id="tkt-msg"
                rows={4}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Include relevant short codes, withdrawal IDs, or steps to reproduce..."
                className="w-full p-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-sm text-slate-900 dark:text-[#f5f7ff]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="le-btn-shine w-full h-10 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] hover:opacity-95 disabled:opacity-60 text-white text-sm font-semibold"
            >
              {submitting ? 'Submitting Ticket...' : 'Submit Ticket'}
            </button>
          </form>

          {/* Direct Support Channels */}
          <MotionCard delay={0.08} className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-3">
            <h2 className="font-display text-sm font-semibold uppercase tracking-wider text-slate-900 dark:text-[#f5f7ff]">
              Direct Support Lines
            </h2>
            <div className="space-y-2.5 text-xs">
              {settings.telegramUrl ? (
                <a
                  href={settings.telegramUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between p-3 rounded-lg bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342] hover:border-[#3977ff] transition-colors"
                >
                  <div className="flex items-center gap-2.5">
                    <MessageCircle className="w-4 h-4 text-[#3977ff]" />
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-[#f5f7ff]">Telegram Support</p>
                      <p className="text-[11px] text-slate-500 dark:text-[#8b849b]">Official support desk</p>
                    </div>
                  </div>
                  <span className="text-[#3977ff] font-semibold">Open →</span>
                </a>
              ) : (
                <AppLink
                  href="/contact"
                  className="flex items-center justify-between p-3 rounded-lg bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342] hover:border-[#3977ff] transition-colors"
                >
                  <div className="flex items-center gap-2.5">
                    <MessageCircle className="w-4 h-4 text-[#3977ff]" />
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-[#f5f7ff]">Priority Contact Desk</p>
                      <p className="text-[11px] text-slate-500 dark:text-[#8b849b]">Message operations directly</p>
                    </div>
                  </div>
                  <span className="text-[#3977ff] font-semibold">Open →</span>
                </AppLink>
              )}

              <a
                href={`mailto:${settings.supportEmail || 'support@linkearn.qd.je'}`}
                className="flex items-center justify-between p-3 rounded-lg bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342] hover:border-[#8a2be2] transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Mail className="w-4 h-4 text-[#7c3aed] dark:text-[#c084fc] shrink-0" />
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 dark:text-[#f5f7ff]">Email Inquiries</p>
                    <p className="text-[11px] font-mono text-slate-500 dark:text-[#8b849b] truncate">
                      {settings.supportEmail || 'support@linkearn.qd.je'}
                    </p>
                  </div>
                </div>
                <span className="text-[#7c3aed] dark:text-[#c084fc] font-semibold shrink-0">Email →</span>
              </a>
            </div>
          </MotionCard>
        </div>

        <div className="lg:col-span-7 space-y-6">
          <MotionCard delay={0.12} className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-[#f5f7ff]">
                Ticket History &amp; Replies ({tickets.length})
              </h2>
              <button
                type="button"
                onClick={() => void loadTickets(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#120e1f] text-xs font-medium text-slate-700 dark:text-[#f5f7ff]"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh</span>
              </button>
            </div>

            {loading ? (
              <div className="py-8 text-center text-xs text-slate-500">Loading support tickets...</div>
            ) : tickets.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-500 dark:text-[#8b849b]">
                No support tickets opened yet. Create one using the form to message support.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="md:col-span-5 space-y-2 md:border-r border-slate-100 dark:border-[#2a2342] md:pr-3 max-h-96 overflow-y-auto">
                  {tickets.map((t) => (
                    <button
                      key={t.ticketId}
                      type="button"
                      onClick={() => setSelectedTicket(t)}
                      className={`w-full text-left p-3 rounded-lg border text-xs space-y-1 transition-colors ${
                        selectedTicket?.ticketId === t.ticketId
                          ? 'border-[#8a2be2] bg-[#7c3aed]/10 dark:bg-[#8a2be2]/15'
                          : 'border-slate-200 dark:border-[#2a2342] hover:bg-slate-50 dark:hover:bg-[#120e1f]'
                      }`}
                    >
                      <p className="font-semibold truncate text-slate-900 dark:text-[#f5f7ff]">{t.subject}</p>
                      <p className="text-slate-500 dark:text-[#8b849b] capitalize">
                        {t.status.replace('_', ' ')} · {t.priority}
                      </p>
                    </button>
                  ))}
                </div>

                <div className="md:col-span-7 space-y-4">
                  {selectedTicket && (
                    <>
                      <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342] space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-slate-900 dark:text-[#f5f7ff]">
                            {selectedTicket.subject}
                          </p>
                          <span className="text-[11px] font-mono text-[#7c3aed] dark:text-[#c084fc] capitalize">
                            {selectedTicket.status.replace('_', ' ')}
                          </span>
                        </div>
                        <p className="text-[11px] font-mono text-slate-500 dark:text-[#8b849b]">
                          {selectedTicket.ticketId} · {selectedTicket.category.replace('_', ' ')}
                        </p>
                      </div>

                      <div className="space-y-2 max-h-60 overflow-y-auto">
                        {messages.map((m) => (
                          <div
                            key={m.messageId}
                            className={`p-3 rounded-lg text-xs ${
                              m.senderRole === 'admin'
                                ? 'bg-emerald-50 dark:bg-[#2ecc71]/10 border border-emerald-200 dark:border-[#2ecc71]/30'
                                : 'bg-slate-100 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342]'
                            }`}
                          >
                            <div className="flex items-center justify-between mb-1">
                              <span className="font-semibold text-slate-900 dark:text-[#f5f7ff]">
                                {m.senderName} ({m.senderRole === 'admin' ? 'Support Team' : 'You'})
                              </span>
                              <span className="text-[10px] text-slate-400">
                                {new Date(m.createdAt).toLocaleString()}
                              </span>
                            </div>
                            <p className="text-slate-700 dark:text-slate-300 whitespace-pre-wrap">{m.body}</p>
                          </div>
                        ))}
                      </div>

                      {selectedTicket.status !== 'closed' && (
                        <form onSubmit={sendReply} className="flex gap-2">
                          <input
                            type="text"
                            value={replyBody}
                            onChange={(e) => setReplyBody(e.target.value)}
                            placeholder="Write a reply..."
                            className="flex-1 h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-xs text-slate-900 dark:text-[#f5f7ff]"
                          />
                          <button
                            type="submit"
                            disabled={sendingReply}
                            aria-label="Send reply"
                            className="px-3 h-9 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                          >
                            <Send className="w-3.5 h-3.5" />
                          </button>
                        </form>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}
          </MotionCard>

          {/* Interactive FAQ Accordion */}
          <MotionCard delay={0.16} className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-2">
              <HelpCircle className="w-4 h-4 text-[#7c3aed] dark:text-[#8a2be2]" />
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-[#f5f7ff]">
                Frequently Answered Questions
              </h2>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-[#2a2342]">
              {SUPPORT_FAQS.map((item) => {
                const isOpen = openFaqId === item.id;
                return (
                  <div key={item.id} className="py-3 first:pt-1 last:pb-1">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaqId(isOpen ? '' : item.id)}
                      className="w-full flex items-center justify-between gap-3 text-left text-xs font-semibold text-slate-900 dark:text-[#f5f7ff] hover:text-[#7c3aed] dark:hover:text-[#c084fc]"
                    >
                      <span>{item.q}</span>
                      <ChevronDown
                        className={`w-4 h-4 shrink-0 text-slate-400 transition-transform ${
                          isOpen ? 'rotate-180 text-[#8a2be2]' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-[#8b849b]">
                        {item.a}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </MotionCard>
        </div>
      </div>
    </div>
  );
}

export function ProfileAndSecurityPage({
  section = 'profile',
}: {
  section?: 'profile' | 'security';
}) {
  const { firebaseUser, registeredUser, wallet, refreshUserSession, getIdToken, logout } = useAuth();
  const { navigate } = useRouter();
  const { pushToast } = useToast();

  const [fullName, setFullName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  const requiresCurrentPassword = registeredUser?.hasPassword !== false;

  useEffect(() => {
    if (registeredUser) {
      setFullName(registeredUser.fullName || '');
      setMobileNumber(registeredUser.mobileNumber || '');
      setTwoFactorEnabled(Boolean(registeredUser.twoFactorEnabled));
    }
  }, [registeredUser]);

  const effectiveEmail = registeredUser?.email || firebaseUser?.email || '';
  const effectiveUsername = registeredUser?.username || (effectiveEmail ? effectiveEmail.split('@')[0] : 'publisher');
  const effectiveName = fullName.trim() || registeredUser?.fullName || 'Publisher';

  const handleProfileSignOut = async () => {
    setSigningOut(true);
    try {
      await logout();
      pushToast('Signed out cleanly. You can sign back in anytime.', 'info');
      navigate('/login');
    } finally {
      setSigningOut(false);
    }
  };

  const handleCopyReferral = async () => {
    if (!registeredUser?.referralCode) return;
    try {
      await navigator.clipboard.writeText(registeredUser.referralCode);
      pushToast(`Referral code ${registeredUser.referralCode} copied.`, 'success');
    } catch {
      pushToast(`Referral code: ${registeredUser.referralCode}`, 'info');
    }
  };

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const token = await getIdToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch('/api/user/profile', {
        method: 'PATCH',
        headers,
        credentials: 'include',
        body: JSON.stringify({
          fullName: fullName.trim(),
          mobileNumber: mobileNumber.trim(),
          twoFactorEnabled,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        pushToast(data.error || 'Could not update profile details.', 'error');
        return;
      }
      await refreshUserSession();
      pushToast('Profile details saved successfully.', 'success');
    } catch {
      pushToast('Network error updating profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordFeedback(null);
    if (requiresCurrentPassword && !currentPassword) {
      const msg = 'Enter your current password to continue.';
      setPasswordFeedback({ type: 'error', text: msg });
      pushToast(msg, 'error');
      return;
    }
    if (newPassword.length < 8) {
      const msg = 'New password must be at least 8 characters.';
      setPasswordFeedback({ type: 'error', text: msg });
      pushToast(msg, 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      const msg = 'New password and confirmation do not match.';
      setPasswordFeedback({ type: 'error', text: msg });
      pushToast(msg, 'error');
      return;
    }
    setUpdatingPassword(true);
    try {
      const token = await getIdToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch('/api/user/password', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({
          currentPassword: requiresCurrentPassword ? currentPassword : '',
          newPassword,
          confirmPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || 'Unable to update password.';
        setPasswordFeedback({ type: 'error', text: msg });
        pushToast(msg, 'error');
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      await refreshUserSession();
      const okMsg = data.message || 'Account password updated cleanly.';
      setPasswordFeedback({ type: 'success', text: okMsg });
      pushToast(okMsg, 'success');
    } catch {
      const msg = 'Network error updating password.';
      setPasswordFeedback({ type: 'error', text: msg });
      pushToast(msg, 'error');
    } finally {
      setUpdatingPassword(false);
    }
  };

  const handleSendPasswordSetupEmail = async () => {
    if (!effectiveEmail) return;
    setUpdatingPassword(true);
    try {
      await sendPasswordResetEmail(auth, effectiveEmail);
      pushToast(`Password setup link sent to ${effectiveEmail}.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to send setup email.', 'error');
    } finally {
      setUpdatingPassword(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Luminous Profile Overview Card with Quick Actions & Sign Out */}
      <MotionCard
        highlight
        className="le-neon-frame bg-white/95 dark:bg-[#1a1528] border border-slate-200 dark:border-[#352b54] rounded-2xl p-6 overflow-hidden"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="flex items-center gap-4 min-w-0">
            <div className="le-icon-glow p-0.5 rounded-2xl bg-gradient-to-br from-[#a855f7] via-[#3977ff] to-[#00d2ff] shrink-0">
              <UserAvatar
                avatarUrl={registeredUser?.avatarUrl}
                displayName={effectiveName}
                sizeClass="w-16 h-16"
                roundedClass="rounded-[14px]"
                className="text-xl"
              />
            </div>

            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-[#f5f7ff] truncate">
                  {effectiveName}
                </h2>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-[#2ecc71]/15 border border-emerald-200 dark:border-[#2ecc71]/35 text-[11px] font-semibold text-[#16a36a] dark:text-[#2ecc71]">
                  <CheckCircle2 className="w-3 h-3" />
                  {registeredUser?.emailVerified ? 'Verified Account' : 'Active Publisher'}
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#8a2be2]/12 dark:bg-[#8a2be2]/22 border border-[#8a2be2]/30 text-[11px] font-semibold text-[#7c3aed] dark:text-[#d8b4fe]">
                  <Sparkles className="w-3 h-3" />
                  Publisher
                </span>
              </div>

              <p className="text-xs text-slate-600 dark:text-[#9c94b3] truncate">
                @{effectiveUsername} · {effectiveEmail || 'Authenticated session'}
              </p>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {registeredUser?.referralCode && (
                  <button
                    type="button"
                    onClick={() => void handleCopyReferral()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-[11px] font-mono text-slate-700 dark:text-slate-200 hover:border-[#8a2be2]/50 transition-colors"
                  >
                    <span>Ref: {registeredUser.referralCode}</span>
                    <Copy className="w-3 h-3 text-[#8a2be2]" />
                  </button>
                )}
                <AppLink
                  href="/dashboard/withdrawals"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-[11px] text-slate-700 dark:text-[#9c94b3] hover:border-[#3977ff]/50"
                >
                  <Wallet className="w-3 h-3 text-[#3977ff]" />
                  <span>Wallet: {formatINR(wallet?.availableBalancePaise ?? 0)}</span>
                </AppLink>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={signingOut}
              onClick={() => void handleProfileSignOut()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-rose-200 dark:border-[#e74c3c]/40 bg-rose-50 dark:bg-[#e74c3c]/15 text-xs font-semibold text-rose-600 dark:text-[#f87171] hover:bg-rose-100 dark:hover:bg-[#e74c3c]/25 transition-colors disabled:opacity-60"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{signingOut ? 'Signing Out...' : 'Sign Out'}</span>
            </button>
          </div>
        </div>
      </MotionCard>

      {/* Sub-section switcher */}
      <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342]">
        <AppLink
          href="/dashboard/profile"
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
            section === 'profile'
              ? 'bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white'
              : 'text-slate-600 dark:text-[#8b849b] hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <UserCheck className="w-3.5 h-3.5" />
          <span>Profile Details</span>
        </AppLink>
        <AppLink
          href="/dashboard/security"
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
            section === 'security'
              ? 'bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white'
              : 'text-slate-600 dark:text-[#8b849b] hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>Password &amp; Security</span>
        </AppLink>
      </div>

      {section === 'profile' ? (
        <form onSubmit={saveProfile} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <MotionCard delay={0.04} className="lg:col-span-7 bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 space-y-5">
            <div className="border-b border-slate-100 dark:border-[#2a2342] pb-4">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-[#f5f7ff]">
                Personal Account Information
              </h3>
              <p className="text-xs text-slate-500 dark:text-[#8b849b]">
                Manage your publisher name and verified mobile number for payout alerts and account recovery.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="prof-username" className="block text-xs font-medium text-slate-600 dark:text-[#8b849b] mb-1">
                  Username (Unique Handle)
                </label>
                <input
                  id="prof-username"
                  type="text"
                  readOnly
                  value={`@${effectiveUsername}`}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-[#2a2342] bg-slate-100 dark:bg-[#120e1f]/70 text-sm font-mono text-slate-500 dark:text-[#8b849b] cursor-not-allowed"
                />
              </div>
              <div>
                <label htmlFor="prof-email" className="block text-xs font-medium text-slate-600 dark:text-[#8b849b] mb-1">
                  Registered Email
                </label>
                <input
                  id="prof-email"
                  type="email"
                  readOnly
                  value={effectiveEmail}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-[#2a2342] bg-slate-100 dark:bg-[#120e1f]/70 text-sm text-slate-500 dark:text-[#8b849b] cursor-not-allowed"
                />
              </div>

              <div>
                <label htmlFor="prof-full" className="block text-xs font-medium text-slate-600 dark:text-[#8b849b] mb-1">
                  Full Name
                </label>
                <input
                  id="prof-full"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your legal full name"
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-sm text-slate-900 dark:text-[#f5f7ff]"
                />
              </div>

              <div>
                <label htmlFor="prof-phone" className="block text-xs font-medium text-slate-600 dark:text-[#8b849b] mb-1">
                  Mobile Number
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    id="prof-phone"
                    type="tel"
                    value={mobileNumber}
                    onChange={(e) => setMobileNumber(e.target.value)}
                    placeholder="+91 9876543210"
                    className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-sm font-mono text-slate-900 dark:text-[#f5f7ff]"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={savingProfile}
              className="le-btn-shine px-6 h-11 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] hover:opacity-95 disabled:opacity-60 text-white text-sm font-semibold"
            >
              {savingProfile ? 'Saving Changes...' : 'Save Profile Changes'}
            </button>
          </MotionCard>

          <div className="lg:col-span-5 space-y-6">
            <MotionCard delay={0.1} highlight className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Wallet className="w-4 h-4 text-[#7c3aed] dark:text-[#8a2be2]" />
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-[#f5f7ff]">
                  Payout Methods (UPI &amp; Bank)
                </h3>
              </div>
              <p className="text-xs text-slate-600 dark:text-[#8b849b] leading-relaxed">
                Manage multiple verified UPI IDs (Google Pay, PhonePe, Paytm, BHIM) and AES-256-GCM encrypted Bank Accounts in your dedicated Payout &amp; Withdrawals workspace.
              </p>
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342] grid grid-cols-2 gap-3 text-xs">
                <div>
                  <p className="text-slate-500 dark:text-[#8b849b]">Available Balance</p>
                  <p className="font-mono font-bold text-[#16a36a] dark:text-[#2ecc71] tabular-nums">
                    {formatINR(wallet?.availableBalancePaise ?? 0)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 dark:text-[#8b849b]">Total Withdrawn</p>
                  <p className="font-mono font-bold text-slate-900 dark:text-[#f5f7ff] tabular-nums">
                    {formatINR(wallet?.totalWithdrawalsPaise ?? 0)}
                  </p>
                </div>
              </div>
              <AppLink
                href="/dashboard/withdrawals"
                className="inline-flex items-center justify-center w-full h-10 rounded-lg border border-[#8a2be2]/40 bg-[#8a2be2]/10 hover:bg-[#8a2be2]/20 text-xs font-semibold text-[#7c3aed] dark:text-[#d8b4fe]"
              >
                Manage UPI &amp; Bank Accounts →
              </AppLink>
            </MotionCard>
          </div>
        </form>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-6">
            <MotionCard delay={0.04} highlight className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Lock className="w-4 h-4 text-[#7c3aed] dark:text-[#8a2be2]" />
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-[#f5f7ff]">
                    {requiresCurrentPassword ? 'Update Account Password' : 'Set Local Account Password'}
                  </h2>
                </div>
                <AppLink
                  href="/forgot-password"
                  className="text-xs font-medium text-[#7c3aed] dark:text-[#c084fc] hover:underline"
                >
                  Forgot current password?
                </AppLink>
              </div>

              <form onSubmit={handleChangePassword} className="space-y-4">
                {requiresCurrentPassword ? (
                  <div>
                    <label htmlFor="sec-curr-pw" className="block text-xs font-medium text-slate-600 dark:text-[#8b849b] mb-1">
                      Current Password
                    </label>
                    <div className="relative">
                      <input
                        id="sec-curr-pw"
                        type={showCurrentPw ? 'text' : 'password'}
                        required
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        placeholder="Enter current password"
                        className="w-full h-10 pl-3 pr-10 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-sm text-slate-900 dark:text-[#f5f7ff]"
                      />
                      <button
                        type="button"
                        aria-label={showCurrentPw ? 'Hide current password' : 'Show current password'}
                        onClick={() => setShowCurrentPw((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                      >
                        {showCurrentPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="p-3 rounded-lg bg-sky-50 dark:bg-[#3977ff]/10 border border-sky-200 dark:border-[#3977ff]/30 text-xs text-sky-900 dark:text-sky-200">
                    Your account currently uses Google Sign-In. Set a local password below to also sign in with email or username and password.
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="sec-new-pw" className="block text-xs font-medium text-slate-600 dark:text-[#8b849b] mb-1">
                      New Password (8+ chars)
                    </label>
                    <div className="relative">
                      <input
                        id="sec-new-pw"
                        type={showNewPw ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Create strong password"
                        className="w-full h-10 pl-3 pr-10 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-sm text-slate-900 dark:text-[#f5f7ff]"
                      />
                      <button
                        type="button"
                        aria-label={showNewPw ? 'Hide new password' : 'Show new password'}
                        onClick={() => setShowNewPw((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                      >
                        {showNewPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label htmlFor="sec-conf-pw" className="block text-xs font-medium text-slate-600 dark:text-[#8b849b] mb-1">
                      Confirm New Password
                    </label>
                    <div className="relative">
                      <input
                        id="sec-conf-pw"
                        type={showConfirmPw ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Repeat new password"
                        className="w-full h-10 pl-3 pr-10 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-sm text-slate-900 dark:text-[#f5f7ff]"
                      />
                      <button
                        type="button"
                        aria-label={showConfirmPw ? 'Hide confirm password' : 'Show confirm password'}
                        onClick={() => setShowConfirmPw((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                      >
                        {showConfirmPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                {passwordFeedback && (
                  <div
                    role={passwordFeedback.type === 'error' ? 'alert' : 'status'}
                    className={`p-3 rounded-lg border text-xs flex items-center gap-2 ${
                      passwordFeedback.type === 'success'
                        ? 'bg-emerald-50 dark:bg-[#2ecc71]/15 border-emerald-200 dark:border-[#2ecc71]/35 text-emerald-900 dark:text-emerald-200'
                        : 'bg-rose-50 dark:bg-[#e74c3c]/15 border-rose-200 dark:border-[#e74c3c]/35 text-rose-900 dark:text-rose-200'
                    }`}
                  >
                    {passwordFeedback.type === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0" />
                    )}
                    <span>{passwordFeedback.text}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="submit"
                    disabled={updatingPassword}
                    className="px-5 h-10 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] hover:opacity-95 disabled:opacity-60 text-white text-xs font-semibold"
                  >
                    {updatingPassword
                      ? 'Updating Password...'
                      : requiresCurrentPassword
                      ? 'Update Password'
                      : 'Set Account Password'}
                  </button>
                  {firebaseUser && (
                    <button
                      type="button"
                      disabled={updatingPassword}
                      onClick={() => void handleSendPasswordSetupEmail()}
                      className="px-4 h-10 rounded-lg border border-slate-300 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#120e1f] text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      Send Google Password Setup Email
                    </button>
                  )}
                </div>
              </form>
            </MotionCard>
          </div>

          <div className="lg:col-span-5 space-y-6">
            <MotionCard delay={0.08} className="bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-6 space-y-4">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-[#f5f7ff]">
                Account Session &amp; Metadata
              </h3>
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-[#2a2342]">
                  <span className="text-slate-500 dark:text-[#8b849b] inline-flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5" />
                    Status
                  </span>
                  <span className="font-semibold text-[#16a36a] dark:text-[#2ecc71] capitalize">
                    {registeredUser?.status || 'active'}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-[#2a2342]">
                  <span className="text-slate-500 dark:text-[#8b849b]">Created</span>
                  <span className="font-mono text-slate-700 dark:text-slate-200">
                    {registeredUser?.createdAt ? new Date(registeredUser.createdAt).toLocaleDateString() : 'Active'}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2">
                  <span className="text-slate-500 dark:text-[#8b849b]">Last Login</span>
                  <span className="font-mono text-slate-700 dark:text-slate-200">
                    {registeredUser?.lastLoginAt ? new Date(registeredUser.lastLoginAt).toLocaleString() : 'Current session'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                disabled={signingOut}
                onClick={() => void handleProfileSignOut()}
                className="w-full h-10 rounded-lg border border-rose-200 dark:border-[#e74c3c]/40 text-rose-600 dark:text-[#f87171] text-xs font-semibold hover:bg-rose-50 dark:hover:bg-[#e74c3c]/15"
              >
                {signingOut ? 'Signing Out...' : 'Sign Out of Current Session'}
              </button>
            </MotionCard>
          </div>
        </div>
      )}
    </div>
  );
}
