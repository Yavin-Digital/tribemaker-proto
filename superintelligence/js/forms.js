/* Shared form helpers for apply.html and intake.html. No framework, no network in preview mode. */
(function () {
  "use strict";
  var F = {};

  F.apiBase = function () {
    var base = (window.AI_TRAINING_API_BASE || "").trim();
    return base.replace(/\/+$/, "");
  };
  F.isPreview = function () { return F.apiBase() === ""; };

  F.setError = function (field, message) {
    if (!field) return;
    var err = field.querySelector(".error");
    var inputs = field.querySelectorAll("input, select, textarea");
    if (message) {
      field.classList.add("has-error");
      inputs.forEach(function (i) { i.setAttribute("aria-invalid", "true"); });
      if (err) { err.hidden = false; err.textContent = message; }
    } else {
      field.classList.remove("has-error");
      inputs.forEach(function (i) { i.removeAttribute("aria-invalid"); });
      if (err) { err.hidden = true; err.textContent = ""; }
    }
  };

  F.words = function (s) { return (s || "").trim().split(/\s+/).filter(Boolean).length; };

  /* Collect a form into a plain object. Checkbox groups become arrays. Hidden sections are skipped. */
  F.collect = function (form) {
    var data = {};
    Array.prototype.forEach.call(form.elements, function (el) {
      if (!el.name || el.disabled || el.type === "submit" || el.type === "button") return;
      if (el.type !== "hidden" && el.closest("[hidden]")) return;
      if (el.type === "checkbox") {
        if (el.dataset.single === "true") { data[el.name] = el.checked; return; }
        if (!Array.isArray(data[el.name])) data[el.name] = [];
        if (el.checked) data[el.name].push(el.value);
      } else if (el.type === "radio") {
        if (el.checked) data[el.name] = el.value;
        else if (!(el.name in data)) data[el.name] = "";
      } else {
        data[el.name] = el.value.trim();
      }
    });
    return data;
  };

  /* Validate every visible .field. data-required="true", data-rule="minwords:N", data-msg="...". Returns the first invalid field. */
  F.validate = function (form) {
    var first = null;
    form.querySelectorAll(".field").forEach(function (field) {
      if (field.closest("[hidden]")) { F.setError(field, ""); return; }
      var msg = "";
      var rule = field.dataset.rule || "";
      var required = field.dataset.required === "true";
      var control = field.querySelector("input[type=text]:not(.other-field), input[type=email], input[type=tel], input[type=url], select, textarea");
      var group = field.querySelectorAll("input[type=checkbox], input[type=radio]");
      if (group.length && !control) {
        var checked = Array.prototype.some.call(group, function (g) { return g.checked; });
        if (required && !checked) msg = field.dataset.msg || "Choose an option.";
      } else if (control) {
        var v = control.value.trim();
        if (required && !v) msg = field.dataset.msg || "This one is required.";
        else if (v && control.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) msg = "Enter a valid email address.";
        else if (v && control.type === "tel" && v.replace(/\D/g, "").length < 10) msg = "Enter a phone number with area code.";
        else if (v && control.type === "url" && !/^(https?:\/\/)?[^\s.]+\.[^\s]{2,}$/i.test(v)) msg = "Enter a web address, like yourbusiness.com.";
        else if (v && rule.indexOf("minwords:") === 0) {
          var n = parseInt(rule.split(":")[1], 10);
          if (F.words(v) < n) msg = field.dataset.msg || ("Add a little more detail (at least " + n + " words).");
        }
      }
      var other = field.querySelector(".other-input:not([hidden]) input");
      if (!msg && other && !other.value.trim()) msg = "Tell us what \"Other\" means here.";
      F.setError(field, msg);
      if (msg && !first) first = field;
    });
    return first;
  };

  F.focusField = function (field) {
    var el = field.querySelector("input:not([type=hidden]), select, textarea");
    field.scrollIntoView({ block: "center" });
    if (el) el.focus({ preventScroll: true });
  };

  /* Reveal an "Other" text input when its trigger (checkbox, radio, or select value "other") is on. */
  F.wireOther = function (root) {
    root.querySelectorAll("[data-other-target]").forEach(function (trigger) {
      var target = document.getElementById(trigger.dataset.otherTarget);
      if (!target) return;
      var sync = function () {
        var on = trigger.tagName === "SELECT" ? trigger.value === "other" : trigger.checked;
        target.hidden = !on;
        if (!on) { var i = target.querySelector("input"); if (i) i.value = ""; }
      };
      var group = (trigger.type === "radio" && trigger.name) ? root.querySelectorAll('[name="' + trigger.name + '"]') : [trigger];
      Array.prototype.forEach.call(group, function (g) { g.addEventListener("change", sync); });
      sync();
    });
  };

  /* LIVE MODE: POST JSON to {BASE}{path}. PREVIEW MODE: resolves locally, nothing leaves the browser. */
  F.submit = function (path, payload) {
    if (F.isPreview()) {
      return new Promise(function (resolve) { setTimeout(function () { resolve({ ok: true, preview: true }); }, 350); });
    }
    return fetch(F.apiBase() + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      credentials: "omit"
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (body) {
        if (!res.ok) { var e = new Error(body.error || ("Request failed (" + res.status + ")")); e.body = body; throw e; }
        return body;
      });
    });
  };

  /* Submit buttons ship disabled so a no-JS visitor never posts to the static host (which answers 405). */
  F.enable = function (form) {
    form.querySelectorAll("[data-js-enable]").forEach(function (b) { b.disabled = false; });
  };

  window.TTMForms = F;
})();
