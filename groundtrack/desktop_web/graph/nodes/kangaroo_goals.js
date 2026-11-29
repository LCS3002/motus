/* motus · Nodes: Kangaroo2's goals (Goals-Pt, -Lin, -On, -Co, -Angle, -Mesh, -Col). Each goal component makes goal values
   (kangaroo_core.js goal), and each goal type has its kernel in GOALS: the move it wants for each of its points and
   how much (its weight). The kernels follow Kangaroo's own goals where Daniel Piker published them (K2Goals, Apache
   2.0: Anchor, Length (Spring), ClampLength, Coincident, Direction, EqualLength, LengthSnap, PlasticLength,
   ConstantTension, DynamicWeight1d, Load (Unary), Floor, MagnetSnap, Transform, PlasticAnchor, On*, Co*, Angle,
   ClampAngle, AngleSnap, Smooth, TangentialSmooth, Planarize, Pressure, Volume, SoapFilm, Hinge, PlasticHinge,
   PolygonArea, CyclicQuad, TangentIncircles, SphereCollide, SolidPointCollide, CurvePointCollide); the others are
   made to give what Rhino answered (tests/gh_parity/fixtures/k2). A weight is the goal's Strength unless said. */
import { GOALS, goal, k2, ptsOf } from "./kangaroo_core.js";
import { Paths } from "../core/paths.js";
import * as MS from "../core/mesh.js";

const E = "each", T = "Kangaroo2/";
const f64 = (p) => Float64Array.of(p[0], p[1], p[2]);
const line = (X, a, b) => new Paths(Float32Array.of(X[a], X[a + 1], X[a + 2], X[b], X[b + 1], X[b + 2]), Uint32Array.of(0, 2));
const ends = (c) => { const P = ptsOf(c), n = P.length / 3; return [P[0], P[1], P[2], P[3 * n - 3], P[3 * n - 2], P[3 * n - 1]]; };
const needPts = (l) => { const o = new Float64Array(3 * l.length); l.forEach((p, k) => { if (!p) throw new Error("A point is missing"); o[3 * k] = p[0]; o[3 * k + 1] = p[1]; o[3 * k + 2] = p[2]; }); return o; };
const angle = (ax, ay, az, bx, by, bz) => {                       // Rhino's VectorAngle: 0 to pi
  const la = Math.hypot(ax, ay, az), lb = Math.hypot(bx, by, bz);
  if (!(la > 0) || !(lb > 0)) return NaN;
  return Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by + az * bz) / (la * lb))));
};
const weightAll = (W, o, n, k) => { for (let j = o; j < o + n; j++) W[j] = k; };

/* ---------- Goals-Pt ---------- */
GOALS.Anchor = { calc(g, X, I, o, M, W) { const a = 3 * I[o], t = g.T; M[3 * o] = t[0] - X[a]; M[3 * o + 1] = t[1] - X[a + 1]; M[3 * o + 2] = t[2] - X[a + 2]; W[o] = g.k; } };
k2(T + "Goals-Pt/Anchor", { form: E, run: ([p, t, k]) => [p ? goal("Anchor", f64(p), { T: f64(t || p), k }) : null] });
GOALS.AnchorXYZ = { calc(g, X, I, o, M, W) { const a = 3 * I[o], t = g.P; M[3 * o] = g.x ? t[0] - X[a] : 0; M[3 * o + 1] = g.y ? t[1] - X[a + 1] : 0; M[3 * o + 2] = g.z ? t[2] - X[a + 2] : 0; W[o] = g.k; } };
k2(T + "Goals-Pt/AnchorXYZ", { form: E, run: ([p, x, y, z, k]) => [p ? goal("AnchorXYZ", f64(p), { x: !!x, y: !!y, z: !!z, k }) : null] });
GOALS.Load = { calc(g, X, I, o, M, W) { M[3 * o] = g.F[0]; M[3 * o + 1] = g.F[1]; M[3 * o + 2] = g.F[2]; W[o] = g.w; } };
k2(T + "Goals-Pt/Load", { form: E, in: { P: { type: "point" } }, run: ([p, f, w]) => [p && p.length === 3 ? goal("Load", f64(p), { F: f64(f), w }) : null] });
GOALS.Floor = { all: true, calc(g, X, I, o, M, W) { for (let j = 0, n = X.length / 3; j < n; j++) { const z = X[3 * j + 2]; if (z < 0) { M[3 * (o + j) + 2] = -z; W[o + j] = g.k; } } } };
k2(T + "Goals-Pt/Floor", { form: E, run: ([k]) => [goal("Floor", [], { k: k === undefined ? 1 : k })] });
/* FloorFriction: Floor for its points, and a point under the floor held where it went under (a pull back along the
   floor), sliding on when that pull is more than L times how deep it is (as Rhino's first steps answer). */
GOALS.FloorFriction = {
  init: (g) => ({ at: new Float64Array(2 * g.P.length / 3).fill(NaN) }),
  calc(g, X, I, o, M, W, st) {
    for (let j = 0, n = g.P.length / 3; j < n; j++) {
      const a = 3 * I[o + j], x = X[a], y = X[a + 1], z = X[a + 2], c = st.at;
      if (!(z < 0)) { c[2 * j] = c[2 * j + 1] = NaN; continue; }
      if (Number.isNaN(c[2 * j])) { c[2 * j] = x; c[2 * j + 1] = y; }
      let tx = c[2 * j] - x, ty = c[2 * j + 1] - y;
      const l = Math.hypot(tx, ty), lim = g.L * -z;
      if (l > lim * (1 + 1e-9)) { tx *= lim / l; ty *= lim / l; c[2 * j] = x + tx; c[2 * j + 1] = y + ty; }
      M[3 * (o + j)] = tx; M[3 * (o + j) + 1] = ty; M[3 * (o + j) + 2] = -z; W[o + j] = g.k;
    }
  },
};
k2(T + "Goals-Pt/FloorFriction", { form: E, run: ([ps, L, k]) => [ps && ps.length ? goal("FloorFriction", needPts(ps), { L, k }) : null] });
GOALS.Coincident = { calc(g, X, I, o, M, W) { const a = 3 * I[o], b = 3 * I[o + 1]; for (let c = 0; c < 3; c++) { const m = 0.5 * (X[b + c] - X[a + c]); M[3 * o + c] = m; M[3 * o + 3 + c] = -m; } W[o] = W[o + 1] = g.k; } };
k2(T + "Goals-Pt/Coincident", { form: E, run: ([p, q, k]) => [p && q ? goal("Coincident", [p[0], p[1], p[2], q[0], q[1], q[2]], { k }) : null] });
const xf = (m, x, y, z) => { const w = m[12] * x + m[13] * y + m[14] * z + m[15]; return [(m[0] * x + m[1] * y + m[2] * z + m[3]) / w, (m[4] * x + m[5] * y + m[6] * z + m[7]) / w, (m[8] * x + m[9] * y + m[10] * z + m[11]) / w]; };
function inverse(m) {                                               // a 4 by 4 matrix, row by row; null when it has none
  const a = Array.from(m), inv = new Float64Array(16), r = [0, 1, 2, 3].map((i) => [a[4 * i], a[4 * i + 1], a[4 * i + 2], a[4 * i + 3], +(i === 0), +(i === 1), +(i === 2), +(i === 3)]);
  for (let c = 0; c < 4; c++) {
    let p = c; for (let i = c + 1; i < 4; i++) if (Math.abs(r[i][c]) > Math.abs(r[p][c])) p = i;
    if (Math.abs(r[p][c]) < 1e-300) return null;
    [r[c], r[p]] = [r[p], r[c]];
    const d = r[c][c]; for (let j = 0; j < 8; j++) r[c][j] /= d;
    for (let i = 0; i < 4; i++) if (i !== c) { const f = r[i][c]; for (let j = 0; j < 8; j++) r[i][j] -= f * r[c][j]; }
  }
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) inv[4 * i + j] = r[i][4 + j];
  return inv;
}
GOALS.Transform = { calc(g, X, I, o, M, W) {
  const a = 3 * I[o], b = 3 * I[o + 1], p = xf(g.T, X[a], X[a + 1], X[a + 2]), q = g.Ti ? xf(g.Ti, X[b], X[b + 1], X[b + 2]) : [X[a], X[a + 1], X[a + 2]];
  for (let c = 0; c < 3; c++) { M[3 * o + 3 + c] = 0.25 * (p[c] - X[b + c]); M[3 * o + c] = 0.25 * (q[c] - X[a + c]); }      // a quarter of the gap (Rhino 8's; K2Goals' source has a half)
  W[o] = W[o + 1] = g.k;
} };
k2(T + "Goals-Pt/Transform", { form: E, run: ([p, q, t, k]) => [p && q && t ? goal("Transform", [p[0], p[1], p[2], q[0], q[1], q[2]], { T: Float64Array.from(t), Ti: inverse(t), k }) : null] });
/* the points of a goal sorted by x (the goal keeps that order), then every pair nearer than reach in x and in all
   given its moves by f(dx, dy, dz, d2) -> the share of the gap the first takes (the second the other way, or null: none).
   Each point takes the mean of its pairs' moves, as many times weighted (as Rhino 8's Kangaroo answers). */
