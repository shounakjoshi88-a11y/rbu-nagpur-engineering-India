// Paper Dash boot stage: a paper boat sailing across paper waves toward a
// little lighthouse island. Ported from Paper_Dash_loading_screen_v6 with
// progress driven by real app readiness, and the final line signing off as
// EI Admin. The round EI masthead lives in the boot header markup.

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

const TAU = Math.PI * 2;

const LINES = [
  "Folding the boat. Instructions were in another language.",
  "Captain is a paperclip. We had a small budget.",
  "A fish wants to board. It has no ticket.",
  "Nearly there. Please nobody sneeze.",
  "Ashore! EI Admin is ready, only slightly soggy.",
];

export function mountPaperDash(canvas: HTMLCanvasElement, els: DashEls): PaperDashHandle {
  const g = canvas.getContext("2d");
  if (!g) return { set() {}, stop() {} };

  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const R = Math.random;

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

  const onPointerMove = (e: PointerEvent) => {
    mx = (e.clientX / window.innerWidth) * 2 - 1;
    my = (e.clientY / window.innerHeight) * 2 - 1;
  };
  window.addEventListener("pointermove", onPointerMove, { passive: true });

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
  const paper = g.createPattern(grain, "repeat");

  function size() {
    const d = Math.min(window.devicePixelRatio || 1, 2);
    S = Math.min(window.innerHeight / 844, window.innerWidth / 390);
    W = window.innerWidth / S;
    H = window.innerHeight / S;
    canvas.width = Math.round(window.innerWidth * d);
    canvas.height = Math.round(window.innerHeight * d);
    g!.setTransform(d * S, 0, 0, d * S, 0, 0);
  }
  window.addEventListener("resize", size);
  size();

  const mix = (a: RGB, b: RGB, k: number) =>
    `rgb(${a.map((v, i) => Math.floor(v + (b[i] - v) * k)).join(",")})`;
  const clamp = (v: number) => Math.max(0, Math.min(1, v));

  function sheet(path: () => void, fill: string, blur = 14, oy = -5, depth = 0) {
    g!.save();
    if (depth) {
      g!.translate(depth * 0.6, depth);
      g!.beginPath();
      path();
      g!.shadowColor = "rgba(70,20,10,.38)";
      g!.shadowBlur = blur + 6;
      g!.shadowOffsetY = 6;
      g!.fillStyle = fill;
      g!.fill();
      g!.shadowColor = "transparent";
      g!.fillStyle = "rgba(80,25,15,.34)";
      g!.fill();
      g!.translate(-depth * 0.6, -depth);
    }
    g!.beginPath();
    path();
    if (!depth) {
      g!.shadowColor = "rgba(80,30,15,.28)";
      g!.shadowBlur = blur;
      g!.shadowOffsetY = oy;
    }
    g!.fillStyle = fill;
    g!.fill();
    g!.shadowColor = "transparent";
    g!.fillStyle = paper!;
    g!.fill();
    g!.restore();
  }

  function light(path: () => void, x0: number, y0: number, x1: number, y1: number) {
    const l = g!.createLinearGradient(x0, y0, x1, y1);
    l.addColorStop(0, "rgba(255,255,255,.42)");
    l.addColorStop(0.5, "rgba(255,255,255,0)");
    l.addColorStop(1, "rgba(90,30,20,.3)");
    g!.beginPath();
    path();
    g!.fillStyle = l;
    g!.fill();
  }

  function poly(pts: Pt[], col: string, b = 4, o = 2, d?: number) {
    const path = () => {
      pts.forEach((v, i) => (i ? g!.lineTo(v[0], v[1]) : g!.moveTo(v[0], v[1])));
      g!.closePath();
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

  function disc(x: number, y: number, r: number, col: string, b = 8) {
    const path = () => g!.arc(x, y, r, 0, TAU);
    sheet(path, col, b, 3, r > 10 ? 5 : 0);
    if (r > 3) {
      const l = g!.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.05, x, y, r);
      l.addColorStop(0, "rgba(255,255,255,.6)");
      l.addColorStop(0.55, "rgba(255,255,255,0)");
      l.addColorStop(1, "rgba(110,35,15,.38)");
      g!.beginPath();
      path();
      g!.fillStyle = l;
      g!.fill();
    }
  }

  const waves: [number, number, number, number][] = [
    [0.57, 7, 104, 0.8],
    [0.62, 10, 148, -1.1],
    [0.68, 13, 196, 1.25],
    [0.75, 18, 170, -1.55],
    [0.84, 16, 142, 1.9],
  ];

  function sea(i: number, x: number) {
    const [b, a, l, v] = waves[i];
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

  function wave(i: number, col: string) {
    const [b, a] = waves[i];
    const pts: Pt[] = [];
    for (let x = -60; x <= W + 64; x += 4) pts.push([x, sea(i, x)]);
    const body = (dy: number) => {
      pts.forEach(([x, y], n) => (n ? g!.lineTo(x, y + dy) : g!.moveTo(x, y + dy)));
      g!.lineTo(W + 64, H + 40);
      g!.lineTo(-60, H + 40);
      g!.closePath();
    };
    sheet(() => body(0), col, 22, -7);
    g!.save();
    g!.beginPath();
    body(0);
    g!.clip();
    g!.fillStyle = "rgba(255,236,212,.55)";
    g!.fill(); // lit cut edge
    g!.beginPath();
    body(7 + i);
    g!.shadowColor = "rgba(90,30,15,.3)";
    g!.shadowBlur = 5;
    g!.shadowOffsetY = -2;
    g!.fillStyle = col;
    g!.fill();
    g!.shadowColor = "transparent";
    g!.fillStyle = paper!;
    g!.fill();
    const sh = g!.createLinearGradient(0, H * b - a, 0, H * b + 110);
    sh.addColorStop(0, "rgba(255,225,195,.3)");
    sh.addColorStop(0.35, "rgba(255,225,195,0)");
    sh.addColorStop(1, "rgba(75,15,10,.34)");
    g!.fillStyle = sh;
    g!.fill();
    g!.restore();
    for (let n = 4; n < pts.length - 4; n++) {
      const y = pts[n][1];
      if (
        y < pts[n - 1][1] &&
        y <= pts[n + 1][1] &&
        y < pts[n - 4][1] &&
        y < pts[n + 4][1] &&
        y < H * b - a * 0.5
      ) {
        const seg = pts.slice(Math.max(0, n - 7), n + 8);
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
        g!.shadowColor = "rgba(90,30,15,.28)";
        g!.shadowBlur = 4;
        g!.shadowOffsetY = 3;
        g!.fill();
        g!.shadowColor = "transparent";
      }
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
        g!.moveTo(x + (a + r) * s, y + b * s);
        g!.arc(x + a * s, y + b * s, r * s, 0, TAU);
      });
    sheet(path, "#F6E3D4", 14, 6, 7 * s);
    g!.save();
    g!.beginPath();
    path();
    g!.clip();
    for (const [a, b, r] of [puffs[3], puffs[0], puffs[2], puffs[1]]) {
      const cx = x + a * s;
      const cy = y + b * s;
      const R2 = r * s;
      const l = g!.createRadialGradient(cx - R2 * 0.3, cy - R2 * 0.45, 1, cx, cy, R2 * 1.05);
      l.addColorStop(0, "#FFFFFF");
      l.addColorStop(0.65, "#FFF6EC");
      l.addColorStop(1, "rgba(232,190,170,0)");
      g!.fillStyle = l;
      g!.beginPath();
      g!.arc(cx, cy, R2 * 1.05, 0, TAU);
      g!.fill();
    }
    g!.restore();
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

  const onPointerDown = (e: PointerEvent) => {
    const x = e.clientX / S;
    const y = sea(2, x);
    rings.push({ x, age: 0 });
    splash(x, y, 14);
  };
  canvas.addEventListener("pointerdown", onPointerDown);

  function boat(x: number, y: number, ang: number) {
    g!.save();
    g!.translate(x, y);
    g!.rotate(ang);
    poly([[0, -118], [0, -30], [-54, -30]], "#FFFFFF");
    poly([[0, -118], [54, -30], [0, -30]], "#EFE3D2");
    poly([[-84, -36], [-30, -48], [34, -48], [84, -36], [0, -30]], "#C9AE93", 3, 1);
    const w = Math.sin(t * 7) * 5;
    poly([[0, -118], [0, -134], [2, -134], [2, -118]], "#3D2A23", 0, 0);
    poly([[2, -134], [28, -129 + w], [2, -121]], "#D97757");

    // The captain: a paperclip with eyes.
    g!.save();
    g!.translate(30, -38 + Math.sin(t * 4) * 1.5);
    g!.strokeStyle = "#7C8791";
    g!.lineWidth = 3;
    g!.lineCap = "round";
    g!.beginPath();
    g!.moveTo(-3, 4);
    g!.lineTo(-3, -18);
    g!.arc(2, -18, 5, Math.PI, TAU);
    g!.lineTo(7, 6);
    g!.arc(0, 6, 7, 0, Math.PI);
    g!.lineTo(-7, -24);
    g!.arc(1, -24, 8, Math.PI, TAU);
    g!.lineTo(9, 0);
    g!.stroke();
    for (const ex of [-3, 6]) {
      disc(ex, -25, 4, "#fff", 2);
      g!.fillStyle = "#3D2A23";
      g!.beginPath();
      g!.arc(ex + 1, -25, 1.8, 0, TAU);
      g!.fill();
    }
    g!.restore();

    poly([[-84, -36], [0, -36], [0, 18], [-48, 18]], "#FFFDF8", 8, 5);
    poly([[0, -36], [84, -36], [48, 18], [0, 18]], "#E6D5BF", 8, 5);
    g!.restore();
  }

  function drawFish(
    x: number,
    y: number,
    ang: number,
    s: number,
    col: string,
    fin: string,
    flip: number,
  ) {
    g!.save();
    g!.translate(x, y);
    g!.rotate(ang);
    g!.scale(s, s * flip);
    const wag = Math.sin(t * 14 + x * 0.02) * 0.32;
    g!.save();
    g!.translate(-24, 0);
    g!.rotate(wag);
    poly([[3, 0], [-24, -19], [-16, -2]], fin, 4, 2);
    poly([[3, 0], [-16, -2], [-24, 17]], col, 4, 2);
    g!.restore();
    poly([[-10, -12], [0, -29], [13, -14]], fin, 3, 1);
    poly([[-8, 11], [-4, 23], [8, 13]], fin, 3, 1);
    const body = () => {
      g!.moveTo(34, 1);
      g!.bezierCurveTo(22, -19, -6, -21, -27, -4);
      g!.lineTo(-27, 4);
      g!.bezierCurveTo(-6, 21, 22, 19, 34, 1);
      g!.closePath();
    };
    sheet(body, col, 8, 3, 3);
    light(body, 0, -20, 8, 20);
    g!.save();
    g!.beginPath();
    body();
    g!.clip();
    g!.fillStyle = "rgba(255,252,244,.8)";
    g!.beginPath();
    g!.moveTo(36, 2);
    g!.quadraticCurveTo(5, 7, -30, 1);
    g!.lineTo(-30, 24);
    g!.lineTo(36, 24);
    g!.fill();
    g!.strokeStyle = "rgba(80,30,15,.25)";
    g!.lineWidth = 1.4;
    for (let a = -14; a <= 6; a += 9) {
      for (let b = -12; b <= 0; b += 8) {
        g!.beginPath();
        g!.arc(a + (b % 16 ? 4 : 0), b, 5, -1.2, 1.2);
        g!.stroke();
      }
    }
    g!.beginPath();
    g!.arc(8, 0, 13, -1, 1);
    g!.stroke();
    g!.restore();
    g!.save();
    g!.translate(4, 4);
    g!.rotate(Math.sin(t * 9 + y * 0.05) * 0.4);
    poly([[0, 0], [-15, 4], [-10, 13]], fin, 3, 1);
    g!.restore();
    disc(20, -5, 6, "#FFFFFF", 2);
    g!.fillStyle = "#3D2A23";
    g!.beginPath();
    g!.arc(21.5, -5, 3.2, 0, TAU);
    g!.fill();
    g!.fillStyle = "#fff";
    g!.beginPath();
    g!.arc(22.6, -6.4, 1.1, 0, TAU);
    g!.fill();
    g!.strokeStyle = "#3D2A23";
    g!.lineWidth = 1.5;
    g!.beginPath();
    g!.moveTo(33, 3);
    g!.quadraticCurveTo(28, 7, 25, 5);
    g!.stroke();
    g!.restore();
  }

  const kinds: [string, string][] = [
    ["#F0B267", "#E08A45"],
    ["#FFFDF8", "#D97757"],
    ["#8DB5A8", "#5F8F86"],
  ];

  function jumper(x: number, dir: number, delay: number, kind: number, s: number): Fish {
    return { x, dir, u: -delay, kind, s, out: false };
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
      const [col, fin] = kinds[h.kind];
      drawFish(x, y, ang, h.s, col, fin, h.dir);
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
      drawFish(
        x,
        H * (0.875 + i * 0.022) + Math.sin(t * 1.6 + i * 2) * 6,
        d > 0 ? Math.sin(t * 2 + i) * 0.08 : Math.PI - Math.sin(t * 2 + i) * 0.08,
        0.55 + i * 0.08,
        "#4A1D12",
        "#4A1D12",
        d,
      );
    }
    g!.restore();
  }

  function island(k: number, dusk: number) {
    const x = W + 110 - k * 195;
    const y = H * 0.62 + Math.sin(t) * 2;
    poly([[x - 100, y + 40], [x - 50, y - 22], [x, y - 44], [x + 60, y - 18], [x + 110, y + 40]], "#E9B56B", 10, -3);
    poly([[x + 18, y - 38], [x + 24, y - 132], [x + 44, y - 132], [x + 50, y - 28]], "#FFFDF8");
    poly([[x + 21, y - 96], [x + 47, y - 96], [x + 48, y - 74], [x + 20, y - 74]], "#C05F41", 0, 0);
    poly([[x + 18, y - 132], [x + 34, y - 154], [x + 50, y - 132]], "#C05F41");
    if (dusk > 0.3) {
      g!.save();
      g!.globalAlpha = (dusk - 0.3) * 0.6;
      g!.translate(x + 34, y - 124);
      g!.rotate(Math.PI + Math.sin(t * 1.3) * 0.35);
      poly([[0, 0], [190, -28], [190, 28]], "#FFE3A3", 0, 0);
      g!.restore();
    }
    poly([[x - 38, y - 20], [x - 34, y - 76], [x - 28, y - 76], [x - 28, y - 20]], "#8A5A44");
    for (const a of [-2.9, -2.2, -1, -0.2]) {
      const s = Math.sin(t * 1.5 + a) * 0.06;
      const cx = x - 31;
      const cy = y - 76;
      poly(
        [
          [cx, cy],
          [cx + Math.cos(a + s - 0.25) * 26, cy + Math.sin(a + s - 0.25) * 26],
          [cx + Math.cos(a + s) * 44, cy + Math.sin(a + s) * 44 + 12],
        ],
        "#6F8F6A",
      );
    }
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

  function frame(now: number) {
    if (!alive) return;
    const dt = Math.max(0, Math.min((now - last) / 1000, 0.05));
    last = now;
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

    const sky = g!.createLinearGradient(0, 0, 0, H * 0.65);
    // Dawn sky starts from the app's own paper white so the native splash hands off cleanly.
    sky.addColorStop(0, mix([250, 249, 245], [244, 210, 196], dusk));
    sky.addColorStop(1, mix([252, 226, 200], [240, 160, 120], dusk));
    g!.fillStyle = sky;
    g!.fillRect(0, 0, W, H);
    g!.fillStyle = paper!;
    g!.fillRect(0, 0, W, H);

    // The EI sun: terracotta disc with twelve paper rays.
    const sx = W * (0.78 - 0.2 * k);
    const sy = H * (0.3 + 0.22 * dusk);
    g!.save();
    g!.translate(sx + px * 4, sy + py * 3);
    g!.rotate(t * 0.12);
    for (let i = 0; i < 12; i++) {
      g!.rotate(TAU / 12);
      poly([[-7, -64], [0, -88 - Math.sin(t * 2 + i) * 4], [7, -64]], "rgba(240,178,103,.55)", 0, 0);
    }
    g!.restore();
    sheet(() => g!.arc(sx + px * 4, sy + py * 3, 52, 0, TAU), mix([240, 178, 103], [233, 130, 80], dusk), 20, -5);

    (
      [
        [0, 0.34, 0.9, 11],
        [0.45, 0.41, 0.6, 7],
        [0.75, 0.25, 0.45, 5],
      ] as [number, number, number, number][]
    ).forEach(([o, y, s, v]) =>
      cloud(((o * W + t * v + 40) % (W + 200)) - 110 + px * v * 1.4, H * y + py * v * 0.6, s * 1.08),
    );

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
    g!.translate(px * 3, py * 0);
    wave(0, mix([240, 196, 170], [222, 150, 135], dusk));
    g!.restore();

    island(clamp((k - 0.45) / 0.5), dusk);

    g!.save();
    g!.translate(px * 6, py * 2);
    wave(1, "#EBB097");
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
    boat(bx, by - 4, ang);
    if (!calm && !done && R() < 0.35) {
      drops.push({ x: bx - 70, y: by, vx: -30 - R() * 60, vy: -20 - R() * 70, a: 0.9, s: 2 + R() * 3 });
    }

    g!.save();
    g!.translate(px * 9, py * 4);
    wave(2, "#D97757");
    g!.restore();

    nextFish -= calm ? 0 : dt;
    if (nextFish < 0 && !fish.length) {
      const x = W * (0.18 + R() * 0.45);
      const d = R() < 0.5 ? 1 : -1;
      const k0 = Math.floor(R() * 3);
      fish = [jumper(x, d, 0, k0, 1), jumper(x - d * 46, d, 0.22, (k0 + 1) % 3, 0.72)];
      if (R() < 0.5) fish.push(jumper(x - d * 82, d, 0.42, (k0 + 2) % 3, 0.55));
      nextFish = 1.8 + R() * 1.8;
    }
    leap(dt);

    g!.save();
    g!.translate(px * 12, py * 6);
    wave(3, "#C05F41");
    g!.restore();
    g!.save();
    g!.translate(px * 15, py * 8);
    wave(4, "#A84C33");
    g!.restore();
    swimmers();

    drops = drops.filter((d) => (d.a -= dt * 1.1) > 0);
    for (const d of drops) {
      d.vy += 520 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      g!.globalAlpha = d.a;
      g!.fillStyle = "#FFFDF8";
      g!.beginPath();
      g!.arc(d.x, d.y, d.s, 0, TAU);
      g!.fill();
    }
    g!.globalAlpha = 1;
    rings = rings.filter((r) => (r.age += dt) < 1.6);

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

    // Final paper grain wash.
    g!.fillStyle = paper!;
    g!.fillRect(0, 0, W, H);
    g!.save();
    g!.globalAlpha = 0.55;
    g!.translate(61, 37);
    g!.fillRect(-61, -37, W, H);
    g!.restore();

    const n = Math.floor(p);
    els.pct.textContent = `${n}%`;
    els.pct.setAttribute("aria-valuenow", String(n));
    say(n >= 100 ? 4 : Math.floor(n / 25));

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
      window.removeEventListener("resize", size);
      canvas.removeEventListener("pointerdown", onPointerDown);
    },
  };
}
