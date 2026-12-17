import type { FastifyInstance } from "fastify";
import { authenticate, requireRole, mustAuth, staffOnly } from "../middleware/auth.js";
import { audit } from "../services/audit.js";
import { notifyOwners } from "../services/notify.js";
import { fail, pick, slugify, isUuid, dbMsg, CONTENT_STATUSES } from "../utils/http.js";

interface ContentCfg {
  path: string;
  table: string;
  subjectType: string;
  titleField: "title" | "name";
  fields: string[];
  requiredFields?: string[];
  orderBy: string;
  orderAsc: boolean;
}

/** Extract storage object paths from image URL columns on a content row. */
function storagePathsFromRow(row: Record<string, unknown>): string[] {
  const out = new Set<string>();
  for (const [key, value] of Object.entries(row)) {
    if (typeof value !== "string" || !/(image|photo).*_url$/.test(key)) continue;
    const m = value.match(/\/storage\/v1\/object\/(?:public|sign)\/content-images\/([^?#]+)/);
    if (!m) continue;
    try {
      out.add(decodeURIComponent(m[1]));
    } catch {
      out.add(m[1]);
    }
  }
  return [...out];
}

function validateRow(
  row: Record<string, unknown>,
  titleField: string,
  isCreate: boolean,
  requiredFields: string[] = [],
): string | null {
  for (const [k, v] of Object.entries(row)) {
    if (k === "starts_at" || k === "ends_at") {
      if (v === null || v === undefined) continue;
      if (typeof v !== "string" || Number.isNaN(Date.parse(v))) return `${k} must be a valid date-time`;
      // Allow legitimate past dates (backfilled/corrected events) but block
      // absurd typo years from date-picker wheel spins.
      const t = Date.parse(v);
      const min = Date.UTC(2020, 0, 1);
      const max = Date.now() + 5 * 365.25 * 24 * 60 * 60 * 1000;
      if (t < min || t > max) return `${k} is outside the allowed date range`;
      continue;
    }
    if (typeof v === "string") {
      const cap = k === "body" || k === "description" ? 20000 : 2000;
      if (v.length > cap) return `${k} is too long`;
    } else if (v !== null && v !== undefined) {
      if (k === "sort_order") {
        if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > 100000) return "sort_order must be an integer 0-100000";
      } else if (typeof v !== "string") {
        return `${k} must be a string`;
      }
    }
  }
  if (isCreate || row[titleField] !== undefined) {
    const t = row[titleField];
    if (typeof t !== "string" || !t.trim()) return `${titleField} is required`;
    if (t.trim().length > 200) return `${titleField} is too long`;
  }
  for (const f of requiredFields) {
    if (isCreate || f in row) {
      const v = row[f];
      if (v === null || v === undefined || (typeof v === "string" && !v.trim())) {
        return `${f} is required`;
      }
    }
  }
  if (row.starts_at && row.ends_at) {
    if (Date.parse(row.ends_at as string) < Date.parse(row.starts_at as string)) {
      return "ends_at must be at or after starts_at";
    }
  }
  return null;
}

/** Generic draft -> pending -> (owner decides) -> published flow for content tables. */
export function registerContent(app: FastifyInstance, cfg: ContentCfg) {
  const hasSlug = cfg.fields.includes("slug");

  app.post(`/${cfg.path}`, { preHandler: staffOnly }, async (req, reply) => {
    const { actor, db } = mustAuth(req);
    const body = (req.body || {}) as Record<string, unknown>;
    const row = pick(body, cfg.fields);
    const invalid = validateRow(row, cfg.titleField, true, cfg.requiredFields);
    if (invalid) return fail(reply, 422, invalid);
    const title = row[cfg.titleField] as string;
    if (hasSlug) row.slug = slugify(typeof body.slug === "string" && body.slug ? body.slug : title);
    row.created_by = actor.id;

    let data: unknown = null;
    let error: { message: string; code?: string } | null = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      const res = await db.from(cfg.table).insert(row).select("*").single();
      data = res.data;
      error = res.error;
      if (!error) break;
      if (error.code === "23505" && hasSlug) {
        row.slug = `${slugify(title)}-${Math.floor(Math.random() * 9000 + 1000)}`;
        continue;
      }
      break;
    }
    if (error) return fail(reply, 400, dbMsg(error));
    const created = data as { id: string; [k: string]: unknown };

    // One-request create + submit: the admin app sends `submit: true` so the
    // row, its pending approval, owner notification and audit entry all land
    // in a single round trip instead of POST -> POST.
    if (body.submit === true) {
      const { error: upErr } = await db.from(cfg.table).update({ status: "pending" }).eq("id", created.id);
      if (upErr) return fail(reply, 400, dbMsg(upErr));
      const { data: approval, error: apprErr } = await db
        .from("approvals")
        .insert({ subject_type: cfg.subjectType, subject_id: created.id, submitted_by: actor.id })
        .select("*")
        .single();
      if (apprErr) {
        // Compensate: revert to draft so the row is not stranded in pending.
        await db.from(cfg.table).update({ status: "draft" }).eq("id", created.id);
        return fail(reply, 400, dbMsg(apprErr));
      }
      await notifyOwners(db, actor, {
        type: "approval.requested",
        title: "New approval requested",
        body: `${title} was submitted by ${actor.email}.`,
        subjectType: cfg.subjectType,
        subjectId: created.id,
      });
      await audit(db, actor, `${cfg.subjectType}.submitted`, cfg.subjectType, created.id, {
        approvalId: approval.id,
        [cfg.titleField]: title,
      });
      return reply.code(201).send({ data: { ...created, status: "pending" }, approval });
    }

    await audit(db, actor, `${cfg.subjectType}.created`, cfg.subjectType, created.id, {
      [cfg.titleField]: title,
    });
    return reply.code(201).send({ data });
  });

  app.get(`/${cfg.path}`, { preHandler: staffOnly }, async (req, reply) => {
    const { db } = mustAuth(req);
    const q = req.query as { status?: string; mine?: string };
    if (q.status && !CONTENT_STATUSES.includes(q.status)) return fail(reply, 422, "Invalid status filter");
    let query = db.from(cfg.table).select("*").order(cfg.orderBy, { ascending: cfg.orderAsc, nullsFirst: false }).limit(200);
    if (q.status) query = query.eq("status", q.status);
    if (q.mine === "1") query = query.eq("created_by", req.actor!.id);
    const { data, error } = await query;
    if (error) return fail(reply, 400, dbMsg(error));
    return { data };
  });

  app.get(`/${cfg.path}/:id`, { preHandler: staffOnly }, async (req, reply) => {
    const { db } = mustAuth(req);
    const { id } = req.params as { id: string };
    if (!isUuid(id)) return fail(reply, 422, "Invalid id");
    const { data, error } = await db.from(cfg.table).select("*").eq("id", id).single();
    if (error) return fail(reply, 404, "Not found");
    return { data };
  });

  app.patch(`/${cfg.path}/:id`, { preHandler: staffOnly }, async (req, reply) => {
    const { actor, db } = mustAuth(req);
    const { id } = req.params as { id: string };
    if (!isUuid(id)) return fail(reply, 422, "Invalid id");
    const body = (req.body || {}) as Record<string, unknown>;

    const { data: current } = await db.from(cfg.table).select("status").eq("id", id).maybeSingle();
    if (!current) return fail(reply, 404, "Not found");
    const curStatus = current.status as string;

    const updates = pick(body, cfg.fields);
    if (hasSlug && updates.slug !== undefined) {
      if (typeof updates.slug !== "string") return fail(reply, 422, "slug must be a string");
      updates.slug = slugify(updates.slug);
    }
    const invalid = validateRow(updates, cfg.titleField, false, cfg.requiredFields);
    if (invalid) return fail(reply, 422, invalid);

    if (body.status !== undefined) {
      if (actor.role !== "owner") {
        return fail(reply, 403, "Only the owner can change status directly; submit for approval instead");
      }
      if (!CONTENT_STATUSES.includes(body.status as string)) return fail(reply, 422, "Invalid status");
      updates.status = body.status;
      if (body.status === "published") updates.published_at = new Date().toISOString();
    }

    // Non-owners may only edit draft/rejected rows; pending freezes (withdraw to draft first).
    if (actor.role !== "owner") {
      if (curStatus === "published" || curStatus === "approved") {
        return fail(reply, 403, "Published content can only be edited by the owner");
      }
      if (curStatus === "pending" && body.status !== "draft") {
        return fail(reply, 403, "Pending content is frozen; revert to draft to edit");
      }
    }
    if (Object.keys(updates).length === 0) return fail(reply, 422, "No updatable fields provided");

    const { data, error } = await db.from(cfg.table).update(updates).eq("id", id).select("*").single();
    if (error) return fail(reply, 400, dbMsg(error));

    if (curStatus === "pending" && updates.status === "draft") {
      await db.rpc("cancel_pending_approval", { p_subject_type: cfg.subjectType, p_subject_id: id });
    }
    await audit(db, actor, `${cfg.subjectType}.updated`, cfg.subjectType, id, { fields: Object.keys(updates) });
    return { data };
  });

  app.delete(`/${cfg.path}/:id`, { preHandler: [authenticate, requireRole("owner")] }, async (req, reply) => {
    const { actor, db } = mustAuth(req);
    const { id } = req.params as { id: string };
    if (!isUuid(id)) return fail(reply, 422, "Invalid id");
    const { data: existing } = await db.from(cfg.table).select("*").eq("id", id).maybeSingle();
    if (!existing) return fail(reply, 404, "Not found");
    const { data, error } = await db.from(cfg.table).delete().eq("id", id).select("id");
    if (error) return fail(reply, 400, dbMsg(error));
    if (!data || data.length === 0) return fail(reply, 404, "Not found");
    // Best-effort storage cleanup so deleted rows do not leave orphan images
    // behind. The owner storage policy permits removing any object in the bucket.
    const paths = storagePathsFromRow(existing as Record<string, unknown>);
    if (paths.length) {
      try {
        await db.storage.from("content-images").remove(paths);
      } catch {
        /* orphaned files are harmless; never fail the content delete */
      }
    }
    await audit(db, actor, `${cfg.subjectType}.deleted`, cfg.subjectType, id, {
      [cfg.titleField]: (existing as Record<string, unknown>)[cfg.titleField],
    });
    return { ok: true };
  });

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