function pairs(g, X, I, o, M, W, reach, f) {
  const n = g.P.length / 3, ids = Array.from(I.subarray(o, o + n)), r2 = reach * reach, count = new Float64Array(n);
  ids.sort((p, q) => X[3 * p] - X[3 * q]);
  I.set(ids, o);
  for (let i = 0; i < n - 1; i++) for (let j = i + 1; j < n; j++) {
    const a = 3 * ids[i], b = 3 * ids[j], dx = X[b] - X[a], dy = X[b + 1] - X[a + 1], dz = X[b + 2] - X[a + 2];
    if (!(dx < reach)) break;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (!(d2 < r2)) continue;
    const t = f(d2);
    M[3 * (o + i)] += dx * t; M[3 * (o + i) + 1] += dy * t; M[3 * (o + i) + 2] += dz * t; M[3 * (o + j)] -= dx * t; M[3 * (o + j) + 1] -= dy * t; M[3 * (o + j) + 2] -= dz * t;
    count[i]++; count[j]++;
  }
  for (let i = 0; i < n; i++) if (count[i]) { const c = count[i], q = 3 * (o + i); M[q] /= c; M[q + 1] /= c; M[q + 2] /= c; W[o + i] = g.k * c; }
}
GOALS.MagnetSnap = { calc(g, X, I, o, M, W) { pairs(g, X, I, o, M, W, g.R, () => 0.5); } };
k2(T + "Goals-Pt/MagnetSnap", { form: E, run: ([ps, R, k]) => [ps && ps.length ? goal("MagnetSnap", needPts(ps), { R, k }) : null] });
GOALS.PlasticAnchor = {
  init: (g) => ({ L: Float64Array.from(g.P) }),
  calc(g, X, I, o, M, W, st) {
    const a = 3 * I[o], L = st.L, bx = L[0] - X[a], by = L[1] - X[a + 1], bz = L[2] - X[a + 2], d = Math.hypot(bx, by, bz), s = d - g.lim;
    M[3 * o] = bx; M[3 * o + 1] = by; M[3 * o + 2] = bz;
    if (s > 0) { const f = s / d; L[0] -= bx * f; L[1] -= by * f; L[2] -= bz * f; M[3 * o] -= bx * f; M[3 * o + 1] -= by * f; M[3 * o + 2] -= bz * f; }
    W[o] = g.k;
  },
};
k2(T + "Goals-Pt/PlasticAnchor", { form: E, run: ([p, lim, k]) => [p ? goal("PlasticAnchor", f64(p), { lim, k }) : null] });
/* Bomb: its Location and Points (Location the first particle, as Kangaroo's). In every step Rhino recorded (Detonation 1
   and 2, two steps) Kangaroo's Bomb moved nothing, and its rule is not published: it holds its points and pushes none. */
GOALS.Bomb = { calc() {} };
k2(T + "Goals-Pt/Bomb", { form: E, run: ([L, ps, at, k]) => [L && ps && ps.length ? goal("Bomb", needPts([L, ...ps]), { at, k }) : null] });

/* ---------- Goals-Lin ---------- */
GOALS.Length = {                                                   // Kangaroo's Spring: half the stretch each end, weight twice Strength
  calc(g, X, I, o, M, W) {
    const a = 3 * I[o], b = 3 * I[o + 1], cx = X[b] - X[a], cy = X[b + 1] - X[a + 1], cz = X[b + 2] - X[a + 2], f = 0.5 * (1 - g.L / Math.hypot(cx, cy, cz));
    M[3 * o] = cx * f; M[3 * o + 1] = cy * f; M[3 * o + 2] = cz * f; M[3 * o + 3] = -cx * f; M[3 * o + 4] = -cy * f; M[3 * o + 5] = -cz * f;
    W[o] = W[o + 1] = 2 * g.k;
  },
  out: (g, X, I, o) => line(X, 3 * I[o], 3 * I[o + 1]),
};
const lenOf = (e) => Math.hypot(e[3] - e[0], e[4] - e[1], e[5] - e[2]);
k2(T + "Goals-Lin/Length(Line)", { form: E, run: ([c, L, k]) => { if (!c) return [null]; const e = ends(c); return [goal("Length", e, { L: L === undefined || L === null ? lenOf(e) : L, k })]; } });
GOALS.ClampLength = { calc(g, X, I, o, M, W) {
  const a = 3 * I[o], b = 3 * I[o + 1], cx = X[b] - X[a], cy = X[b + 1] - X[a + 1], cz = X[b + 2] - X[a + 2], L = Math.hypot(cx, cy, cz);
  W[o] = W[o + 1] = g.k;
  const r = L > g.hi ? g.hi : L < g.lo ? g.lo : -1;
  if (r < 0) return;
  const f = 0.5 * (1 - r / L);
  M[3 * o] = cx * f; M[3 * o + 1] = cy * f; M[3 * o + 2] = cz * f; M[3 * o + 3] = -cx * f; M[3 * o + 4] = -cy * f; M[3 * o + 5] = -cz * f;
} };
k2(T + "Goals-Lin/ClampLength", { form: E, run: ([c, lo, hi, k]) => [c ? goal("ClampLength", ends(c), { lo, hi, k }) : null] });
GOALS.EqualLength = { calc(g, X, I, o, M, W) {                      // starts first, then ends
  const L = g.P.length / 6;
  let avg = 0;
  for (let i = 0; i < L; i++) { const a = 3 * I[o + i], b = 3 * I[o + i + L]; avg += Math.hypot(X[b] - X[a], X[b + 1] - X[a + 1], X[b + 2] - X[a + 2]); }
  avg /= L;
  for (let i = 0; i < L; i++) {
    const a = 3 * I[o + i], b = 3 * I[o + i + L], cx = X[b] - X[a], cy = X[b + 1] - X[a + 1], cz = X[b + 2] - X[a + 2], f = 0.5 * (1 - avg / Math.hypot(cx, cy, cz));
    M[3 * (o + i)] = cx * f; M[3 * (o + i) + 1] = cy * f; M[3 * (o + i) + 2] = cz * f; M[3 * (o + i + L)] = -cx * f; M[3 * (o + i + L) + 1] = -cy * f; M[3 * (o + i + L) + 2] = -cz * f;
    W[o + i] = W[o + i + L] = g.k;
  }
} };
k2(T + "Goals-Lin/EqualLength", { form: E, run: ([cs, k]) => {
  if (!cs || cs.length < 1) return [null];
  const e = cs.map(ends), P = [];
  for (const x of e) P.push(x[0], x[1], x[2]);
  for (const x of e) P.push(x[3], x[4], x[5]);
  return [goal("EqualLength", P, { k })];
} });
/* LengthRatio: each line toward the length that keeps B = Ratio A, the two meeting halfway (as Rhino answers). */
GOALS.LengthRatio = { calc(g, X, I, o, M, W) {
  const p = [0, 1, 2, 3].map((j) => 3 * I[o + j]), d = (a, b) => [X[b] - X[a], X[b + 1] - X[a + 1], X[b + 2] - X[a + 2]];
  const A = d(p[0], p[1]), B = d(p[2], p[3]), la = Math.hypot(...A), lb = Math.hypot(...B), ta = 0.5 * (la + lb / g.r), tb = g.r * ta;
  for (const [v, l, t, j] of [[A, la, ta, 0], [B, lb, tb, 2]]) { const f = 0.5 * (1 - t / l); for (let c = 0; c < 3; c++) { M[3 * (o + j) + c] = v[c] * f; M[3 * (o + j + 1) + c] = -v[c] * f; } }
  weightAll(W, o, 4, g.k);
} };
k2(T + "Goals-Lin/LengthRatio", { form: E, run: ([a, b, r, k]) => [a && b ? goal("LengthRatio", ends(a).concat(ends(b)), { r, k }) : null] });
GOALS.Direction = { calc(g, X, I, o, M, W) {
  const a = 3 * I[o], b = 3 * I[o + 1], D = g.D, vx = X[b] - X[a], vy = X[b + 1] - X[a + 1], vz = X[b + 2] - X[a + 2], d = vx * D[0] + vy * D[1] + vz * D[2];
  const tx = 0.5 * (vx - d * D[0]), ty = 0.5 * (vy - d * D[1]), tz = 0.5 * (vz - d * D[2]);
  M[3 * o] = tx; M[3 * o + 1] = ty; M[3 * o + 2] = tz; M[3 * o + 3] = -tx; M[3 * o + 4] = -ty; M[3 * o + 5] = -tz;
  W[o] = W[o + 1] = g.k;
} };
k2(T + "Goals-Lin/Direction", { form: E, run: ([c, v, k]) => {
  if (!c) return [null];
  const e = ends(c);
  let D;
  if (v && Math.hypot(v[0], v[1], v[2]) > 0) { const l = Math.hypot(v[0], v[1], v[2]); D = [v[0] / l, v[1] / l, v[2] / l]; }
  else { const d = [e[3] - e[0], e[4] - e[1], e[5] - e[2]].map(Math.abs), m = d.indexOf(Math.max(...d)); D = [0, 0, 0]; D[m] = 1; }      // none: the nearest of the axes
  return [goal("Direction", e, { D: Float64Array.from(D), k })];
} });
GOALS.ConstantTension = {
  calc(g, X, I, o, M, W) {
    const a = 3 * I[o], b = 3 * I[o + 1], cx = X[b] - X[a], cy = X[b + 1] - X[a + 1], cz = X[b + 2] - X[a + 2];
    M[3 * o] = 0.5 * cx; M[3 * o + 1] = 0.5 * cy; M[3 * o + 2] = 0.5 * cz; M[3 * o + 3] = -0.5 * cx; M[3 * o + 4] = -0.5 * cy; M[3 * o + 5] = -0.5 * cz;
    W[o] = W[o + 1] = 2 * g.k / Math.hypot(cx, cy, cz);
  },
  out: (g, X, I, o) => line(X, 3 * I[o], 3 * I[o + 1]),
};
k2(T + "Goals-Lin/ConstantTension", { form: E, run: ([c, k]) => [c ? goal("ConstantTension", ends(c), { k }) : null] });
GOALS.LengthSnap = { calc(g, X, I, o, M, W) {
  const a = 3 * I[o], b = 3 * I[o + 1], cx = X[b] - X[a], cy = X[b + 1] - X[a + 1], cz = X[b + 2] - X[a + 2], L = Math.hypot(cx, cy, cz), r = Math.round(L / g.f) * g.f, f = 0.5 * (1 - r / L);
  M[3 * o] = cx * f; M[3 * o + 1] = cy * f; M[3 * o + 2] = cz * f; M[3 * o + 3] = -cx * f; M[3 * o + 4] = -cy * f; M[3 * o + 5] = -cz * f;
  W[o] = W[o + 1] = 2 * g.k;
} };
k2(T + "Goals-Lin/LengthSnap", { form: E, run: ([c, f, k]) => [c ? goal("LengthSnap", ends(c), { f, k }) : null] });
GOALS.PlasticLength = {
  init: (g) => ({ L: lenOf(g.P) }),
  calc(g, X, I, o, M, W, st) {
    const a = 3 * I[o], b = 3 * I[o + 1], cx = X[b] - X[a], cy = X[b + 1] - X[a + 1], cz = X[b + 2] - X[a + 2], L = Math.hypot(cx, cy, cz), s = L - st.L;
    if (s > g.lim) st.L += s - g.lim;
    if (-s > g.lim) st.L += s + g.lim;
    const f = 0.5 * (1 - st.L / L);
    M[3 * o] = cx * f; M[3 * o + 1] = cy * f; M[3 * o + 2] = cz * f; M[3 * o + 3] = -cx * f; M[3 * o + 4] = -cy * f; M[3 * o + 5] = -cz * f;
    W[o] = W[o + 1] = 2 * g.k;
  },
};
k2(T + "Goals-Lin/PlasticLength", { form: E, run: ([c, lim, k]) => [c ? goal("PlasticLength", ends(c), { lim, k }) : null] });
GOALS.DynamicWeight1d = { calc(g, X, I, o, M, W) {
  const a = 3 * I[o], b = 3 * I[o + 1], L = Math.hypot(X[b] - X[a], X[b + 1] - X[a + 1], X[b + 2] - X[a + 2]);
  M[3 * o + 2] = M[3 * o + 5] = 0.5 * L; W[o] = W[o + 1] = g.w;
} };
k2(T + "Goals-Lin/DynamicWeight1d", { form: E, run: ([c, w]) => [c ? goal("DynamicWeight1d", ends(c), { w }) : null] });

