
(function () {
  "use strict";
  var nav = document.querySelector(".nav");
  function navState() { nav.classList.toggle("scrolled", scrollY > 8); }
  addEventListener("scroll", navState, { passive: true });
  navState();
  var io = new IntersectionObserver(function (es) {
    for (var i = 0; i < es.length; i++) {
      if (es[i].isIntersecting) { es[i].target.classList.add("in"); io.unobserve(es[i].target); }
    }
  }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });
  document.querySelectorAll("[data-reveal]").forEach(function (n) { io.observe(n); });
  requestAnimationFrame(function () { document.body.classList.add("is-ready"); });
})();
