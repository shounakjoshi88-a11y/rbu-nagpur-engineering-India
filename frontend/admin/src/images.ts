import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Client-side image pipeline for the admin app.
 *
 * Decode (EXIF-aware) -> optional square crop -> progressive high quality
 * downscale -> adaptive WebP budget -> parallel upload with one retry.
 *
 * The goal is the smallest file that still looks crisp on the public site:
 * events keep a 1600px long edge (the website displays them around 420px
 * wide, so 1600px covers 3x and detail zoom), team portraits max out at
 * 800px square. Quality steps down only when a file would otherwise be
 * heavy for a phone upload.
 */

export type ImageKind = "events" | "team";

export interface ProcessedImage {
  blob: Blob;
  thumb: Blob;
  width: number;
  height: number;
  originalBytes: number;
  originalWidth: number;
  originalHeight: number;
}

export interface ImageBudget {
  maxEdge: number;
  thumbEdge: number;
  startQuality: number;
  minQuality: number;
  /** Soft ceiling for the main image before reducing quality. */
  softBytes: number;
  /** Soft ceiling for the thumbnail. */
  thumbSoftBytes: number;
  square: boolean;
}

const BUDGETS: Record<ImageKind, ImageBudget> = {
  events: {
    maxEdge: 1600,
    thumbEdge: 480,
    startQuality: 0.84,
    minQuality: 0.66,
    softBytes: 520 * 1024,
    thumbSoftBytes: 95 * 1024,
    square: false,
  },
  team: {
    maxEdge: 800,
    thumbEdge: 240,
    startQuality: 0.84,
    minQuality: 0.68,
    softBytes: 260 * 1024,
    thumbSoftBytes: 45 * 1024,
    square: true,
  },
};

interface Decoded {
  src: CanvasImageSource;
  width: number;
  height: number;
  close: () => void;
}

function canvasBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob(resolve, type, quality);
    } catch {
      resolve(null);
    }
  });
}

async function decode(file: File): Promise<Decoded> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" } as ImageBitmapOptions);
      return {
        src: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        close: () => bitmap.close(),
      };
    } catch {
      /* Older WebViews or HEIC-in-Chrome: fall back to <img>. */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.decoding = "async";
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("The source image could not be decoded."));
      el.src = url;
    });
    return {
      src: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      close: () => URL.revokeObjectURL(url),
    };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/**
 * Draw a cropped source region into a target size using halving steps when the
 * reduction is larger than 2x. Browser bilinear scaling is good but at 4x+
 * reductions a single draw aliases; two or three halving passes stay sharp.
 */
function drawScaled(
  source: CanvasImageSource,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  tw: number,
  th: number,
): HTMLCanvasElement {
  let curW = Math.max(1, Math.round(sw));
  let curH = Math.max(1, Math.round(sh));
  let cur: CanvasImageSource = source;
  let curSx = sx;
  let curSy = sy;
  let curSw = sw;
  let curSh = sh;

  // First pass normalises the crop into an integral source canvas when we
  // exceed 2x reduction; this keeps fractional crop offsets out of the chain.
  const outW = Math.max(1, Math.round(tw));
  const outH = Math.max(1, Math.round(th));
  while (curW > outW * 2 && curH > outH * 2) {
    const nextW = Math.ceil(curW / 2);
    const nextH = Math.ceil(curH / 2);
    const step = makeCanvas(nextW, nextH);
    const ctx = step.getContext("2d");
    if (!ctx) break;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(cur, curSx, curSy, curSw, curSh, 0, 0, nextW, nextH);
    cur = step;
    curSx = 0;
    curSy = 0;
    curSw = nextW;
    curSh = nextH;
    curW = nextW;
    curH = nextH;
  }

  const canvas = makeCanvas(outW, outH);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This device cannot process images.");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(cur, curSx, curSy, curSw, curSh, 0, 0, outW, outH);
  return canvas;
}

