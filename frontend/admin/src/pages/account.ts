import { avatarContent, bindAvatarFallback } from "../components/ui/avatar";
import { checkForAppUpdate, getCurrentAppVersion, refreshAccountUpdateCard } from "../features/updater";
import { api } from "../lib/api";
import { esc, flashHtml, setBusy, setFlash, viewEl } from "../lib/dom";
import { isNativeApp } from "../lib/platform";
import { supabase } from "../lib/supabase";
import { renderMain } from "../router";
import { state } from "../state";
import type { Profile } from "../types";

function roleBlurb(role: string): string {
  if (role === "owner") return "Full access to approvals, publishing, accounts, invites and the audit log.";
  if (role === "admin") return "Can submit events, team profiles and candidates for owner approval.";
  return "Signed in, but an owner still needs to grant admin access.";
}

export function renderAccount() {
  const p = state.profile!;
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
      <p class="muted formcard__lead" id="app-version-line">EI Admin <b>${esc(getCurrentAppVersion() || "dev")}</b> · ${isNativeApp() ? "Android app" : "Web admin"}</p>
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
        state.profile = { ...state.profile!, ...res.body.data };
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
    state.flash = null;
    await supabase.auth.signOut({ scope: "local" });
    state.profile = null;
    state.lastRenderedTab = null;
    state.tab = "submit";
  });
}
