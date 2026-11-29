/* motus · Nodes: Kangaroo2's goals on particles that turn (Goals-6dof). Kangaroo's source for them is not published:
   the rules are read from Rhino's answers (tests/gh_parity/extra_cases_k2b.py, the StepSolver probes).

   A particle such a goal acts on has an orientation (sys.R, a rotation, 9 numbers a particle, rows first) besides its
   place; the first goal that gives it a plane gives it its orientation, the others keep their plane relative to it.
   Every iteration, as with places: the orientation at y is the last one turned on by its angular speed (sys.RV);
   each goal wants a turn of it (a rotation vector) with a weight, into sys.TS / sys.TWS; the particle turns by the
   weighted mean of the turns, and its angular speed takes the turn as a speed takes a move (0.9 where they are
   against each other, nothing where there is no turn; with momentum, the turn over the weights and 1).

   Read from the probes and agreeing with them:
     RigidBody / RigidPointSet  a particle at the body's centre (its plane's origin; else the mesh's centre as Rhino's
       volume measure gives it, open or closed; the points' mean) and its points, each a particle. Each point is moved a
       quarter of the way to where the body holds it, with the body's Strength; the body a quarter of the points' mean
       way back, and turned by half of sum (r x q) / (n sum |r| |q|), r where the body holds a point (from its centre),
       q where the point is. A body without points still has its say (weight) in its place and turn.
     Support  a plane's particle held at a target plane: moved all the way (along the target's axes held), turned by
       half the sum of each axis's turn onto the target's (about the axes held); those not held: nothing, with weight.
     Concentric  two bodies' axes onto one line: each a quarter of the way along the lines' common perpendicular, and
       turned by a quarter of (its axis x the other).
     AlignFaces  a face on each body into one plane, normals the same way (Flip: against each other): each turned by a
       quarter of (its normal x the other), and moved a quarter of the gap along the mean normal.
   Their aims only (rules not learnt; known_k2b.json): SolidPlaneCollide, RigidBodyCollide (a contact pushes as a
   rigid body takes its points), Beam. */
import { GOALS, SIX, goal, k2 } from "./kangaroo_core.js";
import * as MS from "../core/mesh.js";
import { Paths } from "../core/paths.js";

