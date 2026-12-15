import type { DbClient } from "./supabase.js";
import type { Actor } from "../middleware/auth.js";
import { sendPushToUsers } from "./push.js";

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
  else void sendPushToUsers(db, [recipientId], n);
}

/** Alert every owner (except the actor) about an event, one batched insert. */
export async function notifyOwners(
  db: DbClient,
  actor: Actor,
  n: NotificationInput
): Promise<void> {
  const { data, error } = await db.from("profiles").select("id").eq("role", "owner").limit(50);
  if (error) {
    console.error("[notify] owner lookup failed:", error.message);
    return;
  }
  const rows = (data || [])
    .filter((o) => o.id !== actor.id)
    .map((o) => ({
      user_id: o.id,
      type: n.type,
      title: n.title,
      body: n.body || null,
      subject_type: n.subjectType || null,
      subject_id: n.subjectId || null,
    }));
  if (!rows.length) return;
  const { error: insErr } = await db.from("notifications").insert(rows);
  if (insErr) console.error("[notify] batched insert failed:", insErr.message, n.type);
  else void sendPushToUsers(db, rows.map((r) => r.user_id), n);
}
