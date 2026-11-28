/* motus · Nodes: Grasshopper's Curve tab, on polylines (what a tracked path is). Ports from Grasshopper (ports.js);
   every node is checked against Grasshopper's own answers (tests/graph/nodes.test.mjs).
   A curve here is a batch of one path (core/paths.js). Its parameter is Grasshopper's for a polyline: the
   number of the segment plus how far along it (0 to points - 1). A node that makes a curve from a curve keeps
   the path's data: a new point between two old ones has their data between (paths.js interpolate).
   Not here yet: arcs, circles and free curves (NURBS) as answers, and the nodes that only make sense on them. */
import { gh } from "./kit.js";
import { Paths, interpolate, follow, distances, concat, nurbsPoint } from "../core/paths.js";
import { add, sub, mul, dot, cross, len, unit, O, X, Y, Z, plane, planeXY } from "./vector.js";

const E = "each";
const CURVE = { type: "curve" };
export const pts = (c) => { const o = new Array(c.points); for (let j = 0; j < o.length; j++) o[j] = [c.P[3 * j], c.P[3 * j + 1], c.P[3 * j + 2]]; return o; };
export const poly = (p) => new Paths(Float32Array.from(p.flat()), Uint32Array.of(0, p.length));
export const need = (c) => { if (!(c instanceof Paths) || c.points < 2) throw new Error("A curve of two points or more is needed"); return c; };

/* ---------- curves that are not polylines: an arc, a circle, an ellipse, a free curve (NURBS) ----------
   They are polylines here too, with corners on the true curve and never further than FINE from it between them,
   so every node after them works on them as on a path. What is lost: Grasshopper's own parameter of such a curve
   (an angle, a knot value); here it is the polyline's, as everywhere. */
export const FINE = 0.001;                                           // metres a sampled curve may leave the true one
const MAX_STEP = Math.PI / 16;                                       // and no corner turns more than this
/** How many straight pieces an arc of radius r over the angle `sweep` gets. */
export const arcSteps = (r, sweep) => Math.max(1, Math.min(4096, Math.ceil(Math.abs(sweep) / Math.min(MAX_STEP, r > FINE ? 2 * Math.acos(1 - FINE / r) : MAX_STEP) - 1e-9)));
/** Points of an arc (or an ellipse: ry) in a plane, from angle a0 to a1; the ends are exact. */
export function arcPts(p, r, a0, a1, ry = r) {
  const n = arcSteps(Math.max(Math.abs(r), Math.abs(ry)), a1 - a0), o = O(p), x = X(p), y = Y(p), out = [];
  for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; out.push(add(add(o, mul(x, r * Math.cos(a))), mul(y, ry * Math.sin(a)))); }
  return out;
}
/** A free curve as it is kept while it is made: degree, control points [x, y, z], weights (or null), knots (control points + degree + 1). */
export const nurbsAt = (nc, u) => nurbsPoint(nc.degree, nc.cp, nc.weights, nc.knots, u, [0, 0, 0]);
export const nurbsDomain = (nc) => [nc.knots[nc.degree], nc.knots[nc.cp.length / 3]];
/** Its points as a polyline within FINE, and the parameter of each. */
export function nurbsPts(nc, tol = FINE) {
  const [u0, u1] = nurbsDomain(nc), us = [u0], out = [nurbsAt(nc, u0)];
  const cut = (a, pa, b, pb, depth) => {
    const m = (a + b) / 2, pm = nurbsAt(nc, m), q1 = nurbsAt(nc, (a + m) / 2), q3 = nurbsAt(nc, (m + b) / 2), ab = sub(pb, pa), L = len(ab) || 1;
    const off = (q) => len(cross(sub(q, pa), ab)) / L, turn = len(ab) > 0 ? Math.max(off(pm), off(q1), off(q3)) : len(sub(pm, pa));
    if (depth < 14 && (turn > tol || depth < 2 || len(sub(q1, pa)) + len(sub(pm, q1)) + len(sub(q3, pm)) + len(sub(pb, q3)) > 1.002 * len(ab) + 1e-12)) { cut(a, pa, m, pm, depth + 1); cut(m, pm, b, pb, depth + 1); }      // the quarters' length too: where it runs back along itself
    else { us.push(b); out.push(pb); }
  };
  for (let k = nc.degree; k < nc.cp.length / 3; k++) { const a = nc.knots[k], b = nc.knots[k + 1]; if (b > a) cut(a, out[out.length - 1], b, nurbsAt(nc, b), nc.degree === 1 ? 99 : 0); }
  return { pts: out, us };
}
/** The length of a curve given as a function of its parameter: chords, twice as many again, and the two put together (Richardson). */
export function lengthOf(f, a, b, n = 128) {
  const run = (m) => { let s = 0, p = f(a); for (let i = 1; i <= m; i++) { const q = f(a + (b - a) * i / m); s += len(sub(q, p)); p = q; } return s; };
  const l1 = run(n), l2 = run(2 * n), l4 = run(4 * n), r1 = (4 * l2 - l1) / 3, r2 = (4 * l4 - l2) / 3;
  return (16 * r2 - r1) / 15;
}
export function nurbsLength(nc) {
  let s = 0;
  for (let k = nc.degree; k < nc.cp.length / 3; k++) { const a = nc.knots[k], b = nc.knots[k + 1]; if (b > a) s += lengthOf((u) => nurbsAt(nc, u), a, b, 32); }
  return s;
}
/** Knots for n control points of a degree, the ends held (clamped), even between: Rhino's for a curve from control points. */
export function clampedKnots(n, degree) { const k = []; for (let i = 0; i < n + degree + 1; i++) k.push(Math.min(Math.max(i - degree, 0), n - degree)); return k; }

