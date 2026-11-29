/* motus · Nodes: the Surface tab's fitted surfaces (Network Surface, Patch, Fit Loft), Fillet Edge, trims, Geodesic and
   Offset on Srf, and what cuts surfaces and breps (Surface | Line, Surface | Curve, Surface Split, Split / Trim with Brep(s)).
   Checked against Rhino 8's answers: tests/gh_parity/fixtures/q2 (extra_cases_q2.py), by tests/graph/q2.test.mjs.
   A surface is a mesh with a grid (surface2.js): read at shares 0-1 both ways. A trimmed surface is a mesh that carries
   m.trim = { base (the whole surface, a grid), rings (its outline, then its holes, as [s, t] shares of base) }. A flat
   region (Boundary Surfaces) is read as Rhino makes it: of four corners, the four-cornered surface untrimmed; of three, the
   parallelogram on its first two edges trimmed to the triangle; else the rectangle round it in its plane (x along its
   longest edge), 1 % larger each way, trimmed by its outline. A curve on a surface is one within 2 mm of it (curves are
   sampled within 1 mm).
   What Rhino fits is matched by its shape: Fit Loft exactly (each curve's points at the Greville shares of its length
   are the control points), Network Surface as a Gordon surface through the curves (by their lengths), Patch as a thin
   plate through the curves and points, Fillet Edge on a box (rolling ball: round, a sphere where three meet; chamfer).
   Not here: Text On Surface (needs the fonts' outlines). */
import { gh } from "./kit.js";
import { PORTS } from "./ports.js";
import { Paths } from "../core/paths.js";
import * as MS from "../core/mesh.js";
import { add, sub, mul, dot, cross, len, unit } from "./vector.js";
import { poly, FINE, arcSteps, piece, at as cAt } from "./curve.js";
import { regions } from "./surface.js";
import { triTree, rayHit } from "./mesh2.js";

const E = "each", MESH = { type: "mesh" }, ANY = { type: "data" }, ON = 2 * FINE;

/* Grasshopper's ports of these nodes (not in ports.js), read from Rhino 8 (fixtures/q2: defaults). */
const Q2 = {"Surface/Freeform/Patch":{"guid":"57b2184c-8931-4e70-9220-612ec5b3809a","nick":"Patch","kind":"component","wave":"q2","desc":"Create a patch surface","in":[["C","Curves","curve","list",1],["P","Points","point","list",1],["S","Spans","integer","item",0,20],["F","Flexibility","number","item",0,1.0],["T","Trim","boolean","item",0,true]],"out":[["P","Patch","surface","item"]]},
"Surface/Freeform/Fit Loft":{"guid":"342aa574-1327-4bc2-8daf-203da2a45676","nick":"FitLoft","kind":"component","wave":"q2","desc":"Create a loft fitted through a set of curves.","in":[["C","Curves","curve","list",0],["Nu","Count U","integer","item",0,15],["Du","Degree U","integer","item",0,5],["Dv","Degree V","integer","item",0,5]],"out":[["S","Surface","surface","item"]]},
"Surface/Freeform/Network Surface":{"guid":"71506fa8-9bf0-432d-b897-b2e0c5ac316c","nick":"NetSurf","kind":"component","wave":"q2","desc":"Create a surface from curve networks","in":[["U","Curves U","curve","list",0],["V","Curves V","curve","list",0],["C","Continuity","integer","item",0,2]],"out":[["S","Surface","surface","item"]]},
"Surface/Util/Fillet Edge":{"guid":"4b87eb13-f87c-4ff1-ae0e-6c9f1f2aecbd","nick":"FilEdge","kind":"component","wave":"q2","desc":"Fillet some edges of a brep.","in":[["S","Shape","brep","item",0],["B","Blend","integer","item",0,0],["M","Metric","integer","item",0,0],["E","Edges","integer","list",1],["R","Radii","number","list",1]],"out":[["B","Result","brep","item"]]},
"Surface/Util/Untrim":{"guid":"fa92858a-a180-4545-ad4d-0dc644b3a2a8","nick":"Untrim","kind":"component","wave":"q2","desc":"Remove all trim curves from a surface.","in":[["S","Surface","surface","item",0]],"out":[["S","Surface","surface","item"]]},
"Surface/Util/Copy Trim":{"guid":"5d192b90-1ae3-4439-bbde-b05976fc4ac3","nick":"Trim","kind":"component","wave":"q2","desc":"Copy UV trim data from one surface to another.","in":[["S","Source","surface","item",0],["T","Target","surface","item",0]],"out":[["S","Surface","surface","item"]]},
"Surface/Util/Retrim":{"guid":"a1da39b7-6387-4522-bf2b-2eaee6b14072","nick":"Retrim","kind":"component","wave":"q2","desc":"Retrim a surface based on 3D trim data from another surface.","in":[["S","Source","surface","item",0],["T","Target","surface","item",0]],"out":[["S","Surface","surface","item"]]},
"Surface/Analysis/Point In Trim":{"guid":"f881810b-96de-4668-a95a-f9a6d683e65c","nick":"TrimInc","kind":"component","wave":"q2","desc":"Test whether a {uv} coordinate is inside the trimmed portion of a surface","in":[["S","Surface","surface","item",0],["P","UV Point","point","item",0]],"out":[["I","Inclusion","boolean","item"]]},
"Curve/Spline/Geodesic":{"guid":"ce5963b4-1cea-4f71-acd2-a3c28ab85662","nick":"Geodesic","kind":"component","wave":"q2","desc":"Construct a surface geodesic between two points.","in":[["S","Surface","surface","item",0],["S","Start","point","item",0],["E","End","point","item",0]],"out":[["G","Geodesic","curve","item"]]},
"Curve/Util/Offset on Srf":{"guid":"b6f5cb51-f260-4c74-bf73-deb47de1bf91","nick":"OffsetS","kind":"component","wave":"q2","desc":"Offset a curve on a surface with a specified distance.","in":[["C","Curve","curve","item",0],["D","Distance","number","item",0,1.0],["S","Surface","surface","item",0]],"out":[["C","Curve","curve","list"]]},
"Intersect/Mathematical/Surface | Line":{"guid":"a834e823-ae01-44d8-9066-c138eeb6f391","nick":"SLX","kind":"component","wave":"q2","desc":"Solve intersection events for a surface and a line.","in":[["S","Surface","surface","item",0],["L","Line","line","item",0]],"out":[["C","Curves","curve","list"],["P","Points","point","list"],["uv","UV Points","point","list"],["N","Normal","vector","list"]]},
"Intersect/Physical/Surface | Curve":{"guid":"68546dd0-aa82-471c-87e9-81cb16ac50ed","nick":"SCX","kind":"component","wave":"q2","desc":"Solve intersection events for a surface and a curve.","in":[["S","Surface","surface","item",0],["C","Curve","curve","item",0]],"out":[["C","Curves","curve","list"],["P","Points","point","list"],["uv","UV Points","point","list"],["N","Normals","vector","list"],["t","Parameters","number","list"],["T","Tangents","vector","list"]]},
"Intersect/Physical/Surface Split":{"guid":"7db14002-c09c-4d7b-9f80-e4e2b00dfa1d","nick":"SrfSplit","kind":"component","wave":"q2","desc":"Split a surface with a bunch of curves.","in":[["S","Surface","surface","item",0],["C","Curves","curve","list",1]],"out":[["F","Fragments","surface","list"]]},
"Intersect/Region/Split with Brep":{"guid":"4bdc2eb0-24ed-4c90-a27b-a32db069eaef","nick":"Split","kind":"component","wave":"q2","desc":"Split a curve with a Brep.","in":[["C","Curve","curve","item",0],["B","Brep","brep","item",0]],"out":[["C","Curve","curve","list"],["P","Points","point","list"]]},
"Intersect/Region/Split with Breps":{"guid":"5b742537-9bcb-4f06-9613-866da5bf845e","nick":"Split","kind":"component","wave":"q2","desc":"Split a curve with multiple Breps.","in":[["C","Curve","curve","item",0],["B","Brep","brep","list",0]],"out":[["C","Curve","curve","list"],["P","Points","point","list"]]},
"Intersect/Region/Trim with Brep":{"guid":"3eba04bc-00e8-416d-b58f-a3dc8b3e22e2","nick":"Trim","kind":"component","wave":"q2","desc":"Trim a curve with a Brep.","in":[["C","Curve","curve","item",0],["B","Brep","brep","item",0]],"out":[["Ci","Inside","curve","list"],["Co","Outside","curve","list"]]},
"Intersect/Region/Trim with Breps":{"guid":"916e7ebc-524c-47ce-8936-e50a09a7b43c","nick":"Trim","kind":"component","wave":"q2","desc":"Trim a curve with multiple Breps.","in":[["C","Curve","curve","item",0],["B","Brep","brep","list",0]],"out":[["Ci","Inside","curve","list"],["Co","Outside","curve","list"]]}};
for (const k in Q2) if (!PORTS[k]) PORTS[k] = Q2[k];

/* ---------- B-splines (as surface2.js) ---------- */
function spanOf(n, d, U, t) {
  if (t >= U[n]) { let s = n - 1; while (s > d && U[s] >= U[n]) s--; return s; }
  if (t <= U[d]) return d;
  let lo = d, hi = n;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (t < U[m]) hi = m; else lo = m; }
  return lo;
}
const SCRATCH = new Map();
/** The d + 1 basis functions at t of span s and their derivatives up to k (the NURBS Book, A2.3), in buffers kept for
    reuse (slot: one set each, so two can be held at once): read them before the next call with the same slot. */