/* ---------- Goals-On ---------- */
export function nearSeg(C, x, y, z, out) {                          // the nearest point of a polyline (x y z a point) to x, y, z
  let best = Infinity;
  for (let i = 0; i + 5 < C.length; i += 3) {
    const ax = C[i], ay = C[i + 1], az = C[i + 2], ex = C[i + 3] - ax, ey = C[i + 4] - ay, ez = C[i + 5] - az, l2 = ex * ex + ey * ey + ez * ez;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey + (z - az) * ez) / l2)) : 0, qx = ax + ex * t, qy = ay + ey * t, qz = az + ez * t, d = (x - qx) ** 2 + (y - qy) ** 2 + (z - qz) ** 2;
    if (d < best) { best = d; out[0] = qx; out[1] = qy; out[2] = qz; }
  }
  if (C.length === 3) { out[0] = C[0]; out[1] = C[1]; out[2] = C[2]; }
  return out;
}
export function nearTri(P, tri, x, y, z, out) {                     // the nearest point of a mesh's triangles to x, y, z; out[3] = its triangle
  let best = Infinity;
  const q = [0, 0, 0];
  for (let k = 0; k < tri.length; k += 3) {
    triPoint(P, tri[k], tri[k + 1], tri[k + 2], x, y, z, q);
    const d = (x - q[0]) ** 2 + (y - q[1]) ** 2 + (z - q[2]) ** 2;
    if (d < best) { best = d; out[0] = q[0]; out[1] = q[1]; out[2] = q[2]; out[3] = k / 3; }
  }
  return out;
}
function triPoint(P, ia, ib, ic, px, py, pz, out) {                 // Ericson's closest point on a triangle
  const ax = P[3 * ia], ay = P[3 * ia + 1], az = P[3 * ia + 2], abx = P[3 * ib] - ax, aby = P[3 * ib + 1] - ay, abz = P[3 * ib + 2] - az, acx = P[3 * ic] - ax, acy = P[3 * ic + 1] - ay, acz = P[3 * ic + 2] - az;
  const apx = px - ax, apy = py - ay, apz = pz - az, d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  const set = (u, v) => { out[0] = ax + abx * u + acx * v; out[1] = ay + aby * u + acy * v; out[2] = az + abz * u + acz * v; return out; };
  if (d1 <= 0 && d2 <= 0) return set(0, 0);
  const bpx = px - ax - abx, bpy = py - ay - aby, bpz = pz - az - abz, d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return set(1, 0);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return set(d1 / (d1 - d3), 0);
  const cpx = px - ax - acx, cpy = py - ay - acy, cpz = pz - az - acz, d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return set(0, 1);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return set(0, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); return set(1 - w, w); }
  const dn = 1 / (va + vb + vc);
  return set(vb * dn, vc * dn);
}
const onEach = (near) => ({ calc(g, X, I, o, M, W) {
  const q = [0, 0, 0, 0];
  for (let j = 0, n = g.P.length / 3; j < n; j++) { const a = 3 * I[o + j]; near(g, X[a], X[a + 1], X[a + 2], q); M[3 * (o + j)] = q[0] - X[a]; M[3 * (o + j) + 1] = q[1] - X[a + 1]; M[3 * (o + j) + 2] = q[2] - X[a + 2]; W[o + j] = g.k; }
} });
GOALS.OnCurve = onEach((g, x, y, z, q) => nearSeg(g.C, x, y, z, q));
GOALS.OnMesh = onEach((g, x, y, z, q) => nearTri(g.mP, g.tri, x, y, z, q));
GOALS.OnPlane = onEach((g, x, y, z, q) => { const p = g.pl, d = (x - p[0]) * p[9] + (y - p[1]) * p[10] + (z - p[2]) * p[11]; q[0] = x - d * p[9]; q[1] = y - d * p[10]; q[2] = z - d * p[11]; });
/** A mesh's triangles as Rhino finds closest points on them: a quad split along its shorter diagonal. */
export function trisOf(m) {
  const P = m.P, d = (a, b) => Math.hypot(P[3 * a] - P[3 * b], P[3 * a + 1] - P[3 * b + 1], P[3 * a + 2] - P[3 * b + 2]), out = [];
  for (const f of MS.faces(m)) {
    if (f.length === 4) { if (d(f[1], f[3]) < d(f[0], f[2])) out.push(f[0], f[1], f[3], f[1], f[2], f[3]); else out.push(f[0], f[1], f[2], f[0], f[2], f[3]); }
    else for (let k = 1; k + 1 < f.length; k++) out.push(f[0], f[k], f[k + 1]);
  }
  return Uint32Array.from(out);
}
const normalOf = (p) => { const n = [p[4] * p[8] - p[5] * p[7], p[5] * p[6] - p[3] * p[8], p[3] * p[7] - p[4] * p[6]], l = Math.hypot(...n) || 1; return n.map((v) => v / l); };
k2(T + "Goals-On/OnCurve", { form: E, run: ([ps, c, k]) => [ps && ps.length && c ? goal("OnCurve", needPts(ps), { C: ptsOf(c), k }) : null] });
k2(T + "Goals-On/OnMesh", { form: E, run: ([ps, m, k]) => [ps && ps.length && MS.isMesh(m) ? goal("OnMesh", needPts(ps), { mP: Float64Array.from(m.P), tri: trisOf(m), k }) : null] });
k2(T + "Goals-On/OnPlane", { form: E, run: ([ps, p, k]) => [ps && ps.length && p ? goal("OnPlane", needPts(ps), { pl: Float64Array.from([...Array.from(p), ...normalOf(p)]), k }) : null] });

