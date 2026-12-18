/* intake.html - pre-class intake (after payment).
   Live mode: requires ?t=<signed token> from the payment-confirmed email; POST {BASE}/intake.
   Preview mode: no token needed; validates, then shows thank-you.html?state=intake. Nothing is sent.
   Drafts autosave to localStorage in this browser only and are cleared on successful submit. */
(function () {
  "use strict";
  var F = window.TTMForms;
  var form = document.getElementById("intake");
  if (!form || !F) return;

  var alertBox = document.getElementById("form-alert");
  var status = document.getElementById("save-status");
  var submitBtn = form.querySelector("button[type=submit]");
  var token = new URLSearchParams(location.search).get("t") || "";
  var KEY = "ttm_ai_intake_draft_v1";

  document.getElementById("token").value = token;

  if (!F.isPreview() && !token) {
    document.getElementById("token-missing").hidden = false;
    form.hidden = true;
    return;
  }

  F.enable(form);
  F.wireOther(form);

  /* Restore a saved draft */
  try {
    var saved = JSON.parse(localStorage.getItem(KEY) || "null");
    if (saved) {
      Object.keys(saved).forEach(function (name) {
        var els = form.querySelectorAll('[name="' + name + '"]');
        els.forEach(function (el) {
          if (el.type === "checkbox") el.checked = Array.isArray(saved[name]) && saved[name].indexOf(el.value) > -1;
          else if (el.type === "radio") el.checked = saved[name] === el.value;
          else if (el.type !== "hidden") el.value = saved[name];
          el.dispatchEvent(new Event("change"));
        });
      });
      status.textContent = "Your saved answers were restored.";
    }
  } catch (e) { /* storage unavailable */ }

  var timer = null;
  function saveDraft() {
    try {
      var data = F.collect(form); delete data.token;
      localStorage.setItem(KEY, JSON.stringify(data));
      status.textContent = "Saved in this browser.";
    } catch (e) { /* storage unavailable */ }
  }
  form.addEventListener("input", function (e) {
    var field = e.target.closest(".field");
    if (field && field.classList.contains("has-error")) F.setError(field, "");
    clearTimeout(timer); timer = setTimeout(saveDraft, 600);
  });
  form.addEventListener("change", function (e) {
    var field = e.target.closest(".field");
    if (field && field.classList.contains("has-error")) F.setError(field, "");
    clearTimeout(timer); timer = setTimeout(saveDraft, 300);
  });

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var bad = F.validate(form);
    if (bad) {
      alertBox.hidden = false;
      alertBox.textContent = "A few required answers are missing. They are marked below.";
      F.focusField(bad);
      return;
    }
    alertBox.hidden = true;
    var data = F.collect(form);
    submitBtn.disabled = true;
    var label = submitBtn.innerHTML;
    submitBtn.textContent = "Sending...";
    F.submit("/intake", data).then(function () {
      try { localStorage.removeItem(KEY); } catch (err) { /* ignore */ }
      location.href = "/superintelligence/thank-you?state=intake";
    }).catch(function (err) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = label;
      alertBox.hidden = false;
      alertBox.textContent = (err && err.body && err.body.error) ? err.body.error : "Something went wrong sending your intake. Your answers are still saved here. Please try again, or email hello@thetribemaker.com.";
      alertBox.scrollIntoView({ block: "center" });
    });
  });
})();
