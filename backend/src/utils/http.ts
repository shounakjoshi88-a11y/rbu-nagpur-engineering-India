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
