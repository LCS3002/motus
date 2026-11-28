/* motus · Nodes: the rest of the Curve tab. Circles, arcs, ellipses and free curves (NURBS), the frames along a
   curve, and the nodes that read a curve's shape. Ports from Grasshopper (ports.js); every node is checked against
   Grasshopper's own answers (tests/graph/nodes.test.mjs).
   A curve that is not a polyline is one here all the same (curve.js: arcPts, nurbsPts): its corners lie on the
   true curve, never further than a millimetre from it between them. Lengths that a node gives out are those of
   the true curve. A node that makes a curve from a curve keeps the path's data, at the same share of the way along. */
import { gh } from "./kit.js";
import { distances, follow } from "../core/paths.js";
import { add, sub, mul, dot, cross, len, unit, O, X, Y, Z, plane, perp, planeN } from "./vector.js";
import { need, closed, pts, poly, at, tangent, paramAt, through, arcPts, nurbsPts, nurbsLength, nurbsDomain, clampedKnots } from "./curve.js";

const E = "each", CURVE = { type: "curve" }, TAU = 2 * Math.PI;
export const loop = (p) => { p[p.length - 1] = p[0].slice(); return p; };      // a closed curve ends on its first point exactly
const mod = (a) => ((a % TAU) + TAU) % TAU;

