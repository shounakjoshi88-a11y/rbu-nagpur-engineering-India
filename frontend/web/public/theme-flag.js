/* theme-flag.js — the banyan timeline ("Vat Vriksha").
   One trunk rises from the ground at the foot of the section and grows
   upward as the reader scrolls. Events bud from the trunk on alternating
   sides: saffron ternaries for social drives, green for technical work,
   gold/royal for milestones. Scroll-scrubbed and fully reversible, so the
   page can be read front to back without trapping the user in a pinned
   viewport. Reduced motion stops the growth at the final frame. */
(function (global) {
  "use strict";

  var ROOT = {
    saffron: "#B2541A", saffronDark: "#8C3F10",
    green: "#0F6B3C", greenDark: "#0A4E2B",
    royal: "#16224F", gold: "#A67C00",
    bark: "#5B4530", barkDark: "#3D2C1C", branch: "#6E5A44",
    leaf: "#4E7A3A", leafLight: "#6E9A52", leafGold: "#C9A13B",
    trunk: "#7A5C3F"
  };

  function mulberry(seed) {
    return function () {
      seed = (seed + 0x6D2B79F5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  var W = 900, H = 520;            // viewBox coordinate space
  var GROUND = H - 26;
  var TRUNK_X = 450;
  var TRUNK_END = 10;
  var TIP = { x: TRUNK_X, y: TRUNK_END };

  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
  function clamp01(v) { return Math.max(0, Math.min(1, v)); }

  /* Point along the trunk at fraction t of its height. */
  function trunkPoint(t) {
    var y = GROUND + (TRUNK_END - GROUND) * t;
    var sway = Math.sin(t * 5.2) * 14 * t;
    return { x: TRUNK_X + sway, y: y };
  }

  /* Curve from (x0,y0) bending toward (x1,y1) with a perpendicular bow. */
  function curve(x0, y0, x1, y1, bow, rand) {
    var mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    var px = -(y1 - y0), py = (x1 - x0);
    var len = Math.hypot(px, py) || 1;
    var amt = bow * (0.8 + rand() * 0.4);
    var cx = mx + (px / len) * amt, cy = my + (py / len) * amt;
    return "M" + x0 + "," + y0 + " Q" + cx.toFixed(1) + "," + cy.toFixed(1) + " " + x1 + "," + y1;
  }

  function motionOK() {
    try { return !global.matchMedia("(prefers-reduced-motion: reduce)").matches; }
    catch (e) { return true; }
  }

  function mountBanyan(container, opts) {
    if (!container) return null;
    var rand = mulberry((opts && opts.seed) || 7);
    var reduce = !motionOK();

    var svgNS = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("viewBox", "0 0 " + W + " " + H);
    svg.setAttribute("preserveAspectRatio", "none");
    svg.setAttribute("class", "banyan-svg");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    container.appendChild(svg);

    function el(name, attrs) {
      var n = document.createElementNS(svgNS, name);
      if (name === "path" || name === "line") n.setAttribute("vector-effect", "non-scaling-stroke");
      for (var k in attrs) n.setAttribute(k, attrs[k]);
      svg.appendChild(n);
      return n;
    }

    /* ground line + roots */
    el("line", { x1: 0, y1: GROUND + 1, x2: W, y2: GROUND + 1, stroke: "#C3BCAE", "stroke-width": 1.5 });
    el("text", { x: TRUNK_X - 8, y: GROUND + 22, "text-anchor": "middle", "class": "banyan-ground-label" })
      .textContent = "2010";
    for (var r = 0; r < 6; r++) {
      var dirr = r % 2 === 0 ? 1 : -1;
      el("path", {
        d: curve(TRUNK_X, GROUND - 4, TRUNK_X + dirr * (28 + rand() * 36), GROUND + 4 + rand() * 6, 6, rand),
        fill: "none", stroke: ROOT.bark, "stroke-width": 3 - r * 0.3, "stroke-linecap": "round", opacity: 0.9
      });
    }

    /* trunk + branches + prop roots (aerial roots are the banyan's signature) */
    var trunkPath = "";
    for (var i = 0; i <= 24; i++) {
      var pt = trunkPoint(i / 24);
      trunkPath += (i === 0 ? "M" : " L") + pt.x.toFixed(1) + "," + pt.y.toFixed(1);
    }
    var trunk = el("path", { d: trunkPath, fill: "none", stroke: ROOT.trunk, "stroke-width": 14, "stroke-linecap": "round" });
    var trunkLen = trunk.getTotalLength();

    var crown = [
      { t: 0.86, side: 1, len: 210, ang: -52, col: ROOT.branch },
      { t: 0.90, side: -1, len: 190, ang: -128, col: ROOT.branch },
      { t: 0.96, side: 1, len: 150, ang: -38, col: ROOT.branch },
      { t: 0.98, side: -1, len: 160, ang: -145, col: ROOT.branch },
      { t: 0.94, side: 1, len: 120, ang: -95, col: ROOT.branch }
    ];
    var crownEnds = [];
    crown.forEach(function (b) {
      var p = trunkPoint(b.t);
      var rad = (b.ang * Math.PI) / 180;
      var ex = Math.max(28, Math.min(W - 28, p.x + Math.cos(rad) * b.len));
      var ey = Math.max(20, Math.min(H - 90, p.y + Math.sin(rad) * b.len));
      crownEnds.push({ x: ex, y: ey });
      el("path", {
        d: curve(p.x, p.y, ex, ey, 26, rand), fill: "none", stroke: b.col,
        "stroke-width": 5, "stroke-linecap": "round", opacity: 0.95
      });
    });

    /* aerial prop roots hanging from the big branches */
    for (var a = 0; a < 7; a++) {
      var src = crownEnds[a % crownEnds.length];
      var drop = 120 + rand() * 160;
      el("path", {
        d: curve(src.x, src.y, src.x + (rand() - 0.5) * 20, Math.min(src.y + drop, GROUND - 2), 12, rand),
        fill: "none", stroke: ROOT.barkDark, "stroke-width": 2.2, "stroke-linecap": "round", opacity: 0.55
      });
    }

    /* canopy: leaf clusters along the crown */
    var leafGroup = el("g", {});
    function leafBlob(cx, cy, s) {
      cx = Math.max(36, Math.min(W - 36, cx));
      cy = Math.max(28, Math.min(H - 70, cy));
      for (var j = 0; j < 7; j++) {
        var ang = (j / 7) * Math.PI * 2 + rand();
        var d = 10 + rand() * 18;
        var lx = cx + Math.cos(ang) * d * s, ly = cy + Math.sin(ang) * d * 0.55 * s;
        var circ = document.createElementNS(svgNS, "ellipse");
        circ.setAttribute("cx", lx.toFixed(1));
        circ.setAttribute("cy", ly.toFixed(1));
        circ.setAttribute("rx", (8 + rand() * 7).toFixed(1));
        circ.setAttribute("ry", ((4 + rand() * 3) * 0.45).toFixed(1));
        circ.setAttribute("fill", rand() > 0.72 ? ROOT.leafGold : (rand() > 0.5 ? ROOT.leafLight : ROOT.leaf));
        circ.setAttribute("opacity", (0.55 + rand() * 0.4).toFixed(2));
        circ.setAttribute("transform", "rotate(" + Math.round(rand() * 180) + " " + lx.toFixed(1) + " " + ly.toFixed(1) + ")");
        leafGroup.appendChild(circ);
      }
    }
    crownEnds.forEach(function (e) { leafBlob(e.x, e.y, 1.6); });
    leafBlob(TIP.x, TIP.y + 6, 1.8);

    /* buds + event cards are HTML siblings positioned over the svg by CSS */
    var buds = Array.prototype.slice.call(container.querySelectorAll(".banyan-node"));
    var cards = Array.prototype.slice.call(container.querySelectorAll(".banyan-card"));

    function draw(p) {
      var off = trunkLen * (1 - p);
      trunk.style.strokeDasharray = trunkLen;
      trunk.style.strokeDashoffset = off;
      leafGroup.style.opacity = p > 0.72 ? clamp01((p - 0.72) / 0.28) : 0;

      buds.forEach(function (b) {
        var t = parseFloat(b.getAttribute("data-t")) || 0;
        b.style.opacity = p >= t ? 1 : 0;
        b.style.transform = p >= t ? "translate(-50%,-50%) scale(1)" : "translate(-50%,-50%) scale(0.6)";
      });
      cards.forEach(function (c) {
        var t = parseFloat(c.getAttribute("data-t")) || 0;
        var on = p >= t;
        c.style.opacity = on ? 1 : 0;
        c.style.transform = on ? "translateY(-50%)" : "translateY(calc(-50% + 10px))";
        c.style.pointerEvents = on ? "auto" : "none";
        var img = c.querySelector("img");
        if (img && !img.dataset.warmed) {
          img.dataset.warmed = "1";
          var w = new Image(); w.src = img.src;
        }
      });
    }

    var raf = 0;
    function apply() {
      raf = 0;
      if (reduce) { draw(1); return; }
      var rect = container.getBoundingClientRect();
      var vh = global.innerHeight || document.documentElement.clientHeight;
      /* growth runs while the section travels from 85% to 25% of the viewport */
      var start = vh * 0.85, end = vh * 0.25;
      var span = Math.max(1, start - end);
      var p = clamp01((start - rect.top) / span);
      /* only grow once the bottom of the tree is on screen */
      if (rect.bottom < vh * 0.5) p = 1;
      draw(p);
    }
    function schedule() { if (!raf) raf = requestAnimationFrame(apply); }

    apply();
    if (!reduce) {
      addEventListener("scroll", schedule, { passive: true });
      addEventListener("resize", schedule, { passive: true });
    }
    return { draw: draw, apply: apply };
  }

  global.mountBanyan = mountBanyan;
})(window);
