/* motus · Nodes: Grasshopper's Surface tab, as meshes. Ports from Grasshopper (ports.js); checked against Grasshopper's
   own answers by what can be measured of a shape: its area, the volume it closes, its bounds (tests/graph/wave2.test.mjs).
   Surfaces and breps are meshes here (core/mesh.js): there is no NURBS surface kernel. What follows from that:
   - a flat or folded shape from polylines (Extrude, Boundary Surfaces, Loft through two, a box) is exact;
   - a round one (Pipe, Sphere, Cylinder, Cone) is a polygon of SIDES sides: within 2 % of Grasshopper's area;
   - a twisted four-sided piece (Ruled Surface, Loft, 4Point between lines that are not in one plane) is cut 8 by 8;
   - Loft goes straight from curve to curve (Grasshopper's default bends through three or more).
   A curve keeps its data in what is made from it: every vertex has the colour of the path point it came from.
   A box is a plane and its x, y and z from-to (15 numbers). */
import { gh } from "./kit.js";
import { Paths } from "../core/paths.js";
import * as MS from "../core/mesh.js";
import { add, sub, mul, dot, cross, len, unit, O, X, Y, Z, plane } from "./vector.js";
import { poly } from "./curve.js";
import { patch, sphere, boxPoint, need } from "./mesh.js";
import { tube, pathColours } from "./shape.js";

const E = "each", MESH = { type: "mesh" }, ANYTHING = { type: "data" }, SIDES = 24;      // a surface input takes a mesh or a closed flat curve
const curve = (c) => { if (!(c instanceof Paths) || c.points < 2) throw new Error("A curve of two points or more is needed"); return c; };
const isClosed = (c) => { const n = c.points, P = c.P; return n > 3 && Math.hypot(P[0] - P[3 * n - 3], P[1] - P[3 * n - 2], P[2] - P[3 * n - 1]) < 1e-9; };
const pt = (c, i) => [c.P[3 * i], c.P[3 * i + 1], c.P[3 * i + 2]];
/** rows[i][j]: a grid of points as a mesh; cols: a colour for every row (r g b each), or null. */
function grid(rows, cols = null) {
  const nu = rows.length, nv = rows[0].length, P = new Float32Array(3 * nu * nv), C = cols ? new Uint8Array(3 * nu * nv) : null, { tri, quad } = MS.gridFaces(nu, nv);
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const k = 3 * (i * nv + j); P[k] = rows[i][j][0]; P[k + 1] = rows[i][j][1]; P[k + 2] = rows[i][j][2]; if (C) { C[k] = cols[3 * i]; C[k + 1] = cols[3 * i + 1]; C[k + 2] = cols[3 * i + 2]; } }
  return MS.mesh(P, tri, C, quad);
}