/* ---------- circles, arcs, ellipses ---------- */
const circle = (p, r) => poly(loop(arcPts(p, r, 0, TAU)));
gh("Curve/Primitive/Circle", { form: E, run: ([p, r]) => [circle(p, r)] });
gh("Curve/Primitive/Circle CNR", { form: E, run: ([c, n, r]) => [circle(planeN(c, n), r)] });
/** The circle through three points: its plane (the origin in the middle, x towards the first point, turning the way the points go) and radius; null when they lie on a line. */
export function circle3(a, b, c) {
  const u = sub(b, a), v = sub(c, a), n = cross(u, v), n2 = dot(n, n);
  if (n2 < 1e-18 * Math.max(1, dot(u, u) * dot(v, v))) return null;
  const o = add(a, mul(add(mul(cross(n, u), dot(v, v)), mul(cross(v, n), dot(u, u))), 1 / (2 * n2))), x = unit(sub(a, o)), z = unit(n);
  return { p: plane(o, x, cross(z, x)), r: len(sub(a, o)) };
}
export const angleIn = (p, q) => { const d = sub(q, O(p)); return mod(Math.atan2(dot(d, Y(p)), dot(d, X(p)))); };
const straight = (a, c) => { const x = unit(sub(c, a)); return [poly([Array.from(a), Array.from(c)]), plane(Array.from(a), x, unit(perp(x))), Infinity]; };      // no arc: a line, as Grasshopper gives
gh("Curve/Primitive/Circle 3Pt", { form: E, run: ([a, b, c]) => { const k = circle3(a, b, c); if (!k) throw new Error("Points should not be co-linear"); return [circle(k.p, k.r), k.p, k.r]; } });
gh("Curve/Primitive/Arc", { form: E, run: ([p, r, a]) => {
  const sweep = Math.max(-TAU, Math.min(TAU, a[1] - a[0])), full = Math.abs(sweep) >= TAU, q = arcPts(p, r, a[0], a[0] + sweep);
  return [poly(full ? loop(q) : q), Math.abs(r * sweep)];
} });
gh("Curve/Primitive/Arc 3Pt", { form: E, out: { A: CURVE }, run: ([a, b, c]) => {
  const k = circle3(a, b, c);
  if (!k) return straight(a, c);
  const q = arcPts(k.p, k.r, 0, angleIn(k.p, c));
  q[q.length - 1] = Array.from(c);
  return [poly(q), k.p, k.r];
} });
gh("Curve/Primitive/Arc SED", { form: E, out: { A: CURVE }, run: ([s, e, d]) => {      // from S to E, leaving S in the direction D
  const t = unit(d), c = sub(e, s), side = sub(c, mul(t, dot(c, t)));
  if (len(side) < 1e-9 * Math.max(1, len(c))) return straight(s, e);
  const m = unit(side), r = dot(c, c) / (2 * dot(c, m)), o = add(s, mul(m, r)), p = plane(o, mul(m, -1), t), q = arcPts(p, r, 0, angleIn(p, e));
  q[q.length - 1] = Array.from(e);
  return [poly(q), p, r];
} });
gh("Curve/Primitive/Ellipse", { form: E, run: ([p, r1, r2]) => {
  const f = Math.sqrt(Math.abs(r1 * r1 - r2 * r2)), o = O(p), wide = Math.abs(r1) >= Math.abs(r2), ax = wide ? X(p) : Y(p);
  return [poly(loop(arcPts(p, r1, 0, TAU, r2))), add(o, mul(ax, wide ? -f : f)), add(o, mul(ax, wide ? f : -f))];
} });
/** An arc found again in a curve's points: all of them on one circle, in even steps. { p, r, sweep } or null. */
export function arcOf(c) {
  const n = c.points, P = pts(c), shut = closed(c);
  if (n < 4) return null;
  const k = shut ? circle3(P[0], P[Math.floor(n / 3)], P[Math.floor(2 * n / 3)]) : circle3(P[0], P[n >> 1], P[n - 1]);
  if (!k) return null;
  const tol = 1e-4 * Math.max(1, k.r), step = len(sub(P[1], P[0])), z = Z(k.p);
  if (2 * Math.asin(Math.min(1, step / (2 * k.r))) > Math.PI / 16 + 1e-3) return null;                 // a polygon, not a sampled arc
  for (let i = 0; i < n; i++) {
    const d = sub(P[i], O(k.p));
    if (Math.abs(len(d) - k.r) > tol || Math.abs(dot(d, z)) > tol || (i && Math.abs(len(sub(P[i], P[i - 1])) - step) > 2 * tol)) return null;
  }
  return { p: k.p, r: k.r, sweep: shut ? TAU : angleIn(k.p, P[n - 1]) };
}
gh("Curve/Analysis/Deconstruct Arc", { form: E, in: { A: CURVE }, run: ([c]) => {      // the plane's x points at the arc's start: the plane it was made in is not kept
  const a = arcOf(need(c));
  if (!a) throw new Error("The curve is not an arc or a circle");
  return [a.p, a.r, [0, a.sweep]];
} });
gh("Curve/Analysis/Deconstruct Rectangle", { form: E, in: { R: CURVE }, run: ([c]) => {
  const P = pts(need(c));
  if (P.length !== 5 || !closed(c)) throw new Error("The curve is not a rectangle");
  const e = [0, 1, 2, 3].map((i) => sub(P[i + 1], P[i])), w = len(e[0]), h = len(e[1]);
  for (let i = 0; i < 4; i++) if (Math.abs(dot(e[i], e[(i + 1) % 4])) > 1e-6 * Math.max(1e-12, w * h)) throw new Error("The curve is not a rectangle");
  return [plane(mul(add(add(P[0], P[1]), add(P[2], P[3])), 0.25), unit(e[0]), unit(e[1])), [-w / 2, w / 2], [-h / 2, h / 2]];
} });

