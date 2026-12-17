import type { ImageBudget } from "./types";
import { canvasBlob, drawScaled } from "./canvas";

export async function encodeBudgeted(
  canvas: HTMLCanvasElement,
  startQuality: number,
  minQuality: number,
  softBytes: number,
): Promise<Blob> {
  // Prefer WebP (smaller at the same visual quality). Android WebView 26+
  // supports WebP encoding; Safari 14+ does too. JPEG is the fallback.
  const types: Array<{ type: string; ext: "webp" | "jpg"; q: number }> = [
    { type: "image/webp", ext: "webp", q: startQuality },
    { type: "image/jpeg", ext: "jpg", q: Math.min(0.9, startQuality + 0.03) },
  ];
  let best: { blob: Blob; ext: "webp" | "jpg" } | null = null;

  for (const choice of types) {
    let q = choice.q;
    let last: Blob | null = null;
    // Quality ladder: at most four encodes; stop as soon as we are under the
    // soft ceiling. If even the floor is heavy, try a smaller canvas.
    for (let i = 0; i < 4; i++) {
      const blob = await canvasBlob(canvas, choice.type, q);
      if (!blob || blob.size === 0) break;
      // Some browsers silently return PNG when asked for WebP/JPEG; only
      // accept the requested format.
      if (!blob.type.startsWith(choice.type)) break;
      last = blob;
      if (blob.size <= softBytes) break;
      q = Math.max(minQuality, q - 0.07);
    }
    if (last && (!best || last.size < best.blob.size)) {
      best = { blob: last, ext: choice.ext };
      // WebP worked and is already comfortably small: skip the JPEG pass.
      if (choice.ext === "webp" && last.size <= softBytes) break;
    }
  }
  if (!best) throw new Error("Could not encode this image. Try a JPEG or PNG photo.");
  return best.blob;
}

/** Downscale the canvas once more when a noisy photo is still over budget. */
export async function shrinkIfNeeded(
  canvas: HTMLCanvasElement,
  blob: Blob,
  budget: ImageBudget,
  minQuality: number,
): Promise<{ blob: Blob; canvas: HTMLCanvasElement }> {
  if (blob.size <= budget.softBytes * 1.35) return { blob, canvas };
  const w = Math.round(canvas.width * 0.82);
  const h = Math.round(canvas.height * 0.82);
  if (w < 320 || h < 320) return { blob, canvas };
  const shrunk = drawScaled(canvas, 0, 0, canvas.width, canvas.height, w, h);
  const next = await encodeBudgeted(shrunk, Math.min(0.78, budget.startQuality), minQuality, budget.softBytes);
  return next.size < blob.size ? { blob: next, canvas: shrunk } : { blob, canvas };
}
