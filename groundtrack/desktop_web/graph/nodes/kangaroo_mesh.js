/* motus · Nodes: Kangaroo2's Mesh and Utility nodes that need no solver: NakedVertices, Checkerboard, Bipartite,
   VertexNeighbours, FoldAngle, HingePoints, PlanarityAnalysis, Combine&Clean, MeshCorners, interconnectPoints,
   removeDuplicatePts, removeDuplicateLines, SplitAtCorners, DotDisplay (its points drawn, as a Custom Preview).
   A mesh's vertices are its places (vertices at one place are one, as Rhino's topology vertices); lists come one
   a mesh (at {0;0}, as Kangaroo's). The orders are Rhino's where the recorded answers showed them. */
import { k2 } from "./kangaroo_core.js";
import { topo, edgesOf, foldOf } from "./kangaroo_goals.js";
import { Paths } from "../core/paths.js";
import * as MS from "../core/mesh.js";
import { SHOWN } from "./params.js";

const E = "each", T = "Kangaroo2/", L = { list: true };
const at = (t, v) => [t.P[3 * v], t.P[3 * v + 1], t.P[3 * v + 2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => { const l = len(a); return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0]; };
const angle = (a, b) => { const la = len(a), lb = len(b); return la > 0 && lb > 0 ? Math.acos(Math.max(-1, Math.min(1, dot(a, b) / (la * lb)))) : 0; };
const line = (a, b) => new Paths(Float32Array.of(a[0], a[1], a[2], b[0], b[1], b[2]), Uint32Array.of(0, 2));
const poly = (pts) => new Paths(Float32Array.from(pts.flat()), Uint32Array.of(0, pts.length));
const needMesh = (m) => { if (!MS.isMesh(m)) throw new Error("A mesh is needed"); return topo(m); };
const key = (a, b) => (a < b ? a + "," + b : b + "," + a);

/** Two colours (1, 0) over a graph from its first node, each next one the other colour; a node met again keeps its
    first (so a graph that cannot be two-coloured comes out as Kangaroo's does). */
function twoColour(n, nbs) {
  const c = new Int32Array(n).fill(-1);
  for (let s = 0; s < n; s++) {
    if (c[s] >= 0) continue;
    c[s] = 1;
    for (let q = [s], h = 0; h < q.length; h++) for (const b of nbs(q[h])) if (c[b] < 0) { c[b] = 1 - c[q[h]]; q.push(b); }
  }
  return Array.from(c);
}

k2(T + "Mesh/NakedVertices", { form: E, out: { ClothedI: L, NakedI: L, ClothedPts: L, NakedPts: L }, run: ([m]) => {
  const t = needMesh(m), cl = [], nk = [];
  for (let v = 0; v < t.count; v++) (t.naked[v] ? nk : cl).push(v);
  return [cl, nk, cl.map((v) => at(t, v)), nk.map((v) => at(t, v))];
} });
k2(T + "Mesh/Bipartite", { form: E, out: { A: L }, run: ([m]) => { const t = needMesh(m); return [twoColour(t.count, (v) => t.nb[v])]; } });
k2(T + "Mesh/Checkerboard", { form: E, out: { A: L }, run: ([m]) => {
  const t = needMesh(m), by = new Map(), nb = t.faces.map(() => []);
  t.faces.forEach((f, i) => f.forEach((v, k) => { const e = key(v, f[(k + 1) % f.length]); if (by.has(e)) for (const j of by.get(e)) { nb[i].push(j); nb[j].push(i); } (by.get(e) || by.set(e, []).get(e)).push(i); }));
  return [twoColour(t.faces.length, (i) => nb[i])];
} });

/* A face's normal as Rhino's: the cross of its diagonals (a quad), of two sides (a triangle); a vertex's, the mean of
   its faces'. */
function faceNormal(t, f) {
  const p = f.map((v) => at(t, v));
  return unit(f.length === 4 ? cross(sub(p[2], p[0]), sub(p[3], p[1])) : cross(sub(p[1], p[0]), sub(p[2], p[0])));
}
/* VertexNeighbours: the vertex, its neighbours round it (a vertex on the edge from its edge, one inside from its corner
   after it in its last face), its normal. */
k2(T + "Mesh/VertexNeighbours", { form: E, out: { N: L }, run: ([m, v]) => {
  const t = needMesh(m);
  if (!(v >= 0 && v < t.count)) throw new Error("Index was outside the bounds of the array.");
  let nb = t.nb[v];
  if (!t.naked[v]) { const f = t.faces.filter((f) => f.includes(v)).pop(), s = f ? nb.indexOf(f[(f.indexOf(v) + 1) % f.length]) : 0; if (s > 0) nb = nb.slice(s).concat(nb.slice(0, s)); }
  const n = [0, 0, 0];
  for (const f of t.faces) if (f.includes(v)) { const q = faceNormal(t, f); n[0] += q[0]; n[1] += q[1]; n[2] += q[2]; }
  return [at(t, v), nb.map((b) => at(t, b)), unit(n)];
} });
k2(T + "Mesh/FoldAngle", { form: E, run: ([a, b, c, d]) => [a && b && c && d ? foldOf(Float64Array.of(...a, ...b, ...c, ...d)) : null] });

/* HingePoints: the mesh as triangles (a quad split along its shorter diagonal), and for each edge between two of them,
   lowest vertex first: its ends (1, 2) and the tips of the triangle that runs it 2 to 1 (3) and 1 to 2 (4). */
k2(T + "Mesh/HingePoints", { form: E, run: ([m]) => {
  const t = needMesh(m), d = (a, b) => len(sub(at(t, a), at(t, b))), tip = new Map(), out = [[], [], [], []];
  for (const f of t.faces) {
    const tr = f.length === 4 ? (d(f[1], f[3]) < d(f[0], f[2]) ? [[f[0], f[1], f[3]], [f[1], f[2], f[3]]] : [[f[0], f[1], f[2]], [f[0], f[2], f[3]]]) : f.slice(1, -1).map((_, k) => [f[0], f[k + 1], f[k + 2]]);
    for (const [a, b, c] of tr) { tip.set(a + ">" + b, c); tip.set(b + ">" + c, a); tip.set(c + ">" + a, b); }
  }
  const es = [];
  for (const k of tip.keys()) { const [a, b] = k.split(">").map(Number); if (a < b && tip.has(b + ">" + a)) es.push([a, b]); }
  es.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  for (const [a, b] of es) { out[0].push(at(t, a)); out[1].push(at(t, b)); out[2].push(at(t, tip.get(b + ">" + a))); out[3].push(at(t, tip.get(a + ">" + b))); }
  return out;
} });

/* PlanarityAnalysis: a quad's planarity as Kangaroo measures it, how far apart its diagonals pass over their mean
   length (a triangle: 0); M the faces apart, each coloured green (planar) to red (Max or more). */
k2(T + "Mesh/PlanarityAnalysis", { form: E, out: { P: L }, run: ([m, X]) => {
  const t = needMesh(m), P = [], V = [], C = [], F = [], max = X > 0 ? X : 0.01;
  for (const f of t.faces) {
    let p = 0;
    if (f.length === 4) {
      const [a, b, c, e] = f.map((v) => at(t, v)), u = sub(c, a), w = sub(e, b), q = sub(a, b), A = dot(u, u), B = dot(u, w), Cc = dot(w, w), D = dot(u, q), Ee = dot(w, q), den = A * Cc - B * B;
      const s = den > 1e-12 ? (B * Ee - Cc * D) / den : 0, r = den > 1e-12 ? (A * Ee - B * D) / den : Ee / Cc;
      p = len(sub([a[0] + s * u[0], a[1] + s * u[1], a[2] + s * u[2]], [b[0] + r * w[0], b[1] + r * w[1], b[2] + r * w[2]])) / (0.5 * (len(u) + len(w)));
    }
    P.push(p);
    const k = Math.min(1, p / max), col = [Math.round(255 * k), Math.round(255 * (1 - k)), 0, 255];
    F.push(f.map((v) => { V.push(...at(t, v)); C.push(...col); return V.length / 3 - 1; }));
  }
  const out = MS.fromFaces(V, F);
  out.colour = Uint8Array.from(C);
  return [out, P];
} });

/* Combine&Clean: the meshes as one, vertices at one place made one, in Rhino's order (by x, then y, then z, the
   highest first). */
k2(T + "Mesh/Combine&Clean", { form: E, run: ([ms]) => {
  const list = (ms || []).filter(MS.isMesh);
  if (!list.length) return [null];
  const pts = [], fs = [], ids = new Map();
  for (const m of list) {
    const t = topo(m), here = [];
    for (let v = 0; v < t.count; v++) { const p = at(t, v), k = p.join(","); if (!ids.has(k)) { ids.set(k, pts.length); pts.push(p); } here.push(ids.get(k)); }
    for (const f of t.faces) fs.push(f.map((v) => here[v]));
  }
  const order = pts.map((_, i) => i).sort((a, b) => pts[b][0] - pts[a][0] || pts[b][1] - pts[a][1] || pts[b][2] - pts[a][2]), to = new Int32Array(pts.length);
  order.forEach((o, i) => { to[o] = i; });
  return [MS.fromFaces(order.flatMap((o) => pts[o]), fs.map((f) => f.map((v) => to[v])))];
} });

/* MeshCorners: the vertices of the mesh's naked edges where those edges turn, the angle between them under Angle;
   round each edge loop against the faces, from its vertex highest in x, then y, then z. */
k2(T + "Mesh/MeshCorners", { form: E, out: { C: L }, run: ([m, A]) => {
  const t = needMesh(m), lim = A === undefined || A === null ? 2.35619449 : A, n = new Map(), out = [], done = new Set(), go = new Map();
  for (const f of t.faces) f.forEach((v, k) => { const e = key(v, f[(k + 1) % f.length]); n.set(e, (n.get(e) || 0) + 1); });
  for (const f of t.faces) f.forEach((v, k) => { const b = f[(k + 1) % f.length]; if (n.get(key(v, b)) === 1) go.set(b, v); });   // a naked side, walked against its face
  if (!go.size) throw new Error("Object reference not set to an instance of an object.");
  const hi = (a, b) => { const p = at(t, a), q = at(t, b); return q[0] - p[0] || q[1] - p[1] || q[2] - p[2]; };
  for (const s0 of [...go.keys()].sort(hi)) {
    if (done.has(s0)) continue;
    const loop = [];
    for (let v = s0; v !== undefined && !done.has(v); v = go.get(v)) { done.add(v); loop.push(v); }
    loop.forEach((v, i) => { const p = at(t, v), a = at(t, loop[(i + loop.length - 1) % loop.length]), b = at(t, loop[(i + 1) % loop.length]); if (angle(sub(a, p), sub(b, p)) < lim) out.push(p); });
  }
  return [out];
} });

/* ---------- Utility ---------- */
k2(T + "Utility/interconnectPoints", { form: E, run: ([ps]) => {
  const p = (ps || []).filter(Boolean), out = [];
  for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) out.push(line(p[i], p[j]));
  return [out];
} });
const within = (a, b, t) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) <= t;
k2(T + "Utility/removeDuplicatePts", { form: E, run: ([ps, t]) => {
  const tol = t === undefined || t === null ? 0.01 : t, out = [];
  for (const p of ps || []) if (p && !out.some((q) => within(p, q, tol))) out.push(Array.from(p));
  return [out];
} });
k2(T + "Utility/removeDuplicateLines", { form: E, run: ([ls, t]) => {
  const tol = t === undefined || t === null ? 0.01 : t, out = [], kept = [];
  for (const l of ls || []) {
    if (!(l instanceof Paths)) continue;
    const P = l.P, s = 3 * l.start[0], e = 3 * (l.start[1] - 1), a = [P[s], P[s + 1], P[s + 2]], b = [P[e], P[e + 1], P[e + 2]];
    if (kept.some(([c, d]) => (within(a, c, tol) && within(b, d, tol)) || (within(a, d, tol) && within(b, c, tol)))) continue;
    kept.push([a, b]); out.push(line(a, b));
  }
  return [out];
} });
/* SplitAtCorners: a polyline cut where it turns by more than Angle; an open one's ends are corners too. A closed one
   comes from its second point round. */
