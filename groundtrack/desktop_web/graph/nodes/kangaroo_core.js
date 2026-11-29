/* motus · Nodes: Kangaroo2's solver (Daniel Piker's projection solver, as Rhino 8 ships it), its goals as values, and
   how a Kangaroo node is defined from its own ports (kangaroo_ports.js).

   A goal is a plain value: { kind: "goal", type, P: Float64Array (x y z of the points it acts on, as given), ...its
   numbers }. Nothing in it is a function (it crosses to the page as it is); what it does is GOALS[type]:
     calc(g, X, I, o, M, W, st)  every iteration: for its j-th point (particle I[o + j], at X[3 I[o+j]]...), the move it
                                 wants (M[3 (o+j)] ...) and how much it wants it (W[o + j]); st: its own state (init)
     init(g)                     its state when the system is built (plastic goals keep a rest length, a bomb a count)
     out(g, X, I, o, st)         what the solver's O gives for it: a line, a mesh, a number, a point, or null
     all: true                   it acts on every particle (Floor)
   The solver welds the goals' points into particles (points nearer than Tolerance are one, the first keeps its place),
   then steps. Two steps, read from Rhino's answers (tests/gh_parity/extra_cases_k2.py, the probes):
     plain (Solver, ZombieSolver, StepSolver without momentum): y = x + v; every goal's move at y; each particle goes to
       y + m, m the weighted mean of its moves (sum w move / sum w); v += m, then v *= 0.9 where m is against v, and
       v = 0 where m is nothing.
     momentum (BouncySolver, StepSolver with momentum): y = x + damping v; m = sum w move / (sum w + 1) (the particle's
       own weight, 1, holds it where it was going); x = y + m; v = x - x before.
   (A particle nothing pulls stops where it is.) Goals marked six (Goals-6dof) give a system orientations as well, turned
   the same way (kangaroo_6dof.js); a system without them has none. Converged: the mean square of v under Threshold, asked every 10 iterations (so I is a multiple of 10). */
import { define } from "../core/registry.js";
import { Tree, Shape } from "../core/tree.js";
import { Paths } from "../core/paths.js";
import * as MS from "../core/mesh.js";
import { K2PORTS } from "./kangaroo_ports.js";

/* ---------- defining a node from Kangaroo's own ports ---------- */
const CURVES = { line: "curve", circle: "curve" }, ANY = { geometry: 1, "": 1 };
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
/** Defines "Kangaroo2/Panel/Name" with Kangaroo's ports. spec: { form, run, in: { nick: {...} }, out: { nick: {...} } } */
export function k2(key, spec) {
  const p = K2PORTS[key];
  if (!p) throw new Error("kangaroo_ports.js has no " + key);
  const [tab, panel, name] = key.split("/"), over = spec.in || {}, oout = spec.out || {};
  define({ id: "k2." + slug(panel) + "." + slug(name.normalize("NFD").replace(/[̀-ͯ]/g, "")), guid: p.guid, name, nick: p.nick, tab, panel, form: spec.form, run: spec.run, tip: p.desc,
    inputs: p.in.map(([nick, nm, type, access, optional, value]) => {
      const port = { nick, name: nm, type: ANY[type] ? undefined : CURVES[type] || type, access: spec.form === "tree" ? "tree" : access, optional: !!optional, ...(over[nick] || {}) };
      if (port.value === undefined && value !== undefined) port.value = value;
      return port;
    }),
    outputs: p.out.map(([nick, nm, type, access]) => ({ nick, name: nm, type: ANY[type] ? undefined : CURVES[type] || type, list: access === "list", ...(oout[nick] || {}) })) });
}

/* ---------- goals ---------- */
export const GOALS = {};
/** Turning particles (kangaroo_6dof.js fills it): predict(sys, d) their orientations at y, turn(sys, momentum) them by
    their goals' turns (their energy back). A system without such goals never asks. */
export const SIX = {};
/** A goal value of `type` acting on the points P (x y z each, any array). */
export const goal = (type, P, more) => ({ ...more, kind: "goal", type, P: P instanceof Float64Array ? P : Float64Array.from(P) });
export const isGoal = (g) => !!g && g.kind === "goal" && typeof g.type === "string";
/** A curve's points as a goal keeps them; a line given as a curve of 2. */
export const ptsOf = (c) => (c instanceof Paths ? Float64Array.from(c.P.subarray(3 * c.start[0], 3 * c.start[1])) : Float64Array.from(c));

