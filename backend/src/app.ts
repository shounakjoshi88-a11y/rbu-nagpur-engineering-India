import type { IncomingMessage, ServerResponse } from "node:http";
import Fastify from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import { env } from "./config/env.js";
import { publicRoutes } from "./modules/public.js";
import { contentRoutes } from "./modules/content/index.js";
import { juniorRoutes } from "./modules/juniors.js";
import { approvalRoutes } from "./modules/approvals/index.js";
import { userRoutes } from "./modules/users/index.js";
import { authRoutes } from "./modules/auth/index.js";
import { auditRoutes } from "./modules/audit.js";
import { notificationRoutes } from "./modules/notifications.js";
import { deviceRoutes } from "./modules/devices.js";

export async function buildApp() {
  const app = Fastify({
    logger: { redact: ["req.headers.authorization"] },
    bodyLimit: 256 * 1024,
    trustProxy: env.trustProxy,
  });

  await app.register(helmet);
  await app.register(rateLimit, { global: true, max: 300, timeWindow: "1 minute" });
  await app.register(cors, {
    origin: env.adminOrigin,
    // @fastify/cors defaults to GET,HEAD,POST only; the admin app also sends
    // PATCH and DELETE for approvals, account edits and removals.
    methods: ["GET", "HEAD", "POST", "PATCH", "DELETE", "OPTIONS"],
  });

  app.setErrorHandler((err, req, reply) => {
    const e = err as Error & { statusCode?: number };
    req.log.error(e);
    const status = e.statusCode || 500;
    if (status < 500) return reply.code(status).send({ error: e.message });
    return reply.code(500).send({ error: "Internal server error" });
  });

  app.get("/", async () => ({
    ok: true,
    service: "rbu-nagpur-engineering-india-api",
    endpoints: ["/health", "/public/events", "/public/posts", "/public/team"],
  }));
  app.get("/health", async () => ({ ok: true, service: "rbu-nagpur-engineering-india-api" }));

  await publicRoutes(app);

  contentRoutes(app);

  await juniorRoutes(app);
  await approvalRoutes(app);
  await userRoutes(app);
  await authRoutes(app);
  await auditRoutes(app);
  await notificationRoutes(app);
  await deviceRoutes(app);

  return app;
}

// Default-export handler for serverless runtimes (Vercel may resolve either
// api/index.ts or this file as the function entrypoint, depending on route).
// Without a default export, Vercel fails the invocation before Fastify runs.
let readyPromise: Promise<Awaited<ReturnType<typeof buildApp>>> | null = null;

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (!readyPromise) {
    readyPromise = buildApp().then(async (app) => {
      await app.ready();
      return app;
    });
  }
  const app = await readyPromise;
  app.server.emit("request", req, res);
}
