/* motus · Nodes: Kangaroo2's goals built last: G2, NoFoldThrough, Conicalize, Developablize, LiveSoap, SoftBodyCollide. Their source
   is not published and their rules are not learnt from Rhino's answers (tests/gh_parity/known_k2b.json says where
   they differ): each does what Kangaroo's documentation says it is for, in the solver's way (moves and weights).
     G2              five control points about a joint (two curves' last and first three): the middle three onto one
                     line (the joint a quarter of the way, its neighbours back as their arms share it), then the two
                     outer points across it toward one curvature (h / arm squared the same both sides).
     NoFoldThrough   a hinge (fold start, end, two tips) whose sides may fold up to each other but not pass through:
                     once the fold has passed the closed position it is turned back to it (Kangaroo errors on this
                     component: built as documented).
     Conicalize      every inside vertex of four quads made conical (the two pairs of opposite angles round it the
                     same sum): the vertex and its four neighbours moved down that difference's gradient.
     LiveSoap        a soap film over the mesh (each triangle's corners as SoapFilm moves them), with its volume held
                     (UseVolume, changed by VolumeChange); Kangaroo also remeshes as it relaxes: not here.
     SoftBodyCollide closed meshes kept apart: a vertex inside another mesh pushed half way out to its nearest point,
                     that triangle's corners pushed back as much. */
import { GOALS, goal, k2 } from "./kangaroo_core.js";
import { hinge, topo, nearTri, trisOf, eigen3 } from "./kangaroo_goals.js";
import * as MS from "../core/mesh.js";

