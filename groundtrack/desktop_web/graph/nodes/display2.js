/* motus · Nodes: the rest of the Display tab and the Params nodes that are the page's own (job p10).
   - Graphs: Bar Graph, Quick Graph, Pie Chart, Value Tracker let through what comes in; the page draws it on the
     node (ui/canvas.js). Legend gives nothing out: the page draws it on the node and in the view (LEGEND below).
   - Dimensions: Aligned, Line, Linear, Marker, Serial, Angular, Angular (Mesh), Arc and Circular Dimension,
     Gradient Hatch and Pattern Hatch give nothing out either. MARKS2 makes what the view draws of what came in,
     as display.js MARKS does: { labels, arrows (head: metres), lines: [{ a, b, colour }], fills: [{ P, tri, C (r g b a
     vertex) | colour, alpha }], symbols, legend }. A dimension's text lies in its plane, S metres high; "<>" in a
     text is the measure. Make2D and its two views compute: a hidden-line drawing of curves and meshes (make2d).
   - Preview: Create and Deconstruct Material (a material: { kind: "material", diffuse, specular, emission: r g b a
     0-255, transparency 0 to 1, shine }; Custom Preview takes its diffuse and transparency: ui/graph.js), Symbol
     (Simple), Symbol (Advanced) (a symbol: { kind: "symbol", style, size, size2: px, rotation: radians, fill, edge,
     width, adjust }), Symbol Display.
   - Params: Calendar, Clock, Colour Wheel, Cherry Picker, Data Recorder, Trigger, Jump, Scribble (what the page's
     widget holds comes as node.params), Suirify, Read File and Import Image (the page reads the file through the
     app and hands its text, or its pixels, in node.params), and the geometry containers that let through what
     comes in (Brep, Extrusion, Mesh Face, Field, Group, Point Cloud, Geometry Cache).
   None of these was asked of Grasshopper (nothing comes out, or it is a picture): the numbering of the symbol styles
   and of the hatch patterns, the side of a clipping plane Make2D keeps (the side its normal points to), the words
   for the edge types, Suirify's rule (a place of a path that is the same in every branch is left out). */
import { define, get } from "../core/registry.js";
import { Tree, Shape } from "../core/tree.js";
import { Paths, gather, concat } from "../core/paths.js";
import { faces, places, fill } from "../core/mesh.js";
import { settle, hsv } from "./params.js";
import { add, sub, mul, dot, cross, len, unit } from "./vector.js";

const TAU = 2 * Math.PI, Z = [0, 0, 1], XY = [0, 0, 0, 1, 0, 0, 0, 1, 0];
/** A node of Grasshopper's that ports.js has not: its ports written here, in the catalogue's order. */
function node(key, id, spec) {
  const [tab, panel, ...rest] = key.split("/");
  if (get(id)) return;
  define({ id, name: rest.join("/"), tab, panel, form: "tree", run: () => [], inputs: [], outputs: [], ...spec });
}
/** A port: (nick, name, type, { access, value, ... }); optional unless said. */
const io = (nick, name, type, o) => ({ nick, name, ...(type ? { type } : {}), optional: true, ...o });
const one = (type, v) => new Tree(type === "text" ? [v] : type === "integer" ? Int32Array.of(v) : Float64Array.of(v), Shape.list(1));

/* ---------- reading what came in ---------- */
const ptsOf = (b, i) => { const o = []; for (let k = b.start[i]; k < b.start[i + 1]; k++) o.push([b.P[3 * k], b.P[3 * k + 1], b.P[3 * k + 2]]); return o; };
/** A tree's branches as lists of items: a curve as its points, an item of several numbers as a plain array. */
export function rows(t) {
  const out = [];
  if (!t || !t.count) return out;
  const v = t.values, s = t.stride, P = v instanceof Paths;
  for (let b = 0; b < t.branches; b++) {
    const row = [];
    for (let i = t.shape.offsets[b]; i < t.shape.offsets[b + 1]; i++) {
      const x = P ? ptsOf(v, i) : s === 1 ? v[i] : Array.from(v.subarray ? v.subarray(i * s, i * s + s) : v.slice(i * s, i * s + s));
      row.push(x instanceof Paths ? (x.count ? ptsOf(x, 0) : []) : x);
    }
    out.push(row);
  }
  return out;
}
/** f(items, index) for every item of the longest list, branch by branch, as Grasshopper matches; list: the inputs
    whose whole branch is one argument. An input without data: undefined. */
function each(trees, f, list = []) {
  const R = trees.map(rows), nb = Math.max(0, ...R.map((r) => r.length));
  for (let b = 0; b < nb; b++) {
    const row = R.map((r) => (r.length ? r[Math.min(b, r.length - 1)] : [])), n = Math.max(1, ...row.map((r, k) => (list.includes(k) ? 1 : r.length)));
    if (row.every((r) => !r.length)) continue;
    for (let i = 0; i < n; i++) f(row.map((r, k) => (list.includes(k) ? r : r.length ? r[Math.min(i, r.length - 1)] : undefined)), i, b);
  }
}
const as = (t, type) => { try { return settle(t, type); } catch (e) { return null; } };
const ok = (p) => Array.isArray(p) && p.length >= 3 && p[0] === p[0] && p[1] === p[1] && p[2] === p[2];
const P3 = (p) => [p[0], p[1], p[2]];
const rgb = (c) => (Array.isArray(c) && c.length >= 3 && (c[0] || c[1] || c[2]) ? [c[0], c[1], c[2]] : null);      // none, or Grasshopper's black: the view's white
const num = (x) => (Math.abs(x) >= 1000 ? x.toFixed(0) : Math.abs(x) >= 100 ? x.toFixed(1) : x.toFixed(2));
const deg = (a) => (a * 180 / Math.PI).toFixed(1) + "°";
/** The text of an annotation: the measure, or the text given ("<>" in it is the measure). */
const say = (t, m) => (t === undefined || t === null || t === "" ? m : String(t).includes("<>") ? String(t).split("<>").join(m) : String(t));
const size = (s, d = 1) => (s > 0 ? +s : d);

/* ---------- planes and curves ---------- */
function newell(pts) {                                                  // a polygon's normal (its area's direction)
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; x += (a[1] - b[1]) * (a[2] + b[2]); y += (a[2] - b[2]) * (a[0] + b[0]); z += (a[0] - b[0]) * (a[1] + b[1]); }
  return [x, y, z];
}
const ring = (pts) => (pts.length > 2 && len(sub(pts[0], pts[pts.length - 1])) < 1e-9 ? pts.slice(0, -1) : pts.slice());
/** A plane for a text along x, in a plane of normal n: it reads from left to right seen from above, upright seen from the side. */
function textPlane(o, x, n) {
  x = unit(x); n = unit(n && len(n) > 1e-12 ? n : Z);
  if (len(cross(n, x)) < 1e-9) n = Math.abs(x[2]) < 0.9 ? Z : [0, 1, 0];
  const flat = Math.abs(n[2]) > 0.7;
  if (flat) { if (n[2] < 0) n = mul(n, -1); if (x[0] < -1e-9 || (Math.abs(x[0]) <= 1e-9 && x[1] < 0)) x = mul(x, -1); }
  let y = unit(cross(n, x));
  if (!flat && y[2] < 0) y = mul(y, -1);
  return [...P3(o), ...x, ...y];
}
/** The circle through three points: centre, radius and normal; null on a line. */
function circle3(a, b, c) {
  const u = sub(b, a), v = sub(c, a), n = cross(u, v), n2 = dot(n, n);
  if (n2 < 1e-18 * Math.max(1, dot(u, u) * dot(v, v))) return null;
  const o = add(a, mul(add(mul(cross(n, u), dot(v, v)), mul(cross(v, n), dot(u, u))), 1 / (2 * n2)));
  return { o, r: len(sub(a, o)), n: unit(n) };
}
/** A rectangle (or any flat closed curve) as its corner, its two sides (unit), width and height in its own plane. */
export function rectOf(pts) {
  pts = ring(pts || []);
  if (pts.length < 3) return null;
  const n = unit(newell(pts)), o0 = pts[0];
  if (!len(n)) return null;
  const x = unit(sub(sub(pts[1], o0), mul(n, dot(sub(pts[1], o0), n)))), y = cross(n, x);
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const p of pts) { const d = sub(p, o0), u = dot(d, x), v = dot(d, y); u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  return { o: add(o0, add(mul(x, u0), mul(y, v0))), x, y, w: u1 - u0, h: v1 - v0 };
}
const arcPoints = (c, x, y, r, a0, sweep) => { const k = Math.max(6, Math.ceil(Math.abs(sweep) / (Math.PI / 36))), o = []; for (let i = 0; i <= k; i++) { const a = a0 + sweep * i / k; o.push(add(c, add(mul(x, r * Math.cos(a)), mul(y, r * Math.sin(a))))); } return o; };

