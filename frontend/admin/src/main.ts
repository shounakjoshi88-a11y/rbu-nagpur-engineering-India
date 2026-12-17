import { createClient, type AuthChangeEvent, type Session } from "@supabase/supabase-js";
import { Capacitor, CapacitorHttp, registerPlugin } from "@capacitor/core";
import { Camera, CameraResultType, CameraSource } from "@capacitor/camera";
import { processImage, uploadProcessed, type ImageKind, type ProcessedImage } from "./images";
import { mountPaperDash, type PaperDashHandle } from "./boot";

const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || "https://oyqaczokmcryycxbwjia.supabase.co";
const SUPABASE_ANON_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY || "sb_publishable_al6WwRy2wRa0xSJlP_Sjuw_yCVrR4yd";
const API_URL = (import.meta.env.VITE_API_URL || "http://127.0.0.1:3100").replace(/\/$/, "");

// Strict institutional guardrail. The database and API enforce the same rule;
// this client check only gives immediate feedback after Google redirects back.
const ALLOWED_DOMAIN = "rbunagpur.in";
const DISALLOWED_MESSAGE = "Use your @rbunagpur.in Google account.";
const NATIVE_AUTH_REDIRECT = "in.rbu.eiadmin://auth-callback";
const PENDING_INVITE_KEY = "ei_pending_invite";

declare const __APP_VERSION__: string;

interface AppUpdaterPlugin {
  canInstall(): Promise<{ granted: boolean }>;
  downloadAndInstall(options: {
    url: string;
    version: string;
  }): Promise<{ status: "permission_required" | "installer_opened" }>;
  addListener(
    eventName: "downloadProgress",
    listenerFunc: (event: { percent: number }) => void,
  ): Promise<{ remove: () => Promise<void> }>;
}

const AppUpdater = registerPlugin<AppUpdaterPlugin>("AppUpdater");

// APP_RELEASE_PREFIX tags in GitHub Releases are the source of truth for the
// latest Android build. The app compares its installed versionName with the
// newest non-prerelease android-v* release and shows a download pill when the
// release is newer. Web builds read the same data for the Account version card.
const APP_RELEASE_REPO = "shounakjoshi88-a11y/rbu-nagpur-engineering-India";
const APP_RELEASE_PREFIX = "android-v";
const APP_RELEASES_API = `https://api.github.com/repos/${APP_RELEASE_REPO}/releases?per_page=15`;
const UPDATE_CACHE_KEY = "ei_update_cache_v1";
const UPDATE_DISMISSED_KEY = "ei_update_dismissed_v1";
const UPDATE_NOTIFIED_KEY = "ei_update_notified_v1";
const UPDATE_CACHE_MS = 10 * 60 * 1000;

interface GitHubReleaseAsset {
  name?: string;
  browser_download_url?: string;
  size?: number;
}

interface GitHubRelease {
  tag_name?: string;
  name?: string;
  body?: string | null;
  html_url?: string;
  published_at?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: GitHubReleaseAsset[];
}

interface AppUpdate {
  version: string;
  tag: string;
  notes: string;
  pageUrl: string;
  apkUrl: string;
  apkSize: number;
  publishedAt: string;
}

type UpdaterStatus = "idle" | "available" | "permission" | "downloading" | "installer" | "error";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: "pkce",
  },
});

function isNativeApp(): boolean {
  return Capacitor.isNativePlatform();
}

function isAllowedEmail(email: unknown): boolean {
  const e = String(email ?? "").trim().toLowerCase();
  const at = e.lastIndexOf("@");
  return at > 0 && at === e.indexOf("@") && e.slice(at + 1) === ALLOWED_DOMAIN;
}

interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  role: "owner" | "admin" | "user";
  banned?: boolean;
  ban_reason?: string | null;
  ban_expires_at?: string | null;
}

type Tab = "submit" | "mine" | "notifications" | "account" | "approvals" | "users" | "audit";

let session: Session | null = null;
let profile: Profile | null = null;
let tab: Tab = "submit";
let submissionType = "event";
let notifTimer: number | undefined;
let lastUnreadCount = -1;
let notifSeeded = false;
const seenNotifIds = new Set<string>();
let headsUpTimer: number | undefined;
let localNotifReady = false;
let inviteFlow = false;
let pendingInviteToken: string | null = null;
let flash: { kind: "ok" | "err"; text: string } | null = null;
let visibilityBound = false;
let tabRender = 0;
let bootFinished = false;
let bootProgressTimer = 0;
let bootProgressValue = 0;
let loginBusy = false;
let nativeAuthReady = false;
let currentAppVersion = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "";
let currentVersionResolved = false;
let latestUpdate: AppUpdate | null = null;
let updateStatus: UpdaterStatus = "idle";
let updatePercent = 0;
let updateError = "";
let updateDismissedTag: string | null = null;
let updateLastMessage = "";
let updateCheckedOnce = false;
let updatePillEl: HTMLElement | null = null;
let updateListenersBound = false;
let updateTimer: number | undefined;
let updateCheckPromise: Promise<{ ok: boolean; message: string }> | null = null;
let pendingInstallPermission = false;
const pendingNativeUrls: string[] = [];
const handledAuthUrls = new Set<string>();
const handledAuthCodes = new Set<string>();

// Paper Dash is mounted before init() so the first boot frame already shows
// the boat sailing instead of Paper Dash's built-in demo loop.
const paperDash: PaperDashHandle | null = (() => {
  const canvas = document.getElementById("boot-canvas") as HTMLCanvasElement | null;
  const title = document.getElementById("boot-title");
  const line = document.getElementById("boot-line");
  const pct = document.getElementById("boot-pct");
  if (!canvas || !title || !line || !pct) return null;
  try {
    const dash = mountPaperDash(canvas, { title, line, pct });
    dash.set(0);
    return dash;
  } catch {
    return null;
  }
})();

function setBootProgress(value: number) {
  const next = Math.min(100, Math.max(bootProgressValue, value));
  bootProgressValue = next;
  paperDash?.set(next);
}

function startBootProgress() {
  if (bootProgressTimer) return;
  setBootProgress(7);
  bootProgressTimer = window.setInterval(() => {
    // Ease toward 92% while the session and first view load; finishBoot()
    // sends the boat the last stretch to the island before the fade.
    const gap = 92 - bootProgressValue;
    if (gap <= 0.4) return;
    setBootProgress(bootProgressValue + Math.max(0.6, gap * 0.085));
  }, 105);
}

const app = document.getElementById("app")!;
const topActions = document.getElementById("top-actions")!;

function viewEl(): HTMLElement {
  return document.getElementById("tab-body") || app;
}

function prefersReduced(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

function esc(s: unknown): string {
  return String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string
  );
}

async function api<T>(path: string, method = "GET", body?: unknown): Promise<{ status: number; body: T }> {
  if (!session) throw new Error("Not signed in");
  const url = `${API_URL}${path}`;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${session.access_token}`,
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

function setFlash(kind: "ok" | "err", text: string) {
  flash = { kind, text };
}

function flashHtml(): string {
  if (!flash) return "";
  return `<div class="msg${flash.kind === "err" ? " msg--error" : ""}" role="status">${esc(flash.text)}</div>`;
}

function chip(status: string): string {
  return `<span class="chip chip--${esc(status)}">${esc(status)}</span>`;
}

function notifKind(n: NotifRow): { cls: string; svg: string } {
  const icon = (inner: string) =>
    `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
  if (n.type === "approval.requested")
    return { cls: "requested", svg: icon('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>') };
  if (n.type === "approval.decided")
    return n.title.startsWith("Rejected")
      ? { cls: "rejected", svg: icon('<path d="M18 6L6 18M6 6l12 12"/>') }
      : { cls: "approved", svg: icon('<path d="M20 6L9 17l-5-5"/>') };
  if (n.type === "user.joined")
    return {
      cls: "joined",
      svg: icon('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>'),
    };
  if (n.type === "role.updated")
    return { cls: "role", svg: icon('<path d="M12 22s8-3.6 8-10V5l-8-3-8 3v7c0 6.4 8 10 8 10z"/>') };
  return {
    cls: "default",
    svg: icon('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>'),
  };
}

function timeAgo(iso: string): string {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "";
  const s = Math.max(0, Math.floor((Date.now() - t) / 1000));
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d === 1) return "Yesterday";
  if (d < 7) return `${d}d ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

function hideHeadsUp() {
  document.getElementById("heads-up")?.classList.remove("show");
}

function buildHeadsUp() {
  let el = document.getElementById("heads-up");
  if (el) return el;
  el = document.createElement("div");
  el.id = "heads-up";
  el.setAttribute("aria-live", "polite");
  el.innerHTML = `<div class="heads-up__card" id="heads-up-card">
      <span class="heads-up__glow" aria-hidden="true"></span>
      <span class="heads-up__mark"><img src="/mark-round.svg" alt="" width="42" height="42"></span>
      <span class="heads-up__body">
        <span class="heads-up__meta"><span class="heads-up__app">EI Admin</span><span class="heads-up__dot" aria-hidden="true"></span><span class="heads-up__when">now</span></span>
        <span class="heads-up__title"></span>
        <span class="heads-up__text"></span>
      </span>
      <button type="button" class="heads-up__close" aria-label="Dismiss notification"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      <span class="heads-up__bar" aria-hidden="true"></span>
    </div>`;
  document.body.appendChild(el);
  const card = el.querySelector<HTMLElement>("#heads-up-card")!;
  card.addEventListener("click", (ev) => {
    if ((ev.target as HTMLElement).closest(".heads-up__close")) {
      ev.stopPropagation();
      hideHeadsUp();
      return;
    }
    hideHeadsUp();
    tab = "notifications";
    flash = null;
    void renderMain();
  });
  // Swipe up to tuck the banner away, like a system heads-up.
  let startY = 0;
  let dragging = false;
  card.addEventListener("pointerdown", (ev) => {
    if ((ev.target as HTMLElement).closest(".heads-up__close")) return;
    dragging = true;
    startY = ev.clientY;
    card.classList.add("is-dragging");
    try {
      card.setPointerCapture(ev.pointerId);
    } catch {
      /* older WebView */
    }
  });
  card.addEventListener("pointermove", (ev) => {
    if (!dragging) return;
    const dy = Math.min(0, ev.clientY - startY);
    if (dy < 0) card.style.transform = `translateY(${Math.max(-96, dy)}px)`;
  });
  const endDrag = (ev: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    card.classList.remove("is-dragging");
    const dy = ev.clientY - startY;
    card.style.transform = "";
    if (dy < -26) hideHeadsUp();
  };
  card.addEventListener("pointerup", endDrag);
  card.addEventListener("pointercancel", endDrag);
  return el;
}

function showHeadsUp(n: NotifRow) {
  const el = buildHeadsUp();
  const titleEl = el.querySelector(".heads-up__title");
  const textEl = el.querySelector(".heads-up__text");
  const whenEl = el.querySelector(".heads-up__when");
  const card = el.querySelector<HTMLElement>(".heads-up__card");
  if (titleEl) titleEl.textContent = n.title;
  if (textEl) textEl.textContent = n.body || "Tap to open your notifications.";
  if (whenEl) whenEl.textContent = timeAgo(n.created_at) || "now";
  if (card) {
    card.dataset.kind = notifKind(n).cls;
  }
  // Restart the entrance + progress animation each time a banner appears.
  el.classList.remove("show");
  void el.offsetWidth;
  el.classList.add("show");
  window.clearTimeout(headsUpTimer);
  headsUpTimer = window.setTimeout(hideHeadsUp, 6000);
}

async function ensureLocalNotifications(): Promise<boolean> {
  if (localNotifReady) return true;
  try {
    if (!Capacitor.isNativePlatform()) return false;
    const { LocalNotifications } = await import("@capacitor/local-notifications");
    const perm = await LocalNotifications.requestPermissions();
    if (perm.display !== "granted") return false;
    await LocalNotifications.createChannel({
      id: "approvals",
      name: "Approvals & updates",
      description: "Approval requests, decisions and account updates",
      importance: 5,
      visibility: 1,
      vibration: true,
      lights: true,
      lightColor: "#92432e",
      sound: "default",
    });
    await LocalNotifications.addListener("localNotificationActionPerformed", (ev) => {
      const extra = (ev?.notification?.extra || {}) as Record<string, unknown>;
      if (typeof extra.updateTag === "string" && extra.updateTag) {
        tab = "account";
        flash = null;
        void renderMain();
        return;
      }
      tab = "notifications";
      flash = null;
      void renderMain();
    });
    localNotifReady = true;
    return true;
  } catch {
    return false;
  }
}

async function fireLocalNotification(n: NotifRow) {
  if (document.visibilityState === "visible") return;
  try {
    if (!(await ensureLocalNotifications())) return;
    const { LocalNotifications } = await import("@capacitor/local-notifications");
    const numericId = parseInt(n.id.replace(/-/g, "").slice(0, 8), 16) % 2000000000;
    await LocalNotifications.schedule({
      notifications: [
        {
          id: numericId,
          title: n.title,
          body: n.body || "",
          channelId: "approvals",
          autoCancel: true,
          smallIcon: "ic_stat_ei",
          iconColor: "#92432e",
          sound: "default",
          extra: { notifId: n.id },
        },
      ],
    });
  } catch {
    /* local notifications are best-effort */
  }
}

let pushSetupDone = false;

async function setupPushNotifications() {
  if (pushSetupDone || !Capacitor.isNativePlatform()) return;
  pushSetupDone = true;
  try {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    let perm = await PushNotifications.checkPermissions();
    if (perm.receive === "prompt") perm = await PushNotifications.requestPermissions();
    if (perm.receive !== "granted") return;
    await PushNotifications.createChannel({
      id: "approvals",
      name: "Approvals & updates",
      description: "Approval requests, decisions and account updates",
      importance: 5,
      visibility: 1,
      vibration: true,
      lights: true,
      lightColor: "#92432e",
      sound: "default",
    });
    await PushNotifications.addListener("registration", async (token) => {
      try {
        await api("/devices", "POST", { token: token.value, platform: Capacitor.getPlatform() });
      } catch {
        /* token registration is best-effort */
      }
    });
    await PushNotifications.addListener("registrationError", (err) => {
      console.error("Push registration error:", err.error);
    });
    await PushNotifications.addListener("pushNotificationReceived", () => {
      void refreshNotifBadge();
    });
    await PushNotifications.addListener("pushNotificationActionPerformed", () => {
      tab = "notifications";
      flash = null;
      void renderMain();
    });
    await PushNotifications.register();
  } catch (e) {
    console.error("Push setup failed:", e);
  }
}

async function refreshNotifBadge() {
  const el = document.getElementById("notif-badge");
  if (!el || !session) return;
  try {
    const r = await api<{ count: number }>("/notifications/unread-count");
    const count = r.body.count;
    el.textContent = count > 99 ? "99+" : String(count);
    el.style.display = count > 0 ? "grid" : "none";
    const dot = document.getElementById("tab-notif-dot");
    if (dot) dot.hidden = count === 0;
    if (!notifSeeded) {
      try {
        const list = await api<{ data: NotifRow[] }>("/notifications?unread=1");
        (list.body.data || []).forEach((n) => seenNotifIds.add(n.id));
      } catch {
        /* seed best-effort */
      }
      notifSeeded = true;
    } else if (count > lastUnreadCount) {
      try {
        const list = await api<{ data: NotifRow[] }>("/notifications?unread=1");
        const fresh = (list.body.data || []).filter((n) => !seenNotifIds.has(n.id));
        fresh.forEach((n) => seenNotifIds.add(n.id));
        if (fresh.length) {
          const latest = fresh[0];
          if (tab !== "notifications") showHeadsUp(latest);
          void fireLocalNotification(latest);
        }
      } catch {
        /* heads-up best-effort */
      }
    }
    lastUnreadCount = count;
  } catch {
    /* badge is best-effort */
  }
}

const BELL_SVG = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>`;

