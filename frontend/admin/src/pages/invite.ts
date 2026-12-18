import { PENDING_INVITE_KEY } from "../config";
import { renderTop } from "../components/layout/topbar";
import { googleIcon } from "../components/ui/icons";
import { signInWithGoogleCredential, startGoogleSignIn } from "../features/auth";
import { canUseGoogleGis, mountGoogleGisButton } from "../features/auth/gis";
import { api } from "../lib/api";
import { esc, flashHtml, setBusy, setFlash, viewEl } from "../lib/dom";
import { supabase } from "../lib/supabase";
import { renderMain } from "../router";
import { state } from "../state";

async function acceptInviteWithToken(token: string): Promise<boolean> {
  const res = await api<{ error?: string }>("/auth/accept-invite", "POST", { token });
  if (res.status === 200) {
    setFlash("ok", "Invite accepted. Welcome aboard!");
    state.profile = null;
    state.lastRenderedTab = null;
    state.pendingInviteToken = null;
    state.inviteFlow = false;
    try {
      localStorage.removeItem(PENDING_INVITE_KEY);
    } catch {
      /* storage may be unavailable */
    }
    history.replaceState(null, "", location.pathname);
    await renderMain();
    return true;
  }
  setFlash("err", res.body.error || "Could not accept this invite");
  return false;
}

function dismissInvite() {
  state.pendingInviteToken = null;
  state.inviteFlow = false;
  state.flash = null;
  try {
    localStorage.removeItem(PENDING_INVITE_KEY);
  } catch {
    /* storage may be unavailable */
  }
  history.replaceState(null, "", location.pathname);
  void renderMain();
}

export async function renderAcceptInvite(token: string) {
  document.documentElement.classList.add("is-auth");
  state.pendingInviteToken = token;
  state.inviteFlow = true;
  try {
    localStorage.setItem(PENDING_INVITE_KEY, token);
  } catch {
    /* storage may be unavailable */
  }
  renderTop();
  document.documentElement.classList.remove("is-ready");
  if (state.session) {
    viewEl().innerHTML = `
      <div class="login login--single">
        <div class="login__intro">
          <img class="login__mark" src="/mark-round.svg" width="60" height="60" alt="" />
          <span class="eyebrow">Engineering India · RBU Nagpur</span>
          <h1>Accept your invite</h1>${flashHtml()}
          <p class="muted">Signed in as <b>${esc(state.session.user.email || "")}</b>.</p>
        </div>
        <div class="login__form">
          <form id="accept-signed-form" novalidate>
            <button class="btn btn--lg" id="accept-btn" type="submit">Accept invite</button>
          </form>
          <button class="btn btn--ghost" id="accept-switch" type="button">Use a different account</button>
          <button class="btn btn--ghost" id="accept-later" type="button">Not now</button>
        </div>
      </div>`;
    document.getElementById("accept-later")?.addEventListener("click", dismissInvite);
    document.getElementById("accept-signed-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("accept-btn") as HTMLButtonElement | null;
      if (btn?.disabled) return;
      setBusy(btn, true, "Accepting…");
      const ok = await acceptInviteWithToken(token);
      if (!ok) await renderAcceptInvite(token);
    });
    document.getElementById("accept-switch")?.addEventListener("click", async (ev) => {
      const btn = ev.currentTarget as HTMLButtonElement;
      setBusy(btn, true, "Signing out…");
      state.flash = null;
      state.session = null;
      state.profile = null;
      try {
        await supabase.auth.signOut({ scope: "local" });
      } catch {
        /* ignore */
      }
      await renderAcceptInvite(token);
    });
    return;
  }
  viewEl().innerHTML = `
    <div class="login login--single">
      <div class="login__intro">
        <img class="login__mark" src="/mark-round.svg" width="60" height="60" alt="" />
        <span class="eyebrow">Engineering India · RBU Nagpur</span>
        <h1>Accept your invite</h1>${flashHtml()}
        <p class="muted">Sign in with Google to accept the invite.</p>
      </div>
      <div class="login__form">
        <div class="google-signin" id="accept-google-slot">
          <button class="btn btn--lg btn--google" id="accept-google" type="button">
            ${googleIcon()}<span>Continue with Google</span>
          </button>
        </div>
        <button class="btn btn--ghost" id="accept-later" type="button">Not now</button>
      </div>
    </div>`;
  document.getElementById("accept-later")?.addEventListener("click", dismissInvite);
  const slot = document.getElementById("accept-google-slot");
  const btn = document.getElementById("accept-google") as HTMLButtonElement | null;
  let busy = false;
  btn?.addEventListener("click", async () => {
    if (busy || btn.disabled) return;
    busy = true;
    setBusy(btn, true, "Opening Google…");
    const started = await startGoogleSignIn();
    busy = false;
    if (!started) {
      await renderAcceptInvite(token);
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
