import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { NATIVE_AUTH_REDIRECT } from "../../config";
import { setFlash } from "../../lib/dom";
import { isNativeApp } from "../../lib/platform";
import { supabase } from "../../lib/supabase";
import { renderAcceptInvite, renderLogin, renderMain } from "../../router";
import { state } from "../../state";
import { getNativeGoogleCredential } from "./google-credential";

let loginBusy = false;
let nativeAuthReady = false;
const pendingNativeUrls: string[] = [];
const handledAuthUrls = new Set<string>();
const handledAuthCodes = new Set<string>();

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

export function clearAuthErrorFlash() {
  if (state.flash?.kind === "err") state.flash = null;
}

export async function startGoogleSignIn(): Promise<boolean> {
  if (loginBusy) return false;
  loginBusy = true;
  try {
    const native = isNativeApp();
    if (native) {
      // Prefer the native Credential Manager sheet (Android 14+ system
      // chooser). Any unavailability falls through to the Custom Tab flow.
      const outcome = await getNativeGoogleCredential();
      if (outcome.status === "cancelled") {
        setFlash("err", "Google sign in was cancelled. Try again when you are ready.");
        return false;
      }
      if (outcome.status === "credential") {
        // signInWithGoogleCredential guards on loginBusy, held by this call.
        loginBusy = false;
        const exchanged = await signInWithGoogleCredential(outcome.token, outcome.nonce);
        loginBusy = true;
        return exchanged;
      }
    }
    const redirectTo = native ? NATIVE_AUTH_REDIRECT : `${location.origin}${location.pathname}`;
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo,
        skipBrowserRedirect: native,
        // Let the user choose any Google account; the API and database decide
        // whether the account is eligible.
        queryParams: { prompt: "select_account" },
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

export async function signInWithGoogleCredential(credential: string, nonce: string): Promise<boolean> {
  if (loginBusy) return false;
  loginBusy = true;
  try {
    const { error } = await supabase.auth.signInWithIdToken({
      provider: "google",
      token: credential,
      nonce,
    });
    if (error) {
      handleAuthFailure("Google sign in failed. Please try again.");
      return false;
    }
    clearAuthErrorFlash();
    return true;
  } catch {
    handleAuthFailure("Google sign in failed. Please try again.");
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
  state.session = s;
  if (event === "SIGNED_OUT") {
    state.profile = null;
    state.lastRenderedTab = null;
    if (!state.inviteFlow) renderLogin();
    return;
  }
  if (state.inviteFlow) {
    if (s) {
      clearAuthErrorFlash();
      if (state.pendingInviteToken) void renderAcceptInvite(state.pendingInviteToken);
    }
    return;
  }
  if (s) {
    clearAuthErrorFlash();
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
