/* motus · Nodes: Kangaroo2's Mesh tools built last (ByParent, Diagonalize, FaceFaceOffset, MeshDirection, MeshMap,
   MeshTurn, Refine, RefineStrips, RemeshByColour, Stripper, TangentCircles, Unroller, WarpWeft) and Utility's Möbius
   Transformation. No source is published for them: each is made to give what Rhino 8's Kangaroo answered
   (tests/gh_parity/fixtures/k2 and k2b); where it could not be learnt, known_k2b.json says why.
   A mesh is worked on as its places (topo: vertices at one place are one). Rhino's order for a mesh Kangaroo builds
   anew (Refine, Diagonalize, MeshTurn): its vertices by x, then y, then z, the highest first. */
import { k2 } from "./kangaroo_core.js";
import { topo, edgesOf } from "./kangaroo_goals.js";
import { Paths } from "../core/paths.js";
import * as MS from "../core/mesh.js";
import { add, sub, mul, dot, cross, len, unit, planeN, plane } from "./vector.js";
import { arcPts } from "./curve.js";

const E = "each", T = "Kangaroo2/", L = { list: true };
const at = (t, v) => [t.P[3 * v], t.P[3 * v + 1], t.P[3 * v + 2]];
const pts = (t) => Array.from({ length: t.count }, (_, v) => at(t, v));
const need = (m) => { if (!MS.isMesh(m)) throw new Error("A mesh is needed"); return topo(m); };
const mean = (ps) => { const o = [0, 0, 0]; for (const p of ps) { o[0] += p[0]; o[1] += p[1]; o[2] += p[2]; } return mul(o, 1 / ps.length); };
const quads = (fs) => fs.length > 0 && fs.every((f) => f.length === 4);
const line = (a, b) => new Paths(Float32Array.of(a[0], a[1], a[2], b[0], b[1], b[2]), Uint32Array.of(0, 2));
const poly = (ps) => new Paths(Float32Array.from(ps.flat()), Uint32Array.of(0, ps.length));
const circle = (pl, r) => poly(arcPts(pl, r, 0, 2 * Math.PI));
const plain = (P, F) => MS.fromFaces(P.flat(), F);
/** A mesh in Rhino's order for one Kangaroo builds: vertices by x, then y, then z, the highest first. */
function sorted(P, F) {
  const order = P.map((_, i) => i).sort((a, b) => P[b][0] - P[a][0] || P[b][1] - P[a][1] || P[b][2] - P[a][2]), to = new Int32Array(P.length);
  order.forEach((o, i) => { to[o] = i; });
  return MS.fromFaces(order.flatMap((o) => P[o]), F.map((f) => f.map((v) => to[v])));
}
const turnLeft = (f) => f.slice(1).concat(f[0]);
/** Each face's neighbour across each of its sides: nb[f][k] = [g, j] (g's side j is f's side k, the other way), or null. */
function across(F) {
  const by = new Map(), nb = F.map((f) => f.map(() => null));
  F.forEach((f, i) => f.forEach((v, k) => by.set(v + ">" + f[(k + 1) % f.length], [i, k])));
  F.forEach((f, i) => f.forEach((v, k) => { const o = by.get(f[(k + 1) % f.length] + ">" + v); if (o) nb[i][k] = o; }));
  return nb;
}

/* ---------- Refine, ByParent, RefineStrips ---------- */
/** One level of Kangaroo's Refine: a quad into four (its corner, side middles, centre), a triangle into four. New
    points come after the old ones: the side middles as met, a quad's centre after its own middles. */
