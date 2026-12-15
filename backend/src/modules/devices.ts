import type { FastifyInstance } from "fastify";
import { authenticate, mustAuth } from "../middleware/auth.js";
import { fail, dbMsg } from "../utils/http.js";

/** Device token registry for FCM push (admin app installs). */
export async function deviceRoutes(app: FastifyInstance) {
  app.post("/devices", { preHandler: [authenticate] }, async (req, reply) => {
    const { actor, db } = mustAuth(req);
    const body = (req.body || {}) as { token?: unknown; platform?: unknown };
    const token = typeof body.token === "string" ? body.token.trim() : "";
    if (!token || token.length > 4096) return fail(reply, 422, "token is required");
    const platform = body.platform === "ios" ? "ios" : "android";
    const { error } = await db.from("device_tokens").upsert(
      { user_id: actor.id, token, platform, updated_at: new Date().toISOString() },
      { onConflict: "token" },
    );
    if (error) return fail(reply, 400, dbMsg(error));
    return reply.code(201).send({ ok: true });
  });

  app.delete("/devices", { preHandler: [authenticate] }, async (req, reply) => {
    const { actor, db } = mustAuth(req);
    const body = (req.body || {}) as { token?: unknown };
    const token = typeof body.token === "string" ? body.token.trim() : "";
    if (!token) return fail(reply, 422, "token is required");
    await db.from("device_tokens").delete().eq("user_id", actor.id).eq("token", token);
    return { ok: true };
  });
}
