import type { FastifyReply, FastifyRequest } from "fastify";
import { userClient, type DbClient } from "../services/supabase.js";
import { fail } from "../utils/http.js";

export type Role = "owner" | "admin" | "user";

export const ALLOWED_EMAIL_DOMAINS = ["rbunagpur.in"] as const;

/** Strict institutional domain check: exactly one @ and an allowlisted domain. */
export function isAllowedEmail(email: unknown): boolean {
  const e = String(email ?? "").trim().toLowerCase();
  const at = e.lastIndexOf("@");
  if (at <= 0 || at !== e.indexOf("@")) return false;
  return (ALLOWED_EMAIL_DOMAINS as readonly string[]).includes(e.slice(at + 1));
}

export const DISALLOWED_MESSAGE = "Use your @rbunagpur.in Google account.";

export interface Actor {
  id: string;
  email: string;
  fullName: string | null;
  role: Role;
  token: string;
}

declare module "fastify" {
  interface FastifyRequest {
    actor?: Actor;
    db?: DbClient;
  }
}

/** Verify the Supabase access token and load the caller's profile + DB client. */
export async function authenticate(req: FastifyRequest, reply: FastifyReply) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return fail(reply, 401, "Missing access token");

  const db = userClient(token);
  const { data: userData, error } = await db.auth.getUser(token);
  if (error || !userData.user) return fail(reply, 401, "Invalid or expired token");

  // Server-side domain guard before any profile/role lookup.
  const email = userData.user.email || "";
  if (!isAllowedEmail(email)) return fail(reply, 403, DISALLOWED_MESSAGE);

  // Security-definer identity RPC: reads the real auth email and active ban.
  const { data: identity, error: idErr } = await db.rpc("api_identity");
  if (idErr || !identity || typeof identity !== "object") {
    return fail(reply, 401, "Invalid or expired session");
  }
  const ident = identity as { allowed?: boolean; banned?: boolean; banned_reason?: string | null };
  if (ident.allowed !== true) return fail(reply, 403, DISALLOWED_MESSAGE);
  if (ident.banned) {
    return fail(reply, 403, ident.banned_reason || "Your account has been banned.");
  }

  const { data: profile, error: pErr } = await db
    .from("profiles")
    .select("id, email, full_name, role")
    .eq("id", userData.user.id)
    .single();
  if (pErr || !profile) return fail(reply, 403, "Profile not found");
  if (!isAllowedEmail(profile.email)) return fail(reply, 403, DISALLOWED_MESSAGE);

  req.actor = {
    id: profile.id,
    email: profile.email,
    fullName: profile.full_name,
    role: profile.role as Role,
    token,
  };
  req.db = db;
}

export function requireRole(...roles: Role[]) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    if (!req.actor) return fail(reply, 401, "Missing access token");
    if (!roles.includes(req.actor.role)) {
      return fail(reply, 403, `Requires role: ${roles.join(" or ")}`);
    }
  };
}

/** Assert actor+db exist (call after authenticate preHandler). */
export function mustAuth(req: FastifyRequest): { actor: Actor; db: DbClient } {
  if (!req.actor || !req.db) throw new Error("authenticate preHandler not applied");
  return { actor: req.actor, db: req.db };
}

export const staffOnly = [authenticate, requireRole("admin", "owner")];
export const ownerOnly = [authenticate, requireRole("owner")];
