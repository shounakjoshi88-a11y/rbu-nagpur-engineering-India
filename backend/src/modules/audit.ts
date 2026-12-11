import type { FastifyInstance } from "fastify";
import { mustAuth, ownerOnly } from "../middleware/auth.js";
import {fail, dbMsg } from "../utils/http.js";

export async function auditRoutes(app: FastifyInstance) {
  app.get("/audit-logs", { preHandler: ownerOnly }, async (req, reply) => {
    const { db } = mustAuth(req);
    const q = req.query as { limit?: string };
    const limit = Math.min(Math.max(parseInt(q.limit || "100", 10) || 100, 1), 500);
    const { data, error } = await db
      .from("audit_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) return fail(reply, 400, dbMsg(error));
    return { data };
  });
}
