export type PostStatus =
  | 'pending_approval'
  | 'approved'
  | 'posted'
  | 'failed'
  | 'rejected';

export type SocialPlatform = 'instagram' | 'facebook' | 'both';

export type PublishMode = 'meta_live' | 'sandbox';

export type ViewTab = 'calendar' | 'approvals' | 'accounts' | 'logs';

export interface PublicSocialAccount {
  id: string;
  name: string;
  connected: boolean;
  publishMode: PublishMode;
  metaUserName?: string;
  pageId?: string;
  pageName?: string;
  pagePictureUrl?: string;
  igAccountId?: string;
  igUsername?: string;
  igProfilePic?: string;
  tokenExpiresAt?: number;
  connectedAt?: string;
  autoPostEnabled: boolean;
  createdAt: string;
}

export interface PostItem {
  id: string;
  accountId: string;
  dayNumber: number;
  title: string;
  caption: string;
  hashtags: string;
  platform: SocialPlatform;
  language: string;
  imageUrl: string;
  posterFileName: string;
  scheduledAt: string;
  status: PostStatus;
  approvedBy?: string;
  approvedAt?: string;
  autoPublishOnApprove: boolean;
  postedAt?: string;
  instagramMediaId?: string;
  facebookPostId?: string;
  lastError?: string;
  rejectionReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PublicMetaPage {
  pageId: string;
  pageName: string;
  pagePictureUrl?: string;
  igAccountId?: string;
  igUsername?: string;
  igProfilePic?: string;
}

export interface PublicMetaStatus {
  metaAppConfigured: boolean;
  callbackUrl: string;
  connected: boolean;
  userName?: string;
  tokenExpiresAt?: number;
  connectedAt?: string;
  pages: PublicMetaPage[];
  selectedPageId: string | null;
  grantedPermissions?: string[];
  diagnosticNote?: string;
}

export interface SchedulerSettings {
  autoPostEnabled: boolean;
  autoPublishOnApprove: boolean;
  publishMode: PublishMode;
  simulateFailures: boolean;
  defaultPostTime: string;
  lastRunAt?: string;
}

export interface PublishLogEntry {
  id: string;
  accountId: string;
  accountName: string;
  postId: string;
  postTitle: string;
  dayNumber: number;
  platform: SocialPlatform;
  mode: PublishMode;
  trigger: 'auto_scheduler' | 'auto_on_approve' | 'manual' | 'queue_runner';
  status: 'posted' | 'failed';
  instagramMediaId?: string;
  facebookPostId?: string;
  message: string;
  timestamp: string;
}

export interface WorkspaceResponse {
  accounts: PublicSocialAccount[];
  posts: PostItem[];
  meta: PublicMetaStatus;
  settings: SchedulerSettings;
  logs: PublishLogEntry[];
}

export interface ParsedSheetRow {
  rowIndex: number;
  dayNumber: number;
  title: string;
  caption: string;
  hashtags: string;
  platform: SocialPlatform;
  language: string;
  scheduledAt: string;
  imageUrl: string;
  posterFileName: string;
  warnings: string[];
  valid: boolean;
}

export interface SheetPreviewResult {
  rows: ParsedSheetRow[];
  detectedColumns: Record<string, string>;
  embeddedImagesCount: number;
  totalRows: number;
  validRows: number;
}
