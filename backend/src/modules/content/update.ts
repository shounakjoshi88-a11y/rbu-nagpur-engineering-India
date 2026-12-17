import type { FastifyInstance } from "fastify";
import { mustAuth, staffOnly } from "../../middleware/auth.js";
import { audit } from "../../services/audit.js";
import { fail, pick, slugify, isUuid, dbMsg, CONTENT_STATUSES } from "../../utils/http.js";
import type { ContentCfg } from "./types.js";
import { validateRow } from "./validation.js";

export function contentUpdateRoute(app: FastifyInstance, cfg: ContentCfg) {
  const hasSlug = cfg.fields.includes("slug");

  app.patch(`/${cfg.path}/:id`, { preHandler: staffOnly }, async (req, reply) => {
    const { actor, db } = mustAuth(req);
    const { id } = req.params as { id: string };
    if (!isUuid(id)) return fail(reply, 422, "Invalid id");
    const body = (req.body || {}) as Record<string, unknown>;

    const { data: current } = await db.from(cfg.table).select("status").eq("id", id).maybeSingle();
    if (!current) return fail(reply, 404, "Not found");
    const curStatus = current.status as string;

    const updates = pick(body, cfg.fields);
    if (hasSlug && updates.slug !== undefined) {
      if (typeof updates.slug !== "string") return fail(reply, 422, "slug must be a string");
      updates.slug = slugify(updates.slug);
    }
    const invalid = validateRow(updates, cfg.titleField, false, cfg.requiredFields);
    if (invalid) return fail(reply, 422, invalid);

    if (body.status !== undefined) {
      if (typeof body.status !== "string" || !CONTENT_STATUSES.includes(body.status)) {
        return fail(reply, 422, "Invalid status");
      }
      if (actor.role === "owner") {
        updates.status = body.status;
        if (body.status === "published") updates.published_at = new Date().toISOString();
      } else {
        if (body.status !== "draft") {
          return fail(reply, 403, "Only the owner can publish, approve or reject content");
        }
        if (curStatus !== "pending" && curStatus !== "rejected") {
          return fail(reply, 409, "Only pending or rejected content can be reverted to draft");
        }
        updates.status = "draft";
      }
    }

    // Non-owners may only edit draft/rejected rows; pending freezes until
    // they withdraw it to draft in the same request.
    if (actor.role !== "owner") {
      if (curStatus === "published" || curStatus === "approved") {
        return fail(reply, 403, "Published content can only be edited by the owner");
      }
      if (curStatus === "pending" && body.status !== "draft") {
        return fail(reply, 403, "Pending content is frozen; revert to draft to edit");
      }
    }
    if (Object.keys(updates).length === 0) return fail(reply, 422, "No updatable fields provided");

    const { data, error } = await db.from(cfg.table).update(updates).eq("id", id).select("*").single();
    if (error) return fail(reply, 400, dbMsg(error));

    // A database trigger clears the pending approval whenever a subject
    // leaves the pending state (including a revert to draft).
    await audit(db, actor, `${cfg.subjectType}.updated`, cfg.subjectType, id, { fields: Object.keys(updates) });
    return { data };
  });
}