/* ---------- the particle system ---------- */
export class System {
  /** goals: goal values in the order they come; tol: points nearer than this are one particle. */
  constructor(goals, tol) {
    const cell = tol > 0 ? tol : 1e-12, grid = new Map(), X = [];
    const find = (x, y, z) => {
      const ix = Math.floor(x / cell), iy = Math.floor(y / cell), iz = Math.floor(z / cell);
      let best = -1;
      if (tol > 0) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
        const l = grid.get((ix + a) + "," + (iy + b) + "," + (iz + c));
        if (l) for (const i of l) if ((best < 0 || i < best) && Math.hypot(X[3 * i] - x, X[3 * i + 1] - y, X[3 * i + 2] - z) < tol) best = i;
      }
      if (best >= 0) return best;
      const i = X.length / 3, k = ix + "," + iy + "," + iz;
      X.push(x, y, z);
      if (tol > 0) { const l = grid.get(k); if (l) l.push(i); else grid.set(k, [i]); }
      return i;
    };
    this.goals = goals; this.kern = goals.map((g) => GOALS[g.type]);
    const idx = goals.map((g, k) => { if (this.kern[k].all) return null; const P = g.P, n = P.length / 3, ix = new Int32Array(n); for (let j = 0; j < n; j++) ix[j] = find(P[3 * j], P[3 * j + 1], P[3 * j + 2]); return ix; });
    const N = this.N = X.length / 3;
    goals.forEach((g, k) => { if (this.kern[k].all) { const ix = new Int32Array(N); for (let i = 0; i < N; i++) ix[i] = i; idx[k] = ix; } });
    const off = this.off = new Int32Array(goals.length + 1);
    goals.forEach((g, k) => { off[k + 1] = off[k] + idx[k].length; });
    const T = off[goals.length];
    this.I = new Int32Array(T); goals.forEach((g, k) => this.I.set(idx[k], off[k]));
    this.M = new Float64Array(3 * T); this.W = new Float64Array(T);
    this.X0 = Float64Array.from(X); this.X = Float64Array.from(X); this.V = new Float64Array(3 * N); this.Y = new Float64Array(3 * N);
    this.MS = new Float64Array(3 * N); this.WS = new Float64Array(N);
    this.six = this.kern.some((k) => k.six);                     // goals on particles that turn (kangaroo_6dof.js): each particle an orientation too
    if (this.six) { const R = this.R = new Float64Array(9 * N); for (let i = 0; i < N; i++) R[9 * i] = R[9 * i + 4] = R[9 * i + 8] = 1; this.RY = Float64Array.from(R); this.RV = new Float64Array(3 * N); this.TS = new Float64Array(3 * N); this.TWS = new Float64Array(N); this.R0 = new Uint8Array(N); }
    this.st = goals.map((g, k) => (this.kern[k].init ? this.kern[k].init(g, this, off[k]) : null));
    this.iterations = 0; this.energy = Infinity;
  }
  /** One iteration. momentum: false (plain) or the damping (0 to 1). */
  step(momentum = false, mask = null, scale = null) {
    const { X, V, Y, MS, WS, N } = this, d = momentum === false ? 1 : momentum;
    for (let j = 0; j < 3 * N; j++) Y[j] = X[j] + d * V[j];
    if (this.six) SIX.predict(this, d);
    this._moves(Y, mask, scale);
    let e = 0;
    if (momentum === false) {
      for (let i = 0; i < N; i++) {
        const a = 3 * i, ws = WS[i];
        if (ws === 0) { X[a] = Y[a]; X[a + 1] = Y[a + 1]; X[a + 2] = Y[a + 2]; V[a] = V[a + 1] = V[a + 2] = 0; }      // nothing wants it anywhere: it stops
        else {
          const mx = MS[a] / ws, my = MS[a + 1] / ws, mz = MS[a + 2] / ws;
          X[a] = Y[a] + mx; X[a + 1] = Y[a + 1] + my; X[a + 2] = Y[a + 2] + mz;
          let vx = V[a] + mx, vy = V[a + 1] + my, vz = V[a + 2] + mz;
          const dot = mx * vx + my * vy + mz * vz;
          if (dot < 0) { vx *= 0.9; vy *= 0.9; vz *= 0.9; } else if (dot === 0) vx = vy = vz = 0;
          V[a] = vx; V[a + 1] = vy; V[a + 2] = vz;
        }
        e += V[a] * V[a] + V[a + 1] * V[a + 1] + V[a + 2] * V[a + 2];
      }
    } else {
      for (let i = 0; i < N; i++) {
        const a = 3 * i, ws = WS[i] + 1;
        for (let c = 0; c < 3; c++) { const nx = Y[a + c] + MS[a + c] / ws; V[a + c] = nx - X[a + c]; X[a + c] = nx; }
        e += V[a] * V[a] + V[a + 1] * V[a + 1] + V[a + 2] * V[a + 2];
      }
    }
    if (this.six) e += SIX.turn(this, momentum);
    this.iterations++;
    this.energy = N ? e / N : 0;
  }
  /* every goal's moves at Y, summed a particle (MS: weighted moves, WS: weights); mask: only the goals marked 1 */
  _moves(Y, mask, scale) {
    const { M, W, I, MS, WS, off, goals, kern, st } = this;
    M.fill(0); W.fill(0); MS.fill(0); WS.fill(0);
    if (this.six) { this.TS.fill(0); this.TWS.fill(0); }
    for (let k = 0; k < goals.length; k++) {
      if (mask && !mask[k]) continue;
      kern[k].calc(goals[k], Y, I, off[k], M, W, st[k], this);
      if (scale && scale[k] !== 1) for (let j = 3 * off[k], e = 3 * off[k + 1]; j < e; j++) M[j] *= scale[k];
    }
    for (let j = 0, T = I.length; j < T; j++) { const i = I[j], w = W[j]; if (w === 0) continue; MS[3 * i] += M[3 * j] * w; MS[3 * i + 1] += M[3 * j + 1] * w; MS[3 * i + 2] += M[3 * j + 2] * w; WS[i] += w; }
  }
  /** The goals marked in mask take their particles all the way where they want them, without momentum. */
  project(mask) {
    const { X, MS, WS, N } = this;
    this._moves(X, mask, null);
    for (let i = 0; i < N; i++) if (WS[i] > 0) for (let c = 0; c < 3; c++) X[3 * i + c] += MS[3 * i + c] / WS[i];
  }
  /** Steps in tens until the mean square movement is at most threshold, or max iterations. */
  run(threshold, max, momentum = false) {
    do { for (let k = 0; k < 10; k++) this.step(momentum); } while (this.iterations < max && this.energy > threshold);
  }
  /** What each goal gives (O), in order. */
  outputs() { return this.goals.map((g, k) => (this.kern[k].out ? this.kern[k].out(g, this.X, this.I, this.off[k], this.st[k], this) : null)); }
}

