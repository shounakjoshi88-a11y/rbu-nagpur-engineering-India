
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
  var form = document.getElementById("contact-form");
  if (form) {
    var note = document.getElementById("contact-note");
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var name = document.getElementById("c-name").value.trim();
      var email = document.getElementById("c-email").value.trim();
      var message = document.getElementById("c-message").value.trim();
      if (!name || !email || !message) {
        note.textContent = "Add your name, email address and a message.";
        note.classList.add("is-error");
        return;
      }
      note.classList.remove("is-error");
      var subject = encodeURIComponent("Message from " + name);
      var body = encodeURIComponent(message + "\n\nFrom: " + name + "\nEmail: " + email);
      note.textContent = "Your email app should open with the message ready to send.";
      window.location.href = "mailto:engineeringindia@rbu.ac.in?subject=" + subject + "&body=" + body;
    });
  }
  requestAnimationFrame(function () { document.body.classList.add("is-ready"); });
})();
