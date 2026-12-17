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
  var FADE_RAMP = 0.08;
  var TOTAL_SCROLL_VH = 9;
  var FRAME_FIRST = 0;
  var FRAME_LAST = 180;

  /* Beats from story/manifest.json with hold and fade windows from PR #44. */
  var BEATS = [
    { id: "need", scrollVh: 1.25, desktop: { start: 0, end: 14 }, mobile: { start: 0, end: 18 }, hold: { kind: "start", vh: 0.5 }, fade: { "in": 0.1, out: 0.9 } },
    { id: "reach-out", scrollVh: 1.25, desktop: { start: 15, end: 46 }, mobile: { start: 19, end: 52 }, hold: { kind: "none" }, fade: { "in": 0.12, out: 0.9 } },
    { id: "response-scope", scrollVh: 1.5, desktop: { start: 47, end: 74 }, mobile: { start: 53, end: 78 }, hold: { kind: "end", vh: 0.4 }, fade: { "in": 0.08, out: 0.98 } },
    { id: "transition-portal", scrollVh: 0.75, desktop: { start: 75, end: 87 }, mobile: { start: 79, end: 99 }, hold: { kind: "none" }, fade: null },
    { id: "fast-build", scrollVh: 1.5, desktop: { start: 88, end: 132 }, mobile: { start: 100, end: 127 }, hold: { kind: "mid", vh: 0.35 }, fade: { "in": 0.12, out: 0.9 } },
    { id: "delivery", scrollVh: 1, desktop: { start: 133, end: 150 }, mobile: { start: 128, end: 150 }, hold: { kind: "none" }, fade: { "in": 0.5, out: 0.98 } },
    { id: "growth-win", scrollVh: 1.75, desktop: { start: 151, end: 180 }, mobile: { start: 151, end: 180 }, hold: { kind: "end", vh: 0.5 }, fade: { "in": 0.28, out: 1 } }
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

  function mount(m) {
    /* Reduced motion: stacked fallback, zero frame requests. */
    if (window.matchMedia(REDUCED_MOTION_MQ).matches) return function () {};

    /* Orientation is decided once, before any frame request. */
    var orientation = window.matchMedia(STORY_MOBILE_MQ).matches ? "mobile" : "desktop";

    var context = m.canvas.getContext("2d", { alpha: false });
    if (!context || typeof createImageBitmap !== "function") return function () {};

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
        } else {
          node.setAttribute("aria-hidden", "true");
          node.setAttribute("inert", "");
        }
      }
    }

    function prefetchAround(frame) {
      var s;
      requestIndex(frame, true);
      for (s = 1; s <= PREFETCH_AHEAD; s += 1) requestIndex(frame + s, false);
      for (s = 1; s <= PREFETCH_BEHIND; s += 1) requestIndex(frame - s, false);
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

  var runway = document.querySelector("[data-story-runway]");
  var stage = document.querySelector("[data-story-stage]");
  var frame = document.querySelector("[data-story-frame]");
  var canvas = frame && frame.querySelector("canvas");
  var progress = frame && frame.querySelector(".progress > span");
  if (!runway || !stage || !frame || !canvas || !progress) return;

  var beats = new Map();
  var nodes = frame.querySelectorAll(".beat[data-beat]");
  for (var n = 0; n < nodes.length; n += 1) beats.set(nodes[n].getAttribute("data-beat"), nodes[n]);

  mount({ runway: runway, stage: stage, frame: frame, canvas: canvas, progress: progress, beats: beats });
})();