/* ---------- a flat outline as a surface ---------- */
/** The plane a closed polyline lies in: { o, x, y, z, flat }, its z the way the outline turns (right hand). */
function planeOf(c) {
  const n = c.points - 1, o = [0, 0, 0], z = [0, 0, 0];
  for (let i = 0; i < n; i++) { const p = pt(c, i), q = pt(c, i + 1); o[0] += p[0] / n; o[1] += p[1] / n; o[2] += p[2] / n; z[0] += (p[1] - q[1]) * (p[2] + q[2]); z[1] += (p[2] - q[2]) * (p[0] + q[0]); z[2] += (p[0] - q[0]) * (p[1] + q[1]); }
  const l = len(z);
  if (!(l > 0)) return null;
  const zu = mul(z, 1 / l);
  let x = null, size = 0, off = 0;
  for (let i = 0; i < n; i++) { const d = sub(pt(c, i), o); size = Math.max(size, len(d)); off = Math.max(off, Math.abs(dot(d, zu))); if (!x && len(sub(pt(c, i + 1), pt(c, i))) > 1e-12) x = unit(sub(pt(c, i + 1), pt(c, i))); }
  x = unit(sub(x, mul(zu, dot(x, zu))));
  return { o, x, y: cross(zu, x), z: zu, flat: off <= 1e-6 * Math.max(1, size), area: l / 2 };
}
/** Closed flat polylines as surfaces: one a region; an outline inside another is a hole in it. Curves that are open or not flat are left out (-> { meshes, left }). */
export function regions(curves) {
  const loops = [], left = [];
  for (const c of curves) {
    if (!(c instanceof Paths) || !isClosed(c)) { left.push(c); continue; }
    const pl = planeOf(c);
    if (!pl || !pl.flat) { left.push(c); continue; }
    loops.push({ c, pl, n: c.points - 1, parent: -1, depth: 0 });
  }
  const uv = (pl, p) => { const d = sub(p, pl.o); return [dot(d, pl.x), dot(d, pl.y)]; };
  const inside = (L, p) => {                                            // is p (in L's plane) inside L's outline?
    const [u, v] = uv(L.pl, p);
    let in_ = false;
    for (let i = 0; i < L.n; i++) { const [au, av] = uv(L.pl, pt(L.c, i)), [bu, bv] = uv(L.pl, pt(L.c, i + 1)); if ((av > v) !== (bv > v) && u < au + (bu - au) * (v - av) / (bv - av)) in_ = !in_; }
    return in_;
  };
  loops.forEach((A, i) => loops.forEach((B, j) => {                       // the smallest outline around it is its parent
    if (i === j || B.pl.area <= A.pl.area || Math.abs(dot(sub(A.pl.o, B.pl.o), B.pl.z)) > 1e-6 || Math.abs(dot(A.pl.z, B.pl.z)) < 1 - 1e-9) return;
    if (inside(B, pt(A.c, 0)) && (A.parent < 0 || B.pl.area < loops[A.parent].pl.area)) A.parent = j;
  }));
  for (const L of loops) { let d = 0; for (let p = L.parent; p >= 0; p = loops[p].parent) d++; L.depth = d; }
  const meshes = [];
  loops.forEach((L, i) => {
    if (L.depth % 2) return;
    const rings = [L, ...loops.filter((H) => H.parent === i)], xy = [], P = [], idx = [], cols = [];
    for (const R of rings) {
      const ring = [], col = pathColours(R.c);
      for (let k = 0; k < R.n; k++) { const p = pt(R.c, k), [u, v] = uv(L.pl, p); ring.push(xy.length / 2); xy.push(u, v); P.push(p[0], p[1], p[2]); if (col) cols.push(col[3 * k], col[3 * k + 1], col[3 * k + 2]); else cols.push(255, 255, 255); }
      idx.push(ring);
    }
    meshes.push(MS.mesh(Float32Array.from(P), Uint32Array.from(MS.fill(xy, idx)), rings.some((R) => pathColours(R.c)) ? Uint8Array.from(cols) : null));
  });
  return { meshes, left };
}
/** A surface input: a mesh, or (as Grasshopper turns a closed flat curve into a surface) the region of a closed flat curve. */
export function surface(g) {
  if (MS.isMesh(g)) return g;
  if (g instanceof Paths) { const r = regions([g]); if (r.meshes.length) return r.meshes[0]; }
  throw new Error("A surface is needed (a mesh, or a closed flat curve)");
}