/* ---------- what the view draws: marks ---------- */
/** No more than this many labels, arrows or symbols a node (lines: forty times as many): the view makes a small picture a label. */
export const MOST = 400;
const marks = () => ({ labels: [], arrows: [], lines: [], fills: [], symbols: [], legend: null, cut: false });
function done(m) {
  for (const k of ["labels", "arrows", "symbols", "lines"]) { const most = k === "lines" ? 40 * MOST : MOST; if (m[k].length > most) { m[k] = m[k].slice(0, most); m.cut = true; } }
  return m;
}
const polyline = (m, pts, colour) => { for (let i = 1; i < pts.length; i++) m.lines.push({ a: pts[i - 1], b: pts[i], colour }); };
const label = (m, at, plane, text, s, just = 7) => m.labels.push({ at: P3(at), plane, text, size: s, colour: null, just });
/** A distance: from a to b, drawn off by `off` along n (in its plane), extension lines from the points to it, arrows from its middle, its text over it. */
function measure(m, a, b, n, off, text, s) {
  const d = sub(b, a), L = len(d);
  if (!(L > 1e-9)) return;
  const a2 = add(a, mul(n, off)), b2 = add(b, mul(n, off)), mid = mul(add(a2, b2), 0.5), out = off < 0 ? -1 : 1;
  if (Math.abs(off) > 1e-9) { m.lines.push({ a, b: add(a2, mul(n, 0.25 * s * out)), colour: null }); m.lines.push({ a: b, b: add(b2, mul(n, 0.25 * s * out)), colour: null }); }
  const h = Math.min(0.35 * s, 0.45 * L);
  m.arrows.push({ a: mid, b: a2, colour: null, head: h }, { a: mid, b: b2, colour: null, head: h });
  const pl = textPlane(mid, d, cross(d, n)), up = pl.slice(6, 9);
  const at = add(mid, mul(up, 0.15 * s));
  label(m, at, [...at, ...pl.slice(3)], say(text, num(L)), s);
}
/** An angle: an arc about c from x round by sweep (radius r, in the plane of x and y), arrows at its ends, its text outside it. */
function angle(m, c, x, y, r, a0, sweep, text, s, legs) {
  if (!(r > 1e-9) || !(Math.abs(sweep) > 1e-9)) return;
  const arc = arcPoints(c, x, y, r, a0, sweep), h = Math.min(0.35 * s, 0.4 * r * Math.abs(sweep)), sg = Math.sign(sweep);
  polyline(m, arc, null);
  const tan = (a) => add(mul(x, -Math.sin(a) * sg), mul(y, Math.cos(a) * sg));
  m.arrows.push({ a: add(arc[0], mul(tan(a0), h)), b: arc[0], colour: null, head: h }, { a: add(arc[arc.length - 1], mul(tan(a0 + sweep), -h)), b: arc[arc.length - 1], colour: null, head: h });
  if (legs) for (const p of legs) m.lines.push({ a: c, b: p, colour: null });
  const am = a0 + sweep / 2, at = add(c, add(mul(x, (r + 0.3 * s) * Math.cos(am)), mul(y, (r + 0.3 * s) * Math.sin(am)))), pl = textPlane(at, tan(am), cross(x, y));
  label(m, at, pl, say(text, deg(Math.abs(sweep))), s, 4);
}
/* flat regions from closed curves: an outline and the holes in it, each in the outline's own plane */
const inside = (p, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
function regions(curves) {
  const rs = curves.map(ring).filter((r) => r.length >= 3), out = [];
  if (!rs.length) return out;
  const n0 = unit(newell(rs[0])), n = len(n0) ? (n0[2] < 0 ? mul(n0, -1) : n0) : Z, o = rs[0][0];
  const x = unit(len(cross(n, [1, 0, 0])) > 0.1 ? sub([1, 0, 0], mul(n, n[0])) : sub([0, 1, 0], mul(n, n[1]))), y = cross(n, x);
  const flat = rs.map((r) => r.map((p) => { const d = sub(p, o); return [dot(d, x), dot(d, y)]; }));
  const depth = flat.map((r, i) => flat.reduce((k, q, j) => k + (j !== i && inside(r[0], q) ? 1 : 0), 0));
  flat.forEach((r, i) => {
    if (depth[i] % 2) return;
    const holes = flat.map((q, j) => j).filter((j) => depth[j] === depth[i] + 1 && inside(flat[j][0], r));
    out.push({ o, x, y, n, rings: [r, ...holes.map((j) => flat[j])] });
  });
  return out;
}
/** A region filled: its triangles in 3D, and each vertex's place in it (u, v). */
function filled(g) {
  const xy = [], idx = [];
  for (const r of g.rings) { const ix = []; for (const p of r) { ix.push(xy.length / 2); xy.push(p[0], p[1]); } idx.push(ix); }
  const tri = fill(xy, idx), n = xy.length / 2, P = new Float32Array(3 * n);
  for (let k = 0; k < n; k++) { const q = add(g.o, add(mul(g.x, xy[2 * k]), mul(g.y, xy[2 * k + 1]))); P.set(q, 3 * k); }
  return { P, tri: Uint32Array.from(tri), xy };
}
/* hatch patterns (Rhino's names, not its exact drawings): families of parallel lines at angles, a spacing, dashes */
export const PATTERNS = ["Solid", "Hatch1", "Hatch2", "Hatch3", "HatchDash", "Grid", "Grid60", "Plus", "Squares"];
const FAMILIES = [null, { a: [45], k: 1 }, { a: [45, 135], k: 1 }, { a: [45], k: 0.5 }, { a: [45], k: 1, dash: [0.5, 0.25] }, { a: [0, 90], k: 1 },
  { a: [0, 60, 120], k: 1 }, { a: [0, 90], k: 1, dash: [0.15, 0.85] }, { a: [0, 90], k: 2 }];
/** The lines of a pattern inside a region (even-odd against its rings), in the region's own (u, v). */
function hatchLines(g, fam, sp, turn) {
  const out = [];
  for (const deg0 of fam.a) {
    const a = deg0 * Math.PI / 180 + turn, d = [Math.cos(a), Math.sin(a)], q = [-d[1], d[0]];
    let lo = Infinity, hi = -Infinity;
    for (const r of g.rings) for (const p of r) { const c = p[0] * q[0] + p[1] * q[1]; lo = Math.min(lo, c); hi = Math.max(hi, c); }
    let step = sp * fam.k;
    if ((hi - lo) / step > 4000) step = (hi - lo) / 4000;
    for (let c = Math.ceil(lo / step) * step; c <= hi; c += step) {
      const ts = [];
      for (const r of g.rings) for (let i = 0; i < r.length; i++) {
        const p0 = r[i], p1 = r[(i + 1) % r.length], s0 = p0[0] * q[0] + p0[1] * q[1] - c, s1 = p1[0] * q[0] + p1[1] * q[1] - c;
        if ((s0 > 0) === (s1 > 0)) continue;
        const t = s0 / (s0 - s1);
        ts.push((p0[0] + (p1[0] - p0[0]) * t) * d[0] + (p0[1] + (p1[1] - p0[1]) * t) * d[1]);
      }
      ts.sort((u, v) => u - v);
      for (let k = 0; k + 1 < ts.length; k += 2) {
        const at = (t) => [c * q[0] + t * d[0], c * q[1] + t * d[1]];
        if (!fam.dash) { out.push([at(ts[k]), at(ts[k + 1])]); continue; }
        const on = fam.dash[0] * step, period = (fam.dash[0] + fam.dash[1]) * step;
        for (let t = Math.floor(ts[k] / period) * period; t < ts[k + 1]; t += period) { const a0 = Math.max(t, ts[k]), a1 = Math.min(t + on, ts[k + 1]); if (a1 > a0) out.push([at(a0), at(a1)]); }
      }
    }
  }
  return out;
}
const to3 = (g, p) => add(g.o, add(mul(g.x, p[0]), mul(g.y, p[1])));

/* ---------- Display > Dimensions ---------- */
const POINT = "point", NUMBER = "number", TEXT = "text", CURVE = "curve";
const S1 = { type: NUMBER, value: 1 };
node("Display/Dimensions/Aligned Dimension", "display.aligned_dimension", { inputs: [io("P", "Plane", "plane"), io("A", "Point A", POINT, { optional: false }), io("B", "Point B", POINT, { optional: false }),
  io("O", "Offset", NUMBER, { value: 1 }), io("T", "Text", TEXT), io("S", "Size", NUMBER, { value: 1 })] });
node("Display/Dimensions/Line Dimension", "display.line_dimension", { inputs: [io("L", "Line", CURVE, { optional: false }), io("T", "Text", TEXT), io("S", "Size", NUMBER, { value: 1 })] });
node("Display/Dimensions/Linear Dimension", "display.linear_dimension", { inputs: [io("L", "Line", CURVE, { optional: false }), io("A", "Point A", POINT, { optional: false }), io("B", "Point B", POINT, { optional: false }),
  io("T", "Text", TEXT), io("S", "Size", NUMBER, { value: 1 })] });
node("Display/Dimensions/Marker Dimension", "display.marker_dimension", { inputs: [io("L", "Line", CURVE, { optional: false }), io("T", "Text", TEXT), io("S", "Size", NUMBER, { value: 1 })] });
node("Display/Dimensions/Serial Dimension", "display.serial_dimension", { inputs: [io("L", "Line", CURVE, { optional: false }), io("P", "Points", POINT, { optional: false }), io("T", "Text", TEXT), io("S", "Size", NUMBER, { value: 1 })] });
node("Display/Dimensions/Angular Dimension", "display.angular_dimension", { inputs: [io("C", "Center", POINT, { optional: false }), io("A", "Point A", POINT, { optional: false }), io("B", "Point B", POINT, { optional: false }),
  io("R", "Reflex", "boolean", { value: false }), io("T", "Text", TEXT), io("S", "Size", NUMBER, { value: 1 })] });
node("Display/Dimensions/Angular Dimensions (Mesh)", "display.angular_dimensions_mesh", { inputs: [io("M", "Mesh", "mesh", { optional: false }), io("T", "Text", TEXT), io("S", "Size", NUMBER, { value: 0.25 }),
  io("F", "Length Factor", NUMBER, { value: 0.25 }), io("A0", "Minimum Angle", NUMBER, { value: 0 }), io("A1", "Maximum Angle", NUMBER, { value: Math.PI })] });
node("Display/Dimensions/Arc Dimension", "display.arc_dimension", { inputs: [io("A", "Arc", CURVE, { optional: false }), io("O", "Offset", NUMBER, { value: 1 }), io("T", "Text", TEXT), io("S", "Size", NUMBER, { value: 1 })] });
node("Display/Dimensions/Circular Dimension", "display.circular_dimension", { inputs: [io("C", "Circle", CURVE, { optional: false }), io("A", "Point A", POINT, { optional: false }), io("B", "Point B", POINT, { optional: false }),
  io("T", "Text", TEXT), io("S", "Size", NUMBER, { value: 1 })] });
node("Display/Dimensions/Gradient Hatch", "display.gradient_hatch", { inputs: [io("B", "Boundaries", CURVE, { optional: false }), io("A", "Axis", CURVE), io("C1", "Colour 1", "colour", { value: [44, 96, 160, 255] }),
  io("C2", "Colour 2", "colour", { value: [236, 240, 244, 255] })] });
node("Display/Dimensions/Pattern Hatch", "display.pattern_hatch", { inputs: [io("B", "Boundaries", CURVE, { optional: false }), io("P", "Pattern", "integer", { value: 1 }), io("S", "Scale", NUMBER, { value: 1 }),
  io("A", "Angle", NUMBER, { value: 0 })] });

const ends = (c) => (c && c.length >= 2 ? [c[0], c[c.length - 1]] : null);
const sideOf = (d) => { const n = len(cross(Z, d)) > 1e-9 * len(d) ? cross(Z, d) : cross([1, 0, 0], d); return unit(n); };
function circleOf(pts) {                                                // a sampled circle or arc: its centre, radius and normal
  const r = ring(pts);
  if (r.length < 3) return null;
  return circle3(r[0], r[Math.floor(r.length / 3)], r[Math.floor(2 * r.length / 3)]);
}
export const MARKS2 = {
  "display.aligned_dimension": ([P, A, B, O, T, S]) => {
    const m = marks();
    each([P, as(A, POINT), as(B, POINT), O, T, S], ([p, a, b, o, t, s]) => {
      if (!ok(a) || !ok(b)) return;
      const pl = Array.isArray(p) && p.length === 9 ? p : XY, po = pl.slice(0, 3), nz = unit(cross(pl.slice(3, 6), pl.slice(6, 9)));
      const flat = (q) => sub(q, mul(nz, dot(sub(q, po), nz))), a1 = flat(a), b1 = flat(b);
      measure(m, a1, b1, unit(cross(nz, sub(b1, a1))), o === undefined ? 1 : +o, t, size(s));
    });
    return done(m);
  },
  "display.line_dimension": ([L, T, S]) => {
    const m = marks();
    each([L, T, S], ([l, t, s]) => { const e = ends(l); if (e) measure(m, e[0], e[1], sideOf(sub(e[1], e[0])), 0, t, size(s)); });
    return done(m);
  },
  "display.linear_dimension": ([L, A, B, T, S]) => {
    const m = marks();
    each([L, as(A, POINT), as(B, POINT), T, S], ([l, a, b, t, s]) => {
      const e = ends(l);
      if (!e || !ok(a) || !ok(b)) return;
      const d = unit(sub(e[1], e[0])), on = (q) => add(e[0], mul(d, dot(sub(q, e[0]), d))), a2 = on(a), b2 = on(b), sz = size(s);
      if (!len(d)) return;
      for (const [q, q2] of [[a, a2], [b, b2]]) { const k = sub(q2, q); if (len(k) > 1e-9) m.lines.push({ a: q, b: add(q2, mul(unit(k), 0.25 * sz)), colour: null }); }
      const off = sub(a2, a), n = len(off) > 1e-9 ? unit(off) : sideOf(d);
      measure(m, a2, b2, n, 0, t, sz);
    });
    return done(m);
  },
  "display.marker_dimension": ([L, T, S]) => {
    const m = marks();
    each([L, T, S], ([l, t, s]) => {
      const e = ends(l), sz = size(s);
      if (!e || !(len(sub(e[1], e[0])) > 1e-9)) return;
      m.arrows.push({ a: e[1], b: e[0], colour: null, head: Math.min(0.35 * sz, 0.4 * len(sub(e[1], e[0]))) });
      const at = add(e[1], [0.15 * sz, 0, 0]);
      label(m, at, textPlane(at, [1, 0, 0], Z), say(t, e[0].map(num).join(", ")), sz, 3);
    });
    return done(m);
  },
  "display.serial_dimension": ([L, P, T, S]) => {
    const m = marks();
    each([L, as(P, POINT), T, S], ([l, ps, t, s]) => {
      const e = ends(l), sz = size(s);
      if (!e || !ps) return;
      const d = unit(sub(e[1], e[0])), n = sideOf(d);
      if (!len(d)) return;
      const at = ps.filter(ok).map((p) => ({ p, t: dot(sub(p, e[0]), d) })).sort((u, v) => u.t - v.t), q = at.map((o) => add(e[0], mul(d, o.t)));
      at.forEach((o, k) => { const k2 = sub(q[k], o.p); if (len(k2) > 1e-9) m.lines.push({ a: o.p, b: add(q[k], mul(unit(k2), 0.25 * sz)), colour: null }); });
      for (let k = 1; k < q.length; k++) measure(m, q[k - 1], q[k], n, 0, t, sz);
    }, [1]);
    return done(m);
  },
  "display.angular_dimension": ([C, A, B, R, T, S]) => {
    const m = marks();
    each([as(C, POINT), as(A, POINT), as(B, POINT), R, T, S], ([c, a, b, rf, t, s]) => {
      if (!ok(c) || !ok(a) || !ok(b)) return;
      const u = sub(a, c), v = sub(b, c), nz = len(cross(u, v)) > 1e-12 ? unit(cross(u, v)) : Z, x = unit(u), y = cross(nz, x);
      const th = Math.atan2(dot(v, y), dot(v, x)), sweep = rf ? th - TAU : th;
      angle(m, c, x, y, Math.min(len(u), len(v)), 0, sweep, t, size(s), [a, b]);
    });
    return done(m);
  },
  "display.angular_dimensions_mesh": ([M, T, S, F, A0, A1]) => {
    const m = marks();
    each([M, T, S, F, A0, A1], ([mesh, t, s, f, lo, hi]) => {
      if (!mesh || mesh.kind !== "mesh") return;
      const P = mesh.P, at = (i) => [P[3 * i], P[3 * i + 1], P[3 * i + 2]], k = f > 0 ? +f : 0.25, a0 = lo === undefined ? 0 : +lo, a1 = hi === undefined ? Math.PI : +hi;
      for (const fc of faces(mesh)) for (let j = 0; j < fc.length && m.labels.length < MOST; j++) {
        const p = at(fc[j]), u = sub(at(fc[(j + fc.length - 1) % fc.length]), p), v = sub(at(fc[(j + 1) % fc.length]), p);
        const nz = cross(u, v), th = Math.atan2(len(nz), dot(u, v));
        if (!(len(nz) > 1e-12) || th < a0 - 1e-9 || th > a1 + 1e-9) continue;
        const x = unit(u), y = cross(unit(nz), x);
        angle(m, p, x, y, k * Math.min(len(u), len(v)), 0, th, t, size(s, 0.25), null);
      }
    });
    return done(m);
  },
  "display.arc_dimension": ([A, O, T, S]) => {
    const m = marks();
    each([A, O, T, S], ([arc, o, t, s]) => {
      if (!arc || arc.length < 2) return;
      const k = circleOf(arc), sz = size(s), off = o === undefined ? 1 : +o;
      let L = 0;
      for (let i = 1; i < arc.length; i++) L += len(sub(arc[i], arc[i - 1]));
      if (!k) { const e = ends(arc); measure(m, e[0], e[1], sideOf(sub(e[1], e[0])), off, t, sz); return; }
      const x = unit(sub(arc[0], k.o)), y = cross(k.n, x), e = arc[arc.length - 1], closed = len(sub(e, arc[0])) < 1e-9;
      let sweep = closed ? TAU : Math.atan2(dot(sub(e, k.o), y), dot(sub(e, k.o), x));
      if (!closed && sweep <= 0) sweep += TAU;
      const mid = arc[Math.floor(arc.length / 2)], turn = Math.atan2(dot(sub(mid, k.o), y), dot(sub(mid, k.o), x));
      if (!closed && ((turn < 0 ? turn + TAU : turn) > sweep)) sweep -= TAU;              // the arc goes the other way round
      const r2 = k.r + off;
      for (const p of closed ? [] : [arc[0], e]) { const dir = unit(sub(p, k.o)); m.lines.push({ a: p, b: add(k.o, mul(dir, r2 + 0.25 * sz * Math.sign(off || 1))), colour: null }); }
      angle(m, k.o, x, y, r2, 0, sweep, say(t, num(L)), sz, null);
    });
    return done(m);
  },
  "display.circular_dimension": ([C, A, B, T, S]) => {
    const m = marks();
    each([C, as(A, POINT), as(B, POINT), T, S], ([c, a, b, t, s]) => {
      if (!c || !ok(a) || !ok(b)) return;
      const k = circleOf(c);
      if (!k) return;
      const flat = (q) => { const d = sub(q, k.o); return unit(sub(d, mul(k.n, dot(d, k.n)))); }, x = flat(a), y = cross(k.n, x), vb = flat(b);
      if (!len(x) || !len(vb)) return;
      let sweep = Math.atan2(dot(vb, y), dot(vb, x));
      if (sweep < 0) sweep += TAU;
      angle(m, k.o, x, y, k.r, 0, sweep, t, size(s), [add(k.o, mul(x, k.r)), add(k.o, mul(vb, k.r))]);
    });
    return done(m);
  },
  "display.gradient_hatch": ([B, A, C1, C2]) => {
    const m = marks();
    each([B, A, as(C1, "colour"), as(C2, "colour")], ([bs, ax, c1, c2]) => {
      const gs = regions((bs || []).filter((c) => Array.isArray(c) && c.length >= 3));
      if (!gs.length) return;
      let a0, a1;
      if (ax && ax.length >= 2) { a0 = ax[0]; a1 = ax[ax.length - 1]; }
      else {                                                            // no axis: across the regions, from their left to their right
        let lo = Infinity, hi = -Infinity, p0 = null;
        for (const g of gs) for (const p of g.rings[0]) { if (p[0] < lo) { lo = p[0]; p0 = g; } hi = Math.max(hi, p[0]); }
        a0 = to3(p0, [lo, 0]); a1 = add(a0, mul(p0.x, hi - lo || 1));
      }
      const ad = sub(a1, a0), k2 = dot(ad, ad) || 1, k1 = Array.isArray(c1) ? c1 : [44, 96, 160, 255], k3 = Array.isArray(c2) ? c2 : [236, 240, 244, 255];
      for (const g of gs) {
        const f = filled(g), n = f.P.length / 3, C = new Uint8Array(4 * n);
        for (let i = 0; i < n; i++) {
          const t = Math.max(0, Math.min(1, ((f.P[3 * i] - a0[0]) * ad[0] + (f.P[3 * i + 1] - a0[1]) * ad[1] + (f.P[3 * i + 2] - a0[2]) * ad[2]) / k2));
          for (let c = 0; c < 4; c++) C[4 * i + c] = Math.round(k1[c] + (k3[c] - k1[c]) * t);
        }
        m.fills.push({ P: f.P, tri: f.tri, C, colour: null, alpha: 0.9 });
      }
    }, [0]);
    return done(m);
  },
  "display.pattern_hatch": ([B, Pn, S, A]) => {
    const m = marks();
    each([B, Pn, S, A], ([bs, pat, s, turn]) => {
      const gs = regions((bs || []).filter((c) => Array.isArray(c) && c.length >= 3)), k = Math.max(0, Math.min(FAMILIES.length - 1, pat === undefined ? 1 : pat | 0));
      for (const g of gs) {
        if (!FAMILIES[k]) { const f = filled(g); m.fills.push({ P: f.P, tri: f.tri, C: null, colour: [255, 255, 255], alpha: 0.5 }); continue; }
        for (const [p, q] of hatchLines(g, FAMILIES[k], 0.5 * size(s), +turn || 0)) m.lines.push({ a: to3(g, p), b: to3(g, q), colour: null });
        for (const r of g.rings) polyline(m, [...r, r[0]].map((p) => to3(g, p)), null);
      }
    }, [0]);
    return done(m);
  },
};

/* ---------- Display > Dimensions > Make2D: a hidden-line drawing ---------- */
/* A view: { kind: "view2d", type: "parallel" | "perspective", o, x, y (the drawing's plane: its corner and sides), z (towards
   the eye), w, h, eye (a perspective's) }. Without one: from above, the drawing on the ground plane (z 0). The drawing
   lies in the view's plane: a point is where the line from the eye through it meets that plane. */
const TOP = Object.freeze({ kind: "view2d", type: "parallel", o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1], w: 0, h: 0 });
export function parallelView(pts) {
  const r = rectOf(pts);
  if (!r) throw new Error("The projection needs a rectangle");
  return { kind: "view2d", type: "parallel", o: r.o, x: r.x, y: r.y, z: cross(r.x, r.y), w: r.w, h: r.h };
}
export function perspectiveView(eye, pts) {
  const r = rectOf(pts);
  if (!r || !ok(eye)) throw new Error("The view needs a camera point and a frame");
  let z = cross(r.x, r.y);
  const e = dot(sub(eye, r.o), z);
  if (Math.abs(e) < 1e-9) throw new Error("The camera lies in the frame's plane");
  if (e < 0) z = mul(z, -1);
  return { kind: "view2d", type: "perspective", o: r.o, x: r.x, y: r.y, z, w: r.w, h: r.h, eye: P3(eye) };
}
/** p -> [u, v, nearness] in the view (larger nearer), or null behind the eye. */
function projector(v) {
  const { o, x, y, z } = v;
  if (v.type !== "perspective") return (p) => { const d = sub(p, o); return [dot(d, x), dot(d, y), dot(d, z)]; };
  const E = v.eye, e = dot(sub(E, o), z);
  return (p) => { const d = dot(sub(E, p), z); if (d <= 1e-9) return null; const q = sub(add(E, mul(sub(p, E), e / d)), o); return [dot(q, x), dot(q, y), -d]; };
}
/** What covers a place of the drawing: (u, v, w, eps) -> true when a face is nearer the eye there. T: 9 numbers a face (u v w three times). */
function cover(T, persp) {
  const n = T.length / 9;
  if (!n) return () => false;
  let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
  for (let i = 0; i < T.length; i += 3) { u0 = Math.min(u0, T[i]); u1 = Math.max(u1, T[i]); v0 = Math.min(v0, T[i + 1]); v1 = Math.max(v1, T[i + 1]); }
  const G = Math.max(1, Math.min(256, Math.round(Math.sqrt(n)))), cu = (u1 - u0) / G || 1, cv = (v1 - v0) / G || 1, cells = Array.from({ length: G * G }, () => []);
  const cx = (u) => Math.max(0, Math.min(G - 1, Math.floor((u - u0) / cu))), cy = (v) => Math.max(0, Math.min(G - 1, Math.floor((v - v0) / cv)));
  for (let f = 0; f < n; f++) {
    const t = 9 * f, a = cx(Math.min(T[t], T[t + 3], T[t + 6])), b = cx(Math.max(T[t], T[t + 3], T[t + 6])), c = cy(Math.min(T[t + 1], T[t + 4], T[t + 7])), d = cy(Math.max(T[t + 1], T[t + 4], T[t + 7]));
    for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) cells[j * G + i].push(t);
  }
  return (u, v, w, eps) => {
    if (u < u0 || u > u1 || v < v0 || v > v1) return false;
    for (const t of cells[cy(v) * G + cx(u)]) {
      const au = T[t], av = T[t + 1], bu = T[t + 3], bv = T[t + 4], ccu = T[t + 6], ccv = T[t + 7], den = (bv - ccv) * (au - ccu) + (ccu - bu) * (av - ccv);
      if (Math.abs(den) < 1e-14) continue;
      const b0 = ((bv - ccv) * (u - ccu) + (ccu - bu) * (v - ccv)) / den, b1 = ((ccv - av) * (u - ccu) + (au - ccu) * (v - ccv)) / den, b2 = 1 - b0 - b1;
      if (b0 < -1e-9 || b1 < -1e-9 || b2 < -1e-9) continue;
      const wt = persp ? -1 / (b0 / -T[t + 2] + b1 / -T[t + 5] + b2 / -T[t + 8]) : b0 * T[t + 2] + b1 * T[t + 5] + b2 * T[t + 8];
      if (wt > w + eps) return true;
    }
    return false;
  };
}
/** The hidden-line drawing of items (curves as their points, meshes) seen through view, what the clipping planes
    keep. -> { visible: [{ pts, i, type }], hidden: [...] }, the points in the view's plane. Mesh edges drawn: its
    outline (Boundary), where it turns from the eye (Silhouette), its folds over 20° (Crease), with tangent: every other
    edge too (Tangent); a curve's: Curve. */
