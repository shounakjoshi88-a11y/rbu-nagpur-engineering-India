import type { FastifyInstance } from "fastify";
import type { ContentCfg } from "./types.js";
import { contentCreateRoute } from "./create.js";
import { contentReadRoutes } from "./read.js";
import { contentUpdateRoute } from "./update.js";
import { contentRemoveRoute } from "./remove.js";
import { contentSubmitRoute } from "./submit.js";

/** Generic draft -> pending -> (owner decides) -> published flow for content tables. */
export function registerContent(app: FastifyInstance, cfg: ContentCfg) {
  contentCreateRoute(app, cfg);
  contentReadRoutes(app, cfg);
  contentUpdateRoute(app, cfg);
  contentRemoveRoute(app, cfg);
  contentSubmitRoute(app, cfg);
}
