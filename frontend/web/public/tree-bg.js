/* tree-bg.js — "the LED field" theme, v5.
   1) Hero: a dolphin of gray dots drifting across a white LED field,
      with a fading trail of gray dots behind it. Ambient, reversible,
      static under reduced motion.
   2) Events: one horizontal gulmohar branch pinned on screen. It enters
      at the LEFT edge and keeps extending RIGHTWARD as you scroll. Each
      event photograph buds at the tip (stem + bloom), drifts left as the
      branch grows past it, and fades away — so only a few are alive at
      once. Everything is scrubbed by scroll and fully reversible. */
(function (global) {
  "use strict";

  /* ============ palette + grid ============ */
  const PAL = {
    bark: "#6a4520", barkDark: "#4a2d12", barkLite: "#8a5f2e",
    moss: "#5b7a3a", olive: "#7a8f45", teal: "#2e6f4e", deep: "#1e4d38",
    leafGold: "#c9a13b",
    leafBright: "#8fbf3a", leafYellow: "#b7d24b", twig: "#4a3b2f",
    flame: "#e2702a", flameDeep: "#bd4312", flare: "#f39b3f", gold: "#e0a63e",
    dolBody: "#4a4d52", dolBelly: "#a7abb0", dolFin: "#33363a",
    dolDark: "#22252a", dolEye: "#101216",
    gray: "#8f9296", grayLite: "#c2c5c8", grayDark: "#55585c",
  };
  const RS = [0.16, 0.26, 0.36, 0.47]; // dot radius fraction of a cell

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const smooth = (t) => t * t * (3 - 2 * t);
  const easeOutC = (t) => 1 - Math.pow(1 - t, 3);
  function mulberry(seed) {
    let t = seed >>> 0;
    return function () {
      t += 0x6d2b79f5;
      let r = Math.imul(t ^ (t >>> 15), 1 | t);
      r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  }
  const hashRand = (n) => {
    const t = (n * 0x9e3779b9) >>> 0;
    let x = Math.imul(t ^ (t >>> 15), 1 | t);
    x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };

  /* === 1) the hero: a pod of gray-dot dolphins that really swim ===
     Motion ported from the ascii-sharks model: a follow-the-leader spine,
     wander + patrol-circuit steering with a limited turning circle, a
     no-swim zone over the copy, turn-backs at the edges, and a travelling
     body wave that grows toward the tail. */
  const CELL = (w) => (w < 701 ? 7 : 8);
  const SWIM_N = 20;
  const TAU = Math.PI * 2;

  const angleDiff = (a, b) => {
    let d = (b - a) % TAU;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    return d;
  };

  /* side-profile depths (fractions of LENGTH): [station, up (back), down (belly)] */
  const DEPTH = [
    [0.000, 0.017, 0.011], [0.055, 0.045, 0.029], [0.110, 0.067, 0.041],
    [0.170, 0.078, 0.055], [0.300, 0.078, 0.083], [0.420, 0.072, 0.085],
    [0.560, 0.062, 0.078], [0.700, 0.048, 0.060], [0.840, 0.029, 0.040],
    [0.940, 0.015, 0.021], [1.000, 0.006, 0.007],
  ];
  const depthAt = (s, col) => {
    for (let i = 0; i < DEPTH.length - 1; i++) {
      if (s >= DEPTH[i][0] && s <= DEPTH[i + 1][0]) {
        const f = (s - DEPTH[i][0]) / (DEPTH[i + 1][0] - DEPTH[i][0]);
        return DEPTH[i][col] + (DEPTH[i + 1][col] - DEPTH[i][col]) * f;
      }
    }
    return DEPTH[DEPTH.length - 1][col];
  };

  function mountDolphinHero(hero, options) {
    const opts = Object.assign({ seed: 42 }, options || {});
    const st = {
      W: 0, H: 0, cell: 8, dpr: 1, pod: [], bubbles: [],
      reduce: false, destroyed: false, paused: false, lt: 0, acc: 0, time: 0,
    };
    st.reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

    const fieldCv = document.createElement("canvas"); fieldCv.className = "hero-field-canvas";
    const liveCv = document.createElement("canvas"); liveCv.className = "hero-live-canvas";
    hero.prepend(liveCv); hero.prepend(fieldCv);
    for (const c of [fieldCv, liveCv]) c.setAttribute("aria-hidden", "true");
    const fq = fieldCv.getContext("2d");
    const lq = liveCv.getContext("2d");

    /* static faint lattice */
    function paintField() {
      const cell = st.cell, r = Math.max(0.7, cell * 0.085);
      fq.clearRect(0, 0, st.W, st.H);
      fq.fillStyle = "rgba(22,20,15,.055)";
      for (let y = cell * 0.5; y < st.H; y += cell) {
        fq.beginPath();
        for (let x = cell * 0.5; x < st.W; x += cell) {
          fq.moveTo(x + r, y);
          fq.arc(x, y, r, 0, 7);
        }
        fq.fill();
      }
    }

    function build() {
      const W = Math.max(300, hero.clientWidth || global.innerWidth);
      const H = Math.max(280, hero.clientHeight || 600);
      const cell = CELL(W);
      const dpr = clamp(global.devicePixelRatio || 1, 1, W * H > 2.3e6 ? 1.4 : 1.8);
      st.W = W; st.H = H; st.cell = cell; st.dpr = dpr;
      st.dcell = Math.round(cell * 0.72 * 100) / 100;   /* denser hero lattice */
      for (const c of [fieldCv, liveCv]) {
        c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
        c.style.width = W + "px"; c.style.height = H + "px";
      }
      for (const q of [fq, lq]) { q.setTransform(dpr, 0, 0, dpr, 0, 0); q.imageSmoothingEnabled = false; }
      paintField();

      const mob = W < 701;
      const minSide = Math.min(W, H);
      /* the open-water zone each dolphin must stay out of (the copy) */
      st.zone = mob
        ? { cx: W * 0.50, cy: H * 0.80, rx: W * 0.62, ry: H * 0.22 }
        : { cx: W * 0.24, cy: H * 0.50, rx: W * 0.34, ry: H * 0.34 };

      /* pod spec: [sizeMul, orbitCx, orbitCy, orbitW, orbitDir] — one lane each */
      const SPEC = mob ? [
        [1.00, 0.52, 0.18, 0.00040, 1],
        [0.70, 0.30, 0.34, 0.00052, -1],
        [0.52, 0.68, 0.44, 0.00066, 1],
      ] : [
        [1.00, 0.72, 0.30, 0.00035, -1],
        [0.70, 0.82, 0.55, 0.00048, 1],
        [0.52, 0.66, 0.78, 0.00062, -1],
      ];
      const baseL = mob ? clamp(Math.round(W * 0.60), 215, 330) : clamp(Math.round(W * 0.36), 285, 470);
      const rr = mulberry(opts.seed + 3);

      st.pod = SPEC.map((sp, i) => {
        const L = Math.round(baseL * sp[0]);
        const cx = sp[1] * W, cy = sp[2] * H;
        const orbitRadius = minSide * (0.15 + 0.04 * i);
        const a0 = (i / SPEC.length) * TAU + rr() * 0.8;
        const heading = a0 + (sp[4] * Math.PI) / 2;
        const nodes = new Float32Array(SWIM_N * 2);
        const seg = L / (SWIM_N - 1);
        for (let k = 0; k < SWIM_N; k++) {
          nodes[k * 2] = cx - Math.cos(heading) * seg * k;
          nodes[k * 2 + 1] = cy - Math.sin(heading) * seg * k;
        }
        const trail = [];
        for (let j = 0; j < 12; j++) {
          const tt = j / 11;
          trail.push({
            t: tt,
            yo: -L * 0.012 + Math.sin(tt * Math.PI) * L * 0.055 - tt * L * 0.09,
            s: tt < 0.45 ? 2 : 1,
            ph: rr() * TAU,
          });
        }
        return {
          L, nodes, heading,
          speed: 30, phase: rr() * TAU, turn: 0, wander: 0,
          orbitCx: cx, orbitCy: cy,
          orbitRadius, orbitDir: sp[4], orbitW: sp[3],
          trail, id: i + 1,
        };
      });

      /* bubbles rising across the field */
      st.bubbles = [];
      for (let i = 0; i < 9; i++) {
        st.bubbles.push({
          x: rr() * W, y0: H * (0.25 + rr() * 0.5),
          r: RS[0] * cell * (0.8 + rr() * 0.9), v: 9 + rr() * 14, ph: rr() * 6.283,
        });
      }
      st.time = 0; st.acc = 0; st.lt = 0;
    }

    /* ---------- the swim: steering + follow-the-leader spine ---------- */
    function stepPod(dt) {
      const { pod, W, H } = st;
      const minSide = Math.min(W, H);
      st.time += dt;
      const zone = st.zone;
      for (const d of pod) {
        let dx = Math.cos(d.heading), dy = Math.sin(d.heading);
        /* wander: a slowly drifting offset aimed ahead of the snout */
        d.wander = clamp(d.wander + (Math.random() - 0.5) * dt * 3.2, -1.1, 1.1);
        dx += Math.cos(d.heading + d.wander) * 0.45;
        dy += Math.sin(d.heading + d.wander) * 0.45;
        /* patrol: a lazy circuit around its own open water */
        const hx = d.nodes[0], hy = d.nodes[1];
        const rx = (hx - d.orbitCx) / (W / minSide);
        const ry = hy - d.orbitCy;
        const r = Math.hypot(rx, ry) || 1;
        const radius = d.orbitRadius * (1 + 0.15 * Math.sin(st.time * 0.05 + d.id));
        const radial = clamp((radius - r) / radius, -1, 1);
        dx += ((-ry / r) * d.orbitDir + (rx / r) * radial * 0.9) * 0.55;
        dy += ((rx / r) * d.orbitDir + (ry / r) * radial * 0.9) * 0.55;
        /* keep the copy clear: a soft elliptical no-swim zone */
        const zx = (hx - zone.cx) / zone.rx, zy = (hy - zone.cy) / zone.ry;
        const z2 = zx * zx + zy * zy;
        if (z2 < 1) {
          const z = Math.sqrt(z2) || 1e-3;
          const w = (1 - z) * 2.5;
          dx += (zx / z) * w;
          dy += (zy / z) * w;
        }
        /* turn back once the snout leaves the frame */
        const over = Math.max(-hx, hx - W, -hy, hy - H);
        if (over > -d.L * 0.05) {
          const w2 = clamp((over + d.L * 0.05) / (d.L * 0.35), 0, 1) * 3.5;
          const toX = d.orbitCx - hx, toY = d.orbitCy - hy;
          const td = Math.hypot(toX, toY) || 1;
          dx += (toX / td) * w2;
          dy += (toY / td) * w2;
        }
        /* give the other dolphins room (quadratic: hard stops on contact) */
        for (const o of pod) {
          if (o === d) continue;
          const ox2 = hx - o.nodes[0], oy2 = hy - o.nodes[1];
          const od = Math.hypot(ox2, oy2);
          const range = (d.L + o.L) * 0.7;
          if (od < range && od > 1e-3) {
            const w3 = (1 - od / range) ** 2 * 4;
            dx += (ox2 / od) * w3;
            dy += (oy2 / od) * w3;
          }
        }
        /* a soft ceiling under the header */
        const topH = W < 701 ? 130 : 100;
        if (hy < topH) dy += (1 - hy / topH) * 2.2;
        const desired = Math.atan2(dy, dx);
        /* dolphins can't pivot on the spot: the turning circle grows with speed */
        const agility = Math.min(0.8, d.speed / (d.L * 0.22));
        const maxTurn = agility * dt;
        const turned = clamp(angleDiff(d.heading, desired), -maxTurn, maxTurn);
        d.heading += turned;
        d.turn += (turned / dt - d.turn) * Math.min(1, dt * 3);

        const cruise = 24 + d.L * 0.042;
        d.speed += (cruise - d.speed) * Math.min(1, dt * 1.1);
        d.phase += dt * (2 + d.speed / 24);

        d.nodes[0] += Math.cos(d.heading) * d.speed * dt;
        d.nodes[1] += Math.sin(d.heading) * d.speed * dt;

        /* the body follows its head, bending only so far per joint */
        const seg = d.L / (SWIM_N - 1);
        const maxBend = 0.14;
        let prevAngle = d.heading + Math.PI;
        for (let k = 1; k < SWIM_N; k++) {
          const px = d.nodes[(k - 1) * 2], py = d.nodes[(k - 1) * 2 + 1];
          let angle = Math.atan2(d.nodes[k * 2 + 1] - py, d.nodes[k * 2] - px);
          angle = prevAngle + clamp(angleDiff(prevAngle, angle), -maxBend, maxBend);
          d.nodes[k * 2] = px + Math.cos(angle) * seg;
          d.nodes[k * 2 + 1] = py + Math.sin(angle) * seg;
          prevAngle = angle;
        }
      }
    }

    /* ---------- the draw: dot bodies riding the live spine ---------- */
    const spineR = new Float32Array(SWIM_N * 2);
    const TXa = new Float32Array(SWIM_N), TYa = new Float32Array(SWIM_N);
    const NXa = new Float32Array(SWIM_N), NYa = new Float32Array(SWIM_N);

    /* LED discipline: every dolphin dot lands on the hero's denser lattice */
    function dot(q, x, y, s, c, a, seen) {
      const cell = st.dcell || st.cell;
      const gx = Math.round(x / cell) * cell, gy = Math.round(y / cell) * cell;
      if (seen) {
        const key = gx * 20011 + gy;
        if (seen.has(key)) return;
        seen.add(key);
      }
      const sz = RS[s - 1] * cell * 1.55;
      q.globalAlpha = a === undefined ? 1 : a;
      q.fillStyle = c;
      q.fillRect(gx - sz / 2, gy - sz / 2, sz, sz);
    }

    function stationAt(s) {
      const u = s * (SWIM_N - 1);
      const k0 = Math.min(SWIM_N - 2, Math.floor(u));
      const f = u - k0;
      const x = spineR[k0 * 2] + (spineR[(k0 + 1) * 2] - spineR[k0 * 2]) * f;
      const y = spineR[k0 * 2 + 1] + (spineR[(k0 + 1) * 2 + 1] - spineR[k0 * 2 + 1]) * f;
      let nx = NXa[k0] + (NXa[k0 + 1] - NXa[k0]) * f;
      let ny = NYa[k0] + (NYa[k0 + 1] - NYa[k0]) * f;
      const nl = Math.hypot(nx, ny) || 1;
      return [x, y, nx / nl, ny / nl];
    }

    function drawDolphin(d, tNow) {
      const cell = (st.dcell || st.cell) * 1, L = d.L, q = lq;
      const swim = clamp(d.speed / 60, 0.4, 1.4);
      /* travelling wave, growing toward the tail (ascii-sharks) */
      for (let k = 0; k < SWIM_N; k++) {
        const s = k / (SWIM_N - 1);
        const a = Math.max(0, k - 1), b = Math.min(SWIM_N - 1, k + 1);
        let tx = d.nodes[a * 2] - d.nodes[b * 2];
        let ty = d.nodes[a * 2 + 1] - d.nodes[b * 2 + 1];
        const tl = Math.hypot(tx, ty) || 1;
        tx /= tl; ty /= tl;
        const amp = L * 0.055 * (0.1 + 0.9 * Math.pow(s, 1.8)) * swim;
        const off = amp * Math.sin(d.phase - s * 5.2);
        spineR[k * 2] = d.nodes[k * 2] - ty * off;
        spineR[k * 2 + 1] = d.nodes[k * 2 + 1] + tx * off;
        TXa[k] = tx; TYa[k] = ty;
        /* screen-up normal */
        NXa[k] = -ty; NYa[k] = tx;
        if (NYa[k] > 0) { NXa[k] = -NXa[k]; NYa[k] = -NYa[k]; }
      }

      /* the body: stations along the spine, stamped across the profile.
         Deduped on the lattice so the interior reads as LED pixels. */
      const NSt = Math.max(14, Math.round(L / (cell * 0.5)));
      const seen = new Set();
      for (let k = 0; k <= NSt; k++) {
        const s = k / NSt;
        const P = stationAt(s);
        const up = depthAt(s, 1) * L, dn = depthAt(s, 2) * L;
        /* outline */
        dot(q, P[0] + P[2] * up, P[1] + P[3] * up, 3, PAL.dolBody, 1, seen);
        dot(q, P[0] - P[2] * dn, P[1] - P[3] * dn, 3, PAL.dolBelly, 1, seen);
        /* interior fill */
        const mu = Math.max(1, Math.round(up / (cell * 0.8)));
        for (let j = 1; j <= mu; j++) {
          dot(q, P[0] + P[2] * up * (j / (mu + 1)), P[1] + P[3] * up * (j / (mu + 1)), 2,
            PAL.dolBody, 1, seen);
        }
        const md = Math.max(1, Math.round(dn / (cell * 0.8)));
        for (let j = 1; j <= md; j++) {
          const f2 = j / (md + 1);
          dot(q, P[0] - P[2] * dn * f2, P[1] - P[3] * dn * f2, 2,
            f2 < 0.5 ? PAL.dolBelly : f2 < 0.8 ? PAL.gray : PAL.dolBody, 1, seen);
        }
      }

      /* the face: drawn after the body so nothing paints over it */
      const eyeTol = 0.6 / NSt;
      for (let k = 0; k <= NSt; k++) {
        const s = k / NSt;
        if (s > 0.17) break;
        const P = stationAt(s);
        const up = depthAt(s, 1) * L, dn = depthAt(s, 2) * L;
        /* pale melon highlight on the crown */
        if (s < 0.085 && k % 2 === 0) {
          dot(q, P[0] + P[2] * up * 0.32, P[1] + P[3] * up * 0.32, 1, PAL.grayLite);
        }
        /* the melon–beak crease */
        if (s > 0.115 && s < 0.148) {
          dot(q, P[0] + P[2] * up * 0.2, P[1] + P[3] * up * 0.2, 1, PAL.dolDark);
        }
        /* the smile runs the whole jaw */
        if (s < 0.125) {
          dot(q, P[0] - P[2] * dn * 0.94, P[1] - P[3] * dn * 0.94, 2, PAL.dolDark);
        }
        /* the eye: chunky pupil + glint, high on the head */
        if (Math.abs(s - 0.095) < eyeTol) {
          const ex = P[0] + P[2] * up * 0.6, ey = P[1] + P[3] * up * 0.6;
          dot(q, ex, ey, 3, PAL.dolEye);
          dot(q, ex, ey - cell, 2, PAL.dolEye);
          dot(q, ex + cell, ey, 2, PAL.dolEye);
          dot(q, ex - cell * 0.9, ey - cell * 0.9, 1, PAL.grayLite);
        }
      }

      /* dorsal fin off the back */
      for (let kk = 0; kk <= 5; kk++) {
        const s = 0.345 + (kk / 5) * 0.125;
        const P = stationAt(s);
        const up = depthAt(s, 1) * L;
        const hgt = L * 0.115 * Math.sin(Math.PI * clamp((s - 0.34) / 0.15, 0, 1));
        for (let j = 0; j < 3; j++) {
          dot(q, P[0] + P[2] * (up + hgt * ((j + 1) / 3.2)), P[1] + P[3] * (up + hgt * ((j + 1) / 3.2)),
            j === 2 ? 1 : j === 0 ? 3 : 2, PAL.dolFin);
        }
      }
      /* the flipper hangs under the melon, swept back */
      {
        const P = stationAt(0.285);
        const uF = Math.round(0.285 * (SWIM_N - 1));
        for (let j = 0; j < 4; j++) {
          const f2 = j / 3;
          dot(q, P[0] - P[2] * L * 0.052 - TXa[uF] * f2 * L * 0.085,
            P[1] - P[3] * L * 0.052 - TYa[uF] * f2 * L * 0.085,
            f2 < 0.45 ? 3 : f2 < 0.8 ? 2 : 1, PAL.dolFin);
        }
      }
      /* the flukes: a crescent at the tail, both sides of the spine */
      const uT = SWIM_N - 1;
      for (let i = 1; i <= 4; i++) {
        const f2 = i / 4;
        const span = L * 0.16 * f2;
        const back = f2 * L * 0.05;
        dot(q, spineR[uT * 2] - TXa[uT] * back + NXa[uT] * span,
          spineR[uT * 2 + 1] - TYa[uT] * back + NYa[uT] * span,
          f2 > 0.7 ? 1 : 2, PAL.dolFin);
        dot(q, spineR[uT * 2] - TXa[uT] * back - NXa[uT] * span,
          spineR[uT * 2 + 1] - TYa[uT] * back - NYa[uT] * span,
          f2 > 0.7 ? 1 : 2, PAL.dolFin);
      }
      /* the gray wake arcing back from the fluke */
      for (const w of d.trail) {
        const ln = L * 0.40 + w.t * L * 0.5;
        const wob = Math.sin(tNow * 0.0016 + w.ph) * cell * 1.05;
        dot(q,
          spineR[uT * 2] - TXa[uT] * ln + NXa[uT] * (w.yo + wob),
          spineR[uT * 2 + 1] - TYa[uT] * ln + NYa[uT] * (w.yo + wob),
          w.s, PAL.gray, 0.14 + 0.16 * (0.5 + 0.5 * Math.sin(tNow * 0.0016 + w.ph)));
      }
    }

    function paintLive(t) {
      lq.clearRect(0, 0, st.W, st.H);
      /* bubbles first (they sit behind everything) */
      for (const u of st.bubbles) {
        const cell = st.cell;
        const yyRaw = st.H + 30 - (((t * u.v + u.ph * 260) % (st.H + 90)));
        const yy = Math.round(yyRaw / cell) * cell;
        const xx = Math.round((u.x + Math.sin(t * 0.001 + u.ph) * cell * 1.2) / cell) * cell;
        lq.globalAlpha = Math.max(0.04, 0.30 * (0.4 + 0.6 * Math.sin(t * 0.002 + u.ph)));
        lq.fillStyle = PAL.grayLite;
        lq.fillRect(xx - u.r / 2, yy - u.r / 2, u.r, u.r);
      }
      for (const d of st.pod) drawDolphin(d, t);
      lq.globalAlpha = 1;
    }

    /* fixed-timestep loop, like the ascii-sharks engine */
    let raf = 0;
    function loop(t) {
      if (st.destroyed || st.paused) { raf = 0; return; }
      const dt = Math.min(0.1, Math.max(0, (t - st.lt) / 1000)) || 0.0167;
      st.lt = t;
      st.acc += dt;
      let steps = 0;
      while (st.acc >= 1 / 60 && steps < 4) { stepPod(1 / 60); st.acc -= 1 / 60; steps++; }
      if (steps === 4) st.acc = 0;
      paintLive(t);
      raf = requestAnimationFrame(loop);
    }
    function wake() {
      if (!raf && !st.destroyed && !st.paused && !st.reduce && !document.hidden) {
        st.lt = 0;
        raf = requestAnimationFrame(loop);
      }
    }
    document.addEventListener("visibilitychange", vis);
    function vis() { st.paused = document.hidden; if (!st.paused) wake(); }

    let sig = "";
    function rebuild() {
      sig = Math.round(hero.clientWidth) + "x" + Math.round(hero.clientHeight);
      build();
      if (st.reduce) { for (let i = 0; i < 200; i++) stepPod(1 / 60); }
      paintLive(0);
    }
    global.addEventListener("resize", () => {
      clearTimeout(st.rt);
      st.rt = setTimeout(() => {
        if (!st.destroyed && Math.round(hero.clientWidth) + "x" + Math.round(hero.clientHeight) !== sig) rebuild();
      }, 180);
    }, { passive: true });

    rebuild();
    wake();

    return {
      destroy() {
        st.destroyed = true;
        if (raf) cancelAnimationFrame(raf);
        document.removeEventListener("visibilitychange", vis);
        fieldCv.remove(); liveCv.remove();
      },
    };
  }

  /* === 2) the events conveyor: one branch, left → right, forever === */
  function mountBranchConveyor(sec, pin, options) {
    const opts = Object.assign({ seed: 42 }, options || {});
    const st = {
      W: 0, H: 0, cell: 8, dpr: 1, photos: [], N: 0,
      step: 0, s0: 0, SPAN: 0, camMax: 0, p1: 0, p2: 0, a1: 0, a2: 0,
      topOfSec: 0, secH: 0, reduce: false, destroyed: false, paused: false,
    };
    st.reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

    const fieldCv = document.createElement("canvas"); fieldCv.className = "branch-field-canvas";
    const artCv = document.createElement("canvas"); artCv.className = "branch-art-canvas";
    const overCv = document.createElement("canvas"); overCv.className = "branch-over-canvas";
    pin.append(overCv, artCv, fieldCv);
    for (const c of [fieldCv, artCv, overCv]) c.setAttribute("aria-hidden", "true");
    const fq = fieldCv.getContext("2d");
    const aq = artCv.getContext("2d");
    const oq = overCv.getContext("2d");

    const photos = [...pin.querySelectorAll(".event")];
    st.N = photos.length;
    photos.forEach((fig, k) => {
      fig.style.setProperty("--rot", (hashRand(k * 17 + 5) - 0.5) * 2.4 + "deg");
    });

    /* ---------- measurement ---------- */
    function layout() {
      const W = Math.max(300, pin.clientWidth || global.innerWidth);
      const H = Math.max(300, pin.clientHeight || global.innerHeight);
      /* the branch gets a finer, denser lattice than the hero dolphins */
      const cell = W < 701 ? 5 : 6;
      const dpr = clamp(global.devicePixelRatio || 1, 1, W * H > 2.3e6 ? 1.4 : 1.8);
      st.W = W; st.H = H; st.cell = cell; st.dpr = dpr;
      for (const c of [fieldCv, artCv, overCv]) {
        c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
        c.style.width = W + "px"; c.style.height = H + "px";
      }
      for (const q of [fq, aq, oq]) { q.setTransform(dpr, 0, 0, dpr, 0, 0); q.imageSmoothingEnabled = false; }
      paintField();

      const mob = W < 701;
      /* every photo HANGS below the limb, so the limb rides high in the frame */
      st.baseY = H * (mob ? 0.34 : 0.30);
      /* photo width capped so each event (image + caption) fits its slot
         without sliding under the fixed header or off the pin's bottom */
      const capH = mob ? 86 : 94;
      const ar = mob ? 3 / 4 : 2 / 3;
      let pw = mob ? Math.min(Math.round(W * 0.66), 244) : clamp(Math.round(W * 0.22), 240, 344);
      /* hanging room: from the knot down to the bottom edge */
      const slot = Math.round(H - 18 - st.baseY - 26 - capH);
      if (slot > 40 && pw * ar > slot) pw = Math.max(180, Math.round(slot / ar));
      st.photoW = pw; st.capH = capH; st.ar = ar;
      /* airy garland spacing: neighbours keep a real gap between them */
      st.step = Math.round(st.photoW * 1.04 + 34);
      st.s0 = Math.round(W * (mob ? 0.26 : 0.30));
      st.SPAN = st.s0 + Math.max(1, st.N - 1) * st.step + Math.round(W * 0.45);
      sec.style.height = Math.round(H + st.SPAN) + "px";

      const rs = mulberry(opts.seed);
      st.photos = photos.map((f, k) => {
        f.style.width = st.photoW + "px";
        return { fig: f, k };
      });
      st.a1 = cell * (mob ? 1.9 : 2.6) * (0.85 + rs() * 0.4);
      st.a2 = cell * (mob ? 0.9 : 1.25) * (0.85 + rs() * 0.4);
      st.p1 = rs() * 6.283; st.p2 = rs() * 6.283;
      st.r0ph = rs() * 6.283;
      st.mob = mob;
      st.mainO = 0.82;                       /* the limb is fully grown by g = .82 */
      st.camMax = Math.max(1, st.SPAN - W);
      /* control points of the main limb: seeded wander + gentle lift */
      const CPu = Math.max(60, Math.round(W * 0.09));
      const cps = [];
      for (let u = -CPu; u <= st.SPAN + CPu; u += CPu) {
        const t = clamp(u / Math.max(1, st.SPAN), 0, 1);
        cps.push([u, st.baseY
          + st.a1 * Math.sin((u + st.s0) * 0.0041 + st.p1)
          + st.a2 * Math.sin((u + st.s0) * 0.0093 + st.p2)
          - st.H * 0.12 * Math.pow(t, 1.8)]);   /* the limb lifts late, like the ref */
      }
      st.CPTS = cps;
      st.topOfSec = Math.round(sec.getBoundingClientRect().top + (global.scrollY || 0));
    }

    function paintField() {
      const cell = st.cell, r = Math.max(0.7, cell * 0.085);
      fq.clearRect(0, 0, st.W, st.H);
      fq.fillStyle = "rgba(22,20,15,.055)";
      for (let y = cell * 0.5; y < st.H; y += cell) {
        fq.beginPath();
        for (let x = cell * 0.5; x < st.W; x += cell) {
          fq.moveTo(x + r, y);
          fq.arc(x, y, r, 0, 7);
        }
        fq.fill();
      }
    }

    /* the branch line, world-space: Catmull-Rom through seeded control
       points. This is the "literal tree" engine: the whole world is
       precomputed once as a lattice of dots, every dot carrying its own
       appearance threshold; a sorted sweep reveals them in growth order
       while a keyframed camera pans and dwells over the world. */
    const CI = { barkDark: 0, bark: 1, barkLite: 2, twig: 3, olive: 4,
      leafYellow: 5, moss: 6, leafBright: 7, leafGold: 8,
      flame: 9, flameDeep: 10, flare: 11, gold: 12 };
    const CS = [PAL.barkDark, PAL.bark, PAL.barkLite, PAL.twig, PAL.olive,
      PAL.leafYellow, PAL.moss, PAL.leafBright, PAL.leafGold,
      PAL.flame, PAL.flameDeep, PAL.flare, PAL.gold];
    const MOSSC = [CI.leafBright, CI.leafBright, CI.leafYellow, CI.moss, CI.olive, CI.leafGold];
    const hh3 = (a, b, n) => {
      let h = (Math.imul(a, 374761393) + Math.imul(b + 4096, 668265263)
        + Math.imul(n + 1, 668265263)) | 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    };

    function branchY(u) {
      const P = st.CPTS;
      if (!P) return st.baseY;
      const n = P.length - 1;
      const f = clamp(((u - P[0][0]) / (P[n][0] - P[0][0])) * n, 0, n);
      const i = Math.min(n - 1, Math.max(0, f | 0)), t = f - i;
      const g2 = (k) => P[clamp(k, 0, n)], a = g2(i - 1), b = g2(i), c = g2(i + 1), d = g2(i + 2);
      return 0.5 * (2 * b[1] + (-a[1] + c[1]) * t + (2 * a[1] - 5 * b[1] + 4 * c[1] - d[1]) * t * t
        + (-a[1] + 3 * b[1] - 3 * c[1] + d[1]) * t * t * t);
    }

    /* Catmull-Rom across arbitrary control points (sprigs) */
    function cr2(P, u) {
      const n = P.length - 1;
      const f = clamp(u, 0, 1) * n;
      const i = Math.min(n - 1, Math.max(0, f | 0)), t = f - i;
      const g2 = (k) => P[clamp(k, 0, n)], a = g2(i - 1), b = g2(i), c = g2(i + 1), d = g2(i + 2);
      const q = (k) => 0.5 * (2 * b[k] + (-a[k] + c[k]) * t
        + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t
        + (-a[k] + 3 * b[k] - 3 * c[k] + d[k]) * t * t * t);
      return [q(0), q(1)];
    }

    /* lattice thickness of the limb, tapering root → tip */
    function branchRad(u) {
      const pr = clamp(u / Math.max(1, st.SPAN), 0, 1);
      const r0 = st.mob ? 1.7 : 2.55;
      return Math.max(0.62, (r0 + (0.72 - r0) * Math.pow(pr, 0.8))
        * (1 + 0.13 * Math.sin(pr * 55 + st.r0ph)));
    }

    /* world dot competition: one lattice point, smallest threshold wins */
    let M = null;
    function putL(ix, iy, c, o, m) {
      const key = (iy + 4096) * 16384 + (ix + 4096);
      const e = M.get(key);
      if (!e || o < e.o) M.set(key, { x: ix, y: iy, c, o, m: m || 2 });
    }

    function leafClusterAt(ix, iy, sd, o, dens) {
      const n = Math.round((10 + hh3(sd, 1, 2) * 6) * dens);
      for (let i = 0; i < n; i++) {
        const up = hh3(sd, i * 3, 3) < 0.83;
        const ang = up ? -(0.15 + hh3(sd, i * 3, 4) * 2.5) : (0.12 + hh3(sd, i * 3, 5) * 0.6);
        const r = 0.7 + hh3(sd, i * 3, 6) * 2.4;
        putL(ix + Math.round(Math.cos(ang) * r), iy + Math.round(Math.sin(ang) * r),
          MOSSC[(hh3(sd, i * 3, 7) * 6) | 0], o + hh3(sd, i * 3, 8) * 0.012, 3);
      }
    }

    function buildTree() {
      const cell = st.cell, H = st.H, SPAN = st.SPAN;
      M = new Map();
      const rnd = mulberry(opts.seed + 1013);
      /* the growth front: the limb is fully grown by g = st.mainO */
      const oSpine = (ix) => st.mainO * clamp((ix * cell) / SPAN, 0, 1);

      /* one stratified wood dot, shared by the limb and its sprigs */
      function woodPut(ix0, iy0, dx, dy, rad, msHere, o) {
        const ix = ix0 + dx, iy = iy0 + dy;
        const dd = Math.sqrt(dx * dx + dy * dy);
        if (dd > rad) return;
        const s = dy / Math.max(rad, 0.01);
        const h7 = hh3(ix, iy, 7);
        if (rad < 1.0) {                       /* hairline: SOLID core, no skips */
          if (dd < 0.5) {
            const h8 = hh3(ix, iy, 8);
            putL(ix, iy, h8 < msHere * 0.45 ? MOSSC[(h8 * 6) | 0]
              : h8 < 0.68 ? CI.bark : CI.twig, o, 2);
          } else if (h7 > 0.3) {               /* the edge stays ragged */
            const h8 = hh3(ix, iy, 8);
            putL(ix, iy, h8 < msHere * 0.5 ? MOSSC[(h8 * 6) | 0] : h8 < 0.62 ? CI.bark : CI.twig, o, 2);
          }
          return;
        }
        if (rad < 2.0) {
          /* twig-scale wood: solid silhouette, no checkerboard holes */
          if (s < -0.55 && h7 < msHere) {
            putL(ix, iy, MOSSC[(hh3(ix, iy, 13) * 6) | 0], o, 2);
          } else {
            putL(ix, iy, h7 < 0.18 ? CI.barkDark : h7 < 0.55 ? CI.bark : CI.barkLite,
              o, dd < rad * 0.7 ? 3 : 2);
          }
          return;
        }
        if (s < -0.2 && h7 < msHere * 1.1 && (((ix + iy) & 1) || h7 < 0.2)) {
          putL(ix, iy, MOSSC[(hh3(ix, iy, 13) * 6) | 0], o, 3);      /* canopy */
        } else if (s < 0.2) {
          putL(ix, iy, h7 < 0.16 ? CI.barkDark : CI.bark, o, dd < rad * 0.6 ? 3 : 2);
        } else if (((ix + iy) & 1)) {                              /* underside */
          putL(ix, iy, h7 < 0.06 ? CI.flameDeep : h7 < 0.12 ? CI.olive : CI.barkDark,
            o, dd < rad * 0.6 ? 2 : 1);
        } else if (h7 < 0.25) {
          putL(ix, iy, CI.barkDark, o, 1);
        }
      }

      /* 1 — the main limb */
      for (let xf = 0; xf <= SPAN + cell; xf += cell * 0.5) {
        const y = branchY(xf);
        const rad = branchRad(xf);
        const ix0 = Math.round(xf / cell), iy0 = Math.round((y - cell * 0.5) / cell);
        const o = oSpine(ix0) + 0.002;
        const ms = 0.8 * (1 - clamp(xf / SPAN, 0, 1) * 0.6);
        const R = Math.ceil(rad + 1);
        for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
          woodPut(ix0, iy0, dx, dy, rad, ms, o);
        }
      }

      /* 2 — canopy: moss squares ridging above the limb */
      for (let xf = 0; xf <= SPAN; xf += cell * 0.5) {
        const pr = clamp(xf / SPAN, 0, 1);
        const ms = 0.8 * (1 - pr * 0.6);
        const b = Math.max(0, Math.sin(pr * 38 + st.p1 * 0.3) + Math.sin(pr * 17 + 1) - 0.4)
          * 3.2 * ms * (pr < 0.6 ? 1 : 0.3);
        if (b < 0.6) continue;
        const ix0 = Math.round(xf / cell);
        const iy0 = Math.round((branchY(xf) - cell * 0.5) / cell) - Math.max(1, Math.ceil(branchRad(xf)));
        const o = oSpine(ix0) + 0.004;
        const nR = Math.round(b);
        for (let a2 = 1; a2 <= nR; a2++) {
          const w = Math.ceil(b - a2 + 1);
          for (let dx = -w; dx <= w; dx++) {
            const ix = ix0 + dx, iy = iy0 - a2;
            if (((ix + iy) & 1) || hh3(ix, iy, 17) > 0.75) {
              putL(ix, iy, MOSSC[(hh3(ix, iy, 13) * 6) | 0], o + a2 * 0.0015, 3);
            }
          }
        }
      }

      /* 3 — sprigs: short paths that rise or drop off the limb */
      const nS = st.mob ? 6 : 8;
      for (let s2 = 0; s2 < nS; s2++) {
        const us = clamp(0.09 + 0.17 * s2 + rnd() * 0.07, 0.05, 0.9) * SPAN;
        const rise = rnd() < 0.62;
        const len = (0.14 + rnd() * 0.15) * SPAN;
        const y0 = branchY(us);   /* spawn ON the limb — the radius covers the joint */
        const ye = clamp(y0 + (rise ? -(0.17 + rnd() * 0.22) * H : (0.13 + rnd() * 0.2) * H),
          cell * (st.mob ? 9 : 7), H - cell * 4);
        const xe = clamp(us + len * (0.9 + rnd() * 0.5), us + cell * 5, SPAN + cell * 10);
        const xm = clamp(us + len * (0.4 + rnd() * 0.2), us + cell * 3, xe);
        const Qp = [[us, y0], [xm, clamp((y0 + ye) * 0.5 + (rnd() - 0.5) * 0.12 * H, cell * 5, H - cell * 4)], [xe, ye]];
        /* daughter taper: sprig starts inside the limb's width (pipe model
           ~0.72 × parent) and tapers to a twig — no gaps at the joint */
        const r0 = Math.max(1.2, branchRad(us) * 0.72);
        const ow = [oSpine(us) + 0.02, Math.min(0.9, oSpine(Math.min(SPAN, us + len)) + 0.12)];
        const steps = Math.max(20, Math.round(Math.hypot(xe - us, ye - y0) / cell * 1.9));
        for (let i = 0; i <= steps; i++) {
          const u = i / steps;
          const q = cr2(Qp, u);
          const o = ow[0] + u * (ow[1] - ow[0]);
          const rad = r0 + (0.6 - r0) * Math.pow(u, 0.8);
          const ix0 = Math.round(q[0] / cell), iy0 = Math.round((q[1] - cell * 0.5) / cell);
          const msQ = (0.42 + rnd() * 0.35) * Math.min(1, 1.25 - u) * (1 - u * 0.4);
          for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
            woodPut(ix0, iy0, dx, dy, rad, msQ, o);
          }
        }
        leafClusterAt(Math.round(xe / cell), Math.round((ye - cell * 0.5) / cell), 61 + s2 * 17, ow[1] + 0.004, 0.9);
      }

      /* 4 — wandering twigs with pinnate leaf pairs and cluster tips */
      function twig(ix, iy, a, len, dep, o0, mp, sd) {
        let px = ix, py = iy;
        for (let i = 1; i <= len; i++) {
          a += (hh3(sd, i * 13, 2) - 0.5) * 0.4;
          px += Math.cos(a); py += Math.sin(a);
          const jx = Math.round(px + (hh3(sd, i * 29, 3) - 0.5) * 0.24);
          const jy = Math.round(py + (hh3(sd, i * 30, 3) - 0.5) * 0.14);
          /* near-continuous run — skip by hash, not by habit */
          const hv = hh3(sd, i * 37, 5);
          putL(jx, jy, hv < mp ? MOSSC[(hv * 6) | 0] : hv < 0.72 ? CI.bark : CI.twig,
            o0 + (i / len) * 0.045, hv < mp ? 3 : 2);
          /* pinnate pairs: gulmohar's feather leaves ride BOTH sides */
          if (i % 2 === 0) {
            const la = a + (0.55 + hh3(sd, i * 31, 34) * 0.5);
            for (const sg2 of [-1, 1]) {
              const lr = (1.1 + hh3(sd, i * 33, 35) * 1.1);
              putL(jx + Math.round(Math.cos(la * sg2) * lr),
                jy + Math.round(Math.sin(la * sg2) * lr),
                hh3(sd, i * 35, 36) < 0.6 ? CI.leafBright : CI.leafYellow,
                o0 + (i / len) * 0.045 + 0.004, 2);
            }
          }
          if (dep < 2 && i > len * 0.3 && hh3(sd, i * 41, 6) < 0.12) {
            twig(jx, jy, a + (hh3(sd, i * 43, 7) < 0.5 ? -1 : 1) * (0.5 + hh3(sd, i * 47, 8) * 0.5),
              Math.max(3, Math.round(len * 0.45)), dep + 1, o0 + (i / len) * 0.045, mp * 0.55,
              (sd * 7919 + i * 131) >>> 0);
          }
        }
        leafClusterAt(Math.round(px), Math.round(py), (sd * 131 + 17) >>> 0, o0 + 0.05, 0.85);
      }
      const half = cell * 0.5;
      for (let xf = cell * 6; xf <= SPAN * 0.8; xf += half) {
        const j = Math.round(xf / half);
        if (j % 38 !== 0 || hh3(j, 40, 3) >= 0.8) continue;
        const sg = hh3(j, 41, 4) < 0.5 ? -1 : 1;
        twig(Math.round(xf / cell), Math.round((branchY(xf) - cell * 0.5) / cell),
          sg * (0.45 + hh3(j, 42, 5) * 0.9), Math.round(9 + hh3(j, 43, 6) * 14), 0,
          oSpine(Math.round(xf / cell)) + 0.01, 0.45, (j * 7919 + 71) >>> 0);
      }

      /* 5 — the root where the branch enters the frame */
      {
        const iy0 = Math.round((branchY(0) - cell * 0.5) / cell);
        for (let k = 0; k < 6; k++) {
          putL(k - 3, iy0 + Math.round((hh3(1, k * 71, 77) - 0.5) * 0.9), CI.barkDark, 0.002 + k * 0.004, 3);
        }
        leafClusterAt(0, iy0, 7717, 0.02, 1.0);
        for (let k = 0; k < 3; k++) {
          twig(0, iy0, -(0.5 + hh3(9, k, 12) * 2.1), Math.round(4 + hh3(9, k, 13) * 4), 0,
            0.03 + k * 0.008, 0.55, (k * 331 + 91) >>> 0);
        }
      }

      /* 6 — photo sub-branches: a thin curve that peels off the limb, wanders
         sideways, and drops to the knot where the hanging thread ties on —
         grows during that station's dwell (o = 1.12*A + t*δ) */
      for (const Q of st.photos) {
        const g0 = 1.12 * Q.A;
        const uc0 = Q.u + st.photoW * 0.5;
        const byc0 = branchY(uc0);
        const ix0 = Math.round(Q.knotX / cell);
        const iyk = Math.round((Q.knotY - cell * 0.5) / cell);
        const x0 = uc0 - (Q.knotX - uc0) * 0.4;        /* peel-back bias */
        const Qs = [[x0, byc0],
          [(x0 + Q.knotX) * 0.5 + (Q.knotX - x0) * 0.38, byc0 + (Q.knotY - byc0) * 0.45],
          [Q.knotX, Q.knotY]];
        const nsp = Math.max(6, Math.round(Math.hypot(Q.knotX - x0, Q.knotY - byc0) / (cell * 0.55)));
        /* daughter taper: born inside the limb's width, thins to a twig */
        const rS = Math.max(1.15, branchRad(uc0) * 0.66);
        for (let i = 0; i <= nsp; i++) {
          const tt = i / nsp, q2 = cr2(Qs, tt);
          const rad = rS + (0.62 - rS) * Math.pow(tt, 0.85);
          const ix = Math.round(q2[0] / cell);
          const iy = Math.round((q2[1] - cell * 0.5) / cell);
          const o = g0 + 0.006 + tt * 0.026;
          for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) {
            woodPut(ix, iy, dx, dy, rad, 0.5, o);
          }
          /* fern pairs along the outer two-thirds of the stalk */
          if (i > 2 && i < nsp && i % 2 === 0) {
            for (const sg2 of [-1, 1]) {
              const leanY = (hh3(Q.k, i * 19, 25) - 0.5) * 1.2;
              putL(ix + sg2, iy + Math.round(leanY * sg2 - 0.6),
                hh3(Q.k, i * 35, 36) < 0.6 ? CI.leafYellow : CI.moss, o + 0.004, 2);
            }
          }
        }
        /* the knot: a tight little leaf bud where the thread hangs */
        leafClusterAt(ix0, iyk, Q.k * 37 + 11, g0 + 0.035, 0.55);
        if (Q.k % 3 === 0) {
          putL(ix0 - 1, iyk + 1, CI.flame, g0 + 0.055, 3);
          putL(ix0 + 2, iyk + 1, CI.flare, g0 + 0.062, 2);
        }
        if (hh3(Q.k, 3, 33) < 0.35) putL(ix0 + 1, iyk + 2, CI.gold, g0 + 0.068, 1);
      }

      /* 7 — the world tip: a young-leaf tuft the limb ends on */
      {
        const ixT = Math.round((SPAN + cell) / cell);
        const iyT = Math.round((branchY(SPAN) - cell * 0.5) / cell);
        leafClusterAt(ixT, iyT, 4242, Math.min(0.97, oSpine(ixT) + 0.01), 1.0);
        for (let k = 0; k < 5; k++) {
          putL(ixT + 1 + k, iyT + Math.round(hh3(7, k, 21) * 1.6) - 1,
            MOSSC[(hh3(7, k, 22) * 6) | 0], Math.min(0.97, oSpine(ixT) + 0.014 + k * 0.004), 2);
        }
      }

      /* definitive: group by colour, sort each pool by threshold — with a
         per-dot sub-cell jitter baked in so the lattice never reads as a
         mechanical matrix */
      const jof = (d, n) => hh3(d.x, d.y, n) - 0.5;
      const pool = CS.map(() => []);
      for (const d of M.values()) pool[d.c].push(d);
      st.SORT = pool.map((list, i) => {
        list.sort((p, q) => p.o - q.o);
        return {
          col: CS[i],
          xs: Int32Array.from(list, (d) => Math.round(cell * (d.x + 0.5 + jof(d, 45) * 0.62))),
          ys: Int32Array.from(list, (d) => Math.round(cell * (d.y + 0.5 + jof(d, 91) * 0.62))),
          ms: Uint8Array.from(list, (d) => d.m > 4 ? 4 : d.m),
          os: Float32Array.from(list, (d) => d.o),
          n: list.length,
        };
      });
    }

    /* ---------- the scrub: a moving camera window over the grown world ----------
       The growth front runs at g = P*1.12 (ahead of the camera ride); the
       camera pans with eased stops that DWELL while each event buds. */
    function camAt(P) {
      const K = st.CAM;
      let i = 0;
      while (i < K.length - 2 && P > K[i + 1][0]) i++;
      const a = K[i], b = K[i + 1];
      const t = smooth(clamp((P - a[0]) / Math.max(1e-4, b[0] - a[0]), 0, 1));
      return a[1] + (b[1] - a[1]) * t;
    }

    /* camera stops: travel eased between stops, parked during dwells so each
       event can bud while the frame holds still (ref: CAM + camAt) */
    function buildCam() {
      const ns = st.photos.length;
      const arr = st.photos.map((Q) => clamp(Q.A, 0.02, 0.84));
      for (let i = 1; i < ns; i++) arr[i] = Math.max(arr[i], arr[i - 1] + 0.055);
      for (let i = ns - 1; i >= 0; i--) arr[i] = Math.min(arr[i], 0.88 - (ns - 1 - i) * 0.058);
      st.CAM = [[0, 0]];
      for (let i = 0; i < ns; i++) {
        const Q = st.photos[i], cx = clamp(Math.round(Q.u - st.W * 0.62), 0, st.camMax);
        /* dwell a beat, travel a beat: ~half the inter-station gap */
        const gapNext = i < ns - 1 ? arr[i + 1] - arr[i] : Math.max(0.09, 1 - arr[i]);
        const dw = Math.min(0.06, gapNext * 0.5);
        Q.A = arr[i]; Q.D = dw;
        st.CAM.push([arr[i], cx], [arr[i] + dw, cx]);
      }
      st.CAM.push([1, st.camMax]);
    }

    /* the world is a fixed dot lattice; reveal the first lo dots sorted by
       their appearance threshold and let the camera position translate them */
    function blitTree(camx, g) {
      const cell = st.cell, W = st.W, H = st.H;
      aq.clearRect(0, 0, W, H);
      for (const bk of st.SORT) {
        let lo = 0, hi = bk.n;
        while (lo < hi) { const m2 = (lo + hi) >> 1; if (bk.os[m2] <= g) lo = m2 + 1; else hi = m2; }
        if (!lo) continue;
        aq.fillStyle = bk.col;
        const xs = bk.xs, ys = bk.ys, ms = bk.ms;
        const x1 = W + cell, y1 = H + cell;
        for (let i = 0; i < lo; i++) {
          const x = xs[i] - camx;
          if (x < -cell || x > x1) continue;
          const y = ys[i];
          if (y < -cell || y > y1) continue;
          const sz = RS[ms[i] - 1] * cell * 1.88;
          aq.fillRect(x - sz / 2, y - sz / 2, sz, sz);
        }
      }
    }

    function apply(P, tS) {
      const camx = camAt(P);
      blitTree(camx, clamp(P * 1.12, 0, 1));
      updatePhotos(P, camx, tS === undefined ? performance.now() : tS);
      drawThreads(camx);
      if (opts.hint) opts.hint.style.opacity = P > 0.02 ? "0" : "1";
    }

    /* the triangular thread: two strings from the twig knot down to the
       print's top corners — the photo hangs off the tiny twigs, ref style */
    function drawThreads(camx) {
      aq.strokeStyle = PAL.barkDark;
      aq.lineWidth = 1.6;
      aq.lineCap = "round";
      for (const Q of st.photos) {
        if (!Q.rect || !Q.curO) continue;
        const kx = Q.knotX - camx, ky = Q.knotY;
        if (kx < -140 || kx > st.W + 140) continue;
        aq.globalAlpha = Math.min(1, Q.curO * 0.92);
        aq.beginPath();
        aq.moveTo(kx, ky);
        aq.lineTo(Q.tLx, Q.tLy);
        aq.moveTo(kx, ky);
        aq.lineTo(Q.tRx, Q.tRy);
        aq.stroke();
        /* the knot blob itself */
        aq.fillStyle = PAL.barkDark;
        aq.fillRect(kx - 2.2, ky - 2.2, 4.4, 4.4);
      }
      aq.globalAlpha = 1;
    }

    function updatePhotos(P, camx, tS) {
      const W = st.W;
      st.pinRect = pin.getBoundingClientRect();
      for (const Q of st.photos) {
        const sx = Q.u - camx;
        /* pops during that station's camera dwell; dissolves just before the
           left edge would bite, instead of getting clipped by it */
        const born = clamp((P - Q.A) / (Q.D * 0.8 + 0.002), 0, 1);
        const off = born <= 0 || sx < -st.photoW * 0.14 || sx > W + 60;
        Q.fig.style.display = off ? "none" : "block";
        if (off) { Q.rect = null; Q.curO = 0; continue; }
        const tin = easeOutC(born);
        const tout = clamp((sx + st.photoW * 0.14) / (st.photoW * 0.42), 0, 1);
        const o = Math.min(tin, tout);
        const sc = 0.84 + 0.16 * tin;
        const dy = (1 - tin) * -14;   /* the print settles down onto its string */
        /* ambient pendulum: each print swings on its tie, thread follows */
        const sw = st.reduce ? 0
          : Math.sin(tS * (0.00048 + (Q.k % 3) * 0.00013) + Q.k * 1.9
            + hh3(Q.k, 9, 15) * 6.283) * (0.5 + hh3(Q.k, 5, 31) * 0.5);
        const bx = st.reduce ? 0
          : Math.sin(tS * 0.00064 + Q.k * 2.3 + hh3(Q.k, 3, 51) * 6.283) * 2.4;
        Q.fig.style.left = Math.round(sx) + "px";
        Q.fig.style.opacity = o.toFixed(3);
        Q.fig.style.transform = "translate(" + bx.toFixed(2) + "px," + dy.toFixed(1) + "px) "
          + "rotate(calc(var(--rot) + " + (sw * 1.2).toFixed(2) + "deg)) scale(" + sc.toFixed(3) + ")";
        Q.curO = o;
        /* track the real rendered top corners so the thread follows */
        Q.rect = Q.fig.getBoundingClientRect();
        Q.tLx = Q.rect.left - st.pinRect.left + 7;
        Q.tLy = Q.rect.top - st.pinRect.top - 2;
        Q.tRx = Q.rect.right - st.pinRect.left - 7;
        Q.tRy = Q.tLy;
      }
    }

    /* stations are laid out once per geometry pass — every photo hangs from
       the tip of a wandering sub-branch whose end knots the thread */
    function placeStations() {
      for (const P of st.photos) {
        const k = P.k;
        P.u = st.s0 + k * st.step;
        /* the growth front reaches this station at progress P = A */
        P.A = (st.mainO * P.u) / (1.12 * Math.max(1, st.SPAN));
        /* real figure height — caption lengths differ per event, so measure */
        P.fig.style.display = "block";
        const figH = P.fig.offsetHeight || Math.round(st.photoW * st.ar) + st.capH;
        P.fig.style.display = "none";
        P.fig.classList.remove("above");
        const uc = P.u + st.photoW * 0.5;         /* over the card's centre */
        const byc = branchY(uc);
        /* seeds: drop depth + lateral drift of the sub-branch tip */
        const hn = hh3(k * 17 + 3, 501, 5);
        const hn2 = hh3(k * 23 + 7, 613, 9);
        const room = Math.max(14, st.H - 18 - byc - figH);
        const drop = clamp(Math.min(room - 6, st.H * 0.30) * (0.30 + 0.65 * hn)
          + (k % 2 ? 34 : 0), 26, room - 6);
        const thr = 30 + hn2 * 14;                /* visible triangle height */
        const stalk = Math.max(0, drop - thr);    /* the sub-branch itself */
        const drift = Math.round((k % 2 ? 1 : -1) * (0.45 + hn2 * 0.75)
          * Math.min(st.photoW * 0.42, 96));
        P.knotX = uc + drift;
        P.knotY = byc + stalk;                    /* sub-branch tip = knot */
        P.above = false;
        P.anchor = byc + stalk + thr;             /* card top sits under the tie */
        P.fig.style.left = "-9999px";
        P.fig.style.top = Math.round(P.anchor) + "px";
      }
    }

    /* ambient: petals + shimmer across the pin */
    const petals = [];
    const pr = mulberry(opts.seed + 99);
    for (let i = 0; i < 12; i++) {
      petals.push({
        x: pr() * 1500, v: 16 + pr() * 26, ph: pr() * 6.283, y0: pr() * 900,
        c: [PAL.flame, PAL.flare, PAL.flameDeep][Math.floor(pr() * 3)],
      });
    }
    function drawOverlay(t) {
      oq.clearRect(0, 0, st.W, st.H);
      for (const f of petals) {
        const y = ((f.y0 + t * f.v * 0.016) % (st.H + 60)) - 30;
        const x = f.x % st.W + Math.sin(t * 0.0014 + f.ph) * 22;
        oq.globalAlpha = 0.20 + 0.22 * Math.abs(Math.sin(t * 0.001 + f.ph));
        oq.fillStyle = f.c;
        const sz = RS[1] * st.cell * 1.6;
        oq.fillRect(x - sz / 2, y - sz / 2, sz, sz);
      }
      oq.globalAlpha = 1;
    }

    /* ---------- wiring: tweened scrub chase (ref: cur += (tgt-cur)*.12) ---------- */
    let tgt = 0, cur = 0;
    function target() {
      return clamp(((global.scrollY || 0) - st.topOfSec) / (st.secScroll || 1), 0, 1);
    }
    function chase() {
      if (Math.abs(tgt - cur) < 0.0004) { cur = tgt; return; }
      cur += (tgt - cur) * (st.reduce ? 1 : 0.12);
    }
    function onScroll() {
      tgt = target();
      if (st.reduce) { cur = tgt; apply(cur); }
    }
    let raf = 0;
    function loop(t) {
      if (st.destroyed || st.paused) { raf = 0; return; }
      const tS = t === undefined ? performance.now() : t;
      drawOverlay(tS);
      chase();
      apply(cur, tS);   /* rest state still needs the per-frame sway */
      raf = requestAnimationFrame(loop);
    }
    function wake() {
      if (!raf && !st.destroyed && !st.paused && !st.reduce && !document.hidden) {
        raf = requestAnimationFrame(loop);
      }
    }
    function vis() { st.paused = document.hidden; if (!st.paused) { apply(cur); wake(); } }
    document.addEventListener("visibilitychange", vis);

    function stFast() {
      st.topOfSec = Math.round(sec.getBoundingClientRect().top + (global.scrollY || 0));
      st.secScroll = Math.max(1, sec.clientHeight - st.H);
    }

    let sig = "";
    function rebuild() {
      sig = Math.round(pin.clientWidth) + "x" + Math.round(pin.clientHeight);
      layout();
      placeStations();
      buildCam();
      buildTree();
      stFast();
      cur = tgt = target();
      apply(cur);
    }
    global.addEventListener("scroll", onScroll, { passive: true });
    if (global.ResizeObserver) {
      const ro = new ResizeObserver(() => {
        clearTimeout(st.rt);
        st.rt = setTimeout(() => {
          if (!st.destroyed && Math.round(pin.clientWidth) + "x" + Math.round(pin.clientHeight) !== sig) rebuild();
        }, 160);
      });
      ro.observe(pin);
    }

    rebuild();
    wake();

    return {
      destroy() {
        st.destroyed = true;
        if (raf) cancelAnimationFrame(raf);
        document.removeEventListener("visibilitychange", vis);
        global.removeEventListener("scroll", onScroll);
      },
      sync() { tgt = target(); cur = tgt; apply(cur); },
    };
  }

  global.mountDolphinHero = mountDolphinHero;
  global.mountBranchConveyor = mountBranchConveyor;
})(window);

