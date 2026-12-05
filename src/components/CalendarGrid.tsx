import { FileSpreadsheet, Image as ImageIcon, Plus, Search } from 'lucide-react';
import { useState } from 'react';
import type { PostItem, PostStatus, PublicSocialAccount } from '../types';

interface CalendarGridProps {
  posts: PostItem[];
  accounts: PublicSocialAccount[];
  selectedAccountId: string | 'all';
  selectedPostId: string | null;
  onSelectPost: (post: PostItem) => void;
  onOpenExcelModal: () => void;
  onOpenUploadModal: () => void;
}

type StatusFilter = 'all' | PostStatus;

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const STATUS_META: Record<
  PostStatus,
  { label: string; cardBorder: string; textColor: string; bgTint: string }
> = {
  posted: {
    label: 'Posted',
    cardBorder: 'border-emerald-500/35',
    textColor: 'text-emerald-400',
    bgTint: 'bg-emerald-950/20',
  },
  approved: {
    label: 'Approved',
    cardBorder: 'border-sky-500/35',
    textColor: 'text-sky-400',
    bgTint: 'bg-sky-950/20',
  },
  pending_approval: {
    label: 'Pending',
    cardBorder: 'border-amber-500/30',
    textColor: 'text-amber-400',
    bgTint: 'bg-amber-950/15',
  },
  failed: {
    label: 'Failed',
    cardBorder: 'border-rose-500/45',
    textColor: 'text-rose-400',
    bgTint: 'bg-rose-950/25',
  },
  rejected: {
    label: 'Revision',
    cardBorder: 'border-slate-700',
    textColor: 'text-slate-400',
    bgTint: 'bg-slate-900/50',
  },
};

