import { TAU, WAVES, WAVE_COLS, mixRGB, rgb } from "./constants";
import type { Pt, Ring, Sprite } from "./types";

export function drawSprite(
  g: CanvasRenderingContext2D,
  spr: Sprite,
  x: number,
  y: number,
  sc = 1,
  rot = 0,
  flipX = 1,
  flipY = 1,
) {
  g.save();
  g.translate(x, y);
  if (rot) g.rotate(rot);
  g.scale(sc * flipX, sc * flipY);
  g.drawImage(spr.c, -spr.ax, -spr.ay, spr.w, spr.h);
  g.restore();
}

export function seaHeight(i: number, x: number, t: number, W: number, H: number, rings: Ring[]) {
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

export function paintWave(
  g: CanvasRenderingContext2D,
  i: number,
  W: number,
  H: number,
  t: number,
  dusk: number,
  rings: Ring[],
) {
  const [b, a] = WAVES[i];
  const col = mixRGB(WAVE_COLS[i][0], WAVE_COLS[i][1], i === 0 ? dusk : 0);
  const pts: Pt[] = [];
  for (let x = -60; x <= W + 64; x += 4) pts.push([x, seaHeight(i, x, t, W, H, rings)]);

  g.beginPath();
  pts.forEach(([x, y], n) => (n ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.lineTo(W + 64, H + 40);
  g.lineTo(-60, H + 40);
  g.closePath();
  const grad = g.createLinearGradient(0, H * b - a * 2, 0, Math.min(H + 30, H * b + Math.max(150, H * 0.26)));
  grad.addColorStop(0, rgb(mixRGB(col, [255, 243, 224], 0.24)));
  grad.addColorStop(0.38, rgb(col));
  grad.addColorStop(1, rgb(mixRGB(col, [70, 20, 10], 0.3)));
  g.fillStyle = grad;
  g.fill();

  // Lit cut edge along the paper crest.
  g.beginPath();
  pts.forEach(([x, y], n) => (n ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.strokeStyle = "rgba(255,240,218,.52)";
  g.lineWidth = 3.2;
  g.lineJoin = "round";
  g.stroke();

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
      g.beginPath();
      seg.forEach(([xx, yy], j) =>
        j ? g.lineTo(xx, yy - Math.sin((j / m) * Math.PI) * 2) : g.moveTo(xx, yy),
      );
      for (let j = m; j >= 0; j--) {
        g.lineTo(seg[j][0], seg[j][1] + Math.pow(Math.sin((j / m) * Math.PI), 1.5) * th);
      }
      g.fillStyle = "#FFF8EC";
      g.fill();
    }
  }
}
