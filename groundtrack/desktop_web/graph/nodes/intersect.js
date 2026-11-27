/* motus · Nodes: Grasshopper's Intersect tab on polylines, lines and planes. Ports from Grasshopper (ports.js); every
   node is checked against Grasshopper's own answers (tests/graph/nodes.test.mjs).
   A curve is a polyline (a batch of one path); its parameter the number of the segment plus how far along it.
   Two curves meet where they come within TOL of each other, in space (paths over terrain that only cross in the
   ground plan do not meet: flatten them first). Where they run along each other, the two ends of that stretch
   are given, and nothing between, as Grasshopper does.
   Multiple Curves looks up segments in a grid, so thousands of paths can be asked for every crossing.
   What cuts a mesh (Mesh | Ray, Mesh | Plane, Mesh | Curve) is in mesh.js. */
import { gh } from "./kit.js";
import { Paths } from "../core/paths.js";
import { add, sub, mul, dot, cross, len, unit, O, X, Y, Z } from "./vector.js";
import { poly } from "./curve.js";

const E = "each", TOL = 1e-3, SAME = 1e-9;
const curve = (c) => { if (!(c instanceof Paths) || c.points < 2) throw new Error("A curve of two points or more is needed"); return c; };
const ends = (l) => { curve(l); const n = l.points - 1; return [[l.P[0], l.P[1], l.P[2]], [l.P[3 * n], l.P[3 * n + 1], l.P[3 * n + 2]]]; };

/**
 * Where segment i of P (points i, i + 1) and segment j of Q meet: pushes { ta, tb, x, y, z } to `hits` (a point), or
 * { ta, tb, ta2, tb2, ... } (they run along each other from ta to ta2). ta, tb: 0-1 along each segment.
 */
function meet(P, i, Q, j, hits) {
  const ax = P[3 * i], ay = P[3 * i + 1], az = P[3 * i + 2], ux = P[3 * i + 3] - ax, uy = P[3 * i + 4] - ay, uz = P[3 * i + 5] - az;
  const bx = Q[3 * j], by = Q[3 * j + 1], bz = Q[3 * j + 2], vx = Q[3 * j + 3] - bx, vy = Q[3 * j + 4] - by, vz = Q[3 * j + 5] - bz;
  const wx = ax - bx, wy = ay - by, wz = az - bz, a = ux * ux + uy * uy + uz * uz, b = ux * vx + uy * vy + uz * vz, c = vx * vx + vy * vy + vz * vz, d = ux * wx + uy * wy + uz * wz, e = vx * wx + vy * wy + vz * wz;
  if (a < 1e-24 || c < 1e-24) return;
  const den = a * c - b * b;
  if (den < 1e-12 * a * c) {                                           // side by side: do they lie on one line and share a stretch?
    const off = Math.hypot(wx - ux * d / a, wy - uy * d / a, wz - uz * d / a);
    if (off > TOL) return;
    const s0 = -d / a, s1 = s0 + b / a, lo = Math.max(0, Math.min(s0, s1)), hi = Math.min(1, Math.max(s0, s1));
    if (hi < lo - SAME) return;
    const tb = (s) => (b !== 0 ? (s - s0) * a / b : 0);
    if (hi - lo < SAME) hits.push({ ta: lo, tb: Math.min(1, Math.max(0, tb(lo))), x: ax + ux * lo, y: ay + uy * lo, z: az + uz * lo });
    else hits.push({ ta: lo, tb: Math.min(1, Math.max(0, tb(lo))), ta2: hi, tb2: Math.min(1, Math.max(0, tb(hi))), x: ax + ux * lo, y: ay + uy * lo, z: az + uz * lo, x2: ax + ux * hi, y2: ay + uy * hi, z2: az + uz * hi });
    return;
  }
  let s = (b * e - c * d) / den, t = (a * e - b * d) / den;
  if (s < -1e-9 || s > 1 + 1e-9 || t < -1e-9 || t > 1 + 1e-9) {        // the lines meet outside the segments: the ends may still touch
    s = Math.min(1, Math.max(0, s)); t = Math.min(1, Math.max(0, (b * s + e) / c)); s = Math.min(1, Math.max(0, (b * t - d) / a));
  }
  s = Math.min(1, Math.max(0, s)); t = Math.min(1, Math.max(0, t));
  const x = ax + ux * s, y = ay + uy * s, z = az + uz * s;
  if (Math.hypot(x - bx - vx * t, y - by - vy * t, z - bz - vz * t) > TOL) return;
  hits.push({ ta: s, tb: t, x, y, z });
}
/** Hits of two curves (ta, tb already in the curves' parameters) in the order of A: the same crossing found at a corner
    by both its segments once; a stretch along each other as its two ends, and no points within it. */