function basis(s, t, d, U, k, slot = 0) {
  const key = (d * 8 + k) * 2 + slot;
  let B = SCRATCH.get(key);
  if (!B) SCRATCH.set(key, B = { ndu: Array.from({ length: d + 1 }, () => new Float64Array(d + 1)), left: new Float64Array(d + 1), right: new Float64Array(d + 1), a: [new Float64Array(d + 1), new Float64Array(d + 1)], out: Array.from({ length: k + 1 }, () => new Float64Array(d + 1)) });
  const { ndu, left, right, a, out } = B;
  ndu[0][0] = 1;
  for (let j = 1; j <= d; j++) {
    left[j] = t - U[s + 1 - j]; right[j] = U[s + j] - t;
    let saved = 0;
    for (let r = 0; r < j; r++) { ndu[j][r] = right[r + 1] + left[j - r]; const tmp = ndu[r][j - 1] / ndu[j][r]; ndu[r][j] = saved + right[r + 1] * tmp; saved = left[j - r] * tmp; }
    ndu[j][j] = saved;
  }
  for (let j = 0; j <= d; j++) out[0][j] = ndu[j][d];
  for (let r = 0; r <= d; r++) {
    let s1 = 0, s2 = 1; a[0].fill(0); a[1].fill(0); a[0][0] = 1;
    for (let q = 1; q <= k; q++) {
      let dd = 0;
      const rk = r - q, pk = d - q;
      if (r >= q) { a[s2][0] = a[s1][0] / ndu[pk + 1][rk]; dd = a[s2][0] * ndu[rk][pk]; }
      const j1 = rk >= -1 ? 1 : -rk, j2 = r - 1 <= pk ? q - 1 : d - r;
      for (let j = j1; j <= j2; j++) { a[s2][j] = (a[s1][j] - a[s1][j - 1]) / ndu[pk + 1][rk + j]; dd += a[s2][j] * ndu[rk + j][pk]; }
      if (r <= pk) { a[s2][q] = -a[s1][q - 1] / ndu[pk + 1][r]; dd += a[s2][q] * ndu[r][pk]; }
      out[q][r] = dd; const x = s1; s1 = s2; s2 = x;
    }
  }
  let f = d;
  for (let q = 1; q <= k; q++) { for (let j = 0; j <= d; j++) out[q][j] *= f; f *= d - q; }
  for (let q = d + 1; q <= k; q++) out[q].fill(0);
  return out;
}
const clamped = (n, d) => { const k = new Float64Array(n + d + 1); for (let i = 0; i < k.length; i++) k[i] = Math.min(Math.max(i - d, 0), n - d); return k; };
/** A B-spline surface's point and derivatives at shares s, t of dom: [P, Su, Sv, Suu, Suv, Svv]. */
function srfAt(f, s, t) {
  const [a, b, c, e] = f.dom, u = a + s * (b - a), v = c + t * (e - c), su = spanOf(f.nu, f.du, f.ku, Math.min(Math.max(u, f.ku[f.du]), f.ku[f.nu])), sv = spanOf(f.nv, f.dv, f.kv, Math.min(Math.max(v, f.kv[f.dv]), f.kv[f.nv]));
  const Nu = basis(su, u, f.du, f.ku, 2, 0), Nv = basis(sv, v, f.dv, f.kv, 2, 1), ku = b - a, kv = e - c, o = new Float64Array(18);
  const [N0, N1, N2] = Nu, [M0, M1, M2] = Nv;
  for (let i = 0; i <= f.du; i++) for (let j = 0; j <= f.dv; j++) {
    const q = 3 * ((su - f.du + i) * f.nv + (sv - f.dv + j)), x = f.cp[q], y = f.cp[q + 1], z = f.cp[q + 2];
    const g0 = N0[i] * M0[j], g1 = N1[i] * M0[j] * ku, g2 = N0[i] * M1[j] * kv, g3 = N2[i] * M0[j] * ku * ku, g4 = N1[i] * M1[j] * ku * kv, g5 = N0[i] * M2[j] * kv * kv;
    o[0] += g0 * x; o[1] += g0 * y; o[2] += g0 * z; o[3] += g1 * x; o[4] += g1 * y; o[5] += g1 * z; o[6] += g2 * x; o[7] += g2 * y; o[8] += g2 * z;
    o[9] += g3 * x; o[10] += g3 * y; o[11] += g3 * z; o[12] += g4 * x; o[13] += g4 * y; o[14] += g4 * z; o[15] += g5 * x; o[16] += g5 * y; o[17] += g5 * z;
  }
  return [[o[0], o[1], o[2]], [o[3], o[4], o[5]], [o[6], o[7], o[8]], [o[9], o[10], o[11]], [o[12], o[13], o[14]], [o[15], o[16], o[17]]];
}
/** Solves A x = rhs (rows of numbers on the right): dense, with pivots. */
function solve(A, rhs) {
  const n = A.length, M = A.map((r) => Float64Array.from(r)), R = rhs.map((r) => Float64Array.from(r));
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]]; [R[c], R[p]] = [R[p], R[c]];
    if (Math.abs(M[c][c]) < 1e-300) throw new Error("The points cannot be fitted");
    for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; if (!f) continue; for (let k = c; k < n; k++) M[r][k] -= f * M[c][k]; for (let k = 0; k < R[r].length; k++) R[r][k] -= f * R[c][k]; }
  }
  for (let c = n - 1; c >= 0; c--) for (let k = 0; k < R[c].length; k++) { let s = R[c][k]; for (let r = c + 1; r < n; r++) s -= M[c][r] * R[r][k]; R[c][k] = s / M[c][c]; }
  return R;
}
/** Through points Q (rows of numbers) at parameters ts, degree d, knots by averaging (the NURBS Book, A9.1). */
function interpolate(Q, ts, d) {
  const n = Q.length, U = new Float64Array(n + d + 1);
  for (let i = 0; i <= d; i++) { U[i] = ts[0]; U[n + i] = ts[n - 1]; }
  for (let j = 1; j < n - d; j++) { let s = 0; for (let i = j; i < j + d; i++) s += ts[i]; U[j + d] = s / d; }
  const A = Array.from({ length: n }, () => new Float64Array(n));
  for (let i = 0; i < n; i++) { const s = spanOf(n, d, U, ts[i]), N = basis(s, ts[i], d, U, 0)[0]; for (let j = 0; j <= d; j++) A[i][s - d + j] = N[j]; }
  return { cp: solve(A, Q), knots: U };
}
/** How many samples a span needs each way for the mesh to stay within FINE of the surface. */
function density(f) {
  const { cp, nu, nv, du, dv } = f, q = (i, j) => 3 * (i * nv + j);
  const bend = (a, b, c) => Math.hypot(cp[a] - 2 * cp[b] + cp[c], cp[a + 1] - 2 * cp[b + 1] + cp[c + 1], cp[a + 2] - 2 * cp[b + 2] + cp[c + 2]);
  let bu = 0, bv = 0, tw = 0;
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    if (i > 0 && i + 1 < nu) bu = Math.max(bu, bend(q(i - 1, j), q(i, j), q(i + 1, j)));
    if (j > 0 && j + 1 < nv) bv = Math.max(bv, bend(q(i, j - 1), q(i, j), q(i, j + 1)));
    if (i + 1 < nu && j + 1 < nv) { const a = q(i, j), b = q(i + 1, j), c = q(i, j + 1), e = q(i + 1, j + 1); tw = Math.max(tw, Math.hypot(cp[a] - cp[b] - cp[c] + cp[e], cp[a + 1] - cp[b + 1] - cp[c + 1] + cp[e + 1], cp[a + 2] - cp[b + 2] - cp[c + 2] + cp[e + 2])); }
  }
  let ku = du > 1 ? Math.max(4, Math.sqrt(du * (du - 1) * bu / (8 * FINE))) : 1, kv = dv > 1 ? Math.max(4, Math.sqrt(dv * (dv - 1) * bv / (8 * FINE))) : 1;
  const need = du * dv * tw / (4 * FINE);
  if (ku * kv < need) { const s = Math.sqrt(need / (ku * kv)); ku *= s; kv *= s; }
  return [Math.min(64, Math.ceil(ku - 1e-9)), Math.min(64, Math.ceil(kv - 1e-9))];
}
function samples(U, d, n, lo, hi, per) {
  const ks = [], out = [];
  for (let i = d; i <= n; i++) if (!ks.length || U[i] > ks[ks.length - 1] + 1e-12) ks.push(U[i]);
  const cut = [lo];
  for (const k of ks) if (k > lo + 1e-12 && k < hi - 1e-12) cut.push(k);
  cut.push(hi);
  for (let i = 0; i + 1 < cut.length; i++) for (let s = 0; s < per; s++) out.push(cut[i] + (cut[i + 1] - cut[i]) * s / per);
  out.push(hi);
  return out.map((x) => (x - lo) / (hi - lo));
}
const shares = (n) => Float64Array.from({ length: n }, (_, i) => (n > 1 ? i / (n - 1) : 0));
function gridded(P, nu, nv, u, v, srf = null) {
  const { tri, quad } = MS.gridFaces(nu, nv), m = MS.mesh(P instanceof Float32Array ? P : Float32Array.from(P), tri, null, quad);
  m.grid = { nu, nv, u: u || shares(nu), v: v || shares(nv) };
  if (srf) m.srf = srf;
  return m;
}
/** A B-spline surface as a mesh: sampled, with its grid and itself. */
function fromSrf(f) {
  const [pu, pv] = density(f), us = samples(f.ku, f.du, f.nu, f.dom[0], f.dom[1], pu), vs = samples(f.kv, f.dv, f.nv, f.dom[2], f.dom[3], pv);
  const P = new Float32Array(3 * us.length * vs.length);
  us.forEach((s, i) => vs.forEach((t, j) => P.set(srfAt(f, s, t)[0], 3 * (i * vs.length + j))));
  return gridded(P, us.length, vs.length, Float64Array.from(us), Float64Array.from(vs), f);
}
const srfOf = (nu, nv, du, dv, cp, ku = null, kv = null) => { ku = ku || clamped(nu, du); kv = kv || clamped(nv, dv); return { du, dv, nu, nv, ku, kv, cp: Float64Array.from(cp), dom: [ku[du], ku[nu], kv[dv], kv[nv]] }; };

/* ---------- reading a surface ---------- */
const pt = (c, i) => [c.P[3 * i], c.P[3 * i + 1], c.P[3 * i + 2]];
const vtx = (m, i) => [m.P[3 * i], m.P[3 * i + 1], m.P[3 * i + 2]];
const curveIn = (c) => { if (!(c instanceof Paths) || c.points < 2) throw new Error("A curve of two points or more is needed"); return c; };
const ptsOf = (c) => Array.from({ length: c.points }, (_, i) => pt(c, i));
function note(node, text) { if (node && node.status !== "error") { node.status = "warning"; node.message = text; } }
function asMesh(g, what = "A surface") {
  if (MS.isMesh(g)) return g;
  if (g instanceof Paths) { const r = regions([g]); if (r.meshes.length) return r.meshes[0]; }
  throw new Error(what + " is needed");
}
function cell(ps, t) {
  const n = ps.length;
  if (n < 2) return [0, 0];
  let lo = 0, hi = n - 1;
  if (t <= ps[0]) lo = 0; else if (t >= ps[n - 1]) lo = n - 2; else while (hi - lo > 1) { const m = (lo + hi) >> 1; if (t < ps[m]) hi = m; else lo = m; }
  lo = Math.min(lo, n - 2);
  return [lo, (t - ps[lo]) / (ps[lo + 1] - ps[lo] || 1)];
}
/** A grid surface's point and derivatives at shares s, t (its B-spline where it has one, else straight between rows). */
function at(m, s, t) {
  if (m.srf) return srfAt(m.srf, s, t);
  const { nu, nv, u, v } = m.grid, [i, a] = cell(u, s), [j, b] = cell(v, t), q = (i_, j_) => vtx(m, Math.min(Math.max(i_, 0), nu - 1) * nv + Math.min(Math.max(j_, 0), nv - 1));
  const p00 = q(i, j), p10 = q(i + 1, j), p01 = q(i, j + 1), p11 = q(i + 1, j + 1), hu = u[i + 1] - u[i] || 1, hv = v[j + 1] - v[j] || 1;
  const P = [0, 1, 2].map((k) => (1 - a) * (1 - b) * p00[k] + a * (1 - b) * p10[k] + (1 - a) * b * p01[k] + a * b * p11[k]);
  const Su = [0, 1, 2].map((k) => ((1 - b) * (p10[k] - p00[k]) + b * (p11[k] - p01[k])) / hu), Sv = [0, 1, 2].map((k) => ((1 - a) * (p01[k] - p00[k]) + a * (p11[k] - p10[k])) / hv);
  const Suv = [0, 1, 2].map((k) => (p11[k] - p10[k] - p01[k] + p00[k]) / (hu * hv));
  return [P, Su, Sv, [0, 0, 0], Suv, [0, 0, 0]];
}
const normalAt = (d) => unit(cross(d[1], d[2]));
const sizeOf = (m) => { const b = MS.bounds(m); return b ? Math.max(1, ...b.map(Math.abs)) : 1; };
/** The closest point on a grid surface: the nearest grid point (or the given start), then Newton steps.
    -> { s, t, p, d, out (q lies beyond the surface's edge: its nearest point is on the edge, q further on) } */