function initialsFor(p: Profile): string {
  const name = p.full_name || p.email.split("@")[0] || "";
  const parts = name.split(/[\s._-]+/).filter(Boolean);
  const ini = parts.slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
  return ini || "EI";
}

function avatarUrlFor(s: Session | null): string | null {
  const meta = (s?.user?.user_metadata || {}) as Record<string, unknown>;
  const raw = meta.avatar_url ?? meta.picture;
  if (typeof raw !== "string" || !raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") return null;
    const host = url.hostname.toLowerCase();
    if (host !== "googleusercontent.com" && !host.endsWith(".googleusercontent.com")) return null;
    return url.href;
  } catch {
    return null;
  }
}

function avatarContent(p: Profile): string {
  const initials = esc(initialsFor(p));
  const url = avatarUrlFor(session);
  if (!url) return initials;
  return `<img class="avatar-img" src="${esc(url)}" alt="" referrerpolicy="no-referrer" data-avatar-img><span class="avatar-fallback" hidden>${initials}</span>`;
}

function bindAvatarFallback(root: ParentNode): void {
  root.querySelectorAll<HTMLImageElement>("img[data-avatar-img]").forEach((img) => {
    img.addEventListener(
      "error",
      () => {
        const fallback = img.nextElementSibling as HTMLElement | null;
        if (fallback && fallback.classList.contains("avatar-fallback")) {
          img.remove();
          fallback.hidden = false;
        } else {
          img.remove();
        }
      },
      { once: true },
    );
  });
}

function startNotifPolling() {
  if (notifTimer) window.clearInterval(notifTimer);
  if (!visibilityBound) {
    visibilityBound = true;
    // Pause polling while the app is in the background; catch up the moment
    // the admin returns instead of waiting for the next 25s tick.
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && session) void refreshNotifBadge();
    });
  }
  void ensureLocalNotifications();
  void setupPushNotifications();
  void refreshNotifBadge();
  notifTimer = window.setInterval(() => {
    if (session && !document.hidden) void refreshNotifBadge();
  }, 25000);
  void checkForAppUpdate(false, true);
  if (updateTimer) window.clearInterval(updateTimer);
  updateTimer = window.setInterval(() => {
    if (session && !document.hidden) void checkForAppUpdate(false, true);
  }, 30 * 60 * 1000);
}

function renderTop() {
  if (!session || !profile) {
    if (notifTimer) { window.clearInterval(notifTimer); notifTimer = undefined; }
    if (updateTimer) { window.clearInterval(updateTimer); updateTimer = undefined; }
    notifSeeded = false;
    lastUnreadCount = -1;
    seenNotifIds.clear();
    hideHeadsUp();
    topActions.innerHTML = "";
    renderUpdatePill();
    return;
  }
  topActions.innerHTML = `
    <button class="iconbtn" id="notif-btn" type="button" aria-label="Notifications">${BELL_SVG}<span class="iconbtn__badge" id="notif-badge" style="display:none">0</span></button>
    <button class="avatar" id="avatar-btn" type="button" aria-label="Account">${avatarContent(profile)}</button>`;
  bindAvatarFallback(topActions);
  document.getElementById("notif-btn")?.addEventListener("click", () => {
    tab = "notifications";
    flash = null;
    void renderMain();
  });
  document.getElementById("avatar-btn")?.addEventListener("click", () => {
    tab = "account";
    flash = null;
    void renderMain();
  });
  startNotifPolling();
  renderUpdatePill();
}

/* ---------------- shared UI helpers ---------------- */

/** Set a submit button into a spinner/disabled state (or restore it). */
function setBusy(btn: HTMLButtonElement | null, on: boolean, busyLabel?: string) {
  if (!btn) return;
  if (on) {
    if (!btn.dataset.label) btn.dataset.label = btn.innerHTML;
    btn.disabled = true;
    btn.classList.add("is-busy");
    btn.innerHTML = `<span class="spinner" aria-hidden="true"></span><span>${esc(busyLabel || "Sending…")}</span>`;
  } else {
    btn.disabled = false;
    btn.classList.remove("is-busy");
    if (btn.dataset.label) {
      btn.innerHTML = btn.dataset.label;
      delete btn.dataset.label;
    }
  }
}

function safeNextUrl(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw, location.origin);
    if (url.origin !== location.origin) return null;
    return url.pathname + url.search + url.hash;
  } catch {
    return null;
  }
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the legacy path */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

/* ---------------- google auth ---------------- */

function authErrorMessage(err: unknown): string {
  const msg = err instanceof Error ? err.message : typeof err === "string" ? err : "";
  if (/access_denied|cancel|closed|popup/i.test(msg)) {
    return "Google sign in was cancelled. Try again when you are ready.";
  }
  return "Could not start Google sign in. Check your connection and try again.";
}

function googleIcon(): string {
  return `<svg class="google-g" width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.3-.4-3.5z"/>
    <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/>
    <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.3 0-9.7-3.3-11.3-8l-6.5 5C9.6 39.6 16.3 44 24 44z"/>
    <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.3-2.3 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.3-.4-3.5z"/>
  </svg>`;
}

function handleAuthFailure(message: string) {
  setFlash("err", message);
  profile = null;
  lastRenderedTab = null;
  session = null;
  if (pendingInviteToken) {
    inviteFlow = true;
    void renderAcceptInvite(pendingInviteToken);
  } else {
    inviteFlow = false;
    renderLogin();
  }
}

async function startGoogleSignIn(): Promise<boolean> {
  if (loginBusy) return false;
  loginBusy = true;
  try {
    const native = isNativeApp();
    const redirectTo = native ? NATIVE_AUTH_REDIRECT : `${location.origin}${location.pathname}`;
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo,
        skipBrowserRedirect: native,
        // hd is only a chooser hint; the database and API enforce the domain.
        queryParams: { hd: ALLOWED_DOMAIN, prompt: "select_account" },
      },
    });
    if (error) throw error;
    if (native) {
      if (!data?.url) throw new Error("No OAuth URL returned");
      const { Browser } = await import("@capacitor/browser");
      await Browser.open({ url: data.url });
    }
    return true;
  } catch (err) {
    setFlash("err", authErrorMessage(err));
    return false;
  } finally {
    loginBusy = false;
  }
}

async function handleAuthCallbackUrl(raw: string): Promise<void> {
  if (handledAuthUrls.has(raw)) return;
  handledAuthUrls.add(raw);
  if (isNativeApp()) {
    try {
      const { Browser } = await import("@capacitor/browser");
      await Browser.close();
    } catch {
      /* tab may already be closed */
    }
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return;
  }
  const err = url.searchParams.get("error_description") || url.searchParams.get("error");
  if (err) {
    const message = /access_denied|denied|cancel/i.test(err)
      ? "Google sign in was cancelled."
      : "Google sign in failed. Please try again.";
    handleAuthFailure(message);
    return;
  }
  const code = url.searchParams.get("code");
  if (!code || handledAuthCodes.has(code)) return;
  handledAuthCodes.add(code);
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    handleAuthFailure("Google sign in could not be completed. Please try again.");
  }
  // Success is handled by onAuthStateChange (SIGNED_IN).
}

function dispatchNativeUrl(url: string) {
  if (!nativeAuthReady) {
    pendingNativeUrls.push(url);
    return;
  }
  void handleAuthCallbackUrl(url);
}

async function setupNativeAuth() {
  if (!isNativeApp()) return;
  try {
    const { App } = await import("@capacitor/app");
    await App.addListener("appUrlOpen", (ev) => {
      if (ev?.url && ev.url.startsWith("in.rbu.eiadmin://")) dispatchNativeUrl(ev.url);
    });
    const launch = await App.getLaunchUrl();
    if (launch?.url && launch.url.startsWith("in.rbu.eiadmin://")) dispatchNativeUrl(launch.url);
  } catch {
    /* deep links unavailable (web preview) */
  }
}

function flushPendingNativeUrls() {
  const queued = pendingNativeUrls.splice(0);
  for (const url of queued) void handleAuthCallbackUrl(url);
}

function onAuthEvent(event: AuthChangeEvent, s: Session | null) {
  // init() already renders the screen for the initial session.
  if (event === "INITIAL_SESSION") return;
  if (event === "TOKEN_REFRESHED" && s && profile && session?.user.id === s.user.id) {
    session = s;
    return;
  }
  if (s && !isAllowedEmail(s.user.email)) {
    session = null;
    profile = null;
    lastRenderedTab = null;
    setFlash("err", DISALLOWED_MESSAGE);
    // Defer auth calls out of the listener: calling Supabase methods while
    // the auth lock is still held inside onAuthStateChange can deadlock.
    window.setTimeout(() => {
      void supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
    }, 0);
    if (inviteFlow && pendingInviteToken) void renderAcceptInvite(pendingInviteToken);
    else renderLogin();
    return;
  }
  session = s;
  if (event === "SIGNED_OUT") {
    profile = null;
    lastRenderedTab = null;
    if (!inviteFlow) renderLogin();
    return;
  }
  if (inviteFlow) {
    if (s && pendingInviteToken) void renderAcceptInvite(pendingInviteToken);
    return;
  }
  if (s) {
    profile = null;
    void renderMain();
  }
}

function cleanAuthUrl() {
  try {
    const url = new URL(location.href);
    let changed = false;
    for (const key of ["code", "error", "error_code", "error_description", "state"]) {
      if (url.searchParams.has(key)) {
        url.searchParams.delete(key);
        changed = true;
      }
    }
    if (changed) history.replaceState(null, "", url.pathname + url.search + url.hash);
  } catch {
    /* ignore malformed URLs */
  }
}

/* ---------------- login ---------------- */

function renderLogin() {
  document.documentElement.classList.add("is-auth");
  renderTop();
  app.innerHTML = `
    <div class="login">
      <div class="login__intro">
        <img class="login__mark" src="/mark-round.svg" width="60" height="60" alt="" />
        <span class="eyebrow">Engineering India · RBU Nagpur</span>
        <h1>Welcome back</h1>
        ${flashHtml()}
        <p class="muted">Sign in to manage your chapter’s events, team and submissions.</p>
      </div>
      <div class="login__form">
        <button class="btn btn--lg btn--google" id="google-signin" type="button">
          ${googleIcon()}<span>Continue with Google</span>
        </button>
      </div>
    </div>`;
  const btn = document.getElementById("google-signin") as HTMLButtonElement | null;
  btn?.addEventListener("click", async () => {
    if (btn.disabled) return;
    setBusy(btn, true, "Opening Google…");
    const started = await startGoogleSignIn();
    if (!started) {
      if (pendingInviteToken) {
        inviteFlow = true;
        await renderAcceptInvite(pendingInviteToken);
      } else {
        renderLogin();
      }
      return;
    }
    setBusy(btn, false);
  });
}

/* ---------------- image pipeline ---------------- */

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

type ImageController = { busy: () => boolean };

