import type { FastifyInstance } from "fastify";
import { authenticate, requireRole, mustAuth, staffOnly } from "../middleware/auth.js";
import { audit } from "../services/audit.js";
import { notifyOwners } from "../services/notify.js";
import { fail, pick, isUuid, isEmail, dbMsg } from "../utils/http.js";

const FIELDS = ["full_name", "email", "phone", "college", "year", "branch", "interests"];

/** Junior candidate registrations: created by admins, decided by the owner. */
export async function juniorRoutes(app: FastifyInstance) {
  app.post("/juniors", { preHandler: staffOnly }, async (req, reply) => {
    const { actor, db } = mustAuth(req);
    const body = (req.body || {}) as Record<string, unknown>;
    if (typeof body.full_name !== "string" || !body.full_name.trim()) return fail(reply, 422, "full_name is required");
    if (body.full_name.trim().length > 120) return fail(reply, 422, "full_name is too long");
    if (!isEmail(body.email)) return fail(reply, 422, "A valid email is required");
    for (const f of FIELDS) {
      const v = body[f];
      if (v !== undefined && v !== null && typeof v !== "string") return fail(reply, 422, `${f} must be a string`);
      if (typeof v === "string" && v.length > 2000) return fail(reply, 422, `${f} is too long`);
    }

    const row = { ...pick(body, FIELDS), status: "pending", created_by: actor.id };
    const { data, error } = await db.from("juniors").insert(row).select("*").single();
    if (error) return fail(reply, 400, dbMsg(error));

    const { data: approval, error: aErr } = await db
      .from("approvals")
      .insert({ subject_type: "junior", subject_id: data.id, submitted_by: actor.id })
      .select("*")
      .single();
    if (aErr) return fail(reply, 400, dbMsg(aErr));

    await notifyOwners(db, actor, {
      type: "approval.requested",
      title: "New candidate registered",
      body: `${String(body.full_name)} (${String(body.email)}) was registered by ${actor.email}.`,
      subjectType: "junior",
      subjectId: data.id,
    });
    await audit(db, actor, "junior.registered", "junior", data.id, {});
    return reply.code(201).send({ data, approval });
  });

  app.get("/juniors", { preHandler: staffOnly }, async (req, reply) => {
    const { db, actor } = mustAuth(req);
    const q = req.query as { status?: string; mine?: string };
    let query = db.from("juniors").select("*").order("created_at", { ascending: false }).limit(200);
    if (q.status) query = query.eq("status", q.status);
    // Non-owners only ever see their own registrations (PII scoping).
    if (actor.role !== "owner") query = query.eq("created_by", actor.id);
    const { data, error } = await query;
    if (error) return fail(reply, 400, dbMsg(error));
    return { data };
  });

  app.get("/juniors/:id", { preHandler: staffOnly }, async (req, reply) => {
    const { db, actor } = mustAuth(req);
    const { id } = req.params as { id: string };
    if (!isUuid(id)) return fail(reply, 422, "Invalid id");
    const { data, error } = await db.from("juniors").select("*").eq("id", id).single();
    if (error) return fail(reply, 404, "Not found");
    if (actor.role !== "owner" && data.created_by !== actor.id) return fail(reply, 404, "Not found");
    return { data };
  });

  app.patch("/juniors/:id", { preHandler: staffOnly }, async (req, reply) => {
    const { actor, db } = mustAuth(req);
    const { id } = req.params as { id: string };
    if (!isUuid(id)) return fail(reply, 422, "Invalid id");
    const { data: current } = await db.from("juniors").select("status, created_by").eq("id", id).maybeSingle();
    if (!current) return fail(reply, 404, "Not found");
    if (actor.role !== "owner" && current.created_by !== actor.id) return fail(reply, 404, "Not found");
    if (actor.role !== "owner" && current.status !== "draft" && current.status !== "rejected") {
      return fail(reply, 403, "Only draft/rejected candidates can be edited; pending ones are frozen");
    }
    const updates = pick((req.body || {}) as Record<string, unknown>, FIELDS);
    if (updates.email !== undefined && !isEmail(updates.email)) return fail(reply, 422, "A valid email is required");
    if (Object.keys(updates).length === 0) return fail(reply, 422, "No updatable fields provided");
    const { data, error } = await db.from("juniors").update(updates).eq("id", id).select("*").single();
    if (error) return fail(reply, 400, dbMsg(error));
    await audit(db, actor, "junior.updated", "junior", id, { fields: Object.keys(updates) });
    return { data };
  });

  app.delete("/juniors/:id", { preHandler: [authenticate, requireRole("owner")] }, async (req, reply) => {
    const { actor, db } = mustAuth(req);
    const { id } = req.params as { id: string };
    if (!isUuid(id)) return fail(reply, 422, "Invalid id");
    const { data: deleted, error } = await db.from("juniors").delete().eq("id", id).select("id");
    if (error) return fail(reply, 400, dbMsg(error));
    if (!deleted || deleted.length === 0) return fail(reply, 404, "Not found");
    await audit(db, actor, "junior.deleted", "junior", id);
    return { ok: true };
  });

  // Resubmit after rejection (or a draft that never went through).
  app.post("/juniors/:id/submit", { preHandler: staffOnly }, async (req, reply) => {
    const { actor, db } = mustAuth(req);
    const { id } = req.params as { id: string };
    if (!isUuid(id)) return fail(reply, 422, "Invalid id");

    const { data: existing } = await db
      .from("approvals")
      .select("*")
      .eq("subject_type", "junior")
      .eq("subject_id", id)
      .eq("decision", "pending")
      .maybeSingle();
    if (existing) return { data: existing, alreadyPending: true };

    const { data: junior, error: fetchErr } = await db.from("juniors").select("*").eq("id", id).maybeSingle();
    if (fetchErr || !junior) return fail(reply, 404, "Junior not found");
    if (actor.role !== "owner" && junior.created_by !== actor.id) return fail(reply, 404, "Junior not found");
    if (junior.status === "approved" || junior.status === "published") {
      return fail(reply, 409, "This candidate was already approved");
    }

    const { error: upErr } = await db.from("juniors").update({ status: "pending" }).eq("id", id);
    if (upErr) return fail(reply, 400, dbMsg(upErr));

    const { data: approval, error } = await db
      .from("approvals")
      .insert({ subject_type: "junior", subject_id: id, submitted_by: actor.id })
      .select("*")
      .single();
    if (error) return fail(reply, 400, dbMsg(error));

    await notifyOwners(db, actor, {
      type: "approval.requested",
      title: "Candidate resubmitted",
      body: `${String(junior.full_name)} was resubmitted by ${actor.email}.`,
      subjectType: "junior",
      subjectId: id,
    });
    await audit(db, actor, "junior.resubmitted", "junior", id, { approvalId: approval.id });
    return reply.code(201).send({ data: approval });
  });
}