function closestUV(m, q, s0 = -1, t0 = -1) {
  const { nu, nv, u, v } = m.grid;
  let s = s0, t = t0;
  if (s < 0) {
    let best = Infinity, bi = 0, bj = 0;
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const k = 3 * (i * nv + j), d = (m.P[k] - q[0]) ** 2 + (m.P[k + 1] - q[1]) ** 2 + (m.P[k + 2] - q[2]) ** 2; if (d < best) { best = d; bi = i; bj = j; } }
    s = u[bi]; t = v[bj];
  }
  for (let it = 0; it < 40; it++) {
    const [P, Su, Sv, Suu, Suv, Svv] = at(m, s, t), r = sub(P, q), f = dot(r, Su), g = dot(r, Sv);
    const a = dot(Su, Su) + dot(r, Suu), b = dot(Su, Sv) + dot(r, Suv), c = dot(Sv, Sv) + dot(r, Svv), det = a * c - b * b;
    let ds, dt;
    if (Math.abs(det) > 1e-18 && a > 0 && c > 0) { ds = -(c * f - b * g) / det; dt = -(a * g - b * f) / det; } else { ds = -f / (dot(Su, Su) || 1); dt = -g / (dot(Sv, Sv) || 1); }
    const ns = Math.min(1, Math.max(0, s + ds)), nt = Math.min(1, Math.max(0, t + dt));
    if (Math.abs(ns - s) < 1e-14 && Math.abs(nt - t) < 1e-14) break;
    s = ns; t = nt;
  }
  const [p, Su, Sv] = at(m, s, t), r = sub(q, p), e = 1e-9;
  const out = (s >= 1 && dot(r, Su) > e * len(Su)) || (s <= 0 && dot(r, Su) < -e * len(Su)) || (t >= 1 && dot(r, Sv) > e * len(Sv)) || (t <= 0 && dot(r, Sv) < -e * len(Sv));
  return { s, t, p, d: len(r), out };
}
/** The plane a mesh lies in (as surface2.js: x along world X where it lies flat, else as level as it can), or null. */
function flatPlane(m) {
  if (!m.tri.length) return null;
  const N = MS.triNormals(m), n = [0, 0, 0];
  for (let k = 0; k < N.length; k += 3) { n[0] += N[k]; n[1] += N[k + 1]; n[2] += N[k + 2]; }
  if (!(len(n) > 0)) return null;
  const z = unit(n), a = vtx(m, m.tri[0]);
  let size = 0;
  for (let j = 0; j < m.P.length / 3; j++) { const d = sub(vtx(m, j), a); size = Math.max(size, len(d)); if (Math.abs(dot(d, z)) > 1e-6 * Math.max(1, size)) return null; }
  const ax = Math.abs(z[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1], x = Math.abs(z[2]) > 0.9 ? [1, 0, 0] : unit(sub(ax, mul(z, dot(ax, z))));
  return { o: MS.area(m).centre || a, x, y: cross(z, x), z };
}
/** A mesh's open outlines as loops of points, each in the way its faces go round. */
function loopsOf(m) {
  const { id } = MS.places(m), e = MS.nakedEdges(m), next = new Map(), at_ = new Map(), loops = [], seen = new Set();
  for (let k = 0; k < e.length; k += 2) { next.set(id[e[k]], id[e[k + 1]]); at_.set(id[e[k]], e[k]); }
  for (const a of next.keys()) {
    if (seen.has(a)) continue;
    const L = [];
    for (let p = a; p !== undefined && !seen.has(p); p = next.get(p)) { seen.add(p); L.push(vtx(m, at_.get(p))); }
    if (L.length >= 3) loops.push(L);
  }
  return loops;
}
const area2 = (r) => { let s = 0; for (let k = 0; k < r.length; k++) { const a = r[k], b = r[(k + 1) % r.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
const ccw = (r) => (area2(r) < 0 ? r.slice().reverse() : r);
/** A surface as a base with a grid and its trim: { base, rings } (rings null: the whole of it). */
function trimOf(g) {
  const m = asMesh(g);
  if (m.trim) return m.trim;
  if (m.grid) return { base: m, rings: null };
  const pl = flatPlane(m);
  if (!pl) throw new Error("This mesh has no U and V (a surface made by a Surface node has them)");
  const R = cornered(m);
  if (R) return R;
  const ps = outline(m);
  if (ps) {                                                               // as Rhino: x along the outline's longest edge (the first of equals), z by its winding
    let best = -1, x = null, z = [0, 0, 0];
    for (let k = 0; k < ps.length; k++) { const a = ps[k], b = ps[(k + 1) % ps.length], l = len(sub(b, a)); if (l > best) { best = l; x = unit(sub(b, a)); } z = add(z, cross(a, b)); }
    z = unit(z);
    if (len(z) > 0.5 && Math.abs(dot(z, pl.z)) > 1 - 1e-6) { pl.x = unit(sub(x, mul(z, dot(x, z)))); pl.z = z; pl.y = cross(z, pl.x); }
  }
  const loops = loopsOf(m).map((L) => L.map((p) => { const d = sub(p, pl.o); return [dot(d, pl.x), dot(d, pl.y)]; }));
  if (!loops.length) throw new Error("This mesh has no outline");
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const L of loops) for (const [a, b] of L) { x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b); }
  const w = x1 - x0, h = y1 - y0;                                      // Rhino's plane under a region: 1 % larger each way
  x0 -= 0.01 * w; x1 += 0.01 * w; y0 -= 0.01 * h; y1 += 0.01 * h;
  const P = [];
  for (const a of [x0, x1]) for (const b of [y0, y1]) P.push(...add(add(pl.o, mul(pl.x, a)), mul(pl.y, b)));
  const base = gridded(Float32Array.from(P), 2, 2, null, null, srfOf(2, 2, 1, 1, P));
  const rings = loops.map((L) => L.map(([a, b]) => [(a - x0) / (x1 - x0), (b - y0) / (y1 - y0)])).sort((p, q) => Math.abs(area2(q)) - Math.abs(area2(p)));
  return { base, rings: rings.map((r, k) => (k ? ccw(r).reverse() : ccw(r))) };
}
/** A flat region's outline in its curve's order (a region's first vertices are its outline's points in order), or null. */
function outline(m) {
  const e = MS.nakedEdges(m), nx = new Map(), n = m.P.length / 3;
  for (let k = 0; k < e.length; k += 2) nx.set(e[k], e[k + 1]);
  const seen = new Set();
  for (let p = 0; p !== undefined && !seen.has(p); p = nx.get(p)) seen.add(p);
  for (let k = 0; k < seen.size; k++) if (!seen.has(k) || k >= n) return null;
  const ps = []; for (let k = 0; k < seen.size; k++) ps.push(vtx(m, k));
  return ps.length >= 3 ? ps : null;
}
/** A flat region of three or four corners, as Rhino makes it (from its curve's first corner, u to the next, v to the last):
    three, the parallelogram on its first two edges trimmed to the triangle; four, the four-cornered surface untrimmed. Or null. */
function cornered(m) {
  if (loopsOf(m).length !== 1) return null;
  const ps = outline(m);
  if (!ps) return null;
  const n = ps.length, c = ps.filter((p, k) => { const a = unit(sub(p, ps[(k + n - 1) % n])), b = unit(sub(ps[(k + 1) % n], p)); return len(cross(a, b)) > 1e-5; });
  if (c.length !== 3 && c.length !== 4) return null;
  const o = c[0], q = c.length === 4 ? c[2] : add(c[1], sub(c[2], o)), v = c.length === 4 ? c[3] : c[2], P = [...o, ...v, ...c[1], ...q];
  const base = gridded(Float32Array.from(P), 2, 2, null, null, srfOf(2, 2, 1, 1, P));
  return { base, rings: c.length === 4 ? null : [[[0, 0], [1, 0], [0, 1]]] };
}
/** Is a surface flat with straight lines in uv straight in space (a parallelogram's grid)? */
function affine(m) {
  const { nu, nv, u, v } = m.grid, o = vtx(m, 0), a = sub(vtx(m, (nu - 1) * nv), o), b = sub(vtx(m, nv - 1), o), size = sizeOf(m);
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const p = add(o, add(mul(a, u[i]), mul(b, v[j]))); if (len(sub(p, vtx(m, i * nv + j))) > 1e-9 * size) return false; }
  return true;
}
/** A trimmed surface: base's part inside rings ([s, t] loops, the first the outline), as triangles fine enough to stay on
    it; the trim carried along. place(s, t): where a share is (base's point by default). */
function trimmed(base, rings, place = null) {
  if (!rings) return base;
  const xy = [], idx = [];
  for (const r of rings) { const ring = []; for (const p of r) { ring.push(xy.length / 2); xy.push(p[0], p[1]); } idx.push(ring); }
  const T = MS.fill(xy, idx), flat = !place && affine(base), hu = 1 / Math.max(1, base.grid.nu - 1), hv = 1 / Math.max(1, base.grid.nv - 1);
  const P = [], tri = [], seen = new Map(), where = place || ((s, t) => at(base, s, t)[0]);
  const vert = (s, t) => { const k = s + "," + t; let i = seen.get(k); if (i === undefined) { i = P.length / 3; seen.set(k, i); P.push(...where(s, t)); } return i; };
  for (let k = 0; k < T.length; k += 3) {
    const A = [xy[2 * T[k]], xy[2 * T[k] + 1]], B = [xy[2 * T[k + 1]], xy[2 * T[k + 1] + 1]], C = [xy[2 * T[k + 2]], xy[2 * T[k + 2] + 1]];
    let n = 1;
    if (!flat) for (const [p, q] of [[A, B], [B, C], [C, A]]) n = Math.max(n, Math.ceil(Math.max(Math.abs(q[0] - p[0]) / hu, Math.abs(q[1] - p[1]) / hv) - 1e-9));
    n = Math.min(n, 64);
    const id = [];
    for (let i = 0; i <= n; i++) { const row = []; for (let j = 0; i + j <= n; j++) { const a = i / n, b = j / n; row.push(i === 0 && j === 0 ? vert(A[0], A[1]) : i === n ? vert(B[0], B[1]) : j === n ? vert(C[0], C[1]) : vert(A[0] + (B[0] - A[0]) * a + (C[0] - A[0]) * b, A[1] + (B[1] - A[1]) * a + (C[1] - A[1]) * b)); } id.push(row); }
    for (let i = 0; i < n; i++) for (let j = 0; i + j < n; j++) { tri.push(id[i][j], id[i + 1][j], id[i][j + 1]); if (i + j + 1 < n) tri.push(id[i + 1][j], id[i + 1][j + 1], id[i][j + 1]); }
  }
  const m = MS.mesh(Float32Array.from(P), Uint32Array.from(tri));
  m.trim = { base, rings };
  return m;
}

/* ---------- 2D: rings in shares ---------- */
function inRing(r, p) { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < a[0] + (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1])) c = !c; } return c; }
const inRings = (rs, p) => inRing(rs[0], p) && !rs.slice(1).some((h) => inRing(h, p));
/** Is p on ring r's line (within e)? */
function onRing(r, p, e = 1e-9) {
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[j], b = r[i], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy, f = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
    if (Math.hypot(a[0] + dx * f - p[0], a[1] + dy * f - p[1]) <= e) return true;
  }
  return false;
}
/** Where segments a-b and c-d meet (their ends too): [share along a-b, share along c-d], or null. */
function segX(a, b, c, d) {
  const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]], den = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(den) < 1e-300) return null;
  const w = [c[0] - a[0], c[1] - a[1]], l = (w[0] * s[1] - w[1] * s[0]) / den, m = (w[0] * r[1] - w[1] * r[0]) / den, e = 1e-9;
  return l >= -e && l <= 1 + e && m >= -e && m <= 1 + e ? [Math.min(1, Math.max(0, l)), Math.min(1, Math.max(0, m))] : null;
}
/** Where on ring r a point lies: [edge, share], or null. */
function locate(r, p) {
  let best = null, bd = 1e-7;
  for (let e = 0; e < r.length; e++) {
    const a = r[e], b = r[(e + 1) % r.length], ab = [b[0] - a[0], b[1] - a[1]], l2 = ab[0] ** 2 + ab[1] ** 2, f = l2 > 0 ? Math.min(1, Math.max(0, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1]) / l2)) : 0, d = Math.hypot(a[0] + ab[0] * f - p[0], a[1] + ab[1] * f - p[1]);
    if (d < bd) { bd = d; best = [e, f]; }
  }
  return best;
}
const tidy = (r) => { const o = []; for (const p of r) { const q = o[o.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-12) o.push(p); } while (o.length > 1 && Math.hypot(o[0][0] - o[o.length - 1][0], o[0][1] - o[o.length - 1][1]) <= 1e-12) o.pop(); return o; };
/** A ring cut by a chord from la to lb ([edge, share] each): the part left of the chord (going a to b), then the right. */
function cutRing(R, la, lb, chord) {
  const n = R.length, path = ([ef, tf], [et, tt]) => { const out = []; if (ef === et && tf < tt) return out; let i = (ef + 1) % n; for (let c = 0; c < n; c++) { out.push(R[i]); if (i === et) break; i = (i + 1) % n; } return out; };
  return [tidy([...chord, ...path(lb, la)]), tidy([...chord.slice().reverse(), ...path(la, lb)])];
}
/** Fragments ({ rings }) cut by a polyline in shares, as Rhino splits a face: the part left of the curve keeps its place,
    the right one comes last; a closed curve inside a fragment makes a hole in it and an island (last). */
