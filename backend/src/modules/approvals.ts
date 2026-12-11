import type { FastifyInstance } from "fastify";
import { authenticate, requireRole, mustAuth, staffOnly, ownerOnly } from "../middleware/auth.js";
import { audit, notifyPublish } from "../services/audit.js";
import { notify } from "../services/notify.js";
import { fail } from "../utils/http.js";

const TABLE_BY_SUBJECT: Record<string, string> = {
  event: "events",
  post: "posts",
  team_member: "team_members",
  junior: "juniors",
};
const TITLE_FIELD: Record<string, string> = {
  event: "title",
  post: "title",
  team_member: "name",
  junior: "full_name",
};

export async function approvalRoutes(app: FastifyInstance) {
  // Owner queue: pending approvals enriched with the subject's title.
  app.get("/approvals", { preHandler: ownerOnly }, async (req, reply) => {
    const { db } = mustAuth(req);
    const q = req.query as { decision?: string };
    let query = db
      .from("approvals")
      .select("*, submitter:profiles!approvals_submitted_by_fkey(email, full_name, role)")
      .order("created_at", { ascending: false })
      .limit(200);
    if (q.decision) query = query.eq("decision", q.decision);
    const { data, error } = await query;
    if (error) return fail(reply, 400, error.message);

    const enriched = await Promise.all(
      (data || []).map(async (row: Record<string, unknown>) => {
        const table = TABLE_BY_SUBJECT[row.subject_type as string];
        const titleField = TITLE_FIELD[row.subject_type as string] || "title";
        let subjectTitle: string | null = null;
        if (table) {
          const { data: subj } = await db.from(table).select(titleField).eq("id", row.subject_id).maybeSingle();
          const subjRow = subj as Record<string, unknown> | null;
          subjectTitle = (subjRow?.[titleField] as string) || null;
        }
        return { ...row, subject_title: subjectTitle };
      })
    );
    return { data: enriched };
  });

  // Staff: my submissions with their latest decision state.
  app.get("/approvals/mine", { preHandler: staffOnly }, async (req, reply) => {
    const { db, actor } = mustAuth(req);
    const { data, error } = await db
      .from("approvals")
      .select("*")
      .eq("submitted_by", actor.id)
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) return fail(reply, 400, error.message);
    return { data };
  });

  // Owner decision: publishes the subject (or records a rejection).
  app.post("/approvals/:id/decide", { preHandler: ownerOnly }, async (req, reply) => {
    const { actor, db } = mustAuth(req);
    const { id } = req.params as { id: string };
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
    if (approval.decision !== "pending") return fail(reply, 409, "This submission was already decided");

    const table = TABLE_BY_SUBJECT[approval.subject_type as string];
    if (!table) return fail(reply, 422, `Unknown subject_type: ${approval.subject_type}`);

    const titleField = TITLE_FIELD[approval.subject_type as string] || "title";
    const { data: subjBefore } = await db.from(table).select(titleField).eq("id", approval.subject_id).maybeSingle();
    const subjectTitle = (subjBefore as Record<string, unknown> | null)?.[titleField] as string | undefined;

    const { data: decided, error: updErr } = await db
      .from("approvals")
      .update({
        decision,
        reviewer_id: actor.id,
        comment: body.comment || null,
        decided_at: new Date().toISOString(),
      })
      .eq("id", id)
      .select("*")
      .single();
    if (updErr) return fail(reply, 400, updErr.message);

    let subjectUpdate: Record<string, unknown> =
      decision === "approved" ? { status: "published", published_at: new Date().toISOString() } : { status: "rejected" };
    if (approval.subject_type === "junior" && decision === "approved") {
      // Candidates become approved registrations, not public posts.
      subjectUpdate = { status: "approved", reviewed_by: actor.id };
    }
    const { error: subjErr } = await db.from(table).update(subjectUpdate).eq("id", approval.subject_id);
    if (subjErr) return fail(reply, 400, subjErr.message);

    // Approved junior -> draft team profile ready for the owner to publish.
    if (approval.subject_type === "junior" && decision === "approved") {
      const { data: junior } = await db.from("juniors").select("*").eq("id", approval.subject_id).maybeSingle();
      if (junior) {
        await db.from("team_members").insert({
          name: junior.full_name,
          role_title: "Coordinator",
          year: junior.year,
          branch: junior.branch,
          email: junior.email,
          status: "draft",
          created_by: approval.submitted_by,
        });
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
