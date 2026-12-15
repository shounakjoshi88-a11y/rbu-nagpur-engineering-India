import type { FastifyInstance } from "fastify";
import { mustAuth, staffOnly, ownerOnly } from "../middleware/auth.js";
import { audit, notifyPublish } from "../services/audit.js";
import { notify } from "../services/notify.js";
import { fail, isUuid, dbMsg } from "../utils/http.js";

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
const IMAGE_FIELDS: Record<string, string[]> = {
  event: ["title", "image_url", "image_thumb_url", "description"],
  post: ["title", "image_url", "image_thumb_url", "excerpt"],
  team_member: ["name", "photo_url", "photo_thumb_url"],
  junior: ["full_name"],
};

export async function approvalRoutes(app: FastifyInstance) {
  // Owner queue: pending approvals enriched with subject title + image preview.
  app.get("/approvals", { preHandler: ownerOnly }, async (req, reply) => {
    const { db } = mustAuth(req);
    const q = req.query as { decision?: string };
    if (q.decision && !["pending", "approved", "rejected"].includes(q.decision)) {
      return fail(reply, 422, "Invalid decision filter");
    }
    let query = db
      .from("approvals")
      .select("*, submitter:profiles!approvals_submitted_by_fkey(email, full_name, role)")
      .order("created_at", { ascending: false })
      .limit(200);
    if (q.decision) query = query.eq("decision", q.decision);
    const { data, error } = await query;
    if (error) return fail(reply, 400, dbMsg(error));

    // Batch-fetch subjects per type (one query per type, not per row).
    const titles = new Map<string, Record<string, unknown>>();
    const byType = new Map<string, string[]>();
    for (const row of data || []) {
      const t = row.subject_type as string;
      if (!byType.has(t)) byType.set(t, []);
      byType.get(t)!.push(row.subject_id as string);
    }
    for (const [type, ids] of byType) {
      const table = TABLE_BY_SUBJECT[type];
      if (!table) continue;
      void IMAGE_FIELDS[type];
      const { data: subjects } = await db.from(table).select("*").in("id", ids);
      for (const s of subjects || []) titles.set(`${type}:${s.id}`, s as Record<string, unknown>);
    }
    const enriched = (data || []).map((row: Record<string, unknown>) => {
      const subj = titles.get(`${row.subject_type}:${row.subject_id}`);
      const titleField = TITLE_FIELD[row.subject_type as string] || "title";
      return {
        ...row,
        subject_title: (subj?.[titleField] as string) || null,
        subject_image_url: (subj?.image_url as string) || (subj?.photo_url as string) || null,
        subject_image_thumb_url:
          (subj?.image_thumb_url as string) || (subj?.photo_thumb_url as string) || null,
        subject_description: (subj?.description as string) || (subj?.excerpt as string) || null,
        subject_starts_at: (subj?.starts_at as string) || null,
        subject_ends_at: (subj?.ends_at as string) || null,
        subject_venue: (subj?.venue as string) || null,
      };
    });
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
    if (error) return fail(reply, 400, dbMsg(error));
    return { data };
  });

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