/* ---------- Freeform ---------- */
gh("Surface/Freeform/Extrude", { form: E, run: ([b, d]) => {            // a curve: a wall of four-sided faces; a point: a line
  if (b instanceof Paths) { curve(b); const col = pathColours(b), n = b.points; return [grid(Array.from({ length: n }, (_, i) => [pt(b, i), add(pt(b, i), d)]), col)]; }
  if (b && b.length === 3) return [poly([Array.from(b), add(b, d)])];
  throw new Error("Extrude takes a curve or a point here (a surface would become a solid: not made yet)");
} });
gh("Surface/Freeform/Extrude Point", { form: E, out: { E: MESH }, run: ([b, p]) => {      // every segment and the point: a triangle
  curve(b);
  const n = b.points, P = new Float32Array(3 * n + 3), fs = [], col = pathColours(b), C = col ? new Uint8Array(3 * n + 3) : null;
  P.set(b.P); P.set(p, 3 * n);
  if (C) { C.set(col); C.set(col.subarray(0, 3), 3 * n); }
  for (let i = 0; i + 1 < n; i++) fs.push([i, i + 1, n]);
  return [MS.fromFaces(P, fs, C)];
} });
gh("Surface/Freeform/Extrude Along", { form: E, out: { E: MESH }, run: ([b, c]) => {      // the base carried along the rail (from where the rail starts)
  curve(b); curve(c);
  const o = pt(c, 0), moves = Array.from({ length: c.points }, (_, j) => sub(pt(c, j), o));
  return [grid(Array.from({ length: b.points }, (_, i) => moves.map((m) => add(pt(b, i), m))), pathColours(b))];
} });
gh("Surface/Freeform/Sum Surface", { form: E, out: { S: MESH }, run: ([a, b]) => {
  curve(a); curve(b);
  const o = pt(b, 0), moves = Array.from({ length: b.points }, (_, j) => sub(pt(b, j), o));
  return [grid(Array.from({ length: a.points }, (_, i) => moves.map((m) => add(pt(a, i), m))), pathColours(a))];
} });
/** A polyline's point at share u (0-1) of its parameter (its segments count alike, as in Grasshopper). */
function atShare(c, u) { const n = c.points - 1, t = u * n, i = Math.min(Math.max(Math.floor(t + 1e-12), 0), n - 1), f = t - i, a = pt(c, i), b = pt(c, i + 1); return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]; }
const sharesOf = (...cs) => [...new Set(cs.flatMap((c) => Array.from({ length: c.points }, (_, i) => Math.round(i / (c.points - 1) * 1e9) / 1e9)))].sort((x, y) => x - y);
/** The colour of a curve at shares of its parameter (from the nearer point), or null. */
function coloursAt(c, us) { const col = pathColours(c); if (!col) return null; const o = new Uint8Array(3 * us.length); us.forEach((u, k) => { const j = Math.round(u * (c.points - 1)); o[3 * k] = col[3 * j]; o[3 * k + 1] = col[3 * j + 1]; o[3 * k + 2] = col[3 * j + 2]; }); return o; }
/** Straight lines from row a to row b (as many points each). Where a four-sided piece between them is twisted it is a curved
    piece in Grasshopper (straight both ways): the strip is then cut 8 by 8, which brings its area within 1 %. */
