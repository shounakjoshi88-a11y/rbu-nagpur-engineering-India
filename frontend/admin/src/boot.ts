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

export interface PaperDashHandle {
  set(value: number): void;
  stop(): void;
}

interface DashEls {
  title: HTMLElement;
  line: HTMLElement;
  pct: HTMLElement;
}

type Pt = [number, number];
type RGB = [number, number, number];

interface Drop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  a: number;
  s: number;
}
interface Ring {
  x: number;
  age: number;
}
interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  c: string;
}
interface Fish {
  x: number;
  dir: number;
  u: number;
  kind: number;
  s: number;
  out: boolean;
}
interface Sprite {
  c: HTMLCanvasElement;
  w: number;
  h: number;
  ax: number;
  ay: number;
}

const TAU = Math.PI * 2;

const LINES = [
  "Folding the boat. Instructions were in another language.",
  "Captain is a paperclip. We had a small budget.",
  "A fish wants to board. It has no ticket.",
  "Nearly there. Please nobody sneeze.",
  "Ashore! EI Admin is ready, only slightly soggy.",
];

const WAVES: [number, number, number, number][] = [
  [0.57, 7, 104, 0.8],
  [0.62, 10, 148, -1.1],
  [0.68, 13, 196, 1.25],
  [0.75, 18, 170, -1.55],
  [0.84, 16, 142, 1.9],
];

const WAVE_COLS: [RGB, RGB][] = [
  [
    [240, 196, 170],
    [222, 150, 135],
  ],
  [
    [235, 176, 151],
    [235, 176, 151],
  ],
  [
    [217, 119, 87],
    [217, 119, 87],
  ],
  [
    [192, 95, 65],
    [192, 95, 65],
  ],
  [
    [168, 76, 51],
    [168, 76, 51],
  ],
];

const KINDS: [string, string][] = [
  ["#F0B267", "#E08A45"],
  ["#FFFDF8", "#D97757"],
  ["#8DB5A8", "#5F8F86"],
];

