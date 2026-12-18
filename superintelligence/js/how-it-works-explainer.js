/* The Tribe Maker AI Training: How It Works (animated explainer, no presenter).
   One set of scenes drives both the interactive page and the MP4 renders.
   Layouts: "land" 1920x1080 stage, "port" 1080x1350 stage (phones, portrait MP4).
   Timing: seconds on the voiceover clock. Beats come from faster-whisper medium.en word
   timestamps (see the comments next to each beat). The timeline is a pure function of time,
   so seek(t) always draws the same frame (render and interactive stay identical). */
(function () {
  'use strict';

  var TOTAL = 64.5;

  /* ------------------------------------------------------------------ engine */
  var EASE = {
    lin: function (t) { return t; },
    out2: function (t) { return 1 - (1 - t) * (1 - t); },
    out3: function (t) { return 1 - Math.pow(1 - t, 3); },
    out4: function (t) { return 1 - Math.pow(1 - t, 4); },
    in2: function (t) { return t * t; },
    in3: function (t) { return t * t * t; },
    io2: function (t) { return t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; },
    io3: function (t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; },
    expo: function (t) { return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t); },
    back: function (t) { var c1 = 1.5, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
    backS: function (t) { var c1 = 0.9, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
    sine: function (t) { return -(Math.cos(Math.PI * t) - 1) / 2; }
  };
  var DEF = { o: 1, x: 0, y: 0, s: 1, sx: 1, sy: 1, r: 0, draw: 1, blur: 0, type: 1, num: 0 };
  var COLOR = { fill: 1, stroke: 1, color: 1, bg: 1, bc: 1 };
  function parseColor(c) {
    if (Array.isArray(c)) return c;
    if (c.charAt(0) === '#') {
      var h = c.slice(1); if (h.length === 3) h = h.replace(/./g, '$&$&');
      return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), 1];
    }
    var m = c.match(/[\d.]+/g).map(Number); return [m[0], m[1], m[2], m[3] == null ? 1 : m[3]];
  }
  function lerp(a, b, k) { return a + (b - a) * k; }

  function TL() { this.tracks = new Map(); this.scope = document; }
  TL.prototype.q = function (sel) {
    if (typeof sel === 'string') return Array.prototype.slice.call(this.scope.querySelectorAll(sel));
    if (sel && sel.nodeType) return [sel];
    return Array.prototype.slice.call(sel || []);
  };
  TL.prototype.add = function (el, p, a, b, t0, d, e) {
    var tr = this.tracks.get(el); if (!tr) { tr = {}; this.tracks.set(el, tr); }
    (tr[p] = tr[p] || []).push({ a: a, b: b, t0: t0, d: d, e: typeof e === 'function' ? e : (EASE[e] || EASE.out3) });
  };
  TL.prototype.init = function (sel, props) {
    this.q(sel).forEach(function (el, i) {
      el.__init = el.__init || {};
      for (var p in props) el.__init[p] = typeof props[p] === 'function' ? props[p](i, el) : props[p];
      var tr = this.tracks.get(el); if (!tr) this.tracks.set(el, {});
    }, this);
    return this;
  };
  TL.prototype._tw = function (sel, t0, d, from, to, e, stag) {
    var els = this.q(sel), self = this;
    els.forEach(function (el, i) {
      var st = t0 + (stag || 0) * i;
      var keys = {}; var k;
      for (k in (from || {})) keys[k] = 1;
      for (k in (to || {})) keys[k] = 1;
      for (k in keys) {
        var fv = from && k in from ? from[k] : undefined, tv = to && k in to ? to[k] : undefined;
        if (typeof fv === 'function') fv = fv(i, el);
        if (typeof tv === 'function') tv = tv(i, el);
        self.add(el, k, fv, tv, st, d, e);
      }
    });
    return this;
  };
  TL.prototype.to = function (sel, t0, d, props, e, stag) { return this._tw(sel, t0, d, null, props, e, stag); };
  TL.prototype.from = function (sel, t0, d, props, e, stag) { return this._tw(sel, t0, d, props, null, e, stag); };
  TL.prototype.fromTo = function (sel, t0, d, a, b, e, stag) { return this._tw(sel, t0, d, a, b, e, stag); };
  TL.prototype.set = function (sel, t0, props) { return this._tw(sel, t0, 0, null, props, 'lin', 0); };
  TL.prototype.finalize = function () {
    this.tracks.forEach(function (tr, el) {
      for (var p in tr) {
        var arr = tr[p];
        arr.sort(function (x, y) { return x.t0 - y.t0; });
        var prev = el.__init && p in el.__init ? el.__init[p] : DEF[p];
        if (prev === undefined && COLOR[p]) prev = arr[0].a !== undefined ? arr[0].a : arr[0].b;
        for (var i = 0; i < arr.length; i++) {
          var tw = arr[i];
          if (tw.a === undefined) tw.a = prev;
          if (tw.b === undefined) tw.b = prev;
          if (COLOR[p]) { tw.a = parseColor(tw.a); tw.b = parseColor(tw.b); }
          prev = tw.b;
        }
      }
    });
  };
  function valueAt(arr, t, p, el) {
    var tw = null;
    for (var i = 0; i < arr.length; i++) { if (arr[i].t0 <= t) tw = arr[i]; else break; }
    if (!tw) {
      if (el.__init && p in el.__init) return COLOR[p] ? parseColor(el.__init[p]) : el.__init[p];
      return arr[0].a;
    }
    if (tw.d <= 0 || t >= tw.t0 + tw.d) return tw.b;
    var k = tw.e((t - tw.t0) / tw.d);
    if (COLOR[p]) return [lerp(tw.a[0], tw.b[0], k), lerp(tw.a[1], tw.b[1], k), lerp(tw.a[2], tw.b[2], k), lerp(tw.a[3], tw.b[3], k)];
    return lerp(tw.a, tw.b, k);
  }
  function rgba(c) { return 'rgba(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ',' + (+c[3]).toFixed(3) + ')'; }
  TL.prototype.seek = function (t) {
    this.tracks.forEach(function (tr, el) {
      // Elements inside a scene only need updates while that scene can be seen (its root is hidden otherwise).
      if (el.__win && (t < el.__win[0] || t > el.__win[1])) return;
      var v = {}, p;
      if (el.__init) for (p in el.__init) v[p] = el.__init[p];
      for (p in tr) if (tr[p].length) v[p] = valueAt(tr[p], t, p, el);
      apply(el, v);
    });
  };
  function setIf(st, k, val) { if (st[k] !== val) st[k] = val; }
  function apply(el, v) {
    var st = el.style, hide = false;
    if ('o' in v) { setIf(st, 'opacity', String(Math.max(0, Math.min(1, v.o)).toFixed(4))); if (v.o <= 0.002) hide = true; }
    if ('x' in v || 'y' in v || 's' in v || 'sx' in v || 'sy' in v || 'r' in v) {
      if (!el.__o) {
        el.__o = 1;
        if (el instanceof SVGElement && el.tagName.toLowerCase() !== 'svg') {
          var co = getComputedStyle(el).transformOrigin;
          st.transformBox = 'fill-box';
          if (co === '0px 0px') st.transformOrigin = '50% 50%';
        }
      }
      var s = v.s == null ? 1 : v.s, sx = (v.sx == null ? 1 : v.sx) * s, sy = (v.sy == null ? 1 : v.sy) * s;
      setIf(st, 'transform', 'translate(' + (v.x || 0).toFixed(2) + 'px,' + (v.y || 0).toFixed(2) + 'px) rotate(' + (v.r || 0).toFixed(3) + 'deg) scale(' + sx.toFixed(4) + ',' + sy.toFixed(4) + ')');
    }
    if ('draw' in v) { setIf(st, 'strokeDashoffset', String((1 - v.draw).toFixed(4))); if (v.draw <= 0.001) hide = true; }
    if ('blur' in v) setIf(st, 'filter', v.blur > 0.05 ? 'blur(' + v.blur.toFixed(2) + 'px)' : '');
    if ('type' in v) {
      if (el.__full == null) el.__full = el.textContent;
      var n = Math.round(Math.max(0, Math.min(1, v.type)) * el.__full.length), txt = el.__full.slice(0, n);
      if (el.textContent !== txt) el.textContent = txt;
    }
    if ('num' in v) { var nt = String(Math.round(v.num)); if (el.textContent !== nt) el.textContent = nt; }
    if ('fill' in v) setIf(st, 'fill', rgba(v.fill));
    if ('stroke' in v) setIf(st, 'stroke', rgba(v.stroke));
    if ('color' in v) setIf(st, 'color', rgba(v.color));
    if ('bg' in v) setIf(st, 'backgroundColor', rgba(v.bg));
    if ('bc' in v) setIf(st, 'borderColor', rgba(v.bc));
    setIf(st, 'visibility', hide ? 'hidden' : '');
  }

  /* ----------------------------------------------------------------- helpers */
  var HONEY = '#ffaf00', CREAM = '#faf6ee', INK = '#131419';
  // Split text into word spans; <em>..</em> keeps its words inside one em.
  function words(html) {
    var out = '', inEm = false;
    html.split(/(<em>|<\/em>)/).forEach(function (part) {
      if (part === '<em>') { out += '<em>'; inEm = true; return; }
      if (part === '</em>') { out += '</em>'; inEm = false; return; }
      out += part.split(/(\s+)/).map(function (w) { return /^\s+$/.test(w) || !w ? w : '<span class="w">' + w + '</span>'; }).join('');
    });
    return out;
  }
  function hl(cls, html) { return '<h2 class="hl ' + cls + '">' + words(html) + '</h2>'; }
  function eb(cls, txt) { return '<p class="eb ' + cls + '">' + txt + '</p>'; }
  var P1 = ' pathLength="1"';
  // Feather-style icon paths (24x24 grid)
  var ICON = {
    wrench: 'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z',
    mail: 'M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z M22 6l-10 7L2 6',
    tag: 'M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z M7 7h.01',
    link: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71 M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71'
  };
  function spark(cx, cy, r, cls) {
    return '<path class="' + (cls || '') + '" d="M' + cx + ' ' + (cy - r) + ' C' + (cx + r * .12) + ' ' + (cy - r * .12) + ' ' + (cx + r * .12) + ' ' + (cy - r * .12) + ' ' + (cx + r) + ' ' + cy +
      ' C' + (cx + r * .12) + ' ' + (cy + r * .12) + ' ' + (cx + r * .12) + ' ' + (cy + r * .12) + ' ' + cx + ' ' + (cy + r) +
      ' C' + (cx - r * .12) + ' ' + (cy + r * .12) + ' ' + (cx - r * .12) + ' ' + (cy + r * .12) + ' ' + (cx - r) + ' ' + cy +
      ' C' + (cx - r * .12) + ' ' + (cy - r * .12) + ' ' + (cx - r * .12) + ' ' + (cy - r * .12) + ' ' + cx + ' ' + (cy - r) + 'Z"/>';
  }
  function person(cx, cy, k, cls) { // head + shoulders, no face
    return '<g class="' + (cls || '') + '"><circle cx="' + cx + '" cy="' + (cy - 16 * k) + '" r="' + (12 * k) + '"/><path d="M' + (cx - 22 * k) + ' ' + (cy + 24 * k) + ' C' + (cx - 22 * k) + ' ' + (cy + 4 * k) + ' ' + (cx - 12 * k) + ' ' + (cy) + ' ' + cx + ' ' + cy + ' C' + (cx + 12 * k) + ' ' + cy + ' ' + (cx + 22 * k) + ' ' + (cy + 4 * k) + ' ' + (cx + 22 * k) + ' ' + (cy + 24 * k) + '"/></g>';
  }
  function chair(x, y, cls) {
    return '<g class="seat ' + (cls || '') + '" transform="translate(' + x + ' ' + y + ')"><g class="si"><path class="sb" d="M-22 -34 h44 a6 6 0 0 1 6 6 v24 h-56 v-24 a6 6 0 0 1 6 -6z"/><rect class="sb" x="-32" y="-4" width="64" height="16" rx="5"/><path class="sl" d="M-24 12 v24 M24 12 v24"/></g></g>';
  }
  var LOGO = '<svg class="logo-svg" viewBox="0 0 607.18 607.18" aria-hidden="true"><path class="lg-arc" fill="#ffaf00" fill-rule="evenodd" d="M105.16,303.59c0-32.43,7.78-63.03,21.57-90.05l-86.88-60.39C14.49,197.48,0,248.84,0,303.59c0,167.670,135.92,303.59,303.59,303.59s303.59-135.92,303.59-303.59c0-54.75-14.49-106.1-39.85-150.44l-86.88,60.39c13.79,27.02,21.57,57.62,21.57,90.05,0,109.59-88.83,198.42-198.42,198.42s-198.42-88.83-198.42-198.42"/><path class="lg-t" fill="#ffffff" fill-rule="evenodd" d="M303.59,0C210.05,0,126.41,42.31,70.72,108.83l86.88,60.39c23.69-25.73,54.09-45.17,88.43-55.57v317.94c17.56,7.91,37.04,12.31,57.56,12.31s40-4.4,57.56-12.31V113.65c34.34,10.4,64.74,29.84,88.43,55.57l86.88-60.39C480.76,42.31,397.12,0,303.590,0Z"/></svg>';

  /* ------------------------------------------------------------------ scenes */
  // [id, start, end]. start = a beat before the first word of the line.
  var SC = [
    ['chat', 0, 6.45],          // "You've tried AI..." 0.00
    ['alone', 6.45, 8.8],       // "So you went back" 6.60
    ['method', 8.8, 12.95],     // "That's not a tool problem" 9.00
    ['founder', 12.95, 16.25],  // "Mike Montes" 13.26
    ['webinar', 16.25, 21.45],  // "In this two-hour live webinar" 16.50
    ['ring', 21.45, 25.85],     // "using the ten principles" 21.26-22.80
    ['business', 25.85, 28.5],  // "You start with your business" 26.04
    ['jobs', 28.5, 36.75],      // "Each principle gets a real job" 28.66
    ['finish', 36.75, 39.95],   // "AI prepares it" 37.04
    ['level', 39.95, 46.85],    // "This isn't AI 101" 40.18
    ['seats', 46.85, 53.1],     // "That's why seats are limited" 47.08
    ['apply', 53.1, 61.45],     // "Tap Apply for a seat" 53.34
    ['end', 61.45, 64.5]        // "We look forward to seeing you" 61.76
  ];

  var HTML = {}, BUILD = {};

  // 1. Chat: prompt typed, generic reply, "doesn't sound like us"
  HTML.chat = function () {
    return '<div class="kw"><div class="stack">' +
      hl('h1', 'You&rsquo;ve tried <em>AI.</em>') +
      hl('h2', '&ldquo;That doesn&rsquo;t sound like <em>us.</em>&rdquo;') +
      '</div></div>' +
      '<div class="art"><div class="dep"><svg viewBox="0 0 960 700">' +
      '<g class="win"><g filter="url(#xsh)"><rect class="cd" x="60" y="40" width="840" height="620" rx="28"/></g>' +
      '<line x1="60" y1="118" x2="900" y2="118" class="hair"/>' +
      '<circle cx="110" cy="79" r="9" class="dot"/><circle cx="142" cy="79" r="9" class="dot"/><circle cx="174" cy="79" r="9" class="dot"/>' +
      spark(848, 79, 18, 'honey-f') + '</g>' +
      '<g class="prompt"><rect x="220" y="152" width="640" height="100" rx="24" class="bub-me"/>' +
      '<text class="tx pt" x="254" y="216">Write a follow-up email.</text></g>' +
      '<g class="aiav"><circle cx="122" cy="330" r="34" class="av"/>' + spark(122, 330, 18, 'honey-f') + '</g>' +
      '<g class="reply"><rect x="180" y="290" width="680" height="300" rx="24" class="bub-ai"/>' +
      '<text class="tx rp" x="214" y="360">Hope this finds you well!</text>' +
      '<rect class="bar" x="214" y="398" width="600" height="22" rx="11"/>' +
      '<rect class="bar" x="214" y="446" width="540" height="22" rx="11"/>' +
      '<rect class="bar" x="214" y="494" width="610" height="22" rx="11"/>' +
      '<rect class="bar" x="214" y="542" width="380" height="22" rx="11"/></g>' +
      '<g class="strikes">' +
      '<line class="ln-h sk"' + P1 + ' x1="206" y1="346" x2="760" y2="346"/>' +
      '<line class="ln-h sk"' + P1 + ' x1="206" y1="409" x2="822" y2="409"/>' +
      '<line class="ln-h sk"' + P1 + ' x1="206" y1="457" x2="762" y2="457"/>' +
      '<line class="ln-h sk"' + P1 + ' x1="206" y1="505" x2="832" y2="505"/>' +
      '<line class="ln-h sk"' + P1 + ' x1="206" y1="553" x2="602" y2="553"/></g>' +
      '<g class="stamp"><g transform="translate(640 600) rotate(-7)"><rect x="-205" y="-52" width="410" height="104" rx="14" class="stp"/><rect x="-195" y="-42" width="390" height="84" rx="9" class="stp2"/>' +
      '<text class="stx" x="0" y="15" text-anchor="middle">NOT OUR VOICE</text></g></g>' +
      '</svg></div></div>';
  };
  BUILD.chat = function (T, s) {
    T.from('.h1 .w', 0.05, .8, { o: 0, y: 40, blur: 10 }, 'out3', .08);
    T.from('.win', 0.15, .9, { o: 0, y: 50, s: .96 }, 'out3');
    // "You typed a prompt" 1.58-2.50
    T.from('.prompt', 1.5, .45, { o: 0, x: 30, s: .94 }, 'back');
    T.fromTo('.pt', 1.62, .95, { type: 0 }, { type: 1 }, 'lin');
    T.to('.prompt', 2.62, .25, { y: -6 }, 'out2').to('.prompt', 2.87, .3, { y: 0 }, 'io2');
    // "read what came back" 2.84-3.70
    T.from('.aiav', 2.84, .5, { o: 0, s: .3 }, 'back');
    T.from('.reply', 2.92, .5, { o: 0, y: 24 }, 'out3');
    T.fromTo('.rp', 3.02, .6, { type: 0 }, { type: 1 }, 'lin');
    T.from('.reply .bar', 3.5, .45, { sx: 0 }, 'out3', .12);
    // "and thought, that doesn't sound like us" 3.96-6.30
    T.to('.h1', 4.45, .35, { o: 0, y: -24 }, 'in2');
    T.from('.h2 .w', 4.74, .7, { o: 0, y: 40, blur: 10 }, 'out3', .09);
    T.fromTo('.sk', 4.92, .32, { draw: 0 }, { draw: 1 }, 'io2', .07);
    T.to('.reply', 5.0, .5, { o: .55 }, 'out2');
    T.from('.stamp', 5.36, .45, { o: 0, s: 1.5, r: 8 }, 'back');
  };

  // 2. Back to doing it yourself
  HTML.alone = function () {
    var papers = '';
    for (var i = 0; i < 6; i++) papers += '<rect class="paper" x="' + (640 + (i % 2) * 6) + '" y="' + (408 - i * 17) + '" width="130" height="13" rx="3"/>';
    var ticks = '';
    for (var j = 0; j < 12; j++) { var a = j * Math.PI / 6; ticks += '<line class="tick" x1="' + (800 + Math.cos(a) * 52).toFixed(1) + '" y1="' + (170 + Math.sin(a) * 52).toFixed(1) + '" x2="' + (800 + Math.cos(a) * 60).toFixed(1) + '" y2="' + (170 + Math.sin(a) * 60).toFixed(1) + '"/>'; }
    return '<div class="kw"><div class="stack">' + hl('h1', 'Back to doing it <em>yourself.</em>') + '</div></div>' +
      '<div class="art"><div class="dep"><svg viewBox="0 0 960 700">' +
      '<g class="ghost"><rect x="70" y="60" width="250" height="160" rx="20" class="gh"/>' + spark(195, 140, 22, 'gh-f') + '</g>' +
      '<line class="ln dimln floor"' + P1 + ' x1="70" y1="612" x2="890" y2="612"/>' +
      '<g class="chair"><path class="ln"' + P1 + ' d="M172 360 C166 400 168 440 176 482 H320 M200 482 L186 612 M300 482 L314 612"/></g>' +
      '<g class="desk"><path class="ln"' + P1 + ' d="M340 430 H820 M372 430 V612 M788 430 V612"/></g>' +
      '<g class="laptop"><rect x="440" y="316" width="170" height="108" rx="10" class="scr"/><path class="ln"' + P1 + ' d="M420 428 H632"/></g>' +
      '<g class="who"><circle cx="248" cy="282" r="38" class="body"/><path class="body" d="M204 474 C196 404 206 352 248 336 C292 346 312 384 318 474 Z"/>' +
      '<path class="ln"' + P1 + ' d="M286 372 C320 404 360 418 432 420"/><path class="ln"' + P1 + ' d="M306 476 H396 V604"/></g>' +
      '<g class="papers">' + papers + '</g>' +
      '<g class="clock"><circle cx="800" cy="170" r="64" class="clk"/>' + ticks +
      '<line class="hand hh" x1="800" y1="170" x2="800" y2="136"/><line class="hand mh" x1="800" y1="170" x2="836" y2="170"/><circle cx="800" cy="170" r="6" class="honey-f"/></g>' +
      '</svg></div></div>';
  };
  BUILD.alone = function (T, s) {
    T.from('.h1 .w', 6.6, .75, { o: 0, y: 40, blur: 10 }, 'out3', .07);
    T.fromTo('.ghost', 6.45, 1.2, { o: .9, x: 0 }, { o: 0, x: -120 }, 'io2');
    T.fromTo('.floor', 6.5, .8, { draw: 0 }, { draw: 1 }, 'out3');
    T.from('.desk, .chair', 6.55, .7, { o: 0, y: 30 }, 'out3', .06);
    T.from('.who', 6.65, .7, { o: 0, y: 30 }, 'out3');
    T.from('.laptop', 6.8, .6, { o: 0, y: 20 }, 'out3');
    // "doing it yourself" 7.62-8.44: the pile grows
    T.from('.paper', 7.0, .38, { o: 0, y: -140 }, 'out3', .22);
    T.from('.clock', 6.7, .6, { o: 0, s: .6 }, 'back');
    T.fromTo('.mh', 6.8, 2.0, { r: 0 }, { r: 720 }, 'io2');
    T.fromTo('.hh', 6.8, 2.0, { r: 0 }, { r: 60 }, 'io2');
  };

  // 3. Tool problem vs method problem
  HTML.method = function () {
    return '<div class="pnl pa"><svg class="ico" viewBox="0 0 24 24"><path class="ic"' + P1 + ' d="' + ICON.wrench + '"/></svg>' +
      '<div class="pt"><span class="big">Tool</span><span class="sm">problem</span></div>' +
      '<svg class="x" viewBox="0 0 100 100" preserveAspectRatio="none"><line class="xl"' + P1 + ' x1="6" y1="94" x2="94" y2="6"/></svg></div>' +
      '<div class="vs">not</div>' +
      '<div class="pnl pb"><svg class="ico" viewBox="0 0 240 240"><path class="mp"' + P1 + ' d="M40 190 C 96 190, 76 120, 120 120 S 150 50, 200 50"/>' +
      '<circle class="mn" cx="40" cy="190" r="18"/><circle class="mn" cx="120" cy="120" r="18"/><circle class="mn" cx="200" cy="50" r="18"/></svg>' +
      '<div class="pt"><span class="big"><em>Method</em></span><span class="sm">problem</span></div></div>';
  };
  BUILD.method = function (T, s) {
    T.from('.pa', 8.9, .7, { o: 0, y: 40 }, 'out3');
    T.fromTo('.pa .ic', 9.0, .9, { draw: 0 }, { draw: 1 }, 'io2');
    T.from('.pa .big', 9.62, .5, { o: 0, y: 20 }, 'out3');
    T.from('.pa .sm', 9.86, .5, { o: 0, y: 14 }, 'out3');
    T.from('.vs', 10.2, .4, { o: 0, s: .6 }, 'back');
    // "not a tool problem" -> strike, dim
    T.fromTo('.pa .xl', 10.1, .35, { draw: 0 }, { draw: 1 }, 'io2');
    T.to('.pa', 10.4, .6, { o: .38, s: .96 }, 'out3');
    // "it's a method problem" 10.50-11.94
    T.from('.pb', 10.5, .7, { o: 0, y: 40 }, 'out3');
    T.fromTo('.pb .mp', 10.95, .8, { draw: 0 }, { draw: 1 }, 'io2');
    T.from('.pb .mn', 10.95, .45, { o: 0, s: 0 }, 'back', .2);
    T.from('.pb .big', 11.16, .55, { o: 0, y: 20 }, 'out3');
    T.from('.pb .sm', 11.4, .5, { o: 0, y: 14 }, 'out3');
    T.fromTo('.pb', 11.4, .6, { bc: 'rgba(250,246,238,0.14)' }, { bc: '#ffaf00' }, 'out2');
    T.to('.pb', 11.4, .8, { s: 1.03 }, 'out3');
  };

  // 4. Founder
  HTML.founder = function () {
    var name = 'Mike Montes'.split('').map(function (c) { return c === ' ' ? '<span class="sp"> </span>' : '<span class="ch">' + c + '</span>'; }).join('');
    return '<svg class="rings" viewBox="0 0 1200 1200"><circle class="rg" cx="600" cy="600" r="300"/><circle class="rg" cx="600" cy="600" r="420"/><circle class="rg" cx="600" cy="600" r="540"/>' +
      '<circle class="rarc"' + P1 + ' cx="600" cy="600" r="420" transform="rotate(150 600 600)"/></svg>' +
      '<div class="fd"><div class="flogo">' + LOGO + '</div><h2 class="nm"><span class="mask">' + name + '</span></h2>' +
      '<div class="rule"></div><p class="role">Founder, The Tribe Maker</p></div>';
  };
  BUILD.founder = function (T, s) {
    T.from('.rg', 12.95, 1.4, { o: 0, s: .8 }, 'out3', .12);
    T.fromTo('.rarc', 13.3, 1.8, { draw: 0 }, { draw: .42 }, 'io3');
    T.fromTo('.rings', 12.95, 3.3, { r: -6 }, { r: 6 }, 'lin');
    // "Mike Montes" 13.26-13.96
    T.from('.ch', 13.2, .7, { y: 120, o: 0 }, 'out4', .035);
    // "founder" 14.42
    T.from('.rule', 14.3, .7, { sx: 0 }, 'io3');
    T.from('.role', 14.42, .7, { o: 0, y: 20 }, 'out3');
    // "The Tribe Maker" 15.02-15.76
    T.from('.flogo', 14.95, .8, { o: 0, s: .7 }, 'back');
    T.from('.flogo .lg-arc', 14.95, 1.0, { r: -120 }, 'out4');
    T.from('.flogo .lg-t', 15.1, .7, { y: -80, o: 0 }, 'out3');
  };

  // 5. Live 2-hour webinar -> AI to work on real growth
  HTML.webinar = function () {
    return '<div class="kw">' + eb('e1', 'Live webinar') + '<div class="stack">' +
      hl('h1', 'Two hours, <em>live.</em>') + hl('h2', 'AI at work on <em>real growth.</em>') + '</div></div>' +
      '<div class="art"><div class="dep"><svg viewBox="0 0 960 700">' +
      '<g class="win"><g filter="url(#xsh)"><rect class="cd" x="40" y="40" width="880" height="580" rx="28"/></g><line x1="40" y1="122" x2="920" y2="122" class="hair"/></g>' +
      '<g class="live"><rect x="76" y="54" width="180" height="54" rx="27" class="pill"/><circle class="lpulse" cx="108" cy="81" r="10"/><circle cx="108" cy="81" r="10" class="honey-f"/>' +
      '<text x="130" y="94" class="livet">LIVE</text></g>' +
      '<g class="ph1"><circle cx="270" cy="372" r="150" class="trk"/><circle class="prog"' + P1 + ' cx="270" cy="372" r="150" transform="rotate(-90 270 372)"/>' +
      '<text class="bign" x="270" y="410" text-anchor="middle">2</text><text class="unit" x="270" y="470" text-anchor="middle">hours</text>' +
      '<g class="cal"><rect x="500" y="190" width="380" height="330" rx="22" class="calr"/><path d="M500 212 a22 22 0 0 1 22 -22 h336 a22 22 0 0 1 22 22 v48 h-380z" class="honey-f"/>' +
      '<text x="690" y="238" text-anchor="middle" class="calw">WEDNESDAY</text><text x="690" y="378" text-anchor="middle" class="cald">Oct 21</text>' +
      '<text x="690" y="460" text-anchor="middle" class="calt">11:00 AM CT</text></g></g>' +
      '<g class="ph2"><line class="gl" x1="110" y1="540" x2="870" y2="540"/><line class="gl2" x1="110" y1="440" x2="870" y2="440"/><line class="gl2" x1="110" y1="340" x2="870" y2="340"/><line class="gl2" x1="110" y1="240" x2="870" y2="240"/>' +
      '<path class="area" d="M120 520 C 300 512, 380 452, 480 410 S 700 280, 840 238 L840 540 L120 540 Z"/>' +
      '<path class="curve"' + P1 + ' d="M120 520 C 300 512, 380 452, 480 410 S 700 280, 840 238"/>' +
      '<circle class="epulse" cx="840" cy="238" r="14"/><circle class="edot honey-f" cx="840" cy="238" r="14"/>' +
      '<text class="glbl" x="812" y="200" text-anchor="end">Growth</text>' +
      '<g class="gear"><g class="gspin"><path class="gearp" d="' + gearPath(210, 250, 62, 46, 10) + '"/></g><text x="210" y="264" text-anchor="middle" class="gai">AI</text></g>' +
      '</g></svg></div></div>';
  };
  function gearPath(cx, cy, ro, ri, n) {
    var d = '', step = Math.PI * 2 / n;
    for (var i = 0; i < n; i++) {
      var a = i * step;
      var pts = [[ri, a - step * .5], [ri, a - step * .28], [ro, a - step * .18], [ro, a + step * .18], [ri, a + step * .28]];
      pts.forEach(function (p, j) { d += (i === 0 && j === 0 ? 'M' : 'L') + (cx + Math.cos(p[1]) * p[0]).toFixed(1) + ' ' + (cy + Math.sin(p[1]) * p[0]).toFixed(1) + ' '; });
    }
    return d + 'Z';
  }
  BUILD.webinar = function (T, s) {
    T.from('.win', 16.3, .8, { o: 0, y: 50, s: .96 }, 'out3');
    T.from('.e1', 16.45, .6, { o: 0, y: 16 }, 'out3');
    T.from('.h1 .w', 16.6, .7, { o: 0, y: 40, blur: 10 }, 'out3', .09);
    // "two-hour" ~16.6-17.1: the 2-hour ring sweeps
    T.from('.trk, .bign, .unit', 16.55, .6, { o: 0 }, 'out2');
    T.fromTo('.prog', 16.7, 1.5, { draw: 0 }, { draw: 1 }, 'io3');
    T.from('.bign', 16.7, .7, { y: 30 }, 'out3');
    // "live" 17.18
    T.from('.live', 17.1, .5, { o: 0, s: .6 }, 'back');
    for (var k = 0; k < 4; k++) T.fromTo('.lpulse', 17.4 + k * 1.0, .95, { s: 1, o: .7 }, { s: 2.6, o: 0 }, 'out2');
    T.from('.cal', 17.6, .7, { o: 0, x: 40 }, 'out3');
    // "he'll show you how to put AI to work on real growth" 18.30-21.26
    T.to('.ph1', 19.1, .45, { o: 0, y: -24 }, 'in2');
    T.to('.h1', 19.1, .35, { o: 0, y: -24 }, 'in2');
    T.from('.h2 .w', 19.3, .7, { o: 0, y: 40, blur: 10 }, 'out3', .08);
    T.from('.gl, .gl2', 19.35, .6, { o: 0 }, 'out2', .06);
    T.from('.gear', 19.34, .55, { o: 0, s: .4 }, 'back');
    T.fromTo('.gspin', 19.34, 2.2, { r: 0 }, { r: 200 }, 'out2');
    T.fromTo('.curve', 20.3, 1.1, { draw: 0 }, { draw: 1 }, 'io2');
    T.from('.area', 20.8, .7, { o: 0 }, 'out2');
    T.from('.edot', 21.25, .4, { o: 0, s: 0 }, 'back');
    T.fromTo('.epulse', 21.3, .7, { s: 1, o: .7 }, { s: 2.6, o: 0 }, 'out2');
    T.from('.glbl', 21.2, .45, { o: 0, y: 16 }, 'out3');
  };

  // 6. Ten principles ring, Breakthrough to Impact
  HTML.ring = function () {
    var nodes = '';
    for (var i = 0; i < 10; i++) {
      var a = -Math.PI / 2 + i * Math.PI / 5, x = (480 + Math.cos(a) * 262).toFixed(1), y = (350 + Math.sin(a) * 262).toFixed(1);
      nodes += '<g transform="translate(' + x + ' ' + y + ')"><g class="nd"><circle r="40" class="nb"/><circle r="40" class="nf"/><text y="13" text-anchor="middle" class="nn">' + (i + 1) + '</text></g></g>';
    }
    return '<div class="kw">' + eb('e1', 'The Tribe Maker method') + '<div class="stack">' + hl('h1', 'Breakthrough <em>to Impact</em>') + '</div></div>' +
      '<div class="art"><div class="dep"><svg viewBox="0 0 960 700">' +
      '<circle cx="480" cy="350" r="262" class="trk2"/><circle class="rprog"' + P1 + ' cx="480" cy="350" r="262" transform="rotate(-90 480 350)"/>' +
      '<circle cx="480" cy="350" r="170" class="inner"/>' +
      '<text class="ten" x="480" y="378" text-anchor="middle">0</text><text class="tenl" x="480" y="440" text-anchor="middle">principles</text>' +
      '<g class="nodes">' + nodes + '</g></svg></div></div>';
  };
  BUILD.ring = function (T, s) {
    T.from('.trk2, .inner', 21.5, .8, { o: 0, s: .85 }, 'out3');
    T.from('.nd', 21.55, .5, { o: 0, s: .4 }, 'back', .04);
    T.from('.ten, .tenl', 21.7, .6, { o: 0, y: 20 }, 'out3');
    // "the 10 principles" 22.12-22.80: nodes fill one by one
    T.fromTo('.rprog', 22.05, 1.35, { draw: 0 }, { draw: 1 }, 'lin');
    T.from('.nf', 22.1, .35, { o: 0, s: .3 }, 'back', .135);
    T.fromTo('.nn', 22.1, .25, { fill: CREAM }, { fill: INK }, 'out2', .135);
    T.fromTo('.ten', 22.05, 1.4, { num: 0 }, { num: 10 }, 'lin');
    // "from The Tribe Maker's" 23.18
    T.from('.e1', 23.15, .6, { o: 0, y: 16 }, 'out3');
    // "Breakthrough to Impact" 24.24-25.20
    T.from('.h1 .w', 24.2, .75, { o: 0, y: 44, blur: 10 }, 'out3', .2);
    T.fromTo('.nodes', 21.5, 4.4, { r: -4 }, { r: 8 }, 'lin');
    // "method" 25.20: nodes pulse once in sequence
    T.to('.nd', 25.1, .18, { s: 1.12 }, 'out2', .025).to('.nd', 25.28, .3, { s: 1 }, 'io2', .025);
  };

  // 7. Business first, software second
  HTML.business = function () {
    return '<div class="kw"><div class="stack">' + hl('h1', 'Start with your <em>business.</em>') + '</div>' +
      '<p class="sub s2">Not the software.</p></div>' +
      '<div class="art"><div class="dep"><svg viewBox="0 0 960 700">' +
      '<g class="bz"><g filter="url(#xsh)"><rect class="cd bzc" x="50" y="110" width="440" height="500" rx="28"/></g>' +
      '<path class="ln"' + P1 + ' d="M150 262 L178 196 H362 L390 262"/>' +
      '<path class="ln"' + P1 + ' d="M150 262 q30 38 60 0 q30 38 60 0 q30 38 60 0 q30 38 60 0"/>' +
      '<path class="ln"' + P1 + ' d="M166 290 V470 H374 V290"/><path class="ln-h"' + P1 + ' d="M240 470 V390 H300 V470"/><rect class="ln"' + P1 + ' x="318" y="318" width="38" height="46" rx="4"/><rect class="ln"' + P1 + ' x="184" y="318" width="38" height="46" rx="4"/>' +
      '<text class="lbl" x="270" y="560" text-anchor="middle">Your business</text>' +
      '<g class="b1"><circle cx="70" cy="130" r="36" class="honey-f"/><text x="70" y="145" text-anchor="middle" class="bn">1</text></g></g>' +
      '<g class="arrow"><path class="ln-h"' + P1 + ' d="M508 360 H572 M552 340 L574 360 L552 380"/></g>' +
      '<g class="sw"><rect class="cd" x="600" y="210" width="310" height="300" rx="22"/><line x1="600" y1="262" x2="910" y2="262" class="hair"/>' +
      '<circle cx="628" cy="236" r="7" class="dot"/><circle cx="652" cy="236" r="7" class="dot"/><circle cx="676" cy="236" r="7" class="dot"/>' +
      '<line class="sl" x1="636" y1="310" x2="874" y2="310"/><circle class="knob" cx="700" cy="310" r="11"/>' +
      '<line class="sl" x1="636" y1="354" x2="874" y2="354"/><circle class="knob" cx="820" cy="354" r="11"/>' +
      '<line class="sl" x1="636" y1="398" x2="874" y2="398"/><circle class="knob" cx="760" cy="398" r="11"/>' +
      '<text class="lbl2" x="755" y="470" text-anchor="middle">Software</text>' +
      '<g class="b2"><circle cx="612" cy="222" r="30" class="b2c"/><text x="612" y="235" text-anchor="middle" class="bn2">2</text></g></g>' +
      '</svg></div></div>';
  };
  BUILD.business = function (T, s) {
    // "You start with your business" 26.04-27.46
    T.from('.h1 .w', 26.0, .7, { o: 0, y: 40, blur: 10 }, 'out3', .08);
    T.from('.bz', 26.0, .7, { o: 0, y: 40, s: .94 }, 'out3');
    T.fromTo('.bz .ln, .bz .ln-h', 26.15, .8, { draw: 0 }, { draw: 1 }, 'io2', .07);
    T.from('.bz .lbl', 26.9, .5, { o: 0, y: 14 }, 'out3');
    T.from('.b1', 26.6, .5, { o: 0, s: 0 }, 'back');
    // "not the software" 27.74-28.66
    T.from('.s2', 27.74, .6, { o: 0, y: 20 }, 'out3');
    T.from('.sw', 27.74, .6, { o: 0, x: 60 }, 'out3');
    T.to('.sw', 28.1, .5, { o: .6, s: .94 }, 'out2');
    T.fromTo('.arrow .ln-h', 27.95, .5, { draw: 0 }, { draw: 1 }, 'io2');
    T.from('.b2', 28.1, .45, { o: 0, s: 0 }, 'back');
    T.to('.bz', 27.95, .6, { y: -10 }, 'out3');
    T.fromTo('.bzc', 27.95, .6, { stroke: 'rgba(250,246,238,0.14)' }, { stroke: '#ffaf00' }, 'out2');
  };

  // 8. Each principle gets a real job: follow-up, offer, plan your team can run
  HTML.jobs = function () {
    var dots = '';
    for (var i = 0; i < 10; i++) { var a = -Math.PI / 2 + i * Math.PI / 5; dots += '<circle class="md' + (i === 0 ? ' mdh' : '') + '" cx="' + (130 + Math.cos(a) * 76).toFixed(1) + '" cy="' + (350 + Math.sin(a) * 76).toFixed(1) + '" r="9"/>'; }
    var card = function (y, cls, icon, label) {
      return '<g class="job ' + cls + '"><rect class="slot" x="380" y="' + y + '" width="530" height="160" rx="24"/>' +
        '<g class="jc"><g filter="url(#xsh)"><rect class="cd jr" x="380" y="' + y + '" width="530" height="160" rx="24"/></g>' +
        '<g transform="translate(412 ' + (y + 40) + ') scale(3.33)">' + icon + '</g>' +
        '<text class="lbl" x="522" y="' + (y + 96) + '">' + label + '</text></g></g>';
    };
    var check = '<path class="ic" d="M4 5h2 M4 12h2 M4 19h2"/><path class="ic" d="M10 5h11 M10 12h11 M10 19h11"/>';
    return '<div class="kw"><div class="stack">' + hl('h1', 'Each principle gets a <em>real job.</em>') + '</div></div>' +
      '<div class="art"><div class="dep"><svg viewBox="0 0 960 700">' +
      '<g class="pr"><circle cx="130" cy="350" r="48" class="honey-f pc"/><text x="130" y="365" text-anchor="middle" class="bn">1</text>' + dots + '</g>' +
      '<path class="br ln"' + P1 + ' d="M214 350 C 300 350, 290 130, 380 130"/><path class="br ln"' + P1 + ' d="M214 350 H380"/><path class="br ln"' + P1 + ' d="M214 350 C 300 350, 290 570, 380 570"/>' +
      card(50, 'j1', '<path class="ic" d="' + ICON.mail + '"/>', 'Follow-up') +
      card(270, 'j2', '<path class="ic" d="' + ICON.tag + '"/>', 'Offer') +
      card(490, 'j3', check, 'Plan') +
      '<g class="pok"><circle cx="906" cy="494" r="30" class="honey-f"/><path class="tk"' + P1 + ' d="M892 494 l10 10 l18 -20"/></g>' +
      '<g class="team">' + person(724, 564, 1.5, 'pp') + person(784, 558, 1.7, 'pp') + person(844, 564, 1.5, 'pp') + '</g>' +
      '</svg></div></div>';
  };
  BUILD.jobs = function (T, s) {
    T.from('.pr .pc, .pr .bn', 28.6, .55, { o: 0, s: .3 }, 'back');
    T.from('.md', 28.7, .35, { o: 0, s: 0 }, 'back', .045);
    // "Each principle gets a real job" 28.66-30.98
    T.from('.h1 .w', 28.75, .7, { o: 0, y: 40, blur: 10 }, 'out3', .07);
    T.fromTo('.mdh', 29.4, .4, { fill: 'rgba(250,246,238,0.35)' }, { fill: HONEY }, 'out2');
    T.to('.mdh', 29.4, .3, { s: 1.6 }, 'back');
    T.fromTo('.br', 30.3, .6, { draw: 0 }, { draw: 1 }, 'io2', .1);
    T.from('.slot', 30.6, .4, { o: 0, x: -20 }, 'out3', .1);
    // "like a follow-up" 32.74, "an offer" 33.46, "or a plan" 34.68
    T.from('.j1 .jc', 32.7, .55, { o: 0, x: -30 }, 'out3');
    T.from('.j2 .jc', 33.42, .55, { o: 0, x: -30 }, 'out3');
    T.from('.j3 .jc', 34.62, .55, { o: 0, x: -30 }, 'out3');
    // "your team" 35.04
    T.from('.pp', 35.0, .45, { o: 0, y: 16 }, 'back', .09);
    // "can actually run" 35.52-36.44
    T.from('.pok', 35.85, .45, { o: 0, s: 0 }, 'back');
    T.fromTo('.tk', 36.0, .3, { draw: 0 }, { draw: 1 }, 'out2');
    T.fromTo('.j3 .jr', 36.0, .5, { stroke: 'rgba(250,246,238,0.14)' }, { stroke: '#ffaf00' }, 'out2');
  };

  // 9. AI prepares it. You finish it.
  HTML.finish = function () {
    var dl = '', sl = '', ws = [330, 350, 300, 340, 260, 320];
    for (var i = 0; i < 6; i++) {
      var y = 200 + i * 52;
      dl += '<line class="dash" x1="310" y1="' + y + '" x2="' + (310 + ws[i]) + '" y2="' + y + '"/>';
      sl += '<line class="solid" x1="310" y1="' + y + '" x2="' + (310 + ws[i]) + '" y2="' + y + '"/>';
    }
    return '<div class="kw"><div class="stack2">' + hl('h1', 'AI prepares it.') + hl('h2', '<em>You finish it.</em>') + '</div></div>' +
      '<div class="art"><div class="dep"><svg viewBox="0 0 960 700">' +
      '<g class="aichip"><rect x="40" y="150" width="170" height="84" rx="42" class="pill"/>' + spark(88, 192, 18, 'honey-f') + '<text x="150" y="206" text-anchor="middle" class="gai">AI</text>' +
      '<line class="conn" x1="214" y1="192" x2="262" y2="192"/></g>' +
      '<g transform="rotate(-2.5 480 350)"><g class="doc"><g filter="url(#xsh)"><rect class="cd" x="270" y="60" width="420" height="580" rx="24"/></g>' +
      '<rect x="310" y="112" width="200" height="26" rx="13" class="ttl"/>' + dl + sl +
      '<path class="sig"' + P1 + ' d="M318 590 c18 -36 30 -40 36 -14 c6 26 16 26 32 -8 c14 -30 24 -26 28 2 c4 22 16 18 30 -6 c10 -16 20 -14 26 4 l60 0"/></g></g>' +
      '<g class="pen"><g transform="translate(0 0) rotate(38)"><path class="penb" d="M-10 -120 h20 v96 l-10 22 l-10 -22 z"/><path class="pent" d="M-10 -24 l10 22 l10 -22"/></g></g>' +
      '<g class="okb"><circle cx="690" cy="72" r="42" class="honey-f"/><path class="okc"' + P1 + ' d="M670 72 l14 14 l26 -28"/></g>' +
      '</svg></div></div>';
  };
  BUILD.finish = function (T, s) {
    // "AI prepares it" 37.04-38.16
    T.from('.doc', 36.8, .7, { o: 0, y: 40 }, 'out3');
    T.from('.h1 .w', 37.0, .7, { o: 0, y: 40, blur: 10 }, 'out3', .1);
    T.from('.aichip', 37.0, .5, { o: 0, x: -30 }, 'back');
    T.from('.dash', 37.25, .35, { sx: 0 }, 'out2', .13);
    // "You finish it" 38.56-39.72
    T.from('.h2 .w', 38.5, .7, { o: 0, y: 40, blur: 10 }, 'out3', .1);
    T.from('.solid', 38.62, .35, { sx: 0 }, 'io2', .09);
    T.from('.pen', 38.55, .35, { o: 0 }, 'out2');
    T.fromTo('.pen', 38.55, .4, { x: 520, y: 420 }, { x: 318, y: 590 }, 'out3');
    T.to('.pen', 38.95, .6, { x: 560 }, 'io2');
    T.to('.pen', 38.95, .15, { y: 570 }, 'io2').to('.pen', 39.1, .15, { y: 594 }, 'io2').to('.pen', 39.25, .15, { y: 574 }, 'io2').to('.pen', 39.4, .15, { y: 590 }, 'io2');
    T.to('.pen', 39.6, .3, { o: 0, x: 620, y: 560 }, 'in2');
    T.fromTo('.sig', 38.95, .65, { draw: 0 }, { draw: 1 }, 'io2');
    T.to('.aichip', 38.6, .5, { o: .45 }, 'out2');
    T.from('.okb', 39.45, .45, { o: 0, s: 0 }, 'back');
    T.fromTo('.okc', 39.6, .3, { draw: 0 }, { draw: 1 }, 'out2');
  };

  // 10. Not AI 101: for owners already using AI, ready for growth
  HTML.level = function () {
    return '<div class="kw"><div class="stack">' + hl('h1', 'This isn&rsquo;t <em>AI 101.</em>') + hl('h2', 'For owners already using AI.') + hl('h3', 'Ready to use it for <em>growth.</em>') + '</div></div>' +
      '<div class="art"><div class="dep"><svg viewBox="0 0 960 700">' +
      '<g class="c101"><g filter="url(#xsh)"><rect class="cd" x="220" y="170" width="520" height="280" rx="30"/></g><text class="t101" x="480" y="362" text-anchor="middle">AI 101</text>' +
      '<line class="k101"' + P1 + ' x1="190" y1="410" x2="770" y2="210"/></g>' +
      '<g class="lv"><line class="trk3" x1="100" y1="560" x2="870" y2="560"/>' +
      '<circle cx="140" cy="560" r="10" class="stop"/><circle cx="420" cy="560" r="12" class="stop"/><circle cx="820" cy="560" r="14" class="stopH"/>' +
      '<text class="lbl3" x="420" y="630" text-anchor="middle">A little</text><text class="lbl3 hon" x="820" y="630" text-anchor="middle">Growth</text>' +
      '<path class="stairs"' + P1 + ' d="M420 560 H500 V480 H580 V400 H660 V320 H740 V240 H820 V170"/>' +
      '<path class="arrowh"' + P1 + ' d="M796 196 L820 168 L844 196"/>' +
      '<g class="mk"><circle cx="0" cy="0" r="40" class="mkc"/>' + person(0, 4, 1.25, 'mkp') + '</g></g>' +
      '</svg></div></div>';
  };
  BUILD.level = function (T, s) {
    // "This isn't AI 101" 40.18-41.68
    T.from('.h1 .w', 40.1, .7, { o: 0, y: 40, blur: 10 }, 'out3', .08);
    T.from('.c101', 40.05, .6, { o: 0, s: .9 }, 'out3');
    T.fromTo('.k101', 40.85, .45, { draw: 0 }, { draw: 1 }, 'io2');
    T.to('.c101', 41.85, .5, { o: 0, y: 70, r: 6 }, 'in2');
    // "It's for owners who already use AI a little" 42.18-44.70
    T.to('.h1', 41.95, .3, { o: 0, y: -24 }, 'in2');
    T.from('.h2 .w', 42.18, .7, { o: 0, y: 40, blur: 10 }, 'out3', .07);
    T.from('.lv .trk3, .lv .stop, .lv .stopH', 42.2, .6, { o: 0 }, 'out2', .08);
    T.from('.lbl3', 42.5, .5, { o: 0, y: 12 }, 'out3', .1);
    T.init('.mk', { x: 140, y: 490 });
    T.from('.mk', 42.6, .45, { o: 0, s: .4 }, 'back');
    T.to('.mk', 43.4, 1.0, { x: 420 }, 'io3');
    // "and are ready to use it for growth" 44.70-46.64
    T.to('.h2', 44.95, .3, { o: 0, y: -24 }, 'in2');
    T.from('.h3 .w', 45.18, .7, { o: 0, y: 40, blur: 10 }, 'out3', .07);
    T.fromTo('.stairs', 45.2, 1.3, { draw: 0 }, { draw: 1 }, 'io2');
    var pts = [[500, 410], [580, 330], [660, 250], [740, 170], [820, 100]];
    pts.forEach(function (p, i) { T.to('.mk', 45.25 + i * .26, .26, { x: p[0], y: p[1] }, 'io2'); });
    T.fromTo('.arrowh', 46.45, .3, { draw: 0 }, { draw: 1 }, 'out2');
    T.fromTo('.mkc', 46.5, .4, { fill: '#1b1c22' }, { fill: HONEY }, 'out2');
    T.fromTo('.mkp', 46.5, .4, { stroke: CREAM }, { stroke: INK }, 'out2');
  };

  // 11. Seats limited, by application, capped at twenty
  HTML.seats = function () {
    var g = '', gh = '';
    for (var r = 0; r < 4; r++) for (var c = 0; c < 5; c++) g += chair(200 + c * 140, 172 + r * 128, 'sg');
    for (var r2 = 0; r2 < 4; r2++) { gh += chair(46, 172 + r2 * 128, 'ghs'); gh += chair(914, 172 + r2 * 128, 'ghs'); }
    return '<div class="kw"><div class="stack">' + hl('h1', 'Seats are <em>limited.</em>') + hl('h2', 'Every seat is <em>by application.</em>') + hl('h3', 'Capped at <em>20 seats.</em>') + '</div></div>' +
      '<div class="art"><div class="dep"><svg viewBox="0 0 960 700">' + gh + g +
      '<rect class="fr"' + P1 + ' x="116" y="84" width="728" height="560" rx="30"/>' +
      '<line class="cap"' + P1 + ' x1="146" y1="84" x2="814" y2="84"/>' +
      '<g class="appl"><rect x="290" y="50" width="380" height="68" rx="34" class="honey-f"/><text x="480" y="97" text-anchor="middle" class="applt">By application</text></g>' +
      '</svg></div></div>';
  };
  BUILD.seats = function (T, s) {
    // "That's why seats are limited" 47.08-48.36
    T.from('.h1 .w', 47.3, .7, { o: 0, y: 40, blur: 10 }, 'out3', .08);
    T.from('.sg .si', 47.0, .4, { o: 0, s: .5 }, 'back', .025);
    T.from('.ghs .si', 47.1, .4, { o: 0, s: .5 }, 'back', .03);
    T.fromTo('.fr', 47.95, .8, { draw: 0 }, { draw: 1 }, 'io2');
    T.to('.ghs .si', 48.05, .5, { o: 0, s: .7 }, 'in2', .03);
    // "and every seat is by application" 48.74-50.46
    T.to('.h1', 48.55, .3, { o: 0, y: -24 }, 'in2');
    T.from('.h2 .w', 48.74, .7, { o: 0, y: 40, blur: 10 }, 'out3', .07);
    T.from('.appl', 49.6, .5, { o: 0, y: -30, s: .8 }, 'back');
    // "The class is capped at 20 seats" 50.96-52.88
    T.to('.h2', 50.85, .3, { o: 0, y: -24 }, 'in2');
    T.from('.h3 .w', 51.05, .7, { o: 0, y: 40, blur: 10 }, 'out3', .08);
    T.fromTo('.cap', 51.6, .5, { draw: 0 }, { draw: 1 }, 'io2');
    T.to('.appl', 51.55, .4, { y: -8 }, 'out2');
    T.fromTo('.sg .sb', 51.9, .3, { fill: 'rgba(250,246,238,0)' }, { fill: HONEY }, 'out2', .025);
    T.fromTo('.sg .sb', 51.9, .3, { stroke: 'rgba(250,246,238,0.55)' }, { stroke: HONEY }, 'out2', .025);
  };

  // 12. Apply -> questions -> Mike reviews -> enrollment link
  HTML.apply = function (L) {
    var ic1 = '<svg viewBox="0 0 200 200"><rect x="14" y="66" width="172" height="64" rx="32" class="honey-f"/><text x="100" y="109" text-anchor="middle" class="abt">Apply</text>' +
      '<circle class="rip" cx="138" cy="112" r="14"/><circle class="tapd" cx="138" cy="112" r="10"/></svg>';
    var ic2 = '<svg viewBox="0 0 200 200"><rect x="30" y="20" width="140" height="164" rx="16" class="frm"/>' +
      [62, 102, 142].map(function (y) { return '<circle class="rad" cx="60" cy="' + y + '" r="10"/><line class="fl" x1="84" y1="' + y + '" x2="148" y2="' + y + '"/>'; }).join('') + '</svg>';
    var ic3 = '<svg viewBox="0 0 200 200"><rect x="36" y="20" width="118" height="156" rx="14" class="frm"/>' +
      '<line class="fl0" x1="60" y1="58" x2="130" y2="58"/><line class="fl0" x1="60" y1="88" x2="120" y2="88"/><line class="fl0" x1="60" y1="118" x2="126" y2="118"/>' +
      '<g class="mag"><circle cx="0" cy="0" r="26" class="magc"/><line x1="18" y1="18" x2="40" y2="40" class="magh"/></g>' +
      '<g class="rchk"><circle cx="150" cy="150" r="30" class="honey-f"/><path class="rc"' + P1 + ' d="M136 150 l10 10 l20 -20"/></g></svg>';
    var ic4 = '<svg viewBox="0 0 200 200"><rect x="22" y="70" width="156" height="104" rx="12" class="frm"/><path class="env" d="M22 82 l78 52 l78 -52"/>' +
      '<g class="lnk"><g transform="translate(64 8) scale(3)"><path class="ic2" d="' + ICON.link + '"/></g></g></svg>';
    var card = function (n, cls, icon, label, extra) {
      return '<div class="step ' + cls + '"><i class="snum">0' + n + '</i><div class="sic">' + icon + '</div><div class="stx"><span class="sl">' + label + '</span>' + (extra || '') + '</div></div>';
    };
    // rail between the step numbers (stage px)
    var R = APPLY_GEOM[L], seg = '';
    for (var i = 0; i < 3; i++) {
      var a = R.pts[i], b = R.pts[i + 1];
      seg += L === 'port'
        ? '<line class="rl rl' + (i + 1) + '"' + P1 + ' x1="' + a[0] + '" y1="' + (a[1] + 40) + '" x2="' + b[0] + '" y2="' + (b[1] - 40) + '"/>'
        : '<line class="rl rl' + (i + 1) + '"' + P1 + ' x1="' + (a[0] + 44) + '" y1="' + a[1] + '" x2="' + (b[0] - 44) + '" y2="' + b[1] + '"/>';
    }
    var fx = (R.pts[2][0] + R.pts[3][0]) / 2, fy = (R.pts[2][1] + R.pts[3][1]) / 2;
    return '<div class="kw kwt"><div class="stack">' + hl('h1', 'Apply for a <em>seat.</em>') + '</div></div>' +
      '<svg class="rail" viewBox="0 0 ' + R.w + ' ' + R.h + '">' + seg + '</svg>' +
      '<div class="fit" style="left:' + (fx - R.fit / 2) + 'px;top:' + (fy - R.fit / 2) + 'px;width:' + R.fit + 'px;height:' + R.fit + 'px"><svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="36" class="honey-f"/><path class="fc"' + P1 + ' d="M24 41 l11 11 l22 -24"/></svg></div>' +
      '<div class="steps">' +
      card(1, 'st1', ic1, 'Tap <b>Apply for a seat</b>') +
      card(2, 'st2', ic2, 'Answer a few questions') +
      card(3, 'st3', ic3, 'Mike reviews your application') +
      card(4, 'st4', ic4, 'Your enrollment link', '<span class="sx">$199 if approved</span>') +
      '</div>';
  };
  // Step-number centers per layout; must match the .s-apply CSS.
  var APPLY_GEOM = {
    land: { w: 1920, h: 1080, fit: 76, pts: [[336, 350], [752, 350], [1168, 350], [1584, 350]] },
    port: { w: 1080, h: 1350, fit: 64, pts: [[112, 524], [112, 704], [112, 884], [112, 1064]] }
  };
  BUILD.apply = function (T, s, L) {
    T.from('.h1 .w', 53.2, .7, { o: 0, y: 40, blur: 10 }, 'out3', .09);
    var idle = 'rgba(250,246,238,0.12)';
    // "Tap Apply for a seat" 53.34-54.52
    T.from('.st1', 53.3, .6, { o: 0, y: 40 }, 'out3');
    T.fromTo('.st1', 53.3, .5, { bc: idle }, { bc: HONEY }, 'out2');
    T.from('.tapd', 53.55, .3, { o: 0, s: 2 }, 'out2');
    T.fromTo('.rip', 53.8, .7, { o: .8, s: 1 }, { o: 0, s: 4 }, 'out2');
    T.to('.tapd', 54.3, .3, { o: 0 }, 'out2');
    // "answer a few quick questions" 54.80-56.20
    T.fromTo('.rl1', 54.55, .45, { draw: 0 }, { draw: 1 }, 'io2');
    T.to('.st1', 54.8, .5, { bc: idle }, 'out2');
    T.from('.st2', 54.75, .6, { o: 0, y: 40 }, 'out3');
    T.fromTo('.st2', 54.75, .5, { bc: idle }, { bc: HONEY }, 'out2');
    T.fromTo('.st2 .rad', 55.1, .25, { fill: 'rgba(255,175,0,0)' }, { fill: HONEY }, 'out2', .32);
    T.from('.st2 .fl', 55.1, .35, { sx: 0 }, 'out3', .32);
    // "and Mike will personally review your application" 56.20-58.74
    T.fromTo('.rl2', 56.2, .45, { draw: 0 }, { draw: 1 }, 'io2');
    T.to('.st2', 56.5, .5, { bc: idle }, 'out2');
    T.from('.st3', 56.45, .6, { o: 0, y: 40 }, 'out3');
    T.fromTo('.st3', 56.45, .5, { bc: idle }, { bc: HONEY }, 'out2');
    T.fromTo('.mag', 56.7, 1.2, { x: 70, y: 60 }, { x: 118, y: 112 }, 'io2');
    T.from('.mag', 56.7, .3, { o: 0 }, 'out2');
    T.to('.mag', 57.9, .3, { o: 0 }, 'out2');
    T.from('.rchk', 57.7, .45, { o: 0, s: 0 }, 'back');
    T.fromTo('.rc', 57.85, .3, { draw: 0 }, { draw: 1 }, 'out2');
    // "If it's a fit" 59.24-59.86
    T.fromTo('.rl3', 59.1, .45, { draw: 0 }, { draw: 1 }, 'io2');
    T.from('.fit', 59.3, .45, { o: 0, s: 0 }, 'back');
    T.fromTo('.fc', 59.45, .3, { draw: 0 }, { draw: 1 }, 'out2');
    // "you'll get your enrollment link" 60.12-61.30
    T.to('.st3', 60.1, .5, { bc: idle }, 'out2');
    T.from('.st4', 60.05, .6, { o: 0, y: 40 }, 'out3');
    T.fromTo('.st4', 60.05, .5, { bc: idle }, { bc: HONEY }, 'out2');
    T.from('.lnk', 60.6, .6, { o: 0, y: 50 }, 'back');
    T.from('.st4 .sx', 60.9, .5, { o: 0, y: 12 }, 'out3');
  };

  // 13. End card
  HTML.end = function () {
    return '<div class="endc"><div class="elogo">' + LOGO + '</div>' +
      '<div class="ebtn"><span>Apply for a seat</span><i class="shine"></i></div>' +
      '<p class="emeta">Live webinar<b>&middot;</b>2 hours<b>&middot;</b>20 seats</p>' +
      '<p class="edate">Wed, Oct 21<b>&middot;</b>11:00 AM CT</p></div>';
  };
  BUILD.end = function (T, s) {
    T.from('.elogo', 61.5, .8, { o: 0, s: .7 }, 'back');
    T.from('.elogo .lg-arc', 61.5, 1.0, { r: -120 }, 'out4');
    T.from('.elogo .lg-t', 61.65, .7, { y: -80, o: 0 }, 'out3');
    T.from('.ebtn', 61.9, .7, { o: 0, y: 30, s: .92 }, 'back');
    T.fromTo('.shine', 62.8, 1.0, { x: -200 }, { x: 900 }, 'io2');
    T.from('.emeta', 62.25, .6, { o: 0, y: 20 }, 'out3');
    T.from('.edate', 62.5, .6, { o: 0, y: 20 }, 'out3');
  };

  /* -------------------------------------------------------- stage + chrome */
  var DEFS = '<svg class="defs" width="0" height="0" aria-hidden="true"><defs>' +
    '<filter id="xsh" x="-20%" y="-20%" width="140%" height="160%"><feDropShadow dx="0" dy="18" stdDeviation="22" flood-color="#000" flood-opacity=".38"/></filter>' +
    '<linearGradient id="xarea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffaf00" stop-opacity=".30"/><stop offset="1" stop-color="#ffaf00" stop-opacity="0"/></linearGradient>' +
    '</defs></svg>';

  function stageHTML(layout) {
    var pips = SC.map(function () { return '<i><b></b></i>'; }).join('');
    var sc = SC.map(function (x) { return '<section class="scene s-' + x[0] + '" data-id="' + x[0] + '">' + HTML[x[0]](layout) + '</section>'; }).join('');
    return DEFS +
      '<div class="bgl"><div class="glow ga"></div><div class="glow gb"></div><div class="dots"></div>' +
      '<svg class="arcs" viewBox="0 0 1000 1000" aria-hidden="true"><circle cx="500" cy="500" r="480" class="a1"/><circle cx="500" cy="500" r="400" class="a2"' + P1 + '/><circle cx="500" cy="500" r="320" class="a1"/></svg>' +
      '<div class="vig"></div><div class="inset"></div></div>' +
      '<img class="mark" src="/superintelligence/img/logo-the-tribe-maker-reversed.svg" alt="" />' +
      '<div class="pips">' + pips + '</div>' + sc;
  }

  function build(stage, layout) {
    stage.innerHTML = stageHTML(layout);
    stage.className = 'stage ' + layout;
    var T = new TL();
    T.scope = stage;
    // background drift (slow, low-frequency parallax)
    var gpos = layout === 'port'
      ? [[-200, 700], [500, 200], [-100, 400], [300, 300], [600, 700], [200, 650], [-150, 500], [450, 450], [100, 700], [500, 350], [250, 650], [-100, 300], [300, 450]]
      : [[1100, 250], [300, 600], [700, 150], [800, 300], [1200, 350], [1150, 200], [400, 450], [1100, 500], [900, 200], [1150, 300], [1000, 250], [600, 300], [650, 250]];
    var ga = T.q('.ga')[0], gb = T.q('.gb')[0];
    T.init(ga, { x: gpos[0][0], y: gpos[0][1] });
    T.init(gb, { x: layout === 'port' ? 700 : 1500, y: layout === 'port' ? 1100 : 900 });
    SC.forEach(function (x, i) { if (i) T.to(ga, x[1] - .4, 1.6, { x: gpos[i][0], y: gpos[i][1] }, 'io2'); });
    T.fromTo(gb, 0, TOTAL, { x: layout === 'port' ? 700 : 1500, y: layout === 'port' ? 1100 : 900 }, { x: layout === 'port' ? 300 : 1100, y: layout === 'port' ? 900 : 700 }, 'lin');
    T.fromTo('.arcs', 0, TOTAL, { r: 0, y: 0 }, { r: 36, y: -40 }, 'lin');
    T.fromTo('.arcs .a2', 0, TOTAL, { draw: .08 }, { draw: .9 }, 'lin');
    // corner mark: hidden when the logo is the subject
    var mark = T.q('.mark')[0];
    T.from(mark, .2, .8, { o: 0 }, 'out2');
    T.to(mark, 12.9, .3, { o: 0 }, 'out2').to(mark, 16.25, .5, { o: 1 }, 'out2').to(mark, 61.4, .3, { o: 0 }, 'out2');
    // pips fill across each scene
    T.q('.pips i b').forEach(function (b, i) { T.fromTo(b, SC[i][1], SC[i][2] - SC[i][1], { sx: 0 }, { sx: 1 }, 'lin'); });
    // scenes
    T.q('.scene').forEach(function (root, i) {
      var x = SC[i], t0 = x[1], t1 = x[2];
      T.init(root, { o: 0 });
      T.scope = root;
      if (i === 0) T.set(root, 0, { o: 1 }); else T.to(root, t0 - .12, .4, { o: 1 }, 'out2');
      if (i < SC.length - 1) T.to(root, t1 - .1, .38, { o: 0, s: .985, y: -8, blur: 6 }, 'io2');
      var dep = root.querySelector('.dep');
      if (dep) T.fromTo(dep, t0, t1 - t0 + .3, { x: 16, y: 6 }, { x: -16, y: -6 }, 'lin');
      var kw = root.querySelector('.kw');
      if (kw) T.fromTo(kw, t0, t1 - t0 + .3, { x: 6 }, { x: -6 }, 'lin');
      BUILD[x[0]](T, root, layout);
      T.scope = stage;
      T.tracks.forEach(function (tr, el) { if (el !== root && root.contains(el)) el.__win = [t0 - .6, t1 + .6]; });
    });
    T.finalize();
    return T;
  }

  window.TMExplainer = { TOTAL: TOTAL, SCENES: SC, build: build };
})();