function wireImage(
  fileId: string, urlId: string, thumbId: string, previewId: string, sizeId: string,
  kind: ImageKind,
) {
  const fileEl = document.getElementById(fileId) as HTMLInputElement | null;
  const urlEl = document.getElementById(urlId) as HTMLInputElement | null;
  const thumbEl = document.getElementById(thumbId) as HTMLInputElement | null;
  const preview = document.getElementById(previewId) as HTMLImageElement | null;
  const sizeEl = document.getElementById(sizeId);
  const form = fileEl?.closest("form");
  const trigger = fileEl?.closest<HTMLElement>(".dropzone")?.querySelector<HTMLButtonElement>("[data-pick]");
  const controller: ImageController = { busy: () => form?.dataset.uploading === "1" };
  if (!fileEl) return controller;

  let previewUrl = "";
  let runId = 0;

  const setState = (state: "idle" | "working" | "done" | "error", message: string) => {
    if (sizeEl) {
      sizeEl.textContent = message;
      sizeEl.dataset.state = state;
    }
    if (form) {
      if (state === "working") form.dataset.uploading = "1";
      if (state === "idle" || state === "done" || state === "error") delete form.dataset.uploading;
    }
    if (trigger) {
      trigger.disabled = state === "working";
      trigger.textContent = state === "working" ? "Uploading…" : state === "done" ? "Replace photo" : "Choose photo";
    }
    const zone = fileEl.closest<HTMLElement>(".dropzone");
    if (zone) {
      zone.dataset.state = state;
    }
  };

  const handle = async (file: File) => {
    const myRun = ++runId;
    if (urlEl) urlEl.value = "";
    if (thumbEl) thumbEl.value = "";
    if (preview) {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = URL.createObjectURL(file);
      preview.src = previewUrl;
      preview.hidden = false;
    }
    setState("working", "Compressing on your device…");
    try {
      const processed: ProcessedImage = await processImage(file, kind);
      if (myRun !== runId) return;
      setState("working", `Uploading ${fmtBytes(processed.blob.size)} + thumbnail in parallel…`);
      const { url, thumbUrl } = await uploadProcessed(supabase, profile!.id, kind, processed);
      if (myRun !== runId) return;
      if (urlEl) urlEl.value = url;
      if (thumbEl) thumbEl.value = thumbUrl;
      const saved = processed.originalBytes > 0
        ? Math.max(0, Math.round((1 - (processed.blob.size + processed.thumb.size) / processed.originalBytes) * 100))
        : 0;
      setState(
        "done",
        `Ready · ${fmtBytes(processed.originalBytes)} → ${fmtBytes(processed.blob.size)} + ${fmtBytes(processed.thumb.size)} thumb · ${processed.width}×${processed.height}${saved > 0 ? ` · ${saved}% smaller` : ""}`,
      );
    } catch (err) {
      if (myRun !== runId) return;
      if (urlEl) urlEl.value = "";
      if (thumbEl) thumbEl.value = "";
      setState("error", err instanceof Error ? err.message : "Upload failed");
    }
  };

  const pickNative = async () => {
    if (form?.dataset.uploading === "1") return;
    try {
      const photo = await Camera.getPhoto({
        source: CameraSource.Photos,
        resultType: CameraResultType.Base64,
        quality: 92,
        width: 2400,
        correctOrientation: true,
        allowEditing: false,
      });
      if (!photo.base64String) return;
      const bin = atob(photo.base64String);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      if (bytes.byteLength > 20 * 1024 * 1024) {
        setState("error", `File too large (${fmtBytes(bytes.byteLength)}). Max 20 MB before compression.`);
        return;
      }
      const format = (photo.format || "jpeg").toLowerCase();
      const mime = format === "png" ? "image/png" : format === "webp" ? "image/webp" : "image/jpeg";
      const file = new File([bytes], `photo.${format === "jpeg" ? "jpg" : format}`, { type: mime });
      await handle(file);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Photo pick failed";
      if (!/cancel/i.test(msg)) setState("error", msg);
    }
  };

  if (Capacitor.isNativePlatform()) {
    // Native gallery pick via Camera plugin: returns base64 bytes we own,
    // avoiding SAF file-input quirks on older Android WebViews.
    if (trigger) trigger.addEventListener("click", () => void pickNative());
    else
      fileEl.addEventListener("click", (e) => {
        e.preventDefault();
        void pickNative();
      });
    return controller;
  }

  if (trigger) trigger.addEventListener("click", () => fileEl.click());
  fileEl.addEventListener("change", async () => {
    const file = fileEl.files?.[0];
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      setState("error", `File too large (${fmtBytes(file.size)}). Max 20 MB before compression.`);
      fileEl.value = "";
      return;
    }
    await handle(file);
    fileEl.value = "";
  });
  return controller;
}

