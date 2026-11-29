/* motus · Nodes: surface morphs: Surface Morph, Map to Surface, Surface Box, Blend Box, Sporph, Splop, MorphToMesh, Mirror Surface.
   A surface is a mesh with a U/V grid (surface2.js), its domain 0 to 1 both ways; a flat mesh or a closed flat curve is
   the rectangle around it in its plane, as surface2.js reads it. A morph moves the points of what it is given: a point,
   a curve's points (a polyline stays one), a mesh's vertices. Checked against Grasshopper's own answers
   (tests/graph/q1.test.mjs on tests/gh_parity/fixtures/q1). What Rhino 8 answered:
   - Surface Morph: the reference box's x, y and z as shares of the U, V and W domains: the surface's point at u, v and
     w along its normal there. Outside the box (or the surface) the surface goes on as its last span's polynomial.
   - Surface Box: the twisted box of the surface's points at the domain's corners and those points H along the normal;
     Blend Box: its bottom on the first surface's domain corners, its top on the second's. Box Morph fills it trilinearly.
   - Sporph: a point's u, v and height on the base surface (its nearest point) put at the same u, v and height on the
     target; past their edges both surfaces run on straight (the edge point and its tangents). The orienting uv points
     change nothing on open surfaces. Map to Surface does the same to a curve's points, but its nearest point stays on the
     source and the height is the distance to it (less where the point is below).
   - Splop: the plane's x and y (turned by the angle) laid on the surface's tangent plane at uv (x along U, y square to it),
     as a step in u and v at that point's own rates; the plane's z along the normal there.
   - Mirror Surface: a point is mirrored in its nearest point of the surface; with Frame on, in the tangent plane there
     (the same inside the surface, different past its edges).
   - Rigid (Sporph, Splop): see rigid() below. MorphToMesh: see below. */
import { gh } from "./kit.js";
import { PORTS } from "./ports.js";
import { Paths } from "../core/paths.js";
import * as MS from "../core/mesh.js";
import { add, sub, mul, dot, cross, len, unit, O, X, Y, plane } from "./vector.js";
import { derivsAt, bsplineSurface } from "./surface2.js";
import { regions } from "./surface.js";
import { poly } from "./curve.js";
import { turnOf } from "./mesh2.js";

