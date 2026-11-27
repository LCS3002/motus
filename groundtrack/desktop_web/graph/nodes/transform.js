/* motus · Nodes: Grasshopper's Transform tab (Move is among the first nodes, proof.js). Ports from Grasshopper
   (ports.js); every node is checked against Grasshopper's own answers (tests/graph/nodes.test.mjs).
   Geometry here is a curve (a path: its data stays with it) or a point. A transform is 16 numbers, row by row. */
import { gh } from "./kit.js";
import { Paths } from "../core/paths.js";
import { transformed } from "../core/mesh.js";
import { add, sub, mul, dot, cross, len, unit, O, X, Y, Z, perp } from "./vector.js";

const E = "each";
export const I4 = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export function times(a, b) { const o = new Array(16).fill(0); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) for (let k = 0; k < 4; k++) o[4 * r + c] += a[4 * r + k] * b[4 * k + c]; return o; }
export const shift = (v) => [1, 0, 0, v[0], 0, 1, 0, v[1], 0, 0, 1, v[2], 0, 0, 0, 1];
/** A 3 by 3 (rows) about a fixed point c. */
const about = (m, c) => times(times(shift(c), [m[0], m[1], m[2], 0, m[3], m[4], m[5], 0, m[6], m[7], m[8], 0, 0, 0, 0, 1]), shift(mul(c, -1)));
/** The frame of a plane as a matrix (plane numbers to world) and its opposite. */
const frame = (p) => { const x = X(p), y = Y(p), z = Z(p), o = O(p); return [x[0], y[0], z[0], o[0], x[1], y[1], z[1], o[1], x[2], y[2], z[2], o[2], 0, 0, 0, 1]; };
const unframe = (p) => { const x = X(p), y = Y(p), z = Z(p), o = O(p); return [x[0], x[1], x[2], -dot(x, o), y[0], y[1], y[2], -dot(y, o), z[0], z[1], z[2], -dot(z, o), 0, 0, 0, 1]; };
const inPlane = (p, m) => times(times(frame(p), m), unframe(p));
export function rotation(axis, a, c) {
  const k = unit(axis), co = Math.cos(a), si = Math.sin(a), v = 1 - co, [x, y, z] = k;
  return about([co + x * x * v, x * y * v - z * si, x * z * v + y * si, y * x * v + z * si, co + y * y * v, y * z * v - x * si, z * x * v - y * si, z * y * v + x * si, co + z * z * v], c);
}
/** The turn that takes direction a to direction b, about c. */
function fromTo(a, b, c) {
  const u = unit(a), w = unit(b), d = Math.min(1, Math.max(-1, dot(u, w)));
  let axis = cross(u, w);
  if (len(axis) < 1e-12) { if (d > 0) return I4(); axis = perp(u); }
  return rotation(axis, Math.acos(d), c);
}
export function apply(m, p) {
  const w = m[12] * p[0] + m[13] * p[1] + m[14] * p[2] + m[15] || 1;
  return [(m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3]) / w, (m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7]) / w, (m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11]) / w];
}
/** Geometry through a transform: a path keeps its data. */
export function through(g, m) {
  if (g === undefined || g === null) return null;
  if (g instanceof Paths) { const P = new Float32Array(g.P.length); for (let j = 0; j < P.length; j += 3) { const q = apply(m, [g.P[j], g.P[j + 1], g.P[j + 2]]); P[j] = q[0]; P[j + 1] = q[1]; P[j + 2] = q[2]; } return g.keep(P); }
  if (g.kind === "mesh") return transformed(g, m);
  if (g.length === 3) return apply(m, g);
  return null;                                                      // other geometry: not here yet (the transform itself still comes out)
}
const xf = (key, matrix) => gh(key, { form: E, out: { X: { type: "transform" } }, run: ([g, ...rest]) => { const m = matrix(...rest); return [through(g, m), m]; } });
const many = (key, matrices) => gh(key, { form: E, out: { X: { type: "transform" } }, run: ([g, ...rest]) => { const ms = matrices(...rest); return [g === undefined ? [] : ms.map((m) => through(g, m)), ms]; } });

