/* apply.html - screening application.
   Knockout: "Are you currently using AI tools in your business?" No -> polite not-yet message, no submit.
   Preview mode: validates, then goes to thank-you.html. Nothing is sent.
   Live mode: POST {BASE}/apply with the answers. The server scores (0 to 10) and emails Mike. */
(function () {
  "use strict";
  var F = window.TTMForms;
  var form = document.getElementById("application");
  if (!form || !F) return;

  var gated = document.getElementById("gated");
  var notYet = document.getElementById("not-yet");
  var alertBox = document.getElementById("form-alert");
  var submitBtn = form.querySelector("button[type=submit]");

  F.enable(form);
  F.wireOther(form);

  /* Knockout gate */
  function syncGate() {
    var v = (form.querySelector('input[name="using_ai"]:checked') || {}).value;
    gated.hidden = v !== "yes";
    notYet.hidden = v !== "no";
    submitBtn.disabled = v !== "yes";
    if (v === "no") { alertBox.hidden = true; }
  }
  form.querySelectorAll('input[name="using_ai"]').forEach(function (r) { r.addEventListener("change", syncGate); });
  syncGate();

  /* Goals: up to three */
  var goals = form.querySelectorAll('input[name="goals"]');
  goals.forEach(function (g) {
    g.addEventListener("change", function () {
      var count = Array.prototype.filter.call(goals, function (x) { return x.checked; }).length;
      goals.forEach(function (x) { if (!x.checked) x.disabled = count >= 3; x.closest(".choice").style.opacity = (!x.checked && count >= 3) ? ".55" : ""; });
    });
  });

  /* Word counter on the task answer */
  form.querySelectorAll("textarea[data-counter]").forEach(function (t) {
    var out = document.getElementById(t.dataset.counter);
    var update = function () { var n = F.words(t.value); out.textContent = n + (n === 1 ? " word" : " words"); };
    t.addEventListener("input", update); update();
  });

  /* Clear a field's error as soon as it is fixed */
  form.addEventListener("input", function (e) {
    var field = e.target.closest(".field");
    if (field && field.classList.contains("has-error")) F.setError(field, "");
  });
  form.addEventListener("change", function (e) {
    var field = e.target.closest(".field");
    if (field && field.classList.contains("has-error")) F.setError(field, "");
  });

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var using = (form.querySelector('input[name="using_ai"]:checked') || {}).value;
    if (using !== "yes") { syncGate(); return; } /* Knockout: never submit a "No". */

    var bad = F.validate(form);
    if (bad) {
      alertBox.hidden = false;
      alertBox.textContent = "A few answers need attention. They are marked below.";
      F.focusField(bad);
      return;
    }
    alertBox.hidden = true;

    var data = F.collect(form);
    data.goals = (data.goals || []).slice(0, 3);
    data.source_page = location.href.split("#")[0];
    data.utm = Object.fromEntries(new URLSearchParams(location.search));

    submitBtn.disabled = true;
    var label = submitBtn.innerHTML;
    submitBtn.textContent = "Sending...";

    F.submit("/apply", data).then(function () {
      try { sessionStorage.setItem("ttm_ai_first_name", data.first_name || ""); } catch (err) { /* private mode */ }
      location.href = "/superintelligence/thank-you?state=applied";
    }).catch(function (err) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = label;
      alertBox.hidden = false;
      alertBox.textContent = (err && err.body && err.body.error) ? err.body.error : "Something went wrong sending your application. Please try again, or email hello@thetribemaker.com.";
      alertBox.scrollIntoView({ block: "center" });
    });
  });
})();
