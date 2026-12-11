
(function () {
  "use strict";

  /* nav turns solid once the page scrolls */
  var nav = document.querySelector(".nav");
  function navState() { nav.classList.toggle("scrolled", scrollY > 8); }
  addEventListener("scroll", navState, { passive: true });
  navState();

  /* the branch conveyor: one branch, left to right, forever */
  if (window.mountBranchConveyor) {
    window.__branch = window.mountBranchConveyor && mountBranchConveyor(document.getElementById("branch-sec"),
      document.getElementById("branch-pin"), { seed: 42, hint: document.getElementById("branch-hint") });
  }

  /* warm every event photograph at boot so hanging slots never sit blank */
  document.querySelectorAll("#branch-pin .event img").forEach(function (im) {
    var w = new Image();
    w.src = im.currentSrc || im.src;
  });

  /* photographs resolve before they are revealed (blank-slot guard) */
  document.querySelectorAll("#branch-pin .event img").forEach(function (im) {
    var on = function () {
      var f = im.closest ? im.closest("figure") : im.parentElement;
      if (f) f.classList.add("ready");
    };
    if (im.complete && im.naturalWidth) on();
    else {
      im.addEventListener("load", on, { once: true });
      im.addEventListener("error", on, { once: true });
    }
  });

  /* the banyan timeline (theme-flag.js is deferred, so wait if needed) */
  var initBanyan = function () {
    if (window.mountBanyan) {
      mountBanyan(document.getElementById("banyan-tree"), { seed: 7 });
    }
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initBanyan);
  } else {
    initBanyan();
  }

  /* one reveal observer for the copy */
  var io = new IntersectionObserver(function (es) {
    for (var i = 0; i < es.length; i++) {
      if (es[i].isIntersecting) { es[i].target.classList.add("in"); io.unobserve(es[i].target); }
    }
  }, { threshold: 0.15, rootMargin: "0px 0px -6% 0px" });
  document.querySelectorAll("[data-reveal]").forEach(function (n) { io.observe(n); });

  /* the hero copy loads on the first frame */
  requestAnimationFrame(function () { document.body.classList.add("is-ready"); });
})();