/* ---------- rotations: 9 numbers, rows first ---------- */
/** the rotation by the rotation vector (x, y, z) (its length the angle) into o at a */
function rotv(x, y, z, o, a) {
  const t = Math.hypot(x, y, z);
  if (t < 1e-300) { o[a] = o[a + 4] = o[a + 8] = 1; o[a + 1] = o[a + 2] = o[a + 3] = o[a + 5] = o[a + 6] = o[a + 7] = 0; return; }
  x /= t; y /= t; z /= t;
  const c = Math.cos(t), s = Math.sin(t), C = 1 - c;
  o[a] = c + x * x * C; o[a + 1] = x * y * C - z * s; o[a + 2] = x * z * C + y * s;
  o[a + 3] = y * x * C + z * s; o[a + 4] = c + y * y * C; o[a + 5] = y * z * C - x * s;
  o[a + 6] = z * x * C - y * s; o[a + 7] = z * y * C + x * s; o[a + 8] = c + z * z * C;
}
/** A B into o at c (A at a, B at b; o not A or B) */
function mulR(A, a, B, b, o, c) {
  for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) o[c + 3 * r + k] = A[a + 3 * r] * B[b + k] + A[a + 3 * r + 1] * B[b + 3 + k] + A[a + 3 * r + 2] * B[b + 6 + k];
}
/** A B^T into o */
function mulRT(A, a, B, b, o, c) {
  for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) o[c + 3 * r + k] = A[a + 3 * r] * B[b + 3 * k] + A[a + 3 * r + 1] * B[b + 3 * k + 1] + A[a + 3 * r + 2] * B[b + 3 * k + 2];
}
/** A^T B into o */
function tmulR(A, a, B, b, o, c) {
  for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) o[c + 3 * r + k] = A[a + r] * B[b + k] + A[a + 3 + r] * B[b + 3 + k] + A[a + 6 + r] * B[b + 6 + k];
}
/** the rotation vector of the rotation R at a (its axis, as long as its angle) into v at b */
function logR(R, a, v, b) {
  const tr = R[a] + R[a + 4] + R[a + 8];
  let w, x, y, z;                                                 // as a unit quaternion first: no trouble near a half turn
  if (tr > 0) { const s = 2 * Math.sqrt(tr + 1); w = s / 4; x = (R[a + 7] - R[a + 5]) / s; y = (R[a + 2] - R[a + 6]) / s; z = (R[a + 3] - R[a + 1]) / s; }
  else if (R[a] > R[a + 4] && R[a] > R[a + 8]) { const s = 2 * Math.sqrt(1 + R[a] - R[a + 4] - R[a + 8]); w = (R[a + 7] - R[a + 5]) / s; x = s / 4; y = (R[a + 1] + R[a + 3]) / s; z = (R[a + 2] + R[a + 6]) / s; }
  else if (R[a + 4] > R[a + 8]) { const s = 2 * Math.sqrt(1 + R[a + 4] - R[a] - R[a + 8]); w = (R[a + 2] - R[a + 6]) / s; x = (R[a + 1] + R[a + 3]) / s; y = s / 4; z = (R[a + 5] + R[a + 7]) / s; }
  else { const s = 2 * Math.sqrt(1 + R[a + 8] - R[a] - R[a + 4]); w = (R[a + 3] - R[a + 1]) / s; x = (R[a + 2] + R[a + 6]) / s; y = (R[a + 5] + R[a + 7]) / s; z = s / 4; }
  if (w < 0) { w = -w; x = -x; y = -y; z = -z; }
  const l = Math.hypot(x, y, z), f = l > 1e-300 ? (2 * Math.atan2(l, w)) / l : 2;
  v[b] = x * f; v[b + 1] = y * f; v[b + 2] = z * f;
}
const tmp = new Float64Array(18);
/** a plane (o, x, y) as its rotation: its x, y and normal the columns */
export function frameOf(p) {
  const lx = Math.hypot(p[3], p[4], p[5]) || 1, x0 = p[3] / lx, x1 = p[4] / lx, x2 = p[5] / lx;
  let y0 = p[6], y1 = p[7], y2 = p[8];
  const d = y0 * x0 + y1 * x1 + y2 * x2; y0 -= d * x0; y1 -= d * x1; y2 -= d * x2;
  const ly = Math.hypot(y0, y1, y2) || 1; y0 /= ly; y1 /= ly; y2 /= ly;
  return Float64Array.of(x0, y0, x1 * y2 - x2 * y1, x1, y1, x2 * y0 - x0 * y2, x2, y2, x0 * y1 - x1 * y0);
}
/** the frame F (a rotation) given to particle i: its orientation if it has none yet; F relative to its orientation */
function frameAt(sys, i, F) {
  if (!sys.R0[i]) { sys.R.set(F, 9 * i); sys.RY.set(F, 9 * i); sys.R0[i] = 1; }
  const o = new Float64Array(9);
  tmulR(sys.R, 9 * i, F, 0, o, 0);
  return o;
}
/** v (3 at k) taken into particle i's own frame: R^T v */
const intoFrame = (R, a, x, y, z) => [R[a] * x + R[a + 3] * y + R[a + 6] * z, R[a + 1] * x + R[a + 4] * y + R[a + 7] * z, R[a + 2] * x + R[a + 5] * y + R[a + 8] * z];

/* ---------- the system's turning (kangaroo_core.js asks) ---------- */
SIX.predict = (sys, d) => {
  const { R, RY, RV, N } = sys;
  for (let i = 0; i < N; i++) {
    const a = 3 * i;
    if (RV[a] === 0 && RV[a + 1] === 0 && RV[a + 2] === 0) { for (let k = 0; k < 9; k++) RY[9 * i + k] = R[9 * i + k]; continue; }
    rotv(d * RV[a], d * RV[a + 1], d * RV[a + 2], tmp, 0); mulR(tmp, 0, R, 9 * i, RY, 9 * i);
  }
};
SIX.turn = (sys, momentum) => {
  const { R, RY, RV, TS, TWS, N } = sys;
  let e = 0;
  for (let i = 0; i < N; i++) {
    const a = 3 * i, b = 9 * i;
    if (momentum === false) {
      const ws = TWS[i];
      if (ws === 0) { for (let k = 0; k < 9; k++) R[b + k] = RY[b + k]; RV[a] = RV[a + 1] = RV[a + 2] = 0; continue; }
      const tx = TS[a] / ws, ty = TS[a + 1] / ws, tz = TS[a + 2] / ws;
      rotv(tx, ty, tz, tmp, 0); mulR(tmp, 0, RY, b, R, b);
      let vx = RV[a] + tx, vy = RV[a + 1] + ty, vz = RV[a + 2] + tz;
      const dot = tx * vx + ty * vy + tz * vz;
      if (dot < 0) { vx *= 0.9; vy *= 0.9; vz *= 0.9; } else if (dot === 0) vx = vy = vz = 0;
      RV[a] = vx; RV[a + 1] = vy; RV[a + 2] = vz;
    } else {
      const ws = TWS[i] + 1;
      rotv(TS[a] / ws, TS[a + 1] / ws, TS[a + 2] / ws, tmp, 0); mulR(tmp, 0, RY, b, tmp, 9);
      mulRT(tmp, 9, R, b, tmp, 0); logR(tmp, 0, RV, a);           // the speed: how far it turned this iteration
      for (let k = 0; k < 9; k++) R[b + k] = tmp[9 + k];
    }
  }
  return e;
};

