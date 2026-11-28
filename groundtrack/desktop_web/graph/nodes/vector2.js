/* motus · Nodes, package p7. Vector: Grid (Hexagonal, Radial, Rectangular, Square, Triangular, Populate 2D / 3D /
   Geometry), Point (Point Groups, Pull Point, Project Point), Field (Point Charge, Line Charge, Spin Force, Vector Force,
   Break, Merge, Evaluate, Field Line, the four displays). Intersect: Contour, Contour (ex), Plane Region, IsoVist, IsoVist
   Ray, Brep | Line, Brep | Plane (a brep is a mesh here), Trim with Region(s), Region Union / Difference / Intersection,
   Collision Many|Many, Collision One|Many.
   Checked against Rhino 8's Grasshopper: tests/graph/nodes.test.mjs (fixtures/auto_pack_p7.json) and tests/graph/p7.test.mjs
   (fixtures/p7/p7_shapes.json; cases in tests/gh_parity/extra_cases_p7.py). Where a rule could not be learnt from its
   answers, the node does what the documentation says and tests/gh_parity/known_p7.json says where it differs.
   A field is { kind: "field", parts }: each part one charge or force, with its bounds box (or none). */
import { gh } from "./kit.js";
import { PORTS } from "./ports.js";
import { Paths } from "../core/paths.js";
import { Tree, parsePath } from "../core/tree.js";
import { match, itemAt } from "../core/match.js";
import * as MS from "../core/mesh.js";
import { add, sub, mul, dot, cross, len, unit, O, X, Y, Z, planeN } from "./vector.js";
import { poly, pts, closest, piece } from "./curve.js";
import { nearest, section } from "./mesh.js";
import { DotNetRandom } from "./sets.js";

const E = "each", TOL = 1e-3, SMALL = 1e-9;
const isCurve = (v) => v instanceof Paths && v.points >= 2;
const curveOf = (c) => { if (!isCurve(c)) throw new Error("A curve of two points or more is needed"); return c; };
const meshOf = (m) => { if (!MS.isMesh(m)) throw new Error("A mesh is needed"); return m; };
const P3 = (v) => [v[0], v[1], v[2]];
const at2 = (pl, u, v) => [pl[0] + pl[3] * u + pl[6] * v, pl[1] + pl[4] * u + pl[7] * v, pl[2] + pl[5] * u + pl[8] * v];
const ring = (p) => poly([...p, p[0]]);
const tris = (m) => { const o = []; for (let k = 0; k < m.tri.length; k += 3) o.push([P3(m.P.subarray(3 * m.tri[k])), P3(m.P.subarray(3 * m.tri[k + 1])), P3(m.P.subarray(3 * m.tri[k + 2]))]); return o; };
const vtx = (m, i) => [m.P[3 * i], m.P[3 * i + 1], m.P[3 * i + 2]];
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const segs = (c) => { const p = pts(c), o = []; for (let i = 0; i + 1 < p.length; i++) o.push([p[i], p[i + 1]]); return o; };

/* nodes Grasshopper has that ports.js does not (its catalogue says NURBS or later): their ports from gh_components.json */
Object.assign(PORTS, {
  "Intersect/Mathematical/Brep | Line": { guid: "ed0742f9-6647-4d95-9dfd-9ad17080ae9c", nick: "BLX", desc: "Solve intersection events for a Brep and a line.",
    in: [["B", "Brep", "mesh", "item", 0], ["L", "Line", "line", "item", 0]], out: [["C", "Curves", "curve", "list"], ["P", "Points", "point", "list"]] },
  "Intersect/Mathematical/Brep | Plane": { guid: "4fe828e8-fa95-4cc5-9a8c-c33856ecc783", nick: "Sec", desc: "Solve intersection events for a Brep and a plane (otherwise known as section).",
    in: [["B", "Brep", "mesh", "item", 0], ["P", "Plane", "plane", "item", 0, [0, 0, 0, 1, 0, 0, 0, 1, 0]]], out: [["C", "Curves", "curve", "list"], ["P", "Points", "point", "list"]] },
  "Intersect/Physical/Collision Many|Many": { guid: "2168853c-acd8-4a63-9c9b-ecde9e239eae", nick: "ColMM", desc: "Test for many|many collision between objects",
    in: [["C", "Colliders", "geometry", "list", 0]], out: [["C", "Collision", "boolean", "list"], ["I", "Indices", "integer", "list"]] },
  "Intersect/Physical/Collision One|Many": { guid: "bb6c6501-0500-4678-859b-b838348981d1", nick: "ColOM", desc: "Test for one|many collision between objects",
    in: [["C", "Collider", "geometry", "item", 0], ["O", "Obstacles", "geometry", "list", 0]], out: [["C", "Collision", "boolean", "item"], ["I", "Index", "integer", "item"]] },
});

