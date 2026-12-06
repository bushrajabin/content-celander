import type {
  ParsedSheetRow,
  PostItem,
  PublicMetaStatus,
  PublicSocialAccount,
  PublishLogEntry,
  PublishMode,
  SchedulerSettings,
  SheetPreviewResult,
  SocialPlatform,
  WorkspaceResponse,
} from '../types';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    const fallbackText = await res.text().catch(() => '');
    throw new Error(
      res.ok
        ? 'Backend API returned a non-JSON response. Please refresh or retry.'
        : fallbackText.slice(0, 120) || `Request failed (${res.status})`
    );
  }
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data;
}

export async function fetchWorkspace(): Promise<WorkspaceResponse> {
  const data = await requestJson<Partial<WorkspaceResponse>>('/api/workspace');
  if (!Array.isArray(data.posts) || !data.meta || !data.settings) {
    throw new Error('Workspace API returned an incomplete payload.');
  }
  return {
    accounts: Array.isArray(data.accounts) ? data.accounts : [],
    posts: data.posts,
    meta: {
      ...data.meta,
      pages: Array.isArray(data.meta.pages) ? data.meta.pages : [],
    },
    settings: data.settings,
    logs: Array.isArray(data.logs) ? data.logs : [],
  };
}

// --- Multi-Account API ---
export function createAccount(name: string): Promise<{ account: PublicSocialAccount }> {
  return requestJson('/api/accounts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  });
}

export function updateAccount(
  id: string,
  patch: Partial<{ name: string; autoPostEnabled: boolean; publishMode: PublishMode }>
): Promise<{ account: PublicSocialAccount }> {
  return requestJson(`/api/accounts/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
}

export function assignPageToAccount(
  accountId: string,
  pageId: string
): Promise<{ accounts: PublicSocialAccount[] }> {
  return requestJson(`/api/accounts/${encodeURIComponent(accountId)}/assign-page`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pageId }),
  });
}

export function disconnectAccount(
  accountId: string
): Promise<{ accounts: PublicSocialAccount[] }> {
  return requestJson(`/api/accounts/${encodeURIComponent(accountId)}/disconnect`, {
    method: 'POST',
  });
}

export function deleteAccount(accountId: string): Promise<{ ok: boolean }> {
  return requestJson(`/api/accounts/${encodeURIComponent(accountId)}`, {
    method: 'DELETE',
  });
}

// --- Upload & Post CRUD ---
export async function uploadPosterImage(
  file: File
): Promise<{ imageUrl: string; fileName: string }> {
  const formData = new FormData();
  formData.append('poster', file);
  const res = await fetch('/api/upload', {
    method: 'POST',
    body: formData,
  });
  const data = (await res.json().catch(() => ({}))) as {
    imageUrl?: string;
    fileName?: string;
    error?: string;
  };
  if (!res.ok || !data.imageUrl) {
    throw new Error(data.error || 'Poster upload failed');
  }
  return { imageUrl: data.imageUrl, fileName: data.fileName || file.name };
}

export function createPost(payload: {
  accountId: string;
  title: string;
  caption: string;
  hashtags: string;
  platform: SocialPlatform;
  language: string;
  imageUrl: string;
  posterFileName: string;
  scheduledAt: string;
  dayNumber?: number;
  autoPublishOnApprove: boolean;
}): Promise<{ post: PostItem }> {
  return requestJson<{ post: PostItem }>('/api/posts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function updatePost(
  id: string,
  payload: Partial<{
    accountId: string;
    title: string;
    caption: string;
    hashtags: string;
    platform: SocialPlatform;
    language: string;
    imageUrl: string;
    posterFileName: string;
    scheduledAt: string;
    autoPublishOnApprove: boolean;
  }>
): Promise<{ post: PostItem }> {
  return requestJson<{ post: PostItem }>(`/api/posts/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function deletePost(id: string): Promise<{ ok: boolean }> {
  return requestJson<{ ok: boolean }>(`/api/posts/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function approvePost(
  id: string,
  options?: { autoPublishNow?: boolean; approverName?: string }
): Promise<{
  post: PostItem;
  autoPublished: boolean;
  publishError?: string;
  log?: PublishLogEntry;
}> {
  return requestJson(`/api/posts/${encodeURIComponent(id)}/approve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(options || {}),
  });
}

export function rejectPost(id: string, reason?: string): Promise<{ post: PostItem }> {
  return requestJson<{ post: PostItem }>(`/api/posts/${encodeURIComponent(id)}/reject`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason }),
  });
}

