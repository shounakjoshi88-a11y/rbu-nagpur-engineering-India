import type { FastifyInstance } from "fastify";
import { mustAuth, staffOnly, ownerOnly } from "../../middleware/auth.js";
import { fail, dbMsg } from "../../utils/http.js";
import { TABLE_BY_SUBJECT, TITLE_FIELD, IMAGE_FIELDS } from "./shared.js";

export function approvalListRoutes(app: FastifyInstance) {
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
}