/* ---------- free curves ---------- */
/** The values of the B-spline pieces that are not nothing at u: [first control point, values (degree + 1)] (The NURBS Book, A2.2). */
function pieces(degree, knots, m, u) {
  let k = degree;
  while (k < m - 1 && knots[k + 1] <= u) k++;
  const N = [1], L = [], R = [];
  for (let j = 1; j <= degree; j++) {
    L[j] = u - knots[k + 1 - j]; R[j] = knots[k + j] - u;
    let saved = 0;
    for (let r = 0; r < j; r++) { const den = R[r + 1] + L[j - r], tmp = den ? N[r] / den : 0; N[r] = saved + R[r + 1] * tmp; saved = L[j - r] * tmp; }
    N[j] = saved;
  }
  return [k - degree, N];
}
/** A x = B for rows of points (B: [x, y, z] a row), by elimination; a matrix that is a band stays one. */
function solve(A, B) {
  const n = A.length;
  let band = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (A[i][j] !== 0) band = Math.max(band, Math.abs(i - j));
  const wide = band > n / 4;                                           // a ring (a closed curve): the whole matrix, with the largest pivot
  for (let c = 0; c < n; c++) {
    const last = wide ? n - 1 : Math.min(n - 1, c + band);
    if (wide) { let best = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[best][c])) best = r; if (best !== c) { [A[c], A[best]] = [A[best], A[c]]; [B[c], B[best]] = [B[best], B[c]]; } }
    if (Math.abs(A[c][c]) < 1e-14) throw new Error("The curve cannot be solved through these points");
    for (let r = c + 1; r <= last; r++) {
      const f = A[r][c] / A[c][c];
      if (!f) continue;
      for (let j = c; j <= (wide ? n - 1 : Math.min(n - 1, c + 2 * band)); j++) A[r][j] -= f * A[c][j];
      B[r] = sub(B[r], mul(B[c], f));
    }
  }
  for (let c = n - 1; c >= 0; c--) {
    let s = B[c];
    for (let j = c + 1; j <= (wide ? n - 1 : Math.min(n - 1, c + 2 * band)); j++) if (A[c][j]) s = sub(s, mul(B[j], A[c][j]));
    B[c] = mul(s, 1 / A[c][c]);
  }
  return B;
}
export const curveOf = (degree, cps, knots) => ({ degree, cp: cps.flat(), weights: null, knots });
/** A free curve as a node gives it out: the curve (a polyline on it), its length, its domain. */
export function sampled(nc, shut) { const q = nurbsPts(nc).pts; return [poly(shut ? loop(q) : q), nurbsLength(nc), nurbsDomain(nc)]; }
const line2 = (a, b, dom) => [poly([Array.from(a), Array.from(b)]), len(sub(b, a)), dom];
/** A closed free curve of a degree round the control points: the first ones again at the end, the knots even. */
function ring(degree, cps) { const all = cps.concat(cps.slice(0, degree)), k = []; for (let i = 0; i < all.length + degree + 1; i++) k.push(i - degree); return curveOf(degree, all, k); }

