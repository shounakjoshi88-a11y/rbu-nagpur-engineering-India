// The canopy is painted once, not on a visitor's animation thread.
// Coordinates are in design space. Seeded noise keeps every export aligned.
import { createCanvas, Path2D } from "@napi-rs/canvas";
import { writeFileSync, copyFileSync } from "node:fs";
const tau = Math.PI * 2,
  { sin, cos, pow } = Math;
let seed = 2047;
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
}
const range = (a, b) => a + (b - a) * random(),
  pick = (arr) => arr[Math.floor(random() * arr.length)];
let c;
function surface(w, h, scale = 1.5) {
  const canvas = createCanvas(Math.round(w * scale), Math.round(h * scale));
  c = canvas.getContext("2d");
  c.scale(scale, scale);
  c.lineCap = "round";
  c.lineJoin = "round";
  return canvas;
}
function exportWebp(canvas, name, width, q = 87) {
  const output = createCanvas(width, Math.round((width * canvas.height) / canvas.width));
  const ctx = output.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(canvas, 0, 0, output.width, output.height);
  writeFileSync("public/art/" + name + ".webp", output.toBuffer("image/webp", q));
}
function dot(x, y, r, color) {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, tau);
  c.fill();
}
function path(p, color, w) {
  const shape = typeof p === "string" ? new Path2D(p) : p;
  if (w) {
    c.strokeStyle = color;
    c.lineWidth = w;
    c.stroke(shape);
  } else {
    c.fillStyle = color;
    c.fill(shape);
  }
}
function line(x, y, X, Y, col, w) {
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(X, Y);
  c.strokeStyle = col;
  c.lineWidth = w;
  c.stroke();
}
function ramp(gradient, stops) {
  stops.forEach(([at, color]) => gradient.addColorStop(at, color));
  return gradient;
}
function leaf(x, y, a, r, col, vein) {
  c.save();
  c.translate(x, y);
  c.rotate(a);
  c.beginPath();
  c.moveTo(0, 0);
  c.bezierCurveTo(r * 0.12, -r * 0.31, r * 0.58, -r * 0.46, r, 0);
  c.bezierCurveTo(r * 0.5, r * 0.33, r * 0.2, r * 0.32, 0, 0);
  c.fillStyle = col;
  c.fill();
  if (vein) line(0, 0, r * 0.75, 0, vein, 0.6);
  c.restore();
}
function halo(x, y, r) {
  const col = "#ffd483";
  const glow = ramp(c.createRadialGradient(x, y, 0, x, y, r * 1.79), [
    [0, "#ffd875"],
    [0.5, "#f99738"],
    [0.64, "#fc7e3166"],
    [1, "#f0912000"],
  ]);
  c.fillStyle = glow;
  c.fillRect(0, 0, 1600, 820);
  dot(
    x,
    y,
    r,
    ramp(c.createLinearGradient(0, y - r, 0, y + r), [
      [0, "#f48231"],
      [0.52, "#ffb345"],
      [1, "#ffe8a5"],
    ]),
  );
  c.save();
  c.translate(x, y);
  for (let rad of [r - 13, r - 8, r + 9, r + 15, r + 53]) {
    c.beginPath();
    c.arc(0, 0, rad, 0, tau);
    c.strokeStyle = "#ffd891ab";
    c.lineWidth = 1;
    c.stroke();
  }
  for (let i = 0; i < 96; i++) {
    c.rotate(tau / 96);
    const a = r + 17,
      b = i % 2 ? r + 52 : r + 43;
    path("M-9 " + a + " Q-9 " + (a + 13) + " 0 " + b + " Q9 " + (a + 13) + " 9 " + a, "#ffda91a0", 1);
    dot(0, r + 35, 1.8, col);
    dot(0, r + 5, 1.5, col);
    dot(0, r + 59, 1.2, col);
    line(0, r + 64, 0, r + range(67, 108), "#fdb76b7a", 0.7);
  }
  c.restore();
}
function landscape() {
  const sky = ramp(c.createLinearGradient(0, 0, 0, 820), [
    [0, "#06182a"],
    [0.38, "#0d3050"],
    [0.64, "#225074"],
    [0.85, "#ec8458"],
    [1, "#f4a24a"],
  ]);
  c.fillStyle = sky;
  c.fillRect(0, 0, 1600, 820);
  halo(1040, 461, 223);
  for (let i = 0; i < 380; i++) {
    const x = range(0, 1600),
      y = range(0, 565);
    dot(x, y, range(0.25, 1.25), pick(["#fff3cd66", "#faf3cf8a", "#ffffff42"]));
  }
  for (let i = 0; i < 160; i++) {
    const y = range(470, 700),
      x = range(0, 1700);
    line(x, y, x + range(-180, 85), y, "#f4c59738", range(0.3, 1.4));
  }
  for (let z = 0; z < 4; z++) {
    const color = ["#67465f66", "#493d5d88", "#213752cc", "#122943"][z];
    let h = 0;
    for (let x = 0; x < 1600; x += 2) {
      h = h * 0.94 + range(-2, 2);
      const y = 593 + 39 * z + 38 * sin(x * 0.009 + z * 3) + 14 * sin(x * 0.028 + z * 8) + h;
      c.fillStyle = color;
      c.fillRect(x, y, 2, 830 - y);
    }
  }
  // Nagpur skyline and Deekshabhoomi.
  for (let x = 0; x < 1600;) {
    const w = range(7, 29),
      h = range(23, 75),
      y = 731 - h + 19 * sin(0.018 * x);
    c.fillStyle = pick(["#10233c", "#17304b", "#142942"]);
    c.fillRect(x, y, w, h + 80);
    if (random() < 0.3) line(x + w * 0.3, y, x + w * 0.3, y - 14, "#18293c", 1);
    for (let k = 3; k < w - 1; k += 5)
      for (let j = 5; j < h; j += 7)
        if (random() < 0.34) line(x + k, y + j, x + k + 1.4, y + j, "#ffbc6e99", 1.4);
    x += w;
  }
  c.save();
  c.translate(803, 683);
  const indigo = "#112338";
  dot(0, 0, 59, indigo);
  c.fillStyle = indigo;
  c.fillRect(-78, -6, 156, 43);
  for (let i = 0; i < 4; i++) line(-18 + i * 3, -61 - i * 6, 18 - i * 3, -61 - i * 6, indigo, 4);
  line(0, -58, 0, -94, indigo, 2);
  for (let x = -66; x < 78; x += 12) line(x, 5, x, 15, "#de9564", 2);
  c.restore();
  // Soft ink wash behind the title.
  c.fillStyle = ramp(c.createLinearGradient(160, 350, 952, 420), [
    [0, "#071932f5"],
    [0.5, "#071c35d9"],
    [1, "#09254000"],
  ]);
  c.fillRect(0, 0, 1600, 820);
  for (let i = 0; i < 160; i++) dot(range(0, 800), range(0, 705), range(0.4, 1.35), "#ffe7af68");
}
const bark = "#1c1822",
  deep = "#0c1522";
