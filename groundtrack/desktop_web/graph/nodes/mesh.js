/* motus · Nodes: Grasshopper's Mesh tab (Primitive, Analysis, Util) and what cuts a mesh (Intersect). Ports from
   Grasshopper (ports.js); checked against Grasshopper's own answers (tests/graph/wave2.test.mjs).
   A mesh is core/mesh.js's value: { kind: "mesh", P, tri, colour?, quad? }. A face is a list of three or four
   vertex numbers; a box a plane and its x, y and z from-to (15 numbers); a rectangle a closed polyline of four sides.
   As in Grasshopper: a pattern that is true takes a face or a vertex away (Cull Faces, Cull Vertices). */
import { gh } from "./kit.js";
import { Paths } from "../core/paths.js";
import * as MS from "../core/mesh.js";
import { add, sub, mul, dot, cross, len, unit, O, X, Y, Z } from "./vector.js";
import { poly } from "./curve.js";

const E = "each", MESH = { type: "mesh" };
export const need = (m) => { if (!MS.isMesh(m)) throw new Error("A mesh is needed"); return m; };
const warn = (node, text) => { if (node && node.status !== "error") { node.status = "warning"; node.message = text; } };
export const vertex = (m, i) => [m.P[3 * i], m.P[3 * i + 1], m.P[3 * i + 2]];
const triples = (col) => { const o = new Array(col.length / 3); for (let j = 0; j < o.length; j++) o[j] = [col[3 * j], col[3 * j + 1], col[3 * j + 2]]; return o; };
/** Colours (r g b a, 0-255) for n vertices: one for all, one each, or the list again and again. */
function colours(list, n) {
  const c = new Uint8Array(3 * n), m = list.length;
  for (let j = 0; j < n; j++) { const s = list[j % m]; c[3 * j] = s[0]; c[3 * j + 1] = s[1]; c[3 * j + 2] = s[2]; }
  return c;
}
/** A grid of (nu + 1) by (nv + 1) vertices from o along u and v (vertex i, j is number j * (nu + 1) + i), four-sided faces looking along u × v. */
export function patch(o, u, v, nu, nv) {
  const P = new Float32Array(3 * (nu + 1) * (nv + 1)), fs = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const k = 3 * (j * (nu + 1) + i); for (let c = 0; c < 3; c++) P[k + c] = o[c] + u[c] * i / nu + v[c] * j / nv; }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i; fs.push([a, a + 1, a + nu + 2, a + nu + 1]); }
  return MS.fromFaces(P, fs);
}

