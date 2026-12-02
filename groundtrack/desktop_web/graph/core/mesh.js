/* motus · Nodes: the mesh. One value: a plain object
     { kind: "mesh", P: Float32Array (x y z a vertex), tri: Uint32Array (3 vertex numbers a triangle),
       colour?: Uint8Array (r g b a vertex), quad?: Uint8Array (one a triangle) }
   A tree of meshes holds such objects in a plain array. Surfaces and breps are meshes here too: there is no
   NURBS surface kernel, so a wall, a tube or a loft is its triangles. The view draws P, tri and colour only.
   quad keeps Grasshopper's four-sided faces: quad[k] = 1 says triangle k (a b c) and triangle k + 1 (a c d) are
   one face a b c d. A face below is such a face: a triangle, or a marked pair.
   Nothing here changes a mesh in place: a helper returns a new one or shares the columns it did not touch.
   No DOM, no three.js. */

export function mesh(P, tri, colour = null, quad = null) {
  const m = { kind: "mesh", P, tri };
  if (colour) m.colour = colour;
  if (quad) m.quad = quad;
  return m;
}
export const isMesh = (v) => !!v && v.kind === "mesh";
export const vertices = (m) => m.P.length / 3, triangles = (m) => m.tri.length / 3;
export const EMPTY = () => mesh(new Float32Array(0), new Uint32Array(0));

/** Where each face begins among the triangles (faces + 1 numbers). */
export function faceStarts(m) {
  const nt = m.tri.length / 3, q = m.quad, s = [];
  for (let k = 0; k < nt; k++) { s.push(k); if (q && q[k]) k++; }
  s.push(nt);
  return s;
}
export function faceCount(m) { let n = m.tri.length / 3; if (m.quad) for (let k = 0; k < m.quad.length; k++) n -= m.quad[k]; return n; }
/** The faces as lists of vertex numbers: [a, b, c] or [a, b, c, d]. */
export function faces(m) {
  const t = m.tri, q = m.quad, out = [];
  for (let k = 0; k < t.length / 3; k++) {
    if (q && q[k]) { out.push([t[3 * k], t[3 * k + 1], t[3 * k + 2], t[3 * k + 5]]); k++; } else out.push([t[3 * k], t[3 * k + 1], t[3 * k + 2]]);
  }
  return out;
}
/** A mesh from points (3 numbers each, flat) and faces of three or four vertex numbers. */
export function fromFaces(P, fs, colour = null) {
  let nt = 0, four = false;
  for (const f of fs) { if (f.length === 4 && f[3] !== f[2]) { nt += 2; four = true; } else nt++; }
  const tri = new Uint32Array(3 * nt), quad = four ? new Uint8Array(nt) : null;
  let k = 0;
  for (const f of fs) {
    tri[3 * k] = f[0]; tri[3 * k + 1] = f[1]; tri[3 * k + 2] = f[2]; k++;
    if (f.length === 4 && f[3] !== f[2]) { quad[k - 1] = 1; tri[3 * k] = f[0]; tri[3 * k + 1] = f[2]; tri[3 * k + 2] = f[3]; k++; }
  }
  return mesh(P instanceof Float32Array ? P : Float32Array.from(P), tri, colour, quad);
}
/** The triangles of a grid of nu by nv vertices (vertex i, j is number i * nv + j), four-sided faces; wrap: the last row joins the first. */
export function gridFaces(nu, nv, wrap = false, flip = false) {
  const rows = wrap ? nu : nu - 1, nt = 2 * rows * (nv - 1), tri = new Uint32Array(3 * nt), quad = new Uint8Array(nt);
  let k = 0;
  for (let i = 0; i < rows; i++) {
    const r0 = i * nv, r1 = ((i + 1) % nu) * nv;
    for (let j = 0; j + 1 < nv; j++) {
      const a = r0 + j, b = flip ? r0 + j + 1 : r1 + j, c = r1 + j + 1, d = flip ? r1 + j : r0 + j + 1;
      tri[k] = a; tri[k + 1] = b; tri[k + 2] = c; tri[k + 3] = a; tri[k + 4] = c; tri[k + 5] = d; quad[k / 3] = 1; k += 6;
    }
  }
  return { tri, quad };
}