function splitBy(frags, Q, shut) {
  frags = frags.slice();
  const cross = () => { const xs = []; frags.forEach((f) => { const R = f.rings[0]; for (let i = 0; i + 1 < Q.length; i++) for (let e = 0; e < R.length; e++) { const h = segX(Q[i], Q[i + 1], R[e], R[(e + 1) % R.length]); if (h) xs.push(i + h[0]); } }); xs.sort((a, b) => a - b); return xs.filter((x, k) => !k || x - xs[k - 1] > 1e-9); };
  let xs = cross();
  if (shut) {
    if (!xs.length) {
      const k = frags.findIndex((f) => inRings(f.rings, Q[0]));
      if (k < 0) return frags;
      const isl = ccw(tidy(Q)), f = frags[k], holes = f.rings.slice(1);
      frags[k] = { rings: [f.rings[0], ...holes.filter((h) => !inRing(isl, h[0])), isl.slice().reverse()] };
      frags.push({ rings: [isl, ...holes.filter((h) => inRing(isl, h[0]))] });
      return frags;
    }
    const q0 = xs[0], i0 = Math.floor(q0), O_ = Q.slice(0, -1), n = O_.length, start = qAt(Q, q0), open = [start];      // opened at its first crossing
    for (let k = 1; k <= n; k++) open.push(O_[(i0 + k) % n]);
    open.push(start);
    Q = tidy(open).concat([start]); xs = cross();
  }
  for (let k = 0; k + 1 < xs.length; k++) {
    const q0 = xs[k], q1 = xs[k + 1], mid = qAt(Q, (q0 + q1) / 2), f = frags.findIndex((g) => inRings(g.rings, mid));
    if (f < 0) continue;
    const a = qAt(Q, q0), b = qAt(Q, q1), R = frags[f].rings[0], la = locate(R, a), lb = locate(R, b);
    if (!la || !lb) continue;
    const chord = [a]; for (let i = Math.floor(q0) + 1; i < q1; i++) chord.push(Q[i]); chord.push(b);
    const [r1, r2] = cutRing(R, la, lb, chord), holes = frags[f].rings.slice(1);
    if (r1.length < 3 || r2.length < 3) continue;
    frags[f] = { rings: [r1, ...holes.filter((h) => inRing(r1, h[0]))] };
    frags.push({ rings: [r2, ...holes.filter((h) => !inRing(r1, h[0]))] });
  }
  return frags;
}
const qAt = (Q, q) => { const i = Math.min(Math.floor(q), Q.length - 2), f = q - i; return [Q[i][0] + (Q[i + 1][0] - Q[i][0]) * f, Q[i][1] + (Q[i + 1][1] - Q[i][1]) * f]; };
/** A curve's runs on a surface, in shares: [{ uv: [[s, t]...], shut }]. Where it leaves the surface (past its edge or off
    it) the run ends, found by halving. */
function uvRuns(m, c) {
  const n = c.points, base = affine(m) ? 1 : 8, size = sizeOf(m), look = (tau, g) => { const q = closestUV(m, cAt(c, tau), g ? g.s : -1, g ? g.t : -1); q.on = !q.out && q.d <= ON; q.tau = tau; return q; };
  const taus = [];
  for (let i = 0; i + 1 < n; i++) { const per = Math.max(base, Math.min(256, Math.ceil(64 * len(sub(pt(c, i + 1), pt(c, i))) / size))); for (let k = 0; k < per; k++) taus.push(i + k / per); }
  taus.push(n - 1);
  const qs = taus.map((t) => look(t)), runs = [];
  let run = null;
  const edge = (a, b) => { let lo = a, hi = b; for (let k = 0; k < 50; k++) { const mid = look((lo.tau + hi.tau) / 2, lo.on ? lo : hi); if (mid.on === lo.on) lo = mid; else hi = mid; } return lo.on ? lo : hi; };
  qs.forEach((q, k) => {
    if (k && q.on !== qs[k - 1].on) { const e = edge(qs[k - 1], q); if (q.on) run = [[e.s, e.t]]; else if (run) { run.push([e.s, e.t]); runs.push(run); run = null; } }
    if (q.on) { if (!run) run = []; run.push([q.s, q.t]); }
  });
  if (run && run.length > 1) runs.push(run);
  const shut = runs.length === 1 && qs.every((q) => q.on) && len(sub(pt(c, 0), pt(c, n - 1))) < 1e-9;
  return runs.map((r) => { const u = tidy(r); return { uv: shut ? u.concat([u[0]]) : u, shut }; });
}

/* ---------- Freeform ---------- */
/** A polyline by its length: { p (points), d (lengths to them), L }. */
function arcOf(c) { const p = ptsOf(curveIn(c)), d = new Float64Array(p.length); for (let k = 1; k < p.length; k++) d[k] = d[k - 1] + len(sub(p[k], p[k - 1])); return { p, d, L: d[p.length - 1] }; }
function atLen(a, s) {
  const { p, d } = a, n = p.length;
  if (s <= 0) return p[0].slice();
  if (s >= d[n - 1]) return p[n - 1].slice();
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (d[m] <= s) lo = m; else hi = m; }
  const f = (s - d[lo]) / (d[hi] - d[lo] || 1);
  return [0, 1, 2].map((k) => p[lo][k] + (p[hi][k] - p[lo][k]) * f);
}
/* Fit Loft, as learnt from Rhino's answers: each curve's control points are its points at the Greville shares of its
   length (U: Count U points, degree Degree U, uniform knots), and the curves' rows are the control points across (V). */
gh("Surface/Freeform/Fit Loft", { form: E, out: { S: MESH }, run: ([cs, nu, du, dv], node) => {
  const C = Array.from(cs || []).map(arcOf), nc = C.length;
  if (nc < 2) throw new Error("Fit Loft needs two curves or more");
  if (!(nu >= 2)) throw new Error("Count U must be at least 2");
  if (du < 2) { note(node, "U degree must be at least 2."); du = 2; }
  if (du > nu - 1) { note(node, "U degree may not exceed the point count - 1."); du = nu - 1; }
  if (dv < 2) { note(node, "V degree must be at least 2."); dv = 2; }
  if (dv > nc - 1) { note(node, "V degree may not exceed the curve count - 1."); dv = nc - 1; }
  const K = clamped(nu, du), cp = new Float64Array(3 * nu * nc);
  for (let i = 0; i < nu; i++) { let g = 0; for (let k = 1; k <= du; k++) g += K[i + k]; g /= du * (nu - du); C.forEach((c, j) => cp.set(atLen(c, g * c.L), 3 * (i * nc + j))); }
  return [fromSrf(srfOf(nu, nc, du, dv, cp))];
} });
/** The nearest points of two polylines: { sa, sb (lengths along each), p (halfway) }. */
function nearPair(A, B) {
  let best = Infinity, r = null;
  for (let i = 0; i + 1 < A.p.length; i++) for (let j = 0; j + 1 < B.p.length; j++) {
    const p1 = A.p[i], q1 = A.p[i + 1], p2 = B.p[j], q2 = B.p[j + 1], d1 = sub(q1, p1), d2 = sub(q2, p2), w = sub(p1, p2), a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, w);
    let s = 0, t = 0;
    if (a <= 1e-300 && e <= 1e-300) { s = t = 0; } else if (a <= 1e-300) { t = Math.min(1, Math.max(0, f / e)); } else {
      const c = dot(d1, w);
      if (e <= 1e-300) s = Math.min(1, Math.max(0, -c / a));
      else { const b = dot(d1, d2), den = a * e - b * b; s = den > 1e-300 ? Math.min(1, Math.max(0, (b * f - c * e) / den)) : 0; t = (b * s + f) / e; if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -c / a)); } else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (b - c) / a)); } }
    }
    const x = add(p1, mul(d1, s)), y = add(p2, mul(d2, t)), d = len(sub(x, y));
    if (d < best - 1e-12) { best = d; r = { sa: A.d[i] + s * (A.d[i + 1] - A.d[i]), sb: B.d[j] + t * (B.d[j + 1] - B.d[j]), p: mul(add(x, y), 0.5) }; }
  }
  return r;
}
/** The functions that are 1 at one of the parameters ts and 0 at the others (a cubic spline through them, lower degree for few). */
function cardinal(ts) {
  const n = ts.length;
  if (n === 1) return () => Float64Array.of(1);
  const d = Math.min(3, n - 1), { cp, knots } = interpolate(Array.from({ length: n }, (_, k) => Array.from({ length: n }, (_, q) => (q === k ? 1 : 0))), ts, d);
  return (t) => { const s = spanOf(n, d, knots, t), N = basis(s, t, d, knots, 0)[0], out = new Float64Array(n); for (let j = 0; j <= d; j++) { const c = cp[s - d + j]; for (let q = 0; q < n; q++) out[q] += N[j] * c[q]; } return out; };
}
/** Through points (x_k, y_k), straight between: y at x (x and y rising). */
const pw = (xs, ys, x) => { if (x <= xs[0]) return ys[0]; for (let k = 1; k < xs.length; k++) if (x <= xs[k]) return ys[k - 1] + (ys[k] - ys[k - 1]) * (x - xs[k - 1]) / (xs[k] - xs[k - 1] || 1); return ys[ys.length - 1]; };
/* Network Surface: a Gordon surface. U runs along the U curves, V along the V curves, each curve read by its length
   between its first and last crossing (Rhino's surface ends at the outermost curves); the crossings' shares are evened
   out (each curve stretched between them) and the surface is U curves + V curves - their crossings, blended across by
   splines through the crossings. Continuity is not read (Rhino's answers are alike for all four). */