/* Grasshopper's ports of the nodes ports.js does not have (its "later" ones), read from Rhino 8 (fixtures/q1: defaults). */
const LATER = {"Transform/Morph/Surface Morph":{"guid":"5889b68f-fd88-4032-860f-869fb69654dd","nick":"SrfMorph","kind":"component","wave":"q1","desc":"Morph geometry into surface UVW coordinates","in":[["G","Geometry","geometry","item",0],["R","Reference","box","item",0],["S","Surface","surface","item",0],["U","U Domain","domain","item",0],["V","V Domain","domain","item",0],["W","W Domain","domain","item",0]],"out":[["G","Geometry","geometry","item"]]},
"Transform/Morph/Surface Box":{"guid":"4f65c681-9331-4818-9d54-6290cae686c3","nick":"SBox","kind":"component","wave":"q1","desc":"Create a twisted box on a surface patch.","in":[["S","Surface","surface","item",0],["D","Domain","domain2","item",0],["H","Height","number","item",0,1.0]],"out":[["B","Twisted Box","twistedbox","item"]]},
"Transform/Morph/Blend Box":{"guid":"6283fb37-e273-4eb2-8d2a-e347881e3928","nick":"BlendBox","kind":"component","wave":"q1","desc":"Create a twisted box between two surfaces.","in":[["Sa","Surface A","surface","item",0],["Da","Domain A","domain2","item",0],["Sb","Surface B","surface","item",0],["Db","Domain B","domain2","item",0]],"out":[["B","Twisted Box","twistedbox","item"]]},
"Transform/Morph/Sporph":{"guid":"9cacad37-b09f-4b54-b2b1-1ccdc2e3ffea","nick":"Sporph","kind":"component","wave":"q1","desc":"Deforms an object from a source surface to a target surface","in":[["G","Geometry","geometry","item",0],["S0","Base","surface","item",0],["P0","Base UV","point","item",1],["S1","Target","surface","item",0],["P1","Target UV","point","item",1],["R","Rigid","boolean","item",0,false]],"out":[["G","Geometry","geometry","item"]]},
"Transform/Morph/Splop":{"guid":"ff4e6ccd-47ba-4c8c-8287-2a1f2cb1fa5e","nick":"Splop","kind":"component","wave":"q1","desc":"Wraps geometry onto a surface.","in":[["G","Geometry","geometry","item",0],["P","Plane","plane","item",0,[0.0,0.0,0.0,1.0,0.0,0.0,0.0,1.0,0.0]],["S","Surface","surface","item",0],["uv","Parameter","point","item",0],["A","Angle","number","item",0,0.0],["R","Rigid","boolean","item",0,false]],"out":[["G","Geometry","geometry","item"]]},
"Transform/Morph/MorphToMesh":{"guid":"ed96da17-b5ec-43c5-8141-6772b26857d7","nick":"M2M","kind":"component","wave":"q1","desc":"Morph geometry from reference polygons to offset cells of a tri,quad or ngon mesh","in":[["G","Geometry","","list",1],["M","Mesh","mesh","item",1],["O","Offsets","number","list",0,{"list":[1.0]}]],"out":[["G","Geometry","geometry","item"],["Ref","Reference Polygons","curve","list"]]},
"Transform/Morph/Mirror Surface":{"guid":"6ce1aa3c-626b-4db7-8b5b-bf74c78f8c5e","nick":"Mirror","kind":"component","wave":"q1","desc":"Mirror geometry in a freeform surface.","in":[["G","Geometry","geometry","item",0],["S","Surface","surface","item",0],["F","Frame","boolean","item",0,true]],"out":[["G","Geometry","geometry","item"]]}};
for (const k in LATER) if (!PORTS[k]) PORTS[k] = LATER[k];

const E = "each", ANY = { type: undefined }, SRF = { type: "data" };
const isPt = (g) => g && !(g instanceof Paths) && !MS.isMesh(g) && g.length === 3;

