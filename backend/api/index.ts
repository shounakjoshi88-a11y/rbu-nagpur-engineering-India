import type { IncomingMessage, ServerResponse } from "node:http";
import { buildApp } from "../src/app.js";

type App = Awaited<ReturnType<typeof buildApp>>;
let readyPromise: Promise<App> | null = null;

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
