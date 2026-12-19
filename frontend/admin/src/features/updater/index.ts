import { UPDATE_DISMISSED_KEY, UPDATE_NOTIFIED_KEY } from "../../config";
import { isNativeApp } from "../../lib/platform";
import { state } from "../../state";
import type { AppUpdate } from "../../types";
import { ensureLocalNotifications } from "../notifications/local";
import { AppUpdater } from "./plugin";
import {
  compareAppVersions,
  getCurrentAppVersion,
  getLatestAppRelease,
  resolveCurrentVersion,
} from "./release";
import { updaterState } from "./state";
import { refreshAccountUpdateCard, renderUpdatePill, setUpdateInstallHandler } from "./ui";

export { getCurrentAppVersion } from "./release";
export { refreshAccountUpdateCard, renderUpdatePill } from "./ui";

export async function checkForAppUpdate(
  force = false,
  silent = true,
): Promise<{ ok: boolean; message: string }> {
  if (updaterState.checkPromise) return updaterState.checkPromise;
  updaterState.checkPromise = (async () => {
    try {
      const [version, latest] = await Promise.all([
        resolveCurrentVersion(),
        getLatestAppRelease(force),
      ]);
      updaterState.currentAppVersion = version || updaterState.currentAppVersion;
      updaterState.checkedOnce = true;
      if (latest && compareAppVersions(latest.version, updaterState.currentAppVersion) > 0) {
        const isNew = updaterState.latestUpdate?.tag !== latest.tag;
        updaterState.latestUpdate = latest;
        if (isNew) {
          updaterState.savedPath = "";
          if (updaterState.status === "saved") updaterState.status = "available";
        }
        if (
          updaterState.status !== "downloading" &&
          updaterState.status !== "installer" &&
          updaterState.status !== "saved"
        ) {
          updaterState.status = "available";
          updaterState.error = "";
          updaterState.percent = 0;
        }
        if (isNew) void notifyUpdateAvailable(latest);
        updaterState.lastMessage = `Update ${latest.version} is available.`;
        renderUpdatePill();
        refreshAccountUpdateCard();
        return { ok: true, message: updaterState.lastMessage };
      }
      updaterState.latestUpdate = null;
      updaterState.pendingInstallPermission = false;
      updaterState.savedPath = "";
      if (
        updaterState.status !== "downloading" &&
        updaterState.status !== "installer" &&
        updaterState.status !== "saved"
      ) {
        updaterState.status = "idle";
        updaterState.percent = 0;
      }
      updaterState.error = "";
      updaterState.lastMessage = `You're on the latest version (${updaterState.currentAppVersion || "dev"}).`;
      renderUpdatePill();
      refreshAccountUpdateCard();
      return { ok: true, message: updaterState.lastMessage };
    } catch {
      const message = "Couldn't check for updates. Check your connection and try again.";
      if (!silent) {
        updaterState.lastMessage = message;
        renderUpdatePill();
        refreshAccountUpdateCard();
      }
      return { ok: false, message };
    } finally {
      updaterState.checkPromise = null;
    }
  })();
  return updaterState.checkPromise;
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

async function startUpdateInstall() {
  const update = updaterState.latestUpdate;
  if (!update) return;
  if (!isNativeApp()) {
    window.open(update.apkUrl, "_blank", "noopener");
    return;
  }
  if (updaterState.status === "saved") {
    try {
      await AppUpdater.openDownloads();
    } catch {
      /* user can still open Files/Downloads manually */
    }
    return;
  }
  if (updaterState.status === "downloading") return;
  updaterState.status = "downloading";
  updaterState.percent = 0;
  updaterState.error = "";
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
      updaterState.pendingInstallPermission = true;
      updaterState.status = "permission";
    } else if (result?.status === "saved_to_downloads") {
      updaterState.savedPath = result.path || "";
      updaterState.status = "saved";
    } else {
      updaterState.status = "installer";
    }
  } catch (err) {
    const raw =
      err instanceof Error
        ? err.message
        : typeof err === "string"
          ? err
          : String((err as { message?: unknown })?.message || "");
    updaterState.error = /network|timeout|failed|download|http|incomplete/i.test(raw)
      ? "Download failed. Check your connection and try again."
      : "Couldn't install the update. Try again.";
    updaterState.status = "error";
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
  if (!state.session || document.hidden) return;
  if (updaterState.pendingInstallPermission && isNativeApp()) {
    if (await canInstallUpdates()) {
      updaterState.pendingInstallPermission = false;
      void startUpdateInstall();
      return;
    }
  }
  if (updaterState.status === "installer") {
    // The user may have backed out of the system installer without updating.
    updaterState.status = "available";
    updaterState.percent = 0;
    renderUpdatePill();
    refreshAccountUpdateCard();
  }
  if (updaterState.status !== "saved") void checkForAppUpdate(false, true);
}

export function startUpdaterPolling() {
  void checkForAppUpdate(false, true);
  if (updaterState.timer) window.clearInterval(updaterState.timer);
  updaterState.timer = window.setInterval(() => {
    if (state.session && !document.hidden) void checkForAppUpdate(false, true);
  }, 30 * 60 * 1000);
}

export function stopUpdaterPolling() {
  if (updaterState.timer) {
    window.clearInterval(updaterState.timer);
    updaterState.timer = undefined;
  }
}

export async function setupAppUpdater() {
  try {
    updaterState.dismissedTag = sessionStorage.getItem(UPDATE_DISMISSED_KEY);
  } catch {
    /* storage may be unavailable */
  }
  if (updaterState.listenersBound) return;
  updaterState.listenersBound = true;
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) void handleUpdaterResume();
  });
  if (!isNativeApp()) return;
  try {
    await AppUpdater.addListener("downloadProgress", (event) => {
      if (updaterState.status !== "downloading") return;
      const raw = Number(event?.percent);
      if (!Number.isFinite(raw)) return;
      updaterState.percent = Math.max(0, Math.min(100, Math.round(raw)));
      renderUpdatePill();
      refreshAccountUpdateCard();
    });
  } catch {
    /* progress events are optional */
  }
  try {
    await AppUpdater.addListener("installResult", (event) => {
      const status = event?.status;
      if (status === "confirm_required") {
        if (updaterState.status !== "downloading") updaterState.status = "installer";
      } else if (status === "saved_to_downloads") {
        updaterState.savedPath = event.path || "";
        updaterState.status = "saved";
      } else if (status === "cancelled") {
        if (updaterState.status === "installer") updaterState.status = "available";
      } else if (status === "failed") {
        updaterState.status = "error";
        updaterState.error = "The system installer didn't finish. Try again.";
      } else if (status === "success") {
        void checkForAppUpdate(true, true);
      }
      renderUpdatePill();
      refreshAccountUpdateCard();
    });
  } catch {
    /* install result events are optional */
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
    if (state.tab === "account") refreshAccountUpdateCard();
  });
}

setUpdateInstallHandler(() => {
  void startUpdateInstall();
});