/* ---------- the solvers' inputs and outputs ---------- */
const first = (t, d) => (t && t.count ? +t.values[0] : d);
/** The goals of a GoalObjects tree, in its order; what is not a goal is left out (counted). */
export function goalsOf(t) {
  const goals = [], at = [];
  let bad = 0;
  if (t) for (let b = 0; b < t.branches; b++) for (let i = t.shape.offsets[b]; i < t.shape.offsets[b + 1]; i++) {
    const g = t.values[i];
    if (isGoal(g) && GOALS[g.type]) { goals.push(g); at.push(b); } else if (g !== null && g !== undefined) bad++;
  }
  return { goals, at, bad };
}
/** Items of mixed kinds as one column: curves as paths, points as x y z, meshes and numbers as they are. */
export function column(items) {
  const some = items.filter((v) => v !== null && v !== undefined);
  const kindOf = (v) => (v instanceof Paths ? "c" : MS.isMesh(v) ? "m" : typeof v === "number" ? "n" : ArrayBuffer.isView(v) || Array.isArray(v) ? "p" : "o");
  const kinds = new Set(some.map(kindOf));
  if (kinds.size === 1 && kinds.has("c")) {                         // lines: one batch; nothing is a path without points
    const P = [], start = [0];
    for (const v of items) { if (v) for (let j = v.start[0]; j < v.start[1]; j++) P.push(v.P[3 * j], v.P[3 * j + 1], v.P[3 * j + 2]); start.push(P.length / 3); }
    return { values: new Paths(Float32Array.from(P), Uint32Array.from(start)), stride: 1 };
  }
  if (kinds.size === 1 && kinds.has("p")) { const o = new Float32Array(3 * items.length).fill(NaN); items.forEach((v, k) => { if (v) o.set(v, 3 * k); }); return { values: o, stride: 3 }; }
  if (kinds.size === 1 && kinds.has("n")) return { values: Float64Array.from(items, (v) => (typeof v === "number" ? v : NaN)), stride: 1 };
  return { values: items.map((v) => (v === undefined ? null : v)), stride: 1 };
}
const tree1 = (path, col) => new Tree(col.values, new Shape([path], [0, col.values instanceof Paths ? col.values.count : col.values.length / col.stride]), col.stride);
/** I, V, O as a solver gives them: I at the goals' first branch's path, V and O one deeper (O: one list for Zombie,
    Bouncy, Step; byBranch: the goals' own branches, Solver). shown: how many of the goals (the first) O shows. */
