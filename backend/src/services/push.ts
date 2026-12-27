import { createSign } from "node:crypto";
import { env } from "../config/env.js";
import type { DbClient } from "./supabase.js";

export interface PushInput {
  type: string;
  title: string;
  body?: string;
  subjectType?: string;
  subjectId?: string;
}

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

let cachedToken: { token: string; exp: number } | null = null;
let warnedDisabled = false;

function parseServiceAccount(): ServiceAccount | null {
  const raw = env.fcmServiceAccount;
  if (!raw) {
    if (!warnedDisabled) {
      warnedDisabled = true;
      console.log("[push] FCM not configured (FCM_SERVICE_ACCOUNT unset); skipping push.");
    }
    return null;
  }
  try {
    const j = JSON.parse(raw) as Record<string, unknown>;
    if (!j.project_id || !j.client_email || !j.private_key) throw new Error("missing fields");
    return j as unknown as ServiceAccount;
  } catch (e) {
    console.error("[push] invalid FCM_SERVICE_ACCOUNT:", (e as Error).message);
    return null;
  }
}

const b64url = (input: string) => Buffer.from(input).toString("base64url");

async function getAccessToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cachedToken && cachedToken.exp > now + 60) return cachedToken.token;
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({
      iss: sa.client_email,
      sub: sa.client_email,
      aud: "https://oauth2.googleapis.com/token",
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      iat: now,
      exp: now + 3600,
    }),
  );
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  const signature = signer.sign(sa.private_key.replace(/\\n/g, "\n"), "base64url");
  const assertion = `${header}.${claims}.${signature}`;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`token exchange ${res.status}`);
  const json = (await res.json()) as { access_token: string; expires_in?: number };
  cachedToken = { token: json.access_token, exp: now + (json.expires_in || 3600) };
  return cachedToken.token;
}

/**
 * Best-effort FCM push to every registered device of the given users.
 * Notification messages with HIGH priority + the approvals channel make
 * Android show a heads-up banner even when the app is backgrounded/killed.
 */
export async function sendPushToUsers(
  db: DbClient,
  userIds: string[],
  n: PushInput,
): Promise<void> {
  const sa = parseServiceAccount();
  if (!sa || !userIds.length) return;
  try {
    const { data: rows, error } = await db
      .from("device_tokens")
      .select("token")
      .in("user_id", userIds)
      .limit(20);
    if (error || !rows?.length) return;
    const accessToken = await getAccessToken(sa);
    for (const row of rows) {
      const token = row.token as string;
      try {
        const res = await fetch(
          `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              message: {
                token,
                notification: { title: n.title, body: n.body || "" },
                data: {
                  type: n.type,
                  title: n.title,
                  body: n.body || "",
                  subjectType: n.subjectType || "",
                  subjectId: n.subjectId || "",
                },
                android: {
                  priority: "HIGH",
                  ttl: "86400s",
                  notification: {
                    channel_id: "approvals",
                    color: "#92432e",
                    icon: "ic_stat_ei",
                    sound: "default",
                    notification_priority: "PRIORITY_MAX",
                    visibility: "PUBLIC",
                    default_sound: true,
                    default_vibrate_timings: true,
                    ...(n.subjectId ? { tag: `${n.subjectType || "ei"}:${n.subjectId}` } : {}),
                  },
                },
              },
            }),
            signal: AbortSignal.timeout(10000),
          },
        );
        if (!res.ok) {
          const txt = await res.text();
          if (/UNREGISTERED|INVALID_ARGUMENT|NOT_FOUND/.test(txt)) {
            await db.from("device_tokens").delete().eq("token", token);
          } else {
            console.error("[push] send failed", res.status, txt.slice(0, 200));
          }
        }
      } catch (e) {
        console.error("[push] send error", (e as Error).message);
      }
    }
  } catch (e) {
    console.error("[push] failed", (e as Error).message);
  }
}