function tidy(hits) {
  const runs = hits.filter((h) => h.ta2 !== undefined), out = [];
  for (const h of hits) {
    if (h.ta2 !== undefined) { out.push({ ta: h.ta, tb: h.tb, p: [h.x, h.y, h.z] }, { ta: h.ta2, tb: h.tb2, p: [h.x2, h.y2, h.z2] }); continue; }
    if (!runs.some((r) => h.ta >= r.ta - 1e-9 && h.ta <= r.ta2 + 1e-9)) out.push({ ta: h.ta, tb: h.tb, p: [h.x, h.y, h.z] });
  }
  out.sort((p, q) => p.ta - q.ta || p.tb - q.tb);
  return out.filter((h, k) => !out.slice(0, k).some((g) => Math.abs(g.ta - h.ta) < 1e-9 && Math.abs(g.tb - h.tb) < 1e-9) && !(k && Math.abs(out[k - 1].ta - h.ta) < 1e-9 && len(sub(out[k - 1].p, h.p)) < 1e-9 && runs.length));
}
function boxOf(c) { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], P = c.P; for (let j = 0; j < P.length; j += 3) for (let k = 0; k < 3; k++) { if (P[j + k] < b[k]) b[k] = P[j + k]; if (P[j + k] > b[3 + k]) b[3 + k] = P[j + k]; } return b; }
const apart = (p, q) => p[0] > q[3] + TOL || q[0] > p[3] + TOL || p[1] > q[4] + TOL || q[1] > p[4] + TOL || p[2] > q[5] + TOL || q[2] > p[5] + TOL;
/** Every place two polylines meet: [{ ta, tb, p }], in the order of a. */
export function curveCurve(a, b) {
  if (apart(boxOf(a), boxOf(b))) return [];
  const hits = [], P = a.P, Q = b.P;
  for (let i = 0; i + 1 < a.points; i++) {
    const x0 = Math.min(P[3 * i], P[3 * i + 3]) - TOL, x1 = Math.max(P[3 * i], P[3 * i + 3]) + TOL, y0 = Math.min(P[3 * i + 1], P[3 * i + 4]) - TOL, y1 = Math.max(P[3 * i + 1], P[3 * i + 4]) + TOL;
    for (let j = 0; j + 1 < b.points; j++) {
      if ((Q[3 * j] < x0 && Q[3 * j + 3] < x0) || (Q[3 * j] > x1 && Q[3 * j + 3] > x1) || (Q[3 * j + 1] < y0 && Q[3 * j + 4] < y0) || (Q[3 * j + 1] > y1 && Q[3 * j + 4] > y1)) continue;
      const at = hits.length;
      meet(P, i, Q, j, hits);
      for (let k = at; k < hits.length; k++) { const h = hits[k]; h.ta += i; h.tb += j; if (h.ta2 !== undefined) { h.ta2 += i; h.tb2 += j; } }
    }
  }
  return tidy(hits);
}

