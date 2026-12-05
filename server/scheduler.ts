import { publishToFacebookPage, publishToInstagramBusiness } from './metaApi.ts';
import { workspaceStore } from './store.ts';
import type { PostItem, PublishLogEntry } from './types.ts';

const activePostLocks = new Set<string>();
let schedulerTimer: ReturnType<typeof setInterval> | null = null;
let tickInFlight = false;

function formatFullCaption(post: PostItem): string {
  const tags = post.hashtags.trim();
  return tags ? `${post.caption.trim()}\n\n${tags}` : post.caption.trim();
}

export async function executePublishForPost(
  postId: string,
  trigger: PublishLogEntry['trigger']
): Promise<{ post: PostItem; log: PublishLogEntry }> {
  if (activePostLocks.has(postId)) {
    throw new Error('This post is currently being published.');
  }

  const post = workspaceStore.getPost(postId);
  if (!post) {
    throw new Error('Post not found.');
  }

  if (post.status !== 'approved' && post.status !== 'failed') {
    throw new Error(
      `Post must be approved before publishing (current status: ${post.status.replace('_', ' ')}).`
    );
  }

  const account = workspaceStore.getAccount(post.accountId);
  const accountName = account?.name || 'Primary Account';

  activePostLocks.add(postId);
  try {
    const settings = workspaceStore.getSettings();
    const useLiveMeta =
      Boolean(account?.connected) &&
      Boolean(account?.pageId) &&
      Boolean(account?.pageAccessToken) &&
      account?.publishMode === 'meta_live' &&
      settings.publishMode !== 'sandbox';

    const fullCaption = formatFullCaption(post);
    const nowIso = new Date().toISOString();

    if (useLiveMeta && account && account.pageId && account.pageAccessToken) {
      let facebookPostId: string | undefined;
      let instagramMediaId: string | undefined;

      if (post.platform === 'facebook' || post.platform === 'both') {
        const fbRes = await publishToFacebookPage({
          pageId: account.pageId,
          pageAccessToken: account.pageAccessToken,
          imageUrl: post.imageUrl,
          caption: fullCaption,
        });
        facebookPostId = fbRes.id;
      }

      if (post.platform === 'instagram' || post.platform === 'both') {
        if (!account.igAccountId) {
          throw new Error(
            `Account "${accountName}" (${account.pageName || 'Facebook Page'}) does not have a linked Instagram Business Account.`
          );
        }
        const igRes = await publishToInstagramBusiness({
          igAccountId: account.igAccountId,
          pageAccessToken: account.pageAccessToken,
          imageUrl: post.imageUrl,
          caption: fullCaption,
        });
        instagramMediaId = igRes.id;
      }

      const updated = await workspaceStore.updatePost(post.id, {
        status: 'posted',
        postedAt: nowIso,
        facebookPostId,
        instagramMediaId,
        lastError: undefined,
      });

      const log: PublishLogEntry = {
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        accountId: post.accountId,
        accountName,
        postId: post.id,
        postTitle: post.title,
        dayNumber: post.dayNumber,
        platform: post.platform,
        mode: 'meta_live',
        trigger,
        status: 'posted',
        facebookPostId,
        instagramMediaId,
        message: `Published to ${accountName} via Meta Graph API.`,
        timestamp: nowIso,
      };
      await workspaceStore.appendLog(log);
      return { post: updated!, log };
    }

    // Sandbox Preview Publishing Mode
    await new Promise((resolve) => setTimeout(resolve, 400));

    if (settings.simulateFailures && Math.random() < 0.1) {
      const errMsg = `Simulated Meta API rate-limit for ${accountName} (10% test mode). Click Retry to republish.`;
      await workspaceStore.updatePost(post.id, {
        status: 'failed',
        lastError: errMsg,
      });
      const failLog: PublishLogEntry = {
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        accountId: post.accountId,
        accountName,
        postId: post.id,
        postTitle: post.title,
        dayNumber: post.dayNumber,
        platform: post.platform,
        mode: 'sandbox',
        trigger,
        status: 'failed',
        message: errMsg,
        timestamp: nowIso,
      };
      await workspaceStore.appendLog(failLog);
      throw new Error(errMsg);
    }

    const fbId =
      post.platform === 'facebook' || post.platform === 'both'
        ? `fb_sbx_${Date.now().toString(36)}`
        : undefined;
    const igId =
      post.platform === 'instagram' || post.platform === 'both'
        ? `ig_sbx_${Date.now().toString(36)}`
        : undefined;

    const updated = await workspaceStore.updatePost(post.id, {
      status: 'posted',
      postedAt: nowIso,
      facebookPostId: fbId,
      instagramMediaId: igId,
      lastError: undefined,
    });

    const log: PublishLogEntry = {
      id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      accountId: post.accountId,
      accountName,
      postId: post.id,
      postTitle: post.title,
      dayNumber: post.dayNumber,
      platform: post.platform,
      mode: 'sandbox',
      trigger,
      status: 'posted',
      facebookPostId: fbId,
      instagramMediaId: igId,
      message: `Auto-published for ${accountName} in Sandbox Mode (${post.platform}).`,
      timestamp: nowIso,
    };
    await workspaceStore.appendLog(log);
    return { post: updated!, log };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Unknown publishing error';
    const current = workspaceStore.getPost(postId);
    if (current && current.status !== 'posted') {
      await workspaceStore.updatePost(postId, {
        status: 'failed',
        lastError: errMsg,
      });
      await workspaceStore.appendLog({
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        accountId: post.accountId,
        accountName,
        postId,
        postTitle: current.title,
        dayNumber: current.dayNumber,
        platform: current.platform,
        mode: account?.connected && account?.publishMode === 'meta_live' ? 'meta_live' : 'sandbox',
        trigger,
        status: 'failed',
        message: errMsg,
        timestamp: new Date().toISOString(),
      });
    }
    throw err;
  } finally {
    activePostLocks.delete(postId);
  }
}

export async function runDueAutoPostsTick(): Promise<number> {
  if (tickInFlight) return 0;
  const settings = workspaceStore.getSettings();
  if (!settings.autoPostEnabled) return 0;

  tickInFlight = true;
  let publishedCount = 0;
  try {
    const now = Date.now();
    const accountsById = new Map(workspaceStore.getAccounts().map((a) => [a.id, a]));
    const duePosts = workspaceStore
      .getPosts()
      .filter((p) => {
        if (p.status !== 'approved') return false;
        const acc = accountsById.get(p.accountId);
        if (acc && !acc.autoPostEnabled) return false;
        return new Date(p.scheduledAt).getTime() <= now;
      })
      .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));

    for (const post of duePosts) {
      try {
        await executePublishForPost(post.id, 'auto_scheduler');
        publishedCount++;
      } catch (err) {
        console.error(`Auto-scheduler failed for ${post.id}:`, err);
      }
    }
  } finally {
    tickInFlight = false;
  }
  return publishedCount;
}

export async function publishNextApprovedPost(accountId?: string): Promise<{
  post: PostItem;
  log: PublishLogEntry;
} | null> {
  const nextApproved = workspaceStore
    .getPosts(accountId)
    .filter((p) => p.status === 'approved')
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt) || a.dayNumber - b.dayNumber)[0];

  if (!nextApproved) {
    return null;
  }
  return executePublishForPost(nextApproved.id, 'queue_runner');
}

export function startBackendScheduler() {
  if (schedulerTimer) return;
  schedulerTimer = setInterval(() => {
    void runDueAutoPostsTick();
  }, 10_000);
  setTimeout(() => {
    void runDueAutoPostsTick();
  }, 2000);
}
