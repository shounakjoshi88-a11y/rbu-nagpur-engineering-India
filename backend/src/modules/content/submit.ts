import type { FastifyInstance } from "fastify";
import { mustAuth, staffOnly } from "../../middleware/auth.js";
import { audit } from "../../services/audit.js";
import { notifyOwners } from "../../services/notify.js";
import { fail, isUuid, failRpc } from "../../utils/http.js";
import type { ContentCfg } from "./types.js";

interface SubmitResult {
  approval?: { id: string };
  already_pending?: boolean;
}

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

    const { data: resRaw, error } = await db.rpc("submit_subject", {
      p_subject_type: cfg.subjectType,
      p_subject_id: id,
    });
    if (error) return failRpc(reply, error);
    const res = (resRaw || {}) as SubmitResult;
    const approval = res.approval;
    if (!approval) return fail(reply, 400, "Could not submit content");
    if (res.already_pending) return { data: approval, alreadyPending: true };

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