gh("Surface/Freeform/Network Surface", { form: E, out: { S: MESH }, run: ([us, vs]) => {
  let U = Array.from(us || []).map(arcOf), V = Array.from(vs || []).map(arcOf);
  if (U.length < 2 || V.length < 2) throw new Error("Network Surface needs two curves or more each way");
  let X = U.map((a) => V.map((b) => nearPair(a, b)));
  const size = Math.max(1, ...U.flatMap((a) => a.p.flatMap((p) => p.map(Math.abs))));
  if (X.some((r) => r.some((x) => !x))) throw new Error("The curves do not form a network");
  const mean = (f, n) => { let s = 0; for (let k = 0; k < n; k++) s += f(k); return s / n; };
  const ou = U.map((_, i) => i).sort((a, b) => mean((j) => X[a][j].sb / V[j].L, V.length) - mean((j) => X[b][j].sb / V[j].L, V.length));
  const ov = V.map((_, j) => j).sort((a, b) => mean((i) => X[i][a].sa / U[i].L, U.length) - mean((i) => X[i][b].sa / U[i].L, U.length));
  U = ou.map((i) => U[i]); V = ov.map((j) => V[j]); X = ou.map((i) => ov.map((j) => X[i][j]));
  const m = U.length, n = V.length;
  const ra = U.map((_, i) => [Math.min(...X[i].map((x) => x.sa)), Math.max(...X[i].map((x) => x.sa))]), rb = V.map((_, j) => [Math.min(...X.map((r) => r[j].sb)), Math.max(...X.map((r) => r[j].sb))]);
  if (ra.some(([a, b]) => b - a < 1e-9 * size) || rb.some(([a, b]) => b - a < 1e-9 * size)) throw new Error("The curves do not form a network");
  const A = X.map((r, i) => r.map((x) => (x.sa - ra[i][0]) / (ra[i][1] - ra[i][0]))), B = X.map((r) => r.map((x, j) => (x.sb - rb[j][0]) / (rb[j][1] - rb[j][0])));
  const al = Array.from({ length: n }, (_, j) => mean((i) => A[i][j], m)), be = Array.from({ length: m }, (_, i) => mean((j) => B[i][j], n));
  al[0] = 0; al[n - 1] = 1; be[0] = 0; be[m - 1] = 1;
  for (let k = 1; k < n; k++) if (!(al[k] > al[k - 1])) throw new Error("The curves do not form a network");
  for (let k = 1; k < m; k++) if (!(be[k] > be[k - 1])) throw new Error("The curves do not form a network");
  const Uat = (i, u) => atLen(U[i], ra[i][0] + pw(al, A[i], u) * (ra[i][1] - ra[i][0])), Vat = (j, v) => atLen(V[j], rb[j][0] + pw(be, B.map((r) => r[j]), v) * (rb[j][1] - rb[j][0]));
  const phi = cardinal(be), psi = cardinal(al);
  /* samples: even steps, and every corner of the curves where it falls */
  const steps = (k, curves, lo, ys, xs) => { const out = new Set(); for (let q = 0; q <= k; q++) out.add(q / k); curves.forEach((c, i) => { for (let q = 0; q < c.p.length; q++) { const f = (c.d[q] - lo[i][0]) / (lo[i][1] - lo[i][0]); if (f > 0 && f < 1) out.add(Math.round(pw(ys(i), xs, f) * 1e12) / 1e12); } }); return Float64Array.from([...out].sort((a, b) => a - b)); };
  const uS = steps(48, U, ra, (i) => A[i], al), vS = steps(48, V, rb, (j) => B.map((r) => r[j]), be);
  const P = new Float32Array(3 * uS.length * vS.length), Uu = Array.from(uS, (u) => U.map((_, i) => Uat(i, u))), Ps = Array.from(uS, (u) => psi(u)), Vv = Array.from(vS, (v) => V.map((_, j) => Vat(j, v))), Ph = Array.from(vS, (v) => phi(v));
  for (let a = 0; a < uS.length; a++) for (let b = 0; b < vS.length; b++) {
    const ps = Ps[a], ph = Ph[b], q = [0, 0, 0];
    for (let i = 0; i < m; i++) for (let k = 0; k < 3; k++) q[k] += Uu[a][i][k] * ph[i];
    for (let j = 0; j < n; j++) for (let k = 0; k < 3; k++) q[k] += Vv[b][j][k] * ps[j];
    for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) { const w = ph[i] * ps[j]; if (w) for (let k = 0; k < 3; k++) q[k] -= X[i][j].p[k] * w; }
    P.set(q, 3 * (a * vS.length + b));
  }
  return [gridded(P, uS.length, vS.length, uS, vS)];
} });

/* Patch: a thin plate (least bending) through the curves' points and the points, over their plane; trimmed by the outline
   (the largest closed curve, others inside it holes), else the rectangle round it, a tenth larger each way. Rhino fits its
   patch (Spans, Flexibility): it passes near the points, not through them. */
function eigenSym(C) {                                                // the eigenvectors of a symmetric 3 x 3 (Jacobi), smallest value first
  const A = C.map((r) => r.slice()), V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 50; sweep++) {
    let off = 0; for (let p = 0; p < 3; p++) for (let q = p + 1; q < 3; q++) off += A[p][q] ** 2;
    if (off < 1e-30) break;
    for (let p = 0; p < 3; p++) for (let q = p + 1; q < 3; q++) {
      if (Math.abs(A[p][q]) < 1e-300) continue;
      const th = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < 3; k++) { const akp = A[k][p], akq = A[k][q]; A[k][p] = c * akp - s * akq; A[k][q] = s * akp + c * akq; }
      for (let k = 0; k < 3; k++) { const apk = A[p][k], aqk = A[q][k]; A[p][k] = c * apk - s * aqk; A[q][k] = s * apk + c * aqk; }
      for (let k = 0; k < 3; k++) { const vkp = V[k][p], vkq = V[k][q]; V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq; }
    }
  }
  return [0, 1, 2].sort((a, b) => A[a][a] - A[b][b]).map((k) => [V[0][k], V[1][k], V[2][k]]);
}
gh("Surface/Freeform/Patch", { form: E, out: { P: MESH }, run: ([cs, ps, , , trim]) => {
  const curves = Array.from(cs || []).filter((c) => c instanceof Paths && c.points >= 2), points = Array.from(ps || []).map((p) => [p[0], p[1], p[2]]);
  const all = [...curves.flatMap(ptsOf), ...points];
  if (all.length < 3) throw new Error("Patch needs a curve or three points");
  const o = mul(all.reduce((s, p) => add(s, p), [0, 0, 0]), 1 / all.length), Cv = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const p of all) { const d = sub(p, o); for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) Cv[a][b] += d[a] * d[b]; }
  let z = eigenSym(Cv)[0];
  const shut = curves.filter((c) => c.points > 3 && len(sub(pt(c, 0), pt(c, c.points - 1))) < 1e-9);
  if (shut.length) { const r = ptsOf(shut[0]); let n = [0, 0, 0]; for (let k = 0; k + 1 < r.length; k++) n = add(n, cross(sub(r[k], o), sub(r[k + 1], o))); if (dot(n, z) < 0) z = mul(z, -1); } else if (z[2] < 0) z = mul(z, -1);
  const x = Math.abs(z[2]) > 0.9 ? unit(sub([1, 0, 0], mul(z, z[0]))) : unit(sub([0, 0, 1], mul(z, z[2]))), y = cross(z, x), loc = (p) => { const d = sub(p, o); return [dot(d, x), dot(d, y), dot(d, z)]; };
  let size = 0; for (const p of all) size = Math.max(size, len(sub(p, o)));
  const step = size / 24, K = [];                                     // the plate's points: the curves every step, and the points
  const push = (p) => { const q = loc(p); if (!K.some((k) => Math.hypot(k[0] - q[0], k[1] - q[1]) < 1e-9 * size)) K.push(q); };
  for (const c of curves) for (let i = 0; i + 1 < c.points; i++) { const a = pt(c, i), b = pt(c, i + 1), k = Math.max(1, Math.ceil(len(sub(b, a)) / step)); for (let q = 0; q < k; q++) push(add(a, mul(sub(b, a), q / k))); if (i + 2 === c.points) push(b); }
  for (const p of points) push(p);
  const N = K.length, phi = (r) => (r > 0 ? r * r * Math.log(r) : 0), M = Array.from({ length: N + 3 }, () => new Float64Array(N + 3)), rhs = [];
  for (let i = 0; i < N; i++) { for (let j = 0; j < N; j++) M[i][j] = phi(Math.hypot(K[i][0] - K[j][0], K[i][1] - K[j][1]) / size); M[i][N] = M[N][i] = 1; M[i][N + 1] = M[N + 1][i] = K[i][0] / size; M[i][N + 2] = M[N + 2][i] = K[i][1] / size; rhs.push([K[i][2]]); }
  rhs.push([0], [0], [0]);
  const w = solve(M, rhs).map((r) => r[0]);
  const h = (a, b) => { let s = w[N] + w[N + 1] * a / size + w[N + 2] * b / size; for (let i = 0; i < N; i++) s += w[i] * phi(Math.hypot(a - K[i][0], b - K[i][1]) / size); return s; };
  const outline = shut.map((c) => ptsOf(c).slice(0, -1).map((p) => loc(p))).sort((p, q) => Math.abs(area2(q)) - Math.abs(area2(p)));
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const k of K) { x0 = Math.min(x0, k[0]); x1 = Math.max(x1, k[0]); y0 = Math.min(y0, k[1]); y1 = Math.max(y1, k[1]); }
  const gw = x1 - x0, gh_ = y1 - y0; x0 -= 0.1 * gw; x1 += 0.1 * gw; y0 -= 0.1 * gh_; y1 += 0.1 * gh_;
  const place = (s, t) => { const a = x0 + s * (x1 - x0), b = y0 + t * (y1 - y0); return add(add(add(o, mul(x, a)), mul(y, b)), mul(z, h(a, b))); };
  const G = 33, P = new Float32Array(3 * G * G);
  for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) P.set(place(i / (G - 1), j / (G - 1)), 3 * (i * G + j));
  const base = gridded(P, G, G);
  if (trim === false || trim === 0 || !outline.length) return [base];
  const sh = (r) => r.map(([a, b]) => [(a - x0) / (x1 - x0), (b - y0) / (y1 - y0)]), rings = [ccw(sh(outline[0]))];
  for (const r of outline.slice(1)) if (inRing(rings[0], sh(r)[0])) rings.push(ccw(sh(r)).reverse());
  return [trimmed(base, rings, place)];
} });