export const closed = (c) => { const n = c.points, P = c.P; return n > 2 && Math.hypot(P[0] - P[3 * n - 3], P[1] - P[3 * n - 2], P[2] - P[3 * n - 1]) < 1e-9; };
/** The curve's point at parameter t; outside its domain the first or last segment is carried on. */
export function at(c, t) {
  const n = c.points, i = Math.min(Math.max(Math.floor(t), 0), n - 2), f = t - i, P = c.P, a = 3 * i;
  return [P[a] + (P[a + 3] - P[a]) * f, P[a + 1] + (P[a + 4] - P[a + 1]) * f, P[a + 2] + (P[a + 5] - P[a + 2]) * f];
}
const segOf = (c, t) => Math.min(Math.max(Math.floor(t), 0), c.points - 2);
export function tangent(c, t) { const i = segOf(c, t), P = c.P, a = 3 * i; return unit([P[a + 3] - P[a], P[a + 4] - P[a + 1], P[a + 5] - P[a + 2]]); }
/** Parameter at a length along it (0 to its length). */
export function paramAt(c, d, s) {
  const n = c.points;
  if (s <= 0) return 0;
  if (s >= d[n - 1]) return n - 1;
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (d[m] <= s) lo = m; else hi = m; }
  return lo + (s - d[lo]) / (d[hi] - d[lo]);
}
const lengthAt = (c, d, t) => { const n = c.points, x = Math.min(Math.max(t, 0), n - 1), i = Math.min(Math.floor(x), n - 2); return d[i] + (d[i + 1] - d[i]) * (x - i); };
/** A new path through the parameters ts of c, with c's data. */
export function through(c, ts) {
  const n = c.points, from = new Uint32Array(ts.length), f = new Float32Array(ts.length);
  ts.forEach((t, k) => { const x = Math.min(Math.max(t, 0), n - 1), i = Math.min(Math.floor(x), n - 1); if (i >= n - 1) { from[k] = n - 1; f[k] = 0; } else { from[k] = i; f[k] = x - i; } });
  return interpolate(c, from, f, Uint32Array.of(0, ts.length), [0]);
}
/** Two paths end to start as one (the first point of b is the last of a). */
function joined(a, b) {
  const both = concat([a, b]), from = [];
  for (let j = 0; j < both.points; j++) if (j !== a.points) from.push(j);
  return follow(both, Uint32Array.from(from), Uint32Array.of(0, from.length), [0]);
}
/** The piece of c from parameter a to b (a < b), its points between kept. */
export function piece(c, a, b) { const ts = [a]; for (let i = Math.floor(a) + 1; i < b; i++) ts.push(i); ts.push(b); return through(c, ts); }