/* ---------- Goals-Co: the points fitted with a line, a plane, a sphere or a circle, and each moved onto it ---------- */
/** The eigenvalues (rising) and eigenvectors (columns) of a symmetric 3 by 3 matrix (Jacobi). */
export function eigen3(A) {
  const a = [[A[0], A[1], A[2]], [A[1], A[3], A[4]], [A[2], A[4], A[5]]], v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 50; sweep++) {
    const off = a[0][1] ** 2 + a[0][2] ** 2 + a[1][2] ** 2;
    if (off < 1e-30) break;
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
      if (Math.abs(a[p][q]) < 1e-300) continue;
      const th = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < 3; k++) { const x = a[k][p], y = a[k][q]; a[k][p] = c * x - s * y; a[k][q] = s * x + c * y; }
      for (let k = 0; k < 3; k++) { const x = a[p][k], y = a[q][k]; a[p][k] = c * x - s * y; a[q][k] = s * x + c * y; }
      for (let k = 0; k < 3; k++) { const x = v[k][p], y = v[k][q]; v[k][p] = c * x - s * y; v[k][q] = s * x + c * y; }
    }
  }
  const ids = [0, 1, 2].sort((i, j) => a[i][i] - a[j][j]);
  return { values: ids.map((i) => a[i][i]), vectors: ids.map((i) => [v[0][i], v[1][i], v[2][i]]) };
}
function spread(X, I, o, n) {                                       // centroid and the covariance of n particles
  let cx = 0, cy = 0, cz = 0;
  for (let j = 0; j < n; j++) { const a = 3 * I[o + j]; cx += X[a]; cy += X[a + 1]; cz += X[a + 2]; }
  cx /= n; cy /= n; cz /= n;
  const C = [0, 0, 0, 0, 0, 0];
  for (let j = 0; j < n; j++) { const a = 3 * I[o + j], x = X[a] - cx, y = X[a + 1] - cy, z = X[a + 2] - cz; C[0] += x * x; C[1] += x * y; C[2] += x * z; C[3] += y * y; C[4] += y * z; C[5] += z * z; }
  return { c: [cx, cy, cz], e: eigen3(C) };
}
const co = (onto) => ({ calc(g, X, I, o, M, W) {
  const n = g.P.length / 3, fit = onto(X, I, o, n), q = [0, 0, 0];
  for (let j = 0; j < n; j++) { const a = 3 * I[o + j]; fit(X[a], X[a + 1], X[a + 2], q); M[3 * (o + j)] = q[0] - X[a]; M[3 * (o + j) + 1] = q[1] - X[a + 1]; M[3 * (o + j) + 2] = q[2] - X[a + 2]; W[o + j] = g.k; }
} });
GOALS.CoLinear = co((X, I, o, n) => { const { c, e } = spread(X, I, o, n), d = e.vectors[2]; return (x, y, z, q) => { const t = (x - c[0]) * d[0] + (y - c[1]) * d[1] + (z - c[2]) * d[2]; q[0] = c[0] + t * d[0]; q[1] = c[1] + t * d[1]; q[2] = c[2] + t * d[2]; }; });
GOALS.CoPlanar = co((X, I, o, n) => { const { c, e } = spread(X, I, o, n), d = e.vectors[0]; return (x, y, z, q) => { const t = (x - c[0]) * d[0] + (y - c[1]) * d[1] + (z - c[2]) * d[2]; q[0] = x - t * d[0]; q[1] = y - t * d[1]; q[2] = z - t * d[2]; }; });
/** The sphere nearest points (least squares of their distances to it, as Rhino fits one): from the algebraic fit
    (|p|^2 = 2 c.p + k), then Gauss-Newton on the distances. Works in any dimension (2 for a circle). -> { c, r } or null */
export function sphereFit(pts, algebraic = false) {
  const d = pts[0].length, n = d + 1, A = Array.from({ length: n }, () => new Array(n).fill(0)), b = new Array(n).fill(0);
  for (const p of pts) { const row = [...p.map((x) => 2 * x), 1], q = p.reduce((a, x) => a + x * x, 0); for (let i = 0; i < n; i++) { b[i] += row[i] * q; for (let j = 0; j < n; j++) A[i][j] += row[i] * row[j]; } }
  const s0 = solve(A, b);
  if (!s0) return null;
  let c = s0.slice(0, d), r = Math.sqrt(Math.max(0, s0[d] + c.reduce((a, x) => a + x * x, 0)));
  if (algebraic) return { c, r };
  for (let it = 0; it < 100; it++) {
    const JJ = Array.from({ length: n }, () => new Array(n).fill(0)), Jf = new Array(n).fill(0);
    for (const p of pts) {
      const v = p.map((x, k) => x - c[k]), l = Math.hypot(...v) || 1e-300, row = [...v.map((x) => -x / l), -1], f = l - r;
      for (let i = 0; i < n; i++) { Jf[i] -= row[i] * f; for (let j = 0; j < n; j++) JJ[i][j] += row[i] * row[j]; }
    }
    const step = solve(JJ, Jf);
    if (!step) break;
    c = c.map((x, k) => x + step[k]); r += step[d];
    if (Math.hypot(...step) < 1e-15 * Math.max(1, Math.abs(r))) break;
  }
  return { c, r: Math.abs(r) };
}
function solve(A, b) {                                              // Gauss with pivots; null when singular
  const n = b.length, m = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let i = c + 1; i < n; i++) if (Math.abs(m[i][c]) > Math.abs(m[p][c])) p = i;
    if (Math.abs(m[p][c]) < 1e-14) return null;
    [m[c], m[p]] = [m[p], m[c]];
    for (let i = 0; i < n; i++) if (i !== c) { const f = m[i][c] / m[c][c]; for (let j = c; j <= n; j++) m[i][j] -= f * m[c][j]; }
  }
  return m.map((r, i) => r[n] / r[i]);
}
const ptsAt = (X, I, o, n) => { const p = []; for (let j = 0; j < n; j++) { const a = 3 * I[o + j]; p.push([X[a], X[a + 1], X[a + 2]]); } return p; };
const toSphere = (c, r) => (x, y, z, q) => { const dx = x - c[0], dy = y - c[1], dz = z - c[2], d = Math.hypot(dx, dy, dz) || 1; q[0] = c[0] + dx * r / d; q[1] = c[1] + dy * r / d; q[2] = c[2] + dz * r / d; };
GOALS.CoSpherical = co((X, I, o, n) => { const s = sphereFit(ptsAt(X, I, o, n)); return s ? toSphere(s.c, s.r) : (x, y, z, q) => { q[0] = x; q[1] = y; q[2] = z; }; });
GOALS.CoCircular = co((X, I, o, n) => {                             // the plane fitted, then the circle in it
  const { c, e } = spread(X, I, o, n), N = e.vectors[0], U = e.vectors[2], V = [N[1] * U[2] - N[2] * U[1], N[2] * U[0] - N[0] * U[2], N[0] * U[1] - N[1] * U[0]];
  const uv = ptsAt(X, I, o, n).map((p) => { const q = [p[0] - c[0], p[1] - c[1], p[2] - c[2]]; return [q[0] * U[0] + q[1] * U[1] + q[2] * U[2], q[0] * V[0] + q[1] * V[1] + q[2] * V[2]]; });
  const s = sphereFit(uv, true);
  if (!s) return (x, y, z, q) => { q[0] = x; q[1] = y; q[2] = z; };
  const R = s.r, C = [0, 1, 2].map((k) => c[k] + s.c[0] * U[k] + s.c[1] * V[k]);
  return (x, y, z, q) => {
    const t = (x - C[0]) * N[0] + (y - C[1]) * N[1] + (z - C[2]) * N[2], px = x - t * N[0] - C[0], py = y - t * N[1] - C[1], pz = z - t * N[2] - C[2], d = Math.hypot(px, py, pz) || 1;
    q[0] = C[0] + px * R / d; q[1] = C[1] + py * R / d; q[2] = C[2] + pz * R / d;
  };
});
for (const n of ["CoCircular", "CoLinear", "CoPlanar", "CoSpherical"]) k2(T + "Goals-Co/" + n, { form: E, run: ([ps, k]) => [ps && ps.length ? goal(n, needPts(ps), { k }) : null] });

