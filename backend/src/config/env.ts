import "dotenv/config";

function must(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required env var: ${name}`);
  return v;
}

const ADMIN_ORIGINS = (
  process.env.ADMIN_ORIGIN || "http://localhost:5174,http://localhost,https://localhost"
)
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

function isLocalOrigin(origin: string): boolean {
  try {
    const host = new URL(origin).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
  } catch {
    return true;
  }
}

/** Public admin origin for user-facing links (invites): first https non-localhost entry. */
const PUBLIC_ADMIN_ORIGIN =
  ADMIN_ORIGINS.find((o) => o.startsWith("https://") && !isLocalOrigin(o)) ||
  ADMIN_ORIGINS.find((o) => !isLocalOrigin(o)) ||
  ADMIN_ORIGINS[0] ||
  "";

export const env = {
  port: Number(process.env.PORT || 3000),
  host: process.env.HOST || "0.0.0.0",
  nodeEnv: process.env.NODE_ENV || "development",
  supabaseUrl: must("SUPABASE_URL"),
  supabaseAnonKey: must("SUPABASE_ANON_KEY"),
  adminOrigin: ADMIN_ORIGINS,
  publicAdminOrigin: PUBLIC_ADMIN_ORIGIN,
  vercelDeployHook: process.env.VERCEL_DEPLOY_HOOK_URL || "",
  // Firebase service-account JSON (whole file contents) for FCM HTTP v1 sends.
  // Empty = push disabled, in-app notifications still work.
  fcmServiceAccount: process.env.FCM_SERVICE_ACCOUNT || "",
  // Behind Vercel's single edge proxy, trust one hop so rate limiting keys on
  // the real client IP from X-Forwarded-For instead of the proxy address.
  trustProxy: process.env.TRUST_PROXY === "true" ? true : process.env.VERCEL === "1" ? 1 : false,
};