function fmtEventDate(iso: unknown): string {
  if (typeof iso !== "string" || !iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
}

function eventTimeframe(iso: unknown): "Upcoming" | "Past" | "No date" {
  if (typeof iso !== "string" || !iso) return "No date";
  const t = new Date(iso).getTime();
  return Number.isFinite(t) && t > Date.now() ? "Upcoming" : "Past";
}

function toLocalInputValue(iso: unknown): string {
  if (typeof iso !== "string" || !iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/* ---------------- submit tab ---------------- */

function renderSubmit() {
  const staff = profile && profile.role !== "user";
  let html = `<div class="pagehead"><span class="eyebrow">Submit</span><h1>New submission</h1><p class="muted">Send an event, team profile or candidate to the owner for approval.</p></div>${flashHtml()}`;
  if (!staff) {
    html += `<div class="card emptycard"><span class="emptycard__icon"><svg width="26" height="26" aria-hidden="true"><use href="/icons.svg#lock"></use></svg></span><h2>Admin access needed</h2><p>Your account does not have admin access yet.</p>
      <p class="muted">Ask the owner to grant you the admin role. Once granted, you can submit events,
      team profiles and candidate registrations — everything goes to the owner for approval before it appears on the website.</p></div>`;
    viewEl().innerHTML = html;
    return;
  }
  html += `
  <div class="types" role="group" aria-label="Submission type">
    <button type="button" data-type="event" aria-controls="form-event"><svg width="18" height="18" aria-hidden="true"><use href="/icons.svg#square-pen"></use></svg>Event</button>
    <button type="button" data-type="team" aria-controls="form-team"><svg width="18" height="18" aria-hidden="true"><use href="/icons.svg#users-round"></use></svg>Team profile</button>
    <button type="button" data-type="junior" aria-controls="form-junior"><svg width="18" height="18" aria-hidden="true"><use href="/icons.svg#circle-user-round"></use></svg>Candidate</button>
  </div>
  <form class="card formcard" id="form-event" novalidate>
    <div class="formcard__head"><h3>New event</h3><span class="hintpill">Goes live after owner approval</span></div>
    <div class="field"><label for="ev-title">Event title *</label><input id="ev-title" name="title" required maxlength="200" placeholder="e.g. Abhyudaya 2026"></div>
    <div class="field"><label class="checkrow switchrow" for="ev-past"><input type="checkbox" id="ev-past"><span>This is a past event <small>already happened — unlocks dates back to 2020</small></span></label></div>
    <div class="field"><label for="ev-date">Starts at *</label><input id="ev-date" name="starts_at" type="datetime-local" required min="2020-01-01T00:00"></div>
    <div class="field"><label for="ev-ends">Ends at (optional)</label><input id="ev-ends" name="ends_at" type="datetime-local" min="2020-01-01T00:00"></div>
    <p class="classify" id="ev-classify" aria-live="polite">Pick a start date so the event lands in the right section.</p>
    <div class="field"><label for="ev-venue">Venue</label><input id="ev-venue" name="venue" placeholder="e.g. RBU Auditorium"></div>
    <div class="field">
      <span class="field__label">Photo <small>optional · compressed on your device</small></span>
      <div class="dropzone" data-state="idle">
        <img id="ev-preview" alt="Event photo preview" hidden>
        <span class="dropzone__copy"><b>Add an event photo</b><small>Wide photos work best · JPEG, PNG or WebP · max 20 MB</small></span>
        <button class="btn btn--ghost btn--sm" type="button" data-pick>Choose photo</button>
        <input id="ev-file" class="visually-hidden" type="file" accept="image/*">
      </div>
      <span class="uploadnote" id="ev-size" role="status">No photo chosen yet.</span>
      <input id="ev-image" name="image_url" type="hidden">
      <input type="hidden" name="image_thumb_url" id="ev-thumb">
    </div>
    <div class="field"><label for="ev-desc">Description</label><textarea id="ev-desc" name="description" placeholder="What happened, who took part, what's next…"></textarea></div>
    <div class="formcard__foot"><button class="btn btn--lg" type="submit"><svg width="18" height="18" aria-hidden="true"><use href="/icons.svg#send"></use></svg>Submit for approval</button></div>
  </form>

  <form class="card formcard" id="form-team" hidden novalidate>
    <div class="formcard__head"><h3>New team profile</h3><span class="hintpill">Appears on the Team page once approved</span></div>
    <div class="field"><label for="tm-name">Full name *</label><input id="tm-name" name="name" required maxlength="200" placeholder="e.g. Varad Aranke"></div>
    <div class="field"><label for="tm-role">Role *</label><input id="tm-role" name="role_title" placeholder="Coordinator" required></div>
    <div class="field"><label for="tm-year">Year</label><input id="tm-year" name="year" placeholder="2nd Year"></div>
    <div class="field"><label for="tm-branch">Branch</label><input id="tm-branch" name="branch" placeholder="CSE"></div>
    <div class="field">
      <span class="field__label">Photo <small>optional · centre square crop · compressed on your device</small></span>
      <div class="dropzone dropzone--portrait" data-state="idle">
        <img id="tm-preview" alt="Team photo preview" hidden>
        <span class="dropzone__copy"><b>Add a portrait</b><small>Square crop is centred automatically · JPEG, PNG or WebP · max 20 MB</small></span>
        <button class="btn btn--ghost btn--sm" type="button" data-pick>Choose photo</button>
        <input id="tm-file" class="visually-hidden" type="file" accept="image/*">
      </div>
      <span class="uploadnote" id="tm-size" role="status">No photo chosen yet.</span>
      <input id="tm-photo" name="photo_url" type="hidden">
      <input type="hidden" name="photo_thumb_url" id="tm-thumb">
    </div>
    <div class="field"><label for="tm-email">Email</label><input id="tm-email" name="email" type="email" inputmode="email" autocapitalize="none" spellcheck="false" placeholder="name@example.com"></div>
    <div class="formcard__foot"><button class="btn btn--lg" type="submit"><svg width="18" height="18" aria-hidden="true"><use href="/icons.svg#send"></use></svg>Submit for approval</button></div>
  </form>

  <form class="card formcard" id="form-junior" hidden novalidate>
    <div class="formcard__head"><h3>Register a candidate</h3><span class="hintpill">Owner reviews, then drafts a team profile</span></div>
    <p class="muted formcard__lead">Registered candidates go to the owner. On approval, a draft team profile is created automatically.</p>
    <div class="field"><label for="jr-name">Full name *</label><input id="jr-name" name="full_name" required maxlength="200"></div>
    <div class="field"><label for="jr-email">Email *</label><input id="jr-email" name="email" type="email" inputmode="email" autocapitalize="none" spellcheck="false" required></div>
    <div class="field"><label for="jr-phone">Phone</label><input id="jr-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel"></div>
    <div class="field"><label for="jr-college">College</label><input id="jr-college" name="college"></div>
    <div class="field"><label for="jr-year">Year</label><input id="jr-year" name="year" placeholder="1st Year"></div>
    <div class="field"><label for="jr-branch">Branch</label><input id="jr-branch" name="branch" placeholder="CSE"></div>
    <div class="field"><label for="jr-interests">Interests</label><textarea id="jr-interests" name="interests" placeholder="Domains, skills or committees they are interested in"></textarea></div>
    <div class="formcard__foot"><button class="btn btn--lg" type="submit"><svg width="18" height="18" aria-hidden="true"><use href="/icons.svg#send"></use></svg>Register candidate</button></div>
  </form>`;
  viewEl().innerHTML = html;

  // Keep form nodes mounted so switching types preserves unfinished work.
  const types = viewEl().querySelectorAll<HTMLButtonElement>(".types [data-type]");
  function selectType(type: string) {
    submissionType = type;
    types.forEach((button) => {
      const active = button.dataset.type === type;
      button.setAttribute("aria-pressed", String(active));
      document.getElementById(button.getAttribute("aria-controls")!)!.hidden = !active;
    });
  }
  types.forEach((button) => {
    button.addEventListener("click", () => selectType(button.dataset.type!));
  });
  selectType(submissionType);

  const formError = (form: HTMLFormElement, message: string) => {
    let el = form.querySelector<HTMLElement>(".form-alert");
    if (!el) {
      el = document.createElement("p");
      el.className = "msg msg--error form-alert";
      el.setAttribute("role", "alert");
      form.querySelector(".formcard__foot")?.before(el);
    }
    el.textContent = message;
    el.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };

  const bind = (id: string, busyLabel: string, fn: (fd: FormData) => Promise<void>, gate?: () => boolean) => {
    const form = document.getElementById(id) as HTMLFormElement | null;
    if (!form) return;
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      form.querySelector(".form-alert")?.remove();
      const btn = form.querySelector<HTMLButtonElement>('button[type="submit"]');
      if (gate?.()) {
        formError(form, "Your photo is still being compressed and uploaded. Give it a moment, then submit.");
        return;
      }
      if (!form.reportValidity()) return;
      if (btn?.disabled) return;
      setBusy(btn, true, busyLabel);
      try {
        await fn(new FormData(form));
        setFlash("ok", "Sent to the owner for approval.");
        form.reset();
        renderMain();
      } catch (err) {
        setBusy(btn, false);
        formError(form, err instanceof Error ? err.message : "Something went wrong");
      }
    });
  };
  const clean = (fd: FormData, skip: string[] = []) => {
    const out: Record<string, unknown> = {};
    fd.forEach((v, k) => {
      if (skip.includes(k)) return;
      const s = String(v).trim();
      out[k] = s === "" ? null : s;
    });
    return out;
  };

  const evImage = wireImage("ev-file", "ev-image", "ev-thumb", "ev-preview", "ev-size", "events");
  const tmImage = wireImage("tm-file", "tm-photo", "tm-thumb", "tm-preview", "tm-size", "team");

  bind("form-event", "Sending event…", async (fd) => {
    const body = clean(fd);
    if (!body.title) throw new Error("Give the event a title.");
    if (!body.starts_at) throw new Error("Pick the date and time the event starts.");
    body.starts_at = new Date(body.starts_at as string).toISOString();
    if (body.ends_at) {
      body.ends_at = new Date(body.ends_at as string).toISOString();
      if (new Date(body.ends_at as string) < new Date(body.starts_at as string)) {
        throw new Error("The end time cannot be before the start time.");
      }
    }
    const pastToggleEl = document.getElementById("ev-past") as HTMLInputElement | null;
    if (!pastToggleEl?.checked && new Date(body.starts_at as string) < new Date()) {
      throw new Error("That start date is in the past. Turn on 'This is a past event' if this event already happened.");
    }
    // One request creates the row, submits it, queues owner approval and
    // notifies the owners. The backend compensates if the approval insert fails.
    const r = await api<{ data?: { id: string }; error?: string }>("/events", "POST", { ...body, submit: true });
    if (r.status !== 201 || !r.body.data) throw new Error(r.body.error || "Could not create event");
    setFlash("ok", "Event created and sent to the owner for approval.");
  }, () => evImage.busy());

  bind("form-team", "Sending profile…", async (fd) => {
    const body = clean(fd);
    if (!body.name) throw new Error("Enter the team member's name.");
    if (!body.role_title) throw new Error("Enter their role.");
    body.sort_order = 100;
    const r = await api<{ data?: { id: string }; error?: string }>("/team-members", "POST", { ...body, submit: true });
    if (r.status !== 201 || !r.body.data) throw new Error(r.body.error || "Could not create profile");
    setFlash("ok", "Team profile created and sent to the owner for approval.");
  }, () => tmImage.busy());

  bind("form-junior", "Registering…", async (fd) => {
    const body = clean(fd);
    if (!body.full_name) throw new Error("Enter the candidate's full name.");
    if (!body.email) throw new Error("Enter the candidate's email.");
    const r = await api<{ error?: string }>("/juniors", "POST", body);
    if (r.status !== 201) throw new Error(r.body.error || "Could not register candidate");
    setFlash("ok", "Candidate registered and sent to the owner.");
  });

  // Dynamic date range + live Upcoming/Past preview for the event form.
  const dateInput = document.getElementById("ev-date") as HTMLInputElement | null;
  const endsInput = document.getElementById("ev-ends") as HTMLInputElement | null;
  const classifyEl = document.getElementById("ev-classify");
  const maxDate = toLocalInputValue(new Date(Date.now() + 5 * 365.25 * 864e5).toISOString());
  if (dateInput) dateInput.max = maxDate;
  if (endsInput) endsInput.max = maxDate;
  const updateClassify = () => {
    if (!dateInput || !classifyEl) return;
    const v = dateInput.value;
    if (!v) {
      classifyEl.textContent = "Pick a start date so the event lands in the right section.";
      classifyEl.dataset.mode = "";
      return;
    }
    const iso = new Date(v).toISOString();
    const mode = eventTimeframe(iso);
    classifyEl.textContent = `This will appear under ${mode} events (${fmtEventDate(iso)}).`;
    classifyEl.dataset.mode = mode;
  };
  dateInput?.addEventListener("input", updateClassify);
  // Past-date gate: with the toggle off the picker cannot select past dates
  // (min = now); turning it on unlocks past dates back to 2020 for events
  // that already happened or had a wrong year/month entered before.
  const pastToggle = document.getElementById("ev-past") as HTMLInputElement | null;
  const applyPastMode = () => {
    const past = !!pastToggle?.checked;
    const minVal = past ? "2020-01-01T00:00" : toLocalInputValue(new Date().toISOString());
    if (dateInput) {
      dateInput.min = minVal;
      if (dateInput.value && dateInput.value < minVal) dateInput.value = "";
    }
    if (endsInput) {
      endsInput.min = minVal;
      if (endsInput.value && endsInput.value < minVal) endsInput.value = "";
    }
    updateClassify();
  };
  pastToggle?.addEventListener("change", applyPastMode);
  applyPastMode();
}

/* ---------------- my submissions ---------------- */

interface SubItem { id: string; status: string; [k: string]: unknown }

async function renderMine(token: number) {
  viewEl().innerHTML = `<div class="pagehead"><span class="eyebrow">Submissions</span><h1>My submissions</h1></div>${flashHtml()}<div class="skeleton-list" aria-label="Loading submissions"><span></span><span></span><span></span></div>`;
  const [events, team, juniors] = await Promise.all([
    api<{ data: SubItem[] }>("/events?mine=1"),
    api<{ data: SubItem[] }>("/team-members?mine=1"),
    api<{ data: SubItem[] }>("/juniors?mine=1"),
  ]);
  if (token !== tabRender) return;
  const isOwner = profile?.role === "owner";

  const section = (
    title: string,
    iconName: string,
    rows: SubItem[] | undefined,
    label: (r: SubItem) => string,
    kind: string,
  ) => {
    const list = rows || [];
    return `<section class="subsec">
      <div class="subsec__head">
        <h2><svg width="18" height="18" aria-hidden="true"><use href="/icons.svg#${iconName}"></use></svg>${title}</h2>
        <span class="countpill">${list.length}</span>
      </div>
      <div class="card listcard">
      ${list.length ? list.map((r) => {
        const canSubmit = r.status === "draft" || r.status === "rejected";
        const timeframe = eventTimeframe(r.starts_at);
        const dateHtml = kind === "events"
          ? `<div class="muted rowmeta">${r.starts_at ? `${esc(fmtEventDate(r.starts_at))} · ${timeframe}` : "No date set"}</div>${canSubmit ? `
            <details class="datefix">
              <summary>Fix date</summary>
              <div class="datefix__body">
                <label class="checkrow" for="past-${esc(r.id)}"><input type="checkbox" id="past-${esc(r.id)}" data-past-toggle="${esc(r.id)}" ${timeframe !== "Upcoming" ? "checked" : ""}> Past event (already happened)</label>
                <div class="datefix__row">
                  <input type="datetime-local" min="${timeframe === "Upcoming" ? toLocalInputValue(new Date().toISOString()) : "2020-01-01T00:00"}" max="${toLocalInputValue(new Date(Date.now() + 5 * 365.25 * 864e5).toISOString())}" data-date-input="${esc(r.id)}" value="${esc(toLocalInputValue(r.starts_at))}" aria-label="Start date and time">
                  <button class="btn btn--ghost btn--sm" type="button" data-savedate="${esc(r.id)}">Save date</button>
                </div>
                <span class="muted" data-date-preview="${esc(r.id)}"></span>
              </div>
            </details>` : ""}`
          : "";
        return `<div class="rowitem">
          <div class="rowitem__top"><b>${esc(label(r))}</b>${chip(r.status)}</div>
          ${dateHtml}
          <div class="btnrow">
            ${canSubmit && kind !== "juniors" ? `<button class="btn btn--ghost btn--sm" type="button" data-resubmit="${kind}/${esc(r.id)}"><svg width="16" height="16" aria-hidden="true"><use href="/icons.svg#send"></use></svg>Submit for approval</button>` : ""}
            ${isOwner ? `<button class="btn btn--ghost btn--sm btn--danger" type="button" data-delete="${kind}/${esc(r.id)}" data-title="${esc(label(r))}"><svg width="16" height="16" aria-hidden="true"><use href="/icons.svg#trash-2"></use></svg>Delete</button>` : ""}
          </div>
        </div>`;
      }).join("") : `<div class="emptycard emptycard--inline"><span class="emptycard__icon"><svg width="22" height="22" aria-hidden="true"><use href="/icons.svg#inbox"></use></svg></span><p class="muted">Nothing here yet.</p></div>`}
      </div>
    </section>`;
  };

  viewEl().innerHTML = `<div class="pagehead"><span class="eyebrow">Submissions</span><h1>My submissions</h1><p class="muted">Track approvals and fix anything the owner sends back.</p></div>${flashHtml()}
    ${section("Events", "square-pen", events.body.data, (r) => String(r.title || "Untitled event"), "events")}
    ${section("Team profiles", "users-round", team.body.data, (r) => String(r.name || "Unnamed"), "team-members")}
    ${section("Candidates", "circle-user-round", juniors.body.data, (r) => `${String(r.full_name || "")} — ${String(r.email || "")}`, "juniors")}`;

  viewEl().querySelectorAll<HTMLButtonElement>("[data-resubmit]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (btn.disabled) return;
      setBusy(btn, true, "Submitting…");
      const path = btn.getAttribute("data-resubmit")!;
      try {
        const r = await api<{ error?: string }>(`/${path}/submit`, "POST", {});
        if (r.status === 201 || r.status === 200) {
          setFlash("ok", "Sent to the owner for approval.");
        } else {
          setFlash("err", r.body.error || "Could not submit");
        }
      } catch {
        setFlash("err", "Network error. Check your connection and try again.");
      }
      renderMain();
    });
  });

  viewEl().querySelectorAll<HTMLButtonElement>("[data-delete]").forEach((btn) => {
    let armed = false;
    let armTimer: number | undefined;
    btn.addEventListener("click", async () => {
      if (!armed) {
        armed = true;
        btn.dataset.armed = "1";
        btn.innerHTML = `<svg width="16" height="16" aria-hidden="true"><use href="/icons.svg#alert-circle"></use></svg>Tap again to delete`;
        armTimer = window.setTimeout(() => {
          armed = false;
          delete btn.dataset.armed;
          btn.innerHTML = `<svg width="16" height="16" aria-hidden="true"><use href="/icons.svg#trash-2"></use></svg>Delete`;
        }, 4000);
        return;
      }
      window.clearTimeout(armTimer);
      if (btn.disabled) return;
      setBusy(btn, true, "Deleting…");
      const path = btn.getAttribute("data-delete")!;
      try {
        const r = await api<{ error?: string }>(`/${path}`, "DELETE");
        if (r.status === 200) {
          setFlash("ok", `Deleted “${btn.getAttribute("data-title") || "item"}”.`);
          void refreshNotifBadge();
        } else {
          setFlash("err", r.body.error || "Could not delete");
        }
      } catch {
        setFlash("err", "Network error. Check your connection and try again.");
      }
      renderMain();
    });
  });

  viewEl().querySelectorAll<HTMLInputElement>("[data-date-input]").forEach((input) => {
    input.addEventListener("input", () => {
      const id = input.getAttribute("data-date-input")!;
      const preview = viewEl().querySelector(`[data-date-preview="${id}"]`);
      if (!preview) return;
      if (!input.value) {
        preview.textContent = "Pick a date to preview where it will appear.";
        return;
      }
      const iso = new Date(input.value).toISOString();
      preview.textContent = `${eventTimeframe(iso)} · ${fmtEventDate(iso)}`;
    });
  });
  viewEl().querySelectorAll<HTMLInputElement>("[data-past-toggle]").forEach((toggle) => {
    toggle.addEventListener("change", () => {
      const id = toggle.getAttribute("data-past-toggle")!;
      const input = viewEl().querySelector<HTMLInputElement>(`[data-date-input="${id}"]`);
      if (!input) return;
      const minVal = toggle.checked ? "2020-01-01T00:00" : toLocalInputValue(new Date().toISOString());
      input.min = minVal;
      if (input.value && input.value < minVal) input.value = "";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  });
  viewEl().querySelectorAll<HTMLButtonElement>("[data-savedate]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (btn.disabled) return;
      const id = btn.getAttribute("data-savedate")!;
      const input = viewEl().querySelector<HTMLInputElement>(`[data-date-input="${id}"]`);
      const val = input?.value || "";
      if (!val) {
        setFlash("err", "Pick a date and time first");
        renderMain();
        return;
      }
      const startsAt = new Date(val).toISOString();
      const toggle = viewEl().querySelector<HTMLInputElement>(`[data-past-toggle="${id}"]`);
      if (!toggle?.checked && new Date(startsAt) < new Date()) {
        setFlash("err", "That date is in the past. Turn on 'Past event' if this event already happened.");
        renderMain();
        return;
      }
      setBusy(btn, true, "Saving…");
      try {
        const r = await api<{ error?: string }>(`/events/${id}`, "PATCH", { starts_at: startsAt });
        if (r.status === 200) {
          setFlash("ok", `Date saved. This event will appear under ${eventTimeframe(startsAt)} events once approved.`);
        } else {
          setFlash("err", r.body.error || "Could not save date");
        }
      } catch {
        setFlash("err", "Network error. Check your connection and try again.");
      }
      renderMain();
    });
  });
}

/* ---------------- notifications ---------------- */

interface NotifRow {
  id: string;
  type: string;
  title: string;
  body: string | null;
  subject_type: string | null;
  is_read: boolean;
  created_at: string;
}

