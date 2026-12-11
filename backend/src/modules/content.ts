import type { FastifyInstance } from "fastify";
import { authenticate, requireRole, mustAuth, staffOnly } from "../middleware/auth.js";
import { audit } from "../services/audit.js";
import { notifyOwners } from "../services/notify.js";
import { fail, pick, slugify, CONTENT_STATUSES } from "../utils/http.js";

interface ContentCfg {
  path: string; // route segment, e.g. "events"
  table: string; // postgres table
  subjectType: string; // approvals.subject_type
  titleField: "title" | "name";
  fields: string[]; // client-writable columns
  orderBy: string;
  orderAsc: boolean;
}

/** Generic draft -> pending -> (owner decides) -> published flow for content tables. */
export function registerContent(app: FastifyInstance, cfg: ContentCfg) {
  const hasSlug = cfg.fields.includes("slug");

  app.post(`/${cfg.path}`, { preHandler: staffOnly }, async (req, reply) => {
    const { actor, db } = mustAuth(req);
    const body = (req.body || {}) as Record<string, unknown>;
    const title = body[cfg.titleField];
    if (typeof title !== "string" || !title.trim()) {
      return fail(reply, 422, `${cfg.titleField} is required`);
    }
    const row = pick(body, cfg.fields);
    if (hasSlug) row.slug = slugify(typeof body.slug === "string" && body.slug ? body.slug : title);
    row.created_by = actor.id;

    let attempt = 0;
    let data: unknown = null;
    let error: { message: string; code?: string } | null = null;
    while (attempt < 5) {
      const res = await db.from(cfg.table).insert(row).select("*").single();
      data = res.data;
      error = res.error;
      if (!error) break;
      if (error.code === "23505" && hasSlug) {
        // unique slug collision: suffix and retry
        row.slug = `${row.slug as string}-${attempt + 2}`;
        attempt++;
        continue;
      }
      break;
    }
    if (error) return fail(reply, 400, error.message);
    await audit(db, actor, `${cfg.subjectType}.created`, cfg.subjectType, (data as { id: string }).id, {
      [cfg.titleField]: title,
    });
    return reply.code(201).send({ data });
  });

  app.get(`/${cfg.path}`, { preHandler: staffOnly }, async (req, reply) => {
    const { db } = mustAuth(req);
    const q = req.query as { status?: string; mine?: string };
    let query = db.from(cfg.table).select("*").order(cfg.orderBy, { ascending: cfg.orderAsc, nullsFirst: false }).limit(200);
    if (q.status) query = query.eq("status", q.status);
    if (q.mine === "1") query = query.eq("created_by", req.actor!.id);
    const { data, error } = await query;
    if (error) return fail(reply, 400, error.message);
    return { data };
  });

  app.get(`/${cfg.path}/:id`, { preHandler: staffOnly }, async (req, reply) => {
    const { db } = mustAuth(req);
    const { id } = req.params as { id: string };
    const { data, error } = await db.from(cfg.table).select("*").eq("id", id).single();
    if (error) return fail(reply, 404, "Not found");
    return { data };
  });

  app.patch(`/${cfg.path}/:id`, { preHandler: staffOnly }, async (req, reply) => {
    const { actor, db } = mustAuth(req);
    const { id } = req.params as { id: string };
    const body = (req.body || {}) as Record<string, unknown>;
    const updates = pick(body, cfg.fields);
    // Only the owner may move status directly; everyone else goes via approvals.
    if (body.status !== undefined) {
      if (actor.role !== "owner") {
        return fail(reply, 403, "Only the owner can change status directly; submit for approval instead");
      }
      if (!CONTENT_STATUSES.includes(body.status as string)) return fail(reply, 422, "Invalid status");
      updates.status = body.status;
      if (body.status === "published") updates.published_at = new Date().toISOString();
    }
    if (Object.keys(updates).length === 0) return fail(reply, 422, "No updatable fields provided");
    const { data, error } = await db.from(cfg.table).update(updates).eq("id", id).select("*").single();
    if (error) return fail(reply, 400, error.message);
    await audit(db, actor, `${cfg.subjectType}.updated`, cfg.subjectType, id, { fields: Object.keys(updates) });
    return { data };
  });

  app.delete(`/${cfg.path}/:id`, { preHandler: [authenticate, requireRole("owner")] }, async (req, reply) => {
    const { actor, db } = mustAuth(req);
    const { id } = req.params as { id: string };
    const { error } = await db.from(cfg.table).delete().eq("id", id);
    if (error) return fail(reply, 400, error.message);
    await audit(db, actor, `${cfg.subjectType}.deleted`, cfg.subjectType, id);
    return { ok: true };
  });

  app.post(`/${cfg.path}/:id/submit`, { preHandler: staffOnly }, async (req, reply) => {
    const { actor, db } = mustAuth(req);
    const { id } = req.params as { id: string };

    const { data: existing } = await db
      .from("approvals")
      .select("*")
      .eq("subject_type", cfg.subjectType)
      .eq("subject_id", id)
      .eq("decision", "pending")
      .maybeSingle();
    if (existing) return { data: existing, alreadyPending: true };

    const { error: upErr } = await db.from(cfg.table).update({ status: "pending" }).eq("id", id);
    if (upErr) return fail(reply, 400, upErr.message);

    const { data: approval, error } = await db
      .from("approvals")
      .insert({ subject_type: cfg.subjectType, subject_id: id, submitted_by: actor.id })
      .select("*")
      .single();
    if (error) return fail(reply, 400, error.message);
    const { data: subj } = await db.from(cfg.table).select(cfg.titleField).eq("id", id).maybeSingle();
    const subjectTitle = (subj as Record<string, unknown> | null)?.[cfg.titleField] as string | undefined;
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