/* ---------- rigid bodies ---------- */
const plane9 = (o, F) => Float64Array.of(o[0], o[1], o[2], F[0], F[3], F[6], F[1], F[4], F[7]);
const WORLD = Float64Array.of(1, 0, 0, 0, 1, 0, 0, 0, 1);
/* P: the centre then the points; F its frame; m: a mesh drawn with it (O), or none */
GOALS.RigidBody = {
  six: true,
  init(g, sys, o) {
    const i = sys.I[o], n = g.P.length / 3, R = sys.R, b = 9 * i, P = g.P;
    frameAt(sys, i, g.F);
    const r = new Float64Array(3 * n);                              // where the body holds each point, in the particle's frame
    for (let j = 1; j < n; j++) r.set(intoFrame(R, b, P[3 * j] - P[0], P[3 * j + 1] - P[1], P[3 * j + 2] - P[2]), 3 * j);
    let m = null;
    if (g.mesh) { const V = g.mesh.P; m = new Float64Array(V.length); for (let v = 0; v < V.length; v += 3) m.set(intoFrame(R, b, V[v] - P[0], V[v + 1] - P[1], V[v + 2] - P[2]), v); }
    return { r, m };
  },
  calc(g, X, I, o, M, W, st, sys) {
    const n = g.P.length / 3 - 1, c = I[o], a = 3 * c, b = 9 * c, RY = sys.RY, r = st.r, k = g.k;
    const yx = X[a], yy = X[a + 1], yz = X[a + 2];
    let bx = 0, by = 0, bz = 0, tx = 0, ty = 0, tz = 0, s = 0;
    for (let j = 1; j <= n; j++) {
      const p = 3 * I[o + j], lx = r[3 * j], ly = r[3 * j + 1], lz = r[3 * j + 2];
      const rx = RY[b] * lx + RY[b + 1] * ly + RY[b + 2] * lz, ry = RY[b + 3] * lx + RY[b + 4] * ly + RY[b + 5] * lz, rz = RY[b + 6] * lx + RY[b + 7] * ly + RY[b + 8] * lz;
      const qx = X[p] - yx, qy = X[p + 1] - yy, qz = X[p + 2] - yz, dx = rx - qx, dy = ry - qy, dz = rz - qz;
      M[3 * (o + j)] = 0.25 * dx; M[3 * (o + j) + 1] = 0.25 * dy; M[3 * (o + j) + 2] = 0.25 * dz; W[o + j] = k;
      bx -= dx; by -= dy; bz -= dz;
      tx += ry * qz - rz * qy; ty += rz * qx - rx * qz; tz += rx * qy - ry * qx; s += Math.hypot(rx, ry, rz) * Math.hypot(qx, qy, qz);
    }
    const f = n ? 0.25 / n : 0;
    M[3 * o] = bx * f; M[3 * o + 1] = by * f; M[3 * o + 2] = bz * f; W[o] = k;
    const t = s > 0 ? (0.5 / (n * s)) * k : 0;
    sys.TS[a] += tx * t; sys.TS[a + 1] += ty * t; sys.TS[a + 2] += tz * t; sys.TWS[c] += k;
  },
  out(g, X, I, o, st, sys) {
    const c = I[o], a = 3 * c, b = 9 * c, R = sys.R, held = (l, v) => [X[a] + R[b] * l[v] + R[b + 1] * l[v + 1] + R[b + 2] * l[v + 2], X[a + 1] + R[b + 3] * l[v] + R[b + 4] * l[v + 1] + R[b + 5] * l[v + 2], X[a + 2] + R[b + 6] * l[v] + R[b + 7] * l[v + 1] + R[b + 8] * l[v + 2]];
    if (st.m) { const P = new Float32Array(st.m.length); for (let v = 0; v < P.length; v += 3) P.set(held(st.m, v), v); return MS.moved(g.mesh, P); }
    const n = g.P.length / 3 - 1, P = new Float32Array(3 * n);        // a point set: its points where the body holds them
    for (let j = 1; j <= n; j++) P.set(held(st.r, 3 * j), 3 * (j - 1));
    return new Paths(P, Uint32Array.of(0, n));
  },
};
const num = (k, d) => (typeof k === "number" && Number.isFinite(k) ? k : d);
const ptList = (l) => (l || []).filter((p) => p && p.length >= 3).flatMap((p) => [p[0], p[1], p[2]]);
function body(centre, F, pts, k, mesh) {
  const P = [centre[0], centre[1], centre[2], ...pts];
  return [goal("RigidBody", P, { F, k: num(k, 10), mesh: mesh || null }), plane9(centre, F)];
}
/* a mesh's centre as Rhino's volume measure gives it, open or closed: tetrahedra from its bounding box's middle to
   each triangle, a quad cut along its shorter diagonal; none (a flat mesh): its area's centre */