/* ---------- Grid: every run a branch a column, under the run's path ---------- */
const GRID = { C: { tree: true }, P: { tree: true } };
const extents = (...e) => { if (e.some((x) => !(x >= 1))) throw new Error("Grid extents cannot be less than 1."); };
function rectGrid(pl, sx, sy, ex, ey) {
  extents(ex, ey);
  const P = [], C = [];
  for (let i = 0; i <= ex; i++) { const b = []; for (let j = 0; j <= ey; j++) b.push(at2(pl, i * sx, j * sy)); P.push(b); }
  for (let i = 0; i < ex; i++) { const b = []; for (let j = 0; j < ey; j++) b.push(ring([P[i][j], P[i + 1][j], P[i + 1][j + 1], P[i][j + 1]])); C.push(b); }
  return [C, P];
}
gh("Vector/Grid/Square", { form: E, out: GRID, run: ([pl, s, ex, ey]) => rectGrid(pl, s, s, ex, ey) });
gh("Vector/Grid/Rectangular", { form: E, out: GRID, run: ([pl, sx, sy, ex, ey]) => rectGrid(pl, sx, sy, ex, ey) });
gh("Vector/Grid/Hexagonal", { form: E, out: GRID, run: ([pl, s, ex, ey]) => {      // columns 1.5 S apart, every other one up by half a cell
  extents(ex, ey);
  const r3 = Math.sqrt(3), C = [], P = [];
  for (let i = 0; i < ex; i++) {
    const cs = [], ps = [];
    for (let j = 0; j < ey; j++) {
      const u = 1.5 * s * i, v = r3 * s * j + (i % 2 ? r3 / 2 * s : 0), q = [];
      for (let k = 0; k < 6; k++) q.push(at2(pl, u + s * Math.cos(k * Math.PI / 3), v + s * Math.sin(k * Math.PI / 3)));
      ps.push(at2(pl, u, v)); cs.push(ring(q));
    }
    C.push(cs); P.push(ps);
  }
  return [C, P];
} });
gh("Vector/Grid/Triangular", { form: E, out: GRID, run: ([pl, s, ex, ey]) => {     // up and down in turn; the point is the triangle's centre
  extents(ex, ey);
  const h = s * Math.sqrt(3) / 2, C = [], P = [];
  for (let i = 0; i < ex; i++) {
    const cs = [], ps = [];
    for (let j = 0; j < ey; j++) {
      const a = i * s / 2, y = j * h, up = (i + j) % 2 === 0;
      cs.push(ring(up ? [at2(pl, a, y), at2(pl, a + s, y), at2(pl, a + s / 2, y + h)] : [at2(pl, a + s / 2, y), at2(pl, a + s, y + h), at2(pl, a, y + h)]));
      ps.push(at2(pl, a + s / 2, y + (up ? h / 3 : 2 * h / 3)));
    }
    C.push(cs); P.push(ps);
  }
  return [C, P];
} });
gh("Vector/Grid/Radial", { form: E, out: GRID, run: ([pl, s, er, ep]) => {         // rings from the plane's y axis round towards x; ring 0 the centre, repeated
  if (!(ep >= 3)) throw new Error("Grid polar extents cannot be less than 3.");
  if (!(er >= 1)) throw new Error("Grid radial extents cannot be less than 1.");
  const p = (r, k) => { const t = 2 * Math.PI * k / ep; return at2(pl, r * s * Math.sin(t), r * s * Math.cos(t)); }, P = [], C = [];
  for (let r = 0; r <= er; r++) { const b = []; for (let k = 0; k < ep; k++) b.push(p(r, k)); P.push(b); }
  for (let r = 0; r < er; r++) {
    const b = [];
    for (let k = 0; k < ep; k++) { const k1 = (k + 1) % ep; b.push(ring(r === 0 ? [p(0, k), p(1, k), p(1, k1)] : [p(r, k), p(r + 1, k), p(r + 1, k1), p(r, k1)])); }
    C.push(b);
  }
  return [C, P];
} });

/* Populate: Grasshopper's own random numbers (DotNetRandom) for a seed; the first point where the first numbers fall, every
   next one the best of 50 tries: the one furthest from all points so far (given and made). Grasshopper's choice among the
   tries is not quite this one (tests/graph/p7.test.mjs checks counts and that every point lies on the shape). */
function populate(sample, n, seed, given) {
  const r = new DotNetRandom(seed | 0), all = given.map(P3), out = [];
  for (let k = 0; k < n; k++) {
    let best = null, bd = -1;
    for (let c = 0; c < (all.length ? 50 : 1); c++) {
      const p = sample(r);
      let d = Infinity;
      for (const q of all) { const e = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2; if (e < d) d = e; }
      if (d > bd) { bd = d; best = p; }
    }
    out.push(best); all.push(best);
  }
  return out;
}
const HOW_MANY = (n) => { if (!(n >= 0)) throw new Error("The number of points cannot be negative"); return n; };
gh("Vector/Grid/Populate 2D", { form: E, run: ([R, n, s, given]) => {
  const q = pts(curveOf(R)), o = q[0], x = sub(q[1], o), y = sub(q[q.length > 4 ? 3 : 2], o);
  return [populate((r) => { const u = r.next(), v = r.next(); return add(o, add(mul(x, u), mul(y, v))); }, HOW_MANY(n), s, given || [])];
} });
gh("Vector/Grid/Populate 3D", { form: E, run: ([b, n, s, given]) => {
  if (!b || b.length < 15) throw new Error("A box is needed");
  const pl = Array.from(b), d = [pl[9], pl[10], pl[11], pl[12], pl[13], pl[14]];
  return [populate((r) => { const u = d[0] + r.next() * (d[1] - d[0]), v = d[2] + r.next() * (d[3] - d[2]), w = d[4] + r.next() * (d[5] - d[4]); return add(at2(pl, u, v), mul(unit(Z(pl)), w)); }, HOW_MANY(n), s, given || [])];
} });
gh("Vector/Grid/Populate Geometry", { form: E, run: ([g, n, s, given]) => {        // on a mesh: a triangle by its area, then a place in it; on a curve: along its length
  let sample;
  if (MS.isMesh(g)) {
    const T = tris(g), acc = [];
    let A = 0;
    for (const [a, b, c] of T) { A += len(cross(sub(b, a), sub(c, a))) / 2; acc.push(A); }
    if (!(A > 0)) throw new Error("The mesh has no area");
    sample = (r) => {
      const f = r.next() * A, i = Math.max(0, acc.findIndex((x) => x >= f)), [a, b, c] = T[i], u = Math.sqrt(r.next()), v = r.next();
      return add(a, add(mul(sub(b, a), u * (1 - v)), mul(sub(c, a), u * v)));
    };
  } else if (isCurve(g)) {
    const q = pts(g), d = [0];
    for (let i = 1; i < q.length; i++) d.push(d[i - 1] + len(sub(q[i], q[i - 1])));
    const L = d[d.length - 1];
    sample = (r) => {
      const l = r.next() * L;
      let i = 1;
      while (i < d.length - 1 && d[i] < l) i++;
      const t = d[i] > d[i - 1] ? (l - d[i - 1]) / (d[i] - d[i - 1]) : 0;
      return add(q[i - 1], mul(sub(q[i], q[i - 1]), t));
    };
  } else throw new Error("A mesh or a curve is needed");
  return [populate(sample, HOW_MANY(n), s, given || [])];
} });