const E = "each", T = "Kangaroo2/";
const num = (k, d) => (typeof k === "number" && Number.isFinite(k) ? k : d);
const at = (X, i) => [X[3 * i], X[3 * i + 1], X[3 * i + 2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(a[0], a[1], a[2]);
const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const put = (M, j, m, s = 1) => { M[3 * j] += m[0] * s; M[3 * j + 1] += m[1] * s; M[3 * j + 2] += m[2] * s; };
const needMesh = (m) => { if (!MS.isMesh(m)) throw new Error("A mesh is needed"); return m; };
const triangles = (t) => t.faces.flatMap((f) => f.slice(2).map((_, k) => [f[0], f[k + 1], f[k + 2]]));

/* ---------- G2 ---------- */
GOALS.G2 = { calc(g, X, I, o, M, W) {
  const p = [0, 1, 2, 3, 4].map((j) => at(X, I[o + j])), u = sub(p[3], p[1]), l2 = dot(u, u);
  if (!(l2 > 0)) return;
  const f = dot(sub(p[2], p[1]), u) / l2, foot = [0, 1, 2].map((c) => p[1][c] + f * u[c]), d = sub(foot, p[2]);
  put(M, o + 2, d, 0.25); put(M, o + 1, d, -0.25 * (1 - f)); put(M, o + 3, d, -0.25 * f);            // onto one line: the arms share the joint's move
  const t = u.map((v) => v / Math.sqrt(l2)), a = len(sub(p[2], p[1])), b = len(sub(p[3], p[2]));
  const off = (q, from) => { const v = sub(q, from), s = dot(v, t); return [v[0] - s * t[0], v[1] - s * t[1], v[2] - s * t[2]]; };
  const h0 = off(p[0], p[1]), h4 = off(p[4], p[3]), k0 = len(h0) / (a * a || 1), k4 = len(h4) / (b * b || 1), k = (k0 + k4) / 2;
  if (len(h0) > 1e-12) put(M, o, h0, 0.25 * (k / k0 - 1));
  if (len(h4) > 1e-12) put(M, o + 4, h4, 0.25 * (k / k4 - 1));
  for (let j = 0; j < 5; j++) W[o + j] = g.k;
} };
k2(T + "Goals-Angle/G2", { form: E, run: ([ps, k]) => {
  const P = (ps || []).filter((q) => q && q.length >= 3);
  if (P.length !== 5) throw new Error("G2 takes 5 points: the last 3 control points of one curve and the first 3 of the next, the joint shared");
  return [goal("G2", P.flatMap((q) => [q[0], q[1], q[2]]), { k: num(k, 1) })];
} });

/* ---------- NoFoldThrough (Goals-Mesh) ---------- */
GOALS.NoFoldThrough = {
  init: () => ({ side: 0 }),
  calc(g, X, I, o, M, W, st) {
    hinge({ k: g.k }, X, I, o, M, W, (now) => {
      if (!st.side) st.side = Math.sign(now);                     // the side it folds on, from the first fold it has
      return st.side && Math.sign(now) !== st.side && Math.abs(now) > Math.PI / 2 ? st.side * Math.PI : now;   // passed through closed: back to closed
    });
  },
};
k2(T + "Goals-Mesh/NoFoldThrough", { form: E, run: ([a, b, c, d, k]) => {
  if (!a || !b || !c || !d) throw new Error("FoldStart, FoldEnd, Tip1 and Tip2 are needed");
  return [goal("NoFoldThrough", [...a, ...b, ...c, ...d].slice(0, 12), { k: num(k, 1) })];
} });

/* ---------- Conicalize ---------- */
function conicalErr(X, I, o) {                                       // (a1 + a3) - (a2 + a4) round the vertex (point 0), the neighbours 1..4 in turn
  const v = at(X, I[o]), n = [1, 2, 3, 4].map((j) => sub(at(X, I[o + j]), v));
  const ang = (x, y) => Math.atan2(len(cr(x, y)), dot(x, y)), a = [0, 1, 2, 3].map((j) => ang(n[j], n[(j + 1) % 4]));
  return a[0] + a[2] - a[1] - a[3];
}
GOALS.Conicalize = { calc(g, X, I, o, M, W) {
  const e = conicalErr(X, I, o), h = 1e-6, G = new Float64Array(15), Y = Float64Array.from(X);
  let g2 = 0;
  for (let j = 0; j < 5; j++) for (let c = 0; c < 3; c++) { const q = 3 * I[o + j] + c; Y[q] += h; G[3 * j + c] = (conicalErr(Y, I, o) - e) / h; Y[q] -= h; g2 += G[3 * j + c] ** 2; }
  if (!(g2 > 0)) return;
  for (let j = 0; j < 5; j++) { for (let c = 0; c < 3; c++) M[3 * (o + j) + c] = (-e * G[3 * j + c]) / g2; W[o + j] = g.k; }
} };
k2(T + "Goals-Mesh/Conicalize", { form: E, out: { C: { list: true } }, run: ([m, k]) => {
  const t = topo(needMesh(m)), out = [], P = t.P;
  for (let v = 0; v < t.count; v++) {
    const fs = t.faces.filter((f) => f.includes(v));
    if (fs.length !== 4 || fs.some((f) => f.length !== 4)) continue;
    const next = new Map(fs.map((f) => { const k0 = f.indexOf(v); return [f[(k0 + 1) % 4], f[(k0 + 3) % 4]]; }));   // round the vertex, face by face
    if (next.size !== 4) continue;                                  // a vertex on the edge: its ring is not closed
    const ring = [next.keys().next().value];
    while (ring.length < 4 && next.has(ring[ring.length - 1])) ring.push(next.get(ring[ring.length - 1]));
    if (ring.length !== 4 || next.get(ring[3]) !== ring[0]) continue;
    out.push(goal("Conicalize", [v, ...ring].flatMap((i) => [P[3 * i], P[3 * i + 1], P[3 * i + 2]]), { k: num(k, 1) }));
  }
  return [out];
} });

/* ---------- Developablize: each inside vertex's star flattened toward a developable one (Stein, Grinspun & Crane's
   covariance energy: the smallest eigenvalue of the sum of its triangles' normals' n n^T, each by its angle at the
   vertex), the vertex and its ring moved down that energy's gradient ---------- */
function starEnergy(X, I, o, n, open) {
  const v = at(X, I[o]), A = [0, 0, 0, 0, 0, 0];
  for (let j = 1; j <= n - (open ? 1 : 0); j++) {
    const a = sub(at(X, I[o + j]), v), b = sub(at(X, I[o + (j % n) + 1]), v), c = cr(a, b), l = len(c);
    if (!(l > 0)) continue;
    const u = c.map((x) => x / l), th = Math.atan2(l, dot(a, b));
    A[0] += th * u[0] * u[0]; A[1] += th * u[0] * u[1]; A[2] += th * u[0] * u[2]; A[3] += th * u[1] * u[1]; A[4] += th * u[1] * u[2]; A[5] += th * u[2] * u[2];
  }
  return eigen3(A).values[0];
}
GOALS.Developablize = { calc(g, X, I, o, M, W) {
  const n = g.P.length / 3 - 1, e = starEnergy(X, I, o, n, g.open), h = 1e-6, G = new Float64Array(3 * (n + 1)), Y = Float64Array.from(X);
  let g2 = 0;
  for (let j = 0; j <= n; j++) for (let c = 0; c < 3; c++) { const q = 3 * I[o + j] + c; Y[q] += h; G[3 * j + c] = (starEnergy(Y, I, o, n, g.open) - e) / h; Y[q] -= h; g2 += G[3 * j + c] ** 2; }
  if (!(g2 > 1e-24) || !(e > 1e-15)) { for (let j = 0; j <= n; j++) W[o + j] = g.k; return; }
  for (let j = 0; j <= n; j++) { for (let c = 0; c < 3; c++) M[3 * (o + j) + c] = (-e * G[3 * j + c]) / g2; W[o + j] = g.k; }
} };
/* the ring round vertex v in turn: { ring, open } (open: on the mesh's edge, the ring from one edge neighbour to the
   other), or null where its faces do not go round it in one turn */
function ringOf(t, v) {
  const fs = t.faces.filter((f) => f.includes(v)), next = new Map();
  for (const f of fs) { const k0 = f.indexOf(v); next.set(f[(k0 + 1) % f.length], f[(k0 + f.length - 1) % f.length]); }
  if (next.size !== fs.length || !fs.length) return null;
  const ends = new Set(next.values()), start = [...next.keys()].find((a) => !ends.has(a)), open = start !== undefined;
  const ring = [open ? start : next.keys().next().value];
  while (ring.length < fs.length + (open ? 1 : 0) && next.has(ring[ring.length - 1])) ring.push(next.get(ring[ring.length - 1]));
  if (open) return ring.length === fs.length + 1 ? { ring, open } : null;
  return ring.length === fs.length && next.get(ring[ring.length - 1]) === ring[0] ? { ring, open } : null;
}
k2(T + "Goals-Mesh/Developablize", { form: E, out: { D: { list: true } }, run: ([m, k]) => {
  const t = topo(needMesh(m)), P = t.P, out = [];
  for (let v = 0; v < t.count; v++) { const r = ringOf(t, v); if (r) out.push(goal("Developablize", [v, ...r.ring].flatMap((i) => [P[3 * i], P[3 * i + 1], P[3 * i + 2]]), { open: r.open, k: num(k, 1) })); }
  return [out];
} });

/* ---------- LiveSoap ---------- */
GOALS.LiveSoap = {
  init: (g) => ({ V: g.V0 + g.dV }),
  calc(g, X, I, o, M, W, st) {
    const F = g.tri, n = g.P.length / 3;
    let vol = 0, area = 0;
    const N = [];
    for (let f = 0; f < F.length; f += 3) {
      const a = at(X, I[o + F[f]]), b = at(X, I[o + F[f + 1]]), c = at(X, I[o + F[f + 2]]), ab = sub(b, a), bc = sub(c, b), ca = sub(a, c), nn = cr(ab, bc), l = len(nn) || 1, u = nn.map((x) => x / l);
      const v0 = cr(bc, u).map((x) => 0.5 * x), v1 = cr(ca, u).map((x) => 0.5 * x);                     // SoapFilm's moves
      put(M, o + F[f], v0); put(M, o + F[f + 1], v1); put(M, o + F[f + 2], [-v0[0] - v1[0], -v0[1] - v1[1], -v0[2] - v1[2]]);
      N.push(cr(ab, sub(c, a))); vol += dot(N[N.length - 1], a) / 6; area += l / 2;
    }
    const cnt = new Float64Array(n);
    for (let f = 0; f < F.length; f++) cnt[F[f]]++;
    for (let j = 0; j < n; j++) if (cnt[j]) { for (let c = 0; c < 3; c++) M[3 * (o + j) + c] /= cnt[j]; W[o + j] = g.k; }
    if (g.useV && area > 0) {                                        // the volume held: every corner out along its triangles' normals
      const off = (st.V - vol) / area;
      for (let f = 0, q = 0; f < F.length; f += 3, q++) for (let s = 0; s < 3; s++) put(M, o + F[f + s], N[q], off / (3 * cnt[F[f + s]]));
    }
  },
  out(g, X, I, o) { const n = g.P.length / 3, P = new Float32Array(3 * n); for (let j = 0; j < n; j++) P.set(at(X, I[o + j]), 3 * j); return MS.moved(g.mesh, P); },
};
k2(T + "Goals-Mesh/LiveSoap", { form: E, run: ([m, useV, dV, k]) => {
  const t = topo(needMesh(m)), tri = Uint32Array.from(triangles(t).flat());
  let V0 = 0;
  for (let f = 0; f < tri.length; f += 3) { const a = at(t.P, tri[f]), b = at(t.P, tri[f + 1]), c = at(t.P, tri[f + 2]); V0 += dot(cr(sub(b, a), sub(c, a)), a) / 6; }
  return [goal("LiveSoap", t.P, { tri, mesh: MS.fromFaces(Float32Array.from(t.P), t.faces), useV: !!useV, V0, dV: num(dV, 0), k: num(k, 1) })];
} });

/* ---------- SoftBodyCollide (Goals-Col) ---------- */
GOALS.SoftBodyCollide = { calc(g, X, I, o, M, W) {
  const { starts, tris } = g, nm = starts.length - 1, q = [0, 0, 0, 0];
  const P = new Float64Array(g.P.length);
  for (let j = 0; j < P.length / 3; j++) P.set(at(X, I[o + j]), 3 * j);
  for (let a = 0; a < nm; a++) for (let b = 0; b < nm; b++) {
    if (a === b) continue;
    const T = tris[b];
    for (let v = starts[a]; v < starts[a + 1]; v++) {
      const x = at(P, v);
      nearTri(P, T, x[0], x[1], x[2], q);
      const f = 3 * q[3], i0 = T[f], i1 = T[f + 1], i2 = T[f + 2], n = cr(sub(at(P, i1), at(P, i0)), sub(at(P, i2), at(P, i0))), d = [q[0] - x[0], q[1] - x[1], q[2] - x[2]];
      if (dot(d, n) <= 0) continue;                                  // outside the other mesh (its normals face out)
      put(M, o + v, d, 0.5); W[o + v] = g.k;
      for (const i of [i0, i1, i2]) { put(M, o + i, d, -0.5 / 3); W[o + i] = g.k; }
    }
  }
} };
k2(T + "Goals-Col/SoftBodyCollide", { form: E, run: ([ms, k]) => {
  const list = (ms || []).filter(MS.isMesh);
  if (!list.length) throw new Error("Meshes has no meshes");
  const P = [], starts = [0], tris = [];
  for (const m of list) { const s = P.length / 3; for (let v = 0; v < m.P.length; v++) P.push(m.P[v]); tris.push(Uint32Array.from(trisOf(m), (i) => i + s)); starts.push(P.length / 3); }
  return [goal("SoftBodyCollide", P, { starts, tris, k: num(k, 10) })];
} });
