import { CapacitorHttp, registerPlugin } from "@capacitor/core";
import {
  APP_RELEASE_PREFIX,
  APP_RELEASE_REPO,
  APP_RELEASES_API,
  UPDATE_CACHE_KEY,
  UPDATE_CACHE_MS,
  UPDATE_DISMISSED_KEY,
  UPDATE_NOTIFIED_KEY,
} from "../../config";
import { esc } from "../../lib/dom";
import { isNativeApp } from "../../lib/platform";
import { state } from "../../state";
import type { AppUpdate, GitHubRelease, GitHubReleaseAsset, UpdaterStatus } from "../../types";
import { ensureLocalNotifications } from "../notifications/local";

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

export function getCurrentAppVersion(): string {
  return currentAppVersion;
}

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

export async function checkForAppUpdate(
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
  if (!isNativeApp() || !state.session || !state.profile || !latestUpdate) return false;
  if (state.tab === "account") return false;
  if (updateDismissedTag === latestUpdate.tag) return false;
  return true;
}

export function renderUpdatePill() {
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

export function refreshAccountUpdateCard() {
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
  if (!state.session || document.hidden) return;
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

export function startUpdaterPolling() {
  void checkForAppUpdate(false, true);
  if (updateTimer) window.clearInterval(updateTimer);
  updateTimer = window.setInterval(() => {
    if (state.session && !document.hidden) void checkForAppUpdate(false, true);
  }, 30 * 60 * 1000);
}

export function stopUpdaterPolling() {
  if (updateTimer) {
    window.clearInterval(updateTimer);
    updateTimer = undefined;
  }
}

export async function setupAppUpdater() {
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
    if (state.tab === "account") refreshAccountUpdateCard();
  });
}