function centreOf(m) {
  const P = m.P, b = MS.bounds(m), o = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], at = (i) => [P[3 * i] - o[0], P[3 * i + 1] - o[1], P[3 * i + 2] - o[2]];
  let V = 0, cx = 0, cy = 0, cz = 0;
  const tet = (a, c, d) => { const [ax, ay, az] = at(a), [bx, by, bz] = at(c), [x, y, z] = at(d), v = (ax * (by * z - bz * y) - ay * (bx * z - bz * x) + az * (bx * y - by * x)) / 6; V += v; cx += v * (ax + bx + x) / 4; cy += v * (ay + by + y) / 4; cz += v * (az + bz + z) / 4; };
  const d2 = (i, j) => (P[3 * i] - P[3 * j]) ** 2 + (P[3 * i + 1] - P[3 * j + 1]) ** 2 + (P[3 * i + 2] - P[3 * j + 2]) ** 2;
  for (const f of MS.faces(m)) {
    if (f.length === 4 && d2(f[1], f[3]) < d2(f[0], f[2])) { tet(f[0], f[1], f[3]); tet(f[1], f[2], f[3]); }
    else for (let k = 1; k + 1 < f.length; k++) tet(f[0], f[k], f[k + 1]);
  }
  return Math.abs(V) > 1e-12 ? [o[0] + cx / V, o[1] + cy / V, o[2] + cz / V] : MS.area(m).centre;
}
k2("Kangaroo2/Goals-6dof/RigidBody", { form: "each", run: ([m, pl, pts, k]) => {
  if (!MS.isMesh(m)) throw new Error("Part must be a mesh");
  const c = pl ? [pl[0], pl[1], pl[2]] : MS.vertices(m) ? centreOf(m) : null;
  if (!c) throw new Error("Part has no faces");
  return body(c, pl ? frameOf(pl) : WORLD, ptList(pts), k, m);
} });
k2("Kangaroo2/Goals-6dof/RigidPointSet", { form: "each", run: ([pts, pl, k]) => {
  const P = ptList(pts), n = P.length / 3;
  if (!n) throw new Error("Points has no points");
  const c = pl ? [pl[0], pl[1], pl[2]] : [0, 1, 2].map((d) => { let s = 0; for (let j = 0; j < n; j++) s += P[3 * j + d]; return s / n; });
  return body(c, pl ? frameOf(pl) : WORLD, P, k, null);
} });

/* ---------- Support: a plane held at a target, in place (X, Y, Z along the target's axes) and turn (XX, YY, ZZ about them) ---------- */
GOALS.Support = {
  six: true,
  init(g, sys, o) { return { rel: frameAt(sys, sys.I[o], g.F) }; },
  calc(g, X, I, o, M, W, st, sys) {
    const i = I[o], a = 3 * i, T = g.T, Tm = g.TF, h = g.hold, k = g.k;
    let dx = T[0] - X[a], dy = T[1] - X[a + 1], dz = T[2] - X[a + 2];
    if (!(h[0] && h[1] && h[2])) {                                   // along the target's axes, those not held left out
      const u = [Tm[0] * dx + Tm[3] * dy + Tm[6] * dz, Tm[1] * dx + Tm[4] * dy + Tm[7] * dz, Tm[2] * dx + Tm[5] * dy + Tm[8] * dz].map((v, c) => (h[c] ? v : 0));
      dx = Tm[0] * u[0] + Tm[1] * u[1] + Tm[2] * u[2]; dy = Tm[3] * u[0] + Tm[4] * u[1] + Tm[5] * u[2]; dz = Tm[6] * u[0] + Tm[7] * u[1] + Tm[8] * u[2];
    }
    M[3 * o] = dx; M[3 * o + 1] = dy; M[3 * o + 2] = dz; W[o] = k;
    mulR(sys.RY, 9 * i, st.rel, 0, tmp, 0);                        // the plane as it is (RY rel); the turn: half the sum of each axis's turn onto the target's
    let wx = 0, wy = 0, wz = 0;
    for (let c = 0; c < 3; c++) {
      const ax = tmp[c], ay = tmp[3 + c], az = tmp[6 + c], bx = Tm[c], by = Tm[3 + c], bz = Tm[6 + c];
      const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx, l = Math.hypot(cx, cy, cz);
      if (l > 1e-300) { const f = Math.atan2(l, ax * bx + ay * by + az * bz) / (2 * l); wx += cx * f; wy += cy * f; wz += cz * f; }
    }
    if (!(h[3] && h[4] && h[5])) {
      const u = [Tm[0] * wx + Tm[3] * wy + Tm[6] * wz, Tm[1] * wx + Tm[4] * wy + Tm[7] * wz, Tm[2] * wx + Tm[5] * wy + Tm[8] * wz].map((x, c) => (h[3 + c] ? x : 0));
      wx = Tm[0] * u[0] + Tm[1] * u[1] + Tm[2] * u[2]; wy = Tm[3] * u[0] + Tm[4] * u[1] + Tm[5] * u[2]; wz = Tm[6] * u[0] + Tm[7] * u[1] + Tm[8] * u[2];
    }
    sys.TS[a] += wx * k; sys.TS[a + 1] += wy * k; sys.TS[a + 2] += wz * k; sys.TWS[i] += k;
  },
};
const on = (b, d = true) => (b === undefined || b === null ? d : !!b);
k2("Kangaroo2/Goals-6dof/Support", { form: "each", run: ([fr, tg, x, y, z, xx, yy, zz, k]) => {
  if (!fr) throw new Error("Frame is missing");
  const t = tg || fr;
  return [goal("Support", [fr[0], fr[1], fr[2]], { F: frameOf(fr), T: Float64Array.of(t[0], t[1], t[2]), TF: frameOf(t), hold: [x, y, z, xx, yy, zz].map((b) => on(b)), k: num(k, 100) })];
} });

