import type { ImageKind, ProcessedImage } from "./types";
import { BUDGETS } from "./budgets";
import { decode, drawScaled, targetSize } from "./canvas";
import { encodeBudgeted, shrinkIfNeeded } from "./encode";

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