/** Several meshes as one, in order. Where only some have colours, the others are white. */
export function merge(list) {
  const ms = list.filter(isMesh);
  if (ms.length === 1) return ms[0];
  let nv = 0, nt = 0;
  for (const m of ms) { nv += m.P.length; nt += m.tri.length; }
  const P = new Float32Array(nv), tri = new Uint32Array(nt), col = ms.some((m) => m.colour) ? new Uint8Array(nv).fill(255) : null, quad = ms.some((m) => m.quad) ? new Uint8Array(nt / 3) : null;
  let av = 0, at = 0;
  for (const m of ms) {
    P.set(m.P, av);
    const base = av / 3, t = m.tri;
    for (let k = 0; k < t.length; k++) tri[at + k] = t[k] + base;
    if (m.colour) col.set(m.colour, av);
    if (m.quad) quad.set(m.quad, at / 3);
    av += m.P.length; at += t.length;
  }
  return mesh(P, tri, col, quad);
}

/** A mesh through a transform (16 numbers, row by row). A mirror turns the faces round so they still look outwards. */
export function transformed(m, M) {
  const s = m.P, n = s.length, P = new Float32Array(n), proj = M[12] !== 0 || M[13] !== 0 || M[14] !== 0 || M[15] !== 1;
  for (let j = 0; j < n; j += 3) {
    const x = s[j], y = s[j + 1], z = s[j + 2], w = proj ? M[12] * x + M[13] * y + M[14] * z + M[15] || 1 : 1;
    P[j] = (M[0] * x + M[1] * y + M[2] * z + M[3]) / w; P[j + 1] = (M[4] * x + M[5] * y + M[6] * z + M[7]) / w; P[j + 2] = (M[8] * x + M[9] * y + M[10] * z + M[11]) / w;
  }
  const det = M[0] * (M[5] * M[10] - M[6] * M[9]) - M[1] * (M[4] * M[10] - M[6] * M[8]) + M[2] * (M[4] * M[9] - M[5] * M[8]);
  const out = det < 0 ? flipped(mesh(P, m.tri, m.colour, m.quad)) : mesh(P, m.tri, m.colour, m.quad);
  if (m.grid) out.grid = m.grid;                                       // a surface stays one (its U and V, nodes/surface2.js)
  if (m.srf && !proj) { const c = m.srf.cp, cp = new Float64Array(c.length); for (let j = 0; j < c.length; j += 3) { const x = c[j], y = c[j + 1], z = c[j + 2]; cp[j] = M[0] * x + M[1] * y + M[2] * z + M[3]; cp[j + 1] = M[4] * x + M[5] * y + M[6] * z + M[7]; cp[j + 2] = M[8] * x + M[9] * y + M[10] * z + M[11]; } out.srf = { ...m.srf, cp }; }
  if (m.part) out.part = m.part;
  return out;
}
/** The same mesh with moved vertices (a surface keeps its U and V, read from the moved grid). */
export const moved = (m, P) => { const out = mesh(P, m.tri, m.colour, m.quad); if (m.grid) out.grid = m.grid; if (m.part) out.part = m.part; if (m.solid) out.solid = m.solid; return out; };      // solid: a body drawn opaque and lit, in its shade (Fuse)
/** Every face turned round (a b c d becomes a d c b). */
export function flipped(m) {
  const t = m.tri, q = m.quad, o = new Uint32Array(t.length);
  for (let k = 0; k < t.length / 3; k++) {
    if (q && q[k]) { const a = t[3 * k], b = t[3 * k + 1], c = t[3 * k + 2], d = t[3 * k + 5]; o.set([a, d, c, a, c, b], 3 * k); k++; }
    else { o[3 * k] = t[3 * k]; o[3 * k + 1] = t[3 * k + 2]; o[3 * k + 2] = t[3 * k + 1]; }
  }
  return mesh(m.P, o, m.colour, m.quad);
}
/** Every four-sided face as its two triangles. */
export const triangulated = (m) => (m.quad ? mesh(m.P, m.tri, m.colour) : m);

