/* Live's film mode (29 Nov 2026). The user: "film as an extra mode copying what you need from photo"; "you drive the
   movie, i direct"; then "work natively within this app to make the exact same style ... as we've done it for your
   previous film", "it also played the whole creation of the thing, the animation, the paths emerging, the basic
   undistorted principle first". For the final piece: cinematic widescreen shown on a monitor (2.39:1 letterboxed in
   1920 x 1080), 2.5 min at most, only what survived, no point clouds, short camera labels.

   The portfolio film (runs/_portfolio/_tools/film.py; its decisions: FILM_DECISIONS.md) rebuilt in the app, on ONE
   clock, its numbers kept:
   - The opening (24.2 s, the principle): the first camera's clip on a plane 14 m in front of it, fast at first, then
     slowed to 0.22x; the trackers fade in from 3.1 s; the view pulls back by dolly zoom while the clip's tracks are
     projected onto the ground, undistorted, with rays from the image plane to each foot; a three-quarter view, a hold
     that drifts; at 20.2 s the clip and the floor tracks roll back to frame 0 (2.5 s), then the ground, the projection
     and the footage are removed (2 s).
   - The performance: the first layer drawn again from its pass's recording (the phone bending the paths), the white
     (filmed) and violet (the phone's) cameras, the ghost of the original tracks faint on the floor (ORIGINAL TRACKS),
     the performance's traces (TURN, TILT, ROLL, CLIP) drawing themselves for about 10 s.
   - The build: the final piece's other layers, each drawn again from its own pass over its own window, in the order
     they were made (runs/_final/layers.json); those before it stand as they ended. Time weighted by what is drawn.
   - The finale (the finished piece), a fade to black.
   The look: Live's own lines at the portfolio's widths (k = width / 1500), the cameras as bodies only, the dashes fixed
   in the world, then film.py's grade (filmfx.js): bloom, a faint cool gradient, a gentle curve, vignette, grain; the
   footage's own look handing over to it at 2 s. Labels as film.py's (short caps, one plain line, pinned to a real
   thing, one at a time), the cameras' short names among them.
   The camera: keys (target, turn, down, distance, FOV, roll) with a smooth path through them, at rest at both ends of
   a shot; a key marked Cut begins a new shot (a 1.4 s dissolve in the render, none in the first 25 s); a shot can be
   Smooth (no overshoot, as the opening) and show the drawing cameras, all or none. Script writes a first pass of shots
   and labels (the user directs from there).
   Rendered in the app (Draft: 640 x 268, 10 fps; Full: 1920 x 804, 30 fps, motion blur, dissolves), letterboxed into
   16:9 by ffmpeg: runs/_film/renders/. The film: runs/_film/<name>.json, saved as it changes.
   A page of its own (/live?final=1&film=1); Leave opens the final piece again. */
import * as THREE from "three";
import { RAMP, RAMP_MAP, GRADIENTS, setRampMap, groundHeight } from "./projection.js";
import { Replay } from "./replay.js";
import { PERFORMED } from "./record.js";
import { SOLID } from "./rules.js";
import { Segs, lineMaterial } from "./lines.js";
import { makeFx } from "./filmfx.js";

const PANEL_W = 300, BAR_H = 44, MARGIN = 28, TL_H = 86;
const ASPECT = 2.39;
const DEG = Math.PI / 180;
const MAX_LEN = 180;                                // s: the user, "2.5min max"; 29 Nov: "feel free to stretch the film to 3 min"
const LIMIT = { turn: 10, travel: 24 };             // °/s, m/s (film.py: 10 °/s, 8 m/s; the piece is ~5x its size)
// film.py's opening, its numbers
const DP = 14;                                      // m: the footage plane in front of its camera
const CLIP_SLOW = 0.22, T_STAGE1 = 20.2, T_RB = 2.5, T_FADE0 = 22.2, T_REMOVE = 2.0;
const OPEN = T_FADE0 + T_REMOVE;                    // 24.2 s: the performance starts here
const FILM_MAX = 180;                               // the film's longest (the user, 29 Nov: "stretch the film to 3 min")
const GHOST_LEN = 19, SCORE = [OPEN + 0.8, OPEN + 11.6], DISS = 0.7, NO_DISS = 25, EASE_A = 0.45, FILLK = 2.2, CAMS_NEAR = 24;
const FOOT = { f0: 0, f1: 177 };                    // the clip's frames the opening plays (film.py's clip: 176)
const DOC = { format: "motus-live-film", version: 2, name: "final", finale: 60, parts: {}, keys: [], labels: [],
              look: { kmul: 1, ctx: 1, flat: true, ramp: null }, openCam: null, context: { back: 70, len: 5 } };
const BIN = 0.5;
const S_LAB = ["TURN", "TILT", "ROLL", "CLIP"];
const FONT = "Consolas, ui-monospace, monospace";
const VIOLET_RGBA = (a) => `rgba(155,130,217,${a})`, VIOLET_RGB = "155,130,217";

/** "North-west 2 · trafalgar6847" -> "NW2 6847". */
export function shortName(name) {
  const [where, clip] = String(name).split(" · ");
  const ab = (where || "").replace(/north/gi, "N").replace(/south/gi, "S").replace(/east/gi, "E").replace(/west/gi, "W")
    .replace(/[-\s]/g, "").toUpperCase();
  return `${ab} ${(clip || "").replace(/^\D+/, "")}`.trim();
}

const fmt = (s) => { const m = Math.floor(s / 60); return `${m}:${(s - 60 * m).toFixed(1).padStart(4, "0")}`; };
const clock = (ms) => new Date(ms).toTimeString().slice(0, 8);
const wrap180 = (a) => ((a + 540) % 360) - 180;
const smooth = (x) => { x = Math.min(Math.max(x, 0), 1); return x * x * x * (x * (6 * x - 15) + 10); };
const vfovOf = (hfov) => 2 * Math.atan(Math.tan(hfov * DEG / 2) / ASPECT) / DEG;

/** A cubic spline through (ts, ys), at rest at both ends (each shot eases in and out). */
function spline(ts, ys) {
  const n = ts.length;
  if (n === 1) return () => ys[0];
  const h = [], a = new Float64Array(n), b = new Float64Array(n), c = new Float64Array(n), d = new Float64Array(n);
  for (let i = 0; i < n - 1; i++) h.push(Math.max(1e-6, ts[i + 1] - ts[i]));
  b[0] = 2 * h[0]; c[0] = h[0]; d[0] = 6 * ((ys[1] - ys[0]) / h[0]);
  for (let i = 1; i < n - 1; i++) {
    a[i] = h[i - 1]; b[i] = 2 * (h[i - 1] + h[i]); c[i] = h[i];
    d[i] = 6 * ((ys[i + 1] - ys[i]) / h[i] - (ys[i] - ys[i - 1]) / h[i - 1]);
  }
  a[n - 1] = h[n - 2]; b[n - 1] = 2 * h[n - 2]; d[n - 1] = -6 * ((ys[n - 1] - ys[n - 2]) / h[n - 2]);
  for (let i = 1; i < n; i++) { const w = a[i] / b[i - 1]; b[i] -= w * c[i - 1]; d[i] -= w * d[i - 1]; }
  const M = new Float64Array(n);
  M[n - 1] = d[n - 1] / b[n - 1];
  for (let i = n - 2; i >= 0; i--) M[i] = (d[i] - c[i] * M[i + 1]) / b[i];
  return (t) => {
    if (t <= ts[0]) return ys[0];
    if (t >= ts[n - 1]) return ys[n - 1];
    let i = 0;
    while (i < n - 2 && t > ts[i + 1]) i++;
    const hh = h[i], A = (ts[i + 1] - t) / hh, B = (t - ts[i]) / hh;
    return A * ys[i] + B * ys[i + 1] + ((A * A * A - A) * M[i] + (B * B * B - B) * M[i + 1]) * hh * hh / 6;
  };
}

/** A monotone cubic (PCHIP, as scipy's PchipInterpolator): no overshoot between keys (film.py's opening). */
function pchip(ts, ys) {
  const n = ts.length;
  if (n === 1) return () => ys[0];
  const h = [], del = [];
  for (let i = 0; i < n - 1; i++) { h.push(Math.max(1e-6, ts[i + 1] - ts[i])); del.push((ys[i + 1] - ys[i]) / h[i]); }
  const m = new Float64Array(n);
  if (n === 2) { m[0] = m[1] = del[0]; }
  else {
    for (let i = 1; i < n - 1; i++) {
      if (del[i - 1] * del[i] <= 0) m[i] = 0;
      else { const w1 = 2 * h[i] + h[i - 1], w2 = h[i] + 2 * h[i - 1]; m[i] = (w1 + w2) / (w1 / del[i - 1] + w2 / del[i]); }
    }
    const end = (h0, h1, d0, d1) => {
      let d = ((2 * h0 + h1) * d0 - h0 * d1) / (h0 + h1);
      if (Math.sign(d) !== Math.sign(d0)) d = 0;
      else if (Math.sign(d0) !== Math.sign(d1) && Math.abs(d) > Math.abs(3 * d0)) d = 3 * d0;
      return d;
    };
    m[0] = end(h[0], h[1], del[0], del[1]);
    m[n - 1] = end(h[n - 2], h[n - 3], del[n - 2], del[n - 3]);
  }
  return (t) => {
    if (t <= ts[0]) return ys[0];
    if (t >= ts[n - 1]) return ys[n - 1];
    let i = 0;
    while (i < n - 2 && t > ts[i + 1]) i++;
    const hh = h[i], s = (t - ts[i]) / hh, s2 = s * s, s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * ys[i] + (s3 - 2 * s2 + s) * hh * m[i] + (-2 * s3 + 3 * s2) * ys[i + 1] + (s3 - s2) * hh * m[i + 1];
  };
}