gh("Curve/Spline/Nurbs Curve", { form: E, run: ([v, d, periodic]) => {
  const P = Array.from(v, (p) => Array.from(p)), n = P.length;
  if (n < 2) throw new Error("Insufficient vertices for a curve");
  if (d < 1) throw new Error("The degree must be one or more");
  const degree = Math.min(d, n - 1);                                   // Grasshopper lowers a degree that the points cannot carry
  if (periodic && degree > 1) return sampled(ring(degree, P), true);
  if (periodic) { const q = P.concat([P[0].slice()]); return [poly(q), distances(poly(q))[n], [0, n]]; }
  if (degree === 1) return [poly(P), distances(poly(P))[n - 1], [0, n - 1]];
  return sampled(curveOf(degree, P, clampedKnots(n, degree)), false);
} });
gh("Curve/Spline/Bezier Span", { form: E, run: ([a, ta, b, tb]) => sampled(curveOf(3, [Array.from(a), add(a, ta), add(b, tb), Array.from(b)], [0, 0, 0, 0, 1, 1, 1, 1]), false) });      // the handles are the tangents as they are, both added: Grasshopper's own
/** The direction the parabola through a, b, c leaves a in (its parameter the length of the chords): how Rhino starts and ends a curve through points. */
function leaving(a, b, c) {
  const h0 = len(sub(b, a)), h1 = len(sub(c, b)), d0 = mul(sub(b, a), 1 / h0), d1 = mul(sub(c, b), 1 / h1);
  return unit(add(d0, mul(sub(d0, d1), h0 / (h0 + h1))));
}
/** A cubic curve through points at the parameters ts (Rhino's: each end leaves as the parabola through its three first points does). */
export function cubicThrough(P, ts, ts0 = null, te0 = null) {      // ts0, te0: the directions the ends leave in, when given
  const n = P.length, knots = [ts[0], ts[0], ts[0], ...ts, ts[n - 1], ts[n - 1], ts[n - 1]], m = n + 2, Q = new Array(m);
  Q[0] = P[0]; Q[m - 1] = P[n - 1];
  Q[1] = add(P[0], mul(ts0 || leaving(P[0], P[1], P[2]), len(sub(P[1], P[0])) / 3));
  Q[m - 2] = add(P[n - 1], mul(te0 || leaving(P[n - 1], P[n - 2], P[n - 3]), len(sub(P[n - 2], P[n - 1])) / 3));
  const k = n - 2, A = Array.from({ length: k }, () => new Array(k).fill(0)), B = [];
  for (let i = 1; i <= k; i++) {
    const [first, N] = pieces(3, knots, m, ts[i]);
    let rhs = P[i];
    N.forEach((w, j) => { const q = first + j; if (q >= 2 && q <= m - 3) A[i - 1][q - 2] += w; else if (w) rhs = sub(rhs, mul(Q[q], w)); });
    B.push(rhs);
  }
  solve(A, B).forEach((q, i) => { Q[i + 2] = q; });
  return curveOf(3, Q, knots);
}
/** A closed cubic curve through points at the parameters ts (one more than points: the last closes the ring). */
function cubicRing(P, ts) {
  const n = P.length, T = ts[n] - ts[0], knots = [];
  for (let j = -3; j <= n + 3; j++) knots.push(j < 0 ? ts[j + n] - T : j > n ? ts[j - n] + T : ts[j]);
  const A = Array.from({ length: n }, () => new Array(n).fill(0)), B = P.map((p) => p.slice());
  for (let i = 0; i < n; i++) { const [first, N] = pieces(3, knots, n + 3, ts[i]); N.forEach((w, j) => { A[i][(first + j) % n] += w; }); }
  const Q = solve(A, B);
  return curveOf(3, Q.concat(Q.slice(0, 3)), knots);
}
export const spacing = (P, kind, shut) => { const ts = [0]; for (let i = 1; i < P.length + (shut ? 1 : 0); i++) { const d = len(sub(P[i % P.length], P[i - 1])); ts.push(ts[i - 1] + (kind === 0 ? 1 : kind === 1 ? d : Math.sqrt(d))); } return ts; };
gh("Curve/Spline/Interpolate", { form: E, run: ([v, d, periodic, kind]) => {
  if (kind < 0 || kind > 2) throw new Error("Valid knot spacing values are 0, 1 and 2");
  const P = Array.from(v, (p) => Array.from(p)).filter((p, i, a) => !i || len(sub(p, a[i - 1])) > 0), n = P.length;
  if (n < 2) throw new Error("Insufficient interpolation points for a curve");
  if (n === 2) return line2(P[0], P[1], [0, len(sub(P[1], P[0]))]);
  if (d === 1) { const q = periodic ? P.concat([P[0].slice()]) : P; return [poly(q), distances(poly(q))[q.length - 1], [0, q.length - 1]]; }
  if (d !== 3) throw new Error("A curve through points is made here with degree 1 or 3 only");
  return periodic ? sampled(cubicRing(P, spacing(P, kind, true)), true) : sampled(cubicThrough(P, spacing(P, kind, false)), false);
} });

