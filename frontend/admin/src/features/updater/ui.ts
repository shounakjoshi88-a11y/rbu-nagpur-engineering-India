import { UPDATE_DISMISSED_KEY } from "../../config";
import { esc } from "../../lib/dom";
import { isNativeApp } from "../../lib/platform";
import { state } from "../../state";
import type { AppUpdate } from "../../types";
import { updaterState } from "./state";

let installHandler: () => void = () => {};

export function setUpdateInstallHandler(handler: () => void) {
  installHandler = handler;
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
  if (!isNativeApp() || !state.session || !state.profile || !updaterState.latestUpdate) return false;
  if (state.tab === "account") return false;
  if (updaterState.dismissedTag === updaterState.latestUpdate.tag) return false;
  return true;
}

export function renderUpdatePill() {
  if (!updaterState.pillEl) updaterState.pillEl = document.getElementById("update-pill");
  const el = updaterState.pillEl;
  if (!el) return;
  const update = updaterState.latestUpdate;
  const show = updatePillVisible() && update !== null;
  el.hidden = !show;
  document.documentElement.classList.toggle("has-update-pill", show);
  if (!show || !update) {
    el.innerHTML = "";
    return;
  }
  const updatePercent = updaterState.percent;
  let title = `Update ${update.version} available`;
  let sub = "Download and install the latest version.";
  let actionLabel = "Install";
  let disabled = false;
  if (updaterState.status === "downloading") {
    title = `Downloading ${updatePercent}%`;
    sub = `EI Admin ${update.version}`;
    actionLabel = `${updatePercent}%`;
    disabled = true;
  } else if (updaterState.status === "permission") {
    title = "Allow app installs";
    sub = 'Turn on "Install unknown apps", then come back.';
    actionLabel = "Settings";
  } else if (updaterState.status === "installer") {
    title = "Finish installing";
    sub = "Confirm in the installer, then reopen EI Admin.";
    actionLabel = "Installer";
    disabled = true;
  } else if (updaterState.status === "saved") {
    title = "Update saved to Downloads";
    sub = `Open ${updaterState.savedPath || "the APK"} from Files or Downloads to install.`;
    actionLabel = "Downloads";
  } else if (updaterState.status === "error") {
    title = "Update needs another try";
    sub = updaterState.error || "Check your connection and try again.";
    actionLabel = "Retry";
  }
  el.innerHTML = `
    <span class="updatepill__badge" aria-hidden="true">${downloadIconSvg()}</span>
    <span class="updatepill__text"><b>${esc(title)}</b><small>${esc(sub)}</small></span>
    <button class="updatepill__btn" type="button" data-update-action="install" ${disabled ? "disabled" : ""}>${esc(actionLabel)}</button>
    <button class="updatepill__close" type="button" aria-label="Dismiss update" data-update-action="dismiss">${closeIconSvg()}</button>
    ${updaterState.status === "downloading" ? `<span class="updatepill__bar" aria-hidden="true"><i style="width:${updatePercent}%"></i></span>` : ""}`;
  el.querySelector<HTMLButtonElement>('[data-update-action="install"]')?.addEventListener("click", () => {
    installHandler();
  });
  el.querySelector<HTMLButtonElement>('[data-update-action="dismiss"]')?.addEventListener("click", () => {
    if (updaterState.latestUpdate) {
      updaterState.dismissedTag = updaterState.latestUpdate.tag;
      try {
        sessionStorage.setItem(UPDATE_DISMISSED_KEY, updaterState.latestUpdate.tag);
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
  const updatePercent = updaterState.percent;
  let statusLine = "";
  let actionLabel = isNativeApp() ? "Download and install" : "Download APK";
  let disabled = false;
  if (updaterState.status === "downloading") {
    statusLine = `Downloading ${updatePercent}%...`;
    actionLabel = `Downloading ${updatePercent}%`;
    disabled = true;
  } else if (updaterState.status === "permission") {
    statusLine =
      'Turn on "Install unknown apps" for EI Admin, then come back. The download continues when you return.';
    actionLabel = isNativeApp() ? "Open install settings" : "Download APK";
  } else if (updaterState.status === "installer") {
    statusLine = "Installer opened. Confirm the update there, then reopen EI Admin.";
    actionLabel = "Installer opened";
    disabled = true;
  } else if (updaterState.status === "saved") {
    statusLine = `Saved to ${updaterState.savedPath || "Downloads"}. Open it from Files or Downloads to finish the update; your sign-in is kept.`;
    actionLabel = "Open Downloads";
  } else if (updaterState.status === "error") {
    statusLine = updaterState.error || "Couldn't install the update. Try again.";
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
      updaterState.status === "downloading"
        ? `<div class="updatecard__progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${updatePercent}"><i style="width:${updatePercent}%"></i></div>`
        : ""
    }
    ${
      statusLine
        ? `<p class="updatecard__note${updaterState.status === "error" ? " updatecard__note--err" : ""}" role="status">${esc(statusLine)}</p>`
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
    versionLine.innerHTML = `EI Admin <b>${esc(updaterState.currentAppVersion || "dev")}</b> · ${isNativeApp() ? "Android app" : "Web admin"}`;
  }
  const body = document.getElementById("app-update-body");
  if (!body) return;
  if (updaterState.latestUpdate) {
    body.innerHTML = updateActionMarkup(updaterState.latestUpdate);
    body.querySelector<HTMLButtonElement>("#update-install-btn")?.addEventListener("click", () => {
      installHandler();
    });
    return;
  }
  const message = updaterState.lastMessage
    ? updaterState.lastMessage
    : updaterState.checkedOnce
      ? `You're on the latest version (${updaterState.currentAppVersion || "dev"}).`
      : "Update checks run automatically when you open EI Admin.";
  body.innerHTML = `<p class="updatecard__note" role="status">${esc(message)}</p>`;
}