/* ---------- measures ---------- */

/** Every triangle's normal (not unit: twice its area long), 3 numbers a triangle. */
export function triNormals(m) {
  const P = m.P, t = m.tri, N = new Float32Array(t.length);
  for (let k = 0; k < t.length; k += 3) {
    const a = 3 * t[k], b = 3 * t[k + 1], c = 3 * t[k + 2];
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    N[k] = uy * vz - uz * vy; N[k + 1] = uz * vx - ux * vz; N[k + 2] = ux * vy - uy * vx;
  }
  return N;
}
/** Every face's unit normal and its centre (the mean of its corners): { N, C }, 3 numbers a face. A four-sided face: across its diagonals. */
export function faceNormals(m) {
  const P = m.P, fs = faces(m), N = new Float32Array(3 * fs.length), C = new Float32Array(3 * fs.length);
  fs.forEach((f, i) => {
    const a = 3 * f[0], b = 3 * f[1], c = 3 * f[2], d = f.length === 4 ? 3 * f[3] : -1;
    let ux, uy, uz, vx, vy, vz;
    if (d < 0) { ux = P[b] - P[a]; uy = P[b + 1] - P[a + 1]; uz = P[b + 2] - P[a + 2]; vx = P[c] - P[a]; vy = P[c + 1] - P[a + 1]; vz = P[c + 2] - P[a + 2]; }
    else { ux = P[c] - P[a]; uy = P[c + 1] - P[a + 1]; uz = P[c + 2] - P[a + 2]; vx = P[d] - P[b]; vy = P[d + 1] - P[b + 1]; vz = P[d + 2] - P[b + 2]; }
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1;
    N[3 * i] = x / l; N[3 * i + 1] = y / l; N[3 * i + 2] = z / l;
    for (let k = 0; k < 3; k++) C[3 * i + k] = d < 0 ? (P[a + k] + P[b + k] + P[c + k]) / 3 : (P[a + k] + P[b + k] + P[c + k] + P[d + k]) / 4;
  });
  return { N, C };
}
/** A unit normal at every vertex: its faces' unit normals added up (as Rhino does it). by: the faces' normals, if at hand. */
export function vertexNormals(m, by = null) {
  const fs = faces(m), FN = (by || faceNormals(m)).N, N = new Float32Array(m.P.length);
  fs.forEach((f, i) => { for (const v of f) { N[3 * v] += FN[3 * i]; N[3 * v + 1] += FN[3 * i + 1]; N[3 * v + 2] += FN[3 * i + 2]; } });
  for (let j = 0; j < N.length; j += 3) { const l = Math.hypot(N[j], N[j + 1], N[j + 2]); if (l > 0) { N[j] /= l; N[j + 1] /= l; N[j + 2] /= l; } }
  return N;
}
/** Area and its centre: { area, centre }. */
export function area(m) {
  const P = m.P, t = m.tri, N = triNormals(m);
  let A = 0, cx = 0, cy = 0, cz = 0;
  for (let k = 0; k < t.length; k += 3) {
    const s = Math.hypot(N[k], N[k + 1], N[k + 2]) / 2, a = 3 * t[k], b = 3 * t[k + 1], c = 3 * t[k + 2];
    A += s; cx += s * (P[a] + P[b] + P[c]) / 3; cy += s * (P[a + 1] + P[b + 1] + P[c + 1]) / 3; cz += s * (P[a + 2] + P[b + 2] + P[c + 2]) / 3;
  }
  return { area: A, centre: A > 0 ? [cx / A, cy / A, cz / A] : null };
}
/** The volume a closed mesh holds and its centre: { volume (signed: less than nothing when the faces look inwards), centre }.
    Measured from the mesh's own middle, so float32 far from the origin loses nothing. */
