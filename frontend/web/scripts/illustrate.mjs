// Botanical plate of the Nagpur banyan. All drawing uses the same 1160 x 850
// space so the leaves in wind.js land on the engraved branches at every size.
import { createCanvas, Path2D } from "@napi-rs/canvas";
import { writeFileSync, copyFileSync } from "node:fs";
const { sin, cos, PI } = Math;
const ink = "#23221f",
  paper = "#faf9f5",
  clay = "#d97757";
let seed = 1957;
const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const r = (l, h) => l + rnd() * (h - l);
let c;
function page(w, h, scale = 2) {
  const canvas = createCanvas(w * scale, h * scale);
  c = canvas.getContext("2d");
  c.scale(scale, scale);
  c.lineCap = "round";
  c.lineJoin = "round";
  c.fillStyle = paper;
  c.fillRect(0, 0, w, h);
  return canvas;
}
function print(canvas, name, w, q = 88) {
  const out = createCanvas(w, Math.round((w * canvas.height) / canvas.width));
  const ctx = out.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(canvas, 0, 0, out.width, out.height);
  writeFileSync("public/art/" + name + ".webp", out.toBuffer("image/webp", q));
}
function path(d, col = ink, w = 0) {
  const p = new Path2D(d);
  if (w) {
    c.strokeStyle = col;
    c.lineWidth = w;
    c.stroke(p);
  } else {
    c.fillStyle = col;
    c.fill(p);
  }
}
function line(x, y, X, Y, w = 0.9, col = ink) {
  c.strokeStyle = col;
  c.lineWidth = w;
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(X, Y);
  c.stroke();
}
function oval(x, y, a, b, angle = 0, col = ink, w = 0) {
  c.beginPath();
  c.ellipse(x, y, a, b, angle, 0, PI * 2);
  if (w) {
    c.strokeStyle = col;
    c.lineWidth = w;
    c.stroke();
  } else {
    c.fillStyle = col;
    c.fill();
  }
}
// Cross sections of tapering limbs. Long cuts in the ink follow the grain.
function wood([x, y, a, b, d, e, X, Y], width, end, twist = 0) {
  const n = Math.ceil((Math.hypot(x - X, y - Y) + width) / 4) + 4,
    sections = [];
  let wobble = 0;
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      v = 1 - t;
    const px = v * v * v * x + 3 * t * v * v * a + 3 * t * t * v * d + t * t * t * X;
    const py = v * v * v * y + 3 * t * v * v * b + 3 * t * t * v * e + t * t * t * Y;
    const theta = Math.atan2(
      v * v * (b - y) + 2 * t * v * (e - b) + t * t * (Y - e),
      v * v * (a - x) + 2 * t * v * (d - a) + t * t * (X - d),
    );
    wobble = 0.83 * wobble + r(-1.12, 1.12);
    const thick = (v * width + t * end) * (0.94 + 0.05 * cos(23 * t) + r(-0.027, 0.027));
    // Bury the ends of overlapping limbs in the neighbouring grain.
    const base = width > 8 && y < 700 ? Math.min(1, 0.08 + t * 6) : 1;
    sections.push([px, py, -sin(theta), cos(theta), thick * base, wobble * sin(t * PI)]);
  }
  const point = (i, k) => {
    let [px, py, u, v, w, j] = sections[i];
    return [px + u * (j + w * k), py + v * (j + w * k)];
  };
  c.beginPath();
  for (let i = 0; i <= n; i++) c.lineTo(...point(i, -1));
  for (let i = n; i >= 0; i--) c.lineTo(...point(i, 1));
  c.fillStyle = ink;
  c.fill();
  if (width < 1.6) return;
  for (let j = 0; j < width * 2.6; j++) {
    let from = Math.floor(r(0, n * 0.94)),
      to = Math.min(n, from + Math.ceil(r(4, n * 0.48)));
    const k = r(-1, 1),
      phase = r(0, 6);
    c.beginPath();
    for (let i = from; i <= to; i++)
      c.lineTo(
        ...point(i, k + twist * sin((i / n) * 12 + phase) + 0.04 * sin(0.36 * i + phase) + r(-0.018, 0.018)),
      );
    c.strokeStyle = k > 0 ? "#faf9f5c0" : "#faf9f572";
    c.lineWidth = r(0.32, 1.7);
    c.stroke();
  }
}
function roots(x, y, length, number) {
  for (let i = 0; i < number; i++) {
    let X = x + r(-15, 15),
      off = r(-10, 10);
    const l = length * (i === 0 ? 1 : r(0.28, 1)),
      w = r(0.6, 1.7);
    c.beginPath();
    c.moveTo(X, y);
    for (let j = 0; j < l; j += 5) {
      off = off * 0.94 + r(-0.58, 0.58);
      c.lineTo(X + off + sin(j * 0.051 + i) * 2.1, y + j);
    }
    c.strokeStyle = ink;
    c.lineWidth = w;
    c.stroke();
  }
}
function fork(x, y, t, len, w, depth) {
  const u = x + len * cos(t),
    v = y + len * sin(t);
  const a = t + r(-0.4, 0.4);
  wood(
    [x, y, x + len * 0.54 * cos(a), y + len * 0.54 * sin(a), (u + x) * 0.5, (v + y) * 0.5, u, v],
    w,
    w * 0.44,
  );
  if (depth > 0)
    for (const angle of [-1, 1])
      fork(u, v, t + angle * r(0.28, 0.93), len * r(0.52, 0.84), w * 0.64, depth - 1);
}
// Irregular tiers of leaves, printed in clusters. The upper surfaces catch
// more light than the lower ones. Keep the small voids between branches.
function foliage(x, y, rx, ry, light = 0) {
  const clusters = [];
  for (let i = 0; i < (rx * ry) / 104; i++) {
    let a = r(0, 2 * PI),
      k = Math.sqrt(rnd()),
      v = sin(a) * k;
    clusters.push([x + cos(a) * k * rx, y + v * ry, r(0.5, 1.8), v]);
  }
  clusters.sort((a, b) => b[1] - a[1]);
  for (const [X, Y, m, v] of clusters) {
    const shade = r(0.15, 0.94) - v * 0.27 + light;
    for (let j = 0; j < 44; j++) {
      const a = r(0, PI * 2),
        k = Math.sqrt(rnd()),
        z = k * sin(a);
      const xx = X + 17 * m * k * cos(a),
        yy = Y + 10 * m * z;
      const tilt = r(-1.35, 1.35),
        size = r(1.3, 5.4);
      const color = rnd() < shade * 0.68 - z * 0.19 ? paper : ink;
      if (j % 9 === 0) line(xx, yy, xx - 6 * cos(tilt), yy - 7 * sin(tilt), 0.85);
      oval(xx, yy, size, size * r(0.24, 0.64), tilt, color, rnd() < 0.25 ? 0.85 : 0);
    }
  }
}
function tree() {
  for (const [x, y, l, n] of [
    [114, 310, 135, 4],
    [174, 303, 227, 7],
    [204, 335, 136, 4],
    [392, 343, 275, 6],
    [457, 344, 143, 3],
    [529, 292, 285, 7],
    [553, 315, 198, 4],
    [599, 307, 148, 6],
    [698, 284, 297, 6],
    [723, 309, 178, 3],
    [829, 269, 230, 7],
    [891, 270, 139, 4],
    [977, 284, 111, 3],
  ])
    roots(x, y, l, n);
  for (const [x, y, dir] of [
    [273, 431, -1],
    [345, 377, 1],
    [479, 320, 1],
    [668, 297, 1],
    [836, 274, 1],
    [278, 333, -1],
    [796, 303, -1],
  ]) {
    for (let i = 0; i < 6; i++) fork(x, y, dir > 0 ? r(-1.3, -0.03) : r(3.36, 4.2), r(54, 108), r(3, 8), 4);
  }
  for (const [p, w, e] of [
    [[280, 494, 232, 304, 112, 362, 53, 271], 21, 1],
    [[278, 493, 301, 345, 315, 256, 153, 172], 29, 4],
    [[272, 487, 328, 219, 529, 257, 599, 99], 32, 3],
    [[263, 537, 373, 228, 736, 403, 991, 170], 33, 1],
    [[388, 375, 637, 219, 769, 347, 1056, 273], 17, 1],
    [[360, 395, 512, 357, 659, 277, 706, 137], 17, 4],
    [[280, 479, 247, 271, 396, 187, 478, 163], 12, 1],
    [[480, 338, 655, 363, 740, 391, 870, 297], 9, 1],
    [[260, 439, 215, 391, 213, 324, 235, 265], 8, 1],
  ])
    wood(p, w, e);
  for (const [x, y, z, w] of [
    [207, 328, 191, 8],
    [371, 378, 355, 10],
    [505, 327, 488, 5],
    [664, 351, 681, 5],
  ]) {
    wood([x, y, x + 14, y + 57, z - 6, 602, z, 741], w, w * 0.47, 0.06);
    for (let i = -1; i < 2; i++) wood([z, 702, z, 740, z + i * 17, 734, z + i * 39, 748], w * 0.47, 0.25);
  }
  wood([235, 733, 302, 627, 216, 574, 416, 254], 57, 20, 0.07);
  wood([222, 741, 254, 573, 325, 470, 214, 295], 28, 13, 0.065);
  for (let i = 0; i < 14; i++) {
    const x = r(202, 303),
      l = r(130, 290),
      b = r(-147, 145);
    wood(
      [x + b, 747 + r(-5, 20), x - 51, 736, x + r(-44, 53), 632, 267 + (l - 180) * 0.22, 745 - l],
      r(5, 9),
      0.6,
      0.09,
    );
  }
  wood([242, 713, 283, 579, 228, 581, 304, 456], 21, 3, 0.11);
  wood([311, 418, 237, 506, 371, 726, 171, 743], 14, 4, 0.07);
  wood([326, 388, 274, 490, 211, 752, 401, 761], 16, 2, 0.075);
  wood([282, 469, 358, 630, 112, 756, 94, 750], 9, 1, 0.085);
  for (const a of [
    [93, 287, 60, 32],
    [215, 274, 135, 71],
    [344, 223, 201, 60],
    [497, 215, 140, 73],
    [733, 198, 217, 69],
    [920, 252, 165, 51],
    [1024, 294, 78, 32],
    [587, 276, 132, 46],
    [238, 174, 116, 38],
    [415, 129, 176, 61],
    [637, 122, 183, 63],
    [840, 152, 103, 51],
    [714, 208, 122, 53],
    [393, 190, 128, 42],
    [552, 88, 112, 43],
    [489, 277, 66, 39],
    [164, 338, 82, 29],
    [354, 315, 60, 23],
    [815, 282, 70, 38],
  ])
    foliage(...a);
}
function landscape() {
  oval(849, 445, 117, 117, 0, clay);
  for (let i = 0; i < 1500; i++) {
    const x = r(730, 968),
      y = r(328, 562);
    if (Math.hypot(x - 849, y - 445) < 116) line(x, y, x + r(1, 3), y, 0.8, "#faf9f540");
  }
  for (let i = 0; i < 170; i++) {
    const x = r(575, 1060),
      y = 642 + sin(x * 0.022) * 8 + r(-3, 16);
    line(x, y, x + r(2, 60), y, 0.85, "#857b68");
  }
  // Deekshabhoomi, across the city
  c.save();
  c.translate(919, 647);
  path("M-56 0 A56 56 0 0 1 56 0", paper);
  for (let i = -56; i <= 56; i += 2) {
    const h = Math.sqrt(56 * 56 - i * i);
    line(i, -h, i + (i < 0 ? 1 : -1), -h + r(1, 4) + ((h * (56 - i)) / 112) * 0.81, 0.8, "#6b6254");
  }
  path(
    "M-56 0 A56 56 0 0 1 56 0M-63 -4H63V13H-63ZM-16 -56H16M-13 -61H13M-10 -66H10M-6 -71H6M0 -54V-84",
    "#554f46",
    1.6,
  );
  for (let x = -60; x <= 60; x += 6) line(x, 0, x, 9, 3, "#655e50");
  c.restore();
  for (let i = 0; i < 190; i++) {
    const x = r(572, 1080);
    if (x < 852 || x > 988) {
      let y = 654 + r(-12, 8) - 17 * sin(x * 0.045) ** 2;
      line(x, y, x + 10, y, 0.85, "#655e50");
      line(x, y, x, 660, 1, "#756f62");
    }
  }
  for (let i = 0; i < 340; i++) {
    let x = r(55, 1090),
      y = r(657, 757);
    line(x, y, x + r(5, 63), y + r(-1, 1), 0.8, "#756f6260");
  }
  for (const [x, y, k] of [
    [1000, 457, 1],
    [1052, 420, 0.71],
    [986, 484, 0.5],
    [924, 464, 0.63],
    [1022, 484, 0.42],
  ]) {
    c.save();
    c.translate(x, y);
    c.scale(k, k);
    path("M-24 -6Q-10 -9 0 2Q9 -11 22 -10Q10 -7 2 6L-1 6Q-8 -4 -24 -6");
    c.restore();
  }
}
function floor() {
  for (let j = 0; j < 1600; j++) {
    const x = r(0, 1120),
      y = 747 + sin(x * 0.03) * 4 + r(0, 1) * (28 + 19 * sin(x * 0.005));
    line(x, y, x + r(1, 48), y + r(-2.1, 2.1), r(0.32, 1.7), rnd() < 0.4 ? "#a79d89" : ink);
  }
  for (let i = 0; i < 56; i++) {
    const x = r(18, 1100),
      y = r(735, 765);
    if (x > 378 && x < 930) continue;
    for (let j = 0; j < 13; j++) {
      let h = r(3, 42);
      line(x + r(-17, 17), y, x + r(-31, 31), y - h, r(0.51, 1.6));
    }
  }
}
function students() {
  c.save();
  c.translate(557, 743);
  // Two students with a road bicycle
  for (const x of [-68, -8]) {
    oval(x, -23, 22, 22, 0, ink, 2.4);
    oval(x, -23, 3, 3);
    for (let j = 0; j < 16; j++) line(x, -23, x + 21 * cos((j * PI) / 8), -23 + 21 * sin((j * PI) / 8), 0.58);
  }
  path("M-68 -23L-46 -48H-16L-40 -23H-68M-49 -54L-40 -23M-8 -23L-19 -60H-9M-55 -55H-45", ink, 2.6);
  oval(12, -105, 8, 10);
  path(
    "M9 -99L9 -94Q-2 -92 2 -70L2 -49L28 -47L24 -83Q23 -92 16 -93L16 -100M3 -52L7 -31L-1 -4L-6 -2L3 -1L15 -29L16 -45L26 -5L24 0H37L32 -5L26 -50",
  );
  path("M9 -88L-1 -71L-17 -61M21 -85L29 -67L32 -52", ink, 5);
  path("M26 -87Q37 -94 36 -64L28 -62Z");
  path("M6 -81L4 -58L22 -56M23 -81L27 -73", paper, 1.4);
  oval(74, -99, 8, 10);
  path(
    "M72 -100Q87 -113 87 -73L80 -71L78 -84L74 -87Q61 -88 56 -40L56 -30L86 -28L80 -76L75 -93ZM59 -35L66 -6L60 -1H72L70 -30L84 -4L80 0H90L80 -33",
  );
  path("M64 -85Q71 -89 79 -84L85 -49L87 -30L54 -32Z", clay);
  path("M67 -79L60 -59L46 -73M77 -82L83 -58", ink, 4);
  path("M71 -88Q85 -80 94 -54M61 -85L52 -62", clay, 3);
  path("M82 -82Q95 -84 95 -58L86 -55Z");
  c.restore();
}
const art = page(1160, 850, 4);
c.translate(27, 10);
c.scale(0.95, 0.97);
landscape();
tree();
floor();
students();
print(art, "banyan", 3680, 85);
print(art, "banyan-mid", 2540, 85);
print(art, "banyan-small", 1688, 85);
copyFileSync("public/art/banyan-small.webp", "../admin/public/banyan.webp");
const head = page(1200, 200, 4);
wood([0, 7, 400, -32, 760, 69, 1200, 2], 23, 7);
for (let i = 38; i < 1180; i += 41) roots(i, 16, r(58, 145), 3);
roots(600, 12, 201, 10);
for (let i = 24; i < 1196; i += 54) foliage(i, 10 + 18 * sin(i * 0.029), 64, 29, 0.16);
print(head, "bough", 3840, 90);
print(head, "bough-small", 2130, 90);
// A low-contrast tile of physical paper grain.
const tile = page(145, 145, 1);
for (let i = 0; i < 12000; i++) {
  c.fillStyle = rnd() > 0.48 ? "#141413" : "#fff";
  c.fillRect(r(0, 145), r(0, 145), 0.95, 0.95);
}
print(tile, "paper", 145, 78);
