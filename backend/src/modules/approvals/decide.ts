import type { FastifyInstance } from "fastify";
import { mustAuth, ownerOnly } from "../../middleware/auth.js";
import { audit, notifyPublish } from "../../services/audit.js";
import { notify } from "../../services/notify.js";
import { fail, isUuid, failRpc } from "../../utils/http.js";
import { TITLE_FIELD } from "./shared.js";

interface DecisionResult {
  approval?: {
    id: string;
    subject_type: string;
    subject_id: string;
    submitted_by: string | null;
    decision: string;
    [key: string]: unknown;
  };
  subject?: Record<string, unknown>;
}

export function approvalDecideRoute(app: FastifyInstance) {
  // Owner decision: one atomic RPC claims the approval and updates the subject.
  app.post("/approvals/:id/decide", { preHandler: ownerOnly }, async (req, reply) => {
    const { actor, db } = mustAuth(req);
    const { id } = req.params as { id: string };
    if (!isUuid(id)) return fail(reply, 422, "Invalid id");
    const body = (req.body || {}) as { decision?: string; comment?: string };
    if (body.decision !== "approved" && body.decision !== "rejected") {
      return fail(reply, 422, "decision must be 'approved' or 'rejected'");
    }
    const decision = body.decision;
    const comment = typeof body.comment === "string" ? body.comment : null;

    const { data: resRaw, error } = await db.rpc("decide_approval", {
      p_approval_id: id,
      p_decision: decision,
      p_comment: comment,
    });
    if (error) return failRpc(reply, error);
    const res = (resRaw || {}) as DecisionResult;
    const approval = res.approval;
    const subject = res.subject || {};
    if (!approval) return fail(reply, 400, "Could not decide approval");

    const subjectType = approval.subject_type;
    const subjectId = approval.subject_id;
    const titleField = TITLE_FIELD[subjectType] || "title";
    const subjectTitle = subject[titleField] as string | undefined;

    // Approved junior -> one draft team profile (dedupe by email).
    if (subjectType === "junior" && decision === "approved") {
      const juniorEmail = typeof subject.email === "string" ? subject.email.trim().toLowerCase() : "";
      if (juniorEmail) {
        const { data: existingTm } = await db
          .from("team_members")
          .select("id")
          .eq("email", juniorEmail)
          .limit(1);
        if (!existingTm || existingTm.length === 0) {
          await db.from("team_members").insert({
            name: String(subject.full_name || ""),
            role_title: "Coordinator",
            year: subject.year ?? null,
            branch: subject.branch ?? null,
            email: juniorEmail,
            status: "draft",
            created_by: actor.id,
          });
        }
      }
    }

    await audit(db, actor, "approval.decided", subjectType, subjectId, {
      approvalId: id,
      decision,
    });
    if (approval.submitted_by && approval.submitted_by !== actor.id) {
      await notify(db, approval.submitted_by, {
        type: "approval.decided",
        title: decision === "approved" ? "Approved" : "Rejected",
        body: `${subjectTitle || subjectType} was ${decision}.`,
        subjectType,
        subjectId,
      });
    }
    if (decision === "approved") {
      void notifyPublish(subjectType, subjectId);
    }
    return { data: approval };
  });
}
