import { googleIcon } from "../components/ui/icons";
import { renderTop } from "../components/layout/topbar";
import { app, flashHtml, setBusy } from "../lib/dom";
import { renderAcceptInvite } from "../router";
import { state } from "../state";
import { signInWithGoogleCredential, startGoogleSignIn } from "../features/auth";
import { canUseGoogleGis, mountGoogleGisButton } from "../features/auth/gis";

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
        <div class="google-signin" id="google-signin-slot">
          <button class="btn btn--lg btn--google" id="google-signin" type="button">
            ${googleIcon()}<span>Continue with Google</span>
          </button>
        </div>
      </div>
    </div>`;
  const slot = document.getElementById("google-signin-slot");
  const btn = document.getElementById("google-signin") as HTMLButtonElement | null;
  let busy = false;

  btn?.addEventListener("click", async () => {
    if (busy || btn.disabled) return;
    busy = true;
    setBusy(btn, true, "Opening Google…");
    const started = await startGoogleSignIn();
    busy = false;
    if (!started) {
      if (state.pendingInviteToken) {
        state.inviteFlow = true;
        await renderAcceptInvite(state.pendingInviteToken);
      } else {
        renderLogin();
      }
      return;
    }
    if (btn.isConnected) setBusy(btn, false);
  });

  if (slot && btn && canUseGoogleGis()) {
    void mountGoogleGisButton({
      slot,
      fallback: btn,
      isBusy: () => busy,
      onCredential: (credential, nonce) => {
        busy = true;
        void signInWithGoogleCredential(credential, nonce).then(() => {
          busy = false;
        });
      },
      onInvalidCredential: () => {
        if (btn.isConnected) setBusy(btn, false);
      },
    });
  }
}
