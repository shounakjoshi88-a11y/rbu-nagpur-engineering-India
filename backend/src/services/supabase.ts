import { createClient } from "@supabase/supabase-js";
import { env } from "../config/env.js";

/** Anonymous client: subject to RLS as anon (used for public reads). */
export function anonClient() {
  return createClient(env.supabaseUrl, env.supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Client acting as the signed-in user: RLS enforces role policies. */
export function userClient(token: string) {
  return createClient(env.supabaseUrl, env.supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export type DbClient = ReturnType<typeof userClient>;