export function make2d(items, clips = [], view = TOP, tangent = false) {
  const v = view && view.kind === "view2d" ? view : TOP, persp = v.type === "perspective", pr = projector(v), CREASE = Math.cos(20 * Math.PI / 180);
  const T = [], chains = [];                                         // faces as the eye sees them; the lines to draw: [points, item, type]
  let ntri = 0;
  items.forEach((it, i) => {
    if (Array.isArray(it) && it.length >= 2 && ok(it[0])) { chains.push([it, i, "Curve"]); return; }
    if (!it || it.kind !== "mesh") return;
    const P = it.P, at = (k) => [P[3 * k], P[3 * k + 1], P[3 * k + 2]], fs = faces(it), id = places(it).id, nrm = [], front = [];
    ntri += it.tri.length / 3;
    if (ntri > 400000) throw new Error("Too many faces for Make2D here (over 400 000)");
    for (let t = 0; t + 2 < it.tri.length; t += 3) {
      const q = [pr(at(it.tri[t])), pr(at(it.tri[t + 1])), pr(at(it.tri[t + 2]))];
      if (q.every(Boolean)) for (const x of q) T.push(x[0], x[1], x[2]);
    }
    const E = new Map();
    fs.forEach((f, k) => {
      const ps = f.map(at), n = unit(newell(ps)), c = mul(ps.reduce((s, p) => add(s, p), [0, 0, 0]), 1 / ps.length);
      nrm.push(n); front.push(dot(n, persp ? sub(v.eye, c) : v.z) > 0);
      for (let j = 0; j < f.length; j++) {
        const a = f[j], b = f[(j + 1) % f.length], ia = id[a], ib = id[b];
        if (ia === ib) continue;
        const key = ia < ib ? ia * 4294967296 + ib : ib * 4294967296 + ia, e = E.get(key);
        if (e) e.f.push(k); else E.set(key, { a, b, f: [k] });
      }
    });
    for (const e of E.values()) {
      let type = null;
      if (e.f.length !== 2) type = e.f.length === 1 ? "Boundary" : "Edge";
      else if (front[e.f[0]] !== front[e.f[1]]) type = "Silhouette";
      else if (dot(nrm[e.f[0]], nrm[e.f[1]]) < CREASE) type = "Crease";
      else if (tangent) type = "Tangent";
      if (type) chains.push([[at(e.a), at(e.b)], i, type]);
    }
  });
  const hidden = cover(T, persp), keep = (p) => clips.every((c) => dot(sub(p, c.slice(0, 3)), cross(c.slice(3, 6), c.slice(6, 9))) >= 0);
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  const flat = chains.map(([pts]) => pts.map((p) => { const q = pr(p); if (q) { u0 = Math.min(u0, q[0]); u1 = Math.max(u1, q[0]); v0 = Math.min(v0, q[1]); v1 = Math.max(v1, q[1]); } return q; }));
  const diag = Math.hypot(u1 - u0, v1 - v0) || 1, step = diag / 600, eps = 1e-3 + 1e-6 * diag, plain = !T.length && !clips.length;
  const place = (q) => add(v.o, add(mul(v.x, q[0]), mul(v.y, q[1])));
  const out = { visible: [], hidden: [] };
  chains.forEach(([pts, i, type], c) => {
    const fq = flat[c];
    if (plain && fq.every(Boolean)) { out.visible.push({ pts: fq.map(place), i, type }); return; }
    let run = null, cls = null;
    const put = (q) => { const l = run[run.length - 1]; if (q && (!l || l[0] !== q[0] || l[1] !== q[1])) run.push(q); };
    const shut = () => {                                               // a run as a curve, unless it is nothing seen (an edge end-on)
      if (run && run.length >= 2 && cls !== "cut" && run.some((q) => Math.hypot(q[0] - run[0][0], q[1] - run[0][1]) > 1e-9)) out[cls].push({ pts: run.map(place), i, type });
      run = null;
    };
    for (let s = 1; s < pts.length; s++) {
      const a = pts[s - 1], b = pts[s], qa = fq[s - 1], qb = fq[s];
      const k = qa && qb ? Math.max(1, Math.min(48, Math.ceil(Math.hypot(qb[0] - qa[0], qb[1] - qa[1]) / step))) : 8;
      for (let j = 0; j < k; j++) {                                    // each piece seen or not at its middle; a curve's corners and the changes kept, nothing between
        const p0 = add(a, mul(sub(b, a), j / k)), p1 = add(a, mul(sub(b, a), (j + 1) / k)), pm = mul(add(p0, p1), 0.5), q0 = pr(p0), q1 = pr(p1), qm = pr(pm);
        const now = !q0 || !q1 || !qm || !keep(pm) ? "cut" : hidden(qm[0], qm[1], qm[2], eps) ? "hidden" : "visible";
        if (now !== cls) { if (run) put(q0); shut(); cls = now; if (now !== "cut") run = [q0]; }
        if (run && j === k - 1) put(q1);
      }
    }
    shut();
  });
  return { visible: joined(out.visible), hidden: joined(out.hidden) };
}
/** Pieces of one item and one type that meet end to end, as one curve each (a silhouette as a ring, not its edges). */
function joined(list) {
  const out = [], key = (p) => Math.round(p[0] * 1e5) + "," + Math.round(p[1] * 1e5) + "," + Math.round(p[2] * 1e5), groups = new Map();
  for (const c of list) { const g = c.i + "|" + c.type; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(c); }
  for (const cs of groups.values()) {
    const ends = new Map(), used = new Set();
    const put = (k, j) => { if (!ends.has(k)) ends.set(k, []); ends.get(k).push(j); };
    cs.forEach((c, j) => { put(key(c.pts[0]), j); put(key(c.pts[c.pts.length - 1]), j); });
    cs.forEach((c, j) => {
      if (used.has(j)) return;
      used.add(j);
      let pts = c.pts.slice();
      for (let dir = 0; dir < 2; dir++) {                              // on from its end, then from its start
        for (;;) {
          const k = key(pts[pts.length - 1]), m = (ends.get(k) || []).find((q) => !used.has(q));
          if (m === undefined) break;
          used.add(m);
          const q = cs[m].pts;
          pts = pts.concat((key(q[0]) === k ? q : q.slice().reverse()).slice(1));
        }
        pts.reverse();
      }
      out.push({ pts, i: c.i, type: c.type });
    });
  }
  return out;
}
const curves = (list) => {                                             // point lists as one batch of curves
  const n = list.reduce((s, c) => s + c.length, 0), P = new Float32Array(3 * n), start = new Uint32Array(list.length + 1);
  let at = 0;
  list.forEach((c, k) => { for (const p of c) { P[3 * at] = p[0]; P[3 * at + 1] = p[1]; P[3 * at + 2] = p[2]; at++; } start[k + 1] = at; });
  return new Paths(P, start);
};
function items(t, b) {                                                  // a branch of anything: curves as points, the rest as it is
  const R = rows(t);
  return R.length ? R[Math.min(b, R.length - 1)] : [];
}
node("Display/Dimensions/Make2D", "display.make2d", {
  inputs: [io("G", "Geometry", undefined, { optional: false }), io("C", "Clipping Planes", "plane"), io("V", "View"), io("Te", "Tangent Edges", "boolean", { value: false }), io("Ts", "Tangent Seams", "boolean", { value: false })],
  outputs: [{ nick: "V", name: "Visible curves", type: CURVE, list: true }, { nick: "Vi", name: "Visible index", type: "integer", list: true }, { nick: "Vt", name: "Visible type", type: TEXT, list: true },
    { nick: "H", name: "Hidden curves", type: CURVE, list: true }, { nick: "Hi", name: "Hidden index", type: "integer", list: true }, { nick: "Ht", name: "Hidden type", type: TEXT, list: true }],
  run: ([G, C, V, Te]) => {
    if (!G || !G.count) return [null, null, null, null, null, null];
    const paths = [], vs = [], hs = [];
    for (let b = 0; b < G.branches; b++) {
      const view = items(V, b).find((x) => x && x.kind === "view2d") || TOP, te = !!items(Te, b)[0];
      const r = make2d(items(G, b), items(C, b).filter((c) => Array.isArray(c) && c.length === 9), view, te);
      paths.push(G.path(b)); vs.push(r.visible); hs.push(r.hidden);
    }
    const shape = (ls) => { const off = [0]; for (const l of ls) off.push(off[off.length - 1] + l.length); return new Shape(paths.map((p) => p.slice()), Uint32Array.from(off)); };
    const trees = (ls) => { const all = ls.flat(), sh = shape(ls); return [new Tree(curves(all.map((c) => c.pts)), sh), new Tree(Int32Array.from(all, (c) => c.i), sh), new Tree(all.map((c) => c.type), sh)]; };
    return [...trees(vs), ...trees(hs)];
  } });
