/* theme-flag.js — the banyan timeline ("Vat Vriksha"), dot-matrix edition.
   Same lattice language as tree-bg.js: the whole tree is precomputed once
   as square dots on a cell grid, every dot carrying its own appearance
   threshold. Scroll scrubs the reveal front:
     1. the trunk rises from the ground,
     2. the canopy fills in from the RIGHT and spreads LEFT (lush greens),
     3. aerial roots descend from the branches — each root ends in a bud
        where its event card hangs, so the timeline is read down the roots.
   Fully reversible; reduced motion shows the final frame. */
(function (global) {
  "use strict";

  var PAL = {
    barkDark: "#4a2d12", bark: "#6a4520", barkLite: "#8a5f2e", twig: "#4a3b2f",
    moss: "#5b7a3a", olive: "#7a8f45", teal: "#2e6f4e", deep: "#1e4d38",
    leafGold: "#c9a13b", leafBright: "#8fbf3a", leafYellow: "#b7d24b",
    flame: "#e2702a", saffron: "#C65E16", green: "#0F6B3C", gold: "#A67C00", royal: "#16224F"
  };
  var RS = [0.16, 0.26, 0.36, 0.47]; // dot radius fraction of a cell
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  var clamp01 = function (v) { return clamp(v, 0, 1); };

  function mulberry(seed) {
    return function () {
      seed = (seed + 0x6D2B79F5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hh(a, b, n) {
    var h = (Math.imul(a, 374761393) + Math.imul(b + 4096, 668265263)
      + Math.imul(n + 1, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function motionOK() {
    try { return !global.matchMedia("(prefers-reduced-motion: reduce)").matches; }
    catch (e) { return true; }
  }
  function quad(p0, p1, p2, u) {
    var v = 1 - u;
    return {
      x: v * v * p0.x + 2 * v * u * p1.x + u * u * p2.x,
      y: v * v * p0.y + 2 * v * u * p1.y + u * u * p2.y
    };
  }

  var LEAF = [PAL.leafBright, PAL.leafBright, PAL.moss, PAL.moss, PAL.olive,
    PAL.olive, PAL.leafYellow, PAL.teal, PAL.deep, PAL.leafGold];
  var WOOD = [PAL.barkDark, PAL.bark, PAL.bark, PAL.barkLite];

  function mountBanyan(container, opts) {
    if (!container) return null;
    var reduce = !motionOK();

    var canvas = document.createElement("canvas");
    canvas.className = "banyan-canvas";
    canvas.setAttribute("aria-hidden", "true");
    container.insertBefore(canvas, container.firstChild);
    var ctx = canvas.getContext("2d");

    var cards = Array.prototype.slice.call(container.querySelectorAll(".banyan-card"));
    var events = cards.map(function (c) {
      return {
        x: parseFloat(c.getAttribute("data-x")) || 0.5,
        y: parseFloat(c.getAttribute("data-y")) || 0.5,
        t: parseFloat(c.getAttribute("data-t")) || 0,
        tone: c.getAttribute("data-tone") || "gold",
        el: c
      };
    });
    var toneColor = { saffron: PAL.saffron, green: PAL.green, gold: PAL.gold, royal: PAL.royal };

    var W = 0, H = 0, cell = 8, buckets = [];

    function build() {
      W = container.clientWidth;
      H = container.clientHeight;
      if (!W || !H) return;
      canvas.width = W;
      canvas.height = H;
      cell = W < 701 ? 7 : 8;
      var rnd = mulberry((opts && opts.seed) || 11);
      var M = new Map();

      function put(ix, iy, c, o, m) {
        if (ix < 0 || iy < 0) return;
        var key = iy * 100000 + ix;
        var e = M.get(key);
        if (!e || o < e.o) M.set(key, { ix: ix, iy: iy, c: c, o: o, m: m || 2 });
      }
      function woodPick(h, frac, s) {
        if (s < -0.55 && h < 0.30) return LEAF[(h * 47) | 0];
        return h < 0.16 ? PAL.barkDark : h < 0.55 ? PAL.bark : h < 0.86 ? PAL.barkLite : PAL.twig;
      }
      function stamp(fx, fy, rad, picker, o, forceM) {
        var cx = Math.round((fx * W) / cell), cy = Math.round((fy * H) / cell);
        var R = Math.ceil(rad);
        for (var dy = -R; dy <= R; dy++) {
          for (var dx = -R; dx <= R; dx++) {
            var dd = Math.sqrt(dx * dx + dy * dy);
            if (dd > rad) continue;
            var ix = cx + dx, iy = cy + dy;
            var h = hh(ix, iy, 7);
            var s = rad > 0.01 ? dy / rad : 0;
            var col = typeof picker === "function" ? picker(h, rad ? dd / rad : 0, s) : picker;
            var m = forceM || (dd < rad * 0.65 ? 3 : 2);
            if (rad < 1.0 && dd >= 0.5 && h > 0.35) continue; // ragged hairline edge
            put(ix, iy, col, o + h * 0.004, m);
          }
        }
      }
      function stroke(p0, p1, p2, r0, r1, o0, o1, picker) {
        var dist = Math.hypot((p2.x - p0.x) * W, (p2.y - p0.y) * H);
        var steps = Math.max(16, Math.round(dist / (cell * 0.55)));
        for (var i = 0; i <= steps; i++) {
          var u = i / steps;
          var q = quad(p0, p1, p2, u);
          var rad = r0 + (r1 - r0) * Math.pow(u, 0.8);
          stamp(q.x, q.y, rad, picker, o0 + (o1 - o0) * u);
        }
      }
      function leafCluster(fx, fy, oBase) {
        var cx = Math.round((fx * W) / cell), cy = Math.round((fy * H) / cell);
        for (var i = 0; i < 16; i++) {
          var a = rnd() * Math.PI * 2, d = 0.6 + rnd() * 2.1;
          var ix = cx + Math.round(Math.cos(a) * d), iy = cy + Math.round(Math.sin(a) * d * 0.8);
          put(ix, iy, LEAF[(rnd() * LEAF.length) | 0], oBase + rnd() * 0.03, rnd() < 0.7 ? 3 : 2);
        }
      }

      /* canopy ellipse geometry, shared by leaves and root origins */
      var ccx = 0.56, ccy = 0.10, crx = 0.55, cry = 0.155;
      function lowerEdgeY(x) {
        var dx = (x - ccx) / crx;
        if (Math.abs(dx) >= 1) return 0.26;
        return ccy + cry * Math.sqrt(1 - dx * dx);
      }

      /* ground */
      var gy = Math.floor((0.985 * H) / cell);
      var cols = Math.ceil(W / cell);
      for (var gx = 0; gx < cols; gx++) {
        var gh = hh(gx, gy, 3);
        if (gh > 0.42) put(gx, gy, gh < 0.55 ? PAL.moss : PAL.barkDark, 0.02, 2);
        if (hh(gx, gy - 1, 4) > 0.72) put(gx, gy - 1, PAL.bark, 0.04, 2);
      }

      /* trunk: rises from the ground into the canopy */
      var trunkTop = { x: 0.60, y: 0.24 };
      var tSteps = Math.max(30, Math.round((0.995 - trunkTop.y) * H / (cell * 0.5)));
      for (var ti = 0; ti <= tSteps; ti++) {
        var tf = ti / tSteps; // 0 bottom -> 1 top
        var ty = 0.995 - (0.995 - trunkTop.y) * tf;
        var tx = 0.60 + Math.sin(tf * 9) * 0.006 * (1 - tf * 0.4);
        var trad = 3.4 + (1.25 - 3.4) * Math.pow(tf, 0.75);
        stamp(tx, ty, trad, woodPick, 0.04 + tf * 0.26);
      }
      /* root flare */
      [[0.50, 0.995], [0.545, 0.998], [0.66, 0.998], [0.71, 0.995]].forEach(function (rp) {
        stroke({ x: 0.60, y: 0.965 }, { x: (0.60 + rp[0]) / 2, y: 0.985 }, { x: rp[0], y: rp[1] },
          1.5, 0.7, 0.035, 0.07, woodPick);
      });

      /* branches fanning into the canopy */
      var branchEnds = [[0.14, 0.21], [0.28, 0.15], [0.42, 0.11], [0.76, 0.11], [0.89, 0.15], [0.97, 0.21]];
      branchEnds.forEach(function (be) {
        var ex = be[0], ey = be[1];
        var p1 = { x: (trunkTop.x + ex) / 2, y: Math.min(trunkTop.y, ey) - 0.055 };
        var o0 = 0.16 + (1 - ex) * 0.18;
        stroke(trunkTop, p1, { x: ex, y: ey }, 1.7, 0.6, o0, o0 + 0.30, woodPick);
        leafCluster(ex, ey, o0 + 0.30);
      });

      /* canopy: the massive lush crown, filling right -> left */
      var rows = Math.ceil(H / cell);
      for (var iy2 = 0; iy2 < rows; iy2++) {
        var y2 = (iy2 * cell) / H;
        if (y2 > 0.34) break;
        for (var ix2 = 0; ix2 < cols; ix2++) {
          var x2 = (ix2 * cell) / W;
          var dxn = (x2 - ccx) / crx, dyn = (y2 - ccy) / cry;
          var d2 = dxn * dxn + dyn * dyn;
          if (d2 > 1 + (hh(ix2, iy2, 21) - 0.5) * 0.38) continue;
          if (hh(ix2, iy2, 22) < 0.15) continue; // ragged holes
          var oLeaf = 0.08 + 0.60 * (1 - x2) + y2 * 0.22 + hh(ix2, iy2, 23) * 0.04;
          var r = hh(ix2, iy2, 24);
          var colLeaf;
          if (r < 0.008 && x2 > 0.62) colLeaf = PAL.flame;         // gulmohar flecks, right side
          else if (r < 0.30) colLeaf = PAL.leafBright;
          else if (r < 0.55) colLeaf = PAL.moss;
          else if (r < 0.73) colLeaf = PAL.olive;
          else if (r < 0.85) colLeaf = PAL.leafYellow;
          else if (r < 0.94) colLeaf = PAL.teal;
          else if (r < 0.98) colLeaf = PAL.deep;
          else colLeaf = PAL.leafGold;
          put(ix2, iy2, colLeaf, oLeaf, hh(ix2, iy2, 25) < 0.75 ? 3 : 2);
        }
      }

      /* aerial roots: each event hangs at the tip of a descending root */
      events.forEach(function (ev, k) {
        var startY = lowerEdgeY(ev.x) + 0.008;
        var sway = (rnd() - 0.5) * 0.02;
        var p0 = { x: ev.x, y: startY };
        var p2 = { x: ev.x, y: ev.y };
        var p1 = { x: ev.x + sway, y: (startY + ev.y) / 2 };
        stroke(p0, p1, p2, 1.05, 0.8, Math.max(0.05, ev.t - 0.085), ev.t, woodPick);
        /* thinner companion root, stops short of the bud */
        var tip2 = { x: ev.x + 0.016, y: startY + (ev.y - startY) * 0.82 };
        stroke({ x: ev.x + 0.016, y: startY }, { x: ev.x + 0.02, y: (startY + tip2.y) / 2 }, tip2,
          0.7, 0.5, ev.t - 0.06, ev.t - 0.01, woodPick);
        /* the bud itself: a tone-coloured knot at the root tip */
        stamp(ev.x, ev.y, 1.7, toneColor[ev.tone] || PAL.gold, ev.t, 3);
        stamp(ev.x, ev.y, 0.8, PAL.royal, ev.t + 0.004, 3);
      });

      /* prop roots that reach the ground and thicken into minor trunks */
      [0.20, 0.33, 0.47, 0.74, 0.87, 0.94].forEach(function (x, k) {
        var startY = lowerEdgeY(x) + 0.008;
        var base = 0.40 + (1 - x) * 0.32 + k * 0.008;
        var sway2 = (rnd() - 0.5) * 0.018;
        stroke({ x: x, y: startY }, { x: x + sway2, y: (startY + 0.985) / 2 }, { x: x, y: 0.985 },
          0.9, 1.1, base, base + 0.15, woodPick);
        stamp(x, 0.982, 2.1, woodPick, base + 0.15);
      });

      /* bucket by colour, sorted by threshold (reveal = prefix) */
      var byColor = new Map();
      M.forEach(function (d) {
        var arr = byColor.get(d.c);
        if (!arr) { arr = []; byColor.set(d.c, arr); }
        arr.push(d);
      });
      buckets = [];
      byColor.forEach(function (arr, col) {
        arr.sort(function (a, b) { return a.o - b.o; });
        buckets.push({
          col: col, n: arr.length,
          xs: arr.map(function (d) { return d.ix * cell; }),
          ys: arr.map(function (d) { return d.iy * cell; }),
          ms: arr.map(function (d) { return d.m; }),
          os: arr.map(function (d) { return d.o; })
        });
      });
    }

    function draw(p) {
      if (!buckets.length) return;
      ctx.clearRect(0, 0, W, H);
      for (var b = 0; b < buckets.length; b++) {
        var bk = buckets[b];
        var lo = 0, hi = bk.n;
        while (lo < hi) { var mid = (lo + hi) >> 1; if (bk.os[mid] <= p) lo = mid + 1; else hi = mid; }
        if (!lo) continue;
        ctx.fillStyle = bk.col;
        for (var i = 0; i < lo; i++) {
          var sz = RS[bk.ms[i] - 1] * cell * 1.88;
          ctx.fillRect(bk.xs[i] - sz / 2, bk.ys[i] - sz / 2, sz, sz);
        }
      }
      events.forEach(function (ev) {
        var on = p >= ev.t;
        ev.el.style.opacity = on ? 1 : 0;
        ev.el.style.transform = on ? "translateY(-50%)" : "translateY(calc(-50% + 10px))";
        ev.el.style.pointerEvents = on ? "auto" : "none";
        var img = ev.el.querySelector("img");
        if (img && !img.dataset.warmed) { img.dataset.warmed = "1"; var w = new Image(); w.src = img.src; }
      });
    }

    var raf = 0;
    function apply() {
      raf = 0;
      if (reduce) { draw(1); return; }
      var rect = container.getBoundingClientRect();
      var vh = global.innerHeight || document.documentElement.clientHeight;
      var start = vh * 0.85, end = vh * 0.25;
      var span = Math.max(1, start - end);
      var p = clamp01((start - rect.top) / span);
      if (rect.bottom < vh * 0.5) p = 1;
      draw(p);
    }
    function schedule() { if (!raf) raf = requestAnimationFrame(apply); }

    build();
    apply();
    if (!reduce) {
      addEventListener("scroll", schedule, { passive: true });
      var rto = 0;
      addEventListener("resize", function () {
        clearTimeout(rto);
        rto = setTimeout(function () { build(); apply(); }, 160);
      }, { passive: true });
    }
    return { draw: draw, apply: apply };
  }

  global.mountBanyan = mountBanyan;
})(window);
