/* motus · Nodes: Grasshopper's Mesh > Triangulation: Delaunay, Voronoi, Convex Hull, Proximity, QuadTree. Ports from
   Grasshopper (ports.js); checked against Grasshopper's own answers (tests/graph/nodes.test.mjs; Delaunay Mesh, which
   gives a mesh, in tests/graph/wave2.test.mjs). All of them work in a plane (the ground plan unless one is given) and
   give back the points as they came, heights and all.
   Not here: Voronoi with a radius (its cells are arcs), Voronoi Groups, OcTree, the MetaBalls. */
import { gh } from "./kit.js";
import { Paths, concat } from "../core/paths.js";
import { Tree, Shape, comparePaths } from "../core/tree.js";
import * as MS from "../core/mesh.js";
import { add, sub, mul, len, unit, O, X, Y, planeN } from "./vector.js";
import { poly } from "./curve.js";

const E = "each", XY = [0, 0, 0, 1, 0, 0, 0, 1, 0];
/** Points in a plane's own numbers: Float64Array, u v a point. */
function flat(pts, pl) {
  const o = O(pl), x = X(pl), y = Y(pl), uv = new Float64Array(2 * pts.length);
  pts.forEach((p, k) => { const dx = p[0] - o[0], dy = p[1] - o[1], dz = p[2] - o[2]; uv[2 * k] = dx * x[0] + dy * x[1] + dz * x[2]; uv[2 * k + 1] = dx * y[0] + dy * y[1] + dz * y[2]; });
  return uv;
}
const lift = (pl, u, v) => add(add(O(pl), mul(X(pl), u)), mul(Y(pl), v));

/** Delaunay's triangles of points in a plane (uv: 2 numbers a point): point numbers, 3 a triangle, anticlockwise.
    The points are swept from left to right; a triangle whose circle lies behind the sweep is done. */
export function delaunay(uv) {
  const n = uv.length / 2;
  if (n < 3) return [];
  const order = Array.from({ length: n }, (_, i) => i).sort((p, q) => uv[2 * p] - uv[2 * q] || uv[2 * p + 1] - uv[2 * q + 1]);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) { x0 = Math.min(x0, uv[2 * i]); x1 = Math.max(x1, uv[2 * i]); y0 = Math.min(y0, uv[2 * i + 1]); y1 = Math.max(y1, uv[2 * i + 1]); }
  const d = Math.max(x1 - x0, y1 - y0, 1e-9), mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  const X_ = Float64Array.from({ length: 2 * (n + 3) }, (_, k) => (k < 2 * n ? uv[k] : 0));
  X_.set([mx - 20 * d, my - d, mx, my + 20 * d, mx + 20 * d, my - d], 2 * n);      // a triangle around them all
  const circle = (a, b, c) => {
    const ax = X_[2 * a], ay = X_[2 * a + 1], bx = X_[2 * b] - ax, by = X_[2 * b + 1] - ay, cx = X_[2 * c] - ax, cy = X_[2 * c + 1] - ay, D = 2 * (bx * cy - by * cx);
    if (Math.abs(D) < 1e-300) return null;
    const ux = (cy * (bx * bx + by * by) - by * (cx * cx + cy * cy)) / D, uy = (bx * (cx * cx + cy * cy) - cx * (bx * bx + by * by)) / D;
    return { a, b, c, x: ax + ux, y: ay + uy, r2: ux * ux + uy * uy };
  };
  let open = [circle(n, n + 1, n + 2)];
  const done = [];
  for (const i of order) {
    const px = X_[2 * i], py = X_[2 * i + 1], edges = [], keep = [];
    for (const t of open) {
      const dx = px - t.x;
      if (dx > 0 && dx * dx > t.r2 * (1 + 1e-12)) { done.push(t); continue; }
      if (dx * dx + (py - t.y) * (py - t.y) < t.r2 * (1 - 1e-12)) edges.push(t.a, t.b, t.b, t.c, t.c, t.a); else keep.push(t);
    }
    open = keep;
    const count = new Map();
    for (let k = 0; k < edges.length; k += 2) { const a = edges[k], b = edges[k + 1], key = a < b ? a * (n + 3) + b : b * (n + 3) + a; count.set(key, (count.get(key) || 0) + 1); }
    for (let k = 0; k < edges.length; k += 2) {
      const a = edges[k], b = edges[k + 1], key = a < b ? a * (n + 3) + b : b * (n + 3) + a;
      if (count.get(key) !== 1) continue;
      const t = circle(a, b, i);
      if (t) open.push(t);
    }
  }
  const out = [];
  for (const t of done.concat(open)) {
    if (t.a >= n || t.b >= n || t.c >= n) continue;
    const s = (X_[2 * t.b] - X_[2 * t.a]) * (X_[2 * t.c + 1] - X_[2 * t.a + 1]) - (X_[2 * t.b + 1] - X_[2 * t.a + 1]) * (X_[2 * t.c] - X_[2 * t.a]);
    if (s > 0) out.push(t.a, t.b, t.c); else out.push(t.a, t.c, t.b);
  }
  return out;
}
/** The plane a triangulation works in: the one given, else the ground plan. */
const base = (pl) => (pl === undefined ? XY : pl);
gh("Mesh/Triangulation/Delaunay Mesh", { form: E, out: { M: { type: "mesh" } }, run: ([pts, pl]) => {
  const p = Array.from(pts), t = delaunay(flat(p, base(pl)));
  if (!t.length) throw new Error("Three points or more that are not on one line are needed");
  return [MS.mesh(Float32Array.from(p.flatMap((q) => [q[0], q[1], q[2]])), Uint32Array.from(t))];
} });
/* Nodes that take a list of points and single settings and lay out their own branches (Delaunay Edges, Proximity,
   QuadTree): they are solved on whole trees here. A run: one branch of the points with one setting each (the longest
   list of settings counts, a shorter one repeats its last). What the runs give lands in branches named by the
   node, and runs that name the same branch add to it, as in Grasshopper. */
