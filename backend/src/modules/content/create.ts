import type { FastifyInstance } from "fastify";
import { mustAuth, staffOnly } from "../../middleware/auth.js";
import { audit } from "../../services/audit.js";
import { notifyOwners } from "../../services/notify.js";
import { fail, pick, slugify, dbMsg, failRpc } from "../../utils/http.js";
import type { ContentCfg } from "./types.js";
import { validateRow } from "./validation.js";

interface SubmitResult {
  approval?: { id: string };
  already_pending?: boolean;
}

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

    // One-request create + submit: the atomic RPC flips the row to pending
    // and inserts the single pending approval in one transaction.
    if (body.submit === true) {
      const { data: subjRaw, error: subErr } = await db.rpc("submit_subject", {
        p_subject_type: cfg.subjectType,
        p_subject_id: created.id,
      });
      if (subErr) {
        // Compensate: remove the brand-new draft if the caller is allowed to.
        await db.from(cfg.table).delete().eq("id", created.id).eq("status", "draft");
        return failRpc(reply, subErr);
      }
      const result = (subjRaw || {}) as SubmitResult;
      const approval = result.approval;
      await notifyOwners(db, actor, {
        type: "approval.requested",
        title: "New approval requested",
        body: `${title} was submitted by ${actor.email}.`,
        subjectType: cfg.subjectType,
        subjectId: created.id,
      });
      await audit(db, actor, `${cfg.subjectType}.submitted`, cfg.subjectType, created.id, {
        approvalId: approval?.id,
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