/* ---------- Analysis ---------- */
gh("Curve/Analysis/Length", { form: E, run: ([c]) => { const d = distances(need(c)); return [d[c.points - 1]]; } });
gh("Curve/Analysis/End Points", { form: E, run: ([c]) => [at(need(c), 0), at(c, c.points - 1)] });
gh("Curve/Analysis/Curve Middle", { form: E, run: ([c]) => { const d = distances(need(c)); return [at(c, paramAt(c, d, d[c.points - 1] / 2))]; } });
gh("Curve/Analysis/Closed", { form: E, run: ([c]) => [closed(need(c)) ? 1 : 0, 0] });
gh("Curve/Analysis/Evaluate Curve", { form: E, run: ([c, t]) => {
  need(c);
  const n = c.points, k = Math.round(t), end = k <= 0 || k >= n - 1, corner = Math.abs(t - k) < 1e-12 && (!end || closed(c));
  const ang = corner ? Math.acos(Math.min(1, Math.max(-1, dot(tangent(c, end ? n - 1.5 : k - 0.5), tangent(c, end ? 0 : k))))) : 0;
  return [at(c, t), tangent(c, t), ang];
} });
gh("Curve/Analysis/Curve Domain", { form: E, run: ([c]) => [need(c), [0, c.points - 1]] });      // a polyline keeps its own domain here: a new one is not set
gh("Curve/Analysis/Evaluate Length", { form: E, run: ([c, l, norm]) => {
  const d = distances(need(c)), total = d[c.points - 1], at0 = norm ? l * total : l;
  if (at0 < -1e-9 || at0 > total + 1e-9) throw new Error("The length is not on the curve");
  const t = paramAt(c, d, at0);
  return [at(c, t), tangent(c, t), t];
} });
gh("Curve/Analysis/Length Parameter", { form: E, run: ([c, t]) => { const d = distances(need(c)), s = lengthAt(c, d, t); return [s, d[c.points - 1] - s]; } });
gh("Curve/Analysis/Length Domain", { form: E, run: ([c, dom]) => { const d = distances(need(c)); return [lengthAt(c, d, dom[1]) - lengthAt(c, d, dom[0])]; } });
gh("Curve/Analysis/Segment Lengths", { form: E, run: ([c]) => {
  const d = distances(need(c));
  let lo = 0, hi = 0;
  for (let i = 1; i < c.points - 1; i++) { const l = d[i + 1] - d[i]; if (l < d[lo + 1] - d[lo]) lo = i; if (l > d[hi + 1] - d[hi]) hi = i; }
  return [d[lo + 1] - d[lo], [lo, lo + 1], d[hi + 1] - d[hi], [hi, hi + 1]];
} });
export function closest(c, p) {
  let best = Infinity, bt = 0, bp = null;
  for (let i = 0; i < c.points - 1; i++) {
    const a = at(c, i), b = at(c, i + 1), ab = sub(b, a), l2 = dot(ab, ab), f = l2 > 0 ? Math.min(1, Math.max(0, dot(sub(p, a), ab) / l2)) : 0, q = add(a, mul(ab, f)), dd = len(sub(p, q));
    if (dd < best - 1e-12) { best = dd; bt = i + f; bp = q; }
  }
  return { p: bp, t: bt, d: best };
}
gh("Curve/Analysis/Curve Closest Point", { form: E, run: ([p, c]) => { const r = closest(need(c), p); return [r.p, r.t, r.d]; } });
gh("Curve/Analysis/Discontinuity", { form: E, run: ([c, level]) => {      // a polyline: its ends and its corners, whatever the level
  need(c);
  if (level < 1 || level > 3) throw new Error("Invalid discontinuity level. Allowed values are: 1, 2, 3");
  const P = [], T = [], shut = closed(c), n = c.points;
  for (let i = 0; i < n - (shut ? 1 : 0); i++) {
    const end = i === 0 || i === n - 1;
    if (end && !shut || len(sub(tangent(c, i === 0 ? n - 1.5 : i - 0.5), tangent(c, i))) > 1e-9) { P.push(at(c, i)); T.push(i); }
  }
  return [P, T];
} });
gh("Curve/Analysis/Control Points", { form: E, run: ([c]) => { need(c); const n = c.points, k = []; for (let i = 0; i < n; i++) k.push(i); return [pts(c), new Array(n).fill(1), k]; } });
gh("Curve/Analysis/Control Polygon", { form: E, run: ([c]) => [need(c), pts(c)] });
gh("Curve/Analysis/Polygon Center", { form: E, run: ([c]) => {
  need(c);
  const p = pts(c), ring = closed(c) ? p.slice(0, -1) : p, n = ring.length;
  const cv = mul(ring.reduce(add, [0, 0, 0]), 1 / n);
  let ce = [0, 0, 0], L = 0;
  for (let i = 0; i < p.length - 1; i++) { const l = len(sub(p[i + 1], p[i])); ce = add(ce, mul(add(p[i], p[i + 1]), l / 2)); L += l; }
  ce = mul(ce, 1 / (L || 1));
  let ca = [0, 0, 0], A = 0;                                            // the area's centre: triangles from the first corner
  for (let i = 1; i < n - 1; i++) { const u = sub(ring[i], ring[0]), v = sub(ring[i + 1], ring[0]), a = len(cross(u, v)) / 2 * Math.sign(cross(u, v)[2] || 1); ca = add(ca, mul(add(add(ring[0], ring[i]), ring[i + 1]), a / 3)); A += a; }
  return [cv, ce, closed(c) && A ? mul(ca, 1 / A) : null];           // an open polygon has no area
} });

/* ---------- Division ---------- */
const division = (c, ts) => [ts.map((t) => at(c, t)), ts.map((t) => tangent(c, t)), ts];
gh("Curve/Division/Divide Curve", { form: E, run: ([c, n, kinks]) => {
  if (n < 1) throw new Error("The number of segments must be one or more");
  const d = distances(need(c)), total = d[c.points - 1], shut = closed(c);
  let ts = [];
  for (let i = 0; i <= n - (shut ? 1 : 0); i++) ts.push(paramAt(c, d, total * i / n));
  if (kinks) { for (let i = 1; i < c.points - 1; i++) if (!ts.some((t) => Math.abs(t - i) < 1e-9)) ts.push(i); ts.sort((a, b) => a - b); }
  return division(c, ts);
} });
gh("Curve/Division/Divide Length", { form: E, run: ([c, l]) => {
  if (!(l > 0)) throw new Error("The length must be more than nothing");
  const d = distances(need(c)), total = d[c.points - 1], ts = [];
  for (let s = 0, k = 0; s <= total + 1e-9 && k < 1e6; s = ++k * l) ts.push(paramAt(c, d, s));
  return division(c, ts);
} });
gh("Curve/Division/Divide Distance", { form: E, run: ([c, dist]) => {      // every next point the same straight distance from the last
  if (!(dist > 0)) throw new Error("The distance must be more than nothing");
  need(c);
  const ts = [0], n = c.points;
  let p = at(c, 0), t = 0;
  for (let guard = 0; guard < 1e6; guard++) {
    let found = -1;
    for (let i = Math.floor(t); i < n - 1 && found < 0; i++) {            // where the sphere about p cuts the path next
      const a = at(c, Math.max(t, i)), b = at(c, i + 1), ab = sub(b, a), ap = sub(a, p), A = dot(ab, ab), B = 2 * dot(ab, ap), C = dot(ap, ap) - dist * dist, D = B * B - 4 * A * C;
      if (A === 0 || D < 0) continue;
      const f = (-B + Math.sqrt(D)) / (2 * A);
      if (f > 1e-12 && f <= 1 + 1e-12) found = Math.max(t, i) + Math.min(f, 1) * (i + 1 - Math.max(t, i));
    }
    if (found < 0) break;
    t = found; p = at(c, t); ts.push(t);
  }
  return division(c, ts);
} });
gh("Curve/Division/Shatter", { form: E, run: ([c, ts]) => {
  need(c);
  const last = c.points - 1, on = Array.from(ts).filter((t) => t >= 0 && t <= last);
  if (!on.length) throw new Error("Curve shattering failed");
  const cut = [...new Set(on.filter((t) => t > 0 && t < last))].sort((a, b) => a - b);
  if (closed(c) && cut.length && on.length === cut.length) {          // a closed curve: the piece over its seam is one piece
    const out = cut.slice(1).map((b, i) => piece(c, cut[i], b));
    out.push(joined(piece(c, cut[cut.length - 1], last), piece(c, 0, cut[0])));
    return [out];
  }
  const all = [0, ...cut, last];
  return [all.slice(1).map((b, i) => piece(c, all[i], b))];
} });

