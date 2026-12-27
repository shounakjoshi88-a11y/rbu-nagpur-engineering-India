import { Capacitor } from "@capacitor/core";
import { api } from "../../lib/api";
import { timeAgo } from "../../lib/format";
import { renderMain } from "../../router";
import { state } from "../../state";
import type { NotifRow } from "../../types";
import { ensureLocalNotifications, fireLocalNotification } from "./local";

let notifTimer: number | undefined;
let lastUnreadCount = -1;
let notifSeeded = false;
const seenNotifIds = new Set<string>();
let headsUpTimer: number | undefined;
let visibilityBound = false;

export function notifKind(n: NotifRow): { cls: string; svg: string } {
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

export function hideHeadsUp() {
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
    state.tab = "notifications";
    state.flash = null;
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
      state.tab = "notifications";
      state.flash = null;
      void renderMain();
    });
    await PushNotifications.register();
  } catch (e) {
    console.error("Push setup failed:", e);
  }
}

export async function refreshNotifBadge() {
  const el = document.getElementById("notif-badge");
  if (!el || !state.session) return;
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
          if (state.tab !== "notifications") showHeadsUp(latest);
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

export function startNotifPolling() {
  if (notifTimer) window.clearInterval(notifTimer);
  if (!visibilityBound) {
    visibilityBound = true;
    // Pause polling while the app is in the background; catch up the moment
    // the admin returns instead of waiting for the next minute tick.
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && state.session) void refreshNotifBadge();
    });
  }
  void ensureLocalNotifications();
  void setupPushNotifications();
  void refreshNotifBadge();
  notifTimer = window.setInterval(() => {
    if (state.session && !document.hidden) void refreshNotifBadge();
  }, 60000);
}

export function stopNotifPolling() {
  if (notifTimer) {
    window.clearInterval(notifTimer);
    notifTimer = undefined;
  }
  notifSeeded = false;
  lastUnreadCount = -1;
  seenNotifIds.clear();
  hideHeadsUp();
}
