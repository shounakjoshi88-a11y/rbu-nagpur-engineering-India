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

// Root artwork: thin, gently twisting roots with side branches and fine
// hairs. The draw-on animation in drawStrand reveals each stroke in turn.
const ROOT_SVG =
  '<svg class="root-svg" viewBox="0 0 112 400" preserveAspectRatio="none" aria-hidden="true" focusable="false">' +
  '<path class="root-guide" data-start="0.0000" data-span="0.9200" stroke-width="0" d="M52.0,-4.0 L51.5,1.4 L51.0,6.8 L50.7,12.1 L50.5,17.4 L50.3,22.7 L50.3,28.0 L50.3,33.3 L50.3,38.6 L50.4,43.9 L50.6,49.2 L50.8,54.5 L51.0,59.8 L51.2,65.1 L51.5,70.4 L51.8,75.8 L52.0,81.1 L52.2,86.5 L52.4,91.9 L52.6,97.3 L52.7,102.8 L52.8,108.3 L52.9,113.9 L52.8,119.5 L52.7,125.1 L52.5,130.8 L52.2,136.5 L51.8,142.3 L51.3,148.1 L50.7,154.0 L50.0,160.0 L49.5,166.0 L49.0,171.9 L48.7,177.7 L48.5,183.5 L48.3,189.2 L48.3,194.9 L48.3,200.5 L48.4,206.1 L48.5,211.6 L48.7,217.0 L48.9,222.5 L49.1,227.8 L49.4,233.2 L49.7,238.5 L50.0,243.8 L50.3,249.0 L50.6,254.2 L50.9,259.4 L51.1,264.5 L51.3,269.6 L51.5,274.7 L51.6,279.8 L51.7,284.9 L51.7,289.9 L51.7,295.0 L51.5,300.0 L51.3,305.0 L51.0,310.0 L50.5,315.0 L50.0,320.0 L49.8,323.9 L49.7,327.7 L49.6,331.4 L49.5,335.0 L49.4,338.4 L49.4,341.8 L49.4,345.0 L49.5,348.2 L49.5,351.2 L49.6,354.2 L49.7,357.1 L49.8,359.9 L49.9,362.7 L50.0,365.4 L50.1,368.0 L50.3,370.6 L50.4,373.1 L50.5,375.6 L50.6,378.0 L50.7,380.4 L50.8,382.8 L50.9,385.2 L51.0,387.5 L51.1,389.9 L51.1,392.2 L51.2,394.6 L51.2,396.9 L51.1,399.2 L51.1,401.6 L51.0,404.0"/>' +
  '<path class="root-main" data-start="0.0000" data-span="0.2300" stroke-width="3.2" data-tag="m0" d="M52.0,-4.0 L51.5,1.4 L51.0,6.8 L50.7,12.1 L50.5,17.4 L50.3,22.7 L50.3,28.0 L50.3,33.3 L50.3,38.6 L50.4,43.9 L50.6,49.2 L50.8,54.5 L51.0,59.8 L51.2,65.1 L51.5,70.4 L51.8,75.8 L52.0,81.1 L52.2,86.5 L52.4,91.9 L52.6,97.3 L52.7,102.8 L52.8,108.3 L52.9,113.9"/>' +
  '<path class="root-main" data-start="0.2300" data-span="0.2300" stroke-width="2.5" data-tag="m1" d="M52.9,113.9 L52.8,119.5 L52.7,125.1 L52.5,130.8 L52.2,136.5 L51.8,142.3 L51.3,148.1 L50.7,154.0 L50.0,160.0 L49.5,166.0 L49.0,171.9 L48.7,177.7 L48.5,183.5 L48.3,189.2 L48.3,194.9 L48.3,200.5 L48.4,206.1 L48.5,211.6 L48.7,217.0 L48.9,222.5 L49.1,227.8 L49.4,233.2 L49.7,238.5 L50.0,243.8"/>' +
  '<path class="root-main" data-start="0.4600" data-span="0.2300" stroke-width="1.7" data-tag="m2" d="M50.0,243.8 L50.3,249.0 L50.6,254.2 L50.9,259.4 L51.1,264.5 L51.3,269.6 L51.5,274.7 L51.6,279.8 L51.7,284.9 L51.7,289.9 L51.7,295.0 L51.5,300.0 L51.3,305.0 L51.0,310.0 L50.5,315.0 L50.0,320.0 L49.8,323.9 L49.7,327.7 L49.6,331.4 L49.5,335.0 L49.4,338.4 L49.4,341.8 L49.4,345.0 L49.5,348.2"/>' +
  '<path class="root-main" data-start="0.6900" data-span="0.2300" stroke-width="1.0" data-tag="m3" d="M49.5,348.2 L49.5,351.2 L49.6,354.2 L49.7,357.1 L49.8,359.9 L49.9,362.7 L50.0,365.4 L50.1,368.0 L50.3,370.6 L50.4,373.1 L50.5,375.6 L50.6,378.0 L50.7,380.4 L50.8,382.8 L50.9,385.2 L51.0,387.5 L51.1,389.9 L51.1,392.2 L51.2,394.6 L51.2,396.9 L51.1,399.2 L51.1,401.6 L51.0,404.0"/>' +
  '<path class="root-accent" data-start="0.0000" data-span="0.3067" stroke-width="1.8" data-tag="a0" d="M70.0,-4.0 L69.5,2.4 L69.0,8.6 L68.7,14.8 L68.5,20.9 L68.3,26.9 L68.3,32.9 L68.3,38.8 L68.3,44.6 L68.5,50.3 L68.6,56.0 L68.8,61.7 L69.1,67.3 L69.3,72.9 L69.6,78.4 L69.9,83.9 L70.1,89.3 L70.4,94.8 L70.6,100.2 L70.9,105.6 L71.0,111.0 L71.2,116.3 L71.2,121.7 L71.3,127.1 L71.2,132.4 L71.1,137.8 L70.9,143.2 L70.6,148.6 L70.2,154.1 L69.6,159.5 L69.0,165.0"/>' +
  '<path class="root-accent" data-start="0.3067" data-span="0.3067" stroke-width="1.4" data-tag="a1" d="M69.0,165.0 L68.5,171.0 L68.2,176.9 L67.9,182.7 L67.7,188.5 L67.6,194.2 L67.6,199.9 L67.6,205.5 L67.6,211.0 L67.7,216.5 L67.9,221.9 L68.0,227.3 L68.2,232.6 L68.4,237.9 L68.6,243.2 L68.9,248.4 L69.1,253.5 L69.3,258.6 L69.5,263.7 L69.7,268.7 L69.8,273.7 L69.9,278.7 L70.0,283.6 L70.0,288.5 L69.9,293.4 L69.8,298.2 L69.6,303.0 L69.4,307.8 L69.0,312.6 L68.5,317.3 L68.0,322.0"/>' +
  '<path class="root-accent" data-start="0.6133" data-span="0.3067" stroke-width="0.9" data-tag="a2" d="M68.0,322.0 L67.6,325.9 L67.3,329.7 L67.1,333.4 L66.9,337.0 L66.8,340.4 L66.7,343.8 L66.6,347.0 L66.6,350.2 L66.6,353.2 L66.7,356.1 L66.8,359.0 L66.9,361.8 L67.1,364.5 L67.2,367.2 L67.4,369.8 L67.6,372.3 L67.7,374.7 L67.9,377.2 L68.1,379.5 L68.3,381.9 L68.5,384.1 L68.6,386.4 L68.8,388.6 L68.9,390.9 L69.0,393.1 L69.1,395.3 L69.1,397.4 L69.1,399.6 L69.1,401.8 L69.0,404.0"/>' +
  '<path class="root-companion" data-start="0.0000" data-span="0.3067" stroke-width="1.6" data-tag="c0" d="M34.0,-4.0 L33.6,1.9 L33.2,7.7 L32.9,13.4 L32.8,19.2 L32.7,24.8 L32.6,30.4 L32.7,36.0 L32.7,41.6 L32.9,47.1 L33.0,52.6 L33.2,58.1 L33.4,63.5 L33.7,68.9 L33.9,74.3 L34.1,79.8 L34.3,85.1 L34.5,90.5 L34.7,95.9 L34.9,101.3 L35.0,106.7 L35.0,112.2 L35.0,117.6 L34.9,123.0 L34.8,128.5 L34.6,134.0 L34.3,139.5 L33.9,145.1 L33.4,150.7 L32.7,156.3 L32.0,162.0"/>' +
  '<path class="root-companion" data-start="0.3067" data-span="0.3067" stroke-width="1.2" data-tag="c1" d="M32.0,162.0 L31.5,168.0 L31.2,173.9 L30.9,179.7 L30.7,185.5 L30.6,191.2 L30.6,196.9 L30.6,202.5 L30.6,208.1 L30.7,213.6 L30.9,219.0 L31.1,224.5 L31.3,229.8 L31.5,235.2 L31.8,240.5 L32.0,245.8 L32.2,251.0 L32.5,256.2 L32.7,261.4 L32.9,266.5 L33.1,271.6 L33.3,276.7 L33.4,281.8 L33.4,286.9 L33.4,291.9 L33.4,297.0 L33.3,302.0 L33.1,307.0 L32.8,312.0 L32.5,317.0 L32.0,322.0"/>' +
  '<path class="root-companion" data-start="0.6133" data-span="0.3067" stroke-width="0.8" data-tag="c2" d="M32.0,322.0 L31.6,325.7 L31.3,329.4 L31.1,332.9 L30.9,336.4 L30.8,339.7 L30.7,343.0 L30.6,346.2 L30.6,349.3 L30.6,352.3 L30.7,355.3 L30.8,358.1 L30.9,360.9 L31.1,363.7 L31.2,366.4 L31.4,369.0 L31.6,371.6 L31.7,374.1 L31.9,376.6 L32.1,379.0 L32.3,381.4 L32.5,383.8 L32.6,386.1 L32.8,388.4 L32.9,390.7 L33.0,392.9 L33.1,395.2 L33.1,397.4 L33.1,399.6 L33.1,401.8 L33.0,404.0"/>' +
  '<path class="root-branch" data-start="0.1610" data-span="0.1794" stroke-width="1.0" d="M50.0,70.0 L47.7,73.4 L45.4,76.9 L43.1,80.5 L40.7,84.2 L38.3,88.0 L36.0,92.0 L33.6,96.3 L31.2,100.8 L28.9,105.5 L26.6,110.5 L24.4,115.8 L22.2,121.5 L20.0,127.5 L17.9,133.9 L15.9,140.7 L14.0,148.0"/>' +
  '<path class="root-branch" data-start="0.2944" data-span="0.1380" stroke-width="1.0" d="M54.0,128.0 L57.0,130.3 L59.9,132.7 L62.8,135.3 L65.6,137.9 L68.4,140.8 L71.1,143.8 L73.7,147.1 L76.2,150.5 L78.7,154.2 L81.2,158.1 L83.5,162.3 L85.8,166.8 L88.0,171.6 L90.1,176.7 L92.1,182.2 L94.0,188.0"/>' +
  '<path class="root-branch" data-start="0.2530" data-span="0.1518" stroke-width="1.0" d="M32.0,110.0 L30.1,112.7 L28.3,115.5 L26.4,118.4 L24.6,121.4 L22.7,124.7 L21.0,128.1 L19.2,131.7 L17.5,135.5 L15.8,139.6 L14.2,143.9 L12.7,148.4 L11.2,153.3 L9.8,158.5 L8.4,164.0 L7.2,169.8 L6.0,176.0"/>' +
  '<path class="root-branch" data-start="0.5658" data-span="0.1702" stroke-width="1.0" d="M36.0,246.0 L33.8,249.1 L31.6,252.3 L29.5,255.7 L27.4,259.2 L25.5,263.0 L23.6,267.0 L21.7,271.1 L20.0,275.5 L18.4,280.1 L16.8,285.0 L15.4,290.1 L14.1,295.5 L12.9,301.2 L11.8,307.1 L10.8,313.4 L10.0,320.0"/>' +
  '<path class="root-branch" data-start="0.2070" data-span="0.1472" stroke-width="1.0" d="M70.0,90.0 L72.2,92.7 L74.5,95.4 L76.7,98.2 L79.0,101.1 L81.2,104.2 L83.4,107.4 L85.6,110.9 L87.8,114.5 L89.9,118.4 L92.0,122.5 L94.1,126.9 L96.2,131.6 L98.2,136.7 L100.2,142.1 L102.1,147.8 L104.0,154.0"/>' +
  '<path class="root-branch" data-start="0.5106" data-span="0.1656" stroke-width="1.0" d="M72.0,222.0 L74.2,225.0 L76.5,228.2 L78.7,231.5 L81.0,234.9 L83.2,238.5 L85.4,242.3 L87.6,246.3 L89.8,250.5 L91.9,254.9 L94.0,259.6 L96.1,264.6 L98.2,269.8 L100.2,275.4 L102.2,281.2 L104.1,287.4 L106.0,294.0"/>' +
  '<path class="root-branch" data-start="0.6900" data-span="0.1748" stroke-width="1.0" d="M52.0,300.0 L54.6,303.1 L57.2,306.4 L59.7,309.9 L62.1,313.6 L64.5,317.5 L66.8,321.6 L69.1,325.9 L71.2,330.5 L73.4,335.3 L75.4,340.4 L77.4,345.6 L79.3,351.2 L81.1,357.0 L82.8,363.1 L84.5,369.4 L86.0,376.0"/>' +
  '<path class="root-branch" data-start="0.7360" data-span="0.1656" stroke-width="1.0" d="M49.0,320.0 L46.6,322.7 L44.3,325.6 L42.0,328.8 L39.8,332.1 L37.7,335.7 L35.7,339.4 L33.7,343.5 L31.9,347.8 L30.1,352.3 L28.4,357.1 L26.8,362.2 L25.2,367.5 L23.8,373.2 L22.4,379.1 L21.2,385.4 L20.0,392.0"/>' +
  '<path class="root-branch" data-start="0.7590" data-span="0.1518" stroke-width="1.0" d="M33.0,330.0 L31.3,332.7 L29.8,335.6 L28.3,338.7 L26.8,342.0 L25.4,345.5 L24.1,349.1 L22.9,353.0 L21.8,357.0 L20.7,361.2 L19.6,365.6 L18.7,370.2 L17.8,375.0 L17.0,380.0 L16.3,385.1 L15.6,390.5 L15.0,396.0"/>' +
  '<path class="root-hair" data-start="0.0523" data-span="0.0600" stroke-width="0.55" d="M50.3,22.7 L48.7,24.2 L47.1,25.8 L45.7,27.5 L44.5,29.4 L43.5,31.3 L42.6,33.3 L42.0,35.2 L41.6,37.1 L41.5,38.9 L41.7,40.6"/>' +
  '<path class="root-hair" data-start="0.1131" data-span="0.0600" stroke-width="0.55" d="M50.6,49.2 L52.9,50.5 L55.1,52.0 L57.0,53.6 L58.7,55.4 L60.1,57.1 L61.3,58.9 L62.2,60.7 L62.7,62.5 L62.9,64.1 L62.6,65.7"/>' +
  '<path class="root-hair" data-start="0.1866" data-span="0.0600" stroke-width="0.55" d="M52.0,81.1 L50.2,82.6 L48.6,84.2 L47.2,86.0 L45.9,87.9 L44.8,89.9 L44.0,91.9 L43.3,93.8 L42.9,95.8 L42.8,97.6 L42.9,99.3"/>' +
  '<path class="root-hair" data-start="0.2619" data-span="0.0600" stroke-width="0.55" d="M52.9,113.9 L54.2,115.3 L55.3,116.8 L56.4,118.5 L57.4,120.3 L58.2,122.1 L58.8,124.0 L59.3,125.9 L59.6,127.7 L59.7,129.4 L59.6,131.0"/>' +
  '<path class="root-hair" data-start="0.3273" data-span="0.0600" stroke-width="0.55" d="M51.8,142.3 L49.9,144.0 L48.2,145.9 L46.6,148.0 L45.2,150.2 L44.0,152.4 L43.0,154.7 L42.3,157.0 L41.9,159.3 L41.7,161.4 L41.9,163.4"/>' +
  '<path class="root-hair" data-start="0.4087" data-span="0.0600" stroke-width="0.55" d="M48.7,177.7 L49.9,178.9 L51.0,180.1 L51.9,181.6 L52.8,183.0 L53.5,184.6 L54.1,186.1 L54.5,187.7 L54.8,189.2 L54.9,190.6 L54.8,192.0"/>' +
  '<path class="root-hair" data-start="0.4739" data-span="0.0600" stroke-width="0.55" d="M48.4,206.1 L47.2,207.8 L46.1,209.7 L45.1,211.8 L44.3,214.0 L43.6,216.3 L43.0,218.7 L42.6,221.0 L42.3,223.2 L42.2,225.4 L42.3,227.4"/>' +
  '<path class="root-hair" data-start="0.5485" data-span="0.0600" stroke-width="0.55" d="M49.7,238.5 L51.7,239.3 L53.6,240.3 L55.2,241.3 L56.7,242.4 L57.9,243.6 L58.9,244.7 L59.7,245.9 L60.1,247.0 L60.3,248.1 L60.1,249.1"/>' +
  '<path class="root-hair" data-start="0.6201" data-span="0.0600" stroke-width="0.55" d="M51.3,269.6 L48.9,271.5 L46.7,273.7 L44.7,276.0 L43.0,278.4 L41.5,280.9 L40.3,283.5 L39.4,286.1 L38.8,288.5 L38.6,290.9 L38.9,293.1"/>' +
  '<path class="root-hair" data-start="0.6784" data-span="0.0600" stroke-width="0.55" d="M51.7,295.0 L53.6,296.5 L55.4,298.1 L57.0,300.0 L58.5,301.9 L59.7,303.9 L60.6,305.9 L61.4,308.0 L61.8,309.9 L61.9,311.8 L61.8,313.6"/>' +
  '<path class="root-hair" data-start="0.7450" data-span="0.0600" stroke-width="0.55" d="M49.8,323.9 L48.6,324.8 L47.4,325.7 L46.4,326.7 L45.4,327.7 L44.6,328.8 L44.0,330.0 L43.6,331.1 L43.3,332.2 L43.2,333.2 L43.3,334.1"/>' +
  '<path class="root-hair" data-start="0.7861" data-span="0.0600" stroke-width="0.55" d="M49.4,341.8 L51.2,342.7 L52.8,343.6 L54.3,344.7 L55.6,345.8 L56.7,347.0 L57.6,348.2 L58.3,349.4 L58.7,350.5 L58.8,351.6 L58.6,352.6"/>' +
  '<path class="root-hair" data-start="0.8279" data-span="0.0600" stroke-width="0.55" d="M49.8,359.9 L48.5,361.0 L47.3,362.2 L46.2,363.5 L45.2,364.9 L44.4,366.4 L43.8,367.8 L43.3,369.3 L43.0,370.7 L42.9,372.1 L43.0,373.3"/>' +
  '<path class="root-hair" data-start="0.8581" data-span="0.0600" stroke-width="0.55" d="M50.4,373.1 L51.5,374.4 L52.5,375.9 L53.4,377.5 L54.2,379.3 L54.8,381.0 L55.4,382.8 L55.8,384.6 L56.0,386.4 L56.1,388.0 L56.0,389.6"/>' +
  '<path class="root-hair" data-start="0.8914" data-span="0.0586" stroke-width="0.55" d="M51.0,387.5 L49.4,389.3 L47.8,391.3 L46.5,393.4 L45.3,395.7 L44.2,398.0 L43.4,400.4 L42.8,402.8 L42.4,405.1 L42.3,407.3 L42.5,409.3"/>' +
  '<path class="root-hair" data-start="0.0619" data-span="0.0600" stroke-width="0.55" d="M68.3,26.9 L66.6,28.5 L64.9,30.2 L63.5,32.0 L62.2,34.0 L61.1,36.0 L60.2,38.1 L59.6,40.2 L59.2,42.2 L59.0,44.1 L59.2,45.9"/>' +
  '<path class="root-hair" data-start="0.1289" data-span="0.0600" stroke-width="0.55" d="M68.6,56.0 L70.4,57.6 L72.0,59.3 L73.4,61.2 L74.7,63.2 L75.8,65.3 L76.6,67.4 L77.3,69.5 L77.7,71.5 L77.8,73.5 L77.6,75.3"/>' +
  '<path class="root-hair" data-start="0.2055" data-span="0.0600" stroke-width="0.55" d="M70.1,89.3 L68.5,90.5 L66.9,91.7 L65.5,93.1 L64.3,94.5 L63.3,96.0 L62.4,97.5 L61.8,99.0 L61.4,100.5 L61.3,101.9 L61.5,103.2"/>' +
  '<path class="root-hair" data-start="0.2799" data-span="0.0600" stroke-width="0.55" d="M71.2,121.7 L73.7,123.6 L75.9,125.8 L77.9,128.2 L79.7,130.7 L81.2,133.2 L82.4,135.8 L83.3,138.4 L83.9,141.0 L84.0,143.4 L83.8,145.6"/>' +
  '<path class="root-hair" data-start="0.3419" data-span="0.0600" stroke-width="0.55" d="M70.6,148.6 L68.4,150.2 L66.3,152.0 L64.5,154.0 L62.9,156.1 L61.5,158.2 L60.4,160.4 L59.6,162.5 L59.1,164.7 L58.9,166.7 L59.1,168.5"/>' +
  '<path class="root-hair" data-start="0.4202" data-span="0.0600" stroke-width="0.55" d="M67.9,182.7 L69.4,183.8 L70.8,185.0 L72.0,186.3 L73.1,187.6 L74.0,189.1 L74.7,190.5 L75.3,191.9 L75.6,193.3 L75.7,194.7 L75.6,195.9"/>' +
  '<path class="root-hair" data-start="0.4853" data-span="0.0600" stroke-width="0.55" d="M67.6,211.0 L66.2,211.9 L64.8,212.9 L63.6,214.0 L62.6,215.1 L61.7,216.3 L61.0,217.5 L60.4,218.7 L60.1,219.8 L60.0,220.9 L60.1,222.0"/>' +
  '<path class="root-hair" data-start="0.5593" data-span="0.0600" stroke-width="0.55" d="M68.6,243.2 L70.8,244.4 L72.7,245.8 L74.4,247.4 L76.0,249.0 L77.3,250.7 L78.3,252.4 L79.1,254.1 L79.6,255.7 L79.8,257.3 L79.6,258.8"/>' +
  '<path class="root-hair" data-start="0.6296" data-span="0.0600" stroke-width="0.55" d="M69.8,273.7 L67.6,275.0 L65.6,276.4 L63.7,277.9 L62.1,279.5 L60.7,281.2 L59.6,282.8 L58.8,284.5 L58.3,286.1 L58.1,287.7 L58.3,289.2"/>' +
  '<path class="root-hair" data-start="0.6859" data-span="0.0600" stroke-width="0.55" d="M69.8,298.2 L72.2,300.0 L74.4,302.0 L76.3,304.1 L78.1,306.4 L79.5,308.7 L80.7,311.1 L81.6,313.5 L82.1,315.8 L82.3,318.0 L82.1,320.1"/>' +
  '<path class="root-hair" data-start="0.7496" data-span="0.0600" stroke-width="0.55" d="M67.6,325.9 L66.6,327.0 L65.6,328.1 L64.8,329.4 L64.0,330.8 L63.4,332.2 L62.8,333.6 L62.5,335.0 L62.2,336.3 L62.1,337.7 L62.2,338.9"/>' +
  '<path class="root-hair" data-start="0.7907" data-span="0.0600" stroke-width="0.55" d="M66.7,343.8 L69.0,345.1 L71.1,346.6 L73.0,348.2 L74.7,350.0 L76.1,351.8 L77.3,353.6 L78.1,355.4 L78.6,357.1 L78.8,358.8 L78.6,360.4"/>' +
  '<path class="root-hair" data-start="0.8322" data-span="0.0600" stroke-width="0.55" d="M66.9,361.8 L64.5,363.1 L62.3,364.5 L60.3,366.0 L58.5,367.6 L57.0,369.3 L55.8,371.0 L55.0,372.7 L54.4,374.3 L54.2,375.9 L54.5,377.4"/>' +
  '<path class="root-hair" data-start="0.8619" data-span="0.0600" stroke-width="0.55" d="M67.7,374.7 L68.9,376.3 L69.9,378.0 L70.9,379.8 L71.7,381.8 L72.4,383.8 L73.0,385.8 L73.4,387.9 L73.7,389.9 L73.8,391.8 L73.7,393.5"/>' +
  '<path class="root-hair" data-start="0.8939" data-span="0.0561" stroke-width="0.55" d="M68.8,388.6 L66.6,389.8 L64.7,391.0 L62.9,392.4 L61.4,393.8 L60.1,395.3 L59.0,396.8 L58.2,398.3 L57.7,399.7 L57.6,401.1 L57.8,402.4"/>' +
  '<path class="root-hair" data-start="0.0571" data-span="0.0600" stroke-width="0.55" d="M32.7,24.8 L31.5,26.0 L30.4,27.3 L29.5,28.8 L28.6,30.3 L27.9,31.9 L27.3,33.5 L26.9,35.1 L26.6,36.6 L26.5,38.1 L26.6,39.5"/>' +
  '<path class="root-hair" data-start="0.1210" data-span="0.0600" stroke-width="0.55" d="M33.0,52.6 L35.4,54.3 L37.6,56.1 L39.6,58.1 L41.3,60.3 L42.8,62.5 L44.0,64.8 L44.9,67.0 L45.4,69.2 L45.6,71.3 L45.4,73.2"/>' +
  '<path class="root-hair" data-start="0.1958" data-span="0.0600" stroke-width="0.55" d="M34.3,85.1 L33.1,86.2 L32.0,87.4 L31.0,88.8 L30.1,90.2 L29.4,91.6 L28.8,93.1 L28.4,94.5 L28.1,96.0 L28.0,97.3 L28.1,98.6"/>' +
  '<path class="root-hair" data-start="0.2705" data-span="0.0600" stroke-width="0.55" d="M35.0,117.6 L36.2,118.5 L37.3,119.4 L38.3,120.5 L39.1,121.6 L39.9,122.8 L40.5,124.0 L40.9,125.2 L41.2,126.3 L41.2,127.4 L41.1,128.4"/>' +
  '<path class="root-hair" data-start="0.3337" data-span="0.0600" stroke-width="0.55" d="M33.9,145.1 L31.7,146.1 L29.7,147.2 L28.0,148.5 L26.4,149.8 L25.0,151.1 L24.0,152.5 L23.2,153.8 L22.7,155.1 L22.5,156.4 L22.7,157.6"/>' +
  '<path class="root-hair" data-start="0.4133" data-span="0.0600" stroke-width="0.55" d="M30.9,179.7 L32.7,181.0 L34.4,182.5 L35.9,184.1 L37.3,185.8 L38.4,187.5 L39.3,189.3 L40.0,191.1 L40.4,192.8 L40.5,194.4 L40.3,196.0"/>' +
  '<path class="root-hair" data-start="0.4785" data-span="0.0600" stroke-width="0.55" d="M30.6,208.1 L29.3,209.7 L28.1,211.5 L27.0,213.5 L26.1,215.6 L25.3,217.8 L24.6,220.0 L24.1,222.2 L23.8,224.4 L23.7,226.4 L23.9,228.3"/>' +
  '<path class="root-hair" data-start="0.5531" data-span="0.0600" stroke-width="0.55" d="M31.8,240.5 L33.0,242.0 L34.1,243.7 L35.1,245.6 L36.0,247.6 L36.8,249.6 L37.4,251.7 L37.8,253.8 L38.1,255.8 L38.2,257.7 L38.1,259.5"/>' +
  '<path class="root-hair" data-start="0.6247" data-span="0.0600" stroke-width="0.55" d="M33.1,271.6 L31.9,272.9 L30.8,274.4 L29.8,275.9 L28.9,277.6 L28.2,279.3 L27.6,281.0 L27.1,282.7 L26.9,284.4 L26.8,286.0 L26.9,287.5"/>' +
  '<path class="root-hair" data-start="0.6830" data-span="0.0600" stroke-width="0.55" d="M33.4,297.0 L34.7,298.1 L36.0,299.3 L37.1,300.7 L38.0,302.1 L38.9,303.6 L39.5,305.1 L40.0,306.6 L40.3,308.0 L40.4,309.4 L40.3,310.7"/>' +
  '<path class="root-hair" data-start="0.7492" data-span="0.0600" stroke-width="0.55" d="M31.6,325.7 L29.2,327.5 L27.0,329.4 L25.1,331.5 L23.3,333.7 L21.8,336.0 L20.6,338.3 L19.8,340.6 L19.2,342.8 L19.0,345.0 L19.2,347.0"/>' +
  '<path class="root-hair" data-start="0.7889" data-span="0.0600" stroke-width="0.55" d="M30.7,343.0 L32.1,344.8 L33.5,346.8 L34.7,349.0 L35.8,351.4 L36.7,353.8 L37.4,356.2 L37.9,358.7 L38.3,361.0 L38.4,363.3 L38.3,365.4"/>' +
  '<path class="root-hair" data-start="0.8302" data-span="0.0600" stroke-width="0.55" d="M30.9,360.9 L29.6,362.2 L28.3,363.6 L27.2,365.1 L26.3,366.7 L25.4,368.4 L24.8,370.1 L24.3,371.8 L24.0,373.4 L23.9,375.0 L24.0,376.5"/>' +
  '<path class="root-hair" data-start="0.8604" data-span="0.0600" stroke-width="0.55" d="M31.7,374.1 L34.0,375.6 L36.0,377.3 L37.9,379.2 L39.5,381.2 L40.9,383.2 L42.0,385.3 L42.8,387.4 L43.3,389.4 L43.5,391.3 L43.3,393.1"/>' +
  '<path class="root-hair" data-start="0.8933" data-span="0.0567" stroke-width="0.55" d="M32.8,388.4 L31.6,390.3 L30.5,392.5 L29.5,394.8 L28.7,397.3 L27.9,399.9 L27.3,402.5 L26.9,405.1 L26.6,407.6 L26.5,410.0 L26.7,412.2"/>' +
  '<path class="root-hair" data-start="0.1936" data-span="0.0600" stroke-width="0.55" d="M40.7,84.2 L42.2,85.7 L43.5,87.5 L44.6,89.4 L45.6,91.4 L46.3,93.5 L46.8,95.7 L46.9,97.9 L46.7,100.2"/>' +
  '<path class="root-hair" data-start="0.2317" data-span="0.0600" stroke-width="0.55" d="M31.2,100.8 L29.8,102.3 L28.5,104.1 L27.3,106.0 L26.4,108.0 L25.7,110.1 L25.2,112.3 L25.1,114.5 L25.2,116.8"/>' +
  '<path class="root-hair" data-start="0.2794" data-span="0.0600" stroke-width="0.55" d="M22.2,121.5 L23.6,123.1 L24.9,124.8 L26.1,126.7 L27.0,128.7 L27.8,130.8 L28.2,133.0 L28.3,135.2 L28.2,137.5"/>' +
  '<path class="root-hair" data-start="0.3173" data-span="0.0600" stroke-width="0.55" d="M65.6,137.9 L67.0,139.5 L68.4,141.3 L69.5,143.2 L70.5,145.2 L71.2,147.3 L71.6,149.5 L71.8,151.7 L71.6,153.9"/>' +
  '<path class="root-hair" data-start="0.3462" data-span="0.0600" stroke-width="0.55" d="M76.2,150.5 L74.8,152.1 L73.5,153.8 L72.3,155.7 L71.4,157.8 L70.7,159.9 L70.2,162.0 L70.1,164.3 L70.2,166.5"/>' +
  '<path class="root-hair" data-start="0.3837" data-span="0.0600" stroke-width="0.55" d="M85.8,166.8 L87.2,168.4 L88.5,170.2 L89.7,172.1 L90.7,174.1 L91.4,176.2 L91.8,178.3 L92.0,180.6 L91.8,182.8"/>' +
  '<path class="root-hair" data-start="0.2793" data-span="0.0600" stroke-width="0.55" d="M24.6,121.4 L26.0,123.0 L27.3,124.8 L28.5,126.7 L29.4,128.7 L30.2,130.8 L30.6,133.0 L30.8,135.2 L30.6,137.4"/>' +
  '<path class="root-hair" data-start="0.3116" data-span="0.0600" stroke-width="0.55" d="M17.5,135.5 L16.1,137.1 L14.7,138.8 L13.6,140.7 L12.6,142.8 L11.9,144.9 L11.5,147.0 L11.3,149.3 L11.5,151.5"/>' +
  '<path class="root-hair" data-start="0.3526" data-span="0.0600" stroke-width="0.55" d="M11.2,153.3 L12.6,154.9 L14.0,156.7 L15.1,158.6 L16.1,160.6 L16.8,162.7 L17.2,164.8 L17.4,167.1 L17.2,169.3"/>' +
  '<path class="root-hair" data-start="0.5963" data-span="0.0600" stroke-width="0.55" d="M27.4,259.2 L28.9,260.8 L30.2,262.6 L31.4,264.5 L32.3,266.5 L33.0,268.6 L33.5,270.8 L33.6,273.0 L33.4,275.2"/>' +
  '<path class="root-hair" data-start="0.6337" data-span="0.0600" stroke-width="0.55" d="M20.0,275.5 L18.6,277.1 L17.2,278.8 L16.1,280.7 L15.1,282.8 L14.4,284.9 L14.0,287.0 L13.8,289.3 L14.0,291.5"/>' +
  '<path class="root-hair" data-start="0.6797" data-span="0.0600" stroke-width="0.55" d="M14.1,295.5 L15.5,297.1 L16.8,298.8 L18.0,300.7 L18.9,302.8 L19.7,304.9 L20.1,307.0 L20.3,309.3 L20.1,311.5"/>' +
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
