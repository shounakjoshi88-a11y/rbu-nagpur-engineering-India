// Enhance the static archive first. Approved rows replace the fallback only
// after a successful, non-empty response from the publishing service.
(() => {
  const root = document.querySelector(".directory");
  const kind = root.dataset.kind;
  const team = kind === "team";
  const fallback = document.getElementById(kind + "-static");
  const live = document.getElementById(kind + "-dynamic");
  const tools = root.querySelector(".tools");
  const search = tools.querySelector("input");
  const select = tools.querySelector("select");
  const status = tools.querySelector("[role=status]");
  const empty = root.querySelector(".empty");
  const dialog = document.querySelector("dialog");
  const detail = dialog.querySelector(".detail");
  const timeframes = root.querySelectorAll("[data-timeframe]");
  let activeTimeframe =
    root.querySelector("[data-timeframe][aria-pressed=true]")?.dataset.timeframe || "";
  let cards = [];

  function element(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value) node.textContent = value;
    return node;
  }

  function icon(name) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("class", "icon");
    const use = document.createElementNS(svg.namespaceURI, "use");
    use.setAttribute("href", "/assets/icons.svg#" + name);
    svg.append(use);
    return svg;
  }

  function imageFallback(name) {
    if (team) {
      const initials = name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((word) => word[0])
        .join("");
      return element("div", "portrait", initials.toUpperCase());
    }
    const placeholder = element("div", "event-placeholder");
    placeholder.append(icon("calendar-days"));
    return placeholder;
  }

  function publishedCard(row) {
    const article = element("article");
    const title = team ? row.name : row.title;
    const url = team ? row.photo_url : row.image_url;
    const thumb = team ? row.photo_thumb_url : row.image_thumb_url;
    const media = imageFallback(title);
    if (url) {
      const img = element("img");
      img.alt = title;
      img.loading = "lazy";
      img.src = url;
      if (thumb) {
        img.srcset = thumb + (team ? " 240w, " : " 480w, ") + url + (team ? " 800w" : " 1600w");
        img.sizes = team ? "(max-width:600px) 26vw, 300px" : "(max-width:600px) 100vw, 420px";
      }
      if (team) media.replaceChildren(img);
      article.append(team ? media : img);
    } else article.append(media);

    const info = element("div", "info");
    const heading = element("h2", "", title);
    if (team) {
      info.append(
        heading,
        element("p", "role", row.role_title),
        element("p", "where", [row.year, row.branch].filter(Boolean).join(" · ")),
      );
    } else {
      const date = row.starts_at && new Date(row.starts_at);
      article.dataset.timeframe =
        date && Number.isFinite(date.getTime()) && date > new Date() ? "upcoming" : "past";
      const formatted =
        date && Number.isFinite(date.getTime())
          ? date.toLocaleDateString("en-IN", {
              day: "numeric",
              month: "long",
              year: "numeric",
              timeZone: "Asia/Kolkata",
            })
          : "";
      info.append(
        element("p", "meta", formatted || "Chapter event"),
        heading,
        element("p", "where", row.venue),
        element("div", "story published", row.description),
      );
      const spotTitle = (row.title || "").toLowerCase();
      const spotName = spotTitle.includes("friendship")
        ? "handprints"
        : spotTitle.includes("balsadan") || spotTitle.includes("plant")
          ? "sapling"
          : spotTitle.includes("abhyudaya")
            ? "open-stage"
            : spotTitle.includes("chatbot") ||
                spotTitle.includes("neurosync") ||
                spotTitle.includes("infocepts") ||
                spotTitle.includes("workshop")
              ? "hands-on-engineering"
              : "";
      if (spotName) {
        const spot = element(
          "img",
          "lively-art event-spot" + (spotName === "handprints" ? " event-spot--beside" : ""),
        );
        spot.src = "/art/" + spotName + ".svg";
        spot.alt = "";
        spot.setAttribute("aria-hidden", "true");
        spot.loading = "lazy";
        spot.width = 200;
        spot.height = 200;
        if (spotName === "handprints") heading.after(spot);
        else info.append(spot);
      }
    }
    article.append(info);
    return article;
  }

  function inspect(card) {
    const copy = card.querySelector(".info").cloneNode(true);
    const title = copy.querySelector("h2");
    title.replaceChildren(title.querySelector("button").textContent);
    title.id = "detail-name";
    const media = card.firstElementChild.cloneNode(true);
    const img = media.matches("img") ? media : media.querySelector("img");
    if (img) {
      img.loading = "eager";
      img.removeAttribute("srcset");
      // If the card photo was already enhanced for its small slot, start the
      // dialog copy from the original source so it gets its own larger pass.
      if (window.EI_UPSCALE && typeof window.EI_UPSCALE.restore === "function") {
        window.EI_UPSCALE.restore(img);
      }
    }
    detail.replaceChildren(media, copy);
    dialog.showModal();
    dialog.scrollTop = 0;
  }

  dialog.querySelector(".close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) {
      const r = dialog.getBoundingClientRect();
      if (
        event.clientX < r.left ||
        event.clientX > r.right ||
        event.clientY < r.top ||
        event.clientY > r.bottom
      )
        dialog.close();
    }
  });
  dialog.addEventListener("close", () => {
    if (location.hash && fallback.querySelector("article:target"))
      history.replaceState(null, "", location.pathname + location.search);
  });

  function filter() {
    const terms = search.value.toLowerCase().trim().split(/\s+/);
    let count = 0;
    for (const card of cards) {
      const text = card.querySelector(".info").textContent.toLowerCase();
      card.hidden =
        !terms.every((term) => text.includes(term)) ||
        (!!select.value && card.dataset.category !== select.value) ||
        (!team && !!activeTimeframe && (card.dataset.timeframe || "past") !== activeTimeframe);
      if (!card.hidden) {
        card.classList.toggle("reverse", count % 2 === 1);
        count++;
      }
    }
    // Hide a group section only when it has cards and none match. Empty placeholder groups stay visible.
    for (const section of root.querySelectorAll("[data-group]")) {
      const members = section.querySelectorAll("article");
      section.hidden = members.length > 0 && [...members].every((card) => card.hidden);
    }
    status.textContent = count + (team ? " member" : " event") + (count === 1 ? "" : "s");
    empty.hidden = count !== 0;
    root.classList.toggle("no-results", !count);
    root.dispatchEvent(new Event("layoutchange", { bubbles: true }));
  }

  function activate(box) {
    box.classList.add("interactive");
    // Cards may sit inside group sections (team page), so collect the articles themselves.
    cards = [...box.querySelectorAll("article")];
    const groups = new Set();
    for (const card of cards) {
      if (team) card.dataset.category = card.querySelector(".role").textContent.trim();
      if (card.dataset.category) groups.add(card.dataset.category);
      const heading = card.querySelector("h2");
      const button = element("button", "", heading.textContent);
      button.type = "button";
      button.setAttribute("aria-haspopup", "dialog");
      button.append(icon("arrow-up-right"));
      button.addEventListener("click", () => inspect(card));
      heading.replaceChildren(button);
      const img = card.querySelector("img");
      if (img) {
        const replace = () => card.firstElementChild.replaceWith(imageFallback(button.textContent));
        img.addEventListener("error", replace, { once: true });
        if (img.complete && !img.naturalWidth) replace();
      }
    }
    const selected = select.value;
    select.length = 1;
    for (const group of [...groups].sort()) select.add(new Option(group, group));
    if (groups.has(selected)) select.value = selected;
    select.hidden = !groups.size;
    tools.hidden = false;
    filter();
  }

  search.addEventListener("input", filter);
  select.addEventListener("change", filter);
  empty.querySelector("button").addEventListener("click", () => {
    search.value = "";
    select.value = "";
    filter();
    search.focus();
  });
  for (const button of timeframes) {
    button.addEventListener("click", () => {
      for (const option of timeframes) option.setAttribute("aria-pressed", String(option === button));
      activeTimeframe = button.dataset.timeframe || "";
      filter();
    });
  }
  const views = root.querySelectorAll("[data-view]");
  for (const button of views) {
    button.addEventListener("click", () => {
      for (const option of views) option.setAttribute("aria-pressed", String(option === button));
      const timeline = button.dataset.view === "timeline";
      for (const box of [live, fallback]) box.classList.toggle("timeline", timeline);
      root.classList.toggle("gallery", !timeline);
      root.dispatchEvent(new Event("layoutchange", { bubbles: true }));
    });
  }
  activate(fallback);
  // Homepage highlights point at specific archive entries, even when a newer
  // set of published events has replaced the visible list.
  const target = document.getElementById(location.hash.slice(1));
  if (target && target.parentElement === fallback) inspect(target);

  async function load() {
    const { supabaseUrl, supabaseAnonKey, apiUrl } = window.SITE_CONFIG || {};
    if (!supabaseUrl || !supabaseAnonKey) return;
    const directPath = team
      ? "team_members?select=id,name,role_title,year,branch,photo_url,photo_thumb_url,sort_order,published_at&status=eq.published&order=sort_order.asc,created_at.asc&limit=200"
      : "events?select=id,title,slug,description,venue,starts_at,ends_at,image_url,image_thumb_url,published_at,created_at&status=eq.published&order=starts_at.desc.nullslast&limit=100";
    let rows = null;
    if (apiUrl) {
      try {
        const response = await fetch(apiUrl + (team ? "/public/team" : "/public/events"));
        if (response.ok) {
          const json = await response.json();
          if (Array.isArray(json?.data)) rows = json.data;
        }
      } catch {
        /* fall back to the direct read below */
      }
    }
    if (!rows) {
      const response = await fetch(supabaseUrl + "/rest/v1/" + directPath, {
        headers: { apikey: supabaseAnonKey, Authorization: "Bearer " + supabaseAnonKey },
      });
      if (!response.ok) return;
      rows = await response.json();
    }
    if (!Array.isArray(rows) || !rows.length) return;
    // REST returns newest first. Read from the top of the root down in event order.
    if (!team) rows.sort((a, b) => (a.starts_at || "z").localeCompare(b.starts_at || "z"));
    live.replaceChildren(...rows.map(publishedCard));
    fallback.hidden = true;
    live.hidden = false;
    activate(live);
  }
  load().catch(() => {
    /* Offline visitors still have the static directory. */
  });
})();