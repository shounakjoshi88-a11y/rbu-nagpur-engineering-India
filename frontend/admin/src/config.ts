

export const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || "https://oyqaczokmcryycxbwjia.supabase.co";
export const SUPABASE_ANON_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY || "sb_publishable_al6WwRy2wRa0xSJlP_Sjuw_yCVrR4yd";
export const API_URL = (import.meta.env.VITE_API_URL || "http://127.0.0.1:3100").replace(/\/$/, "");

// Public OAuth client ID used only for the web Google Identity Services
// button. The client secret never belongs in the client bundle.
export const GOOGLE_GIS_CLIENT_ID =
  import.meta.env.VITE_GOOGLE_GIS_CLIENT_ID ||
  "873037976099-dkaj4vp4t5397e07gea7lhu444ncqi4p.apps.googleusercontent.com";

// Access eligibility is decided only by the database's private allowlist.
// The client never mirrors or describes that rule.
export const NATIVE_AUTH_REDIRECT = "in.rbu.eiadmin://auth-callback";
export const PENDING_INVITE_KEY = "ei_pending_invite";

// GitHub Releases tagged android-v* are the source of truth for the latest
// Android build. Web builds read the same data for the Account version card.
export const APP_RELEASE_REPO = "shounakjoshi88-a11y/rbu-nagpur-engineering-India";
export const APP_RELEASE_PREFIX = "android-v";
export const APP_RELEASES_API = `https://api.github.com/repos/${APP_RELEASE_REPO}/releases?per_page=15`;
export const UPDATE_CACHE_KEY = "ei_update_cache_v1";
export const UPDATE_DISMISSED_KEY = "ei_update_dismissed_v1";
export const UPDATE_NOTIFIED_KEY = "ei_update_notified_v1";
export const UPDATE_CACHE_MS = 10 * 60 * 1000;