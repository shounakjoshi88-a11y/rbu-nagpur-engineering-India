import { googleIcon } from "../components/ui/icons";
import { renderTop } from "../components/layout/topbar";
import { app, flashHtml, setBusy } from "../lib/dom";
import { renderAcceptInvite, renderMain } from "../router";
import { state } from "../state";
import { startGoogleSignIn } from "../features/auth";

export function renderLogin() {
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
      if (state.pendingInviteToken) {
        state.inviteFlow = true;
        await renderAcceptInvite(state.pendingInviteToken);
      } else {
        renderLogin();
      }
      return;
    }
    setBusy(btn, false);
  });
}