/* ---------- Point ---------- */
/** Groups of points closer than d to one of the group (each point with itself at least); the highest numbers first. */
function groups(q, d) {
  const up = q.map((_, i) => i), top = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let i = 0; i < q.length; i++) for (let j = i + 1; j < q.length; j++) if (len(sub(q[i], q[j])) <= d + SMALL) { const a = top(i), b = top(j); if (a !== b) up[Math.min(a, b)] = Math.max(a, b); }
  const by = new Map();
  for (let i = q.length - 1; i >= 0; i--) { const r = top(i); if (!by.has(r)) by.set(r, []); by.get(r).push(i); }
  return [...by.values()];
}
gh("Vector/Point/Point Groups", { form: "tree", out: { G: { tree: true }, I: { tree: true } }, run: ([P, D]) => {      // branches {the points' path; group}
  if (!P || !P.count || !D || !D.count) return [null, null];
  const ins = [{ tree: P, access: "list" }, { tree: D, access: "item" }], plan = match(ins);
  if (plan.fail !== undefined) return [null, null];
  const G = new Map(), I = new Map(), V = P.values;
  for (let m = 0; m < plan.n; m++) {
    const b = plan.pick[0][m], a = P.shape.offsets[b], q = [];
    for (let i = 0; i < P.shape.size(b); i++) q.push([V[3 * (a + i)], V[3 * (a + i) + 1], V[3 * (a + i) + 2]]);
    for (let r = 0; r < plan.runs[m]; r++) {
      groups(q, D.values[itemAt(plan, ins, 1, m, r)]).forEach((g, k) => {
        const key = plan.paths[m].concat(k).join(";");
        if (!G.has(key)) { G.set(key, []); I.set(key, []); }
        for (const i of g) { G.get(key).push(...q[i]); I.get(key).push(i); }
      });
    }
  }
  const rows = (M) => [...M].map(([k, v]) => [parsePath("{" + k + "}"), v]);
  return [Tree.from(rows(G), 3, Float32Array), Tree.from(rows(I), 1, Int32Array)];
} });
/** The nearest point of one thing to p: { p, d } (a curve, a mesh or a point), or null. */
function nearOf(g, p) {
  if (isCurve(g)) { const c = closest(g, p); return { p: c.p, d: c.d }; }
  if (MS.isMesh(g) && g.tri.length) { const r = nearest(g, p); return { p: r.p, d: r.d }; }
  if (g && g.length === 3 && typeof g[0] === "number") { const q = P3(g); return { p: q, d: len(sub(p, q)) }; }
  return null;
}
gh("Vector/Point/Pull Point", { form: E, run: ([p, G]) => {                     // the nearest of all; of two as near, the first
  let best = null, bi = -1;
  (G || []).forEach((g, i) => { const h = nearOf(g, p); if (h && (!best || h.d < best.d - SMALL)) { best = h; bi = i; } });
  return best ? [best.p, best.d, bi] : [null, null, null];
} });

/** Möller and Trumbore: how far along the unit ray (p, u) it meets the triangle, or null. */
function rayTri(p, u, a, b, c) {
  const e1 = sub(b, a), e2 = sub(c, a), h = cross(u, e2), det = dot(e1, h);
  if (Math.abs(det) < 1e-14) return null;
  const s = sub(p, a), x = dot(s, h) / det;
  if (x < -SMALL || x > 1 + SMALL) return null;
  const q = cross(s, e1), y = dot(u, q) / det;
  if (y < -SMALL || x + y > 1 + SMALL) return null;
  return dot(e2, q) / det;
}
/** Where segments (p1, q1) and (p2, q2) come closest: { s, t, d } (0-1 along each), and when they lie on one line,
    over: [from, to] along the first. */
function segSeg(p1, q1, p2, q2) {
  const d1 = sub(q1, p1), d2 = sub(q2, p2), r = sub(p1, p2), a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r);
  if (a < 1e-24 || e < 1e-24) {
    const s = a < 1e-24 ? 0 : clamp01(-dot(d1, r) / a), t = e < 1e-24 ? 0 : clamp01((dot(d2, sub(add(p1, mul(d1, s)), p2))) / e);
    return { s, t, d: len(sub(add(p1, mul(d1, s)), add(p2, mul(d2, t)))) };
  }
  const b = dot(d1, d2), c = dot(d1, r), den = a * e - b * b;
  if (den <= 1e-12 * a * e) {                                         // side by side
    const off = len(sub(r, mul(d1, dot(r, d1) / a)));
    const s0 = dot(sub(p2, p1), d1) / a, s1 = dot(sub(q2, p1), d1) / a, lo = Math.max(0, Math.min(s0, s1)), hi = Math.min(1, Math.max(s0, s1));
    if (lo <= hi + SMALL) { const s = Math.min(lo, 1), t = clamp01(dot(sub(add(p1, mul(d1, s)), p2), d2) / e); return { s, t, d: off, over: hi - lo > SMALL ? [lo, hi] : null }; }
    const s = s0 > 1 || s1 > 1 ? 1 : 0, t = clamp01(dot(sub(add(p1, mul(d1, s)), p2), d2) / e);
    return { s, t, d: len(sub(add(p1, mul(d1, s)), add(p2, mul(d2, t)))) };
  }
  let s = clamp01((b * f - c * e) / den), t = (b * s + f) / e;
  if (t < 0) { t = 0; s = clamp01(-c / a); } else if (t > 1) { t = 1; s = clamp01((b - c) / a); }
  return { s, t, d: len(sub(add(p1, mul(d1, s)), add(p2, mul(d2, t)))) };
}
/** The first place along the ray (p, unit u), up to `far`, where it meets g: { t, over } or null. */
function rayHit(g, p, u, far) {
  let best = null;
  const take = (t, over = false) => { if (t >= -SMALL && t <= far + SMALL && (!best || t < best.t)) best = { t: Math.max(0, t), over }; };
  if (MS.isMesh(g)) { for (const [a, b, c] of tris(g)) { const t = rayTri(p, u, a, b, c); if (t !== null) take(t); } }
  else if (isCurve(g)) {
    const q = add(p, mul(u, far));
    for (const [a, b] of segs(g)) { const h = segSeg(p, q, a, b); if (h.d <= TOL) take((h.over ? h.over[0] : h.s) * far, !!h.over); }
  } else if (g && g.length === 3 && typeof g[0] === "number") { const t = dot(sub(P3(g), p), u); if (len(sub(P3(g), add(p, mul(u, t)))) <= TOL) take(t); }
  return best;
}
gh("Vector/Point/Project Point", { form: E, run: ([p, d, G]) => {               // along the direction only; the nearest; of two as near, the last
  const u = unit(d);
  if (!len(u)) throw new Error("The direction has no length");
  let best = Infinity, bi = -1;
  (G || []).forEach((g, i) => { const h = rayHit(g, p, u, 1e7); if (h && h.t <= best + SMALL) { best = h.t; bi = i; } });
  return bi < 0 ? [null, -1] : [add(p, mul(u, best)), bi];
} });