node("Display/Dimensions/Make2D Parallel View", "display.make2d_parallel_view", { form: "each", inputs: [io("P", "Projection", CURVE, { optional: false })], outputs: [{ nick: "V", name: "View" }],
  run: ([r]) => [parallelView(r && r.count ? ptsOf(r, 0) : null)] });
node("Display/Dimensions/Make2D Perspective View", "display.make2d_perspective_view", { form: "each", inputs: [io("C", "Camera", POINT, { optional: false }), io("F", "Frame", CURVE, { optional: false })],
  outputs: [{ nick: "V", name: "View" }], run: ([c, f]) => [perspectiveView(c ? Array.from(c) : null, f && f.count ? ptsOf(f, 0) : null)] });

/* ---------- Display > Graphs ---------- */
const through = (type) => ([t]) => { if (!t || !type) return [t]; try { return [settle(t, type)]; } catch (e) { throw new Error("These graphs take " + (type === "text" ? "text" : "numbers")); } };
for (const [name, type] of [["Bar Graph", NUMBER], ["Quick Graph", NUMBER], ["Pie Chart", TEXT], ["Value Tracker", NUMBER]]) {
  const id = "display." + name.toLowerCase().replace(/ /g, "_");
  node("Display/Graphs/" + name, id, { inputs: [io(type === TEXT ? "T" : "N", type === TEXT ? "Text" : "Numbers", type, { access: "tree" })], outputs: [{ nick: type === TEXT ? "T" : "N", name: type === TEXT ? "Text" : "Numbers", type }], run: through(type) });
}
/* Image Gallery: the page draws the pictures on the node (ui/graph.js gallery): what comes in, as it came */
node("Display/Graphs/Image Gallery", "display.image_gallery", { inputs: [io("F", "Files", undefined, { access: "tree" })], outputs: [] });
node("Display/Graphs/Legend", "display.legend", { inputs: [io("C", "Colour", "colour", { access: "list", value: [[211, 211, 211, 255], [105, 105, 105, 255], [128, 0, 0, 255], [0, 0, 128, 255]] }),
  io("T", "Tags", TEXT, { access: "list", value: ["One Fish", "Two Fish", "Red Fish", "Blue Fish"] }), io("R", "Rectangle", CURVE)] });