/* ---------- a surface ---------- */
const flats = new WeakMap();
/** A surface input as a mesh with a U/V grid: a surface, or a flat mesh or closed flat curve as the rectangle around it in its plane. */
function srf(g) {
  if (MS.isMesh(g) && g.grid) return g;
  if (g && typeof g === "object" && flats.has(g)) return flats.get(g);
  let m = g;
  if (g instanceof Paths) { const r = regions([g]); if (r.meshes.length) m = r.meshes[0]; }
  if (!MS.isMesh(m)) throw new Error("A surface is needed (a mesh, or a closed flat curve)");
  if (m.grid) return m;
  const pl = flatPlane(m);
  if (!pl) throw new Error("This mesh has no U and V (a surface made by a Surface node has them)");
  const o = O(pl), x = X(pl), y = Y(pl), r = [Infinity, -Infinity, Infinity, -Infinity];
  for (let j = 0; j < m.P.length; j += 3) { const d = [m.P[j] - o[0], m.P[j + 1] - o[1], m.P[j + 2] - o[2]], a = dot(d, x), b = dot(d, y); r[0] = Math.min(r[0], a); r[1] = Math.max(r[1], a); r[2] = Math.min(r[2], b); r[3] = Math.max(r[3], b); }
  const pts = [];
  for (const a of [r[0], r[1]]) for (const b of [r[2], r[3]]) pts.push(add(add(o, mul(x, a)), mul(y, b)));
  const out = bsplineSurface(pts, 2, 1, 1);
  flats.set(g, out);
  return out;
}
/** The plane a mesh lies in (as surface2.js finds it), or null when it is not flat. */
function flatPlane(m) {
  if (!m.tri.length) return null;
  const N = MS.triNormals(m), n = [0, 0, 0], v = (i) => [m.P[3 * i], m.P[3 * i + 1], m.P[3 * i + 2]];
  for (let k = 0; k < N.length; k += 3) { n[0] += N[k]; n[1] += N[k + 1]; n[2] += N[k + 2]; }
  if (!(len(n) > 0)) return null;
  const z = unit(n), a = v(m.tri[0]);
  let size = 0;
  for (let j = 0; j < m.P.length / 3; j++) { const d = sub(v(j), a); size = Math.max(size, len(d)); if (Math.abs(dot(d, z)) > 1e-6 * Math.max(1, size)) return null; }
  const ax = Math.abs(z[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1], x = Math.abs(z[2]) > 0.9 ? [1, 0, 0] : unit(sub(ax, mul(z, dot(ax, z))));
  return plane(MS.area(m).centre || a, x, cross(z, x));
}
const at = (m, s, t) => derivsAt(m, s, t);                              // [P, Su, Sv, Suu, Suv, Svv]
const Z0 = [0, 0, 0], cl = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
/** As at, but past the edges the surface runs on straight: its edge point and its tangents there (as Rhino's Sporph). */
function atRun(m, s, t) {
  const a = cl(s), b = cl(t);
  if (a === s && b === t) return at(m, s, t);
  const d = at(m, a, b);
  return [add(add(d[0], mul(d[1], s - a)), mul(d[2], t - b)), d[1], d[2], a !== s ? Z0 : d[3], Z0, b !== t ? Z0 : d[5]];
}
const normal = (d) => unit(cross(d[1], d[2]));
const onSrf = (m, s, t, h, run = false) => { const d = run ? atRun(m, s, t) : at(m, s, t); return h ? add(d[0], mul(normal(d), h)) : d[0]; };
/** The nearest point of a surface to q: { s, t, p, n, h (q's height along the normal there) }. open: of the surface run
    on straight past its edges; else of the surface itself (on an edge, a step along the edge only). */
function nearest(m, q, open) {
  const { nu, nv, u, v } = m.grid;
  let best = Infinity, bi = 0, bj = 0;
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const k = 3 * (i * nv + j), d = (m.P[k] - q[0]) ** 2 + (m.P[k + 1] - q[1]) ** 2 + (m.P[k + 2] - q[2]) ** 2; if (d < best) { best = d; bi = i; bj = j; } }
  let s = u[bi], t = v[bj];
  for (let it = 0; it < 100; it++) {
    const [P, Su, Sv, Suu, Suv, Svv] = open ? atRun(m, s, t) : at(m, s, t), r = sub(P, q), f = dot(r, Su), g = dot(r, Sv);
    const a = dot(Su, Su) + dot(r, Suu), b = dot(Su, Sv) + dot(r, Suv), c = dot(Sv, Sv) + dot(r, Svv), det = a * c - b * b;
    const fs = !open && ((s <= 0 && f > 0) || (s >= 1 && f < 0)), ft = !open && ((t <= 0 && g > 0) || (t >= 1 && g < 0));   // held on an edge: the way out of the surface is closer
    if (fs && ft) break;
    let ds = 0, dt = 0;
    if (fs) dt = -g / (c > 0 ? c : dot(Sv, Sv) || 1);
    else if (ft) ds = -f / (a > 0 ? a : dot(Su, Su) || 1);
    else if (det > 1e-18 && a > 0) { ds = -(c * f - b * g) / det; dt = -(a * g - b * f) / det; }
    else { ds = -f / (dot(Su, Su) || 1); dt = -g / (dot(Sv, Sv) || 1); }
    const k = Math.min(1, 0.5 / Math.max(Math.abs(ds), Math.abs(dt), 1e-300));      // no step longer than half the surface
    const ns = open ? s + ds * k : cl(s + ds * k), nt = open ? t + dt * k : cl(t + dt * k);
    if (Math.abs(ns - s) < 1e-15 && Math.abs(nt - t) < 1e-15) break;
    s = ns; t = nt;
  }
  const d = open ? atRun(m, s, t) : at(m, s, t), n = normal(d);
  return { s, t, p: d[0], n, h: dot(sub(q, d[0]), n) };
}

