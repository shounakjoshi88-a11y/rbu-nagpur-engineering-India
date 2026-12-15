import { createClient, type Session } from "@supabase/supabase-js";
import { Capacitor } from "@capacitor/core";
import { Camera, CameraResultType, CameraSource } from "@capacitor/camera";

const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || "https://oyqaczokmcryycxbwjia.supabase.co";
const SUPABASE_ANON_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY || "sb_publishable_al6WwRy2wRa0xSJlP_Sjuw_yCVrR4yd";
const API_URL = (import.meta.env.VITE_API_URL || "http://127.0.0.1:3100").replace(/\/$/, "");

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  role: "owner" | "admin" | "user";
}

let session: Session | null = null;
let profile: Profile | null = null;
let tab: "submit" | "mine" | "notifications" | "account" | "approvals" | "users" | "audit" = "submit";
let submissionType = "event";
let notifTimer: number | undefined;
let lastUnreadCount = -1;
let notifSeeded = false;
const seenNotifIds = new Set<string>();
let headsUpTimer: number | undefined;
let localNotifReady = false;
let inviteFlow = false;
let flash: { kind: "ok" | "err"; text: string } | null = null;

const app = document.getElementById("app")!;
const topActions = document.getElementById("top-actions")!;

function viewEl(): HTMLElement {
  return document.getElementById("tab-body") || app;
}

function esc(s: unknown): string {
  return String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string
  );
}

async function api<T>(path: string, method = "GET", body?: unknown): Promise<{ status: number; body: T }> {
  if (!session) throw new Error("Not signed in");
  const r = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      "Content-Type": "application/json",
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { parsed = { error: text }; }
  return { status: r.status, body: parsed as T };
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

function showHeadsUp(n: NotifRow) {
  let el = document.getElementById("heads-up");
  if (!el) {
    el = document.createElement("div");
    el.id = "heads-up";
    el.innerHTML = `<button type="button" class="heads-up__card" id="heads-up-card"><img src="/chapter.webp" alt="" class="heads-up__logo"><span class="heads-up__body"><span class="heads-up__title"></span><span class="heads-up__text"></span></span><span class="heads-up__close" aria-hidden="true">×</span></button>`;
    document.body.appendChild(el);
    el.querySelector("#heads-up-card")?.addEventListener("click", () => {
      hideHeadsUp();
      tab = "notifications";
      renderMain();
    });
  }
  const titleEl = el.querySelector(".heads-up__title");
  const textEl = el.querySelector(".heads-up__text");
  if (titleEl) titleEl.textContent = n.title;
  if (textEl) textEl.textContent = n.body || "";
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
      description: "Approval requests and decisions",
      importance: 5,
      visibility: 1,
    });
    await LocalNotifications.addListener("localNotificationActionPerformed", () => {
      tab = "notifications";
      renderMain();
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
      description: "Approval requests and decisions",
      importance: 5,
      visibility: 1,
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
      hideHeadsUp();
      void refreshNotifBadge();
    });
    await PushNotifications.addListener("pushNotificationActionPerformed", () => {
      tab = "notifications";
      renderMain();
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
    el.textContent = String(count);
    el.style.display = count > 0 ? "block" : "none";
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

function startNotifPolling() {
  if (notifTimer) window.clearInterval(notifTimer);
  void ensureLocalNotifications();
  void setupPushNotifications();
  void refreshNotifBadge();
  notifTimer = window.setInterval(() => {
    if (session) void refreshNotifBadge();
  }, 30000);
}

function renderTop() {
  if (!session || !profile) {
    if (notifTimer) { window.clearInterval(notifTimer); notifTimer = undefined; }
    notifSeeded = false;
    lastUnreadCount = -1;
    seenNotifIds.clear();
    hideHeadsUp();
    topActions.innerHTML = "";
    return;
  }
  topActions.innerHTML = `
    <button class="iconbtn" id="notif-btn" type="button" aria-label="Notifications">${BELL_SVG}<span class="iconbtn__badge" id="notif-badge" style="display:none">0</span></button>
    <button class="avatar" id="avatar-btn" type="button" aria-label="Account">${esc(initialsFor(profile))}</button>`;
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
}

/* ---------------- login ---------------- */

function renderLogin() {
  renderTop();
  app.innerHTML = `
    <div class="login">
      <h1>Welcome back</h1>
      ${flashHtml()}
      <p class="muted">Sign in to manage your chapter’s events, team and submissions.</p>
      <form id="login-form">
        <div class="field"><label for="li-email">Email address</label>
          <input id="li-email" name="email" type="email" inputmode="email" autocomplete="email" autocapitalize="none" spellcheck="false" required></div>
        <div class="field"><label for="li-pass">Password</label>
          <input id="li-pass" name="password" type="password" autocomplete="current-password" required></div>
        <button class="btn" type="submit" style="width:100%">Sign in</button>
      </form>
    </div>`;
  document.getElementById("login-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target as HTMLFormElement);
    const { error } = await supabase.auth.signInWithPassword({
      email: String(fd.get("email") || ""),
      password: String(fd.get("password") || ""),
    });
    if (error) {
      setFlash("err", error.message);
      renderLogin();
    }
  });
}

/* ---------------- image pipeline ----------------
   Browser-side: decode -> resize (high-quality smoothing) -> WebP ~0.82
   (near-lossless at display sizes; EXIF dropped by re-encoding) -> upload
   full + thumbnail to Supabase Storage. Only URLs are stored in the DB. */

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function canvasBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

interface ProcessedImage { blob: Blob; thumb: Blob }

interface LoadedImage {
  src: CanvasImageSource;
  width: number;
  height: number;
  close: () => void;
}

async function loadBitmap(file: File): Promise<LoadedImage> {
  try {
    const bmp = await createImageBitmap(file);
    return { src: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
  } catch {
    // Older WebViews: fall back to <img> decoding via object URL.
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("The source image could not be decoded."));
      el.src = url;
    });
    return { src: img, width: img.naturalWidth, height: img.naturalHeight, close: () => {} };
  }
}

