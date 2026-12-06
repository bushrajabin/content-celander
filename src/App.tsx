import {
  CheckCheck,
  Clock,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  approveAllPending,
  approvePost,
  assignPageToAccount,
  createAccount,
  deleteAccount,
  deletePost,
  disconnectAccount,
  disconnectMeta,
  fetchWorkspace,
  getMetaAuthUrl,
  publishNextApproved,
  publishPostNow,
  rejectPost,
  resetCampaign,
  updateAccount,
  updateSettings,
} from './api/client';
import { AccountsView } from './components/AccountsView';
import { ApprovalQueueView } from './components/ApprovalQueueView';
import { CalendarGrid } from './components/CalendarGrid';
import { ExcelImportModal } from './components/ExcelImportModal';
import { MetricsBar } from './components/MetricsBar';
import { PublishLogsView } from './components/PublishLogsView';
import { Sidebar } from './components/Sidebar';
import { SocialPreviewPanel } from './components/SocialPreviewPanel';
import { TopBar } from './components/TopBar';
import { UploadPostModal } from './components/UploadPostModal';
import { formatCountdown } from './utils/countdown';
import type {
  PostItem,
  PublishMode,
  SchedulerSettings,
  ViewTab,
  WorkspaceResponse,
} from './types';

interface NoticeBanner {
  tone: 'success' | 'error' | 'info';
  message: string;
}

