import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { buildSampleTemplateWorkbook, parseSpreadsheetBuffer } from './server/excelImport.ts';
import {
  buildMetaAuthorizationUrl,
  exchangeMetaCodeForLongLivedToken,
  fetchMetaUserAndPages,
  getMetaCallbackUrl,
  isMetaAppConfigured,
  signOAuthState,
  verifyOAuthState,
} from './server/metaApi.ts';
import {
  executePublishForPost,
  publishNextApprovedPost,
  runDueAutoPostsTick,
  startBackendScheduler,
} from './server/scheduler.ts';
import { GENERATED_IMAGES_DIR, UPLOADS_DIR, workspaceStore } from './server/store.ts';
import type { PostItem, SocialPlatform } from './server/types.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const uploadStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    cb(null, UPLOADS_DIR);
  },
  filename: (_req, file, cb) => {
    const extMap: Record<string, string> = {
      'image/jpeg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
      'image/gif': '.gif',
    };
    const safeExt = extMap[file.mimetype] || '.jpg';
    cb(null, `poster_${crypto.randomUUID()}${safeExt}`);
  },
});

const upload = multer({
  storage: uploadStorage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_IMAGE_MIMES.has(file.mimetype)) {
      cb(new Error('Only JPG, PNG, WEBP, and GIF poster images are allowed.'));
      return;
    }
    cb(null, true);
  },
});

const sheetUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const name = file.originalname.toLowerCase();
    if (!name.endsWith('.xlsx') && !name.endsWith('.csv')) {
      cb(new Error('Only .xlsx and .csv spreadsheet files are supported.'));
      return;
    }
    cb(null, true);
  },
});

function isValidPlatform(val: unknown): val is SocialPlatform {
  return val === 'instagram' || val === 'facebook' || val === 'both';
}

function sanitizeImageUrl(url: unknown): string {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/uploads/') || trimmed.startsWith('/src/assets/images/')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed;
    }
  } catch {
    return '';
  }
  return '';
}