/* ---------- Field ---------- */
const field = (parts) => ({ kind: "field", parts });
const needField = (f) => { if (!f || f.kind !== "field") throw new Error("A field is needed"); return f; };
const bounds = (b) => (b && b.length >= 15 ? Array.from(b) : null);
function inside(b, x) {                                              // within a box (its sides count as in)
  const d = sub(x, O(b)), u = dot(d, unit(X(b))), v = dot(d, unit(Y(b))), w = dot(d, unit(Z(b)));
  return u >= b[9] - SMALL && u <= b[10] + SMALL && v >= b[11] - SMALL && v <= b[12] + SMALL && w >= b[13] - SMALL && w <= b[14] + SMALL;
}
/** One part's vector at x (Grasshopper's formulas, read from its answers). */
function partAt(q, x) {
  if (q.box && !inside(q.box, x)) return [0, 0, 0];
  if (q.type === "point") { const r = sub(x, q.p), d = len(r); return d < 1e-12 ? [0, 0, 0] : mul(r, q.C / Math.pow(d, q.D + 1)); }
  if (q.type === "vector") return q.v.slice();
  if (q.type === "line") {                                           // the field of a charged segment: its two ends' terms
    const ab = sub(q.b, q.a), L = len(ab);
    if (L < 1e-12) return [0, 0, 0];
    const d = mul(ab, 1 / L), xa = sub(x, q.a), t0 = dot(xa, d), rho = sub(xa, mul(d, t0)), r2 = dot(rho, rho), ra = len(xa), rb = len(sub(x, q.b));
    if (ra < 1e-12 || rb < 1e-12 || r2 < 1e-24 && t0 >= 0 && t0 <= L) return [0, 0, 0];
    const along = mul(d, 1 / rb - 1 / ra), across = r2 < 1e-24 ? [0, 0, 0] : mul(rho, (t0 / ra - (t0 - L) / rb) / r2);
    return mul(add(along, across), q.C / L);
  }
  if (q.type === "spin") {                                           // round the plane's axis, weaker by half every R / D away
    const r = sub(x, O(q.pl)), n = unit(Z(q.pl)), dist = len(r), flat = sub(r, mul(n, dot(r, n))), dir = unit(cross(n, flat));
    if (dist < 1e-12 || !len(dir)) return [0, 0, 0];
    return mul(dir, Math.sign(q.S) * Math.abs(q.S) * Math.pow(0.5, dist * q.D / q.R));
  }
  return [0, 0, 0];
}
const fieldAt = (f, x) => { let t = [0, 0, 0]; for (const q of f.parts) t = add(t, partAt(q, x)); return t; };
const ends = (l) => { const q = pts(curveOf(l)); return [q[0], q[q.length - 1]]; };
gh("Vector/Field/Point Charge", { form: E, run: ([p, C, D, B]) => [field([{ type: "point", p: P3(p), C, D, box: bounds(B) }])] });
gh("Vector/Field/Line Charge", { form: E, run: ([l, C, B]) => { const [a, b] = ends(l); return [field([{ type: "line", a, b, C, box: bounds(B) }])]; } });
gh("Vector/Field/Spin Force", { form: E, run: ([pl, S, R, D, B]) => [field([{ type: "spin", pl: Array.from(pl), S, R, D, box: bounds(B) }])] });
gh("Vector/Field/Vector Force", { form: E, run: ([l, B]) => { const [a, b] = ends(l); return [field([{ type: "vector", v: sub(b, a), box: bounds(B) }])]; } });
gh("Vector/Field/Merge Fields", { form: E, run: ([fs]) => [field((fs || []).filter((f) => f && f.kind === "field").flatMap((f) => f.parts))] });
gh("Vector/Field/Break Field", { form: E, run: ([f]) => [needField(f).parts.map((q) => field([q]))] });
gh("Vector/Field/Evaluate Field", { form: E, run: ([f, p]) => { const t = fieldAt(needField(f), p); return [t, len(t)]; } });

/* Field Line: from the point along the field, N points (two at least). Every step starts at the last step's size h (the first
   at 1) and is halved till the step is no longer than 3 A; a step longer than 1.5 A makes the next h 0.9 of it, one shorter
   than A / 2 1.25 times it. The line ends
   where the field is nothing or turns back (a sink passed). Methods 1 Euler, 2 Heun, 4 Runge-Kutta as Grasshopper; 3
   (Grasshopper's default) is its own scheme, not learnt: Bogacki-Shampine's third order here. */
const SCHEMES = {
  1: (f, x, h) => mul(fieldAt(f, x), h),
  2: (f, x, h) => { const a = fieldAt(f, x), b = fieldAt(f, add(x, mul(a, h))); return mul(add(a, b), h / 2); },
  3: (f, x, h) => { const a = fieldAt(f, x), b = fieldAt(f, add(x, mul(a, h / 2))), c = fieldAt(f, add(x, mul(b, 0.75 * h))); return mul(add(add(mul(a, 2 / 9), mul(b, 1 / 3)), mul(c, 4 / 9)), h); },
  4: (f, x, h) => {
    const a = fieldAt(f, x), b = fieldAt(f, add(x, mul(a, h / 2))), c = fieldAt(f, add(x, mul(b, h / 2))), d = fieldAt(f, add(x, mul(c, h)));
    return mul(add(add(a, mul(b, 2)), add(mul(c, 2), d)), h / 6);
  },
};
gh("Vector/Field/Field Line", { form: E, run: ([f, p, n, A, M]) => {
  needField(f);
  const step = SCHEMES[M];
  if (!step) throw new Error("Invalid solver type");
  if (!(n >= 1)) return [null];
  let x = P3(p), h = 1, last = null;
  const out = [x];
  for (let k = 1; k < Math.max(n, 2); k++) {
    let s = step(f, x, h);
    for (let g = 0; len(s) > 3 * A && g < 80; g++) { h /= 2; s = step(f, x, h); }
    if (!(len(s) > 1e-12) || (last && dot(s, last) < 0)) break;
    x = add(x, s); out.push(x); last = s;
    if (len(s) > 1.5 * A) h *= 0.9; else if (len(s) < 0.5 * A) h *= 1.25;
  }
  if (out.length < 2) throw new Error("Field line could not be solved");
  return [poly(out)];
} });