export default function App() {
  const [workspace, setWorkspace] = useState<WorkspaceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<ViewTab>('calendar');
  const [selectedAccountId, setSelectedAccountId] = useState<string | 'all'>('all');
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [excelModalOpen, setExcelModalOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<PostItem | null>(null);

  const [busyPostId, setBusyPostId] = useState<string | null>(null);
  const [runningNext, setRunningNext] = useState(false);
  const [approvingAll, setApprovingAll] = useState(false);
  const [connectingMeta, setConnectingMeta] = useState(false);
  const [notice, setNotice] = useState<NoticeBanner | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const showNotice = useCallback((tone: NoticeBanner['tone'], message: string) => {
    setNotice({ tone, message });
  }, []);

  const refreshWorkspace = useCallback(async () => {
    try {
      const data = await fetchWorkspace();
      const safePosts = Array.isArray(data.posts) ? data.posts : [];
      const safeAccounts = Array.isArray(data.accounts) ? data.accounts : [];
      setWorkspace({
        ...data,
        accounts: safeAccounts,
        posts: safePosts,
        logs: Array.isArray(data.logs) ? data.logs : [],
      });
      setSelectedAccountId((curr) => {
        if (curr === 'all') return 'all';
        return safeAccounts.some((a) => a.id === curr) ? curr : 'all';
      });
      setSelectedPostId((current) => {
        if (current && safePosts.some((p) => p.id === current)) {
          return current;
        }
        return safePosts[0]?.id ?? null;
      });
    } catch (err) {
      showNotice(
        'error',
        err instanceof Error ? err.message : 'Failed to load workspace data.'
      );
    } finally {
      setLoading(false);
    }
  }, [showNotice]);

  useEffect(() => {
    void refreshWorkspace();
    const pollId = setInterval(() => {
      void refreshWorkspace();
    }, 8000);
    return () => clearInterval(pollId);
  }, [refreshWorkspace]);

  useEffect(() => {
    const tickId = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(tickId);
  }, []);

  // Listen for Meta OAuth popup callback postMessage
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const origin = event.origin;
      if (
        !origin.endsWith('.run.app') &&
        !origin.includes('localhost') &&
        origin !== window.location.origin
      ) {
        return;
      }
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        setConnectingMeta(false);
        showNotice(
          'success',
          'Facebook Page & Instagram Business account(s) connected via Meta OAuth.'
        );
        void refreshWorkspace();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        setConnectingMeta(false);
        showNotice('error', event.data.error || 'Meta OAuth authentication failed.');
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [refreshWorkspace, showNotice]);

  const handleApprove = async (post: PostItem, autoPublishNow: boolean) => {
    setBusyPostId(post.id);
    try {
      const res = await approvePost(post.id, { autoPublishNow });
      await refreshWorkspace();
      if (res.autoPublished) {
        showNotice(
          'success',
          `Approved and auto-published "Day ${post.dayNumber}: ${post.title}".`
        );
      } else if (res.publishError) {
        showNotice('error', `Approved, but auto-publish failed: ${res.publishError}`);
      } else {
        showNotice(
          'success',
          `Approved "Day ${post.dayNumber}: ${post.title}" — queued for scheduled auto-post.`
        );
      }
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Approval failed.');
    } finally {
      setBusyPostId(null);
    }
  };

  const handleReject = async (post: PostItem) => {
    setBusyPostId(post.id);
    try {
      await rejectPost(post.id, 'Marked for creative or caption revision.');
      await refreshWorkspace();
      showNotice('info', `Moved "Day ${post.dayNumber}: ${post.title}" to revision.`);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Could not update status.');
    } finally {
      setBusyPostId(null);
    }
  };

  const handlePublishNow = async (post: PostItem) => {
    setBusyPostId(post.id);
    try {
      await publishPostNow(post.id);
      await refreshWorkspace();
      showNotice(
        'success',
        `Published "Day ${post.dayNumber}: ${post.title}" to connected channels.`
      );
    } catch (err) {
      await refreshWorkspace();
      showNotice('error', err instanceof Error ? err.message : 'Publishing failed.');
    } finally {
      setBusyPostId(null);
    }
  };

  const handleDelete = async (post: PostItem) => {
    setBusyPostId(post.id);
    try {
      await deletePost(post.id);
      await refreshWorkspace();
      showNotice('info', `Deleted "Day ${post.dayNumber}: ${post.title}".`);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusyPostId(null);
    }
  };

  const handlePublishNextApproved = async () => {
    setRunningNext(true);
    try {
      const res = await publishNextApproved(selectedAccountId);
      await refreshWorkspace();
      showNotice(
        'success',
        `Auto-published "Day ${res.post.dayNumber}: ${res.post.title}".`
      );
    } catch (err) {
      await refreshWorkspace();
      showNotice(
        'error',
        err instanceof Error ? err.message : 'No approved posts ready to publish.'
      );
    } finally {
      setRunningNext(false);
    }
  };

  const handleApproveAll = async () => {
    setApprovingAll(true);
    try {
      const res = await approveAllPending(selectedAccountId);
      await refreshWorkspace();
      showNotice(
        'success',
        `Approved ${res.approvedCount} pending post(s)${
          res.publishedNow > 0 ? ` and auto-published ${res.publishedNow} due post(s)` : ''
        }.`
      );
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Batch approval failed.');
    } finally {
      setApprovingAll(false);
    }
  };

  const handleToggleAutoPost = async () => {
    if (!workspace) return;
    try {
      const nextState = !workspace.settings.autoPostEnabled;
      await updateSettings({ autoPostEnabled: nextState });
      await refreshWorkspace();
      showNotice(
        'info',
        nextState
          ? 'Auto-post background scheduler started across all accounts.'
          : 'Auto-post background scheduler paused.'
      );
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to update scheduler.');
    }
  };

  const handleReset = async () => {
    try {
      await resetCampaign(selectedAccountId);
      await refreshWorkspace();
      showNotice(
        'info',
        selectedAccountId === 'all'
          ? 'Cleared all posts across all accounts.'
          : 'Cleared all posts for the selected account.'
      );
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Clear failed.');
    }
  };

  const handleConnectMeta = async (targetAccountId?: string, includeBusiness = false) => {
    setConnectingMeta(true);
    try {
      const { url } = await getMetaAuthUrl(targetAccountId, includeBusiness);
      const authWindow = window.open(url, 'oauth_popup', 'width=620,height=720');
      if (!authWindow) {
        setConnectingMeta(false);
        showNotice(
          'error',
          'Popup blocked by browser. Please allow popups to connect Facebook & Instagram.'
        );
      }
    } catch (err) {
      setConnectingMeta(false);
      showNotice('error', err instanceof Error ? err.message : 'Could not initiate Meta OAuth.');
    }
  };

  const handleDisconnectMeta = async () => {
    try {
      await disconnectMeta();
      await refreshWorkspace();
      showNotice('info', 'Disconnected Meta accounts and switched to Sandbox mode.');
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to disconnect.');
    }
  };

  const handleToggleSetting = async (patch: Partial<SchedulerSettings>) => {
    try {
      await updateSettings(patch);
      await refreshWorkspace();
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Could not update setting.');
    }
  };

  const handleCreateAccount = async (name: string) => {
    try {
      const res = await createAccount(name);
      await refreshWorkspace();
      setSelectedAccountId(res.account.id);
      showNotice('success', `Added account workspace "${res.account.name}".`);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Could not create account.');
    }
  };

  const handleUpdateAccount = async (
    id: string,
    patch: Partial<{ name: string; autoPostEnabled: boolean; publishMode: PublishMode }>
  ) => {
    try {
      await updateAccount(id, patch);
      await refreshWorkspace();
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Could not update account.');
    }
  };

  const handleAssignPage = async (accountId: string, pageId: string) => {
    try {
      await assignPageToAccount(accountId, pageId);
      await refreshWorkspace();
      showNotice('success', 'Linked Facebook Page & Instagram Business profile to account.');
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to link Page.');
    }
  };

  const handleDisconnectAccount = async (accountId: string) => {
    try {
      await disconnectAccount(accountId);
      await refreshWorkspace();
      showNotice('info', 'Unlinked Meta Page from account.');
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to unlink account.');
    }
  };

  const handleDeleteAccount = async (accountId: string) => {
    try {
      await deleteAccount(accountId);
      if (selectedAccountId === accountId) {
        setSelectedAccountId('all');
      }
      await refreshWorkspace();
      showNotice('info', 'Removed account workspace and its scheduled posts.');
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to delete account.');
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#090D16] text-slate-300">
        <div className="flex items-center gap-3 text-sm">
          <Loader2 className="h-5 w-5 animate-spin text-indigo-400" />
          <span>Loading SocialFlow workspace...</span>
        </div>
      </div>
    );
  }

  if (!workspace) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#090D16] p-6 text-slate-200">
        <div className="max-w-md rounded-xl border border-slate-800 bg-[#101624] p-6 text-center space-y-4">
          <h2 className="text-base font-semibold text-slate-50">
            Unable to connect to workspace server
          </h2>
          <p className="text-xs text-slate-400">
            {notice?.message || 'The backend API is starting up. Please retry in a moment.'}
          </p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void refreshWorkspace();
            }}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 transition-colors"
          >
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  const { accounts, posts: allPosts, meta, settings, logs: allLogs } = workspace;
  const visiblePosts =
    selectedAccountId === 'all'
      ? allPosts
      : allPosts.filter((p) => p.accountId === selectedAccountId);
  const visibleLogs =
    selectedAccountId === 'all'
      ? allLogs
      : allLogs.filter((l) => l.accountId === selectedAccountId);

  const selectedPost =
    visiblePosts.find((p) => p.id === selectedPostId) ?? visiblePosts[0] ?? null;

  const pendingCount = visiblePosts.filter((p) => p.status === 'pending_approval').length;
  const approvedCount = visiblePosts.filter((p) => p.status === 'approved').length;

  const defaultModalAccountId =
    selectedAccountId !== 'all' ? selectedAccountId : accounts[0]?.id || 'acc_primary';
  const defaultAccountPosts = allPosts.filter((p) => p.accountId === defaultModalAccountId);
  const nextDayNumber =
    defaultAccountPosts.length > 0
      ? Math.max(...defaultAccountPosts.map((p) => p.dayNumber)) + 1
      : 1;

  const maxPostsCapacity =
    selectedAccountId === 'all' ? Math.max(1, accounts.length) * 30 : 30;
  const liveAccountsCount = accounts.filter(
    (a) => a.connected && a.publishMode === 'meta_live'
  ).length;
  const accountMap = new Map(accounts.map((a) => [a.id, a]));
  const nextAutoPost = visiblePosts
    .filter((p) => {
      if (p.status !== 'approved') return false;
      const acc = accountMap.get(p.accountId);
      return !acc || acc.autoPostEnabled;
    })
    .sort(
      (a, b) =>
        new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime() ||
        a.dayNumber - b.dayNumber
    )[0] ?? null;
  const nextDiffMs = nextAutoPost
    ? new Date(nextAutoPost.scheduledAt).getTime() - nowMs
    : null;

  return (
    <div className="flex min-h-screen bg-[#090D16] text-slate-100">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        accounts={accounts}
        posts={allPosts}
        selectedAccountId={selectedAccountId}
        onSelectAccount={(id) => setSelectedAccountId(id)}
        onQuickAddAccount={() => setActiveTab('accounts')}
        pendingCount={pendingCount}
        approvedCount={approvedCount}
        settings={settings}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div className="flex flex-1 flex-col min-w-0">
        <TopBar
          activeTab={activeTab}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          onOpenExcelModal={() => setExcelModalOpen(true)}
          onOpenUploadModal={() => {
            setEditingPost(null);
            setUploadModalOpen(true);
          }}
        />

        <main className="flex-1 px-4 py-5 sm:px-6 space-y-5 max-w-[1600px] w-full mx-auto">
          {notice && (
            <div
              className={`flex items-center justify-between gap-4 rounded-lg border px-4 py-3 text-xs ${
                notice.tone === 'success'
                  ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
                  : notice.tone === 'error'
                    ? 'border-rose-500/40 bg-rose-950/30 text-rose-200'
                    : 'border-slate-700 bg-slate-900/80 text-slate-200'
              }`}
            >
              <span>{notice.message}</span>
              <button
                type="button"
                onClick={() => setNotice(null)}
                className="text-slate-400 hover:text-slate-100 shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {activeTab === 'calendar' && (
            <>
              {/* Quick Horizontal Account Switcher Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-slate-800/80 bg-[#101624] p-1">
                  <button
                    type="button"
                    onClick={() => setSelectedAccountId('all')}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      selectedAccountId === 'all'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    All Accounts ({accounts.length})
                  </button>
                  {accounts.map((acc) => {
                    const active = selectedAccountId === acc.id;
                    const count = allPosts.filter((p) => p.accountId === acc.id).length;
                    return (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => setSelectedAccountId(acc.id)}
                        className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-indigo-600 text-white'
                            : 'text-slate-400 hover:text-slate-100'
                        }`}
                      >
                        {acc.name} ({count}/30)
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => setActiveTab('accounts')}
                  className="text-xs font-medium text-indigo-400 hover:text-indigo-300 whitespace-nowrap"
                >
                  + Manage / Connect Accounts
                </button>
              </div>

              <MetricsBar posts={visiblePosts} maxPostsCapacity={maxPostsCapacity} />

              {/* Workspace Action Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-[#101624] px-4 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={runningNext || approvedCount === 0}
                    onClick={() => void handlePublishNextApproved()}
                    className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    {runningNext ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <SkipForward className="h-3.5 w-3.5" />
                    )}
                    <span>Publish Next Approved ({approvedCount})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleToggleAutoPost()}
                    className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      settings.autoPostEnabled
                        ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300 hover:bg-emerald-950/50'
                        : 'border-slate-700 bg-slate-800/70 text-slate-200 hover:bg-slate-700'
                    }`}
                  >
                    {settings.autoPostEnabled ? (
                      <Pause className="h-3.5 w-3.5" />
                    ) : (
                      <Play className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {settings.autoPostEnabled ? 'Pause Auto-Post' : 'Start Auto-Post'}
                    </span>
                  </button>

                  {pendingCount > 0 && (
                    <button
                      type="button"
                      disabled={approvingAll}
                      onClick={() => void handleApproveAll()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/70 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                    >
                      <CheckCheck className="h-3.5 w-3.5" />
                      <span>Approve All ({pendingCount})</span>
                    </button>
                  )}

                  {visiblePosts.length > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleReset()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 px-3 py-2 text-xs font-medium text-slate-400 hover:bg-slate-800 hover:text-slate-200 transition-colors whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Clear All</span>
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 font-mono tabular-nums">
                  {nextAutoPost && nextDiffMs !== null ? (
                    <span className="inline-flex items-center gap-1.5 text-indigo-300">
                      <Clock className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {!settings.autoPostEnabled
                          ? `Paused · Day ${nextAutoPost.dayNumber}`
                          : nextDiffMs <= 0
                            ? `Day ${nextAutoPost.dayNumber} due now · publishing...`
                            : `Next post: Day ${nextAutoPost.dayNumber} in ${formatCountdown(nextDiffMs)}`}
                      </span>
                    </span>
                  ) : pendingCount > 0 ? (
                    <span className="inline-flex items-center gap-1.5 text-amber-300/90 font-sans">
                      <Clock className="h-3.5 w-3.5 shrink-0" />
                      <span>Approve posts to start countdown</span>
                    </span>
                  ) : null}
                  {((nextAutoPost && nextDiffMs !== null) || pendingCount > 0) && (
                    <span className="text-slate-700" aria-hidden="true">
                      ·
                    </span>
                  )}
                  <span className="font-sans">
                    Live Channels:{' '}
                    <strong className="font-medium text-slate-200">
                      {liveAccountsCount}/{accounts.length}
                    </strong>
                  </span>
                  {settings.lastRunAt && (
                    <>
                      <span className="text-slate-700" aria-hidden="true">
                        ·
                      </span>
                      <span>
                        Last run:{' '}
                        {new Date(settings.lastRunAt).toLocaleString('en-GB', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* 2-Column Split: Calendar Grid + Inspector/Feed Preview */}
              <div className="grid grid-cols-1 gap-5 xl:grid-cols-12 items-start">
                <div className="xl:col-span-7 2xl:col-span-8">
                  <CalendarGrid
                    posts={visiblePosts}
                    accounts={accounts}
                    selectedAccountId={selectedAccountId}
                    selectedPostId={selectedPost?.id ?? null}
                    onSelectPost={(post) => setSelectedPostId(post.id)}
                    onOpenExcelModal={() => setExcelModalOpen(true)}
                    onOpenUploadModal={() => {
                      setEditingPost(null);
                      setUploadModalOpen(true);
                    }}
                  />
                </div>

                <div className="xl:col-span-5 2xl:col-span-4 xl:sticky xl:top-5">
                  <SocialPreviewPanel
                    post={selectedPost}
                    accounts={accounts}
                    autoPostEnabled={settings.autoPostEnabled}
                    busyPostId={busyPostId}
                    onApprove={(post, immediate) => void handleApprove(post, immediate)}
                    onReject={(post) => void handleReject(post)}
                    onPublishNow={(post) => void handlePublishNow(post)}
                    onEdit={(post) => {
                      setEditingPost(post);
                      setUploadModalOpen(true);
                    }}
                    onDelete={(post) => void handleDelete(post)}
                  />
                </div>
              </div>
            </>
          )}

          {activeTab === 'approvals' && (
            <ApprovalQueueView
              posts={visiblePosts}
              accounts={accounts}
              busyPostId={busyPostId}
              approvingAll={approvingAll}
              onApprove={(post, immediate) => void handleApprove(post, immediate)}
              onReject={(post) => void handleReject(post)}
              onEdit={(post) => {
                setEditingPost(post);
                setUploadModalOpen(true);
              }}
              onApproveAll={() => void handleApproveAll()}
              onOpenUpload={() => {
                setEditingPost(null);
                setUploadModalOpen(true);
              }}
            />
          )}

          {activeTab === 'accounts' && (
            <AccountsView
              accounts={accounts}
              posts={allPosts}
              meta={meta}
              settings={settings}
              connecting={connectingMeta}
              onCreateAccount={handleCreateAccount}
              onUpdateAccount={handleUpdateAccount}
              onAssignPage={handleAssignPage}
              onDisconnectAccount={handleDisconnectAccount}
              onDeleteAccount={handleDeleteAccount}
              onConnectMeta={(targetAccId, includeBusiness) =>
                void handleConnectMeta(targetAccId, includeBusiness)
              }
              onDisconnectMeta={() => void handleDisconnectMeta()}
              onToggleSetting={(patch) => void handleToggleSetting(patch)}
            />
          )}

          {activeTab === 'logs' && <PublishLogsView logs={visibleLogs} />}
        </main>
      </div>

      <UploadPostModal
        open={uploadModalOpen}
        editingPost={editingPost}
        accounts={accounts}
        defaultAccountId={defaultModalAccountId}
        defaultDayNumber={nextDayNumber}
        onClose={() => {
          setUploadModalOpen(false);
          setEditingPost(null);
        }}
        onSaved={(savedPost, isEdit) => {
          setSelectedAccountId(savedPost.accountId);
          setSelectedPostId(savedPost.id);
          void refreshWorkspace();
          showNotice(
            'success',
            isEdit
              ? `Updated "Day ${savedPost.dayNumber}: ${savedPost.title}".`
              : `Uploaded "Day ${savedPost.dayNumber}: ${savedPost.title}" for approval.`
          );
        }}
      />

      <ExcelImportModal
        open={excelModalOpen}
        accounts={accounts}
        defaultAccountId={defaultModalAccountId}
        onClose={() => setExcelModalOpen(false)}
        onImported={(importedAccountId, importedCount, publishedNow) => {
          setSelectedAccountId(importedAccountId);
          void refreshWorkspace();
          const accName =
            accounts.find((a) => a.id === importedAccountId)?.name || 'account';
          showNotice(
            'success',
            `Imported ${importedCount} post(s) into ${accName}${
              publishedNow > 0
                ? ` and auto-published ${publishedNow} due post(s)`
                : ' — ready in Approval Queue'
            }.`
          );
        }}
      />
    </div>
  );
}
