import { createHash, randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { authenticate, isAllowedEmail, mustAuth, ownerOnly } from "../middleware/auth.js";
import { audit } from "../services/audit.js";
import { notify, notifyOwners } from "../services/notify.js";
import { env } from "../config/env.js";
import { fail, ROLES, dbMsg, isUuid, isEmail } from "../utils/http.js";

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
    if (error) return fail(reply, 400, dbMsg(error));
    await audit(db, actor, "profile.updated", "profile", actor.id);
    return { data };
  });

  // Owner-only account administration.
  app.get("/users", { preHandler: ownerOnly }, async (req, reply) => {
    const { db } = mustAuth(req);
    const [{ data, error }, bansRes] = await Promise.all([
      db.from("profiles").select("*").order("created_at", { ascending: false }).limit(200),
      db.rpc("list_bans"),
    ]);
    if (error) return fail(reply, 400, dbMsg(error));
    const bans = (Array.isArray(bansRes.data) ? bansRes.data : []) as Array<{
      user_id: string;
      reason: string;
      expires_at: string | null;
    }>;
    const byId = new Map(bans.map((b) => [b.user_id, b]));
    const rows = (data || []).map((u) => {
      const ban = byId.get(u.id);
      return {
        ...u,
        banned: Boolean(ban),
        ban_reason: ban?.reason ?? null,
        ban_expires_at: ban?.expires_at ?? null,
      };
    });
    return { data: rows };
  });

  app.post(
    "/users/:id/ban",
    { preHandler: ownerOnly, config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const { actor, db } = mustAuth(req);
      const rawId = (req.params as { id: string }).id;
      if (!isUuid(rawId)) return fail(reply, 422, "Invalid id");
      const id = rawId.toLowerCase();
      const body = (req.body || {}) as { reason?: unknown; expires_at?: unknown };
      const reason = typeof body.reason === "string" ? body.reason.trim() : "";
      if (reason.length < 3 || reason.length > 500) {
        return fail(reply, 422, "A ban reason between 3 and 500 characters is required");
      }
      let expiresAt: string | null = null;
      if (body.expires_at != null && body.expires_at !== "") {
        if (typeof body.expires_at !== "string") return fail(reply, 422, "Invalid expiry");
        const t = Date.parse(body.expires_at);
        if (!Number.isFinite(t)) return fail(reply, 422, "Invalid expiry");
        if (t <= Date.now()) return fail(reply, 422, "Expiry must be in the future");
        expiresAt = new Date(t).toISOString();
      }
      const { data, error } = await db.rpc("ban_user", {
        p_user_id: id,
        p_reason: reason,
        p_expires_at: expiresAt,
      });
      if (error) return fail(reply, 422, dbMsg(error));
      await audit(db, actor, "user.banned", "profile", id, { reason, expires_at: expiresAt });
      return { data };
    },
  );

  app.post(
    "/users/:id/unban",
    { preHandler: ownerOnly, config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const { actor, db } = mustAuth(req);
      const rawId = (req.params as { id: string }).id;
      if (!isUuid(rawId)) return fail(reply, 422, "Invalid id");
      const id = rawId.toLowerCase();
      const { data, error } = await db.rpc("unban_user", { p_user_id: id });
      if (error) return fail(reply, 422, dbMsg(error));
      await audit(db, actor, "user.unbanned", "profile", id);
      return { data };
    },
  );

  app.patch("/users/:id/role", { preHandler: ownerOnly }, async (req, reply) => {
    const { actor, db } = mustAuth(req);
    const rawId = (req.params as { id: string }).id;
    if (!isUuid(rawId)) return fail(reply, 422, "Invalid id");
    const id = rawId.toLowerCase();
    const body = (req.body || {}) as { role?: string };
    if (!body.role || !ROLES.includes(body.role)) return fail(reply, 422, "role must be owner, admin or user");
    if (id === actor.id && body.role !== "owner") {
      return fail(reply, 422, "The owner cannot demote their own account");
    }
    if (body.role !== "owner") {
      const { count } = await db
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("role", "owner");
      const { data: target } = await db.from("profiles").select("role").eq("id", id).maybeSingle();
      if (target?.role === "owner" && (count ?? 0) <= 1) {
        return fail(reply, 422, "Cannot demote the last owner account");
      }
    }
    const { data, error } = await db.from("profiles").update({ role: body.role }).eq("id", id).select("*").single();
    if (error) return fail(reply, 400, dbMsg(error));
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
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!isEmail(email)) return fail(reply, 422, "A valid email is required");
    if (!isAllowedEmail(email)) {
      return fail(reply, 422, "Use an @rbunagpur.in email address");
    }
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
      return fail(reply, 400, dbMsg(error));
    }
    await audit(db, actor, "user.invited", "invite", data.id, { role: body.role });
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
    if (error) return fail(reply, 400, dbMsg(error));
    return { data };
  });

  app.delete("/users/invites/:id", { preHandler: ownerOnly }, async (req, reply) => {
    const { actor, db } = mustAuth(req);
    const { id } = req.params as { id: string };
    const { data: existing } = await db.from("invites").select("accepted_at").eq("id", id).maybeSingle();
    if (!existing) return fail(reply, 404, "Invite not found");
    if (existing.accepted_at) return fail(reply, 409, "Invite was already accepted");
    const { error } = await db.from("invites").delete().eq("id", id);
    if (error) return fail(reply, 400, dbMsg(error));
    await audit(db, actor, "user.invite.revoked", "invite", id);
    return { ok: true };
  });

  // Any signed-in user holding a valid invite token claims its role.
  app.post("/auth/accept-invite", { preHandler: [authenticate], config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (req, reply) => {
    const { actor, db } = mustAuth(req);
    const body = (req.body || {}) as { token?: unknown };
    if (typeof body.token !== "string" || !/^[a-fA-F0-9]{64}$/.test(body.token)) {
      return fail(reply, 422, "Invalid invite token");
    }
    const tokenHash = createHash("sha256").update(body.token).digest("hex");
    const { data, error } = await db.rpc("accept_invite", { p_token_hash: tokenHash });
    if (error) return fail(reply, 422, dbMsg(error));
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
