import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { MetaPageRecord } from './types.ts';
import { GENERATED_IMAGES_DIR, UPLOADS_DIR } from './store.ts';

const GRAPH_VERSION = process.env.META_GRAPH_VERSION || 'v21.0';
const EPHEMERAL_STATE_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  return process.env.SESSION_SECRET?.trim() || EPHEMERAL_STATE_SECRET;
}

export function isMetaAppConfigured(): boolean {
  return Boolean(process.env.META_APP_ID?.trim() && process.env.META_APP_SECRET?.trim());
}

export function getMetaAppId(): string {
  return process.env.META_APP_ID?.trim() || '';
}

function getMetaAppSecret(): string {
  return process.env.META_APP_SECRET?.trim() || '';
}

export function getPublicAppBaseUrl(): string {
  const configured =
    process.env.APP_URL?.trim() || process.env.RENDER_EXTERNAL_URL?.trim();
  if (configured && configured !== 'MY_APP_URL') {
    return configured.replace(/\/+$/, '');
  }
  return 'http://localhost:3000';
}

export function getMetaCallbackUrl(): string {
  return `${getPublicAppBaseUrl()}/auth/meta/callback`;
}

export function signOAuthState(targetAccountId?: string): string {
  const payload = JSON.stringify({
    nonce: crypto.randomBytes(16).toString('hex'),
    iat: Date.now(),
    targetAccountId: targetAccountId || undefined,
  });
  const encoded = Buffer.from(payload, 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyOAuthState(state: string): { valid: boolean; targetAccountId?: string } {
  if (!state || !state.includes('.')) return { valid: false };
  const parts = state.split('.');
  if (parts.length !== 2) return { valid: false };
  const [encoded, providedSig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');

  const a = Buffer.from(providedSig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false };
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      iat?: number;
      targetAccountId?: string;
    };
    if (typeof parsed.iat !== 'number') return { valid: false };
    if (Date.now() - parsed.iat > 10 * 60 * 1000) return { valid: false };
    return {
      valid: true,
      targetAccountId:
        typeof parsed.targetAccountId === 'string' ? parsed.targetAccountId : undefined,
    };
  } catch {
    return { valid: false };
  }
}

export function buildMetaAuthorizationUrl(state: string, includeBusiness = false): string {
  const scopes = [
    'pages_show_list',
    'pages_read_engagement',
    'pages_manage_posts',
    'instagram_basic',
    'instagram_content_publish',
  ];
  if (includeBusiness) {
    scopes.push('business_management');
  }
  const params = new URLSearchParams({
    client_id: getMetaAppId(),
    redirect_uri: getMetaCallbackUrl(),
    state,
    response_type: 'code',
    auth_type: 'rerequest',
    scope: scopes.join(','),
  });
  return `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth?${params.toString()}`;
}

interface TokenResponse {
  access_token: string;
  token_type?: string;
  expires_in?: number;
  error?: { message?: string };
}

export async function exchangeMetaCodeForLongLivedToken(code: string): Promise<{
  accessToken: string;
  expiresAt: number;
}> {
  const shortParams = new URLSearchParams({
    client_id: getMetaAppId(),
    client_secret: getMetaAppSecret(),
    redirect_uri: getMetaCallbackUrl(),
    code,
  });

  const shortRes = await fetch(
    `https://graph.facebook.com/${GRAPH_VERSION}/oauth/access_token?${shortParams.toString()}`
  );
  const shortData = (await shortRes.json()) as TokenResponse;
  if (!shortRes.ok || !shortData.access_token) {
    throw new Error(shortData.error?.message || 'Failed to exchange authorization code for token');
  }

  // Exchange for 60-day long-lived user access token
  const longParams = new URLSearchParams({
    grant_type: 'fb_exchange_token',
    client_id: getMetaAppId(),
    client_secret: getMetaAppSecret(),
    fb_exchange_token: shortData.access_token,
  });

  const longRes = await fetch(
    `https://graph.facebook.com/${GRAPH_VERSION}/oauth/access_token?${longParams.toString()}`
  );
  const longData = (await longRes.json()) as TokenResponse;
  const finalToken = longRes.ok && longData.access_token ? longData.access_token : shortData.access_token;
  const expiresInSec = longData.expires_in || shortData.expires_in || 60 * 24 * 60 * 60;

  return {
    accessToken: finalToken,
    expiresAt: Date.now() + expiresInSec * 1000,
  };
}

interface GraphMeResponse {
  id: string;
  name: string;
  error?: { message?: string };
}

interface GraphAccountsResponse {
  data?: Array<{
    id: string;
    name: string;
    access_token: string;
    picture?: { data?: { url?: string } };
    instagram_business_account?: {
      id: string;
      username?: string;
      profile_picture_url?: string;
    };
  }>;
  error?: { message?: string };
}

export async function fetchMetaUserAndPages(userAccessToken: string): Promise<{
  userId: string;
  userName: string;
  pages: MetaPageRecord[];
  grantedPermissions: string[];
  diagnosticNote?: string;
}> {
  const meRes = await fetch(
    `https://graph.facebook.com/${GRAPH_VERSION}/me?fields=id,name&access_token=${encodeURIComponent(
      userAccessToken
    )}`
  );
  const meData = (await meRes.json()) as GraphMeResponse;
  if (!meRes.ok || !meData.id) {
    throw new Error(meData.error?.message || 'Failed to fetch Meta user profile');
  }

  let grantedPermissions: string[] = [];
  try {
    const permRes = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/me/permissions?access_token=${encodeURIComponent(
        userAccessToken
      )}`
    );
    const permData = (await permRes.json()) as {
      data?: Array<{ permission: string; status: string }>;
    };
    grantedPermissions = (permData.data || [])
      .filter((p) => p.status === 'granted')
      .map((p) => p.permission);
  } catch {
    // Non-fatal
  }

  const fields =
    'id,name,access_token,picture{url},instagram_business_account{id,username,profile_picture_url}';
  const pagesRes = await fetch(
    `https://graph.facebook.com/${GRAPH_VERSION}/me/accounts?limit=100&fields=${encodeURIComponent(
      fields
    )}&access_token=${encodeURIComponent(userAccessToken)}`
  );
  const pagesData = (await pagesRes.json()) as GraphAccountsResponse;
  if (!pagesRes.ok) {
    throw new Error(pagesData.error?.message || 'Failed to fetch connected Facebook Pages');
  }

  const pages: MetaPageRecord[] = (pagesData.data || [])
    .filter((page) => Boolean(page.id && page.access_token))
    .map((page) => ({
      pageId: page.id,
      pageName: page.name,
      pageAccessToken: page.access_token,
      pagePictureUrl: page.picture?.data?.url,
      igAccountId: page.instagram_business_account?.id,
      igUsername: page.instagram_business_account?.username,
      igProfilePic: page.instagram_business_account?.profile_picture_url,
    }));

  const seenIds = new Set(pages.map((p) => p.pageId));
  let bizErrorMsg = '';

  // Fallback 1: Pages owned by a Meta Business Portfolio via /me/businesses
  if (pages.length === 0 || grantedPermissions.includes('business_management')) {
    try {
      const bizFields = `id,name,owned_pages.limit(100){${fields}},client_pages.limit(100){${fields}}`;
      const bizRes = await fetch(
        `https://graph.facebook.com/${GRAPH_VERSION}/me/businesses?fields=${encodeURIComponent(
          bizFields
        )}&access_token=${encodeURIComponent(userAccessToken)}`
      );
      const bizData = (await bizRes.json()) as {
        data?: Array<{
          owned_pages?: { data?: GraphAccountsResponse['data'] };
          client_pages?: { data?: GraphAccountsResponse['data'] };
        }>;
        error?: { message?: string };
      };
      if (!bizRes.ok) {
        bizErrorMsg = bizData.error?.message || '';
      } else {
        for (const biz of bizData.data || []) {
          const allBizPages = [
            ...(biz.owned_pages?.data || []),
            ...(biz.client_pages?.data || []),
          ];
          for (const page of allBizPages) {
            if (!page.id || seenIds.has(page.id)) continue;
            let resolvedPage = page;
            if (!resolvedPage.access_token) {
              try {
                const singleRes = await fetch(
                  `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(
                    page.id
                  )}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(
                    userAccessToken
                  )}`
                );
                if (singleRes.ok) {
                  const singleData = (await singleRes.json()) as NonNullable<
                    GraphAccountsResponse['data']
                  >[number];
                  if (singleData?.id) {
                    resolvedPage = singleData;
                  }
                }
              } catch {
                // ignore
              }
            }
            if (!resolvedPage.access_token) continue;
            seenIds.add(resolvedPage.id);
            pages.push({
              pageId: resolvedPage.id,
              pageName: resolvedPage.name,
              pageAccessToken: resolvedPage.access_token,
              pagePictureUrl: resolvedPage.picture?.data?.url,
              igAccountId: resolvedPage.instagram_business_account?.id,
              igUsername: resolvedPage.instagram_business_account?.username,
              igProfilePic: resolvedPage.instagram_business_account?.profile_picture_url,
            });
          }
        }
      }
    } catch {
      // Non-fatal fallback
    }
  }

  // Fallback 2: Read exact selected Page & Instagram IDs from /debug_token granular_scopes
  // (Meta often returns /me/accounts = [] for Business-Portfolio Pages even when the user
  // ticked "1 Page selected" in the OAuth dialog; direct /{pageId} fetch rescues the token.)
  const granularPageIds = new Set<string>();
  const granularIgIds = new Set<string>();
  const directFetchNotes: string[] = [];

  if (pages.length === 0) {
    try {
      const appAccessToken = `${getMetaAppId()}|${getMetaAppSecret()}`;
      const debugRes = await fetch(
        `https://graph.facebook.com/${GRAPH_VERSION}/debug_token?input_token=${encodeURIComponent(
          userAccessToken
        )}&access_token=${encodeURIComponent(appAccessToken)}`
      );
      const debugData = (await debugRes.json()) as {
        data?: {
          granular_scopes?: Array<{
            scope?: string;
            target_ids?: string[];
          }>;
        };
        error?: { message?: string };
      };
      if (!debugRes.ok && debugData.error?.message) {
        directFetchNotes.push(`debug_token: ${debugData.error.message}`);
      }

      for (const item of debugData.data?.granular_scopes || []) {
        const scope = item.scope || '';
        const ids = Array.isArray(item.target_ids) ? item.target_ids : [];
        if (
          scope === 'pages_show_list' ||
          scope === 'pages_manage_posts' ||
          scope === 'pages_read_engagement'
        ) {
          ids.forEach((id) => {
            if (id) granularPageIds.add(id);
          });
        } else if (scope === 'instagram_basic' || scope === 'instagram_content_publish') {
          ids.forEach((id) => {
            if (id) granularIgIds.add(id);
          });
        }
      }

      // Resolve any selected Instagram accounts if Page node omits instagram_business_account
      let fallbackIg: { id: string; username?: string; profile_picture_url?: string } | undefined;
      for (const igId of granularIgIds) {
        try {
          const igRes = await fetch(
            `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(
              igId
            )}?fields=id,username,profile_picture_url&access_token=${encodeURIComponent(
              userAccessToken
            )}`
          );
          if (igRes.ok) {
            const igData = (await igRes.json()) as {
              id?: string;
              username?: string;
              profile_picture_url?: string;
            };
            if (igData.id) {
              fallbackIg = {
                id: igData.id,
                username: igData.username,
                profile_picture_url: igData.profile_picture_url,
              };
              break;
            }
          }
        } catch {
          // ignore
        }
      }

      for (const pageId of granularPageIds) {
        if (seenIds.has(pageId)) continue;
        try {
          const pageRes = await fetch(
            `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(
              pageId
            )}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(
              userAccessToken
            )}`
          );
          const pageData = (await pageRes.json()) as NonNullable<
            GraphAccountsResponse['data']
          >[number] & { error?: { message?: string } };

          if (!pageRes.ok || !pageData.id) {
            directFetchNotes.push(
              `Page ${pageId}: ${pageData.error?.message || `HTTP ${pageRes.status}`}`
            );
            continue;
          }
          if (!pageData.access_token) {
            directFetchNotes.push(
              `Page "${pageData.name || pageId}" (${pageId}) found, but Meta withheld access_token`
            );
            continue;
          }

          seenIds.add(pageData.id);
          const ig = pageData.instagram_business_account || fallbackIg;
          pages.push({
            pageId: pageData.id,
            pageName: pageData.name || `Page ${pageData.id}`,
            pageAccessToken: pageData.access_token,
            pagePictureUrl: pageData.picture?.data?.url,
            igAccountId: ig?.id,
            igUsername: ig?.username,
            igProfilePic: ig?.profile_picture_url,
          });
        } catch (err) {
          directFetchNotes.push(
            `Page ${pageId}: ${err instanceof Error ? err.message : 'fetch error'}`
          );
        }
      }
    } catch {
      // Non-fatal fallback
    }
  }

  let diagnosticNote: string | undefined;
  if (pages.length === 0) {
    const required = ['pages_show_list', 'pages_manage_posts', 'instagram_basic', 'instagram_content_publish'];
    const missing = required.filter((perm) => !grantedPermissions.includes(perm));
    const detailParts: string[] = [];
    if (granularPageIds.size > 0 || granularIgIds.size > 0) {
      detailParts.push(
        `Detected IDs in token (Pages: ${granularPageIds.size}, IG: ${granularIgIds.size})`
      );
    }
    if (directFetchNotes.length > 0) {
      detailParts.push(directFetchNotes.join('; '));
    }
    if (bizErrorMsg) {
      detailParts.push(`/me/businesses: ${bizErrorMsg}`);
    }
    const detailSuffix = detailParts.length > 0 ? ` [${detailParts.join(' | ')}]` : '';

    if (missing.length > 0) {
      diagnosticNote = `Missing granted permissions: ${missing.join(', ')}. Make sure "${meData.name}" is added as Admin/Tester in the Meta App (App Roles), those permissions are enabled in the Meta App, and all checkboxes are ticked in the Facebook popup.${detailSuffix}`;
    } else if (!grantedPermissions.includes('business_management')) {
      diagnosticNote = `All Page permissions were granted for "${meData.name}", but 0 usable Page tokens were returned. Since your Page is owned by a Meta Business Portfolio, click "Retry with Business Portfolio Access" below (and ensure business_management is enabled in Meta App -> App Review -> Permissions and Features).${detailSuffix}`;
    } else {
      diagnosticNote = `All permissions (including business_management) were granted for "${meData.name}", but 0 Pages were returned.${detailSuffix} Check Facebook -> Settings -> Business Integrations -> View and edit, or Business Portfolio -> People -> Assign "Jon Doe" full control on both the Page and Instagram account.`;
    }
  }

  return {
    userId: meData.id,
    userName: meData.name,
    pages,
    grantedPermissions,
    diagnosticNote,
  };
}

function resolveSafeLocalImagePath(imageUrl: string): string | null {
  if (!imageUrl) return null;

  if (imageUrl.startsWith('/uploads/')) {
    const fileName = imageUrl.slice('/uploads/'.length);
    const resolved = path.resolve(UPLOADS_DIR, fileName);
    if (resolved.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(resolved)) {
      return resolved;
    }
    return null;
  }

  if (imageUrl.startsWith('/src/assets/images/')) {
    const fileName = imageUrl.slice('/src/assets/images/'.length);
    const resolved = path.resolve(GENERATED_IMAGES_DIR, fileName);
    if (resolved.startsWith(GENERATED_IMAGES_DIR + path.sep) && fs.existsSync(resolved)) {
      return resolved;
    }
    return null;
  }

  return null;
}

function resolvePublicImageUrl(imageUrl: string): string {
  if (!imageUrl) return '';
  if (imageUrl.startsWith('https://')) {
    return imageUrl;
  }
  if (imageUrl.startsWith('/')) {
    return `${getPublicAppBaseUrl()}${imageUrl}`;
  }
  return '';
}

export async function publishToFacebookPage(params: {
  pageId: string;
  pageAccessToken: string;
  imageUrl: string;
  caption: string;
}): Promise<{ id: string }> {
  const { pageId, pageAccessToken, imageUrl, caption } = params;
  const localPath = resolveSafeLocalImagePath(imageUrl);

  if (localPath) {
    const fileBuffer = await fs.promises.readFile(localPath);
    const ext = path.extname(localPath).toLowerCase();
    const mimeType =
      ext === '.png'
        ? 'image/png'
        : ext === '.webp'
          ? 'image/webp'
          : ext === '.gif'
            ? 'image/gif'
            : 'image/jpeg';

    const form = new FormData();
    form.append('source', new Blob([fileBuffer], { type: mimeType }), path.basename(localPath));
    form.append('message', caption);
    form.append('access_token', pageAccessToken);

    const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${pageId}/photos`, {
      method: 'POST',
      body: form,
    });
    const data = (await res.json()) as { id?: string; post_id?: string; error?: { message?: string } };
    if (!res.ok || (!data.id && !data.post_id)) {
      throw new Error(data.error?.message || 'Facebook photo upload failed');
    }
    return { id: data.post_id || data.id || '' };
  }

  const publicUrl = resolvePublicImageUrl(imageUrl);
  if (publicUrl) {
    const body = new URLSearchParams({
      url: publicUrl,
      message: caption,
      access_token: pageAccessToken,
    });
    const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${pageId}/photos`, {
      method: 'POST',
      body,
    });
    const data = (await res.json()) as { id?: string; post_id?: string; error?: { message?: string } };
    if (!res.ok || (!data.id && !data.post_id)) {
      throw new Error(data.error?.message || 'Facebook URL photo publish failed');
    }
    return { id: data.post_id || data.id || '' };
  }

  // Text-only feed post fallback when no poster image is attached
  const feedBody = new URLSearchParams({
    message: caption,
    access_token: pageAccessToken,
  });
  const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${pageId}/feed`, {
    method: 'POST',
    body: feedBody,
  });
  const data = (await res.json()) as { id?: string; error?: { message?: string } };
  if (!res.ok || !data.id) {
    throw new Error(data.error?.message || 'Facebook feed publish failed');
  }
  return { id: data.id };
}

