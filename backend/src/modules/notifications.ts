import type { FastifyInstance } from "fastify";
import { authenticate, mustAuth } from "../middleware/auth.js";
import {fail, dbMsg } from "../utils/http.js";

/** Per-user in-app notifications (bell in the admin panel). */
export async function notificationRoutes(app: FastifyInstance) {
  app.get("/notifications", { preHandler: [authenticate] }, async (req, reply) => {
    const { actor, db } = mustAuth(req);
    const q = req.query as { unread?: string };
    let query = db
      .from("notifications")
      .select("*")
      .eq("user_id", actor.id)
      .order("created_at", { ascending: false })
      .limit(100);
    if (q.unread === "1") query = query.eq("is_read", false);
    const { data, error } = await query;
    if (error) return fail(reply, 400, dbMsg(error));
    return { data };
  });

  app.get("/notifications/unread-count", { preHandler: [authenticate] }, async (req, reply) => {
    const { actor, db } = mustAuth(req);
    const { count, error } = await db
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", actor.id)
      .eq("is_read", false);
    if (error) return fail(reply, 400, dbMsg(error));
    return { count: count ?? 0 };
  });

  app.post("/notifications/:id/read", { preHandler: [authenticate] }, async (req, reply) => {
    const { actor, db } = mustAuth(req);
    const { id } = req.params as { id: string };
    const { data, error } = await db
      .from("notifications")
      .update({ is_read: true })
      .eq("id", id)
      .eq("user_id", actor.id)
      .select("*")
      .single();
    if (error) return fail(reply, 404, "Notification not found");
    return { data };
  });

  app.post("/notifications/read-all", { preHandler: [authenticate] }, async (req, reply) => {
    const { actor, db } = mustAuth(req);
    const { error } = await db
      .from("notifications")
      .update({ is_read: true })
      .eq("user_id", actor.id)
      .eq("is_read", false);
    if (error) return fail(reply, 400, dbMsg(error));
    return { ok: true };
  });
}