/* ---------- morphs: a point function over all a geometry's points ---------- */
/** g with every point moved by f(p) -> p'. A polyline stays one. */
function morphed(g, f) {
  if (g === undefined || g === null) return null;
  const P = g instanceof Paths || MS.isMesh(g) ? g.P : isPt(g) ? g : null;
  if (!P) throw new Error("This geometry cannot be morphed");
  const o = new Float64Array(P.length);
  for (let k = 0; k < P.length; k += 3) { const q = f([P[k], P[k + 1], P[k + 2]]); o[k] = q[0]; o[k + 1] = q[1]; o[k + 2] = q[2]; }
  if (g instanceof Paths) return g.keep(Float32Array.from(o));
  if (MS.isMesh(g)) return MS.moved(g, Float32Array.from(o));
  return [o[0], o[1], o[2]];
}
const box3 = (P) => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let k = 0; k < P.length; k += 3) for (let c = 0; c < 3; c++) { b[c] = Math.min(b[c], P[k + c]); b[3 + c] = Math.max(b[3 + c], P[k + c]); } return b; };
/** Rigid: the geometry moved whole, its bounding box's centre where the morph puts it, turned as the morph turns the
    world plane there, the way openNURBS morphs a plane (as mesh2.js's Twist, Taper and Maelstrom): one step
    s = sqrt(max |centre| * sqrt(eps) + 2^-32) along x, y and z, each axis where its step lands, squared by turnOf. */
function rigid(g, f) {
  if (g === undefined || g === null) return null;
  const P = g instanceof Paths || MS.isMesh(g) ? g.P : isPt(g) ? g : null;
  if (!P) throw new Error("This geometry cannot be morphed");
  const b = box3(P), c = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], o = f(c), s = Math.sqrt(Math.max(...c.map(Math.abs)) * 1.4901161193847656e-8 + 2.3283064365386963e-10);
  const R = turnOf([0, 1, 2].map((k) => { const e = [0, 0, 0]; e[k] = s; return unit(sub(f(add(c, e)), o)); }));
  if (!(Math.abs(dot(R[0], cross(R[1], R[2]))) > 0.5)) throw new Error("The morph flattens the geometry here");
  return morphed(g, (p) => { const d = sub(p, c); return add(o, add(add(mul(R[0], d[0]), mul(R[1], d[1])), mul(R[2], d[2]))); });
}
const by = (g, f, r) => (r ? rigid(g, f) : morphed(g, f));

/* ---------- Surface Morph ---------- */
gh("Transform/Morph/Surface Morph", { form: E, out: { G: ANY }, in: { S: SRF }, run: ([g, R, s, U, V, W]) => {
  if (!R || R.length !== 15) throw new Error("A reference box is needed");
  if (!U || !V || !W) throw new Error("The U, V and W domains are needed");
  const m = srf(s), o = O(R), x = unit(X(R)), y = unit(Y(R)), z = unit(cross(x, y)), sx = R[10] - R[9], sy = R[12] - R[11], sz = R[14] - R[13];
  return [morphed(g, (p) => {
    const d = sub(p, o), a = (dot(d, x) - R[9]) / sx, b = (dot(d, y) - R[11]) / sy, c = (dot(d, z) - R[13]) / sz;
    return onSrf(m, U[0] + a * (U[1] - U[0]), V[0] + b * (V[1] - V[0]), W[0] + c * (W[1] - W[0]));
  })];
} });

/* ---------- twisted boxes (8 corners: the bottom u0v0 u1v0 u1v1 u0v1, then the top; Box Morph's order) ---------- */
const patch = (m, D, h) => [[D[0], D[2]], [D[1], D[2]], [D[1], D[3]], [D[0], D[3]]].map(([s, t]) => onSrf(m, s, t, h));
gh("Transform/Morph/Surface Box", { form: E, in: { S: SRF }, out: { B: ANY }, run: ([s, D, H]) => {
  if (!D) throw new Error("A surface domain is needed");
  const m = srf(s);
  return [Float64Array.from([...patch(m, D, 0), ...patch(m, D, H || 0)].flat())];
} });
gh("Transform/Morph/Blend Box", { form: E, in: { Sa: SRF, Sb: SRF }, out: { B: ANY }, run: ([a, Da, b, Db]) => {
  if (!Da || !Db) throw new Error("Both surface domains are needed");
  return [Float64Array.from([...patch(srf(a), Da, 0), ...patch(srf(b), Db, 0)].flat())];
} });