/* ---------- Primitive ---------- */
gh("Mesh/Primitive/Construct Mesh", { form: E, out: { M: MESH }, run: ([v, f, c], node) => {
  const n = v.length, P = new Float32Array(3 * n);
  for (let j = 0; j < n; j++) { P[3 * j] = v[j][0]; P[3 * j + 1] = v[j][1]; P[3 * j + 2] = v[j][2]; }
  const ok = Array.from(f).filter((q) => q && Array.from(q).every((i) => i >= 0 && i < n));
  if (ok.length !== f.length) warn(node, "Face vertex exceeds mesh vertex count.");
  return [MS.fromFaces(P, ok.map((q) => Array.from(q)), c && c.length ? colours(c, n) : null)];
} });
gh("Mesh/Primitive/Mesh Quad", { form: E, run: ([a, b, c, d]) => [[a, b, c, d]] });
gh("Mesh/Primitive/Mesh Triangle", { form: E, run: ([a, b, c]) => [[a, b, c]] });
gh("Mesh/Primitive/Mesh Colours", { form: E, out: { M: MESH }, run: ([m, c]) => [MS.mesh(need(m).P, m.tri, c && c.length ? colours(c, m.P.length / 3) : null, m.quad)] });
gh("Mesh/Primitive/Mesh Plane", { form: E, out: { M: MESH }, run: ([r, w, h]) => {
  if (!(r instanceof Paths) || r.points < 4) throw new Error("A rectangle is needed");
  if (w < 1 || h < 1) throw new Error("A mesh plane has one face or more each way");
  const o = [r.P[0], r.P[1], r.P[2]], u = sub([r.P[3], r.P[4], r.P[5]], o), v = sub([r.P[9], r.P[10], r.P[11]], o);
  return [patch(o, u, v, w, h), len(cross(u, v))];
} });
/** A box's corner at (i, j, k), each 0 (from) or 1 (to), or anywhere between and beyond. */
export function boxPoint(b, i, j, k) {
  const x = b[9] + (b[10] - b[9]) * i, y = b[11] + (b[12] - b[11]) * j, z = b[13] + (b[14] - b[13]) * k;
  return add(add(add(O(b), mul(X(b), x)), mul(Y(b), y)), mul(Z(b), z));
}
gh("Mesh/Primitive/Mesh Box", { form: E, out: { M: MESH }, run: ([b, nx, ny, nz]) => {      // six grids, each with its own vertices (the edges of a box stay sharp)
  if (nx < 1 || ny < 1 || nz < 1) throw new Error("A mesh box has one face or more each way");
  const p = (i, j, k) => boxPoint(b, i, j, k), side = (o, a, c, na, nc) => patch(o, sub(a, o), sub(c, o), na, nc);
  const s = Math.sign((b[10] - b[9]) * (b[12] - b[11]) * (b[14] - b[13])) || 1, f = (m) => (s < 0 ? MS.flipped(m) : m);
  return [MS.merge([side(p(0, 1, 0), p(1, 1, 0), p(0, 0, 0), nx, ny), side(p(0, 0, 1), p(1, 0, 1), p(0, 1, 1), nx, ny), side(p(0, 0, 0), p(1, 0, 0), p(0, 0, 1), nx, nz),
    side(p(1, 0, 0), p(1, 1, 0), p(1, 0, 1), ny, nz), side(p(1, 1, 0), p(0, 1, 0), p(1, 1, 1), nx, nz), side(p(0, 1, 0), p(0, 0, 0), p(0, 1, 1), ny, nz)].map(f))];
} });
/** A sphere as Grasshopper meshes it: u faces from pole to pole, v around; the poles one vertex each. */
export function sphere(pl, r, nu, nv) {
  const o = O(pl), x = X(pl), y = Y(pl), z = Z(pl), P = [], fs = [], put = (q) => P.push(q[0], q[1], q[2]);
  put(add(o, mul(z, -r)));
  for (let k = 1; k < nu; k++) {
    const lat = -Math.PI / 2 + Math.PI * k / nu, c = r * Math.cos(lat), s = r * Math.sin(lat);
    for (let j = 0; j < nv; j++) { const a = 2 * Math.PI * j / nv; put(add(add(add(o, mul(x, c * Math.cos(a))), mul(y, c * Math.sin(a))), mul(z, s))); }
  }
  put(add(o, mul(z, r)));
  const at = (k, j) => 1 + (k - 1) * nv + (j % nv), top = 1 + (nu - 1) * nv;
  for (let j = 0; j < nv; j++) fs.push([0, at(1, j + 1), at(1, j)]);
  for (let k = 1; k < nu - 1; k++) for (let j = 0; j < nv; j++) fs.push([at(k, j), at(k, j + 1), at(k + 1, j + 1), at(k + 1, j)]);
  for (let j = 0; j < nv; j++) fs.push([at(nu - 1, j), at(nu - 1, j + 1), top]);
  return MS.fromFaces(P, fs);
}
gh("Mesh/Primitive/Mesh Sphere", { form: E, out: { M: MESH }, run: ([pl, r, u, v]) => {
  if (u < 3) throw new Error("Insufficient faces in the u-direction.");
  if (v < 3) throw new Error("Insufficient faces in the v-direction.");
  return [sphere(pl, r, u, v)];
} });