function refine(P0, F) {
  const P = P0.slice(), mid = new Map(), out = [];
  const m = (a, b) => { const k = a < b ? a + "," + b : b + "," + a; let i = mid.get(k); if (i === undefined) { i = P.length; P.push(mul(add(P0[a], P0[b]), 0.5)); mid.set(k, i); } return i; };
  for (const f of F) {
    if (f.length === 4) {
      const [a, b, c, d] = f, ab = m(a, b), bc = m(b, c), cd = m(c, d), da = m(d, a), o = P.length;
      P.push(mean(f.map((v) => P0[v])));
      out.push([a, ab, o, da], [ab, b, bc, o], [o, bc, c, cd], [da, o, cd, d]);
    } else if (f.length === 3) { const [a, b, c] = f, ab = m(a, b), bc = m(b, c), ca = m(c, a); out.push([ab, ca, a], [b, bc, ab], [bc, ca, ab], [bc, c, ca]); }
  }
  return { P, F: out };
}
const levels = (L) => Math.max(0, Math.round(L === undefined || L === null ? 1 : L));
k2(T + "Mesh/Refine", { form: E, run: ([m, lv]) => {
  const t = need(m);
  let r = { P: pts(t), F: t.faces };
  for (let k = levels(lv); k > 0; k--) r = refine(r.P, r.F);
  return [sorted(r.P, r.F)];
} });
k2(T + "Mesh/ByParent", { form: E, run: ([m, lv]) => {
  const t = need(m);
  return [t.faces.map((f) => { let r = { P: f.map((v) => at(t, v)), F: [f.map((_, k) => k)] }; for (let k = levels(lv); k > 0; k--) r = refine(r.P, r.F); return plain(r.P, r.F); })];
} });
/* RefineStrips: each quad cut across its sides 1 and 3 into two; a mesh with a triangle gives an empty mesh (as Kangaroo) */
k2(T + "Mesh/RefineStrips", { form: E, run: ([m, lv]) => {
  const t = need(m);
  if (!quads(t.faces)) return [MS.EMPTY()];
  let P = pts(t), F = t.faces;
  for (let k = levels(lv); k > 0; k--) {
    const Q = P.slice(), mid = new Map(), out = [], mm = (a, b) => { const key = a < b ? a + "," + b : b + "," + a; let i = mid.get(key); if (i === undefined) { i = Q.length; Q.push(mul(add(P[a], P[b]), 0.5)); mid.set(key, i); } return i; };
    for (const [a, b, c, d] of F) { const bc = mm(b, c), da = mm(d, a); out.push([a, b, bc, da], [da, bc, c, d]); }
    P = Q; F = out;
  }
  return [sorted(P, F)];
} });

/* ---------- MeshTurn, MeshDirection, Stripper, WarpWeft ---------- */
k2(T + "Mesh/MeshTurn", { form: E, run: ([m]) => { const t = need(m); return [quads(t.faces) ? sorted(pts(t), t.faces.map(turnLeft)) : MS.EMPTY()]; } });
/* MeshDirection: from the first face on, across each side a quad whose shared side sits an odd number of places off
   the side it meets is turned by one (as MeshTurn), so the faces' first sides run one way strip by strip. */
k2(T + "Mesh/MeshDirection", { form: E, run: ([m]) => {
  const t = need(m), F = t.faces.map((f) => f.slice()), seen = new Uint8Array(F.length);
  for (let s = 0; s < F.length; s++) {
    if (seen[s] || F[s].length !== 4) continue;
    seen[s] = 1;
    for (let q = [s], h = 0; h < q.length; h++) {
      const i = q[h], nb = across(F)[i];
      nb.forEach((o, k) => {
        if (!o || seen[o[0]] || F[o[0]].length !== 4) return;
        if ((k - o[1]) % 2) F[o[0]] = turnLeft(F[o[0]]);
        seen[o[0]] = 1; q.push(o[0]);
      });
    }
  }
  return [plain(pts(t), F)];
} });
/* Stripper: strips of quads joined across their sides 0 and 2 (a quad met across side 1 or 3 ends the strip), from the
   first face on: its side 0 way first, then its side 2 way. Each strip its own mesh, its vertices kept in their order.
   A mesh with a triangle comes out whole. */
k2(T + "Mesh/Stripper", { form: E, out: { S: L }, run: ([m]) => {
  const t = need(m), F = t.faces;
  if (!quads(F)) return [[MS.fromFaces(t.P, F)]];
  const nb = across(F), seen = new Uint8Array(F.length), out = [];
  for (let s = 0; s < F.length; s++) {
    if (seen[s]) continue;
    seen[s] = 1;
    const strip = [s];
    for (const side of [0, 2]) {
      let f = s, k = side;
      for (;;) {
        const o = nb[f][k];
        if (!o || seen[o[0]] || o[1] % 2) break;
        seen[o[0]] = 1; strip.push(o[0]); f = o[0]; k = (o[1] + 2) % 4;
      }
    }
    const used = [...new Set(strip.flatMap((i) => F[i]))].sort((a, b) => a - b), to = new Map(used.map((v, i) => [v, i]));
    out.push(plain(used.map((v) => at(t, v)), strip.map((i) => F[i].map((v) => to.get(v)))));
  }
  return [out];
} });
/* WarpWeft: the first face's sides 0 and 2 warp, 1 and 3 weft; across each side the next face takes them on (side by
   side), so a strip's sides keep their kind. Each edge once, lowest vertex first, in the edges' order. */
