/* Dynamic published content: reads approved events / team profiles
   straight from Supabase (anon key, RLS allows published rows only).
   If the fetch fails or nothing is published yet, the static fallback
   content already on the page stays untouched. */
(function () {
  "use strict";
  var cfg = window.SITE_CONFIG || {};
  var url = cfg.supabaseUrl;
  var key = cfg.supabaseAnonKey;
  if (!url || !key) return;

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function get(path) {
    return fetch(url + "/rest/v1/" + path, {
      headers: { apikey: key, Authorization: "Bearer " + key },
    }).then(function (r) {
      if (!r.ok) throw new Error("status " + r.status);
      return r.json();
    });
  }
  function fmtDate(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
  }

  /* ---- events ---- */
  var evBox = document.getElementById("events-dynamic");
  if (evBox) {
    get("events?select=id,title,slug,description,venue,starts_at,ends_at,image_url,image_thumb_url,published_at,created_at&status=eq.published&order=starts_at.desc.nullslast&limit=100")
      .then(function (rows) {
        if (!rows || !rows.length) return;
        var html = rows.map(function (e) {
          var meta = [fmtDate(e.starts_at), e.venue].filter(Boolean).join(" · ");
          var img = e.image_url
            ? '<img src="' + esc(e.image_url) + '"' +
              (e.image_thumb_url
                ? ' srcset="' + esc(e.image_thumb_url) + ' 480w, ' + esc(e.image_url) + ' 1600w" sizes="(max-width: 880px) 100vw, 420px"'
                : "") +
              ' alt="' + esc(e.title) + '" loading="lazy" decoding="async">'
            : "";
          return (
            '<article class="event-row">' + img + "<div>" +
            (meta ? '<p class="card__meta">' + esc(meta) + "</p>" : "") +
            "<h3>" + esc(e.title) + "</h3>" +
            (e.description ? "<p>" + esc(e.description) + "</p>" : "") +
            "</div></article>"
          );
        }).join("");
        evBox.innerHTML = '<p class="source-note">Latest published events from the team.</p>' + html;
        evBox.hidden = false;
        upscaleImages(evBox);
        var st = document.getElementById("events-static");
        if (st) st.style.display = "none";
      })
      .catch(function () {});
  }

  /* ---- team ---- */
  function initials(name) {
    return String(name || "?").split(/\s+/).filter(Boolean).slice(0, 2)
      .map(function (w) { return w[0].toUpperCase(); }).join("");
  }
  function teamCard(m) {
    var meta = [m.year, m.branch].filter(Boolean).join(" · ");
    var photo = m.photo_url
      ? '<div class="flip-card-photo-wrap"><img src="' + esc(m.photo_url) + '"' +
        (m.photo_thumb_url
          ? ' srcset="' + esc(m.photo_thumb_url) + ' 240w, ' + esc(m.photo_url) + ' 800w" sizes="112px"'
          : "") +
        ' alt="' + esc(m.name) + '" loading="lazy" decoding="async"></div>'
      : '<div class="flip-card-photo-wrap flip-card-photo-wrap--empty" aria-hidden="true">' + esc(initials(m.name)) + "</div>";
    return (
      '<article class="flip-card" tabindex="0" aria-label="' + esc(m.name) + ", " + esc(m.role_title) + '. Press Enter to flip.">' +
      '<div class="flip-card-inner"><div class="flip-card-front">' + photo +
      "<h3>" + esc(m.name) + "</h3>" +
      '<p class="flip-card-role">' + esc(m.role_title) + "</p>" +
      (meta ? '<p class="flip-card-meta">' + esc(meta) + "</p>" : "") +
      '<p class="flip-card-hint">Flip for details</p></div>' +
      '<div class="flip-card-back"><div class="flip-card-back-content">' +
      '<p class="flip-card-role">' + esc(m.role_title) + "</p>" +
      '<p class="flip-card-desc">' + esc(m.name) + (meta ? " · " + esc(meta) : "") + "</p>" +
      '<a class="link" href="contact.html">Get in touch</a>' +
      "</div></div></div></article>"
    );
  }
  /* Broken-image fallback: hide dead event images; team cards fall back
     to initials. Capture phase catches load errors before they bubble. */
  document.addEventListener("error", function (e) {
    var t = e.target;
    if (!t || t.tagName !== "IMG") return;
    var wrap = t.closest ? t.closest(".flip-card-photo-wrap") : null;
    if (wrap) {
      var card = t.closest(".flip-card");
      var nameEl = card ? card.querySelector("h3") : null;
      wrap.textContent = nameEl ? initials(nameEl.textContent || "") : "";
      wrap.classList.add("flip-card-photo-wrap--empty");
      return;
    }
    t.style.display = "none";
  }, true);

  function bindFlips(box) {
    box.querySelectorAll(".flip-card").forEach(function (card) {
      function flip() { card.classList.toggle("is-flipped"); }
      card.addEventListener("click", flip);
      card.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); flip(); }
      });
    });
  }

  var teamBox = document.getElementById("team-dynamic");
  if (teamBox) {
    get("team_members?select=id,name,role_title,year,branch,photo_url,photo_thumb_url,sort_order,published_at&status=eq.published&order=sort_order.asc,created_at.asc&limit=200")
      .then(function (rows) {
        if (!rows || !rows.length) return;
        teamBox.innerHTML = rows.map(teamCard).join("");
        teamBox.hidden = false;
        upscaleImages(teamBox);
        var st = document.getElementById("team-static");
        if (st) st.style.display = "none";
        bindFlips(teamBox);
      })
      .catch(function () {});
  }

  /* ---- client-side upscale + sharpen ----
     Stored images arrive pre-compressed (max 1600px events / 800px team).
     When a display slot is wider than the source warrants, redraw the
     image up to 2x display width with high-quality smoothing and a light
     unsharp pass so edges stay crisp. Bounded: max 12 images, idle-time
     scheduling, silent fallback to the original on any failure. */
  function sharpen(ctx2, w, h, amount) {
    try {
      var src = ctx2.getImageData(0, 0, w, h);
      var dst = ctx2.createImageData(w, h);
      var s = src.data, d = dst.data;
      d.set(s);
      for (var y = 1; y < h - 1; y++) {
        for (var x = 1; x < w - 1; x++) {
          var i = (y * w + x) * 4;
          for (var ch = 0; ch < 3; ch++) {
            var blur = (s[i - w * 4 + ch] + s[i + w * 4 + ch] + s[i - 4 + ch] + s[i + 4 + ch]) / 4;
            var v = s[i + ch] + (s[i + ch] - blur) * amount;
            d[i + ch] = v < 0 ? 0 : v > 255 ? 255 : v;
          }
        }
      }
      ctx2.putImageData(dst, 0, 0);
    } catch (e) { /* canvas tainted or unsupported: keep original */ }
  }

  function upscaleOne(img) {
    try {
      var displayW = img.clientWidth || 0;
      if (!displayW) return;
      var url = img.currentSrc || img.src;
      if (!url || url.indexOf("data:") === 0) return;
      var targetW = Math.min(1600, Math.ceil(displayW * 2));
      var probe = new Image();
      probe.crossOrigin = "anonymous";
      probe.onload = function () {
        try {
          if (probe.naturalWidth >= targetW) return; // already crisp enough
          var targetH = Math.max(1, Math.round((probe.naturalHeight * targetW) / probe.naturalWidth));
          // Pixel/aspect budget: never allocate a giant canvas for a
          // hostile tall/wide source image.
          var aspect = probe.naturalHeight / Math.max(1, probe.naturalWidth);
          if (targetH > 1600 || targetW * targetH > 2500000) return;
          if (aspect < 0.1 || aspect > 10) return;
          if (probe.naturalWidth * probe.naturalHeight > 20000000) return;
          var c = document.createElement("canvas");
          c.width = targetW;
          c.height = targetH;
          var cctx = c.getContext("2d");
          if (!cctx) return;
          cctx.imageSmoothingEnabled = true;
          cctx.imageSmoothingQuality = "high";
          cctx.drawImage(probe, 0, 0, targetW, targetH);
          sharpen(cctx, targetW, targetH, 0.35);
          img.removeAttribute("srcset");
          img.src = c.toDataURL("image/webp", 0.85);
        } catch (e) { /* keep original */ }
      };
      probe.src = url;
    } catch (e) { /* ignore */ }
  }

  function upscaleImages(box) {
    var imgs = Array.prototype.slice.call(box.querySelectorAll("img")).slice(0, 12);
    imgs.forEach(function (img, idx) {
      var run = function () { upscaleOne(img); };
      if (window.requestIdleCallback) window.requestIdleCallback(run, { timeout: 2500 });
      else setTimeout(run, 150 * (idx + 1));
    });
  }
})();