/* The displays: a mesh over the rectangle, (round(√N), two at least) cells a side, a colour a vertex. */
function sheet(S, n, colour) {
  const q = pts(curveOf(S)), o = q[0], ax = sub(q[1], o), ay = sub(q[q.length > 4 ? 3 : 2], o), k = Math.max(2, Math.round(Math.sqrt(Math.max(0, n)))) + 1, P = [], C = [], fs = [];
  for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) { const v = add(o, add(mul(ax, i / (k - 1)), mul(ay, j / (k - 1)))); P.push(...v); C.push(...colour(v, unit(cross(ax, ay))).slice(0, 3)); }
  for (let j = 0; j + 1 < k; j++) for (let i = 0; i + 1 < k; i++) { const a = j * k + i; fs.push([a, a + 1, a + k + 1, a + k]); }
  return MS.fromFaces(P, fs, Uint8Array.from(C));
}
gh("Vector/Field/Direction Display", { form: E, run: ([f, S, n]) => {            // the field's direction as red, green and blue
  needField(f);
  return [sheet(S, n, (v) => { const t = unit(fieldAt(f, v)); return len(t) ? [Math.trunc(127 * (t[0] + 1)), Math.trunc(127 * (t[1] + 1)), Math.trunc(127 * (t[2] + 1)), 255] : [0, 0, 0, 255]; })];
} });
gh("Vector/Field/Perpendicular Display", { form: E, run: ([f, S, n, cp, cm]) => {  // how far the field leaves the rectangle's plane: C- below, C+ above
  needField(f);
  const hi = cp ? Array.from(cp) : [255, 255, 255, 255], lo = cm ? Array.from(cm) : [0, 0, 0, 255];
  return [sheet(S, n, (v, nor) => { const t = unit(fieldAt(f, v)), w = Math.sin(Math.PI / 4 * (1 + dot(t, nor))) ** 2; return lo.map((c, i) => Math.round(c + (hi[i] - c) * w)); })];
} });
/* Scalar Display: the field's strength on Grasshopper's colours, as sampled from its answers (by the tenth power). */
const STRENGTH = [[0.1, [230, 140, 0]], [0.5, [218, 154, 0]], [1, [200, 175, 0]], [2, [198, 176, 0]], [5, [179, 185, 0]], [10, [150, 200, 0]], [100, [100, 220, 25]]];
function strength(s) {
  if (!(s > 0)) return [0, 0, 0, 255];
  const l = Math.log10(s);
  if (l <= -1) return [...STRENGTH[0][1], 255];
  for (let i = 1; i < STRENGTH.length; i++) {
    const a = Math.log10(STRENGTH[i - 1][0]), b = Math.log10(STRENGTH[i][0]);
    if (l <= b) { const t = (l - a) / (b - a); return [...STRENGTH[i][1].map((c, k) => Math.round(STRENGTH[i - 1][1][k] + (c - STRENGTH[i - 1][1][k]) * t)), 255]; }
  }
  return [...STRENGTH[STRENGTH.length - 1][1], 255];
}
gh("Vector/Field/Scalar Display", { form: E, run: ([f, S, n]) => { needField(f); return [sheet(S, n, (v) => strength(len(fieldAt(f, v))))]; } });
gh("Vector/Field/Tensor Display", { form: E, run: ([f]) => { needField(f); return []; } });     // Grasshopper draws it and gives nothing out

/* ---------- Intersect/Mathematical ---------- */
/** A polyline without the points that lie on a straight line between their two neighbours (a closed one: its seam too). */
function straight(c) {
  let q = pts(c);
  const shut = q.length > 3 && len(sub(q[0], q[q.length - 1])) < SMALL, on = (a, b, x) => len(cross(sub(b, a), sub(x, a))) <= 1e-9 * Math.max(1, len(sub(b, a)) ** 2);
  if (shut) q = q.slice(0, -1);
  const keep = q.filter((x, i) => (!shut && (i === 0 || i === q.length - 1)) || !on(q[(i - 1 + q.length) % q.length], q[(i + 1) % q.length], x));
  return poly(shut ? [...keep, keep[0]] : keep);
}
const sectionOf = (m, pl) => section(meshOf(m), pl).map(straight);
const LEVELS = { C: { tree: true, last: true } };                  // branches {the mesh's run; level}
const contour = (m, o, z, hs) => hs.map((h) => sectionOf(m, planeN(add(o, mul(z, h)), z)));
gh("Intersect/Mathematical/Contour", { form: E, out: LEVELS, run: ([m, p, n, d]) => {     // from the lowest step upward, as Curve Contour; Grasshopper could not answer it headless
  if (!(d > 0)) throw new Error("The distance must be more than nothing");
  const z = unit(n), h = [];
  meshOf(m);
  for (let j = 0; j < m.P.length; j += 3) h.push((m.P[j] - p[0]) * z[0] + (m.P[j + 1] - p[1]) * z[1] + (m.P[j + 2] - p[2]) * z[2]);
  const top = Math.max(...h), hs = [];
  let k = Math.ceil(Math.min(...h) / d - 1e-9);
  do hs.push(k * d); while (++k * d < top - 1e-9 && hs.length < 1e5);
  return [contour(m, P3(p), z, hs)];
} });
gh("Intersect/Mathematical/Contour (ex)", { form: E, out: LEVELS, run: ([m, pl, offs, ds]) => {      // the offsets as given, else the distances added up
  let hs = offs && offs.length ? Array.from(offs) : null;
  if (!hs) {
    if (!ds || !ds.length) throw new Error("You either have to specify Distances or Offsets");
    let s = 0; hs = Array.from(ds, (x) => (s += x));
  }
  return [contour(meshOf(m), O(pl), unit(Z(pl)), hs)];
} });
gh("Intersect/Mathematical/Brep | Plane", { form: E, run: ([m, pl]) => [sectionOf(m, pl), []] });
gh("Intersect/Mathematical/Brep | Line", { form: E, run: ([m, l]) => {           // the line runs on past its ends; where it lies in a face, that stretch
  meshOf(m);
  const [a, b] = ends(l), u = unit(sub(b, a)), runs = [], hits = [];
  if (!len(u)) throw new Error("The line has no length");
  for (const f of MS.faces(m)) {
    const V = f.map((i) => vtx(m, i)), n = unit(cross(sub(V[1], V[0]), sub(V[V.length - 1], V[0]))), e1 = unit(sub(V[1], V[0])), e2 = cross(n, e1);
    if (!len(n)) continue;
    const loc = (x) => [dot(sub(x, V[0]), e1), dot(sub(x, V[0]), e2)], Q = V.map(loc), off = dot(sub(a, V[0]), n), along = dot(u, n);
    if (Math.abs(along) < 1e-12) {                                   // in the face's plane: the stretch inside it
      if (Math.abs(off) > TOL) continue;
      let lo = -Infinity, hi = Infinity;
      const a2 = loc(a), u2 = [dot(u, e1), dot(u, e2)], turn = Math.sign(area2(Q)) || 1;
      for (let i = 0; i < Q.length; i++) {
        const p = Q[i], q = Q[(i + 1) % Q.length], w = [-(q[1] - p[1]) * turn, (q[0] - p[0]) * turn], s = w[0] * (a2[0] - p[0]) + w[1] * (a2[1] - p[1]), r = w[0] * u2[0] + w[1] * u2[1];
        if (Math.abs(r) < 1e-15) { if (s < -TOL * Math.hypot(...w)) lo = Infinity; continue; }
        const t = -s / r;
        if (r > 0) lo = Math.max(lo, t); else hi = Math.min(hi, t);
      }
      if (hi - lo > TOL) runs.push([lo, hi]);
      continue;
    }
    const t = -off / along, x = add(a, mul(u, t));
    if (inPoly(Q, loc(x), TOL)) hits.push(t);
  }
  runs.sort((p, q) => p[0] - q[0]);
  const joined = [];
  for (const r of runs) { const j = joined[joined.length - 1]; if (j && r[0] <= j[1] + TOL) j[1] = Math.max(j[1], r[1]); else joined.push(r.slice()); }
  const ps = [];
  for (const t of hits) if (!joined.some(([lo, hi]) => t >= lo - TOL && t <= hi + TOL) && !ps.some((s) => Math.abs(s - t) < TOL)) ps.push(t);
  return [joined.map(([lo, hi]) => poly([add(a, mul(u, lo)), add(a, mul(u, hi))])), ps.map((t) => add(a, mul(u, t)))];
} });