export function volume(m) {
  const P = m.P, t = m.tri, b = bounds(m);
  if (!b) return { volume: 0, centre: null };
  const ox = (b[0] + b[3]) / 2, oy = (b[1] + b[4]) / 2, oz = (b[2] + b[5]) / 2;
  let V = 0, cx = 0, cy = 0, cz = 0;
  for (let k = 0; k < t.length; k += 3) {
    const a = 3 * t[k], bb = 3 * t[k + 1], c = 3 * t[k + 2];
    const ax = P[a] - ox, ay = P[a + 1] - oy, az = P[a + 2] - oz, bx = P[bb] - ox, by = P[bb + 1] - oy, bz = P[bb + 2] - oz, x = P[c] - ox, y = P[c + 1] - oy, z = P[c + 2] - oz;
    const v = (ax * (by * z - bz * y) - ay * (bx * z - bz * x) + az * (bx * y - by * x)) / 6;
    V += v; cx += v * (ax + bx + x) / 4; cy += v * (ay + by + y) / 4; cz += v * (az + bz + z) / 4;
  }
  return { volume: V, centre: V !== 0 ? [ox + cx / V, oy + cy / V, oz + cz / V] : null };
}
/** [min x, y, z, max x, y, z], or null for a mesh without vertices. */
export function bounds(m) {
  const P = m.P;
  if (!P.length) return null;
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let j = 0; j < P.length; j += 3) for (let c = 0; c < 3; c++) { const v = P[j + c]; if (v < b[c]) b[c] = v; if (v > b[3 + c]) b[3 + c] = v; }
  return b;
}

/* ---------- how it hangs together ---------- */

/** For every vertex the number of the place it is at: vertices at one place share a number ({ id, count }). tol 0: exactly the same place. */
export function places(m, tol = 0) {
  const P = m.P, n = P.length / 3, id = new Uint32Array(n), seen = new Map(), k = tol > 0 ? 1 / tol : 0;
  let count = 0;
  for (let j = 0; j < n; j++) {
    const key = k ? Math.round(P[3 * j] * k) + "," + Math.round(P[3 * j + 1] * k) + "," + Math.round(P[3 * j + 2] * k) : P[3 * j] + "," + P[3 * j + 1] + "," + P[3 * j + 2];
    let v = seen.get(key);
    if (v === undefined) { v = count++; seen.set(key, v); }
    id[j] = v;
  }
  return { id, count };
}
/** The edges of the faces (not the diagonal of a four-sided one): { a, b (a vertex number at each end, as the first face has them), n (how many
    faces share it) }, in the order the faces come. Vertices at one place count as one, as in Rhino. */