export function approveAllPending(
  accountId?: string
): Promise<{ approvedCount: number; publishedNow: number }> {
  return requestJson('/api/posts/approve-all', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ accountId: accountId || 'all' }),
  });
}

export function publishPostNow(
  id: string,
  approveFirst = false
): Promise<{ post: PostItem; log: PublishLogEntry }> {
  return requestJson(`/api/posts/${encodeURIComponent(id)}/publish-now`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ approveFirst }),
  });
}

export function publishNextApproved(
  accountId?: string
): Promise<{ post: PostItem; log: PublishLogEntry }> {
  return requestJson('/api/scheduler/publish-next', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ accountId: accountId || 'all' }),
  });
}

export function triggerSchedulerTick(): Promise<{ publishedCount: number }> {
  return requestJson('/api/scheduler/tick', { method: 'POST' });
}

export function updateSettings(
  patch: Partial<SchedulerSettings>
): Promise<{ settings: SchedulerSettings }> {
  return requestJson('/api/settings', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
}

export function resetCampaign(accountId?: string): Promise<{ ok: boolean }> {
  return requestJson('/api/workspace/reset', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ accountId: accountId || 'all' }),
  });
}

export function getMetaAuthUrl(
  accountId?: string,
  includeBusiness = false
): Promise<{ url: string; callbackUrl: string }> {
  const params = new URLSearchParams();
  if (accountId) params.set('accountId', accountId);
  if (includeBusiness) params.set('includeBusiness', 'true');
  const qs = params.toString() ? `?${params.toString()}` : '';
  return requestJson(`/api/meta/auth-url${qs}`);
}

export function selectMetaPage(pageId: string): Promise<{ meta: PublicMetaStatus }> {
  return requestJson('/api/meta/select-page', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pageId }),
  });
}

export function disconnectMeta(): Promise<{
  meta: PublicMetaStatus;
  accounts: PublicSocialAccount[];
  settings: SchedulerSettings;
}> {
  return requestJson('/api/meta/disconnect', { method: 'POST' });
}

export async function previewExcelSheet(
  file: File,
  replaceExisting: boolean,
  accountId: string
): Promise<SheetPreviewResult> {
  const formData = new FormData();
  formData.append('sheet', file);
  formData.append('replaceExisting', String(replaceExisting));
  formData.append('accountId', accountId);
  formData.append('tzOffsetMinutes', String(new Date().getTimezoneOffset()));
  const res = await fetch('/api/import/preview', {
    method: 'POST',
    body: formData,
  });
  const data = (await res.json().catch(() => ({}))) as SheetPreviewResult & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Failed to parse spreadsheet');
  }
  return data;
}

export async function uploadBulkPosterImages(
  files: FileList | File[]
): Promise<Array<{ originalName: string; imageUrl: string }>> {
  const formData = new FormData();
  Array.from(files).forEach((f) => formData.append('posters', f));
  const res = await fetch('/api/import/bulk-images', {
    method: 'POST',
    body: formData,
  });
  const data = (await res.json().catch(() => ({}))) as {
    files?: Array<{ originalName: string; imageUrl: string }>;
    error?: string;
  };
  if (!res.ok || !data.files) {
    throw new Error(data.error || 'Failed to upload poster images');
  }
  return data.files;
}

export function commitExcelImport(payload: {
  accountId: string;
  rows: ParsedSheetRow[];
  replaceExisting: boolean;
  autoApprove: boolean;
  autoPublishOnApprove: boolean;
}): Promise<{ accountId: string; importedCount: number; publishedNow: number }> {
  return requestJson('/api/import/commit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}