export async function publishToInstagramBusiness(params: {
  igAccountId: string;
  pageAccessToken: string;
  imageUrl: string;
  caption: string;
}): Promise<{ id: string }> {
  const { igAccountId, pageAccessToken, imageUrl, caption } = params;
  const publicUrl = resolvePublicImageUrl(imageUrl);

  if (!publicUrl || !publicUrl.startsWith('https://')) {
    throw new Error(
      'Instagram Graph API requires a publicly reachable HTTPS image URL (attach a poster image and deploy/expose APP_URL over HTTPS).'
    );
  }

  // Step 1: Create media container
  const createBody = new URLSearchParams({
    image_url: publicUrl,
    caption,
    access_token: pageAccessToken,
  });
  const createRes = await fetch(
    `https://graph.facebook.com/${GRAPH_VERSION}/${igAccountId}/media`,
    {
      method: 'POST',
      body: createBody,
    }
  );
  const createData = (await createRes.json()) as { id?: string; error?: { message?: string } };
  if (!createRes.ok || !createData.id) {
    throw new Error(createData.error?.message || 'Failed to create Instagram media container');
  }

  const creationId = createData.id;

  // Step 2: Poll container status until FINISHED
  for (let attempt = 0; attempt < 10; attempt++) {
    const statusRes = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${creationId}?fields=status_code,status&access_token=${encodeURIComponent(
        pageAccessToken
      )}`
    );
    const statusData = (await statusRes.json()) as {
      status_code?: string;
      status?: string;
      error?: { message?: string };
    };
    if (statusData.status_code === 'FINISHED') {
      break;
    }
    if (statusData.status_code === 'ERROR' || statusData.status_code === 'EXPIRED') {
      throw new Error(statusData.status || `Instagram media container ${statusData.status_code}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }

  // Step 3: Publish container
  const publishBody = new URLSearchParams({
    creation_id: creationId,
    access_token: pageAccessToken,
  });
  const publishRes = await fetch(
    `https://graph.facebook.com/${GRAPH_VERSION}/${igAccountId}/media_publish`,
    {
      method: 'POST',
      body: publishBody,
    }
  );
  const publishData = (await publishRes.json()) as { id?: string; error?: { message?: string } };
  if (!publishRes.ok || !publishData.id) {
    throw new Error(publishData.error?.message || 'Failed to publish Instagram media container');
  }

  return { id: publishData.id };
}
