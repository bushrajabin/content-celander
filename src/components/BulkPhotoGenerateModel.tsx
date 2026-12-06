import { ImagePlus, Loader2, Sparkles, Upload, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  createPost,
  generateCaptionsFromImages,
  updatePost,
  uploadPosterImage,
} from '../api/client';
import type { PostItem, PublicSocialAccount, SocialPlatform } from '../types';

interface UploadPostModalProps {
  open: boolean;
  editingPost: PostItem | null;
  accounts: PublicSocialAccount[];
  defaultAccountId: string;
  defaultDayNumber: number;
  onClose: () => void;
  onSaved: (post: PostItem, isEdit: boolean) => void;
}

function toLocalInputValue(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) {
    const fallback = new Date();
    fallback.setMinutes(fallback.getMinutes() - fallback.getTimezoneOffset());
    return fallback.toISOString().slice(0, 16);
  }
  const offsetMs = dt.getTimezoneOffset() * 60_000;
  return new Date(dt.getTime() - offsetMs).toISOString().slice(0, 16);
}

export function UploadPostModal({
  open,
  editingPost,
  accounts,
  defaultAccountId,
  defaultDayNumber,
  onClose,
  onSaved,
}: UploadPostModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [accountId, setAccountId] = useState(defaultAccountId);
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [hashtags, setHashtags] = useState('#SocialFlow #Marketing');
  const [platform, setPlatform] = useState<SocialPlatform>('both');
  const [language, setLanguage] = useState('English');
  const [dayNumber, setDayNumber] = useState<number>(defaultDayNumber);
  const [scheduledAt, setScheduledAt] = useState<string>('');
  const [imageUrl, setImageUrl] = useState('');
  const [posterFileName, setPosterFileName] = useState('');
  const [autoPublishOnApprove, setAutoPublishOnApprove] = useState(true);

  const [uploadingImage, setUploadingImage] = useState(false);
  const [generatingCaption, setGeneratingCaption] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const wasOpenRef = useRef(false);
  const lastEditIdRef = useRef<string | null>(null);

  useEffect(() => {
    const editId = editingPost?.id ?? null;
    if (open && (!wasOpenRef.current || lastEditIdRef.current !== editId)) {
      setError(null);
      if (editingPost) {
        setAccountId(editingPost.accountId);
        setTitle(editingPost.title);
        setCaption(editingPost.caption);
        setHashtags(editingPost.hashtags);
        setPlatform(editingPost.platform);
        setLanguage(editingPost.language);
        setDayNumber(editingPost.dayNumber);
        setScheduledAt(toLocalInputValue(editingPost.scheduledAt));
        setImageUrl(editingPost.imageUrl);
        setPosterFileName(editingPost.posterFileName);
        setAutoPublishOnApprove(editingPost.autoPublishOnApprove);
      } else {
        const now = new Date();
        setAccountId(defaultAccountId || accounts[0]?.id || 'acc_primary');
        setTitle('');
        setCaption('');
        setHashtags('#ContentCalendar #AutoPost');
        setPlatform('both');
        setLanguage('English');
        setDayNumber(defaultDayNumber);
        setScheduledAt(toLocalInputValue(now.toISOString()));
        setImageUrl('');
        setPosterFileName('');
        setAutoPublishOnApprove(true);
      }
    }
    wasOpenRef.current = open;
    lastEditIdRef.current = open ? editId : null;
  }, [open, editingPost, defaultAccountId, defaultDayNumber, accounts]);

  if (!open) return null;

  const runAiCaptionForImage = async (targetUrl: string, targetFileName: string) => {
    setGeneratingCaption(true);
    try {
      const res = await generateCaptionsFromImages({
        items: [{ imageUrl: targetUrl, posterFileName: targetFileName }],
        language,
        accountId,
      });
      const first = res.results[0];
      if (first) {
        setTitle(first.title);
        setCaption(first.caption);
        if (first.hashtags) setHashtags(first.hashtags);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not auto-generate caption from poster.'
      );
    } finally {
      setGeneratingCaption(false);
    }
  };

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setUploadingImage(true);
    try {
      const uploaded = await uploadPosterImage(file);
      setImageUrl(uploaded.imageUrl);
      setPosterFileName(uploaded.fileName);
      if (!title.trim() && !caption.trim()) {
        setUploadingImage(false);
        await runAiCaptionForImage(uploaded.imageUrl, uploaded.fileName);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload image.');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSetImmediatePreset = () => {
    const now = new Date();
    setScheduledAt(toLocalInputValue(now.toISOString()));
    setAutoPublishOnApprove(true);
  };

  const handleSetTomorrow11Preset = () => {
    const dt = new Date();
    dt.setDate(dt.getDate() + 1);
    dt.setHours(11, 0, 0, 0);
    setScheduledAt(toLocalInputValue(dt.toISOString()));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!title.trim() || !caption.trim()) {
      setError('Please enter both a post title and caption.');
      return;
    }

    setSubmitting(true);
    try {
      const isoSchedule = new Date(scheduledAt).toISOString();
      if (editingPost) {
        const res = await updatePost(editingPost.id, {
          accountId,
          title: title.trim(),
          caption: caption.trim(),
          hashtags: hashtags.trim(),
          platform,
          language: language.trim() || 'English',
          imageUrl,
          posterFileName,
          scheduledAt: isoSchedule,
          autoPublishOnApprove,
        });
        onSaved(res.post, true);
      } else {
        const res = await createPost({
          accountId,
          title: title.trim(),
          caption: caption.trim(),
          hashtags: hashtags.trim(),
          platform,
          language: language.trim() || 'English',
          imageUrl,
          posterFileName,
          scheduledAt: isoSchedule,
          dayNumber,
          autoPublishOnApprove,
        });
        onSaved(res.post, false);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save post.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
    >
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-slate-800 bg-[#0F1523] shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <h2 id="upload-modal-title" className="text-base font-semibold text-slate-50">
            {editingPost ? `Edit Day ${editingPost.dayNumber} Post` : 'Upload New Post for Approval'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 p-6">
          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-sm text-rose-200">
              {error}
            </div>
          )}

          {/* Target Account Selector */}
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Target Social Account
            </label>
            <select
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#090D16] px-3.5 py-2 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
            >
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} {acc.igUsername ? `(@${acc.igUsername})` : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Poster Upload */}
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-2">
              Creative Poster / Image (JPG, PNG, WEBP)
            </label>
            <div className="flex flex-col sm:flex-row gap-4 items-start">
              <div
                onClick={() => fileInputRef.current?.click()}
                className="flex h-36 w-36 shrink-0 cursor-pointer flex-col items-center justify-center overflow-hidden rounded-lg border border-dashed border-slate-700 bg-[#090D16] hover:border-indigo-500 transition-colors"
              >
                {uploadingImage ? (
                  <Loader2 className="h-6 w-6 animate-spin text-indigo-400" />
                ) : imageUrl ? (
                  <img
                    src={imageUrl}
                    alt="Poster preview"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-1.5 px-2 text-center text-xs text-slate-400">
                    <ImagePlus className="h-6 w-6 text-slate-500" />
                    <span>Select poster</span>
                  </div>
                )}
              </div>

              <div className="flex-1 space-y-2.5 text-xs text-slate-400">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="hidden"
                  onChange={(e) => void handleFileChange(e.target.files?.[0])}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/80 px-3.5 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700 transition-colors"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>{imageUrl ? 'Replace Image' : 'Upload Poster'}</span>
                  </button>
                  {imageUrl && (
                    <button
                      type="button"
                      disabled={generatingCaption || uploadingImage}
                      onClick={() => void runAiCaptionForImage(imageUrl, posterFileName)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-600/15 px-3 py-2 text-xs font-medium text-indigo-300 hover:bg-indigo-600/25 disabled:opacity-50 transition-colors"
                    >
                      {generatingCaption ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {generatingCaption ? 'Generating Caption...' : 'Auto-Generate Caption'}
                      </span>
                    </button>
                  )}
                  {imageUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setImageUrl('');
                        setPosterFileName('');
                      }}
                      className="rounded-lg px-3 py-2 text-xs text-slate-400 hover:text-rose-300"
                    >
                      Remove
                    </button>
                  )}
                </div>
                <p>
                  {posterFileName
                    ? `Attached: ${posterFileName}`
                    : 'Uploaded images are stored on your Node.js server (/uploads/) and automatically sent to Instagram & Facebook once approved.'}
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Post Title
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Festive Home Loan Offer"
                className="w-full rounded-lg border border-slate-700 bg-[#090D16] px-3.5 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            {!editingPost && (
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Calendar Day #
                </label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={dayNumber}
                  onChange={(e) => setDayNumber(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full rounded-lg border border-slate-700 bg-[#090D16] px-3.5 py-2 font-mono text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Post Caption
            </label>
            <textarea
              required
              rows={3}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Write the caption that will appear on Instagram & Facebook..."
              className="w-full rounded-lg border border-slate-700 bg-[#090D16] px-3.5 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Hashtags
              </label>
              <input
                type="text"
                value={hashtags}
                onChange={(e) => setHashtags(e.target.value)}
                placeholder="#Finance #PersonalLoan"
                className="w-full rounded-lg border border-slate-700 bg-[#090D16] px-3.5 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Target Channel
              </label>
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value as SocialPlatform)}
                className="w-full rounded-lg border border-slate-700 bg-[#090D16] px-3.5 py-2 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
              >
                <option value="both">Instagram & Facebook</option>
                <option value="instagram">Instagram Only</option>
                <option value="facebook">Facebook Only</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-slate-300">
                  Scheduled Date & Time
                </label>
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={handleSetImmediatePreset}
                    className="text-indigo-400 hover:text-indigo-300"
                  >
                    Now
                  </button>
                  <span className="text-slate-600">·</span>
                  <button
                    type="button"
                    onClick={handleSetTomorrow11Preset}
                    className="text-slate-400 hover:text-slate-200"
                  >
                    Tomorrow 11:00
                  </button>
                </div>
              </div>
              <input
                type="datetime-local"
                required
                value={scheduledAt}
                onChange={(e) => setScheduledAt(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#090D16] px-3.5 py-2 font-mono text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Language
              </label>
              <input
                type="text"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#090D16] px-3.5 py-2 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <label className="flex items-start gap-3 rounded-lg border border-slate-800 bg-[#090D16]/70 p-3.5 cursor-pointer">
            <input
              type="checkbox"
              checked={autoPublishOnApprove}
              onChange={(e) => setAutoPublishOnApprove(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-600 bg-slate-900 text-indigo-600 focus:ring-indigo-500"
            />
            <span className="text-xs text-slate-300 leading-relaxed">
              <strong className="font-medium text-slate-100">
                Auto-post automatically after approval
              </strong>
              <br />
              Once approved, the backend scheduler immediately publishes this post to your selected account if the scheduled time is due (or waits until the scheduled time).
            </span>
          </label>

          <div className="flex items-center justify-end gap-3 border-t border-slate-800 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || uploadingImage}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50 transition-colors"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{editingPost ? 'Save Changes' : 'Upload for Approval'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