/* Plane Region: the bounding planes cut P in lines; the region is the side of every line that holds P's origin, cut out of a
   square round the origin as large as the furthest crossing of two lines (10 at least), the lines taken in their order. */
gh("Intersect/Mathematical/Plane Region", { form: E, run: ([pl, B]) => {
  const o = O(pl), x = unit(X(pl)), y = unit(Y(pl)), z = cross(x, y), L = [];
  for (const b of B || []) {
    const n = unit(Z(b)), a = dot(x, n), c = dot(y, n);
    if (Math.hypot(a, c) < 1e-9) continue;                           // parallel to P: no line
    L.push([a, c, dot(sub(O(b), o), n)]);
  }
  let far = 10, crossings = 0;
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
    const [a1, b1, c1] = L[i], [a2, b2, c2] = L[j], den = a1 * b2 - a2 * b1;
    if (Math.abs(den) < 1e-12) continue;
    crossings++; far = Math.max(far, Math.hypot((c1 * b2 - c2 * b1) / den, (a1 * c2 - a2 * c1) / den));
  }
  if (crossings < 3) throw new Error("At least 3 valid intersections are needed to create a planar region");
  let q = [[-far, -far], [far, -far], [far, far], [-far, far]];
  for (const [a, b, c] of L) {
    const side = c >= 0 ? 1 : -1, inn = (p) => side * (c - a * p[0] - b * p[1]) >= -1e-12, out = [];
    for (let i = 0; i < q.length; i++) {
      const S = q[i], T = q[(i + 1) % q.length], s = inn(S), t = inn(T);
      if (s) out.push(S);
      if (s !== t) { const fs = c - a * S[0] - b * S[1], ft = c - a * T[0] - b * T[1], k = fs / (fs - ft); out.push([S[0] + (T[0] - S[0]) * k, S[1] + (T[1] - S[1]) * k]); }
    }
    q = out;
    if (q.length < 3) throw new Error("The planes leave no region");
  }
  return [ring(q.map(([u, v]) => add(o, add(mul(x, u), mul(y, v)))))];
} });

/* IsoVist: rays from the plane's origin, evenly round from its x axis towards y, each to the nearest obstacle or to R.
   Where a ray starts on an obstacle Grasshopper stops with an error: so does this run. One that runs along an obstacle
   meets it where that stretch begins. */
function look(o, u, R, obs) {
  let best = null;
  (obs || []).forEach((g, i) => {
    if (isCurve(g) && segs(g).some(([a, b]) => segSeg(o, o, a, b).d <= TOL)) throw new Error("A ray starts on an obstacle");
    const h = rayHit(g, o, u, R);
    if (!h) return;
    if (!best || h.t < best.t - SMALL) best = { t: h.t, i };
  });
  return best ? [add(o, mul(u, best.t)), best.t, best.i] : [add(o, mul(u, R)), R, -1];
}
gh("Intersect/Mathematical/IsoVist", { form: E, run: ([pl, n, R, obs]) => {
  if (!(n >= 1)) throw new Error("Sample count must be one or higher");
  const o = O(pl), x = unit(X(pl)), y = unit(Y(pl)), P = [], D = [], I = [];
  for (let k = 0; k < n; k++) { const a = 2 * Math.PI * k / n, [p, d, i] = look(o, add(mul(x, Math.cos(a)), mul(y, Math.sin(a))), R, obs); P.push(p); D.push(d); I.push(i); }
  return [P, D, I];
} });
gh("Intersect/Mathematical/IsoVist Ray", { form: E, run: ([s, R, obs]) => { const [a, b] = ends(s), u = unit(sub(b, a)); if (!len(u)) throw new Error("The ray has no length"); return look(a, u, R, obs); } });

/* ---------- Regions: closed curves in a plane, as polygons (own clipping: every edge cut where any other meets it, the
   pieces kept that have the answer's inside on one side only, then joined round, inside on the left) ---------- */
const area2 = (q) => { let s = 0; for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
function inPoly(q, p, tol = 0) {                                    // even-odd; within tol of an edge counts as in
  let c = false;
  for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
    const a = q[i], b = q[j], ab = [b[0] - a[0], b[1] - a[1]], l2 = ab[0] * ab[0] + ab[1] * ab[1];
    if (tol > 0) { const t = l2 > 0 ? clamp01(((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1]) / l2) : 0; if (Math.hypot(p[0] - a[0] - ab[0] * t, p[1] - a[1] - ab[1] * t) <= tol) return true; }
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < a[0] + (p[1] - a[1]) / (b[1] - a[1]) * (b[0] - a[0])) c = !c;
  }
  return c;
}
/** The plane the regions lie in: P, else the first closed curve's own (Newell's normal), with x and y of unit length. */
function frame(curves, P) {
  if (P) { const x = unit(X(P)), z = unit(cross(x, Y(P))); return [O(P), x, cross(z, x)]; }
  const q = pts(curves[0]);
  let n = [0, 0, 0];
  for (let i = 0; i + 1 < q.length; i++) { const a = q[i], b = q[i + 1]; n = add(n, [(a[1] - b[1]) * (a[2] + b[2]), (a[2] - b[2]) * (a[0] + b[0]), (a[0] - b[0]) * (a[1] + b[1])]); }
  if (len(n) < 1e-12) n = [0, 0, 1];
  if (dot(n, [0, 0, 1]) < 0 || (Math.abs(n[2]) < 1e-12 && dot(n, [1, 1, 1]) < 0)) n = mul(n, -1);
  const pl = planeN(q[0], n);
  return [O(pl), X(pl), Y(pl)];
}
const closedOf = (c) => { const q = pts(curveOf(c)); if (q.length < 4 || len(sub(q[0], q[q.length - 1])) > TOL) throw new Error("A region must be a closed curve"); return c; };
const flat = ([o, x, y]) => (p) => [dot(sub(p, o), x), dot(sub(p, o), y)];
const lift = ([o, x, y]) => ([u, v]) => add(o, add(mul(x, u), mul(y, v)));
const polygon = (c, to2) => { const q = pts(closedOf(c)).map(to2); q.pop(); return q; };
/** Where 2D segments pq and rs meet: [[t, u], ...] (0-1 along each; where they run along each other, the ends of that stretch). */
function cut2(p, q, r, s, eps) {
  const d1 = [q[0] - p[0], q[1] - p[1]], d2 = [s[0] - r[0], s[1] - r[1]], w = [r[0] - p[0], r[1] - p[1]], den = d1[0] * d2[1] - d1[1] * d2[0];
  const l1 = Math.hypot(...d1), l2 = Math.hypot(...d2);
  if (!l1 || !l2) return [];
  if (Math.abs(den) > 1e-12 * l1 * l2) {
    const t = (w[0] * d2[1] - w[1] * d2[0]) / den, u = (w[0] * d1[1] - w[1] * d1[0]) / den, et = eps / l1, eu = eps / l2;
    return t >= -et && t <= 1 + et && u >= -eu && u <= 1 + eu ? [[clamp01(t), clamp01(u)]] : [];
  }
  if (Math.abs(w[0] * d1[1] - w[1] * d1[0]) / l1 > eps) return [];  // side by side, apart
  const on1 = (x) => ((x[0] - p[0]) * d1[0] + (x[1] - p[1]) * d1[1]) / (l1 * l1), on2 = (x) => ((x[0] - r[0]) * d2[0] + (x[1] - r[1]) * d2[1]) / (l2 * l2), out = [];
  const add2 = (t, u) => { if (t >= -eps / l1 && t <= 1 + eps / l1 && u >= -eps / l2 && u <= 1 + eps / l2) out.push([clamp01(t), clamp01(u)]); };
  add2(on1(r), 0); add2(on1(s), 1); add2(0, on2(p)); add2(1, on2(q));
  return out;
}
/** The regions' polygons A and B (lists of rings, 2D) put together by `keep(inA, inB, p)`: rings, inside on the left. Where
    two rings of the answer touch at a corner, each goes on the way that turns furthest right (they stay apart). */
