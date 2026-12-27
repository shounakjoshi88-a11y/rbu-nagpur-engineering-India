import type { FastifyInstance } from "fastify";
import { mustAuth, staffOnly } from "../../middleware/auth.js";
import { fail, isUuid, dbMsg, CONTENT_STATUSES } from "../../utils/http.js";
import type { ContentCfg } from "./types.js";

export function contentReadRoutes(app: FastifyInstance, cfg: ContentCfg) {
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
}