/* ---------- Primitive, Spline ---------- */
gh("Curve/Primitive/Line", { form: E, run: ([a, b]) => [poly([Array.from(a), Array.from(b)])] });
gh("Curve/Primitive/Line SDL", { form: E, run: ([s, d, l]) => [poly([Array.from(s), add(s, mul(unit(d), l))])] });
gh("Curve/Spline/PolyLine", { form: E, run: ([v, shut]) => { const p = Array.from(v, (x) => Array.from(x)); if (shut) p.push(p[0].slice()); if (p.length < 2) throw new Error("A polyline needs two points or more"); return [poly(p)]; } });
const corners = (p, x0, x1, y0, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]].map(([u, v]) => add(add(O(p), mul(X(p), u)), mul(Y(p), v)));
/** A closed polygon with its corners rounded: at each an arc that leaves the sides a length tl from the corner. It starts where the first corner's arc ends and ends with that arc (Grasshopper's). [points, length] */
function rounded(V, tl) {
  const m = V.length, out = [], dir = (i) => unit(sub(V[(i + 1) % m], V[i % m])), push = (q) => { if (!out.length || len(sub(q, out[out.length - 1])) > 1e-9) out.push(q); };
  let L = 0;
  push(add(V[0], mul(dir(0), tl)));
  for (let k = 1; k <= m; k++) {
    const i = k % m, a = dir(k - 1), b = dir(i), A = sub(V[i], mul(a, tl)), turn = Math.acos(Math.min(1, Math.max(-1, dot(a, b)))), r = tl / Math.tan(turn / 2), side = unit(sub(b, mul(a, dot(a, b))));
    L += len(sub(V[i], V[k - 1])) - 2 * tl + r * turn;
    push(A);
    for (const q of arcPts(plane(add(A, mul(side, r)), mul(side, -1), a), r, 0, turn).slice(1)) push(q);
  }
  out[out.length - 1] = out[0].slice();
  return [out, L];
}
function rectangle(p, x0, x1, y0, y1, r) {
  const w = x1 - x0, h = y1 - y0, k = Math.min(r || 0, w / 2, h / 2);
  if (!(k > 0)) return [poly(corners(p, x0, x1, y0, y1)), 2 * (w + h)];
  if (w - 2 * k < 1e-12 && h - 2 * k < 1e-12) { const q = arcPts(plane(add(add(O(p), mul(X(p), x0 + k)), mul(Y(p), y0 + k)), X(p), Y(p)), k, 0, 2 * Math.PI); q[q.length - 1] = q[0].slice(); return [poly(q), 2 * Math.PI * k]; }      // all corner: a circle, and it starts as one
  const [q, L] = rounded(corners(p, x0, x1, y0, y1).slice(0, 4), k);
  return [poly(q), L];
}
gh("Curve/Primitive/Rectangle", { form: E, out: { R: CURVE }, run: ([p, x, y, r]) => rectangle(p, Math.min(x[0], x[1]), Math.max(x[0], x[1]), Math.min(y[0], y[1]), Math.max(y[0], y[1]), r) });
gh("Curve/Primitive/Rectangle 2Pt", { form: E, out: { R: CURVE }, run: ([p, a, b, r]) => {
  const u = (q) => [dot(sub(q, O(p)), X(p)), dot(sub(q, O(p)), Y(p))], [ax, ay] = u(a), [bx, by] = u(b);
  return rectangle(p, Math.min(ax, bx), Math.max(ax, bx), Math.min(ay, by), Math.max(ay, by), r);
} });
gh("Curve/Primitive/Rectangle 3Pt", { form: E, run: ([a, b, c]) => {
  const p = planeXY(a, sub(b, a), sub(c, a)), w = len(sub(b, a)), h = dot(sub(c, a), Y(p));
  return [poly(corners(p, 0, w, Math.min(0, h), Math.max(0, h))), 2 * (w + Math.abs(h))];
} });
gh("Curve/Primitive/Polygon", { form: E, run: ([p, r, s, rf]) => {
  if (s < 3) throw new Error("Polygon must have at least 3 sides");
  const v = Array.from({ length: s + 1 }, (_, i) => { const a = 2 * Math.PI * (i % s) / s; return add(add(O(p), mul(X(p), r * Math.cos(a))), mul(Y(p), r * Math.sin(a))); });
  const side = 2 * r * Math.sin(Math.PI / s), tl = Math.min(rf * Math.tan(Math.PI / s), side / 2);
  if (!(tl > 0)) return [poly(v), s * side];
  const [q, L] = rounded(v.slice(0, s), tl);
  return [poly(q), L];
} });
gh("Curve/Spline/Sub Curve", { form: E, run: ([c, d]) => { need(c); const a = Math.min(d[0], d[1]), b = Math.max(d[0], d[1]); if (!(b > a)) throw new Error("The domain is empty"); return [piece(c, Math.max(a, 0), Math.min(b, c.points - 1))]; } });