/* ---------- helpers for goals that hold geometry on a body ---------- */
/** x (world, at the start) in particle i's own frame, from where it is */
const localOf = (sys, i, x, y, z) => intoFrame(sys.R, 9 * i, x - sys.X[3 * i], y - sys.X[3 * i + 1], z - sys.X[3 * i + 2]);
/** a direction in particle i's own frame */
const localDir = (sys, i, x, y, z) => intoFrame(sys.R, 9 * i, x, y, z);
/** a local direction or point (l at k) where particle i holds it, by the orientation R (sys.RY while solving) */
const worldDir = (R, i, l, k = 0) => { const b = 9 * i; return [R[b] * l[k] + R[b + 1] * l[k + 1] + R[b + 2] * l[k + 2], R[b + 3] * l[k] + R[b + 4] * l[k + 1] + R[b + 5] * l[k + 2], R[b + 6] * l[k] + R[b + 7] * l[k + 1] + R[b + 8] * l[k + 2]]; };
const worldAt = (X, R, i, l, k = 0) => { const d = worldDir(R, i, l, k); return [X[3 * i] + d[0], X[3 * i + 1] + d[1], X[3 * i + 2] + d[2]]; };
const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/* a move (m, weight k) for the goal's j-th point; a turn (t, weight k) for particle i */
const moveJ = (M, W, j, m, k) => { M[3 * j] = m[0]; M[3 * j + 1] = m[1]; M[3 * j + 2] = m[2]; W[j] = k; };
const turnI = (sys, i, t, k) => { sys.TS[3 * i] += t[0] * k; sys.TS[3 * i + 1] += t[1] * k; sys.TS[3 * i + 2] += t[2] * k; sys.TWS[i] += k; };
const pairInit = (g, sys, o) => { frameAt(sys, sys.I[o], g.FA); frameAt(sys, sys.I[o + 1], g.FB); return [sys.I[o], sys.I[o + 1]]; };
const origin = (p) => [p[0], p[1], p[2]];
const normalOf = (p) => { const F = frameOf(p); return [F[2], F[5], F[8]]; };
const needPlane = (p, what) => { if (!p || p.length < 9) throw new Error(what + " is missing"); return p; };
const endsOf = (c) => { if (!c) return null; const P = c instanceof Paths ? c.P.subarray(3 * c.start[0], 3 * c.start[1]) : c, n = P.length / 3; return n >= 2 ? [[P[0], P[1], P[2]], [P[3 * n - 3], P[3 * n - 2], P[3 * n - 1]]] : null; };

/* ---------- Concentric: two bodies' axes onto one line. Each body a quarter of the way along the lines' common
   perpendicular, and turned by a quarter of (its axis x the other axis) (Flip: that one reversed), Strength ---------- */