k2(T + "Mesh/WarpWeft", { form: E, out: { A: L, B: L, NA: L, NB: L }, run: ([m]) => {
  const t = need(m), F = t.faces, nb = across(F), kind = new Map(), key = (a, b) => (a < b ? a + "," + b : b + "," + a), seen = new Uint8Array(F.length);
  const label = (i, k, w) => { const f = F[i]; for (let j = 0; j < f.length; j++) { const e = key(f[j], f[(j + 1) % f.length]); if (!kind.has(e)) kind.set(e, (j - k) % 2 === 0 ? w : 1 - w); } };
  for (let s = 0; s < F.length; s++) {
    if (seen[s]) continue;
    seen[s] = 1; label(s, 0, 0);
    for (let q = [s], h = 0; h < q.length; h++) {
      const i = q[h];
      nb[i].forEach((o, k) => {
        if (!o || seen[o[0]]) return;
        const f = F[i];
        seen[o[0]] = 1; label(o[0], o[1], kind.get(key(f[k], f[(k + 1) % f.length]))); q.push(o[0]);
      });
    }
  }
  const naked = new Map();
  for (const f of F) f.forEach((v, k) => { const e = key(v, f[(k + 1) % f.length]); naked.set(e, (naked.get(e) || 0) + 1); });
  const out = [[], [], [], []];
  for (const [a, b] of edgesOf(t)) { const w = kind.get(key(a, b)) || 0; out[w].push(line(at(t, a), at(t, b))); out[2 + w].push(naked.get(key(a, b)) === 1); }
  return out;
} });

/* ---------- Diagonalize, FaceFaceOffset ---------- */
/* Diagonalize: each edge a face: an inner edge the quad of its ends and its two faces' centres, a naked one the
   triangle of its ends and its face's centre. */
k2(T + "Mesh/Diagonalize", { form: E, run: ([m]) => {
  const t = need(m), P = pts(t), F = t.faces, c = F.map((f) => P.push(mean(f.map((v) => at(t, v)))) - 1), side = new Map(), out = [];
  F.forEach((f, i) => f.forEach((v, k) => side.set(v + ">" + f[(k + 1) % f.length], i)));
  for (const [a, b] of edgesOf(t)) {
    const l = side.get(a + ">" + b), r = side.get(b + ">" + a);
    if (l !== undefined && r !== undefined) out.push([a, c[r], b, c[l]]);
    else if (l !== undefined) out.push([a, b, c[l]]); else if (r !== undefined) out.push([b, a, c[r]]);
  }
  return [sorted(P, out)];
} });
/** A face's normal as Rhino gives it: the cross of its diagonals (a quad) or of two sides (a triangle). */
const faceNormal = (P, f) => unit(f.length === 4 ? cross(sub(P[f[2]], P[f[0]]), sub(P[f[3]], P[f[1]])) : cross(sub(P[f[1]], P[f[0]]), sub(P[f[2]], P[f[0]])));
/* FaceFaceOffset: each vertex where its faces' planes (through it, moved D along their normals) meet: one face along
   its normal, two on their line nearest the vertex, three or more where its first three faces' planes cross (none
   where they do not, as round a flat vertex: NaN). Beams:
   for each edge the quad between it and its offset. */
k2(T + "Mesh/FaceFaceOffset", { form: E, run: ([m, D]) => {
  const t = need(m), P = pts(t), d = D === undefined || D === null ? 1 : D, F = t.faces, N = F.map((f) => faceNormal(P, f));
  const around = P.map(() => []);
  F.forEach((f, i) => f.forEach((v) => around[v].push(i)));
  const O = P.map((p, v) => {
    const fs = around[v];
    if (!fs.length) return p;
    const pl = fs.map((i) => [N[i], dot(N[i], p) + d]);
    if (pl.length === 1) return add(p, mul(N[fs[0]], d));
    if (pl.length === 2) {
      const [n1, d1] = pl[0], [n2, d2] = pl[1], u = cross(n1, n2), uu = dot(u, u);
      if (uu < 1e-20) return add(p, mul(N[fs[0]], d));
      const c12 = dot(n1, n2), q = mul(add(mul(n1, d1 * dot(n2, n2) - d2 * c12), mul(n2, d2 * dot(n1, n1) - d1 * c12)), 1 / uu);    // a point on both planes
      return add(q, mul(u, dot(sub(p, q), u) / uu));
    }
    return solve3([...pl[0][0], ...pl[1][0], ...pl[2][0]], [pl[0][1], pl[1][1], pl[2][1]]) || [NaN, NaN, NaN];       // its first three faces' planes, as Kangaroo
  });
  const B = [], BF = [];
  for (const [a, b] of edgesOf(t)) { const k = B.length; B.push(P[a], P[b], O[b], O[a]); BF.push([k, k + 1, k + 2, k + 3]); }
  return [plain(O, F), plain(B, BF)];
} });
function solve3(A, b) {                                              // a 3 by 3 system (row by row); null when it is singular
  const det = (m) => m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]), D = det(A);
  const scale = Math.max(...A.map(Math.abs)) || 1;
  if (!(Math.abs(D) > 1e-12 * scale * scale * scale)) return null;
  return [0, 1, 2].map((c) => { const m = A.slice(); for (let r = 0; r < 3; r++) m[3 * r + c] = b[r]; return det(m) / D; });
}

