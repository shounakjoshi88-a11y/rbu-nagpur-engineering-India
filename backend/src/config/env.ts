import "dotenv/config";

function must(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required env var: ${name}`);
  return v;
}

export const env = {
  port: Number(process.env.PORT || 3000),
  host: process.env.HOST || "0.0.0.0",
  nodeEnv: process.env.NODE_ENV || "development",
  supabaseUrl: must("SUPABASE_URL"),
  supabaseAnonKey: must("SUPABASE_ANON_KEY"),
  adminOrigin: (process.env.ADMIN_ORIGIN || "http://localhost:5174,http://localhost,https://localhost")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  vercelDeployHook: process.env.VERCEL_DEPLOY_HOOK_URL || "",
  // Firebase service-account JSON (whole file contents) for FCM HTTP v1 sends.
  // Empty = push disabled, in-app notifications still work.
  fcmServiceAccount: process.env.FCM_SERVICE_ACCOUNT || "",
  // Behind Vercel's single edge proxy, trust one hop so rate limiting keys on
  // the real client IP from X-Forwarded-For instead of the proxy address.
  trustProxy: process.env.TRUST_PROXY === "true" ? true : process.env.VERCEL === "1" ? 1 : false,
};