GOALS.Concentric = {
  six: true,
  init(g, sys, o) {
    const [a, b] = pairInit(g, sys, o), A = g.axes;
    return { pa: localOf(sys, a, ...A[0]), da: localDir(sys, a, ...unit([A[1][0] - A[0][0], A[1][1] - A[0][1], A[1][2] - A[0][2]])),
      pb: localOf(sys, b, ...A[2]), db: localDir(sys, b, ...unit([A[3][0] - A[2][0], A[3][1] - A[2][1], A[3][2] - A[2][2]])) };
  },
  calc(g, X, I, o, M, W, st, sys) {
    const a = I[o], b = I[o + 1], R = sys.RY, k = g.k, p1 = worldAt(X, R, a, st.pa), d1 = worldDir(R, a, st.da), p2 = worldAt(X, R, b, st.pb), d2 = worldDir(R, b, st.db);
    const w = [p1[0] - p2[0], p1[1] - p2[1], p1[2] - p2[2]], e = dt(d1, d2), den = 1 - e * e, f = dt(d1, w), h = dt(d2, w);
    const s = den > 1e-12 ? (e * h - f) / den : -f, t = den > 1e-12 ? (h - e * f) / den : 0;           // the nearest points: p1 + s d1, p2 + t d2
    const gap = [p1[0] + s * d1[0] - p2[0] - t * d2[0], p1[1] + s * d1[1] - p2[1] - t * d2[1], p1[2] + s * d1[2] - p2[2] - t * d2[2]];
    moveJ(M, W, o, gap.map((v) => -0.25 * v), k); moveJ(M, W, o + 1, gap.map((v) => 0.25 * v), k);
    const s1 = g.flip ? -0.25 : 0.25;
    turnI(sys, a, cr(d1, d2).map((v) => s1 * v), k); turnI(sys, b, cr(d2, d1).map((v) => s1 * v), k);
  },
};
k2("Kangaroo2/Goals-6dof/Concentric", { form: "each", run: ([pa, pb, la, lb, flip, k]) => {
  needPlane(pa, "PlaneA"); needPlane(pb, "PlaneB");
  const A = endsOf(la), B = endsOf(lb);
  if (!A || !B) throw new Error("An axis is missing");
  return [goal("Concentric", [...origin(pa), ...origin(pb)], { FA: frameOf(pa), FB: frameOf(pb), axes: [A[0], A[1], B[0], B[1]], flip: !!flip, k: num(k, 1) })];
} });

/* ---------- AlignFaces: a face plane on each body made one plane, the normals the same way (Flip: against each
   other). Each turned by a quarter of (its normal x the other normal); each moved a quarter of the way across the
   gap between the planes, along their mean normal, Strength ---------- */
GOALS.AlignFaces = {
  six: true,
  init(g, sys, o) {
    const [a, b] = pairInit(g, sys, o), [fa, fb] = g.faces, na = normalOf(fa), nb = normalOf(fb);
    return { oa: localOf(sys, a, fa[0], fa[1], fa[2]), na: localDir(sys, a, ...na), ob: localOf(sys, b, fb[0], fb[1], fb[2]), nb: localDir(sys, b, ...nb) };
  },
  calc(g, X, I, o, M, W, st, sys) {
    const a = I[o], b = I[o + 1], R = sys.RY, k = g.k, s1 = g.flip ? -1 : 1;
    const oa = worldAt(X, R, a, st.oa), na = worldDir(R, a, st.na), ob = worldAt(X, R, b, st.ob), nb = worldDir(R, b, st.nb).map((v) => v * s1);
    const n = unit([na[0] + nb[0], na[1] + nb[1], na[2] + nb[2]]), gap = dt([oa[0] - ob[0], oa[1] - ob[1], oa[2] - ob[2]], n);
    moveJ(M, W, o, n.map((v) => -0.25 * gap * v), k); moveJ(M, W, o + 1, n.map((v) => 0.25 * gap * v), k);
    turnI(sys, a, cr(na, nb).map((v) => 0.25 * v), k); turnI(sys, b, cr(nb, na).map((v) => 0.25 * v), k);
  },
};
k2("Kangaroo2/Goals-6dof/AlignFaces", { form: "each", run: ([pa, pb, fa, fb, flip, k]) => {
  [pa, pb, fa, fb].forEach((p, j) => needPlane(p, ["PlaneA", "PlaneB", "FaceA", "FaceB"][j]));
  return [goal("AlignFaces", [...origin(pa), ...origin(pb)], { FA: frameOf(pa), FB: frameOf(pb), faces: [fa, fb], flip: !!flip, k: num(k, 1) })];
} });

/* the vertices of a mesh in particle i's frame */
const localMesh = (sys, i, m) => { const P = m.P, l = new Float64Array(P.length); for (let v = 0; v < P.length; v += 3) l.set(localOf(sys, i, P[v], P[v + 1], P[v + 2]), v); return l; };
/* pushes on a body at points (from its centre: r) by moves m: the body moved by their mean and turned by half of
   sum (r x (r + m)) / (n sum |r| |r + m|), as a rigid body takes its points (above) */