/* ---------- Goals-Angle ---------- */
/* the shear of Kangaroo's Angle: lines 0-1 and 2-3 turned toward the rest angle, perpendicular to each in their plane */
function shear(X, I, o, M, rest, k, W, s, unitize) {
  const p = [0, 1, 2, 3].map((j) => 3 * I[o + j]), A = [0, 1, 2].map((c) => X[p[1] + c] - X[p[0] + c]), B = [0, 1, 2].map((c) => X[p[3] + c] - X[p[2] + c]);
  const now = angle(...A, ...B), r = typeof rest === "function" ? rest(now) : rest;
  if (r === null) { weightAll(W, o, 4, 0); return now; }
  const top = s * Math.sin(now - r), Lc = Math.hypot(A[0] + B[0], A[1] + B[1], A[2] + B[2]), la = Math.hypot(...A), lb = Math.hypot(...B);
  const Pp = [A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]];
  let SA = [A[1] * Pp[2] - A[2] * Pp[1], A[2] * Pp[0] - A[0] * Pp[2], A[0] * Pp[1] - A[1] * Pp[0]], SB = [Pp[1] * B[2] - Pp[2] * B[1], Pp[2] * B[0] - Pp[0] * B[2], Pp[0] * B[1] - Pp[1] * B[0]];
  if (unitize) { const a = Math.hypot(...SA) || 1, b = Math.hypot(...SB) || 1; SA = SA.map((v) => v / a); SB = SB.map((v) => v / b); }
  const sa = top / (la * Lc), sb = top / (lb * Lc);
  for (let c = 0; c < 3; c++) { M[3 * o + c] = SA[c] * sa; M[3 * o + 3 + c] = -SA[c] * sa; M[3 * o + 6 + c] = SB[c] * sb; M[3 * o + 9 + c] = -SB[c] * sb; }
  weightAll(W, o, 4, k);
  return now;
}
/* Kangaroo's Angle2 (the one Rhino 8's Angle answers as): the shear scaled by each line's length, weighted 4 EI / length^3 */
function bend(X, I, o, M, W, rest, k, at = [o, o + 1, o + 2, o + 3]) {      // at: the four points' places in the goal
  const p = at.map((j) => 3 * I[j]), A = [0, 1, 2].map((c) => X[p[1] + c] - X[p[0] + c]), B = [0, 1, 2].map((c) => X[p[3] + c] - X[p[2] + c]);
  const la = Math.hypot(...A), lb = Math.hypot(...B), top = 2 * Math.sin(angle(...A, ...B) - rest), Lc = Math.hypot(A[0] + B[0], A[1] + B[1], A[2] + B[2]);
  let P = [A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]];
  const lp = Math.hypot(...P); P = lp > 0 ? P.map((v) => v / lp) : [0, 0, 0];
  const sa = 0.25 * la * top / Lc, sb = 0.25 * lb * top / Lc, SA = [A[1] * P[2] - A[2] * P[1], A[2] * P[0] - A[0] * P[2], A[0] * P[1] - A[1] * P[0]], SB = [P[1] * B[2] - P[2] * B[1], P[2] * B[0] - P[0] * B[2], P[0] * B[1] - P[1] * B[0]];
  for (let c = 0; c < 3; c++) { M[3 * at[0] + c] = SA[c] * sa; M[3 * at[1] + c] = -SA[c] * sa; M[3 * at[2] + c] = SB[c] * sb; M[3 * at[3] + c] = -SB[c] * sb; }
  W[at[0]] = W[at[1]] = 4 * k / (la * la * la); W[at[2]] = W[at[3]] = 4 * k / (lb * lb * lb);
}
GOALS.Angle = { calc(g, X, I, o, M, W) { bend(X, I, o, M, W, g.a, g.k); } };
GOALS.AngleSnap = { calc(g, X, I, o, M, W) { shear(X, I, o, M, (now) => Math.round(now / g.f) * g.f, g.k, W, 0.5, true); } };
GOALS.ClampAngle = { calc(g, X, I, o, M, W) { shear(X, I, o, M, (now) => (now > g.hi ? g.hi : now < g.lo ? g.lo : null), g.k, W, 0.5, false); } };
const pair = (a, b) => ends(a).concat(ends(b)), angleOf = (e) => angle(e[3] - e[0], e[4] - e[1], e[5] - e[2], e[9] - e[6], e[10] - e[7], e[11] - e[8]);
k2(T + "Goals-Angle/Angle", { form: E, run: ([a, b, r, k]) => { if (!a || !b) return [null]; const e = pair(a, b); return [goal("Angle", e, { a: r === undefined || r === null ? angleOf(e) : r, k })]; } });
k2(T + "Goals-Angle/AngleSnap", { form: E, run: ([a, b, f, k]) => [a && b ? goal("AngleSnap", pair(a, b), { f, k }) : null] });
k2(T + "Goals-Angle/ClampAngle", { form: E, run: ([a, b, hi, lo, k]) => [a && b ? goal("ClampAngle", pair(a, b), { hi, lo, k }) : null] });
/* EqualAngle: every pair (the A lines' ends first, then the B lines') turned toward the mean of their angles, as Angle
   turns them (Kangaroo's own rule is not published: it settles a little apart from this, known_k2.json). */
GOALS.EqualAngle = { calc(g, X, I, o, M, W) {
  const n = g.P.length / 12, at = (i) => [o + 2 * i, o + 2 * i + 1, o + 2 * n + 2 * i, o + 2 * n + 2 * i + 1];
  let mean = 0;
  for (let i = 0; i < n; i++) { const p = at(i).map((j) => 3 * I[j]); mean += angle(X[p[1]] - X[p[0]], X[p[1] + 1] - X[p[0] + 1], X[p[1] + 2] - X[p[0] + 2], X[p[3]] - X[p[2]], X[p[3] + 1] - X[p[2] + 1], X[p[3] + 2] - X[p[2] + 2]); }
  mean /= n;
  for (let i = 0; i < n; i++) bend(X, I, o, M, W, mean, g.k, at(i));
} };
k2(T + "Goals-Angle/EqualAngle", { form: E, run: ([as, bs, k]) => { if (!as || !bs || !as.length || as.length !== bs.length) return [null]; return [goal("EqualAngle", as.flatMap(ends).concat(bs.flatMap(ends)), { k })]; } });
/* Rod: a polyline as Length goals on its segments (LengthFactor times their length, AxialStrength) and Angle goals
   between them (AngleFactor times their angle, BendStrength): as Rhino's Rod answers, first the lengths, then the angles. */
k2(T + "Goals-Angle/Rod", { form: E, out: { R: { list: true } }, run: ([c, lf, af, ax, bs]) => {
  if (!c) return [[]];
  const P = ptsOf(c), n = P.length / 3, at = (i) => Array.from(P.subarray(3 * i, 3 * i + 3)), out = [];
  for (let i = 0; i + 1 < n; i++) { const e = at(i).concat(at(i + 1)); out.push(goal("Length", e, { L: lf * lenOf(e), k: ax })); }
  for (let i = 0; i + 2 < n; i++) { const e = at(i).concat(at(i + 1), at(i + 1), at(i + 2)); out.push(goal("Angle", e, { a: af * angleOf(e), k: bs })); }
  return [out];
} });

/* ---------- Goals-Mesh ---------- */
/** A mesh's vertices made one where they stand at one place (Kangaroo works on its topology vertices), the faces on
    them, and each vertex's neighbours in order round it. -> { P (x y z a vertex), faces: [[a, b, c(, d)]], nb: [[...]], naked: Uint8Array } */
export function topo(m) {
  const { id, count } = MS.places(m), P = new Float64Array(3 * count), seen = new Uint8Array(count);
  for (let j = 0; j < id.length; j++) if (!seen[id[j]]) { seen[id[j]] = 1; P.set(m.P.subarray(3 * j, 3 * j + 3), 3 * id[j]); }
  const faces = MS.faces(m).map((f) => f.map((v) => id[v])).filter((f) => new Set(f).size === f.length);
  const next = Array.from({ length: count }, () => new Map()), edgeN = new Map(), key = (a, b) => (a < b ? a * 4294967296 + b : b * 4294967296 + a);
  for (const f of faces) for (let k = 0; k < f.length; k++) { const a = f[k], b = f[(k + 1) % f.length]; next[a].set(b, f[(k + f.length - 1) % f.length]); edgeN.set(key(a, b), (edgeN.get(key(a, b)) || 0) + 1); }
  const naked = new Uint8Array(count), nb = [];
  for (const [k, n] of edgeN) if (n === 1) { naked[Math.floor(k / 4294967296)] = 1; naked[k % 4294967296] = 1; }
  for (let v = 0; v < count; v++) {                                 // round the vertex: from b, the face's corner before v is the next neighbour
    const all = new Set(), out = [];
    for (const [b, prev] of next[v]) { all.add(b); all.add(prev); }
    let start = [...next[v].keys()].find((b) => ![...next[v].values()].includes(b));
    if (start === undefined) start = next[v].keys().next().value;
    let b = start;
    while (b !== undefined && !out.includes(b)) { out.push(b); b = next[v].get(b); }
    for (const x of all) if (!out.includes(x)) out.push(x);
    nb.push(out);
  }
  return { P, faces, nb, naked, count };
}
const vtx = (t, ids) => { const o = new Float64Array(3 * ids.length); ids.forEach((v, k) => o.set(t.P.subarray(3 * v, 3 * v + 3), 3 * k)); return o; };
const needMesh = (m) => { if (!MS.isMesh(m)) throw new Error("A mesh is needed"); return m; };
GOALS.Smooth = { calc(g, X, I, o, M, W) {                          // Kangaroo's LaplacianSmooth: the vertex toward its neighbours' mean, they the other way
  const n = g.P.length / 3, a0 = 3 * I[o], inv = 1 / (n - 1);
  let ax = 0, ay = 0, az = 0;
  for (let j = 1; j < n; j++) { const a = 3 * I[o + j]; ax += X[a]; ay += X[a + 1]; az += X[a + 2]; }
  let sx = 0.5 * (ax * inv - X[a0]), sy = 0.5 * (ay * inv - X[a0 + 1]), sz = 0.5 * (az * inv - X[a0 + 2]);
  if (g.tangential) {
    let nx = 0, ny = 0, nz = 0;
    for (let j = 1; j < n; j++) {
      const a = 3 * I[o + j], b = 3 * I[o + (j % (n - 1)) + 1], ux = X[a] - X[a0], uy = X[a + 1] - X[a0 + 1], uz = X[a + 2] - X[a0 + 2], vx = X[b] - X[a0], vy = X[b + 1] - X[a0 + 1], vz = X[b + 2] - X[a0 + 2];
      nx += uy * vz - uz * vy; ny += uz * vx - ux * vz; nz += ux * vy - uy * vx;
    }
    const l = Math.hypot(nx, ny, nz);
    if (l > 0) { nx /= l; ny /= l; nz /= l; const d = nx * sx + ny * sy + nz * sz; sx -= nx * d; sy -= ny * d; sz -= nz * d; }
  }
  M[3 * o] = sx; M[3 * o + 1] = sy; M[3 * o + 2] = sz; W[o] = g.k;
  for (let j = 1; j < n; j++) { M[3 * (o + j)] = -sx * inv; M[3 * (o + j) + 1] = -sy * inv; M[3 * (o + j) + 2] = -sz * inv; W[o + j] = g.k; }
} };
const perVertex = (tangential) => ([m, k]) => { const t = topo(needMesh(m)), out = []; for (let v = 0; v < t.count; v++) if (!t.naked[v] && t.nb[v].length) out.push(goal("Smooth", vtx(t, [v, ...t.nb[v]]), { k, tangential })); return [out]; };
k2(T + "Goals-Mesh/Smooth", { form: E, run: perVertex(false) });
k2(T + "Goals-Mesh/TangentialSmooth", { form: E, run: perVertex(true) });
GOALS.Planarize = {
  init: () => ({ flat: 0 }),
  calc(g, X, I, o, M, W, st) {
    const L = g.P.length / 3;
    const quad = (p0, p1, p2, p3) => {                               // the gap between the two diagonals, closed from both sides
      const a = 3 * I[o + p0], b = 3 * I[o + p1], c = 3 * I[o + p2], d = 3 * I[o + p3];
      const u = [X[c] - X[a], X[c + 1] - X[a + 1], X[c + 2] - X[a + 2]], v = [X[d] - X[b], X[d + 1] - X[b + 1], X[d + 2] - X[b + 2]], w = [X[a] - X[b], X[a + 1] - X[b + 1], X[a + 2] - X[b + 2]];
      const uu = u[0] * u[0] + u[1] * u[1] + u[2] * u[2], uv = u[0] * v[0] + u[1] * v[1] + u[2] * v[2], vv = v[0] * v[0] + v[1] * v[1] + v[2] * v[2], uw = u[0] * w[0] + u[1] * w[1] + u[2] * w[2], vw = v[0] * w[0] + v[1] * w[1] + v[2] * w[2], den = uu * vv - uv * uv;
      const ta = den !== 0 ? (uv * vw - vv * uw) / den : 0, tb = den !== 0 ? (uu * vw - uv * uw) / den : 0;
      const f = [0, 1, 2].map((k) => (X[b + k] + v[k] * tb) - (X[a + k] + u[k] * ta));
      st.flat = Math.hypot(...f);
      for (let k = 0; k < 3; k++) { const h = 0.5 * f[k]; M[3 * (o + p0) + k] += h; M[3 * (o + p2) + k] += h; M[3 * (o + p1) + k] -= h; M[3 * (o + p3) + k] -= h; }
      W[o + p0] = W[o + p1] = W[o + p2] = W[o + p3] = g.k;
    };
    if (L === 4) quad(0, 1, 2, 3);
    if (L > 4) for (let i = 0; i < L; i++) quad(i, (i + 1) % L, (i + 2) % L, (i + 3) % L);
  },
  out: (g, X, I, o, st) => st.flat,
};
k2(T + "Goals-Mesh/Planarize", { form: E, run: ([m, k]) => { const t = topo(needMesh(m)); return [t.faces.map((f) => goal("Planarize", vtx(t, f), { k }))]; } });
const tris = (t) => t.faces.flatMap((f) => (f.length === 3 ? [f] : f.length === 4 ? [[f[0], f[1], f[2]], [f[0], f[2], f[3]]] : f.slice(1, -1).map((_, i) => [f[0], f[i + 1], f[i + 2]])));
GOALS.Pressure = { calc(g, X, I, o, M, W) {
  const a = 3 * I[o], b = 3 * I[o + 1], c = 3 * I[o + 2], ab = [X[b] - X[a], X[b + 1] - X[a + 1], X[b + 2] - X[a + 2]], bc = [X[c] - X[b], X[c + 1] - X[b + 1], X[c + 2] - X[b + 2]];
  const n = [ab[1] * bc[2] - ab[2] * bc[1], ab[2] * bc[0] - ab[0] * bc[2], ab[0] * bc[1] - ab[1] * bc[0]];
  for (let j = 0; j < 3; j++) { M[3 * (o + j)] = n[0] / 6; M[3 * (o + j) + 1] = n[1] / 6; M[3 * (o + j) + 2] = n[2] / 6; W[o + j] = g.k; }
} };
k2(T + "Goals-Mesh/Pressure", { form: E, run: ([m, k]) => { const t = topo(needMesh(m)); return [tris(t).map((f) => goal("Pressure", vtx(t, f), { k }))]; } });
/* Wind: each triangle's corners pushed along its normal by the wind's part across it, a third of its area each (as
   Rhino's first step answers: n (n . W) / 6, n the cross of two sides). */