function hanging(x, y, len, w, col) {
  const r = range(-11, 11);
  const points =
    "M" +
    x +
    " " +
    y +
    "q" +
    r +
    " " +
    len * 0.3 +
    " " +
    r * 0.5 +
    " " +
    len * 0.51 +
    "t" +
    range(-6, 5) +
    " " +
    len * 0.49;
  path(points, col, w);
  if (w > 1.6) path(points, "#d5844355", 0.65);
}
function roots(x, y, n, size) {
  for (let k = 0; k < n; k++) {
    const X = x + range(-size, size);
    const h = range(47, 236) * (1 - (0.57 * Math.abs(x - X)) / size);
    hanging(X, y + range(-24, 10), h, range(0.6, 2.6), pick([bark, "#332229", "#533832"]));
    if (random() < 0.4) {
      const a = range(0, h);
      for (let j = 0; j < 6; j++)
        leaf(
          X + range(-3, 3),
          y + a + j * 4,
          j % 2 ? 0.55 : 2.6,
          range(5, 14),
          pick(["#475335", "#27322c", "#263730", "#697336"]),
        );
    }
  }
}
// Each limb is a bundle of tapered overlapping cubic strokes with individual
// strands of fine hatching. The outer strands twist down into buttress roots.
function limb(points, r1, r2, strength = 1) {
  const [x, y, a, b, d, e, u, v] = points;
  function sample(t) {
    const s = 1 - t;
    const X = s * s * s * x + 3 * t * s * s * a + 3 * t * t * s * d + t * t * t * u;
    const Y = s * s * s * y + 3 * t * s * s * b + 3 * t * t * s * e + t * t * t * v;
    const dx = s * s * (a - x) + 2 * t * s * (d - a) + t * t * (u - d);
    const dy = s * s * (b - y) + 2 * t * s * (e - b) + t * t * (v - e);
    const n = Math.hypot(dx, dy) || 1;
    return [X, Y, -dy / n, dx / n, r1 * s + r2 * t];
  }
  const steps = 50,
    pts = Array.from({ length: steps + 1 }, (_, i) => sample(i / steps));
  function grain(off, phase, jitter, from = 0, to = steps) {
    const p = new Path2D();
    for (let i = from; i <= to; i++) {
      const [X, Y, nx, ny, w] = pts[i];
      const local = off + jitter * sin(phase + i * 0.21) + 0.02 * sin(phase + i * 0.41);
      if (i === from) p.moveTo(X + nx * w * local, Y + ny * w * local);
      else p.lineTo(X + nx * w * local, Y + ny * w * local);
    }
    return p;
  }
  for (let i = 1; i <= steps; i++)
    line(...pts[i - 1].slice(0, 2), ...pts[i].slice(0, 2), bark, pts[i][4] * 2.1);
  for (let i = 0; i < r1 * 1.6 + 5; i++) {
    const off = range(-1, 1);
    const light = off > 0.35 && strength > 0.6;
    const col = light
      ? pick(["#b36432", "#c58141", "#713922", "#8b4929", "#e8a951"])
      : pick(["#48272a", "#31202a", "#251d27", "#57322b", "#0e1a23"]);
    path(
      grain(off, range(0, 6), 0.047, Math.floor(range(0, 12)), Math.floor(range(25, 51))),
      col,
      range(0.35, Math.max(0.75, r1 * 0.07)) * strength,
    );
  }
}
function banyan() {
  // Crown scaffold and hanging curtains
  for (const [x, y, h] of [
    [753, 270, 158],
    [851, 235, 226],
    [960, 295, 130],
    [1040, 327, 87],
    [1420, 240, 154],
    [1530, 260, 258],
  ]) {
    roots(x, y, 15, 38);
    hanging(x, y, h, 3, bark);
  }
  for (const [x, y, w] of [
    [893, 294, 11],
    [917, 280, 5],
    [1001, 292, 5],
    [1046, 277, 3],
    [1463, 300, 14],
    [1488, 279, 8],
    [1572, 231, 6],
  ]) {
    limb([x, y, x + 12, y + 110, x - 22, 612, x + 4, 732], w, w * 0.54, 0.76);
    for (let n = 0; n < 8; n++) hanging(x + range(-20, 20), y, range(145, 413), range(0.5, 2), bark);
  }
  for (const [x, y, f] of [
    [635, 239, 15],
    [726, 160, 23],
    [821, 205, 28],
    [945, 160, 17],
    [994, 86, 22],
    [1052, 183, 26],
    [1108, 67, 21],
    [1390, 131, 21],
    [1522, 89, 19],
    [1660, 143, 28],
    [1630, 238, 29],
  ]) {
    limb([1240, 434, 1240 + (x - 1240) * 0.32, 233, x, 393, x, y], f * 1.62, 3);
  }
  limb([1212, 411, 1046, 230, 911, 350, 650, 205], 36, 3);
  limb([1260, 473, 1353, 260, 1444, 408, 1610, 168], 42, 5);
  limb([1266, 444, 1362, 322, 1502, 352, 1636, 262], 23, 3);
  for (let x of [850, 882, 935, 995, 1003, 1093, 1368, 1424, 1525, 1550]) roots(x, 292, 11, 22);
  for (let j = 0; j < 14; j++) {
    const x = range(1100, 1370);
    limb(
      [x, range(135, 250), x + range(-80, 90), 337, range(1145, 1360), 389, range(1180, 1290), 709],
      range(10, 35),
      range(8, 25),
    );
  }
  for (let j = 0; j < 21; j++) {
    const x = range(1160, 1320),
      y = range(286, 488),
      X = range(950, 1570);
    limb(
      [x, y, x + range(-115, 88), 596, 1220 + range(-90, 90), 697, X, range(692, 764)],
      range(9, 30),
      range(4, 19),
    );
  }
  for (const [x, X] of [
    [1120, 1140],
    [1109, 1094],
    [1330, 1344],
    [1350, 1340],
    [1162, 1044],
    [1308, 1400],
  ]) {
    limb([x, 348, x + range(-32, 40), 507, x + range(-30, 30), 630, X, 712], range(3, 8), range(2, 8));
  }
}
const canopy = ["#071827", "#0a2430", "#103533", "#14463d", "#286052", "#58915f", "#9caa55", "#f1b249"];
function bough(x, y, w, depth, lit = false) {
  for (let i = 0; i < 40; i++) {
    const a = range(0, tau),
      r = Math.sqrt(random()) * w;
    const X = x + r * cos(a),
      Y = y + 0.61 * r * sin(a);
    const size = range(0.1, 0.38) * w;
    const level = Math.max(0, Math.min(4, depth + Math.floor(range(-1.5, 1.5))));
    dot(X, Y, size, canopy[level]);
    for (let j = 0; j < 37; j++) {
      const t = range(-3.14, 3.14),
        rad = range(0.48, 1.2) * size;
      const light = lit ? sin(t) : -sin(t);
      const hue = Math.max(0, Math.min(7, level + Math.floor(range(-1, 1.8) + light * 2)));
      leaf(X + rad * cos(t), Y + rad * sin(t), t + range(-1.2, 1.2), range(3, 12), canopy[hue]);
    }
  }
}
function crown() {
  for (let j = 0; j < 60; j++) {
    const x = range(690, 1690);
    const y = range(97, 220) + 53 * sin(x * 0.015) - Math.max(0, 865 - x) * 0.17;
    bough(x, y, range(53, 111), Math.floor(range(0, 3)), true);
  }
  for (let i = 0; i < 45; i++) {
    const x = range(709, 1720);
    bough(x, range(-42, 145) + 40 * sin(x * 0.018), range(64, 136), Math.floor(range(1, 4)));
  }
  // Fine individual sprigs along the edge, outlined in ochre.
  for (let j = 0; j < 72; j++) {
    const x = range(617, 1640),
      y = range(68, 263) + 42 * sin(x * 0.015);
    const angle = range(0.2, 3.12),
      r = range(25, 66);
    line(x, y, x + r * cos(angle), y + r * sin(angle), "#26342c", 1.5);
    for (let k = 1; k < 10; k++) {
      const t = (k * r) / 10;
      leaf(
        x + t * cos(angle),
        y + t * sin(angle),
        angle + (k % 2 ? -0.98 : 0.98),
        range(11, 19),
        pick(["#133431", "#295642", "#091d2b", "#384c34"]),
        "#a28038",
      );
    }
  }
}
function fringe() {
  limb([810, 74, 670, 171, 534, 75, 370, 28], 18, 2);
  for (let i = 0; i < 15; i++) {
    const x = range(431, 733);
    roots(x, 61, 5, 20);
    bough(x, 42 + (x - 550) * 0.22, range(40, 96), Math.floor(range(1, 4)), true);
  }
  for (let i = 0; i < 22; i++) {
    const x = range(328, 706);
    bough(x, (x - 512) * 0.23 - 28, range(45, 110), Math.floor(range(0, 4)));
  }
}
// Small groups of students gather along the ridge.
function figures() {
  for (const [x, y, h, skirt] of [
    [741, 746, 76, 0],
    [774, 741, 68, 1],
    [800, 736, 74, 0],
    [833, 729, 82, 0],
    [865, 722, 74, 1],
  ]) {
    c.save();
    c.translate(x, y);
    c.scale(h / 80, h / 80);
    dot(0, -73, 6, deep);
    path(
      "M-3 -70L-4 -66Q-13 -66 -12 -58L-9 -33L-10 0L-5 0L1 -27L6 0L10 0L9 -36L12 -60Q11 -66 4 -66L3 -71Z",
      deep,
    );
    if (skirt) {
      path("M-10 -54L-16 -16Q-3 -10 14 -16L9 -53Z", deep);
      dot(4, -70, 6, deep);
      path("M5 -72Q13 -68 14 -47L9 -51Z", deep);
    }
    line(-10, -58, -15, -34, deep, 4);
    line(10, -58, 14, -36, deep, 4);
    path("M5 -76Q8 -73 5 -67L12 -62", "#f39d56", 1.2);
    path("M-8 -53Q-9 -65 3 -60Q9 -59 9 -43L6 -39", "#865049", 1);
    c.restore();
  }
}
function ground() {
  path("M0 736Q154 708 340 769T773 740Q934 682 1092 692T1600 653V820H0Z", deep);
  for (let i = 0; i < 300; i++) {
    const x = range(550, 1630),
      y = range(715, 824) - 0.044 * (x - 721);
    line(x, y, x + range(5, 110), y - 3, pick(["#111929", "#232330", "#77453366"]), range(0.7, 2.2));
  }
  for (let j = 0; j < 20; j++) {
    const x = range(1050, 1420),
      X = x + range(-321, 298);
    limb(
      [range(1170, 1300), range(639, 686), x + range(-30, 40), 762, X, 698, X, range(730, 808)],
      range(5, 15),
      0.7,
    );
  }
  for (let j = 0; j < 730; j++) {
    const x = range(0, 1600),
      y = 818 - 130 * pow(Math.abs(x / 800 - 1), 7) - 25 * sin(x * 0.014) + range(0, 54);
    leaf(
      x,
      y,
      range(-2.65, -0.45),
      range(12, 82),
      pick(["#091620", "#0b2330", "#0a2431", "#101d2a", "#163739"]),
      "#67703c",
    );
  }
}
function texture() {
  const image = c.getImageData(0, 0, c.canvas.width, c.canvas.height);
  const data = image.data;
  for (let i = 0; i < data.length; i += 4) {
    const noise = (random() - 0.5) * 12;
    data[i] += noise;
    data[i + 1] += noise;
    data[i + 2] += noise;
  }
  c.putImageData(image, 0, 0);
}
function sparks() {
  for (let i = 0; i < 114; i++) {
    const x = range(605, 1590),
      y = range(134, 785),
      r = range(0.55, 2.2);
    dot(x, y, r * 5, "#ffb13d09");
    dot(x, y, r * 2, "#ffb13d2a");
    dot(x, y, r, "#ffcf6f");
  }
}
const scene = surface(1600, 820);
landscape();
banyan();
crown();
ground();
sparks();
fringe();
figures();
texture();
exportWebp(scene, "banyan", 2200, 87);
exportWebp(scene, "banyan-mid", 1512, 83);
const small = surface(1010, 820, 1);
c.drawImage(scene, -590, 0, 1600, 820);
exportWebp(small, "banyan-small", 900, 84);
copyFileSync("public/art/banyan-small.webp", "../admin/public/banyan.webp");

// A transparent bough hangs across the head of the archive. Coordinates
// leave a long, central aerial root for the animated HTML timeline to meet.
const branch = surface(1200, 290);
limb([-40, -32, 310, 119, 422, 61, 606, 143], 32, 11);
limb([1240, -30, 874, 133, 714, 52, 597, 137], 30, 10);
for (let x = 0; x < 1200; x += 34) roots(x, 66 + 42 * sin(x / 370), 8, 28);
for (let x = 0; x < 1300; x += 24)
  bough(x, 24 + 34 * sin(x / 394), range(43, 81), Math.floor(range(0, 3)), true);
for (let x = 0; x < 1300; x += 52) bough(x, -14, range(40, 103), Math.floor(range(1, 4)));
for (let i = -4; i <= 4; i++) hanging(604 + i * 2, 119, 254, 3, bark);
exportWebp(branch, "bough", 1500, 83);

exportWebp(branch, "bough-small", 820, 78);