function push(sys, M, W, j, i, rs, ms, k) {
  const n = rs.length;
  if (!n) { moveJ(M, W, j, [0, 0, 0], 0); return; }               // not touching: no say at all
  let mx = 0, my = 0, mz = 0, t = [0, 0, 0], s = 0;
  for (let q = 0; q < n; q++) {
    const r = rs[q], m = ms[q], p = [r[0] + m[0], r[1] + m[1], r[2] + m[2]], c = cr(r, p);
    mx += m[0]; my += m[1]; mz += m[2]; t = [t[0] + c[0], t[1] + c[1], t[2] + c[2]]; s += Math.hypot(...r) * Math.hypot(...p);
  }
  moveJ(M, W, j, [mx / n, my / n, mz / n], k);
  turnI(sys, i, s > 0 ? t.map((v) => (0.5 * v) / (n * s)) : [0, 0, 0], k);
}

/* ---------- SolidPlaneCollide: a body's mesh kept on the side the plane's normal faces: the vertices through it
   pushed back onto it ---------- */
GOALS.SolidPlaneCollide = {
  six: true,
  init(g, sys, o) { const i = sys.I[o]; frameAt(sys, i, g.F); return { v: localMesh(sys, i, g.mesh) }; },
  calc(g, X, I, o, M, W, st, sys) {
    const i = I[o], R = sys.RY, c = g.C, n = g.n, rs = [], ms = [];
    for (let v = 0; v < st.v.length; v += 3) {
      const r = worldDir(R, i, st.v, v), d = (X[3 * i] + r[0] - c[0]) * n[0] + (X[3 * i + 1] + r[1] - c[1]) * n[1] + (X[3 * i + 2] + r[2] - c[2]) * n[2];
      if (d < 0) { rs.push(r); ms.push([-d * n[0], -d * n[1], -d * n[2]]); }
    }
    push(sys, M, W, o, i, rs, ms, g.k);
  },
};
k2("Kangaroo2/Goals-6dof/SolidPlaneCollide", { form: "each", run: ([m, sp, cp, k]) => {
  if (!MS.isMesh(m)) throw new Error("Solid must be a mesh");
  needPlane(sp, "SolidPlane");
  const c = cp || [0, 0, 0, 1, 0, 0, 0, 1, 0];
  return [goal("SolidPlaneCollide", origin(sp), { F: frameOf(sp), mesh: m, C: origin(c), n: normalOf(c), k: num(k, 1) })];
} });

/* ---------- RigidBodyCollide: two bodies' meshes (taken as convex) kept apart: each vertex inside the other mesh's
   face planes pushed out through the nearest, half of it, the other body pushed back as much ---------- */
const facePlanes = (sys, i, m) => {
  const N = MS.faceNormals(m), F = MS.faces(m), P = m.P;
  return F.map((f, q) => [localOf(sys, i, P[3 * f[0]], P[3 * f[0] + 1], P[3 * f[0] + 2]), localDir(sys, i, ...unit([N[3 * q], N[3 * q + 1], N[3 * q + 2]]))]);
};
GOALS.RigidBodyCollide = {
  six: true,
  init(g, sys, o) {
    const [a, b] = pairInit(g, sys, o);
    return { va: localMesh(sys, a, g.ma), vb: localMesh(sys, b, g.mb), fa: facePlanes(sys, a, g.ma), fb: facePlanes(sys, b, g.mb) };
  },
  calc(g, X, I, o, M, W, st, sys) {
    const a = I[o], b = I[o + 1], R = sys.RY, A = [[], []], B = [[], []];
    const into = (vs, i, fs, j, mine, theirs) => {                    // the vertices vs of body i against body j's faces
      const planes = fs.map(([p, n]) => [worldAt(X, R, j, p), worldDir(R, j, n)]);
      for (let v = 0; v < vs.length; v += 3) {
        const x = worldAt(X, R, i, vs, v);
        let best = Infinity, bn = null;
        for (const [p, n] of planes) { const d = dt([x[0] - p[0], x[1] - p[1], x[2] - p[2]], n); if (d >= 0) { bn = null; break; } if (-d < best) { best = -d; bn = n; } }
        if (!bn) continue;
        const m = bn.map((c) => 0.5 * best * c);
        mine[0].push([x[0] - X[3 * i], x[1] - X[3 * i + 1], x[2] - X[3 * i + 2]]); mine[1].push(m);
        theirs[0].push([x[0] - X[3 * j], x[1] - X[3 * j + 1], x[2] - X[3 * j + 2]]); theirs[1].push(m.map((c) => -c));
      }
    };
    into(st.va, a, st.fb, b, A, B); into(st.vb, b, st.fa, a, B, A);
    push(sys, M, W, o, a, A[0], A[1], g.k); push(sys, M, W, o + 1, b, B[0], B[1], g.k);
  },
};
k2("Kangaroo2/Goals-6dof/RigidBodyCollide", { form: "each", run: ([ma, mb, pa, pb, k]) => {
  if (!MS.isMesh(ma) || !MS.isMesh(mb)) throw new Error("MeshA and MeshB must be meshes");
  needPlane(pa, "PlaneA"); needPlane(pb, "PlaneB");
  return [goal("RigidBodyCollide", [...origin(pa), ...origin(pb)], { FA: frameOf(pa), FB: frameOf(pb), ma, mb, k: num(k, 1) })];
} });