export function edges(m) {
  const { id } = places(m), fs = faces(m), at = new Map(), a = [], b = [], n = [];
  for (const f of fs) for (let k = 0; k < f.length; k++) {
    const u = f[k], v = f[(k + 1) % f.length], iu = id[u], iv = id[v];
    if (iu === iv) continue;
    const key = iu < iv ? iu * 4294967296 + iv : iv * 4294967296 + iu, e = at.get(key);
    if (e === undefined) { at.set(key, a.length); a.push(u); b.push(v); n.push(1); } else n[e]++;
  }
  return { a, b, n };
}
/** The edges only one face has: pairs of vertex numbers. A mesh without any is closed. */
export function nakedEdges(m) {
  const e = edges(m), out = [];
  for (let k = 0; k < e.n.length; k++) if (e.n[k] === 1) out.push(e.a[k], e.b[k]);
  return Uint32Array.from(out);
}
export const closed = (m) => m.tri.length > 0 && nakedEdges(m).length === 0;
/** The vertices at one place made one (the first keeps its colour); vertices no face uses stay. */
export function welded(m, tol = 0) {
  const { id, count } = places(m, tol);
  if (count === m.P.length / 3) return m;
  const P = new Float32Array(3 * count), col = m.colour ? new Uint8Array(3 * count) : null, done = new Uint8Array(count);
  for (let j = 0; j < id.length; j++) {
    const v = id[j];
    if (done[v]) continue;
    done[v] = 1;
    P[3 * v] = m.P[3 * j]; P[3 * v + 1] = m.P[3 * j + 1]; P[3 * v + 2] = m.P[3 * j + 2];
    if (col) { col[3 * v] = m.colour[3 * j]; col[3 * v + 1] = m.colour[3 * j + 1]; col[3 * v + 2] = m.colour[3 * j + 2]; }
  }
  return mesh(P, Uint32Array.from(m.tri, (v) => id[v]), col, m.quad);
}
/** Some of the faces (their numbers, in the order given) as a mesh; unused: also drop the vertices no face uses any more. */
export function pickFaces(m, ids, unused = true) {
  const fs = faces(m), keep = ids.map((i) => fs[i]);
  if (!unused) return fromFaces(m.P, keep, m.colour);
  const map = new Int32Array(m.P.length / 3).fill(-1), from = [];
  for (const f of keep) for (const v of f) if (map[v] < 0) map[v] = 0;
  for (let v = 0; v < map.length; v++) if (map[v] === 0) { map[v] = from.length; from.push(v); }
  return fromFaces(pickVertices(m.P, from, 3), keep.map((f) => f.map((v) => map[v])), m.colour ? pickVertices(m.colour, from, 3) : null);
}
function pickVertices(col, from, s) { const o = new col.constructor(from.length * s); for (let k = 0; k < from.length; k++) for (let c = 0; c < s; c++) o[k * s + c] = col[from[k] * s + c]; return o; }

/* ---------- filling a flat outline ---------- */

const area2 = (xy, ring) => { let s = 0; for (let k = 0; k < ring.length; k++) { const a = ring[k], b = ring[(k + 1) % ring.length]; s += xy[2 * a] * xy[2 * b + 1] - xy[2 * b] * xy[2 * a + 1]; } return s; };
const side = (xy, a, b, c) => (xy[2 * b] - xy[2 * a]) * (xy[2 * c + 1] - xy[2 * a + 1]) - (xy[2 * b + 1] - xy[2 * a + 1]) * (xy[2 * c] - xy[2 * a]);
function crosses(xy, a, b, c, d) {                                   // do a-b and c-d cut each other (not just touch at an end)?
  if (a === c || a === d || b === c || b === d) return false;
  const s1 = side(xy, a, b, c), s2 = side(xy, a, b, d), s3 = side(xy, c, d, a), s4 = side(xy, c, d, b);
  return ((s1 > 0 && s2 < 0) || (s1 < 0 && s2 > 0)) && ((s3 > 0 && s4 < 0) || (s3 < 0 && s4 > 0));
}
/**
 * A flat outline as triangles (ears cut off one by one). xy: 2 numbers a point; rings: lists of point numbers, the
 * first the outline, the others holes in it (no ring repeats its first point). -> point numbers, 3 a triangle,
 * anticlockwise in xy. Outlines that cross themselves give what can be cut; nothing fails.
 */
export function fill(xy, rings) {
  let ring = rings[0].slice();
  if (ring.length < 3) return [];
  if (area2(xy, ring) < 0) ring.reverse();
  const holes = rings.slice(1).filter((h) => h.length >= 3).map((h) => (area2(xy, h) > 0 ? h.slice().reverse() : h.slice()));
  const right = (h) => h.reduce((m, v) => (xy[2 * v] > xy[2 * m] ? v : m), h[0]);
  holes.sort((p, q) => xy[2 * right(q)] - xy[2 * right(p)]);
  for (const h of holes) {                                            // a hole is cut open: a bridge from its rightmost point to the outline, there and back
    const m = right(h), all = [ring, ...holes.filter((o) => o !== h)];
    let best = -1, bd = Infinity;
    for (let k = 0; k < ring.length; k++) {
      const v = ring[k], d = Math.hypot(xy[2 * v] - xy[2 * m], xy[2 * v + 1] - xy[2 * m + 1]);
      if (d >= bd) continue;
      let free = true;
      for (const r of [...all, h]) { for (let q = 0; q < r.length && free; q++) if (bars(xy, m, v, r[q], r[(q + 1) % r.length])) free = false; if (!free) break; }
      if (free) { best = k; bd = d; }
    }
    if (best < 0) continue;
    const at = h.indexOf(m), turn = h.slice(at).concat(h.slice(0, at));
    ring = ring.slice(0, best + 1).concat(turn, [m], ring.slice(best));
  }
  const out = [];
  ears(xy, ring, out);
  return out;
}
/** Ears cut off a ring (anticlockwise, may touch itself where a hole was cut open) into `out`. When no clean ear is left
    the ring is cut in two along a free diagonal; when there is none either (it crosses itself), what bulges is cut. */