/** A legend's rows (a colour and its tag; the longest list, the last colour again) and its rectangle, from Legend's inputs. */
export function legendOf([C, T, R]) {
  const cs = rows(as(C, "colour")).flat(), ts = rows(T).flat(), n = Math.min(40, Math.max(cs.length, ts.length)), r = rows(R).flat()[0];
  const out = [];
  for (let k = 0; k < n; k++) { const c = cs.length ? cs[Math.min(k, cs.length - 1)] : [255, 255, 255, 255]; out.push({ colour: [c[0], c[1], c[2]], text: k < ts.length ? String(ts[k]) : "" }); }
  return { rows: out, rect: r ? rectOf(r) : null };
}
MARKS2["display.legend"] = (args) => { const m = marks(), l = legendOf(args); if (l.rows.length) m.legend = l; return m; };

/* ---------- Display > Preview: materials and symbols ---------- */
const rgba = (c, d) => (c && c.length >= 3 ? [c[0], c[1], c[2], c.length > 3 ? c[3] : 255] : d);
node("Display/Preview/Create Material", "display.create_material", { form: "each",
  inputs: [io("Kd", "Diffuse", "colour", { value: [255, 255, 255, 255] }), io("Ks", "Specular", "colour", { value: [255, 255, 255, 255] }), io("Ke", "Emission", "colour", { value: [0, 0, 0, 255] }),
    io("T", "Transparency", NUMBER, { value: 0 }), io("S", "Shine", "integer", { value: 30 })], outputs: [{ nick: "M", name: "Material" }],
  run: ([kd, ks, ke, t, s]) => [{ kind: "material", diffuse: rgba(kd, [255, 255, 255, 255]), specular: rgba(ks, [255, 255, 255, 255]), emission: rgba(ke, [0, 0, 0, 255]), transparency: Math.max(0, Math.min(1, +t || 0)), shine: Math.max(0, Math.min(100, s | 0)) }] });