/* ---------- a curve made again: Rebuild, Fit, Simplify, Polyline Collapse ---------- */
/** A free curve's points as a path with c's data: each takes it from the same share of the way along c. */
function carried(c, nc, shut) {
  const { pts: q, us } = nurbsPts(nc), [u0, u1] = nurbsDomain(nc), d = distances(c), total = d[c.points - 1];
  if (shut) loop(q);
  return through(c, us.map((u) => paramAt(c, d, total * (u - u0) / (u1 - u0)))).keep(Float32Array.from(q.flat()));
}
gh("Curve/Util/Rebuild Curve", { form: E, run: ([c, deg, count, tangents]) => {      // Rhino's: the curve of that degree and count through points of c, evenly along its length
  need(c);
  const degree = deg === undefined ? 1 : deg, d = distances(c), total = d[c.points - 1], shut = closed(c), spot = (f) => at(c, paramAt(c, d, total * f));
  if (degree < 1) throw new Error("The degree must be one or more");
  if (c.points === 2) return [c];                                      // a line stays a line
  const n = Math.max(count, degree + 1);
  if (shut) {
    const S = Array.from({ length: n }, (_, i) => spot(i / n));
    if (degree === 1) return [through(c, [...S.keys(), n].map((i) => paramAt(c, d, total * i / n)))];
    if (degree !== 3 || n < 3) throw new Error("A closed curve is made again here with degree 1 or 3 only");
    return [carried(c, cubicRing(S, spacing(S, 0, true)), true)];
  }
  const knots = clampedKnots(n, degree), span = n - degree, g = Array.from({ length: n }, (_, i) => { let s = 0; for (let j = 1; j <= degree; j++) s += knots[i + j]; return s / degree; });
  if (degree === 1) return [through(c, g.map((u) => paramAt(c, d, total * u / span)))];
  const A = Array.from({ length: n }, () => new Array(n).fill(0)), B = g.map((u) => spot(u / span));
  g.forEach((u, i) => { const [first, N] = pieces(degree, knots, n, Math.min(u, span)); N.forEach((w, j) => { A[i][first + j] += w; }); });
  const Q = solve(A, B);
  if (tangents && n >= 4) {                                            // the ends leave as c does: the second and the last but one control point onto c's end tangents
    const t0 = tangent(c, 0), t1 = tangent(c, c.points - 1);
    Q[1] = add(Q[0], mul(t0, dot(sub(Q[1], Q[0]), t0)));
    Q[n - 2] = add(Q[n - 1], mul(t1, dot(sub(Q[n - 2], Q[n - 1]), t1)));
  }
  return [carried(c, curveOf(degree, Q, knots), false)];
} });
gh("Curve/Util/Fit Curve", { form: E, run: ([c]) => [need(c)] });      // a fit keeps a curve's kinks, and a path is made of kinks: it stays as it is (Grasshopper answers the same)
gh("Curve/Util/Simplify Curve", { form: E, run: ([c, tol, ang]) => {      // corners that turn less than the angle and lie nearer than the tolerance to the line past them go
  need(c);
  const t = tol === undefined ? 0.001 : tol, a = Math.min(ang === undefined ? Math.PI / 180 : ang, Math.PI / 2 - 1e-9), n = c.points, P = pts(c), keep = [0];      // a right angle or more is never taken out, whatever the angle given (seen in Grasshopper up to 6 radians)
  for (let i = 0; i < n - 1;) {
    let j = i + 1;
    for (let k = i + 2; k < n; k++) {                                   // how far one straight piece from i can reach
      const ab = sub(P[k], P[i]), l = len(ab);
      if (!l) break;
      let ok = true;
      for (let q = i + 1; q < k && ok; q++) {
        const s0 = sub(P[q], P[q - 1]), s1 = sub(P[q + 1], P[q]), l0 = len(s0), l1 = len(s1);
        if (l0 && l1 && Math.acos(Math.min(1, Math.max(-1, dot(s0, s1) / (l0 * l1)))) > a + 1e-12) ok = false;
        if (len(cross(sub(P[q], P[i]), ab)) / l > t + 1e-12) ok = false;
      }
      if (!ok) break;
      j = k;
    }
    keep.push(j); i = j;
  }
  return keep.length === n ? [c, n === 2 ? 1 : 0] : [follow(c, Uint32Array.from(keep), Uint32Array.of(0, keep.length), [0]), 1];      // Grasshopper calls a single segment simplified too
} });
gh("Curve/Util/Polyline Collapse", { form: E, run: ([c, t]) => {      // the shortest segment under t becomes its middle point, again and again; the ends stay where they are
  need(c);
  const P = pts(c), from = P.map((_, i) => i);
  let count = 0;
  for (;;) {
    let s = -1, best = Infinity;
    for (let i = 0; i < P.length - 1; i++) { const l = len(sub(P[i + 1], P[i])); if (l < best) { best = l; s = i; } }
    if (P.length <= 2 || !(best <= t + 1e-6)) break;                 // the points are kept in single precision
    if (s === 0) { P.splice(1, 1); from.splice(1, 1); }
    else if (s === P.length - 2) { P.splice(s, 1); from.splice(s, 1); }
    else { P.splice(s, 2, mul(add(P[s], P[s + 1]), 0.5)); from.splice(s + 1, 1); }
    count++;
  }
  return [count ? follow(c, Uint32Array.from(from), Uint32Array.of(0, from.length), [0]).keep(Float32Array.from(P.flat())) : c, count];
} });