/* ---------- Analysis ---------- */
gh("Mesh/Analysis/Deconstruct Face", { form: E, run: ([f]) => [f[0], f[1], f[2], f.length > 3 ? f[3] : f[2]] });
gh("Mesh/Analysis/Deconstruct Mesh", { form: E, out: { F: { type: "face" } }, run: ([m]) => {
  need(m);
  const c = m.colour ? triples(m.colour).map((q) => [q[0], q[1], q[2], 255]) : [];
  return [triples(m.P), MS.faces(m), c, triples(MS.vertexNormals(m))];
} });
gh("Mesh/Analysis/Face Normals", { form: E, run: ([m]) => { const f = MS.faceNormals(need(m)); return [triples(f.C), triples(f.N)]; } });
gh("Mesh/Analysis/Mesh Edges", { form: E, run: ([m]) => {      // naked (one face), interior (two), more than two; each from its lower vertex, in the order of the vertices
  need(m);
  const { id } = MS.places(m), e = MS.edges(m), rows = e.n.map((n, k) => { const u = id[e.a[k]], v = id[e.b[k]], lo = u < v; return { n, u: lo ? u : v, v: lo ? v : u, a: lo ? e.a[k] : e.b[k], b: lo ? e.b[k] : e.a[k] }; });
  rows.sort((p, q) => p.u - q.u || p.v - q.v);
  const out = [[], [], []];
  for (const r of rows) out[Math.min(r.n, 3) - 1].push(poly([vertex(m, r.a), vertex(m, r.b)]));
  return out;
} });
gh("Mesh/Analysis/Face Boundaries", { form: E, run: ([m]) => [MS.faces(need(m)).map((f) => poly([...f, f[0]].map((i) => vertex(m, i))))] });

/** The point of triangle a b c nearest to p. */
function nearTriangle(p, a, b, c) {
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), d1 = dot(ab, ap), d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return a;
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return add(a, mul(ab, d1 / (d1 - d3)));
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return add(a, mul(ac, d2 / (d2 - d6)));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return add(b, mul(sub(c, b), (d4 - d3) / (d4 - d3 + d5 - d6)));
  const den = 1 / (va + vb + vc);
  return add(add(a, mul(ab, vb * den)), mul(ac, vc * den));
}
/** The point of a mesh nearest to p: { p, d, tri (the triangle's number) }. */
export function nearest(m, p) {
  let best = Infinity, bp = null, bt = -1;
  for (let k = 0; k < m.tri.length; k += 3) {
    const q = nearTriangle(p, vertex(m, m.tri[k]), vertex(m, m.tri[k + 1]), vertex(m, m.tri[k + 2])), d = len(sub(p, q));
    if (d < best) { best = d; bp = q; bt = k / 3; }
  }
  return { p: bp, d: best, tri: bt };
}
/** How often the mesh winds round p (1 or -1 inside a closed mesh, 0 outside): the angles its triangles fill, seen from p. */
function winding(m, p) {
  let w = 0;
  for (let k = 0; k < m.tri.length; k += 3) {
    const a = sub(vertex(m, m.tri[k]), p), b = sub(vertex(m, m.tri[k + 1]), p), c = sub(vertex(m, m.tri[k + 2]), p), la = len(a), lb = len(b), lc = len(c);
    w += 2 * Math.atan2(dot(a, cross(b, c)), la * lb * lc + dot(a, b) * lc + dot(b, c) * la + dot(c, a) * lb);
  }
  return w / (4 * Math.PI);
}
gh("Mesh/Analysis/Mesh Inclusion", { form: E, run: ([m, p, strict]) => {
  need(m);
  const b = MS.bounds(m), size = b ? Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) : 1;
  if (nearest(m, p).d < 1e-9 * Math.max(1, size)) return [strict ? 0 : 1];      // on the mesh itself: inside unless strict
  return [Math.abs(winding(m, p)) > 0.5 ? 1 : 0];
} });

