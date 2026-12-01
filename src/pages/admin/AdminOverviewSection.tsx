import React from 'react';
import {
  Activity,
  ArrowUpRight,
  Clock,
  FileUp,
  HelpCircle,
  IndianRupee,
  Landmark,
  Link2,
  MousePointerClick,
  Plug,
  QrCode,
  ShieldCheck,
  Sparkles,
  Users,
  Wallet,
} from 'lucide-react';
import { formatINR } from '../../lib/core/economics';
import { formatBytes } from '../../lib/core/fileValidator';
import { StaggerGrid, StaggerItem } from '../../components/PageMotion';
import type { AdminOverviewMetrics, RegisteredUserView, WithdrawalRecord } from '../../types/linkearn';

export interface AdminAuditPreview {
  logId: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt: string;
}

export interface AdminLoginAttemptPreview {
  attemptId: string;
  email: string;
  success: boolean;
  reason: string;
  createdAt: string;
}

export function AdminOverviewSection({
  metrics,
  recentWithdrawals,
  recentUsers,
  recentAuditLogs,
  recentLoginAttempts,
  schemaVersion,
  onNavigateSection,
}: {
  metrics: AdminOverviewMetrics | null;
  recentWithdrawals: WithdrawalRecord[];
  recentUsers: RegisteredUserView[];
  recentAuditLogs: AdminAuditPreview[];
  recentLoginAttempts: AdminLoginAttemptPreview[];
  schemaVersion: number;
  onNavigateSection: (sectionId: string) => void;
}) {
  const kpiCards = [
    {
      label: 'Total Users',
      value: String(metrics?.totalUsersCount ?? 0),
      sub: `${metrics?.activeUsersCount ?? 0} Active · ${metrics?.suspendedUsersCount ?? 0} Suspended · ${metrics?.blockedUsersCount ?? 0} Blocked`,
      icon: Users,
      accent: 'from-[#8a2be2]/15 to-[#3977ff]/15 text-[#8a2be2] dark:text-[#b185ff]',
      section: 'users',
    },
    {
      label: 'Total Short Links',
      value: String(metrics?.totalLinksCount ?? 0),
      sub: `${metrics?.activeLinksCount ?? 0} Active · ${metrics?.totalClicksCount ?? 0} Total Clicks (${metrics?.todayClicksCount ?? 0} Today)`,
      icon: Link2,
      accent: 'from-[#3977ff]/15 to-[#06b6d4]/15 text-[#3977ff]',
      section: 'urls',
    },
    {
      label: 'Hosted Files & Downloads',
      value: `${metrics?.totalFilesCount ?? 0} Files`,
      sub: `${formatBytes(metrics?.totalStorageBytes ?? 0)} · ${metrics?.validDownloadsCount ?? 0} Valid Downloads`,
      icon: FileUp,
      accent: 'from-[#06b6d4]/15 to-[#16A36A]/15 text-[#06b6d4]',
      section: 'uploads',
    },
    {
      label: 'Pending Withdrawals',
      value: `${metrics?.pendingWithdrawalsCount ?? 0} (${formatINR(metrics?.pendingWithdrawalsAmountPaise ?? 0)})`,
      sub: `Paid Total: ${formatINR(metrics?.totalPaidWithdrawalsPaise ?? 0)} (${metrics?.totalPaidWithdrawalsCount ?? 0})`,
      icon: Wallet,
      accent: 'from-[#E7A23B]/15 to-[#f97316]/15 text-[#E7A23B]',
      section: 'withdrawals',
    },
    {
      label: 'Platform Revenue & Earnings',
      value: formatINR(metrics?.totalEarningsDistributedPaise ?? 0),
      sub: `Today: ${formatINR(metrics?.todayRevenuePaise ?? 0)} · Month: ${formatINR(metrics?.monthlyRevenuePaise ?? 0)}`,
      icon: IndianRupee,
      accent: 'from-[#16A36A]/15 to-[#10b981]/15 text-[#16A36A]',
      section: 'revenue',
    },
    {
      label: 'Linked Payout Methods',
      value: `${metrics?.upiAccountsCount ?? 0} UPI · ${metrics?.bankAccountsCount ?? 0} Bank`,
      sub: 'AES-256-GCM Encrypted Bank Vault',
      icon: Landmark,
      accent: 'from-[#6366f1]/15 to-[#8a2be2]/15 text-[#6366f1]',
      section: 'bank_accounts',
    },
    {
      label: 'Tickets & Contact Inbox',
      value: `${metrics?.openTicketsCount ?? 0} Tickets · ${metrics?.unreadContactMessagesCount ?? 0} Unread`,
      sub: 'Helpdesk Queue & /contact Messages',
      icon: HelpCircle,
      accent: 'from-[#ec4899]/15 to-[#8a2be2]/15 text-[#ec4899]',
      section:
        (metrics?.unreadContactMessagesCount ?? 0) > 0 && (metrics?.openTicketsCount ?? 0) === 0
          ? 'contact_messages'
          : 'support',
    },
    {
      label: 'Integrations & Schema',
      value: `${metrics?.healthyIntegrationsCount ?? 0} / ${metrics?.integrationsCount ?? 0} Healthy`,
      sub: `${metrics?.webhookEventsCount ?? 0} Webhook Events · Vault v${schemaVersion}`,
      icon: Plug,
      accent: 'from-[#3977ff]/15 to-[#16A36A]/15 text-[#3977ff]',
      section: 'integrations',
    },
  ];

  return (
    <div className="space-y-6">
      <StaggerGrid stagger={0.04} className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <StaggerItem key={card.label}>
              <button
                type="button"
                onClick={() => onNavigateSection(card.section)}
                className="le-wipe-card le-structured-box w-full h-full text-left bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-4 group"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className={`w-9 h-9 rounded-lg bg-gradient-to-br ${card.accent} flex items-center justify-center shrink-0`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#3977ff] transition-colors" />
                </div>
                <p className="mt-3 text-xs text-slate-500 dark:text-[#8b849b] font-medium">{card.label}</p>
                <p className="mt-0.5 font-display text-lg font-bold tabular-nums text-slate-900 dark:text-white truncate">
                  {card.value}
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-[#8b849b] truncate">{card.sub}</p>
              </button>
            </StaggerItem>
          );
        })}
      </StaggerGrid>

      {/* Quick Action Bar */}
      <div className="le-structured-box le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
          <ShieldCheck className="w-4 h-4 text-[#16A36A]" />
          <span className="font-semibold">System Status: Operational</span>
          <span className="text-slate-400 hidden sm:inline">· AES-256-GCM Encryption &amp; RBAC Enforced</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onNavigateSection('withdrawals')}
            className="le-wipe-btn-primary px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#8a2be2] to-[#3977ff] text-white font-semibold"
          >
            Review Pending Payouts ({metrics?.pendingWithdrawalsCount ?? 0})
          </button>
          {(metrics?.unreadContactMessagesCount ?? 0) > 0 && (
            <button
              type="button"
              onClick={() => onNavigateSection('contact_messages')}
              className="le-wipe-btn px-3 py-1.5 rounded-lg border border-[#8a2be2]/45 bg-[#8a2be2]/10 text-[#7c3aed] dark:text-[#d8b4fe] font-semibold"
            >
              Contact Inbox ({metrics?.unreadContactMessagesCount} Unread)
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigateSection('upi_accounts')}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#120e1f] font-medium inline-flex items-center gap-1.5"
          >
            <QrCode className="w-3.5 h-3.5 text-[#3977ff]" /> Verify UPI IDs
          </button>
          <button
            type="button"
            onClick={() => onNavigateSection('wallets')}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#120e1f] font-medium inline-flex items-center gap-1.5"
          >
            <MousePointerClick className="w-3.5 h-3.5 text-[#8a2be2]" /> Manage Wallets
          </button>
          <button
            type="button"
            onClick={() => onNavigateSection('adsense')}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-[#2a2342] hover:bg-slate-100 dark:hover:bg-[#120e1f] font-medium inline-flex items-center gap-1.5"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#16A36A]" /> Google AdSense
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Withdrawals */}
        <div className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#E7A23B]" /> Recent Withdrawal Queue
            </h2>
            <button
              type="button"
              onClick={() => onNavigateSection('withdrawals')}
              className="text-xs text-[#3977FF] font-semibold hover:underline"
            >
              View All
            </button>
          </div>
          {recentWithdrawals.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">No withdrawal requests submitted yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-[#2a2342]">
              {recentWithdrawals.slice(0, 6).map((w) => (
                <div key={w.withdrawalId} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold truncate">
                      {w.userName} <span className="font-mono text-slate-500">({w.destinationLabel})</span>
                    </p>
                    <p className="text-[11px] text-slate-500 font-mono truncate">
                      {w.withdrawalId} · {w.createdAt.slice(0, 10)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono font-bold text-slate-900 dark:text-white">{formatINR(w.amountPaise)}</p>
                    <span
                      className={`inline-block text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded ${
                        w.status === 'paid'
                          ? 'bg-[#16A36A]/15 text-[#16A36A]'
                          : w.status === 'rejected'
                          ? 'bg-[#E05252]/15 text-[#E05252]'
                          : 'bg-[#E7A23B]/15 text-[#E7A23B]'
                      }`}
                    >
                      {w.status.replace('_', ' ')}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Users */}
        <div className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold flex items-center gap-2">
              <Users className="w-4 h-4 text-[#8a2be2]" /> Recently Registered Users
            </h2>
            <button
              type="button"
              onClick={() => onNavigateSection('users')}
              className="text-xs text-[#3977FF] font-semibold hover:underline"
            >
              Manage Users
            </button>
          </div>
          {recentUsers.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">No registered users yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-[#2a2342]">
              {recentUsers.slice(0, 6).map((u) => (
                <div key={u.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold truncate">
                      {u.fullName} <span className="font-mono text-[#3977FF]">@{u.username}</span>
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {u.email} · {u.mobileNumber || 'No phone'}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono font-semibold">{formatINR(u.wallet?.availableBalancePaise ?? 0)}</p>
                    <span
                      className={`inline-block text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded ${
                        u.status === 'active'
                          ? 'bg-[#16A36A]/15 text-[#16A36A]'
                          : 'bg-[#E05252]/15 text-[#E05252]'
                      }`}
                    >
                      {u.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Server Audit Events */}
        <div className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#3977ff]" /> Recent Admin Audit Trail
            </h2>
            <button
              type="button"
              onClick={() => onNavigateSection('audit')}
              className="text-xs text-[#3977FF] font-semibold hover:underline"
            >
              Full Logs
            </button>
          </div>
          {recentAuditLogs.length === 0 ? (
            <p className="text-xs text-slate-500">No server audit logs yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-[#2a2342]">
              {recentAuditLogs.slice(0, 6).map((log) => (
                <div key={log.logId} className="text-xs py-2">
                  <p className="font-semibold text-slate-800 dark:text-slate-100">
                    {log.action} · <span className="font-mono text-slate-500">{log.actorEmail}</span>
                  </p>
                  <p className="text-slate-500 truncate">{log.summary}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Admin Login Attempts */}
        <div className="le-glow-card bg-white dark:bg-[#1a1528] border border-slate-200 dark:border-[#2a2342] rounded-xl p-5 space-y-3">
          <h2 className="font-display text-sm font-bold">Admin Portal Login Attempts</h2>
          {recentLoginAttempts.length === 0 ? (
            <p className="text-xs text-slate-500">No login attempts recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-[#2a2342]">
              {recentLoginAttempts.slice(0, 6).map((att) => (
                <div key={att.attemptId} className="text-xs py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono truncate">{att.email}</p>
                    <p className="text-slate-500 truncate">{att.reason}</p>
                  </div>
                  <span className={att.success ? 'text-[#16A36A] font-semibold' : 'text-[#E05252] font-semibold'}>
                    {att.success ? 'OK' : 'Denied'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
