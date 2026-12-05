import {
  CheckCheck,
  CheckCircle2,
  Edit3,
  Image as ImageIcon,
  Loader2,
  Send,
  XCircle,
} from 'lucide-react';
import { useState } from 'react';
import type { PostItem, PublicSocialAccount } from '../types';

interface ApprovalQueueViewProps {
  posts: PostItem[];
  accounts: PublicSocialAccount[];
  busyPostId: string | null;
  approvingAll: boolean;
  onApprove: (post: PostItem, autoPublishNow: boolean) => void;
  onReject: (post: PostItem) => void;
  onEdit: (post: PostItem) => void;
  onApproveAll: () => void;
  onOpenUpload: () => void;
}

export function ApprovalQueueView({
  posts,
  accounts,
  busyPostId,
  approvingAll,
  onApprove,
  onReject,
  onEdit,
  onApproveAll,
  onOpenUpload,
}: ApprovalQueueViewProps) {
  const [tab, setTab] = useState<'pending' | 'approved' | 'rejected'>('pending');
  const accountMap = new Map(accounts.map((a) => [a.id, a]));

  const pendingPosts = posts.filter((p) => p.status === 'pending_approval');
  const approvedPosts = posts.filter((p) => p.status === 'approved');
  const rejectedPosts = posts.filter((p) => p.status === 'rejected');

  const visible =
    tab === 'pending' ? pendingPosts : tab === 'approved' ? approvedPosts : rejectedPosts;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border border-slate-800/80 bg-[#101624] p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-50">
            Approval & Auto-Publish Queue
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Uploaded posts remain paused here until approved. Once approved, the Node.js scheduler automatically publishes each post to its assigned Instagram & Facebook account.
          </p>
        </div>

        {pendingPosts.length > 0 && (
          <button
            type="button"
            disabled={approvingAll}
            onClick={onApproveAll}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            {approvingAll ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCheck className="h-4 w-4" />
            )}
            <span>Approve All Pending ({pendingPosts.length})</span>
          </button>
        )}
      </div>

      {/* Queue Tabs */}
      <div className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-[#101624] p-1">
        <button
          type="button"
          onClick={() => setTab('pending')}
          className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            tab === 'pending'
              ? 'bg-indigo-600 text-white'
              : 'text-slate-400 hover:text-slate-100'
          }`}
        >
          Pending Review ({pendingPosts.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('approved')}
          className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            tab === 'approved'
              ? 'bg-indigo-600 text-white'
              : 'text-slate-400 hover:text-slate-100'
          }`}
        >
          Approved Queue ({approvedPosts.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('rejected')}
          className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            tab === 'rejected'
              ? 'bg-indigo-600 text-white'
              : 'text-slate-400 hover:text-slate-100'
          }`}
        >
          Needs Revision ({rejectedPosts.length})
        </button>
      </div>

      {/* Queue Table */}
      <div className="overflow-hidden rounded-xl border border-slate-800/80 bg-[#101624]">
        {visible.length === 0 ? (
          <div className="py-12 px-6 text-center space-y-3">
            <p className="text-sm font-medium text-slate-200">
              {tab === 'pending'
                ? 'No posts waiting for approval'
                : tab === 'approved'
                  ? 'No approved posts waiting in the scheduler queue'
                  : 'No posts marked for revision'}
            </p>
            <button
              type="button"
              onClick={onOpenUpload}
              className="rounded-lg border border-slate-700 bg-slate-800/80 px-4 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700 transition-colors"
            >
              Upload New Post
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-3 px-4 font-medium">Account</th>
                  <th className="py-3 px-4 font-medium">Post</th>
                  <th className="py-3 px-4 font-medium">Schedule</th>
                  <th className="py-3 px-4 font-medium">Channel</th>
                  <th className="py-3 px-4 font-medium">Auto-Post Rule</th>
                  <th className="py-3 px-4 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {visible.map((post) => {
                  const isBusy = busyPostId === post.id;
                  const accName = accountMap.get(post.accountId)?.name || 'Account 1';
                  return (
                    <tr key={post.id} className="hover:bg-slate-800/30 transition-colors">
                      <td className="py-3 px-4 font-medium text-indigo-300 whitespace-nowrap">
                        {accName}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3 min-w-[240px]">
                          <div className="h-11 w-11 shrink-0 overflow-hidden rounded-md border border-slate-800 bg-[#090D16] flex items-center justify-center">
                            {post.imageUrl ? (
                              <img
                                src={post.imageUrl}
                                alt={post.title}
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <ImageIcon className="h-4 w-4 text-slate-600" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="font-medium text-slate-100 truncate max-w-[260px]">
                              Day {post.dayNumber} · {post.title}
                            </div>
                            <div className="text-slate-400 truncate max-w-[280px] mt-0.5">
                              {post.caption}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-4 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                        {new Date(post.scheduledAt).toLocaleString('en-GB', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>

                      <td className="py-3 px-4 text-slate-300 whitespace-nowrap capitalize">
                        {post.platform === 'both' ? 'IG + FB' : post.platform}
                      </td>

                      <td className="py-3 px-4 text-slate-400 whitespace-nowrap">
                        {post.autoPublishOnApprove ? 'Auto-post on schedule' : 'Manual release'}
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onEdit(post)}
                            className="rounded-md border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800 transition-colors"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>

                          {post.status !== 'approved' && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => onApprove(post, false)}
                                className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50 transition-colors"
                              >
                                {isBusy ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                )}
                                <span>Approve</span>
                              </button>

                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => onApprove(post, true)}
                                className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-600/15 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-600/25 disabled:opacity-50 transition-colors"
                              >
                                <Send className="h-3.5 w-3.5" />
                                <span>Approve & Post</span>
                              </button>
                            </>
                          )}

                          {post.status === 'pending_approval' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => onReject(post)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800 transition-colors"
                              title="Request revision"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
