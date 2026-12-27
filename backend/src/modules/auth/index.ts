import type { FastifyInstance } from "fastify";
import { acceptInviteRoute } from "./accept-invite.js";

export async function authRoutes(app: FastifyInstance) {
  acceptInviteRoute(app);
}
