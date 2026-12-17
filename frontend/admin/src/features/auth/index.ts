import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { ALLOWED_DOMAIN, DISALLOWED_MESSAGE, NATIVE_AUTH_REDIRECT } from "../../config";
import { setFlash } from "../../lib/dom";
import { isNativeApp } from "../../lib/platform";
import { supabase } from "../../lib/supabase";
import { renderAcceptInvite, renderLogin, renderMain } from "../../router";
import { state } from "../../state";

let loginBusy = false;
let nativeAuthReady = false;
const pendingNativeUrls: string[] = [];
const handledAuthUrls = new Set<string>();
const handledAuthCodes = new Set<string>();

export function isAllowedEmail(email: unknown): boolean {
  const e = String(email ?? "").trim().toLowerCase();
  const at = e.lastIndexOf("@");
  return at > 0 && at === e.indexOf("@") && e.slice(at + 1) === ALLOWED_DOMAIN;
}

export function markNativeAuthReady() {
  nativeAuthReady = true;
  flushPendingNativeUrls();
}

function authErrorMessage(err: unknown): string {
  const msg = err instanceof Error ? err.message : typeof err === "string" ? err : "";
  if (/access_denied|cancel|closed|popup/i.test(msg)) {
    return "Google sign in was cancelled. Try again when you are ready.";
  }
  return "Could not start Google sign in. Check your connection and try again.";
}

function handleAuthFailure(message: string) {
  setFlash("err", message);
  state.profile = null;
  state.lastRenderedTab = null;
  state.session = null;
  if (state.pendingInviteToken) {
    state.inviteFlow = true;
    void renderAcceptInvite(state.pendingInviteToken);
  } else {
    state.inviteFlow = false;
    renderLogin();
  }
}

export async function startGoogleSignIn(): Promise<boolean> {
  if (loginBusy) return false;
  loginBusy = true;
  try {
    const native = isNativeApp();
    const redirectTo = native ? NATIVE_AUTH_REDIRECT : `${location.origin}${location.pathname}`;
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo,
        skipBrowserRedirect: native,
        // hd is only a chooser hint; the database and API enforce the domain.
        queryParams: { hd: ALLOWED_DOMAIN, prompt: "select_account" },
      },
    });
    if (error) throw error;
    if (native) {
      if (!data?.url) throw new Error("No OAuth URL returned");
      const { Browser } = await import("@capacitor/browser");
      await Browser.open({ url: data.url });
    }
    return true;
  } catch (err) {
    setFlash("err", authErrorMessage(err));
    return false;
  } finally {
    loginBusy = false;
  }
}

async function handleAuthCallbackUrl(raw: string): Promise<void> {
  if (handledAuthUrls.has(raw)) return;
  handledAuthUrls.add(raw);
  if (isNativeApp()) {
    try {
      const { Browser } = await import("@capacitor/browser");
      await Browser.close();
    } catch {
      /* tab may already be closed */
    }
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return;
  }
  const err = url.searchParams.get("error_description") || url.searchParams.get("error");
  if (err) {
    const message = /access_denied|denied|cancel/i.test(err)
      ? "Google sign in was cancelled."
      : "Google sign in failed. Please try again.";
    handleAuthFailure(message);
    return;
  }
  const code = url.searchParams.get("code");
  if (!code || handledAuthCodes.has(code)) return;
  handledAuthCodes.add(code);
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    handleAuthFailure("Google sign in could not be completed. Please try again.");
  }
  // Success is handled by onAuthStateChange (SIGNED_IN).
}

function dispatchNativeUrl(url: string) {
  if (!nativeAuthReady) {
    pendingNativeUrls.push(url);
    return;
  }
  void handleAuthCallbackUrl(url);
}

export async function setupNativeAuth() {
  if (!isNativeApp()) return;
  try {
    const { App } = await import("@capacitor/app");
    await App.addListener("appUrlOpen", (ev) => {
      if (ev?.url && ev.url.startsWith("in.rbu.eiadmin://")) dispatchNativeUrl(ev.url);
    });
    const launch = await App.getLaunchUrl();
    if (launch?.url && launch.url.startsWith("in.rbu.eiadmin://")) dispatchNativeUrl(launch.url);
  } catch {
    /* deep links unavailable (web preview) */
  }
}

export function flushPendingNativeUrls() {
  const queued = pendingNativeUrls.splice(0);
  for (const url of queued) void handleAuthCallbackUrl(url);
}

export function onAuthEvent(event: AuthChangeEvent, s: Session | null) {
  // init() already renders the screen for the initial session.
  if (event === "INITIAL_SESSION") return;
  if (event === "TOKEN_REFRESHED" && s && state.profile && state.session?.user.id === s.user.id) {
    state.session = s;
    return;
  }
  if (s && !isAllowedEmail(s.user.email)) {
    state.session = null;
    state.profile = null;
    state.lastRenderedTab = null;
    setFlash("err", DISALLOWED_MESSAGE);
    // Defer auth calls out of the listener: calling Supabase methods while
    // the auth lock is still held inside onAuthStateChange can deadlock.
    window.setTimeout(() => {
      void supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
    }, 0);
    if (state.inviteFlow && state.pendingInviteToken) void renderAcceptInvite(state.pendingInviteToken);
    else renderLogin();
    return;
  }
  state.session = s;
  if (event === "SIGNED_OUT") {
    state.profile = null;
    state.lastRenderedTab = null;
    if (!state.inviteFlow) renderLogin();
    return;
  }
  if (state.inviteFlow) {
    if (s && state.pendingInviteToken) void renderAcceptInvite(state.pendingInviteToken);
    return;
  }
  if (s) {
    state.profile = null;
    void renderMain();
  }
}

export function cleanAuthUrl() {
  try {
    const url = new URL(location.href);
    let changed = false;
    for (const key of ["code", "error", "error_code", "error_description", "state"]) {
      if (url.searchParams.has(key)) {
        url.searchParams.delete(key);
        changed = true;
      }
    }
    if (changed) history.replaceState(null, "", url.pathname + url.search + url.hash);
  } catch {
    /* ignore malformed URLs */
  }
}
