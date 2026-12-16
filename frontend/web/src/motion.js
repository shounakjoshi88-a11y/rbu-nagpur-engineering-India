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

const clamp01 = (value) => Math.min(1, Math.max(0, value));

// Roots "generate" rather than fade in: the stem draws downwards with scroll
// progress and each branch/leaves sprouts when the growth front passes it.
function drawStrand(strand, progress) {
  if (!strand?._rootPaths) return;
  strand.style.setProperty("--progress", progress.toFixed(4));
  for (const path of strand._rootPaths) {
    const start = Number(path.dataset.start);
    const span = Number(path.dataset.span);
    const local = clamp01((progress - start) / span);
    try {
      path._len ??= path.getTotalLength();
    } catch {
      /* hidden strand: retry on a later frame */
    }
    const len = path._len || 520;
    path.style.strokeDasharray = len.toFixed(1);
    path.style.strokeDashoffset = (len * (1 - local)).toFixed(1);
  }
  for (const leaf of strand._rootLeaves)
    leaf.classList.toggle("sprouted", progress >= Number(leaf.dataset.sprout));
  const tip = strand._rootTip;
  const stemLocal = clamp01(progress / 0.92);
  if (!tip || stemLocal <= 0.01 || stemLocal >= 0.99 || !strand.getClientRects().length) {
    if (tip) tip.style.opacity = "0";
    return;
  }
  try {
    strand._stemLength ??= strand._rootStem._len ?? strand._rootStem.getTotalLength();
    const point = strand._rootStem.getPointAtLength(strand._stemLength * stemLocal);
    tip.style.left = (point.x / 1.12).toFixed(2) + "%";
    tip.style.top = (point.y / 4).toFixed(2) + "%";
    tip.style.opacity = "1";
  } catch {
    tip.style.opacity = "0";
  }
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
    drawStrand(row.querySelector(".strand"), progress);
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

// Root artwork as drawable strokes (same shapes as art/root.svg, split so
// every strand/branch can sprout at its own point in the 0..1 growth range).
const ROOT_SVG =
  '<svg class="root-svg" viewBox="0 0 112 400" preserveAspectRatio="none" aria-hidden="true" focusable="false">' +
  '<path class="root-main" data-start="0" data-span="0.92" d="M54 -3C40 44 78 96 56 166S41 237 57 289 48 342 54 404"/>' +
  '<path class="root-accent" data-start="0.02" data-span="0.92" d="M56 -2C37 55 78 125 58 163S57 249 55 277 66 359 56 402"/>' +
  '<path class="root-companion" data-start="0.05" data-span="0.9" d="M60 -3C80 72 35 86 54 171S71 263 59 299 69 357 60 404"/>' +
  '<path class="root-thin" data-start="0.1" data-span="0.88" d="M48 -2C53 51 35 116 52 176S45 281 46 328L48 402"/>' +
  '<path class="root-branch" data-start="0.16" data-span="0.84" d="M65 -2Q65 60 60 78T66 178Q74 216 65 242T65 402"/>' +
  '<path class="root-branch" data-start="0.09" data-span="0.22" d="M51 43Q35 97 33 146"/>' +
  '<path class="root-branch" data-start="0.14" data-span="0.2" d="M60 61Q79 80 74 123"/>' +
  '<path class="root-branch" data-start="0.42" data-span="0.25" d="M54 190Q24 149 20 122"/>' +
  '<path class="root-branch" data-start="0.45" data-span="0.3" d="M58 193Q87 145 89 71"/>' +
  '<path class="root-branch" data-start="0.44" data-span="0.18" d="M54 193Q89 226 93 245"/>' +
  '<path class="root-branch" data-start="0.46" data-span="0.2" d="M60 199Q22 210 30 253"/>' +
  '<path class="root-branch" data-start="0.6" data-span="0.22" d="M58 254Q79 282 76 329"/>' +
  '<path class="root-branch" data-start="0.76" data-span="0.2" d="M65 314Q34 322 29 365"/>' +
  '<path class="root-leaf" data-sprout="0.3" d="M79 149Q70 123 101 115Q99 140 79 149"/>' +
  '<path class="root-leaf" data-sprout="0.35" d="M35 159Q30 133 8 132Q9 154 35 159"/>' +
  '<path class="root-leaf" data-sprout="0.68" d="M72 300Q92 291 85 269Q69 278 72 300"/>' +
  '<path class="root-leaf" data-sprout="0.8" d="M38 334Q14 331 19 305Q36 311 38 334"/>' +
  "</svg>";

function grow(box) {
  for (const row of box.querySelectorAll("article")) {
    if (row.querySelector(".strand")) continue;
    const root = document.createElement("div");
    root.className = "strand";
    root.ariaHidden = "true";
    root.innerHTML = ROOT_SVG + '<span class="root-tip"></span><span class="bud"></span>';
    root._rootPaths = [...root.querySelectorAll("path[data-start]")];
    root._rootStem = root._rootPaths[0];
    root._rootLeaves = [...root.querySelectorAll(".root-leaf")];
    root._rootTip = root.querySelector(".root-tip");
    drawStrand(root, reduced.matches ? 1 : 0);
    row.append(root);
    observer.observe(row);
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