function runsOf(pts, others) {
  const out = [];
  if (!pts) return out;
  for (let b = 0; b < pts.branches; b++) {
    const p = [], lists = others.map((t) => { if (!t || !t.branches) return []; const k = Math.min(b, t.branches - 1), a = t.shape.offsets[k], e = t.shape.offsets[k + 1], l = []; for (let i = a; i < e; i++) l.push(t.stride === 1 ? t.values[i] : Array.from(t.values.subarray(i * t.stride, (i + 1) * t.stride))); return l; });
    for (let i = pts.shape.offsets[b]; i < pts.shape.offsets[b + 1]; i++) p.push([pts.values[3 * i], pts.values[3 * i + 1], pts.values[3 * i + 2]]);
    const n = Math.max(1, ...lists.map((l) => l.length));
    for (let r = 0; r < n; r++) out.push({ path: pts.path(b), run: r, p, args: lists.map((l) => (l.length ? l[Math.min(r, l.length - 1)] : undefined)) });
  }
  return out;
}
/** Branches as they are named: add(path, items) again and again, then a tree of curves, points or integers. */
class Branches {
  constructor() { this.rows = new Map(); }
  add(path, items) { const k = path.join(";"); if (!this.rows.has(k)) this.rows.set(k, [path, []]); this.rows.get(k)[1].push(...items); }
  sorted() { return [...this.rows.values()].sort((x, y) => comparePaths(x[0], y[0])); }
  curves() { const rows = this.sorted(), all = rows.flatMap((r) => r[1]), off = [0]; for (const r of rows) off.push(off[off.length - 1] + r[1].length); return new Tree(all.length ? concat(all) : new Paths(new Float32Array(0), Uint32Array.of(0)), new Shape(rows.map((r) => r[0]), off)); }
  points() { return Tree.from(this.sorted().map((r) => [r[0], Float32Array.from(r[1].flat())]), 3, Float32Array); }
  boxes() { return Tree.from(this.sorted().map((r) => [r[0], Float64Array.from(r[1].flat())]), 15, Float64Array); }
  integers() { return Tree.from(this.sorted().map((r) => [r[0], Int32Array.from(r[1])]), 1, Int32Array); }
}
const warn = (node, text) => { if (node.status !== "error") { node.status = "warning"; node.message = text; } };

gh("Mesh/Triangulation/Delaunay Edges", { form: "tree", run: ([pts, pl], node) => {      // who is joined to whom (a branch a point), and every edge once, from its lower point
  const C = new Branches(), L = new Branches();
  for (const { path, run, p, args } of runsOf(pts, [pl])) {
    const t = p.length < 3 ? [] : delaunay(flat(p, base(args[0]))), near = p.map(() => new Set()), lines = [];
    if (p.length < 3) warn(node, "Insufficient points for triangulation. You need at least 3.");
    for (let k = 0; k < t.length; k += 3) for (let q = 0; q < 3; q++) { const a = t[k + q], b = t[k + (q + 1) % 3]; near[a].add(b); near[b].add(a); }
    const N = near.map((s) => [...s].sort((a, b) => a - b));
    N.forEach((l, a) => { if (t.length) C.add(path.concat(a), l); for (const b of l) if (b > a) lines.push(poly([p[a], p[b]])); });
    L.add(path.concat(run), lines);
  }
  return [C.rows.size ? C.integers() : null, L.rows.size ? L.curves() : null];
} });

