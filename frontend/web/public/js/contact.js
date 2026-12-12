(function () {
  "use strict";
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
})();
