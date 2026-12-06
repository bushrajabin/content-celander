import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  MetaConnectionRecord,
  MetaPageRecord,
  PostItem,
  PublicMetaStatus,
  PublicSocialAccount,
  PublishLogEntry,
  SchedulerSettings,
  SocialAccountRecord,
  WorkspaceData,
} from './types.ts';

const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'workspace.json');
export const UPLOADS_DIR = process.env.UPLOADS_DIR
  ? path.resolve(process.env.UPLOADS_DIR)
  : path.resolve(process.cwd(), 'uploads');
export const GENERATED_IMAGES_DIR = path.resolve(process.cwd(), 'src', 'assets', 'images');
export const MAX_CAMPAIGN_POSTS = 30;

function createDefaultAccount(): SocialAccountRecord {
  return {
    id: 'acc_primary',
    name: 'Account 1',
    connected: false,
    publishMode: 'sandbox',
    autoPostEnabled: true,
    createdAt: new Date().toISOString(),
  };
}

function createDefaultWorkspace(): WorkspaceData {
  return {
    accounts: [createDefaultAccount()],
    posts: [],
    meta: {
      connected: false,
      pages: [],
      selectedPageId: null,
    },
    settings: {
      autoPostEnabled: true,
      autoPublishOnApprove: true,
      publishMode: 'sandbox',
      simulateFailures: false,
      defaultPostTime: '11:00',
    },
    logs: [],
  };
}

class WorkspaceStore {
  private data: WorkspaceData;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor() {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    this.data = this.loadFromDisk();
  }