export function answer(sys, t, at, byBranch, shown = Infinity) {
  const P = t && t.branches ? t.path(0).slice() : [0], I = new Tree(Int32Array.of(sys ? sys.iterations : 0), new Shape([P], [0, 1]));
  if (!sys) return [I, null, null];
  const V = new Tree(Float32Array.from(sys.X), new Shape([P.concat(0)], [0, sys.N]), 3), outs = sys.outputs().slice(0, shown);
  if (!outs.length) return [I, V, null];
  if (!byBranch) return [I, V, tree1(P.concat(0), column(outs))];
  const paths = [], offsets = [0], c = column(outs);
  for (let k = 0; k < outs.length; k++) { if (!paths.length || at[k] !== at[k - 1]) { paths.push(t.path(at[k]).slice()); offsets.push(offsets[offsets.length - 1]); } offsets[offsets.length - 1]++; }
  return [I, V, new Tree(c.values, new Shape(paths, offsets), c.stride)];
}

/* ---------- the solvers ---------- */
const CAP = 10000;                                                 // iterations at most in one solve, where Kangaroo would go on solving
const settled = (sys, node, threshold) => { if (sys.energy > threshold && node) { node.status = "warning"; node.message = `Not converged after ${sys.iterations} iterations`; } };
function prepare(t, tol, node) {
  const { goals, at, bad } = goalsOf(t);
  if (bad && node) { node.status = "warning"; node.message = `${bad} items are not goals and were left out`; }
  return goals.length ? { sys: new System(goals, tol), at } : { sys: null, at };
}
const P = "Kangaroo2/Main/";
k2(P + "Solver", { form: "tree", run: ([G, reset, thr, tol, on], node) => {
  const { sys, at } = prepare(G, first(tol, 1e-4), node);
  if (sys && !first(reset, 0) && first(on, 1)) { sys.run(first(thr, 1e-15), CAP); settled(sys, node, first(thr, 1e-15)); }
  return answer(sys, G, at, true);
} });
k2(P + "ZombieSolver", { form: "tree", run: ([G, thr, tol, max]) => {
  const { sys, at } = prepare(G, first(tol, 1e-4));
  if (sys) sys.run(first(thr, 1e-10), first(max, 50000));
  return answer(sys, G, at, false);
} });
k2(P + "BouncySolver", { form: "tree", run: ([G, reset, thr, tol, damp, its, on], node) => {
  const { sys, at } = prepare(G, first(tol, 1e-4), node), n = Math.max(1, first(its, 10)), d = Math.min(1, Math.max(0, first(damp, 0.99)));
  if (sys && !first(reset, 0) && first(on, 1)) {
    do { for (let k = 0; k < n; k++) sys.step(d); } while (sys.iterations < CAP && sys.energy > first(thr, 1e-15));
    settled(sys, node, first(thr, 1e-15));
  }
  return answer(sys, G, at, false);
} });
/* StepSolver: SubIterations a solve from where the last solve left it (kept on the node), while Animate is true; Animate
   false starts again. The goals changing starts again too, but for a Grab's held particle (it goes on). */
k2(P + "StepSolver", { form: "tree", run: ([G, tol, mom, damp, sub, animate], node) => {
  if (!animate || !animate.count) { if (node) { node.status = "warning"; node.message = "Input parameter Animate failed to collect data"; } return [null, null, null]; }
  const key = [G, first(tol, 1e-4), first(mom, 0), first(damp, 0.99)], kept = node && node.k2step;
  let run = kept && kept.key.every((v, i) => v === key[i]) ? kept : null;
  if (!run && kept && kept.key.every((v, i) => i === 0 || v === key[i])) { const g = goalsOf(G); if (sameButGrab(kept.sys, g.goals)) { run = kept; run.key = key; run.at = g.at; } }   // a particle dragged (Grab) goes on from where it was
  if (!first(animate, 0)) run = null;
  if (!run) { const p = prepare(G, key[1], node); run = { key, ...p }; }
  if (run.sys && first(animate, 0)) { const n = Math.max(0, first(sub, 10)), m = key[2] ? Math.min(1, Math.max(0, key[3])) : false; for (let k = 0; k < n; k++) run.sys.step(m); }
  if (node) node.k2step = first(animate, 0) ? run : null;
  return answer(run.sys, G, run.at, false);
} });
/* Soft & Hard: a plain step of the soft goals (their moves times SoftMultiplier), then HardIterations of the hard goals
   alone, each taking its points all the way (no momentum), until the movement settles. O: the soft goals'. */
