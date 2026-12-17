import type { FastifyInstance } from "fastify";
import { mustAuth, staffOnly } from "../../middleware/auth.js";
import { audit } from "../../services/audit.js";
import { notifyOwners } from "../../services/notify.js";
import { fail, pick, slugify, dbMsg } from "../../utils/http.js";
import type { ContentCfg } from "./types.js";
import { validateRow } from "./validation.js";

export function contentCreateRoute(app: FastifyInstance, cfg: ContentCfg) {
  const hasSlug = cfg.fields.includes("slug");

  app.post(`/${cfg.path}`, { preHandler: staffOnly }, async (req, reply) => {
    const { actor, db } = mustAuth(req);
    const body = (req.body || {}) as Record<string, unknown>;
    const row = pick(body, cfg.fields);
    const invalid = validateRow(row, cfg.titleField, true, cfg.requiredFields);
    if (invalid) return fail(reply, 422, invalid);
    const title = row[cfg.titleField] as string;
    if (hasSlug) row.slug = slugify(typeof body.slug === "string" && body.slug ? body.slug : title);
    row.created_by = actor.id;

    let data: unknown = null;
    let error: { message: string; code?: string } | null = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      const res = await db.from(cfg.table).insert(row).select("*").single();
      data = res.data;
      error = res.error;
      if (!error) break;
      if (error.code === "23505" && hasSlug) {
        row.slug = `${slugify(title)}-${Math.floor(Math.random() * 9000 + 1000)}`;
        continue;
      }
      break;
    }
    if (error) return fail(reply, 400, dbMsg(error));
    const created = data as { id: string; [k: string]: unknown };

    // One-request create + submit: the admin app sends `submit: true` so the
    // row, its pending approval, owner notification and audit entry all land
    // in a single round trip instead of POST -> POST.
    if (body.submit === true) {
      const { error: upErr } = await db.from(cfg.table).update({ status: "pending" }).eq("id", created.id);
      if (upErr) return fail(reply, 400, dbMsg(upErr));
      const { data: approval, error: apprErr } = await db
        .from("approvals")
        .insert({ subject_type: cfg.subjectType, subject_id: created.id, submitted_by: actor.id })
        .select("*")
        .single();
      if (apprErr) {
        // Compensate: revert to draft so the row is not stranded in pending.
        await db.from(cfg.table).update({ status: "draft" }).eq("id", created.id);
        return fail(reply, 400, dbMsg(apprErr));
      }
      await notifyOwners(db, actor, {
        type: "approval.requested",
        title: "New approval requested",
        body: `${title} was submitted by ${actor.email}.`,
        subjectType: cfg.subjectType,
        subjectId: created.id,
      });
      await audit(db, actor, `${cfg.subjectType}.submitted`, cfg.subjectType, created.id, {
        approvalId: approval.id,
        [cfg.titleField]: title,
      });
      return reply.code(201).send({ data: { ...created, status: "pending" }, approval });
    }

    await audit(db, actor, `${cfg.subjectType}.created`, cfg.subjectType, created.id, {
      [cfg.titleField]: title,
    });
    return reply.code(201).send({ data });
  });
}