function overlay(A, B, keep) {
  const rings = [...A, ...B], edges = [];
  let size = 1;
  for (const r of rings) for (const p of r) size = Math.max(size, Math.abs(p[0]), Math.abs(p[1]));
  const eps = 1e-9 * size;
  for (const r of rings) for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; if (Math.hypot(q[0] - p[0], q[1] - p[1]) > eps) edges.push({ p, q, ts: [0, 1] }); }
  for (let i = 0; i < edges.length; i++) for (let j = i + 1; j < edges.length; j++) for (const [t, u] of cut2(edges[i].p, edges[i].q, edges[j].p, edges[j].q, eps)) { edges[i].ts.push(t); edges[j].ts.push(u); }
  const V = [], id = (p) => { for (let k = 0; k < V.length; k++) if (Math.abs(V[k][0] - p[0]) <= eps && Math.abs(V[k][1] - p[1]) <= eps) return k; V.push(p); return V.length - 1; };
  const seen = new Set(), pieces = [];
  for (const e of edges) {
    const ts = [...new Set(e.ts)].sort((a, b) => a - b), at = (t) => [e.p[0] + (e.q[0] - e.p[0]) * t, e.p[1] + (e.q[1] - e.p[1]) * t];
    for (let k = 0; k + 1 < ts.length; k++) {
      const a = id(at(ts[k])), b = id(at(ts[k + 1])), key = Math.min(a, b) + "," + Math.max(a, b);
      if (a === b || seen.has(key)) continue;
      seen.add(key); pieces.push([a, b]);
    }
  }
  const ins = (p) => keep(A.map((r) => inPoly(r, p)), B.map((r) => inPoly(r, p))), out = new Map(), kept = [];
  for (const [a, b] of pieces) {
    const p = V[a], q = V[b], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], l = Math.hypot(q[0] - p[0], q[1] - p[1]), n = [-(q[1] - p[1]) / l, (q[0] - p[0]) / l], d = Math.max(eps * 10, l * 1e-6);
    const left = ins([m[0] + n[0] * d, m[1] + n[1] * d]), right = ins([m[0] - n[0] * d, m[1] - n[1] * d]);
    if (left === right) continue;
    const e = left ? [a, b] : [b, a];
    kept.push(e);
    if (!out.has(e[0])) out.set(e[0], []);
    out.get(e[0]).push(e);
  }
  const used = new Set(), res = [];
  for (const e0 of kept) {
    if (used.has(e0)) continue;
    const loop = [e0[0]];
    let e = e0;
    used.add(e);
    for (let g = 0; g < kept.length && e[1] !== e0[0]; g++) {
      const din = [V[e[1]][0] - V[e[0]][0], V[e[1]][1] - V[e[0]][1]];
      let best = null, ba = Infinity;
      for (const f of out.get(e[1]) || []) {
        if (used.has(f)) continue;
        const dout = [V[f[1]][0] - V[f[0]][0], V[f[1]][1] - V[f[0]][1]], ang = Math.atan2(din[0] * dout[1] - din[1] * dout[0], din[0] * dout[0] + din[1] * dout[1]);
        if (ang < ba) { ba = ang; best = f; }
      }
      if (!best) break;
      loop.push(e[1]); used.add(best); e = best;
    }
    if (loop.length >= 3) res.push(loop.map((k) => V[k]));
  }
  return res;
}
function regions(As, Bs, P, keep) {
  const all = [...As, ...Bs].filter(isCurve);
  if (!all.length) return [];
  const fr = frame(all, P), to2 = flat(fr), to3 = lift(fr);
  return overlay(As.filter(isCurve).map((c) => polygon(c, to2)), Bs.filter(isCurve).map((c) => polygon(c, to2)), keep).map((r) => ring(r.map(to3)));
}
const any = (x) => x.some(Boolean), every = (x) => x.length > 0 && x.every(Boolean);
gh("Intersect/Shape/Region Union", { form: E, run: ([C, P]) => [regions(C || [], [], P, (a) => any(a))] });
gh("Intersect/Shape/Region Difference", { form: E, run: ([A, B, P]) => [regions(A || [], B || [], P, (a, b) => any(a) && !any(b))] });
gh("Intersect/Shape/Region Intersection", { form: E, run: ([A, B, P]) => [regions(A || [], B || [], P, (a, b) => every(a) && every(b))] });      // inside every curve of A and of B, as Grasshopper

/* Trim with Region(s): the curve cut wherever it meets a region's edge (where it runs along one, at the start of that stretch
   only, as Grasshopper), each piece in or out by its middle. In the regions' plane (P, else the first region's); the pieces
   keep their heights. */
