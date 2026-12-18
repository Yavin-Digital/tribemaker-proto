/* Renders config/event.json into any element with data-event="...".
   Without JS (or before the file loads) each element keeps the text in the HTML. Date fallbacks there match the confirmed session
   (Wednesday, October 21, 2026, 11:00 AM Central); update them with config/event.json if the date ever moves.
   Keys: datetime, datetimeTentative (adds "(tentative)" while the flag is on), date, dateShort, time, platform, seatCap, seats, price, countdown, tentative (shown only when tentative),
         reviewWindow (defaults to "2 business days"), intakeDeadline, replayPolicy, refundPolicy.
   Optional facts never render a placeholder: an element with data-show-if="key" stays hidden until config/event.json has a value for key. */
(function () {
  "use strict";
  var url = window.AI_TRAINING_EVENT_URL || "config/event.json";

  var DEFAULTS = { reviewWindow: "2 business days" };

  function fmt(d, tz, opts) {
    opts.timeZone = tz;
    return new Intl.DateTimeFormat("en-US", opts).format(d);
  }

  function render(ev) {
    var start = new Date(ev.startISO);
    var valid = !isNaN(start.getTime());
    var tz = ev.timeZone || "America/Chicago";
    var tzLabel = ev.timeZoneLabel || "Central";
    var tent = !!ev.tentative;
    var v = {};
    if (valid) {
      v.date = fmt(start, tz, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
      v.dateShort = fmt(start, tz, { weekday: "short", month: "short", day: "numeric" });
      v.time = fmt(start, tz, { hour: "numeric", minute: "2-digit" }) + " " + tzLabel;
      v.datetime = v.date + ", " + v.time;
      v.dateShortTime = v.dateShort + ", " + v.time;
      v.datetimeTentative = v.datetime + (tent ? " (tentative)" : "");
      var days = Math.ceil((start.getTime() - Date.now()) / 86400000);
      v.countdown = days > 1 ? "Starts in " + days + " days" : days === 1 ? "Starts tomorrow" : days === 0 ? "Starts today" : "";
    }
    v.platform = ev.platformPublic || (ev.platform && ev.platform !== "TBD" ? ev.platform : "Online. Link sent after enrollment.");
    v.seatCap = ev.seatCap ? String(ev.seatCap) : "";
    v.seats = ev.seatCap ? ev.seatCap + " seats" : "";
    v.price = ev.priceUSD ? "$" + ev.priceUSD : "";
    v.durationHours = ev.durationMinutes ? String(Math.round(ev.durationMinutes / 60)) : "";

    document.querySelectorAll("[data-event]").forEach(function (el) {
      var key = el.getAttribute("data-event");
      if (key === "tentative") { el.hidden = !tent; return; }
      if (key === "confirmed") { el.hidden = tent; return; }
      if (["reviewWindow", "intakeDeadline", "replayPolicy", "refundPolicy"].indexOf(key) > -1) {
        var val = ev[key] || DEFAULTS[key];
        if (val) el.textContent = String(val);
        return;
      }
      if (v[key]) {
        el.textContent = v[key];
        if (el.tagName === "TIME" && valid) el.setAttribute("datetime", ev.startISO);
      }
    });
    document.querySelectorAll("[data-show-if]").forEach(function (el) {
      el.hidden = !ev[el.getAttribute("data-show-if")];
    });
    document.documentElement.classList.toggle("event-tentative", tent);
  }

  function load() {
    fetch(url, { cache: "no-cache" })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (ev) { window.AI_TRAINING_EVENT = ev; render(ev); document.dispatchEvent(new CustomEvent("ai-event-ready", { detail: ev })); })
      .catch(function () { /* keep fallback text */ });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", load); else load();
})();