/** A material, or a colour taken as one (its diffuse). */
export const materialOf = (m) => (m && m.kind === "material" ? m : m && m.length >= 3 ? { kind: "material", diffuse: rgba(m), specular: [255, 255, 255, 255], emission: [0, 0, 0, 255], transparency: 1 - (m.length > 3 ? m[3] : 255) / 255, shine: 0 } : null);
node("Display/Preview/Deconstruct Material", "display.deconstruct_material", { form: "each", inputs: [io("M", "Material", undefined, { optional: false })],
  outputs: [{ nick: "Kd", name: "Diffuse", type: "colour" }, { nick: "Ks", name: "Specular", type: "colour" }, { nick: "Ke", name: "Emission", type: "colour" }, { nick: "T", name: "Transparency", type: NUMBER }, { nick: "S", name: "Shine", type: "integer" }],
  run: ([m]) => { const q = materialOf(m && m.subarray ? Array.from(m) : m); if (!q) throw new Error("No material"); return [q.diffuse, q.specular, q.emission, q.transparency, q.shine]; } });
/* a symbol's style: 0 none, then these (not Grasshopper's own numbering) */
export const SYMBOLS = ["none", "dot", "circle", "square", "diamond", "triangle", "cross", "plus", "star"];
const symbol = (x, s1, s2, r, fill, edge, w, a) => ({ kind: "symbol", style: Math.max(0, Math.min(SYMBOLS.length - 1, x | 0)), size: s1 > 0 ? +s1 : 6, size2: s2 > 0 ? +s2 : (s1 > 0 ? s1 : 6) / 2, rotation: +r || 0,
  fill: rgba(fill, null), edge: rgba(edge, null), width: w > 0 ? +w : 1, adjust: !!a });
