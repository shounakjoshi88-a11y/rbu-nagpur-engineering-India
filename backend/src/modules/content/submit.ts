import type { FastifyInstance } from "fastify";
import { mustAuth, staffOnly } from "../../middleware/auth.js";
import { audit } from "../../services/audit.js";
import { notifyOwners } from "../../services/notify.js";
import { fail, isUuid, dbMsg } from "../../utils/http.js";
import type { ContentCfg } from "./types.js";

export function contentSubmitRoute(app: FastifyInstance, cfg: ContentCfg) {
  app.post(`/${cfg.path}/:id/submit`, { preHandler: staffOnly }, async (req, reply) => {
    const { actor, db } = mustAuth(req);
    const { id } = req.params as { id: string };
    if (!isUuid(id)) return fail(reply, 422, "Invalid id");

    const selectFields = [cfg.titleField, "status", ...(cfg.requiredFields ?? [])].join(",");
    const { data: subjectRaw } = await db
      .from(cfg.table)
      .select(selectFields)
      .eq("id", id)
      .maybeSingle();
    const subject = subjectRaw as unknown as Record<string, unknown> | null;
    if (!subject) return fail(reply, 404, "Not found");
    for (const f of cfg.requiredFields ?? []) {
      if (!subject[f]) {
        return fail(reply, 422, `${f} is required before submitting`);
      }
    }

    const { data: existing } = await db
      .from("approvals")
      .select("*")
      .eq("subject_type", cfg.subjectType)
      .eq("subject_id", id)
      .eq("decision", "pending")
      .maybeSingle();
    if (existing) return { data: existing, alreadyPending: true };

    if (subject.status !== "draft" && subject.status !== "rejected") {
      return fail(reply, 409, `Cannot submit content in status '${subject.status}'`);
    }

    const { error: upErr } = await db.from(cfg.table).update({ status: "pending" }).eq("id", id);
    if (upErr) return fail(reply, 400, dbMsg(upErr));

    const { data: approval, error } = await db
      .from("approvals")
      .insert({ subject_type: cfg.subjectType, subject_id: id, submitted_by: actor.id })
      .select("*")
      .single();
    if (error) {
      // Compensate: revert to draft so the row is not stranded in pending.
      await db.from(cfg.table).update({ status: "draft" }).eq("id", id);
      return fail(reply, 400, dbMsg(error));
    }
    const subjectTitle = subject[cfg.titleField] as string | undefined;
    await notifyOwners(db, actor, {
      type: "approval.requested",
      title: "New approval requested",
      body: `${subjectTitle || cfg.subjectType} was submitted by ${actor.email}.`,
      subjectType: cfg.subjectType,
      subjectId: id,
    });
    await audit(db, actor, `${cfg.subjectType}.submitted`, cfg.subjectType, id, { approvalId: approval.id });
    return reply.code(201).send({ data: approval });
  });
}