GOALS.Wind = { calc(g, X, I, o, M, W) {
  const a = 3 * I[o], b = 3 * I[o + 1], c = 3 * I[o + 2], ab = [X[b] - X[a], X[b + 1] - X[a + 1], X[b + 2] - X[a + 2]], ac = [X[c] - X[a], X[c + 1] - X[a + 1], X[c + 2] - X[a + 2]];
  const n = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]], l = Math.hypot(...n);
  if (!(l > 0)) return;
  const f = (n[0] * g.F[0] + n[1] * g.F[1] + n[2] * g.F[2]) / (6 * l);
  for (let j = 0; j < 3; j++) { M[3 * (o + j)] = n[0] * f; M[3 * (o + j) + 1] = n[1] * f; M[3 * (o + j) + 2] = n[2] * f; W[o + j] = 1; }
} };
k2(T + "Goals-Mesh/Wind", { form: E, out: { W: { list: true } }, run: ([m, w]) => { const t = topo(needMesh(m)), F = Float64Array.from(w); return [tris(t).map((f) => goal("Wind", vtx(t, f), { F }))]; } });
GOALS.SoapFilm = { calc(g, X, I, o, M, W) {
  const a = 3 * I[o], b = 3 * I[o + 1], c = 3 * I[o + 2], ab = [X[b] - X[a], X[b + 1] - X[a + 1], X[b + 2] - X[a + 2]], bc = [X[c] - X[b], X[c + 1] - X[b + 1], X[c + 2] - X[b + 2]], ca = [X[a] - X[c], X[a + 1] - X[c + 1], X[a + 2] - X[c + 2]];
  let n = [ab[1] * bc[2] - ab[2] * bc[1], ab[2] * bc[0] - ab[0] * bc[2], ab[0] * bc[1] - ab[1] * bc[0]];
  const l = Math.hypot(...n) || 1; n = n.map((v) => v / l);
  const v0 = [0.5 * (bc[1] * n[2] - bc[2] * n[1]), 0.5 * (bc[2] * n[0] - bc[0] * n[2]), 0.5 * (bc[0] * n[1] - bc[1] * n[0])], v1 = [0.5 * (ca[1] * n[2] - ca[2] * n[1]), 0.5 * (ca[2] * n[0] - ca[0] * n[2]), 0.5 * (ca[0] * n[1] - ca[1] * n[0])];
  for (let k = 0; k < 3; k++) { M[3 * o + k] = v0[k]; M[3 * o + 3 + k] = v1[k]; M[3 * o + 6 + k] = -v0[k] - v1[k]; }
  weightAll(W, o, 3, g.k);
} };
k2(T + "Goals-Mesh/SoapFilm", { form: E, out: { S: { list: true } }, run: ([m, k]) => { const t = topo(needMesh(m)); return [tris(t).map((f) => goal("SoapFilm", vtx(t, f), { k }))]; } });
GOALS.Volume = { calc(g, X, I, o, M, W) {
  const F = g.tri, nv = g.P.length / 3, nf = F.length / 3, cr = new Float64Array(3 * nf), ar = new Float64Array(nf), vw = new Float64Array(nv);
  let area = 0, vol = 0;
  for (let i = 0; i < nf; i++) {
    const a = 3 * I[o + F[3 * i]], b = 3 * I[o + F[3 * i + 1]], c = 3 * I[o + F[3 * i + 2]], u = [X[b] - X[a], X[b + 1] - X[a + 1], X[b + 2] - X[a + 2]], v = [X[c] - X[a], X[c + 1] - X[a + 1], X[c + 2] - X[a + 2]];
    const x = u[1] * v[2] - u[2] * v[1], y = u[2] * v[0] - u[0] * v[2], z = u[0] * v[1] - u[1] * v[0];
    cr[3 * i] = x; cr[3 * i + 1] = y; cr[3 * i + 2] = z; ar[i] = 0.5 * Math.hypot(x, y, z); area += ar[i]; vol += x * X[a] + y * X[a + 1] + z * X[a + 2];
  }
  vol /= 6;
  const off = (g.V - vol) / area;
  for (let i = 0; i < nf; i++) for (let s = 0; s < 3; s++) { const v = F[3 * i + s]; M[3 * (o + v)] += off * cr[3 * i]; M[3 * (o + v) + 1] += off * cr[3 * i + 1]; M[3 * (o + v) + 2] += off * cr[3 * i + 2]; vw[v] += ar[i]; }
  for (let v = 0; v < nv; v++) { if (vw[v] > 0) { M[3 * (o + v)] /= vw[v]; M[3 * (o + v) + 1] /= vw[v]; M[3 * (o + v) + 2] /= vw[v]; } W[o + v] = g.k * vw[v]; }
} };
k2(T + "Goals-Mesh/Volume", { form: E, run: ([m, V, k]) => {
  const t = topo(needMesh(m)), F = Uint32Array.from(tris(t).flat());
  let vol = V;
  if (vol === undefined || vol === null) { vol = 0; for (let i = 0; i < F.length; i += 3) { const p = [0, 1, 2].map((s) => t.P.subarray(3 * F[i + s], 3 * F[i + s] + 3)), u = [0, 1, 2].map((c) => p[1][c] - p[0][c]), v = [0, 1, 2].map((c) => p[2][c] - p[0][c]); vol += (u[1] * v[2] - u[2] * v[1]) * p[0][0] + (u[2] * v[0] - u[0] * v[2]) * p[0][1] + (u[0] * v[1] - u[1] * v[0]) * p[0][2]; } vol /= 6; }
  return [goal("Volume", t.P, { tri: F, V: vol, k })];
} });
/* Hinge: the fold between triangles 0 1 2 and 1 0 3 about edge 0-1 turned toward the rest angle (Kangaroo's, after
   Tachi's bending); PlasticHinge moves its rest angle where it is folded past the limit. */
