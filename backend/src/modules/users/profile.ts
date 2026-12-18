import type { FastifyInstance } from "fastify";
import { authenticate, mustAuth } from "../../middleware/auth.js";
import { audit } from "../../services/audit.js";
import { fail, dbMsg } from "../../utils/http.js";

export function profileRoutes(app: FastifyInstance) {
  app.get("/me", { preHandler: [authenticate] }, async (req, reply) => {
    const { actor, db } = mustAuth(req);
    const { data, error } = await db.from("profiles").select("*").eq("id", actor.id).single();
    if (error) return fail(reply, 404, "Profile not found");
    return { data };
  });

  app.patch("/me", { preHandler: [authenticate] }, async (req, reply) => {
    const { actor, db } = mustAuth(req);
    const body = (req.body || {}) as { full_name?: string };
    if (typeof body.full_name !== "string" || !body.full_name.trim()) {
      return fail(reply, 422, "full_name is required");
    }
    const fullName = body.full_name.trim();
    if (fullName.length > 120) {
      return fail(reply, 422, "full_name is too long");
    }
    const { data, error } = await db
      .from("profiles")
      .update({ full_name: fullName })
      .eq("id", actor.id)
      .select("*")
      .single();
    if (error) return fail(reply, 400, dbMsg(error));
    await audit(db, actor, "profile.updated", "profile", actor.id);
    return { data };
  });
}