function strip(a, b, cols = null) {
  let twisted = false;
  for (let i = 0; i + 1 < a.length && !twisted; i++) {
    const n = cross(sub(a[i + 1], a[i]), sub(b[i], a[i])), l = len(n), d = sub(b[i + 1], a[i]);
    if (l > 0 && Math.abs(dot(n, d)) / l > 1e-7 * Math.max(1, len(d))) twisted = true;
  }
  const k = twisted ? 8 : 1, mix = (p, q, f) => [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, p[2] + (q[2] - p[2]) * f], rows = [], C = [];
  for (let i = 0; i < a.length; i++) for (let s = 0; s < (i + 1 < a.length ? k : 1); s++) {
    const f = s / k, p = s ? mix(a[i], a[i + 1], f) : a[i], q = s ? mix(b[i], b[i + 1], f) : b[i];
    rows.push(Array.from({ length: k + 1 }, (_, j) => mix(p, q, j / k)));
    if (cols) { const j = f < 0.5 ? i : i + 1; C.push(cols[3 * j], cols[3 * j + 1], cols[3 * j + 2]); }
  }
  return grid(rows, cols ? C : null);
}
/** Between two polylines: the corners of both, each at its share of the other. */
function ruled(a, b) { const us = sharesOf(a, b); return strip(us.map((u) => atShare(a, u)), us.map((u) => atShare(b, u)), coloursAt(a, us)); }
gh("Surface/Freeform/Ruled Surface", { form: E, out: { S: MESH }, run: ([a, b]) => [ruled(curve(a), curve(b))] });
gh("Surface/Freeform/Loft", { form: E, out: { L: MESH }, in: { O: { optional: true } }, run: ([cs]) => {      // straight from each curve to the next; the options are not read
  const all = Array.from(cs).map(curve);
  if (all.length < 2) throw new Error("Loft needs two curves or more");
  const parts = all.slice(1).map((c, i) => ruled(all[i], c));
  return [parts.length === 1 ? parts[0] : MS.welded(MS.merge(parts))];
} });
gh("Surface/Freeform/4Point Surface", { form: E, out: { S: MESH }, run: ([a, b, c, d]) => {
  if (d === undefined) return [MS.fromFaces([...a, ...b, ...c], [[0, 1, 2]])];
  return [strip([Array.from(a), Array.from(b)], [Array.from(d), Array.from(c)])];
} });
gh("Surface/Freeform/Pipe", { form: E, out: { P: MESH }, run: ([c, r, caps]) => {      // SIDES sides, mitred at the corners as Grasshopper's; caps: 0 none, 1 flat, 2 round
  curve(c);
  if (!(r > 0)) throw new Error("The radius must be more than nothing");
  return [[tube(c.P, 0, c.points, new Float64Array(c.points).fill(r), SIDES, caps, pathColours(c))]];
} });
gh("Surface/Freeform/Boundary Surfaces", { form: E, out: { S: MESH }, run: ([cs], node) => {
  const r = regions(Array.from(cs));
  if (!r.meshes.length) throw new Error("Planar surface routine returned no results");
  if (r.left.length && node && node.status !== "error") { node.status = "warning"; node.message = r.left.length + " of the curves are open or not flat: left out"; }
  return [r.meshes];
} });

/* ---------- Util ---------- */
gh("Surface/Util/Offset Surface", { form: E, out: { S: MESH }, in: { S: ANYTHING }, run: ([s, d]) => {      // every vertex along its normal (the vertices at one place together)
  const m = surface(s), { id, count } = MS.places(m), FN = MS.faceNormals(m).N, N = new Float64Array(3 * count), P = new Float32Array(m.P.length);
  MS.faces(m).forEach((f, i) => { for (const v of f) { N[3 * id[v]] += FN[3 * i]; N[3 * id[v] + 1] += FN[3 * i + 1]; N[3 * id[v] + 2] += FN[3 * i + 2]; } });
  for (let j = 0; j < id.length; j++) { const k = 3 * id[j], l = Math.hypot(N[k], N[k + 1], N[k + 2]) || 1; for (let c = 0; c < 3; c++) P[3 * j + c] = m.P[3 * j + c] + N[k + c] / l * d; }
  return [MS.moved(m, P)];
} });
gh("Surface/Util/Flip", { form: E, out: { S: MESH }, in: { S: ANYTHING, G: ANYTHING }, run: ([s, g]) => {      // with a guide: only when it looks the other way
  const m = surface(s);
  if (g === undefined) return [MS.flipped(m), 1];
  const mean = (x) => { const N = MS.triNormals(x), o = [0, 0, 0]; for (let k = 0; k < N.length; k += 3) { o[0] += N[k]; o[1] += N[k + 1]; o[2] += N[k + 2]; } return o; };
  const turn = dot(mean(m), mean(surface(g))) < 0;
  return [turn ? MS.flipped(m) : m, turn ? 1 : 0];
} });

