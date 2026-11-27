/* motus · Nodes: Grasshopper's Vector tab (Point, Vector, Plane). Ports from Grasshopper (ports.js); every node is
   checked against Grasshopper's own answers (tests/graph/nodes.test.mjs). A point and a vector are three numbers,
   a plane nine: its origin, its x axis, its y axis (its z is x × y). */
import { gh } from "./kit.js";

const E = "each";
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a) => { const l = len(a); return l > 0 ? mul(a, 1 / l) : [0, 0, 0]; };
export const O = (p) => [p[0], p[1], p[2]], X = (p) => [p[3], p[4], p[5]], Y = (p) => [p[6], p[7], p[8]], Z = (p) => cross(X(p), Y(p));
export const plane = (o, x, y) => [...o, ...x, ...y];
/** Rhino's plane from an origin and two directions: x as given, y made square to it. */
export function planeXY(o, x, y) { const xu = unit(x), z = unit(cross(xu, y)); return plane(o, xu, cross(z, xu)); }
/** Rhino's vector at right angles to another (ON_3dVector::PerpendicularTo), which is how a plane from a normal gets its x. */
export function perp(v) {
  const ax = Math.abs(v[0]), ay = Math.abs(v[1]), az = Math.abs(v[2]), o = [0, 0, 0];
  let i, j, a, b;
  if (ay > ax) { if (az > ay) { i = 2; j = 1; a = v[2]; b = -v[1]; } else if (az >= ax) { i = 1; j = 2; a = v[1]; b = -v[2]; } else { i = 1; j = 0; a = v[1]; b = -v[0]; } }
  else if (az > ax) { i = 2; j = 0; a = v[2]; b = -v[0]; }
  else if (az > ay) { i = 0; j = 2; a = v[0]; b = -v[2]; }
  else { i = 0; j = 1; a = v[0]; b = -v[1]; }
  o[i] = b; o[j] = a;
  return o;
}
export function planeN(o, n) { const z = unit(n), x = unit(perp(z)); return plane(o, x, cross(z, x)); }
/** A vector turned about an axis (unit) by an angle. */
export function turn(v, axis, a) { const c = Math.cos(a), s = Math.sin(a), k = unit(axis); return add(add(mul(v, c), mul(cross(k, v), s)), mul(k, dot(k, v) * (1 - c))); }

