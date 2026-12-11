import type { FastifyInstance } from "fastify";
import { authenticate, mustAuth, ownerOnly } from "../middleware/auth.js";
import { audit } from "../services/audit.js";
import { fail, ROLES } from "../utils/http.js";

export async function userRoutes(app: FastifyInstance) {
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
    const { data, error } = await db
      .from("profiles")
      .update({ full_name: body.full_name.trim() })
      .eq("id", actor.id)
      .select("*")
      .single();
    if (error) return fail(reply, 400, error.message);
    await audit(db, actor, "profile.updated", "profile", actor.id);
    return { data };
  });

  // Owner-only account administration.
  app.get("/users", { preHandler: ownerOnly }, async (req, reply) => {
    const { db } = mustAuth(req);
    const { data, error } = await db.from("profiles").select("*").order("created_at", { ascending: false }).limit(200);
    if (error) return fail(reply, 400, error.message);
    return { data };
  });

  app.patch("/users/:id/role", { preHandler: ownerOnly }, async (req, reply) => {
    const { actor, db } = mustAuth(req);
    const { id } = req.params as { id: string };
    const body = (req.body || {}) as { role?: string };
    if (!body.role || !ROLES.includes(body.role)) return fail(reply, 422, "role must be owner, admin or user");
    if (id === actor.id && body.role !== "owner") {
      return fail(reply, 422, "The owner cannot demote their own account");
    }
    const { data, error } = await db.from("profiles").update({ role: body.role }).eq("id", id).select("*").single();
    if (error) return fail(reply, 400, error.message);
    await audit(db, actor, "user.role.changed", "profile", id, { role: body.role });
    return { data };
  });
}