/* ---------- Primitive ---------- */
gh("Surface/Primitive/Plane Surface", { form: E, out: { P: MESH }, run: ([p, x, y]) => {
  const o = add(add(O(p), mul(X(p), x[0])), mul(Y(p), y[0]));
  return [patch(o, mul(X(p), x[1] - x[0]), mul(Y(p), y[1] - y[0]), 1, 1)];
} });
gh("Surface/Primitive/Sphere", { form: E, out: { S: MESH }, run: ([p, r]) => [sphere(p, r, SIDES, 2 * SIDES)] });
/** Rings of 2 * SIDES points about the z of a plane: [radius, height] each -> a surface of revolution. */
function turned(p, rings) {
  const n = 2 * SIDES, o = O(p), x = X(p), y = Y(p), z = Z(p);
  return grid(Array.from({ length: n + 1 }, (_, j) => { const a = 2 * Math.PI * (j % n) / n, c = Math.cos(a), s = Math.sin(a); return rings.map(([r, h]) => add(add(add(o, mul(x, r * c)), mul(y, r * s)), mul(z, h))); }));
}
gh("Surface/Primitive/Cylinder", { form: E, out: { C: MESH }, run: ([p, r, l]) => [MS.welded(turned(p, [[r, 0], [r, l]]))] });      // the wall only, as Grasshopper's
gh("Surface/Primitive/Cone", { form: E, out: { C: MESH }, run: ([p, r, l]) => [MS.welded(turned(p, [[r, 0], [0, l]])), add(O(p), mul(Z(p), l))] });

/* ---------- boxes ---------- */
const box = (p, x, y, z) => [...Array.from(p).slice(0, 9), Math.min(x[0], x[1]), Math.max(x[0], x[1]), Math.min(y[0], y[1]), Math.max(y[0], y[1]), Math.min(z[0], z[1]), Math.max(z[0], z[1])];
const BOX = { type: "box" };
gh("Surface/Primitive/Center Box", { form: E, out: { B: BOX }, run: ([p, x, y, z]) => [box(p, [-x, x], [-y, y], [-z, z])] });
gh("Surface/Primitive/Domain Box", { form: E, out: { B: BOX }, run: ([p, x, y, z]) => [box(p, x, y, z)] });
gh("Surface/Primitive/Box 2Pt", { form: E, out: { B: BOX }, run: ([a, b, p]) => { const u = (q) => { const d = sub(q, O(p)); return [dot(d, X(p)), dot(d, Y(p)), dot(d, Z(p))]; }, s = u(a), t = u(b); return [box(p, [s[0], t[0]], [s[1], t[1]], [s[2], t[2]])]; } });
gh("Surface/Primitive/Box Rectangle", { form: E, out: { B: BOX }, run: ([r, h]) => {      // the plane in the middle of the rectangle, as Grasshopper reads a rectangle from a curve
  if (!(r instanceof Paths) || r.points < 4) throw new Error("A rectangle is needed");
  const a = pt(r, 0), u = sub(pt(r, 1), a), v = sub(pt(r, 3), a), w = len(u), d = len(v), o = add(a, mul(add(u, v), 0.5));
  return [box(plane(o, unit(u), unit(v)), [-w / 2, w / 2], [-d / 2, d / 2], h)];
} });
gh("Surface/Analysis/Box Corners", { form: E, run: ([b]) => [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]].map(([i, j, k]) => boxPoint(b, i, j, k)) });
gh("Surface/Analysis/Box Properties", { form: E, run: ([b]) => {
  const x = b[10] - b[9], y = b[12] - b[11], z = b[14] - b[13];
  return [boxPoint(b, 0.5, 0.5, 0.5), sub(boxPoint(b, 1, 1, 1), boxPoint(b, 0, 0, 0)), 2 * (Math.abs(x * y) + Math.abs(y * z) + Math.abs(x * z)), Math.abs(x * y * z), (x === 0) + (y === 0) + (z === 0)];
} });
gh("Surface/Analysis/Deconstruct Box", { form: E, run: ([b]) => [Array.from(b).slice(0, 9), [b[9], b[10]], [b[11], b[12]], [b[13], b[14]]] });
gh("Surface/Analysis/Evaluate Box", { form: E, run: ([b, u, v, w]) => { const p = boxPoint(b, u, v, w); return [plane(p, X(b), Y(b)), p, u >= 0 && u <= 1 && v >= 0 && v <= 1 && w >= 0 && w <= 1 ? 1 : 0]; } });