/* ---------- Util ---------- */
gh("Curve/Util/Explode", { form: E, run: ([c]) => { need(c); const s = []; for (let i = 0; i < c.points - 1; i++) s.push(piece(c, i, i + 1)); return [s, pts(c)]; } });
gh("Curve/Util/Flip Curve", { form: E, run: ([c, g]) => {      // with a guide: flipped unless, at its middle, it runs the way the guide runs where the guide is nearest (read from Grasshopper's answers)
  need(c);
  if (g !== undefined) {
    if (closed(c) && g.points === 2) return [c, 0];                    // Grasshopper: "A closed curve cannot be compared to a linear guide"
    const way = (q) => { const P = pts(q); let s = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s) > 1e-9 ? Math.sign(s) : 0; };
    const gw = g.points > 2 ? way(g) : 0;
    if (gw) return way(c) === -gw || (!way(c) && gw < 0) ? flipOf(c) : [c, 0];      // a guide that bends: flipped unless both go round the same way seen from above (each closed by a line from its end to its start; a straight curve goes anticlockwise), read from Grasshopper's answers
    const mid = (c.points - 1) / 2, t = closest(g, at(c, mid)).t;
    if (dot(tangent(c, mid), tangent(g, Math.max(t - 1e-9, 0))) > 1e-9) return [c, 0];      // nearest at a corner of the guide: the side that arrives there
  }
  return flipOf(c);
} });
function flipOf(c) { const n = c.points; return [follow(c, Uint32Array.from({ length: n }, (_, i) => n - 1 - i), Uint32Array.of(0, n), [0]), 1]; }
gh("Curve/Util/Curve To Polyline", { form: E, run: ([c, , , emin, emax]) => {      // a polyline already: only its edges longer than E+ are cut, never shorter than E-
  const d = distances(need(c)), ts = [0];
  for (let i = 0; i < c.points - 1; i++) {
    const l = d[i + 1] - d[i];
    let n = emax > 0 ? Math.ceil(l / emax - 1e-9) : 1;
    while (n > 1 && emin > 0 && l / n < emin - 1e-9) n--;
    for (let k = 1; k <= n; k++) ts.push(i + k / n);
  }
  return [ts.length === c.points ? c : through(c, ts), ts.length - 1];
} });
gh("Curve/Util/Extend Curve", { form: E, run: ([c, type, l0, l1]) => {      // 2 (smooth): the end moves out; else a point more. Less than nothing: cut back
  need(c);
  const d = distances(c), total = d[c.points - 1], a = l0 < 0 ? -l0 : 0, b = l1 < 0 ? total + l1 : total;
  if (!(b > a)) throw new Error("Nothing of the curve is left");
  const q = a > 0 || b < total ? piece(c, paramAt(c, d, a), paramAt(c, d, b)) : c;
  if (!(l0 > 0) && !(l1 > 0)) return [q];
  const n = q.points, P = Array.from(q.P), from = Array.from({ length: n }, (_, i) => i);
  const s = l0 > 0 ? sub(at(q, 0), mul(tangent(q, 0), l0)) : null, e = l1 > 0 ? add(at(q, n - 1), mul(tangent(q, n - 1), l1)) : null;
  if (e) { if (type === 2) P.splice(3 * n - 3, 3, ...e); else { P.push(...e); from.push(n - 1); } }
  if (s) { if (type === 2) P.splice(0, 3, ...s); else { P.unshift(...s); from.unshift(0); } }
  return [follow(q, Uint32Array.from(from), Uint32Array.of(0, from.length), [0]).keep(Float32Array.from(P))];
} });
gh("Curve/Util/Smooth Polyline", { form: E, run: ([c, s, times]) => {
  need(c);
  let p = pts(c);
  const shut = closed(c), n = p.length;
  for (let k = 0; k < times; k++) {
    const q = p.map((v) => v.slice());
    for (let i = shut ? 0 : 1; i < n - 1; i++) { const a = p[i === 0 ? n - 2 : i - 1], b = p[i + 1], m = mul(add(a, b), 0.5); q[i] = add(p[i], mul(sub(m, p[i]), s / 2)); }
    if (shut) q[n - 1] = q[0].slice();
    p = q;
  }
  return [c.keep(Float32Array.from(p.flat()))];
} });
gh("Curve/Util/Reduce", { form: E, run: ([c, tol]) => {                   // Douglas and Peucker: the corners that matter more than the tolerance stay
  need(c);
  const n = c.points, keep = new Uint8Array(n), stack = [[0, n - 1]];
  keep[0] = keep[n - 1] = 1;
  while (stack.length) {
    const [a, b] = stack.pop(), pa = at(c, a), ab = sub(at(c, b), pa), l2 = dot(ab, ab);
    let worst = -1, far = tol;
    for (let i = a + 1; i < b; i++) { const ap = sub(at(c, i), pa), f = l2 > 0 ? Math.min(1, Math.max(0, dot(ap, ab) / l2)) : 0, dd = len(sub(ap, mul(ab, f))); if (dd > far) { far = dd; worst = i; } }
    if (worst >= 0) { keep[worst] = 1; stack.push([a, worst], [worst, b]); }
  }
  const from = []; for (let i = 0; i < n; i++) if (keep[i]) from.push(i);
  return [follow(c, Uint32Array.from(from), Uint32Array.of(0, from.length), [0]), n - from.length];
} });
/** A path with the loops it makes on itself taken out (in a plane: u, v). An open one keeps its way from start
    to end. A closed one falls into rings where it crosses itself: those that turn the way the curve turns and
    have no side running backwards stay, as Grasshopper keeps them. Points: { u, v, z, i (the corner it is from) }. */