async function encodeBudgeted(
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

function targetSize(sw: number, sh: number, maxEdge: number, square: boolean) {
  let cw = sw;
  let ch = sh;
  let sx = 0;
  let sy = 0;
  if (square) {
    const side = Math.min(sw, sh);
    sx = (sw - side) / 2;
    sy = (sh - side) / 2;
    cw = side;
    ch = side;
  }
  const scale = Math.min(1, maxEdge / Math.max(cw, ch));
  return {
    sx,
    sy,
    sw: cw,
    sh: ch,
    tw: Math.max(1, Math.round(cw * scale)),
    th: Math.max(1, Math.round(ch * scale)),
  };
}

/** Downscale the canvas once more when a noisy photo is still over budget. */
async function shrinkIfNeeded(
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

export function extFor(blob: Blob): "webp" | "jpg" {
  return blob.type.includes("webp") ? "webp" : "jpg";
}

export async function processImage(file: File, kind: ImageKind): Promise<ProcessedImage> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Please choose an image file (JPEG, PNG or WebP).");
  }
  const budget = BUDGETS[kind];
  const decoded = await decode(file);
  try {
    if (!decoded.width || !decoded.height) throw new Error("The image has no readable dimensions.");
    const mainT = targetSize(decoded.width, decoded.height, budget.maxEdge, budget.square);
    const mainCanvas = drawScaled(
      decoded.src,
      mainT.sx,
      mainT.sy,
      mainT.sw,
      mainT.sh,
      mainT.tw,
      mainT.th,
    );
    let mainBlob = await encodeBudgeted(
      mainCanvas,
      budget.startQuality,
      budget.minQuality,
      budget.softBytes,
    );
    const adjusted = await shrinkIfNeeded(mainCanvas, mainBlob, budget, budget.minQuality);
    mainBlob = adjusted.blob;
    const finalCanvas = adjusted.canvas;

    const thumbT = targetSize(decoded.width, decoded.height, budget.thumbEdge, budget.square);
    const thumbCanvas = drawScaled(
      decoded.src,
      thumbT.sx,
      thumbT.sy,
      thumbT.sw,
      thumbT.sh,
      thumbT.tw,
      thumbT.th,
    );
    let thumbBlob = await encodeBudgeted(
      thumbCanvas,
      0.78,
      0.6,
      budget.thumbSoftBytes,
    );
    // Never let the thumbnail ship heavier than the main image.
    if (thumbBlob.size >= mainBlob.size) thumbBlob = mainBlob;

    return {
      blob: mainBlob,
      thumb: thumbBlob,
      width: finalCanvas.width,
      height: finalCanvas.height,
      originalBytes: file.size,
      originalWidth: decoded.width,
      originalHeight: decoded.height,
    };
  } finally {
    decoded.close();
  }
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function uploadOne(
  supabase: SupabaseClient,
  path: string,
  blob: Blob,
): Promise<void> {
  let lastError = "Upload failed";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await supabase.storage.from("content-images").upload(path, blob, {
        contentType: blob.type || "image/webp",
        cacheControl: "31536000",
        upsert: false,
      });
      if (!res.error) return;
      lastError = res.error.message || lastError;
      // A duplicate path (clock skew / retry) is not recoverable by retrying
      // the same path, but our callers pass a fresh timestamp so treat it as
      // retryable only once after a short pause.
    } catch (err) {
      lastError = err instanceof Error ? err.message : lastError;
    }
    if (attempt === 0) await sleep(450);
  }
  throw new Error(lastError);
}

export interface UploadResult {
  url: string;
  thumbUrl: string;
}

/** Upload main + thumbnail in parallel (one retry each). */
export async function uploadProcessed(
  supabase: SupabaseClient,
  userId: string,
  kind: ImageKind,
  img: ProcessedImage,
): Promise<UploadResult> {
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const base = `${userId}/${kind}/${stamp}`;
  const mainPath = `${base}.${extFor(img.blob)}`;
  const thumbPath = `${base}-thumb.${extFor(img.thumb)}`;
  await Promise.all([
    uploadOne(supabase, mainPath, img.blob),
    uploadOne(supabase, thumbPath, img.thumb),
  ]);
  const bucket = supabase.storage.from("content-images");
  return {
    url: bucket.getPublicUrl(mainPath).data.publicUrl,
    thumbUrl: bucket.getPublicUrl(thumbPath).data.publicUrl,
  };
}
