import React, { useState } from 'react';
import {
  HelpCircle,
  Link2,
  MessageSquare,
  Search,
  Send,
  Trash2,
  Users,
} from 'lucide-react';
import { formatINR } from '../../lib/core/economics';
import { useToast } from '../../components/ToastProvider';
import { apiFetch } from '../../lib/sessionMemory';
import type {
  RegisteredUserView,
  SupportMessageRecord,
  SupportTicketSummary,
} from '../../types/linkearn';

export interface AdminShortLinkRow {
  shortCode: string;
  ownerId: string;
  ownerEmail?: string;
  ownerName?: string;
  destinationUrl: string;
  title?: string;
  status: 'active' | 'paused' | 'disabled';
  source: string;
  hasPassword?: boolean;
  totalClicks: number;
  eligibleClicks: number;
  invalidClicks: number;
  earningsPaise: number;
  createdAt: string;
}

export function AdminLinksFilesSupportSection({
  mode,
  links,
  users,
  tickets,
  canWriteLinks,
  canWriteSupport,
  onReload,
}: {
  mode: 'urls' | 'referrals' | 'support';
  links: AdminShortLinkRow[];
  users: RegisteredUserView[];
  tickets: SupportTicketSummary[];
  canWriteLinks: boolean;
  canWriteSupport: boolean;
  onReload: () => Promise<void>;
}) {
  const { pushToast } = useToast();
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Support ticket detail state
  const [activeTicket, setActiveTicket] = useState<SupportTicketSummary | null>(null);
  const [messages, setMessages] = useState<SupportMessageRecord[]>([]);
  const [replyBody, setReplyBody] = useState('');
  const [replySending, setReplySending] = useState(false);

  const toggleLinkStatus = async (link: AdminShortLinkRow, nextStatus: 'active' | 'paused' | 'disabled') => {
    if (!canWriteLinks) return;
    setBusyId(link.shortCode);
    try {
      const res = await apiFetch(`/api/admin/links/${encodeURIComponent(link.shortCode)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) {
        pushToast(data.error || 'Failed to update link.', 'error');
        return;
      }
      pushToast(`/r/${link.shortCode} status -> ${nextStatus}.`, 'success');
      await onReload();
    } catch {
      pushToast('Network error updating link.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const deleteLink = async (shortCode: string) => {
    if (!canWriteLinks) return;
    setBusyId(shortCode);
    try {
      const res = await apiFetch(`/api/admin/links/${encodeURIComponent(shortCode)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!res.ok) {
        pushToast('Failed to delete link.', 'error');
        return;
      }
      pushToast(`Deleted short link /r/${shortCode}.`, 'info');
      await onReload();
    } catch {
      pushToast('Network error deleting link.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const openTicketThread = async (ticket: SupportTicketSummary) => {
    setActiveTicket(ticket);
    try {
      const res = await apiFetch(`/api/admin/tickets/${encodeURIComponent(ticket.ticketId)}/messages`, {
        credentials: 'include',
      });
      if (res.ok) {
        const data = await res.json();
        setMessages(data.messages || []);
      }
    } catch {
      pushToast('Unable to load ticket messages.', 'error');
    }
  };

  const sendTicketReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket || !canWriteSupport || replyBody.trim().length < 2) return;
    setReplySending(true);
    try {
      const res = await apiFetch(`/api/admin/tickets/${encodeURIComponent(activeTicket.ticketId)}/reply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ body: replyBody.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        pushToast(data.error || 'Failed to send reply.', 'error');
        return;
      }
      setReplyBody('');
      await openTicketThread(activeTicket);
      await onReload();
      pushToast('Admin reply sent.', 'success');
    } catch {
      pushToast('Network error sending reply.', 'error');
    } finally {
      setReplySending(false);
    }
  };

  const updateTicketStatus = async (ticketId: string, status: SupportTicketSummary['status']) => {
    if (!canWriteSupport) return;
    try {
      const res = await apiFetch(`/api/admin/tickets/${encodeURIComponent(ticketId)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        const data = await res.json();
        if (activeTicket?.ticketId === ticketId) {
          setActiveTicket(data.ticket);
        }
        await onReload();
        pushToast(`Ticket status -> ${status.replace('_', ' ')}.`, 'success');
      }
    } catch {
      pushToast('Network error updating ticket.', 'error');
    }
  };

  const q = search.trim().toLowerCase();

  if (mode === 'urls') {
    const filtered = links.filter(
      (l) =>
        !q ||
        l.shortCode.toLowerCase().includes(q) ||
        l.destinationUrl.toLowerCase().includes(q) ||
        (l.ownerEmail || '').toLowerCase().includes(q)
    );

    return (
      <div className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold flex items-center gap-2">
              <Link2 className="w-4 h-4 text-[#3977ff]" /> Platform Short Links ({links.length})
            </h2>
            <p className="text-xs text-slate-500">Moderate short links, monitor valid/blocked clicks, pause or delete abusive URLs.</p>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search code, URL, owner..."
              className="h-9 pl-8 pr-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] text-xs w-64"
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <p className="text-xs text-slate-500 py-8 text-center">No short links created yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#2a2342] text-slate-500">
                  <th className="py-2 pr-3">Short Code</th>
                  <th className="py-2 pr-3">Owner</th>
                  <th className="py-2 pr-3">Destination</th>
                  <th className="py-2 pr-3">Clicks / Earnings</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Moderation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#2a2342]">
                {filtered.map((l) => (
                  <tr key={l.shortCode}>
                    <td className="py-2.5 pr-3 font-mono font-semibold text-[#3977ff]">
                      /r/{l.shortCode}
                    </td>
                    <td className="py-2.5 pr-3 text-[11px]">{l.ownerEmail || l.ownerName}</td>
                    <td className="py-2.5 pr-3 max-w-[260px] truncate">{l.destinationUrl}</td>
                    <td className="py-2.5 pr-3 font-mono">
                      {l.totalClicks} ({l.eligibleClicks} ok) · {formatINR(l.earningsPaise)}
                    </td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold capitalize ${
                          l.status === 'active'
                            ? 'bg-[#16A36A]/15 text-[#16A36A]'
                            : l.status === 'paused'
                            ? 'bg-[#E7A23B]/15 text-[#E7A23B]'
                            : 'bg-[#E05252]/15 text-[#E05252]'
                        }`}
                      >
                        {l.status}
                      </span>
                    </td>
                    <td className="py-2.5 text-right">
                      {canWriteLinks && (
                        <div className="inline-flex gap-1.5">
                          <button
                            type="button"
                            disabled={busyId === l.shortCode}
                            onClick={() =>
                              void toggleLinkStatus(l, l.status === 'active' ? 'disabled' : 'active')
                            }
                            className="px-2.5 py-1 rounded border border-slate-300 dark:border-[#2a2342]"
                          >
                            {l.status === 'active' ? 'Disable' : 'Activate'}
                          </button>
                          <button
                            type="button"
                            disabled={busyId === l.shortCode}
                            onClick={() => void deleteLink(l.shortCode)}
                            className="p-1.5 rounded bg-[#E05252]/15 text-[#E05252]"
                            title="Delete Short Link"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  if (mode === 'referrals') {
    const referredUsers = users.filter((u) => Boolean(u.referredByUid));
    const userMap = new Map(users.map((u) => [u.id, u]));

    return (
      <div className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold flex items-center gap-2">
              <Users className="w-4 h-4 text-[#8a2be2]" /> Referral Network Attributions ({referredUsers.length})
            </h2>
            <p className="text-xs text-slate-500">
              Live server-verified referral signups &amp; lifetime commission tracking.
            </p>
          </div>
        </div>

        {referredUsers.length === 0 ? (
          <p className="text-xs text-slate-500 py-8 text-center">No referral signups recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#2a2342] text-slate-500">
                  <th className="py-2 pr-3">Referred Publisher</th>
                  <th className="py-2 pr-3">Invited By (Referrer)</th>
                  <th className="py-2 pr-3">Joined</th>
                  <th className="py-2 text-right">Referrer Commission Pool</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#2a2342]">
                {referredUsers.map((u) => {
                  const referrer = u.referredByUid ? userMap.get(u.referredByUid) : undefined;
                  return (
                    <tr key={u.id}>
                      <td className="py-2.5 pr-3">
                        <p className="font-semibold">{u.fullName} (@{u.username})</p>
                        <p className="text-[11px] text-slate-500">{u.email}</p>
                      </td>
                      <td className="py-2.5 pr-3">
                        {referrer ? (
                          <>
                            <p className="font-semibold">{referrer.fullName} (@{referrer.username})</p>
                            <p className="text-[11px] text-slate-500 font-mono">Code: {referrer.referralCode}</p>
                          </>
                        ) : (
                          <span className="font-mono text-slate-500">{u.referredByUid}</span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 font-mono">{u.createdAt.slice(0, 10)}</td>
                      <td className="py-2.5 text-right font-mono font-bold text-[#16A36A]">
                        {formatINR(referrer?.wallet?.referralEarningsPaise ?? 0)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  // Support Tickets
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
      <div className="lg:col-span-5 le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-3">
        <h2 className="font-display text-base font-bold flex items-center gap-2">
          <HelpCircle className="w-4 h-4 text-[#3977ff]" /> Support Queue ({tickets.length})
        </h2>
        {tickets.length === 0 ? (
          <p className="text-slate-500 py-8 text-center">No support tickets submitted yet.</p>
        ) : (
          <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
            {tickets.map((t) => (
              <button
                key={t.ticketId}
                type="button"
                onClick={() => void openTicketThread(t)}
                className={`w-full text-left p-3 rounded-xl border transition-colors ${
                  activeTicket?.ticketId === t.ticketId
                    ? 'border-[#8a2be2] bg-[#8a2be2]/5'
                    : 'border-slate-200 dark:border-[#2a2342] hover:bg-slate-50 dark:hover:bg-[#120e1f]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold truncate">{t.subject}</span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase shrink-0 ${
                      t.status === 'resolved' || t.status === 'closed'
                        ? 'bg-[#16A36A]/15 text-[#16A36A]'
                        : 'bg-[#E7A23B]/15 text-[#E7A23B]'
                    }`}
                  >
                    {t.status.replace('_', ' ')}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                  {t.userName} ({t.userEmail}) · {t.priority}
                </p>
                {t.lastMessagePreview && (
                  <p className="text-[11px] text-slate-400 mt-1 truncate">{t.lastMessagePreview}</p>
                )}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="lg:col-span-7 le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 flex flex-col min-h-[420px]">
        {!activeTicket ? (
          <div className="flex-1 flex flex-col items-center justify-center text-slate-500 gap-2">
            <MessageSquare className="w-8 h-8 opacity-40" />
            <p>Select a support ticket from the left queue to inspect and reply.</p>
          </div>
        ) : (
          <div className="flex-1 flex flex-col justify-between space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 dark:border-[#2a2342] pb-3">
              <div>
                <h3 className="font-display text-sm font-bold">{activeTicket.subject}</h3>
                <p className="text-[11px] text-slate-500">
                  {activeTicket.userName} ({activeTicket.userEmail}) · Category: {activeTicket.category}
                </p>
              </div>
              {canWriteSupport && (
                <select
                  value={activeTicket.status}
                  onChange={(e) =>
                    void updateTicketStatus(
                      activeTicket.ticketId,
                      e.target.value as SupportTicketSummary['status']
                    )
                  }
                  aria-label="Update ticket status"
                  className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f] font-semibold"
                >
                  <option value="open">Open</option>
                  <option value="in_progress">In Progress</option>
                  <option value="resolved">Resolved</option>
                  <option value="closed">Closed</option>
                </select>
              )}
            </div>

            <div className="flex-1 space-y-2.5 max-h-[320px] overflow-y-auto pr-1">
              {messages.map((m) => (
                <div
                  key={m.messageId}
                  className={`p-3 rounded-xl max-w-[85%] ${
                    m.senderRole === 'admin'
                      ? 'ml-auto bg-gradient-to-r from-[#8a2be2]/15 to-[#3977ff]/15 border border-[#8a2be2]/30'
                      : 'bg-slate-100 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-4 text-[10px] text-slate-500 mb-1">
                    <span className="font-bold">
                      {m.senderName} ({m.senderRole === 'admin' ? 'Staff' : 'User'})
                    </span>
                    <span className="font-mono">{m.createdAt.slice(0, 16).replace('T', ' ')}</span>
                  </div>
                  <p className="whitespace-pre-wrap text-slate-800 dark:text-slate-100">{m.body}</p>
                </div>
              ))}
            </div>

            {canWriteSupport && (
              <form onSubmit={sendTicketReply} className="flex gap-2 pt-2 border-t border-slate-200 dark:border-[#2a2342]">
                <input
                  type="text"
                  required
                  minLength={2}
                  value={replyBody}
                  onChange={(e) => setReplyBody(e.target.value)}
                  placeholder="Write an official response..."
                  className="flex-1 h-9 px-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                />
                <button
                  type="submit"
                  disabled={replySending}
                  className="px-4 h-9 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white font-semibold inline-flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" /> Reply
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