async function renderNotifications(token: number) {
  viewEl().innerHTML = `<div class="pagehead"><span class="eyebrow">Inbox</span><h1>Notifications</h1></div>${flashHtml()}<div class="skeleton-list" aria-label="Loading notifications"><span></span><span></span><span></span></div>`;
  const r = await api<{ data: NotifRow[] }>("/notifications");
  if (token !== tabRender) return;
  const rows = r.body.data || [];
  const unread = rows.filter((n) => !n.is_read).length;
  viewEl().innerHTML = `<div class="pagehead"><span class="eyebrow">Inbox</span><h1>Notifications</h1><p class="muted">${unread ? `${unread} unread update${unread === 1 ? "" : "s"}` : "You're up to date."}</p></div>${flashHtml()}
    ${unread ? `<div class="toolrow"><span class="countpill countpill--live">${unread} unread</span><button class="btn btn--ghost btn--sm" id="read-all-btn" type="button"><svg width="16" height="16" aria-hidden="true"><use href="/icons.svg#check"></use></svg>Mark all read</button></div>` : ""}
    ${rows.length ? `<div class="notif-list">${rows.map((n) => {
      const k = notifKind(n);
      return `<button type="button" class="notif${n.is_read ? "" : " is-unread"}" data-notif-id="${esc(n.id)}" data-notif-type="${esc(n.type)}" aria-label="${esc(n.title)}">
        <span class="notif__icon notif__icon--${k.cls}">${k.svg}</span>
        <span class="notif__body">
          <span class="notif__title">${esc(n.title)}</span>
          ${n.body ? `<span class="notif__text">${esc(n.body)}</span>` : ""}
          <span class="notif__meta">${n.is_read ? "" : '<span class="notif__dot" aria-hidden="true"></span>'}${esc(timeAgo(n.created_at))}</span>
        </span>
      </button>`;
    }).join("")}</div>` : `<div class="card notif-empty"><div class="notif-empty__icon">${BELL_SVG.replace('width="22" height="22"', 'width="30" height="30"')}</div><h2>All caught up</h2><p class="muted">New approval requests and decisions will appear here.</p></div>`}`;
  document.getElementById("read-all-btn")?.addEventListener("click", async (ev) => {
    const btn = ev.currentTarget as HTMLButtonElement;
    setBusy(btn, true, "Marking…");
    await api("/notifications/read-all", "POST", {});
    void refreshNotifBadge();
    renderMain();
  });
  viewEl().querySelectorAll("[data-notif-id]").forEach((card) => {
    card.addEventListener("click", async () => {
      const id = card.getAttribute("data-notif-id")!;
      const type = card.getAttribute("data-notif-type") || "";
      const row = rows.find((x) => x.id === id);
      if (row && !row.is_read) {
        await api(`/notifications/${id}/read`, "POST", {});
        void refreshNotifBadge();
      }
      if (type === "approval.requested" && profile?.role === "owner") tab = "approvals";
      else if (type === "approval.decided") tab = "mine";
      renderMain();
    });
  });
}

/* ---------------- owner tabs ---------------- */

interface ApprovalRow {
  id: string;
  subject_type: string;
  subject_id: string;
  subject_title: string | null;
  subject_image_url: string | null;
  subject_image_thumb_url: string | null;
  subject_description: string | null;
  subject_starts_at?: string | null;
  subject_ends_at?: string | null;
  subject_venue?: string | null;
  comment: string | null;
  submitter?: { email?: string; full_name?: string | null } | null;
}

async function renderApprovals(token: number) {
  viewEl().innerHTML = `<div class="pagehead"><span class="eyebrow">Owner</span><h1>Approval queue</h1></div>${flashHtml()}<div class="skeleton-list" aria-label="Loading approvals"><span></span><span></span></div>`;
  const r = await api<{ data: ApprovalRow[] }>("/approvals?decision=pending");
  if (token !== tabRender) return;
  const rows = r.body.data || [];
  viewEl().innerHTML = `<div class="pagehead"><span class="eyebrow">Owner</span><h1>Approval queue</h1><p class="muted">${rows.length ? `${rows.length} submission${rows.length === 1 ? "" : "s"} waiting for your decision.` : "Nothing waiting right now."}</p></div>${flashHtml()}
    ${rows.length ? `<div class="approval-list">${rows.map((a) => {
      const tf = a.subject_type === "event" ? eventTimeframe(a.subject_starts_at) : null;
      return `<article class="card approval" data-appr="${esc(a.id)}">
        <header class="approval__head">
          <span class="kindchip">${esc(a.subject_type)}</span>
          ${tf ? `<span class="chip chip--${tf === "Upcoming" ? "approved" : "draft"}">${esc(tf)}</span>` : ""}
          <span class="muted approval__by">by ${esc(a.submitter?.full_name || a.submitter?.email || "unknown")}</span>
        </header>
        <h3>${esc(a.subject_title || a.subject_id)}</h3>
        ${a.subject_type === "event" ? `<p class="muted rowmeta">${a.subject_starts_at ? `${esc(fmtEventDate(a.subject_starts_at))}${a.subject_ends_at ? ` → ${esc(fmtEventDate(a.subject_ends_at))}` : ""}` : "No date set (will show under Past events)"}${a.subject_venue ? ` · ${esc(a.subject_venue)}` : ""}</p>` : ""}
        ${a.subject_image_url ? `<a class="approval__media" href="${esc(a.subject_image_url)}" target="_blank" rel="noopener noreferrer"><img src="${esc(a.subject_image_thumb_url || a.subject_image_url)}" ${a.subject_image_thumb_url ? `srcset="${esc(a.subject_image_thumb_url)} 480w, ${esc(a.subject_image_url)} 1600w" sizes="(max-width:800px) 100vw, 620px"` : ""} alt="" loading="lazy" decoding="async"></a>` : ""}
        ${a.subject_description ? `<p class="approval__desc">${esc(a.subject_description)}</p>` : ""}
        <div class="field approval__comment"><label for="comment-${esc(a.id)}">Comment <small>optional · included in the decision notification</small></label>
          <input id="comment-${esc(a.id)}" name="comment" placeholder="Note for the submitter" maxlength="500"></div>
        <div class="btnrow approval__actions">
          <button class="btn btn--sm" data-decide="approved" type="button"><svg width="16" height="16" aria-hidden="true"><use href="/icons.svg#check"></use></svg>Approve &amp; publish</button>
          <button class="btn btn--ghost btn--sm" data-decide="rejected" type="button"><svg width="16" height="16" aria-hidden="true"><use href="/icons.svg#x"></use></svg>Reject</button>
        </div>
      </article>`;
    }).join("")}</div>` : `<div class="card emptycard"><span class="emptycard__icon"><svg width="28" height="28" aria-hidden="true"><use href="/icons.svg#clipboard-check"></use></svg></span><h2>Queue is clear</h2><p class="muted">New events, team profiles and candidates will land here for review.</p></div>`}`;
  viewEl().querySelectorAll<HTMLElement>("[data-appr]").forEach((el) => {
    el.querySelectorAll<HTMLButtonElement>("[data-decide]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (btn.disabled) return;
        const id = el.getAttribute("data-appr")!;
        const comment = el.querySelector<HTMLInputElement>('input[name="comment"]')?.value.trim() || "";
        const decision = btn.getAttribute("data-decide") as "approved" | "rejected";
        const buttons = [...el.querySelectorAll<HTMLButtonElement>("[data-decide]")];
        buttons.forEach((b) => (b.disabled = true));
        setBusy(btn, true, decision === "approved" ? "Publishing…" : "Rejecting…");
        let ok = false;
        try {
          const res = await api<{ error?: string }>(`/approvals/${id}/decide`, "POST", { decision, comment });
          if (res.status === 200) {
            ok = true;
            if (decision === "approved") {
              const row = rows.find((x) => x.id === id);
              const tf = row?.subject_type === "event" ? eventTimeframe(row.subject_starts_at) : null;
              setFlash("ok", tf === "Past" ? "Approved and published under Past events." : tf ? `Approved and published under ${tf} events.` : "Approved and published.");
            } else {
              setFlash("ok", "Rejected. The submitter can fix it and resubmit.");
            }
          } else {
            setFlash("err", res.body.error || "Decision failed");
          }
        } catch {
          setFlash("err", "Network error. Check your connection and try again.");
        }
        if (!ok) {
          buttons.forEach((b) => (b.disabled = false));
          setBusy(btn, false);
          return;
        }
        renderMain();
      });
    });
  });
}

interface InviteRow {
  id: string;
  email: string;
  full_name: string | null;
  role: string;
  expires_at: string;
  accepted_at: string | null;
}