k2(P + "Soft & Hard Solver", { form: "tree", run: ([S, H, hard, mult, reset, thr, tol, on], node) => {
  const s = goalsOf(S), h = goalsOf(H), ns = s.goals.length, all = s.goals.concat(h.goals);
  if (!all.length) return answer(null);
  const sys = new System(all, first(tol, 1e-4)), soft = Uint8Array.from(all, (g, k) => +(k < ns)), firm = soft.map((v) => 1 - v), m = first(mult, 1);
  const scale = Float64Array.from(all, (g, k) => (k < ns ? m : 1)), nh = Math.max(0, first(hard, 10));
  if (!first(reset, 0) && first(on, 1)) {
    do {
      for (let k = 0; k < 10; k++) { sys.step(false, soft, scale); for (let j = 0; j < nh; j++) sys.project(firm); }
    } while (sys.iterations < CAP && sys.energy > first(thr, 1e-15));
    settled(sys, node, first(thr, 1e-15));
  }
  return answer(sys, S, s.at, true, ns);
} });
/* Show: a goal that only carries geometry (points, curves, meshes), moved with the particles it is made of. */
GOALS.Show = {
  calc(g, X, I, o, M, W) { for (let j = o, e = o + g.P.length / 3; j < e; j++) W[j] = 0; },
  out(g, X, I, o) {
    const n = g.P.length / 3, P = new Float32Array(3 * n);
    for (let j = 0; j < n; j++) { const i = I[o + j]; P[3 * j] = X[3 * i]; P[3 * j + 1] = X[3 * i + 1]; P[3 * j + 2] = X[3 * i + 2]; }
    if (g.show === "point") return P;
    if (g.show === "mesh") return MS.mesh(P, g.tri, g.colour || null, g.quad || null);
    return new Paths(P, Uint32Array.of(0, n));
  },
};
/** A Show goal for a point, a curve or a mesh. */
export function showOf(v) {
  if (MS.isMesh(v)) return goal("Show", v.P, { show: "mesh", tri: v.tri, quad: v.quad || null, colour: v.colour || null });
  if (v instanceof Paths) return goal("Show", ptsOf(v), { show: "curve" });
  if (v && v.length === 3) return goal("Show", v, { show: "point" });
  return null;
}
k2(P + "Show", { form: "each", run: ([g]) => [g === undefined || g === null ? null : showOf(g)] });
/* Grab: Kangaroo drags particles with the mouse in Rhino's viewport; here the page does (ui/graph.js G.grab): while a
   particle is held the Grab node's params carry grab: { index (its number in the solver's V), to: [x, y, z] }, and the
   goal pulls that particle there with Strength (10000 when none is given), straight into the particle's sums (it has
   no points of its own, so the solver's particles stay as they are). Let go (no grab), or On false: it does nothing. */
GOALS.Grab = { calc(g, X, I, o, M, W, st, sys) {
  const h = g.grab;
  if (!h || !(h.index >= 0) || h.index >= sys.N) return;
  const a = 3 * h.index, k = g.k;
  for (let c = 0; c < 3; c++) sys.MS[a + c] += (h.to[c] - X[a + c]) * k;
  sys.WS[h.index] += k;
} };
k2(P + "Grab", { form: "each", in: { On: { value: true }, Strength: { optional: true }, Range: { optional: true } }, run: ([on, k], node) => {
  const h = node && node.params && node.params.grab, held = on !== false && on !== 0 && h && Array.isArray(h.to) && h.to.length === 3 ? { index: h.index | 0, to: h.to.map(Number) } : null;
  return [goal("Grab", [], { grab: held, k: typeof k === "number" && k > 0 ? k : 1e4 })];
} });
/** goals the same as a StepSolver's, but for what its Grab goals hold: those taken in, true; otherwise false. */
function sameButGrab(sys, goals) {
  if (!sys || sys.goals.length !== goals.length) return false;
  for (let k = 0; k < goals.length; k++) if (sys.goals[k] !== goals[k] && !(sys.goals[k].type === "Grab" && goals[k].type === "Grab")) return false;
  for (let k = 0; k < goals.length; k++) sys.goals[k] = goals[k];
  return true;
}