function ears(xy, ring0, out) {
  const ring = ring0.slice();
  let k = 0, idle = 0, loose = false;
  while (ring.length > 3) {
    const n = ring.length;
    k %= n;
    const a = ring[(k + n - 1) % n], b = ring[k], c = ring[(k + 1) % n], s = side(xy, a, b, c);
    let ear = s > 0;
    if (ear && !loose) for (let q = 0; q < n && ear; q++) {
      const p = ring[q];
      if (p === a || p === b || p === c || same(xy, p, a) || same(xy, p, b) || same(xy, p, c)) continue;
      if (side(xy, a, b, p) >= 0 && side(xy, b, c, p) >= 0 && side(xy, c, a, p) >= 0) ear = false;
    }
    if (ear || s === 0 || (loose && s > 0)) { if (s > 0) out.push(a, b, c); ring.splice(k, 1); idle = 0; k = (k + n - 2) % (n - 1); continue; }      // a point on a straight stretch, or the tip of a spike, just goes
    k++; idle++;
    if (idle <= n) continue;
    if (loose) return;
    const cut = n <= 400 ? diagonal(xy, ring) : null;
    if (cut) { const [i, j] = cut; ears(xy, ring.slice(i, j + 1), out); ears(xy, ring.slice(j).concat(ring.slice(0, i + 1)), out); return; }
    loose = true; idle = 0;
  }
  if (ring.length === 3 && side(xy, ring[0], ring[1], ring[2]) > 0) out.push(ring[0], ring[1], ring[2]);
}
/** Two places of a ring a straight cut can join: inside the ring at both ends, crossing no side and passing through no corner. */
function diagonal(xy, ring) {
  const n = ring.length;
  const within = (i, p) => { const a = ring[(i + n - 1) % n], b = ring[i], c = ring[(i + 1) % n]; return side(xy, a, b, c) > 0 ? side(xy, a, b, p) > 0 && side(xy, b, c, p) > 0 : side(xy, a, b, p) > 0 || side(xy, b, c, p) > 0; };
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue;
    const p = ring[i], q = ring[j];
    if (p === q || same(xy, p, q) || !within(i, q) || !within(j, p)) continue;
    let free = true;
    for (let e = 0; e < n && free; e++) {
      const u = ring[e], v = ring[(e + 1) % n];
      if (bars(xy, p, q, u, v)) free = false;
    }
    if (free) return [i, j];
  }
  return null;
}
/** Is the side u-v in the way of a cut p-q: crossing it, or its corner u lying on it? */
const bars = (xy, p, q, u, v) => crosses(xy, p, q, u, v) || (u !== p && u !== q && !same(xy, u, p) && !same(xy, u, q) && side(xy, p, q, u) === 0 && (xy[2 * u] - xy[2 * p]) * (xy[2 * u] - xy[2 * q]) + (xy[2 * u + 1] - xy[2 * p + 1]) * (xy[2 * u + 1] - xy[2 * q + 1]) < 0);
const same = (xy, a, b) => xy[2 * a] === xy[2 * b] && xy[2 * a + 1] === xy[2 * b + 1];
