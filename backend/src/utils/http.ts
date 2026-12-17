import type { FastifyReply } from "fastify";

export function fail(reply: FastifyReply, status: number, message: string) {
  return reply.code(status).send({ error: message });
}

export function slugify(input: string): string {
  const s = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return s || "item";
}

/** Copy only whitelisted keys that are present (not undefined) on the body. */
export function pick(body: Record<string, unknown>, fields: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    if (body[f] !== undefined) out[f] = body[f];
  }
  return out;
}

export const CONTENT_STATUSES = ["draft", "pending", "approved", "rejected", "published"];
export const ROLES = ["owner", "admin", "user"];

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v);
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function isEmail(v: unknown): v is string {
  return typeof v === "string" && v.length <= 254 && EMAIL_RE.test(v);
}

export interface DbErrorLike {
  code?: string;
  message?: string;
}

/** Map PostgREST errors to safe client messages (full error stays server-side). */
export function dbMsg(e: DbErrorLike | null | undefined): string {
  if (!e) return "Database error";
  if (e.code === "23505") return "Conflict: duplicate value";
  if (e.code === "42501") return "Forbidden by database policy";
  if (e.code === "P0001" || e.code === "425P01") return e.message || "Operation rejected";
  if (e.code === "22P02") return "Invalid value format";
  return "Database error";
}

/** Map RPC errors to clear HTTP statuses while keeping messages generic. */
export function failRpc(reply: FastifyReply, e: DbErrorLike | null | undefined) {
  const msg = e?.message || "";
  if (/not found/i.test(msg)) return fail(reply, 404, "Not found");
  if (/already decided|no longer pending|already approved|already pending|cannot submit/i.test(msg)) {
    return fail(reply, 409, msg);
  }
  if (/access required|do not have access/i.test(msg)) {
    return fail(reply, 403, msg);
  }
  return fail(reply, 400, dbMsg(e));
}