/* ---------- TangentCircles ---------- */
/* I: each face's incircle (a triangle's exactly; a quad's in the plane of its first corner and the two beside it,
   touching the sides at that corner at its tangent length, the lengths shared as evenly as the sides allow). C: at
   each vertex a circle through where the incircles touch its edges: at a corner of one face round the vertex, its
   tangent length across, in the plane of its two edges (the lower numbered neighbour first); elsewhere through the
   first three touching points. A circle's plane takes its x as Rhino's plane from a normal. D: round each vertex the
   incircles' centres (an inner vertex) or, on the edge, from the touching point on its first naked edge through the
   centres (the first twice, as Kangaroo) to the touching point on the other, the vertex, and back. */
function tangents(P, f) {                                           // the tangent length at each corner of a face
  const n = f.length, e = f.map((v, k) => len(sub(P[f[(k + 1) % n]], P[v])));
  if (n === 3) return [0.5 * (e[0] + e[2] - e[1]), 0.5 * (e[0] + e[1] - e[2]), 0.5 * (e[1] + e[2] - e[0])];
  const t0 = 0.25 * (e[0] + e[3] - e[1] - e[2]) + (e[0] + e[1] + e[2] + e[3]) / 8;      // t + t' = each side, by least squares (t0 - t1 + t2 - t3 = 0)
  return [t0, e[0] - t0, e[1] - e[0] + t0, e[3] - t0];
}
function incircle(P, f) {
  const t = tangents(P, f), a = P[f[0]], b = P[f[1]], d = P[f[f.length - 1]];
  if (f.length === 3) {
    const c = P[f[2]], la = len(sub(b, c)), lb = len(sub(c, a)), lc = len(sub(a, b)), s = la + lb + lc, o = mul(add(add(mul(a, la), mul(b, lb)), mul(c, lc)), 1 / s);
    return { o, r: len(cross(sub(b, a), sub(c, a))) / s, n: faceNormal(P, f), t };
  }
  const u = unit(sub(b, a)), w = unit(sub(d, a)), n = unit(cross(u, w)), half = 0.5 * Math.acos(Math.max(-1, Math.min(1, dot(u, w))));
  return { o: add(a, mul(unit(add(u, w)), t[0] / Math.cos(half))), r: t[0] * Math.tan(half), n, t };
}
function circle3(a, b, c, up) {                                     // the circle through three points, its normal on the side of up
  const ab = sub(b, a), ac = sub(c, a), n = cross(ab, ac), nn = dot(n, n);
  if (nn < 1e-24) return null;
  const o = add(a, mul(add(mul(cross(n, ab), dot(ac, ac)), mul(cross(ac, n), dot(ab, ab))), 1 / (2 * nn)));
  return { o, r: len(sub(a, o)), n: unit(dot(n, up) < 0 ? mul(n, -1) : n) };
}
k2(T + "Mesh/TangentCircles", { form: E, out: { I: L, C: L, D: L }, run: ([m]) => {
  const t = need(m), P = pts(t), F = t.faces, inc = F.map((f) => incircle(P, f)), I = inc.map((c) => circle(planeN(c.o, c.n), c.r));
  const touch = (i, k) => { const f = F[i], a = P[f[k]], b = P[f[(k + 1) % f.length]]; return add(a, mul(unit(sub(b, a)), inc[i].t[k])); };   // where face i's incircle touches its side k
  const before = (i, k) => { const f = F[i], a = P[f[(k + f.length - 1) % f.length]], v = P[f[k]]; return add(v, mul(unit(sub(a, v)), inc[i].t[k])); };   // and its side before corner k
  const sides = P.map(() => []), out = new Map();
  F.forEach((f, i) => f.forEach((v, k) => { sides[v].push([i, k]); out.set(v + ">" + f[(k + 1) % f.length], [i, k]); }));
  const C = [], D = [];
  for (let v = 0; v < P.length; v++) {
    if (!sides[v].length) continue;
    const nb = t.nb[v];
    if (sides[v].length === 1) {
      const [i, k] = sides[v][0], [lo, hi] = [...nb].sort((x, y) => x - y);
      C.push(circle(planeN(P[v], cross(sub(P[lo], P[v]), sub(P[hi], P[v]))), inc[i].t[k]));
    } else {
      const tp = [];
      for (const [i, k] of sides[v]) for (const p of [touch(i, k), before(i, k)]) if (!tp.some((q) => len(sub(p, q)) < 1e-9)) tp.push(p);
      let up = [0, 0, 0];
      for (const [i] of sides[v]) up = add(up, inc[i].n);
      const c3 = tp.length >= 3 ? circle3(tp[0], tp[1], tp[2], up) : null;
      C.push(c3 ? circle(planeN(c3.o, c3.n), c3.r) : null);
    }
    // the dual round v: faces in turn (v -> next of the face before), from the naked edge or the lowest neighbour
    const startFace = (() => {
      if (t.naked[v]) { for (const [i, k] of sides[v]) { const f = F[i], u = f[(k + 1) % f.length]; if (!out.has(u + ">" + v)) return [i, k]; } }
      const lo = Math.min(...nb); return out.get(v + ">" + lo) || sides[v][0];
    })();
    const ring = [];
    for (let g = 0, cur = startFace; cur && g <= sides[v].length; g++) {
      ring.push(cur);
      const f = F[cur[0]], n = f.length, nx = out.get(v + ">" + f[(cur[1] + n - 1) % n]);
      if (!nx || nx[0] === startFace[0]) break;
      cur = nx;
    }
    const cs = ring.map(([i]) => inc[i].o);
    if (t.naked[v]) { const tFirst = touch(...ring[0]); D.push(poly([tFirst, cs[0], ...cs, before(...ring[ring.length - 1]), P[v], tFirst])); }
    else D.push(poly([...cs, cs[0]]));
  }
  return [I, C, D];
} });