function uncrossed(Q, shut, uv) {
  const m = Q.length, segs = shut ? m : m - 1, hits = Array.from({ length: segs }, () => []), EPS = 1e-9;
  let id = 0;
  for (let i = 0; i < segs; i++) for (let j = i + 2; j < segs; j++) {
    if (shut && i === 0 && j === segs - 1) continue;
    const a = Q[i], b = Q[(i + 1) % m], e = Q[j], f = Q[(j + 1) % m], rx = b.u - a.u, ry = b.v - a.v, sx = f.u - e.u, sy = f.v - e.v, den = rx * sy - ry * sx;
    if (Math.abs(den) < 1e-12) continue;
    const s = ((e.u - a.u) * sy - (e.v - a.v) * sx) / den, t = ((e.u - a.u) * ry - (e.v - a.v) * rx) / den;
    if (s <= EPS || s >= 1 - EPS || t <= EPS || t >= 1 - EPS) continue;
    const u = a.u + rx * s, v = a.v + ry * s;
    hits[i].push({ at: s, id, u, v, z: a.z + (b.z - a.z) * s, i: a.i }); hits[j].push({ at: t, id, u, v, z: e.z + (f.z - e.z) * t, i: e.i }); id++;
  }
  if (!id && !shut) return [Q];
  const back = [];                                                      // a side that runs against the side of the curve it is from
  for (let s = 0; s < segs; s++) { const a = Q[s], b = Q[(s + 1) % m], k = a.i; back.push(a.i !== b.i && k + 1 < uv.length && (b.u - a.u) * (uv[k + 1][0] - uv[k][0]) + (b.v - a.v) * (uv[k + 1][1] - uv[k][1]) < -1e-12); }
  const seq = [];
  for (let s = 0; s < segs; s++) { seq.push({ ...Q[s], seg: s }); for (const h of hits[s].sort((p, q) => p.at - q.at)) seq.push({ ...h, seg: s }); }
  if (!shut) seq.push({ ...Q[m - 1], seg: -1 });
  if (!shut) {                                                          // open: of the loops that overlap, those cut out that leave the shortest way from start to end
    const first = new Map(), spans = [], run = [0];
    seq.forEach((e, k) => { if (k) run.push(run[k - 1] + Math.hypot(e.u - seq[k - 1].u, e.v - seq[k - 1].v)); if (e.id !== undefined) { if (first.has(e.id)) spans.push([first.get(e.id), k]); else first.set(e.id, k); } });
    spans.sort((a, b) => a[1] - b[1]);
    const best = [0], pick = [null];                                    // best[m]: the most cut out by the spans that end at or before the m-th end
    spans.forEach(([a, b], m) => {
      let p = m - 1; while (p >= 0 && spans[p][1] > a) p--;
      const w = run[b] - run[a] + best[p + 1];
      if (w > best[m] + 1e-12) { best.push(w); pick.push([m, p]); } else { best.push(best[m]); pick.push(pick[m]); }
    });
    const cut = [];
    for (let s = pick[spans.length]; s; s = pick[s[1] + 1]) cut.push(spans[s[0]]);
    const skip = new Uint8Array(seq.length), ends = new Set();
    for (const [a, b] of cut) { for (let k = a + 1; k <= b; k++) skip[k] = 1; ends.add(a); }
    return [seq.filter((e, k) => !skip[k] && (e.id === undefined || ends.has(k)))];       // a crossing left on a straight piece is no corner
  }
  const path = [], loops = [], seen = new Map();
  for (const e of seq) {
    if (e.id !== undefined && seen.has(e.id)) {                         // back at a crossing: what lies between is a loop
      const loop = path.splice(seen.get(e.id));
      for (const q of loop) if (q.id !== undefined) seen.delete(q.id);
      loops.push(loop); path.push(e);
    } else { if (e.id !== undefined) seen.set(e.id, path.length); path.push(e); }
  }
  if (!shut) return [path];
  const area = (r, x, y) => { let s = 0; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; s += x(a) * y(b) - x(b) * y(a); } return s; };
  const way = Math.sign(area(uv.slice(0, -1), (q) => q[0], (q) => q[1]));
  const rings = [path, ...loops].filter((r) => r.length > 2 && Math.sign(area(r, (q) => q.u, (q) => q.v)) === way && !r.some((q) => back[q.seg]));
  if (!rings.length) throw new Error("Curve offset failed.");
  return rings;
}
/** An open offset with a side that runs backwards (a step shorter than the offset): that side goes and the two
    beside it meet, the cut corner trimmed against the far side (Grasshopper's). */
