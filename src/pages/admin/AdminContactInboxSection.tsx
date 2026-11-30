import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Inbox,
  Mail,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../../lib/sessionMemory';
import { useToast } from '../../components/ToastProvider';
import type { ContactMessageRecord } from '../../types/linkearn';

export function AdminContactInboxSection({
  messages,
  canWrite,
  emailConfigured,
  onReload,
}: {
  messages: ContactMessageRecord[];
  canWrite: boolean;
  emailConfigured: boolean;
  onReload: () => Promise<void>;
}) {
  const { pushToast } = useToast();
  const [statusFilter, setStatusFilter] = useState<'all' | 'unread' | 'read' | 'resolved'>('all');
  const [search, setSearch] = useState('');
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const counts = useMemo(() => {
    let unread = 0;
    let read = 0;
    let resolved = 0;
    for (const m of messages) {
      if (m.status === 'unread') unread += 1;
      else if (m.status === 'read') read += 1;
      else if (m.status === 'resolved') resolved += 1;
    }
    return { all: messages.length, unread, read, resolved };
  }, [messages]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return messages.filter((m) => {
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.subject.toLowerCase().includes(q) ||
        m.message.toLowerCase().includes(q)
      );
    });
  }, [messages, statusFilter, search]);

  const patchMessage = async (
    messageId: string,
    payload: { status?: 'unread' | 'read' | 'resolved'; adminNote?: string; sendReplyEmail?: boolean }
  ) => {
    setBusyId(messageId);
    try {
      const res = await apiFetch(`/api/admin/contact-messages/${encodeURIComponent(messageId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        pushToast(data.error || 'Failed to update contact message.', 'error');
        return;
      }
      if (payload.sendReplyEmail) {
        if (data.emailDispatched) {
          pushToast('Reply email sent and message marked resolved.', 'success');
        } else {
          pushToast(data.emailError || 'Note saved, but email could not be sent.', 'info');
        }
      } else {
        pushToast('Contact message updated.', 'success');
      }
      await onReload();
    } catch {
      pushToast('Network error updating message.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (messageId: string) => {
    setBusyId(messageId);
    try {
      const res = await apiFetch(`/api/admin/contact-messages/${encodeURIComponent(messageId)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        pushToast(data.error || 'Failed to delete contact message.', 'error');
        return;
      }
      setConfirmDeleteId(null);
      pushToast('Contact message deleted.', 'success');
      await onReload();
    } catch {
      pushToast('Network error deleting message.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5 text-xs">
      <div className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold flex items-center gap-2">
              <Inbox className="w-4 h-4 text-[#8a2be2]" />
              <span>Public Contact Form Inbox ({messages.length})</span>
            </h2>
            <p className="text-slate-500 dark:text-[#8b849b] mt-0.5">
              Messages submitted via /contact are stored here. Reply directly when an Email integration is enabled.
            </p>
          </div>
          <span
            className={`px-2.5 py-1 rounded-lg font-medium border ${
              emailConfigured
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300'
            }`}
          >
            {emailConfigured ? 'Email Dispatch Ready' : 'Email Integration Inactive (Notes Only)'}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'unread', 'read', 'resolved'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`px-3 py-1.5 rounded-lg font-medium capitalize border transition-colors ${
                  statusFilter === tab
                    ? 'bg-[#8a2be2] border-[#8a2be2] text-white'
                    : 'bg-slate-50 dark:bg-[#120e1f] border-slate-200 dark:border-[#2a2342] text-slate-600 dark:text-slate-300 hover:border-[#8a2be2]/40'
                }`}
              >
                {tab} ({counts[tab]})
              </button>
            ))}
          </div>

          <div className="relative sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, subject..."
              aria-label="Search contact messages"
              className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
            />
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-10 text-center space-y-2">
          <Inbox className="w-8 h-8 mx-auto text-slate-400" />
          <p className="font-semibold text-slate-800 dark:text-slate-200">No contact messages match this view</p>
          <p className="text-slate-500 dark:text-[#8b849b]">
            Public inquiries sent through the /contact page will appear here automatically.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((msg) => {
            const noteValue =
              draftNotes[msg.messageId] !== undefined ? draftNotes[msg.messageId] : msg.adminNote || '';
            const isBusy = busyId === msg.messageId;
            return (
              <div
                key={msg.messageId}
                className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-md font-semibold uppercase text-[10px] ${
                          msg.status === 'unread'
                            ? 'bg-[#8a2be2]/15 text-[#7c3aed] dark:text-[#d8b4fe]'
                            : msg.status === 'resolved'
                              ? 'bg-[#16A36A]/15 text-[#16A36A]'
                              : 'bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {msg.status}
                      </span>
                      <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                        {msg.subject}
                      </h3>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300">
                      From <span className="font-semibold">{msg.name}</span> ·{' '}
                      <a
                        href={`mailto:${msg.email}`}
                        className="font-mono text-[#3977FF] hover:underline"
                      >
                        {msg.email}
                      </a>{' '}
                      · <span className="font-mono text-slate-400">{new Date(msg.createdAt).toLocaleString()}</span>
                    </p>
                  </div>

                  <span className="font-mono text-[10px] text-slate-400 shrink-0">{msg.messageId}</span>
                </div>

                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#120e1f] border border-slate-200 dark:border-[#2a2342] text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                  {msg.message}
                </div>

                {canWrite && (
                  <div className="space-y-2.5 pt-1">
                    <label
                      htmlFor={`note-${msg.messageId}`}
                      className="block font-medium text-slate-600 dark:text-slate-300"
                    >
                      Admin Reply / Internal Note
                    </label>
                    <textarea
                      id={`note-${msg.messageId}`}
                      rows={2}
                      value={noteValue}
                      onChange={(e) =>
                        setDraftNotes((prev) => ({ ...prev, [msg.messageId]: e.target.value }))
                      }
                      placeholder="Write an internal resolution note or email reply body..."
                      className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-[#2a2342] bg-slate-50 dark:bg-[#120e1f]"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap gap-2">
                        {msg.status !== 'read' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void patchMessage(msg.messageId, { status: 'read' })}
                            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#120e1f] font-medium disabled:opacity-50"
                          >
                            Mark Read
                          </button>
                        )}
                        {msg.status !== 'resolved' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void patchMessage(msg.messageId, {
                                status: 'resolved',
                                adminNote: noteValue,
                              })
                            }
                            className="px-3 py-1.5 rounded-lg bg-[#16A36A] text-white font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Mark Resolved</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void patchMessage(msg.messageId, { adminNote: noteValue })
                          }
                          className="px-3 py-1.5 rounded-lg bg-[#3977FF] text-white font-semibold disabled:opacity-50"
                        >
                          Save Note
                        </button>
                        <button
                          type="button"
                          disabled={isBusy || !noteValue.trim()}
                          onClick={() =>
                            void patchMessage(msg.messageId, {
                              adminNote: noteValue,
                              sendReplyEmail: true,
                            })
                          }
                          title={
                            emailConfigured
                              ? 'Send this message via your active Email integration'
                              : 'Configure an Email integration first to deliver outbound replies'
                          }
                          className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Save &amp; Email Reply</span>
                        </button>
                      </div>

                      {confirmDeleteId === msg.messageId ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDelete(msg.messageId)}
                            className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-semibold disabled:opacity-50"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-[#2a2342]"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(msg.messageId)}
                          className="px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {!canWrite && msg.adminNote && (
                  <div className="p-3 rounded-lg bg-indigo-50/70 dark:bg-indigo-950/20 border border-indigo-200 dark:border-indigo-900/40 text-slate-700 dark:text-slate-300">
                    <span className="font-semibold inline-flex items-center gap-1 mr-1.5">
                      <Mail className="w-3 h-3" /> Admin Note:
                    </span>
                    {msg.adminNote}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
