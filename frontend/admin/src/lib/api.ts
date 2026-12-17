

import { CapacitorHttp } from "@capacitor/core";
import { API_URL } from "../config";
import { state } from "../state";
import { isNativeApp } from "./platform";

export async function api<T>(path: string, method = "GET", body?: unknown): Promise<{ status: number; body: T }> {
  if (!state.session) throw new Error("Not signed in");
  const url = `${API_URL}${path}`;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${state.session.access_token}`,
    ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
  };
  let status: number;
  let text: string;
  if (isNativeApp()) {
    // Android WebView enforces CORS preflight on PATCH and DELETE, which the
    // deployed API does not allow yet. Native HTTP avoids the browser preflight
    // and uses the same bearer token. Supabase requests stay on web fetch.
    const r = await CapacitorHttp.request({
      url,
      method,
      headers,
      data: body,
      responseType: "text",
    });
    status = r.status;
    text = typeof r.data === "string" ? r.data : JSON.stringify(r.data ?? "");
  } else {
    const r = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    status = r.status;
    text = await r.text();
  }
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { parsed = { error: text }; }
  return { status, body: parsed as T };
}