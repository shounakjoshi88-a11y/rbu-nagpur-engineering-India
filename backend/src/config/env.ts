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
  trustProxy: process.env.TRUST_PROXY === "true",
};
