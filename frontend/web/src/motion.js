// Layout and links work without motion. Only observe elements near the viewport.
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const timeline = document.querySelectorAll(".timeline, .events");
const main = document.querySelector("main");
const active = new Set();
let request = 0;
let entries = [];
let current = -1;
let track, jump, previous, next;

function mark(index) {
  if (current === index) return;
  current = index;
  jump.selectedIndex = index;
  previous.disabled = index === 0;
  next.disabled = index === entries.length - 1;
  track.querySelector("span").textContent = index + 1 + " / " + entries.length;
  track.style.setProperty("--read", (index + 1) / entries.length);
}

function go(index) {
  const target = entries[index];
  if (!target) return;
  target.scrollIntoView({ block: "center" });
}

function updateIndex() {
  entries = [...main.querySelectorAll(".timeline:not([hidden]) article:not([hidden])")];
  track.hidden = entries.length < 2;
  current = -1;
  if (track.hidden) return;
  jump.replaceChildren(
    ...entries.map((row) => {
      const date = row.querySelector("time")?.textContent || row.querySelector(".meta")?.textContent;
      const heading = row.querySelector("h2,h3").textContent.trim();
      return new Option([date, heading].filter(Boolean).join(" · "));
    }),
  );
  mark(0);
  queueDraw();
}

function buildIndex() {
  track = document.createElement("nav");
  track.setAttribute("aria-label", "Timeline navigation");
  track.className = "chapter-track";
  track.innerHTML = '<span></span><select aria-label="Jump to an event"></select>';
  jump = track.querySelector("select");
  jump.addEventListener("change", () => go(jump.selectedIndex));
  function arrow(label, step) {
    const button = document.createElement("button");
    button.type = "button";
    button.innerHTML =
      '<svg class="icon" aria-hidden="true"><use href="/assets/icons.svg#arrow-down"></use></svg>';
    button.setAttribute("aria-label", label);
    button.addEventListener("click", () => go(current + step));
    track.append(button);
    return button;
  }
  previous = arrow("Previous event", -1);
  next = arrow("Next event", 1);
  main.querySelector(".canopy").before(track);
  updateIndex();
}

// Twisting roots down the centre of the whole timeline: five phase-shifted
// sine strands weave over each other, revealed from the top as you scroll
// (the growth tip follows a point 75% down the screen). Mounted on the
// timeline element, which should be as tall as the whole timeline.
function rootsSVG(H, W = 72) {
  let seed = 5;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const mid = W / 2, f = (n) => n.toFixed(1);
  const path = (pts, w, col) => `<path d="M${pts.map((p) => f(p[0]) + " " + f(p[1])).join("L")}" stroke="${col}" stroke-width="${w}"/>`;
  let out = "";
  // [width, spread, colour]
  [[3, .25, '#332319'], [2, .6, '#4a3121'], [1.5, .85, '#332319'], [1.2, 1, '#62432c'], [.9, .75, '#4a3121']]
    .forEach(([w, spread, col], i) => {
      const a = rnd() * 7, b = rnd() * 7, pts = [];
      const x = (y) => mid + W * .24 * spread * (.75 * Math.sin(y / 62 + i * 1.26 + Math.sin(y / 210 + a)) + .25 * Math.sin(y / 23 + b));
      for (let y = 0; y <= Math.max(0, H - i * 14); y += 5) pts.push([x(y), y]);
      let grp = '<g data-strand>' + path(pts, w, col);
      // a few short side rootlets
      for (let y = 40 + i * 37; y < H - 90; y += 150 + rnd() * 90) {
        const x0 = x(y), dir = x0 > mid ? 1 : -1, len = 9 + rnd() * 10, drop = 22 + rnd() * 20;
        grp += `<path d="M${f(x0)} ${f(y)}q${f(dir * len * .8)} ${f(drop * .25)} ${f(dir * len)} ${f(drop)}" stroke="${col}" stroke-width=".7"/>`;
      }
      out += grp + '</g>';
    });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" fill="none" stroke-linecap="round" stroke-linejoin="round">${out}</svg>`;
}

