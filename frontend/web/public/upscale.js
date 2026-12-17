// Client-side image enhancement for the public directory (events, team, dialog).
// Published photos cap at 1600px, which is a little soft on high-DPI screens when
// an event opens in the detail dialog. This worker-free, CSP-safe pipeline:
//   1. only touches images that need more pixels than the browser has (lazy, via IntersectionObserver),
//   2. re-fetches the source once with CORS and decodes it off the main layout path,
//   3. enlarges with stepped bilinear scaling (no single-step blur) up to a safe pixel budget,
//   4. applies a light unsharp mask so edges stay crisp without halos,
//   5. swaps in a small WebP/JPEG blob URL and caches it in a small LRU.
// Any failure (CORS, decode, memory, old browser) leaves the original <img> untouched.
(() => {
  "use strict";

  const IMG_SELECTOR = "article img, dialog .detail img";
  const MAX_EDGE = 2048;
  const MAX_PIXELS = 2_400_000; // ~2.4 MP per output canvas keeps low-end phones comfortable
  const MAX_SCALE = 2;
  const SUPERSAMPLE = 1.14;
  const MAX_DPR = 2.5;
  const MAX_ACTIVE = 1;
  const CACHE_LIMIT = 28;

  if (typeof window === "undefined" || !window.HTMLCanvasElement) return;

  const dpr = () => Math.min(window.devicePixelRatio || 1, MAX_DPR);
  const cache = new Map(); // key -> { promise } (LRU by re-insertion)
  const seen = new WeakMap(); // img -> key currently applied/attempted
  const queued = new WeakSet();
  const queue = [];
  let active = 0;

  function revokeAll() {
    for (const entry of cache.values()) {
      entry.promise
        .then((res) => res && res.url && URL.revokeObjectURL(res.url))
        .catch(() => {});
    }
    cache.clear();
  }
  window.addEventListener("pagehide", revokeAll, { once: true });

  function idle(fn) {
    if (typeof window.requestIdleCallback === "function") {
      const handle = window.requestIdleCallback(fn, { timeout: 350 });
      return () => window.cancelIdleCallback(handle);
    }
    const handle = setTimeout(fn, 24);
    return () => clearTimeout(handle);
  }

  function supportsWebp() {
    try {
      return document.createElement("canvas").toDataURL("image/webp").startsWith("data:image/webp");
    } catch {
      return false;
    }
  }
  const OUTPUT_TYPE = supportsWebp() ? "image/webp" : "image/jpeg";

  function canvasOf(w, h) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w));
    canvas.height = Math.max(1, Math.round(h));
    return canvas;
  }

  function drawScaled(source, sw, sh, tw, th) {
    // Step up in 2x stages: each stage is a clean interpolation, so fine detail
    // stays smooth instead of one big blurry stretch.
    let cur = source;
    let cw = sw;
    let ch = sh;
    let guard = 0;
    while (tw > cw * 1.3 && guard < 4) {
      const nw = Math.min(tw, Math.round(cw * 2));
      const nh = Math.min(th, Math.round(ch * 2));
      const step = canvasOf(nw, nh);
      const sctx = step.getContext("2d");
      if (!sctx) break;
      sctx.imageSmoothingEnabled = true;
      sctx.imageSmoothingQuality = "high";
      sctx.drawImage(cur, 0, 0, cw, ch, 0, 0, nw, nh);
      cur = step;
      cw = nw;
      ch = nh;
      guard++;
    }
    const out = canvasOf(tw, th);
    const ctx = out.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    if (cur !== source) {
      ctx.drawImage(cur, 0, 0, cw, ch, 0, 0, tw, th);
    } else {
      ctx.drawImage(source, 0, 0, sw, sh, 0, 0, tw, th);
    }
    return { canvas: out, ctx };
  }

  // Light 3x3 unsharp mask: out = center * (1 + 4a) - a * (N + S + E + W).
  // Runs once per output image, capped by MAX_PIXELS above.
  function unsharp(ctx, w, h, amount) {
    if (amount <= 0 || w < 3 || h < 3) return;
    let image;
    try {
      image = ctx.getImageData(0, 0, w, h);
    } catch {
      return; // tainted or memory-constrained: keep the smoothed pixels
    }
    const src = image.data;
    const out = new Uint8ClampedArray(src);
    const c = 1 + 4 * amount;
    const a = amount;
    for (let y = 1; y < h - 1; y++) {
      let i = (y * w + 1) * 4;
      for (let x = 1; x < w - 1; x++, i += 4) {
        const up = i - w * 4;
        const down = i + w * 4;
        out[i] = c * src[i] - a * (src[i - 4] + src[i + 4] + src[up] + src[down]);
        out[i + 1] = c * src[i + 1] - a * (src[i - 3] + src[i + 5] + src[up + 1] + src[down + 1]);
        out[i + 2] = c * src[i + 2] - a * (src[i - 2] + src[i + 6] + src[up + 2] + src[down + 2]);
      }
    }
    try {
      image.data.set(out);
      ctx.putImageData(image, 0, 0);
    } catch {
      /* leave the unsharpened canvas in place */
    }
  }

  function loadImgElement(url) {
    return new Promise((resolve, reject) => {
      const el = new Image();
      el.decoding = "async";
      el.crossOrigin = "anonymous";
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("image decode failed"));
      el.src = url;
    });
  }

  async function decodeSource(url, blob) {
    if (typeof createImageBitmap === "function") {
      try {
        const bmp = await createImageBitmap(blob, { imageOrientation: "from-image" });
        return { source: bmp, sw: bmp.width, sh: bmp.height, release: () => bmp.close && bmp.close() };
      } catch {
        /* fall through */
      }
      try {
        const bmp = await createImageBitmap(blob);
        return { source: bmp, sw: bmp.width, sh: bmp.height, release: () => bmp.close && bmp.close() };
      } catch {
        /* fall through */
      }
    }
    const blobUrl = URL.createObjectURL(blob);
    try {
      const el = await loadImgElement(blobUrl);
      return { source: el, sw: el.naturalWidth, sh: el.naturalHeight, release: () => {} };
    } finally {
      URL.revokeObjectURL(blobUrl);
    }
  }

  function canvasToBlob(canvas, type, quality) {
    return new Promise((resolve) => {
      try {
        canvas.toBlob((blob) => resolve(blob), type, quality);
      } catch {
        resolve(null);
      }
    });
  }

  function computeTarget(img) {
    const rect = img.getBoundingClientRect();
    const cssW = rect.width || img.clientWidth;
    const cssH = rect.height || img.clientHeight;
    if (cssW < 36 || cssH < 36) return null;
    const sw = img.naturalWidth;
    const sh = img.naturalHeight;
    if (!sw || !sh) return null;
    const factor = dpr() * SUPERSAMPLE;
    let tw = Math.round(cssW * factor);
    let th = Math.round(cssH * factor);
    // Preserve the source aspect: fit inside the requested box.
    const ratio = Math.min(tw / sw, th / sh);
    let scale = Math.min(ratio, MAX_SCALE);
    // Never explode past the pixel budget; shrink the requested pixel box instead.
    if (tw * th > MAX_PIXELS) {
      const shrink = Math.sqrt(MAX_PIXELS / (tw * th));
      tw = Math.round(tw * shrink);
      th = Math.round(th * shrink);
    }
    if (tw > MAX_EDGE || th > MAX_EDGE) {
      const shrink = Math.min(MAX_EDGE / tw, MAX_EDGE / th);
      tw = Math.round(tw * shrink);
      th = Math.round(th * shrink);
    }
    // Only worth doing if we genuinely add pixels. Browser-native scaling already
    // handles the case where the source has more pixels than the slot needs.
    if (scale <= 1.03) return null;
    tw = Math.min(MAX_EDGE, Math.round(sw * Math.min(scale, MAX_SCALE)));
    th = Math.min(MAX_EDGE, Math.round(sh * Math.min(scale, MAX_SCALE)));
    if (tw * th > MAX_PIXELS) {
      const shrink = Math.sqrt(MAX_PIXELS / (tw * th));
      tw = Math.round(tw * shrink);
      th = Math.round(th * shrink);
      scale = tw / sw;
    }
    if (tw <= sw) return null;
    return { tw, th, scale };
  }

  async function produce(url, tw, th, scale) {
    const res = await fetch(url, { mode: "cors", credentials: "omit" });
    if (!res.ok) throw new Error("fetch " + res.status);
    const blob = await res.blob();
    if (!blob.type.startsWith("image/")) throw new Error("not an image");
    const decoded = await decodeSource(url, blob);
    try {
      if (!decoded.sw || !decoded.sh) throw new Error("empty image");
      // Responsive images report a density-corrected naturalWidth in CSS px,
      // so a srcset candidate can look smaller than it really is. Decode the
      // actual resource first and skip the canvas entirely when it already has
      // enough real pixels for this slot.
      if (decoded.sw >= tw * 0.98 && decoded.sh >= th * 0.98) return { skipped: true };
      const drawn = drawScaled(decoded.source, decoded.sw, decoded.sh, tw, th);
      if (!drawn) throw new Error("canvas unavailable");
      const { canvas, ctx } = drawn;
      // Stronger enlargement gets a slightly stronger sharpen to offset interpolation.
      const amount = Math.min(0.55, 0.28 + (scale - 1) * 0.3);
      unsharp(ctx, tw, th, amount);
      const outBlob = await canvasToBlob(canvas, OUTPUT_TYPE, 0.92);
      if (!outBlob) throw new Error("encode failed");
      // Release the big backing store early on memory-tight devices.
      canvas.width = 0;
      canvas.height = 0;
      return { url: URL.createObjectURL(outBlob), bytes: outBlob.size };
    } finally {
      decoded.release();
    }
  }

  function cachedEnhance(key, url, tw, th, scale) {
    if (cache.has(key)) {
      const hit = cache.get(key);
      cache.delete(key);
      cache.set(key, hit); // refresh LRU position
      return hit.promise;
    }
    const entry = { promise: produce(url, tw, th, scale) };
    cache.set(key, entry);
    entry.promise.catch(() => cache.delete(key));
    while (cache.size > CACHE_LIMIT) {
      const oldestKey = cache.keys().next().value;
      const oldest = cache.get(oldestKey);
      cache.delete(oldestKey);
      if (oldest) {
        oldest.promise
          .then((res) => res && res.url && URL.revokeObjectURL(res.url))
          .catch(() => {});
      }
    }
    return entry.promise;
  }

  async function raceDecode(url) {
    return new Promise((resolve) => {
      const probe = new Image();
      probe.onload = () => resolve(true);
      probe.onerror = () => resolve(false);
      probe.src = url;
      setTimeout(() => resolve(true), 600);
    });
  }

  async function enhance(img) {
    if (img.dataset.eiUpscale === "skip" || img.dataset.eiEnhanced === "1") return;
    if (img.dataset.eiUpscale === "done") return;
    if (!img.isConnected) return;
    const sourceUrl = img.currentSrc || img.src;
    if (!sourceUrl || sourceUrl.startsWith("blob:") || sourceUrl.startsWith("data:")) return;
    const target = computeTarget(img);
    if (!target) {
      img.dataset.eiUpscale = "done";
      return;
    }
    const key = sourceUrl + "|" + target.tw + "x" + target.th;
    if (seen.get(img) === key) return;
    seen.set(img, key);
    try {
      const result = await cachedEnhance(key, sourceUrl, target.tw, target.th, target.scale);
      if (!img.isConnected || (img.currentSrc || img.src) !== sourceUrl) {
        // The card moved on (or detail dialog closed) while we worked.
        return;
      }
      if (!result || result.skipped) {
        img.dataset.eiUpscale = "done";
        return;
      }
      const ok = await raceDecode(result.url);
      if (!ok) {
        img.dataset.eiUpscale = "skip";
        return;
      }
      img.dataset.eiSource = sourceUrl;
      img.removeAttribute("srcset");
      img.removeAttribute("sizes");
      img.loading = "eager";
      img.src = result.url;
      img.dataset.eiEnhanced = "1";
      img.dataset.eiUpscale = "done";
      img.classList.add("ei-upscaled");
    } catch {
      img.dataset.eiUpscale = "skip";
    }
  }

  function drain() {
    if (active >= MAX_ACTIVE || !queue.length) return;
    const img = queue.shift();
    queued.delete(img);
    if (!img.isConnected || img.dataset.eiEnhanced === "1" || img.dataset.eiUpscale === "skip") {
      drain();
      return;
    }
    active++;
    idle(() => {
      enhance(img)
        .catch(() => {})
        .finally(() => {
          active--;
          drain();
        });
    });
  }

  function enqueue(img) {
    if (queued.has(img)) return;
    if (img.dataset.eiUpscale === "skip" || img.dataset.eiEnhanced === "1") return;
    if (!img.complete || !img.naturalWidth) return; // wait for load event
    queued.add(img);
    queue.push(img);
    drain();
  }

  const io =
    "IntersectionObserver" in window
      ? new IntersectionObserver(
          (entries) => {
            for (const entry of entries) {
              if (!entry.isIntersecting) continue;
              const img = entry.target;
              io.unobserve(img);
              enqueue(img);
            }
          },
          { rootMargin: "340px 0px" },
        )
      : null;

  function watchImage(img) {
    if (!(img instanceof HTMLImageElement)) return;
    if (img.dataset.eiUpscale === "skip" || img.dataset.eiEnhanced === "1") return;
    return img;
  }

  function observe(img) {
    if (!watchImage(img)) return;
    if (img.complete && img.naturalWidth) {
      if (io) io.observe(img);
      else enqueue(img);
    } else {
      img.addEventListener(
        "load",
        () => {
          if (io) io.observe(img);
          else enqueue(img);
        },
        { once: true },
      );
    }
  }

  const roots = [document.querySelector(".directory"), document.querySelector("dialog")].filter(Boolean);
  if (!roots.length) return;

  function scan(node) {
    if (node.nodeType !== 1) return;
    if (node.matches && node.matches(IMG_SELECTOR)) observe(node);
    if (node.querySelectorAll) {
      for (const img of node.querySelectorAll(IMG_SELECTOR)) observe(img);
    }
  }

  for (const rootEl of roots) {
    for (const img of rootEl.querySelectorAll(IMG_SELECTOR)) observe(img);
    const mo = new MutationObserver((records) => {
      for (const rec of records) {
        if (rec.type === "attributes") {
          // srcset/src changed (filter swap, dialog clone, dynamic refresh)
          if (rec.target instanceof HTMLImageElement && rec.target.dataset.eiEnhanced !== "1") {
            rec.target.dataset.eiUpscale = "";
            observe(rec.target);
          }
        } else {
          for (const node of rec.addedNodes) scan(node);
        }
      }
    });
    mo.observe(rootEl, { childList: true, subtree: true });
    // Some dialog clones inherit an enhanced card image; watch for source swaps too.
    new MutationObserver((records) => {
      for (const rec of records) {
        if (rec.target instanceof HTMLImageElement) observe(rec.target);
      }
    }).observe(rootEl, { attributes: true, subtree: true, attributeFilter: ["src"] });
  }

  // Public hook used by dynamic.js when cloning a card into the dialog.
  function restore(img) {
    if (!(img instanceof HTMLImageElement)) return;
    const original = img.dataset.eiSource;
    if (original) img.src = original;
    delete img.dataset.eiEnhanced;
    delete img.dataset.eiUpscale;
    delete img.dataset.eiSource;
    img.classList.remove("ei-upscaled");
  }

  window.EI_UPSCALE = { restore, observe, scan };
})();