function trimmed(Q, uv) {
  for (let k = 1, n = 0; k + 2 < Q.length && n < 1000; k++) {
    const a = Q[k], b = Q[k + 1], i = a.i;
    if (b.i !== i + 1 || (b.u - a.u) * (uv[i + 1][0] - uv[i][0]) + (b.v - a.v) * (uv[i + 1][1] - uv[i][1]) >= -1e-12) continue;
    const p = Q[k - 1], q = Q[k + 2], rx = a.u - p.u, ry = a.v - p.v, sx = q.u - b.u, sy = q.v - b.v, den = rx * sy - ry * sx;
    if (Math.abs(den) < 1e-12) continue;
    const s = ((b.u - p.u) * sy - (b.v - p.v) * sx) / den;
    Q.splice(k, 2, { u: p.u + rx * s, v: p.v + ry * s, z: a.z, i: b.i }); k = 0; n++;      // the next side may run backwards now too
  }
}
const FLAT = [0, 0, 0, 1, 0, 0, 0, 1, 0];
/** A polyline moved sideways by d in a plane (to the right of its direction, seen against the z of the plane):
    outer corners sharp (1), round (2: an arc about the corner), smooth (3: a curve that leaves both sides the way
    they run), cut off (4) or left open (0: the pieces apart); the heights over the plane stay. A list of paths:
    the loops an offset makes on itself are cut out (uncrossed). */
export function offset(c, d, p, corner) {
  const P3 = pts(c), n = P3.length, x = X(p), y = Y(p), z = Z(p), o = O(p);
  const uv = P3.map((q) => { const r = sub(q, o); return [dot(r, x), dot(r, y), dot(r, z)]; }), shut = closed(c), m = shut ? n - 1 : n;
  const nor = [];                                                       // the sideways direction of each segment
  for (let i = 0; i < n - 1; i++) { const dx = uv[i + 1][0] - uv[i][0], dy = uv[i + 1][1] - uv[i][1], l = Math.hypot(dx, dy); nor.push(l > 1e-12 ? [dy / l, -dx / l] : null); }
  for (let i = 1; i < n - 1; i++) if (!nor[i]) nor[i] = nor[i - 1];      // a segment straight up from the plane goes with its neighbour
  for (let i = n - 3; i >= 0; i--) if (!nor[i]) nor[i] = nor[i + 1];
  if (!nor[0]) throw new Error("The curve stands square to the plane: it has no side in it");
  const runs = [[]], put = (i, u, v) => runs[runs.length - 1].push({ u, v, z: uv[i][2], i });
  for (let i = 0; i < m; i++) {
    const a = shut ? nor[(i - 1 + m) % m] : i > 0 ? nor[i - 1] : null, b = shut ? nor[i % m] : i < n - 1 ? nor[i] : null;
    if (!a || !b) { const k = a || b; put(i, uv[i][0] + k[0] * d, uv[i][1] + k[1] * d); continue; }
    const den = 1 + a[0] * b[0] + a[1] * b[1], outer = (a[0] * b[1] - a[1] * b[0]) * d > 1e-12;
    if ((outer && corner !== 1) || den < 1e-9) {
      const ua = uv[i][0] + a[0] * d, va = uv[i][1] + a[1] * d, ub = uv[i][0] + b[0] * d, vb = uv[i][1] + b[1] * d;
      put(i, ua, va);
      if (corner === 0) runs.push([]);
      else if (outer && corner === 2) {                               // a slight corner is cut straight, as for smooth below
        const a0 = Math.atan2(a[1] * d, a[0] * d), a1 = Math.atan2(b[1] * d, b[0] * d), turn = ((a1 - a0 + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
        if (Math.abs(turn) > Math.PI / 4) for (const q of arcPts(FLAT, Math.abs(d), a0, a0 + turn).slice(1, -1)) put(i, uv[i][0] + q[0], uv[i][1] + q[1]);
      } else if (outer && corner === 3) {                               // Rhino's blend, read from its answers: handles of d sin(h) (1 + sin(h)^2) 2/3 for a corner that turns 2h; a slight corner (under 45 degrees here: where Rhino changes is not known) is cut straight
        const h = Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1]))) / 2, s = Math.sin(h), f = Math.abs(d) * s * (1 + s * s) * 2 / 3;
        if (h > Math.PI / 8) for (const q of nurbsPts({ degree: 3, cp: [ua, va, 0, ua - a[1] * f, va + a[0] * f, 0, ub + b[1] * f, vb - b[0] * f, 0, ub, vb, 0], weights: null, knots: [0, 0, 0, 0, 1, 1, 1, 1] }).pts.slice(1, -1)) put(i, q[0], q[1]);
      }
      put(i, ub, vb);
    } else put(i, uv[i][0] + (a[0] + b[0]) * d / den, uv[i][1] + (a[1] + b[1]) * d / den);
  }
  if (shut && runs.length === 1) { let k = 0; while (k < runs[0].length && runs[0][k].i === 0) k++; if (k > 1 && k < runs[0].length) runs[0].push(...runs[0].splice(0, k - 1)); }      // a cut first corner: it starts after it
  let out = runs;
  if (corner === 0) { if (shut && runs.length > 1) { runs[runs.length - 1].push(...runs[0]); runs.shift(); } else if (shut) runs[0].push({ ...runs[0][0], i: n - 1 }); }
  else { if (!shut && (corner === 1 || corner === 4)) trimmed(runs[0], uv); out = uncrossed(runs[0], shut, uv); if (shut) for (const r of out) r.push({ ...r[0], i: r[0].i === 0 ? n - 1 : r[0].i }); }
  return out.map((r) => follow(c, Uint32Array.from(r, (q) => q.i), Uint32Array.of(0, r.length), [0]).keep(Float32Array.from(r.flatMap((q) => add(add(add(o, mul(x, q.u)), mul(y, q.v)), mul(z, q.z))))));
}
gh("Curve/Util/Offset Curve", { form: E, run: ([c, d, p, corner]) => {      // no plane: the ground plan (Grasshopper wants a plane for a curve that is not flat; a path over terrain is not)
  need(c);
  let q = p;
  if (q === undefined) {                                               // Grasshopper takes the curve's own plane, and that faces down for a level curve that goes round clockwise (closed by a line from its end to its start): the sides change. Read from its answers
    const P = pts(c);
    let area = 0;
    for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; area += a[0] * b[1] - b[0] * a[1]; }
    q = area < -1e-9 && P.every((v) => Math.abs(v[2] - P[0][2]) < 1e-9) ? plane([0, 0, 0], [1, 0, 0], [0, -1, 0]) : plane([0, 0, 0], [1, 0, 0], [0, 1, 0]);
  }
  return [offset(c, d, q, corner >= 0 && corner <= 3 ? corner : 4)];
} });

