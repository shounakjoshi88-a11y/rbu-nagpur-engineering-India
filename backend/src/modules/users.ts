import { createHash, randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { authenticate, mustAuth, ownerOnly } from "../middleware/auth.js";
import { audit } from "../services/audit.js";
import { notify, notifyOwners } from "../services/notify.js";
import { env } from "../config/env.js";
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
    await notify(db, id, {
      type: "role.updated",
      title: "Your role was updated",
      body: `You are now an ${body.role}.`,
      subjectType: "profile",
      subjectId: id,
    });
    return { data };
  });

  // Invite-based account creation (owner only). The plaintext token is
  // returned once; only its SHA-256 hash is stored.
  app.post("/users/invite", { preHandler: ownerOnly, config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (req, reply) => {
    const { actor, db } = mustAuth(req);
    const body = (req.body || {}) as { email?: string; full_name?: string; role?: string };
    const email = (body.email || "").trim().toLowerCase();
    if (!email.includes("@")) return fail(reply, 422, "A valid email is required");
    if (body.role !== "admin" && body.role !== "owner") return fail(reply, 422, "role must be admin or owner");

    const token = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await db
      .from("invites")
      .insert({
        email,
        full_name: body.full_name?.trim() || null,
        role: body.role,
        token_hash: tokenHash,
        created_by: actor.id,
        expires_at: expiresAt,
      })
      .select("id, email, full_name, role, expires_at, accepted_at, created_at")
      .single();
    if (error) {
      if (error.code === "23505") return fail(reply, 409, "This email already has a pending invite");
      return fail(reply, 400, error.message);
    }
    await audit(db, actor, "user.invited", "invite", data.id, { email, role: body.role });
    const base = (env.adminOrigin[0] || "").replace(/\/$/, "");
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
    if (error) return fail(reply, 400, error.message);
    return { data };
  });

  app.delete("/users/invites/:id", { preHandler: ownerOnly }, async (req, reply) => {
    const { actor, db } = mustAuth(req);
    const { id } = req.params as { id: string };
    const { data: existing } = await db.from("invites").select("accepted_at").eq("id", id).maybeSingle();
    if (!existing) return fail(reply, 404, "Invite not found");
    if (existing.accepted_at) return fail(reply, 409, "Invite was already accepted");
    const { error } = await db.from("invites").delete().eq("id", id);
    if (error) return fail(reply, 400, error.message);
    await audit(db, actor, "user.invite.revoked", "invite", id);
    return { ok: true };
  });

  // Any signed-in user holding a valid invite token claims its role.
  app.post("/auth/accept-invite", { preHandler: [authenticate], config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (req, reply) => {
    const { actor, db } = mustAuth(req);
    const body = (req.body || {}) as { token?: string };
    if (!body.token) return fail(reply, 422, "token is required");
    const tokenHash = createHash("sha256").update(body.token).digest("hex");
    const { data, error } = await db.rpc("accept_invite", { p_token_hash: tokenHash });
    if (error) return fail(reply, 422, error.message);
    const invite = (Array.isArray(data) ? data[0] : data) as { id?: string; role?: string } | null;
    await audit(db, actor, "user.invite.accepted", "profile", actor.id, { role: invite?.role });
    await notifyOwners(db, actor, {
      type: "user.joined",
      title: "New admin joined",
      body: `${actor.email} accepted an invite and is now ${invite?.role || "admin"}.`,
      subjectType: "profile",
      subjectId: actor.id,
    });
    const { data: profile } = await db.from("profiles").select("*").eq("id", actor.id).single();
    return { data: profile, invite };
  });
}
