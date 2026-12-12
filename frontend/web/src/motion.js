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
    if (reduced.matches) continue;
    const progress = Math.min(1, Math.max(0, (innerHeight * 0.68 - top) / height));
    const strand = row.querySelector(".strand");
    strand.style.setProperty("--progress", progress.toFixed(4));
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
    if (row.querySelector(".strand")) continue;
    const root = document.createElement("div");
    root.className = "strand";
    root.ariaHidden = "true";
    root.innerHTML = '<div class="roots"></div><div class="living"></div><span class="bud"></span>';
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
  ".jobs > div, .steps li, .team article, .split:not(.intro), .history-title, .closing .spread, .channels > div, .committee > div, .mentor",
))
  appear.observe(el);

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
