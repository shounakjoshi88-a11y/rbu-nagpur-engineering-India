import { DISALLOWED_MESSAGE, PENDING_INVITE_KEY } from "./config";
import { setFlash } from "./lib/dom";
import { supabase } from "./lib/supabase";
import { renderAcceptInvite, renderMain } from "./router";
import { state } from "./state";
import {
  cleanAuthUrl,
  isAllowedEmail,
  markNativeAuthReady,
  onAuthEvent,
  setupNativeAuth,
} from "./features/auth";
import { finishBoot, startBootProgress } from "./features/boot/progress";
import { setupAppUpdater } from "./features/updater";
// Imported for its side effect: registers the shell renderers in the router.
import "./components/layout/shell";

async function init() {
  startBootProgress();
  const hashToken = (location.hash.match(/accept-invite=([a-fA-F0-9]+)/) || [])[1];
  try {
    state.pendingInviteToken = hashToken || localStorage.getItem(PENDING_INVITE_KEY);
  } catch {
    state.pendingInviteToken = hashToken || null;
  }
  if (hashToken) {
    try {
      localStorage.setItem(PENDING_INVITE_KEY, hashToken);
    } catch {
      /* storage may be unavailable */
    }
  }
  state.inviteFlow = Boolean(state.pendingInviteToken);
  void setupNativeAuth();
  void setupAppUpdater();

  const { data, error } = await supabase.auth.getSession();
  const params = new URLSearchParams(location.search);
  const callbackError = params.get("error_description") || params.get("error");
  if (callbackError) {
    const message = /access_denied|denied|cancel/i.test(callbackError)
      ? "Google sign in was cancelled."
      : "Google sign in failed. Please try again.";
    setFlash("err", message);
  } else if (error) {
    setFlash("err", "Google sign in could not be completed. Please try again.");
    void supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
  }
  cleanAuthUrl();
  state.session = data.session;
  if (state.session && !isAllowedEmail(state.session.user.email)) {
    state.session = null;
    state.profile = null;
    setFlash("err", DISALLOWED_MESSAGE);
    try {
      await supabase.auth.signOut({ scope: "local" });
    } catch {
      /* ignore */
    }
  }
  supabase.auth.onAuthStateChange((event, s) => {
    void onAuthEvent(event, s);
  });
  try {
    document.documentElement.classList.remove("is-ready");
    if (state.pendingInviteToken) {
      await renderAcceptInvite(state.pendingInviteToken);
      return;
    }
    await renderMain();
  } finally {
    finishBoot();
    markNativeAuthReady();
  }
}

void init();