/* ---------- frames ---------- */
/** A direction turned as `from` turns into `to`, the short way (how a frame is carried over a corner without twisting). */
function carry(v, from, to) {
  const a = cross(from, to), s = len(a), c = dot(from, to);
  if (s < 1e-12) return c > 0 ? v : mul(v, -1);
  const k = mul(a, 1 / s);
  return add(add(mul(v, c), mul(cross(k, v), s)), mul(k, dot(k, v) * (1 - c)));
}
const frame = (c, t) => { const T = tangent(c, t); return plane(at(c, t), T, unit(perp(T))); };
const level = (c, t) => { const T = tangent(c, t), h = Math.hypot(T[0], T[1]), x = h > 1e-9 ? [T[0] / h, T[1] / h, 0] : [1, 0, 0]; return plane(at(c, t), x, [-x[1], x[0], 0]); };
/** Rhino's frame square to a direction T, where a curve starts: its x and y. Read from Grasshopper's answers (level, upright and leaning directions). */
function square(T) {
  if (Math.abs(T[2]) < 1e-9) return [[0, 0, 1], cross(T, [0, 0, 1])];
  const x = Math.hypot(T[0], T[1]) < 1e-9 ? [1, 0, 0] : unit(cross(T, [1, 0, 0]));
  return [x, cross(T, x)];
}
// const before = (c, t) => { const k = Math.round(t); return Math.abs(t - k) < 1e-9 && k > 0 ? tangent(c, k - 0.5) : tangent(c, t); };      // on a corner: the segment that arrives
gh("Curve/Analysis/Curve Frame", { form: E, run: ([c, t]) => [frame(need(c), t)] });
gh("Curve/Analysis/Horizontal Frame", { form: E, run: ([c, t]) => [level(need(c), t)] });
// Curve/Analysis/Perp Frame is not made: past a corner of a curve that is not flat, Grasshopper turns its frame by a rule that is not understood yet.
/** The parameters Divide Curve gives. */
function shares(c, n) {
  if (n < 1) throw new Error("The number of segments must be one or more");
  const d = distances(need(c)), total = d[c.points - 1], ts = [];
  for (let i = 0; i <= n - (closed(c) ? 1 : 0); i++) ts.push(paramAt(c, d, total * i / n));
  return ts;
}
gh("Curve/Division/Curve Frames", { form: E, run: ([c, n]) => { const ts = shares(c, n); return [ts.map((t) => frame(c, t)), ts]; } });
gh("Curve/Division/Horizontal Frames", { form: E, run: ([c, n]) => { const ts = shares(c, n); return [ts.map((t) => level(c, t)), ts]; } });
gh("Curve/Division/Perp Frames", { form: E, run: ([c, n, align]) => {      // aligned: the first frame carried along, turning only as the curve turns; else each frame on its own
  const ts = shares(c, n);
  if (!align) return [ts.map((t) => { const T = tangent(c, t), x = unit(perp(T)); return plane(at(c, t), x, cross(T, x)); }), ts];
  let seg = 0, T = tangent(c, 0), [x, y] = square(T);
  return [ts.map((t) => {
    const k = Math.round(t), s = Math.abs(t - k) < 1e-9 && k > 0 ? k - 1 : Math.min(Math.floor(t), c.points - 2);
    for (; seg < s; seg++) { const next = tangent(c, seg + 1); x = carry(x, T, next); y = carry(y, T, next); T = next; }
    return plane(at(c, t), x, y);
  }), ts];
} });