/* ---------- Point ---------- */
gh("Vector/Point/Construct Point", { form: E, run: ([x, y, z]) => [[x, y, z]] });
gh("Vector/Point/Deconstruct", { form: E, run: ([p]) => [p[0], p[1], p[2]] });
gh("Vector/Point/Distance", { form: E, run: ([a, b]) => [len(sub(a, b))] });
gh("Vector/Point/Barycentric", { form: E, run: ([a, b, c, u, v, w]) => [mul(add(add(mul(a, u), mul(b, v)), mul(c, w)), 1 / (u + v + w))] });
gh("Vector/Point/Point Oriented", { form: E, run: ([p, u, v, w]) => [add(add(add(O(p), mul(X(p), u)), mul(Y(p), v)), mul(Z(p), w))] });
gh("Vector/Point/Point Cylindrical", { form: E, run: ([p, a, r, e]) => [add(add(add(O(p), mul(X(p), r * Math.cos(a))), mul(Y(p), r * Math.sin(a))), mul(Z(p), e))] });
gh("Vector/Point/Point Polar", { form: E, run: ([p, xy, z, d]) => [add(add(add(O(p), mul(X(p), d * Math.cos(z) * Math.cos(xy))), mul(Y(p), d * Math.cos(z) * Math.sin(xy))), mul(Z(p), d * Math.sin(z)))] });
gh("Vector/Point/To Polar", { form: E, run: ([p, s]) => {
  const d = sub(p, O(s)), x = dot(d, X(s)), y = dot(d, Y(s)), z = dot(d, Z(s)), r = len(d);
  return [Math.atan2(y, x), r > 0 ? Math.asin(z / r) : 0, r];
} });
const nearest = (p, c) => Array.from(c, (q, i) => [len(sub(p, q)), i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
gh("Vector/Point/Closest Point", { form: E, run: ([p, c]) => { const n = nearest(p, c)[0]; if (!n) throw new Error("No points to choose from"); return [c[n[1]], n[1], n[0]]; } });
gh("Vector/Point/Closest Points", { form: E, run: ([p, c, k]) => { const n = nearest(p, c).slice(0, Math.max(0, k)); return [n.map((x) => c[x[1]]), n.map((x) => x[1]), n.map((x) => x[0])]; } });
gh("Vector/Point/Sort Points", { form: E, run: ([p]) => { const o = Array.from(p, (_, i) => i).sort((a, b) => p[a][0] - p[b][0] || p[a][1] - p[b][1] || p[a][2] - p[b][2] || a - b); return [o.map((i) => p[i]), o]; } });

/* ---------- Vector ---------- */
gh("Vector/Vector/Deconstruct Vector", { form: E, run: ([v]) => [v[0], v[1], v[2]] });
gh("Vector/Vector/Vector XYZ", { form: E, run: ([x, y, z]) => [[x, y, z], Math.hypot(x, y, z)] });
gh("Vector/Vector/Unit Vector", { form: E, run: ([v]) => [unit(v)] });
gh("Vector/Vector/Unit X", { form: E, run: ([f]) => [[f, 0, 0]] });
gh("Vector/Vector/Unit Y", { form: E, run: ([f]) => [[0, f, 0]] });
gh("Vector/Vector/Unit Z", { form: E, run: ([f]) => [[0, 0, f]] });
gh("Vector/Vector/Amplitude", { form: E, run: ([v, a]) => [mul(unit(v), a)] });
gh("Vector/Vector/Reverse", { form: E, run: ([v]) => [mul(v, -1)] });
gh("Vector/Vector/Vector Length", { form: E, run: ([v]) => [len(v)] });
gh("Vector/Vector/Vector 2Pt", { form: E, run: ([a, b, u]) => { const v = u ? unit(sub(b, a)) : sub(b, a); return [v, len(v)]; } });
gh("Vector/Vector/Cross Product", { form: E, run: ([a, b, u]) => { const v = u ? unit(cross(a, b)) : cross(a, b); return [v, len(v)]; } });
gh("Vector/Vector/Dot Product", { form: E, run: ([a, b, u]) => [u ? dot(unit(a), unit(b)) : dot(a, b)] });
gh("Vector/Vector/Rotate", { form: E, run: ([v, x, a]) => [turn(v, x, a)] });
gh("Vector/Vector/Angle", { form: E, run: ([a, b, p]) => {
  if (p === undefined) { const t = Math.acos(Math.min(1, Math.max(-1, dot(unit(a), unit(b))))); return [t, 2 * Math.PI - t]; }
  const ang = (v) => { const x = dot(v, X(p)), y = dot(v, Y(p)); if (Math.hypot(x, y) < 1e-12) throw new Error("A vector is square to the plane: it has no angle in it"); return Math.atan2(y, x); };
  let t = ang(b) - ang(a);
  while (t < 0) t += 2 * Math.PI;
  return [t, 2 * Math.PI - t];
} });

/* ---------- Plane ---------- */
gh("Vector/Plane/Deconstruct Plane", { form: E, run: ([p]) => [O(p), X(p), Y(p), Z(p)] });
gh("Vector/Plane/XY Plane", { form: E, run: ([o]) => [plane(o, [1, 0, 0], [0, 1, 0])] });
gh("Vector/Plane/XZ Plane", { form: E, run: ([o]) => [plane(o, [1, 0, 0], [0, 0, 1])] });
gh("Vector/Plane/YZ Plane", { form: E, run: ([o]) => [plane(o, [0, 1, 0], [0, 0, 1])] });
gh("Vector/Plane/Construct Plane", { form: E, run: ([o, x, y]) => [planeXY(o, x, y)] });
gh("Vector/Plane/Plane 3Pt", { form: E, run: ([a, b, c]) => [planeXY(a, sub(b, a), sub(c, a))] });
gh("Vector/Plane/Plane Normal", { form: E, run: ([o, z]) => [planeN(o, z)] });
gh("Vector/Plane/Plane Offset", { form: E, run: ([p, d]) => [plane(add(O(p), mul(Z(p), d)), X(p), Y(p))] });
gh("Vector/Plane/Plane Origin", { form: E, run: ([p, o]) => [plane(o, X(p), Y(p))] });
gh("Vector/Plane/Flip Plane", { form: E, run: ([p, fx, fy, s]) => { let x = X(p), y = Y(p); if (fx) x = mul(x, -1); if (fy) y = mul(y, -1); return [s ? plane(O(p), y, x) : plane(O(p), x, y)]; } });
gh("Vector/Plane/Rotate Plane", { form: E, run: ([p, a]) => { const z = Z(p); return [plane(O(p), turn(X(p), z, a), turn(Y(p), z, a))]; } });
gh("Vector/Plane/Plane Coordinates", { form: E, run: ([p, s]) => { const d = sub(p, O(s)); return [dot(d, X(s)), dot(d, Y(s)), dot(d, Z(s))]; } });
gh("Vector/Plane/Plane Closest Point", { form: E, run: ([s, p]) => { const d = sub(s, O(p)), u = dot(d, X(p)), v = dot(d, Y(p)), w = dot(d, Z(p)); return [add(add(O(p), mul(X(p), u)), mul(Y(p), v)), [u, v, 0], w]; } });
