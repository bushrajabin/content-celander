import {
  CalendarDays,
  CheckSquare,
  History,
  Layers,
  Link2,
  Plus,
  X,
} from 'lucide-react';
import type {
  PostItem,
  PublicSocialAccount,
  SchedulerSettings,
  ViewTab,
} from '../types';

interface SidebarProps {
  activeTab: ViewTab;
  onSelectTab: (tab: ViewTab) => void;
  accounts: PublicSocialAccount[];
  posts: PostItem[];
  selectedAccountId: string | 'all';
  onSelectAccount: (accountId: string | 'all') => void;
  onQuickAddAccount: () => void;
  pendingCount: number;
  approvedCount: number;
  settings: SchedulerSettings;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activeTab,
  onSelectTab,
  accounts,
  posts,
  selectedAccountId,
  onSelectAccount,
  onQuickAddAccount,
  pendingCount,
  approvedCount,
  settings,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navItems: Array<{
    id: ViewTab;
    label: string;
    icon: typeof CalendarDays;
    count?: number;
  }> = [
    { id: 'calendar', label: 'Content Calendar', icon: CalendarDays },
    { id: 'approvals', label: 'Approval Queue', icon: CheckSquare, count: pendingCount },
    { id: 'accounts', label: 'Connected Accounts', icon: Link2, count: accounts.length },
    { id: 'logs', label: 'Publish Logs', icon: History },
  ];

  const handleNav = (id: ViewTab) => {
    onSelectTab(id);
    onCloseMobile();
  };

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-slate-800/80 bg-[#0B101B] transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-800/80 px-5">
          <button
            type="button"
            onClick={() => handleNav('calendar')}
            className="text-left text-lg font-semibold tracking-tight text-slate-50 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded"
          >
            SocialFlow
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="space-y-1 px-3 py-4" aria-label="Primary navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-indigo-600/15 text-indigo-300 border border-indigo-500/30'
                    : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100 border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      item.id === 'approvals' ? 'text-amber-400' : 'text-slate-400'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Multi-Account Workspace Switcher */}
        <div className="flex-1 overflow-y-auto border-t border-slate-800/80 px-3 py-4 space-y-2">
          <div className="flex items-center justify-between px-2">
            <span className="text-xs font-medium text-slate-400">
              Account Calendars
            </span>
            <button
              type="button"
              onClick={() => {
                onQuickAddAccount();
                onCloseMobile();
              }}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-indigo-400 hover:bg-slate-800 hover:text-indigo-300"
              title="Add another Instagram/Facebook account workspace"
            >
              <Plus className="h-3 w-3" />
              <span>Add</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              onSelectAccount('all');
              onCloseMobile();
            }}
            className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs transition-colors ${
              selectedAccountId === 'all'
                ? 'bg-slate-800 text-slate-50 font-medium'
                : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'
            }`}
          >
            <span className="flex items-center gap-2 truncate">
              <Layers className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">All Accounts ({accounts.length})</span>
            </span>
            <span className="font-mono text-[11px] tabular-nums text-slate-400">
              {posts.length}
            </span>
          </button>

          <div className="space-y-1">
            {accounts.map((account) => {
              const count = posts.filter((p) => p.accountId === account.id).length;
              const isSelected = selectedAccountId === account.id;
              return (
                <button
                  key={account.id}
                  type="button"
                  onClick={() => {
                    onSelectAccount(account.id);
                    onCloseMobile();
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                    isSelected
                      ? 'bg-indigo-600/15 text-indigo-200 border border-indigo-500/30 font-medium'
                      : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate">{account.name}</div>
                    <div className="text-[10px] text-slate-500 truncate">
                      {account.connected && account.publishMode === 'meta_live'
                        ? account.igUsername
                          ? `Meta Live · @${account.igUsername}`
                          : `Meta Live · ${account.pageName || 'Page'}`
                        : 'Sandbox Mode'}
                    </div>
                  </div>
                  <span className="font-mono text-[11px] tabular-nums text-slate-400 shrink-0">
                    {count}/30
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="border-t border-slate-800/80 p-4 text-xs">
          <div className="flex items-center justify-between text-slate-400">
            <span>Auto-Post Engine</span>
            <span
              className={`font-mono tabular-nums ${
                settings.autoPostEnabled ? 'text-emerald-400' : 'text-slate-500'
              }`}
            >
              {settings.autoPostEnabled ? `ON (${approvedCount} queued)` : 'PAUSED'}
            </span>
          </div>
        </div>
      </aside>
    </>
  );
}
