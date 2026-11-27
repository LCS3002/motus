/* motus · Nodes prototype: motion. The app's eases (tokens.css: no bounce), tweens that can be retargeted
   mid-flight (a new one starts from where the old one is, so nothing ever jumps), and one frame loop that
   sleeps when nothing moves. ?still, ?shot and prefers-reduced-motion: everything lands at once. */
(function () {
  "use strict";

  function bezier(x1, y1, x2, y2) {
    const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
    const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
    const fx = (t) => ((ax * t + bx) * t + cx) * t, fy = (t) => ((ay * t + by) * t + cy) * t;
    const dfx = (t) => (3 * ax * t + 2 * bx) * t + cx;
    return function (x) {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      let t = x;
      for (let i = 0; i < 6; i++) {
        const e = fx(t) - x;
        if (Math.abs(e) < 1e-5) return fy(t);
        const d = dfx(t);
        if (Math.abs(d) < 1e-6) break;
        t -= e / d;
      }
      let lo = 0, hi = 1;
      t = x;
      for (let i = 0; i < 28; i++) {
        const e = fx(t) - x;
        if (Math.abs(e) < 1e-5) break;
        if (e > 0) hi = t; else lo = t;
        t = (lo + hi) / 2;
      }
      return fy(t);
    };
  }

  const q = new URLSearchParams(location.search);
  const still = q.has("still") || q.has("shot") || matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ease = bezier(0.2, 0.7, 0.2, 1), easeOut = bezier(0.16, 1, 0.3, 1), easeInOut = bezier(0.65, 0, 0.35, 1);
  const tweens = [], systems = [];
  let raf = 0, last = 0, skew = 0, frozen = false;

  function wake() { if (!raf && !frozen) raf = requestAnimationFrame(frame); }

  function frame(real) {
    raf = 0;
    const t = real + skew;
    const dt = last ? Math.min(50, Math.max(0.1, t - last)) : 16.7;
    last = t;
    let moved = false;
    const done = [];
    for (let i = tweens.length - 1; i >= 0; i--) {
      const w = tweens[i];
      if (w.t0 === null) w.t0 = t + w.delay;          // a tween starts on the frame clock, at the first frame that sees it
      const u = (t - w.t0) / w.ms;
      if (u < 0) continue;
      if (!w.on) { w.on = true; w.from = w.obj[w.key]; }
      moved = true;
      if (u >= 1) { w.obj[w.key] = w.to; tweens.splice(i, 1); if (w.done) done.push(w.done); }
      else w.obj[w.key] = w.from + (w.to - w.from) * w.ease(u);
    }
    for (const f of done) f();
    let busy = tweens.length > 0;
    for (const s of systems) if (s(t, dt, moved)) busy = true;
    if (busy || tweens.length) wake(); else last = 0;
  }

  /* obj[key] goes to value over ms. opt: ease, delay, from (set now), done. */
  function to(obj, key, value, ms, opt) {
    opt = opt || {};
    for (let i = tweens.length - 1; i >= 0; i--) if (tweens[i].obj === obj && tweens[i].key === key) tweens.splice(i, 1);
    if (opt.from !== undefined) obj[key] = opt.from;
    if (still || !ms) { obj[key] = value; wake(); if (opt.done) opt.done(); return; }
    tweens.push({ obj, key, to: value, t0: null, delay: opt.delay || 0, ms, ease: opt.ease || ease, done: opt.done, on: false, from: 0 });
    wake();
  }
  function stop(obj, key) {
    for (let i = tweens.length - 1; i >= 0; i--) if (tweens[i].obj === obj && (key === undefined || tweens[i].key === key)) tweens.splice(i, 1);
  }
  function moving(obj, key) { return tweens.some((w) => w.obj === obj && (key === undefined || w.key === key)); }

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  window.M = {
    still, ease, easeOut, easeInOut, to, stop, moving, wake, clamp,
    system(fn) { systems.push(fn); wake(); },
    /* for the look sheets: ms of frames at once, then (hold) nothing moves any more */
    run(ms, hold) {
      cancelAnimationFrame(raf); raf = 0;
      const t0 = performance.now();
      for (let t = 16.7; t <= ms; t += 16.7) { frame(t0 + t - skew); cancelAnimationFrame(raf); raf = 0; }
      skew += ms; frozen = !!hold;
      wake();
    },
    mix: (a, b, t) => a + (b - a) * t,
    smooth(a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); },
    /* towards a target without overshoot, the same at any frame rate */
    follow: (cur, target, dt, tau) => (still ? target : target + (cur - target) * Math.exp(-dt / tau)),
  };
})();