/* ---------- Unroller ---------- */
/* Unroller: a strip of quads laid out flat in the plane of its first face's first corner and the two beside it, each
   quad as two triangles (split along its shorter diagonal) unfolded one after the other about their shared sides.
   Unroll under 1: the first Unroll times as many triangles as there are opened flat (a share of one where it falls
   between), the others carried along with their folds as they were. */
k2(T + "Mesh/Unroller", { form: E, run: ([m, u]) => {
  const t = need(m), P = pts(t), F = t.faces, amount = u === undefined || u === null ? 1 : u, Q = P.map(() => null), tri = [];
  for (const f of F) {
    if (f.length !== 4) { tri.push(f); continue; }
    const [a, b, c, d] = f;
    if (len(sub(P[b], P[d])) <= len(sub(P[a], P[c]))) tri.push([a, b, d], [b, c, d]); else tri.push([a, b, c], [a, c, d]);
  }
  if (!tri.length) return [MS.EMPTY()];
  for (const v of tri[0]) Q[v] = P[v];
  const placed = new Set([0]), perp = (X, p, q, v) => { const eu = unit(sub(X[q], X[p])), d = sub(X[v], X[p]); return [eu, dot(d, eu), sub(d, mul(eu, dot(d, eu)))]; };
  for (let changed = true, n = 0; changed;) {
    changed = false;
    for (let i = 1; i < tri.length; i++) {
      if (placed.has(i)) continue;
      const f = tri[i], known = f.filter((v) => Q[v]);
      if (known.length < 2) continue;
      placed.add(i); changed = true; n++;
      if (known.length === 3) continue;
      const nv = f.find((v) => !Q[v]), [p, q] = known, share = Math.max(0, Math.min(1, amount * tri.length - (n - 1)));
      const other = tri.find((g, j) => j !== i && placed.has(j) && g.includes(p) && g.includes(q)), o = other ? other.find((v) => v !== p && v !== q) : -1;
      const [eu, x, hv] = perp(P, p, q, nv), h = len(hv), eq = unit(sub(Q[q], Q[p])), base = add(Q[p], mul(eq, x));
      if (o < 0) { Q[nv] = add(base, mul(unit(hv), h)); continue; }
      const away = mul(unit(perp(Q, p, q, o)[2]), -1);                 // flat: across the hinge from the triangle before
      const [, , ho] = perp(P, p, q, o), w0 = mul(unit(ho), -1), w1 = unit(hv), fold = Math.atan2(dot(cross(w0, w1), eu), dot(w0, w1)), a = fold * (1 - share);
      Q[nv] = add(base, mul(add(mul(away, Math.cos(a)), mul(cross(eq, away), Math.sin(a))), h));
    }
  }
  return [plain(Q.map((q, i) => q || P[i]), F)];
} });

