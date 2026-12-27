import type { FastifyInstance } from "fastify";
import { authenticate, mustAuth } from "../middleware/auth.js";
import { fail, failRpc, isUuid } from "../utils/http.js";

/** Device token registry for FCM push (admin app installs). */
export async function deviceRoutes(app: FastifyInstance) {
  app.post("/devices", { preHandler: [authenticate] }, async (req, reply) => {
    const { db } = mustAuth(req);
    const body = (req.body || {}) as { token?: unknown; platform?: unknown };
    const token = typeof body.token === "string" ? body.token.trim() : "";
    if (!token || token.length > 4096) return fail(reply, 422, "token is required");
    const platform = body.platform === "ios" ? "ios" : "android";
    const { error } = await db.rpc("register_device_token", {
      p_token: token,
      p_platform: platform,
    });
    if (error) return failRpc(reply, error);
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
