import type { FastifyInstance } from "fastify";
import { mustAuth, ownerOnly } from "../../middleware/auth.js";
import { audit } from "../../services/audit.js";
import { notify } from "../../services/notify.js";
import { fail, failRpc, ROLES, isUuid } from "../../utils/http.js";

/** Owner-only account administration: listing, bans and role changes. */
export function adminUserRoutes(app: FastifyInstance) {
  app.get("/users", { preHandler: ownerOnly }, async (req, reply) => {
    const { db } = mustAuth(req);
    const [{ data, error }, bansRes] = await Promise.all([
      db.from("profiles").select("*").order("created_at", { ascending: false }).limit(200),
      db.rpc("list_bans"),
    ]);
    if (error) return failRpc(reply, error);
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
      if (error) return failRpc(reply, error);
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
      if (error) return failRpc(reply, error);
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
    if (error) {
      if (/last owner/i.test(error.message || "")) {
        return fail(reply, 422, "Cannot demote the last owner account");
      }
      return failRpc(reply, error);
    }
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
}