function trim(c, R, P) {
  curveOf(c);
  const rs = R.filter(isCurve);
  if (!rs.length) throw new Error("A region is needed");
  const fr = frame(rs, P), to2 = flat(fr), polys = rs.map((r) => polygon(r, to2)), q = pts(c).map(to2), n = q.length - 1, ts = [0, n];
  let size = 1;
  for (const p of q) size = Math.max(size, Math.abs(p[0]), Math.abs(p[1]));
  const eps = 1e-9 * size;
  for (const r of polys) {                                            // with each region: its crossings, and where they run along each other the start only
    const hits = [], runs = [];
    for (let i = 0; i < n; i++) for (let k = 0; k < r.length; k++) {
      const h = cut2(q[i], q[i + 1], r[k], r[(k + 1) % r.length], eps);
      if (h.length > 1) runs.push([i + Math.min(...h.map((x) => x[0])), i + Math.max(...h.map((x) => x[0]))]); else for (const [t] of h) hits.push(i + t);
    }
    runs.sort((a, b) => a[0] - b[0]);
    const joined = [];
    for (const x of runs) { const j = joined[joined.length - 1]; if (j && x[0] <= j[1] + 1e-9) j[1] = Math.max(j[1], x[1]); else joined.push(x.slice()); }
    for (const [a] of joined) ts.push(a);
    for (const t of hits) if (!joined.some(([a, b]) => t >= a - 1e-9 && t <= b + 1e-9)) ts.push(t);
  }
  const cuts = [...new Set(ts.map((t) => Math.round(t * 1e12) / 1e12))].sort((a, b) => a - b), Ci = [], Co = [];
  const at = (t) => { const i = Math.min(n - 1, Math.floor(t)), f = t - i; return [q[i][0] + (q[i + 1][0] - q[i][0]) * f, q[i][1] + (q[i + 1][1] - q[i][1]) * f]; };
  for (let k = 0; k + 1 < cuts.length; k++) {
    const a = cuts[k], b = cuts[k + 1];
    if (b - a < 1e-9) continue;
    const pc = piece(c, a, b);
    (polys.some((r) => inPoly(r, at((a + b) / 2))) ? Ci : Co).push(pc);
  }
  return [Ci, Co];
}
gh("Intersect/Region/Trim with Region", { form: E, run: ([c, r, P]) => trim(c, [closedOf(r)], P) });
gh("Intersect/Region/Trim with Regions", { form: E, run: ([c, R, P]) => trim(c, (R || []).map(closedOf), P) });

/* ---------- Collisions: meshes touch where two triangles touch (side by side in one plane too) or one holds the other;
   a curve and a mesh where a segment passes through a triangle (lying in its plane is not a collision); two curves where
   they come within the tolerance. ---------- */
function inTri(p, a, b, c, n, tol) {
  for (const [u, v] of [[a, b], [b, c], [c, a]]) { const e = sub(v, u), l = len(e); if (l > 0 && dot(cross(e, sub(p, u)), n) / l < -tol) return false; }
  return true;
}
function segTri(a, b, A, B, C, flatToo) {
  const nn = cross(sub(B, A), sub(C, A)), nl = len(nn);
  if (nl < 1e-18) return false;
  const n = mul(nn, 1 / nl), da = dot(sub(a, A), n), db = dot(sub(b, A), n);
  if (Math.abs(da) <= TOL && Math.abs(db) <= TOL) {
    if (!flatToo) return false;
    return inTri(a, A, B, C, n, TOL) || inTri(b, A, B, C, n, TOL) || [[A, B], [B, C], [C, A]].some(([u, v]) => segSeg(a, b, u, v).d <= TOL);
  }
  if ((da > TOL && db > TOL) || (da < -TOL && db < -TOL)) return false;
  const t = Math.abs(da - db) < 1e-18 ? 0 : clamp01(da / (da - db));
  return inTri(add(a, mul(sub(b, a), t)), A, B, C, n, TOL);
}
const boxOf = (ps) => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (const p of ps) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], p[k]); b[3 + k] = Math.max(b[3 + k], p[k]); } return b; };
const apart = (p, q) => p[0] > q[3] + TOL || q[0] > p[3] + TOL || p[1] > q[4] + TOL || q[1] > p[4] + TOL || p[2] > q[5] + TOL || q[2] > p[5] + TOL;
function within(m, p) {                                              // inside a closed mesh: the angles its triangles fill, seen from p
  let w = 0;
  for (const [a0, b0, c0] of tris(m)) {
    const a = sub(a0, p), b = sub(b0, p), c = sub(c0, p), la = len(a), lb = len(b), lc = len(c);
    w += 2 * Math.atan2(dot(a, cross(b, c)), la * lb * lc + dot(a, b) * lc + dot(b, c) * la + dot(c, a) * lb);
  }
  return Math.abs(w / (4 * Math.PI)) > 0.5;
}
function shapeOf(g) {
  if (MS.isMesh(g)) { const T = tris(g); return { mesh: g, T, box: boxOf(T.flat()), closed: MS.closed(g) }; }
  if (isCurve(g)) { const S = segs(g); return { S, box: boxOf(S.flat()) }; }
  return null;
}
function collide(p, q) {
  if (!p || !q || apart(p.box, q.box)) return false;
  if (p.T && q.T) {
    for (const t of p.T) for (const u of q.T) {
      if (apart(boxOf(t), boxOf(u))) continue;
      if ([[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]].some(([a, b]) => segTri(a, b, ...u, true)) || [[u[0], u[1]], [u[1], u[2]], [u[2], u[0]]].some(([a, b]) => segTri(a, b, ...t, true))) return true;
    }
    return (q.closed && within(q.mesh, p.T[0][0])) || (p.closed && within(p.mesh, q.T[0][0]));
  }
  if (p.S && q.S) return p.S.some(([a, b]) => q.S.some(([c, d]) => segSeg(a, b, c, d).d <= TOL));
  const [s, m] = p.S ? [p, q] : [q, p];
  return s.S.some(([a, b]) => m.T.some((t) => segTri(a, b, ...t, false)));
}
gh("Intersect/Physical/Collision Many|Many", { form: E, run: ([G]) => {          // each with the first other it touches
  const S = (G || []).map(shapeOf), C = [], I = [];
  S.forEach((p, i) => { const j = S.findIndex((q, k) => k !== i && collide(p, q)); C.push(j >= 0); I.push(j); });
  return [C, I];
} });
gh("Intersect/Physical/Collision One|Many", { form: E, run: ([g, G]) => {
  const p = shapeOf(g), j = (G || []).findIndex((q) => collide(p, shapeOf(q)));
  return [j >= 0, j];
} });