k2(T + "Utility/SplitAtCorners", { form: E, run: ([c, A]) => {
  if (!(c instanceof Paths)) return [[], []];
  const lim = A === undefined || A === null ? 1 : A, P = c.P, s = c.start[0], n0 = c.start[1] - s, pt = (i) => [P[3 * (s + i)], P[3 * (s + i) + 1], P[3 * (s + i) + 2]];
  let pts = Array.from({ length: n0 }, (_, i) => pt(i));
  const shut = n0 > 2 && within(pts[0], pts[n0 - 1], 1e-9);
  if (shut) pts = pts.slice(1, n0 - 1).concat([pts[0]]);           // from the second point, the first last
  const n = pts.length, turn = (i) => angle(sub(pts[i], pts[(i + n - 1) % n]), sub(pts[(i + 1) % n], pts[i])) > lim;
  const cs = [];
  for (let i = 0; i < n; i++) if (shut ? turn(i) : i === 0 || i === n - 1 || turn(i)) cs.push(i);
  if (!cs.length) return [[], [poly(shut ? pts.concat([pts[0]]) : pts)]];
  const parts = [];
  for (let k = 0; k + 1 < cs.length; k++) parts.push(poly(pts.slice(cs[k], cs[k + 1] + 1)));
  if (shut) { const a = cs[cs.length - 1], b = cs[0]; parts.push(poly(pts.slice(a).concat(pts.slice(0, b + 1)))); }
  return [cs.map((i) => pts[i]), parts];
} });
/* DotDisplay: its points drawn in the view (Kangaroo draws them as dots; it gives nothing out). */
k2(T + "Utility/DotDisplay", { form: "tree", run: () => [] });
SHOWN["k2.utility.dotdisplay"] = [0];
