import { createHash, randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { mustAuth, ownerOnly } from "../../middleware/auth.js";
import { audit } from "../../services/audit.js";
import { env } from "../../config/env.js";
import { fail, dbMsg, isEmail } from "../../utils/http.js";

/** Owner-managed invite creation, listing and revocation. */
export function inviteRoutes(app: FastifyInstance) {
  app.post("/users/invite", { preHandler: ownerOnly, config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (req, reply) => {
    const { actor, db } = mustAuth(req);
    const body = (req.body || {}) as { email?: string; full_name?: string; role?: string };
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!isEmail(email)) return fail(reply, 422, "A valid email is required");
    if (body.role !== "admin" && body.role !== "owner") return fail(reply, 422, "role must be admin or owner");
    const fullName = typeof body.full_name === "string" ? body.full_name.trim().slice(0, 120) : "";

    // Clear expired pending invites for this email so re-inviting works.
    await db
      .from("invites")
      .delete()
      .eq("email", email)
      .is("accepted_at", null)
      .lt("expires_at", new Date().toISOString());

    const token = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const days = body.role === "owner" ? 2 : 7;
    const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await db
      .from("invites")
      .insert({
        email,
        full_name: fullName || null,
        role: body.role,
        token_hash: tokenHash,
        created_by: actor.id,
        expires_at: expiresAt,
      })
      .select("id, email, full_name, role, expires_at, accepted_at, created_at")
      .single();
    if (error) {
      if (error.code === "23505") return fail(reply, 409, "This email already has a pending invite");
      if (error.code === "P0001" || error.code === "42501") {
        return fail(reply, 422, "This email address cannot be invited.");
      }
      return fail(reply, 400, dbMsg(error));
    }
    await audit(db, actor, "user.invited", "invite", data.id, { role: body.role });
    const base = (env.publicAdminOrigin || "").replace(/\/$/, "");
    return reply.code(201).send({
      data,
      acceptPath: `/#accept-invite=${token}`,
      acceptUrl: `${base}/#accept-invite=${token}`,
    });
  });

  app.get("/users/invites", { preHandler: ownerOnly }, async (req, reply) => {
    const { db } = mustAuth(req);
    const { data, error } = await db
      .from("invites")
      .select("id, email, full_name, role, expires_at, accepted_at, accepted_by, created_at")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) return fail(reply, 400, dbMsg(error));
    return { data };
  });

  app.delete("/users/invites/:id", { preHandler: ownerOnly }, async (req, reply) => {
    const { actor, db } = mustAuth(req);
    const { id } = req.params as { id: string };
    const { data: existing } = await db.from("invites").select("accepted_at").eq("id", id).maybeSingle();
    if (!existing) return fail(reply, 404, "Invite not found");
    if (existing.accepted_at) return fail(reply, 409, "Invite was already accepted");
    // Atomic: the accepted_at predicate closes the accept/revoke race.
    const { data: deleted, error } = await db
      .from("invites")
      .delete()
      .eq("id", id)
      .is("accepted_at", null)
      .select("id");
    if (error) return fail(reply, 400, dbMsg(error));
    if (!deleted?.length) return fail(reply, 409, "Invite was already accepted");
    await audit(db, actor, "user.invite.revoked", "invite", id);
    return { ok: true };
  });
}
