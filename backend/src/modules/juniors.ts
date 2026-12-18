import type { FastifyInstance } from "fastify";
import { authenticate, requireRole, mustAuth, staffOnly } from "../middleware/auth.js";
import { audit } from "../services/audit.js";
import { notifyOwners } from "../services/notify.js";
import { fail, pick, isUuid, isEmail, dbMsg, failRpc, CONTENT_STATUSES } from "../utils/http.js";

const FIELDS = ["full_name", "email", "phone", "college", "year", "branch", "interests"];

interface JuniorRow {
  id: string;
  full_name: string;
  email: string;
  status: string;
  created_by: string | null;
  [key: string]: unknown;
}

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

    const { data: resRaw, error } = await db.rpc("register_junior", {
      p_full_name: body.full_name.trim(),
      p_email: String(body.email).trim().toLowerCase(),
      p_phone: typeof body.phone === "string" ? body.phone : null,
      p_college: typeof body.college === "string" ? body.college : null,
      p_year: typeof body.year === "string" ? body.year : null,
      p_branch: typeof body.branch === "string" ? body.branch : null,
      p_interests: typeof body.interests === "string" ? body.interests : null,
    });
    if (error) return failRpc(reply, error);
    const res = (resRaw || {}) as { data?: JuniorRow; approval?: { id: string } };
    const data = res.data;
    const approval = res.approval;
    if (!data || !approval) return fail(reply, 400, "Could not register candidate");

    await notifyOwners(db, actor, {
      type: "approval.requested",
      title: "New candidate registered",
      body: `${data.full_name} (${data.email}) was registered by ${actor.email}.`,
      subjectType: "junior",
      subjectId: data.id,
    });
    await audit(db, actor, "junior.registered", "junior", data.id, {});
    return reply.code(201).send({ data, approval });
  });

  app.get("/juniors", { preHandler: staffOnly }, async (req, reply) => {
    const { db, actor } = mustAuth(req);
    const q = req.query as { status?: string; mine?: string };
    if (q.status && !CONTENT_STATUSES.includes(q.status)) return fail(reply, 422, "Invalid status filter");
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
    if (actor.role !== "owner" && current.status !== "draft" && current.status !== "rejected" && current.status !== "pending") {
      return fail(reply, 403, "Only draft or rejected candidates can be edited; approved ones are frozen");
    }
    if (current.status === "pending" && actor.role !== "owner") {
      return fail(reply, 403, "Only draft or rejected candidates can be edited; pending ones are frozen");
    }
    if (current.status === "approved" || current.status === "published") {
      return fail(reply, 403, "This candidate was already approved");
    }
    const updates = pick((req.body || {}) as Record<string, unknown>, FIELDS);
    for (const f of Object.keys(updates)) {
      if (typeof updates[f] !== "string") return fail(reply, 422, `${f} must be a string`);
      const v = (updates[f] as string).trim();
      if (f === "full_name") {
        if (!v) return fail(reply, 422, "full_name is required");
        if (v.length > 120) return fail(reply, 422, "full_name is too long");
        updates[f] = v;
      } else if (f === "email") {
        if (!isEmail(v)) return fail(reply, 422, "A valid email is required");
        updates[f] = v.toLowerCase();
      } else {
        if (v.length > 2000) return fail(reply, 422, `${f} is too long`);
        updates[f] = v;
      }
    }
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

    const { data: junior, error: fetchErr } = await db
      .from("juniors")
      .select("id, full_name, created_by, status")
      .eq("id", id)
      .maybeSingle();
    if (fetchErr || !junior) return fail(reply, 404, "Junior not found");
    if (actor.role !== "owner" && junior.created_by !== actor.id) return fail(reply, 404, "Junior not found");

    const { data: resRaw, error } = await db.rpc("submit_subject", {
      p_subject_type: "junior",
      p_subject_id: id,
    });
    if (error) return failRpc(reply, error);
    const res = (resRaw || {}) as { approval?: { id: string }; already_pending?: boolean };
    const approval = res.approval;
    if (!approval) return fail(reply, 400, "Could not submit candidate");
    if (res.already_pending) return { data: approval, alreadyPending: true };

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