const rgb = (a: RGB) => `rgb(${a[0] | 0},${a[1] | 0},${a[2] | 0})`;
const mixRGB = (a: RGB, b: RGB, k: number): RGB => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k,
  a[2] + (b[2] - a[2]) * k,
];
const mix = (a: RGB, b: RGB, k: number) => rgb(mixRGB(a, b, k));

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

  // Static shadow/paper-cut painter used only while baking sprites, so the
  // per-frame loop never touches shadowBlur or clip.
  function makePainter(ctx: CanvasRenderingContext2D) {
    const pat = ctx.createPattern(grain, "repeat");

    function sheet(path: () => void, fill: string, blur = 14, oy = -5, depth = 0) {
      ctx.save();
      if (depth) {
        ctx.translate(depth * 0.6, depth);
        ctx.beginPath();
        path();
        ctx.shadowColor = "rgba(70,20,10,.38)";
        ctx.shadowBlur = blur + 6;
        ctx.shadowOffsetY = 6;
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.shadowColor = "transparent";
        ctx.fillStyle = "rgba(80,25,15,.34)";
        ctx.fill();
        ctx.translate(-depth * 0.6, -depth);
      }
      ctx.beginPath();
      path();
      if (!depth) {
        ctx.shadowColor = "rgba(80,30,15,.28)";
        ctx.shadowBlur = blur;
        ctx.shadowOffsetY = oy;
      }
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.shadowColor = "transparent";
      if (pat) {
        ctx.fillStyle = pat;
        ctx.fill();
      }
      ctx.restore();
    }

    function light(path: () => void, x0: number, y0: number, x1: number, y1: number) {
      const l = ctx.createLinearGradient(x0, y0, x1, y1);
      l.addColorStop(0, "rgba(255,255,255,.42)");
      l.addColorStop(0.5, "rgba(255,255,255,0)");
      l.addColorStop(1, "rgba(90,30,20,.3)");
      ctx.beginPath();
      path();
      ctx.fillStyle = l;
      ctx.fill();
    }

    function poly(pts: Pt[], col: string, b = 4, o = 2, d?: number) {
      const path = () => {
        pts.forEach((v, i) => (i ? ctx.lineTo(v[0], v[1]) : ctx.moveTo(v[0], v[1])));
        ctx.closePath();
      };
      const X = pts.map((v) => v[0]);
      const Y = pts.map((v) => v[1]);
      const x0 = Math.min(...X);
      const x1 = Math.max(...X);
      const y0 = Math.min(...Y);
      const y1 = Math.max(...Y);
      sheet(path, col, b, o, d ?? (b ? 3 : 0));
      if (b) light(path, x0, y0, x1, y1);
    }

    function matteDisc(x: number, y: number, r: number, col: string, b = 20) {
      sheet(() => ctx.arc(x, y, r, 0, TAU), col, b, -5, 0);
    }

    function disc(x: number, y: number, r: number, col: string, b = 8) {
      const path = () => ctx.arc(x, y, r, 0, TAU);
      sheet(path, col, b, 3, r > 10 ? 5 : 0);
      if (r > 3) {
        const l = ctx.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.05, x, y, r);
        l.addColorStop(0, "rgba(255,255,255,.6)");
        l.addColorStop(0.55, "rgba(255,255,255,0)");
        l.addColorStop(1, "rgba(110,35,15,.38)");
        ctx.beginPath();
        path();
        ctx.fillStyle = l;
        ctx.fill();
      }
    }

    function cloud(x: number, y: number, s: number) {
      const puffs: [number, number, number][] = [
        [0, 0, 20],
        [28, -14, 28],
        [58, 2, 19],
        [29, 5, 20],
      ];
      const path = () =>
        puffs.forEach(([a, b, r]) => {
          ctx.moveTo(x + (a + r) * s, y + b * s);
          ctx.arc(x + a * s, y + b * s, r * s, 0, TAU);
        });
      sheet(path, "#F6E3D4", 14, 6, 7 * s);
      ctx.save();
      ctx.beginPath();
      path();
      ctx.clip();
      for (const [a, b, r] of [puffs[3], puffs[0], puffs[2], puffs[1]]) {
        const cx = x + a * s;
        const cy = y + b * s;
        const R2 = r * s;
        const l = ctx.createRadialGradient(cx - R2 * 0.3, cy - R2 * 0.45, 1, cx, cy, R2 * 1.05);
        l.addColorStop(0, "#FFFFFF");
        l.addColorStop(0.65, "#FFF6EC");
        l.addColorStop(1, "rgba(232,190,170,0)");
        ctx.fillStyle = l;
        ctx.beginPath();
        ctx.arc(cx, cy, R2 * 1.05, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    function fish(x: number, y: number, ang: number, s: number, col: string, fin: string, flip: number) {
      const wag = 0.2;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      ctx.scale(s, s * flip);
      ctx.save();
      ctx.translate(-24, 0);
      ctx.rotate(wag);
      poly([[3, 0], [-24, -19], [-16, -2]], fin, 4, 2);
      poly([[3, 0], [-16, -2], [-24, 17]], col, 4, 2);
      ctx.restore();
      poly([[-10, -12], [0, -29], [13, -14]], fin, 3, 1);
      poly([[-8, 11], [-4, 23], [8, 13]], fin, 3, 1);
      const body = () => {
        ctx.moveTo(34, 1);
        ctx.bezierCurveTo(22, -19, -6, -21, -27, -4);
        ctx.lineTo(-27, 4);
        ctx.bezierCurveTo(-6, 21, 22, 19, 34, 1);
        ctx.closePath();
      };
      sheet(body, col, 8, 3, 3);
      light(body, 0, -20, 8, 20);
      ctx.save();
      ctx.beginPath();
      body();
      ctx.clip();
      ctx.fillStyle = "rgba(255,252,244,.8)";
      ctx.beginPath();
      ctx.moveTo(36, 2);
      ctx.quadraticCurveTo(5, 7, -30, 1);
      ctx.lineTo(-30, 24);
      ctx.lineTo(36, 24);
      ctx.fill();
      ctx.strokeStyle = "rgba(80,30,15,.25)";
      ctx.lineWidth = 1.4;
      for (let a = -14; a <= 6; a += 9) {
        for (let b = -12; b <= 0; b += 8) {
          ctx.beginPath();
          ctx.arc(a + (b % 16 ? 4 : 0), b, 5, -1.2, 1.2);
          ctx.stroke();
        }
      }
      ctx.beginPath();
      ctx.arc(8, 0, 13, -1, 1);
      ctx.stroke();
      ctx.restore();
      ctx.save();
      ctx.translate(4, 4);
      ctx.rotate(Math.sin(1 + y * 0.05) * 0.4);
      poly([[0, 0], [-15, 4], [-10, 13]], fin, 3, 1);
      ctx.restore();
      disc(20, -5, 6, "#FFFFFF", 2);
      ctx.fillStyle = "#3D2A23";
      ctx.beginPath();
      ctx.arc(21.5, -5, 3.2, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(22.6, -6.4, 1.1, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = "#3D2A23";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(33, 3);
      ctx.quadraticCurveTo(28, 7, 25, 5);
      ctx.stroke();
      ctx.restore();
    }

    function boatBody() {
      poly([[0, -118], [0, -30], [-54, -30]], "#FFFFFF");
      poly([[0, -118], [54, -30], [0, -30]], "#EFE3D2");
      poly([[-84, -36], [-30, -48], [34, -48], [84, -36], [0, -30]], "#C9AE93", 3, 1);

      // The captain: a paperclip with eyes.
      ctx.save();
      ctx.translate(30, -38);
      ctx.strokeStyle = "#7C8791";
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-3, 4);
      ctx.lineTo(-3, -18);
      ctx.arc(2, -18, 5, Math.PI, TAU);
      ctx.lineTo(7, 6);
      ctx.arc(0, 6, 7, 0, Math.PI);
      ctx.lineTo(-7, -24);
      ctx.arc(1, -24, 8, Math.PI, TAU);
      ctx.lineTo(9, 0);
      ctx.stroke();
      for (const ex of [-3, 6]) {
        disc(ex, -25, 4, "#fff", 2);
        ctx.fillStyle = "#3D2A23";
        ctx.beginPath();
        ctx.arc(ex + 1, -25, 1.8, 0, TAU);
        ctx.fill();
      }
      ctx.restore();

      poly([[-84, -36], [0, -36], [0, 18], [-48, 18]], "#FFFDF8", 8, 5);
      poly([[0, -36], [84, -36], [48, 18], [0, 18]], "#E6D5BF", 8, 5);
    }

    function islandBody(x: number, y: number) {
      poly([[x - 100, y + 40], [x - 50, y - 22], [x, y - 44], [x + 60, y - 18], [x + 110, y + 40]], "#E9B56B", 10, -3);
      poly([[x + 18, y - 38], [x + 24, y - 132], [x + 44, y - 132], [x + 50, y - 28]], "#FFFDF8");
      poly([[x + 21, y - 96], [x + 47, y - 96], [x + 48, y - 74], [x + 20, y - 74]], "#C05F41", 0, 0);
      poly([[x + 18, y - 132], [x + 34, y - 154], [x + 50, y - 132]], "#C05F41");
      poly([[x - 38, y - 20], [x - 34, y - 76], [x - 28, y - 76], [x - 28, y - 20]], "#8A5A44");
      for (const a of [-2.9, -2.2, -1, -0.2]) {
        const cx = x - 31;
        const cy = y - 76;
        poly(
          [
            [cx, cy],
            [cx + Math.cos(a - 0.25) * 26, cy + Math.sin(a - 0.25) * 26],
            [cx + Math.cos(a) * 44, cy + Math.sin(a) * 44 + 12],
          ],
          "#6F8F6A",
        );
      }
    }

    return { poly, disc, matteDisc, cloud, fish, boatBody, islandBody };
  }

  let spriteK = 1;
  function makeSprite(
    w: number,
    h: number,
    ax: number,
    ay: number,
    paint: (p: ReturnType<typeof makePainter>) => void,
  ): Sprite {
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.ceil(w * spriteK));
    cv.height = Math.max(1, Math.ceil(h * spriteK));
    const c = cv.getContext("2d")!;
    c.setTransform(spriteK, 0, 0, spriteK, ax * spriteK, ay * spriteK);
    paint(makePainter(c));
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

  // Adaptive quality: hold the panel's refresh rate by trading a little
  // drawing resolution, never the frame timing.
  let quality = 0.7;
  const Q_MIN = 0.45;
  const Q_MAX = 0.86;
  let targetMs = 1000 / 60;
  let deltaAvg = 1000 / 60;
  let workAvg = 4;
  let probe: number[] = [];
  let probeDone = false;
  let badStreak = 0;
  let goodStreak = 0;
  let lastQualityChange = 0;
  let frameCount = 0;
  const recent: number[] = [];
  const stats = {
    fps: 60,
    avgMs: 16.7,
    workMs: 4,
    quality,
    refresh: 60,
    frames: 0,
    slow: 0,
    maxMs: 0,
    qchanges: 0,
    log: [] as { t: number; ms: number; q: number }[],
  };
  (window as unknown as { __EI_BOOT_STATS__?: typeof stats }).__EI_BOOT_STATS__ = stats;

  function layout() {
    S = Math.min(window.innerHeight / 844, window.innerWidth / 390);
    if (!isFinite(S) || S <= 0) S = 1;
    W = window.innerWidth / S;
    H = window.innerHeight / S;
    canvas.width = Math.max(1, Math.round(window.innerWidth * dpr * quality));
    canvas.height = Math.max(1, Math.round(window.innerHeight * dpr * quality));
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
    const [b, a, l, v] = WAVES[i];
    const ph = (x / l) * TAU + t * v;
    const crest = Math.pow((Math.sin(ph + 0.3 * Math.cos(ph) * Math.sign(v)) + 1) / 2, 1.7);
    let y = H * b + a * 0.7 - a * 2 * crest + a * 0.3 * Math.sin((x / l) * TAU * 0.43 - t * v * 0.8 + i * 2);
    for (const r of rings) {
      const d = Math.abs(x - r.x);
      const e = d - r.age * 180;
      y += Math.sin(e / 14) * 9 * Math.exp(-Math.abs(e) / 30) * (1 - r.age / 1.6);
    }
    return y;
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
    g!.save();
    g!.translate(x, y);
    if (rot) g!.rotate(rot);
    g!.scale(sc * flipX, sc * flipY);
    g!.drawImage(spr.c, -spr.ax, -spr.ay, spr.w, spr.h);
    g!.restore();
  }

  function drawWave(i: number) {
    const [b, a] = WAVES[i];
    const col = mixRGB(WAVE_COLS[i][0], WAVE_COLS[i][1], i === 0 ? duskCache : 0);
    const pts: Pt[] = [];
    for (let x = -60; x <= W + 64; x += 4) pts.push([x, sea(i, x)]);

    g!.beginPath();
    pts.forEach(([x, y], n) => (n ? g!.lineTo(x, y) : g!.moveTo(x, y)));
    g!.lineTo(W + 64, H + 40);
    g!.lineTo(-60, H + 40);
    g!.closePath();
    const grad = g!.createLinearGradient(0, H * b - a * 2, 0, Math.min(H + 30, H * b + Math.max(150, H * 0.26)));
    grad.addColorStop(0, rgb(mixRGB(col, [255, 243, 224], 0.24)));
    grad.addColorStop(0.38, rgb(col));
    grad.addColorStop(1, rgb(mixRGB(col, [70, 20, 10], 0.3)));
    g!.fillStyle = grad;
    g!.fill();

    // Lit cut edge along the paper crest.
    g!.beginPath();
    pts.forEach(([x, y], n) => (n ? g!.lineTo(x, y) : g!.moveTo(x, y)));
    g!.strokeStyle = "rgba(255,240,218,.52)";
    g!.lineWidth = 3.2;
    g!.lineJoin = "round";
    g!.stroke();

    // Puff caps on the crest peaks.
    for (let n = 4; n < pts.length - 4; n++) {
      const y = pts[n][1];
      if (
        y < pts[n - 1][1] &&
        y <= pts[n + 1][1] &&
        y < pts[n - 4][1] &&
        y < pts[n + 4][1] &&
        y < H * b - a * 0.5
      ) {
        const seg = pts.slice(Math.max(0, n - 6), n + 7);
        const m = seg.length - 1;
        const th = 4 + i * 1.6;
        g!.beginPath();
        seg.forEach(([xx, yy], j) =>
          j ? g!.lineTo(xx, yy - Math.sin((j / m) * Math.PI) * 2) : g!.moveTo(xx, yy),
        );
        for (let j = m; j >= 0; j--) {
          g!.lineTo(seg[j][0], seg[j][1] + Math.pow(Math.sin((j / m) * Math.PI), 1.5) * th);
        }
        g!.fillStyle = "#FFF8EC";
        g!.fill();
      }
    }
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

  function applyQuality() {
    stats.qchanges++;
    recent.length = 0;
    canvas.width = Math.max(1, Math.round(window.innerWidth * dpr * quality));
    canvas.height = Math.max(1, Math.round(window.innerHeight * dpr * quality));
    buildBackgrounds();
    stats.quality = +quality.toFixed(2);
  }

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
      deltaAvg += (realDtMs - deltaAvg) * 0.06;
      workAvg += (workMs - workAvg) * 0.06;
      if (probeDone) {
        stats.frames++;
        if (realDtMs > targetMs * 1.45) {
          stats.slow++;
          if (stats.log.length < 30) stats.log.push({ t: Math.round(now), ms: +realDtMs.toFixed(1), q: +quality.toFixed(2) });
        }
        if (realDtMs > stats.maxMs) stats.maxMs = +realDtMs.toFixed(1);
        recent.push(realDtMs);
        if (recent.length > 24) recent.shift();
      }
      if (!probeDone) {
        probe.push(realDtMs);
        if (probe.length >= 60) {
          const sorted = probe.slice().sort((a, b) => a - b);
          const low = sorted[Math.floor(sorted.length * 0.2)];
          targetMs = low < 12 ? 1000 / 120 : 1000 / 60;
          probeDone = true;
          stats.refresh = Math.round(1000 / targetMs);
        }
      } else {
        if (targetMs > 12 && deltaAvg < 11) {
          // Late proof of a high-refresh panel: adopt 120Hz so the controller
          // keeps the canvas light enough for it.
          targetMs = 1000 / 120;
          stats.refresh = 120;
        }
        if (recent.length >= 16 && now - lastQualityChange > 900) {
          const slowLimit = targetMs * 1.2;
          let slowCount = 0;
          for (const ms of recent) if (ms > slowLimit) slowCount++;
          const slowRatio = slowCount / recent.length;
          if (slowRatio > 0.3) {
            badStreak++;
            goodStreak = 0;
          } else if (slowRatio === 0 && deltaAvg < targetMs * 1.08 && workAvg < targetMs * 0.42) {
            goodStreak++;
            badStreak = 0;
          } else {
            badStreak = 0;
            goodStreak = 0;
          }
          if (badStreak > 1 && quality > Q_MIN) {
            quality = Math.max(Q_MIN, quality - 0.12);
            badStreak = 0;
            goodStreak = 0;
            lastQualityChange = now;
            applyQuality();
          } else if (goodStreak > 110 && quality < Q_MAX) {
            quality = Math.min(Q_MAX, quality + 0.06);
            badStreak = 0;
            goodStreak = 0;
            lastQualityChange = now;
            applyQuality();
          }
        }
      }
      if (frameCount++ % 12 === 0) {
        stats.fps = Math.round(1000 / deltaAvg);
        stats.avgMs = +deltaAvg.toFixed(2);
        stats.workMs = +workAvg.toFixed(2);
        stats.quality = +quality.toFixed(2);
      }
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
