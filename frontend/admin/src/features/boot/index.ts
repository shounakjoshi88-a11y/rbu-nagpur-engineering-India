import { KINDS, LINES, TAU, mixRGB, rgb } from "./constants";
import { drawSprite, paintWave, seaHeight } from "./draw";
import { createPainter, type PaperPainter } from "./painter";
import { createBootStats, createQualityController } from "./quality";
import type { Bit, DashEls, Drop, Fish, PaperDashHandle, RGB, Ring, Sprite } from "./types";

export type { PaperDashHandle } from "./types";

// Paper Dash boot stage: a paper boat sailing across paper waves toward a
// little lighthouse island. Ported from Paper_Dash_loading_screen_v6 with
// progress driven by real app readiness, and the final line signing off as
// EI Admin. The round EI masthead lives in the boot header markup.
//
// Performance: every blurred/paper-cut shadow is rendered once into sprites,
// the sky and grain are cached layers, and waves are flat gradient fills, so
// each frame is only a handful of GPU blits. A small adaptive controller
// lowers or raises the canvas resolution to hold the display's refresh rate
// (including 120Hz panels) instead of dropping frames.


export function mountPaperDash(canvas: HTMLCanvasElement, els: DashEls): PaperDashHandle {
  const g = canvas.getContext("2d", { alpha: false });
  if (!g) return { set() {}, stop() {} };

  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const R = Math.random;
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);

  let W = 0;
  let H = 0;
  let S = 1;
  let t = 0;
  let target = 0;
  let p = 0;
  let ext = false;
  let done = false;
  let doneAt = 0;
  let line = -1;
  let last = performance.now();
  let nextFish = 1.2;
  let fish: Fish[] = [];
  let drops: Drop[] = [];
  let rings: Ring[] = [];
  let bits: Bit[] = [];
  let px = 0;
  let py = 0;
  let mx = 0;
  let my = 0;
  let alive = true;
  let raf = 0;
  let sayTimer = 0;

  // Paper grain: 128px tile of white/umber specks plus a few fibre curls.
  const grain = document.createElement("canvas");
  grain.width = 128;
  grain.height = 128;
  {
    const x = grain.getContext("2d")!;
    for (let i = 0; i < 2600; i++) {
      x.fillStyle = R() < 0.5 ? "rgba(255,255,255,.16)" : "rgba(80,30,15,.09)";
      x.fillRect(R() * 128, R() * 128, 1 + R(), 1);
    }
    x.lineWidth = 0.7;
    for (let i = 0; i < 70; i++) {
      const u = R() * 120;
      const v = R() * 120;
      x.strokeStyle = i % 2 ? "rgba(255,250,240,.28)" : "rgba(90,35,20,.13)";
      x.beginPath();
      x.moveTo(u, v);
      x.quadraticCurveTo(u + R() * 8 - 4, v + R() * 8 - 4, u + R() * 10 - 5, v + R() * 10 - 5);
      x.stroke();
    }
  }


  let spriteK = 1;
  function makeSprite(
    w: number,
    h: number,
    ax: number,
    ay: number,
    paint: (p: PaperPainter) => void,
  ): Sprite {
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.ceil(w * spriteK));
    cv.height = Math.max(1, Math.ceil(h * spriteK));
    const c = cv.getContext("2d")!;
    c.setTransform(spriteK, 0, 0, spriteK, ax * spriteK, ay * spriteK);
    paint(createPainter(c, grain));
    return { c: cv, w, h, ax, ay };
  }

  let cloudSpr!: Sprite;
  let sunDay!: Sprite;
  let sunDusk!: Sprite;
  let islandSpr!: Sprite;
  let boatSpr!: Sprite;
  let fishSpr: Sprite[] = [];
  let darkFishSpr!: Sprite;
  let spritesBuilt = false;

  function buildSprites() {
    spriteK = Math.max(0.5, Math.min(3, S * dpr));
    cloudSpr = makeSprite(150, 120, 55, 55, (p) => p.cloud(0, 0, 1));
    sunDay = makeSprite(190, 190, 95, 95, (p) => p.matteDisc(0, 0, 52, rgb([240, 178, 103]), 20));
    sunDusk = makeSprite(190, 190, 95, 95, (p) => p.matteDisc(0, 0, 52, rgb([233, 130, 80]), 20));
    islandSpr = makeSprite(270, 250, 130, 185, (p) => p.islandBody(0, 0));
    boatSpr = makeSprite(250, 220, 125, 160, (p) => p.boatBody());
    fishSpr = KINDS.map(([col, fin]) => makeSprite(150, 130, 80, 68, (p) => p.fish(0, 0, 0, 1, col, fin, 1)));
    darkFishSpr = makeSprite(150, 130, 80, 68, (p) => p.fish(0, 0, 0, 1, "#4A1D12", "#4A1D12", 1));
    spritesBuilt = true;
  }

  // Cached back-to-front sky tones and the paper grain overlay.
  let skyDawn!: HTMLCanvasElement;
  let skyDusk!: HTMLCanvasElement;
  let grainLayer!: HTMLCanvasElement;

  function makeLayer(paint: (c: CanvasRenderingContext2D) => void) {
    const cv = document.createElement("canvas");
    cv.width = canvas.width;
    cv.height = canvas.height;
    const c = cv.getContext("2d")!;
    c.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0);
    paint(c);
    return cv;
  }

  function skyLayer(top: RGB, bottom: RGB) {
    return makeLayer((c) => {
      const sky = c.createLinearGradient(0, 0, 0, H * 0.65);
      sky.addColorStop(0, rgb(top));
      sky.addColorStop(1, rgb(bottom));
      c.fillStyle = sky;
      c.fillRect(0, 0, W, H);
      const pat = c.createPattern(grain, "repeat");
      if (pat) {
        c.fillStyle = pat;
        c.fillRect(0, 0, W, H);
      }
    });
  }

  function buildBackgrounds() {
    skyDawn = skyLayer([250, 249, 245], [252, 226, 200]);
    skyDusk = skyLayer([244, 210, 196], [240, 160, 120]);
    grainLayer = makeLayer((c) => {
      const pat = c.createPattern(grain, "repeat");
      if (pat) {
        c.fillStyle = pat;
        c.fillRect(0, 0, W, H);
      }
    });
  }

  const stats = createBootStats();
  const quality = createQualityController(stats, () => {
    canvas.width = Math.max(1, Math.round(window.innerWidth * dpr * quality.value));
    canvas.height = Math.max(1, Math.round(window.innerHeight * dpr * quality.value));
    buildBackgrounds();
  });
  (window as unknown as { __EI_BOOT_STATS__?: typeof stats }).__EI_BOOT_STATS__ = stats;

  function layout() {
    S = Math.min(window.innerHeight / 844, window.innerWidth / 390);
    if (!isFinite(S) || S <= 0) S = 1;
    W = window.innerWidth / S;
    H = window.innerHeight / S;
    canvas.width = Math.max(1, Math.round(window.innerWidth * dpr * quality.value));
    canvas.height = Math.max(1, Math.round(window.innerHeight * dpr * quality.value));
    buildBackgrounds();
    if (!spritesBuilt) buildSprites();
  }

  const onResize = () => {
    const oldS = S;
    layout();
    if (spritesBuilt && Math.abs(oldS - S) > 0.02) buildSprites();
    last = performance.now();
  };
  window.addEventListener("resize", onResize);
  layout();

  function sea(i: number, x: number) {
    return seaHeight(i, x, t, W, H, rings);
  }

  function splash(x: number, y: number, n: number) {
    for (let i = 0; i < n; i++) {
      drops.push({
        x,
        y,
        vx: (R() - 0.5) * 170,
        vy: -60 - R() * 220,
        a: 1,
        s: 2 + R() * 4,
      });
    }
  }

  const onPointerMove = (e: PointerEvent) => {
    mx = (e.clientX / window.innerWidth) * 2 - 1;
    my = (e.clientY / window.innerHeight) * 2 - 1;
  };
  window.addEventListener("pointermove", onPointerMove, { passive: true });

  const onPointerDown = (e: PointerEvent) => {
    const x = e.clientX / S;
    const y = sea(2, x);
    rings.push({ x, age: 0 });
    splash(x, y, 14);
  };
  canvas.addEventListener("pointerdown", onPointerDown);

  function drawSpr(spr: Sprite, x: number, y: number, sc = 1, rot = 0, flipX = 1, flipY = 1) {
    drawSprite(g!, spr, x, y, sc, rot, flipX, flipY);
  }

  function drawWave(i: number) {
    paintWave(g!, i, W, H, t, duskCache, rings);
  }

  function drawFishSpr(spr: Sprite, x: number, y: number, s: number, ang: number, flip: number) {
    drawSpr(spr, x, y, s, ang, 1, flip);
  }

  function leap(dt: number) {
    for (const h of fish) {
      h.u += dt / 1.45;
      if (h.u < 0) continue;
      const u = h.u;
      const x = h.x + h.dir * u * 150 * h.s;
      const rise = 190 * h.s;
      const base = sea(3, x) + 36;
      const y = base - Math.sin(u * Math.PI) * rise;
      if (!h.out) {
        h.out = true;
        splash(h.x, sea(3, h.x), 12);
        rings.push({ x: h.x, age: 0 });
      }
      const ang = Math.atan2(-Math.cos(u * Math.PI) * Math.PI * rise, h.dir * 150 * h.s);
      drawFishSpr(fishSpr[h.kind], x, y, h.s, ang, h.dir);
      if (u >= 1) {
        splash(x, sea(3, x), 18);
        rings.push({ x, age: 0 });
      }
    }
    fish = fish.filter((h) => h.u < 1);
  }

  function swimmers() {
    g!.save();
    g!.globalAlpha = 0.28;
    for (let i = 0; i < 4; i++) {
      const d = i % 2 ? -1 : 1;
      const span = W + 160;
      const x = (((d * t * (22 + i * 7) + i * 137) % span) + span) % span - 80;
      drawFishSpr(
        darkFishSpr,
        x,
        H * (0.875 + i * 0.022) + Math.sin(t * 1.6 + i * 2) * 6,
        0.55 + i * 0.08,
        d > 0 ? Math.sin(t * 2 + i) * 0.08 : Math.PI - Math.sin(t * 2 + i) * 0.08,
        d,
      );
    }
    g!.restore();
  }

  function say(i: number) {
    if (i === line) return;
    line = i;
    els.line.classList.add("out");
    if (sayTimer) window.clearTimeout(sayTimer);
    sayTimer = window.setTimeout(() => {
      els.line.textContent = LINES[i];
      els.line.classList.remove("out");
      els.title.textContent = i === 4 ? "Land ho" : "Setting sail";
    }, 250);
  }

  let duskCache = 0;

  function frame(now: number) {
    if (!alive) return;
    const frameStart = performance.now();
    const realDtMs = Math.max(0, now - last);
    last = now;
    const dtMs = Math.min(realDtMs, 50);
    const dt = dtMs / 1000;
    t += calm ? 0 : dt;
    if (!ext) {
      if (!done) target = Math.min(100, target + dt * (6 + 9 * Math.abs(Math.sin(now / 900))));
      else if (now - doneAt > 4500) {
        target = p = 0;
        done = false;
        bits = [];
      }
    }
    p += (target - p) * Math.min(1, dt * 5);
    if (target === 100 && p > 99.4) p = 100;
    px += ((calm ? 0 : mx) - px) * 0.06;
    py += ((calm ? 0 : my) - py) * 0.06;

    const k = p / 100;
    const dusk = clamp((k - 0.25) / 0.75);
    duskCache = dusk;

    g!.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
    g!.globalAlpha = 1;
    g!.drawImage(skyDawn, 0, 0, W, H);
    if (dusk > 0.005) {
      g!.globalAlpha = dusk;
      g!.drawImage(skyDusk, 0, 0, W, H);
      g!.globalAlpha = 1;
    }

    // The EI sun: terracotta disc with twelve paper rays.
    const sx = W * (0.78 - 0.2 * k);
    const sy = H * (0.3 + 0.22 * dusk);
    g!.save();
    g!.translate(sx + px * 4, sy + py * 3);
    g!.rotate(t * 0.12);
    g!.fillStyle = "rgba(240,178,103,.55)";
    for (let i = 0; i < 12; i++) {
      g!.rotate(TAU / 12);
      g!.beginPath();
      g!.moveTo(-7, -64);
      g!.lineTo(0, -88 - Math.sin(t * 2 + i) * 4);
      g!.lineTo(7, -64);
      g!.closePath();
      g!.fill();
    }
    g!.restore();
    g!.save();
    g!.translate(sx + px * 4, sy + py * 3);
    g!.drawImage(sunDay.c, -sunDay.ax, -sunDay.ay, sunDay.w, sunDay.h);
    if (dusk > 0.01) {
      g!.globalAlpha = dusk;
      g!.drawImage(sunDusk.c, -sunDusk.ax, -sunDusk.ay, sunDusk.w, sunDusk.h);
      g!.globalAlpha = 1;
    }
    g!.restore();

    (
      [
        [0, 0.34, 0.9, 11],
        [0.45, 0.41, 0.6, 7],
        [0.75, 0.25, 0.45, 5],
      ] as [number, number, number, number][]
    ).forEach(([o, y, s, v]) => {
      const x = ((o * W + t * v + 40) % (W + 200)) - 110 + px * v * 1.4;
      drawSpr(cloudSpr, x, H * y + py * v * 0.6, s * 1.08);
    });

    g!.strokeStyle = "#6E544A";
    g!.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const x = ((t * 22 + i * 34) % (W + 140)) - 70;
      const y = H * 0.29 + (i % 2) * 18 + Math.sin(t + i) * 6;
      const w = Math.sin(t * 6 + i) * 4;
      g!.beginPath();
      g!.moveTo(x - 9, y - w);
      g!.quadraticCurveTo(x - 4, y - 5, x, y);
      g!.quadraticCurveTo(x + 4, y - 5, x + 9, y - w);
      g!.stroke();
    }

    g!.save();
    g!.translate(px * 3, 0);
    drawWave(0);
    g!.restore();

    // Lighthouse island.
    const ix = W + 110 - clamp((k - 0.45) / 0.5) * 195;
    const iy = H * 0.62 + Math.sin(t) * 2;
    if (dusk > 0.3) {
      g!.save();
      g!.globalAlpha = (dusk - 0.3) * 0.6;
      g!.translate(ix + 34, iy - 124);
      g!.rotate(Math.PI + Math.sin(t * 1.3) * 0.35);
      g!.fillStyle = "#FFE3A3";
      g!.beginPath();
      g!.moveTo(0, 0);
      g!.lineTo(190, -28);
      g!.lineTo(190, 28);
      g!.closePath();
      g!.fill();
      g!.restore();
    }
    drawSpr(islandSpr, ix, iy);

    g!.save();
    g!.translate(px * 6, py * 2);
    drawWave(1);
    g!.restore();

    const bx = W * 0.2 + k * (W * 0.8 - 110 - W * 0.2);
    const by = (sea(2, bx - 40) + sea(2, bx + 40)) / 2;
    const ang = Math.atan2(sea(2, bx + 40) - sea(2, bx - 40), 80);
    g!.save();
    g!.translate(bx + 10, by + 8);
    g!.rotate(ang);
    g!.scale(1, 0.2);
    const bs = g!.createRadialGradient(0, 0, 10, 0, 0, 100);
    bs.addColorStop(0, "rgba(70,20,10,.45)");
    bs.addColorStop(1, "rgba(70,20,10,0)");
    g!.fillStyle = bs;
    g!.beginPath();
    g!.arc(0, 0, 100, 0, TAU);
    g!.fill();
    g!.restore();
    g!.save();
    g!.translate(bx, by - 4);
    g!.rotate(ang);
    g!.drawImage(boatSpr.c, -boatSpr.ax, -boatSpr.ay, boatSpr.w, boatSpr.h);
    g!.fillStyle = "#3D2A23";
    g!.fillRect(0, -134, 2, 16);
    const fw = Math.sin(t * 7) * 5;
    g!.fillStyle = "#D97757";
    g!.beginPath();
    g!.moveTo(2, -134);
    g!.lineTo(28, -129 + fw);
    g!.lineTo(2, -121);
    g!.closePath();
    g!.fill();
    g!.restore();
    if (!calm && !done && R() < 0.35) {
      drops.push({ x: bx - 70, y: by, vx: -30 - R() * 60, vy: -20 - R() * 70, a: 0.9, s: 2 + R() * 3 });
    }

    g!.save();
    g!.translate(px * 9, py * 4);
    drawWave(2);
    g!.restore();

    nextFish -= calm ? 0 : dt;
    if (nextFish < 0 && !fish.length) {
      const x = W * (0.18 + R() * 0.45);
      const d = R() < 0.5 ? 1 : -1;
      const k0 = Math.floor(R() * KINDS.length);
      const jumper = (fx: number, dir: number, delay: number, kind: number, s: number): Fish => ({
        x: fx,
        dir,
        u: -delay,
        kind,
        s,
        out: false,
      });
      fish = [jumper(x, d, 0, k0, 1), jumper(x - d * 46, d, 0.22, (k0 + 1) % KINDS.length, 0.72)];
      if (R() < 0.5) fish.push(jumper(x - d * 82, d, 0.42, (k0 + 2) % KINDS.length, 0.55));
      nextFish = 1.8 + R() * 1.8;
    }
    leap(dt);

    g!.save();
    g!.translate(px * 12, py * 6);
    drawWave(3);
    g!.restore();
    g!.save();
    g!.translate(px * 15, py * 8);
    drawWave(4);
    g!.restore();
    swimmers();

    if (drops.length) {
      drops = drops.filter((d) => (d.a -= dt * 1.1) > 0);
      g!.fillStyle = "#FFFDF8";
      for (const d of drops) {
        d.vy += 520 * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        g!.globalAlpha = d.a;
        g!.beginPath();
        g!.arc(d.x, d.y, d.s, 0, TAU);
        g!.fill();
      }
      g!.globalAlpha = 1;
    }
    if (rings.length) rings = rings.filter((r) => (r.age += dt) < 1.6);

    if (p === 100 && !done) {
      done = true;
      doneAt = now;
      if (!calm) {
        for (let i = 0; i < 90; i++) {
          bits.push({
            x: bx,
            y: by - 100,
            vx: (R() - 0.5) * 420,
            vy: -150 - R() * 380,
            r: R() * 6,
            c: ["#FFFDF8", "#F0B267", "#D97757", "#6F8F6A"][i % 4],
          });
        }
      }
      window.dispatchEvent(new Event("paperdash:done"));
    }
    if (bits.length) {
      for (const b of bits) {
        b.vy += 420 * dt;
        b.vx *= 0.985;
        b.vy *= 0.985;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.r += dt * 5;
        g!.save();
        g!.translate(b.x, b.y);
        g!.rotate(b.r);
        g!.scale(1, Math.cos(b.r * 1.7));
        g!.fillStyle = b.c;
        g!.fillRect(-5, -7, 10, 14);
        g!.restore();
      }
    }

    // Final paper grain wash over the whole scene.
    g!.globalAlpha = 0.78;
    g!.drawImage(grainLayer, 0, 0, W, H);
    g!.globalAlpha = 1;

    const n = Math.floor(p);
    els.pct.textContent = `${n}%`;
    els.pct.setAttribute("aria-valuenow", String(n));
    say(n >= 100 ? 4 : Math.floor(n / 25));

    // FPS / adaptive resolution bookkeeping.
    const workMs = performance.now() - frameStart;
    if (!document.hidden && realDtMs > 0 && realDtMs < 60) {
      quality.sample(now, realDtMs, workMs);
    }

    raf = requestAnimationFrame(frame);
  }

  raf = requestAnimationFrame(frame);

  return {
    set(value: number) {
      if (!ext) {
        ext = true;
        p = 0;
      }
      target = Math.max(0, Math.min(100, Number(value) || 0));
      if (target < 100) done = false;
    },
    stop() {
      if (!alive) return;
      alive = false;
      cancelAnimationFrame(raf);
      if (sayTimer) window.clearTimeout(sayTimer);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("resize", onResize);
      canvas.removeEventListener("pointerdown", onPointerDown);
    },
  };
}
