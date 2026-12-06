import {
  Check,
  Copy,
  ExternalLink,
  Instagram,
  Link2,
  Loader2,
  Plus,
  Trash2,
  Unplug,
} from 'lucide-react';
import { useState } from 'react';
import type {
  PostItem,
  PublicMetaStatus,
  PublicSocialAccount,
  PublishMode,
  SchedulerSettings,
} from '../types';

interface AccountsViewProps {
  accounts: PublicSocialAccount[];
  posts: PostItem[];
  meta: PublicMetaStatus;
  settings: SchedulerSettings;
  connecting: boolean;
  onCreateAccount: (name: string) => Promise<void>;
  onUpdateAccount: (
    id: string,
    patch: Partial<{ name: string; autoPostEnabled: boolean; publishMode: PublishMode }>
  ) => Promise<void>;
  onAssignPage: (accountId: string, pageId: string) => Promise<void>;
  onDisconnectAccount: (accountId: string) => Promise<void>;
  onDeleteAccount: (accountId: string) => Promise<void>;
  onConnectMeta: (targetAccountId?: string, includeBusiness?: boolean) => void;
  onDisconnectMeta: () => void;
  onToggleSetting: (patch: Partial<SchedulerSettings>) => void;
}

export function AccountsView({
  accounts,
  posts,
  meta,
  settings,
  connecting,
  onCreateAccount,
  onUpdateAccount,
  onAssignPage,
  onDisconnectAccount,
  onDeleteAccount,
  onConnectMeta,
  onDisconnectMeta,
  onToggleSetting,
}: AccountsViewProps) {
  const [newAccountName, setNewAccountName] = useState('');
  const [creating, setCreating] = useState(false);
  const [copiedCallback, setCopiedCallback] = useState(false);

  const handleCopyCallback = async () => {
    try {
      await navigator.clipboard.writeText(meta.callbackUrl);
      setCopiedCallback(true);
      setTimeout(() => setCopiedCallback(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const handleAddAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newAccountName.trim() || `Account ${accounts.length + 1}`;
    setCreating(true);
    try {
      await onCreateAccount(trimmed);
      setNewAccountName('');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Multi-Account Workspace Manager */}
      <section className="rounded-xl border border-slate-800/80 bg-[#101624] p-6 space-y-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-50">
              Connected Social Accounts ({accounts.length})
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Connect 2–3 (or more) Instagram & Facebook accounts. Each account gets its own 30-post calendar, its own Excel import, and independent auto-posting.
            </p>
          </div>

          <form onSubmit={handleAddAccount} className="flex items-center gap-2 shrink-0">
            <input
              type="text"
              value={newAccountName}
              onChange={(e) => setNewAccountName(e.target.value)}
              placeholder={`Account ${accounts.length + 1} name...`}
              className="w-44 rounded-lg border border-slate-700 bg-[#090D16] px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {creating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              <span>Add Account</span>
            </button>
          </form>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {accounts.map((acc) => {
            const accPostCount = posts.filter((p) => p.accountId === acc.id).length;
            return (
              <div
                key={acc.id}
                className="rounded-xl border border-slate-800 bg-[#090D16] p-4 space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-100 truncate">
                        {acc.name}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-slate-400">
                        {accPostCount}/30 posts
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-slate-400">
                      <Instagram className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">
                        {acc.connected
                          ? acc.igUsername
                            ? `@${acc.igUsername} · ${acc.pageName || 'FB Page'}`
                            : acc.pageName || 'Connected Facebook Page'
                          : 'Not linked to Meta yet (Sandbox Mode)'}
                      </span>
                    </div>
                  </div>

                  {accounts.length > 1 && (
                    <button
                      type="button"
                      onClick={() => void onDeleteAccount(acc.id)}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-950/60 hover:text-rose-300 transition-colors"
                      title="Remove account workspace"
                      aria-label={`Delete ${acc.name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {/* Assign from already-fetched Meta Pages OR connect fresh Meta OAuth */}
                {meta.pages.length > 0 && (
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Linked Facebook Page & Instagram Profile
                    </label>
                    <select
                      value={acc.pageId || ''}
                      onChange={(e) => {
                        if (e.target.value) {
                          void onAssignPage(acc.id, e.target.value);
                        }
                      }}
                      className="w-full rounded-lg border border-slate-800 bg-[#101624] px-3 py-1.5 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="">Select Meta Page / IG Account...</option>
                      {meta.pages.map((p) => (
                        <option key={p.pageId} value={p.pageId}>
                          {p.pageName} {p.igUsername ? `(@${p.igUsername})` : '(FB Only)'}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-3 text-xs">
                  <div className="flex items-center gap-3">
                    <label className="inline-flex items-center gap-2 cursor-pointer text-slate-300">
                      <input
                        type="checkbox"
                        checked={acc.autoPostEnabled}
                        onChange={(e) =>
                          void onUpdateAccount(acc.id, {
                            autoPostEnabled: e.target.checked,
                          })
                        }
                        className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-900 text-indigo-600"
                      />
                      <span>Auto-Post</span>
                    </label>

                    {acc.connected && (
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateAccount(acc.id, {
                            publishMode:
                              acc.publishMode === 'meta_live' ? 'sandbox' : 'meta_live',
                          })
                        }
                        className={`rounded px-2 py-1 text-[11px] font-medium ${
                          acc.publishMode === 'meta_live'
                            ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-500/30'
                            : 'bg-slate-800 text-slate-300 border border-slate-700'
                        }`}
                      >
                        {acc.publishMode === 'meta_live' ? 'Live Meta API' : 'Sandbox'}
                      </button>
                    )}
                  </div>

                  {acc.connected ? (
                    <button
                      type="button"
                      onClick={() => void onDisconnectAccount(acc.id)}
                      className="text-xs text-rose-300 hover:text-rose-200"
                    >
                      Unlink
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={connecting || !meta.metaAppConfigured}
                      onClick={() => onConnectMeta(acc.id)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-indigo-500/40 bg-indigo-600/15 px-2.5 py-1 text-xs font-medium text-indigo-300 hover:bg-indigo-600/25 disabled:opacity-50"
                    >
                      <Link2 className="h-3 w-3" />
                      <span>Connect Meta</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Meta OAuth Global Connection & Setup */}
      <section className="rounded-xl border border-slate-800/80 bg-[#101624] p-6 space-y-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-slate-50">
              Meta Graph API OAuth Authentication
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed max-w-xl">
              Connect via Facebook OAuth to import all Facebook Pages & Instagram Business accounts you manage at once, or connect separate Meta logins one by one into different account slots above.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={connecting || !meta.metaAppConfigured}
              onClick={() => onConnectMeta()}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {connecting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Link2 className="h-3.5 w-3.5" />
              )}
              <span>{meta.connected ? 'Connect Another Meta Login' : 'Connect Facebook & Instagram'}</span>
            </button>

            {meta.connected && (
              <button
                type="button"
                onClick={onDisconnectMeta}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-950/30 px-3.5 py-2 text-xs font-medium text-rose-200 hover:bg-rose-950/50 transition-colors whitespace-nowrap"
              >
                <Unplug className="h-3.5 w-3.5" />
                <span>Disconnect All</span>
              </button>
            )}
          </div>
        </div>

        {meta.connected && meta.pages.length === 0 && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-950/35 p-4 text-xs text-amber-200 space-y-1.5">
            <div className="font-semibold text-amber-100">
              Facebook logged in{meta.userName ? ` as ${meta.userName}` : ''}, but 0 Facebook Pages / Instagram accounts were returned
            </div>
            {meta.diagnosticNote ? (
              <p className="text-amber-200/95 leading-relaxed">{meta.diagnosticNote}</p>
            ) : (
              <p className="text-amber-200/90 leading-relaxed">
                Posts are still in <strong>Sandbox Mode</strong> (fake IDs like <code>ig_sbx_...</code>). Ensure your Instagram is a Professional account linked to a Facebook Page, add your Facebook account as Tester/Admin in the Meta App, click <strong>Disconnect All</strong>, and re-connect while ticking your Pages in the popup.
              </p>
            )}
            {meta.grantedPermissions && meta.grantedPermissions.length > 0 && (
              <p className="font-mono text-[11px] text-amber-300/80">
                Granted permissions: {meta.grantedPermissions.join(', ')}
              </p>
            )}
            <div className="pt-1">
              <button
                type="button"
                disabled={connecting || !meta.metaAppConfigured}
                onClick={() => onConnectMeta(undefined, true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-amber-400/50 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-100 hover:bg-amber-500/25 disabled:opacity-50 transition-colors"
              >
                <Link2 className="h-3.5 w-3.5" />
                <span>Retry with Business Portfolio Access</span>
              </button>
            </div>
          </div>
        )}

        <div className="rounded-lg border border-slate-800 bg-[#090D16] p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium text-slate-200">
              Meta App OAuth Configuration
            </span>
            <span
              className={
                meta.metaAppConfigured ? 'text-emerald-400' : 'text-amber-400'
              }
            >
              {meta.metaAppConfigured
                ? 'META_APP_ID & Secret detected'
                : 'Set META_APP_ID & META_APP_SECRET in Secrets for live OAuth'}
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="text-slate-400">
              Valid OAuth Redirect URI for Meta Developer Dashboard:
            </div>
            <div className="flex items-center gap-2">
              <code className="flex-1 overflow-x-auto rounded border border-slate-800 bg-[#0B101B] px-3 py-2 font-mono text-[11px] text-indigo-300">
                {meta.callbackUrl}
              </code>
              <button
                type="button"
                onClick={() => void handleCopyCallback()}
                className="inline-flex items-center gap-1.5 rounded border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-slate-200 hover:bg-slate-700 shrink-0"
              >
                {copiedCallback ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedCallback ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1 text-slate-400">
            <span>Required Permissions: pages_show_list, pages_manage_posts, instagram_basic, instagram_content_publish</span>
            <a
              href="https://developers.facebook.com/apps/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-indigo-400 hover:text-indigo-300"
            >
              <span>Open Meta Developers</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      </section>

      {/* Global Auto-Post Engine Settings */}
      <section className="rounded-xl border border-slate-800/80 bg-[#101624] p-6 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-slate-50">
            Global Backend Scheduler Settings
          </h3>
          <p className="mt-1 text-xs text-slate-400">
            Controls automated publishing across all connected accounts.
          </p>
        </div>

        <div className="space-y-3 border-t border-slate-800/80 pt-4">
          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <div className="text-xs font-medium text-slate-100">
                Enable auto-post scheduler across all accounts
              </div>
              <div className="text-xs text-slate-400">
                Node.js worker checks every 10 seconds and publishes due approved posts for each account.
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.autoPostEnabled}
              onChange={(e) => onToggleSetting({ autoPostEnabled: e.target.checked })}
              className="h-4 w-4 rounded border-slate-600 bg-slate-900 text-indigo-600 focus:ring-indigo-500"
            />
          </label>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <div className="text-xs font-medium text-slate-100">
                Auto-publish immediately upon approval (if schedule time is due)
              </div>
              <div className="text-xs text-slate-400">
                Approving a due post publishes immediately using that post's target account.
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.autoPublishOnApprove}
              onChange={(e) =>
                onToggleSetting({ autoPublishOnApprove: e.target.checked })
              }
              className="h-4 w-4 rounded border-slate-600 bg-slate-900 text-indigo-600 focus:ring-indigo-500"
            />
          </label>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <div className="text-xs font-medium text-slate-100">
                Simulate random API failures (10% in Sandbox)
              </div>
              <div className="text-xs text-slate-400">
                Useful for testing retry recovery in Sandbox mode.
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.simulateFailures}
              onChange={(e) => onToggleSetting({ simulateFailures: e.target.checked })}
              className="h-4 w-4 rounded border-slate-600 bg-slate-900 text-indigo-600 focus:ring-indigo-500"
            />
          </label>
        </div>
      </section>
    </div>
  );
}