/* ---------- Beam: an elastic beam between two frames (or the nodes they are fixed to), along the frames' z.
   Stretch: the ends a quarter of the way back to the length it had (E A); bending: the ends moved across the chord
   by a quarter of its length times the frames' z off it (Iy across the frames' x, Ix across their y), the frames
   turned a quarter of the way onto the chord; twist: their x turned toward each other about it (GJ) ---------- */
GOALS.Beam = {
  six: true,
  init(g, sys, o) {
    const a = sys.I[o], b = sys.I[o + 1], X = sys.X;
    frameAt(sys, a, g.NA || g.FA); frameAt(sys, b, g.NB || g.FB);
    const rel = (i, F) => { const r = new Float64Array(9); tmulR(sys.R, 9 * i, F, 0, r, 0); return r; };
    return { ra: rel(a, g.FA), rb: rel(b, g.FB), L: Math.hypot(X[3 * b] - X[3 * a], X[3 * b + 1] - X[3 * a + 1], X[3 * b + 2] - X[3 * a + 2]) };
  },
  calc(g, X, I, o, M, W, st, sys) {
    const a = I[o], b = I[o + 1], R = sys.RY, { E, A, Ix, Iy, GJ } = g, big = Math.max(A, Ix, Iy), turn = Math.max(Ix, Iy, GJ);
    mulR(R, 9 * a, st.ra, 0, tmp, 0); mulR(R, 9 * b, st.rb, 0, tmp, 9);
    const col = (k, c) => [tmp[k + c], tmp[k + 3 + c], tmp[k + 6 + c]], ax = col(0, 0), ay = col(0, 1), az = col(0, 2), bx = col(9, 0), by = col(9, 1), bz = col(9, 2);
    const c = [X[3 * b] - X[3 * a], X[3 * b + 1] - X[3 * a + 1], X[3 * b + 2] - X[3 * a + 2]], l = Math.hypot(...c) || 1e-12, u = c.map((v) => v / l);
    const off = (z) => { const d = dt(z, u); return [z[0] - d * u[0], z[1] - d * u[1], z[2] - d * u[2]]; };
    const za = off(az), zb = off(bz), mean = [0, 1, 2].map((k) => (za[k] + zb[k]) / 2), xm = unit([ax[0] + bx[0], ax[1] + bx[1], ax[2] + bx[2]]), ym = unit([ay[0] + by[0], ay[1] + by[1], ay[2] + by[2]]);
    const sx = (dt(mean, xm) * Iy) / big, sy = (dt(mean, ym) * Ix) / big, s0 = ((st.L - l) * A) / big;
    const m = [0, 1, 2].map((k) => 0.25 * (s0 * u[k] + l * (sx * xm[k] + sy * ym[k])));
    moveJ(M, W, o, m.map((v) => -v), E * big); moveJ(M, W, o + 1, m, E * big);
    const xa = off(ax), xb = off(bx), tw = (Math.atan2(dt(cr(xa, xb), u), dt(xa, xb)) * 0.25 * GJ) / turn;
    turnI(sys, a, cr(az, u).map((v, k) => 0.25 * v + tw * u[k]), E * turn); turnI(sys, b, cr(bz, u).map((v, k) => 0.25 * v - tw * u[k]), E * turn);
  },
  out(g, X, I, o) { const a = 3 * I[o], b = 3 * I[o + 1]; return new Paths(Float32Array.of(X[a], X[a + 1], X[a + 2], X[b], X[b + 1], X[b + 2]), Uint32Array.of(0, 2)); },
};
k2("Kangaroo2/Goals-6dof/Beam", { form: "each", run: ([fa, fb, na, nb, E, A, Ix, Iy, GJ]) => {
  needPlane(fa, "StartFrame"); needPlane(fb, "EndFrame");
  const at = (n, f) => origin(n || f);
  return [goal("Beam", [...at(na, fa), ...at(nb, fb)], { FA: frameOf(fa), FB: frameOf(fb), NA: na ? frameOf(na) : null, NB: nb ? frameOf(nb) : null, E: num(E, 1), A: num(A, 1), Ix: num(Ix, 1), Iy: num(Iy, 1), GJ: num(GJ, 1) })];
} });
