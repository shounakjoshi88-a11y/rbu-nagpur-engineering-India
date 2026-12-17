import type { FastifyInstance } from "fastify";
import { approvalDecideRoute } from "./decide.js";
import { approvalListRoutes } from "./list.js";

export async function approvalRoutes(app: FastifyInstance) {
  approvalListRoutes(app);
  approvalDecideRoute(app);
}