export function hinge(g, X, I, o, M, W, rest) {
  const p = [0, 1, 2, 3].map((j) => 3 * I[o + j]), sub = (a, b) => [X[a] - X[b], X[a + 1] - X[b + 1], X[a + 2] - X[b + 2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const V01 = sub(p[1], p[0]), V02 = sub(p[2], p[0]), V03 = sub(p[3], p[0]), V21 = sub(p[1], p[2]), V31 = sub(p[1], p[3]), L2 = dot(V01, V01);
  const h = (v) => { const f = dot(v, V01) / L2; return Math.hypot(v[0] - f * V01[0], v[1] - f * V01[1], v[2] - f * V01[2]); }, H = 0.5 / (h(V02) + h(V03));
  const C0 = cr(V02, V01), C1 = cr(V01, V03);
  let now = angle(...C0, ...C1);
  if (dot(cr(C0, C1), V01) < 0) now = 2 * Math.PI - now;
  if (now > Math.PI) now -= 2 * Math.PI;
  let err = now - rest(now);
  if (Number.isNaN(err)) err = 0;
  const i0 = 1 / Math.hypot(...C0), i1 = 1 / Math.hypot(...C1), c0u = dot(V02, V01) * i0, c0v = dot(V21, V01) * i0, c1u = dot(V03, V01) * i1, c1v = dot(V31, V01) * i1, D = err * H * 0.5;
  for (let c = 0; c < 3; c++) {
    const A = C0[c] * D, B = C1[c] * D;
    M[3 * o + c] = c0v * A + c1v * B; M[3 * o + 3 + c] = c0u * A + c1u * B; M[3 * o + 6 + c] = -(c0v + c0u) * A; M[3 * o + 9 + c] = -(c1v + c1u) * B;
  }
  weightAll(W, o, 4, g.k);
  return now;
}
export const foldOf = (P) => { const X = P, I = Int32Array.of(0, 1, 2, 3), M = new Float64Array(12), W = new Float64Array(4); return hinge({ k: 0 }, X, I, 0, M, W, () => 0); };
GOALS.Hinge = { calc(g, X, I, o, M, W) { hinge(g, X, I, o, M, W, () => g.a); } };
GOALS.PlasticHinge = {
  init: (g) => ({ a: g.a }),
  calc(g, X, I, o, M, W, st) { hinge(g, X, I, o, M, W, (now) => { const err = now - st.a, over = Math.abs(err) - g.lim; if (over > 0) st.a += err > 0 ? over : -over; return st.a; }); },
};
const four = (a, b, c, d) => [a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]];
k2(T + "Goals-Mesh/Hinge", { form: E, run: ([a, b, c, d, r, k]) => { if (!a || !b || !c || !d) return [null]; const P = Float64Array.from(four(a, b, c, d)); return [goal("Hinge", P, { a: r === undefined || r === null ? foldOf(P) : r, k })]; } });
k2(T + "Goals-Mesh/PlasticHinge", { form: E, run: ([a, b, c, d, r, lim, k]) => { if (!a || !b || !c || !d) return [null]; const P = Float64Array.from(four(a, b, c, d)); return [goal("PlasticHinge", P, { a: r === undefined || r === null ? foldOf(P) : r, lim, k })]; } });
/** A mesh's edges once each, from the lower vertex to the higher, in their order (as Rhino's topology edges come). */
export function edgesOf(t) {
  const seen = new Set(), out = [];
  for (const f of t.faces) for (let k = 0; k < f.length; k++) { const a = Math.min(f[k], f[(k + 1) % f.length]), b = Math.max(f[k], f[(k + 1) % f.length]), key = a + "," + b; if (!seen.has(key)) { seen.add(key); out.push([a, b]); } }
  return out.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
}
k2(T + "Goals-Mesh/EdgeLengths", { form: E, run: ([m, f, k]) => { const t = topo(needMesh(m)); return [edgesOf(t).map(([a, b]) => { const P = vtx(t, [a, b]); return goal("Length", P, { L: lenOf(P) * f, k }); })]; } });
k2(T + "Goals-Mesh/VertexLoads", { form: E, run: ([m, s]) => { const t = topo(needMesh(m)), out = []; for (let v = 0; v < t.count; v++) out.push(goal("Load", vtx(t, [v]), { F: Float64Array.of(0, 0, s), w: 1 })); return [out]; } });
GOALS.PolygonArea = { calc(g, X, I, o, M, W) {
  const L = g.P.length / 3;
  let A2 = 0, per = 0;
  for (let i = 0; i < L; i++) { const a = 3 * I[o + i], b = 3 * I[o + (i + 1) % L]; A2 += X[a] * X[b + 1] - X[a + 1] * X[b]; per += Math.hypot(X[b] - X[a], X[b + 1] - X[a + 1], X[b + 2] - X[a + 2]); }
  const off = (g.A - 0.5 * A2) / per;
  for (let i = 0; i < L; i++) {
    const a = 3 * I[o + i], b = 3 * I[o + (i + 1) % L], ex = X[b] - X[a], ey = X[b + 1] - X[a + 1], ez = X[b + 2] - X[a + 2], l = Math.hypot(ex, ey, ez) || 1, px = off * ey / l, py = -off * ex / l, n = (i + 1) % L;
    M[3 * (o + i)] += px; M[3 * (o + i) + 1] += py; M[3 * (o + n)] += px; M[3 * (o + n) + 1] += py; W[o + i] = g.k;
  }
} };
const ring = (c) => { const P = ptsOf(c), n = P.length / 3, shut = n > 2 && P[0] === P[3 * n - 3] && P[1] === P[3 * n - 2] && P[2] === P[3 * n - 1]; return shut ? P.slice(0, 3 * n - 3) : P; };
k2(T + "Goals-Mesh/PolygonArea", { form: E, run: ([c, A, k]) => {
  if (!c) return [null];
  const P = ring(c);
  let a = A;
  if (a === undefined || a === null) { a = 0; const n = P.length / 3; for (let i = 0; i < n; i++) { const j = (i + 1) % n; a += P[3 * i] * P[3 * j + 1] - P[3 * i + 1] * P[3 * j]; } a *= 0.5; }
  return [goal("PolygonArea", P, { A: a, k })];
} });
/* CyclicQuad: a quad's corners onto one circle. Rhino 8's moves them as CoCircular does (its first steps: the best-fit
   plane, then the circle in it), not as K2Goals' source (the mean of the four circumcentres). */
GOALS.CyclicQuad = { calc: GOALS.CoCircular.calc };
k2(T + "Goals-Mesh/CyclicQuad", { form: E, run: ([m, k]) => { const t = topo(needMesh(m)); return [t.faces.filter((f) => f.length === 4).map((f) => goal("CyclicQuad", vtx(t, f), { k }))]; } });
GOALS.TangentIncircles = { calc(g, X, I, o, M, W) {
  const p = [0, 1, 2, 3].map((j) => 3 * I[o + j]), V = [0, 1, 2, 3].map((j) => [0, 1, 2].map((c) => X[p[(j + 1) % 4] + c] - X[p[j] + c])), L = V.map((v) => Math.hypot(...v));
  const s02 = L[0] + L[2], s13 = L[1] + L[3], mean = 0.5 * (s02 + s13), a = 0.5 * (s02 - mean), b = 0.5 * (s13 - mean), U = V.map((v, j) => v.map((x) => x / (L[j] || 1)));
  const Mv = [U[0].map((x) => x * a), U[1].map((x) => x * b), U[2].map((x) => x * a), U[3].map((x) => x * b)];
  for (let c = 0; c < 3; c++) { M[3 * o + c] = Mv[0][c] - Mv[3][c]; M[3 * o + 3 + c] = Mv[1][c] - Mv[0][c]; M[3 * o + 6 + c] = Mv[2][c] - Mv[1][c]; M[3 * o + 9 + c] = Mv[3][c] - Mv[2][c]; }
  weightAll(W, o, 4, g.k);
} };
k2(T + "Goals-Mesh/TangentIncircles", { form: E, run: ([m, b, k]) => { if (!MS.isMesh(m)) return [[]]; const t = topo(m); return [t.faces.filter((f) => f.length === 4).map((f) => goal("TangentIncircles", vtx(t, [f[1], f[2], f[3], f[0]]), { k }))]; } });

/* ---------- Goals-Col ---------- */
GOALS.SphereCollide = { calc(g, X, I, o, M, W) { const D = 2 * g.r; pairs(g, X, I, o, M, W, D, (d2) => 0.5 * (1 - D / Math.sqrt(d2))); } };
k2(T + "Goals-Col/SphereCollide", { form: E, run: ([ps, r, k]) => [ps && ps.length ? goal("SphereCollide", needPts(ps), { r, k }) : null] });
/* Collider (K2Goals): points as balls, lines as capsules, each of its radius (the last given for the rest), every pair
   whose boxes meet pushed apart, but the pairs IgnoreA[i] - IgnoreB[i]. */
GOALS.Collider = { calc(g, X, I, o, M, W) {
  const { line: kind, first, R } = g, n = kind.length, box = new Float64Array(6 * n), ids = [];
  for (let i = 0; i < n; i++) {
    const a = 3 * I[o + first[i]], b = kind[i] ? 3 * I[o + first[i] + 1] : a, r = R[i];
    for (let c = 0; c < 3; c++) { box[6 * i + c] = Math.min(X[a + c], X[b + c]) - r; box[6 * i + 3 + c] = Math.max(X[a + c], X[b + c]) + r; }
    ids.push(i);
  }
  ids.sort((p, q) => box[6 * p] - box[6 * q]);
  const skip = new Set(g.ignore), add = (j, v, f) => { M[3 * (o + j)] += v[0] * f; M[3 * (o + j) + 1] += v[1] * f; M[3 * (o + j) + 2] += v[2] * f; W[o + j] = g.k; };
  const pt = (j) => { const a = 3 * I[o + j]; return [X[a], X[a + 1], X[a + 2]]; };
  for (let u = 0; u < n; u++) for (let v = u + 1; v < n; v++) {
    const A = ids[u], B = ids[v];
    if (box[6 * B] >= box[6 * A + 3]) break;
    if (!(box[6 * B + 4] > box[6 * A + 1] && box[6 * B + 1] < box[6 * A + 4] && box[6 * B + 5] > box[6 * A + 2] && box[6 * B + 2] < box[6 * A + 5])) continue;
    const i0 = Math.min(A, B), i1 = Math.max(A, B);
    if (skip.has(i0 * 1048576 + i1)) continue;
    const RS = R[i0] + R[i1];
    if (!kind[i0] && !kind[i1]) {
      const p0 = pt(first[i0]), p1 = pt(first[i1]), S = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], L = Math.hypot(...S);
      if (L < RS) { const f = 0.5 * (1 - RS / L); add(first[i0], S, f); add(first[i1], S, -f); }
    } else if (kind[i0] !== kind[i1]) {
      const ln = kind[i0] ? i0 : i1, ball = kind[i0] ? i1 : i0, s0 = first[ln], s1 = first[ln] + 1, LS = pt(s0), LE = pt(s1), P0 = pt(first[ball]);
      const V0 = [LE[0] - LS[0], LE[1] - LS[1], LE[2] - LS[2]], V1 = [P0[0] - LS[0], P0[1] - LS[1], P0[2] - LS[2]], L = Math.hypot(...V0), U = V0.map((x) => x / L);
      let t = Math.min(Math.max(U[0] * V1[0] + U[1] * V1[1] + U[2] * V1[2], 0), L);
      const S = [V1[0] - U[0] * t, V1[1] - U[1] * t, V1[2] - U[2] * t], SL = Math.hypot(...S);
      if (SL < RS) { const push = S.map((x) => (0.5 * x / SL) * (RS - SL)); t /= L; add(s0, push, -(1 - t)); add(s1, push, -t); add(first[ball], push, 1); }
    } else {
      const a0 = pt(first[i0]), a1 = pt(first[i0] + 1), b0 = pt(first[i1]), b1 = pt(first[i1] + 1), u = a1.map((x, k) => x - a0[k]), w = b1.map((x, k) => x - b0[k]), q = a0.map((x, k) => x - b0[k]);
      const d = (x, y) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2], aa = d(u, u), bb = d(u, w), cc = d(w, w), dd = d(u, q), ee = d(w, q), D = aa * cc - bb * bb;
      let sN, sD = D, tN, tD = D;
      if (D < 1e-8) { sN = 0; sD = 1; tN = ee; tD = cc; }
      else { sN = bb * ee - cc * dd; tN = aa * ee - bb * dd; if (sN < 0) { sN = 0; tN = ee; tD = cc; } else if (sN > sD) { sN = sD; tN = ee + bb; tD = cc; } }
      if (tN < 0) { tN = 0; if (-dd < 0) sN = 0; else if (-dd > aa) sN = sD; else { sN = -dd; sD = aa; } }
      else if (tN > tD) { tN = tD; if (-dd + bb < 0) sN = 0; else if (-dd + bb > aa) sN = sD; else { sN = -dd + bb; sD = aa; } }
      const sc = Math.abs(sN) < 1e-8 ? 0 : sN / sD, tc = Math.abs(tN) < 1e-8 ? 0 : tN / tD, S = [0, 1, 2].map((k) => -(q[k] + sc * u[k] - tc * w[k])), SL = Math.hypot(...S), over = RS - SL;
      if (over > 0) { const push = S.map((x) => (x / SL) * over); add(first[i0], push, -(1 - sc)); add(first[i0] + 1, push, -sc); add(first[i1], push, 1 - tc); add(first[i1] + 1, push, tc); }
    }
  }
} };
k2(T + "Goals-Col/Collider", { form: E, run: ([objs, radii, ia, ib, k]) => {
  if (!objs || !objs.length) return [null];
  const P = [], kind = [], first = [];
  for (const v of objs) {
    if (v instanceof Paths) { const e = ends(v); first.push(P.length / 3); kind.push(1); P.push(...e); }
    else if (v && v.length === 3) { first.push(P.length / 3); kind.push(0); P.push(v[0], v[1], v[2]); }
  }
  const rs = radii && radii.length ? radii : [1], R = Float64Array.from(kind, (_, i) => rs[Math.min(i, rs.length - 1)]);
  const ignore = Array.from(ia || [], (a, i) => (ib && ib[i] !== undefined ? Math.min(a, ib[i]) * 1048576 + Math.max(a, ib[i]) : -1));
  return [goal("Collider", P, { line: Uint8Array.from(kind), first: Int32Array.from(first), R, ignore, k })];
} });
function inside(P, tri, x, y, z) {                                  // a closed mesh's winding round a point
  let w = 0;
  for (let k = 0; k < tri.length; k += 3) {
    const a = [P[3 * tri[k]] - x, P[3 * tri[k] + 1] - y, P[3 * tri[k] + 2] - z], b = [P[3 * tri[k + 1]] - x, P[3 * tri[k + 1] + 1] - y, P[3 * tri[k + 1] + 2] - z], c = [P[3 * tri[k + 2]] - x, P[3 * tri[k + 2] + 1] - y, P[3 * tri[k + 2] + 2] - z];
    const la = Math.hypot(...a), lb = Math.hypot(...b), lc = Math.hypot(...c), d = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
    w += 2 * Math.atan2(a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]), la * lb * lc + d(a, b) * lc + d(b, c) * la + d(c, a) * lb);
  }
  return Math.abs(w / (4 * Math.PI)) > 0.5;
}
GOALS.SolidPointCollide = { calc(g, X, I, o, M, W) {
  const q = [0, 0, 0, 0];
  for (let j = 0, n = g.P.length / 3; j < n; j++) {
    const a = 3 * I[o + j];
    if (inside(g.mP, g.tri, X[a], X[a + 1], X[a + 2]) === g.inside) continue;
    nearTri(g.mP, g.tri, X[a], X[a + 1], X[a + 2], q);
    M[3 * (o + j)] = q[0] - X[a]; M[3 * (o + j) + 1] = q[1] - X[a + 1]; M[3 * (o + j) + 2] = q[2] - X[a + 2]; W[o + j] = g.k;
  }
} };
k2(T + "Goals-Col/SolidPointCollide", { form: E, run: ([ps, m, inn, uni, k]) => [ps && ps.length && MS.isMesh(m) ? goal("SolidPointCollide", needPts(ps), { mP: Float64Array.from(m.P), tri: trisOf(m), inside: !!inn, k }) : null] });
function inCurve(C, pl, x, y, z) {                                  // a closed polyline's winding round a point, both seen in the plane
  const X = pl.slice(3, 6), Y = pl.slice(6, 9), u = (i) => (C[i] - pl[0]) * X[0] + (C[i + 1] - pl[1]) * X[1] + (C[i + 2] - pl[2]) * X[2], v = (i) => (C[i] - pl[0]) * Y[0] + (C[i + 1] - pl[1]) * Y[1] + (C[i + 2] - pl[2]) * Y[2];
  const px = (x - pl[0]) * X[0] + (y - pl[1]) * X[1] + (z - pl[2]) * X[2], py = (x - pl[0]) * Y[0] + (y - pl[1]) * Y[1] + (z - pl[2]) * Y[2];
  let c = false;
  for (let i = 0, n = C.length / 3, j = n - 1; i < n; j = i++) { const yi = v(3 * i), yj = v(3 * j); if ((yi > py) !== (yj > py) && px < (u(3 * j) - u(3 * i)) * (py - yi) / (yj - yi) + u(3 * i)) c = !c; }
  return c;
}
GOALS.CurvePointCollide = { calc(g, X, I, o, M, W) {
  const q = [0, 0, 0];
  for (let j = 0, n = g.P.length / 3; j < n; j++) {
    const a = 3 * I[o + j];
    if (inCurve(g.C, g.pl, X[a], X[a + 1], X[a + 2]) !== g.inside) continue;
    nearSeg(g.C, X[a], X[a + 1], X[a + 2], q);
    M[3 * (o + j)] = q[0] - X[a]; M[3 * (o + j) + 1] = q[1] - X[a + 1]; M[3 * (o + j) + 2] = q[2] - X[a + 2]; W[o + j] = g.k;
  }
} };
k2(T + "Goals-Col/CurvePointCollide", { form: E, run: ([ps, c, pl, inn, k]) => [ps && ps.length && c ? goal("CurvePointCollide", needPts(ps), { C: ptsOf(c), pl: Float64Array.from(pl), inside: !inn, k }) : null] });