gh("Mesh/Triangulation/Convex Hull", { form: E, run: ([pts, pl]) => {       // wrapped anticlockwise from the leftmost (lowest) point, which comes last; points on a straight side are left out
  const p = Array.from(pts), B = base(pl), uv = flat(p, B), n = p.length;
  if (n < 2) throw new Error("Two points or more are needed");
  if (n === 2) return [poly([0, 1, 0].map((i) => lift(B, uv[2 * i], uv[2 * i + 1]))), poly([0, 1, 0].map((i) => Array.from(p[i]))), [0, 1]];      // two points: as they come
  let s = 0;
  for (let i = 1; i < n; i++) if (uv[2 * i] < uv[2 * s] || (uv[2 * i] === uv[2 * s] && uv[2 * i + 1] < uv[2 * s + 1])) s = i;
  const hull = [];
  let at = s;
  do {
    let next = -1;
    for (let i = 0; i < n; i++) {
      if (i === at || (uv[2 * i] === uv[2 * at] && uv[2 * i + 1] === uv[2 * at + 1])) continue;
      if (next < 0) { next = i; continue; }
      const ax = uv[2 * next] - uv[2 * at], ay = uv[2 * next + 1] - uv[2 * at + 1], bx = uv[2 * i] - uv[2 * at], by = uv[2 * i + 1] - uv[2 * at + 1], c = ax * by - ay * bx;
      if (c < -1e-12 || (Math.abs(c) <= 1e-12 && bx * bx + by * by > ax * ax + ay * ay)) next = i;      // further to the right, or straight on and further
    }
    if (next < 0) break;
    hull.push(next); at = next;
  } while (at !== s && hull.length <= n);
  if (hull.length < 3) throw new Error("The points lie on one line");
  const ring = [...hull, hull[0]];
  return [poly(ring.map((i) => lift(B, uv[2 * i], uv[2 * i + 1]))), poly(ring.map((i) => Array.from(p[i]))), hull];
} });

/** A flat outline (u v a point, in a plain array) cut by the line through (mx, my) square to (nx, ny): the side the normal points away from stays. */
function clip(poly2, mx, my, nx, ny) {
  const out = [], n = poly2.length / 2;
  for (let k = 0; k < n; k++) {
    const ax = poly2[2 * k], ay = poly2[2 * k + 1], q = (k + 1) % n, bx = poly2[2 * q], by = poly2[2 * q + 1];
    const da = (ax - mx) * nx + (ay - my) * ny, db = (bx - mx) * nx + (by - my) * ny;
    if (da <= 0) out.push(ax, ay);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) { const f = da / (da - db); out.push(ax + (bx - ax) * f, ay + (by - ay) * f); }
  }
  return out;
}
/** A plane through points that are not flat on the ground: their middle, square to the direction they are thinnest in. */
function fitPlane(p) {
  const n = p.length, c = [0, 0, 0];
  for (const q of p) { c[0] += q[0] / n; c[1] += q[1] / n; c[2] += q[2] / n; }
  if (p.every((q) => Math.abs(q[2] - p[0][2]) < 1e-9)) return [0, 0, p[0][2], 1, 0, 0, 0, 1, 0];
  const m = [0, 0, 0, 0, 0, 0];                                         // xx xy xz yy yz zz
  for (const q of p) { const x = q[0] - c[0], y = q[1] - c[1], z = q[2] - c[2]; m[0] += x * x; m[1] += x * y; m[2] += x * z; m[3] += y * y; m[4] += y * z; m[5] += z * z; }
  const tr = m[0] + m[3] + m[5], M = (v) => [tr * v[0] - (m[0] * v[0] + m[1] * v[1] + m[2] * v[2]), tr * v[1] - (m[1] * v[0] + m[3] * v[1] + m[4] * v[2]), tr * v[2] - (m[2] * v[0] + m[4] * v[1] + m[5] * v[2])];
  let v = [0.3, 0.2, 1];
  for (let k = 0; k < 200; k++) v = unit(M(v));                         // the direction with the least spread
  if (v[2] < 0) v = mul(v, -1);
  return planeN(c, v);
}
gh("Mesh/Triangulation/Voronoi", { form: E, in: { R: { value: 0 } }, run: ([pts, r, b, pl]) => {    // every point's cell: the bounds cut by the line halfway to each other point
  const p = Array.from(pts), n = p.length;
  if (r !== undefined && r > 0) throw new Error("Voronoi cells with a radius are arcs: not made here yet");
  if (pl === undefined && n < 3) throw new Error("Base plane could not be fitted automatically");
  const B = pl === undefined ? fitPlane(p) : pl, uv = flat(p, B);
  let rect;
  if (b !== undefined) { const q = flat([0, 1, 2, 3].map((k) => [b.P[3 * k], b.P[3 * k + 1], b.P[3 * k + 2]]), B); rect = Array.from(q); }
  else {                                                                 // twice their own size around them
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < n; i++) { x0 = Math.min(x0, uv[2 * i]); x1 = Math.max(x1, uv[2 * i]); y0 = Math.min(y0, uv[2 * i + 1]); y1 = Math.max(y1, uv[2 * i + 1]); }
    const w = x1 - x0, h = y1 - y0;
    rect = [x0 - 2 * w, y0 - 2 * h, x1 + 2 * w, y0 - 2 * h, x1 + 2 * w, y1 + 2 * h, x0 - 2 * w, y1 + 2 * h];
  }
  const cells = [], order = Array.from({ length: n }, (_, k) => k).sort((p_, q_) => uv[2 * p_] - uv[2 * q_] || p_ - q_);      // cut from left to right, as Grasshopper: a cell starts at the corner it starts at there
  for (let i = 0; i < n; i++) {
    let cell = rect;
    for (const j of order) {
      if (j === i || !cell.length) continue;
      const nx = uv[2 * j] - uv[2 * i], ny = uv[2 * j + 1] - uv[2 * i + 1];
      if (nx === 0 && ny === 0) continue;
      cell = clip(cell, (uv[2 * i] + uv[2 * j]) / 2, (uv[2 * i + 1] + uv[2 * j + 1]) / 2, nx, ny);
    }
    const ring = [];
    for (let k = 0; k < cell.length; k += 2) ring.push(lift(B, cell[k], cell[k + 1]));
    if (ring.length >= 3) { ring.push(ring[0].slice()); cells.push(poly(ring)); }
  }
  return [cells];
} });

