import type { FastifyInstance } from "fastify";
import { adminUserRoutes } from "./admin.js";
import { inviteRoutes } from "./invites.js";
import { profileRoutes } from "./profile.js";

export async function userRoutes(app: FastifyInstance) {
  profileRoutes(app);
  adminUserRoutes(app);
  inviteRoutes(app);
}
