import type { DbClient } from "./supabase.js";
import type { Actor } from "../middleware/auth.js";

/** Best-effort audit insert; failures are logged, never break the request. */
export async function audit(
  db: DbClient,
  actor: Actor,
  action: string,
  subjectType?: string,
  subjectId?: string,
  metadata: Record<string, unknown> = {}
): Promise<void> {
  const { error } = await db.from("audit_logs").insert({
    actor_id: actor.id,
    actor_email: actor.email,
    action,
    subject_type: subjectType || null,
    subject_id: subjectId || null,
    metadata,
  });
  if (error) console.error("[audit] insert failed:", error.message, action);
}

/** Fire the Vercel deploy hook after publishing, if configured. */
export async function notifyPublish(subjectType: string, subjectId: string): Promise<void> {
  const hook = process.env.VERCEL_DEPLOY_HOOK_URL || "";
  if (!hook) return;
  try {
    await fetch(hook, { method: "POST", signal: AbortSignal.timeout(10000) });
    console.log(`[publish] deploy hook fired for ${subjectType}:${subjectId}`);
  } catch (e) {
    console.error("[publish] deploy hook failed:", e);
  }
}