/* ---------- the shape of a curve ---------- */
gh("Curve/Analysis/Curvature", { form: E, run: ([c, t]) => { const p = at(need(c), t), T = tangent(c, t); return [p, [0, 0, 0], poly([sub(p, mul(T, 100)), add(p, mul(T, 100))])]; } });      // a path is straight between its corners: no curvature, and Grasshopper's line where the circle would be
/** The directions a cloud of points lies along: its middle, and the axes of its spread with their sizes, largest first (Jacobi). */
export function spread(P) {
  const n = P.length, m = mul(P.reduce(add, [0, 0, 0]), 1 / n), A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (const p of P) { const d = sub(p, m); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) A[i][j] += d[i] * d[j]; }
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0;
    for (let p = 0; p < 2; p++) for (let q = p + 1; q < 3; q++) {
      off += Math.abs(A[p][q]);
      if (Math.abs(A[p][q]) < 1e-300) continue;
      const th = (A[q][q] - A[p][p]) / (2 * A[p][q]), tt = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), cs = 1 / Math.sqrt(tt * tt + 1), sn = tt * cs;
      for (let k = 0; k < 3; k++) { const a = A[k][p], b = A[k][q]; A[k][p] = cs * a - sn * b; A[k][q] = sn * a + cs * b; }
      for (let k = 0; k < 3; k++) { const a = A[p][k], b = A[q][k]; A[p][k] = cs * a - sn * b; A[q][k] = sn * a + cs * b; }
      for (let k = 0; k < 3; k++) { const a = V[k][p], b = V[k][q]; V[k][p] = cs * a - sn * b; V[k][q] = sn * a + cs * b; }
    }
    if (off < 1e-18) break;
  }
  const order = [0, 1, 2].sort((i, j) => A[j][j] - A[i][i] || j - i);
  return { m, size: order.map((i) => A[i][i]), axis: order.map((i) => [V[0][i], V[1][i], V[2][i]]) };
}
const facing = (v, sign) => { const k = Math.abs(v[2]) > 1e-9 ? 2 : Math.abs(v[0]) > 1e-9 ? 0 : 1; return v[k] * sign < 0 ? mul(v, -1) : v; };
gh("Curve/Primitive/Fit Line", { form: E, run: ([v]) => {      // the line the points lie along best, as long as they reach along it
  const P = Array.from(v, (p) => Array.from(p));
  if (P.length < 2) throw new Error("You need at least two points");
  if (P.length === 2) return [poly(P)];
  const s = spread(P), dir = P.length > 2 ? facing(s.axis[0], Math.abs(s.axis[0][2]) > 1e-9 ? -1 : 1) : unit(sub(P[1], P[0]));      // which way it runs: fitted to Grasshopper's answers (downwards; level: towards +x)
  let lo = Infinity, hi = -Infinity;
  for (const p of P) { const u = dot(sub(p, s.m), dir); lo = Math.min(lo, u); hi = Math.max(hi, u); }
  return [poly([add(s.m, mul(dir, lo)), add(s.m, mul(dir, hi))])];
} });
gh("Curve/Analysis/Planar", { form: E, run: ([c]) => {
  const P = pts(need(c)), n = P.length, x = unit(sub(P[1], P[0]));
  const ring = closed(c) ? P.slice(0, -1) : P, s = spread(ring), nrm = facing(s.axis[2], 1);
  let dev = 0;
  for (const p of P) dev = Math.max(dev, Math.abs(dot(sub(p, s.m), nrm)));
  if (dev > 1e-3) {                                                    // not flat: the plane nearest its corners, as Rhino writes one (its origin the point nearest the world's)
    const px = unit(perp(nrm));
    return [0, plane(mul(nrm, dot(s.m, nrm)), px, cross(nrm, px)), dev];
  }
  let y = null;
  for (let i = 2; i < n && !y; i++) { const d = sub(P[i], P[0]), side = sub(d, mul(x, dot(d, x))); if (len(side) > 1e-9 * Math.max(1, len(d))) y = unit(side); }
  if (y) return [1, plane(P[0], x, y), 0];
  return [1, Math.hypot(x[0], x[1]) < 1e-9 ? plane(P[0], [0, 1, 0], [0, 0, 1]) : plane(P[0], x, unit([-x[1], x[0], 0])), 0];      // a straight line: the plane that holds it and is level across it
} });
