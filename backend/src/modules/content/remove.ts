import type { FastifyInstance } from "fastify";
import { authenticate, requireRole, mustAuth } from "../../middleware/auth.js";
import { audit } from "../../services/audit.js";
import { fail, isUuid, dbMsg } from "../../utils/http.js";
import type { ContentCfg } from "./types.js";
import { storagePathsFromRow } from "./validation.js";

export function contentRemoveRoute(app: FastifyInstance, cfg: ContentCfg) {
  app.delete(`/${cfg.path}/:id`, { preHandler: [authenticate, requireRole("owner")] }, async (req, reply) => {
    const { actor, db } = mustAuth(req);
    const { id } = req.params as { id: string };
    if (!isUuid(id)) return fail(reply, 422, "Invalid id");
    const { data: existing } = await db.from(cfg.table).select("*").eq("id", id).maybeSingle();
    if (!existing) return fail(reply, 404, "Not found");
    const { data, error } = await db.from(cfg.table).delete().eq("id", id).select("id");
    if (error) return fail(reply, 400, dbMsg(error));
    if (!data || data.length === 0) return fail(reply, 404, "Not found");
    // Best-effort storage cleanup so deleted rows do not leave orphan images
    // behind. The owner storage policy permits removing any object in the bucket.
    const paths = storagePathsFromRow(existing as Record<string, unknown>);
    if (paths.length) {
      try {
        await db.storage.from("content-images").remove(paths);
      } catch {
        /* orphaned files are harmless; never fail the content delete */
      }
    }
    await audit(db, actor, `${cfg.subjectType}.deleted`, cfg.subjectType, id, {
      [cfg.titleField]: (existing as Record<string, unknown>)[cfg.titleField],
    });
    return { ok: true };
  });
}