/* ---------- trims ---------- */
gh("Surface/Util/Untrim", { form: E, in: { S: ANY }, out: { S: MESH }, run: ([s]) => [trimOf(s).base] });
gh("Surface/Util/Copy Trim", { form: E, in: { S: ANY, T: ANY }, out: { S: MESH }, run: ([s, t]) => [trimmed(trimOf(t).base, trimOf(s).rings)] });
/* Retrim: the source's outline in space pulled onto the target; where it does not lie on it, Rhino fails and the target
   comes back as it was. */
gh("Surface/Util/Retrim", { form: E, in: { S: ANY, T: ANY }, out: { S: MESH }, run: ([s, t], node) => {
  const src = trimOf(s), tg = trimOf(t);
  if (!src.rings) { note(node, "Retrim operation failed"); return [asMesh(t)]; }
  const rings = [];
  for (const r of src.rings) {
    const out = [];
    for (let k = 0; k < r.length; k++) for (let q = 0; q < 8; q++) {
      const a = r[k], b = r[(k + 1) % r.length], c = closestUV(tg.base, at(src.base, a[0] + (b[0] - a[0]) * q / 8, a[1] + (b[1] - a[1]) * q / 8)[0]);
      if (c.out) { note(node, "Retrim operation failed"); return [asMesh(t)]; }               // as Rhino: pulled onto the target; past its edge, it fails
      out.push([c.s, c.t]);
    }
    rings.push(tidy(out));
  }
  return [trimmed(tg.base, rings.map((r, k) => (k ? ccw(r).reverse() : ccw(r))))];
} });
gh("Surface/Analysis/Point In Trim", { form: E, in: { S: ANY }, run: ([s, p]) => {
  const { rings } = trimOf(s), e = 1e-12;
  if (!(p[0] >= -e && p[0] <= 1 + e && p[1] >= -e && p[1] <= 1 + e)) return [0];
  return [!rings || rings.some((r) => onRing(r, p)) || inRings(rings, [p[0], p[1]]) ? 1 : 0];          // on the trim's line: in
} });
gh("Intersect/Physical/Surface Split", { form: E, in: { S: ANY }, out: { F: { type: "mesh", list: true } }, run: ([s, cs]) => {
  const T0 = trimOf(s), base = T0.base;
  let frags = [{ rings: T0.rings ? T0.rings.map((r) => r.slice()) : [[[0, 0], [1, 0], [1, 1], [0, 1]]], whole: !T0.rings }];
  for (const c of cs || []) if (c instanceof Paths && c.points >= 2) for (const r of uvRuns(base, c)) frags = splitBy(frags, r.uv, r.shut);
  return [frags.map((f) => (f.whole ? base : trimmed(base, f.rings)))];      // a fragment splitBy made is a new object: not whole
} });

/* ---------- Geodesic, Offset on Srf ---------- */
const straight = (ps) => {                                           // a polyline without the points on the straight line through their neighbours
  if (ps.length < 3) return ps;
  const out = [ps[0]];
  for (let k = 1; k + 1 < ps.length; k++) { const a = out[out.length - 1], b = ps[k], c = ps[k + 1], ac = sub(c, a), l = len(ac), w = len(cross(sub(b, a), ac)) / (l || 1); if (!(l > 0) || w > 1e-9 * Math.max(1, l) || dot(sub(b, a), ac) < 0 || dot(sub(c, b), ac) < 0) out.push(b); }
  out.push(ps[ps.length - 1]);
  return out;
};
/** The shortest way on a surface between shares a and b: points halfway between their neighbours pulled onto the surface,
    again and again, at twice as many points each time until the polyline stays within FINE of its smooth form. */
function geodesic(m, a, b) {
  let S = [a.s, b.s], T = [a.t, b.t], P = [a.p, b.p];
  for (let n = 2; n <= 1024; n *= 2) {
    const S2 = [], T2 = [];
    for (let k = 0; k + 1 < S.length; k++) { S2.push(S[k], (S[k] + S[k + 1]) / 2); T2.push(T[k], (T[k] + T[k + 1]) / 2); }
    S2.push(S[S.length - 1]); T2.push(T[T.length - 1]); S = S2; T = T2;
    P = S.map((s, k) => at(m, s, T[k])[0]);
    const w = 2 / (1 + Math.sin(Math.PI / n)), size = sizeOf(m);           // over-relaxed, so the long waves settle in a few sweeps too
    const relax = (stop) => {
      for (let sweep = 0; sweep < 4 * n + 40; sweep++) {
        let moved = 0;
        for (let k = 1; k < n; k++) { const mid = mul(add(P[k - 1], P[k + 1]), 0.5), c = closestUV(m, add(P[k], mul(sub(mid, P[k]), w)), S[k], T[k]); moved = Math.max(moved, len(sub(c.p, P[k]))); S[k] = c.s; T[k] = c.t; P[k] = c.p; }
        if (moved < stop) break;
      }
    };
    relax(1e-6 * size);                                                   // roughly first: the next level starts from it
    let sag = 0;
    for (let k = 1; k < n; k++) { const mid = mul(add(P[k - 1], P[k + 1]), 0.5); sag = Math.max(sag, len(sub(mid, P[k])) / 4); }
    if (n >= 8 && sag <= FINE / 4 || n === 1024) {                        // the last level: settled to the nearest-point search's precision
      relax(1e-10 * size);
      for (let sweep = 0; sweep < 8; sweep++) for (let k = 1; k < n; k++) { const c = closestUV(m, mul(add(P[k - 1], P[k + 1]), 0.5), S[k], T[k]); S[k] = c.s; T[k] = c.t; P[k] = c.p; }
      break;
    }
  }
  return straight(P);
}
gh("Curve/Spline/Geodesic", { form: E, in: { S: ANY }, run: ([s, a, b]) => {
  const m = trimOf(s).base, p = closestUV(m, a), q = closestUV(m, b);
  return [poly(geodesic(m, p, q))];
} });
/** A walk on a surface from shares s, t along w (in space, along the surface) for D: -> { s, t, p, edge (stopped at the surface's edge) }. */
function walk(m, s, t, w, D) {
  const N = 32, h = D / N;
  let P = at(m, s, t)[0];
  for (let k = 0; k < N; k++) {
    const c = closestUV(m, add(P, mul(w, h)), s, t);
    if (c.out) return { s: c.s, t: c.t, p: c.p, edge: true };
    const d = at(m, c.s, c.t), n = normalAt(d), step = sub(c.p, P);
    w = unit(sub(step, mul(n, dot(step, n))));
    s = c.s; t = c.t; P = c.p;
  }
  return { s, t, p: P, edge: false };
}
/* Offset on Srf: every point of the curve on the surface walks the distance along the surface, square to the curve (to its
   left for a positive distance, the surface's normal up); round at a corner that turns away, cut where the pieces cross at
   one that turns in; what lies past the surface's edge is left out, the curve cut where its offset reaches the edge. */
