import { BELL_SVG } from "../ui/icons";
import { avatarContent, bindAvatarFallback } from "../ui/avatar";
import { topActions } from "../../lib/dom";
import { renderMain } from "../../router";
import { state } from "../../state";
import { hideHeadsUp, startNotifPolling, stopNotifPolling } from "../../features/notifications";
import { renderUpdatePill, startUpdaterPolling, stopUpdaterPolling } from "../../features/updater";

export function renderTop() {
  if (!state.session || !state.profile) {
    stopNotifPolling();
    stopUpdaterPolling();
    hideHeadsUp();
    topActions.innerHTML = "";
    renderUpdatePill();
    return;
  }
  topActions.innerHTML = `
    <button class="iconbtn" id="notif-btn" type="button" aria-label="Notifications">${BELL_SVG}<span class="iconbtn__badge" id="notif-badge" style="display:none">0</span></button>
    <button class="avatar" id="avatar-btn" type="button" aria-label="Account">${avatarContent(state.profile)}</button>`;
  bindAvatarFallback(topActions);
  document.getElementById("notif-btn")?.addEventListener("click", () => {
    state.tab = "notifications";
    state.flash = null;
    void renderMain();
  });
  document.getElementById("avatar-btn")?.addEventListener("click", () => {
    state.tab = "account";
    state.flash = null;
    void renderMain();
  });
  startNotifPolling();
  startUpdaterPolling();
  renderUpdatePill();
}
