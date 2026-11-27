/* eslint-disable */
// @ts-nocheck
/*! dalolx intro v1.0.0
 *  Requires GSAP 3.x core (no plugins). Load gsap.min.js BEFORE this file.
 *
 *  Quick start:
 *    DalolxIntro.init();                         // defaults
 *    DalolxIntro.init({ waitFor: [fetchSomething()], inert: 'main' });
 *  Or auto-start: add the attribute data-auto to the script tag that loads this file
 *
 *  Page elements are revealed after the burst when they carry data-dx-reveal (see README):
 *    data-dx-reveal="up|fade|line|scale"   preset
 *    data-dx-at="0.9"                      seconds after the burst label (default: DOM order, 0.85 + 0.12 each)
 *    data-dx-y="12"                        override travel distance for "up"
 */
(function (root) {
  'use strict';

  var DEFAULTS = {
    root: '#dx-intro',
    mode: 'auto',                 // 'auto' | 'full' | 'short' | 'off'.  auto = full first visit, short after
    storage: 'session',           // 'session' | 'local' | false  (where "already seen" is remembered)
    storageKey: 'dalolx-intro-seen',
    queryParam: 'dx-intro',       // ?dx-intro=full | short | off   (for testing/debugging)
    fonts: ['500 14px "JetBrains Mono"'],   // font shorthands awaited before the first frame (tagline font)
    fontWait: 1800,               // ms: never wait longer than this for fonts before starting
    waitForLoad: true,            // hold the burst until window "load" fired
    waitFor: [],                  // extra promises (or functions returning promises) to hold the burst for
    maxWait: 8000,                // ms from init: the gate NEVER holds the intro longer than this
    reveal: null,                 // optional array [{targets, from, at, duration, ease, stagger}] instead of data-dx-reveal
    inert: null,                  // selector(s) made `inert` while the intro plays, e.g. 'main, header'
    scrollLock: true,
    removeOnComplete: true,       // remove the overlay from the DOM at the end (false keeps it hidden so play() works again)
    skipButton: true,
    onStart: null, onBurst: null, onComplete: null
  };

  var COLS = ['#F6F4EF', '#FF8A63', '#F26B45', '#E25830'];
  var RGB = [[246, 244, 239], [255, 138, 99], [242, 107, 69], [226, 88, 48]];
  var DIRS = [[-1, -1], [1, -1], [-1, 1], [1, 1]];                 // TL, TR, BL, BR
  var CEN = [[-52, -35], [52, -35], [-52, 35], [52, 35]];          // shard centres, SVG units from the logo centre
  var A0 = DIRS.map(function (d) { return Math.atan2(d[1], d[0]); });

  var PRESETS = {
    up:    { from: { autoAlpha: 0, y: 24 },        duration: 0.8,  ease: 'power3.out' },
    fade:  { from: { autoAlpha: 0 },               duration: 0.8,  ease: 'power2.out' },
    line:  { from: { yPercent: 118 },              duration: 1.05, ease: 'power4.out' },   // wrap the line in overflow:hidden
    scale: { from: { autoAlpha: 0, scale: 0.86 },  duration: 1.5,  ease: 'expo.out' }
  };
  var REST = { autoAlpha: 1, opacity: 1, y: 0, x: 0, yPercent: 0, xPercent: 0, scale: 1, rotation: 0 };

  var S = {                       // module state (one intro per page)
    o: null, el: null, cv: null, c2: null, tl: null, ctx: null, cleanups: [], baseScale: 1,
    gate: null, gateDone: false, started: false, inerted: [], fx: null
  };

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function reduced() { return !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function merge(a, b) { var r = {}, k; for (k in a) r[k] = a[k]; for (k in (b || {})) r[k] = b[k]; return r; }

  /* ---------- remembered visit ---------- */
  function store() { try { return S.o.storage === 'local' ? root.localStorage : S.o.storage === 'session' ? root.sessionStorage : null; } catch (e) { return null; } }
  function seen() { var s = store(); try { return !!s && s.getItem(S.o.storageKey) === '1'; } catch (e) { return false; } }
  function markSeen() { var s = store(); try { if (s) s.setItem(S.o.storageKey, '1'); } catch (e) {} }

  function resolveMode() {
    var q = null;
    try { q = new URLSearchParams(root.location.search).get(S.o.queryParam); } catch (e) {}
    if (q === 'full' || q === 'short' || q === 'off') return q;
    if (S.o.mode !== 'auto') return S.o.mode;
    return seen() ? 'short' : 'full';
  }

  /* ---------- loading gate: the intro burst waits here until the page is really ready ---------- */
  function makeGate() {
    var o = S.o, waits = [];
    if (o.waitForLoad && document.readyState !== 'complete') waits.push(new Promise(function (r) { root.addEventListener('load', r, { once: true }); }));
    (o.waitFor || []).forEach(function (w) { waits.push(typeof w === 'function' ? Promise.resolve().then(w) : Promise.resolve(w)); });
    var all = Promise.all(waits.map(function (p) { return p.then(null, function () {}); }));
    var cap = new Promise(function (r) { setTimeout(r, o.maxWait); });
    return Promise.race([all, cap]).then(function () { S.gateDone = true; });
  }
  function fontsReady() {
    var o = S.o;
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    var loads = Promise.all(o.fonts.map(function (f) { return document.fonts.load(f).then(null, function () {}); }));
    return Promise.race([loads, new Promise(function (r) { setTimeout(r, o.fontWait); })]);
  }

  /* ---------- particle field + comet trails (one canvas, driven by the GSAP ticker) ---------- */
  function fit() {
    var fx = S.fx, r = S.el.getBoundingClientRect();
    fx.d = Math.min(root.devicePixelRatio || 1, 2);
    fx.W = r.width; fx.H = r.height; fx.ox = r.left; fx.oy = r.top;
    S.cv.width = Math.round(r.width * fx.d); S.cv.height = Math.round(r.height * fx.d);
    S.cv.style.width = r.width + 'px'; S.cv.style.height = r.height + 'px';
    var l = $('.dx-logo', S.el).getBoundingClientRect();
    fx.cx = l.left + l.width / 2 - r.left; fx.cy = l.top + l.height / 2 - r.top;
  }
  function initParts() {
    var fx = S.fx, R = Math.hypot(fx.W, fx.H) * 0.5;
    fx.parts = Array.from({ length: 150 }, function () {
      return { a: Math.random() * 6.2832, r0: R * (0.1 + Math.random() * 0.9), s: 0.4 + Math.random() * 1.6, c: (Math.random() * 4) | 0, px: null, py: null };
    });
    fx.trail = [[], [], [], []];
  }
  function draw(time, dtms) {
    var fx = S.fx, g = S.c2;
    if (!fx || !fx.on) return;
    var s = Math.min(dtms, 50) / 1000;
    g.setTransform(fx.d, 0, 0, fx.d, 0, 0);
    g.clearRect(0, 0, fx.W, fx.H);
    g.lineCap = 'round';
    var diag = Math.hypot(fx.W, fx.H), i, k, c;
    for (i = 0; i < fx.parts.length; i++) {
      var p = fx.parts[i];
      p.a += s * p.s * (0.10 + fx.pull * 1.7);
      var r = p.r0 * (1 - 0.965 * fx.pull) * (1 + fx.burst * 1.6) + fx.burst * fx.burst * diag * 0.5 * p.s;
      var x = fx.cx + Math.cos(p.a) * r + fx.mx * p.s * 14;
      var y = fx.cy + Math.sin(p.a) * r * 0.72 + fx.my * p.s * 10;
      if (p.px !== null) {
        c = RGB[p.c];
        g.strokeStyle = 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + ((0.2 + p.s * 0.3) * fx.alpha).toFixed(3) + ')';
        g.lineWidth = p.s * 1.2;
        g.beginPath(); g.moveTo(p.px, p.py); g.lineTo(x, y); g.stroke();
      }
      p.px = x; p.py = y;
    }
    fx.shards.forEach(function (el, n) {                              // comet trails behind the arriving shards
      var b = el.getBoundingClientRect(), t = fx.trail[n], hidden = el.style.visibility === 'hidden';
      if (fx.trailOn && !hidden) { t.push({ x: b.left + b.width / 2 - fx.ox, y: b.top + b.height / 2 - fx.oy }); if (t.length > 26) t.shift(); }
      else if (t.length) t.shift();
      if (t.length < 3) return;
      var col = RGB[n];
      for (k = 2; k < t.length; k++) {
        var a = k / t.length;
        var m0x = (t[k - 2].x + t[k - 1].x) / 2, m0y = (t[k - 2].y + t[k - 1].y) / 2;
        var m1x = (t[k - 1].x + t[k].x) / 2, m1y = (t[k - 1].y + t[k].y) / 2;
        g.strokeStyle = 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',' + (a * 0.6 * fx.alpha).toFixed(3) + ')';
        g.lineWidth = a * 6;
        g.beginPath(); g.moveTo(m0x, m0y); g.quadraticCurveTo(t[k - 1].x, t[k - 1].y, m1x, m1y); g.stroke();
      }
    });
  }

  /* ---------- cleanup helpers ---------- */
  function runCleanups() {
    S.cleanups.forEach(function (fn) { fn(); }); S.cleanups = [];
    var fx = S.fx;
    if (fx) { fx.on = false; fx.trailOn = false; if (fx.W && S.c2) S.c2.clearRect(0, 0, fx.W, fx.H); }
    if (root.gsap) root.gsap.ticker.remove(draw);
  }
  function setLock(on) {
    var h = document.documentElement;
    if (S.o && S.o.scrollLock) h.classList[on ? 'add' : 'remove']('dx-lock');
    else if (!on) h.classList.remove('dx-lock');
  }
  function setInert(on) {
    if (!on) { S.inerted.forEach(function (e) { e.removeAttribute('inert'); }); S.inerted = []; return; }
    if (!S.o.inert) return;
    $$(S.o.inert).forEach(function (e) { if (!S.el.contains(e)) { e.setAttribute('inert', ''); S.inerted.push(e); } });
  }
  function finish(mode) {
    runCleanups(); setLock(false); setInert(false); markSeen();
    document.documentElement.classList.add('dx-intro-done');
    if (S.el) {
      if (S.o.removeOnComplete) {
        var el = S.el, ctx = S.ctx; S.el = null; S.ctx = null;
        root.setTimeout(function () {                                   // after the current render, never inside the timeline's own callback
          if (ctx) ctx.revert();                                        // clears GSAP's inline styles from the page (its natural CSS is the visible state)
          if (el.parentNode) el.parentNode.removeChild(el);
        }, 0);
      } else root.gsap.set(S.el, { display: 'none' });
    }
    try { document.dispatchEvent(new CustomEvent('dalolx:intro-end', { detail: { mode: mode } })); } catch (e) {}
    if (typeof S.o.onComplete === 'function') S.o.onComplete(mode);
  }

  /* ---------- page reveal items ---------- */
  function revealItems() {
    var o = S.o, items = [], i;
    if (o.reveal && o.reveal.length) {
      o.reveal.forEach(function (r, n) {
        var els = typeof r.targets === 'string' ? $$(r.targets) : [].concat(r.targets || []);
        if (els.length) items.push({ els: els, from: r.from || PRESETS.up.from, at: r.at != null ? r.at : 0.85 + n * 0.12, duration: r.duration || 0.8, ease: r.ease || 'power3.out', stagger: r.stagger || 0 });
      });
      return items;
    }
    var els2 = $$('[data-dx-reveal]');
    for (i = 0; i < els2.length; i++) {
      var e = els2[i], p = PRESETS[e.getAttribute('data-dx-reveal')] || PRESETS.up;
      var from = merge(p.from, null);
      if (e.hasAttribute('data-dx-y') && 'y' in from) from.y = parseFloat(e.getAttribute('data-dx-y')) || from.y;
      var at = e.hasAttribute('data-dx-at') ? parseFloat(e.getAttribute('data-dx-at')) : 0.85 + i * 0.12;
      items.push({ els: [e], from: from, at: at, duration: p.duration, ease: p.ease, stagger: 0 });
    }
    return items;
  }

  /* ---------- the timeline ---------- */
  function build(short) {
    var gsap = root.gsap, o = S.o, el = S.el, fx = S.fx;
    var shards = $$('.dx-shard', el), pxs = $$('.dx-px', el), glyphs = $$('.dx-gl', el), tags = $$('.dx-tg', el);
    var logo = $('.dx-logo', el), tilt = $('.dx-tilt', el), stage = $('.dx-stage', el);
    var flash = $('.dx-flash', el), ring = $('.dx-ring', el), glow = $('.dx-glow', el), bg = $('.dx-bg', el), grid = $('.dx-grid', el);
    var word = $('.dx-word', el), tag = $('.dx-tag', el), skip = $('.dx-skip', el), cvEl = S.cv;
    var items = revealItems(), mode = short ? 'short' : 'full';

    gsap.set(el, { display: 'block', autoAlpha: 1 });
    if (!o.skipButton && skip) skip.style.display = 'none';
    setLock(true); setInert(true);
    var T = gsap.timeline();

    if (reduced()) {                                                    // reduced motion: a calm fade, no travel
      gsap.set([skip, cvEl, flash, ring, glow, grid], { autoAlpha: 0 });
      tags.forEach(function (t, i) { gsap.set(t, { color: COLS[i] }); });
      gsap.set(glyphs, { fillOpacity: 1, strokeOpacity: 0 });
      T.fromTo(stage, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.6 })
       .call(function () { if (!S.gateDone) { T.pause(); S.gate.then(function () { if (S.tl === T) T.play(); }); } }, null, '+=0.8')
       .to(el, { autoAlpha: 0, duration: 0.6 })
       .call(function () { finish(mode); });
      el.classList.add('is-go'); S.baseScale = 1;
      return T;
    }

    fit(); initParts();
    fx.shards = shards; fx.on = true; fx.trailOn = true; fx.pull = 0; fx.burst = 0; fx.alpha = 1; fx.mx = 0; fx.my = 0;
    gsap.ticker.remove(draw); gsap.ticker.add(draw);

    /* initial states */
    gsap.set(shards, { transformOrigin: '50% 50%' });
    gsap.set([flash, ring], { svgOrigin: '100 66', autoAlpha: 0 });
    gsap.set(glyphs, { fillOpacity: 0, strokeOpacity: 1 });
    gsap.set(word, { autoAlpha: 0 });
    word.classList.remove('is-writing');
    word.style.setProperty('--dx-dd', short ? '0.33s' : '1.1s');
    gsap.set(tag, { autoAlpha: 0, y: 12 });
    gsap.set(skip, { autoAlpha: 0 });
    gsap.set([cvEl, grid, glow], { autoAlpha: 0 });
    items.forEach(function (it) { gsap.set(it.els, it.from); });

    /* cursor parallax: shards drift in depth, the lockup tilts, the particle field shifts */
    var qTx = gsap.quickTo(tilt, 'rotationY', { duration: 0.9, ease: 'power3' });
    var qTy = gsap.quickTo(tilt, 'rotationX', { duration: 0.9, ease: 'power3' });
    var depth = [[-7, -5], [7, -5], [-7, 5], [7, 5]];
    var qP = pxs.map(function (p) { return { x: gsap.quickTo(p, 'x', { duration: 1, ease: 'power3' }), y: gsap.quickTo(p, 'y', { duration: 1, ease: 'power3' }) }; });
    var qGx = gsap.quickTo(glow, 'x', { duration: 1.2, ease: 'power3' });
    var qGy = gsap.quickTo(glow, 'y', { duration: 1.2, ease: 'power3' });
    var onMove = function (e) {
      var nx = (e.clientX / root.innerWidth - 0.5) * 2, ny = (e.clientY / root.innerHeight - 0.5) * 2;
      qTx(nx * 14); qTy(-ny * 10);
      qP.forEach(function (q, i) { q.x(nx * depth[i][0]); q.y(ny * depth[i][1]); });
      qGx(nx * 40); qGy(ny * 28);
      fx.mx = nx; fx.my = ny;
    };
    var onResize = function () { fit(); };
    var onKey = function (e) { if (e.key === 'Escape') api.skip(); };
    root.addEventListener('pointermove', onMove);
    root.addEventListener('resize', onResize);
    document.addEventListener('keydown', onKey);
    S.cleanups.push(function () { root.removeEventListener('pointermove', onMove); root.removeEventListener('resize', onResize); document.removeEventListener('keydown', onKey); });

    /* shard arrival: each shard flies in from the distance on a swirling, tumbling path.
       Perspective (s = 1/(1+Z*k)) makes it tiny and slow at first, then a fast final stretch into place. */
    var SW = [3.2, -3.2, -3.2, 3.2], SG = [1, -1, -1, 1], Z = 9, L = 700;
    var approach = function (i, t) {
      var k = 1 - t, s = 1 / (1 + Z * k), a = A0[i] + SW[i] * k;
      gsap.set(shards[i], {
        x: CEN[i][0] * (s - 1) + Math.cos(a) * L * k * s,
        y: CEN[i][1] * (s - 1) + Math.sin(a) * L * 0.7 * k * s,
        scale: s, rotation: SG[i] * k * 380, autoAlpha: Math.min(1, t * 7)
      });
    };
    var P = [{ t: 0 }, { t: 0 }, { t: 0 }, { t: 0 }];
    P.forEach(function (_, i) { approach(i, 0); });

    T.to(cvEl, { autoAlpha: 1, duration: 0.8 }, 0);
    T.to(grid, { autoAlpha: 1, duration: 0.9 }, 0);
    T.to(glow, { autoAlpha: 1, duration: 1.8, ease: 'power2.out' }, 0.1);
    T.to(fx, { pull: 1, duration: 2.45, ease: 'power2.in' }, 0.15);
    P.forEach(function (p, i) { T.to(p, { t: 1, duration: 2, ease: 'none', onUpdate: function () { approach(i, p.t); } }, 0.3 + i * 0.1); });

    /* the snap */
    var snap = 2.65;
    T.call(function () { fx.trailOn = false; }, null, snap);
    T.to(fx, { pull: 0.18, duration: 1.4, ease: 'expo.out' }, snap);
    T.fromTo(flash, { scale: 0, autoAlpha: 0.95 }, { scale: 7, autoAlpha: 0, duration: 0.75, ease: 'power3.out', immediateRender: false }, snap);
    T.fromTo(ring, { scale: 0.5, autoAlpha: 1 }, { scale: 16, autoAlpha: 0, duration: 1.1, ease: 'power2.out', immediateRender: false }, snap);
    T.fromTo(logo, { scale: 1.08 }, { scale: 1, duration: 1, ease: 'elastic.out(1, 0.42)', immediateRender: false }, snap);

    /* wordmark: drawn with the loader's dash animation and rotating gradient, then filled */
    T.set(word, { autoAlpha: 1 }, snap + 0.1);
    T.call(function () { word.classList.add('is-writing'); }, null, snap + 0.1);
    T.to(glyphs, { fillOpacity: 1, duration: 0.55, ease: 'power2.out', stagger: 0.06 }, snap + 0.95);
    T.to(glyphs, { strokeOpacity: 0, duration: 0.5, ease: 'power1.in', stagger: 0.06 }, snap + 1.1);
    T.call(function () { word.classList.remove('is-writing'); }, null, snap + 1.9);
    T.to(tag, { autoAlpha: 1, y: 0, duration: 0.6, ease: 'power3.out' }, snap + 1.1);
    T.to(skip, { autoAlpha: 1, duration: 0.5 }, 0.8);
    [3.85, 4.2, 4.55, 4.9].forEach(function (at, i) { T.to(tags[i], { color: COLS[i], textShadow: '0 0 18px ' + COLS[i] + '99', duration: 0.45, ease: 'power2.out' }, at); });

    /* loading gate: if the page is not truly ready yet, the timeline holds on the finished lockup
       (particles keep drifting) and releases the moment the gate opens, or after options.maxWait. */
    var b = 5.3;
    T.addLabel('burst', b);
    T.call(function () {
      if (S.gateDone) return;
      T.pause();
      S.gate.then(function () { if (S.tl === T) T.play(); });
    }, null, 'burst-=0.01');

    /* shard burst into the landing page */
    T.call(function () { T.timeScale(S.baseScale); if (typeof o.onBurst === 'function') o.onBurst(); try { document.dispatchEvent(new CustomEvent('dalolx:intro-burst')); } catch (e) {} }, null, 'burst');
    T.to([word, tag, skip], { autoAlpha: 0, duration: 0.35, ease: 'power2.in' }, 'burst');
    T.to(shards, { scale: 0.88, duration: 0.3, ease: 'power2.out' }, 'burst');
    shards.forEach(function (s, i) {
      var d = DIRS[i];
      T.to(s, { x: d[0] * 980, y: d[1] * 680, rotation: d[0] * d[1] * -38, scale: 3.4, duration: 1.2, ease: 'power4.in' }, 'burst+=0.3');
    });
    T.to(fx, { burst: 1, duration: 1.2, ease: 'power3.in' }, 'burst+=0.2');
    T.to(fx, { alpha: 0, duration: 0.6, ease: 'power1.in' }, 'burst+=0.9');
    T.to([bg, grid, glow, cvEl], { autoAlpha: 0, duration: 0.8, ease: 'power2.inOut' }, 'burst+=0.62');
    T.fromTo(flash, { scale: 0, autoAlpha: 0.85 }, { scale: 32, autoAlpha: 0, duration: 0.95, ease: 'power2.out', immediateRender: false }, 'burst+=0.5');
    items.forEach(function (it) {
      var to = { duration: it.duration, ease: it.ease, stagger: it.stagger };
      Object.keys(it.from).forEach(function (k) { to[k] = REST[k] != null ? REST[k] : 0; });
      T.to(it.els, to, 'burst+=' + it.at);
    });
    T.set(el, { display: 'none' }, 'burst+=1.5');
    T.call(function () { finish(mode); }, null, 'burst+=1.5');

    S.baseScale = short ? 3.4 : 1;                                      // short (repeat visit): same sequence in about 1.7s
    T.timeScale(S.baseScale);
    el.classList.add('is-go');
    return T;
  }

  /* ---------- public API ---------- */
  function play(mode) {
    var gsap = root.gsap;
    if (!S.el) { if (root.console) console.warn('[dalolx-intro] overlay is gone (removeOnComplete). Use removeOnComplete:false to allow replays.'); return; }
    runCleanups(); setLock(false); setInert(false);
    if (S.ctx) S.ctx.revert();
    S.ctx = gsap.context(function () { S.tl = build(mode === 'short'); }, document.documentElement);
    if (typeof S.o.onStart === 'function') S.o.onStart(mode);
  }

  var api = {
    version: '1.0.0',
    init: function (opts) {
      if (S.started) return api;
      if (!root.gsap) { if (root.console) console.warn('[dalolx-intro] GSAP not found, skipping intro'); document.documentElement.classList.add('dx-failsafe'); setLock(false); return api; }
      S.o = merge(DEFAULTS, opts);
      S.el = $(S.o.root);
      if (!S.el) { if (root.console) console.warn('[dalolx-intro] overlay element ' + S.o.root + ' not found'); setLock(false); return api; }
      S.started = true; root.__dxStarted = true; document.documentElement.classList.add('dx-started');
      S.cv = $('.dx-fx', S.el); S.c2 = S.cv.getContext('2d');
      S.fx = { on: false, pull: 0, burst: 0, alpha: 1, W: 0, H: 0, d: 1, ox: 0, oy: 0, cx: 0, cy: 0, mx: 0, my: 0, parts: [], trail: [[], [], [], []], trailOn: false, shards: [] };
      if (reduced()) $$('#dx-gNav animate, #dx-gNav animateTransform, #dx-gW2 animateTransform, .dx-xmark animate, .dx-xmark animateTransform').forEach(function (n) { n.parentNode.removeChild(n); });

      var skipBtn = $('.dx-skip', S.el);
      if (skipBtn) skipBtn.addEventListener('click', function () { api.skip(); });

      var mode = resolveMode();
      if (mode === 'off') { S.o.removeOnComplete = true; finish('off'); return api; }
      S.gate = makeGate();
      fontsReady().then(function () { root.requestAnimationFrame(function () { play(mode); }); });
      return api;
    },
    /** Replay (needs removeOnComplete:false). mode: 'full' | 'short' */
    play: function (mode) { play(mode === 'short' ? 'short' : 'full'); },
    /** Fast-forwards to the burst. Never skips the loading gate. */
    skip: function () { var tl = S.tl; if (tl && tl.labels.burst != null && tl.time() < tl.labels.burst) tl.timeScale(9); },
    /** Stop everything and remove the overlay (use when your framework unmounts the page). */
    destroy: function () { if (S.tl) S.tl.kill(); S.tl = null; finish('destroyed'); S.started = false; },
    get state() { return { mode: S.tl ? (S.baseScale > 1 ? 'short' : 'full') : null, gateDone: S.gateDone, running: !!(S.tl && S.tl.isActive()) }; }
  };

  root.DalolxIntro = api;
  var cs = document.currentScript;
  if (cs && cs.hasAttribute('data-auto')) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { api.init(); });
    else api.init();
  }
})(window);