function resolveValidAccountId(requestedId: unknown): string {
  const accounts = workspaceStore.getAccounts();
  if (typeof requestedId === 'string' && accounts.some((a) => a.id === requestedId)) {
    return requestedId;
  }
  return accounts[0].id;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '5mb' }));

  app.use('/uploads', express.static(UPLOADS_DIR));
  app.use('/src/assets/images', express.static(GENERATED_IMAGES_DIR));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, time: new Date().toISOString() });
  });

  // Workspace snapshot endpoint (tokens are stripped before response)
  app.get('/api/workspace', (_req, res) => {
    res.json({
      accounts: workspaceStore.getPublicAccounts(),
      posts: workspaceStore.getPosts(),
      meta: workspaceStore.getPublicMetaStatus(isMetaAppConfigured(), getMetaCallbackUrl()),
      settings: workspaceStore.getSettings(),
      logs: workspaceStore.getLogs(),
    });
  });

  // --- Multi-Account Management ---
  app.post('/api/accounts', async (req, res) => {
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name : '';
      const account = await workspaceStore.createAccount(name);
      res.status(201).json({
        account: workspaceStore.getPublicAccounts().find((a) => a.id === account.id),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to create account.',
      });
    }
  });

  app.patch('/api/accounts/:id', async (req, res) => {
    const { id } = req.params;
    const body = req.body as Record<string, unknown>;
    const patch: Record<string, unknown> = {};

    if (typeof body.name === 'string' && body.name.trim()) {
      patch.name = body.name.trim();
    }
    if (typeof body.autoPostEnabled === 'boolean') {
      patch.autoPostEnabled = body.autoPostEnabled;
    }
    if (body.publishMode === 'meta_live' || body.publishMode === 'sandbox') {
      const acc = workspaceStore.getAccount(id);
      if (body.publishMode === 'meta_live' && !acc?.connected) {
        res.status(400).json({ error: 'Connect a Facebook Page / Instagram account first.' });
        return;
      }
      patch.publishMode = body.publishMode;
    }

    const updated = await workspaceStore.updateAccount(id, patch);
    if (!updated) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    res.json({
      account: workspaceStore.getPublicAccounts().find((a) => a.id === id),
    });
  });

  app.post('/api/accounts/:id/assign-page', async (req, res) => {
    try {
      const pageId = typeof req.body?.pageId === 'string' ? req.body.pageId : '';
      await workspaceStore.assignPageToAccount(req.params.id, pageId);
      res.json({
        accounts: workspaceStore.getPublicAccounts(),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to link Facebook Page.',
      });
    }
  });

  app.post('/api/accounts/:id/disconnect', async (req, res) => {
    const updated = await workspaceStore.disconnectAccount(req.params.id);
    if (!updated) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    res.json({ accounts: workspaceStore.getPublicAccounts() });
  });

  app.delete('/api/accounts/:id', async (req, res) => {
    try {
      const deleted = await workspaceStore.deleteAccount(req.params.id);
      if (!deleted) {
        res.status(404).json({ error: 'Account not found.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Could not delete account.',
      });
    }
  });

  // Upload poster creative
  app.post('/api/upload', upload.single('poster'), (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: 'No poster image file uploaded.' });
      return;
    }
    res.json({
      imageUrl: `/uploads/${req.file.filename}`,
      fileName: req.file.originalname,
    });
  });

  // Download sample Excel (.xlsx) template
  app.get('/api/import/template.xlsx', async (_req, res) => {
    try {
      const buffer = await buildSampleTemplateWorkbook();
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="socialflow_content_template.xlsx"'
      );
      res.send(buffer);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to generate sample template.',
      });
    }
  });

  // Bulk upload poster images for matching against Excel rows
  app.post('/api/import/bulk-images', upload.array('posters', 60), (req, res) => {
    const files = (req.files as Express.Multer.File[] | undefined) || [];
    if (files.length === 0) {
      res.status(400).json({ error: 'No poster images were uploaded.' });
      return;
    }
    const mapped = files.map((file) => ({
      originalName: file.originalname,
      imageUrl: `/uploads/${file.filename}`,
    }));
    res.json({ files: mapped });
  });

  // Parse & preview uploaded Excel (.xlsx) or CSV spreadsheet for a target account
  app.post('/api/import/preview', sheetUpload.single('sheet'), async (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: 'Please select an .xlsx or .csv file to upload.' });
      return;
    }
    try {
      const accountId = resolveValidAccountId(req.body?.accountId);
      const existingPosts = workspaceStore.getPosts(accountId);
      const replaceExisting = req.body?.replaceExisting === 'true';
      const startingDay =
        replaceExisting || existingPosts.length === 0
          ? 1
          : Math.max(...existingPosts.map((p) => p.dayNumber)) + 1;

      const rawTz = Number(req.body?.tzOffsetMinutes);
      const tzOffsetMinutes = Number.isFinite(rawTz) ? rawTz : undefined;

      const preview = await parseSpreadsheetBuffer(
        req.file.buffer,
        req.file.originalname,
        startingDay,
        tzOffsetMinutes
      );
      res.json(preview);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to parse spreadsheet.',
      });
    }
  });

  // Commit parsed spreadsheet rows into a target account's calendar
  app.post('/api/import/commit', async (req, res) => {
    try {
      const body = req.body as {
        accountId?: string;
        rows?: Array<Record<string, unknown>>;
        replaceExisting?: boolean;
        autoApprove?: boolean;
        autoPublishOnApprove?: boolean;
      };
      const rawRows = Array.isArray(body.rows) ? body.rows : [];
      if (rawRows.length === 0) {
        res.status(400).json({ error: 'No rows provided to import.' });
        return;
      }

      const accountId = resolveValidAccountId(body.accountId);
      const replaceExisting = Boolean(body.replaceExisting);
      const autoApprove = Boolean(body.autoApprove);
      const autoPublishOnApprove = body.autoPublishOnApprove !== false;
      const nowIso = new Date().toISOString();

      const itemsToInsert: PostItem[] = [];
      for (let i = 0; i < rawRows.length; i++) {
        const row = rawRows[i];
        const title = typeof row.title === 'string' ? row.title.trim() : '';
        const caption = typeof row.caption === 'string' ? row.caption.trim() : '';
        if (!title || !caption) continue;

        const dayNumRaw = Number(row.dayNumber);
        const dayNumber =
          Number.isFinite(dayNumRaw) && dayNumRaw >= 1 ? Math.floor(dayNumRaw) : i + 1;

        const parsedDate =
          typeof row.scheduledAt === 'string' ? new Date(row.scheduledAt) : new Date();
        const scheduledAt = Number.isNaN(parsedDate.getTime())
          ? nowIso
          : parsedDate.toISOString();

        itemsToInsert.push({
          id: `post_xl_${crypto.randomUUID().slice(0, 8)}`,
          accountId,
          dayNumber,
          title,
          caption,
          hashtags: typeof row.hashtags === 'string' ? row.hashtags.trim() : '',
          platform: isValidPlatform(row.platform) ? row.platform : 'both',
          language:
            typeof row.language === 'string' && row.language.trim()
              ? row.language.trim()
              : 'English',
          imageUrl: sanitizeImageUrl(row.imageUrl),
          posterFileName:
            typeof row.posterFileName === 'string' ? row.posterFileName.trim() : '',
          scheduledAt,
          status: autoApprove ? 'approved' : 'pending_approval',
          approvedAt: autoApprove ? nowIso : undefined,
          approvedBy: autoApprove ? 'Excel Bulk Import' : undefined,
          autoPublishOnApprove,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }

      if (itemsToInsert.length === 0) {
        res.status(400).json({ error: 'No valid rows found to import.' });
        return;
      }

      await workspaceStore.bulkAddPosts(accountId, itemsToInsert, replaceExisting);
      let publishedNow = 0;
      if (autoApprove) {
        publishedNow = await runDueAutoPostsTick();
      }

      res.status(201).json({
        accountId,
        importedCount: itemsToInsert.length,
        publishedNow,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Bulk import failed.';
      res.status(msg.includes('holds up to') ? 400 : 500).json({ error: msg });
    }
  });

  // Create new scheduled post for a target account
  app.post('/api/posts', async (req, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const accountId = resolveValidAccountId(body.accountId);
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      const caption = typeof body.caption === 'string' ? body.caption.trim() : '';
      const hashtags = typeof body.hashtags === 'string' ? body.hashtags.trim() : '';
      const language =
        typeof body.language === 'string' && body.language.trim() ? body.language.trim() : 'English';
      const platform = isValidPlatform(body.platform) ? body.platform : 'both';
      const imageUrl = sanitizeImageUrl(body.imageUrl);
      const posterFileName =
        typeof body.posterFileName === 'string' ? body.posterFileName.trim() : '';
      const scheduledAtRaw =
        typeof body.scheduledAt === 'string' && body.scheduledAt.trim()
          ? body.scheduledAt.trim()
          : new Date().toISOString();
      const autoPublishOnApprove = body.autoPublishOnApprove !== false;

      if (!title || !caption) {
        res.status(400).json({ error: 'Post title and caption are required.' });
        return;
      }

      const parsedDate = new Date(scheduledAtRaw);
      if (Number.isNaN(parsedDate.getTime())) {
        res.status(400).json({ error: 'Invalid schedule date/time.' });
        return;
      }

      const existingPosts = workspaceStore.getPosts(accountId);
      const requestedDay = Number(body.dayNumber);
      const dayNumber =
        Number.isFinite(requestedDay) && requestedDay >= 1
          ? Math.floor(requestedDay)
          : existingPosts.length > 0
            ? Math.max(...existingPosts.map((p) => p.dayNumber)) + 1
            : 1;

      const nowIso = new Date().toISOString();
      const newPost: PostItem = {
        id: `post_${crypto.randomUUID().slice(0, 8)}`,
        accountId,
        dayNumber,
        title,
        caption,
        hashtags,
        platform,
        language,
        imageUrl,
        posterFileName,
        scheduledAt: parsedDate.toISOString(),
        status: 'pending_approval',
        autoPublishOnApprove,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await workspaceStore.addPost(newPost);
      res.status(201).json({ post: newPost });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create post.';
      res.status(msg.includes('already has') ? 400 : 500).json({ error: msg });
    }
  });

  // Update post fields
  app.patch('/api/posts/:id', async (req, res) => {
    const { id } = req.params;
    const existing = workspaceStore.getPost(id);
    if (!existing) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const patch: Partial<PostItem> = {};

    if (typeof body.accountId === 'string') {
      patch.accountId = resolveValidAccountId(body.accountId);
    }
    if (typeof body.title === 'string' && body.title.trim()) {
      patch.title = body.title.trim();
    }
    if (typeof body.caption === 'string') {
      patch.caption = body.caption.trim();
    }
    if (typeof body.hashtags === 'string') {
      patch.hashtags = body.hashtags.trim();
    }
    if (typeof body.language === 'string' && body.language.trim()) {
      patch.language = body.language.trim();
    }
    if (isValidPlatform(body.platform)) {
      patch.platform = body.platform;
    }
    if (typeof body.imageUrl === 'string') {
      patch.imageUrl = sanitizeImageUrl(body.imageUrl);
    }
    if (typeof body.posterFileName === 'string') {
      patch.posterFileName = body.posterFileName.trim();
    }
    if (typeof body.scheduledAt === 'string' && !Number.isNaN(Date.parse(body.scheduledAt))) {
      patch.scheduledAt = new Date(body.scheduledAt).toISOString();
    }
    if (typeof body.autoPublishOnApprove === 'boolean') {
      patch.autoPublishOnApprove = body.autoPublishOnApprove;
    }

    const updated = await workspaceStore.updatePost(id, patch);
    res.json({ post: updated });
  });

  // Delete post
  app.delete('/api/posts/:id', async (req, res) => {
    const deleted = await workspaceStore.deletePost(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // Approve post -> triggers auto-post immediately if due or autoPublishNow is requested
  app.post('/api/posts/:id/approve', async (req, res) => {
    const { id } = req.params;
    const post = workspaceStore.getPost(id);
    if (!post) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }

    const body = (req.body || {}) as { autoPublishNow?: boolean; approverName?: string };
    const nowIso = new Date().toISOString();

    const approvedPost = await workspaceStore.updatePost(id, {
      status: 'approved',
      approvedAt: nowIso,
      approvedBy: body.approverName?.trim() || 'Content Manager',
      rejectionReason: undefined,
      lastError: undefined,
    });

    const settings = workspaceStore.getSettings();
    const isDueNow = new Date(post.scheduledAt).getTime() <= Date.now();
    const shouldAutoPublishNow =
      Boolean(body.autoPublishNow) ||
      (approvedPost!.autoPublishOnApprove && settings.autoPublishOnApprove && isDueNow);

    if (shouldAutoPublishNow) {
      try {
        const result = await executePublishForPost(id, 'auto_on_approve');
        res.json({
          post: result.post,
          autoPublished: true,
          log: result.log,
        });
        return;
      } catch (err) {
        const latest = workspaceStore.getPost(id);
        res.status(200).json({
          post: latest,
          autoPublished: false,
          publishError: err instanceof Error ? err.message : 'Auto-publish failed after approval.',
        });
        return;
      }
    }

    res.json({ post: approvedPost, autoPublished: false });
  });

  // Reject / request revision
  app.post('/api/posts/:id/reject', async (req, res) => {
    const { id } = req.params;
    const post = workspaceStore.getPost(id);
    if (!post) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }

    const reason =
      typeof req.body?.reason === 'string' && req.body.reason.trim()
        ? req.body.reason.trim()
        : 'Needs creative or copy revision before publishing.';

    const updated = await workspaceStore.updatePost(id, {
      status: 'rejected',
      rejectionReason: reason,
    });
    res.json({ post: updated });
  });

  // Bulk approve all pending posts (for selected account or all accounts)
  app.post('/api/posts/approve-all', async (req, res) => {
    const accountId = typeof req.body?.accountId === 'string' ? req.body.accountId : 'all';
    const nowIso = new Date().toISOString();
    const pending = workspaceStore
      .getPosts(accountId)
      .filter((p) => p.status === 'pending_approval');

    for (const post of pending) {
      await workspaceStore.updatePost(post.id, {
        status: 'approved',
        approvedAt: nowIso,
        approvedBy: 'Content Manager',
        rejectionReason: undefined,
        lastError: undefined,
      });
    }

    const publishedNow = await runDueAutoPostsTick();
    res.json({
      approvedCount: pending.length,
      publishedNow,
    });
  });

  // Manual publish
  app.post('/api/posts/:id/publish-now', async (req, res) => {
    const { id } = req.params;
    const post = workspaceStore.getPost(id);
    if (!post) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }

    if (post.status === 'pending_approval' || post.status === 'rejected') {
      if (req.body?.approveFirst) {
        await workspaceStore.updatePost(id, {
          status: 'approved',
          approvedAt: new Date().toISOString(),
          approvedBy: 'Content Manager',
          rejectionReason: undefined,
        });
      } else {
        res.status(400).json({
          error: 'Approve this post before publishing to connected accounts.',
        });
        return;
      }
    }

    try {
      const result = await executePublishForPost(id, 'manual');
      res.json({ post: result.post, log: result.log });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Publishing failed.',
        post: workspaceStore.getPost(id),
      });
    }
  });

  // Publish next approved post in calendar queue (for selected account or all accounts)
  app.post('/api/scheduler/publish-next', async (req, res) => {
    try {
      const accountId = typeof req.body?.accountId === 'string' ? req.body.accountId : 'all';
      const result = await publishNextApprovedPost(accountId);
      if (!result) {
        res.status(404).json({ error: 'No approved posts waiting in queue.' });
        return;
      }
      res.json({ post: result.post, log: result.log });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to publish next approved post.',
      });
    }
  });

  // Trigger scheduler tick manually
  app.post('/api/scheduler/tick', async (_req, res) => {
    const publishedCount = await runDueAutoPostsTick();
    res.json({ publishedCount });
  });

  // Update workspace scheduler settings
  app.patch('/api/settings', async (req, res) => {
    const body = req.body as Record<string, unknown>;
    const patch: Record<string, unknown> = {};

    if (typeof body.autoPostEnabled === 'boolean') {
      patch.autoPostEnabled = body.autoPostEnabled;
    }
    if (typeof body.autoPublishOnApprove === 'boolean') {
      patch.autoPublishOnApprove = body.autoPublishOnApprove;
    }
    if (typeof body.simulateFailures === 'boolean') {
      patch.simulateFailures = body.simulateFailures;
    }
    if (body.publishMode === 'meta_live' || body.publishMode === 'sandbox') {
      const hasConnectedAccount = workspaceStore.getAccounts().some((a) => a.connected);
      if (body.publishMode === 'meta_live' && !hasConnectedAccount && !workspaceStore.getMetaRecord().connected) {
        res.status(400).json({ error: 'Connect a Facebook Page & Instagram Business account first.' });
        return;
      }
      patch.publishMode = body.publishMode;
    }

    const updated = await workspaceStore.updateSettings(patch);
    if (updated.autoPostEnabled) {
      void runDueAutoPostsTick();
    }
    res.json({ settings: updated });
  });

  // Clear posts for a specific account or entire workspace
  app.post('/api/workspace/reset', async (req, res) => {
    const accountId = typeof req.body?.accountId === 'string' ? req.body.accountId : 'all';
    await workspaceStore.resetCampaign(accountId);
    res.json({ ok: true });
  });

  // --- Meta (Facebook & Instagram) OAuth 2.0 Routes ---
  app.get('/api/meta/status', (_req, res) => {
    res.json(workspaceStore.getPublicMetaStatus(isMetaAppConfigured(), getMetaCallbackUrl()));
  });

  app.get('/api/meta/auth-url', (req, res) => {
    if (!isMetaAppConfigured()) {
      res.status(400).json({
        error:
          'Meta App credentials (META_APP_ID and META_APP_SECRET) are not configured in environment secrets yet.',
        callbackUrl: getMetaCallbackUrl(),
      });
      return;
    }
    const targetAccountId =
      typeof req.query.accountId === 'string' ? req.query.accountId : undefined;
    const state = signOAuthState(targetAccountId);
    const url = buildMetaAuthorizationUrl(state);
    res.json({ url, callbackUrl: getMetaCallbackUrl() });
  });

  const handleMetaCallback = async (req: express.Request, res: express.Response) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const oauthError =
      typeof req.query.error_description === 'string'
        ? req.query.error_description
        : typeof req.query.error === 'string'
          ? req.query.error
          : '';

    if (oauthError) {
      res.status(400).send(`
        <!doctype html>
        <html>
          <body style="font-family: sans-serif; background:#090D16; color:#f1f5f9; padding:32px;">
            <h2>Meta Connection Cancelled</h2>
            <p>${escapeHtml(oauthError)}</p>
            <script>
              if (window.opener) {
                window.opener.postMessage({ type: 'OAUTH_AUTH_ERROR', error: ${JSON.stringify(oauthError)} }, '*');
                setTimeout(() => window.close(), 1500);
              }
            </script>
          </body>
        </html>
      `);
      return;
    }

    const verified = verifyOAuthState(state);
    if (!code || !verified.valid) {
      res.status(400).send(`
        <!doctype html>
        <html>
          <body style="font-family: sans-serif; background:#090D16; color:#f1f5f9; padding:32px;">
            <h2>Invalid OAuth State</h2>
            <p>The authorization request expired or could not be verified. Please close this window and try again.</p>
          </body>
        </html>
      `);
      return;
    }

    try {
      const { accessToken, expiresAt } = await exchangeMetaCodeForLongLivedToken(code);
      const { userId, userName, pages, grantedPermissions, diagnosticNote } =
        await fetchMetaUserAndPages(accessToken);
      const defaultPageId =
        pages.find((p) => Boolean(p.igAccountId))?.pageId || pages[0]?.pageId || null;

      await workspaceStore.setMetaRecord({
        connected: true,
        userId,
        userName,
        longLivedUserToken: accessToken,
        tokenExpiresAt: expiresAt,
        connectedAt: new Date().toISOString(),
        pages,
        selectedPageId: defaultPageId,
        grantedPermissions,
        diagnosticNote,
      });

      await workspaceStore.linkMetaPagesToAccounts({
        userId,
        userName,
        tokenExpiresAt: expiresAt,
        pages,
        targetAccountId: verified.targetAccountId,
      });

      res.send(`
        <!doctype html>
        <html>
          <body style="font-family: sans-serif; background:#090D16; color:#f1f5f9; padding:32px;">
            <h2>Connected to Meta (${escapeHtml(userName)})</h2>
            <p>Synced ${pages.length} Facebook Page / Instagram account(s). Returning to SocialFlow...</p>
            <script>
              if (window.opener) {
                window.opener.postMessage({ type: 'OAUTH_AUTH_SUCCESS', provider: 'meta' }, '*');
                window.close();
              } else {
                window.location.href = '/';
              }
            </script>
          </body>
        </html>
      `);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Meta OAuth exchange failed';
      res.status(500).send(`
        <!doctype html>
        <html>
          <body style="font-family: sans-serif; background:#090D16; color:#f1f5f9; padding:32px;">
            <h2>Meta Connection Failed</h2>
            <p>${escapeHtml(msg)}</p>
            <script>
              if (window.opener) {
                window.opener.postMessage({ type: 'OAUTH_AUTH_ERROR', error: ${JSON.stringify(msg)} }, '*');
              }
            </script>
          </body>
        </html>
      `);
    }
  };

  app.get(['/auth/meta/callback', '/auth/meta/callback/'], handleMetaCallback);

  app.post('/api/meta/select-page', async (req, res) => {
    const pageId = typeof req.body?.pageId === 'string' ? req.body.pageId : '';
    const meta = workspaceStore.getMetaRecord();
    if (!meta.connected || !meta.pages.some((p) => p.pageId === pageId)) {
      res.status(400).json({ error: 'Selected Facebook Page not found in connected account.' });
      return;
    }

    await workspaceStore.setMetaRecord({
      ...meta,
      selectedPageId: pageId,
    });
    res.json({
      meta: workspaceStore.getPublicMetaStatus(isMetaAppConfigured(), getMetaCallbackUrl()),
    });
  });

  app.post('/api/meta/disconnect', async (_req, res) => {
    await workspaceStore.setMetaRecord({
      connected: false,
      pages: [],
      selectedPageId: null,
    });
    for (const acc of workspaceStore.getAccounts()) {
      await workspaceStore.disconnectAccount(acc.id);
    }
    res.json({
      meta: workspaceStore.getPublicMetaStatus(isMetaAppConfigured(), getMetaCallbackUrl()),
      accounts: workspaceStore.getPublicAccounts(),
      settings: workspaceStore.getSettings(),
    });
  });

  // Multer & API error handler
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(400).json({ error: err.message || 'Request failed' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SocialFlow Content Calendar server listening on http://0.0.0.0:${PORT}`);
    startBackendScheduler();
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