function formatShortDate(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export function CalendarGrid({
  posts,
  accounts,
  selectedAccountId,
  selectedPostId,
  onSelectPost,
  onOpenExcelModal,
  onOpenUploadModal,
}: CalendarGridProps) {
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [query, setQuery] = useState('');
  const [brokenIds, setBrokenIds] = useState<Record<string, boolean>>({});

  const accountMap = new Map(accounts.map((a) => [a.id, a]));
  const activeAccount =
    selectedAccountId === 'all' ? null : accountMap.get(selectedAccountId) || null;

  const filteredPosts = posts.filter((post) => {
    if (filter !== 'all' && post.status !== filter) return false;
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      const accName = accountMap.get(post.accountId)?.name.toLowerCase() || '';
      return (
        post.title.toLowerCase().includes(q) ||
        post.caption.toLowerCase().includes(q) ||
        accName.includes(q) ||
        `day ${post.dayNumber}`.includes(q)
      );
    }
    return true;
  });

  const filterTabs: Array<{ id: StatusFilter; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'pending_approval', label: 'Pending' },
    { id: 'approved', label: 'Approved' },
    { id: 'posted', label: 'Posted' },
    { id: 'failed', label: 'Failed' },
  ];

  return (
    <div className="rounded-xl border border-slate-800/80 bg-[#101624] p-4 sm:p-5 space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-50">
            {activeAccount
              ? `${activeAccount.name} — 30-Post Calendar`
              : `All Accounts Content Calendar (${accounts.length})`}
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            {posts.length === 0
              ? 'Upload an Excel sheet for each connected account to schedule and auto-publish up to 30 posts per account.'
              : 'Click any day card to inspect, approve, edit, or preview on Instagram & Facebook.'}
          </p>
        </div>

        <div className="relative w-full sm:w-56">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search posts or account..."
            className="w-full rounded-lg border border-slate-800 bg-[#090D16] py-1.5 pl-8 pr-3 text-xs text-slate-200 placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Segmented status filter bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/70 pb-3">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-[#090D16] p-1 border border-slate-800/80">
          {filterTabs.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-400">
          <span className="text-amber-400">Pending</span>
          <span className="text-slate-600">·</span>
          <span className="text-sky-400">Approved</span>
          <span className="text-slate-600">·</span>
          <span className="text-emerald-400">Posted</span>
          <span className="text-slate-600">·</span>
          <span className="text-rose-400">Failed</span>
        </div>
      </div>

      {/* Weekday header */}
      {posts.length > 0 && (
        <div className="hidden sm:grid sm:grid-cols-7 gap-2 text-center text-xs font-medium text-slate-500">
          {WEEKDAYS.map((day) => (
            <div key={day} className="py-1">
              {day}
            </div>
          ))}
        </div>
      )}

      {/* Empty state vs Calendar grid */}
      {posts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 bg-[#090D16]/60 py-14 px-6 text-center space-y-4">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg border border-slate-800 bg-[#101624] text-indigo-400">
            <FileSpreadsheet className="h-5 w-5" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <p className="text-sm font-semibold text-slate-100">
              {activeAccount ? `${activeAccount.name} Calendar is Empty` : 'No Posts Uploaded Yet'}
            </p>
            <p className="text-xs text-slate-400 leading-relaxed">
              Upload a separate Excel sheet (.xlsx / .csv) for each connected Instagram & Facebook account (up to 30 posts per account), or add posts manually.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={onOpenExcelModal}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 transition-colors"
            >
              <FileSpreadsheet className="h-4 w-4" />
              <span>Import Excel Sheet</span>
            </button>
            <button
              type="button"
              onClick={onOpenUploadModal}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/70 px-4 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700 transition-colors"
            >
              <Plus className="h-4 w-4" />
              <span>Upload Single Post</span>
            </button>
          </div>
        </div>
      ) : filteredPosts.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-800 py-12 text-center">
          <p className="text-sm font-medium text-slate-300">No posts match this filter</p>
          <p className="mt-1 text-xs text-slate-500">
            Clear your search or switch the status tab above.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:grid-cols-7">
          {filteredPosts.map((post) => {
            const meta = STATUS_META[post.status];
            const isSelected = post.id === selectedPostId;
            const imgKey = `${post.id}:${post.imageUrl}`;
            const hasImage = Boolean(post.imageUrl) && !brokenIds[imgKey];
            const postAccount = accountMap.get(post.accountId);

            return (
              <button
                key={post.id}
                type="button"
                onClick={() => onSelectPost(post)}
                className={`group flex flex-col justify-between rounded-lg border p-2 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 min-h-[124px] ${
                  isSelected
                    ? 'border-indigo-400 bg-indigo-950/30 ring-1 ring-indigo-400/50'
                    : `${meta.cardBorder} ${meta.bgTint} hover:border-slate-500`
                }`}
              >
                <div className="flex items-center justify-between gap-1 w-full">
                  <span className="font-mono text-xs font-semibold tabular-nums text-slate-100">
                    Day {post.dayNumber}
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-slate-400">
                    {formatShortDate(post.scheduledAt)}
                  </span>
                </div>

                {hasImage ? (
                  <div className="my-1.5 h-12 w-full overflow-hidden rounded border border-slate-800/80 bg-[#090D16]">
                    <img
                      src={post.imageUrl}
                      alt={post.title}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setBrokenIds((prev) => ({ ...prev, [imgKey]: true }))
                      }
                      className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                    />
                  </div>
                ) : (
                  <div className="my-1.5 flex h-12 w-full items-center justify-center rounded border border-slate-800/60 bg-[#090D16]/60 text-slate-600">
                    <ImageIcon className="h-3.5 w-3.5" />
                  </div>
                )}

                <div className="space-y-1 w-full">
                  <div className="line-clamp-2 text-[11px] font-medium leading-tight text-slate-200">
                    {post.title}
                  </div>
                  <div className="flex items-center justify-between gap-1 text-[10px]">
                    <span className={`font-semibold ${meta.textColor}`}>{meta.label}</span>
                    {selectedAccountId === 'all' && accounts.length > 1 && postAccount && (
                      <span className="truncate text-slate-400 max-w-[65px]">
                        {postAccount.name}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
