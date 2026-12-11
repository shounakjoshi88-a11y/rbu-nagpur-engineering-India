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
    get("events?select=*&status=eq.published&order=starts_at.desc.nullslast&limit=100")
      .then(function (rows) {
        if (!rows || !rows.length) return;
        var html = rows.map(function (e) {
          var meta = [fmtDate(e.starts_at), e.venue].filter(Boolean).join(" · ");
          var img = e.image_url
            ? '<img src="' + esc(e.image_url) + '" alt="' + esc(e.title) + '" loading="lazy" decoding="async">'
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
      ? '<div class="flip-card-photo-wrap"><img src="' + esc(m.photo_url) + '" alt="' + esc(m.name) + '" loading="lazy" decoding="async"></div>'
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
    get("team_members?select=*&status=eq.published&order=sort_order.asc,created_at.asc&limit=200")
      .then(function (rows) {
        if (!rows || !rows.length) return;
        teamBox.innerHTML = rows.map(teamCard).join("");
        teamBox.hidden = false;
        var st = document.getElementById("team-static");
        if (st) st.style.display = "none";
        bindFlips(teamBox);
      })
      .catch(function () {});
  }
})();
