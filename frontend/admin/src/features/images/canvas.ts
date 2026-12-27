export interface Decoded {
  src: CanvasImageSource;
  width: number;
  height: number;
  close: () => void;
}

export function canvasBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob(resolve, type, quality);
    } catch {
      resolve(null);
    }
  });
}

export async function decode(file: File): Promise<Decoded> {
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
export function drawScaled(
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

export function targetSize(sw: number, sh: number, maxEdge: number, square: boolean) {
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