/* ---------- Sporph, Map to Surface ---------- */
/* Sporph: both surfaces run on straight past their edges. Map to Surface: the nearest point within the source, the
   point's distance from it (less where it is below), put along the target's normal. */
const sporph = (m0, m1) => (p) => { const q = nearest(m0, p, true); return onSrf(m1, q.s, q.t, q.h, true); };
gh("Transform/Morph/Sporph", { form: E, out: { G: ANY }, in: { S0: SRF, S1: SRF }, run: ([g, s0, , s1, , r]) => [by(g, sporph(srf(s0), srf(s1)), r)] });
gh("Transform/Morph/Map to Surface", { form: E, in: { S: SRF, T: SRF }, run: ([c, s, t]) => {
  if (!(c instanceof Paths)) throw new Error("A curve is needed");
  const m0 = srf(s), m1 = srf(t);
  return [morphed(c, (p) => { const q = nearest(m0, p, false), h = len(sub(p, q.p)); return onSrf(m1, q.s, q.t, q.h < 0 ? -h : h); })];
} });

/* ---------- Splop ---------- */
gh("Transform/Morph/Splop", { form: E, out: { G: ANY }, in: { S: SRF }, run: ([g, pl, s, uv, A, r]) => {
  if (!uv) throw new Error("A uv parameter is needed");
  const m = srf(s), d0 = at(m, uv[0], uv[1]), [, Su, Sv] = d0, n = normal(d0), xs = unit(Su), ys = cross(n, xs), ca = Math.cos(A || 0), sa = Math.sin(A || 0);
  const E_ = dot(Su, Su), F = dot(Su, Sv), G = dot(Sv, Sv), det = E_ * G - F * F, o = O(pl), px = X(pl), py = Y(pl), pz = cross(px, py);
  if (!(Math.abs(det) > 1e-18)) throw new Error("The surface has no tangent plane at uv");
  return [by(g, (p) => {
    const q = sub(p, o), x0 = dot(q, px), y0 = dot(q, py), x = x0 * ca - y0 * sa, y = x0 * sa + y0 * ca, w = add(mul(xs, x), mul(ys, y));
    const a = dot(w, Su), b = dot(w, Sv);                                // w = Su du + Sv dv, in the tangent plane
    return onSrf(m, uv[0] + (G * a - F * b) / det, uv[1] + (E_ * b - F * a) / det, dot(q, pz));
  }, r)];
} });

/* ---------- MorphToMesh ----------
   Its reference polygons: a regular 3- to 8-gon of radius 4 around x = 10 (n - 3), its first corner at -90 + 180 / n
   degrees. A geometry wholly inside the n-gon (in x and y) goes into every face of n sides (a triangle or a quad here: a
   mesh has no larger faces), in the order of the geometries and then the faces: its x and y as the polygon's mean value
   coordinates, put on the face's corners, its z times the corner's offset along the corner's normal (Rhino's vertex
   normal). Offsets: one a vertex, or else the first for every vertex. A point is not taken (as Grasshopper). */