/* ---------- Util ---------- */
gh("Mesh/Util/Mesh Join", { form: E, out: { M: MESH }, run: ([ms]) => {      // colours stay only when every mesh has them
  const all = Array.from(ms).filter(MS.isMesh);
  if (!all.length) throw new Error("No meshes to join");
  const every = all.every((m) => m.colour);
  return [MS.merge(every ? all : all.map((m) => (m.colour ? MS.mesh(m.P, m.tri, null, m.quad) : m)))];
} });
gh("Mesh/Util/Triangulate", { form: E, out: { M: MESH }, run: ([m]) => {      // a four-sided face is cut along its shorter diagonal; its second half goes to the end
  const fs = MS.faces(need(m)), out = [], more = [], d = (a, b) => len(sub(vertex(m, a), vertex(m, b)));
  for (const f of fs) {
    if (f.length === 3) { out.push(f); continue; }
    if (d(f[0], f[2]) <= d(f[1], f[3])) { out.push([f[0], f[1], f[2]]); more.push([f[0], f[2], f[3]]); } else { out.push([f[0], f[1], f[3]]); more.push([f[1], f[2], f[3]]); }
  }
  return [MS.fromFaces(m.P, out.concat(more), m.colour), more.length];
} });
gh("Mesh/Util/Flip Mesh", { form: E, out: { R: MESH }, run: ([m, , , order]) => [order ? MS.flipped(need(m)) : need(m)] });      // only the order of a face's corners is geometry here: normals are worked out from it
const angle = (N, i, j) => Math.acos(Math.min(1, Math.max(-1, N[3 * i] * N[3 * j] + N[3 * i + 1] * N[3 * j + 1] + N[3 * i + 2] * N[3 * j + 2])));
gh("Mesh/Util/Weld Mesh", { form: E, out: { R: MESH }, run: ([m, a]) => {      // vertices at one place become one when their normals are no further apart than the angle
  need(m);
  const { id, count } = MS.places(m), N = MS.vertexNormals(m), n = id.length, heads = Array.from({ length: count }, () => []), to = new Uint32Array(n), from = [];
  for (let j = 0; j < n; j++) {
    const h = heads[id[j]].find((k) => angle(N, k, j) <= a + 1e-9);
    if (h === undefined) { heads[id[j]].push(j); to[j] = from.length; from.push(j); } else to[j] = to[h];
  }
  if (from.length === n) return [m];
  const P = new Float32Array(3 * from.length), col = m.colour ? new Uint8Array(3 * from.length) : null;
  from.forEach((j, k) => { for (let c = 0; c < 3; c++) { P[3 * k + c] = m.P[3 * j + c]; if (col) col[3 * k + c] = m.colour[3 * j + c]; } });
  return [MS.mesh(P, Uint32Array.from(m.tri, (v) => to[v]), col, m.quad)];
} });
gh("Mesh/Util/Unweld Mesh", { form: E, out: { R: MESH }, run: ([m, a]) => {      // an edge whose two faces turn by more than the angle is opened: its vertices once for each side
  need(m);
  const fs = MS.faces(m), FN = MS.faceNormals(m).N, nv = m.P.length / 3, around = Array.from({ length: nv }, () => []);
  fs.forEach((f, i) => f.forEach((v) => around[v].push(i)));
  const shares = (f, g, v) => { const F = fs[f], G = fs[g]; for (const w of F) if (w !== v && G.includes(w)) return true; return false; };
  const from = [], out = fs.map((f) => f.slice());
  for (let v = 0; v < nv; v++) {
    const faces = around[v], group = new Int32Array(faces.length).fill(-1);
    let groups = 0;
    for (let s = 0; s < faces.length; s++) {
      if (group[s] >= 0) continue;
      const stack = [s]; group[s] = groups;
      while (stack.length) { const x = stack.pop(); for (let y = 0; y < faces.length; y++) if (group[y] < 0 && shares(faces[x], faces[y], v) && angle(FN, faces[x], faces[y]) <= a + 1e-9) { group[y] = groups; stack.push(y); } }
      groups++;
    }
    if (!faces.length) { from.push(v); continue; }
    for (let g = 0; g < groups; g++) { faces.forEach((f, s) => { if (group[s] === g) out[f][fs[f].indexOf(v)] = from.length; }); from.push(v); }
  }
  if (from.length === nv) return [m];
  const P = new Float32Array(3 * from.length), col = m.colour ? new Uint8Array(3 * from.length) : null;
  from.forEach((j, k) => { for (let c = 0; c < 3; c++) { P[3 * k + c] = m.P[3 * j + c]; if (col) col[3 * k + c] = m.colour[3 * j + c]; } });
  return [MS.fromFaces(P, out, col)];
} });
const cycle = (pattern, n) => { const p = Array.from(pattern); if (!p.length) throw new Error("The pattern is empty"); return Array.from({ length: n }, (_, i) => !!p[i % p.length]); };
const without = (m, gone) => { const keep = []; for (let i = 0, n = MS.faceCount(m); i < n; i++) if (!gone[i]) keep.push(i); return MS.pickFaces(m, keep); };
gh("Mesh/Util/Cull Faces", { form: E, out: { M: MESH }, run: ([m, p]) => [without(need(m), cycle(p, MS.faceCount(m)))] });
gh("Mesh/Util/Delete Faces", { form: E, out: { M: MESH }, run: ([m, ids]) => { const n = MS.faceCount(need(m)), gone = new Array(n).fill(false); for (const i of ids) if (i >= 0 && i < n) gone[i] = true; return [without(m, gone)]; } });
/** A mesh without some vertices: a face that loses one goes, or, a four-sided one that loses just one and shrink is on, stays as a triangle. */
function withoutVertices(m, gone, shrink) {
  const keep = [];
  for (const f of MS.faces(m)) {
    const left = f.filter((v) => !gone[v]);
    if (left.length === f.length || (shrink && f.length === 4 && left.length === 3)) keep.push(left);
  }
  const all = MS.fromFaces(m.P, keep, m.colour);
  return MS.pickFaces(all, keep.map((_, i) => i));
}
gh("Mesh/Util/Cull Vertices", { form: E, out: { M: MESH }, run: ([m, p, s]) => [withoutVertices(need(m), cycle(p, m.P.length / 3), s)] });
gh("Mesh/Util/Delete Vertices", { form: E, out: { M: MESH }, run: ([m, ids, s]) => { const n = need(m).P.length / 3, gone = new Array(n).fill(false); for (const i of ids) if (i >= 0 && i < n) gone[i] = true; return [withoutVertices(m, gone, s)]; } });
gh("Mesh/Util/Disjoint Mesh", { form: E, out: { M: MESH }, run: ([m]) => {      // the pieces that do not touch: faces that share a place of a vertex belong together
  need(m);
  const { id, count } = MS.places(m), fs = MS.faces(m), root = Uint32Array.from({ length: count }, (_, i) => i);
  const find = (x) => { while (root[x] !== x) { root[x] = root[root[x]]; x = root[x]; } return x; };
  for (const f of fs) for (let k = 1; k < f.length; k++) root[find(id[f[k]])] = find(id[f[0]]);
  const pieces = new Map();
  fs.forEach((f, i) => { const r = find(id[f[0]]); if (!pieces.has(r)) pieces.set(r, []); pieces.get(r).push(i); });
  return [[...pieces.values()].map((ids) => {                             // a piece's vertices in the order its faces name them
    const map = new Map(), from = [], faces = ids.map((i) => fs[i].map((v) => { if (!map.has(v)) { map.set(v, from.length); from.push(v); } return map.get(v); }));
    const P = new Float32Array(3 * from.length), col = m.colour ? new Uint8Array(3 * from.length) : null;
    from.forEach((j, k) => { for (let c = 0; c < 3; c++) { P[3 * k + c] = m.P[3 * j + c]; if (col) col[3 * k + c] = m.colour[3 * j + c]; } });
    return MS.fromFaces(P, faces, col);
  })];
} });