/* ---------- Analysis ---------- */
gh("Surface/Analysis/Area", { form: E, run: ([g]) => {                  // a mesh; or the flat region a closed curve bounds
  if (MS.isMesh(g)) { const a = MS.area(g); return [a.area, a.centre]; }
  if (g instanceof Paths) {
    if (!isClosed(g)) throw new Error("Curve must be closed for Area calculation");
    const a = MS.area(surface(g));
    return [a.area, a.centre];
  }
  throw new Error("Area takes a mesh or a closed flat curve here");
} });
gh("Surface/Analysis/Volume", { form: E, run: ([g]) => {
  need(g);
  if (!MS.closed(g)) throw new Error("Volume cannot be reliably computed for open meshes.");
  const v = MS.volume(g);
  return [Math.abs(v.volume), v.centre];
} });

/* ---------- the tail of wave 2 ---------- */
/* Bounding Box: a box around every thing of the list, in the plane (Grasshopper with its Union off). The second output is
   Grasshopper's as it comes: the same sizes on the world's plane. */
gh("Surface/Primitive/Bounding Box", { form: E, in: { C: ANYTHING }, out: { B: BOX }, run: ([things, p]) => {
  const o = O(p), x = X(p), y = Y(p), z = Z(p), inPlane = [], world = [];
  for (const g of Array.from(things)) {
    const P = g instanceof Paths ? g.P : MS.isMesh(g) ? g.P : g && g.length === 3 ? g : null;
    if (!P || !P.length) throw new Error("Bounding Box takes curves, meshes and points here");
    const d = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
    for (let j = 0; j < P.length; j += 3) {
      const a = P[j] - o[0], b = P[j + 1] - o[1], c = P[j + 2] - o[2], u = [a * x[0] + b * x[1] + c * x[2], a * y[0] + b * y[1] + c * y[2], a * z[0] + b * z[1] + c * z[2]];
      for (let k = 0; k < 3; k++) { if (u[k] < d[2 * k]) d[2 * k] = u[k]; if (u[k] > d[2 * k + 1]) d[2 * k + 1] = u[k]; }
    }
    inPlane.push([...Array.from(p).slice(0, 9), ...d]); world.push([0, 0, 0, 1, 0, 0, 0, 1, 0, ...d]);
  }
  return [inPlane, world];
} });
/* Sweep1: a section carried along a rail of straight pieces, cut at every corner of the rail by the plane that halves the
   corner (a mitre). The section is carried as it is: on a rail that lies in one plane this is Grasshopper's sweep; on a rail
   that leaves its plane Grasshopper also turns the section, which is not done here. Open rails; the mitre option is not read. */
gh("Surface/Freeform/Sweep1", { form: E, out: { S: MESH }, run: ([rail, sections]) => {
  curve(rail);
  const n = rail.points, dirs = [];
  for (let i = 0; i + 1 < n; i++) { const d = sub(pt(rail, i + 1), pt(rail, i)); if (!(len(d) > 0)) throw new Error("The rail has two points at one place"); dirs.push(unit(d)); }
  return [Array.from(sections).map((s) => {
    curve(s);
    let row = Array.from({ length: s.points }, (_, k) => pt(s, k));
    const rows = [row];
    for (let i = 1; i < n; i++) {                                       // every point goes straight on along the piece, to the plane at its end
      const d = dirs[i - 1], v = pt(rail, i), nrm = i + 1 < n ? add(d, dirs[i]) : d, dn = dot(nrm, d);
      if (Math.abs(dn) < 1e-9) throw new Error("The rail turns straight back on itself");
      row = row.map((q) => add(q, mul(d, dot(nrm, sub(v, q)) / dn)));
      rows.push(row);
    }
    return grid(rows, pathColours(rail));
  })];
} });
