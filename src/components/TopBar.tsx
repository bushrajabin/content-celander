import { FileSpreadsheet, Menu, Plus } from 'lucide-react';
import type { ViewTab } from '../types';

interface TopBarProps {
  activeTab: ViewTab;
  onOpenMobileNav: () => void;
  onOpenExcelModal: () => void;
  onOpenUploadModal: () => void;
}

const TAB_TITLES: Record<ViewTab, string> = {
  calendar: 'Content Calendar',
  approvals: 'Approval Queue',
  accounts: 'Connected Accounts',
  logs: 'Publish Logs',
};

export function TopBar({
  activeTab,
  onOpenMobileNav,
  onOpenExcelModal,
  onOpenUploadModal,
}: TopBarProps) {
  return (
    <header className="flex h-16 shrink-0 items-center justify-between gap-6 border-b border-slate-800/80 bg-[#0B101B]/90 px-4 sm:px-6">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-slate-100 lg:hidden"
          aria-label="Open navigation"
        >
          <Menu className="h-5 w-5" />
        </button>

        <nav className="flex items-center gap-2 text-sm truncate" aria-label="Breadcrumb">
          <span className="text-slate-400 whitespace-nowrap">Workspace</span>
          <span className="text-slate-600" aria-hidden="true">
            /
          </span>
          <span className="font-medium text-slate-100 whitespace-nowrap truncate">
            {TAB_TITLES[activeTab]}
          </span>
        </nav>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={onOpenExcelModal}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/70 px-3.5 py-2 text-xs font-medium text-slate-100 transition-colors hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 whitespace-nowrap shrink-0"
        >
          <FileSpreadsheet className="h-4 w-4 text-emerald-400" />
          <span>Import Excel</span>
        </button>

        <button
          type="button"
          onClick={onOpenUploadModal}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>Upload Post</span>
        </button>
      </div>
    </header>
  );
}