/* ---------- MeshMap ---------- */
/* MeshMap: a point on (or near) the first mesh carried to the second (the same faces, other places): its nearest
   point's triangle (a quad as its triangles a b c and a c d) and place in it, on the same triangle of the second. */
k2(T + "Mesh/MeshMap", { form: E, run: ([m1, m2, p]) => {
  if (!MS.isMesh(m1) || !MS.isMesh(m2) || !p) return [null];
  const A = MS.faces(m1), B = MS.faces(m2), P1 = m1.P, P2 = m2.P, g = (P, i) => [P[3 * i], P[3 * i + 1], P[3 * i + 2]];
  let best = Infinity, hit = null;
  A.forEach((f, i) => {
    const ts = f.length === 4 ? [[0, 1, 2], [0, 2, 3]] : [[0, 1, 2]];
    for (const s of ts) {
      const a = g(P1, f[s[0]]), b = g(P1, f[s[1]]), c = g(P1, f[s[2]]), w = bary(a, b, c, p), q = add(add(mul(a, w[0]), mul(b, w[1])), mul(c, w[2])), d = len(sub(q, p));
      if (d < best) { best = d; hit = [i, s, w]; }
    }
  });
  if (!hit || !B[hit[0]]) return [null];
  const f = B[hit[0]], [, s, w] = hit, a = g(P2, f[s[0]]), b = g(P2, f[s[1]]), c = g(P2, f[s[2]]);
  return [add(add(mul(a, w[0]), mul(b, w[1])), mul(c, w[2]))];
} });
/** The barycentric weights of the nearest point of triangle a b c to p. */
function bary(a, b, c, p) {
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), d1 = dot(ab, ap), d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return [1, 0, 0];
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return [0, 1, 0];
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return [1 - v, v, 0]; }
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return [0, 0, 1];
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return [1 - w, 0, w]; }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); return [0, 1 - w, w]; }
  const dn = 1 / (va + vb + vc), v = vb * dn, w = vc * dn;
  return [1 - v - w, v, w];
}

/* ---------- RemeshByColour ---------- */
/* RemeshByColour: the mesh made again of triangles whose edges are as long as its colours ask (dark: the short end of
   LengthInterval, light: the long; Flip 0 the other way round): Iterations rounds of splitting what is too long,
   joining what is too short, flipping toward six edges a vertex, smoothing across the surface and pulling back onto
   it. FixC and FixV keep their vertices where they are. Kangaroo's own remesher is not published: the same aim, not
   its triangles. */
