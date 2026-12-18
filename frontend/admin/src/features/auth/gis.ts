import { GOOGLE_GIS_CLIENT_ID } from "../../config";
import { isNativeApp } from "../../lib/platform";

const GIS_SCRIPT_SRC = "https://accounts.google.com/gsi/client";
const GIS_LOAD_TIMEOUT_MS = 8000;
const GIS_BUTTON_MIN_WIDTH = 200;
const GIS_BUTTON_MAX_WIDTH = 400;

interface CredentialResponse {
  credential?: string;
  select_by?: string;
}

interface IdConfiguration {
  client_id: string;
  callback: (response: CredentialResponse) => void;
  nonce?: string;
  context?: "signin" | "signup" | "use";
  ux_mode?: "popup" | "redirect";
  auto_select?: boolean;
  cancel_on_tap_outside?: boolean;
  use_fedcm_for_button?: boolean;
}

interface ButtonConfiguration {
  type?: "standard" | "icon";
  theme?: "outline" | "filled_blue" | "filled_black";
  size?: "large" | "medium" | "small";
  text?: "signin_with" | "signup_with" | "continue_with" | "signin";
  shape?: "rectangular" | "pill" | "circle" | "square";
  logo_alignment?: "left" | "center";
  width?: number;
}

interface GoogleIdentity {
  initialize(config: IdConfiguration): void;
  renderButton(parent: HTMLElement, options: ButtonConfiguration): void;
  prompt?: () => void;
  cancel?: () => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleIdentity;
      };
    };
  }
}

let loadPromise: Promise<GoogleIdentity> | null = null;
let releaseActiveGis: (() => void) | null = null;

function gis(): GoogleIdentity | null {
  return window.google?.accounts?.id ?? null;
}

export function canUseGoogleGis(): boolean {
  return (
    !isNativeApp() &&
    Boolean(GOOGLE_GIS_CLIENT_ID) &&
    window.isSecureContext &&
    Boolean(window.crypto?.subtle)
  );
}

function randomNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Raw nonce for server verification plus its SHA-256 hash for Google. */
export async function createGoogleNonce(): Promise<{ nonce: string; hashedNonce: string }> {
  const nonce = randomNonce();
  return { nonce, hashedNonce: await sha256Hex(nonce) };
}

function loadGis(): Promise<GoogleIdentity> {
  const ready = gis();
  if (ready) return Promise.resolve(ready);
  if (loadPromise) return loadPromise;
  loadPromise = new Promise<GoogleIdentity>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = GIS_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.dataset.eiGis = "1";
    let settled = false;

    const cleanup = () => {
      window.clearTimeout(timer);
      script.removeEventListener("load", handleLoad);
      script.removeEventListener("error", handleError);
    };
    const fail = () => {
      if (settled) return;
      settled = true;
      cleanup();
      script.remove();
      loadPromise = null;
      reject(new Error("Google sign-in unavailable"));
    };
    const handleLoad = () => {
      if (settled) return;
      settled = true;
      cleanup();
      const api = gis();
      if (api) {
        resolve(api);
      } else {
        script.remove();
        loadPromise = null;
        reject(new Error("Google sign-in unavailable"));
      }
    };
    const handleError = () => fail();
    const timer = window.setTimeout(fail, GIS_LOAD_TIMEOUT_MS);
    script.addEventListener("load", handleLoad, { once: true });
    script.addEventListener("error", handleError, { once: true });
    document.head.appendChild(script);
  });
  return loadPromise;
}

export interface MountGoogleGisOptions {
  slot: HTMLElement;
  fallback: HTMLButtonElement;
  isBusy: () => boolean;
  onCredential: (credential: string, nonce: string) => void;
  onInvalidCredential: () => void;
}