node("Display/Preview/Symbol (Simple)", "display.symbol_simple", { form: "each", inputs: [io("X", "Style", "integer", { value: 1 }), io("S", "Size", NUMBER, { value: 6 }), io("R", "Rotation", NUMBER, { value: 0 }),
  io("C", "Colour", "colour", { value: [255, 255, 255, 255] })], outputs: [{ nick: "D", name: "Symbol Display" }], run: ([x, s, r, c]) => [symbol(x, s, 0, r, c, null, 1, false)] });
node("Display/Preview/Symbol (Advanced)", "display.symbol_advanced", { form: "each", inputs: [io("X", "Style", "integer", { value: 2 }), io("S1", "Size Primary", NUMBER, { value: 8 }), io("S2", "Size Secondary", NUMBER, { value: 4 }),
  io("R", "Rotation", NUMBER, { value: 0 }), io("Cf", "Fill", "colour", { value: [255, 255, 255, 255] }), io("Ce", "Edge", "colour", { value: [255, 255, 255, 255] }), io("W", "Width", NUMBER, { value: 1 }), io("A", "Adjust", "boolean", { value: false })],
  outputs: [{ nick: "D", name: "Symbol Display" }], run: ([x, s1, s2, r, cf, ce, w, a]) => [symbol(x, s1, s2, r, cf, ce, w, a)] });
node("Display/Preview/Symbol Display", "display.symbol_display", { inputs: [io("P", "Location", POINT, { optional: false }), io("D", "Display")] });
MARKS2["display.symbol_display"] = ([P, D]) => {
  const m = marks(), plain = symbol(1, 6, 3, 0, [255, 255, 255, 255], null, 1, false);
  each([as(P, POINT), D], ([p, d]) => { if (ok(p)) { const s = d && d.kind === "symbol" ? d : plain; if (s.style) m.symbols.push({ at: P3(p), ...s }); } });
  return done(m);
};

/* ---------- Params > Input: the page's widgets ---------- */
const OUT = (nick, name, type, o) => [{ nick, name, ...(type ? { type } : {}), ...o }];
node("Params/Input/Calendar", "params.calendar", { outputs: OUT("D", "Date", TEXT), run: (_, s) => [one(TEXT, String(s.params.date || ""))] });
node("Params/Input/Clock", "params.clock", { outputs: OUT("T", "Time", TEXT), run: (_, s) => [one(TEXT, String(s.params.time || ""))] });
/* A colour wheel: a hue and a saturation (0 to 1) and a scheme of colours around it */
export const SCHEMES = { one: [0], complement: [0, 0.5], triad: [0, 1 / 3, 2 / 3], square: [0, 0.25, 0.5, 0.75], analogous: [-1 / 12, 0, 1 / 12], shades: null };
export function palette(h, sat, scheme) {
  const k = SCHEMES[scheme] === undefined ? SCHEMES.one : SCHEMES[scheme];
  if (!k) return [1, 0.75, 0.5, 0.25].map((v) => [...hsv(h, sat, v), 255]);
  return k.map((d) => [...hsv(h + d, sat, 1), 255]);
}
node("Params/Input/Colour Wheel", "params.colour_wheel", { outputs: OUT("C", "Colours", "colour", { list: true }),
  run: (_, s) => { const c = palette(+s.params.hue || 0, s.params.sat === undefined ? 1 : +s.params.sat, s.params.scheme); return [new Tree(Uint8Array.from(c.flat()), Shape.list(c.length), 4)]; } });

/* Read File and Import Image: the page reads the file (node.params.files / pictures: { path: { text } | { w, h, data: base64 r g b a } | { error } }) */
const READING = (f) => new Error("Reading " + f);
node("Params/Input/Read File", "params.read_file", { form: "each", inputs: [io("F", "File", TEXT, { optional: false })], outputs: OUT("C", "Content", TEXT, { list: true }),
  run: ([f], s) => {
    const got = ((s.params || {}).files || {})[f];
    if (!got) throw READING(f);
    if (got.error) throw new Error(got.error);
    return [String(got.text).replace(/\r/g, "").split("\n").filter((l, i, a) => i < a.length - 1 || l !== "")];
  } });