k2(T + "Mesh/RemeshByColour", { form: E, run: ([m, dom, fixC, fixV, flip, iters]) => {
  if (!MS.isMesh(m)) return [null];
  const lo = dom ? Math.min(dom[0], dom[1]) : 0.5, hi = dom ? Math.max(dom[0], dom[1]) : 2, n = Math.max(1, Math.round(iters === undefined || iters === null ? 1 : iters));
  return [remesh(m, lo, hi, flip === undefined || flip === null ? 1 : flip, n, fixV || [], fixC || [])];
} });
function remesh(m, lo, hi, flip, rounds, fixV, fixC) {
  const t = topo(m), src = MS.triangulated(m), col = m.colour;
  const shade = (p) => {                                            // the colour's lightness at the nearest vertex of the given mesh, 0 to 1
    if (!col) return 0.5;
    let best = Infinity, k = 0;
    for (let i = 0; i < m.P.length / 3; i++) { const d = (m.P[3 * i] - p[0]) ** 2 + (m.P[3 * i + 1] - p[1]) ** 2 + (m.P[3 * i + 2] - p[2]) ** 2; if (d < best) { best = d; k = i; } }
    const s = (col[4 * k] + col[4 * k + 1] + col[4 * k + 2]) / 765;
    return flip ? s : 1 - s;
  };
  const want = (p) => lo + (hi - lo) * shade(p);
  let P = pts(t), F = [];
  for (const f of t.faces) for (let k = 1; k + 1 < f.length; k++) F.push([f[0], f[k], f[k + 1]]);
  const fixed = new Set();
  const pinned = (p) => fixV.some((q) => q && len(sub(q, p)) < 1e-6) || fixC.some((c) => c instanceof Paths && onPoly(c, p));
  P.forEach((p, i) => { if (pinned(p)) fixed.add(i); });
  const nearSrc = (p) => { let best = Infinity, out = p; const T3 = src.tri, S = src.P; for (let k = 0; k < T3.length; k += 3) { const a = [S[3 * T3[k]], S[3 * T3[k] + 1], S[3 * T3[k] + 2]], b = [S[3 * T3[k + 1]], S[3 * T3[k + 1] + 1], S[3 * T3[k + 1] + 2]], c = [S[3 * T3[k + 2]], S[3 * T3[k + 2] + 1], S[3 * T3[k + 2] + 2]], w = bary(a, b, c, p), q = add(add(mul(a, w[0]), mul(b, w[1])), mul(c, w[2])), d = len(sub(q, p)); if (d < best) { best = d; out = q; } } return out; };
  const edgeList = () => { const s = new Map(); F.forEach((f, i) => f.forEach((v, k) => { const a = v, b = f[(k + 1) % 3], key = a < b ? a + "," + b : b + "," + a; if (!s.has(key)) s.set(key, [Math.min(a, b), Math.max(a, b), []]); s.get(key)[2].push(i); })); return [...s.values()]; };
  for (let r = 0; r < rounds; r++) {
    // split edges longer than 4/3 of the length wanted at their middle
    for (const [a, b, fs] of edgeList()) {
      const mid = mul(add(P[a], P[b]), 0.5);
      if (len(sub(P[a], P[b])) <= (4 / 3) * want(mid)) continue;
      if (fs.some((i) => !F[i] || !F[i].includes(a) || !F[i].includes(b))) continue;
      const c = P.push(mid) - 1;
      if (fixed.has(a) && fixed.has(b) && fixC.length) fixed.add(c);
      for (const i of fs) { const f = F[i], o = f.find((v) => v !== a && v !== b), k = f.indexOf(o), x = f[(k + 1) % 3], y = f[(k + 2) % 3]; F[i] = [o, x, c]; F.push([o, c, y]); }
    }
    // join edges shorter than 4/5 of the length wanted (not at a fixed or naked vertex)
    const naked = new Set();
    for (const [a, b, fs] of edgeList()) if (fs.length === 1) { naked.add(a); naked.add(b); }
    const gone = new Set();
    for (const [a, b] of edgeList()) {
      if (gone.has(a) || gone.has(b) || fixed.has(b) || naked.has(b) || naked.has(a)) continue;
      const mid = mul(add(P[a], P[b]), 0.5);
      if (len(sub(P[a], P[b])) >= 0.8 * want(mid)) continue;
      P[a] = fixed.has(a) ? P[a] : mid; gone.add(b);
      F = F.map((f) => f.map((v) => (v === b ? a : v))).filter((f) => new Set(f).size === 3);
    }
    // flip edges toward valence 6
    const val = () => { const c = new Int32Array(P.length); for (const [a, b] of edgeList()) { c[a]++; c[b]++; } return c; };
    const nk = new Set();
    for (const [a, b, fs] of edgeList()) if (fs.length === 1) { nk.add(a); nk.add(b); }
    for (const [a, b, fs] of edgeList()) {
      if (fs.length !== 2) continue;
      const v = val(), [f, g] = fs.map((i) => F[i]), c = f.find((x) => x !== a && x !== b), d = g.find((x) => x !== a && x !== b);
      if (c === undefined || d === undefined || c === d || F.some((h) => h.includes(c) && h.includes(d))) continue;
      const aim = (x) => (nk.has(x) ? 4 : 6), dev = (x, dv) => Math.abs(v[x] + dv - aim(x));
      const before = dev(a, 0) + dev(b, 0) + dev(c, 0) + dev(d, 0), after = dev(a, -1) + dev(b, -1) + dev(c, 1) + dev(d, 1);
      if (after >= before) continue;
      const k = f.indexOf(c), x = f[(k + 1) % 3], y = f[(k + 2) % 3];
      F[fs[0]] = [c, x, d]; F[fs[1]] = [c, d, y];
    }
    // tangential smoothing, then back onto the given mesh
    const sum = P.map(() => [0, 0, 0]), cnt = new Int32Array(P.length);
    for (const [a, b] of edgeList()) { sum[a] = add(sum[a], P[b]); sum[b] = add(sum[b], P[a]); cnt[a]++; cnt[b]++; }
    const nk2 = new Set();
    for (const [a, b, fs] of edgeList()) if (fs.length === 1) { nk2.add(a); nk2.add(b); }
    P = P.map((p, i) => (fixed.has(i) || nk2.has(i) || !cnt[i] ? p : nearSrc(add(p, mul(sub(mul(sum[i], 1 / cnt[i]), p), 0.5)))));
  }
  const used = [...new Set(F.flat())].sort((a, b) => a - b), to = new Map(used.map((v, i) => [v, i]));
  return plain(used.map((v) => P[v]), F.map((f) => f.map((v) => to.get(v))));
}
function onPoly(c, p) {
  for (let j = c.start[0]; j + 1 < c.start[1]; j++) {
    const a = [c.P[3 * j], c.P[3 * j + 1], c.P[3 * j + 2]], b = [c.P[3 * j + 3], c.P[3 * j + 4], c.P[3 * j + 5]], ab = sub(b, a), l2 = dot(ab, ab);
    const s = l2 > 0 ? Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2)) : 0;
    if (len(sub(add(a, mul(ab, s)), p)) < 1e-6) return true;
  }
  return false;
}

