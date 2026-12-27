import { Capacitor } from "@capacitor/core";
import { renderMain } from "../../router";
import { state } from "../../state";
import type { NotifRow } from "../../types";

let localNotifReady = false;

export async function ensureLocalNotifications(): Promise<boolean> {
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
        state.tab = "account";
        state.flash = null;
        void renderMain();
        return;
      }
      state.tab = "notifications";
      state.flash = null;
      void renderMain();
    });
    localNotifReady = true;
    return true;
  } catch {
    return false;
  }
}

export async function fireLocalNotification(n: NotifRow) {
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