const unpack = (b64) => { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
/** A picture (w x h, r g b a) as a mesh over a rectangle, nx by ny vertices, a colour each (the pixel there). */
export function pictureMesh(pic, r, nx, ny) {
  const rgbaPx = pic.rgba || unpack(pic.data), w = pic.w, h = pic.h;
  nx = Math.max(2, Math.min(400, nx | 0 || 48)); ny = Math.max(2, Math.min(400, ny | 0 || Math.round(nx * h / w) || 2));
  r = r || { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], w: nx, h: ny };
  const P = new Float32Array(3 * nx * ny), C = new Uint8Array(3 * nx * ny), tri = new Uint32Array(6 * (nx - 1) * (ny - 1));
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, u = i / (nx - 1), v = j / (ny - 1), q = add(r.o, add(mul(r.x, u * r.w), mul(r.y, v * r.h)));
    P.set(q, 3 * k);
    const px = Math.min(w - 1, Math.round(u * (w - 1))), py = Math.min(h - 1, Math.round((1 - v) * (h - 1))), at = 4 * (py * w + px);       // the picture's top row at the rectangle's far side
    C[3 * k] = rgbaPx[at]; C[3 * k + 1] = rgbaPx[at + 1]; C[3 * k + 2] = rgbaPx[at + 2];
  }
  let t = 0;
  for (let j = 0; j + 1 < ny; j++) for (let i = 0; i + 1 < nx; i++) { const a = j * nx + i; tri.set([a, a + 1, a + nx + 1, a, a + nx + 1, a + nx], t); t += 6; }
  return { kind: "mesh", P, tri, colour: C, opaque: true };
}
node("Params/Input/Import Image", "params.import_image", { form: "each", inputs: [io("F", "File", TEXT, { optional: false }), io("R", "Rectangle", CURVE), io("X", "X Samples", "integer", { value: 48 }), io("Y", "Y Samples", "integer", { value: 0 })],
  outputs: OUT("I", "Image", "mesh"),
  run: ([f, r, x, y], s) => {
    const got = ((s.params || {}).pictures || {})[f];
    if (!got) throw READING(f);
    if (got.error) throw new Error(got.error);
    return [pictureMesh(got, r && r.count ? rectOf(ptsOf(r, 0)) : null, x, y)];
  } });

/* ---------- Params > Util ---------- */
const ANY = (nick, name) => [{ nick, name, access: "tree", optional: true }];
/** One item of a tree, as a tree of one: its branch and index taken round (the last again past the end... round). */
export function pickItem(t, branch, index) {
  if (!t || !t.count) return null;
  const bs = [];
  for (let b = 0; b < t.branches; b++) if (t.shape.size(b)) bs.push(b);
  const b = bs[((branch | 0) % bs.length + bs.length) % bs.length], n = t.shape.size(b), i = t.shape.offsets[b] + ((index | 0) % n + n) % n, s = t.stride, v = t.values;
  const item = v instanceof Paths ? gather(v, [i]) : ArrayBuffer.isView(v) ? v.slice(i * s, i * s + s) : v.slice(i * s, i * s + s);
  return new Tree(item, Shape.list(1), s);
}
node("Params/Util/Cherry Picker", "params.cherry_picker", { inputs: ANY("D", "Data"), outputs: OUT("D", "Data"), run: ([t], s) => [pickItem(t, s.params.branch, s.params.index)] });
node("Params/Util/Jump", "params.jump", {});
node("Params/Util/Scribble", "params.scribble", {});
/** Every item of a tree in one list (an item of several numbers as its numbers, a curve as a batch of one). */
function flatItems(t) {
  const v = t.values, s = t.stride, out = [];
  for (let i = 0; i < t.count; i++) out.push(v instanceof Paths ? gather(v, [i]) : s === 1 ? v[i] : v.slice(i * s, i * s + s));
  return out;
}
/* A Data Recorder: what comes in is kept, item by item, each time it is new, up to `limit` (the oldest go); a change of
   `clear` forgets it all; `on` false keeps what it has. Kept on the solver's node; a solver of its own (the worker's, a
   page opened again) starts from the page's seed ({ kind, items }: what it gave out before, ui/graph.js keepLog), and
   what comes in at that first solve is taken as recorded already. */
const SEEDED = /^(plain|Float64Array|Float32Array|Int32Array|Uint8Array|Uint32Array):\d+$/;
function seeded(p, t) {
  const sd = p.seed;
  if (!sd || !SEEDED.test(String(sd.kind)) || !Array.isArray(sd.items) || !sd.items.length) return null;
  const most = Math.max(1, p.limit | 0 || 100);
  return { log: sd.items.slice(-most), last: t, clear: p.clear || 0, kind: sd.kind };
}
node("Params/Util/Data Recorder", "params.data_recorder", { inputs: ANY("D", "Data"), outputs: OUT("D", "Data"),
  run: ([t], s) => {
    const p = s.params || {}, st = s.rec || (s.rec = seeded(p, t) || { log: [], last: null, clear: p.clear || 0, kind: null });
    if ((p.clear || 0) !== st.clear) { st.clear = p.clear || 0; st.log = []; st.kind = null; }
    else if (p.on !== false && t && t !== st.last && t.count) {
      const kind = (t.values instanceof Paths ? "paths" : ArrayBuffer.isView(t.values) ? t.values.constructor.name : "plain") + ":" + t.stride;
      if (kind !== st.kind) { st.log = []; st.kind = kind; }
      st.log.push(...flatItems(t));
      const most = Math.max(1, p.limit | 0 || 100);
      if (st.log.length > most) st.log.splice(0, st.log.length - most);
    }
    st.last = t;
    if (!st.log.length) return [null];
    const [k, stride] = st.kind.split(":"), L = st.log;
    if (k === "paths") return [new Tree(concat(L), Shape.list(L.length))];
    if (k === "plain") return [new Tree(L.slice(), Shape.list(L.length))];
    const C = { Float64Array, Float32Array, Int32Array, Uint8Array, Uint32Array }[k] || Float64Array, col = new C(L.length * +stride);
    L.forEach((x, i) => { if (+stride === 1) col[i] = x; else col.set(x, i * +stride); });
    return [new Tree(col, Shape.list(L.length), +stride)];
  } });
node("Params/Util/Trigger", "params.trigger", { outputs: OUT("T", "Ticks", "integer"), run: (_, s) => [one("integer", s.params.count | 0)] });
/** Suirify: a place of the paths that is the same in every branch is left out ({0} when none is left). Paths of different lengths: as they are. */
export function suirify(t) {
  if (!t || t.branches < 1) return t;
  const ps = t.shape.paths, L = ps[0].length;
  if (ps.some((p) => p.length !== L)) return t;
  const keep = [];
  for (let k = 0; k < L; k++) if (ps.some((p) => p[k] !== ps[0][k])) keep.push(k);
  if (keep.length === L) return t;
  return new Tree(t.values, new Shape(ps.map((p) => (keep.length ? keep.map((k) => p[k]) : [0])), t.shape.offsets), t.stride);
}
node("Params/Util/Suirify", "params.suirify", { inputs: ANY("D", "Data"), outputs: OUT("D", "Data"), run: ([t]) => [suirify(t)] });

/* ---------- Params > Geometry: containers that let through what comes in ---------- */
for (const name of ["Brep", "Extrusion", "Mesh Face", "Field", "Group", "Point Cloud", "Geometry Cache"])
  node("Params/Geometry/" + name, "params." + name.toLowerCase().replace(/ /g, "_"), { inputs: ANY("D", name), outputs: OUT("D", name), run: ([t]) => [t] });
