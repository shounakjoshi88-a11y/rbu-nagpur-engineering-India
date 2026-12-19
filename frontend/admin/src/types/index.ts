

export interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  role: "owner" | "admin" | "user";
  banned?: boolean;
  ban_reason?: string | null;
  ban_expires_at?: string | null;
}

export type Tab = "submit" | "mine" | "notifications" | "account" | "approvals" | "users" | "audit";

export interface Flash {
  kind: "ok" | "err";
  text: string;
}

export interface NotifRow {
  id: string;
  type: string;
  title: string;
  body: string | null;
  subject_type: string | null;
  is_read: boolean;
  created_at: string;
}

export interface GitHubReleaseAsset {
  name?: string;
  browser_download_url?: string;
  size?: number;
}

export interface GitHubRelease {
  tag_name?: string;
  name?: string;
  body?: string | null;
  html_url?: string;
  published_at?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: GitHubReleaseAsset[];
}

export interface AppUpdate {
  version: string;
  tag: string;
  notes: string;
  pageUrl: string;
  apkUrl: string;
  apkSize: number;
  publishedAt: string;
}

export type UpdaterStatus = "idle" | "available" | "permission" | "downloading" | "installer" | "saved" | "error";

export interface SubItem {
  id: string;
  status: string;
  [k: string]: unknown;
}

export interface ApprovalRow {
  id: string;
  subject_type: string;
  subject_id: string;
  subject_title: string | null;
  subject_image_url: string | null;
  subject_image_thumb_url: string | null;
  subject_description: string | null;
  subject_starts_at?: string | null;
  subject_ends_at?: string | null;
  subject_venue?: string | null;
  comment: string | null;
  submitter?: { email?: string; full_name?: string | null } | null;
}

export interface InviteRow {
  id: string;
  email: string;
  full_name: string | null;
  role: string;
  expires_at: string;
  accepted_at: string | null;
}

export interface AuditRow {
  id: string;
  created_at: string;
  actor_email: string | null;
  action: string;
  subject_type: string | null;
}