/* ---------- Intersect: what cuts a mesh ---------- */
/** Where the line from p along d meets triangle a b c: how far along d (in d's own length), or null. */
function hitTriangle(p, d, a, b, c) {
  const e1 = sub(b, a), e2 = sub(c, a), h = cross(d, e2), det = dot(e1, h);
  if (Math.abs(det) < 1e-14) return null;
  const s = sub(p, a), u = dot(s, h) / det;
  if (u < -1e-9 || u > 1 + 1e-9) return null;
  const q = cross(s, e1), v = dot(d, q) / det;
  if (v < -1e-9 || u + v > 1 + 1e-9) return null;
  return dot(e2, q) / det;
}
/** For every triangle the number of the face it belongs to. */
function faceOf(m) { const s = MS.faceStarts(m), o = new Uint32Array(m.tri.length / 3); for (let i = 0; i + 1 < s.length; i++) for (let k = s[i]; k < s[i + 1]; k++) o[k] = i; return o; }
gh("Intersect/Mathematical/Mesh | Ray", { form: E, run: ([m, p, d]) => {      // the first hit along the ray; none: nothing
  need(m);
  let best = Infinity;
  for (let k = 0; k < m.tri.length; k += 3) { const t = hitTriangle(p, d, vertex(m, m.tri[k]), vertex(m, m.tri[k + 1]), vertex(m, m.tri[k + 2])); if (t !== null && t >= -1e-12 && t < best) best = t; }
  return best === Infinity ? [null, null] : [add(p, mul(d, best)), 1];
} });
gh("Intersect/Physical/Mesh | Curve", { form: E, run: ([m, c]) => {            // every hit, in the order of the curve, and the face it is on
  need(m);
  if (!(c instanceof Paths) || c.points < 2) throw new Error("A curve of two points or more is needed");
  const of = faceOf(m), hits = [];
  for (let i = 0; i + 1 < c.points; i++) {
    const p = [c.P[3 * i], c.P[3 * i + 1], c.P[3 * i + 2]], d = sub([c.P[3 * i + 3], c.P[3 * i + 4], c.P[3 * i + 5]], p);
    for (let k = 0; k < m.tri.length; k += 3) { const t = hitTriangle(p, d, vertex(m, m.tri[k]), vertex(m, m.tri[k + 1]), vertex(m, m.tri[k + 2])); if (t !== null && t >= -1e-9 && t <= 1 + 1e-9) hits.push({ t: i + Math.min(1, Math.max(0, t)), p: add(p, mul(d, t)), f: of[k / 3] }); }
  }
  hits.sort((a, b) => a.t - b.t || a.f - b.f);
  const out = hits.filter((h, k) => !k || len(sub(h.p, hits[k - 1].p)) > 1e-9);      // an edge two triangles share is hit once
  return [out.map((h) => h.p), out.map((h) => h.f)];
} });
/** Where a plane cuts a mesh: polylines (closed where the cut comes round). A vertex right on the plane counts as just above it. */
export function section(m, pl) {
  const o = O(pl), n = unit(Z(pl)), { id } = MS.places(m), nv = m.P.length / 3, h = new Float64Array(nv);
  for (let j = 0; j < nv; j++) { const d = (m.P[3 * j] - o[0]) * n[0] + (m.P[3 * j + 1] - o[1]) * n[1] + (m.P[3 * j + 2] - o[2]) * n[2]; h[j] = d === 0 ? 1e-12 : d; }
  const pts = new Map(), segs = [];                                    // a cut edge -> its point; a triangle's two cut edges
  const cut = (a, b) => {
    const ka = id[a], kb = id[b], key = ka < kb ? ka * 4294967296 + kb : kb * 4294967296 + ka;
    if (!pts.has(key)) { const t = h[a] / (h[a] - h[b]); pts.set(key, [m.P[3 * a] + (m.P[3 * b] - m.P[3 * a]) * t, m.P[3 * a + 1] + (m.P[3 * b + 1] - m.P[3 * a + 1]) * t, m.P[3 * a + 2] + (m.P[3 * b + 2] - m.P[3 * a + 2]) * t]); }
    return key;
  };
  for (let k = 0; k < m.tri.length; k += 3) {
    const v = [m.tri[k], m.tri[k + 1], m.tri[k + 2]], e = [];
    for (let q = 0; q < 3; q++) { const a = v[q], b = v[(q + 1) % 3]; if ((h[a] > 0) !== (h[b] > 0)) e.push(cut(a, b)); }
    if (e.length === 2 && e[0] !== e[1]) segs.push(e);
  }
  const at = new Map(), used = new Uint8Array(segs.length), out = [];
  segs.forEach((s, i) => { for (const k of s) { if (!at.has(k)) at.set(k, []); at.get(k).push(i); } });
  const walk = (key, chain) => {                                       // from a cut edge on, through the triangles, till the cut ends or comes round
    for (;;) {
      const next = (at.get(key) || []).find((i) => !used[i]);
      if (next === undefined) return;
      used[next] = 1;
      key = segs[next][0] === key ? segs[next][1] : segs[next][0];
      chain.push(key);
    }
  };
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const fwd = [segs[i][0], segs[i][1]], back = [];
    walk(segs[i][1], fwd);
    if (fwd[fwd.length - 1] !== fwd[0]) walk(segs[i][0], back);
    out.push(poly(back.reverse().concat(fwd).map((k) => pts.get(k))));
  }
  return out;
}
gh("Intersect/Mathematical/Mesh | Plane", { form: E, run: ([m, pl]) => [section(need(m), pl)] });