/** For every point the others nearest to it, nearest first (of two as near, the later one first, as Grasshopper has them):
    so many at most, no nearer than lo, no further than hi. */
function nearestOf(n, dist, group, lo, hi) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const d = [];
    for (let j = 0; j < n; j++) { if (j === i) continue; const x = dist(i, j); if ((lo === undefined || x >= lo) && (hi === undefined || x <= hi)) d.push([x, j]); }
    d.sort((a, b) => (Math.abs(a[0] - b[0]) > 1e-12 * Math.max(1, a[0]) ? a[0] - b[0] : b[1] - a[1]));
    out.push(d.slice(0, Math.max(0, group)).map((x) => x[1]));
  }
  return out;
}
const proximity = (flatten) => ([pts, ...rest]) => {                  // a branch a point: the lines to its neighbours, and their numbers
  const L = new Branches(), T = new Branches();
  for (const { path, p, args } of runsOf(pts, rest)) {
    const [pl, g, lo, hi] = flatten ? args : [undefined, ...args], uv = flatten ? flat(p, base(pl)) : null;
    const near = nearestOf(p.length, flatten ? (i, j) => Math.sqrt((uv[2 * i] - uv[2 * j]) ** 2 + (uv[2 * i + 1] - uv[2 * j + 1]) ** 2) : (i, j) => Math.sqrt((p[i][0] - p[j][0]) ** 2 + (p[i][1] - p[j][1]) ** 2 + (p[i][2] - p[j][2]) ** 2), g === undefined ? 5 : g, lo, hi);
    near.forEach((l, i) => { L.add(path.concat(i), l.map((j) => poly([p[i], p[j]]))); T.add(path.concat(i), l); });
  }
  return [L.rows.size ? L.curves() : null, T.rows.size ? T.integers() : null];
};
gh("Mesh/Triangulation/Proximity 2D", { form: "tree", run: proximity(true) });      // distances as seen in the plane
gh("Mesh/Triangulation/Proximity 3D", { form: "tree", run: proximity(false) });

/* QuadTree: the bounds of the points in the plane, halved both ways until a square holds no more than Group points. The squares
   in the order they are cut (lower left, lower right, upper right, upper left), empty ones left out: one list of the squares
   {0}, and the points (as they lie in the plane) a branch a square: {0}, {1} ... */