async function renderUsers(token: number) {
  viewEl().innerHTML = `<div class="pagehead"><span class="eyebrow">Owner</span><h1>Accounts</h1></div>${flashHtml()}<div class="skeleton-list" aria-label="Loading accounts"><span></span><span></span></div>`;
  const [r, inv] = await Promise.all([
    api<{ data: Profile[] }>("/users"),
    api<{ data: InviteRow[] }>("/users/invites"),
  ]);
  if (token !== tabRender) return;
  const rows = r.body.data || [];
  const invites = inv.body.data || [];
  const pending = invites.filter((i) => !i.accepted_at);
  viewEl().innerHTML = `<div class="pagehead"><span class="eyebrow">Owner</span><h1>Accounts</h1><p class="muted">Invite admins, promote owners and keep access tidy.</p></div>${flashHtml()}
    <form class="card formcard" id="invite-form" novalidate>
      <div class="formcard__head"><h3>Invite a new admin</h3><span class="hintpill">Links expire automatically</span></div>
      <p class="muted formcard__lead">Share the link with the person (WhatsApp is fine). They sign in with Google to join with the chosen role. Admin links last 7 days; owner links last 2 days.</p>
      <div class="field"><label for="inv-email">Email *</label><input id="inv-email" name="email" type="email" inputmode="email" autocapitalize="none" spellcheck="false" required placeholder="name@rbunagpur.in"></div>
      <div class="field"><label for="inv-name">Full name</label><input id="inv-name" name="full_name" placeholder="e.g. Arpit Gupta"></div>
      <div class="field"><label for="inv-role">Role</label>
        <select id="inv-role" name="role"><option value="admin">Admin — can submit content</option><option value="owner">Owner — can approve, publish and manage accounts</option></select></div>
      <div class="formcard__foot"><button class="btn" type="submit"><svg width="18" height="18" aria-hidden="true"><use href="/icons.svg#send"></use></svg>Create invite link</button></div>
      <div id="invite-result"></div>
    </form>
    <section class="subsec">
      <div class="subsec__head"><h2><svg width="18" height="18" aria-hidden="true"><use href="/icons.svg#clock"></use></svg>Pending invites</h2><span class="countpill">${pending.length}</span></div>
      <div class="card listcard">
      ${pending.length ? pending.map((i) => `
        <div class="rowitem" data-invite="${esc(i.id)}">
          <div class="rowitem__top"><b>${esc(i.email)}</b><span class="rolebadge">${esc(i.role)}</span></div>
          <div class="muted rowmeta">${i.full_name ? `${esc(i.full_name)} · ` : ""}Expires ${esc(new Date(i.expires_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }))}</div>
          <div class="btnrow"><button class="btn btn--ghost btn--sm" type="button" data-revoke><svg width="16" height="16" aria-hidden="true"><use href="/icons.svg#x"></use></svg>Revoke</button></div>
        </div>`).join("") : '<p class="muted">No pending invites.</p>'}
      </div>
    </section>
    <section class="subsec">
      <div class="subsec__head"><h2><svg width="18" height="18" aria-hidden="true"><use href="/icons.svg#users-round"></use></svg>Existing accounts</h2><span class="countpill">${rows.length}</span></div>
      <div class="card tablecard"><table>
      <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th><span class="visually-hidden">Actions</span></th></tr></thead>
      <tbody>${rows.map((u) => {
        const self = u.id === profile?.id;
        const banned = Boolean(u.banned);
        const moderatable = !self && u.role !== "owner";
        return `<tr data-user="${esc(u.id)}">
          <td data-label="Name">${esc(u.full_name || "—")}${self ? ' <span class="youbadge">You</span>' : ""}</td>
          <td data-label="Email">${esc(u.email)}</td>
          <td data-label="Role"><select name="role" aria-label="Role for ${esc(u.email)}" ${self ? "disabled" : ""}>
            ${["owner", "admin", "user"].map((role) => `<option value="${role}"${u.role === role ? " selected" : ""}>${role}</option>`).join("")}
          </select></td>
          <td data-label="Status">${banned
            ? `<span class="chip chip--rejected" title="${esc(u.ban_reason || "Banned")}">banned</span>`
            : '<span class="chip chip--approved">active</span>'}</td>
          <td><div class="btnrow">${self ? '<span class="muted">—</span>' : '<button class="btn btn--sm" type="button" data-save>Save</button>'}
            ${moderatable
              ? (banned
                  ? '<button class="btn btn--ghost btn--sm" type="button" data-unban><svg width="14" height="14" aria-hidden="true"><use href="/icons.svg#check"></use></svg>Unban</button>'
                  : '<button class="btn btn--danger btn--sm" type="button" data-ban><svg width="14" height="14" aria-hidden="true"><use href="/icons.svg#x"></use></svg>Ban</button>')
              : ""}</div></td>
        </tr>`;
      }).join("")}</tbody>
      </table></div>
    </section>`;
  viewEl().querySelectorAll<HTMLElement>("[data-user]").forEach((tr) => {
    tr.querySelector<HTMLButtonElement>("[data-save]")?.addEventListener("click", async (ev) => {
      const btn = ev.currentTarget as HTMLButtonElement;
      if (btn.disabled) return;
      const id = tr.getAttribute("data-user")!;
      const role = tr.querySelector<HTMLSelectElement>('select[name="role"]')?.value;
      setBusy(btn, true, "Saving…");
      try {
        const res = await api<{ error?: string }>(`/users/${id}/role`, "PATCH", { role });
        if (res.status === 200) setFlash("ok", "Role updated.");
        else setFlash("err", res.body.error || "Update failed");
      } catch {
        setFlash("err", "Network error. Check your connection and try again.");
      }
      renderMain();
    });
    tr.querySelector<HTMLButtonElement>("[data-ban]")?.addEventListener("click", async (ev) => {
      const btn = ev.currentTarget as HTMLButtonElement;
      if (btn.disabled) return;
      const id = tr.getAttribute("data-user")!;
      const email = tr.querySelector<HTMLTableCellElement>('td[data-label="Email"]')?.textContent?.trim() || "this account";
      const reason = window.prompt(`Reason for banning ${email} (required):`);
      if (reason === null) return;
      const trimmed = reason.trim();
      if (trimmed.length < 3) {
        setFlash("err", "A ban reason of at least 3 characters is required.");
        renderMain();
        return;
      }
      if (!window.confirm(`Ban ${email}? They will lose access to EI Admin immediately.`)) return;
      setBusy(btn, true, "Banning…");
      try {
        const res = await api<{ error?: string }>(`/users/${id}/ban`, "POST", { reason: trimmed });
        if (res.status === 200) setFlash("ok", `${email} was banned.`);
        else setFlash("err", res.body.error || "Ban failed");
      } catch {
        setFlash("err", "Network error. Check your connection and try again.");
      }
      renderMain();
    });
    tr.querySelector<HTMLButtonElement>("[data-unban]")?.addEventListener("click", async (ev) => {
      const btn = ev.currentTarget as HTMLButtonElement;
      if (btn.disabled) return;
      const id = tr.getAttribute("data-user")!;
      const email = tr.querySelector<HTMLTableCellElement>('td[data-label="Email"]')?.textContent?.trim() || "this account";
      setBusy(btn, true, "Unbanning…");
      try {
        const res = await api<{ error?: string }>(`/users/${id}/unban`, "POST", {});
        if (res.status === 200) setFlash("ok", `${email} was unbanned.`);
        else setFlash("err", res.body.error || "Unban failed");
      } catch {
        setFlash("err", "Network error. Check your connection and try again.");
      }
      renderMain();
    });
  });
  viewEl().querySelectorAll<HTMLElement>("[data-invite]").forEach((el) => {
    el.querySelector<HTMLButtonElement>("[data-revoke]")?.addEventListener("click", async (ev) => {
      const btn = ev.currentTarget as HTMLButtonElement;
      if (btn.disabled) return;
      const id = el.getAttribute("data-invite")!;
      setBusy(btn, true, "Revoking…");
      try {
        const res = await api<{ error?: string }>(`/users/invites/${id}`, "DELETE");
        if (res.status === 200) setFlash("ok", "Invite revoked.");
        else setFlash("err", res.body.error || "Revoke failed");
      } catch {
        setFlash("err", "Network error. Check your connection and try again.");
      }
      renderMain();
    });
  });
  const invForm = document.getElementById("invite-form") as HTMLFormElement | null;
  invForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = invForm.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (btn?.disabled) return;
    invForm.querySelector(".form-alert")?.remove();
    const fd = new FormData(invForm);
    const email = String(fd.get("email") || "").trim();
    if (!email) {
      const p = document.createElement("p");
      p.className = "msg msg--error form-alert";
      p.setAttribute("role", "alert");
      p.textContent = "Enter the email address you want to invite.";
      invForm.querySelector(".formcard__foot")?.before(p);
      return;
    }
    if (!isAllowedEmail(email)) {
      const p = document.createElement("p");
      p.className = "msg msg--error form-alert";
      p.setAttribute("role", "alert");
      p.textContent = `Use an @${ALLOWED_DOMAIN} email address.`;
      invForm.querySelector(".formcard__foot")?.before(p);
      return;
    }
    setBusy(btn, true, "Creating link…");
    try {
      const res = await api<{ data?: InviteRow; acceptUrl?: string; error?: string }>("/users/invite", "POST", {
        email,
        full_name: String(fd.get("full_name") || "") || null,
        role: String(fd.get("role") || "admin"),
      });
      const out = document.getElementById("invite-result");
      if (res.status === 201 && res.body.acceptUrl && out) {
        const link = res.body.acceptUrl;
        out.innerHTML = `<div class="invitebox">
          <label for="invite-link">Invite link — copy and share it</label>
          <div class="invitebox__row"><input id="invite-link" readonly value="${esc(link)}"><button class="btn btn--sm" id="invite-copy" type="button"><svg width="16" height="16" aria-hidden="true"><use href="/icons.svg#copy"></use></svg>Copy</button><button class="btn btn--ghost btn--sm" id="invite-share" type="button"><svg width="16" height="16" aria-hidden="true"><use href="/icons.svg#share-2"></use></svg>Share</button></div>
          <p class="muted">This link is shown once. It expires on ${esc(res.body.data ? new Date(res.body.data.expires_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "")}.</p>
          <p class="muted" id="invite-copy-note" role="status"></p>
        </div>`;
        out.querySelector("input")?.addEventListener("click", (ev) => (ev.target as HTMLInputElement).select());
        const note = out.querySelector("#invite-copy-note");
        const copyBtn = out.querySelector<HTMLButtonElement>("#invite-copy");
        copyBtn?.addEventListener("click", async () => {
          const ok = await copyText(link);
          if (copyBtn) {
            copyBtn.innerHTML = `<svg width="16" height="16" aria-hidden="true"><use href="/icons.svg#${ok ? "check" : "alert-circle"}"></use></svg>${ok ? "Copied" : "Select & copy"}`;
          }
          if (note) note.textContent = ok ? "Link copied to clipboard." : "Clipboard unavailable — tap the link field and copy it manually.";
          const field = out.querySelector<HTMLInputElement>("#invite-link");
          if (!ok) field?.select();
        });
        out.querySelector<HTMLButtonElement>("#invite-share")?.addEventListener("click", async () => {
          const shareData = {
            title: "EI Admin invite",
            text: `You're invited to help run Engineering India RBU's admin app. Open this link and sign in with Google:`,
            url: link,
          };
          try {
            if (navigator.share) {
              await navigator.share(shareData);
              if (note) note.textContent = "Shared.";
            } else {
              const ok = await copyText(link);
              if (note) note.textContent = ok ? "Sharing is not available here, so the link was copied instead." : "Sharing is not available on this device.";
            }
          } catch (err) {
            if (!(err instanceof Error) || !/abort|cancel/i.test(err.message)) {
              if (note) note.textContent = "Could not open sharing. Copy the link instead.";
            }
          }
        });
        invForm.reset();
      } else if (out) {
        out.innerHTML = `<p class="msg msg--error" role="alert">${esc(res.body.error || "Could not create invite")}</p>`;
      }
    } catch {
      if (btn) setBusy(btn, false);
      const out = document.getElementById("invite-result");
      if (out) out.innerHTML = `<p class="msg msg--error" role="alert">Network error. Check your connection and try again.</p>`;
      return;
    }
    setBusy(btn, false);
  });
}

interface AuditRow { id: string; created_at: string; actor_email: string | null; action: string; subject_type: string | null }

async function renderAudit(token: number) {
  viewEl().innerHTML = `<div class="pagehead"><span class="eyebrow">Owner</span><h1>Audit log</h1></div>${flashHtml()}<div class="skeleton-list" aria-label="Loading audit log"><span></span><span></span><span></span></div>`;
  const r = await api<{ data: AuditRow[] }>("/audit-logs?limit=100");
  if (token !== tabRender) return;
  const rows = r.body.data || [];
  viewEl().innerHTML = `<div class="pagehead"><span class="eyebrow">Owner</span><h1>Audit log</h1><p class="muted">The latest 100 actions across submissions, approvals and accounts.</p></div>${flashHtml()}
    <div class="card tablecard"><table>
      <thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Subject</th></tr></thead>
      <tbody>${rows.map((a) => `<tr>
        <td data-label="Time">${esc(new Date(a.created_at).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }))}</td>
        <td data-label="Actor">${esc(a.actor_email || "—")}</td>
        <td data-label="Action"><span class="actionpill">${esc(a.action)}</span></td>
        <td data-label="Subject">${esc(a.subject_type || "—")}</td>
      </tr>`).join("") || '<tr><td colspan="4">No activity yet.</td></tr>'}</tbody>
    </table></div>`;
}

/* ---------------- app updates ---------------- */

function normalizedVersion(raw: string): number[] {
  const parts = String(raw || "")
    .trim()
    .replace(/^v/i, "")
    .split(/[._+-]/)
    .slice(0, 3)
    .map((part) => parseInt(part, 10) || 0);
  while (parts.length < 3) parts.push(0);
  return parts;
}

function compareAppVersions(a: string, b: string): number {
  const pa = normalizedVersion(a);
  const pb = normalizedVersion(b);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i]! > pb[i]! ? 1 : -1;
  }
  return 0;
}

async function resolveCurrentVersion(): Promise<string> {
  if (currentVersionResolved) return currentAppVersion;
  if (isNativeApp()) {
    try {
      const { App } = await import("@capacitor/app");
      const info = await App.getInfo();
      if (info?.version) currentAppVersion = info.version;
    } catch {
      /* keep the build-time version */
    }
  }
  currentVersionResolved = true;
  return currentAppVersion;
}

function readUpdateCache(): { at: number; update: AppUpdate | null } | null {
  try {
    const raw = localStorage.getItem(UPDATE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at?: unknown; update?: unknown };
    if (typeof parsed.at !== "number") return null;
    if (parsed.update === null) return { at: parsed.at, update: null };
    if (!parsed.update || typeof parsed.update !== "object") return null;
    const u = parsed.update as Partial<AppUpdate>;
    if (
      typeof u.version !== "string" ||
      typeof u.tag !== "string" ||
      typeof u.apkUrl !== "string" ||
      typeof u.pageUrl !== "string"
    ) {
      return null;
    }
    return {
      at: parsed.at,
      update: {
        version: u.version,
        tag: u.tag,
        notes: typeof u.notes === "string" ? u.notes : "",
        pageUrl: u.pageUrl,
        apkUrl: u.apkUrl,
        apkSize: typeof u.apkSize === "number" ? u.apkSize : 0,
        publishedAt: typeof u.publishedAt === "string" ? u.publishedAt : "",
      },
    };
  } catch {
    return null;
  }
}

function writeUpdateCache(update: AppUpdate | null) {
  try {
    localStorage.setItem(UPDATE_CACHE_KEY, JSON.stringify({ at: Date.now(), update }));
  } catch {
    /* storage may be unavailable */
  }
}

async function fetchLatestAppRelease(): Promise<AppUpdate | null> {
  let status: number;
  let text: string;
  if (isNativeApp()) {
    const r = await CapacitorHttp.request({
      url: APP_RELEASES_API,
      method: "GET",
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "EI-Admin-Android",
      },
      responseType: "text",
    });
    status = r.status;
    text = typeof r.data === "string" ? r.data : JSON.stringify(r.data ?? "");
  } else {
    const r = await fetch(APP_RELEASES_API, {
      headers: { Accept: "application/vnd.github+json" },
      cache: "no-store",
    });
    status = r.status;
    text = await r.text();
  }
  if (status !== 200) throw new Error(`GitHub releases returned ${status}`);
  const list = JSON.parse(text) as unknown;
  if (!Array.isArray(list)) throw new Error("Unexpected releases response");
  const release = (list as GitHubRelease[]).find((item) => {
    if (!item || item.draft || item.prerelease) return false;
    if (typeof item.tag_name !== "string" || !item.tag_name.startsWith(APP_RELEASE_PREFIX)) return false;
    return (item.assets || []).some((asset) => /\.apk$/i.test(asset?.name || ""));
  });
  if (!release || typeof release.tag_name !== "string") return null;
  const version = release.tag_name.slice(APP_RELEASE_PREFIX.length);
  if (!version) return null;
  const asset = (release.assets || []).find((item) => /\.apk$/i.test(item?.name || ""));
  if (!asset || typeof asset.browser_download_url !== "string") return null;
  return {
    version,
    tag: release.tag_name,
    notes: typeof release.body === "string" ? release.body : "",
    pageUrl:
      typeof release.html_url === "string"
        ? release.html_url
        : `https://github.com/${APP_RELEASE_REPO}/releases`,
    apkUrl: asset.browser_download_url,
    apkSize: typeof asset.size === "number" ? asset.size : 0,
    publishedAt: typeof release.published_at === "string" ? release.published_at : "",
  };
}

async function getLatestAppRelease(force: boolean): Promise<AppUpdate | null> {
  if (!force) {
    const cached = readUpdateCache();
    if (cached && Date.now() - cached.at < UPDATE_CACHE_MS) return cached.update;
  }
  const latest = await fetchLatestAppRelease();
  writeUpdateCache(latest);
  return latest;
}

async function checkForAppUpdate(
  force = false,
  silent = true,
): Promise<{ ok: boolean; message: string }> {
  if (updateCheckPromise) return updateCheckPromise;
  updateCheckPromise = (async () => {
    try {
      const [version, latest] = await Promise.all([
        resolveCurrentVersion(),
        getLatestAppRelease(force),
      ]);
      currentAppVersion = version || currentAppVersion;
      updateCheckedOnce = true;
      if (latest && compareAppVersions(latest.version, currentAppVersion) > 0) {
        const isNew = latestUpdate?.tag !== latest.tag;
        latestUpdate = latest;
        if (updateStatus !== "downloading" && updateStatus !== "installer") {
          updateStatus = "available";
          updateError = "";
          updatePercent = 0;
        }
        if (isNew) void notifyUpdateAvailable(latest);
        updateLastMessage = `Update ${latest.version} is available.`;
        renderUpdatePill();
        refreshAccountUpdateCard();
        return { ok: true, message: updateLastMessage };
      }
      latestUpdate = null;
      pendingInstallPermission = false;
      if (updateStatus !== "downloading" && updateStatus !== "installer") {
        updateStatus = "idle";
        updatePercent = 0;
      }
      updateError = "";
      updateLastMessage = `You're on the latest version (${currentAppVersion || "dev"}).`;
      renderUpdatePill();
      refreshAccountUpdateCard();
      return { ok: true, message: updateLastMessage };
    } catch {
      const message = "Couldn't check for updates. Check your connection and try again.";
      if (!silent) {
        updateLastMessage = message;
        renderUpdatePill();
        refreshAccountUpdateCard();
      }
      return { ok: false, message };
    } finally {
      updateCheckPromise = null;
    }
  })();
  return updateCheckPromise;
}

