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
      if (actor.role !== "owner") {
        return fail(reply, 403, "Only the owner can change status directly; submit for approval instead");
      }
      if (!CONTENT_STATUSES.includes(body.status as string)) return fail(reply, 422, "Invalid status");
      updates.status = body.status;
      if (body.status === "published") updates.published_at = new Date().toISOString();
    }

    // Non-owners may only edit draft/rejected rows; pending freezes (withdraw to draft first).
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

    if (curStatus === "pending" && updates.status === "draft") {
      await db.rpc("cancel_pending_approval", { p_subject_type: cfg.subjectType, p_subject_id: id });
    }
    await audit(db, actor, `${cfg.subjectType}.updated`, cfg.subjectType, id, { fields: Object.keys(updates) });
    return { data };
  });
}