function mountRoots(el, width = 96) {
  if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
  const clip = document.createElement('div');
  clip.className = 'roots-clip';
  clip.setAttribute('aria-hidden', 'true');
  const fade = 'linear-gradient(#000 calc(100% - 28px), transparent)';
  clip.style.cssText = `position:absolute;top:-36px;left:50%;z-index:-1;margin-left:${-width / 2}px;width:${width}px;height:0;overflow:hidden;pointer-events:none;-webkit-mask-image:${fade};mask-image:${fade}`;
  el.appendChild(clip);
  let H = 0, shown = 0;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Mobile rail centre comes from story.css (--rail) so the static canopy
  // slice, the generated roots and the medallion share one line.
  const mobileRail = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--rail')) || 32;
  const layout = () => {
    // On mobile the timeline rail runs down the left edge, not the centre.
    const mobile = matchMedia('(max-width: 740px)').matches;
    const w = mobile ? 56 : width;
    clip.style.left = mobile ? mobileRail() + 'px' : '50%';
    clip.style.top = mobile ? '-44px' : '-36px';
    // On mobile the vine draws over the canopy's lower whitespace so each
    // strand visibly continues its static tip instead of hiding behind it.
    clip.style.zIndex = mobile ? '2' : '-1';
    clip.style.width = w + 'px';
    clip.style.marginLeft = -w / 2 + 'px';
    return w;
  };
  // Shift each strand sideways so its emergence point (where it crosses the
  // canopy's bottom edge, svg y=36) lands exactly on a static strand end.
  // Fractions measured from bough.webp: where its strands end along the width.
  const alignToCanopy = () => {
    const canopy = document.querySelector('.canopy');
    const svg = clip.querySelector('svg');
    if (!canopy || !svg) return;
    const mobile = matchMedia('(max-width: 740px)').matches;
    const emergeY = mobile ? 44 : 36;
    const cr = canopy.getBoundingClientRect();
    const clipRect = clip.getBoundingClientRect();
    // Desktop: central cluster strand ends, as fractions of canopy width
    // measured from bough.webp. Mobile: the bough-small slice is shifted in
    // CSS so its one long bottom-exit bundle sits on the rail, so strands
    // align to that bundle's exits at the canopy's bottom edge, as px
    // offsets from the bundle centre (image x 350.5..362.2, centre 355.5,
    // measured on bough-small.webp's bottom rows).
    const fracs = [.4911, .4922, .4957, .5063, .5089];
    const mobileOffsets = [-5, -2.7, 0, 2.3, 6.7];
    const xAtY = (p, Y) => {
      const len = p.getTotalLength();
      if (!len) return null;
      let prev = p.getPointAtLength(0);
      for (let s = len / 200; s <= len; s += len / 200) {
        const pt = p.getPointAtLength(s);
        if (pt.y >= Y) {
          const t = (Y - prev.y) / Math.max(1e-6, pt.y - prev.y);
          return prev.x + (pt.x - prev.x) * t;
        }
        prev = pt;
      }
      return prev.x;
    };
    const strands = [...svg.querySelectorAll('g[data-strand]')].map((g) => {
      const p = g.querySelector('path');
      try {
        const x36 = xAtY(p, emergeY);
        return x36 == null ? null : { g, p, x36 };
      } catch {
        return null;
      }
    }).filter(Boolean).sort((a, b) => a.x36 - b.x36);
    strands.forEach((s, i) => {
      if (i >= fracs.length) return;
      const target = mobile
        ? clipRect.left + clipRect.width / 2 + mobileOffsets[i]
        : cr.left + fracs[i] * cr.width;
      const dx = target - (clipRect.left + s.x36);
      s.dx = dx;
      s.g.setAttribute('transform', `translate(${dx.toFixed(1)} 0)`);
    });
    // Centre each mobile bud on the strand bundle at the bud's own height:
    // the twist makes the bundle wander sideways as it descends, so a fixed
    // rail x misses it by the time the roots reach lower articles.
    el.querySelectorAll('article').forEach((row) => {
      const bud = row.querySelector(':scope > .bud');
      if (!bud) return;
      if (!mobile || el.classList.contains('gallery')) {
        bud.style.left = '';
        return;
      }
      const rr = row.getBoundingClientRect();
      const svgY = rr.top + rr.height / 2 - clipRect.top;
      const xs = strands
        .map((s) => {
          const x = xAtY(s.p, svgY);
          return x == null || s.dx == null ? null : x + s.dx;
        })
        .filter((v) => v != null)
        .sort((a, b) => a - b);
      if (!xs.length) return;
      const mid = xs[Math.floor(xs.length / 2)];
      const rel = clipRect.left - rr.left + mid;
      // The 32px medallion has a 5px paper ring, so its visual radius is
      // 21px. Keep it at least 3px left of the row's content edge and 6px
      // inside the viewport; clamp only rows whose strand drift would carry
      // it past those limits.
      const inset = parseFloat(getComputedStyle(row).paddingLeft) || 0;
      const minRel = 27 - rr.left;
      const maxRel = inset - 24;
      bud.style.left = Math.max(minRel, Math.min(maxRel, rel)).toFixed(1) + 'px';
    });
  };
  new ResizeObserver(() => { H = el.clientHeight; clip.innerHTML = rootsSVG(H, layout()); alignToCanopy(); if (still) shown = H; }).observe(el);
  requestAnimationFrame(function tick() {
    // the tip follows a point 75% down the screen
    const goal = still ? H : Math.max(0, Math.min(H, innerHeight * .75 - el.getBoundingClientRect().top));
    shown += (goal - shown) * .12;
    clip.style.height = shown + 'px';
    requestAnimationFrame(tick);
  });
}