  private loadFromDisk(): WorkspaceData {
    try {
      if (fs.existsSync(DATA_FILE)) {
        const raw = fs.readFileSync(DATA_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<WorkspaceData>;
        if (Array.isArray(parsed.posts) && parsed.settings && parsed.meta) {
          const accounts =
            Array.isArray(parsed.accounts) && parsed.accounts.length > 0
              ? parsed.accounts
              : [createDefaultAccount()];
          const fallbackAccountId = accounts[0].id;
          const migratedPosts = parsed.posts.map((p) => ({
            ...p,
            accountId: p.accountId || fallbackAccountId,
          }));
          const migratedLogs = (Array.isArray(parsed.logs) ? parsed.logs : []).map((l) => ({
            ...l,
            accountId: l.accountId || fallbackAccountId,
            accountName: l.accountName || accounts[0].name,
          }));

          return {
            accounts,
            posts: migratedPosts,
            meta: parsed.meta,
            settings: parsed.settings,
            logs: migratedLogs,
          };
        }
      }
    } catch (err) {
      console.error('Failed to read workspace.json, initializing fresh store:', err);
    }

    const fresh = createDefaultWorkspace();
    this.persistSync(fresh);
    return fresh;
  }

  private persistSync(snapshot: WorkspaceData) {
    const tmpFile = `${DATA_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(snapshot, null, 2), 'utf-8');
    fs.renameSync(tmpFile, DATA_FILE);
  }

  async save(): Promise<void> {
    const snapshot = JSON.stringify(this.data, null, 2);
    this.writeQueue = this.writeQueue.then(async () => {
      const tmpFile = `${DATA_FILE}.tmp`;
      await fs.promises.writeFile(tmpFile, snapshot, 'utf-8');
      await fs.promises.rename(tmpFile, DATA_FILE);
    });
    return this.writeQueue;
  }

  // --- Accounts ---
  getAccounts(): SocialAccountRecord[] {
    return this.data.accounts;
  }

  getAccount(id: string): SocialAccountRecord | undefined {
    return this.data.accounts.find((a) => a.id === id);
  }

  getPublicAccounts(): PublicSocialAccount[] {
    return this.data.accounts.map((a) => ({
      id: a.id,
      name: a.name,
      connected: a.connected,
      publishMode: a.publishMode,
      metaUserName: a.metaUserName,
      pageId: a.pageId,
      pageName: a.pageName,
      pagePictureUrl: a.pagePictureUrl,
      igAccountId: a.igAccountId,
      igUsername: a.igUsername,
      igProfilePic: a.igProfilePic,
      tokenExpiresAt: a.tokenExpiresAt,
      connectedAt: a.connectedAt,
      autoPostEnabled: a.autoPostEnabled,
      createdAt: a.createdAt,
    }));
  }

  async createAccount(name: string): Promise<SocialAccountRecord> {
    const cleanName = name.trim() || `Account ${this.data.accounts.length + 1}`;
    const account: SocialAccountRecord = {
      id: `acc_${crypto.randomUUID().slice(0, 8)}`,
      name: cleanName,
      connected: false,
      publishMode: 'sandbox',
      autoPostEnabled: true,
      createdAt: new Date().toISOString(),
    };
    this.data.accounts.push(account);
    await this.save();
    return account;
  }

  async updateAccount(
    id: string,
    patch: Partial<SocialAccountRecord>
  ): Promise<SocialAccountRecord | null> {
    const idx = this.data.accounts.findIndex((a) => a.id === id);
    if (idx === -1) return null;
    this.data.accounts[idx] = { ...this.data.accounts[idx], ...patch };
    await this.save();
    return this.data.accounts[idx];
  }

  async deleteAccount(id: string): Promise<boolean> {
    if (this.data.accounts.length <= 1) {
      throw new Error('At least one account workspace must remain active.');
    }
    const prevLen = this.data.accounts.length;
    this.data.accounts = this.data.accounts.filter((a) => a.id !== id);
    if (this.data.accounts.length === prevLen) return false;
    this.data.posts = this.data.posts.filter((p) => p.accountId !== id);
    this.data.logs = this.data.logs.filter((l) => l.accountId !== id);
    await this.save();
    return true;
  }

  async linkMetaPagesToAccounts(params: {
    userId: string;
    userName: string;
    tokenExpiresAt: number;
    pages: MetaPageRecord[];
    targetAccountId?: string;
  }): Promise<void> {
    const { userId, userName, tokenExpiresAt, pages, targetAccountId } = params;
    const nowIso = new Date().toISOString();

    if (targetAccountId && pages.length > 0) {
      const target = this.getAccount(targetAccountId);
      if (target) {
        const primaryPage =
          pages.find((p) => Boolean(p.igAccountId)) || pages[0];
        await this.updateAccount(target.id, {
          name: primaryPage.igUsername
            ? `@${primaryPage.igUsername}`
            : primaryPage.pageName,
          connected: true,
          publishMode: 'meta_live',
          metaUserId: userId,
          metaUserName: userName,
          pageId: primaryPage.pageId,
          pageName: primaryPage.pageName,
          pagePictureUrl: primaryPage.pagePictureUrl,
          pageAccessToken: primaryPage.pageAccessToken,
          igAccountId: primaryPage.igAccountId,
          igUsername: primaryPage.igUsername,
          igProfilePic: primaryPage.igProfilePic,
          tokenExpiresAt,
          connectedAt: nowIso,
        });
      }
    }

    // Also upsert every returned Facebook Page + IG Business Account as its own workspace account
    for (const page of pages) {
      const existingByPage = this.data.accounts.find((a) => a.pageId === page.pageId);
      const displayName = page.igUsername ? `@${page.igUsername}` : page.pageName;

      if (existingByPage) {
        Object.assign(existingByPage, {
          name: displayName,
          connected: true,
          publishMode: 'meta_live',
          metaUserId: userId,
          metaUserName: userName,
          pageId: page.pageId,
          pageName: page.pageName,
          pagePictureUrl: page.pagePictureUrl,
          pageAccessToken: page.pageAccessToken,
          igAccountId: page.igAccountId,
          igUsername: page.igUsername,
          igProfilePic: page.igProfilePic,
          tokenExpiresAt,
          connectedAt: nowIso,
        });
      } else {
        // If an unconnected starter "Account 1" has 0 posts and no page yet, reuse it cleanly
        const emptyStarter = this.data.accounts.find(
          (a) =>
            !a.connected &&
            !a.pageId &&
            !this.data.posts.some((p) => p.accountId === a.id)
        );
        if (emptyStarter && !targetAccountId) {
          Object.assign(emptyStarter, {
            name: displayName,
            connected: true,
            publishMode: 'meta_live',
            metaUserId: userId,
            metaUserName: userName,
            pageId: page.pageId,
            pageName: page.pageName,
            pagePictureUrl: page.pagePictureUrl,
            pageAccessToken: page.pageAccessToken,
            igAccountId: page.igAccountId,
            igUsername: page.igUsername,
            igProfilePic: page.igProfilePic,
            tokenExpiresAt,
            connectedAt: nowIso,
          });
        } else if (!targetAccountId || page.pageId !== this.getAccount(targetAccountId)?.pageId) {
          this.data.accounts.push({
            id: `acc_${crypto.randomUUID().slice(0, 8)}`,
            name: displayName,
            connected: true,
            publishMode: 'meta_live',
            metaUserId: userId,
            metaUserName: userName,
            pageId: page.pageId,
            pageName: page.pageName,
            pagePictureUrl: page.pagePictureUrl,
            pageAccessToken: page.pageAccessToken,
            igAccountId: page.igAccountId,
            igUsername: page.igUsername,
            igProfilePic: page.igProfilePic,
            tokenExpiresAt,
            connectedAt: nowIso,
            autoPostEnabled: true,
            createdAt: nowIso,
          });
        }
      }
    }

    await this.save();
  }

  async assignPageToAccount(accountId: string, pageId: string): Promise<SocialAccountRecord> {
    const account = this.getAccount(accountId);
    if (!account) throw new Error('Target account not found.');
    const page = this.data.meta.pages.find((p) => p.pageId === pageId);
    if (!page) throw new Error('Facebook Page not found in connected Meta session.');

    const updated = await this.updateAccount(accountId, {
      name: page.igUsername ? `@${page.igUsername}` : page.pageName,
      connected: true,
      publishMode: 'meta_live',
      metaUserId: this.data.meta.userId,
      metaUserName: this.data.meta.userName,
      pageId: page.pageId,
      pageName: page.pageName,
      pagePictureUrl: page.pagePictureUrl,
      pageAccessToken: page.pageAccessToken,
      igAccountId: page.igAccountId,
      igUsername: page.igUsername,
      igProfilePic: page.igProfilePic,
      tokenExpiresAt: this.data.meta.tokenExpiresAt,
      connectedAt: new Date().toISOString(),
    });
    return updated!;
  }

  async disconnectAccount(accountId: string): Promise<SocialAccountRecord | null> {
    return this.updateAccount(accountId, {
      connected: false,
      publishMode: 'sandbox',
      metaUserId: undefined,
      metaUserName: undefined,
      pageId: undefined,
      pageName: undefined,
      pagePictureUrl: undefined,
      pageAccessToken: undefined,
      igAccountId: undefined,
      igUsername: undefined,
      igProfilePic: undefined,
      tokenExpiresAt: undefined,
      connectedAt: undefined,
    });
  }

  // --- Posts (per-account 30-post limit) ---
  getPosts(accountId?: string): PostItem[] {
    if (!accountId || accountId === 'all') {
      return this.data.posts;
    }
    return this.data.posts.filter((p) => p.accountId === accountId);
  }

  getPost(id: string): PostItem | undefined {
    return this.data.posts.find((p) => p.id === id);
  }

  async addPost(post: PostItem): Promise<PostItem> {
    const accountPosts = this.getPosts(post.accountId);
    if (accountPosts.length >= MAX_CAMPAIGN_POSTS) {
      throw new Error(
        `This account already has ${MAX_CAMPAIGN_POSTS} posts (max per account). Delete a post or clear this account's calendar first.`
      );
    }
    this.data.posts.push(post);
    this.data.posts.sort(
      (a, b) => a.dayNumber - b.dayNumber || a.scheduledAt.localeCompare(b.scheduledAt)
    );
    await this.save();
    return post;
  }

  async bulkAddPosts(
    accountId: string,
    posts: PostItem[],
    replaceExisting: boolean
  ): Promise<PostItem[]> {
    const existingForAccount = this.getPosts(accountId);
    const currentCount = replaceExisting ? 0 : existingForAccount.length;
    if (currentCount + posts.length > MAX_CAMPAIGN_POSTS) {
      throw new Error(
        `Each account holds up to ${MAX_CAMPAIGN_POSTS} posts. You tried to import ${posts.length} posts on top of ${currentCount} existing posts for this account. Enable "Replace existing account calendar" or trim to ${MAX_CAMPAIGN_POSTS} rows.`
      );
    }

    if (replaceExisting) {
      this.data.posts = this.data.posts.filter((p) => p.accountId !== accountId);
    }
    this.data.posts.push(...posts);
    this.data.posts.sort(
      (a, b) => a.dayNumber - b.dayNumber || a.scheduledAt.localeCompare(b.scheduledAt)
    );
    await this.save();
    return this.getPosts(accountId);
  }

  async updatePost(id: string, patch: Partial<PostItem>): Promise<PostItem | null> {
    const idx = this.data.posts.findIndex((p) => p.id === id);
    if (idx === -1) return null;
    this.data.posts[idx] = {
      ...this.data.posts[idx],
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    await this.save();
    return this.data.posts[idx];
  }

  async deletePost(id: string): Promise<boolean> {
    const prevLen = this.data.posts.length;
    this.data.posts = this.data.posts.filter((p) => p.id !== id);
    if (this.data.posts.length === prevLen) return false;
    await this.save();
    return true;
  }

  async resetCampaign(accountId?: string): Promise<void> {
    if (accountId && accountId !== 'all') {
      this.data.posts = this.data.posts.filter((p) => p.accountId !== accountId);
      this.data.logs = this.data.logs.filter((l) => l.accountId !== accountId);
    } else {
      this.data.posts = [];
      this.data.logs = [];
      this.data.settings.lastRunAt = undefined;
    }
    await this.save();
  }

  // --- Meta Session ---
  getMetaRecord(): MetaConnectionRecord {
    return this.data.meta;
  }

  async setMetaRecord(meta: MetaConnectionRecord): Promise<void> {
    // Merge newly fetched pages with any previously saved pages from other Meta logins
    const mergedPages = [...this.data.meta.pages];
    for (const incoming of meta.pages) {
      const idx = mergedPages.findIndex((p) => p.pageId === incoming.pageId);
      if (idx >= 0) {
        mergedPages[idx] = incoming;
      } else {
        mergedPages.push(incoming);
      }
    }

    this.data.meta = meta.connected
      ? {
          ...meta,
          pages: mergedPages,
        }
      : {
          connected: false,
          pages: [],
          selectedPageId: null,
        };

    if (this.data.meta.connected && this.data.meta.selectedPageId) {
      this.data.settings.publishMode = 'meta_live';
    } else if (!this.data.meta.connected) {
      this.data.settings.publishMode = 'sandbox';
    }
    await this.save();
  }

  getPublicMetaStatus(metaAppConfigured: boolean, callbackUrl: string): PublicMetaStatus {
    return {
      metaAppConfigured,
      callbackUrl,
      connected: this.data.meta.connected,
      userName: this.data.meta.userName,
      tokenExpiresAt: this.data.meta.tokenExpiresAt,
      connectedAt: this.data.meta.connectedAt,
      selectedPageId: this.data.meta.selectedPageId,
      grantedPermissions: this.data.meta.grantedPermissions,
      diagnosticNote: this.data.meta.diagnosticNote,
      pages: this.data.meta.pages.map((p) => ({
        pageId: p.pageId,
        pageName: p.pageName,
        pagePictureUrl: p.pagePictureUrl,
        igAccountId: p.igAccountId,
        igUsername: p.igUsername,
        igProfilePic: p.igProfilePic,
      })),
    };
  }

  getSettings(): SchedulerSettings {
    return this.data.settings;
  }

  async updateSettings(patch: Partial<SchedulerSettings>): Promise<SchedulerSettings> {
    this.data.settings = { ...this.data.settings, ...patch };
    await this.save();
    return this.data.settings;
  }

  getLogs(accountId?: string): PublishLogEntry[] {
    if (!accountId || accountId === 'all') {
      return this.data.logs;
    }
    return this.data.logs.filter((l) => l.accountId === accountId);
  }

  async appendLog(entry: PublishLogEntry): Promise<void> {
    this.data.logs.unshift(entry);
    if (this.data.logs.length > 300) {
      this.data.logs = this.data.logs.slice(0, 300);
    }
    this.data.settings.lastRunAt = entry.timestamp;
    await this.save();
  }
}

export const workspaceStore = new WorkspaceStore();