/* ---------- Euclidean ---------- */
xf("Transform/Euclidean/Rotate", (a, p) => rotation(Z(p), a, O(p)));
xf("Transform/Euclidean/Rotate 3D", (a, c, x) => rotation(x, a, c));
xf("Transform/Euclidean/Rotate Axis", (a, l) => { const p = [l.P[0], l.P[1], l.P[2]], n = l.points - 1; return rotation(sub([l.P[3 * n], l.P[3 * n + 1], l.P[3 * n + 2]], p), a, p); });
xf("Transform/Euclidean/Rotate Direction", (c, f, t) => fromTo(f, t, c));
xf("Transform/Euclidean/Mirror", (p) => { const n = unit(Z(p)); return about([1 - 2 * n[0] * n[0], -2 * n[0] * n[1], -2 * n[0] * n[2], -2 * n[1] * n[0], 1 - 2 * n[1] * n[1], -2 * n[1] * n[2], -2 * n[2] * n[0], -2 * n[2] * n[1], 1 - 2 * n[2] * n[2]], O(p)); });
xf("Transform/Euclidean/Orient", (a, b) => times(frame(b), unframe(a)));

/* ---------- Affine ---------- */
xf("Transform/Affine/Scale", (c, f) => about([f, 0, 0, 0, f, 0, 0, 0, f], c));
xf("Transform/Affine/Scale NU", (p, x, y, z) => inPlane(p, [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]));
xf("Transform/Affine/Camera Obscura", (p, f) => about([-f, 0, 0, 0, -f, 0, 0, 0, -f], p));
xf("Transform/Affine/Shear Angle", (p, ax, ay) => inPlane(p, [1, 0, Math.cos(ax) * Math.sin(ay), 0, 0, 1, -Math.sin(ax), 0, 0, 0, Math.cos(ax) * Math.cos(ay), 0, 0, 0, 0, 1]));      // the z of the plane leans: about its x, then its y
xf("Transform/Affine/Shear", (p, g, t) => {                              // the plane stays, the grip goes to the target
  const a = sub(g, O(p)), b = sub(t, O(p));                              // as Grasshopper: the z of the plane turns and grows as grip to target does, seen from the origin
  if (len(a) < 1e-12) throw new Error("The grip is the origin of the plane: nothing to shear by");
  const z = mul(apply(fromTo(a, b, [0, 0, 0]), Z(p)), len(b) / len(a));
  return inPlane(p, [1, 0, dot(z, X(p)), 0, 0, 1, dot(z, Y(p)), 0, 0, 0, dot(z, Z(p)), 0, 0, 0, 0, 1]);
});
xf("Transform/Affine/Orient Direction", (pa, da, pb, db) => { const f = len(da) > 0 ? len(db) / len(da) : 1; return times(shift(sub(pb, pa)), times(fromTo(da, db, pa), about([f, 0, 0, 0, f, 0, 0, 0, f], pa))); });      // and grown as the directions are
xf("Transform/Affine/Project", (p) => inPlane(p, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]));
xf("Transform/Affine/Project Along", (p, d) => {
  const m = unframe(p), v = [m[0] * d[0] + m[1] * d[1] + m[2] * d[2], m[4] * d[0] + m[5] * d[1] + m[6] * d[2], m[8] * d[0] + m[9] * d[1] + m[10] * d[2]];
  if (Math.abs(v[2]) < 1e-12) throw new Error("The direction runs along the plane: nothing lands on it");
  return inPlane(p, [1, 0, -v[0] / v[2], 0, 0, 1, -v[1] / v[2], 0, 0, 0, 0, 0, 0, 0, 0, 1]);
});

/* ---------- Array ---------- */
many("Transform/Array/Linear Array", (d, n) => Array.from({ length: Math.max(0, n) }, (_, k) => shift(mul(d, k))));
many("Transform/Array/Polar Array", (p, n, a) => Array.from({ length: Math.max(0, n) }, (_, k) => rotation(Z(p), n ? a * k / n : 0, O(p))));