gh("Curve/Util/Offset on Srf", { form: E, in: { S: ANY }, out: { C: { type: "curve", list: true } }, run: ([c, D, s]) => {
  curveIn(c);
  const m = trimOf(s).base, n = c.points, per = affine(m) ? 1 : 8, size = sizeOf(m), dist = Math.abs(D), sg = D < 0 ? -1 : 1;
  if (!(dist > 0)) throw new Error("The distance is zero");
  const seg = (tau) => Math.min(Math.floor(tau), n - 2), dirOf = (i) => unit(sub(pt(c, i + 1), pt(c, i)));
  const look = (tau, i = seg(tau), g = null) => {
    const q = closestUV(m, cAt(c, tau), g ? g.s : -1, g ? g.t : -1);
    q.tau = tau; q.on = !q.out;                                            // as Rhino: a curve off the surface is pulled onto it
    if (!q.on) return q;
    let T = dirOf(i);
    if (q.d > ON) { const ta = Math.max(i, tau - 1e-4), tb = Math.min(i + 1, tau + 1e-4); T = unit(sub(closestUV(m, cAt(c, tb), q.s, q.t).p, closestUV(m, cAt(c, ta), q.s, q.t).p)); }   // off the surface: along the pulled curve
    const d = at(m, q.s, q.t), nn = normalAt(d), w = unit(cross(nn, sub(T, mul(nn, dot(T, nn)))));
    q.o = walk(m, q.s, q.t, mul(w, sg), dist); q.ok = !q.o.edge;
    return q;
  };
  const runs = [], arcs = new Set(), flat = affine(m), shut = n > 3 && len(sub(pt(c, 0), pt(c, n - 1))) < 1e-9 * size;
  let run = null, skip = -1, broken = false;
  const close = () => { if (run && run.length > 1) runs.push(run); run = null; };
  const bend = (P0, T1, P3, T2, s0, t0) => {                               // as Rhino: a parabola from offset to offset, its middle control point where the two offset lines meet
    const ang = Math.acos(Math.max(-1, Math.min(1, dot(T1, T2)))), k = arcSteps(dist, ang), Q = meetLines(P0, T1, P3, T2), out = [];
    if (Q) for (let q = 1; q < k; q++) { const t = q / k, p = add(add(mul(P0, (1 - t) * (1 - t)), mul(Q, 2 * t * (1 - t))), mul(P3, t * t)), r = flat ? p : closestUV(m, p, s0, t0).p; arcs.add(r); out.push(r); }
    return out;
  };
  const edge = (a, b, i) => { let lo = a, hi = b; for (let k = 0; k < 50; k++) { const mid = look((lo.tau + hi.tau) / 2, i, lo.on ? lo : hi); if (!!(mid.on && mid.ok) === !!(lo.on && lo.ok)) lo = mid; else hi = mid; } return lo.on && lo.ok ? lo : hi; };
  for (let i = 0; i + 1 < n; i++) {
    const qs = [];
    skip = -1;
    for (let k = 0; k <= per; k++) qs.push(look(i + k / per, i));
    if (i > 0 && run && qs[0].on && qs[0].ok) {                          // the corner at point i: an arc round it, or cut where the two offsets cross
      const T1 = dirOf(i - 1), T2 = dirOf(i), d = at(m, qs[0].s, qs[0].t), nn = normalAt(d), turn = dot(cross(T1, T2), nn) * sg;
      if (turn < -1e-12) run.push(...bend(run[run.length - 1], T1, qs[0].o.p, T2, qs[0].s, qs[0].t));
      else if (turn > 1e-12) run.cornerIn = run.length;
    }
    for (let k = 0; k <= per; k++) {
      const q = qs[k], good = q.on && q.ok, prev = k ? qs[k - 1] : null;
      if (!good) broken = true;
      if (prev && good !== !!(prev.on && prev.ok)) { const e = edge(prev, q, i); if (good) { close(); run = [e.o.p]; } else if (run) { run.push(e.o.p); close(); } }
      if (good) {
        if (!run) run = [];
        if (k <= skip) continue;
        if (k === 0 && run.cornerIn !== undefined) { skip = cutIn(run, qs); continue; }
        if (!(k === 0 && i > 0 && run.length && len(sub(run[run.length - 1], q.o.p)) < 1e-12 * size)) run.push(q.o.p);
      }
    }
  }
  if (shut && !broken && run && !runs.length && run.length > 2) {          // a closed curve all on the surface: its seam's corner too, and closed
    const q0 = look(0, 0), T1 = dirOf(n - 2), T2 = dirOf(0), turn = dot(cross(T1, T2), normalAt(at(m, q0.s, q0.t))) * sg;
    if (turn < -1e-12) run.push(...bend(run[run.length - 1], T1, run[0], T2, q0.s, q0.t), run[0]);
    else if (turn > 1e-12) {
      const A = run.slice(run.length - per - 1), B = run.slice(0, per + 1);
      let done = false;
      for (let a = A.length - 2; a >= 0 && !done; a--) for (let b = 0; b + 1 < B.length && !done; b++) {
        const h = cross3(A[a], A[a + 1], B[b], B[b + 1], size);
        if (h) { run = [h, ...run.slice(b + 1, run.length - A.length + a + 1), h]; done = true; }
      }
      if (!done) run.push(run[0]);
    } else run.push(run[0]);
    run = straight(run);
    if (flat) { const r = [run[0]]; for (let k = 1; k < run.length; k++) { const a = run[k - 1], b = run[k]; if (!arcs.has(a) && !arcs.has(b)) r.push(mul(add(a, b), 0.5)); r.push(b); } run = r; }   // as Rhino: each straight piece of a closed offset in two
    return [[poly(run)]];
  }
  close();
  return [runs.map((r) => poly(straight(r)))];
  /* a corner that turns in: the end of the run so far and the start of this segment's offset cut where they cross; the
     samples of this segment up to the crossing are skipped (-> the last one skipped) */
  function cutIn(r, qs) {
    const from = r.cornerIn; delete r.cornerIn;
    const A = r.slice(Math.max(0, from - 1 - per)), B = [];
    for (const q of qs) { if (!(q.on && q.ok)) break; B.push(q.o.p); }
    for (let a = A.length - 2; a >= 0; a--) for (let b = 0; b + 1 < B.length; b++) {
      const h = cross3(A[a], A[a + 1], B[b], B[b + 1], size);
      if (h) { r.length -= A.length - 1 - a; r.push(h); return b; }
    }
    r.push(B[0]);
    return 0;
  }
} });
/** Where the line through a along u comes nearest the line through b along v (the middle of the two nearest points), or null if parallel. */
function meetLines(a, u, b, v) {
  const w = sub(a, b), A = dot(u, u), B = dot(u, v), C = dot(v, v), D = dot(u, w), F = dot(v, w), den = A * C - B * B;
  if (!(den > 1e-18)) return null;
  const s = (B * F - C * D) / den, t = (A * F - B * D) / den;
  return mul(add(add(a, mul(u, s)), add(b, mul(v, t))), 0.5);
}
/** Where two segments cross in space (within 1e-7 of each other): the point, or null. */
function cross3(p1, q1, p2, q2, size) {
  const d1 = sub(q1, p1), d2 = sub(q2, p2), w = sub(p1, p2), a = dot(d1, d1), b = dot(d1, d2), e = dot(d2, d2), c = dot(d1, w), f = dot(d2, w), den = a * e - b * b;
  if (!(den > 1e-300)) return null;
  const s = (b * f - c * e) / den, t = (a * f - b * c) / den;
  if (s < -1e-9 || s > 1 + 1e-9 || t < -1e-9 || t > 1 + 1e-9) return null;
  const x = add(p1, mul(d1, s)), y = add(p2, mul(d2, t));
  return len(sub(x, y)) <= Math.max(ON, 1e-7 * size) ? mul(add(x, y), 0.5) : null;
}

/* ---------- surfaces and lines, curves ---------- */
/** Where o + l d meets a grid surface near shares s, t (Newton on the surface itself): { s, t, l, p } or null. */
function meet(m, o, d, s, t, l) {
  for (let it = 0; it < 40; it++) {
    const [P, Su, Sv] = at(m, s, t), F = sub(P, add(o, mul(d, l))), nd = mul(d, -1);
    const det = dot(Su, cross(Sv, nd));
    if (Math.abs(det) < 1e-300) return null;
    const ds = -dot(F, cross(Sv, nd)) / det, dt = -dot(Su, cross(F, nd)) / det, dl = -dot(Su, cross(Sv, F)) / det;
    s += ds; t += dt; l += dl;
    s = Math.min(1.5, Math.max(-0.5, s)); t = Math.min(1.5, Math.max(-0.5, t));
    if (Math.abs(ds) + Math.abs(dt) < 1e-15 && Math.abs(dl) * len(d) < 1e-13) break;
  }
  const e = 1e-9;
  if (s < -e || s > 1 + e || t < -e || t > 1 + e) return null;
  s = Math.min(1, Math.max(0, s)); t = Math.min(1, Math.max(0, t));
  const p = at(m, s, t)[0];
  return len(sub(p, add(o, mul(d, l)))) <= 1e-7 * sizeOf(m) ? { s, t, l, p } : null;
}
const treeOf = (m) => m._q2tree || (m._q2tree = triTree(m));
/** Every place o + l d (l from lo to hi) meets a surface or a brep: [{ l, p, s?, t? }] by l. A surface is met on itself. */
function hits(m, o, d, lo, hi) {
  const tr = treeOf(m), raw = [], scale = len(d) || 1;
  for (let l = lo, k = 0; k < 4096; k++) { const h = rayHit(tr, o, d, l, hi); if (!(h < hi)) break; raw.push(h); l = h + 1e-9 / scale * Math.max(1, Math.abs(h) * scale); }
  const out = [], size = sizeOf(m), grid = m.grid && !m.part;
  for (const l of raw) {
    let h = { l, p: add(o, mul(d, l)) };
    if (grid) { const c = closestUV(m, h.p); h = meet(m, o, d, c.s, c.t, l); if (!h || h.l < lo - 1e-9 || h.l > hi + 1e-9) continue; }
    if (!out.some((q) => len(sub(q.p, h.p)) <= 1e-9 * size)) out.push(h);
  }
  return out.sort((a, b) => a.l - b.l);
}
/** Where a stretch o + l d (l from lo to hi) lies on a surface: [[l0, l1]] (found at 33 places, its ends by halving). */
function overlaps(m, o, d, lo, hi) {
  const size = sizeOf(m), on = (l) => { const q = closestUV(m, add(o, mul(d, l))); return !q.out && q.d <= 1e-7 * size; }, K = 32, ls = [], out = [];
  for (let k = 0; k <= K; k++) ls.push(lo + (hi - lo) * k / K);
  const flags = ls.map(on);
  for (let k = 0; k <= K; k++) {
    if (!flags[k] || (k && flags[k - 1])) continue;
    let e = k; while (e < K && flags[e + 1]) e++;
    if (e === k) continue;
    const end = (a, b) => { let x = a, y = b; for (let q = 0; q < 60; q++) { const mid = (x + y) / 2; if (on(mid)) x = mid; else y = mid; } return x; };
    out.push([k ? end(ls[k], ls[k - 1]) : ls[k], e < K ? end(ls[e], ls[e + 1]) : ls[e]]);
    k = e;
  }
  return out;
}
/** Where an endless line is inside a box (6 numbers, a little larger): [lo, hi] or null. */
function slab(b, o, d, pad) {
  let lo = -Infinity, hi = Infinity;
  for (let k = 0; k < 3; k++) {
    if (Math.abs(d[k]) < 1e-300) { if (o[k] < b[k] - pad || o[k] > b[k + 3] + pad) return null; continue; }
    let a = (b[k] - pad - o[k]) / d[k], e = (b[k + 3] + pad - o[k]) / d[k];
    if (a > e) [a, e] = [e, a];
    lo = Math.max(lo, a); hi = Math.min(hi, e);
  }
  return lo <= hi ? [lo, hi] : null;
}
const inTrim = (T, h) => !T.rings || inRings(T.rings, [h.s, h.t]);
gh("Intersect/Mathematical/Surface | Line", { form: E, in: { S: ANY }, run: ([s, l]) => {      // the line runs on past its ends
  const T = trimOf(s), m = T.base, a = pt(curveIn(l), 0), b = pt(l, l.points - 1), d = sub(b, a), size = sizeOf(m);
  if (!(len(d) > 0)) throw new Error("The line has no length");
  const r = slab(MS.bounds(m), a, d, 1e-6 * size);
  if (!r) return [[], [], [], []];
  const ov = overlaps(m, a, d, r[0], r[1]), hs = hits(m, a, d, r[0] - 1, r[1] + 1).filter((h) => inTrim(T, h) && !ov.some(([x, y]) => h.l >= x - 1e-9 && h.l <= y + 1e-9));
  return [ov.map(([x, y]) => poly([add(a, mul(d, x)), add(a, mul(d, y))])), hs.map((h) => h.p), hs.map((h) => [h.s, h.t, 0]), hs.map((h) => normalAt(at(m, h.s, h.t)))];
} });
gh("Intersect/Physical/Surface | Curve", { form: E, in: { S: ANY }, run: ([s, c]) => {
  const T = trimOf(s), m = T.base, n = curveIn(c).points, C = [], H = [];
  for (let i = 0; i + 1 < n; i++) {
    const a = pt(c, i), d = sub(pt(c, i + 1), a);
    if (!(len(d) > 0)) continue;
    const ov = overlaps(m, a, d, 0, 1);
    for (const [x, y] of ov) if (y - x > 1e-12) C.push(poly([add(a, mul(d, x)), add(a, mul(d, y))]));
    for (const h of hits(m, a, d, -1e-9, 1 + 1e-9)) if (inTrim(T, h) && !ov.some(([x, y]) => h.l >= x - 1e-9 && h.l <= y + 1e-9) && !H.some((q) => len(sub(q.p, h.p)) <= 1e-9 * sizeOf(m))) H.push({ ...h, t_: i + Math.min(1, Math.max(0, h.l)), T: unit(d) });
  }
  return [C, H.map((h) => h.p), H.map((h) => [h.s, h.t, 0]), H.map((h) => normalAt(at(m, h.s, h.t))), H.map((h) => h.t_), H.map((h) => h.T)];
} });