const REF = [3, 4, 5, 6, 7, 8].map((n) => Array.from({ length: n }, (_, k) => { const a = -Math.PI / 2 + Math.PI / n + (2 * Math.PI * k) / n; return [10 * (n - 3) + 4 * Math.cos(a), 4 * Math.sin(a)]; }));
/** Mean value coordinates of p (x, y) in the polygon V (Floater; on a corner or an edge: between its ends). */
function mvc(V, x, y) {
  const n = V.length, sx = new Float64Array(n), sy = new Float64Array(n), r = new Float64Array(n), A = new Float64Array(n), D = new Float64Array(n), w = new Float64Array(n);
  for (let i = 0; i < n; i++) { sx[i] = V[i][0] - x; sy[i] = V[i][1] - y; r[i] = Math.hypot(sx[i], sy[i]); if (r[i] < 1e-12) { w[i] = 1; return w; } }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    A[i] = sx[i] * sy[j] - sy[i] * sx[j]; D[i] = sx[i] * sx[j] + sy[i] * sy[j];
    if (Math.abs(A[i]) < 1e-12 && D[i] < 0) { w[i] = r[j] / (r[i] + r[j]); w[j] = r[i] / (r[i] + r[j]); return w; }
  }
  let sum = 0;
  for (let i = 0; i < n; i++) { const h = (i + n - 1) % n, j = (i + 1) % n; w[i] = (r[h] - D[h] / r[i]) / A[h] + (r[j] - D[i] / r[i]) / A[i]; sum += w[i]; }
  for (let i = 0; i < n; i++) w[i] /= sum;
  return w;
}
function inPoly(V, x, y) {
  let inside = false;
  for (let i = 0, j = V.length - 1; i < V.length; j = i++) {
    const [xi, yi] = V[i], [xj, yj] = V[j];
    if (Math.abs((xj - xi) * (y - yi) - (yj - yi) * (x - xi)) < 1e-9 && (x - xi) * (x - xj) <= 1e-9 && (y - yi) * (y - yj) <= 1e-9) return true;   // on an edge
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
/* Its outputs are branched as Grasshopper's: the morphed ones a list a run ({0;0}), the polygons always under {0;0}. */
gh("Transform/Morph/MorphToMesh", { form: E, out: { G: { type: undefined, list: true }, Ref: { type: "curve", tree: true, last: true } }, run: ([gs, m, O], node) => {
  const ref = [REF.map((V) => poly([...V, V[0]].map(([x, y]) => [x, y, 0])))];
  if (!MS.isMesh(m) || !gs || !gs.length) return [[null], ref];             // nothing to morph: one empty item, as Grasshopper
  const fs = MS.faces(m), N = MS.vertexNormals(m), P = m.P, out = [];
  const each = O && O.length === P.length / 3, offAt = (v) => (each ? O[v] : O && O.length ? O[0] : 1);     // one offset a vertex, else the first for all
  for (const g of gs) {
    const Q = g instanceof Paths || MS.isMesh(g) ? g.P : null;
    if (!Q) { if (node && node.status !== "error") { node.status = "warning"; node.message = "Only curves and meshes are morphed (not points)"; } return [[null], ref]; }
    const k = REF.findIndex((V) => { for (let j = 0; j < Q.length; j += 3) if (!inPoly(V, Q[j], Q[j + 1])) return false; return true; });
    if (k < 0) continue;
    const V = REF[k], W = [];
    for (let j = 0; j < Q.length; j += 3) W.push(mvc(V, Q[j], Q[j + 1]));
    for (const f of fs) {
      if (f.length !== V.length) continue;
      const o = new Float32Array(Q.length);
      for (let j = 0, q = 0; j < Q.length; j += 3, q++) {
        const w = W[q], z = Q[j + 2];
        for (let c = 0; c < f.length; c++) {
          const v = f[c], a = w[c], s = z * offAt(v);
          o[j] += a * (P[3 * v] + s * N[3 * v]); o[j + 1] += a * (P[3 * v + 1] + s * N[3 * v + 1]); o[j + 2] += a * (P[3 * v + 2] + s * N[3 * v + 2]);
        }
      }
      out.push(g instanceof Paths ? g.keep(o) : MS.moved(g, o));
    }
  }
  return [out, ref];
} });

/* ---------- Mirror Surface ---------- */
gh("Transform/Morph/Mirror Surface", { form: E, out: { G: ANY }, in: { S: SRF }, run: ([g, s, frame]) => {
  const m = srf(s);
  return [morphed(g, (p) => { const q = nearest(m, p, false); return frame ? sub(p, mul(q.n, 2 * dot(sub(p, q.p), q.n))) : sub(mul(q.p, 2), p); })];
} });
