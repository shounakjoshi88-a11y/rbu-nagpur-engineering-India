import { API_URL } from "../../config";
import { api } from "../../lib/api";
import { app, flashHtml, prefersReduced, setFlash, viewEl } from "../../lib/dom";
import { supabase } from "../../lib/supabase";
import { registerRouter } from "../../router";
import { state } from "../../state";
import type { Profile, Tab } from "../../types";
import { renderTop } from "./topbar";
import { renderUpdatePill } from "../../features/updater";
import { refreshNotifBadge } from "../../features/notifications";
import { renderLogin } from "../../pages/login";
import { renderAcceptInvite } from "../../pages/invite";
import { renderSubmit } from "../../pages/submit";
import { renderMine } from "../../pages/mine";
import { renderNotifications } from "../../pages/notifications";
import { renderAccount } from "../../pages/account";
import { renderApprovals } from "../../pages/approvals";
import { renderUsers } from "../../pages/users";
import { renderAudit } from "../../pages/audit";

async function renderMain() {
  document.documentElement.classList.remove("is-auth");
  renderTop();
  renderUpdatePill();
  if (!state.session) {
    state.lastRenderedTab = null;
    renderLogin();
    return;
  }
  if (!state.profile) {
    let r: { status: number; body: { data?: Profile; error?: string } };
    try {
      r = await api<{ data?: Profile; error?: string }>("/me");
    } catch {
      setFlash("err", `Signed in, but cannot reach the backend API at ${API_URL}. Is it running?`);
      renderLogin();
      return;
    }
    if (r.status === 401 || r.status === 403) {
      setFlash("err", r.body.error || "You do not have access to this application.");
      state.session = null;
      state.profile = null;
      state.lastRenderedTab = null;
      void supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
      if (!state.inviteFlow) renderLogin();
      return;
    }
    if (r.status !== 200 || !r.body.data) {
      setFlash("err", r.body.error || "Could not load your profile. Ask the owner to check your account.");
      viewEl().innerHTML = `<h1>Admin panel</h1>${flashHtml()}`;
      return;
    }
    state.profile = r.body.data;
    renderTop();
  }
  const isOwner = state.profile.role === "owner";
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
  if (!tabs.some((t) => t.id === state.tab)) state.tab = "submit";
  const switching = state.lastRenderedTab !== null && state.lastRenderedTab !== state.tab;
  state.lastRenderedTab = state.tab;
  const token = ++state.tabRender;

  const shell = `<nav class="tabs" aria-label="Admin sections">
    ${tabs.map((t) => `<button class="tab" data-tab="${t.id}" ${state.tab === t.id ? 'aria-current="page"' : ""} type="button">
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
      if (state.tab === next) {
        if (window.scrollY > 120) window.scrollTo({ top: 0, behavior: prefersReduced() ? "auto" : "smooth" });
        return;
      }
      state.tab = next;
      state.flash = null;
      void renderMain();
    });
  });

  try {
    await renderTab(token);
  } catch {
    if (token !== state.tabRender) return;
    viewEl().innerHTML = `<div class="card emptycard"><span class="emptycard__icon"><svg width="26" height="26" aria-hidden="true"><use href="/icons.svg#alert-circle"></use></svg></span><h2>Couldn’t load this page</h2><p class="muted">Check your connection and try again.</p>
      <div class="btnrow" style="justify-content:center"><button class="btn" id="retry" type="button"><svg width="16" height="16" aria-hidden="true"><use href="/icons.svg#refresh-cw"></use></svg>Try again</button></div></div>`;
    document.getElementById("retry")?.addEventListener("click", () => void renderMain());
    return;
  }
  if (token !== state.tabRender) return;
  // Refresh the notification tab dot after the view has rendered.
  void refreshNotifBadge();
  renderUpdatePill();
  if (switching) window.scrollTo({ top: 0, behavior: prefersReduced() ? "auto" : "smooth" });
}

async function renderTab(token: number) {
  if (state.tab === "submit") renderSubmit();
  else if (state.tab === "mine") await renderMine(token);
  else if (state.tab === "notifications") await renderNotifications(token);
  else if (state.tab === "account") renderAccount();
  else if (state.tab === "approvals") await renderApprovals(token);
  else if (state.tab === "users") await renderUsers(token);
  else if (state.tab === "audit") await renderAudit(token);
}

registerRouter({ main: renderMain, login: renderLogin, invite: renderAcceptInvite });
