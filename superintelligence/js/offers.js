/* Alternative offers under the apply form: waitlist (free) and the $97 AI walkthrough.
   Waitlist: "Join the waitlist" opens a short form (name, email). Live mode POSTs {BASE}/waitlist.
   Preview mode (AI_TRAINING_API_BASE = "") validates, then shows the success message. Nothing is sent.
   Walkthrough: "Book my call" goes to window.STRIPE_WALKTHROUGH_LINK when it is a Stripe https URL.
   Empty -> the "Booking opens soon" note shows in place (also works without JS through :target). */
(function () {
  "use strict";
  var F = window.TTMForms;

  /* ---- Book my call ---- */
  var cta = document.getElementById("walkthrough-cta");
  var soon = document.getElementById("walkthrough-soon");
  if (cta && soon) {
    var link = String(window.STRIPE_WALKTHROUGH_LINK || "").trim();
    if (/^https:\/\/(buy|checkout)\.stripe\.com\//.test(link)) {
      cta.href = link;
      cta.dataset.state = "checkout";
      soon.remove();
    } else {
      cta.dataset.state = "soon";
      cta.addEventListener("click", function (e) {
        e.preventDefault();
        soon.classList.add("is-shown");
        soon.focus();
      });
    }
  }

  /* ---- Join the waitlist ---- */
  var toggle = document.getElementById("waitlist-toggle");
  var form = document.getElementById("waitlist-form");
  var done = document.getElementById("waitlist-done");
  if (!toggle || !form || !F) return;
  var alertBox = document.getElementById("waitlist-alert");
  var submitBtn = form.querySelector("button[type=submit]");
  var nameInput = document.getElementById("wl_name");

  F.enable(form);
  form.hidden = true;
  toggle.hidden = false;

  toggle.addEventListener("click", function () {
    /* The toggle hides itself once the form is open (no collapse), so it carries no aria-expanded state. */
    form.hidden = false;
    toggle.hidden = true;
    nameInput.focus();
  });

  function clearOnFix(e) {
    var field = e.target.closest(".field");
    if (field && field.classList.contains("has-error")) F.setError(field, "");
  }
  form.addEventListener("input", clearOnFix);
  form.addEventListener("change", clearOnFix);

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var bad = F.validate(form);
    if (bad) {
      alertBox.hidden = true;
      F.focusField(bad); /* scrolls the whole field (label included) into view, then focuses its input */
      return;
    }
    alertBox.hidden = true;
    var data = F.collect(form);
    data.source_page = location.href.split("#")[0];
    data.utm = Object.fromEntries(new URLSearchParams(location.search));

    submitBtn.disabled = true;
    var label = submitBtn.innerHTML;
    submitBtn.textContent = "Sending...";

    F.submit("/waitlist", data).then(function () {
      form.hidden = true;
      done.hidden = false;
      done.scrollIntoView({ block: "center" });
      done.focus({ preventScroll: true });
    }).catch(function (err) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = label;
      var fields = err && err.body && err.body.fields;
      if (fields) {
        ["name", "email"].forEach(function (k) {
          if (fields[k]) F.setError(form.querySelector('[data-name="' + k + '"]'), fields[k]);
        });
      }
      alertBox.hidden = false;
      alertBox.textContent = (err && err.body && err.body.error) ? err.body.error : "Something went wrong. Please try again, or email hello@thetribemaker.com.";
    });
  });
})();
