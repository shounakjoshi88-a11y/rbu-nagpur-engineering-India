import { mountPaperDash, type PaperDashHandle } from "./index";

// Paper Dash is mounted at module evaluation so the first boot frame already
// shows the boat sailing instead of Paper Dash's built-in demo loop.
const paperDash: PaperDashHandle | null = (() => {
  const canvas = document.getElementById("boot-canvas") as HTMLCanvasElement | null;
  const title = document.getElementById("boot-title");
  const line = document.getElementById("boot-line");
  const pct = document.getElementById("boot-pct");
  if (!canvas || !title || !line || !pct) return null;
  try {
    const dash = mountPaperDash(canvas, { title, line, pct });
    dash.set(0);
    return dash;
  } catch {
    return null;
  }
})();

let bootFinished = false;
let bootProgressTimer = 0;
let bootProgressValue = 0;

function setBootProgress(value: number) {
  const next = Math.min(100, Math.max(bootProgressValue, value));
  bootProgressValue = next;
  paperDash?.set(next);
}

export function startBootProgress() {
  if (bootProgressTimer) return;
  setBootProgress(7);
  bootProgressTimer = window.setInterval(() => {
    // Ease toward 92% while the session and first view load; finishBoot()
    // sends the boat the last stretch to the island before the fade.
    const gap = 92 - bootProgressValue;
    if (gap <= 0.4) return;
    setBootProgress(bootProgressValue + Math.max(0.6, gap * 0.085));
  }, 105);
}

export function finishBoot() {
  if (bootFinished) return;
  bootFinished = true;

  const reveal = () => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        document.documentElement.classList.remove("is-booting");
        document.documentElement.classList.add("is-ready");
        (window as unknown as { __EI_READY__: boolean }).__EI_READY__ = true;
        // Native shell starts with light system-bar icons on the dark boot
        // stage; flip to the paper palette as the app fades in.
        try {
          (window as unknown as { EIBoot?: { setPaperUi?: () => void } }).EIBoot?.setPaperUi?.();
        } catch {
          /* browser PWA: no native bridge */
        }
        // Let the last frame (paper confetti) stay painted through the fade,
        // then stop the canvas loop so nothing burns battery behind the app.
        if (paperDash) window.setTimeout(() => paperDash.stop(), 1000);
      });
    });
  };

  // Boat reaches the island and pops the paper confetti before the handoff.
  const land = () => {
    window.clearInterval(bootProgressTimer);
    bootProgressTimer = 0;
    if (!paperDash) {
      setBootProgress(100);
      window.setTimeout(reveal, 240);
      return;
    }
    let landed = false;
    const onDone = () => {
      if (landed) return;
      landed = true;
      window.removeEventListener("paperdash:done", onDone);
      window.setTimeout(reveal, 320);
    };
    window.addEventListener("paperdash:done", onDone);
    setBootProgress(100);
    // Failsafe: if rAF is throttled (hidden tab / low-power webview), still
    // reveal the app instead of sitting on the boot stage.
    window.setTimeout(onDone, 1600);
  };

  // Wait briefly for the webfonts so the first painted screen never swaps
  // typography under the boat. A short cap keeps slow networks snappy.
  const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
  if (fonts?.ready) {
    void Promise.race([fonts.ready, new Promise<void>((resolve) => setTimeout(resolve, 450))]).then(land, land);
  } else {
    window.setTimeout(land, 60);
  }
}