/* ---------- Physical ---------- */
gh("Intersect/Physical/Curve | Curve", { form: E, run: ([a, b]) => { const h = curveCurve(curve(a), curve(b)); return [h.map((x) => x.p), h.map((x) => x.ta), h.map((x) => x.tb)]; } });
gh("Intersect/Physical/Curve | Self", { form: E, run: ([c]) => {          // where a curve crosses itself: each place twice, once for each time it passes
  curve(c);
  const n = c.points - 1, P = c.P, shut = n > 2 && Math.hypot(P[0] - P[3 * n], P[1] - P[3 * n + 1], P[2] - P[3 * n + 2]) < 1e-9, hits = [], out = [];
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (shut && i === 0 && j === n - 1) continue;                       // the first and the last segment of a closed curve are neighbours
    const at = hits.length;
    meet(P, i, P, j, hits);
    for (let k = at; k < hits.length; k++) { const h = hits[k]; h.ta += i; h.tb += j; if (h.ta2 !== undefined) { h.ta2 += i; h.tb2 += j; } }
  }
  for (const h of tidy(hits)) out.push({ t: h.ta, p: h.p }, { t: h.tb, p: h.p });
  out.sort((p, q) => p.t - q.t);
  return [out.map((x) => x.p), out.map((x) => x.t)];
} });
gh("Intersect/Physical/Multiple Curves", { form: E, run: ([cs]) => {      // every pair of the curves: the first with the second, the third ..., then the second with the third ...
  const all = Array.from(cs).map(curve), m = all.length, P = [], I = [], J = [], TA = [], TB = [];
  const put = (i, j, hs) => { for (const h of hs) { P.push(h.p); I.push(i); J.push(j); TA.push(h.ta); TB.push(h.tb); } };
  let segs = 0;
  for (const c of all) segs += c.points - 1;
  if (m < 40 || segs < 2000) { for (let i = 0; i < m; i++) for (let j = i + 1; j < m; j++) put(i, j, curveCurve(all[i], all[j])); return [P, I, J, TA, TB]; }
  /* many curves: every segment into the cells of a grid (in the ground plan) it passes; only segments that share a cell are asked */
  const box = all.map(boxOf), lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
  for (const b of box) { lo[0] = Math.min(lo[0], b[0]); lo[1] = Math.min(lo[1], b[1]); hi[0] = Math.max(hi[0], b[3]); hi[1] = Math.max(hi[1], b[4]); }
  const side = Math.max(1, Math.min(1024, Math.ceil(Math.sqrt(segs / 2)))), cw = Math.max((hi[0] - lo[0]) / side, 1e-9), ch = Math.max((hi[1] - lo[1]) / side, 1e-9);
  const cells = new Map(), pairs = new Map();
  all.forEach((c, ci) => {
    for (let s = 0; s + 1 < c.points; s++) {
      const x0 = Math.min(c.P[3 * s], c.P[3 * s + 3]), x1 = Math.max(c.P[3 * s], c.P[3 * s + 3]), y0 = Math.min(c.P[3 * s + 1], c.P[3 * s + 4]), y1 = Math.max(c.P[3 * s + 1], c.P[3 * s + 4]);
      const i0 = Math.min(side - 1, Math.floor((x0 - TOL - lo[0]) / cw)), i1 = Math.min(side - 1, Math.floor((x1 + TOL - lo[0]) / cw)), j0 = Math.min(side - 1, Math.floor((y0 - TOL - lo[1]) / ch)), j1 = Math.min(side - 1, Math.floor((y1 + TOL - lo[1]) / ch));
      for (let i = Math.max(0, i0); i <= i1; i++) for (let j = Math.max(0, j0); j <= j1; j++) {
        const key = i * side + j, cell = cells.get(key);
        if (!cell) { cells.set(key, [ci, s]); continue; }
        for (let k = 0; k < cell.length; k += 2) {                       // the curves already in this cell: a pair of segments is asked once
          const cj = cell[k];
          if (cj === ci) continue;
          const pk = cj * m + ci;
          let seen = pairs.get(pk);
          if (!seen) { seen = { done: new Set(), hits: [] }; pairs.set(pk, seen); }
          const sk = cell[k + 1] * 4294967296 + s;
          if (seen.done.has(sk)) continue;
          seen.done.add(sk);
          const at = seen.hits.length;
          meet(all[cj].P, cell[k + 1], c.P, s, seen.hits);
          for (let q = at; q < seen.hits.length; q++) { const h = seen.hits[q]; h.ta += cell[k + 1]; h.tb += s; if (h.ta2 !== undefined) { h.ta2 += cell[k + 1]; h.tb2 += s; } }
        }
        cell.push(ci, s);
      }
    }
  });
  for (const pk of [...pairs.keys()].sort((p, q) => p - q)) { const s = pairs.get(pk); if (s.hits.length) put(Math.floor(pk / m), pk % m, tidy(s.hits)); }
  return [P, I, J, TA, TB];
} });

