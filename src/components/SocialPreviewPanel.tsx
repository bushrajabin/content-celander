import {
  Bookmark,
  CheckCircle2,
  Clock,
  Edit3,
  Heart,
  Image as ImageIcon,
  Loader2,
  MessageCircle,
  Send,
  Share2,
  ThumbsUp,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { PostItem, PublicSocialAccount } from '../types';
import { formatCountdown } from '../utils/countdown';

interface SocialPreviewPanelProps {
  post: PostItem | null;
  accounts: PublicSocialAccount[];
  autoPostEnabled: boolean;
  busyPostId: string | null;
  onApprove: (post: PostItem, autoPublishNow: boolean) => void;
  onReject: (post: PostItem) => void;
  onPublishNow: (post: PostItem) => void;
  onEdit: (post: PostItem) => void;
  onDelete: (post: PostItem) => void;
}

const STATUS_LABELS: Record<PostItem['status'], { text: string; color: string }> = {
  pending_approval: { text: 'Pending Approval', color: 'text-amber-400' },
  approved: { text: 'Approved · Ready for Auto-Post', color: 'text-sky-400' },
  posted: { text: 'Published Live', color: 'text-emerald-400' },
  failed: { text: 'Publish Failed', color: 'text-rose-400' },
  rejected: { text: 'Needs Revision', color: 'text-slate-400' },
};

function formatDateTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function platformLabel(platform: PostItem['platform']): string {
  if (platform === 'both') return 'Instagram & Facebook';
  if (platform === 'instagram') return 'Instagram';
  return 'Facebook';
}

export function SocialPreviewPanel({
  post,
  accounts,
  autoPostEnabled,
  busyPostId,
  onApprove,
  onReject,
  onPublishNow,
  onEdit,
  onDelete,
}: SocialPreviewPanelProps) {
  const [previewChannel, setPreviewChannel] = useState<'instagram' | 'facebook'>('instagram');
  const [imgFailed, setImgFailed] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    setImgFailed(false);
  }, [post?.id, post?.imageUrl]);

  useEffect(() => {
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, []);

  if (!post) {
    return (
      <div className="rounded-xl border border-slate-800/80 bg-[#101624] p-6 text-center">
        <p className="text-sm font-medium text-slate-200">Select a calendar day</p>
        <p className="mt-1 text-xs text-slate-400">
          Choose any post from the calendar to inspect creative details, approve for auto-posting, or preview the live feed.
        </p>
      </div>
    );
  }

  const postAccount = accounts.find((a) => a.id === post.accountId);
  const igHandle =
    postAccount?.igUsername ||
    (postAccount?.name ? postAccount.name.replace(/^@/, '') : 'socialflow_official');
  const fbPageName = postAccount?.pageName || postAccount?.name || 'SocialFlow Official Page';

  const isBusy = busyPostId === post.id;
  const statusInfo = STATUS_LABELS[post.status];
  const showImage = Boolean(post.imageUrl) && !imgFailed;
  const scheduledMs = new Date(post.scheduledAt).getTime();
  const remainingMs = Number.isNaN(scheduledMs) ? null : scheduledMs - nowMs;
  const accountAutoEnabled = postAccount ? postAccount.autoPostEnabled : true;
  const schedulerActive = autoPostEnabled && accountAutoEnabled;

  return (
    <div className="space-y-4">
      {/* Post Inspector & Approval Controls */}
      <section className="rounded-xl border border-slate-800/80 bg-[#101624] p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-mono font-semibold text-indigo-300 tabular-nums">
                Day {post.dayNumber}
              </span>
              {postAccount && (
                <>
                  <span className="text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-slate-200 font-medium">{postAccount.name}</span>
                </>
              )}
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
              <span className={`font-medium ${statusInfo.color}`}>{statusInfo.text}</span>
            </div>
            <h3 className="mt-1 text-base font-semibold text-slate-50 leading-snug">
              {post.title}
            </h3>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onEdit(post)}
              className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-slate-100 transition-colors"
              title="Edit post"
              aria-label="Edit post"
            >
              <Edit3 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onDelete(post)}
              className="rounded-lg p-2 text-slate-400 hover:bg-rose-950/60 hover:text-rose-300 transition-colors"
              title="Delete post"
              aria-label="Delete post"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400 font-mono tabular-nums">
          <span>{formatDateTime(post.scheduledAt)}</span>
          <span className="text-slate-600" aria-hidden="true">
            ·
          </span>
          <span className="font-sans">{platformLabel(post.platform)}</span>
          <span className="text-slate-600" aria-hidden="true">
            ·
          </span>
          <span className="font-sans">{post.language}</span>
        </div>

        {remainingMs !== null && post.status !== 'posted' && (
          <div className="flex items-center gap-2 rounded-lg border border-slate-800/80 bg-[#090D16] px-3 py-2 text-xs font-mono tabular-nums">
            <Clock
              className={`h-3.5 w-3.5 shrink-0 ${
                post.status === 'approved' && schedulerActive
                  ? 'text-indigo-400'
                  : 'text-amber-400'
              }`}
            />
            {post.status === 'approved' ? (
              schedulerActive ? (
                remainingMs > 0 ? (
                  <span className="text-indigo-200">
                    Auto-posts in <strong className="text-white">{formatCountdown(remainingMs)}</strong>
                  </span>
                ) : (
                  <span className="text-emerald-300">
                    Due now — auto-publishing within 10s
                  </span>
                )
              ) : (
                <span className="text-slate-300 font-sans">
                  Auto-post paused ({remainingMs > 0 ? `${formatCountdown(remainingMs)} left` : 'schedule due'})
                </span>
              )
            ) : post.status === 'pending_approval' ? (
              <span className="text-amber-200/90 font-sans">
                {remainingMs > 0
                  ? `Scheduled in ${formatCountdown(remainingMs)} — approve to enable auto-post`
                  : 'Schedule time reached — approve to post immediately'}
              </span>
            ) : (
              <span className="text-slate-400 font-sans">
                Scheduled: {formatDateTime(post.scheduledAt)}
              </span>
            )}
          </div>
        )}

        <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-line">
          {post.caption}
        </p>

        {post.hashtags && (
          <p className="text-xs text-indigo-300/90 leading-relaxed">{post.hashtags}</p>
        )}

        {post.lastError && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-950/35 px-3 py-2 text-xs text-rose-200">
            {post.lastError}
          </div>
        )}

        {post.rejectionReason && post.status === 'rejected' && (
          <div className="rounded-lg border border-slate-700 bg-slate-900/70 px-3 py-2 text-xs text-slate-300">
            Revision note: {post.rejectionReason}
          </div>
        )}

        {(post.instagramMediaId || post.facebookPostId) && (
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/20 px-3 py-2 font-mono text-[11px] text-emerald-300 space-y-0.5">
            {post.instagramMediaId && <div>Instagram ID: {post.instagramMediaId}</div>}
            {post.facebookPostId && <div>Facebook ID: {post.facebookPostId}</div>}
          </div>
        )}

        {/* Action buttons based on workflow status */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {(post.status === 'pending_approval' || post.status === 'rejected') && (
            <>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onApprove(post, false)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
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
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-600/15 px-3.5 py-2 text-xs font-medium text-emerald-300 hover:bg-emerald-600/25 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Approve & Auto-Post Now</span>
              </button>

              {post.status === 'pending_approval' && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onReject(post)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  <span>Request Revision</span>
                </button>
              )}
            </>
          )}

          {post.status === 'approved' && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onPublishNow(post)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {isBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              <span>Publish Now</span>
            </button>
          )}

          {post.status === 'failed' && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onPublishNow(post)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-medium text-white hover:bg-rose-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {isBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              <span>Retry Publish</span>
            </button>
          )}
        </div>
      </section>

      {/* Live Social Feed Preview */}
      <section className="rounded-xl border border-slate-800/80 bg-[#101624] p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-100">
            {postAccount?.connected ? 'Connected Account Preview' : 'Feed Preview'}
          </h3>

          <div className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-[#090D16] p-1">
            <button
              type="button"
              onClick={() => setPreviewChannel('instagram')}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                previewChannel === 'instagram'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Instagram
            </button>
            <button
              type="button"
              onClick={() => setPreviewChannel('facebook')}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                previewChannel === 'facebook'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Facebook
            </button>
          </div>
        </div>

        {previewChannel === 'instagram' ? (
          <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#090D16]">
            {/* IG Header */}
            <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-slate-800/70">
              <div className="flex items-center gap-2.5">
                <div className="h-7 w-7 rounded-full bg-gradient-to-tr from-amber-500 via-rose-500 to-indigo-600 p-[1.5px]">
                  <div className="flex h-full w-full items-center justify-center rounded-full bg-[#090D16] text-[10px] font-bold text-slate-100">
                    {igHandle.slice(0, 2).toUpperCase()}
                  </div>
                </div>
                <span className="text-xs font-semibold text-slate-100">{igHandle}</span>
              </div>
              <span className="text-[11px] font-mono text-slate-500">
                {post.status === 'posted' ? 'Live' : 'Preview'}
              </span>
            </div>

            {/* IG 1:1 Creative */}
            <div className="aspect-square w-full bg-[#0D1320] flex items-center justify-center overflow-hidden">
              {showImage ? (
                <img
                  src={post.imageUrl}
                  alt={post.title}
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex flex-col items-center justify-center p-6 text-center space-y-2">
                  <ImageIcon className="h-8 w-8 text-slate-600" />
                  <div className="text-sm font-semibold text-slate-200 max-w-xs">
                    {post.title}
                  </div>
                  <div className="text-xs text-slate-400">
                    Attach a 1:1 poster image to preview visual creative
                  </div>
                </div>
              )}
            </div>

            {/* IG Actions & Caption */}
            <div className="p-3.5 space-y-2">
              <div className="flex items-center justify-between text-slate-300">
                <div className="flex items-center gap-3.5">
                  <Heart className="h-4 w-4" />
                  <MessageCircle className="h-4 w-4" />
                  <Send className="h-4 w-4" />
                </div>
                <Bookmark className="h-4 w-4" />
              </div>

              <div className="text-xs text-slate-200 leading-relaxed">
                <span className="font-semibold mr-1.5">{igHandle}</span>
                <span>{post.caption}</span>
                {post.hashtags && (
                  <span className="block mt-1 text-indigo-400">{post.hashtags}</span>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#090D16]">
            {/* FB Header */}
            <div className="flex items-center justify-between px-3.5 py-3">
              <div className="flex items-center gap-2.5 min-w-0">
                {postAccount?.pagePictureUrl ? (
                  <img
                    src={postAccount.pagePictureUrl}
                    alt={fbPageName}
                    referrerPolicy="no-referrer"
                    className="h-8 w-8 rounded-full object-cover border border-slate-700 shrink-0"
                  />
                ) : (
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
                    {fbPageName.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-slate-100">{fbPageName}</div>
                  <div className="text-[11px] text-slate-400 font-mono">
                    {formatDateTime(post.scheduledAt)} · Public
                  </div>
                </div>
              </div>
              <span className="text-[11px] font-mono text-slate-500 shrink-0">
                {post.status === 'posted' ? 'Live' : 'Preview'}
              </span>
            </div>

            {/* FB Copy */}
            <div className="px-3.5 pb-3 text-xs text-slate-200 leading-relaxed space-y-1.5">
              <p className="whitespace-pre-line">{post.caption}</p>
              {post.hashtags && <p className="text-indigo-400 break-words">{post.hashtags}</p>}
            </div>

            {/* FB Media — natural full-poster fit so headlines and CTAs are never cropped */}
            <div className="w-full bg-[#0D1320] flex items-center justify-center overflow-hidden border-y border-slate-800/70">
              {showImage ? (
                <img
                  src={post.imageUrl}
                  alt={post.title}
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="block w-full h-auto max-h-[540px] object-contain"
                />
              ) : (
                <div className="flex min-h-[220px] w-full flex-col items-center justify-center p-6 text-center space-y-2">
                  <ImageIcon className="h-7 w-7 text-slate-600" />
                  <div className="text-sm font-semibold text-slate-200">{post.title}</div>
                  <div className="text-xs text-slate-400">
                    Attach a poster image to preview it on Facebook
                  </div>
                </div>
              )}
            </div>

            {/* FB Engagement Row */}
            <div className="grid grid-cols-3 divide-x divide-slate-800/70 text-xs text-slate-400">
              <div className="flex items-center justify-center gap-1.5 py-2.5">
                <ThumbsUp className="h-3.5 w-3.5" />
                <span>Like</span>
              </div>
              <div className="flex items-center justify-center gap-1.5 py-2.5">
                <MessageCircle className="h-3.5 w-3.5" />
                <span>Comment</span>
              </div>
              <div className="flex items-center justify-center gap-1.5 py-2.5">
                <Share2 className="h-3.5 w-3.5" />
                <span>Share</span>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
