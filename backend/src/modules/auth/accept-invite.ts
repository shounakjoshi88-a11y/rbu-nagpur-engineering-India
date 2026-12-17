import { createHash } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { authenticate, mustAuth } from "../../middleware/auth.js";
import { audit } from "../../services/audit.js";
import { notifyOwners } from "../../services/notify.js";
import { fail, dbMsg } from "../../utils/http.js";

export function acceptInviteRoute(app: FastifyInstance) {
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