/* ---------- Mathematical ---------- */
gh("Intersect/Mathematical/Curve | Line", { form: E, run: ([c, l]) => {  // the line goes on beyond its ends
  curve(c);
  const [p, q] = ends(l), d = sub(q, p), dd = dot(d, d), P = [], T = [];
  if (!(dd > 0)) throw new Error("The line has no length");
  for (let i = 0; i + 1 < c.points; i++) {
    const a = [c.P[3 * i], c.P[3 * i + 1], c.P[3 * i + 2]], u = sub([c.P[3 * i + 3], c.P[3 * i + 4], c.P[3 * i + 5]], a), w = sub(a, p), uu = dot(u, u), ud = dot(u, d), den = uu * dd - ud * ud;
    if (uu < 1e-24 || den < 1e-12 * uu * dd) continue;                  // along the line: no single point
    const s = (ud * dot(d, w) - dd * dot(u, w)) / den;
    if (s < -1e-9 || s > 1 + 1e-9) continue;
    const x = add(a, mul(u, s)), t = dot(sub(x, p), d) / dd;
    if (len(sub(x, add(p, mul(d, t)))) > TOL) continue;
    const at = i + Math.min(1, Math.max(0, s));
    if (!T.length || Math.abs(T[T.length - 1] - at) > 1e-9) { P.push(x); T.push(at); }
  }
  return [P, T, P.length];
} });
gh("Intersect/Mathematical/Line | Line", { form: E, run: ([A, B]) => {    // the nearest points of the two lines (beyond their ends too); 0-1 along each
  const [a, a1] = ends(A), [b, b1] = ends(B), u = sub(a1, a), v = sub(b1, b), w = sub(a, b), uu = dot(u, u), uv = dot(u, v), vv = dot(v, v), den = uu * vv - uv * uv;
  if (den < 1e-12 * uu * vv || !(uu > 0) || !(vv > 0)) throw new Error("Lines are (anti)parallel and cannot be intersected");
  const s = (uv * dot(v, w) - vv * dot(u, w)) / den, t = (uu * dot(v, w) - uv * dot(u, w)) / den;
  return [s, t, add(a, mul(u, s)), add(b, mul(v, t))];
} });
const inPlane = (p, pl) => { const d = sub(p, O(pl)); return [dot(d, X(pl)), dot(d, Y(pl)), 0]; };
gh("Intersect/Mathematical/Curve | Plane", { form: E, run: ([c, pl]) => {
  curve(c);
  const o = O(pl), z = Z(pl), n = c.points, h = new Float64Array(n), P = [], T = [];
  for (let j = 0; j < n; j++) h[j] = (c.P[3 * j] - o[0]) * z[0] + (c.P[3 * j + 1] - o[1]) * z[1] + (c.P[3 * j + 2] - o[2]) * z[2];
  const put = (t, p) => { if (!T.length || Math.abs(T[T.length - 1] - t) > 1e-9) { T.push(t); P.push(p); } };
  for (let i = 0; i + 1 < n; i++) {
    const a = h[i], b = h[i + 1];
    if (Math.abs(a) < 1e-12 && Math.abs(b) < 1e-12) continue;           // a segment in the plane: no single point
    if (Math.abs(a) < 1e-12) put(i, [c.P[3 * i], c.P[3 * i + 1], c.P[3 * i + 2]]);
    else if (Math.abs(b) < 1e-12) put(i + 1, [c.P[3 * i + 3], c.P[3 * i + 4], c.P[3 * i + 5]]);
    else if ((a > 0) !== (b > 0)) { const f = a / (a - b); put(i + f, [c.P[3 * i] + (c.P[3 * i + 3] - c.P[3 * i]) * f, c.P[3 * i + 1] + (c.P[3 * i + 4] - c.P[3 * i + 1]) * f, c.P[3 * i + 2] + (c.P[3 * i + 5] - c.P[3 * i + 2]) * f]); }
  }
  return [P, T, P.map((p) => inPlane(p, pl))];
} });
gh("Intersect/Mathematical/Line | Plane", { form: E, run: ([l, pl]) => {  // the line goes on beyond its ends
  const [a, b] = ends(l), d = sub(b, a), z = Z(pl), den = dot(d, z);
  if (Math.abs(den) < 1e-12 * Math.max(1, len(d))) throw new Error("The line runs along the plane: they do not meet in a point");
  const t = dot(sub(O(pl), a), z) / den, p = add(a, mul(d, t));
  return [p, t, inPlane(p, pl)];
} });
/** The point three planes share (each a point and a normal), or null. */
function threePlanes(o1, n1, o2, n2, o3, n3) {
  const c23 = cross(n2, n3), det = dot(n1, c23);
  if (Math.abs(det) < 1e-12) return null;
  return mul(add(add(mul(c23, dot(n1, o1)), mul(cross(n3, n1), dot(n2, o2))), mul(cross(n1, n2), dot(n3, o3))), 1 / det);
}
/** Where two planes meet, as Rhino gives the line: from the point nearest the middle of the two origins, as long as B's z × A's z. */
function planePlane(A, B) {
  const d = cross(unit(Z(B)), unit(Z(A)));
  if (len(d) < 1e-12) return null;
  const from = threePlanes(O(A), Z(A), O(B), Z(B), mul(add(O(A), O(B)), 0.5), d);
  return from ? poly([from, add(from, d)]) : null;
}
gh("Intersect/Mathematical/Plane | Plane", { form: E, run: ([a, b]) => { const l = planePlane(a, b); if (!l) throw new Error("The planes are parallel: they do not meet"); return [l]; } });
gh("Intersect/Mathematical/Plane | Plane | Plane", { form: E, run: ([a, b, c]) => [threePlanes(O(a), Z(a), O(b), Z(b), O(c), Z(c)), planePlane(a, b), planePlane(a, c), planePlane(b, c)] });