export async function mountGoogleGisButton(opts: MountGoogleGisOptions): Promise<boolean> {
  if (!canUseGoogleGis()) return false;
  releaseActiveGis?.();
  releaseActiveGis = null;

  let api: GoogleIdentity;
  try {
    api = await loadGis();
  } catch {
    return false;
  }
  if (!opts.slot.isConnected || opts.isBusy()) return false;

  let nonce: string;
  let hashedNonce: string;
  try {
    ({ nonce, hashedNonce } = await createGoogleNonce());
  } catch {
    return false;
  }
  if (!opts.slot.isConnected || opts.isBusy()) return false;

  const host = document.createElement("div");
  host.className = "google-signin__gis";
  let lastWidth = 0;
  let closed = false;
  let previousAriaHidden: string | null = null;
  let previousTabIndex: string | null = null;
  let attached = false;

  const restoreFallback = () => {
    if (!attached) return;
    attached = false;
    opts.slot.classList.remove("google-signin--gis");
    if (previousAriaHidden === null) opts.fallback.removeAttribute("aria-hidden");
    else opts.fallback.setAttribute("aria-hidden", previousAriaHidden);
    if (previousTabIndex === null) opts.fallback.removeAttribute("tabindex");
    else opts.fallback.setAttribute("tabindex", previousTabIndex);
    host.remove();
  };
  const cleanup = () => {
    if (closed) return;
    closed = true;
    window.removeEventListener("resize", onResize);
    try {
      api.cancel?.();
    } catch {
      // No prompt is showing; nothing to cancel.
    }
    if (releaseActiveGis === cleanup) releaseActiveGis = null;
  };
  const showFallback = () => {
    cleanup();
    restoreFallback();
    if (opts.slot.isConnected) opts.slot.replaceChildren(opts.fallback);
  };
  const render = () => {
    if (!opts.slot.isConnected) {
      cleanup();
      return;
    }
    if (opts.isBusy()) return;
    const width = Math.max(
      GIS_BUTTON_MIN_WIDTH,
      Math.min(GIS_BUTTON_MAX_WIDTH, Math.floor(opts.slot.clientWidth || 320)),
    );
    if (width === lastWidth) return;
    lastWidth = width;
    host.replaceChildren();
    api.renderButton(host, {
      type: "standard",
      theme: "outline",
      size: "large",
      text: "continue_with",
      shape: "pill",
      logo_alignment: "left",
      width,
    });
  };
  const onResize = () => render();

  try {
    api.initialize({
      client_id: GOOGLE_GIS_CLIENT_ID,
      nonce: hashedNonce,
      context: "signin",
      ux_mode: "popup",
      auto_select: false,
      cancel_on_tap_outside: true,
      use_fedcm_for_button: true,
      callback: (response) => {
        const credential = typeof response?.credential === "string" ? response.credential : "";
        if (!credential) {
          showFallback();
          opts.onInvalidCredential();
          return;
        }
        cleanup();
        host.style.pointerEvents = "none";
        opts.onCredential(credential, nonce);
      },
    });
  } catch {
    return false;
  }

  previousAriaHidden = opts.fallback.getAttribute("aria-hidden");
  previousTabIndex = opts.fallback.getAttribute("tabindex");
  opts.fallback.setAttribute("aria-hidden", "true");
  opts.fallback.tabIndex = -1;
  opts.slot.classList.add("google-signin--gis");
  attached = true;
  opts.slot.appendChild(host);
  releaseActiveGis = cleanup;
  window.addEventListener("resize", onResize, { passive: true });
  try {
    render();
  } catch {
    showFallback();
    return false;
  }
  if (!host.childElementCount) {
    showFallback();
    return false;
  }
  if (typeof api.prompt === "function" && opts.slot.isConnected && !opts.isBusy()) {
    try {
      // No moment listener is passed: a skipped or dismissed prompt needs
      // no handling (the button stays available), a returned credential
      // arrives via the initialize callback, and the prompt moment status
      // methods are removed under FedCM.
      api.prompt();
    } catch {
      // One Tap is unavailable in this browser; the button flow still works.
    }
  }
  return true;
}
