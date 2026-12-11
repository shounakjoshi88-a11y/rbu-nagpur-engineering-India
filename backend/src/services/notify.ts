import type { DbClient } from "./supabase.js";
import type { Actor } from "../middleware/auth.js";

export interface NotificationInput {
  type: string;
  title: string;
  body?: string;
  subjectType?: string;
  subjectId?: string;
}

/** Best-effort in-app notification insert; failures are logged only. */
export async function notify(
  db: DbClient,
  recipientId: string,
  n: NotificationInput
): Promise<void> {
  const { error } = await db.from("notifications").insert({
    user_id: recipientId,
    type: n.type,
    title: n.title,
    body: n.body || null,
    subject_type: n.subjectType || null,
    subject_id: n.subjectId || null,
  });
  if (error) console.error("[notify] insert failed:", error.message, n.type, recipientId);
}

/** Alert every owner (except the actor) about an event. */
export async function notifyOwners(
  db: DbClient,
  actor: Actor,
  n: NotificationInput
): Promise<void> {
  const { data, error } = await db.from("profiles").select("id").eq("role", "owner");
  if (error) {
    console.error("[notify] owner lookup failed:", error.message);
    return;
  }
  for (const owner of data || []) {
    if (owner.id === actor.id) continue;
    await notify(db, owner.id, n);
  }
}