export function makeFilm(api) {
  const { renderer, scene3 } = api;
  const $ = (s) => document.querySelector(s);
  const panel = $("#film-panel"), frameEl = $("#film-frame"), tlEl = $("#film-tl");
  const pc = new THREE.PerspectiveCamera(35, ASPECT, 0.1, 1e5);
  const V = { target: new THREE.Vector3(), az: 215, el: 16, dist: 200, fov: 35, roll: 0 };   // the free view (or the key being edited)
  let active = false, built = false, busy = false, playing = false, free = false, drag = null, tlDrag = null, rendering = null;
  let rect = { x: 0, y: 0, w: 1, h: 1 }, F = null, SS = null, cur = null, f = 0, keysVer = 0, pathCache = null;
  let saveTimer = null, lastSay = "", prof = null, fx = null, OP = null, lookK = -1, frameNo = 0;
  // the pick mode (the user, 29 Nov: "let me choose the ending position and a few interior shots, in some camera mode"):
  // Walk: the free view first person (W A S D, Q / E down / up, Shift faster, drag looks, wheel steps); picks in F.picks
  let walk = false, shift = false;
  const held = new Set();
  const anchors = new Map();                         // a label's anchor, chosen once: index -> {P (world) | null}

  // ------------------------------------------------------------------------------------------------ the session
  /** The final piece's layers on the session's clock, and its parts (what the film draws, in order). */
  async function loadSession() {
    const fin = await api.fetchOk("/api/live/final", "json");
    const list = fin.layer_list || [];
    if (!list.length) throw new Error("the final piece has no layers.json (runs/_final/): nothing to replay");
    const recs = new Map();
    await Promise.all([...new Set(list.map((l) => l.pass))].map(async (id) => recs.set(id, await api.fetchRecording({ run: fin.run_path, id }))));
    const layers = list.map((l, i) => {
      const { m, data } = recs.get(l.pass), c = data.clock;
      const k0 = Math.min(l.k0 | 0, c.n - 1), k1 = Math.min(l.k1 | 0, c.n - 1), st0 = Date.parse(m.started);
      return { i, cam: l.camera, pass: l.pass, pts: l.points_drawn | 0, k0, k1, t0: c.t[k0], t1: c.t[k1], started: st0,
               w0: st0 + 1000 * c.t[k0], w1: st0 + 1000 * c.t[k1] };
    });
    const parts = [];
    for (const l of layers.filter((x) => x.pts > 1000).sort((p, q) => p.w0 - q.w0)) {
      const p = parts.find((q) => q.pass === l.pass && l.t0 <= q.t1 && l.t1 >= q.t0);
      if (p) { p.layers.push(l); p.t0 = Math.min(p.t0, l.t0); p.t1 = Math.max(p.t1, l.t1); }
      else parts.push({ pass: l.pass, t0: l.t0, t1: l.t1, started: l.started, layers: [l] });
    }
    parts.sort((p, q) => (p.started + 1000 * p.t0) - (q.started + 1000 * q.t0));
    for (const p of parts) {
      p.key = `${p.pass}@${Math.round(p.t0)}`;
      p.cams = [...new Set(p.layers.map((l) => l.cam))];
      p.label = p.cams.map(shortName).join(" + ");
      p.rec = recs.get(p.pass).data;
      edit(p);
      weigh(p);
    }
    return { fin, layers, parts };
  }

  /* The attempts that did not make it, edited out (the user, 29 Nov: "edit out the failed attempts, only play the
     attempts that actually stacked or solo made it into the final piece"). The drawing follows the clip frame: going
     back in the clip clears what lies after it, and those frames are drawn again with the new aim. So a row's drawing
     survives only if no later row of its layer's window goes back below its frame; the others still move the camera
     but draw nothing (a film-only copy of the recording: Live's own replay is untouched) and get no film time (weigh).
     The finished drawing is the same (checked: _verify). p.keep: camera -> 1 for each row kept. */
  function edit(p) {
    p.keep = new Map();
    const wrapped = new Map();
    for (const l of p.layers) {
      const rows = p.rec.cams.get(l.cam);
      if (!rows) continue;
      const keep = new Uint8Array(rows.n), fr = new Int32Array(rows.n);
      let lo = 0;
      while (lo < rows.n && rows.k(lo) < l.k0) lo++;
      let hi = lo;
      while (hi < rows.n && rows.k(hi) <= l.k1) hi++;
      let min = Infinity;
      for (let r = hi - 1; r >= lo; r--) {
        if (!(rows.flags(r) & PERFORMED)) continue;
        const f = rows.frame(r);
        if (f <= min) keep[r] = 1;
        if (f < min) min = f;
      }
      let last = -1;                                                 // a dropped row holds the last kept frame (nothing hidden)
      for (let r = 0; r < rows.n; r++) { if (keep[r]) last = rows.frame(r); fr[r] = keep[r] || last < 0 ? rows.frame(r) : last; }
      wrapped.set(l.cam, { ...rows, flags: (r) => (keep[r] ? rows.flags(r) : rows.flags(r) & ~PERFORMED), frame: (r) => fr[r] });
      p.keep.set(l.cam, keep);
    }
    p.recF = Object.create(p.rec);
    p.recF.cams = new Map([...p.rec.cams].map(([n, rows]) => [n, wrapped.get(n) || rows]));
  }

  /* A part's time weighted by what is drawn: every bin with a kept row a little, the rest by the new clip frames drawn
     in it (smoothed), so the film's time passes quickly where the clip stands still; the stretches of the attempts
     edited out get none. p.cum: the weights summed over the bins; p.cutS: the seconds edited out. */
  function weigh(p) {
    const c = p.rec.clock, nb = Math.max(1, Math.ceil((p.t1 - p.t0) / BIN)), act = new Float64Array(nb), has = new Uint8Array(nb);
    for (const name of p.cams) {
      const rows = p.rec.cams.get(name), keep = p.keep.get(name);
      if (!rows || !keep) continue;
      let top = -1;
      for (let r = 0; r < rows.n; r++) {
        if (!keep[r]) continue;
        const t = c.t[Math.min(rows.k(r), c.n - 1)];
        if (t < p.t0) continue;
        if (t > p.t1) break;
        const fr = rows.frame(r), b = Math.min(nb - 1, Math.floor((t - p.t0) / BIN));
        has[b] = 1;
        if (top < 0) top = fr;
        if (fr > top) { act[b] += fr - top; top = fr; }
      }
    }
    const sm = new Float64Array(nb);
    for (let i = 0; i < nb; i++) { let s = 0, n = 0; for (let j = Math.max(0, i - 2); j <= Math.min(nb - 1, i + 2); j++) { s += act[j]; n++; } sm[i] = s / n; }
    let mx = 1e-9;
    for (const v of sm) mx = Math.max(mx, v);
    // before the clip first moves on and after it last does (the phone picked up, put down: its pose swinging, nothing new
    // drawn) no film time: those rows play at the part's edges (the user, 29 Nov: the short sudden movements)
    let a0 = act.findIndex((x) => x > 0), a1 = nb - 1;
    while (a1 > 0 && !(act[a1] > 0)) a1--;
    const any = has.some((x) => x), on = (i) => (a0 < 0 ? true : i >= a0 && i <= a1);
    p.cum = new Float64Array(nb + 1);
    let kept = 0;
    for (let i = 0; i < nb; i++) { const w = (has[i] || !any) && on(i) ? 0.12 + sm[i] / mx : 0; if (w > 0) kept++; p.cum[i + 1] = p.cum[i] + w; }
    p.nb = nb;
    p.cutS = BIN * (nb - kept);
    p.span = a0 < 0 ? [p.t0, p.t1] : [p.t0 + a0 * BIN, p.t0 + (a1 + 1) * BIN];
  }

  /** The film time of part i's session time t (the inverse of partTime). */
  function filmOf(i, t) {
    const p = SS.parts[i], x = Math.max(0, Math.min(p.nb, (t - p.t0) / BIN)), b = Math.min(p.nb - 1, Math.floor(x));
    const cu = p.cum[b] + (x - b) * (p.cum[b + 1] - p.cum[b]);
    return partStart(i) + dur(p) * cu / Math.max(1e-9, p.cum[p.nb]);
  }

  /** A part's session time at u (0..1 of its film time). */
  function partTime(p, u) {
    if (u >= 1) return p.t1;                                         // (the rows after the clip last moved on: all at the part's end)
    const want = Math.max(0, Math.min(1, u)) * p.cum[p.nb];
    let lo = 0, hi = p.nb;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (p.cum[mid] <= want) lo = mid; else hi = mid; }
    const w = p.cum[lo + 1] - p.cum[lo], fr = w > 0 ? (want - p.cum[lo]) / w : 0;
    return Math.min(p.t1, p.t0 + (lo + fr) * BIN);
  }

  // ------------------------------------------------------------------------------------------------ the clock
  const dur = (p) => Math.max(0.5, +F.parts[p.key] || 1);
  const total = () => OPEN + SS.parts.reduce((a, p) => a + dur(p), 0) + F.finale;
  const partStart = (i) => OPEN + SS.parts.slice(0, i).reduce((a, p) => a + dur(p), 0);

  /** Each part's film time: by the square root of what it draws, filling the film to 2.5 min (the first part at
      least 14 s: the traces run 11.6 s into it; the others at least 4 s). */
  function defaultDurations(len = MAX_LEN) {
    const build = Math.max(10, len - OPEN - F.finale), w = SS.parts.map((p) => Math.sqrt(p.cum[p.nb]));
    const mins = SS.parts.map((_, i) => (i === 0 ? 14 : 4));
    let fixed = w.map(() => false), raw = w.slice();
    for (let it = 0; it < 6; it++) {
      const fixedSum = mins.reduce((a, m, i) => a + (fixed[i] ? m : 0), 0), freeW = w.reduce((a, x, i) => a + (fixed[i] ? 0 : x), 0);
      raw = w.map((x, i) => (fixed[i] ? mins[i] : (build - fixedSum) * x / Math.max(1e-9, freeW)));
      const more = raw.map((x, i) => fixed[i] || x < mins[i]);
      if (more.every((x, i) => x === fixed[i])) break;
      fixed = more;
    }
    const d = raw.map((x) => Math.max(0.5, Math.round(10 * x) / 10));
    const big = d.indexOf(Math.max(...d));
    d[big] = Math.round(10 * (d[big] + build - d.reduce((a, b) => a + b, 0))) / 10;     // the rounding's rest: exactly 2:30
    SS.parts.forEach((p, i) => { F.parts[p.key] = d[i]; });
  }

  /** Film time -> where the session is: {phase: opening | part | finale, i, part, t (its pass's clock), a (its start)}. */
  function at(ft) {
    if (ft < OPEN) return { phase: "opening", i: -1, part: null, t: 0 };
    let a = OPEN;
    for (let i = 0; i < SS.parts.length; i++) {
      const p = SS.parts[i], D = dur(p);
      if (ft < a + D) return { phase: "part", i, part: p, a, t: partTime(p, (ft - a) / D) };
      a += D;
    }
    return { phase: "finale", i: SS.parts.length, part: null, t: 0 };
  }

  const spotsAll = () => { const L = api.L(); return L ? [...L.spots, ...L.parked] : []; };
  const world = (sp, p) => new THREE.Vector3(p[0] + sp.offset[0], p[1] + sp.offset[1], p[2] + sp.offset[2]);

  /* The scene's drawing at film time ft: the layers standing, the part being drawn replayed to its moment. budget (ms):
     how long the replay may run now (the preview: a slice a frame, the drawing catching up; a render: all). */
  function apply(ft, budget = Infinity) {
    const s = at(ft), now = s.phase === "opening" ? -Infinity : s.phase === "finale" ? Infinity : s.part.started + 1000 * s.t;
    const live = new Set(), liveCams = new Set();
    if (s.phase === "part") for (const l of s.part.layers) if (s.t >= l.t0 && s.t < l.t1) { live.add(l.i); liveCams.add(l.cam); }
    if (s.phase !== "finale" && SS.parts.length) {                 // the opening: the first part at its start (its camera where it began)
      const i = s.phase === "part" ? s.i : 0, t = s.phase === "part" ? s.t : SS.parts[0].t0;
      if (!cur || cur.i !== i || t < cur.t - 1e-6) startPart(i);
      const t0 = performance.now(), k0 = cur.play.k, c = cur.play.rec.clock;
      while (cur.play.k < c.n && c.t[cur.play.k] <= t + 1e-9) { cur.play.step(); if (performance.now() - t0 > budget) break; }
      cur.behind = cur.play.k < c.n && c.t[cur.play.k] <= t + 1e-9;
      const t1 = performance.now();
      cur.t = cur.behind ? c.t[Math.max(0, cur.play.k - 1)] : t;
      for (const name of cur.play.take()) {
        const sp = cur.spots.get(name);
        if (!sp) continue;
        sp.cams.update(cur.play.cams.get(name));
        sp.tracks.build(cur.play.frame.get(name));
        cur.frame.set(name, cur.play.frame.get(name));
      }
      prof = { rows: cur.play.k - k0, advance: t1 - t0, build: performance.now() - t1, behind: cur.behind };
    } else if (cur) endPart();
    s.behind = !!(cur && cur.behind);
    s.now = now; s.live = live;
    s.liveCams = [...liveCams];
    s.shownCams = s.phase === "opening" ? (OP ? [OP.sp.name] : SS.parts[0] ? SS.parts[0].cams : []) : s.liveCams;
    shows(s);
    return s;
  }

  /** What is shown at s: the layers standing, the drawing cameras' lines (again after Live's look, which hides a
      parked camera's lines). */
  function shows(s) {
    const items = api.past.items;
    api.past.group.visible = true;
    items.forEach((it, i) => { const l = SS.layers[i]; it.obj.visible = !!l && s.now >= l.w1 && !s.live.has(i); });
    for (const sp of spotsAll()) {
      sp.tracks.group.visible = s.liveCams.includes(sp.name);
      sp.cams.plane.visible = false;
      sp.drag.group.visible = false;
    }
  }

  function startPart(i) {
    if (cur) endPart();
    const p = SS.parts[i], spots = new Map(), tracks = new Map();
    for (const n of p.cams) {
      const sp = api.camOf(n);
      if (!sp) continue;
      sp.tracks.setMode("performed");
      sp.tracks.resetPerformed();
      spots.set(n, sp); tracks.set(n, sp.tracks);
    }
    // the rows before the part's first layer only move the cameras (nothing of them is in the film): stepped without
    // drawing, the threshold they set kept; its cameras join at that row and draw from there
    const play = new Replay(p.recF || p.rec, new Map()), kStart = Math.min(...p.layers.map((l) => l.k0));
    let thr = null;
    play.onEvent = (e) => { if (e.type === "pass_start") thr = (e.value && e.value.threshold) || 1; else if (e.type === "threshold") thr = e.value; };
    while (play.k < kStart) play.step();
    play.onEvent = null;
    play.tracks = tracks;
    if (thr != null) play._threshold(thr);
    play.take();
    cur = { i, play, t: -1, spots, frame: new Map(), behind: false };
  }

  function endPart() {
    for (const sp of cur.spots.values()) { sp.tracks.resetPerformed(); sp.tracks.build(0); }
    cur = null;
  }

  // ------------------------------------------------------------------------------------------------ the opening (film.py)
  /** The first camera's clip, its plane, its tracks: ready for the opening. */
  async function loadOpening() {
    const p0 = SS.parts[0], name = F.openCam && api.camOf(F.openCam) ? F.openCam : p0.cams[0], sp = api.camOf(name);
    if (!sp) throw new Error(`the opening: no camera ${name}`);
    const info = await api.postJson("/api/live/film", { action: "opening", run: sp.run.replace(/[\\/]live$/, ""), f0: FOOT.f0, f1: FOOT.f1 });
    const sc = sp.sc, R = sc.R_wc, C = world(sp, sc.C);
    const fwd = new THREE.Vector3(R[2], R[5], R[8]), xr = new THREE.Vector3(R[0], R[3], R[6]), yd = new THREE.Vector3(R[1], R[4], R[7]);
    const hfov = 2 * Math.atan(sc.W / (2 * sc.K[0])) / DEG;
    const up = new THREE.Vector3(0, 0, 1).addScaledVector(fwd, -fwd.z).normalize(), camUp = yd.clone().negate();
    const roll = Math.atan2(fwd.dot(new THREE.Vector3().crossVectors(up, camUp)), up.dot(camUp)) / DEG;
    // the plane: the image's corners at depth DP (Live's own camera model: pixel -> sc.Minv)
    const M = sc.Minv, corner = (u, v) => {
      const d = [M[0] * u + M[1] * v + M[2], M[3] * u + M[4] * v + M[5], M[6] * u + M[7] * v + M[8]];
      const k = DP / (d[0] * fwd.x + d[1] * fwd.y + d[2] * fwd.z);
      return [sc.C[0] + k * d[0], sc.C[1] + k * d[1], sc.C[2] + k * d[2]];
    };
    const cs = [corner(0, 0), corner(sc.W, 0), corner(sc.W, sc.H), corner(0, sc.H)];
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(cs.flat()), 3));
    g.setAttribute("uv", new THREE.BufferAttribute(Float32Array.from([0, 1, 1, 1, 1, 0, 0, 0]), 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const vid = (name) => Object.assign(document.createElement("video"), { src: `/api/live/film/asset?name=${encodeURIComponent(name)}`, muted: true, playsInline: true, preload: "auto" });
    const vA = vid(info.A), vB = vid(info.B);
    // each frame through a 2D canvas: a video handed to WebGL directly comes out black in headless Chrome (the film tool)
    const tex = (v) => {
      const c = Object.assign(document.createElement("canvas"), { width: v.videoWidth || 1280, height: v.videoHeight || 720 });
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
      t.userData.draw = () => { c.getContext("2d").drawImage(v, 0, 0, c.width, c.height); t.needsUpdate = true; };
      return t;
    };
    const mat = new THREE.ShaderMaterial({
      // a brighter clip brought to the first one's exposure (6847's mean, 116): the grade was made on it
      uniforms: { tA: { value: tex(vA) }, tB: { value: tex(vB) }, uMix: { value: 0 }, uOp: { value: 1 }, uGain: { value: Math.min(1, 116 / (info.mean || 116)) } },
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: "uniform sampler2D tA, tB; uniform float uMix, uOp, uGain; varying vec2 vUv;\nvoid main() { gl_FragColor = vec4(uGain * mix(texture2D(tA, vUv).rgb, texture2D(tB, vUv).rgb, uMix), uOp); }",
      side: THREE.DoubleSide, transparent: true, toneMapped: false });
    const plane = new THREE.Mesh(g, mat);
    plane.frustumCulled = false;
    plane.visible = false;
    sp.group.add(plane);
    // the homography layer: the clip's tracks on the ground (true, undistorted), the rays to the feet; the ghost after
    const proj = new Segs(30000, lineMaterial({ width: 1.5, vertexColors: true, opacity: 1 }), { order: 7 });
    proj.obj.visible = false;
    sp.group.add(proj.obj);
    // the ghost (ORIGINAL TRACKS) belongs to the first part's camera, the one the phone bends next (the opening may be another)
    const sp0 = api.camOf(p0.cams[0]) || sp, gseg = new Segs(30000, lineMaterial({ width: 1.5, vertexColors: true, opacity: 1 }), { order: 7 });
    gseg.obj.visible = false;
    sp0.group.add(gseg.obj);
    // the clip's tracks on the ground (its first FOOT.f1 frames): their centre and size, for the view after the removal
    const dd = sp.data, n1 = dd.frameStart[Math.min(FOOT.f1 + 1, dd.frames)], tp = [];
    for (let i = 0; i < n1; i += Math.max(1, Math.floor(n1 / 4000))) { const x = dd.X[3 * i]; if (Number.isFinite(x)) tp.push(world(sp, [x, dd.X[3 * i + 1], dd.X[3 * i + 2]])); }
    const med = tp.length ? new THREE.Vector3(...[0, 1, 2].map((k) => { const v = tp.map((q) => q.getComponent(k)).sort((a, b) => a - b); return v[v.length >> 1]; })) : C.clone();
    const rr = tp.map((q) => q.distanceTo(med)).sort((a, b) => a - b), geoOp = { c: med, R: rr.length ? rr[Math.floor(0.9 * (rr.length - 1))] : 10 };
    await Promise.all([vA, vB].map((v) => new Promise((res) => { if (v.readyState >= 2) res(); else { v.addEventListener("loadeddata", res, { once: true }); v.addEventListener("error", res, { once: true }); } })));
    // the clip's frame at film time t: fast at the very start, easing down to CLIP_SLOW by 3 s (film.py clip_speed)
    const fps = info.fps || 30, last = info.f1 - info.f0, cg = [0];
    for (let i = 1; i < 120 * 60; i++) {
      const t = i / 120, sp_ = CLIP_SLOW + (1 - CLIP_SLOW) * (1 - smooth((t - 1.25) / 1.75));
      cg.push(cg[i - 1] + sp_ * fps / 120);
    }
    const TA = cg.findIndex((x) => x >= last) / 120;
    OP = { sp, info, C, fwd, xr, yd, hfov, roll, plane, mat, vA, vB, proj, last, cg, TA, hw0: DP * Math.tan(hfov * DEG / 2),
           P0: C.clone().addScaledVector(fwd, DP), want: { A: -1, B: -1 }, shown: { A: -1, B: -1 }, ghostF: -1, projKey: "",
           ghost: { sp: sp0, segs: gseg, key: "" }, geo: geoOp };
  }

  /** The clip's frame (from FOOT.f0) at film time ft: forward once, held, rolled back to 0 (film.py foot_frame). */
  function footFrame(ft) {
    if (ft < OP.TA) return Math.min(OP.cg[Math.min(OP.cg.length - 1, Math.round(ft * 120))], OP.last);
    if (ft < T_STAGE1) return OP.last;
    if (ft < T_STAGE1 + T_RB) return OP.last * (1 - smooth((ft - T_STAGE1) / T_RB));
    return 0;
  }

  /** A video at frame j of its asset (wait: until it is there). */
  function seekVideo(v, key, j, wait) {
    const t = (j + 0.5) / 30, op = OP;                             // (this opening's: another camera's may replace it meanwhile)
    if (op.shown[key] === j) return Promise.resolve();
    if (op.want[key] === j && !wait) return Promise.resolve();
    op.want[key] = j;
    return new Promise((res) => {
      let done = false;
      const fin = () => { if (done) return; done = true; if (OP !== op) return res(); op.shown[key] = j; op.mat.uniforms[key === "A" ? "tA" : "tB"].value.userData.draw(); res(); };
      v.addEventListener("seeked", () => { if (v.requestVideoFrameCallback) { v.requestVideoFrameCallback(fin); setTimeout(fin, 250); } else fin(); }, { once: true });
      v.currentTime = t;
      if (!wait) res();
    });
  }

  /** The opening at film time ft: the footage plane, the projection layer (or the ghost), the ground's fade. */
  async function opening(ft, s, wait) {
    if (!OP) return;
    const pOp = 1 - smooth((ft - T_FADE0) / T_REMOVE), onPlane = ft < OPEN && pOp > 0.01;
    OP.plane.visible = onPlane;
    if (onPlane) {
      const fi = footFrame(ft), j = Math.max(0, Math.min(OP.info.frames - 1, Math.round(fi * OP.info.sub)));
      const aTr = smooth((ft - 3.1) / 1.0);
      OP.mat.uniforms.uMix.value = aTr;
      OP.mat.uniforms.uOp.value = pOp;
      const top = ft < 3.4;                                          // on top while the view is inside the camera
      OP.mat.depthTest = !top; OP.mat.depthWrite = false; OP.plane.renderOrder = top ? 100 : 5;
      const jobs = [seekVideo(OP.vA, "A", j, wait)];
      if (aTr > 0) jobs.push(seekVideo(OP.vB, "B", j, wait));
      if (wait) await Promise.all(jobs);
    }
    // the opening's camera as filmed (its violet one too) while the principle plays, when it is not the first part's
    if (ft < OPEN && OP.ghost.sp !== OP.sp) { const sc = OP.sp.sc; OP.sp.cams.update({ R_wc: sc.R_wc, R_cw: sc.R_cw, C: sc.C }); }
    // the homography layer: while the clip plays, its tracks on the floor and the rays to the feet
    const P = OP.proj, inProj = ft > 1.2 && ft < OPEN + 0.1;
    const fEnd = inProj ? FOOT.f0 + Math.min(Math.round(footFrame(ft)), OP.last) : -1;
    const alpha = !inProj ? 0 : ft < T_FADE0 ? 1 : 1 - smooth((ft - T_FADE0) / T_REMOVE);
    P.obj.visible = alpha > 0.003 && fEnd >= 0;
    P.material.opacity = alpha;
    if (P.obj.visible) fillProj(P, OP.sp, fEnd, ft < OPEN, false, OP, "projKey");
    // after the removal the ghost: the first part's camera's original tracks, white, as far as its clip is drawn
    const G = OP.ghost, gs = G.segs;
    let ga = 0, gEnd = -1;
    if (s.phase === "part" && s.i === 0 && ft < OPEN + GHOST_LEN) {
      const sp = cur && cur.spots.get(G.sp.name), pf = sp ? sp.tracks.perfFrame : -1;
      gEnd = Math.max(pf, FOOT.f1);                                // its first clip's original tracks, as far as drawn
      ga = 0.55 * smooth((ft - OPEN) / 2) * (1 - smooth((ft - (OPEN + GHOST_LEN - 3)) / 3));
    }
    gs.obj.visible = ga > 0.003 && gEnd >= 0;
    gs.material.opacity = ga;
    if (gs.obj.visible) fillProj(gs, G.sp, gEnd, false, true, G, "key");
  }

  /** A camera's tracks on the ground up to frame fEnd (true, undistorted: speed colours, or white for the ghost), with
      the rays from its image plane to the feet of fEnd and a tick up. Rebuilt only when that changes. */
  function fillProj(P, sp, fEnd, rays, white, store, kn) {
    const d = sp.data, pr = d.pairs, X = d.X;
    fEnd = Math.min(fEnd, d.frames - 1);
    const key = `${fEnd}|${rays}|${white}`;
    if (store[kn] === key) return;
    store[kn] = key;
    const nSeg = pr.start[Math.min(fEnd + 1, d.frames)];
    let k = 0;
    P.reserve(nSeg + (rays ? 2 * (d.frameStart[Math.min(fEnd + 1, d.frames)] - d.frameStart[fEnd]) : 0) + 8);
    for (let q = 0; q < nSeg; q++) {
      if (!pr.near[q]) continue;
      const a = 3 * pr.A[q], b = 3 * pr.B[q];
      if (!(Number.isFinite(X[a]) && Number.isFinite(X[b]))) continue;
      let r, g, bl;
      if (white) r = g = bl = 0.95;
      else { const c = 3 * Math.min(255, Math.max(0, Math.round(255 * d.speed[pr.B[q]] / 6))); r = RAMP[c]; g = RAMP[c + 1]; bl = RAMP[c + 2]; }
      P.set(k++, X[a], X[a + 1], X[a + 2] + 0.03, X[b], X[b + 1], X[b + 2] + 0.03, r, g, bl);
    }
    if (rays) {                                                      // from the image plane to each foot now, and a tick up
      const C = sp.sc.C, R = sp.sc.R_wc, fw = { x: R[2], y: R[5], z: R[8] };
      for (let i = d.frameStart[fEnd]; i < d.frameStart[fEnd + 1]; i++) {
        const gx = X[3 * i], gy = X[3 * i + 1], gz = X[3 * i + 2] + 0.03;
        if (!Number.isFinite(gx)) continue;
        const vx = gx - C[0], vy = gy - C[1], vz = gz - C[2], dp = vx * fw.x + vy * fw.y + vz * fw.z;
        if (!(dp > 1) || Math.hypot(vx, vy, vz) >= 35) continue;
        const kk = DP / dp;
        P.set(k++, C[0] + kk * vx, C[1] + kk * vy, C[2] + kk * vz, gx, gy, gz, 0.92, 0.92, 0.92);
        P.set(k++, gx, gy, gz, gx, gy, gz + 0.7, 0.92, 0.92, 0.92);
      }
    }
    P.commit(k);
  }

  /** The opening on another camera (the user, 29 Nov: "take another clip for the beginning demonstration"): its
      footage (made once), its keys and its label again; the rest of the film as it is. */
  async function setOpenCam(name) {
    if (busy || rendering || !SS) return;
    F.openCam = name;
    busy = true;
    say(`The opening on ${shortName(name)}: its footage (made once, about a minute)…`);
    try {
      disposeOpening();
      await loadOpening();
      const op = openingKeys(), rest = F.keys.filter((k) => k.t >= OPEN - 1e-6).sort((a, b) => a.t - b.t);
      if (rest[0]) rest[0].cut = true;                              // the performance begins on a cut
      F.keys = [...op.keys, ...rest];
      F.labels = [op.label, ...(F.labels || []).filter((l) => !(l.kind === "cam" && l.t0 < OPEN))];
      anchors.clear(); keysVer++; changed(false);
      say(`The opening is on ${shortName(OP.sp.name)}`);
    } catch (e) { say(`Opening: ${e.message}`, true); console.error(e); }
    finally { busy = false; syncAll(); }
  }

  function disposeOpening() {
    if (!OP) return;
    for (const o of [OP.plane, OP.proj.obj, OP.ghost.segs.obj]) if (o.parent) o.parent.remove(o);
    OP.plane.geometry.dispose(); OP.mat.dispose(); OP.proj.dispose(); OP.ghost.segs.dispose();
    for (const v of [OP.vA, OP.vB]) { v.pause(); v.removeAttribute("src"); v.load(); }
    OP = null;
  }

  // ------------------------------------------------------------------------------------------------ the look (film.py's)
  /** Live's own look at width k (k = width / 1500 x Lines), the cameras as bodies (pack.py packCams), the dashes fixed
      in the world, the ground and the context faded as the opening removes them and the build brings them back. */
  function look(ft, s, cssW, cssH, view) {
    const L = api.L();
    if (!L) return;
    const k = cssW / 1500 * (F.look.kmul || 1);
    if (Math.abs(k - lookK) > 1e-6) { api.applyLook(k); lookK = k; shows(s); }
    const removed = 1 - smooth((ft - T_FADE0) / T_REMOVE), back = smooth((ft - F.context.back) / Math.max(0.1, F.context.len));
    const gOp = ft < OPEN ? removed : back;
    const sh = shotAt(ft), mode = (sh && sh.cams) || "active";
    const camPos = posOf(view);
    const clear = !!(sh && sh.floor === "clear");                  // a shot's floor see-through (the user, 29 Nov)
    for (const sp of spotsAll()) {
      sp.ground.mesh.visible = !clear;
      const u = sp.ground.material.uniforms;
      if (!u.__o) u.__o = [u.lineCol.value.clone(), u.majorCol.value.clone()];
      u.lineCol.value.copy(u.__o[0]).multiplyScalar(gOp); u.majorCol.value.copy(u.__o[1]).multiplyScalar(gOp);
      const C = world(sp, sp.sc.C), mine = s.shownCams.includes(sp.name);
      // never in the showcase (the user, 29 Nov: "important: in the showcase don't show the cameras")
      const on = s.phase !== "finale" && (mode === "all" || (mode === "active" && mine && (camPos.distanceTo(C) > CAMS_NEAR || ft >= OPEN)));
      // (2 Dec) the opening's camera goes with its footage, the first part's comes in after it: they swapped in one frame
      const swap = OP && OP.sp !== OP.ghost.sp;
      const ca = !swap ? 1 : ft < OPEN ? (sp === OP.sp ? removed : 1) : sp === OP.ghost.sp ? smooth((ft - OPEN) / 1.2) : 1;
      sp.cams.group.visible = on && ca > 0.01;
      if (on) bodies(sp, k, ca);
    }
    if (OP) { OP.proj.material.linewidth = 1.5 * k; OP.ghost.segs.material.linewidth = 1.5 * k; }
    const cv = api.contextView();
    // (2 Dec, the user: "a few transitions are bugged") faded by brightness: the context blends brightest-wins, which drops
    // the opacity, so it went out (and came back at the build) in one frame at full brightness
    if (cv) { const b = Math.round(100 * (F.look.ctx ?? 1) * gOp) / 100; cv.setBrightness(b); cv.lines.visible = b > 0; cv.setWidth(k); }
    // dashes fixed in the world: one scale for the whole film (film.py PPM_REF)
    const ppm = (cssH / 2) * 0.95 * FILLK / Math.max(5, SS.geo.whole.R);
    for (const sp of spotsAll()) sp.tracks.setDashScale(ppm);
    api.past.setDashScale(ppm);
  }

  /** A camera drawn as its body only: no reach over the ground, the rays to the image corners collapsed (packCams). */
  function bodies(sp, k, a = 1) {
    sp.cams.plane.visible = false;
    for (const cl of [sp.cams.ghost, sp.cams.virt]) {
      cl.foot.obj.visible = false;
      const [r, g, b] = cl.rgb, fr = cl.frame;
      for (let i = 0; i < 4; i++) {
        const j = 3 * i + 1, x = fr.pos[6 * j], y = fr.pos[6 * j + 1], z = fr.pos[6 * j + 2];
        fr.set(j, x, y, z, x, y, z, r, g, b);
      }
      fr.commit(12);
      for (const [seg, w] of [[cl.frame, 1.5], [cl.axes, 1.8]]) {
        if (!seg) continue;
        seg.obj.renderOrder = 20; seg.material.depthTest = false; seg.material.linewidth = w * k; seg.material.opacity = 0.95 * a;
      }
    }
  }

  // ------------------------------------------------------------------------------------------------ geometry
  /** The drawing's centre and size (film.py: the median of the 85 % core, its 90th percentile radius), per layer. */
  function geometry() {
    const pts = (items) => {
      const P = [];
      for (const it of items) {
        const s = it.solid, o = it.obj.position;
        if (!s || !s.n) continue;
        const st = Math.max(1, Math.floor(2 * s.n / 6000));
        for (let i = 0; i < 2 * s.n; i += st) { const x = s.pos[3 * i]; if (Number.isFinite(x)) P.push([x + o.x, s.pos[3 * i + 1] + o.y, s.pos[3 * i + 2] + o.z]); }
      }
      return P;
    };
    const med = (P) => [0, 1, 2].map((a) => { const v = P.map((p) => p[a]).sort((m, n) => m - n); return v[v.length >> 1]; });
    const geo = (P) => {
      if (P.length < 10) return null;
      const m = med(P), dd = P.map((p) => Math.hypot(p[0] - m[0], p[1] - m[1], p[2] - m[2])), sd = [...dd].sort((a, b) => a - b);
      const core = P.filter((_, i) => dd[i] <= sd[Math.floor(0.85 * (sd.length - 1))]), c = med(core);
      const rr = core.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2])).sort((a, b) => a - b);
      return { c: new THREE.Vector3(...c), R: rr[Math.floor(0.9 * (rr.length - 1))] };
    };
    const items = api.past.items, parts = SS.parts.map((p) => geo(pts(p.layers.map((l) => items[l.i]))));
    return { parts, whole: geo(pts(items)) || { c: new THREE.Vector3(), R: 50 } };
  }

  // ------------------------------------------------------------------------------------------------ the camera
  const dirOf = (az, el) => new THREE.Vector3(Math.sin(az * DEG) * Math.cos(el * DEG), Math.cos(az * DEG) * Math.cos(el * DEG), -Math.sin(el * DEG));
  const keyOf = (ft) => F.keys.find((k) => Math.abs(k.t - ft) < 1 / 60);

  /** The shots (a Cut key begins one; its smooth / cams belong to the shot) and their paths. */
  function paths() {
    if (pathCache && pathCache.ver === keysVer) return pathCache;
    const keys = [...F.keys].sort((p, q) => p.t - q.t), shots = [];
    let sh = null;
    for (const k of keys) { if (!sh || k.cut) { sh = { keys: [], mono: !!k.mono, cams: k.cams || "active", floor: k.floor || null }; shots.push(sh); } sh.keys.push(k); }
    for (const s of shots) {
      const ts = s.keys.map((k) => k.t), az = [], I = s.mono ? pchip : spline;
      for (const k of s.keys) az.push(az.length ? az[az.length - 1] + wrap180(k.az - az[az.length - 1]) : k.az);
      s.t0 = ts[0]; s.t1 = ts[ts.length - 1];
      s.f = {
        x: I(ts, s.keys.map((k) => k.target[0])), y: I(ts, s.keys.map((k) => k.target[1])), z: I(ts, s.keys.map((k) => k.target[2])),
        az: I(ts, az), el: I(ts, s.keys.map((k) => k.el)), ld: I(ts, s.keys.map((k) => Math.log(k.dist))),
        fov: I(ts, s.keys.map((k) => k.fov)), roll: I(ts, s.keys.map((k) => k.roll || 0)),
      };
    }
    shots.forEach((s, i) => { s.end = i + 1 < shots.length ? shots[i + 1].t0 : Infinity; s.ease = s.t0 >= OPEN - 1e-6 && s.keys.length >= 2; });
    pathCache = { ver: keysVer, shots };
    return pathCache;
  }

  function shotAt(ft) {
    const { shots } = paths();
    let s = shots[0] || null;
    for (const q of shots) if (q.t0 <= ft + 1e-9) s = q;
    return s;
  }

  /* A shot after the opening eases in and out (the user, 29 Nov: "the cuts and these sudden movements too aggressive, I don't
     like these short sudden movements"): its time runs at EASE_A of its mean speed at either end, faster in the middle
     (u -> A u + (1 - A)(1 - cos pi u) / 2). raw: without it (the pace is measured on the keys themselves). */
  /* (29 Nov, later: "all the fastest scenes must be quite slower") The ease as ramps of a fixed length: the speed rises from
     EASE_A to the shot's own over R = min(2.5 s, 0.35 of the shot) at each end and is even between, so a long shot is not
     hurried in its middle (the cosine ease ran a 29 s shot at 1.55x there; this: 1.05x; a 6 s shot 1.24x). */
  const easeT = (s, ft) => {
    if (!s.ease || !(s.t1 > s.t0)) return ft;
    const T = s.t1 - s.t0, R = Math.min(2.5, 0.35 * T), A = EASE_A, x = Math.min(T, Math.max(0, ft - s.t0));
    const I = (y) => y * y * y - y * y * y * y / 2, GT = T - (1 - A) * R;      // (the integral of 3y^2 - 2y^3)
    const G = x <= R ? A * x + (1 - A) * R * I(x / R)
      : x <= T - R ? R * (1 + A) / 2 + (x - R)
      : GT - (A * (T - x) + (1 - A) * R * I((T - x) / R));
    return s.t0 + T * G / GT;
  };
  const viewIn = (s, ft0, raw = false) => {
    const g = s.f, ft = raw ? ft0 : easeT(s, ft0);
    return { target: new THREE.Vector3(g.x(ft), g.y(ft), g.z(ft)), az: ((g.az(ft) % 360) + 360) % 360, el: g.el(ft), dist: Math.exp(g.ld(ft)), fov: g.fov(ft), roll: g.roll(ft) };
  };

  /** A shot's view at ft, also before it begins or after it ends (a dissolve shows it there): carried on at its edge's
      pace, not held (2 Dec, the user: "a few transitions are bugged or the motion is kinda weird and jumps": held, the
      incoming shot stood still through the first half of the dissolve, then set off at once at the cut). */
  function viewOut(s, ft) {
    if (ft >= s.t0 && ft <= s.t1) return viewIn(s, ft);
    const e = ft < s.t0 ? s.t0 : s.t1, h = Math.min(0.05, Math.max(1e-3, (s.t1 - s.t0) / 4)) * (ft < s.t0 ? 1 : -1);
    const a = viewIn(s, e), b = viewIn(s, e + h), k = (ft - e) / h, on = (x, y) => x + (y - x) * k;
    const daz = ((b.az - a.az + 540) % 360) - 180;
    return { target: a.target.clone().lerp(b.target, k), az: (((a.az + daz * k) % 360) + 360) % 360, el: on(a.el, b.el),
             dist: Math.exp(on(Math.log(a.dist), Math.log(b.dist))), fov: on(a.fov, b.fov), roll: on(a.roll, b.roll) };
  }

  /** The view at film time ft from the keys (null without keys). */
  function pathAt(ft) { const s = shotAt(ft); return s ? viewIn(s, ft) : null; }

  /** The view now: the free one, the key being edited, or the path. */
  function viewNow() { return free ? V : (pathAt(f) || V); }

  function camFor(v, aspect) {
    const d = dirOf(v.az, v.el);
    pc.fov = v.fov; pc.aspect = aspect; pc.near = 0.1; pc.far = 1e5;
    pc.position.copy(v.target).addScaledVector(d, -v.dist);
    const z = new THREE.Vector3(0, 0, 1), up = Math.abs(d.z) < 0.9999 ? z.addScaledVector(d, -d.z).normalize() : new THREE.Vector3(0, 1, 0);
    const r = (v.roll || 0) * DEG;
    pc.up.copy(up).multiplyScalar(Math.cos(r)).addScaledVector(new THREE.Vector3().crossVectors(d, up), Math.sin(r));
    pc.lookAt(v.target);
    pc.updateProjectionMatrix(); pc.updateMatrixWorld();
    return pc;
  }

  const posOf = (v) => v.target.clone().addScaledVector(dirOf(v.az, v.el), -v.dist);

  /** Each shot's fastest turn (°/s) and travel (m/s), sampled at 10 Hz. */
  function speeds() {
    const out = [];
    for (const s of paths().shots) {
      let turn = 0, travel = 0, prev = null;
      for (let t = s.t0; t <= s.t1 + 1e-9; t += 0.1) {
        const v = viewIn(s, t), p = posOf(v), d = dirOf(v.az, v.el);
        if (prev) { turn = Math.max(turn, prev.d.angleTo(d) / DEG / 0.1); travel = Math.max(travel, prev.p.distanceTo(p) / 0.1); }
        prev = { p, d };
      }
      out.push({ t0: s.t0, t1: s.t1, turn, travel });
    }
    return out;
  }

  const keyFields = (v) => ({ target: v.target.toArray().map((x) => +x.toFixed(3)), az: +v.az.toFixed(3), el: +v.el.toFixed(3),
                              dist: +v.dist.toFixed(3), fov: +v.fov.toFixed(2), roll: +(v.roll || 0).toFixed(2) });

  function setKey() {
    const v = viewNow(), k = keyOf(f), o = { t: Math.round(f * 1000) / 1000, ...keyFields(v), cut: k ? !!k.cut : false };
    if (k) Object.assign(k, o); else F.keys.push(o);
    F.keys.sort((p, q) => p.t - q.t);
    free = false; keysVer++; changed();
    say(`Key at ${fmt(f)}`);
  }

  function delKey() {
    const k = keyOf(f);
    if (!k) { say("No key here (the playhead on a key: , and . go to them)", true); return; }
    F.keys = F.keys.filter((x) => x !== k); keysVer++; changed();
    say(`Key at ${fmt(k.t)} deleted`);
  }

  function toggleCut() {
    const k = keyOf(f);
    if (!k) { say("Cut: the playhead must be on a key", true); return; }
    k.cut = !k.cut; keysVer++; changed();
    say(k.cut ? `A cut at ${fmt(k.t)}: a new shot begins` : `No cut at ${fmt(k.t)}: the shot glides on`);
  }

  /** The shot at the playhead: smooth (no overshoot) or not, which cameras it shows. On its first key. */
  function setShot(o) {
    const s = shotAt(f);
    if (!s) return;
    Object.assign(s.keys[0], o);
    keysVer++; changed();
  }

  function jumpKey(dir) {
    const ts = F.keys.map((k) => k.t).sort((a, b) => a - b);
    const t = dir > 0 ? ts.find((x) => x > f + 1e-3) : [...ts].reverse().find((x) => x < f - 1e-3);
    if (t != null) seek(t);
  }

  /** Frame the whole piece from the view's direction. */
  function fit() {
    const g = SS.geo.whole, v = { ...viewNow() };
    V.target.copy(g.c); V.az = v.az; V.el = v.el; V.fov = v.fov; V.roll = v.roll || 0;
    V.dist = 1.15 * g.R / Math.tan(V.fov * DEG / 2);
    editView();
  }

  /** The view was changed: the key under the playhead takes it, else it is a free view. */
  function editView() {
    const k = keyOf(f);
    if (k) { Object.assign(k, keyFields(V)); keysVer++; free = false; changed(false); }
    else free = true;
    syncView();
  }

  // ------------------------------------------------------------------------------------------------ the first pass
  /* The shots and labels as I script them, to the user's playbook (29 Nov): the beginning as it was (film.py's opening
     exactly, from the first camera; the performance with both cameras and the drawing), only the attempts that made it
     into the piece (edit); each part from the side of the camera that draws it, drifting; then the showcase (F.finale
     s): the establishing shot, wide and cinematic, every camera; a fly-down in plan; five shots flying through the
     piece, looking up or to the side at what hovers above (cathedral); a fly-by; a low skim, a dolly zoom from below, a
     high orbit; a wide perspective again at the end, and the fade. The user directs from there. */
  // film.py's view (az: from the target towards the camera, from +x anticlockwise; el up; hfov) -> a key
  const K = (t, target, azf, el, dist, hfov, roll = 0, extra = {}) => ({ t: +t.toFixed(3), target: [target.x, target.y, target.z].map((x) => +x.toFixed(3)),
    az: +(((270 - azf) % 360 + 360) % 360).toFixed(3), el: +el.toFixed(3), dist: +dist.toFixed(3), fov: +vfovOf(hfov).toFixed(2), roll: +roll.toFixed(2), cut: false, ...extra });
  const around = (t, c, R, azf, el, hfov, fill = 0.8, extra) => K(t, c, azf, el, (R / (fill * FILLK)) / Math.tan(vfovOf(hfov) * DEG / 2), hfov, 0, extra);
  const azOf = (v) => Math.atan2(v.y, v.x) / DEG;

  /** The opening's keys (film.py's: one continuous smooth shot on the opening's camera, ending on it and its tracks)
      and its label. */
  function openingKeys() {
    const f0 = OP.fwd, azBackCam = azOf(f0.clone().negate()), elAxis = Math.asin(-f0.z) / DEG;
    const axis = (t, x, elOff = 0, extra) => { const d = DP + x; return K(t, OP.P0, azBackCam, elAxis + elOff, d, 2 * Math.atan(OP.hw0 / d) / DEG, OP.roll, extra); };
    const fr = (t) => smooth((t - 1.25) / 7.25);
    const azSide = azOf(f0) + 90, azBack = azSide + 90, P0c = OP.P0.clone().addScaledVector(f0, 4), go = OP.geo;
    const m = OP.C.clone().add(go.c).multiplyScalar(0.5).add(new THREE.Vector3(0, 0, 1.5));
    const keys = [axis(0, -9, 0, { cut: true, mono: true, cams: "active" }), axis(1.25, -9)];
    for (const tt of [2.5, 3.75, 5, 6.25, 7.5, 8.5]) keys.push(axis(tt, -9 + 23 * fr(tt), 12 * fr(tt)));
    keys.push(K(15.4, P0c, azBack - 45, 16, 40, 44), K(19.4, P0c, azBack - 52, 16.6, 40, 43));
    keys.push(around(23.6, m, Math.max(go.R, 0.5 * go.c.distanceTo(OP.C) + 4), azOf(f0) + 110, 6, 56, 1.4));
    return { keys, label: { t0: 9.5, t1: 13.5, kind: "cam", cam: OP.sp.name, label: shortName(OP.sp.name), cap: "the principle" } };
  }

  function script() {
    F.finale = 66;
    defaultDurations(145);                                          // the creation (54.8 s; 5 s off its repetitive middle, my review); the showcase then as long as its shots
    const keys = [], labels = [], G = SS.geo, op = openingKeys();
    /* (the user, 29 Nov, on the 3:00 draft: "the first transitions all should be seamless in the explanatory stuff, and the
       distance and fov should make it possible that you see the process better: wider and further".) The opening flows on
       into the creation without a cut (its own pull-back out dropped), and the creation is one flight, no cuts: a slow orbit
       about the square (FLY_W deg a second), high, wide (FLY_HF), the view sliding 0.45 of the way from the whole piece toward
       each part's camera and what it draws, as far back as it takes to keep both in frame (the cameras are 30-150 m apart:
       framing each up close would race across the square). The PHONE part nearer (its camera, its first lines, the traces),
       about 1.7x further back than before. A key at each part's first third; the curve (monotone) between. */
    const opKeep = op.keys.filter((k) => k.t < 16), kL = opKeep[opKeep.length - 1];   // (from the plane's three-quarter view at 15.4 on: the flight; the pace even, no rush)
    keys.push(...opKeep);
    labels.push(op.label);
    const sp1 = api.camOf(SS.parts[0].cams[0]), f0 = sp1 ? new THREE.Vector3(sp1.sc.R_wc[2], sp1.sc.R_wc[5], sp1.sc.R_wc[8]) : OP.fwd;
    const FLY_W = 1.6, FLY_HF = 62, azf0 = 270 - kL.az, WcF = G.whole.c, a1 = partStart(1);
    const flight = (t, i) => {
      const p = SS.parts[i], g = G.parts[i] || G.whole, sp = api.camOf(p.cams[0]);
      const C = sp ? world(sp, sp.sc.C) : g.c, m = C.clone().add(g.c).multiplyScalar(0.5), near = i === 0;
      const T = near ? m.clone() : WcF.clone().lerp(m, 0.3);
      T.z = m.z + (near ? 1.5 : 2);
      const r = near ? Math.max(g.R, 0.5 * g.c.distanceTo(C) + 4) / 0.55
        : Math.max(G.whole.R * (0.9 + 0.5 * i / Math.max(1, SS.parts.length - 1)), C.distanceTo(T) + 12, g.c.distanceTo(T) + 0.8 * g.R);   // (further as the piece grows)
      const el = near ? 20 : 30 + 4 * Math.sin((t - OPEN) / 9);
      return around(t, T, r, azf0 + FLY_W * (t - kL.t), el, FLY_HF, 1.0);
    };
    // from the opening's last view (the clip's plane, three-quarter) back and over to the first part's camera
    // (the clip's plane kept in frame while it goes: back from it first, then over)
    // (never an empty frame: as the plane goes, both cameras in view, the opening's and the first part's)
    const P0v = flight(OPEN + 3.5, 0), midOp = new THREE.Vector3(...kL.target).lerp(new THREE.Vector3(...P0v.target), 0.25);
    keys.push(K(kL.t + 4.0, midOp, azf0 + FLY_W * 4.0, 17, Math.max(kL.dist, P0v.dist) * 1.4, 50));
    // (the rollback, 20.2-22.2, and the removal, 22.2-24.2, kept in frame: the clip's plane and the first part's camera both)
    const C0f = sp1 ? world(sp1, sp1.sc.C) : OP.C, Pl = new THREE.Vector3(...kL.target), both2 = Pl.clone().lerp(C0f, 0.5).add(new THREE.Vector3(0, 0, 2));
    keys.push(around(OPEN - 0.6, both2, 0.5 * Pl.distanceTo(C0f) + 10, azf0 + FLY_W * (OPEN - 0.6 - kL.t), 19, 56, 1.0));
    // the PHONE part pulling back gently through its 14 s (its camera, its label kept), so the way out to the next is not a rush
    const P1v = flight(a1 + 0.5 * dur(SS.parts[1]), 1), P0b = flight(OPEN + 9.5, 0);
    P0b.target = P0b.target.map((v, k) => +(v + 0.2 * (P1v.target[k] - v)).toFixed(3)); P0b.dist = +(P0b.dist * 1.8).toFixed(3);
    keys.push(P0v, P0b, P1v);
    for (let i = 2; i < SS.parts.length; i++) keys.push(flight(partStart(i) + 0.35 * dur(SS.parts[i]), i));
    keys.push(flight(partStart(SS.parts.length) - 0.05, SS.parts.length - 1));
    // the showcase
    const fa = partStart(SS.parts.length), Wg = G.whole, Wc = Wg.c, RR = Wg.R, a0 = azOf(f0), gz = groundAt();
    // a key from where the camera stands (my turn from north, down; hfov)
    const KC = (t, P, az, el, hfov, extra = {}) => {
      const tg = P.clone().addScaledVector(dirOf(az, el), 10);
      return { t: +t.toFixed(3), target: tg.toArray().map((x) => +x.toFixed(3)), az: +(((az % 360) + 360) % 360).toFixed(3), el: +el.toFixed(3),
               dist: 10, fov: +vfovOf(hfov).toFixed(2), roll: 0, cut: false, ...extra };
    };
    const flat = (az) => dirOf(az, 0), rightOf = (az) => new THREE.Vector3(Math.cos(az * DEG), -Math.sin(az * DEG), 0);
    const toward = (from, to) => Math.atan2(to.x - from.x, to.y - from.y) / DEG;
    const ins = interiors(5, gz);                                   // (the vertigo's mass)
    // the interiors: the user's picks first (a straight walk through each, along its heading, the picked view in the middle,
    // looking a little down to a little up around it), then the script's own walks to five in all
    const picks = (F.picks && F.picks.interiors) || [];
    const mine = picks.map((pk, i) => {
      const d = dirOf(pk.az, pk.el), C = new THREE.Vector3(...pk.target).addScaledVector(d, -pk.dist), fw = flat(pk.az), sd = i % 2 ? -1 : 1;
      const h = pk.h != null ? pk.h : C.z - gz(C.x, C.y), el = (x) => Math.max(-85, Math.min(85, x));
      return { az: pk.az, n: -1, side: sd, hgt: h, P0: C.clone().addScaledVector(fw, -6), P1: C.clone().addScaledVector(fw, 6),
        head: [[0, -14 * sd, el(pk.el + 10)], [0.5, 0, pk.el], [1, 14 * sd, el(pk.el - 10)]], mine: true };
    });
    // the user's own shots (set in the photo mode, 29 Nov: F.userShots, each from its view a to b) first, after the dive
    const users = (F.userShots || []).filter((u) => u && u.a && u.b).map((u) => ["user", +(USER_SLOW * (u.dur || 7)).toFixed(2), u]);
    const mid = [...users, ...[...mine, ...walks(Math.max(0, 5 - users.length - mine.length), gz)].map((x) => ["walk", 6.2, x])];   // (x.n: the head move walks() gave it)
    const plan = [["est", 7], ["plan", users.length ? 25 : 12], ...mid, ["by", 5.5], ["skim", 4.5], ["orbit", 4.5], ["out", F.picks && F.picks.end ? 14 : 6]];   // (the user's ending: a 6 s move back to its eye, 3.5 s the lens widening, held 4.5 s)
    // the establishing shot: the whole piece in frame at every key, turning arc deg (pace() sets the arc)
    const estAt = (a, b, arc) => [0, 0.25, 0.5, 0.75, 1].map((u, i) => ({ t: +(a + u * (b - a)).toFixed(3), ...fitAll(270 - (a0 + 200 + arc * u), 5 - u, 60, 0.06),
      cut: i === 0, ...(i === 0 ? { cams: "none", mono: true } : {}), shot: "est" }));
    let estAB = null;
    // (the user, 29 Nov: "all the fastest scenes must be quite slower, feel free to stretch the film to 3 min"): the showcase
    // as long as its shots (no longer squeezed into 66 s), the film at most FILM_MAX
    const need = plan.reduce((a, x) => a + x[1], 0);
    F.finale = +Math.min(need, FILM_MAX - fa).toFixed(2);
    const sc = F.finale / need;
    let t = fa;
    plan.forEach(([kind, d0, x], n) => {
      const a = t, last = n === plan.length - 1, b = last ? fa + F.finale : t + d0 * sc - 0.05, cut = { cut: true, cams: "none" }, k0 = keys.length;
      if (kind === "est") {                                         // lower, the whole piece in frame (the user, 29 Nov)
        keys.push(...estAt(a, b, 14));
        estAB = [a, b];
      } else if (kind === "plan" && plan[n + 1] && plan[n + 1][0] === "user") {
        /* (the user, 29 Nov: "the fly-down slower and more seamless: join the movement directly with the next clip"). From the
           whole piece in plan, the screen's up the way the next shot looks; down at a steady rate (each part of the way the
           same ratio closer), sliding over the point 8 m behind where that shot starts, to 16 m; then tilting up and gliding
           the 8 m into it, the lens to its lens. Its last key is the next shot's first view: no cut, the move goes on. */
        const bj = a + d0 * sc, E = plan[n + 1][2].a, dE = dirOf(E.az, E.el), CE = new THREE.Vector3(...E.target).addScaledVector(dE, -E.dist);
        /* (my review, 29 Nov: it ended over bare floor for ~8 s, straight down at 16 m, 8 m behind A.) Now down only to 40 m,
           above what hovers (A's line: 90 % of the drawing below 22-40 m), over the drawing 25 m behind A; then a long tilt
           (eased: starting from still, ending at A's own turn) and glide, 25 m at about A's walking pace, into it. */
        const Q = CE.clone().addScaledVector(flat(E.az), -25), gQ = gz(Q.x, Q.y), hE = CE.z - gz(CE.x, CE.y);
        const hfE = 2 * Math.atan(ASPECT * Math.tan(E.fov * DEG / 2)) / DEG;
        const P0 = fitAll(E.az, 88, 84, 0.05), dv0 = dirOf(P0.az, 88), C0 = new THREE.Vector3(...P0.target).addScaledVector(dv0, -P0.dist);
        const g0 = gz(C0.x, C0.y), h0 = C0.z - g0, hM = Math.min(40, 0.5 * h0), U = 0.4, azE = (((E.az % 360) + 360) % 360);
        // the tilt's rate at its end matched to A's own (el per second, as a share of the tilt over the glide's time)
        const B = plan[n + 1][2].b, tG = (1 - U) * d0 * sc, rA = Math.abs(B.el - E.el) / Math.max(1, plan[n + 1][1] * sc);
        const kE = Math.max(0, Math.min(0.6, rA * tG / Math.max(1, Math.abs(88 - E.el))));
        const tilt = (w) => (3 * w * w - 2 * w * w * w) + kE * (w * w * w - w * w);   // Hermite: from still, out at A's own rate
        for (const u of [0, 0.1, 0.2, 0.3, 0.4, 0.475, 0.55, 0.625, 0.7, 0.775, 0.85, 0.925]) {
          let C, el, hf, dist;
          if (u <= U + 1e-9) {
            const v = u / U, h = h0 * Math.pow(hM / h0, v), m = (h0 - h) / Math.max(1e-6, h0 - hM);
            C = new THREE.Vector3(C0.x + (Q.x - C0.x) * m, C0.y + (Q.y - C0.y) * m, g0 + (gQ - g0) * m + h);
            el = 88; hf = 84; dist = Math.min(40, h);
          } else {
            const w = (u - U) / (1 - U), h = hM + (hE - hM) * w;
            C = Q.clone().lerp(CE, w); C.z = gz(C.x, C.y) + h;
            el = 88 + (E.el - 88) * tilt(w); hf = 84 + (hfE - 84) * w; dist = hM * (1 - w) + E.dist * w;
          }
          const T = C.clone().addScaledVector(dirOf(azE, el), dist);
          keys.push({ t: +(a + u * (bj - a)).toFixed(3), target: T.toArray().map((x) => +x.toFixed(3)), az: +azE.toFixed(3), el: +el.toFixed(3),
            dist: +dist.toFixed(3), fov: +vfovOf(hf).toFixed(2), roll: 0, cut: u === 0, ...(u === 0 ? { cams: "none", mono: true } : {}) });
        }
        keys.push({ t: +bj.toFixed(3), target: E.target.slice(), az: +azE.toFixed(3), el: E.el, dist: E.dist, fov: E.fov, roll: 0, cut: false });
      } else if (kind === "plan") {                                 // from the whole piece in plan, delving down into it (the user)
        /* Straight down in plan at a steady rate (each part of the way the same ratio closer), sliding over the densest column
           of the drawing, to 16 m: inside the top of what hovers there (it is low: below ~40 m, looking straight down shows
           mostly the floor). The last third: pitching up from straight down to looking across the interior, sinking to 5 m
           and gliding 8 m on, the lens widening to the walks' (92). */
        const A = fitAll(270 - (a0 + 90), 88, 84, 0.05), d0 = dirOf(A.az, 88), C0 = new THREE.Vector3(...A.target).addScaledVector(d0, -A.dist);
        const D = ins[0] ? ins[0].P : C0, g = gz(D.x, D.y), g0 = gz(C0.x, C0.y), h0 = C0.z - g0, hM = 16, U = 0.7;
        const azM = A.az - 20 * U, azT = Math.hypot(Wc.x - D.x, Wc.y - D.y) > 15 ? toward(D, Wc) : azM;
        const turn = wrap180(azT - azM), fwT = flat(azT);
        for (const u of [0, 0.14, 0.28, 0.42, 0.56, 0.7, 0.76, 0.82, 0.88, 0.94, 1]) {
          let C, az, el, hf;
          if (u <= U + 1e-9) {
            const v = u / U, h = h0 * Math.pow(hM / h0, v), m = (h0 - h) / Math.max(1e-6, h0 - hM);
            C = C0.clone().addScaledVector(d0, (C0.z - g0 - h) / -d0.z);
            C.x += (D.x - C0.x) * m; C.y += (D.y - C0.y) * m; C.z = g0 + (g - g0) * m + h;
            az = A.az - 20 * u; el = 88; hf = 84;                    // (wide from the start: the camera nearer, less to come down)
          } else {
            const w = smooth((u - U) / (1 - U)), h = hM - (hM - 5) * w;
            C = new THREE.Vector3(D.x, D.y, 0).addScaledVector(fwT, 8 * w);
            C.z = gz(C.x, C.y) + h;
            az = azM + turn * w; el = 88 - 68 * w; hf = 84 + 8 * w;
          }
          const d = dirOf(az, el), dist = Math.min(40, (C.z - gz(C.x, C.y)) / Math.max(0.05, -d.z)), T = C.clone().addScaledVector(d, dist);
          keys.push({ t: +(a + u * (b - a)).toFixed(3), target: T.toArray().map((x) => +x.toFixed(3)), az: +((((az % 360) + 360) % 360)).toFixed(3), el: +el.toFixed(3),
            dist: +dist.toFixed(3), fov: +vfovOf(hf).toFixed(2), roll: 0, cut: u === 0, ...(u === 0 ? { cams: "none", mono: true } : {}) });
        }
      }
      else if (kind === "user") {                                   // the user's shot: from its view a to its view b, evenly
        const A = x.a, B = x.b, NK = 10, daz = wrap180(B.az - A.az), joined = n > 0 && plan[n - 1][0] === "plan";
        // a camera below the ground (the photo mode has no floor): the floor see-through, as it was seen there
        const eyeH = (V) => { const C = new THREE.Vector3(...V.target).addScaledVector(dirOf(V.az, V.el), -V.dist); return C.z - gz(C.x, C.y); };
        const under = Math.min(eyeH(A), eyeH(B)) < 0.5;
        for (let j = joined ? 1 : 0; j <= NK; j++) {
          const u = j / NK;
          keys.push({ t: +(a + u * (b - a)).toFixed(3), target: A.target.map((v, i) => +(v + (B.target[i] - v) * u).toFixed(3)),
            az: +((((A.az + daz * u) % 360) + 360) % 360).toFixed(3), el: +(A.el + (B.el - A.el) * u).toFixed(3),
            dist: +(A.dist + (B.dist - A.dist) * u).toFixed(3), fov: +(A.fov + (B.fov - A.fov) * u).toFixed(2), roll: 0,
            cut: j === 0, ...(j === 0 ? { cams: "none", mono: true } : {}), ...(under ? { floor: "clear" } : {}) });
        }
      }
      else if (kind === "walk") {                                   // a cathedral walk: a straight line, the head looking about
        /* (the user, 29 Nov: "the walking animation is bad": pace() had shrunk it to 3.6 m in 6.2 s and re-timed it into
           lurches, 0.3 m in 0.06 s then a crawl; the head stopped at each of its waypoints.) Now a steady walk, WALK_V, about
           the line's middle (a picked view stays in the middle), the head going on through its waypoints (straight between
           them; the keys' monotone curve rounds the corners, no stop), and pace() only ever softens the head's turns. */
        const H = x.head || HEADS[x.n % HEADS.length](x.side), head = (u) => headLin(H, u);
        const mid = x.P0.clone().lerp(x.P1, 0.5), wd = x.P1.clone().sub(x.P0); wd.z = 0; wd.normalize();
        const Lw = Math.min(x.P0.distanceTo(x.P1), WALK_V * (b - a)), Q0 = mid.clone().addScaledVector(wd, -Lw / 2), Q1 = mid.clone().addScaledVector(wd, Lw / 2);
        for (let j = 0; j <= 12; j++) {
          const u = j / 12, P = Q0.clone().lerp(Q1, u), [da, el] = head(u), az = x.az + da;
          P.z = gz(P.x, P.y) + (x.hgt != null ? x.hgt : 1.6);
          const T = P.clone().addScaledVector(dirOf(az, el), 0.3);
          keys.push({ t: +(a + u * (b - a)).toFixed(3), target: T.toArray().map((v) => +v.toFixed(3)), az: +((((az % 360) + 360) % 360)).toFixed(3),
            el: +el.toFixed(3), dist: 0.3, fov: +vfovOf(92).toFixed(2), roll: 0, cut: j === 0, ...(j === 0 ? { cams: "none", mono: true } : {}) });
        }
      } else if (kind === "in") {
        const sgn = x.i % 2 ? -1 : 1, P1 = x.P.clone().addScaledVector(rightOf(x.az), 8 * sgn);
        keys.push(KC(a, x.P, x.az, x.el, 84, cut), KC(b, P1, x.az - 10 * sgn, x.el - 6, 84));
      } else if (kind === "fwd") {                                  // straight forward, looking up: no drift, no turn
        const dx = x.M.x - x.P.x, dy = x.M.y - x.P.y, az = Math.hypot(dx, dy) > 2 ? Math.atan2(dx, dy) / DEG : x.az, fw = flat(az);
        const P0 = x.P.clone().addScaledVector(fw, -6), P1 = x.P.clone().addScaledVector(fw, 8);
        P0.z = gz(P0.x, P0.y) + 1.6; P1.z = gz(P1.x, P1.y) + 1.6;
        const el = x.n < 2 ? -88 : -40, roll = x.n < 2 ? 180 : 0;    // straight up: the way ahead at the top of the frame
        keys.push({ ...KC(a, P0, az, el, 84, cut), roll }, { ...KC(b, P1, az, el, 84), roll });
      } else if (kind === "by") {
        const az = toward(Wc, Wc.clone().add(flat(a0 + 60))), Pm = Wc.clone().addScaledVector(flat(az), -0.75 * RR);
        Pm.z = gz(Pm.x, Pm.y) + 9;
        keys.push(KC(a, Pm.clone().addScaledVector(rightOf(az), -0.55 * RR), az, 6, 60, cut), KC(b, Pm.clone().addScaledVector(rightOf(az), 0.55 * RR), az, 6, 60));
      } else if (kind === "skim") {
        const az = a0 + 200, P = Wc.clone().addScaledVector(flat(az), -1.05 * RR);
        P.z = gz(P.x, P.y) + 0.6;
        keys.push(KC(a, P, az, -3, 72, { ...cut, floor: "clear" }), KC(b, P.clone().addScaledVector(flat(az), 12), az + 4, -4, 72));   // the floor see-through (the user: the shot at 2:15)
      } else if (kind === "vertigo") {
        const M = (ins[0] && ins[0].M) || Wc.clone().add(new THREE.Vector3(0, 0, 12)), g = gz(M.x, M.y);
        const d0 = Math.max(6, Math.min(40, (M.z - g - 1.2) / Math.sin(72 * DEG))), d1 = 0.45 * d0, az = a0 + 30;
        const f1 = 2 * Math.atan(Math.tan(20 * DEG) * d0 / d1) / DEG;
        const k = (tt, d, hf, ex) => ({ t: +tt.toFixed(3), target: M.toArray().map((v) => +v.toFixed(3)), az: +(((az % 360) + 360) % 360).toFixed(3), el: -72, dist: +d.toFixed(3), fov: +vfovOf(hf).toFixed(2), roll: 0, cut: false, ...ex });
        keys.push(k(a, d0, 40, cut), k(b, d1, Math.min(110, f1), {}));
      } else if (kind === "orbit") keys.push(around(a, Wc, RR, a0 + 30, 38, 55, 0.9, F.picks && F.picks.end ? { ...cut, mono: true } : cut), around(b, Wc, RR, a0 + 62, 34, 55, 0.95));
      else if (kind === "out" && F.picks && F.picks.end) {         // the orbit goes on, no cut, into the user's ending, the fade
        /* (the user, 29 Nov, from the photo mode: "the last final shot for the movie, the current one is not good"). A view set
           standing (its pivot at the eye) gets its pivot out at the piece's depth along the view, so the move from the orbit
           pulls back about the piece; it arrives 4.5 s before the end (held as its own last shot) and drifts back a little while it fades. */
        let E = { ...F.picks.end };
        if (E.dist < 5) {
          const d = dirOf(E.az, E.el), C = new THREE.Vector3(...E.target).addScaledVector(d, -E.dist), D = Math.max(10, Wc.clone().sub(C).dot(d));
          E = { ...E, target: C.addScaledVector(d, D).toArray().map((v) => +v.toFixed(3)), dist: +D.toFixed(3) };
        }
        delete E.source;
        // (my review, 29 Nov: halfway the lens widened as the camera pulled back, a jumble) back first with the orbit's lens to
        // the ending's eye, then only the lens widens there (no parallax), then held
        const vfO = vfovOf(55), Ew = { ...E, fov: +Math.min(E.fov, vfO).toFixed(2) }, tw = Math.max(a + 2, b - 4.5 - 3.5);
        keys.push({ t: +tw.toFixed(3), ...Ew, cut: false }, { t: +(b - 4.5).toFixed(3), ...E, cut: false }, { t: +b.toFixed(3), ...E, dist: +(E.dist * 1.04).toFixed(3), cut: false });
      } else if (kind === "out") {                                  // the orbit goes on, no cut, out to the whole piece, the fade (the user)
        const O = fitAll(270 - (a0 + 96), 26, 55, 0.08);
        keys.push({ t: +(b - 1.3).toFixed(3), ...O, cut: false }, { t: +b.toFixed(3), ...O, az: +((((270 - (a0 + 100)) % 360) + 360) % 360).toFixed(3), dist: +(O.dist * 1.04).toFixed(3), cut: false });
      }
      for (let i = k0; i < keys.length; i++) keys[i].shot = kind;  // (what pace() tunes)
      t += d0 * sc;
    });
    F.context = { back: fa - 0.5, len: 3 };                          // the context comes back with the establishing shot
    // labels: one at a time, about 6 s (film.py's wording); the cameras' short names as each begins to draw
    labels.push({ t0: OPEN + 2.5, t1: OPEN + 8.5, kind: "ghost", label: "ORIGINAL TRACKS", cap: "the ghost: where people actually walked, unbent" });
    if (a1 - OPEN > 12.5) labels.push({ t0: OPEN + 8.8, t1: Math.min(OPEN + 14.8, a1 - 0.3), kind: "phone", cam: SS.parts[0].cams[0], label: "PHONE", cap: "the hand turns the camera", part: 0 });
    for (let i = 1; i < SS.parts.length; i++) {
      const p = SS.parts[i], a = partStart(i), D = dur(p);
      // (its phone's path drawn in the label, the ring going along it: held as long as the part where nothing follows it)
      labels.push({ t0: a + 0.4, t1: a + (i <= 2 ? Math.min(4.4, D - 0.2) : Math.min(8, D - 0.3)), kind: "cam", cam: p.cams[0], label: p.label, cap: clock(p.started + 1000 * p.t0).slice(0, 5), part: i });
      const e1 = Math.min(a + 10.6, a + D - 0.3);
      if (i === 1 && e1 - (a + 4.6) >= 3) labels.push({ t0: a + 4.6, t1: e1, kind: "seen", cam: p.cams[0], label: "SEEN", cap: "tracked in the film. colour is speed", ramp: true });
      if (i === 2 && e1 - (a + 4.6) >= 3) labels.push({ t0: a + 4.6, t1: e1, kind: "guess", cam: p.cams[0], label: "GUESSED", cap: "the dashed lines: filled in where no one is seen" });
    }
    F.keys = keys; F.labels = labels;
    keysVer++;
    const pc_ = pace(estAt, estAB);
    anchors.clear(); keysVer++; free = false; changed();
    console.log("film pace", JSON.stringify(pc_));
    say(`A first pass: ${keys.length} keys in ${keys.filter((k) => k.cut).length} shots, ${labels.length} labels`);
  }

  /* The pace (the user, 29 Nov: "sometimes the movement is way too slow and sometimes way too fast now"). How fast the drawing
     moves on screen: the median, over its points in frame, of their speed in frame widths a second. The orbit the user called
     perfect moves 0.02-0.05, the creation 0.02-0.07; the showcase had the establishing shot at 0.004, the dive peaking at 2.2
     (its pull-up), the walks at 0.11-0.32, the fly-by at 0.26. Each showcase shot: its move scaled to PACE (the establishing
     shot: its arc, the whole piece kept in frame; a walk: its length first, its head's turns only past that and never below
     0.6 of them), then its keys re-timed so the speed is even through it (the dive too). The orbit and its move out: as they
     are. Returns each shot's pace before and after. */
  const PACE = { est: 0.025, walk: 0.03, by: 0.028, skim: 0.025 };   // (my review, 29 Nov: inside the drawing the near lines sweep: slower again)   // (slower, the user 29 Nov: "all the fastest scenes must be quite slower")
  let MP = null;
  function speedAt(sh, t, h = 0.05) {
    if (!MP) MP = samplePoints(3000).map((q) => new THREE.Vector3(q[0], q[1], q[2]));
    const pr = (tt) => {
      const c = camFor(viewIn(sh, tt, true), ASPECT), v = new THREE.Vector3();
      return MP.map((q) => { v.copy(q).applyMatrix4(c.matrixWorldInverse); if (v.z > -0.3) return null; v.applyMatrix4(c.projectionMatrix); return Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 ? [v.x, v.y] : null; });
    };
    const A = pr(t), B = pr(t + h), d = [];
    A.forEach((q, i) => { const r = B[i]; if (q && r) d.push(Math.hypot((r[0] - q[0]) / 2, (r[1] - q[1]) / 2 / ASPECT) / h); });
    if (d.length < 20) return null;
    d.sort((x, y) => x - y);
    return d[d.length >> 1];
  }
  function pace(estAt, estAB) {
    const shotOf = (k) => { keysVer++; return paths().shots.find((q) => q.keys.includes(k)); };
    const span = (sh) => [sh.t0, Math.max(sh.t0 + 0.1, sh.t1 - 0.06)];
    const measure = (sh, n = 14) => {
      const [t0, t1] = span(sh), v = [];
      for (let i = 0; i < n; i++) { const x = speedAt(sh, t0 + (t1 - t0) * (i + 0.5) / n); if (x != null) v.push(x); }
      v.sort((x, y) => x - y);
      return v.length ? { med: v[v.length >> 1], max: v[v.length - 1] } : null;
    };
    const scale = (sh, k, pos, ang) => {
      const V = viewIn(sh, (sh.t0 + sh.t1) / 2, true), T = V.target.toArray();
      for (const key of sh.keys) {
        if (pos) key.target = key.target.map((x, i) => +(T[i] + k * (x - T[i])).toFixed(3));
        if (ang) {
          key.az = +((((V.az + k * wrap180(key.az - V.az)) % 360) + 360) % 360).toFixed(3);
          key.el = +(V.el + k * (key.el - V.el)).toFixed(3);
          key.dist = +Math.exp(Math.log(V.dist) + k * (Math.log(key.dist) - Math.log(V.dist))).toFixed(3);
          key.fov = +(V.fov + k * (key.fov - V.fov)).toFixed(2);
        }
      }
    };
    const retime = (first) => {
      for (let it = 0; it < 2; it++) {
        const sh = shotOf(first), ks = sh.keys.filter((k) => k.shot === first.shot);   // (a dive joined to the next shot: its own keys)
        if (ks.length < 3) return;
        const [t0, t1] = [ks[0].t, ks[ks.length - 1].t], N = 48, ts = [], v = [];
        for (let i = 0; i <= N; i++) { const t = t0 + (t1 - t0) * i / N; ts.push(t); v.push(speedAt(sh, Math.min(t, t1 - 0.06)) ?? 0); }
        const fl = Math.max(1e-4, 0.15 * [...v].sort((x, y) => x - y)[N >> 1]), S = [0];
        for (let i = 1; i <= N; i++) S.push(S[i - 1] + 0.5 * (Math.max(fl, v[i - 1]) + Math.max(fl, v[i])) * (ts[i] - ts[i - 1]));
        const at = (t) => { const x = (t - t0) / (t1 - t0) * N, i = Math.max(0, Math.min(N - 1, Math.floor(x))); return S[i] + (x - i) * (S[i + 1] - S[i]); };
        const nt = ks.map((k, i) => (i === 0 || i === ks.length - 1 ? k.t : t0 + (t1 - t0) * at(k.t) / S[N]));
        for (let i = 1; i < ks.length - 1; i++) ks[i].t = +Math.max(nt[i], ks[i - 1].t + 0.02).toFixed(3);
      }
    };
    const report = [];
    const firsts = paths().shots.filter((q) => q.keys[0].shot && q.keys[0].shot !== "orbit").map((q) => q.keys[0]);
    for (const first of firsts) {
      const kind = first.shot;
      let sh = shotOf(first), m0 = measure(sh), m = m0;
      if (kind === "est" && estAB && m) {                            // the arc, the whole piece in frame throughout
        let arc = 14;
        for (let it = 0; it < 4 && m; it++) {
          const f = PACE.est / Math.max(1e-4, m.med);
          if (Math.abs(f - 1) < 0.1) break;
          const na = Math.max(8, Math.min(110, arc * f));
          if (Math.abs(na - arc) < 0.5) break;
          arc = na;
          const nk = estAt(estAB[0], estAB[1], arc), old = new Set(sh.keys);
          F.keys = F.keys.filter((k) => !old.has(k)).concat(nk);
          sh = shotOf(nk[0]); m = measure(sh);
        }
        retime(sh.keys[0]); sh = shotOf(sh.keys[0]); m = measure(sh);
        report.push({ kind, t0: +sh.t0.toFixed(1), before: m0, after: m, arc: +arc.toFixed(1) });
        continue;
      }
      if (kind === "walk") {                                         // a steady walk: only its head's turns softened, never re-timed
        let ka = 1;
        for (let it = 0; it < 4 && m; it++) {
          const f = PACE.walk / Math.max(1e-4, m.med);
          if (f >= 0.95) break;
          const fa_ = Math.max(0.4 / ka, f);
          if (fa_ > 0.99) break;
          scale(sh, fa_, false, true); ka *= fa_;
          sh = shotOf(first); m = measure(sh);
        }
        report.push({ kind, t0: +sh.t0.toFixed(1), before: m0, after: m, turns: +ka.toFixed(2) });
        continue;
      } else if ((kind === "by" || kind === "skim") && m) {
        for (let it = 0; it < 4 && m; it++) {
          const f = Math.max(0.2, Math.min(4, PACE[kind] / Math.max(1e-4, m.med)));
          if (Math.abs(f - 1) < 0.1) break;
          scale(sh, f, true, true);
          sh = shotOf(first); m = measure(sh);
        }
      }
      retime(first);
      sh = shotOf(first); m = measure(sh);
      report.push({ kind, t0: +sh.t0.toFixed(1), before: m0, after: m });
    }
    return report.map((r) => ({ ...r, before: r.before && +r.before.med.toFixed(3), beforeMax: r.before && +r.before.max.toFixed(3), after: r.after && +r.after.med.toFixed(3), afterMax: r.after && +r.after.max.toFixed(3) }));
  }

  /** The ground's height (world) at x, y: the site's terrain, else the lowest of the drawing. */
  function groundAt() {
    const sp0 = spotsAll().find((sp) => sp.sc && sp.sc.grid);
    if (sp0) { const o = sp0.offset; return (x, y) => groundHeight(sp0.sc, x - o[0], y - o[1]) + o[2]; }
    const z = samplePoints(20000).map((q) => q[2]).sort((a, b) => a - b), g = z.length ? z[Math.floor(0.02 * (z.length - 1))] : 0;
    return () => g;
  }

  /* A view that holds the whole piece (its points, the farthest 0.3 % left out): from direction az (mine: from north)
     and el (down), with horizontal lens hfov, at the film's aspect, a margin (of the half frame) all round. A key's
     fields {target, az, el, dist, fov, roll}. */
  function fitAll(az, el, hfov, margin = 0.05) {
    az = ((az % 360) + 360) % 360;
    const all = samplePoints(20000), med = [0, 1, 2].map((k) => { const v = all.map((q) => q[k]).sort((x, y) => x - y); return v[v.length >> 1]; });
    const dd = all.map((q) => Math.hypot(q[0] - med[0], q[1] - med[1], q[2] - med[2])), cutD = [...dd].sort((x, y) => x - y)[Math.floor(0.997 * (dd.length - 1))];
    const P = all.filter((_, i) => dd[i] <= cutD).map((q) => new THREE.Vector3(q[0], q[1], q[2]));
    const d = dirOf(az, el), up = new THREE.Vector3(0, 0, 1).addScaledVector(d, -d.z).normalize(), right = new THREE.Vector3().crossVectors(d, up);
    const tH = Math.tan(hfov * DEG / 2) * (1 - margin), tV = Math.tan(hfov * DEG / 2) / ASPECT * (1 - margin);
    const c = new THREE.Vector3(...med), v = new THREE.Vector3();
    const fits = (dist) => {
      const cam = c.clone().addScaledVector(d, -dist);
      for (const q of P) {
        v.subVectors(q, cam);
        const z = v.dot(d);
        if (z < 0.5 || Math.abs(v.dot(right)) > tH * z || Math.abs(v.dot(up)) > tV * z) return false;
      }
      return true;
    };
    let dist = 10;
    for (let it = 0; it < 3; it++) {
      let lo = 1, hi = 20000;
      for (let k = 0; k < 40; k++) { const m = Math.sqrt(lo * hi); if (fits(m)) hi = m; else lo = m; }
      dist = hi;
      const cam = c.clone().addScaledVector(d, -dist);              // centre what is seen in the frame
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const q of P) { v.subVectors(q, cam); const z = v.dot(d), x = v.dot(right) / z, y = v.dot(up) / z; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      c.addScaledVector(right, dist * (x0 + x1) / 2).addScaledVector(up, dist * (y0 + y1) / 2);
    }
    return { target: c.toArray().map((x) => +x.toFixed(3)), az: +az.toFixed(3), el: +el.toFixed(3), dist: +(dist * 1.001).toFixed(3), fov: +vfovOf(hfov).toFixed(2), roll: 0 };
  }

  /* The cathedral walks (the user, 29 Nov: "like someone walking straight through a cathedral, looking up, down, sideways,
     but moving in a line; really highlight the beautiful moments of enclosure"). The drawing in 2 m cells by height above
     the ground; at eye height (1.6 m), every 3 m, how enclosed a place is: the share of 113 sight lines (10 deg below the
     horizon to straight up) that meet the drawing within 40 m. The n straight lines of L m (12 headings) with the most
     enclosure along them, their middles 20 m apart; each looks to its more enclosed side. */
  function walks(n, gz, L = 12) {
    const P = samplePoints(150000);
    if (P.length < 100) return [];
    const pc = (k, f) => { const v = P.map((q) => q[k]).sort((a, b) => a - b); return v[Math.floor(f * (v.length - 1))]; };
    const vox = 2, x0 = pc(0, 0.01) - 10, y0 = pc(1, 0.01) - 10, nx = Math.ceil((pc(0, 0.99) + 10 - x0) / vox), ny = Math.ceil((pc(1, 0.99) + 10 - y0) / vox), nz = 40;
    const occ = new Uint16Array(nx * ny * nz), at = (x, y, h) => {
      const i = Math.floor((x - x0) / vox), j = Math.floor((y - y0) / vox), k = Math.floor(h / vox);
      return i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? 0 : occ[(k * ny + j) * nx + i];
    };
    for (const q of P) {
      const i = Math.floor((q[0] - x0) / vox), j = Math.floor((q[1] - y0) / vox), k = Math.floor((q[2] - gz(q[0], q[1])) / vox);
      if (i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz) { const m = (k * ny + j) * nx + i; if (occ[m] < 65535) occ[m]++; }
    }
    // sight lines (e: up +), each worth how much drawing it meets within 40 m (saturating): a thin line little, a mass 1
    const mk = (es) => { const r = []; for (const e of es) for (let a = 0; a < 360; a += 22.5) r.push([Math.sin(a * DEG) * Math.cos(e * DEG), Math.cos(a * DEG) * Math.cos(e * DEG), Math.sin(e * DEG), a, e]); return r; };
    const UP = [...mk([-10, 5, 20, 35, 50, 65, 80]), [0, 0, 1, 0, 90]], ALL = [...mk([-45, -25]), ...UP];
    const vals = (x, y, rays) => rays.map(([dx, dy, dz]) => {
      let acc = 0;
      for (let t = 1.5; t <= 40; t += 1.5) { const h = 1.6 + t * dz; if (h < 0) break; acc += at(x + t * dx, y + t * dy, h); }
      return Math.min(1, acc / 40);
    });
    const cs = 3, gx = Math.ceil(nx * vox / cs), gy = Math.ceil(ny * vox / cs), E = new Float32Array(gx * gy);
    for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) { const v = vals(x0 + (i + 0.5) * cs, y0 + (j + 0.5) * cs, UP); E[j * gx + i] = v.reduce((a, b) => a + b, 0) / UP.length; }
    const Eat = (x, y) => { const i = Math.floor((x - x0) / cs), j = Math.floor((y - y0) / cs); return i < 0 || j < 0 || i >= gx || j >= gy ? -1 : E[j * gx + i]; };
    const top = [...E.keys()].sort((p, q) => E[q] - E[p]).slice(0, 500), lines = [];
    for (const m of top) {
      const cx = x0 + (m % gx + 0.5) * cs, cy = y0 + (Math.floor(m / gx) + 0.5) * cs;
      for (let h = 0; h < 180; h += 30) {
        const w = dirOf(h, 0);
        let sum = 0, ok = true;
        for (let s = -L / 2; s <= L / 2 + 1e-9; s += 2) { const e = Eat(cx + s * w.x, cy + s * w.y); if (e < 0) { ok = false; break; } sum += e; }
        if (ok) lines.push({ cx, cy, h, sc: sum / (L / 2 + 1) });
      }
    }
    lines.sort((p, q) => q.sc - p.sc);
    const cand = [];
    for (const l of lines) {
      if (cand.length >= n + 4) break;
      if (cand.every((o) => Math.hypot(o.cx - l.cx, o.cy - l.cy) >= 20)) cand.push(l);
    }
    // each candidate: the head moves (either way along the line, looking to either side) by how much drawing they see
    const cone = Math.cos(38 * DEG);
    const seen = (v, az, elDown) => {
      const d = dirOf(az, elDown);
      let sm = 0, w = 0;
      ALL.forEach((r, i) => { const c = d.x * r[0] + d.y * r[1] + d.z * r[2]; if (c > cone) { const k = Math.cos(r[4] * DEG) + 0.15; sm += v[i] * k; w += k; } });
      return w ? sm / w : 0;
    };
    for (const c of cand) {
      const w = dirOf(c.h, 0), C = new THREE.Vector3(c.cx, c.cy, 0), us = [0, 0.25, 0.5, 0.75, 1];
      c.opts = [];
      for (const dir of [1, -1]) {
        const ww = w.clone().multiplyScalar(dir), az = c.h + (dir > 0 ? 0 : 180);
        const V = us.map((u) => { const Pq = C.clone().addScaledVector(ww, (u - 0.5) * L); return vals(Pq.x, Pq.y, ALL); });
        for (let pi = 0; pi < HEADS.length; pi++) for (const sd of [1, -1]) {
          const sc = us.reduce((a, u, k) => { const [da, el] = headAt(HEADS[pi](sd), u); return a + seen(V[k], az + da, el); }, 0) / us.length;
          c.opts.push({ pi, sd, dir, az, sc, P0: C.clone().addScaledVector(ww, -L / 2), P1: C.clone().addScaledVector(ww, L / 2) });
        }
      }
      c.best = Math.max(...c.opts.map((o) => o.sc));
    }
    const keep = cand.sort((p, q) => q.best - p.best).slice(0, n), used = new Set(), out = new Array(keep.length);
    const all = keep.flatMap((c, ci) => c.opts.map((o) => ({ ...o, ci }))).sort((p, q) => q.sc - p.sc);
    for (const o of all) {                                         // each head move once, each to the line it suits best
      if (out[o.ci] || used.has(o.pi)) continue;
      used.add(o.pi);
      const P0 = o.P0.clone(), P1 = o.P1.clone();
      P0.z = gz(P0.x, P0.y) + 1.6; P1.z = gz(P1.x, P1.y) + 1.6;
      out[o.ci] = { az: ((o.az % 360) + 360) % 360, n: o.pi, side: o.sd, sc: +o.sc.toFixed(3), P0, P1 };
    }
    return out.filter(Boolean);
  }

  /* The walks' head moves: [u, turn from the way walked (+ right), el (+ down)] for a side sd (+1 right, -1 left): a bit up, a
     bit down, to the side (the user: "not only looking straight up, a bit up but also down"). */
  const HEADS = [
    (sd) => [[0, 0, 18], [0.55, 0, -12], [1, 0, -38]],                     // the floor's lines ahead, rising to what hovers
    (sd) => [[0, 75 * sd, -22], [0.6, 25 * sd, -8], [1, 0, 14]],           // aside and up, coming round ahead, a little down
    (sd) => [[0, 0, -40], [0.5, 20 * sd, -5], [1, 35 * sd, 24]],           // up ahead, down to the side
    (sd) => [[0, 55 * sd, 28], [0.5, 50 * sd, -5], [1, 35 * sd, -42]],     // down at the side, up along it
    (sd) => [[0, 0, 0], [0.6, 60 * sd, -25], [1, 95 * sd, -30]],           // level, turning to look up past
    (sd) => [[0, -60 * sd, -18], [0.5, 0, -35], [1, 60 * sd, -18]],        // a sweep across what is above
    (sd) => [[0, 0, 26], [0.45, 0, 4], [1, 0, -30]],                       // down, level, up: the whole height
  ];
  const WALK_V = 0.8;                                               // m/s: a walk's steady pace (my review: inside, the near lines sweep)
  const USER_SLOW = 1.25;                                           // the user's shots: their moves in 25 % more time (my review)
  /** A head move straight between its waypoints (the keys' monotone curve rounds the corners): no stop at a waypoint. */
  function headLin(H, u) {
    let i = 0;
    while (i < H.length - 2 && u > H[i + 1][0]) i++;
    const [u0, a0, e0] = H[i], [u1, a1, e1] = H[i + 1], w = Math.min(1, Math.max(0, (u - u0) / Math.max(1e-6, u1 - u0)));
    return [a0 + (a1 - a0) * w, e0 + (e1 - e0) * w];
  }
  function headAt(H, u) {
    let i = 0;
    while (i < H.length - 2 && u > H[i + 1][0]) i++;
    const [u0, a0, e0] = H[i], [u1, a1, e1] = H[i + 1], w = smooth((u - u0) / Math.max(1e-6, u1 - u0));
    return [a0 + (a1 - a0) * w, e0 + (e1 - e0) * w];
  }

  /** Up to n points of the finished piece (world). */
  function samplePoints(n) {
    const items = api.past.items, tot = items.reduce((a, it) => a + (it.solid ? it.solid.n : 0) + (it.guess ? it.guess.n : 0), 0);
    const st = Math.max(1, Math.floor(2 * tot / n)), P = [];
    for (const it of items) for (const s of [it.solid, it.guess]) {
      if (!s || !s.n) continue;
      const o = it.obj.position;
      for (let i = 0; i < 2 * s.n; i += st) { const x = s.pos[3 * i]; if (Number.isFinite(x)) P.push([x + o.x, s.pos[3 * i + 1] + o.y, s.pos[3 * i + 2] + o.z]); }
    }
    return P;
  }

  /* Where to stand inside the piece, under what hovers above (the showcase's interiors): the drawing in cells of 6 m,
     each cell scored by its points 4-60 m above the ground, with its neighbours; the n best at least 25 m apart. The
     camera 1.6 m above the ground; looking up at that mass (even) or across at the densest side, a little up (odd).
     Each: {i, P (camera), az, el, M (the mass above)}. */
  function interiors(n, gz) {
    const P = samplePoints(80000), cell = 6, key = (x, y) => `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
    const over = new Map(), all = new Set(), H = P.map((q) => q[2] - gz(q[0], q[1]));
    P.forEach((q, i) => { const k = key(q[0], q[1]); all.add(k); if (H[i] > 4 && H[i] < 60) over.set(k, (over.get(k) || 0) + 1); });
    const cand = [...all].map((k) => {
      const [i, j] = k.split(",").map(Number);
      let sc = 0;
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) sc += over.get(`${i + di},${j + dj}`) || 0;
      return { x: (i + 0.5) * cell, y: (j + 0.5) * cell, sc };
    }).sort((a, b) => b.sc - a.sc);
    const picks = [];
    for (const c of cand) {
      if (picks.length >= n || c.sc < 30) break;
      if (picks.every((q) => Math.hypot(q.x - c.x, q.y - c.y) >= 25)) picks.push(c);
    }
    const mean = (L) => L.reduce((m, q) => m.add(new THREE.Vector3(q[0], q[1], q[2])), new THREE.Vector3()).multiplyScalar(1 / Math.max(1, L.length));
    return picks.map((c, i) => {
      const Pc = new THREE.Vector3(c.x, c.y, gz(c.x, c.y) + 1.6);
      const above = P.filter((q, k) => H[k] > 4 && H[k] < 60 && Math.hypot(q[0] - c.x, q[1] - c.y) < 18), M = mean(above);
      let az, el;
      if (i % 2 === 0) {                                             // looking up at what hovers above
        const dx = M.x - Pc.x, dy = M.y - Pc.y, hz = Math.hypot(dx, dy);
        az = hz > 2 ? Math.atan2(dx, dy) / DEG : Math.atan2(SS.geo.whole.c.x - Pc.x, SS.geo.whole.c.y - Pc.y) / DEG;
        el = Math.max(-65, Math.min(-22, -Math.atan2(M.z - Pc.z, Math.max(1, hz)) / DEG));
      } else {                                                       // across, a little up, at the densest side
        const side = P.filter((q, k) => H[k] > 1 && H[k] < 12 && Math.hypot(q[0] - c.x, q[1] - c.y) > 5 && Math.hypot(q[0] - c.x, q[1] - c.y) < 35), S = mean(side);
        az = side.length ? Math.atan2(S.x - Pc.x, S.y - Pc.y) / DEG : 0;
        el = -10;
      }
      return { i, P: Pc, az, el, M };
    });
  }

  // ------------------------------------------------------------------------------------------------ the overlay
  let ovCanvas = null;
  /** Labels and the traces at film time ft (a W x H canvas, device pixels), or null when there is nothing. */
  function overlay(ft, s, v, W, H) {
    const lab = (F.labels || []).map((l, i) => ({ l, i })).filter(({ l }) => ft >= l.t0 && ft <= l.t1);
    const sVis = Math.max(0, smooth((ft - SCORE[0]) / 1.2) * (1 - smooth((ft - SCORE[1]) / 1.2)));
    if (!lab.length && sVis <= 0.003) return null;
    if (!ovCanvas) ovCanvas = document.createElement("canvas");
    if (ovCanvas.width !== W || ovCanvas.height !== H) { ovCanvas.width = W; ovCanvas.height = H; }
    const g = ovCanvas.getContext("2d");
    g.clearRect(0, 0, W, H);
    let drew = false;
    if (sVis > 0.003 && SS.parts[0] && cur && cur.i === 0) drew = traces(g, sVis, ft, W, H) || drew;
    const c = camFor(v, W / H);
    for (const { l, i } of lab) drew = label(g, l, i, ft, c, W, H) || drew;
    return drew ? ovCanvas : null;
  }

  /** The performance's traces (film.py score_on): TURN, TILT, ROLL, CLIP drawing themselves on the film's time (the
      attempts edited out are not in them), a playhead. */
  const TR_MIN = [4, 3, 3, 8];                                       // the finest range a trace is stretched to: deg, deg, deg, frames
  function traces(g, vis, ft, W, H) {
    const tr = SS.trace;
    if (!tr || !tr.t.length) return false;
    // (the user, 29 Nov: "show the 2D performance thing right next to the line performance sheet") the runs appendix's path, where
    // the phone pointed (turn against tilt), in a square at the sheet's left, drawn up to the playhead as the lines are
    const sx = W / 1920, y0 = 0.70 * H, y1 = 0.95 * H, PS = y1 - y0, px = 0.07 * W, x0 = px + PS + 26 * sx, x1 = 0.95 * W, xa = x0 + 105 * sx, rh = (y1 - y0) / 4;
    const axis = SCORE[1] - OPEN, now = Math.min(ft - OPEN, axis);
    // each channel on its own range over what the traces show (the user, 29 Nov: "remap the performance parameter showers,
    // the moves aren't showing"): its 2nd-98th percentiles to 90 % of its row, never finer than TR_MIN (deg / frames)
    const nk = `${dur(SS.parts[0])}|${partStart(0)}`;
    if (tr.nk !== nk) {
      tr.nk = nk; tr.ft = tr.t.map((t) => filmOf(0, t) - OPEN); tr.pp = null;
      tr.norm = tr.v.map((v, k) => {
        const w = v.filter((_, i) => tr.ft[i] >= 0 && tr.ft[i] <= axis).sort((a, b) => a - b);
        if (!w.length) return [0, 1];
        const lo = w[Math.floor(0.02 * (w.length - 1))], hi = w[Math.floor(0.98 * (w.length - 1))];
        return [(lo + hi) / 2, Math.max(TR_MIN[k] / 2, (hi - lo) / 2)];
      });
    }
    const xp = xa + (x1 - xa) * Math.max(0, now) / axis, ftOf = tr.ft;
    g.fillStyle = `rgba(0,0,0,${(95 / 255) * vis})`;
    g.fillRect(px - 20 * sx, y0 - 14 * sx, x1 + 14 * sx - (px - 20 * sx), y1 + 10 * sx - (y0 - 14 * sx));
    if (!tr.pp) {
      const q = { t: [], x: [], y: [] };
      tr.ft.forEach((tt, i) => { if (tt >= 0 && tt <= axis) { q.t.push(tt); q.x.push(tr.v[0][i]); q.y.push(tr.v[1][i]); } });
      tr.pp = q.t.length > 1 ? [q] : null;
    }
    if (tr.pp) {
      drawPath(g, tr.pp, px, y0, PS, vis, sx, Math.max(0, now), VIOLET_RGB);
      g.font = `${Math.max(9, Math.round(17 * sx))}px ${FONT}`; g.textBaseline = "alphabetic"; g.fillStyle = `rgba(255,255,255,${0.6 * vis})`;
      g.fillText("where it pointed", px + 8 * sx, y1 - 8 * sx);
    }
    g.font = `${Math.max(10, Math.round(21 * sx))}px ${FONT}`; g.textBaseline = "middle";
    for (let k = 0; k < 4; k++) {
      const yc = y0 + (k + 0.5) * rh;
      g.strokeStyle = `rgba(255,255,255,${(60 / 255) * vis})`; g.lineWidth = Math.max(1, 1.5 * sx);
      g.beginPath(); g.moveTo(xa, yc); g.lineTo(x1, yc); g.stroke();
      g.fillStyle = `rgba(255,255,255,${(225 / 255) * vis})`; g.fillText(S_LAB[k], x0, yc);
      g.strokeStyle = VIOLET_RGBA(vis); g.lineWidth = Math.max(2, 3.2 * sx); g.lineJoin = "round";
      g.beginPath();
      let first = true;
      for (let i = 0; i < tr.t.length; i++) {
        const tt = ftOf[i];
        if (tt > now) break;
        if (tt < 0) continue;
        const [mid, half] = tr.norm[k], val = Math.max(-1, Math.min(1, 0.9 * (tr.v[k][i] - mid) / half)), x = xa + (x1 - xa) * tt / axis, y = yc - 0.40 * rh * val;
        if (first) { g.moveTo(x, y); first = false; } else g.lineTo(x, y);
      }
      g.stroke();
    }
    g.strokeStyle = `rgba(255,255,255,${(235 / 255) * vis})`; g.lineWidth = Math.max(1, 2 * sx);
    g.beginPath(); g.moveTo(xp, y0 - 6 * sx); g.lineTo(xp, y1 + 4 * sx); g.stroke();
    return true;
  }

  /** The first part's camera, its turns over the part: film.py's angles (pan from the filmed view, tilt, roll), the clip. */
  function traceData() {
    const p = SS.parts[0], name = p.cams[0], rows = p.rec.cams.get(name), sp = api.camOf(name), c = p.rec.clock, keep = p.keep.get(name);
    if (!rows || !sp) return null;
    const R0 = sp.sc.R_wc, a0 = Math.atan2(R0[5], R0[2]), out = { t: [], v: [[], [], [], []] };
    let prevPan = null;
    const [s0, s1] = p.span || [p.t0, p.t1];                         // only while the clip moves on (not the phone picked up / put down)
    for (let r = 0; r < rows.n; r++) {
      if (keep && !keep[r]) continue;
      const t = c.t[Math.min(rows.k(r), c.n - 1)];
      if (t < Math.max(p.t0, s0)) continue;
      if (t > Math.min(p.t1, s1)) break;
      const R = rows.R(r);
      let pan = -(Math.atan2(R[5], R[2]) - a0) / DEG;
      pan = ((pan + 180) % 360 + 360) % 360 - 180;
      if (prevPan != null) pan = prevPan + wrap180(pan - prevPan);
      prevPan = pan;
      const tilt = Math.asin(Math.max(-1, Math.min(1, R[8]))) / DEG, roll = Math.atan2(-R[6], -R[7]) / DEG;
      out.t.push(t); out.v[0].push(pan); out.v[1].push(tilt); out.v[2].push(roll); out.v[3].push(rows.frame(r));   // degrees, frames (traces() scales)
    }
    return out;
  }

  /* (the user, 29 Nov: "the labels should also show this 2D path thing we have in the run appendix") Where the phone pointed
     in a part: turn against tilt, degrees, each of its cameras (a stacked part has several), over what the part shows (as
     traceData: only while the clip moves on). Cached per part. */
  const phoneCache = new Map();
  function phonePath(i) {
    if (phoneCache.has(i)) return phoneCache.get(i);
    const p = SS.parts[i], c = p.rec.clock, [s0, s1] = p.span || [p.t0, p.t1], out = [];
    for (const name of p.cams) {
      const rows = p.rec.cams.get(name), sp = api.camOf(name), keep = p.keep && p.keep.get(name);
      if (!rows || !sp) continue;
      const R0 = sp.sc.R_wc, a0 = Math.atan2(R0[5], R0[2]), q = { t: [], x: [], y: [] };
      let prev = null;
      for (let r = 0; r < rows.n; r++) {
        if (keep && !keep[r]) continue;
        const t = c.t[Math.min(rows.k(r), c.n - 1)];
        if (t < Math.max(p.t0, s0)) continue;
        if (t > Math.min(p.t1, s1)) break;
        const R = rows.R(r);
        let pan = -(Math.atan2(R[5], R[2]) - a0) / DEG;
        pan = ((pan + 180) % 360 + 360) % 360 - 180;
        if (prev != null) pan = prev + wrap180(pan - prev);
        prev = pan;
        q.t.push(t); q.x.push(pan); q.y.push(Math.asin(Math.max(-1, Math.min(1, R[8]))) / DEG);
      }
      if (q.t.length > 1) out.push(q);
    }
    const r = out.length ? out : null;
    phoneCache.set(i, r);
    return r;
  }
  /** The part a label names (a camera's or the phone's label in the creation), or -1. */
  function labelPart(l) {
    if (l.kind !== "cam") return -1;                                  // (the PHONE part's path is beside the sheet)
    if (l.part != null) return l.part;
    const w = at(l.t0 + 0.01);
    return w.phase === "part" ? w.i : -1;
  }
  /** The 2D path in a square (x, y, side): the whole path dim, what was performed by now bright, dot start, square end,
      a ring where the phone is now. */
  function drawPath(g, P, x, y, S, a, sx, tNow, col = "255,255,255") {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const q of P) for (let k = 0; k < q.x.length; k++) { x0 = Math.min(x0, q.x[k]); x1 = Math.max(x1, q.x[k]); y0 = Math.min(y0, q.y[k]); y1 = Math.max(y1, q.y[k]); }
    const span = Math.max(x1 - x0, y1 - y0, 4), m = 8 * sx, k = (S - 2 * m) / span, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const X = (v) => x + S / 2 + (v - cx) * k, Y = (v) => y + S / 2 - (v - cy) * k;
    g.fillStyle = `rgba(0,0,0,${0.78 * a})`; g.fillRect(x, y, S, S);                    // darker behind the path (the 3D shows through the label)
    g.strokeStyle = `rgba(255,255,255,${0.22 * a})`; g.lineWidth = Math.max(1, sx);
    g.strokeRect(x + 0.5, y + 0.5, S - 1, S - 1);
    g.lineJoin = "round"; g.lineCap = "round";
    const line = (q, n, alpha, w) => {
      if (n < 2) return;
      g.strokeStyle = `rgba(${col},${alpha})`; g.lineWidth = w;
      g.beginPath(); g.moveTo(X(q.x[0]), Y(q.y[0]));
      for (let j = 1; j < n; j++) g.lineTo(X(q.x[j]), Y(q.y[j]));
      g.stroke();
    };
    const lw = Math.max(1, 2.2 * sx), r = Math.max(2, 4.5 * sx);
    if (x1 - x0 < 0.5 && y1 - y0 < 0.5) {                                             // a camera that did not move
      g.font = `${Math.max(9, Math.round(18 * sx))}px ${FONT}`; g.fillStyle = `rgba(255,255,255,${0.6 * a})`;
      g.fillText("held still", x + m, y + S - m);
    }
    for (const q of P) {
      line(q, q.x.length, 0.45 * a, lw);
      let n = 0;
      while (n < q.t.length && q.t[n] <= tNow) n++;
      line(q, n, 0.95 * a, lw);
      g.fillStyle = `rgba(255,255,255,${a})`;
      g.beginPath(); g.arc(X(q.x[0]), Y(q.y[0]), r, 0, 2 * Math.PI); g.fill();       // start: a dot
      const ex = X(q.x[q.x.length - 1]), ey = Y(q.y[q.y.length - 1]);
      g.strokeStyle = `rgba(255,255,255,${0.9 * a})`; g.lineWidth = Math.max(1, 1.4 * sx);
      g.strokeRect(ex - r, ey - r, 2 * r, 2 * r);                                     // end: a square
      if (n > 0 && n < q.t.length) {                                                  // now: a ring
        g.strokeStyle = `rgba(255,255,255,${a})`; g.lineWidth = Math.max(1, 2 * sx);
        g.beginPath(); g.arc(X(q.x[n - 1]), Y(q.y[n - 1]), 1.8 * r, 0, 2 * Math.PI); g.stroke();
      }
    }
  }

  /** Where a label points: chosen once (a real point of what it names), then followed. Screen point or null. */
  function anchorOf(l, i, ft, c, W, H) {
    const sp = l.cam ? api.camOf(l.cam) : null, proj = (P) => {
      const q = P.clone().project(c);
      return q.z < 1 && q.z > -1 ? [(q.x + 1) / 2 * W, (1 - q.y) / 2 * H] : null;
    };
    if (l.kind === "cam") return sp ? proj(world(sp, sp.sc.C)) : null;
    if (l.kind === "phone") {
      const cs = sp && sp.cams.virt.corners;
      return cs ? proj(world(sp, cs[1])) : null;
    }
    const lt = (ft - l.t0) / Math.max(0.1, l.t1 - l.t0);
    if (!anchors.has(i)) {
      if (lt < 0.14) return null;
      anchors.set(i, pick(l, c, W, H));
    }
    const P = anchors.get(i);
    return P ? proj(P) : null;
  }

  /* A point on what the label names, in the middle of the frame: the ghost's lines (ORIGINAL TRACKS), a drawn line of
     about median speed (SEEN), a guessed one (GUESSED). */
  function pick(l, c, W, H) {
    const cand = [];
    const take = (P, w) => { const q = P.clone().project(c); if (q.z > -1 && q.z < 1) { const x = (q.x + 1) / 2 * W, y = (1 - q.y) / 2 * H; if (x > 0.2 * W && x < 0.8 * W && y > 0.2 * H && y < 0.66 * H) cand.push({ P, x, y, w }); } };
    if (l.kind === "ghost" && OP) {
      const s = OP.ghost.segs, o = OP.ghost.sp.offset, st = Math.max(1, Math.floor(s.n / 3000));
      for (let k = 0; k < s.n; k += st) take(new THREE.Vector3(s.pos[6 * k] + o[0], s.pos[6 * k + 1] + o[1], s.pos[6 * k + 2] + o[2]), 0);
      if (!cand.length) return null;
      cand.sort((a, b) => Math.hypot(a.x - 0.5 * W, a.y - 0.42 * H) - Math.hypot(b.x - 0.5 * W, b.y - 0.42 * H));
      return cand[0].P;
    }
    const sp = l.cam && api.camOf(l.cam), tv = sp && sp.tracks, o = tv && tv.out;
    if (!o) return null;
    const n = o.kind.length, st = Math.max(1, Math.floor(n / 6000)), wantGuess = l.kind === "guess";
    for (let i = 0; i < n; i += st) {
      const x = o.X[3 * i];
      if (!Number.isFinite(x)) continue;
      const g = o.kind[i] !== SOLID || tv.d.src[i] !== 0;
      if (g !== wantGuess) continue;
      take(world(sp, [x, o.X[3 * i + 1], o.X[3 * i + 2]]), tv.speed[i] || 0);
    }
    if (!cand.length) return null;
    if (wantGuess) { cand.sort((a, b) => Math.hypot(a.x - 0.5 * W, a.y - 0.45 * H) - Math.hypot(b.x - 0.5 * W, b.y - 0.45 * H)); return cand[0].P; }
    cand.sort((a, b) => a.w - b.w);
    return cand[cand.length >> 1].P;
  }

  /** A label (film.py ann_on): caps, one plain line (and the speed ramp), a leader to a ring on the thing. */
  function label(g, l, i, ft, c, W, H) {
    const lt = (ft - l.t0) / Math.max(0.1, l.t1 - l.t0);
    const a = smooth((lt - 0.12) / 0.10) * (1 - smooth((lt - 0.86) / 0.10));
    if (a <= 0.01) return false;
    const q = anchorOf(l, i, ft, c, W, H);
    if (!q || !(q[0] > 0.05 * W && q[0] < 0.95 * W && q[1] > 0.05 * H && q[1] < 0.95 * H)) return false;
    const sx = W / 1920, big = `${Math.max(14, Math.round(30 * sx))}px ${FONT}`, small = `${Math.max(10, Math.round(21 * sx))}px ${FONT}`;
    g.textBaseline = "alphabetic";
    g.font = big; const lm = g.measureText(l.label), lw = lm.width, lh = lm.actualBoundingBoxAscent + lm.actualBoundingBoxDescent;
    g.font = small; const cm = g.measureText(l.cap || ""), cw = cm.width, ch = cm.actualBoundingBoxAscent + cm.actualBoundingBoxDescent;
    const smh = g.measureText("SLOW").actualBoundingBoxAscent;
    const [rw, rhh] = l.ramp ? [Math.round(190 * sx), Math.max(5, Math.round(9 * sx))] : [0, 0];
    const pi = labelPart(l), PP = pi >= 0 ? phonePath(pi) : null, KEY = "where the phone pointed";
    const kw = PP ? g.measureText(KEY).width : 0;
    const pad = 8 * sx, tw = Math.max(lw, cw, rw, kw), tH = lh + 10 * sx + ch + (l.ramp ? 12 * sx + rhh + 4 * sx + smh : 0) + (PP ? 8 * sx + ch : 0);
    const PS = PP ? Math.round(Math.max(190 * sx, tH)) : 0, PG = PP ? 18 * sx : 0;   // the path's square, beside the words
    const bw = PS + PG + tw, bh = Math.max(tH, PS) + 2 * pad;
    const mx = 0.04 * W, my = 0.05 * H, gap = 68 * sx;
    const rx = q[0] + gap, lx = q[0] - gap - bw, rOk = rx + bw + pad <= W - mx, lOk = lx - pad >= mx;
    let x0, side;
    if (rOk) { x0 = rx; side = 1; } else if (lOk) { x0 = lx; side = -1; } else { x0 = Math.min(Math.max(rx, mx + pad), W - mx - bw - pad); side = x0 > q[0] ? 1 : -1; }
    let y0 = Math.min(Math.max(q[1] - lh / 2 - pad, my), H - my - bh);
    if (l.kind === "ghost") y0 = Math.min(y0, 0.67 * H - bh - pad);   // clear of the traces (from 0.70 H)
    const ey = y0 + pad + lh / 2, edge = side > 0 ? x0 - pad : x0 + bw + pad, elbow = edge - 60 * sx * side;
    g.strokeStyle = `rgba(255,255,255,${a})`; g.lineWidth = Math.max(1, 2 * sx);
    g.beginPath(); g.moveTo(q[0], q[1]); g.lineTo(elbow, ey); g.lineTo(edge, ey); g.stroke();
    g.beginPath(); g.arc(q[0], q[1], Math.max(3, 6 * sx), 0, 2 * Math.PI); g.stroke();
    g.fillStyle = `rgba(0,0,0,${0.45 * a})`; g.fillRect(x0 - pad, y0, bw + 2 * pad, bh);
    if (PP) { const w = at(ft); drawPath(g, PP, x0, y0 + pad, PS, a, sx, w.phase === "part" && w.i === pi ? w.t : (ft < partStart(pi) ? -Infinity : Infinity)); }
    const tx = x0 + PS + PG;
    g.font = big; g.fillStyle = `rgba(255,255,255,${a})`; g.fillText(l.label, tx, y0 + pad + lm.actualBoundingBoxAscent);
    const cy = y0 + pad + lh + 10 * sx;
    g.font = small; g.fillStyle = `rgba(255,255,255,${0.85 * a})`; g.fillText(l.cap || "", tx, cy + cm.actualBoundingBoxAscent);
    if (PP) { g.fillStyle = `rgba(255,255,255,${0.55 * a})`; g.fillText(KEY, tx, cy + ch + 8 * sx + cm.actualBoundingBoxAscent); }
    if (l.ramp) {                                                    // the colour ramp: slow -> fast (Live's own)
      const by = cy + ch + 12 * sx;
      for (let k = 0; k < rw; k++) {
        const j = 3 * Math.round(255 * k / Math.max(1, rw - 1));
        g.fillStyle = `rgba(${Math.round(255 * RAMP[j])},${Math.round(255 * RAMP[j + 1])},${Math.round(255 * RAMP[j + 2])},${a})`;
        g.fillRect(tx + k, by, 1, rhh);
      }
      g.fillStyle = `rgba(255,255,255,${0.8 * a})`;
      g.fillText("SLOW", tx, by + rhh + 4 * sx + smh);
      g.fillText("FAST", tx + rw - g.measureText("FAST").width, by + rhh + 4 * sx + smh);
    }
    return true;
  }

  // ------------------------------------------------------------------------------------------------ a frame
  /* The film at time ft into the fx: the drawing, the opening, the look, the view (and its sub-frames, a dissolve),
     the grade and the overlay. Wd x Hd device pixels; out: a rect on the screen, or null (the fx's out target). */
  async function frameAt(ft, Wd, Hd, { budget = Infinity, wait = false, blur = false, diss = false, fps = 30, rect: r = null, viewFn = null } = {}) {
    const pr = renderer.getPixelRatio(), cssW = Wd / pr, cssH = Hd / pr;
    const s = apply(ft, budget);
    await opening(ft, s, wait);
    const view = viewFn ? viewFn(ft) : (pathAt(ft) || V);
    look(ft, s, cssW, cssH, view);
    fx.begin(Wd, Hd);
    const aspect = Wd / Hd;
    const at_ = (t) => (viewFn ? viewFn(t) : (pathAt(t) || V));
    let nsub = 1;
    if (blur) {                                                      // motion blur where the view moves (film.py)
      const va = at_(ft - 0.25 / fps), vb = at_(ft + 0.25 / fps), pa = posOf(va), pb = posOf(vb);
      const mv = (pa.distanceTo(pb) + va.target.distanceTo(vb.target)) / Math.max(1, pa.distanceTo(va.target));
      nsub = mv < 0.0015 ? 1 : mv < 0.01 ? 3 : 5;
    }
    let wNb = 0, nb = null;
    if (diss && ft > NO_DISS) {                                      // a short dissolve between shots, the other moving on (viewOut)
      const { shots } = paths(), si = shots.indexOf(shotAt(ft)), sh = shots[si];
      if (sh && si + 1 < shots.length && shots[si + 1].t0 - ft < DISS) { nb = shots[si + 1]; wNb = smooth((ft - (nb.t0 - DISS)) / (2 * DISS)); }
      else if (sh && si > 0 && ft - sh.t0 < DISS) { nb = shots[si - 1]; wNb = 1 - smooth((ft - (sh.t0 - DISS)) / (2 * DISS)); }
    }
    for (let j = 0; j < nsub; j++) {
      const tj = ft + ((j + 0.5) / nsub - 0.5) * 0.5 / fps;
      fx.add(scene3, camFor(nsub > 1 ? at_(tj) : view, aspect), (1 - wNb) / nsub);
    }
    if (nb && wNb > 0.003) fx.add(scene3, camFor(viewOut(nb, ft), aspect), wNb);
    fx.overlay(overlay(ft, s, view, Wd, Hd));
    const plain = 1 - smooth((ft - 2.0) / 1.2), T = total(), fade = 1 - smooth((ft - (T - 1.5)) / 1.5);
    fx.finish({ plain, fade, seed: (frameNo++ * 7.31) % 997, rect: r });
    return s;
  }

  // ------------------------------------------------------------------------------------------------ enter, leave
  async function enter() {
    if (active) return;
    if (!api.filmPage) { api.openFilmPage(); return; }            // a page of its own: the final piece opened fresh
    const L = api.L();
    if (!L) return;
    if (!built) build();
    active = true;
    document.body.classList.add("film-on");
    panel.hidden = false; frameEl.hidden = false; tlEl.hidden = false;
    $("#film-btn").setAttribute("aria-pressed", "true");
    api.pause();
    api.orbit.enabled = false;
    const mouse = api.mouse();
    if (mouse) mouse.enabled = false;
    if (L.section) { L.section.pivot.visible = false; L.section.helper.visible = false; }
    say("Loading the session (14 passes) and the opening's footage…");
    busy = true;
    try {
      fx = fx || makeFx(renderer);
      SS = await loadSession();
      const items = api.past.items;
      if (items.length !== SS.layers.length || items.some((it, i) => it.cam !== SS.layers[i].cam))
        throw new Error(`the view has ${items.length} layers, the final piece ${SS.layers.length}: open Final again`);
      F = await loadDoc(DOC.name);
      await filmColours();
      for (const p of SS.parts) if (!(F.parts[p.key] > 0)) { defaultDurations(); break; }
      SS.geo = geometry();
      api.setContextFlat(F.look.flat !== false);                     // the user, 29 Nov: "context must be flat throughout the video"
      await loadOpening();
      SS.trace = traceData();
      keysVer++;
      if (!F.keys.length) script();
      layout();
      seek(0);
      say(`${SS.parts.length} parts, ${SS.layers.length} layers · Space plays, K keys the view`);
    } catch (e) { say(`Film: ${e.message}`, true); console.error(e); }
    finally { busy = false; syncAll(); }
  }

  /* The film's colours (29 Nov, my review: the film had gone all orange; the user's photo-mode views show the whole speed
     palette): the speed ramp as the photo mode maps it (runs/_photos/photo_mode.json: log 10.7-48 m/s, not Live's 1-40),
     copied into the film once (F.look.ramp: later photo-mode changes do not move a film already judged). Live's back on leaving. */
  let rampBefore = null;
  async function filmColours() {
    if (!F.look.ramp) {
      try {
        const r = await api.postJson("/api/live/photo", { action: "prefs" }), q = r && r.prefs;
        if (q && Number.isFinite(+q.lo) && Number.isFinite(+q.hi))
          F.look.ramp = { lo: +q.lo, hi: +q.hi, log: q.log !== false, gamma: +q.gamma || 1, invert: !!q.invert,
            stops: !q.grad || q.grad === "motus" ? null : q.grad === "custom" ? q.stops : (GRADIENTS[q.grad] || null) };
      } catch {}
    }
    if (!F.look.ramp) return;
    if (!rampBefore) rampBefore = { lo: RAMP_MAP.lo, hi: RAMP_MAP.hi, log: RAMP_MAP.log, gamma: RAMP_MAP.gamma, invert: RAMP_MAP.invert, stops: RAMP_MAP.stops || null };
    if (setRampMap(F.look.ramp)) api.recolour();
  }

  function leave() {
    if (!active || rendering) return;
    if (F) saveNow();
    if (rampBefore && setRampMap(rampBefore)) api.recolour();
    api.leave();                                                    // Live opens the final piece again
  }

  async function loadDoc(name) {
    let d = null;
    try { d = (await api.postJson("/api/live/film", { action: "load", name })).film; } catch (e) { say(`Load: ${e.message}`, true); }
    return { ...DOC, ...(d || {}), name, parts: { ...((d && d.parts) || {}) }, keys: ((d && d.keys) || []).map((k) => ({ ...k })),
             labels: ((d && d.labels) || []).map((l) => ({ ...l })), look: { ...DOC.look, ...((d && d.look) || {}) },
             context: { ...DOC.context, ...((d && d.context) || {}) } };
  }

  /** Something in the film changed: written to runs/_film/ a moment later. */
  function changed(redraw = true) {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 1200);
    if (redraw) syncAll();
  }

  async function saveNow() {
    clearTimeout(saveTimer);
    if (!F) return;
    F.length = total();
    F.final = SS ? SS.fin.id : null;
    F.saved = new Date().toISOString().slice(0, 19);
    try { const r = await api.postJson("/api/live/film", { action: "save", name: F.name, film: F }); $("#fm-saved").textContent = `Saved · ${r.path.split(/[\\/]/).slice(-3).join("/")}`; }
    catch (e) { $("#fm-saved").textContent = `Not saved: ${e.message}`; }
  }

  // ------------------------------------------------------------------------------------------------ the clock moves
  function seek(t) {
    if (!SS) return;
    f = Math.max(0, Math.min(total(), t));
    free = false;
    syncView();
  }

  function play(on = !playing) {
    playing = !!on && !!SS && !rendering;
    if (playing && f >= total() - 1e-3) f = 0;
    if (playing) free = false;
    const b = $("#fm-play");
    if (b) b.textContent = playing ? "Pause" : "Play";
  }

  function tick(dt) {
    if (walk && held.size && active && !rendering) walkStep(dt);
    if (!playing || !SS || (cur && cur.behind)) return;           // the drawing catching up: the clock waits
    f += Math.min(dt, 0.1);
    if (f >= total()) { f = total(); play(false); }
  }

  // ------------------------------------------------------------------------------------------------ the preview
  function layout() {
    const W = window.innerWidth, H = window.innerHeight;
    const aw = W - PANEL_W - 2 * MARGIN, ah = H - BAR_H - 2 * MARGIN - TL_H;
    let w = aw, h = aw / ASPECT;
    if (h > ah) { h = ah; w = ah * ASPECT; }
    rect = { x: Math.round(MARGIN + (aw - w) / 2), y: Math.round(BAR_H + MARGIN + (ah - h) / 2), w: Math.max(1, Math.round(w)), h: Math.max(1, Math.round(h)) };
    Object.assign(frameEl.style, { left: rect.x + "px", top: rect.y + "px", width: rect.w + "px", height: rect.h + "px" });
    Object.assign(tlEl.style, { left: rect.x + "px", top: rect.y + rect.h + 10 + "px", width: rect.w + "px" });
  }

  let previewBusy = false, shooting = false;
  function render() {
    if (rendering || shooting) return;                                          // the render draws its own frames
    layout();
    const el = renderer.domElement, Wc = el.clientWidth, Hc = el.clientHeight;
    renderer.setRenderTarget(null);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, Wc, Hc);
    renderer.setClearColor(0x0c0c0e, 1);
    renderer.clear();
    if (!SS || busy || !fx || previewBusy) return;
    const pr = renderer.getPixelRatio();
    previewBusy = true;
    frameAt(f, Math.round(rect.w * pr), Math.round(rect.h * pr), { budget: 35, rect, viewFn: () => viewNow() })
      .then((s) => { drawTimeline(s); if (playing || drag) syncView(true); })
      .catch((e) => say(`Preview: ${e.message}`, true))
      .finally(() => { previewBusy = false; });
  }

  /** The film tool's frame (headless): the film at time t, o.width x o.height device pixels, a PNG data URL. */
  async function shot(o) {
    if (!SS) throw new Error("the film is not loaded");
    shooting = true;
    let s, blob;
    try {
      while (previewBusy) await new Promise((res) => setTimeout(res, 10));
      s = await frameAt(+o.t, o.width | 0, o.height | 0, { wait: true, blur: !!o.blur, diss: !!o.diss, fps: o.fps || 30 });
      blob = await fx.png();
    } finally { shooting = false; }
    const png = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });
    return JSON.stringify({ png, phase: s.phase, part: s.part ? s.part.label : null, cams: s.liveCams || [], t: s.t,
                            wall: s.part ? clock(s.part.started + 1000 * s.t) : null });
  }

  // ------------------------------------------------------------------------------------------------ the render
  /* The film rendered here, frame by frame, into the app (/api/live/render/frame), encoded there and letterboxed into
     16:9: Draft 640 x 268 at 10 fps (no motion blur); Full 1920 x 804 at 30 fps. Both with the dissolves. */
  async function renderFilm(draft) {
    if (rendering || !SS) return;
    play(false);
    const fps = draft ? 10 : 30, W = draft ? 640 : 1920, H = draft ? 268 : 804, N = Math.ceil(total() * fps);
    const pr = renderer.getPixelRatio();
    let job;
    try { job = await api.postJson("/api/live/film", { action: "render", name: F.name, draft, fps, width: W, height: H, frames: N, box: draft ? [640, 360] : [1920, 1080] }); }
    catch (e) { say(`Render: ${e.message}`, true); return; }
    rendering = { token: job.token, cancel: false, t0: performance.now() };
    syncRender();
    const keepF = f;
    try {
      while (previewBusy) await new Promise((res) => setTimeout(res, 10));
      if (cur) endPart();
      lookK = -1;
      for (let j = 0; j < N; j++) {
        if (rendering.cancel) throw new Error("cancelled");
        await frameAt(j / fps, W, H, { wait: true, blur: !draft, diss: true, fps });   // dissolves in drafts too (the user judges the cuts on them)
        const png = await fx.png();
        for (let tries = 0; ; tries++) {                             // a dropped connection: tried again (a long render must not die of one)
          let rr;
          try {
            rr = await fetch(`/api/live/render/frame?token=${encodeURIComponent(job.token)}&frame=${j}`, {
              method: "POST", headers: { "X-Groundtrack": "1", "Content-Type": "application/octet-stream" }, body: png });
          } catch (e) {
            console.warn(`film render: frame ${j} upload, try ${tries + 1}: ${e.message}`);
            if (tries >= 4) throw new Error(`frame ${j}: ${e.message} (5 tries)`);
            await new Promise((res) => setTimeout(res, 300 * (tries + 1)));
            continue;
          }
          if (!rr.ok) throw new Error(`frame ${j}: ${rr.status} ${(await rr.text()).slice(0, 200)}`);
          break;
        }
        if (j % 5 === 0 || j === N - 1) {
          const el = (performance.now() - rendering.t0) / 1000, left = el / (j + 1) * (N - j - 1);
          say(`Rendering ${draft ? "the draft" : "the film"}: frame ${j + 1} / ${N}, ${Math.round(left / 60)} min left`);
          await new Promise((res) => requestAnimationFrame(res));
        }
      }
      say("Encoding…");
      const r = await api.postJson("/api/live/render", { action: "finish", token: job.token });
      say(`Rendered: ${r.path.split(/[\\/]/).slice(-3).join("/")} (${r.frames} frames, ${r.width} x ${r.height})`);
      rendering.out = r.path;
    } catch (e) {
      api.postJson("/api/live/render", { action: "cancel", token: job.token }).catch(() => {});
      say(`Render: ${e.message}`, !/cancelled/.test(e.message));
    } finally {
      const out = rendering.out;
      rendering = null;
      lookK = -1;
      if (cur) endPart();
      f = keepF;
      syncRender(out);
      void pr;
    }
  }

  // ------------------------------------------------------------------------------------------------ the timeline
  function drawTimeline(s) {
    const cv = $("#fm-tl"), W = rect.w, H = 46, pr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(W * pr)) { cv.width = Math.round(W * pr); cv.height = Math.round(H * pr); cv.style.width = W + "px"; cv.style.height = H + "px"; }
    const g = cv.getContext("2d"), T = Math.max(1, total()), X = (t) => t / T * W;
    g.setTransform(pr, 0, 0, pr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.font = "10px ui-monospace, Consolas, monospace"; g.textBaseline = "middle";
    const block = (a, b, fill, label, dim) => {
      g.fillStyle = fill; g.fillRect(X(a), 2, Math.max(1, X(b) - X(a) - 1), 18);
      g.save(); g.beginPath(); g.rect(X(a), 2, Math.max(1, X(b) - X(a) - 1), 18); g.clip();
      g.fillStyle = dim ? "rgba(255,255,255,0.45)" : "rgba(255,255,255,0.85)"; g.fillText(label, X(a) + 4, 11); g.restore();
    };
    block(0, OPEN, "rgba(255,255,255,0.06)", "Opening: the principle", true);
    let a = OPEN;
    SS.parts.forEach((p, i) => { const D = dur(p); block(a, a + D, i % 2 ? "rgba(155,130,217,0.30)" : "rgba(155,130,217,0.20)", p.label); a += D; });
    block(a, a + F.finale, "rgba(255,255,255,0.06)", "Showcase", true);
    for (const l of F.labels || []) { g.fillStyle = "rgba(255,255,255,0.28)"; g.fillRect(X(l.t0), 21, Math.max(1, X(l.t1) - X(l.t0)), 2); }
    for (const sp of speeds()) {                                     // a shot that moves too fast: its span marked
      if (sp.turn <= LIMIT.turn && sp.travel <= LIMIT.travel) continue;
      g.fillStyle = "rgba(255,120,80,0.65)"; g.fillRect(X(sp.t0), 23, Math.max(2, X(sp.t1) - X(sp.t0)), 2);
    }
    for (const k of F.keys) {
      const x = X(k.t), on = Math.abs(k.t - f) < 1 / 60;
      g.fillStyle = on ? "#ffffff" : "rgba(255,255,255,0.7)";
      g.beginPath(); g.moveTo(x, 25); g.lineTo(x + 4, 30); g.lineTo(x, 35); g.lineTo(x - 4, 30); g.closePath(); g.fill();
      if (k.cut) g.fillRect(x - 0.5, 2, 1, 34);
    }
    g.fillStyle = "rgba(255,255,255,0.35)";
    for (let t = 0; t <= T; t += 10) g.fillRect(X(t), 38, 1, t % 30 ? 3 : 6);
    if (T > MAX_LEN) { g.fillStyle = "rgba(255,120,80,0.35)"; g.fillRect(X(MAX_LEN), 38, W - X(MAX_LEN), 6); }
    g.fillStyle = "#ffffff"; g.fillRect(Math.round(X(f)) - 0.5, 0, 1.5, 44);
    const when = s.phase === "part" ? `${clock(s.part.started + 1000 * s.t)} · ${s.part.label}` : s.phase === "opening" ? (f < T_STAGE1 ? "the principle: the clip, its tracks on the ground" : f < T_FADE0 ? "the rollback" : "the removal") : "the showcase: the finished piece";
    $("#fm-time").textContent = `${fmt(f)} / ${fmt(total())}${total() > MAX_LEN + 1e-6 ? " (over 3:00)" : ""} · ${when}${s.behind ? " · drawing…" : ""}${free ? " · free view: K keys it" : keyOf(f) ? " · on a key" : ""}`;
    $("#fm-time").classList.toggle("bad", total() > MAX_LEN + 1e-6);
  }

  function tlTime(e) { const r = $("#fm-tl").getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * total(); }

  // ------------------------------------------------------------------------------------------------ the mouse
  const overView = (e) => !!(e.target && e.target.closest && e.target.closest("#stage"));
  const toFree = () => { if (!free) { const v = viewNow(); V.target.copy(v.target); Object.assign(V, { az: v.az, el: v.el, dist: v.dist, fov: v.fov, roll: v.roll || 0 }); } };
  function onDown(e) {
    if (rendering) return;
    if (e.target && e.target.closest && e.target.closest("#fm-tl")) {
      e.preventDefault(); e.stopPropagation();
      if (!SS) return;
      const t = tlTime(e), T = total(), r = $("#fm-tl").getBoundingClientRect();
      const near = F.keys.find((k) => Math.abs((k.t - t) / T * r.width) < 6);
      play(false);
      seek(near ? near.t : t);
      tlDrag = near ? null : { id: e.pointerId };
      return;
    }
    if (!overView(e)) return;
    e.preventDefault(); e.stopPropagation();
    const inside = e.clientX >= rect.x - 4 && e.clientX <= rect.x + rect.w + 4 && e.clientY >= rect.y - 4 && e.clientY <= rect.y + rect.h + 4;
    if (busy || !inside || !SS) return;
    play(false);
    toFree();
    drag = { x: e.clientX, y: e.clientY, id: e.pointerId, kind: e.button === 2 || e.button === 1 || e.shiftKey ? "pan" : "turn" };
  }
  function onMove(e) {
    if (tlDrag && e.pointerId === tlDrag.id) { e.stopPropagation(); seek(tlTime(e)); return; }
    if (!drag || e.pointerId !== drag.id) return;
    e.stopPropagation();
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY;
    if (drag.kind === "pan") {
      const c = camFor(V, rect.w / rect.h), m = 2 * V.dist * Math.tan(V.fov * DEG / 2) / rect.h;
      const right = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 1);
      V.target.addScaledVector(right, -dx * m).addScaledVector(up, dy * m);
    } else {
      V.az = (V.az - dx * 0.3 + 360) % 360;
      V.el = Math.max(-89, Math.min(89, V.el + dy * 0.3));
    }
    if (walk) viewOnly(); else editView();
  }
  function onUp(e) {
    if (tlDrag && e.pointerId === tlDrag.id) { tlDrag = null; e.stopPropagation(); return; }
    if (drag && e.pointerId === drag.id) { drag = null; e.stopPropagation(); }
  }
  function onWheel(e) {
    if (!overView(e) && !(e.target && e.target.closest && e.target.closest("#fm-tl"))) return;
    e.preventDefault(); e.stopPropagation();
    if (busy || !SS || rendering) return;
    toFree();
    if (e.altKey) V.fov = Math.max(5, Math.min(120, V.fov * Math.pow(1.0008, e.deltaY)));     // Alt+wheel: the lens
    else if (walk) V.target.addScaledVector(dirOf(V.az, V.el), -e.deltaY * 0.01 * (e.shiftKey ? 4 : 1));   // a step along the view
    else V.dist = Math.max(0.5, Math.min(20000, V.dist * Math.pow(1.0015, e.deltaY)));
    if (walk) viewOnly(); else editView();
  }
  window.addEventListener("pointerdown", (e) => { if (active) onDown(e); }, true);
  window.addEventListener("pointermove", (e) => { if (active) onMove(e); }, true);
  window.addEventListener("pointerup", (e) => { if (active) onUp(e); }, true);
  window.addEventListener("contextmenu", (e) => { if (active && overView(e)) e.preventDefault(); }, true);
  window.addEventListener("wheel", (e) => { if (active) onWheel(e); }, { capture: true, passive: false });
  window.addEventListener("keyup", (e) => { held.delete(e.code); if (e.key === "Shift") shift = false; }, true);
  window.addEventListener("blur", () => { held.clear(); shift = false; });

  // ------------------------------------------------------------------------------------------------ the pick mode
  /** The view changed in the pick mode: a free view, no key touched. */
  function viewOnly() { free = true; syncView(true); }

  function walkStep(dt) {
    const v = (shift ? 16 : 4) * Math.min(dt, 0.1), fw = dirOf(V.az, 0), rt = dirOf(V.az + 90, 0), m = new THREE.Vector3();
    if (held.has("KeyW")) m.add(fw);
    if (held.has("KeyS")) m.sub(fw);
    if (held.has("KeyD")) m.add(rt);
    if (held.has("KeyA")) m.sub(rt);
    if (held.has("KeyE")) m.z += 0.6;
    if (held.has("KeyQ")) m.z -= 0.6;
    if (m.lengthSq() < 1e-9) return;
    V.target.addScaledVector(m, v);
    viewOnly();
  }

  /** Walk on / off: on, the view stands where its camera is (0.3 m to what it looks at), in the finished piece; far out, it
      starts in the middle of the piece at eye height. */
  function setWalk(on) {
    if (!SS) return;
    walk = !!on; held.clear();
    if (walk) {
      const fa = partStart(SS.parts.length);
      if (f < fa + 0.5) { f = Math.min(total(), fa + 1); }
      toFree();
      let C = posOf(V);
      const Wc = SS.geo.whole.c;
      if (C.distanceTo(Wc) > 1.5 * SS.geo.whole.R) { C = Wc.clone(); C.z = groundAt()(C.x, C.y) + 1.6; V.el = -10; V.fov = vfovOf(92); }
      V.dist = 0.3; V.target.copy(C).addScaledVector(dirOf(V.az, V.el), 0.3);
      viewOnly();
    }
    syncPicks();
  }

  /** A pick of the view now: the ending (its target on the view's line, level with the piece's middle) or an interior. */
  function pickNow(kind) {
    if (!SS) return;
    toFree();
    const v = viewNow(), C = posOf(v), d = dirOf(v.az, v.el), Wc = SS.geo.whole.c;
    F.picks = F.picks || { end: null, interiors: [] };
    if (kind === "end") {
      const D = Math.max(10, Wc.clone().sub(C).dot(d));
      F.picks.end = { target: C.clone().addScaledVector(d, D).toArray().map((x) => +x.toFixed(3)), az: +v.az.toFixed(3), el: +v.el.toFixed(3), dist: +D.toFixed(3), fov: +v.fov.toFixed(2), roll: +(v.roll || 0).toFixed(2) };
      say("The ending: this view. Use in the film to script it.");
    } else {
      F.picks.interiors.push({ target: C.clone().addScaledVector(d, 0.3).toArray().map((x) => +x.toFixed(3)), az: +v.az.toFixed(3), el: +v.el.toFixed(3), dist: 0.3, fov: +v.fov.toFixed(2), roll: 0,
        h: +(C.z - groundAt()(C.x, C.y)).toFixed(2) });
      say(`Interior ${F.picks.interiors.length}: this view. Use in the film to script it.`);
    }
    changed(false); syncPicks();
  }

  function goPick(kind, i) {
    const pk = kind === "end" ? F.picks && F.picks.end : F.picks && F.picks.interiors[i];
    if (!pk) return;
    const fa = partStart(SS.parts.length);
    if (f < fa + 0.5) f = Math.min(total(), fa + 1);
    V.target.fromArray(pk.target); Object.assign(V, { az: pk.az, el: pk.el, dist: pk.dist, fov: pk.fov, roll: pk.roll || 0 });
    walk = kind !== "end"; held.clear();
    viewOnly(); syncPicks();
  }

  function delPick(kind, i) {
    if (!F.picks) return;
    if (kind === "end") F.picks.end = null; else F.picks.interiors.splice(i, 1);
    changed(false); syncPicks();
  }

  function syncPicks() {
    const el = $("#fm-picks");
    if (!el || !F) return;
    const pk = F.picks || { end: null, interiors: [] }, row = (kind, i, p, name) =>
      `<div class="fm-krow"><span>${name}</span><span>${Math.round(p.az)}° · ${(-p.el).toFixed(0)}° up${p.h != null ? ` · ${p.h.toFixed(1)} m` : ""}</span>` +
      `<button class="btn sm" data-pick-go="${kind}" data-i="${i}" title="Back to this view">Go</button><button class="btn sm" data-pick-del="${kind}" data-i="${i}" title="Remove it">×</button></div>`;
    el.innerHTML = (pk.end ? row("end", 0, pk.end, "Ending") : "") + pk.interiors.map((p, i) => row("in", i, p, `Interior ${i + 1}`)).join("") ||
      `<p class="hint">None yet: the script chooses.</p>`;
    const w = $("#fm-walk");
    if (w) w.setAttribute("aria-pressed", walk ? "true" : "false");
  }

  /** Live's keys while the mode is on (live.js hands them here). */
  function key(e) {
    const t = e.target, typing = t && (/^(SELECT|TEXTAREA)$/.test(t.tagName) || (t.tagName === "INPUT" && !["range", "checkbox", "button"].includes(t.type)));
    if (e.key === "Escape") { if (typing) t.blur(); else if (rendering) rendering.cancel = true; else leave(); e.preventDefault(); return; }
    if (typing || e.ctrlKey || e.metaKey || e.altKey || busy || !SS || rendering) return;
    if (e.key === "Shift") shift = true;
    if (walk && /^Key[WASDQE]$/.test(e.code)) { held.add(e.code); e.preventDefault(); return; }
    const k = e.key, step = e.shiftKey ? 0.1 : 1;
    if (k === " ") play();
    else if (k === "k" || k === "K") setKey();
    else if (k === "Delete" || k === "Backspace") delKey();
    else if (k === "c" || k === "C") toggleCut();
    else if (k === "," || k === "[") jumpKey(-1);
    else if (k === "." || k === "]") jumpKey(1);
    else if (k === "ArrowLeft") { play(false); seek(f - step); }
    else if (k === "ArrowRight") { play(false); seek(f + step); }
    else if (k === "Home") seek(0);
    else if (k === "End") seek(total());
    else if (k === "f" || k === "F") fit();
    else return;
    e.preventDefault();
  }

  // ------------------------------------------------------------------------------------------------ the panel
  function build() {
    built = true;
    const sec = (title, body) => `<section><h3 class="label">${title}</h3>${body}</section>`;
    const opts = (g, list) => `<div class="opts" data-pg="${g}">${list.map(([v, t, tip]) => `<button data-v="${v}" title="${tip || t}">${t}</button>`).join("")}</div>`;
    const num = (id, label, min, max, step, tip) =>
      `<label class="pslider" title="${tip || label}"><span class="label">${label}</span><input type="range" data-k="${id}" min="${min}" max="${max}" step="${step}"><input type="number" class="pnum" data-k="${id}" step="${step}"></label>`;
    panel.innerHTML = [
      `<div class="ph-head"><h2 class="label">Film</h2><span class="ph-esc">Esc</span><div class="grow"></div><button class="btn sm" id="fm-leave" title="Back to the final piece in Live (Esc)">Leave</button></div>`,
      sec("Play", `<div class="row"><button class="btn sm" id="fm-play" title="Play / pause (Space)">Play</button><button class="btn sm" id="fm-start" title="To the start (Home)">|◀</button><button class="btn sm" id="fm-end" title="To the end (End)">▶|</button><div class="grow"></div><span class="hint">← → 1 s · Shift 0.1 s</span></div>`),
      sec("Keys <span class=\"key\">K</span>", `<div class="row"><button class="btn sm" id="fm-key" title="The view now, as a key at the playhead (K); on a key: that key">Key</button><button class="btn sm" id="fm-del" title="The key at the playhead away (Del)">Delete</button><button class="btn sm" id="fm-cut" title="The key at the playhead begins a new shot: a cut (C; a 1.4 s dissolve in the render)">Cut</button><div class="grow"></div><button class="btn sm" id="fm-prev" title="The key before (,)">◀</button><button class="btn sm" id="fm-next" title="The key after (.)">▶</button></div>` +
        `<div class="fm-keys" id="fm-keys"></div><p class="hint" id="fm-speed"></p>`),
      sec("Shot <span class=\"hint\">at the playhead</span>", opts("cams", [["active", "Cameras: drawing", "The cameras drawing now (white: as filmed, violet: the phone's)"], ["all", "All", "Every camera (the establishing shot)"], ["none", "None"]]) +
        `<label class="check" title="A path with no overshoot between its keys (film.py's opening)"><input type="checkbox" id="fm-mono"> Smooth, no overshoot</label>` +
        `<label class="check" title="This shot: the floor completely see-through (nothing of the ground hides or dims the drawing)"><input type="checkbox" id="fm-floor"> Floor see-through</label>`),
      sec("View", num("fov", "FOV", 5, 120, 0.1, "The field of view (top to bottom; Alt+wheel)") + num("az", "Turn", 0, 360, 0.1, "Which way the view looks: degrees from north") +
        num("el", "Down", -89, 89, 0.1, "How far the view looks down (below 0: up)") + num("dist", "Dist", 1, 3000, 0.1, "Metres from the camera to the point it looks at (wheel)") +
        num("roll", "Roll", -45, 45, 0.1, "The view's roll (the opening starts at the phone's own)") +
        `<div class="row"><button class="btn sm" id="fm-fit" title="Frame the whole piece from this direction (F)">Fit <span class="key">F</span></button><div class="grow"></div><span class="hint">drag turns · Shift / right drag pans</span></div>`),
      sec("Timing", `<p class="hint">Opening 0:24.2 (the principle, its rollback and removal: as the portfolio film)</p>` +
        `<label class="pslider" title="The camera whose clip shows the principle (its footage is made once, about a minute)"><span class="label">Opening</span><select id="fm-open"></select></label>` + num("finale", "Showcase", 0, 90, 0.1, "Seconds of the showcase: the finished piece after its making") +
        `<div class="fm-parts" id="fm-parts"></div><div class="row"><button class="btn sm" id="fm-fill" title="The parts' times again, by how much each draws, to fill 3:00">Fill 3:00</button><div class="grow"></div><span class="hint" id="fm-total"></span></div>`),
      sec("Look <span class=\"hint\">the portfolio film's</span>", num("kmul", "Lines", 0.25, 4, 0.05, "The lines' width, times the portfolio's (width / 1500)") + num("ctx", "Context", 0, 2, 0.01, "Trafalgar's context lines: their brightness (removed with the opening, back for the establishing shot)") +
        `<label class="check" title="The context lines flat, as the heightfield lines look (the whole film)"><input type="checkbox" id="fm-flat"> Context flat</label>`),
      sec("Pick <span class=\"hint\">your shots</span>", `<p class="hint">Fly to a view and pick it: the ending (the orbit flows into it, then the fade), interiors (each a straight walk through your spot, your view in its middle). Walk: W A S D, Q / E down / up, Shift faster, drag looks, wheel steps.</p>` +
        `<div class="row"><button class="btn sm" id="fm-walk" aria-pressed="false" title="The view first person, in the finished piece">Walk</button><button class="btn sm" id="fm-pick-end" title="This view: the film's last">Set ending</button><button class="btn sm" id="fm-pick-in" title="This view: an interior walk">Add interior</button></div>` +
        `<div class="fm-keys" id="fm-picks"></div><div class="row"><button class="btn sm" id="fm-pick-use" title="Script the film again with your picks (replaces the keys and labels)">Use in the film</button></div>`),
      sec("Script", `<p class="hint">A first pass of shots and labels: the opening as the portfolio film's, each part from its camera's side, the establishing shot in the middle, the finale.</p><div class="row"><button class="btn sm" id="fm-script" title="Replace the keys and labels with a first pass">First pass</button></div>`),
      sec("Render", `<p class="hint">Here, frame by frame: Draft 640 x 268 at 10 fps (a few minutes), Full 1920 x 804 at 30 fps with motion blur (long); both with the dissolves. Letterboxed into 16:9, in runs/_film/renders/.</p><div class="row"><button class="btn sm" id="fm-draft">Draft</button><button class="btn sm" id="fm-full">Full</button><div class="grow"></div><button class="btn sm" id="fm-cancel" hidden>Cancel</button></div>`),
      sec("Film", `<p class="hint">runs/_film/${DOC.name}.json, saved as you go.</p><p class="hint" id="fm-saved"></p><p class="hint ph-say" id="fm-say"></p>`),
    ].join("");
    tlEl.innerHTML = `<canvas id="fm-tl"></canvas><div class="fm-time" id="fm-time"></div>`;
    panel.addEventListener("click", (e) => {
      const b = e.target.closest("[data-pg] button");
      if (b) {
        const g = b.parentElement.dataset.pg, v = b.dataset.v;
        if (g === "cams") setShot({ cams: v });
        return;
      }
      const row = e.target.closest("[data-key-t]");
      if (row) { play(false); seek(+row.dataset.keyT); }
    });
    panel.addEventListener("input", (e) => {
      const el = e.target, k = el.dataset.k;
      if (el.id === "fm-mono") { setShot({ mono: el.checked }); return; }
      if (el.id === "fm-floor") { setShot({ floor: el.checked ? "clear" : null }); return; }
      if (el.id === "fm-flat") { F.look.flat = el.checked; api.setContextFlat(el.checked); changed(false); return; }
      if (!k && el.dataset.part) {                                    // a part's seconds
        const v = +el.value;
        if (Number.isFinite(v) && v > 0) { F.parts[el.dataset.part] = v; changed(false); syncTiming(el); }
        return;
      }
      if (!k) return;
      const v = +el.value;
      if (el.type === "number" && (el.value === "" || !Number.isFinite(v))) return;
      if (["fov", "az", "el", "dist", "roll"].includes(k)) { toFree(); V[k] = k === "dist" ? Math.max(0.5, v) : v; editView(); return; }
      if (k === "finale") { F.finale = Math.max(0, v); changed(false); syncTiming(el); return; }
      if (k === "kmul" || k === "ctx") { F.look[k] = v; lookK = -1; changed(false); syncLook(el); }
    });
    $("#fm-leave").onclick = () => leave();
    $("#fm-play").onclick = () => play();
    $("#fm-start").onclick = () => seek(0);
    $("#fm-end").onclick = () => seek(total());
    $("#fm-key").onclick = () => setKey();
    $("#fm-del").onclick = () => delKey();
    $("#fm-cut").onclick = () => toggleCut();
    $("#fm-prev").onclick = () => jumpKey(-1);
    $("#fm-next").onclick = () => jumpKey(1);
    $("#fm-fit").onclick = () => fit();
    $("#fm-fill").onclick = () => { defaultDurations(); changed(); };
    $("#fm-open").onchange = (e) => setOpenCam(e.target.value);
    $("#fm-script").onclick = () => { if (!F.keys.length || window.confirm("Replace the keys and labels with a first pass?")) script(); };
    $("#fm-walk").onclick = () => setWalk(!walk);
    $("#fm-pick-end").onclick = () => pickNow("end");
    $("#fm-pick-in").onclick = () => pickNow("in");
    $("#fm-pick-use").onclick = () => { walk = false; held.clear(); script(); syncPicks(); };
    $("#fm-picks").addEventListener("click", (e) => {
      const g = e.target.closest("[data-pick-go]"), d = e.target.closest("[data-pick-del]");
      if (g) goPick(g.dataset.pickGo, +g.dataset.i);
      if (d) delPick(d.dataset.pickDel, +d.dataset.i);
    });
    $("#fm-draft").onclick = () => renderFilm(true);
    $("#fm-full").onclick = () => { if (window.confirm("Render the full film (1920 x 804, 30 fps)? It takes a long time; the draft first is quicker.")) renderFilm(false); };
    $("#fm-cancel").onclick = () => { if (rendering) rendering.cancel = true; };
  }

  function setVal(el, v) {
    if (el.type === "checkbox") el.checked = !!v;
    else if (v != null) el.value = el.type === "number" ? String(+(+v).toFixed(+el.step >= 1 ? 0 : 2)) : v;
  }

  function syncView(cheap = false) {
    if (!built) return;
    const v = viewNow();
    for (const k of ["fov", "az", "el", "dist", "roll"]) for (const el of panel.querySelectorAll(`[data-k="${k}"]`)) if (document.activeElement !== el) setVal(el, v[k] || 0);
    if (cheap) return;
    syncKeys();
  }

  function syncKeys() {
    if (!F) return;
    const sp = speeds(), fast = (k) => sp.find((s) => k.t >= s.t0 && k.t <= s.t1 && (s.turn > LIMIT.turn || s.travel > LIMIT.travel));
    $("#fm-keys").innerHTML = F.keys.length ? F.keys.map((k) => `<button class="fm-krow${Math.abs(k.t - f) < 1 / 60 ? " on" : ""}" data-key-t="${k.t}" title="Go to this key">` +
      `<span>${k.cut ? "✂ " : ""}${fmt(k.t)}</span><span>${Math.round(k.az)}° · ${k.el.toFixed(0)}° · ${Math.round(k.dist)} m · ${k.fov.toFixed(0)}°</span>${fast(k) ? "<b>fast</b>" : ""}</button>`).join("")
      : `<p class="hint">No keys yet: frame the view, K (or Script › First pass).</p>`;
    const worst = sp.filter((s) => s.turn > LIMIT.turn || s.travel > LIMIT.travel);
    $("#fm-speed").textContent = worst.length ? `Fast in ${worst.length} shot(s): over ${LIMIT.turn}°/s turning or ${LIMIT.travel} m/s travel (fastest ${Math.max(...worst.map((s) => s.turn)).toFixed(0)}°/s, ${Math.max(...worst.map((s) => s.travel)).toFixed(0)} m/s)` : "";
    const sh = shotAt(f);
    panel.querySelectorAll(`[data-pg="cams"] button`).forEach((b) => b.setAttribute("aria-pressed", String(!!sh && b.dataset.v === (sh.cams || "active"))));
    const mono = $("#fm-mono");
    if (mono) { mono.checked = !!(sh && sh.mono); mono.disabled = !sh; }
    const fl = $("#fm-floor");
    if (fl) { fl.checked = !!(sh && sh.floor === "clear"); fl.disabled = !sh; }
  }

  function syncTiming(from) {
    if (!F || !SS) return;
    for (const el of panel.querySelectorAll(`[data-k="finale"]`)) if (el !== from) setVal(el, F.finale);
    const os = $("#fm-open");
    if (os && document.activeElement !== os) {
      const names = [...new Set(SS.layers.map((l) => l.cam))].sort((a, b) => shortName(a).localeCompare(shortName(b)));
      if (os.options.length !== names.length) os.innerHTML = names.map((n) => `<option value="${n}">${shortName(n)}</option>`).join("");
      if (OP) os.value = OP.sp.name;
      os.disabled = busy || !!rendering;
    }
    const box = $("#fm-parts");
    if (!box.querySelector("input") || box.children.length !== SS.parts.length) {
      box.innerHTML = SS.parts.map((p) => `<label class="pslider fm-part" title="${p.layers.map((l) => `${l.cam}: ${clock(l.w0)}–${clock(l.w1)}, ${l.pts} points`).join("\n")}">` +
        `<span class="label">${p.label}</span><span class="hint">${clock(p.started + 1000 * p.t0)} · ${Math.round(p.t1 - p.t0)} s</span><input type="number" class="pnum" data-part="${p.key}" step="0.1" min="0.5"></label>`).join("");
    }
    for (const el of box.querySelectorAll("input")) if (el !== from) setVal(el, dur(SS.parts.find((p) => p.key === el.dataset.part)));
    $("#fm-total").textContent = `${fmt(total())}${total() > MAX_LEN + 1e-6 ? " · over 3:00" : ""}`;
    $("#fm-total").classList.toggle("bad", total() > MAX_LEN + 1e-6);
  }

  function syncLook(from) {
    if (!F) return;
    for (const k of ["kmul", "ctx"]) for (const el of panel.querySelectorAll(`[data-k="${k}"]`)) if (el !== from) setVal(el, F.look[k] ?? 1);
    const fl = $("#fm-flat");
    if (fl) fl.checked = F.look.flat !== false;
  }

  function syncRender(out) {
    if (!built) return;
    const on = !!rendering;
    $("#fm-draft").disabled = on; $("#fm-full").disabled = on; $("#fm-script").disabled = on;
    $("#fm-cancel").hidden = !on;
    document.body.classList.toggle("film-rendering", on);
    if (out) $("#fm-saved").textContent = `Rendered · ${out.split(/[\\/]/).slice(-3).join("/")}`;
  }

  function syncAll() {
    if (!built) return;
    syncLook(); syncView(); syncTiming(); syncRender(); syncPicks();
  }

  function say(msg, bad = false) {
    lastSay = msg;
    const el = $("#fm-say");
    if (!el) return;
    el.textContent = msg;
    el.classList.toggle("bad", !!bad);
  }

  return {
    get active() { return active; },
    get busy() { return false; },
    enter, leave, key, tick, render, shot, seek, play, setKey, fit, script, renderFilm, setOpenCam, setWalk, pickNow,
    get time() { return f; },
    get _dbg() { return { OP, SS, F, cur, samplePoints, groundAt, phonePath, camOf: api.camOf, world }; },
    /** How fast the drawing moves on screen in each shot: the median (over 4000 of its points in frame) of their speed in frame
        widths per second, sampled every dt s; per shot its median and its fastest. */
    _motion(dt = 0.2, prof = false) {
      const P = samplePoints(4000).map((q) => new THREE.Vector3(q[0], q[1], q[2])), out = [];
      const proj = (t) => { const c = camFor(pathAt(t), ASPECT); return P.map((q) => { const v = q.clone().applyMatrix4(c.matrixWorldInverse); if (v.z > -0.3) return null; v.applyMatrix4(c.projectionMatrix); return Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 ? [v.x, v.y] : null; }); };
      for (const s of paths().shots) {
        const sp = [];
        for (let t = s.t0; t + dt <= Math.min(s.end, s.t1 + 3) - 1e-6 || (t <= s.t0 + 1e-9 && sp.length === 0); t += dt) {
          const A = proj(t), B = proj(t + dt * 0.5), d = [];
          A.forEach((p, i) => { const q = B[i]; if (p && q) d.push(Math.hypot((q[0] - p[0]) / 2, (q[1] - p[1]) / 2 / ASPECT) / (dt * 0.5)); });
          d.sort((x, y) => x - y);
          if (d.length > 30) sp.push(d[d.length >> 1]);
        }
        const v = [...sp].sort((x, y) => x - y);
        out.push({ t0: +s.t0.toFixed(1), t1: +Math.min(s.end, s.t1).toFixed(1), med: v.length ? +v[v.length >> 1].toFixed(3) : null, max: v.length ? +v[v.length - 1].toFixed(3) : null, min: v.length ? +v[0].toFixed(3) : null,
                   ...(prof ? { prof: sp.map((x) => +x.toFixed(3)) } : {}) });
      }
      return JSON.stringify(out);
    },
    /** A check: part i's drawing at its end, replayed with the attempts edited out and in full: the largest difference. */
    _verify(i) {
      const p = SS.parts[i], res = [];
      for (const useF of [true, false]) {
        if (cur) endPart();
        const sps = p.cams.map((n) => api.camOf(n));
        for (const sp of sps) { sp.tracks.setMode("performed"); sp.tracks.resetPerformed(); }
        const play = new Replay(useF ? p.recF : p.rec, new Map(p.cams.map((n, j) => [n, sps[j].tracks]))), c = p.rec.clock;
        while (play.k < c.n && c.t[play.k] <= p.t1 + 1e-9) play.step();
        res.push(sps.map((sp) => Float32Array.from(sp.tracks.perf.X)));
        for (const sp of sps) { sp.tracks.resetPerformed(); sp.tracks.build(0); }
      }
      let diff = 0, nanMis = 0, n = 0;
      res[0].forEach((A, j) => { const B = res[1][j]; for (let k = 0; k < A.length; k++) { const x = A[k], y = B[k]; if (Number.isNaN(x) !== Number.isNaN(y)) nanMis++; else if (!Number.isNaN(x)) { n++; diff = Math.max(diff, Math.abs(x - y)); } } });
      return JSON.stringify({ part: p.label, cutS: p.cutS, window: +(p.t1 - p.t0).toFixed(1), compared: n, maxDiff: diff, nanMismatch: nanMis });
    },
    toggle() { if (active) leave(); else enter(); },
    /** The film tool / tests: whether the session is loaded, the film's length, its parts. */
    state() { return JSON.stringify({ ready: !!SS && !busy && !!OP, total: SS ? total() : 0, name: F && F.name, open: OP && OP.sp.name, keys: F ? F.keys.length : 0, labels: F ? F.labels.length : 0,
                                      say: lastSay, prof, rendering: !!rendering,
                                      parts: SS ? SS.parts.map((p) => ({ label: p.label, cams: p.cams, pass: p.pass, t0: p.t0, t1: p.t1, film: dur(p), cut: p.cutS })) : [] }); },
  };
}