/* ---------- curves and breps ---------- */
/** Where a curve meets breps: its parameters (sorted, one for each place) and the points. */
function cuts(c, breps) {
  const n = c.points, out = [];
  for (const m of breps) {
    const size = sizeOf(m);
    for (let i = 0; i + 1 < n; i++) {
      const a = pt(c, i), d = sub(pt(c, i + 1), a);
      if (!(len(d) > 0)) continue;
      for (const h of hits(m, a, d, -1e-9, 1 + 1e-9)) { let t = i + Math.min(1, Math.max(0, h.l)); if (Math.abs(t - Math.round(t)) < 1e-9) t = Math.round(t); if (!out.some((q) => Math.abs(q.t - t) < 1e-9 || len(sub(q.p, h.p)) <= 1e-9 * size)) out.push({ t, p: h.p }); }
    }
  }
  return out.sort((a, b) => a.t - b.t);
}
const pieces = (c, ts) => { const all = [0, ...ts.filter((t) => t > 1e-9 && t < c.points - 1 - 1e-9), c.points - 1], out = []; for (let k = 0; k + 1 < all.length; k++) if (all[k + 1] - all[k] > 1e-9) out.push([all[k], all[k + 1]]); return out; };
function winding(m, p) {                                             // how often a closed mesh winds round p: 1 (or -1) inside, 0 outside
  let w = 0;
  for (let k = 0; k < m.tri.length; k += 3) {
    const a = sub(vtx(m, m.tri[k]), p), b = sub(vtx(m, m.tri[k + 1]), p), c = sub(vtx(m, m.tri[k + 2]), p), la = len(a), lb = len(b), lc = len(c);
    w += 2 * Math.atan2(dot(a, cross(b, c)), la * lb * lc + dot(a, b) * lc + dot(b, c) * la + dot(c, a) * lb);
  }
  return w / (4 * Math.PI);
}
const shut = (m) => MS.closed(m) || MS.closed(MS.welded(m, 1e-9 * sizeOf(m)));
function split(c, bs) {
  curveIn(c);
  const ms = Array.from(bs).filter(Boolean).map((b) => asMesh(b, "A brep")), x = cuts(c, ms);
  if (!x.length) return [[], []];
  return [pieces(c, x.map((h) => h.t)).map(([a, b]) => piece(c, a, b)), x.map((h) => h.p)];
}
function trimBy(c, bs, node) {
  curveIn(c);
  const ms = Array.from(bs).filter(Boolean).map((b) => asMesh(b, "A brep")), solid = ms.filter(shut), Ci = [], Co = [];
  if (solid.length < ms.length) note(node, "Curves should only be trimmed with a closed Brep.");
  for (const [a, b] of pieces(c, cuts(c, ms).map((h) => h.t))) { const p = cAt(c, (a + b) / 2); (solid.some((m) => Math.abs(winding(m, p)) > 0.5) ? Ci : Co).push(piece(c, a, b)); }
  return [Ci, Co];
}
gh("Intersect/Region/Split with Brep", { form: E, in: { B: ANY }, run: ([c, b]) => split(c, [b]) });
gh("Intersect/Region/Split with Breps", { form: E, in: { B: ANY }, run: ([c, bs]) => split(c, bs || []) });
gh("Intersect/Region/Trim with Brep", { form: E, in: { B: ANY }, run: ([c, b], node) => trimBy(c, [b], node) });
gh("Intersect/Region/Trim with Breps", { form: E, in: { B: ANY }, run: ([c, bs], node) => trimBy(c, bs || [], node) });

/* ---------- Fillet Edge: a box's edges, as Rhino's rolling ball (Blend 0: round, a sphere where three of one radius meet,
   edges that meet otherwise mitred) or a chamfer (Blend 1). Edges are numbered as Rhino's (by their corners' order). The
   shape is the box with the rounds cut off: the box's faces cut finely along every rounded edge, each point moved toward
   the middle until it is on the shape (it is convex). ---------- */
function boxOf(m) {
  const { id, count } = MS.places(m);
  if (count !== 8) return null;
  const pos = []; for (let v = 0; v < id.length; v++) if (!pos[id[v]]) pos[id[v]] = vtx(m, v);
  const o = pos[0], vs = pos.map((p) => sub(p, o)), size = sizeOf(m);
  for (let a = 1; a < 8; a++) for (let b = a + 1; b < 8; b++) for (let c = b + 1; c < 8; c++) {
    const A = vs[a], B = vs[b], C = vs[c], tol = 1e-9 * size * size;
    if (Math.abs(dot(A, B)) > tol || Math.abs(dot(A, C)) > tol || Math.abs(dot(B, C)) > tol) continue;
    const L = [len(A), len(B), len(C)], ax = [unit(A), unit(B), unit(C)], loc = vs.map((v) => ax.map((e, k) => dot(v, e) / L[k]));
    if (!loc.every((q) => q.every((x) => Math.abs(x) < 1e-7 || Math.abs(x - 1) < 1e-7))) continue;
    const bits = loc.map((q) => q.map(Math.round));
    if (new Set(bits.map((q) => q.join())).size !== 8) continue;
    const edges = [];
    for (let p = 0; p < 8; p++) for (let q = p + 1; q < 8; q++) { const dif = [0, 1, 2].filter((k) => bits[p][k] !== bits[q][k]); if (dif.length === 1) edges.push({ ids: [p, q], k: dif[0], side: bits[p] }); }
    return { o, ax, L, edges, bits };
  }
  return null;
}
gh("Surface/Util/Fillet Edge", { form: E, in: { S: ANY }, out: { B: MESH }, run: ([s, blend, , es, rs], node) => {
  const m = asMesh(s, "A brep"), E_ = Array.from(es || []), R = Array.from(rs || []);
  if (R.length > E_.length) { note(node, "You may not specify more radii than edge indices."); return [m]; }
  if (!E_.length || !R.length) return [m];
  const bx = boxOf(m);
  if (!bx) throw new Error("Fillet Edge is made here for box-like breps only");
  const { o, ax, L } = bx, round = blend !== 1, cut = [];
  E_.forEach((e, k) => { const ed = bx.edges[e]; if (!ed) throw new Error("Edge index " + e + " is out of range"); const r = R[Math.min(k, R.length - 1)]; if (r > 0) cut.push({ ...ed, r, o2: [0, 1, 2].filter((q) => q !== ed.k) }); });
  if (!cut.length) return [m];
  /* the corners where three rounded edges of one radius meet: a sphere */
  const corners = [];
  if (round) for (let p = 0; p < 8; p++) { const at3 = cut.filter((e) => e.ids.includes(p)); if (at3.length === 3 && at3.every((e) => Math.abs(e.r - at3[0].r) < 1e-12)) corners.push({ side: bx.bits[p], r: at3[0].r }); }
  const dist = (x, k, side) => (side ? L[k] - x[k] : x[k]);
  const inside = (x) => {
    for (const c of corners) { const d = [0, 1, 2].map((k) => dist(x, k, c.side[k] ? 1 : 0)); if (d.every((v) => v < c.r)) return d.reduce((a, v) => a + (c.r - v) ** 2, 0) <= c.r * c.r; }
    for (const e of cut) { const [i, j] = e.o2, di = dist(x, i, e.side[i]), dj = dist(x, j, e.side[j]); if (di < e.r && dj < e.r && (round ? (e.r - di) ** 2 + (e.r - dj) ** 2 > e.r * e.r : di + dj < e.r)) return false; }
    return true;
  };
  /* the breaks along each axis: the strips the rounds take, cut finely */
  const lo = [0, 0, 0], hi = [0, 0, 0], st = [1, 1, 1];
  for (const e of cut) for (const k of e.o2) { if (e.side[k]) hi[k] = Math.max(hi[k], e.r); else lo[k] = Math.max(lo[k], e.r); st[k] = Math.max(st[k], round ? 2 * arcSteps(e.r, Math.PI / 2) : 2); }
  const breaks = [0, 1, 2].map((k) => {
    if (lo[k] + hi[k] > L[k] + 1e-12) throw new Error("The fillet radius is too large");
    const out = new Set([0, L[k]]);
    for (let q = 1; q < st[k]; q++) { if (lo[k]) out.add(lo[k] * q / st[k]); if (hi[k]) out.add(L[k] - hi[k] * q / st[k]); }
    if (lo[k]) out.add(lo[k]); if (hi[k]) out.add(L[k] - hi[k]);
    return [...out].sort((a, b) => a - b);
  });
  const P = [], tri = [], quad = [], seen = new Map(), mid = L.map((x) => x / 2);
  const vert = (x) => {
    const key = x.join();
    let i = seen.get(key);
    if (i !== undefined) return i;
    let y = x;
    if (!inside(x)) { let a = 0, b = 1; for (let it = 0; it < 52; it++) { const t = (a + b) / 2; if (inside(mid.map((c, k) => c + (x[k] - c) * t))) a = t; else b = t; } y = mid.map((c, k) => c + (x[k] - c) * a); }
    i = P.length / 3; seen.set(key, i);
    P.push(...add(o, add(add(mul(ax[0], y[0]), mul(ax[1], y[1])), mul(ax[2], y[2]))));
    return i;
  };
  for (let k = 0; k < 3; k++) for (const side of [0, 1]) {
    const [i, j] = [0, 1, 2].filter((q) => q !== k), A = breaks[i], B = breaks[j];
    for (let a = 0; a + 1 < A.length; a++) for (let b = 0; b + 1 < B.length; b++) {
      const x = (p, q) => { const v = [0, 0, 0]; v[k] = side ? L[k] : 0; v[i] = A[p]; v[j] = B[q]; return vert(v); };
      const c = [x(a, b), x(a + 1, b), x(a + 1, b + 1), x(a, b + 1)];
      const f = (side === 1) !== (k === 1) ? c : [c[0], c[3], c[2], c[1]];      // e_i x e_j is +e_k, but -e_1 for the faces square to axis 1
      tri.push(f[0], f[1], f[2], f[0], f[2], f[3]); quad.push(1, 0);
    }
  }
  let out = MS.mesh(Float32Array.from(P), Uint32Array.from(tri), null, Uint8Array.from(quad));
  if (MS.volume(out).volume < 0) out = MS.flipped(out);
  return [out];
} });