function drawRoots() {
  request = 0;
  let nearest = Infinity,
    selected = -1;
  const readingLine = innerHeight * 0.5 + Math.min(78, innerHeight * 0.15);
  for (const row of active) {
    const { top, height } = row.getBoundingClientRect();
    if (!height || !row.parentElement.classList.contains("timeline")) continue;
    const distance = Math.abs(top + height / 2 - readingLine);
    if (!track.hidden && distance < nearest) {
      const index = entries.indexOf(row);
      if (index !== -1) {
        selected = index;
        nearest = distance;
      }
    }
    if (top < innerHeight * 0.93) row.classList.add("unfurled");
    const progress = reduced.matches
      ? 1
      : Math.min(1, Math.max(0, (innerHeight * 0.68 - top) / height));
    row.classList.toggle("reached", progress > 0.48);
  }
  if (selected !== -1) mark(selected);
}

function queueDraw() {
  if (!request && active.size) request = requestAnimationFrame(drawRoots);
}

const observer = new IntersectionObserver(
  (entries) => {
    for (const { isIntersecting, target } of entries) {
      if (isIntersecting) active.add(target);
      else active.delete(target);
    }
    queueDraw();
  },
  { rootMargin: "25% 0px" },
);

function grow(box) {
  for (const row of box.querySelectorAll("article")) {
    if (!row.querySelector(":scope > .bud")) {
      const bud = document.createElement("span");
      bud.className = "bud";
      bud.setAttribute("aria-hidden", "true");
      row.append(bud);
    }
    observer.observe(row);
  }
  if (!box._rootsMounted) {
    box._rootsMounted = true;
    mountRoots(box, 96);
  }
  queueDraw();
}
for (const box of timeline) {
  grow(box);
  new MutationObserver(() => grow(box)).observe(box, { childList: true });
}
if (timeline.length) {
  buildIndex();
  addEventListener("scroll", queueDraw, { passive: true });
  addEventListener("resize", queueDraw);
  reduced.addEventListener("change", queueDraw);
  main.addEventListener("layoutchange", updateIndex);
}
const appear = new IntersectionObserver(
  (entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.classList.add("enter");
      appear.unobserve(e.target);
    }
  },
  { threshold: 0.08 },
);
for (const el of main.querySelectorAll(
  ".jobs > div, .steps li, .team article, .split:not(.intro), .history-title, .closing .spread, .channels > div, .committee > div, .mentor, .network, .festival, .notes, .quote, .link-ledger li",
))
  appear.observe(el);

const upayPanel = document.querySelector("#upay-panel");
if (upayPanel) {
  for (const trigger of document.querySelectorAll("[data-upay-toggle]")) {
    trigger.addEventListener("click", () => {
      const open = upayPanel.classList.toggle("open");
      document
        .querySelectorAll("[data-upay-toggle]")
        .forEach((t) => t.setAttribute("aria-expanded", String(open)));
      if (open)
        upayPanel.scrollIntoView({
          behavior: reduced.matches ? "auto" : "smooth",
          block: "start",
        });
    });
  }
}

const recordsPanel = document.querySelector("#records-panel");
if (recordsPanel) {
  const toggle = document.querySelector("[data-records-toggle]");
  toggle?.addEventListener("click", () => {
    const open = recordsPanel.classList.toggle("open");
    toggle.setAttribute("aria-expanded", String(open));
    const label = toggle.querySelector("[data-records-label]");
    if (label) label.textContent = open ? "Hide links" : "Show all links";
  });
}

// No WebGL context or render loop on subpages, in the background or when paused.
const hero = document.querySelector(".hero");
if (hero) {
  const toggle = hero.querySelector(".motion-toggle");
  let visible = false,
    paused = false,
    player,
    loading = false;
  const saveData = navigator.connection?.saveData;
  function update() {
    const play = visible && !paused && !document.hidden && !reduced.matches && !saveData;
    toggle.hidden = reduced.matches || !player;
    if (player) player.setPlaying(play);
    else if (play && !loading) {
      loading = true;
      import("./wind.js")
        .then(({ createWind }) => {
          player = createWind(hero);
          update();
        })
        .catch(() => {
          toggle.hidden = true;
        });
    }
  }
  toggle.addEventListener("click", () => {
    paused = !paused;
    toggle.setAttribute("aria-label", paused ? "Play animation" : "Pause animation");
    toggle.classList.toggle("paused", paused);
    update();
  });
  document.addEventListener("visibilitychange", update);
  reduced.addEventListener("change", update);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    update();
  }).observe(hero.querySelector(".plate"));
}