/* ---------- Möbius Transformation ---------- */
/* Möbius: in the circle's frame (its centre the origin, its radius 1) a point goes onto the 3-sphere (inverse
   stereographic projection), turns by T in the plane of z and the fourth axis and by -T Q in the plane of x and y,
   and comes back. FixSphere: instead of the turn by T a boost along z, which keeps the circle's sphere and moves its
   equator by T toward -z. A curve is moved point by point, a mesh vertex by vertex. */
export function mobius(p, C, Tn, Qn, fix) {
  const o = C.slice(0, 3), X = C.slice(3, 6), Y = C.slice(6, 9), Z = cross(X, Y), r = C[9] || 1, d = sub(p, o);
  const x = dot(d, X) / r, y = dot(d, Y) / r, z = dot(d, Z) / r, q = x * x + y * y + z * z, s = 1 / (q + 1);
  let a = 2 * x * s, b = 2 * y * s, c = 2 * z * s, w = (q - 1) * s;
  const ct = Math.cos(Tn), st = Math.sin(Tn), cq = Math.cos(-Tn * Qn), sq = Math.sin(-Tn * Qn);
  if (fix) { const t = (1 - c * st) / ct; a /= t; b /= t; w /= t; c = (c - st) / ct / t; }          // a boost along z (cosh = 1 / cos T): the sphere stays, its equator moves by T
  else { const c2 = c * ct - w * st, w2 = c * st + w * ct; c = c2; w = w2; }
  const a3 = a * cq - b * sq, b3 = a * sq + b * cq, k = 1 / (1 - w);
  const u = a3 * k * r, v = b3 * k * r, h = c * k * r;
  return add(add(add(o, mul(X, u)), mul(Y, v)), mul(Z, h));
}
k2(T + "Utility/Möbius Transformation", { form: E, run: ([g, c, Tn, Qn, fix]) => {
  if (g === null || g === undefined || !c) return [null];
  const C = circleOf(c), tn =Tn === undefined || Tn === null ? 0.785398163 : Tn, qn = Qn || 0, f = (p) => mobius(p, C, tn, qn, !!fix);
  if (MS.isMesh(g)) { const P = new Float32Array(g.P.length); for (let i = 0; i < P.length; i += 3) P.set(f([g.P[i], g.P[i + 1], g.P[i + 2]]), i); return [MS.moved(g, P)]; }
  if (g instanceof Paths) {
    const P = [], s0 = g.start[0], s1 = g.start[1];
    for (let j = s0; j + 1 < s1; j++) { const a = [g.P[3 * j], g.P[3 * j + 1], g.P[3 * j + 2]], b = [g.P[3 * j + 3], g.P[3 * j + 4], g.P[3 * j + 5]]; for (let k = 0; k < 16; k++) P.push(f(add(a, mul(sub(b, a), k / 16)))); }
    P.push(f([g.P[3 * s1 - 3], g.P[3 * s1 - 2], g.P[3 * s1 - 1]]));
    return [poly(P)];
  }
  if (g.length === 3) return [f(g)];
  return [null];
} });
/** A circle as a plane and radius [o, x, y, r] from a curve (its points' circle: centre, plane, radius) or a value. */
function circleOf(c) {
  if (!(c instanceof Paths)) return Array.from(c);
  const n = c.start[1] - c.start[0], s = 3 * c.start[0], p = (i) => [c.P[s + 3 * i], c.P[s + 3 * i + 1], c.P[s + 3 * i + 2]];
  const k = n > 1 && len(sub(p(0), p(n - 1))) < 1e-9 ? n - 1 : n, ps = Array.from({ length: k }, (_, i) => p(i)), o = mean(ps);
  const a = p(0), b = p(Math.floor(k / 4)), xa = unit(sub(a, o)), nz = unit(cross(sub(a, o), sub(b, o))), ya = cross(nz, xa);
  return [...plane(o, xa, ya), len(sub(a, o))];
}