/* ---------- more: Seam, Dash Pattern, Tween, Join ---------- */
gh("Curve/Util/Seam", { form: E, run: ([c, t]) => {
  need(c);
  const last = c.points - 1;
  if (!closed(c) || !(t > 0 && t < last)) return [c];              // an open curve has no seam: as it is
  return [joined(piece(c, t, last), piece(c, 0, t))];
} });
gh("Curve/Division/Dash Pattern", { form: E, run: ([c, pattern]) => {      // dash, gap, dash ... by the lengths of the pattern, again and again
  const d = distances(need(c)), total = d[c.points - 1], pat = Array.from(pattern).filter((x) => x > 0), out = [[], []];
  if (!pat.length) throw new Error("The pattern needs lengths more than nothing");
  for (let s = 0, k = 0; s < total - 1e-9 && k < 1e6; k++) { const e = Math.min(total, s + pat[k % pat.length]); out[k % 2].push(piece(c, paramAt(c, d, s), paramAt(c, d, e))); s = e; }
  return out;
} });
gh("Curve/Spline/Tween Curve", { form: E, run: ([a, b, f]) => {            // the corners of both, each at its share of the way along; the data: that of A
  need(a); need(b);
  if (!(f >= 0 && f <= 1)) throw new Error("The factor is between 0 and 1");
  const na = a.points - 1, nb = b.points - 1, us = [...new Set([...Array.from({ length: na + 1 }, (_, i) => i / na), ...Array.from({ length: nb + 1 }, (_, i) => i / nb)].map((u) => Math.round(u * 1e9) / 1e9))].sort((x, y) => x - y);
  const q = through(a, us.map((u) => u * na)), P = new Float32Array(q.P.length);
  us.forEach((u, k) => { const x = at(a, u * na), y = at(b, u * nb); for (let i = 0; i < 3; i++) P[3 * k + i] = x[i] + (y[i] - x[i]) * f; });
  return [q.keep(P)];
} });
const flipped = (c) => { const n = c.points; return follow(c, Uint32Array.from({ length: n }, (_, i) => n - 1 - i), Uint32Array.of(0, n), [0]); };
gh("Curve/Util/Join Curves", { form: E, run: ([cs, keep]) => {             // ends that meet become one curve. A piece is turned round to fit unless Preserve is on;
  const left = Array.from(cs).map((c, k) => ({ c: need(c), k, turned: false })), near = (p, q) => len(sub(p, q)) < 1e-6, out = [];      // the last piece of a chain in the list keeps its direction (Grasshopper's)
  const turn = (q) => ({ c: flipped(q.c), k: q.k, turned: !q.turned });
  while (left.length) {
    let chain = [left.shift()];
    for (;;) {                                                          // of the pieces that fit at an end, the one that carries on straightest (three at a point: Grasshopper's)
      let best = null;
      for (let i = 0; i < left.length; i++) {
        const q = left[i], c = q.c, first = chain[0].c, last = chain[chain.length - 1].c, s = at(first, 0), e = at(last, last.points - 1), cs0 = at(c, 0), ce = at(c, c.points - 1);
        const te = tangent(last, last.points - 2), ts = tangent(first, 0), a = tangent(c, 0), b = tangent(c, c.points - 2);
        for (const [ok, end, flip, d] of [[near(e, cs0), 1, 0, dot(te, a)], [near(s, ce), 0, 0, dot(ts, b)], [!keep && near(e, ce), 1, 1, -dot(te, b)], [!keep && near(s, cs0), 0, 1, -dot(ts, a)]])
          if (ok && (!best || d > best.d + 1e-9)) best = { i, end, flip, d };
      }
      if (!best) break;
      const q = left.splice(best.i, 1)[0], p = best.flip ? turn(q) : q;
      if (best.end) chain.push(p); else chain.unshift(p);
    }
    if (chain.length > 1 && !keep && chain.reduce((a, b) => (b.k > a.k ? b : a)).turned) chain = chain.reverse().map(turn);
    const last = chain[chain.length - 1].c;
    if (chain.length > 2 && near(at(chain[0].c, 0), at(last, last.points - 1))) {      // a ring: it starts where its two pieces latest in the list meet (Grasshopper's)
      let j = 0, key = -1;
      chain.forEach((q, k) => { const p = chain[(k - 1 + chain.length) % chain.length], v = Math.min(p.k, q.k) * 1e6 + Math.max(p.k, q.k); if (v > key) { key = v; j = k; } });
      chain = chain.slice(j).concat(chain.slice(0, j));
    }
    out.push(chain.map((q) => q.c).reduce((a, b) => joined(a, b)));
  }
  return [out];
} });
