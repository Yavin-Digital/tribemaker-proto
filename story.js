/* The Tribe Maker scroll story. Ported from PR #44 (scroll-story.ts, bitmap-lru.ts, scroll-story-engine.ts). No libraries. */
(function () {
  "use strict";

  var STORY_MOBILE_MQ = "(max-width: 767px), (orientation: portrait) and (max-width: 1023px), (max-aspect-ratio: 1/1)";
  var REDUCED_MOTION_MQ = "(prefers-reduced-motion: reduce)";
  var BITMAP_CACHE_MAX = 46;
  var FIRST_PRELOAD_COUNT = 24;
  var PREFETCH_AHEAD = 18;
  var PREFETCH_BEHIND = 8;
  var FETCH_CONCURRENCY = 6;
  var OVERLAY_ENGAGE = 0.45;
  var INTRO_FULL_VH = 0.09;
  var INTRO_GONE_VH = 0.18;
  var FADE_RAMP = 0.08;
  var TOTAL_SCROLL_VH = 5.2;
  var FRAME_FIRST = 0;
  var FRAME_LAST = 180;

  /* Beats from story/manifest.json with hold and fade windows from PR #44. */
  var BEATS = [
    { id: "need", scrollVh: 0.72, desktop: { start: 0, end: 14 }, mobile: { start: 0, end: 18 }, hold: { kind: "start", vh: 0.04 }, fade: { "in": 0.27, out: 0.97 } },
    { id: "reach-out", scrollVh: 0.72, desktop: { start: 15, end: 46 }, mobile: { start: 19, end: 52 }, hold: { kind: "none" }, fade: { "in": 0.12, out: 0.9 } },
    { id: "response-scope", scrollVh: 0.87, desktop: { start: 47, end: 74 }, mobile: { start: 53, end: 78 }, hold: { kind: "end", vh: 0.2 }, fade: { "in": 0.08, out: 0.98 } },
    { id: "transition-portal", scrollVh: 0.43, desktop: { start: 75, end: 87 }, mobile: { start: 79, end: 99 }, hold: { kind: "none" }, fade: null },
    { id: "fast-build", scrollVh: 0.87, desktop: { start: 88, end: 132 }, mobile: { start: 100, end: 127 }, hold: { kind: "mid", vh: 0.18 }, fade: { "in": 0.12, out: 0.9 } },
    { id: "delivery", scrollVh: 0.58, desktop: { start: 133, end: 150 }, mobile: { start: 128, end: 150 }, hold: { kind: "none" }, fade: { "in": 0.4, out: 0.98 } },
    { id: "growth-win", scrollVh: 1.01, desktop: { start: 151, end: 180 }, mobile: { start: 151, end: 180 }, hold: { kind: "end", vh: 0.25 }, fade: { "in": 0.28, out: 1 } }
  ];

  function clamp(v, min, max) {
    if (min === undefined) min = 0;
    if (max === undefined) max = 1;
    return Math.min(max, Math.max(min, v));
  }

  function frameUrl(orientation, index) {
    var n = String(index);
    while (n.length < 4) n = "0" + n;
    return "story/" + orientation + "/frame-" + n + ".webp";
  }

  function overlayOpacity(beat, localT) {
    if (!beat.fade) return 0;
    var t = clamp(localT);
    var fin = beat.fade["in"];
    var fout = beat.fade.out;
    if (t < fin) return 0;
    if (t < fin + FADE_RAMP) return clamp((t - fin) / FADE_RAMP);
    if (fout >= 1) return 1;
    if (t > fout) return 0;
    if (t > fout - FADE_RAMP) return clamp((fout - t) / FADE_RAMP);
    return 1;
  }

  function frameForLocal(beat, localVh, orientation) {
    var range = beat[orientation];
    var span = range.end - range.start;
    var vh = beat.scrollVh;
    var hold = beat.hold;
    var t, holdVh, motion;

    if (hold.kind === "none" || hold.vh <= 0 || vh <= 0) {
      t = vh <= 0 ? 1 : clamp(localVh / vh);
      return Math.round(range.start + t * span);
    }
    if (hold.kind === "start") {
      holdVh = Math.min(hold.vh, vh);
      if (localVh <= holdVh) return range.start;
      motion = vh - holdVh;
      t = motion <= 0 ? 1 : clamp((localVh - holdVh) / motion);
      return Math.round(range.start + t * span);
    }
    if (hold.kind === "end") {
      holdVh = Math.min(hold.vh, vh);
      motion = vh - holdVh;
      if (localVh >= motion) return range.end;
      t = motion <= 0 ? 1 : clamp(localVh / motion);
      return Math.round(range.start + t * span);
    }
    holdVh = Math.min(hold.vh, vh);
    motion = Math.max(vh - holdVh, 0);
    var before = motion / 2;
    var midFrame = Math.round(range.start + span * 0.5);
    if (localVh <= before) {
      t = before <= 0 ? 1 : clamp(localVh / before);
      return Math.round(range.start + t * (midFrame - range.start));
    }
    if (localVh <= before + holdVh) return midFrame;
    var after = vh - before - holdVh;
    t = after <= 0 ? 1 : clamp((localVh - before - holdVh) / after);
    return Math.round(midFrame + t * (range.end - midFrame));
  }

  function sampleAt(progress, orientation) {
    var target = clamp(progress) * TOTAL_SCROLL_VH;
    var cursor = 0;
    for (var i = 0; i < BEATS.length; i += 1) {
      var beat = BEATS[i];
      var end = cursor + beat.scrollVh;
      var isLast = i === BEATS.length - 1;
      if (target < end || isLast) {
        var localVh = clamp(target - cursor, 0, beat.scrollVh);
        var localT = beat.scrollVh === 0 ? 0 : localVh / beat.scrollVh;
        return { beat: beat, localVh: localVh, localT: localT, frame: frameForLocal(beat, localVh, orientation), opacity: overlayOpacity(beat, localT) };
      }
      cursor = end;
    }
    var last = BEATS[BEATS.length - 1];
    return { beat: last, localVh: last.scrollVh, localT: 1, frame: last[orientation].end, opacity: overlayOpacity(last, 1) };
  }

  function keepWindow(center) {
    var keep = new Set();
    var from = Math.max(FRAME_FIRST, center - PREFETCH_BEHIND);
    var to = Math.min(FRAME_LAST, center + PREFETCH_AHEAD);
    for (var i = from; i <= to; i += 1) keep.add(i);
    return keep;
  }

  /* Bounded decoded-frame cache. Evicted bitmaps are closed. */
  function BitmapLru(max) {
    this.max = max;
    this.map = new Map();
  }
  BitmapLru.prototype.has = function (i) { return this.map.has(i); };
  BitmapLru.prototype.get = function (i) {
    var v = this.map.get(i);
    if (v === undefined) return undefined;
    this.map.delete(i);
    this.map.set(i, v);
    return v;
  };
  BitmapLru.prototype.set = function (i, v, keep) {
    var prev = this.map.get(i);
    if (prev && prev !== v) prev.close();
    this.map.delete(i);
    this.map.set(i, v);
    this.evict(keep);
  };
  BitmapLru.prototype.closest = function (i) {
    if (this.map.has(i)) {
      var v = this.get(i);
      return v ? { index: i, value: v } : undefined;
    }
    var best;
    var bestD = Infinity;
    this.map.forEach(function (_v, key) {
      var d = Math.abs(key - i);
      if (d < bestD) { best = key; bestD = d; }
    });
    if (best === undefined) return undefined;
    var val = this.get(best);
    return val ? { index: best, value: val } : undefined;
  };
  BitmapLru.prototype.closeAll = function () {
    this.map.forEach(function (v) { v.close(); });
    this.map.clear();
  };
  BitmapLru.prototype.evict = function (keep) {
    while (this.map.size > this.max) {
      var key;
      if (keep && keep.size > 0) {
        var it = this.map.keys();
        for (var n = it.next(); !n.done; n = it.next()) {
          if (!keep.has(n.value)) { key = n.value; break; }
        }
      }
      if (key === undefined) key = this.map.keys().next().value;
      if (key === undefined) break;
      var victim = this.map.get(key);
      this.map.delete(key);
      if (victim) victim.close();
    }
  };

  /* Beat text reveal (typewriter) and the hooks the scrubber calls when a beat card appears or leaves. */
  var hooks = { engaged: function () {}, left: function () {} };
  var TW_GAP = 6;
  var tw = { beats: new Map(), animate: function () { return false; } };

  function twWrap(el) {
    var text = el.textContent;
    el.textContent = "";
    var sr = document.createElement("span");
    sr.className = "sr-only";
    sr.textContent = text;
    var sizer = document.createElement("span");
    sizer.className = "tw-sizer";
    sizer.setAttribute("aria-hidden", "true");
    sizer.textContent = text;
    var live = document.createElement("span");
    live.className = "tw-live";
    live.setAttribute("aria-hidden", "true");
    var doneEl = document.createElement("span");
    var restEl = document.createElement("span");
    restEl.className = "tw-rest";
    var doneText = document.createTextNode(text);
    var restText = document.createTextNode("");
    doneEl.appendChild(doneText);
    restEl.appendChild(restText);
    live.appendChild(doneEl);
    live.appendChild(restEl);
    el.appendChild(sr);
    el.appendChild(sizer);
    el.appendChild(live);
    return { live: live, text: text, doneText: doneText, restText: restText };
  }

  function twPrepare(beatNodes) {
    beatNodes.forEach(function (node, id) {
      var card = node.querySelector(".card");
      var h = card && card.querySelector("h2");
      var p = card && card.querySelector(".body");
      if (!h || !p) return;
      var caret = document.createElement("span");
      caret.className = "tw-caret";
      caret.setAttribute("aria-hidden", "true");
      var fields = [twWrap(h), twWrap(p)];
      var total = 0;
      for (var i = 0; i < fields.length; i += 1) total += fields[i].text.length + TW_GAP;
      tw.beats.set(id, { card: card, fields: fields, caret: caret, total: total, raf: 0, typing: false });
    });
  }

  function twRender(b, n) {
    var off = 0;
    var cf = null;
    var ck = 0;
    for (var i = 0; i < b.fields.length; i += 1) {
      var f = b.fields[i];
      var k = Math.max(0, Math.min(f.text.length, n - off));
      f.doneText.nodeValue = f.text.slice(0, k);
      f.restText.nodeValue = f.text.slice(k);
      if (!cf && k < f.text.length) { cf = f; ck = k; }
      off += f.text.length + TW_GAP;
    }
    if (!cf) return;
    if (b.caret.parentNode !== cf.live) cf.live.appendChild(b.caret);
    var range = document.createRange();
    var x;
    var y;
    var ht;
    var rects;
    var liveRect = cf.live.getBoundingClientRect();
    if (ck > 0) {
      range.setStart(cf.doneText, ck - 1);
      range.setEnd(cf.doneText, ck);
      rects = range.getClientRects();
      var last = rects[rects.length - 1];
      if (last) { x = last.right; y = last.top; ht = last.height; }
    } else {
      range.setStart(cf.restText, 0);
      range.setEnd(cf.restText, 1);
      rects = range.getClientRects();
      if (rects[0]) { x = rects[0].left; y = rects[0].top; ht = rects[0].height; }
    }
    if (x === undefined) return;
    b.caret.style.height = Math.round(ht * 0.8) + "px";
    b.caret.style.transform = "translate(" + (x - liveRect.left).toFixed(1) + "px," + (y - liveRect.top + ht * 0.1).toFixed(1) + "px)";
  }

  function twFinish(id) {
    var b = tw.beats.get(id);
    if (!b) return;
    if (b.raf) window.cancelAnimationFrame(b.raf);
    b.raf = 0;
    if (b.typing) {
      b.typing = false;
      twRender(b, b.total + 999);
      b.card.classList.remove("tw-typing");
    }
  }

  function twFinishAll() {
    tw.beats.forEach(function (_b, id) { twFinish(id); });
  }

  function twStart(id) {
    var b = tw.beats.get(id);
    if (!b) return;
    twFinish(id);
    var perChar = clamp(1500 / b.total, 9, 16);
    var t0 = 0;
    b.typing = true;
    b.card.classList.add("tw-typing");
    twRender(b, 0);
    var tick = function (now) {
      if (!b.typing) return;
      if (!t0) t0 = now;
      var n = Math.floor((now - t0) / perChar);
      if (n >= b.total) { b.raf = 0; twFinish(id); return; }
      twRender(b, n);
      b.raf = window.requestAnimationFrame(tick);
    };
    b.raf = window.requestAnimationFrame(tick);
  }

  hooks.engaged = function (id) { if (tw.animate(id)) twStart(id); else twFinish(id); };
  hooks.left = function (id) { twFinish(id); };

  function mount(m) {
    /* Reduced motion: stacked fallback, zero frame requests. */
    if (window.matchMedia(REDUCED_MOTION_MQ).matches) return null;

    /* Orientation is decided once, before any frame request. */
    var orientation = window.matchMedia(STORY_MOBILE_MQ).matches ? "mobile" : "desktop";

    var context = m.canvas.getContext("2d", { alpha: false });
    if (!context || typeof createImageBitmap !== "function") return null;

    var cache = new BitmapLru(BITMAP_CACHE_MAX);
    var inflight = new Map();
    var failed = new Set();
    var queue = [];
    var queued = new Set();
    var activeFetches = 0;
    var cancelled = false;
    var raf = 0;
    var currentFrame = FRAME_FIRST;
    var drawnIndex = -1;
    var drawnWidth = 0;
    var drawnHeight = 0;

    function pump() {
      if (cancelled) return;
      while (activeFetches < FETCH_CONCURRENCY && queue.length > 0) {
        var index = queue.shift();
        if (index === undefined) break;
        queued["delete"](index);
        if (cache.has(index) || failed.has(index) || inflight.has(index)) continue;
        activeFetches += 1;
        (function (idx) {
          var job = loadFrame(idx).then(done, done);
          function done() {
            inflight["delete"](idx);
            activeFetches -= 1;
            if (!cancelled) pump();
          }
          inflight.set(idx, job);
        })(index);
      }
    }

    function requestIndex(index, priority) {
      if (cancelled) return;
      if (index < FRAME_FIRST || index > FRAME_LAST) return;
      if (failed.has(index) || inflight.has(index) || cache.has(index)) return;
      if (queued.has(index)) {
        if (!priority) return;
        var at = queue.indexOf(index);
        if (at > 0) { queue.splice(at, 1); queue.unshift(index); }
        return;
      }
      if (priority) queue.unshift(index); else queue.push(index);
      queued.add(index);
      pump();
    }

    function loadFrame(index) {
      return fetch(frameUrl(orientation, index)).then(function (response) {
        if (!response.ok) { failed.add(index); return; }
        return response.blob().then(function (blob) {
          if (cancelled) return;
          return createImageBitmap(blob).then(function (bitmap) {
            if (cancelled) { bitmap.close(); return; }
            cache.set(index, bitmap, keepWindow(currentFrame));
          });
        });
      })["catch"](function () { failed.add(index); });
    }

    function draw(bitmap) {
      var rect = m.canvas.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return false;
      var dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), 3);
      var width = Math.max(1, Math.round(rect.width * dpr));
      var height = Math.max(1, Math.round(rect.height * dpr));
      if (m.canvas.width !== width || m.canvas.height !== height) {
        m.canvas.width = width;
        m.canvas.height = height;
      }
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";
      context.fillStyle = "#131419";
      context.fillRect(0, 0, rect.width, rect.height);
      var scale = Math.max(rect.width / bitmap.width, rect.height / bitmap.height);
      var dw = bitmap.width * scale;
      var dh = bitmap.height * scale;
      context.drawImage(bitmap, (rect.width - dw) / 2, (rect.height - dh) / 2, dw, dh);
      drawnWidth = width;
      drawnHeight = height;
      return true;
    }

    function applyOverlays(beatId, opacity) {
      var engaged = opacity >= OVERLAY_ENGAGE ? beatId : null;
      for (var i = 0; i < BEATS.length; i += 1) {
        var beat = BEATS[i];
        if (!beat.fade) continue;
        var node = m.beats.get(beat.id);
        if (!node) continue;
        var next = beat.id === beatId ? opacity : 0;
        var rounded = next.toFixed(3);
        if (node.dataset.shown !== rounded) {
          node.dataset.shown = rounded;
          node.style.opacity = rounded;
        }
        var on = engaged === beat.id;
        var flag = on ? "true" : "false";
        if (node.getAttribute("data-active") === flag) continue;
        node.setAttribute("data-active", flag);
        if (on) {
          node.setAttribute("aria-hidden", "false");
          node.removeAttribute("inert");
          hooks.engaged(beat.id);
        } else {
          node.setAttribute("aria-hidden", "true");
          node.setAttribute("inert", "");
          hooks.left(beat.id);
        }
      }
    }

    function prefetchAround(frame) {
      var s;
      requestIndex(frame, true);
      for (s = 1; s <= PREFETCH_AHEAD; s += 1) requestIndex(frame + s, false);
      for (s = 1; s <= PREFETCH_BEHIND; s += 1) requestIndex(frame - s, false);
    }

    /* Opening intro: full at scroll 0, gone by 0.18vh, before Beat 1 copy starts at 0.194vh. */
    function applyIntro(vh) {
      var node = m.intro;
      if (!node) return;
      var op = vh <= INTRO_FULL_VH ? 1 : vh >= INTRO_GONE_VH ? 0 : 1 - (vh - INTRO_FULL_VH) / (INTRO_GONE_VH - INTRO_FULL_VH);
      var rounded = op.toFixed(3);
      if (node.dataset.shown !== rounded) { node.dataset.shown = rounded; node.style.opacity = rounded; }
      var flag = op >= OVERLAY_ENGAGE ? "true" : "false";
      if (node.getAttribute("data-active") === flag) return;
      node.setAttribute("data-active", flag);
      if (flag === "true") {
        node.setAttribute("aria-hidden", "false");
        node.removeAttribute("inert");
      } else {
        var hadFocus = node.contains(document.activeElement);
        node.setAttribute("aria-hidden", "true");
        node.setAttribute("inert", "");
        if (hadFocus) {
          var pb = document.querySelector('[data-sc="play"]');
          if (pb) pb.focus({ preventScroll: true });
        }
      }
    }

    function tick() {
      raf = 0;
      if (cancelled) return;
      var runwayRect = m.runway.getBoundingClientRect();
      var stageRect = m.stage.getBoundingClientRect();
      var travel = runwayRect.height - stageRect.height;
      var progress = travel <= 0 ? 0 : clamp(-runwayRect.top / travel);
      var sample = sampleAt(progress, orientation);
      currentFrame = sample.frame;
      m.frame.dataset.frame = String(sample.frame);
      m.frame.dataset.beat = sample.beat.id;
      m.progress.style.transform = "scaleX(" + progress.toFixed(4) + ")";
      applyOverlays(sample.beat.id, sample.opacity);
      applyIntro(progress * TOTAL_SCROLL_VH);

      var hit = cache.closest(sample.frame);
      if (hit) {
        var rect = m.canvas.getBoundingClientRect();
        var dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), 3);
        var width = Math.round(rect.width * dpr);
        var height = Math.round(rect.height * dpr);
        var sizeChanged = width !== drawnWidth || height !== drawnHeight;
        if (hit.index !== drawnIndex || sizeChanged) {
          try {
            if (draw(hit.value)) {
              drawnIndex = hit.index;
              m.frame.dataset.drawn = String(hit.index);
              m.frame.classList.add("painted");
            }
          } catch (e) {
            drawnIndex = -1;
          }
        }
      }

      prefetchAround(sample.frame);

      var view = window.innerHeight || 1;
      var near = runwayRect.bottom > -view && runwayRect.top < view * 1.5;
      raf = near ? window.requestAnimationFrame(tick) : 0;
    }

    function onScroll() {
      if (cancelled || raf) return;
      raf = window.requestAnimationFrame(tick);
    }

    m.frame.dataset.orientation = orientation;
    for (var i = 0; i < FIRST_PRELOAD_COUNT; i += 1) requestIndex(FRAME_FIRST + i, i === 0);

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    raf = window.requestAnimationFrame(tick);

    return function () {
      cancelled = true;
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      cache.closeAll();
      queue.length = 0;
      queued.clear();
    };
  }


  /* Theater: blackout dialog with the real Tribe Maker homepage video (same files the live site plays). */
  var VIDEO_1080 = "https://yavin-media.sfo3.cdn.digitaloceanspaces.com/tribemaker/media/tribe-maker-hero-1920x1080-v1.mp4";
  var VIDEO_720 = "https://yavin-media.sfo3.cdn.digitaloceanspaces.com/tribemaker/media/tribe-maker-hero-1280x720-v1.mp4";

  function initTheater() {
    var el = document.getElementById("theater");
    if (!el) return null;
    var video = el.querySelector("video");
    var unmute = el.querySelector("[data-theater-unmute]");
    var note = el.querySelector("[data-theater-note]");
    var closeBtn = el.querySelector(".theater-close");
    var replayBtn = el.querySelector("[data-theater-replay]");
    var bg = [document.querySelector(".site-header"), document.querySelector("main"), document.querySelector(".site-footer")];
    var opener = null;
    var isOpen = false;
    var api = {};

    function syncUnmute() { unmute.hidden = !(isOpen && video.muted && !video.paused); }

    function setBackground(on) {
      for (var i = 0; i < bg.length; i += 1) {
        if (!bg[i]) continue;
        if (on) bg[i].setAttribute("inert", ""); else bg[i].removeAttribute("inert");
      }
    }

    api.isOpen = function () { return isOpen; };

    api.open = function (opts) {
      if (isOpen) return;
      opts = opts || {};
      isOpen = true;
      opener = opts.opener || document.activeElement;
      var phone = window.matchMedia("(max-width: 767px)").matches;
      var src = phone ? VIDEO_720 : VIDEO_1080;
      /* Mobile QA r4: poster and video load only when the theater opens (no third-party bytes on page load). */
      if (!video.getAttribute("poster") && video.dataset.poster) video.setAttribute("poster", video.dataset.poster);
      if (video.getAttribute("src") !== src) { video.setAttribute("src", src); }
      if (opts.auto) { try { video.currentTime = 0; } catch (e) {} }
      note.hidden = true;
      video.muted = false;
      setBackground(true);
      el.removeAttribute("inert");
      el.setAttribute("aria-hidden", "false");
      el.setAttribute("data-open", "true");
      closeBtn.focus({ preventScroll: true });
      var started = video.play();
      if (started && started.catch) {
        started.catch(function () {
          video.muted = true;
          var again = video.play();
          if (again && again.catch) again.catch(function () {});
        });
      }
    };

    api.close = function (restoreFocus) {
      if (!isOpen) return;
      isOpen = false;
      try { video.pause(); } catch (e) {}
      unmute.hidden = true;
      el.setAttribute("data-open", "false");
      el.setAttribute("aria-hidden", "true");
      el.setAttribute("inert", "");
      setBackground(false);
      if (restoreFocus !== false) {
        var target = opener && document.contains(opener) && !(opener.closest && opener.closest("[inert]")) ? opener : document.querySelector('[data-sc="play"]');
        if (target && target.focus) target.focus({ preventScroll: true });
      }
      opener = null;
    };

    el.addEventListener("click", function (e) {
      if (e.target.closest && e.target.closest("[data-theater-close]")) api.close();
    });
    unmute.addEventListener("click", function () { video.muted = false; syncUnmute(); });
    video.addEventListener("volumechange", syncUnmute);
    video.addEventListener("play", syncUnmute);
    video.addEventListener("pause", syncUnmute);
    video.addEventListener("error", function () { note.hidden = false; });
    replayBtn.addEventListener("click", function () {
      api.close(false);
      if (controlsApi) {
        if (controlsApi.replay) controlsApi.replay(); else controlsApi.play();
        var pb = document.querySelector('[data-sc="play"]');
        if (pb) pb.focus({ preventScroll: true });
      } else {
        var st = document.querySelector(".static");
        window.scrollTo(0, st ? Math.max(0, Math.round(st.getBoundingClientRect().top + window.scrollY - 70)) : 0);
        var sh = st && st.querySelector("h1");
        if (sh) { if (!sh.hasAttribute("tabindex")) sh.setAttribute("tabindex", "-1"); sh.focus({ preventScroll: true }); }
      }
    });
    document.addEventListener("keydown", function (e) {
      if (!isOpen) return;
      if (e.key === "Escape") { e.preventDefault(); api.close(); return; }
      if (e.key === "Tab") {
        var list = [].slice.call(el.querySelectorAll("button, a[href], video[controls]")).filter(function (n) {
          return !n.hidden && n.getClientRects().length > 0 && !n.disabled;
        });
        if (!list.length) return;
        var first = list[0];
        var lastEl = list[list.length - 1];
        var activeEl = document.activeElement;
        if (!el.contains(activeEl)) { e.preventDefault(); first.focus(); }
        else if (e.shiftKey && activeEl === first) { e.preventDefault(); lastEl.focus(); }
        else if (!e.shiftKey && activeEl === lastEl) { e.preventDefault(); first.focus(); }
        return;
      }
      if ({ PageUp: 1, PageDown: 1, Home: 1, End: 1, ArrowUp: 1, ArrowDown: 1 }[e.key] && !(e.target && e.target.tagName === "VIDEO")) e.preventDefault();
    }, true);
    /* Mobile QA r4: when the panel is taller than the screen (short landscape, large text) the theater
       itself scrolls; otherwise wheel/touch stay locked so the page behind never moves. */
    var fits = function () { return el.scrollHeight <= el.clientHeight + 1; };
    el.addEventListener("wheel", function (e) { if (fits()) e.preventDefault(); }, { passive: false });
    el.addEventListener("touchmove", function (e) { if (fits() && !(e.target && e.target.tagName === "VIDEO")) e.preventDefault(); }, { passive: false });

    var openers = document.querySelectorAll("[data-theater-open]");
    for (var i = 0; i < openers.length; i += 1) {
      (function (btn) { btn.addEventListener("click", function () { api.open({ opener: btn }); }); })(openers[i]);
    }
    return api;
  }

  /* Story controls: Play / Pause / Replay, Previous / Next, and beat steps.
     Drives the real page scroll with requestAnimationFrame, so the scrubber, overlays
     and native scrolling stay one system. Any manual input cancels immediately.
     Play never freezes the scroll position. It eases to a slow glide across each
     copy card's visible window, then eases back to transit speed between cards. */
  var SEGMENTS = [
    { start: 0, end: 0.72, sweet: 0.42 },
    { start: 0.72, end: 1.44, sweet: 1.07 },
    { start: 1.44, end: 2.74, sweet: 2.16 },
    { start: 2.74, end: 3.61, sweet: 3.18 },
    { start: 3.61, end: 4.19, sweet: 4.04 },
    { start: 4.19, end: 5.2, sweet: 4.98 }
  ];
  /* Time to cross the runway at full speed. The glide stretches the real run. */
  var TRANSIT_MS = 15000;
  var GLIDE_RATIO = 0.30;
  var GLIDE_RAMP_VH = 0.05;
  var HOLD_EDGE_VH = 0.03;
  var COPY_IDS = ["need", "reach-out", "response-scope", "fast-build", "delivery", "growth-win"];

  /* Cosine ease. Zero slope at both ends, so speed changes join without a snap. */
  function easeCosine(t) {
    t = clamp(t);
    return 0.5 - 0.5 * Math.cos(Math.PI * t);
  }

  /* Visible windows are where overlay opacity is above 0 (fade.in .. fade.out).
     Frame holds pin one WebP for a stretch of scroll; lingering there at glide
     speed would stop the picture, so those spans are returned to transit speed. */
  function buildPlayPacing() {
    var wins = [];
    var holds = [];
    var cursor = 0;
    var i, beat, vh, hv, fin, fout, before;
    for (i = 0; i < BEATS.length; i += 1) {
      beat = BEATS[i];
      vh = beat.scrollVh;
      if (beat.fade) {
        fin = beat.fade["in"];
        fout = Math.min(beat.fade.out, 1);
        wins.push({ start: cursor + fin * vh, end: cursor + fout * vh });
      }
      hv = Math.min(beat.hold.vh || 0, vh);
      if (beat.hold.kind === "start" && hv > 0) holds.push({ start: cursor, end: cursor + hv });
      else if (beat.hold.kind === "end" && hv > 0) holds.push({ start: cursor + (vh - hv), end: cursor + vh });
      else if (beat.hold.kind === "mid" && hv > 0) {
        before = (vh - hv) / 2;
        holds.push({ start: cursor + before, end: cursor + before + hv });
      }
      cursor += vh;
    }
    return { wins: wins, holds: holds };
  }

  var PLAY_PACING = buildPlayPacing();

  function playFactor(vh) {
    var factor = 1;
    var wins = PLAY_PACING.wins;
    var holds = PLAY_PACING.holds;
    var i, w, dip, tail, boost;
    for (i = 0; i < wins.length; i += 1) {
      w = wins[i];
      if (vh < w.start - GLIDE_RAMP_VH || vh > w.end + GLIDE_RAMP_VH) continue;
      if (vh < w.start) dip = easeCosine((vh - (w.start - GLIDE_RAMP_VH)) / GLIDE_RAMP_VH);
      else if (vh > w.end) dip = easeCosine((w.end + GLIDE_RAMP_VH - vh) / GLIDE_RAMP_VH);
      else dip = 1;
      factor = Math.min(factor, 1 - dip * (1 - GLIDE_RATIO));
    }
    for (i = 0; i < holds.length; i += 1) {
      w = holds[i];
      tail = w.end >= TOTAL_SCROLL_VH - 0.001 ? 0 : HOLD_EDGE_VH;
      if (vh <= w.start - HOLD_EDGE_VH || vh >= w.end + tail) continue;
      if (vh >= w.start && (tail === 0 || vh <= w.end)) boost = 1;
      else if (vh < w.start) boost = easeCosine((vh - (w.start - HOLD_EDGE_VH)) / HOLD_EDGE_VH);
      else boost = easeCosine((w.end + HOLD_EDGE_VH - vh) / HOLD_EDGE_VH);
      factor = factor + (1 - factor) * boost;
    }
    return factor;
  }
  var REWIND_MS = 600;
  var END_EPS = 0.01;
  var SCROLL_KEYS = { PageUp: 1, PageDown: 1, ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1, Home: 1, End: 1, " ": 1, Spacebar: 1 };

  function initControls(runway, stage, bar) {
    var playBtn = bar.querySelector('[data-sc="play"]');
    var playLabel = bar.querySelector(".sc-play-label");
    var prevBtn = bar.querySelector('[data-sc="prev"]');
    var nextBtn = bar.querySelector('[data-sc="next"]');
    var barSkip = bar.querySelector(".sc-skip");
    var steps = bar.querySelectorAll(".sc-step");
    var fills = bar.querySelectorAll(".sc-fill");
    var mode = "idle";
    var playIntent = false;
    var seekBeat = null;
    var anim = 0;
    var lastSet = -1;
    var uiRaf = 0;
    var shownState = "";
    var shownStep = -1;

    function geometry() {
      var top = runway.getBoundingClientRect().top + window.scrollY;
      var travel = runway.offsetHeight - stage.offsetHeight;
      return { top: top, travel: Math.max(travel, 1) };
    }
    function posVh() {
      var g = geometry();
      return clamp((window.scrollY - g.top) / g.travel) * TOTAL_SCROLL_VH;
    }
    function yFor(vh) {
      var g = geometry();
      return g.top + (clamp(vh, 0, TOTAL_SCROLL_VH) / TOTAL_SCROLL_VH) * g.travel;
    }
    function setY(y) {
      y = Math.round(y);
      lastSet = y;
      try { window.scrollTo({ top: y, left: 0, behavior: "instant" }); } catch (e) { window.scrollTo(0, y); }
    }
    function userMoved() {
      return lastSet >= 0 && Math.abs(window.scrollY - lastSet) > 3;
    }
    function segmentAt(vh) {
      for (var i = 0; i < SEGMENTS.length; i += 1) if (vh < SEGMENTS[i].end) return i;
      return SEGMENTS.length - 1;
    }

    function cancel() {
      if (anim) window.cancelAnimationFrame(anim);
      anim = 0;
      seekBeat = null;
      twFinishAll();
      mode = "idle";
      playIntent = false;
      lastSet = -1;
      scheduleUi();
    }

    function seek(target, onDone, fixedMs) {
      if (anim) window.cancelAnimationFrame(anim);
      var from = posVh();
      var distance = Math.abs(target - from);
      if (distance < 0.002) { setY(yFor(target)); if (onDone) onDone(); else cancel(); return; }
      var duration = fixedMs || Math.min(950, 520 + distance * 85);
      var t0 = 0;
      seekBeat = fixedMs ? null : COPY_IDS[segmentAt(target)];
      mode = "seek";
      lastSet = Math.round(window.scrollY);
      scheduleUi();
      var step = function (now) {
        if (mode !== "seek") return;
        if (userMoved()) { cancel(); return; }
        if (!t0) t0 = now;
        var t = clamp((now - t0) / duration);
        var e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        setY(yFor(from + (target - from) * e));
        if (t < 1) { anim = window.requestAnimationFrame(step); return; }
        anim = 0;
        seekBeat = null;
        if (onDone) onDone(); else { mode = "idle"; lastSet = -1; scheduleUi(); }
      };
      anim = window.requestAnimationFrame(step);
    }

    function play() {
      if (anim) window.cancelAnimationFrame(anim);
      var pos = posVh();
      if (pos >= TOTAL_SCROLL_VH - END_EPS) {
        playIntent = true;
        seek(0, play, REWIND_MS);
        scheduleUi();
        return;
      }
      mode = "play";
      playIntent = true;
      lastSet = Math.round(window.scrollY);
      var transit = TOTAL_SCROLL_VH / TRANSIT_MS;
      var last = 0;
      scheduleUi();
      var step = function (now) {
        if (mode !== "play") return;
        if (userMoved()) { cancel(); return; }
        if (!last) last = now;
        var dt = Math.min(now - last, 50);
        last = now;
        pos = Math.min(TOTAL_SCROLL_VH, pos + dt * transit * playFactor(pos));
        setY(yFor(pos));
        if (pos >= TOTAL_SCROLL_VH) {
          anim = 0;
          mode = "idle";
          playIntent = false;
          lastSet = -1;
          scheduleUi();
          if (theater) theater.open({ auto: true, opener: playBtn });
          return;
        }
        anim = window.requestAnimationFrame(step);
      };
      anim = window.requestAnimationFrame(step);
    }

    function updateUi() {
      uiRaf = 0;
      if (bar.dataset.mode !== mode) bar.dataset.mode = mode;
      var pos = posVh();
      var seg = segmentAt(pos);
      for (var i = 0; i < fills.length; i += 1) {
        var s = SEGMENTS[i];
        var f = clamp((pos - s.start) / (s.end - s.start));
        var v = f.toFixed(3);
        if (fills[i].dataset.v !== v) { fills[i].dataset.v = v; fills[i].style.transform = "scaleX(" + v + ")"; }
      }
      if (seg !== shownStep) {
        shownStep = seg;
        for (var j = 0; j < steps.length; j += 1) {
          if (j === seg) steps[j].setAttribute("aria-current", "step");
          else steps[j].removeAttribute("aria-current");
        }
        var lost = (seg === 0 && document.activeElement === prevBtn) || (seg === SEGMENTS.length - 1 && document.activeElement === nextBtn);
        var atEnd = seg === SEGMENTS.length - 1;
        /* Mobile polish: the dock's Skip story is redundant on Beat 06, so hide it there (never strand focus on it). */
        if (barSkip && atEnd && document.activeElement === barSkip) lost = true;
        bar.dataset.atEnd = atEnd ? "true" : "false";
        prevBtn.disabled = seg === 0;
        nextBtn.disabled = atEnd;
        if (lost) playBtn.focus({ preventScroll: true });
      }
      var state = mode === "play" || playIntent ? "pause" : pos >= TOTAL_SCROLL_VH - END_EPS ? "replay" : "play";
      if (state !== shownState) {
        shownState = state;
        var text = state === "pause" ? "Pause" : state === "replay" ? "Replay" : "Play";
        playBtn.dataset.state = state;
        playLabel.textContent = text;
        playBtn.setAttribute("aria-label", text + " story");
      }
    }
    function scheduleUi() {
      if (!uiRaf) uiRaf = window.requestAnimationFrame(updateUi);
    }

    playBtn.addEventListener("click", function () {
      if (mode === "play" || playIntent) cancel();
      else play();
    });
    prevBtn.addEventListener("click", function () {
      var pos = posVh();
      var target = null;
      for (var i = SEGMENTS.length - 1; i >= 0; i -= 1) if (SEGMENTS[i].sweet < pos - 0.05) { target = SEGMENTS[i].sweet; break; }
      if (target === null) target = SEGMENTS[0].sweet;
      playIntent = false;
      seek(target);
    });
    nextBtn.addEventListener("click", function () {
      var pos = posVh();
      var target = null;
      for (var i = 0; i < SEGMENTS.length; i += 1) if (SEGMENTS[i].sweet > pos + 0.05) { target = SEGMENTS[i].sweet; break; }
      if (target === null) target = SEGMENTS[SEGMENTS.length - 1].sweet;
      playIntent = false;
      seek(target);
    });
    for (var k = 0; k < steps.length; k += 1) {
      (function (index) {
        steps[index].addEventListener("click", function () {
          playIntent = false;
          seek(SEGMENTS[index].sweet);
        });
      })(k);
    }

    var inBar = function (target) { return !!(target && target.closest && target.closest("[data-story-controls]")); };
    var yieldNow = function () { twFinishAll(); if (mode !== "idle" || playIntent) cancel(); };
    window.addEventListener("wheel", yieldNow, { passive: true });
    window.addEventListener("touchstart", function (e) { if (!inBar(e.target)) yieldNow(); }, { passive: true });
    window.addEventListener("touchmove", function (e) { if (!inBar(e.target)) yieldNow(); }, { passive: true });
    window.addEventListener("keydown", function (e) {
      if (!SCROLL_KEYS[e.key]) return;
      if ((e.key === " " || e.key === "Spacebar") && e.target && e.target.closest && e.target.closest("button, a")) return;
      yieldNow();
    });
    window.addEventListener("mousedown", function (e) {
      if (e.clientX >= document.documentElement.clientWidth || e.clientY >= document.documentElement.clientHeight) yieldNow();
    });
    window.addEventListener("scroll", scheduleUi, { passive: true });
    window.addEventListener("resize", scheduleUi, { passive: true });

    tw.animate = function (id) { return mode === "play" || (mode === "seek" && seekBeat === id); };
    bar.hidden = false;
    updateUi();
    /* Mobile QA r4: "Replay story" always restarts from scroll 0, even when the theater was opened from Beat 6. */
    function replay() {
      if (anim) window.cancelAnimationFrame(anim);
      anim = 0;
      playIntent = true;
      if (posVh() < 0.002) { play(); return; }
      seek(0, play, REWIND_MS);
      scheduleUi();
    }
    return { play: play, replay: replay };
  }

  /* Header menu: Escape and outside taps close it. */
  var menu = document.querySelector("details.menu");
  if (menu) {
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && menu.open) { menu.open = false; var sm = menu.querySelector("summary"); if (sm) sm.focus(); }
    });
    document.addEventListener("click", function (e) { if (menu.open && !menu.contains(e.target)) menu.open = false; });
  }

  var runway = document.querySelector("[data-story-runway]");
  var stage = document.querySelector("[data-story-stage]");
  var frame = document.querySelector("[data-story-frame]");
  var canvas = frame && frame.querySelector("canvas");
  var progress = frame && frame.querySelector(".progress > span");
  if (!runway || !stage || !frame || !canvas || !progress) return;

  var intro = frame.querySelector("[data-intro]");
  var controlsApi = null;
  var beats = new Map();
  var nodes = frame.querySelectorAll(".beat[data-beat]");
  for (var n = 0; n < nodes.length; n += 1) beats.set(nodes[n].getAttribute("data-beat"), nodes[n]);

  twPrepare(beats);
  var theater = initTheater();
  var bar = frame.querySelector("[data-story-controls]");
  var root = document.documentElement;
  var mqOrient = window.matchMedia(STORY_MOBILE_MQ);
  var mqReduce = window.matchMedia(REDUCED_MOTION_MQ);
  var unmount = null;
  var mountedAs = "";
  var controlsReady = false;
  var lastProgress = 0;
  var everMounted = false;
  var vpKey = "";
  function viewportKey() { return window.innerWidth + "x" + window.innerHeight; }

  function storyProgress() {
    var travel = runway.offsetHeight - stage.offsetHeight;
    return travel <= 0 ? 0 : clamp(-runway.getBoundingClientRect().top / travel);
  }

  /* Every copy card must fit inside the frame, above the controls bar, and on phones in
     the top 60% so it leaves the action visible. If it cannot (large text, short or
     landscape screens), use the stacked fallback instead of clipping the copy. */
  function cardsFit() {
    var fh = frame.clientHeight;
    if (fh < 2) return true;
    var wasHidden = bar ? bar.hidden : true;
    if (bar) bar.hidden = false;
    var barTop = bar ? bar.offsetTop : fh;
    frame.style.setProperty("--bar-space", Math.max(0, fh - barTop) + "px");
    var limit = Math.min(mqOrient.matches ? fh * 0.6 : fh, barTop - 8);
    var ok = true;
    beats.forEach(function (node) {
      var card = node.querySelector(".card");
      if (!card) return;
      var top = node.offsetTop + card.offsetTop;
      if (top < 0 || top + card.offsetHeight > limit) ok = false;
    });
    if (intro) {
      var ic = intro.querySelector(".card");
      if (ic) {
        var itop = intro.offsetTop + ic.offsetTop;
        if (itop < 0 || itop + ic.offsetHeight > limit || ic.scrollWidth > ic.clientWidth + 1) ok = false;
      }
    }
    if (bar) bar.hidden = wasHidden;
    return ok;
  }

  function apply() {
    var wasMounted = !!unmount;
    root.classList.remove("story-fallback");
    var reduce = mqReduce.matches;
    var fits = reduce || cardsFit();
    if (!fits) root.classList.add("story-fallback");
    var want = !reduce && fits;
    var as = mqOrient.matches ? "mobile" : "desktop";
    if (unmount && (!want || as !== mountedAs)) {
      unmount();
      unmount = null;
      frame.classList.remove("painted");
      delete frame.dataset.drawn;
      var staticEl = document.querySelector(".static");
      if (!want && staticEl && lastProgress > 0 && lastProgress < 1) {
        window.scrollTo(0, Math.round(staticEl.getBoundingClientRect().top + window.scrollY));
      }
    }
    if (want && !unmount) {
      unmount = mount({ runway: runway, stage: stage, frame: frame, canvas: canvas, progress: progress, beats: beats, intro: intro });
      mountedAs = as;
      if (unmount) everMounted = true;
      if (unmount && bar && !controlsReady) { controlsApi = initControls(runway, stage, bar); controlsReady = true; }
      if (unmount && everMounted && lastProgress > 0) {
        var travel = runway.offsetHeight - stage.offsetHeight;
        window.scrollTo(0, Math.round(runway.getBoundingClientRect().top + window.scrollY + lastProgress * travel));
      }
    }
    if (bar) bar.hidden = !(unmount && controlsReady);
    vpKey = viewportKey();
  }

  function onChange() { apply(); }
  /* Remember story progress only while the viewport is unchanged, so a rotate restores the same beat. */
  window.addEventListener("scroll", function () { if (unmount && vpKey === viewportKey()) lastProgress = storyProgress(); }, { passive: true });
  var resizeTimer = 0;
  function onResize() { clearTimeout(resizeTimer); resizeTimer = setTimeout(apply, 150); }
  if (mqOrient.addEventListener) { mqOrient.addEventListener("change", onChange); mqReduce.addEventListener("change", onChange); }
  window.addEventListener("resize", onResize, { passive: true });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(apply, function () {});
  setTimeout(apply, 2600);
  apply();

  /* Intro actions: Watch starts Play; Skip glides past the story to the CTA section. */
  var watchBtn = frame.querySelector("[data-intro-watch]");
  var skipLinks = document.querySelectorAll("[data-intro-skip], .skip, .sc-skip");
  if (watchBtn) {
    watchBtn.addEventListener("click", function () {
      if (controlsApi) controlsApi.play();
    });
  }
  /* Mobile QA r3: every Skip link (intro, top, bar) moves focus past the story, not just the intro one. */
  for (var k = 0; k < skipLinks.length; k += 1) {
    skipLinks[k].addEventListener("click", function (e) {
      var target = document.getElementById("home-hero");
      if (!target) return;
      e.preventDefault();
      if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
      target.focus({ preventScroll: true });
      target.scrollIntoView({ behavior: mqReduce.matches ? "auto" : "smooth", block: "start" });
      if (history.replaceState) history.replaceState(null, "", "#home-hero");
    });
  }
})();
