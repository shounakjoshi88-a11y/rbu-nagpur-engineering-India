import type { FastifyInstance } from "fastify";
import { mustAuth, ownerOnly } from "../../middleware/auth.js";
import { audit, notifyPublish } from "../../services/audit.js";
import { notify } from "../../services/notify.js";
import { fail, isUuid, dbMsg } from "../../utils/http.js";
import { TABLE_BY_SUBJECT, TITLE_FIELD } from "./shared.js";

export function approvalDecideRoute(app: FastifyInstance) {
  // Owner decision: atomic claim, then publish/reject the subject.
  app.post("/approvals/:id/decide", { preHandler: ownerOnly }, async (req, reply) => {
    const { actor, db } = mustAuth(req);
    const { id } = req.params as { id: string };
    if (!isUuid(id)) return fail(reply, 422, "Invalid id");
    const body = (req.body || {}) as { decision?: string; comment?: string };
    if (body.decision !== "approved" && body.decision !== "rejected") {
      return fail(reply, 422, "decision must be 'approved' or 'rejected'");
    }
    const decision = body.decision;

    const { data: approval, error: fetchErr } = await db
      .from("approvals")
      .select("*")
      .eq("id", id)
      .single();
    if (fetchErr || !approval) return fail(reply, 404, "Approval not found");

    const table = TABLE_BY_SUBJECT[approval.subject_type as string];
    if (!table) return fail(reply, 422, `Unknown subject_type: ${approval.subject_type}`);

    const titleField = TITLE_FIELD[approval.subject_type as string] || "title";
    const { data: subjBefore } = await db
      .from(table)
      .select("*")
      .eq("id", approval.subject_id)
      .maybeSingle();
    if (!subjBefore) return fail(reply, 404, "Subject not found");
    if (subjBefore.status !== "pending") {
      return fail(reply, 409, "Subject is no longer pending (stale submission)");
    }
    const subjRow = subjBefore as Record<string, unknown>;
    const subjectTitle = subjRow[titleField] as string | undefined;

    // Atomic claim: only one concurrent decide can move the row out of pending.
    const { data: decided, error: updErr } = await db
      .from("approvals")
      .update({
        decision,
        reviewer_id: actor.id,
        comment: typeof body.comment === "string" ? body.comment.slice(0, 1000) : null,
        decided_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("decision", "pending")
      .select("*")
      .maybeSingle();
    if (updErr) return fail(reply, 400, dbMsg(updErr));
    if (!decided) return fail(reply, 409, "This submission was already decided");

    let subjectUpdate: Record<string, unknown> =
      decision === "approved"
        ? { status: "published", published_at: new Date().toISOString() }
        : { status: "rejected" };
    if (approval.subject_type === "junior" && decision === "approved") {
      subjectUpdate = { status: "approved", reviewed_by: actor.id };
    }
    const { error: subjErr } = await db.from(table).update(subjectUpdate).eq("id", approval.subject_id);
    if (subjErr) return fail(reply, 400, dbMsg(subjErr));

    // Approved junior -> one draft team profile (dedupe by email).
    if (approval.subject_type === "junior" && decision === "approved") {
      const { data: junior } = await db.from("juniors").select("*").eq("id", approval.subject_id).maybeSingle();
      if (junior) {
        const { data: existingTm } = await db
          .from("team_members")
          .select("id")
          .eq("email", junior.email)
          .limit(1);
        if (!existingTm || existingTm.length === 0) {
          await db.from("team_members").insert({
            name: junior.full_name,
            role_title: "Coordinator",
            year: junior.year,
            branch: junior.branch,
            status: "draft",
            created_by: approval.submitted_by,
          });
        }
      }
    }

    await audit(db, actor, "approval.decided", approval.subject_type, approval.subject_id, {
      approvalId: id,
      decision,
    });
    if (approval.submitted_by && approval.submitted_by !== actor.id) {
      await notify(db, approval.submitted_by, {
        type: "approval.decided",
        title: decision === "approved" ? "Approved" : "Rejected",
        body: `${subjectTitle || approval.subject_type} was ${decision}.`,
        subjectType: approval.subject_type,
        subjectId: approval.subject_id,
      });
    }
    if (decision === "approved") {
      void notifyPublish(approval.subject_type, approval.subject_id);
    }
    return { data: decided };
  });
}