async function processImage(file: File, max: number, square: boolean): Promise<ProcessedImage> {
  const bmp = await loadBitmap(file);
  try {
    const draw = (maxDim: number): HTMLCanvasElement => {
      let sw = bmp.width, sh = bmp.height, sx = 0, sy = 0;
      if (square) {
        const side = Math.min(sw, sh);
        sx = (sw - side) / 2;
        sy = (sh - side) / 2;
        sw = side; sh = side;
      }
      const scale = Math.min(1, maxDim / Math.max(sw, sh));
      const w = Math.max(1, Math.round(sw * scale));
      const h = Math.max(1, Math.round(sh * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d")!;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(bmp.src, sx, sy, sw, sh, 0, 0, w, h);
      return canvas;
    };
    const main = draw(max);
    const blob =
      (await canvasBlob(main, "image/webp", 0.82)) ||
      (await canvasBlob(main, "image/jpeg", 0.85));
    if (!blob) throw new Error("Could not encode image");
    const thumbCanvas = draw(square ? 240 : 480);
    const thumb =
      (await canvasBlob(thumbCanvas, "image/webp", 0.8)) ||
      (await canvasBlob(thumbCanvas, "image/jpeg", 0.82)) ||
      blob;
    return { blob, thumb };
  } finally {
    bmp.close();
  }
}

async function uploadProcessed(kind: string, img: ProcessedImage): Promise<{ url: string; thumbUrl: string }> {
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const base = `${profile!.id}/${kind}/${stamp}`;
  const ext = (b: Blob) => (b.type.includes("webp") ? "webp" : "jpg");
  const mainPath = `${base}.${ext(img.blob)}`;
  const thumbPath = `${base}-thumb.${ext(img.thumb)}`;
  const up1 = await supabase.storage.from("content-images").upload(mainPath, img.blob, {
    contentType: img.blob.type,
    upsert: false,
  });
  if (up1.error) throw new Error(up1.error.message);
  const up2 = await supabase.storage.from("content-images").upload(thumbPath, img.thumb, {
    contentType: img.thumb.type,
    upsert: false,
  });
  if (up2.error) throw new Error(up2.error.message);
  const bucket = supabase.storage.from("content-images");
  return {
    url: bucket.getPublicUrl(mainPath).data.publicUrl,
    thumbUrl: bucket.getPublicUrl(thumbPath).data.publicUrl,
  };
}

function wireImage(
  fileId: string, urlId: string, thumbId: string, previewId: string, sizeId: string,
  max: number, square: boolean, kind: string
) {
  const fileEl = document.getElementById(fileId) as HTMLInputElement | null;
  if (!fileEl) return;

  const handle = async (file: File) => {
    const urlEl = document.getElementById(urlId) as HTMLInputElement | null;
    const thumbEl = document.getElementById(thumbId) as HTMLInputElement | null;
    const preview = document.getElementById(previewId) as HTMLImageElement | null;
    const sizeEl = document.getElementById(sizeId);
    if (preview) {
      preview.src = URL.createObjectURL(file);
      preview.style.display = "block";
    }
    if (sizeEl) sizeEl.textContent = "Compressing…";
    try {
      const processed = await processImage(file, max, square);
      const { url, thumbUrl } = await uploadProcessed(kind, processed);
      if (urlEl) urlEl.value = url;
      if (thumbEl) thumbEl.value = thumbUrl;
      if (sizeEl) {
        sizeEl.textContent = `Original ${fmtBytes(file.size)} → compressed ${fmtBytes(processed.blob.size)} (thumbnail ${fmtBytes(processed.thumb.size)})`;
      }
    } catch (err) {
      if (sizeEl) sizeEl.textContent = err instanceof Error ? err.message : "Upload failed";
    }
  };

  if (Capacitor.isNativePlatform()) {
    // Native gallery pick via Camera plugin: returns base64 bytes we own,
    // avoiding SAF file-input quirks on older Android WebViews.
    fileEl.addEventListener("click", async (e) => {
      e.preventDefault();
      const sizeEl = document.getElementById(sizeId);
      try {
        const photo = await Camera.getPhoto({
          source: CameraSource.Photos,
          resultType: CameraResultType.Base64,
          quality: 90,
          allowEditing: false,
        });
        if (!photo.base64String) return;
        const bin = atob(photo.base64String);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        if (bytes.byteLength > 20 * 1024 * 1024) {
          if (sizeEl) sizeEl.textContent = `File too large (${fmtBytes(bytes.byteLength)}). Max 20 MB before compression.`;
          return;
        }
        const format = (photo.format || "jpeg").toLowerCase();
        const mime = format === "png" ? "image/png" : format === "webp" ? "image/webp" : "image/jpeg";
        const file = new File([bytes], `photo.${format === "jpeg" ? "jpg" : format}`, { type: mime });
        await handle(file);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Photo pick failed";
        if (!/cancel/i.test(msg) && sizeEl) sizeEl.textContent = msg;
      }
    });
    return;
  }

  fileEl.addEventListener("change", async () => {
    const file = fileEl.files?.[0];
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      const sizeEl0 = document.getElementById(sizeId);
      if (sizeEl0) sizeEl0.textContent = `File too large (${fmtBytes(file.size)}). Max 20 MB before compression.`;
      fileEl.value = "";
      return;
    }
    await handle(file);
  });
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
  let html = `<h1>New submission</h1>${flashHtml()}`;
  if (!staff) {
    html += `<div class="card"><p>Your account does not have admin access yet.</p>
      <p class="muted">Ask the owner to grant you the admin role. Once granted, you can submit events,
      team profiles and candidate registrations — everything goes to the owner for approval before it appears on the website.</p></div>`;
    viewEl().innerHTML = html;
    return;
  }
  html += `
  <div class="types" role="group" aria-label="Submission type">
    <button type="button" data-type="event" aria-controls="form-event">Event</button>
    <button type="button" data-type="team" aria-controls="form-team">Team profile</button>
    <button type="button" data-type="junior" aria-controls="form-junior">Candidate</button>
  </div>
  <form class="card" id="form-event">
    <h3>New event</h3>
    <div class="field"><label for="ev-title">Event title *</label><input id="ev-title" name="title" required></div>
    <div class="field"><label class="checkrow" for="ev-past"><input type="checkbox" id="ev-past"> This is a past event (already happened)</label></div>
    <div class="field"><label for="ev-date">Starts at *</label><input id="ev-date" name="starts_at" type="datetime-local" required min="2020-01-01T00:00"></div>
    <div class="field"><label for="ev-ends">Ends at (optional)</label><input id="ev-ends" name="ends_at" type="datetime-local" min="2020-01-01T00:00"></div>
    <p class="muted" id="ev-classify">Pick a start date so the event lands in the right section.</p>
    <p class="muted">Past dates are fine for events that already happened (e.g. fixing a wrong year/month). Future start dates appear under Upcoming events on the website once approved; past dates appear under Past events.</p>
    <div class="field"><label for="ev-venue">Venue</label><input id="ev-venue" name="venue"></div>
    <div class="field"><label for="ev-file">Photo — compressed automatically</label>
      <input id="ev-file" type="file" accept="image/*">
      <img id="ev-preview" alt="Event photo preview" style="display:none;width:100%;height:140px;object-fit:cover;border-radius:6px">
      <span class="muted" id="ev-size"></span></div>
    <div class="field"><label for="ev-image">Image URL</label><input id="ev-image" name="image_url" type="url" placeholder="Filled after upload (our storage only)">
      <input type="hidden" name="image_thumb_url" id="ev-thumb"></div>
    <div class="field"><label for="ev-desc">Description</label><textarea id="ev-desc" name="description"></textarea></div>
    <button class="btn" type="submit">Submit for approval</button>
  </form>

  <form class="card" id="form-team">
    <h3>New team profile</h3>
    <div class="field"><label for="tm-name">Full name *</label><input id="tm-name" name="name" required></div>
    <div class="field"><label for="tm-role">Role *</label><input id="tm-role" name="role_title" placeholder="Coordinator" required></div>
    <div class="field"><label for="tm-year">Year</label><input id="tm-year" name="year" placeholder="2nd Year"></div>
    <div class="field"><label for="tm-branch">Branch</label><input id="tm-branch" name="branch" placeholder="CSE"></div>
    <div class="field"><label for="tm-file">Photo — compressed automatically (square crop)</label>
      <input id="tm-file" type="file" accept="image/*">
      <img id="tm-preview" alt="Team photo preview" style="display:none;width:112px;height:112px;object-fit:cover;border-radius:50%">
      <span class="muted" id="tm-size"></span></div>
    <div class="field"><label for="tm-photo">Photo URL</label><input id="tm-photo" name="photo_url" type="url" placeholder="Filled after upload (our storage only)">
      <input type="hidden" name="photo_thumb_url" id="tm-thumb"></div>
    <div class="field"><label for="tm-email">Email</label><input id="tm-email" name="email" type="email" inputmode="email" autocapitalize="none" spellcheck="false"></div>
    <button class="btn" type="submit">Submit for approval</button>
  </form>

  <form class="card" id="form-junior">
    <h3>Register a candidate (junior)</h3>
    <p class="muted">Registered candidates go to the owner. On approval, a draft team profile is created automatically.</p>
    <div class="field"><label for="jr-name">Full name *</label><input id="jr-name" name="full_name" required></div>
    <div class="field"><label for="jr-email">Email *</label><input id="jr-email" name="email" type="email" inputmode="email" autocapitalize="none" spellcheck="false" required></div>
    <div class="field"><label for="jr-phone">Phone</label><input id="jr-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel"></div>
    <div class="field"><label for="jr-college">College</label><input id="jr-college" name="college"></div>
    <div class="field"><label for="jr-year">Year</label><input id="jr-year" name="year" placeholder="1st Year"></div>
    <div class="field"><label for="jr-branch">Branch</label><input id="jr-branch" name="branch" placeholder="CSE"></div>
    <div class="field"><label for="jr-interests">Interests</label><textarea id="jr-interests" name="interests"></textarea></div>
    <button class="btn" type="submit">Register candidate</button>
  </form>`;
  viewEl().innerHTML = html;

  // Keep form nodes mounted so switching types preserves unfinished work.
  const types = viewEl().querySelectorAll<HTMLButtonElement>("[data-type]");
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

  const bind = (id: string, fn: (fd: FormData) => Promise<void>) => {
    document.getElementById(id)?.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        await fn(new FormData(e.target as HTMLFormElement));
        (e.target as HTMLFormElement).reset();
      } catch (err) {
        setFlash("err", err instanceof Error ? err.message : "Something went wrong");
        renderMain();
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

  bind("form-event", async (fd) => {
    const body = clean(fd);
    if (body.starts_at) body.starts_at = new Date(body.starts_at as string).toISOString();
    if (body.ends_at) body.ends_at = new Date(body.ends_at as string).toISOString();
    const pastToggleEl = document.getElementById("ev-past") as HTMLInputElement | null;
    if (body.starts_at && !pastToggleEl?.checked && new Date(body.starts_at as string) < new Date()) {
      throw new Error("That start date is in the past. Turn on 'This is a past event' if this event already happened.");
    }
    const r = await api<{ data?: { id: string }; error?: string }>("/events", "POST", body);
    if (r.status !== 201 || !r.body.data) throw new Error(r.body.error || "Could not create event");
    const s = await api(`/events/${r.body.data.id}/submit`, "POST", {});
    if (s.status !== 201 && s.status !== 200) throw new Error("Event saved as draft, but submitting failed");
    setFlash("ok", "Event created and sent to the owner for approval.");
    renderMain();
  });
  bind("form-team", async (fd) => {
    const body = clean(fd);
    body.sort_order = 100;
    const r = await api<{ data?: { id: string }; error?: string }>("/team-members", "POST", body);
    if (r.status !== 201 || !r.body.data) throw new Error(r.body.error || "Could not create profile");
    const s = await api(`/team-members/${r.body.data.id}/submit`, "POST", {});
    if (s.status !== 201 && s.status !== 200) throw new Error("Profile saved as draft, but submitting failed");
    setFlash("ok", "Team profile created and sent to the owner for approval.");
    renderMain();
  });
  bind("form-junior", async (fd) => {
    const body = clean(fd);
    const r = await api<{ error?: string }>("/juniors", "POST", body);
    if (r.status !== 201) throw new Error(r.body.error || "Could not register candidate");
    setFlash("ok", "Candidate registered and sent to the owner.");
    renderMain();
  });
  wireImage("ev-file", "ev-image", "ev-thumb", "ev-preview", "ev-size", 1600, false, "events");
  wireImage("tm-file", "tm-photo", "tm-thumb", "tm-preview", "tm-size", 800, true, "team");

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
    classifyEl.textContent = v
      ? `This will appear under ${eventTimeframe(new Date(v).toISOString())} events (${fmtEventDate(new Date(v).toISOString())}).`
      : "Pick a start date so the event lands in the right section.";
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

async function renderMine() {
  viewEl().innerHTML = `<h1>My submissions</h1>${flashHtml()}<p class="muted">Loading…</p>`;
  const [events, team, juniors] = await Promise.all([
    api<{ data: SubItem[] }>("/events?mine=1"),
    api<{ data: SubItem[] }>("/team-members?mine=1"),
    api<{ data: SubItem[] }>("/juniors?mine=1"),
  ]);
  const section = (title: string, rows: SubItem[] | undefined, label: (r: SubItem) => string, kind: string) => `
    <h2>${title}</h2><div class="card">
    ${rows && rows.length ? rows.map((r) => {
      const canSubmit = r.status === "draft" || r.status === "rejected";
      const dateHtml = kind === "events"
        ? `<div class="muted">${r.starts_at ? `${esc(fmtEventDate(r.starts_at))} · ${eventTimeframe(r.starts_at)}` : "No date set"}</div>${canSubmit ? `<div style="margin-top:8px"><label class="checkrow" style="margin-bottom:8px"><input type="checkbox" data-past-toggle="${esc(r.id)}" ${eventTimeframe(r.starts_at) !== "Upcoming" ? "checked" : ""}> Past event (already happened)</label><div class="btnrow"><input type="datetime-local" min="${eventTimeframe(r.starts_at) === "Upcoming" ? toLocalInputValue(new Date().toISOString()) : "2020-01-01T00:00"}" max="${toLocalInputValue(new Date(Date.now() + 5 * 365.25 * 864e5).toISOString())}" data-date-input="${esc(r.id)}" value="${esc(toLocalInputValue(r.starts_at))}" aria-label="Start date and time"><button class="btn btn--ghost btn--sm" type="button" data-savedate="${esc(r.id)}">Save date</button><span class="muted" data-date-preview="${esc(r.id)}"></span></div></div>` : ""}`
        : "";
      return `<div class="rowitem"><b>${esc(label(r))}</b>${chip(r.status)}${dateHtml}
        ${canSubmit ? ` <button class="btn btn--ghost btn--sm" type="button" data-resubmit="${kind}/${esc(r.id)}">Submit for approval</button>` : ""}</div>`;
    }).join("") : '<p class="muted">Nothing here yet.</p>'}
    </div>`;
  viewEl().innerHTML = `<h1>My submissions</h1>${flashHtml()}
    ${section("Events", events.body.data, (r) => String(r.title || "Untitled event"), "events")}
    ${section("Team profiles", team.body.data, (r) => String(r.name || "Unnamed"), "team-members")}
    ${section("Candidates", juniors.body.data, (r) => `${String(r.full_name || "")} — ${String(r.email || "")}`, "juniors")}`;
  viewEl().querySelectorAll("[data-resubmit]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const path = btn.getAttribute("data-resubmit")!;
      const r = await api<{ error?: string }>(`/${path}/submit`, "POST", {});
      if (r.status === 201 || r.status === 200) {
        setFlash("ok", "Sent to the owner for approval.");
      } else {
        setFlash("err", r.body.error || "Could not submit");
      }
      renderMain();
    });
  });
  viewEl().querySelectorAll<HTMLInputElement>("[data-date-input]").forEach((input) => {
    input.addEventListener("input", () => {
      const id = input.getAttribute("data-date-input")!;
      const preview = viewEl().querySelector(`[data-date-preview="${id}"]`);
      if (!preview) return;
      preview.textContent = input.value
        ? `${eventTimeframe(new Date(input.value).toISOString())} · ${fmtEventDate(new Date(input.value).toISOString())}`
        : "";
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
  viewEl().querySelectorAll("[data-savedate]").forEach((btn) => {
    btn.addEventListener("click", async () => {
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
      const r = await api<{ error?: string }>(`/events/${id}`, "PATCH", { starts_at: startsAt });
      if (r.status === 200) {
        setFlash("ok", `Date saved. This event will appear under ${eventTimeframe(startsAt)} events once approved.`);
      } else {
        setFlash("err", r.body.error || "Could not save date");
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

async function renderNotifications() {
  viewEl().innerHTML = `<h1>Notifications</h1>${flashHtml()}<p class="muted">Loading…</p>`;
  const r = await api<{ data: NotifRow[] }>("/notifications");
  const rows = r.body.data || [];
  const unread = rows.filter((n) => !n.is_read).length;
  viewEl().innerHTML = `<h1>Notifications</h1>${flashHtml()}
    ${unread ? `<div class="btnrow" style="margin-bottom:16px"><span class="muted">${unread} unread</span><button class="btn btn--ghost btn--sm" id="read-all-btn" type="button">Mark all read</button></div>` : ""}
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
  document.getElementById("read-all-btn")?.addEventListener("click", async () => {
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

async function renderApprovals() {
  viewEl().innerHTML = `<h1>Approval queue</h1>${flashHtml()}<p class="muted">Loading…</p>`;
  const r = await api<{ data: ApprovalRow[] }>("/approvals?decision=pending");
  const rows = r.body.data || [];
  viewEl().innerHTML = `<h1>Approval queue</h1>${flashHtml()}
    ${rows.length ? `<div class="card">${rows.map((a) => `
      <div class="rowitem" data-appr="${esc(a.id)}">
        <b>${esc(a.subject_title || a.subject_id)}</b>
        <span class="muted">${esc(a.subject_type)} · submitted by ${esc(a.submitter?.email || "unknown")}</span>
        ${a.subject_type === "event" ? `<div class="muted">${a.subject_starts_at ? `${esc(fmtEventDate(a.subject_starts_at))} · ${eventTimeframe(a.subject_starts_at)}${a.subject_venue ? ` · ${esc(a.subject_venue)}` : ""}` : "No date set (will show under Past events)"}</div>` : ""}
        ${a.subject_image_url ? `<img src="${esc(a.subject_image_thumb_url || a.subject_image_url)}" alt="" style="display:block;width:100%;height:140px;object-fit:cover;border-radius:6px;margin:10px 0">` : ""}
        ${a.subject_description ? `<p class="muted">${esc(a.subject_description)}</p>` : ""}
        <div class="field" style="margin-top:12px"><label for="comment-${esc(a.id)}">Comment (optional)</label>
          <input id="comment-${esc(a.id)}" name="comment" placeholder="Note for the submitter"></div>
        <div class="btnrow">
          <button class="btn btn--sm" data-decide="approved" type="button">Approve &amp; publish</button>
          <button class="btn btn--ghost btn--sm" data-decide="rejected" type="button">Reject</button>
        </div>
      </div>`).join("")}</div>` : '<div class="card"><p>Nothing waiting for approval.</p></div>'}`;
  viewEl().querySelectorAll("[data-appr]").forEach((el) => {
    el.querySelectorAll<HTMLButtonElement>("[data-decide]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = el.getAttribute("data-appr")!;
        const comment = el.querySelector<HTMLInputElement>('input[name="comment"]')?.value || "";
        const decision = btn.getAttribute("data-decide");
        const res = await api<{ error?: string }>(`/approvals/${id}/decide`, "POST", { decision, comment });
        if (res.status === 200) {
          if (decision === "approved") {
            const row = rows.find((x) => x.id === id);
            const cls = row?.subject_type === "event" ? eventTimeframe(row.subject_starts_at) : null;
            setFlash("ok", cls === "No date" ? "Approved and published (no date set, shows under Past events)." : cls ? `Approved and published under ${cls} events.` : "Approved and published.");
          } else {
            setFlash("ok", "Rejected.");
          }
        } else {
          setFlash("err", res.body.error || "Decision failed");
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

async function renderUsers() {
  viewEl().innerHTML = `<h1>Accounts</h1>${flashHtml()}<p class="muted">Loading…</p>`;
  const [r, inv] = await Promise.all([
    api<{ data: Profile[] }>("/users"),
    api<{ data: InviteRow[] }>("/users/invites"),
  ]);
  const rows = r.body.data || [];
  const invites = inv.body.data || [];
  const pending = invites.filter((i) => !i.accepted_at);
  viewEl().innerHTML = `<h1>Accounts</h1>${flashHtml()}
    <form class="card" id="invite-form">
      <h3>Invite a new admin</h3>
      <p class="muted">Create an invite link, share it with the person (WhatsApp is fine), and they sign up from the link to join with the chosen role. Links expire in 7 days.</p>
      <div class="field"><label for="inv-email">Email *</label><input id="inv-email" name="email" type="email" inputmode="email" autocapitalize="none" spellcheck="false" required></div>
      <div class="field"><label for="inv-name">Full name</label><input id="inv-name" name="full_name"></div>
      <div class="field"><label for="inv-role">Role</label>
        <select id="inv-role" name="role"><option value="admin">admin</option><option value="owner">owner</option></select></div>
      <button class="btn" type="submit">Create invite link</button>
      <div id="invite-result"></div>
    </form>
    <div class="card">
      <h3>Pending invites</h3>
      ${pending.length ? pending.map((i) => `
        <div class="rowitem" data-invite="${esc(i.id)}">
          <b>${esc(i.email)}</b> <span class="rolebadge">${esc(i.role)}</span>
          <div class="muted">Expires ${esc(new Date(i.expires_at).toLocaleDateString("en-IN"))}</div>
          <div class="btnrow"><button class="btn btn--ghost btn--sm" type="button" data-revoke>Revoke</button></div>
        </div>`).join("") : '<p class="muted">No pending invites.</p>'}
    </div>
    <h2>Existing accounts</h2>
    <div class="card" style="overflow-x:auto"><table>
      <thead><tr><th>Name</th><th>Email</th><th>Role</th><th></th></tr></thead>
      <tbody>${rows.map((u) => `
        <tr data-user="${esc(u.id)}">
          <td>${esc(u.full_name || "—")}</td>
          <td>${esc(u.email)}</td>
          <td><select name="role" aria-label="Role for ${esc(u.email)}">
            ${["owner", "admin", "user"].map((role) => `<option value="${role}"${u.role === role ? " selected" : ""}>${role}</option>`).join("")}
          </select></td>
          <td><button class="btn btn--sm" type="button" data-save>Save</button></td>
        </tr>`).join("")}</tbody>
    </table></div>`;
  viewEl().querySelectorAll("[data-user]").forEach((tr) => {
    tr.querySelector("[data-save]")?.addEventListener("click", async () => {
      const id = tr.getAttribute("data-user")!;
      const role = tr.querySelector<HTMLSelectElement>('select[name="role"]')?.value;
      const res = await api<{ error?: string }>(`/users/${id}/role`, "PATCH", { role });
      if (res.status === 200) setFlash("ok", "Role updated.");
      else setFlash("err", res.body.error || "Update failed");
      renderMain();
    });
  });
  viewEl().querySelectorAll("[data-invite]").forEach((el) => {
    el.querySelector("[data-revoke]")?.addEventListener("click", async () => {
      const id = el.getAttribute("data-invite")!;
      const res = await api<{ error?: string }>(`/users/invites/${id}`, "DELETE");
      if (res.status === 200) setFlash("ok", "Invite revoked.");
      else setFlash("err", res.body.error || "Revoke failed");
      renderMain();
    });
  });
  document.getElementById("invite-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target as HTMLFormElement);
    const res = await api<{ data?: InviteRow; acceptUrl?: string; error?: string }>("/users/invite", "POST", {
      email: String(fd.get("email") || ""),
      full_name: String(fd.get("full_name") || "") || null,
      role: String(fd.get("role") || "admin"),
    });
    const out = document.getElementById("invite-result");
    if (res.status === 201 && res.body.acceptUrl && out) {
      out.innerHTML = `<div class="field" style="margin-top:16px"><label for="invite-link">Invite link — copy and share it</label>
        <input id="invite-link" readonly value="${esc(res.body.acceptUrl)}"></div>
        <p class="muted">This link is shown once. It expires on ${esc(res.body.data ? new Date(res.body.data.expires_at).toLocaleDateString("en-IN") : "")}.</p>`;
      out.querySelector("input")?.addEventListener("click", (ev) => (ev.target as HTMLInputElement).select());
    } else if (out) {
      out.innerHTML = `<p class="msg msg--error" role="status">${esc(res.body.error || "Could not create invite")}</p>`;
    }
  });
}

interface AuditRow { id: string; created_at: string; actor_email: string | null; action: string; subject_type: string | null }

async function renderAudit() {
  viewEl().innerHTML = `<h1>Audit log</h1>${flashHtml()}<p class="muted">Loading…</p>`;
  const r = await api<{ data: AuditRow[] }>("/audit-logs?limit=100");
  const rows = r.body.data || [];
  viewEl().innerHTML = `<h1>Audit log</h1>${flashHtml()}
    <div class="card" style="overflow-x:auto"><table>
      <thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Subject</th></tr></thead>
      <tbody>${rows.map((a) => `<tr>
        <td>${esc(new Date(a.created_at).toLocaleString("en-IN"))}</td>
        <td>${esc(a.actor_email || "—")}</td>
        <td>${esc(a.action)}</td>
        <td>${esc(a.subject_type || "—")}</td>
      </tr>`).join("") || '<tr><td colspan="4">No activity yet.</td></tr>'}</tbody>
    </table></div>`;
}

/* ---------------- shell ---------------- */

async function renderMain() {
  renderTop();
  if (!session) { renderLogin(); return; }
  if (!profile) {
    let r: { status: number; body: { data: Profile } };
    try {
      r = await api<{ data: Profile }>("/me");
    } catch {
      setFlash("err", `Signed in, but cannot reach the backend API at ${API_URL}. Is it running?`);
      renderLogin();
      return;
    }
    if (r.status !== 200) {
      setFlash("err", "Could not load your profile. Ask the owner to check your account.");
      viewEl().innerHTML = `<h1>Admin panel</h1>${flashHtml()}`;
      return;
    }
    profile = r.body.data;
    renderTop();
  }
  const isOwner = profile.role === "owner";
  const tabs: Array<{ id: typeof tab; label: string; icon: string }> = [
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

  const shell = `<nav class="tabs" aria-label="Admin">
    ${tabs.map((t) => `<button class="tab" data-tab="${t.id}" ${tab === t.id ? 'aria-current="page"' : ""} type="button">
      <svg aria-hidden="true" width="20" height="20"><use href="/icons.svg#${t.icon}"></use></svg>
      ${t.label}</button>`).join("")}
    </nav><div id="tab-body"></div>`;

  app.innerHTML = shell;
  const nav = app.querySelector<HTMLElement>(".tabs")!;
  const selected = nav.querySelector<HTMLButtonElement>("[aria-current]");
  if (selected) nav.scrollLeft = selected.offsetLeft - 16;
  try {
    await renderTab();
  } catch {
    viewEl().innerHTML = `<h1>Couldn’t load this page</h1><p>Check your connection and try again.</p>
      <button class="btn" id="retry" type="button">Try again</button>`;
    document.getElementById("retry")?.addEventListener("click", () => void renderMain());
  }
  app.querySelectorAll("[data-tab]").forEach((el) => {
    el.addEventListener("click", () => {
      if (tab === el.getAttribute("data-tab")) return;
      tab = el.getAttribute("data-tab") as typeof tab;
      flash = null;
      void renderMain();
    });
  });
}

function renderAccount() {
  viewEl().innerHTML = `<h1>Account</h1>${flashHtml()}
    <div class="card">
      <p><b>${esc(profile?.full_name || "")}</b> · ${esc(profile?.email || "")} <span class="rolebadge">${esc(profile?.role || "")}</span></p>
      <h3 style="margin-top:24px">Change password</h3>
      <p class="muted">Use a long, unique password. If you signed in with a temporary password, change it now.</p>
      <form id="pw-form">
        <div class="field"><label for="pw-new">New password *</label>
          <input id="pw-new" name="password" type="password" autocomplete="new-password" minlength="8" required></div>
        <div class="field"><label for="pw-confirm">Confirm new password *</label>
          <input id="pw-confirm" name="confirm" type="password" autocomplete="new-password" minlength="8" required></div>
        <button class="btn" type="submit">Update password</button>
      </form>
      <div class="btnrow" style="margin-top:24px"><button class="btn btn--ghost" id="account-logout" type="button">Log out</button></div>
    </div>`;
  document.getElementById("pw-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target as HTMLFormElement);
    const pw = String(fd.get("password") || "");
    const confirm = String(fd.get("confirm") || "");
    if (pw.length < 8) {
      setFlash("err", "Password must be at least 8 characters.");
      renderMain();
      return;
    }
    if (pw !== confirm) {
      setFlash("err", "Passwords do not match.");
      renderMain();
      return;
    }
    const { error } = await supabase.auth.updateUser({ password: pw });
    if (error) setFlash("err", error.message);
    else setFlash("ok", "Password updated.");
    renderMain();
  });
  document.getElementById("account-logout")?.addEventListener("click", async () => {
    await supabase.auth.signOut();
  });
}

async function renderTab() {
  if (tab === "submit") renderSubmit();
  else if (tab === "mine") await renderMine();
  else if (tab === "notifications") await renderNotifications();
  else if (tab === "account") renderAccount();
  else if (tab === "approvals") await renderApprovals();
  else if (tab === "users") await renderUsers();
  else if (tab === "audit") await renderAudit();
}

/* ---------------- invite acceptance ---------------- */

async function acceptInviteWithToken(token: string): Promise<boolean> {
  const res = await api<{ error?: string }>("/auth/accept-invite", "POST", { token });
  if (res.status === 200) {
    setFlash("ok", "Invite accepted. Welcome aboard!");
    profile = null;
    history.replaceState(null, "", location.pathname);
    await renderMain();
    return true;
  }
  setFlash("err", res.body.error || "Could not accept this invite");
  return false;
}

async function renderAcceptInvite(token: string) {
  renderTop();
  if (session) {
    viewEl().innerHTML = `
      <div class="login">
        <h1>Accept your invite</h1>${flashHtml()}
        <p class="muted">You are signed in as ${esc(session.user.email || "")}. Accepting will set your role from the invite.</p>
        <button class="btn" id="accept-btn" type="button" style="width:100%">Accept invite</button>
      </div>`;
    document.getElementById("accept-btn")?.addEventListener("click", async () => {
      inviteFlow = true;
      const ok = await acceptInviteWithToken(token);
      inviteFlow = false;
      if (!ok) await renderAcceptInvite(token);
    });
    return;
  }
  viewEl().innerHTML = `
    <div class="login">
      <h1>Create your admin account</h1>${flashHtml()}
      <p class="muted">You were invited by the owner. Create your account with the invited email, then your access is granted instantly.</p>
      <form id="accept-form">
        <div class="field"><label for="ac-name">Full name</label><input id="ac-name" name="full_name" autocomplete="name" autocapitalize="words"></div>
        <div class="field"><label for="ac-email">Email address *</label><input id="ac-email" name="email" type="email" inputmode="email" autocomplete="email" autocapitalize="none" spellcheck="false" required></div>
        <div class="field"><label for="ac-pass">Password *</label><input id="ac-pass" name="password" type="password" autocomplete="new-password" required></div>
        <button class="btn" type="submit" style="width:100%">Create account &amp; accept invite</button>
      </form>
      <p class="muted" style="margin-top:16px">Already have an account? <a href="${esc(location.pathname)}">Sign in</a>, then open the invite link again.</p>
    </div>`;
  document.getElementById("accept-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target as HTMLFormElement);
    inviteFlow = true;
    const { data, error } = await supabase.auth.signUp({
      email: String(fd.get("email") || ""),
      password: String(fd.get("password") || ""),
      options: { data: { full_name: String(fd.get("full_name") || "") } },
    });
    if (error) {
      inviteFlow = false;
      setFlash("err", error.message);
      await renderAcceptInvite(token);
      return;
    }
    session = data.session;
    if (!data.session) {
      inviteFlow = false;
      setFlash("err", "Account created. Confirm your email, sign in, then open the invite link again.");
      await renderAcceptInvite(token);
      return;
    }
    const ok = await acceptInviteWithToken(token);
    inviteFlow = false;
    if (!ok) await renderAcceptInvite(token);
  });
}

async function init() {
  const { data } = await supabase.auth.getSession();
  session = data.session;
  const inviteToken = (location.hash.match(/accept-invite=([a-fA-F0-9]+)/) || [])[1];
  if (inviteToken) inviteFlow = true; // keep the auth listener from overwriting the invite screen
  supabase.auth.onAuthStateChange((_event, s) => {
    session = s;
    if (inviteFlow) return;
    profile = null;
    flash = null;
    void renderMain();
  });
  if (inviteToken) {
    await renderAcceptInvite(inviteToken);
    return;
  }
  await renderMain();
}

void init();