async function notifyUpdateAvailable(update: AppUpdate) {
  if (!isNativeApp()) return;
  try {
    if (localStorage.getItem(UPDATE_NOTIFIED_KEY) === update.tag) return;
  } catch {
    /* storage may be unavailable */
  }
  try {
    if (!(await ensureLocalNotifications())) return;
    const { LocalNotifications } = await import("@capacitor/local-notifications");
    let hash = 7;
    for (const ch of update.version) hash = ((hash * 31) + ch.charCodeAt(0)) >>> 0;
    const id = 2000000000 + (hash % 100000000);
    await LocalNotifications.schedule({
      notifications: [
        {
          id,
          title: "Update available",
          body: `EI Admin ${update.version} is ready to install. Tap to update.`,
          channelId: "approvals",
          autoCancel: true,
          smallIcon: "ic_stat_ei",
          iconColor: "#92432e",
          sound: "default",
          extra: { updateTag: update.tag },
        },
      ],
    });
    try {
      localStorage.setItem(UPDATE_NOTIFIED_KEY, update.tag);
    } catch {
      /* storage may be unavailable */
    }
  } catch {
    /* update notifications are best-effort */
  }
}

function updateSizeLabel(bytes: number): string {
  if (!bytes || bytes <= 0) return "";
  const mb = bytes / (1024 * 1024);
  return mb >= 10 ? `${Math.round(mb)} MB` : `${mb.toFixed(1)} MB`;
}

function downloadIconSvg(): string {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/></svg>`;
}

function closeIconSvg(): string {
  return `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>`;
}

function updatePillVisible(): boolean {
  if (!isNativeApp() || !session || !profile || !latestUpdate) return false;
  if (tab === "account") return false;
  if (updateDismissedTag === latestUpdate.tag) return false;
  return true;
}

function renderUpdatePill() {
  if (!updatePillEl) updatePillEl = document.getElementById("update-pill");
  const el = updatePillEl;
  if (!el) return;
  const update = latestUpdate;
  const show = updatePillVisible() && update !== null;
  el.hidden = !show;
  document.documentElement.classList.toggle("has-update-pill", show);
  if (!show || !update) {
    el.innerHTML = "";
    return;
  }
  let title = `Update ${update.version} available`;
  let sub = "Download and install the latest version.";
  let actionLabel = "Install";
  let disabled = false;
  if (updateStatus === "downloading") {
    title = `Downloading ${updatePercent}%`;
    sub = `EI Admin ${update.version}`;
    actionLabel = `${updatePercent}%`;
    disabled = true;
  } else if (updateStatus === "permission") {
    title = "Allow app installs";
    sub = 'Turn on "Install unknown apps", then come back.';
    actionLabel = "Settings";
  } else if (updateStatus === "installer") {
    title = "Finish installing";
    sub = "Confirm in the installer, then reopen EI Admin.";
    actionLabel = "Installer";
    disabled = true;
  } else if (updateStatus === "error") {
    title = "Update needs another try";
    sub = updateError || "Check your connection and try again.";
    actionLabel = "Retry";
  }
  el.innerHTML = `
    <span class="updatepill__badge" aria-hidden="true">${downloadIconSvg()}</span>
    <span class="updatepill__text"><b>${esc(title)}</b><small>${esc(sub)}</small></span>
    <button class="updatepill__btn" type="button" data-update-action="install" ${disabled ? "disabled" : ""}>${esc(actionLabel)}</button>
    <button class="updatepill__close" type="button" aria-label="Dismiss update" data-update-action="dismiss">${closeIconSvg()}</button>
    ${updateStatus === "downloading" ? `<span class="updatepill__bar" aria-hidden="true"><i style="width:${updatePercent}%"></i></span>` : ""}`;
  el.querySelector<HTMLButtonElement>('[data-update-action="install"]')?.addEventListener("click", () => {
    void startUpdateInstall();
  });
  el.querySelector<HTMLButtonElement>('[data-update-action="dismiss"]')?.addEventListener("click", () => {
    if (latestUpdate) {
      updateDismissedTag = latestUpdate.tag;
      try {
        sessionStorage.setItem(UPDATE_DISMISSED_KEY, latestUpdate.tag);
      } catch {
        /* storage may be unavailable */
      }
    }
    renderUpdatePill();
  });
}

function updateActionMarkup(update: AppUpdate): string {
  const size = updateSizeLabel(update.apkSize);
  const date = update.publishedAt ? new Date(update.publishedAt) : null;
  const dateLabel = date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString() : "";
  const meta = [size, dateLabel].filter(Boolean).join(" · ");
  let statusLine = "";
  let actionLabel = isNativeApp() ? "Download and install" : "Download APK";
  let disabled = false;
  if (updateStatus === "downloading") {
    statusLine = `Downloading ${updatePercent}%...`;
    actionLabel = `Downloading ${updatePercent}%`;
    disabled = true;
  } else if (updateStatus === "permission") {
    statusLine =
      'Turn on "Install unknown apps" for EI Admin, then come back. The download continues when you return.';
    actionLabel = isNativeApp() ? "Open install settings" : "Download APK";
  } else if (updateStatus === "installer") {
    statusLine = "Installer opened. Confirm the update there, then reopen EI Admin.";
    actionLabel = "Installer opened";
    disabled = true;
  } else if (updateStatus === "error") {
    statusLine = updateError || "Couldn't install the update. Try again.";
    actionLabel = "Retry";
  }
  const notes = update.notes.trim();
  const clippedNotes = notes.length > 420 ? `${notes.slice(0, 420)}...` : notes;
  return `<div class="updatecard">
    <div class="updatecard__row">
      <span class="updatecard__ver">EI Admin ${esc(update.version)} is available</span>
      ${meta ? `<span class="updatecard__meta muted">${esc(meta)}</span>` : ""}
    </div>
    ${clippedNotes ? `<p class="updatecard__notes">${esc(clippedNotes)}</p>` : ""}
    ${
      updateStatus === "downloading"
        ? `<div class="updatecard__progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${updatePercent}"><i style="width:${updatePercent}%"></i></div>`
        : ""
    }
    ${
      statusLine
        ? `<p class="updatecard__note${updateStatus === "error" ? " updatecard__note--err" : ""}" role="status">${esc(statusLine)}</p>`
        : ""
    }
    <div class="updatecard__actions">
      <button class="btn btn--sm" id="update-install-btn" type="button" ${disabled ? "disabled" : ""}>${esc(actionLabel)}</button>
      <a class="btn btn--ghost btn--sm" href="${esc(update.pageUrl)}" target="_blank" rel="noopener">Release notes</a>
    </div>
  </div>`;
}

function refreshAccountUpdateCard() {
  const versionLine = document.getElementById("app-version-line");
  if (versionLine) {
    versionLine.innerHTML = `EI Admin <b>${esc(currentAppVersion || "dev")}</b> · ${isNativeApp() ? "Android app" : "Web admin"}`;
  }
  const body = document.getElementById("app-update-body");
  if (!body) return;
  if (latestUpdate) {
    body.innerHTML = updateActionMarkup(latestUpdate);
    body.querySelector<HTMLButtonElement>("#update-install-btn")?.addEventListener("click", () => {
      void startUpdateInstall();
    });
    return;
  }
  const message = updateLastMessage
    ? updateLastMessage
    : updateCheckedOnce
      ? `You're on the latest version (${currentAppVersion || "dev"}).`
      : "Update checks run automatically when you open EI Admin.";
  body.innerHTML = `<p class="updatecard__note" role="status">${esc(message)}</p>`;
}

async function startUpdateInstall() {
  const update = latestUpdate;
  if (!update) return;
  if (!isNativeApp()) {
    window.open(update.apkUrl, "_blank", "noopener");
    return;
  }
  if (updateStatus === "downloading") return;
  updateStatus = "downloading";
  updatePercent = 0;
  updateError = "";
  const checkNote = document.getElementById("app-update-note");
  if (checkNote) checkNote.hidden = true;
  renderUpdatePill();
  refreshAccountUpdateCard();
  try {
    const result = await AppUpdater.downloadAndInstall({
      url: update.apkUrl,
      version: update.version,
    });
    if (result?.status === "permission_required") {
      pendingInstallPermission = true;
      updateStatus = "permission";
    } else {
      updateStatus = "installer";
    }
  } catch (err) {
    const raw =
      err instanceof Error
        ? err.message
        : typeof err === "string"
          ? err
          : String((err as { message?: unknown })?.message || "");
    updateError = /network|timeout|failed|download|http|incomplete/i.test(raw)
      ? "Download failed. Check your connection and try again."
      : "Couldn't install the update. Try again.";
    updateStatus = "error";
    console.error("App update failed:", err);
  }
  renderUpdatePill();
  refreshAccountUpdateCard();
}

async function canInstallUpdates(): Promise<boolean> {
  if (!isNativeApp()) return false;
  try {
    const result = await AppUpdater.canInstall();
    return Boolean(result?.granted);
  } catch {
    return false;
  }
}

async function handleUpdaterResume() {
  if (!session || document.hidden) return;
  if (pendingInstallPermission && isNativeApp()) {
    if (await canInstallUpdates()) {
      pendingInstallPermission = false;
      void startUpdateInstall();
      return;
    }
  }
  if (updateStatus === "installer") {
    // The user may have backed out of the system installer without updating.
    updateStatus = "available";
    updatePercent = 0;
    renderUpdatePill();
    refreshAccountUpdateCard();
  }
  void checkForAppUpdate(false, true);
}

async function setupAppUpdater() {
  try {
    updateDismissedTag = sessionStorage.getItem(UPDATE_DISMISSED_KEY);
  } catch {
    /* storage may be unavailable */
  }
  if (updateListenersBound) return;
  updateListenersBound = true;
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) void handleUpdaterResume();
  });
  if (!isNativeApp()) return;
  try {
    await AppUpdater.addListener("downloadProgress", (event) => {
      if (updateStatus !== "downloading") return;
      const raw = Number(event?.percent);
      if (!Number.isFinite(raw)) return;
      updatePercent = Math.max(0, Math.min(100, Math.round(raw)));
      renderUpdatePill();
      refreshAccountUpdateCard();
    });
  } catch {
    /* progress events are optional */
  }
  try {
    const { App } = await import("@capacitor/app");
    await App.addListener("appStateChange", (state) => {
      if (state?.isActive) void handleUpdaterResume();
    });
  } catch {
    /* native lifecycle unavailable */
  }
  void resolveCurrentVersion().then(() => {
    if (tab === "account") refreshAccountUpdateCard();
  });
}

/* ---------------- shell ---------------- */

let lastRenderedTab: Tab | null = null;

async function renderMain() {
  document.documentElement.classList.remove("is-auth");
  renderTop();
  renderUpdatePill();
  if (!session) {
    lastRenderedTab = null;
    renderLogin();
    return;
  }
  if (!profile) {
    let r: { status: number; body: { data?: Profile; error?: string } };
    try {
      r = await api<{ data?: Profile; error?: string }>("/me");
    } catch {
      setFlash("err", `Signed in, but cannot reach the backend API at ${API_URL}. Is it running?`);
      renderLogin();
      return;
    }
    if (r.status === 401 || r.status === 403) {
      setFlash("err", r.body.error || DISALLOWED_MESSAGE);
      session = null;
      profile = null;
      lastRenderedTab = null;
      void supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
      if (!inviteFlow) renderLogin();
      return;
    }
    if (r.status !== 200 || !r.body.data) {
      setFlash("err", r.body.error || "Could not load your profile. Ask the owner to check your account.");
      viewEl().innerHTML = `<h1>Admin panel</h1>${flashHtml()}`;
      return;
    }
    profile = r.body.data;
    renderTop();
  }
  const isOwner = profile.role === "owner";
  const tabs: Array<{ id: Tab; label: string; icon: string }> = [
    { id: "submit", label: "Submit new", icon: "square-pen" },
    { id: "mine", label: "My submissions", icon: "files" },
    { id: "notifications", label: "Notifications", icon: "bell" },
    { id: "account", label: "Account", icon: "circle-user-round" },
    ...(isOwner ? [
      { id: "approvals" as const, label: "Approvals", icon: "clipboard-check" },
      { id: "users" as const, label: "Accounts", icon: "users-round" },
      { id: "audit" as const, label: "Audit log", icon: "history" },
    ] : []),
  ];
  if (!tabs.some((t) => t.id === tab)) tab = "submit";
  const switching = lastRenderedTab !== null && lastRenderedTab !== tab;
  lastRenderedTab = tab;
  const token = ++tabRender;

  const shell = `<nav class="tabs" aria-label="Admin sections">
    ${tabs.map((t) => `<button class="tab" data-tab="${t.id}" ${tab === t.id ? 'aria-current="page"' : ""} type="button">
      <svg aria-hidden="true" width="20" height="20"><use href="/icons.svg#${t.icon}"></use></svg>
      <span>${t.label}</span>${t.id === "notifications" ? '<span class="tab__dot" id="tab-notif-dot" hidden></span>' : ""}</button>`).join("")}
    </nav><div id="tab-body" class="tabbody"></div>`;

  app.innerHTML = shell;
  const nav = app.querySelector<HTMLElement>(".tabs")!;
  const selected = nav.querySelector<HTMLButtonElement>("[aria-current]");
  if (selected && nav.scrollWidth > nav.clientWidth + 4) {
    nav.scrollLeft = Math.max(0, selected.offsetLeft - 16);
  }
  app.querySelectorAll<HTMLButtonElement>("[data-tab]").forEach((el) => {
    el.addEventListener("click", () => {
      const next = el.getAttribute("data-tab") as Tab;
      if (tab === next) {
        if (window.scrollY > 120) window.scrollTo({ top: 0, behavior: prefersReduced() ? "auto" : "smooth" });
        return;
      }
      tab = next;
      flash = null;
      void renderMain();
    });
  });

  try {
    await renderTab(token);
  } catch {
    if (token !== tabRender) return;
    viewEl().innerHTML = `<div class="card emptycard"><span class="emptycard__icon"><svg width="26" height="26" aria-hidden="true"><use href="/icons.svg#alert-circle"></use></svg></span><h2>Couldn’t load this page</h2><p class="muted">Check your connection and try again.</p>
      <div class="btnrow" style="justify-content:center"><button class="btn" id="retry" type="button"><svg width="16" height="16" aria-hidden="true"><use href="/icons.svg#refresh-cw"></use></svg>Try again</button></div></div>`;
    document.getElementById("retry")?.addEventListener("click", () => void renderMain());
    return;
  }
  if (token !== tabRender) return;
  // Refresh the notification tab dot after the view has rendered.
  void refreshNotifBadge();
  renderUpdatePill();
  if (switching) window.scrollTo({ top: 0, behavior: prefersReduced() ? "auto" : "smooth" });
}