gh("Mesh/Triangulation/QuadTree", { form: "tree", run: ([pts, ...rest]) => {
  const Q = new Branches(), P = new Branches();
  for (const { p, args } of runsOf(pts, rest)) {
    const B = base(args[0]), uv = flat(p, B), g = Math.max(1, args[2] === undefined ? 5 : args[2]);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < p.length; i++) { x0 = Math.min(x0, uv[2 * i]); x1 = Math.max(x1, uv[2 * i]); y0 = Math.min(y0, uv[2 * i + 1]); y1 = Math.max(y1, uv[2 * i + 1]); }
    if (args[1]) { const s = Math.max(x1 - x0, y1 - y0), mx = (x0 + x1) / 2, my = (y0 + y1) / 2; x0 = mx - s / 2; x1 = mx + s / 2; y0 = my - s / 2; y1 = my + s / 2; }
    let leaf = 0;
    const cut = (ids, a, b, c, d, depth) => {                            // a..c in u, b..d in v
      if (!ids.length) return;
      if (ids.length <= g || depth > 24) { Q.add([0], [poly([lift(B, a, b), lift(B, c, b), lift(B, c, d), lift(B, a, d), lift(B, a, b)])]); P.add([leaf++], ids.map((i) => lift(B, uv[2 * i], uv[2 * i + 1]))); return; }
      const mx = (a + c) / 2, my = (b + d) / 2, kids = [[a, b, mx, my], [mx, b, c, my], [mx, my, c, d], [a, my, mx, d]], held = [[], [], [], []];
      for (const i of ids) { const u = uv[2 * i], v = uv[2 * i + 1], k = kids.findIndex((q) => u >= q[0] && u <= q[2] && v >= q[1] && v <= q[3]); held[k < 0 ? 0 : k].push(i); }
      kids.forEach((q, k) => cut(held[k], q[0], q[1], q[2], q[3], depth + 1));
    };
    cut(p.map((_, i) => i), x0, y0, x1, y1, 0);
  }
  return [Q.rows.size ? Q.curves() : null, P.rows.size ? P.points() : null];
} });

/* OcTree: QuadTree in space. The bounds of the points (a cube around their middle if Square), halved all three ways until a
   box holds no more than Group points; the boxes in the order they are cut (the lower four as QuadTree, then the upper four),
   empty ones left out: one list of boxes {0}, and the points a branch a box. */
gh("Mesh/Triangulation/OcTree", { form: "tree", out: { B: { type: "box" } }, run: ([pts, ...rest]) => {
  const Bx = new Branches(), P = new Branches();
  for (const { p: single, args } of runsOf(pts, rest)) {
    const p = single.map((q) => q.map((x) => +x.toPrecision(7)));      // the numbers as they were typed (points are held in single precision): a point on the line between two boxes falls where Grasshopper has it
    const g = Math.max(1, args[1] === undefined ? 5 : args[1]), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const q of p) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], q[k]); hi[k] = Math.max(hi[k], q[k]); }
    if (args[0]) { const s = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]); for (let k = 0; k < 3; k++) { const m = (lo[k] + hi[k]) / 2; lo[k] = m - s / 2; hi[k] = m + s / 2; } }
    let leaf = 0;
    const cut = (ids, a, b, depth) => {                                  // a: the low corner, b: the high one
      if (!ids.length) return;
      if (ids.length <= g || depth > 24) {
        const h = [(b[0] - a[0]) / 2, (b[1] - a[1]) / 2, (b[2] - a[2]) / 2];
        Bx.add([0], [[a[0] + h[0], a[1] + h[1], a[2] + h[2], 1, 0, 0, 0, 1, 0, -h[0], h[0], -h[1], h[1], -h[2], h[2]]]); P.add([leaf++], ids.map((i) => p[i])); return;
      }
      const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], kids = [], held = [];
      for (const up of [0, 1]) for (const [ex, ey] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { kids.push([[ex ? m[0] : a[0], ey ? m[1] : a[1], up ? m[2] : a[2]], [ex ? b[0] : m[0], ey ? b[1] : m[1], up ? b[2] : m[2]]]); held.push([]); }
      for (const i of ids) { const k = kids.findIndex(([l, u]) => p[i][0] >= l[0] && p[i][0] <= u[0] && p[i][1] >= l[1] && p[i][1] <= u[1] && p[i][2] >= l[2] && p[i][2] <= u[2]); held[k < 0 ? 0 : k].push(i); }
      kids.forEach(([l, u], k) => cut(held[k], l, u, depth + 1));
    };
    cut(p.map((_, i) => i), lo, hi, 0);
  }
  return [Bx.rows.size ? Bx.boxes() : null, P.rows.size ? P.points() : null];
} });