function roleBlurb(role: string): string {
  if (role === "owner") return "Full access to approvals, publishing, accounts, invites and the audit log.";
  if (role === "admin") return "Can submit events, team profiles and candidates for owner approval.";
  return "Signed in, but an owner still needs to grant admin access.";
}

function renderAccount() {
  const p = profile!;
  viewEl().innerHTML = `<div class="pagehead"><span class="eyebrow">Profile</span><h1>Account</h1><p class="muted">Your details, Google sign-in and session.</p></div>${flashHtml()}
    <div class="card profilecard">
      <span class="profilecard__avatar" aria-hidden="true">${avatarContent(p)}</span>
      <div class="profilecard__id">
        <b>${esc(p.full_name || "No name yet")}</b>
        <span class="muted">${esc(p.email)}</span>
      </div>
      <span class="rolebadge rolebadge--${esc(p.role)}">${esc(p.role)}</span>
      <p class="muted profilecard__blurb">${esc(roleBlurb(p.role))}</p>
    </div>
    <div class="card formcard">
      <div class="formcard__head"><h3>Display name</h3></div>
      <p class="muted formcard__lead">Shown on submissions and team approvals.</p>
      <form id="name-form" novalidate>
        <div class="field"><label for="acc-name">Full name *</label>
          <input id="acc-name" name="full_name" autocomplete="name" autocapitalize="words" maxlength="120" required value="${esc(p.full_name || "")}" placeholder="Your name"></div>
        <div class="formcard__foot"><button class="btn" type="submit">Save name</button></div>
      </form>
    </div>
    <div class="card formcard">
      <div class="formcard__head"><h3>Google account</h3></div>
      <p class="muted formcard__lead">Signed in as <b>${esc(p.email)}</b>.</p>
    </div>
    <div class="card formcard" id="app-update-card">
      <div class="formcard__head"><h3>App version</h3></div>
      <p class="muted formcard__lead" id="app-version-line">EI Admin <b>${esc(currentAppVersion || "dev")}</b> · ${isNativeApp() ? "Android app" : "Web admin"}</p>
      <div id="app-update-body"></div>
      <div class="formcard__foot">
        <button class="btn btn--ghost btn--sm" id="check-update-btn" type="button">Check for updates</button>
      </div>
      <p class="muted updatecard__note" id="app-update-note" role="status" hidden></p>
    </div>
    <div class="card logoutcard">
      <div><b>Sign out of this device</b><p class="muted">You'll need to sign in with Google again.</p></div>
      <button class="btn btn--ghost" id="account-logout" type="button"><svg width="18" height="18" aria-hidden="true"><use href="/icons.svg#log-out"></use></svg>Log out</button>
    </div>`;
  bindAvatarFallback(viewEl());
  refreshAccountUpdateCard();

  document.getElementById("check-update-btn")?.addEventListener("click", async (ev) => {
    const btn = ev.currentTarget as HTMLButtonElement;
    if (btn.disabled) return;
    setBusy(btn, true, "Checking.");
    const result = await checkForAppUpdate(true, false);
    setBusy(btn, false);
    const note = document.getElementById("app-update-note");
    if (note) {
      note.textContent = result.ok ? "" : result.message;
      note.hidden = result.ok;
    }
    refreshAccountUpdateCard();
  });

  const nameForm = document.getElementById("name-form") as HTMLFormElement | null;
  nameForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = nameForm.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (btn?.disabled) return;
    const input = document.getElementById("acc-name") as HTMLInputElement | null;
    const fullName = input?.value.trim() || "";
    if (!fullName) {
      setFlash("err", "Enter your name first.");
      renderMain();
      return;
    }
    setBusy(btn, true, "Saving…");
    try {
      const res = await api<{ data?: Profile; error?: string }>("/me", "PATCH", { full_name: fullName });
      if (res.status === 200 && res.body.data) {
        profile = { ...profile!, ...res.body.data };
        setFlash("ok", "Display name updated.");
      } else {
        setFlash("err", res.body.error || "Could not update name");
      }
    } catch {
      setFlash("err", "Network error. Check your connection and try again.");
    }
    renderMain();
  });

  document.getElementById("account-logout")?.addEventListener("click", async (ev) => {
    const btn = ev.currentTarget as HTMLButtonElement;
    setBusy(btn, true, "Signing out…");
    flash = null;
    await supabase.auth.signOut({ scope: "local" });
    profile = null;
    lastRenderedTab = null;
    tab = "submit";
  });
}

async function renderTab(token: number) {
  if (tab === "submit") renderSubmit();
  else if (tab === "mine") await renderMine(token);
  else if (tab === "notifications") await renderNotifications(token);
  else if (tab === "account") renderAccount();
  else if (tab === "approvals") await renderApprovals(token);
  else if (tab === "users") await renderUsers(token);
  else if (tab === "audit") await renderAudit(token);
}

/* ---------------- invite acceptance ---------------- */

async function acceptInviteWithToken(token: string): Promise<boolean> {
  const res = await api<{ error?: string }>("/auth/accept-invite", "POST", { token });
  if (res.status === 200) {
    setFlash("ok", "Invite accepted. Welcome aboard!");
    profile = null;
    lastRenderedTab = null;
    pendingInviteToken = null;
    inviteFlow = false;
    try {
      localStorage.removeItem(PENDING_INVITE_KEY);
    } catch {
      /* storage may be unavailable */
    }
    history.replaceState(null, "", location.pathname);
    await renderMain();
    return true;
  }
  setFlash("err", res.body.error || "Could not accept this invite");
  return false;
}

function dismissInvite() {
  pendingInviteToken = null;
  inviteFlow = false;
  flash = null;
  try {
    localStorage.removeItem(PENDING_INVITE_KEY);
  } catch {
    /* storage may be unavailable */
  }
  history.replaceState(null, "", location.pathname);
  void renderMain();
}

async function renderAcceptInvite(token: string) {
  document.documentElement.classList.add("is-auth");
  pendingInviteToken = token;
  inviteFlow = true;
  try {
    localStorage.setItem(PENDING_INVITE_KEY, token);
  } catch {
    /* storage may be unavailable */
  }
  renderTop();
  document.documentElement.classList.remove("is-ready");
  if (session) {
    viewEl().innerHTML = `
      <div class="login login--single">
        <div class="login__intro">
          <img class="login__mark" src="/mark-round.svg" width="60" height="60" alt="" />
          <span class="eyebrow">Engineering India · RBU Nagpur</span>
          <h1>Accept your invite</h1>${flashHtml()}
          <p class="muted">Signed in as <b>${esc(session.user.email || "")}</b>.</p>
        </div>
        <div class="login__form">
          <form id="accept-signed-form" novalidate>
            <button class="btn btn--lg" id="accept-btn" type="submit">Accept invite</button>
          </form>
          <button class="btn btn--ghost" id="accept-switch" type="button">Use a different account</button>
          <button class="btn btn--ghost" id="accept-later" type="button">Not now</button>
        </div>
      </div>`;
    document.getElementById("accept-later")?.addEventListener("click", dismissInvite);
    document.getElementById("accept-signed-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("accept-btn") as HTMLButtonElement | null;
      if (btn?.disabled) return;
      setBusy(btn, true, "Accepting…");
      const ok = await acceptInviteWithToken(token);
      if (!ok) await renderAcceptInvite(token);
    });
    document.getElementById("accept-switch")?.addEventListener("click", async (ev) => {
      const btn = ev.currentTarget as HTMLButtonElement;
      setBusy(btn, true, "Signing out…");
      flash = null;
      session = null;
      profile = null;
      try {
        await supabase.auth.signOut({ scope: "local" });
      } catch {
        /* ignore */
      }
      await renderAcceptInvite(token);
    });
    return;
  }
  viewEl().innerHTML = `
    <div class="login login--single">
      <div class="login__intro">
        <img class="login__mark" src="/mark-round.svg" width="60" height="60" alt="" />
        <span class="eyebrow">Engineering India · RBU Nagpur</span>
        <h1>Accept your invite</h1>${flashHtml()}
        <p class="muted">Sign in with Google to accept the invite.</p>
      </div>
      <div class="login__form">
        <button class="btn btn--lg btn--google" id="accept-google" type="button">
          ${googleIcon()}<span>Continue with Google</span>
        </button>
        <button class="btn btn--ghost" id="accept-later" type="button">Not now</button>
      </div>
    </div>`;
  document.getElementById("accept-later")?.addEventListener("click", dismissInvite);
  const btn = document.getElementById("accept-google") as HTMLButtonElement | null;
  btn?.addEventListener("click", async () => {
    if (btn.disabled) return;
    setBusy(btn, true, "Opening Google…");
    const started = await startGoogleSignIn();
    if (!started) {
      await renderAcceptInvite(token);
      return;
    }
    setBusy(btn, false);
  });
}

/* ---------------- boot ---------------- */

function finishBoot() {
  if (bootFinished) return;
  bootFinished = true;

  const reveal = () => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        document.documentElement.classList.remove("is-booting");
        document.documentElement.classList.add("is-ready");
        (window as unknown as { __EI_READY__: boolean }).__EI_READY__ = true;
        // Native shell starts with light system-bar icons on the dark boot
        // stage; flip to the paper palette as the app fades in.
        try {
          (window as unknown as { EIBoot?: { setPaperUi?: () => void } }).EIBoot?.setPaperUi?.();
        } catch {
          /* browser PWA: no native bridge */
        }
        // Let the last frame (paper confetti) stay painted through the fade,
        // then stop the canvas loop so nothing burns battery behind the app.
        if (paperDash) window.setTimeout(() => paperDash.stop(), 1000);
      });
    });
  };

  // Boat reaches the island and pops the paper confetti before the handoff.
  const land = () => {
    window.clearInterval(bootProgressTimer);
    bootProgressTimer = 0;
    if (!paperDash) {
      setBootProgress(100);
      window.setTimeout(reveal, 240);
      return;
    }
    let landed = false;
    const onDone = () => {
      if (landed) return;
      landed = true;
      window.removeEventListener("paperdash:done", onDone);
      window.setTimeout(reveal, 320);
    };
    window.addEventListener("paperdash:done", onDone);
    setBootProgress(100);
    // Failsafe: if rAF is throttled (hidden tab / low-power webview), still
    // reveal the app instead of sitting on the boot stage.
    window.setTimeout(onDone, 1600);
  };

  // Wait briefly for the webfonts so the first painted screen never swaps
  // typography under the boat. A short cap keeps slow networks snappy.
  const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
  if (fonts?.ready) {
    void Promise.race([fonts.ready, new Promise<void>((resolve) => setTimeout(resolve, 450))]).then(land, land);
  } else {
    window.setTimeout(land, 60);
  }
}

async function init() {
  startBootProgress();
  const hashToken = (location.hash.match(/accept-invite=([a-fA-F0-9]+)/) || [])[1];
  try {
    pendingInviteToken = hashToken || localStorage.getItem(PENDING_INVITE_KEY);
  } catch {
    pendingInviteToken = hashToken || null;
  }
  if (hashToken) {
    try {
      localStorage.setItem(PENDING_INVITE_KEY, hashToken);
    } catch {
      /* storage may be unavailable */
    }
  }
  inviteFlow = Boolean(pendingInviteToken);
  void setupNativeAuth();
  void setupAppUpdater();

  const { data, error } = await supabase.auth.getSession();
  const params = new URLSearchParams(location.search);
  const callbackError = params.get("error_description") || params.get("error");
  if (callbackError) {
    const message = /access_denied|denied|cancel/i.test(callbackError)
      ? "Google sign in was cancelled."
      : "Google sign in failed. Please try again.";
    setFlash("err", message);
  } else if (error) {
    setFlash("err", "Google sign in could not be completed. Please try again.");
    void supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
  }
  cleanAuthUrl();
  session = data.session;
  if (session && !isAllowedEmail(session.user.email)) {
    session = null;
    profile = null;
    setFlash("err", DISALLOWED_MESSAGE);
    try {
      await supabase.auth.signOut({ scope: "local" });
    } catch {
      /* ignore */
    }
  }
  supabase.auth.onAuthStateChange((event, s) => {
    void onAuthEvent(event, s);
  });
  try {
    document.documentElement.classList.remove("is-ready");
    if (pendingInviteToken) {
      await renderAcceptInvite(pendingInviteToken);
      return;
    }
    await renderMain();
  } finally {
    finishBoot();
    nativeAuthReady = true;
    flushPendingNativeUrls();
  }
}

void init();
