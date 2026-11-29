/* Kangaroo2 (nodes/kangaroo*.js) against what Rhino 8's Kangaroo answered (tests/gh_parity/fixtures/k2/k2.json, from
   extra_cases_k2.py): goals fed to a solver, the solver's I, V and O compared; the Mesh and Utility nodes fed directly.
   Known differences, with their reason: tests/gh_parity/known_k2.json. Then the solver's speed, and StepSolver across
   solves. MOTUS_NODES=<text>: only the cases whose name holds it; MOTUS_NODES_ALL=1: every failure in full. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { Solver } from "../../groundtrack/desktop_web/graph/core/solver.js";
import { Tree, Shape, parsePath, pathText } from "../../groundtrack/desktop_web/graph/core/tree.js";
import { define, ofGuid, ofKey, all } from "../../groundtrack/desktop_web/graph/core/registry.js";
import { TYPES } from "../../groundtrack/desktop_web/graph/core/types.js";
import { Paths } from "../../groundtrack/desktop_web/graph/core/paths.js";
import * as MS from "../../groundtrack/desktop_web/graph/core/mesh.js";
import "../../groundtrack/desktop_web/graph/nodes/index.js";
import { meshOf, meshDiffers } from "./wave2_parity.mjs";
import { System, goal } from "../../groundtrack/desktop_web/graph/nodes/kangaroo_core.js";
import { nurbsPts } from "../../groundtrack/desktop_web/graph/nodes/curve.js";

const FIXES = ["k2/k2.json", "k2b/k2b.json"].map((f) => new URL("../gh_parity/fixtures/" + f, import.meta.url)).filter(existsSync), KNOWN = {};   // k2b: the 6-dof goals and the tools built last (extra_cases_k2b.py)
for (const f of ["known_k2.json", "known_k2b.json"]) { const u = new URL("../gh_parity/" + f, import.meta.url); if (existsSync(u)) Object.assign(KNOWN, JSON.parse(readFileSync(u, "utf8"))); }
const ONLY = process.env.MOTUS_NODES || "", ALL = !!process.env.MOTUS_NODES_ALL;

for (const type of ["number", "integer", "boolean", "text", "point", "vector", "plane", "domain", "colour", "curve", "mesh", "transform"])
  define({ id: "test.k2." + type, name: "src " + type, nick: "src", tab: "Test", panel: "Test", form: "tree", inputs: [], outputs: [{ nick: "D", name: "Data", type }], run: (_, node) => [node.params.tree] });
const BY_NAME = new Map(all().filter((d) => d.tab === "Kangaroo2").map((d) => [d.name, d]));

/* a circle as a closed polyline of 256 sides */
const circlePts = (c) => { const o = c.slice(0, 3), x = c.slice(3, 6), y = c.slice(6, 9), r = c[9], p = []; for (let k = 0; k <= 256; k++) { const a = (2 * Math.PI * (k % 256)) / 256; p.push([0, 1, 2].map((i) => o[i] + r * (Math.cos(a) * x[i] + Math.sin(a) * y[i]))); } return p; };
/** A value as the case writes it, as a tree of the engine's. */
function given(spec) {
  const type = { polyline: "curve", line: "curve", circle: "curve" }[spec.type] || spec.type, rows = Object.entries(spec.tree).map(([p, v]) => [parsePath(p), v]);
  const shape = () => { const off = [0]; for (const r of rows) off.push(off[off.length - 1] + r[1].length); return new Shape(rows.map((r) => r[0]), Uint32Array.from(off)); };
  if (type === "curve") {
    const P = [], start = [0];
    for (const [, items] of rows) for (const pl of items) { for (const p of spec.type === "circle" ? circlePts(pl.flat()) : pl) P.push(p[0], p[1], p[2]); start.push(P.length / 3); }
    return { type, tree: new Tree(new Paths(Float32Array.from(P), Uint32Array.from(start)), shape()) };
  }
  if (type === "mesh") return { type, tree: new Tree(rows.flatMap((r) => r[1].map(meshOf)), shape(), 1) };
  const T = TYPES[type];
  return { type, tree: Tree.from(rows.map(([p, v]) => [p, type === "boolean" ? v.map(Number) : T.stride > 1 ? v.flat() : v]), T.stride, T.column || undefined) };
}
/** The engine's graph for a case: the node, what feeds it (values, or Kangaroo nodes fed in turn). */
function graph(c) {
  const def = ofGuid(c.guid), nodes = [{ id: "n", type: def.id, inputs: {}, params: {} }], wires = [];
  let n = 0;
  const feed = (spec, to, nick) => {
    if (!spec) return;
    if (Array.isArray(spec)) { spec.forEach((s) => feed(s, to, nick)); return; }
    const id = "s" + n++;
    if (spec.type === "node") {
      const d = BY_NAME.get(spec.component.split("@")[0]);
      if (!d) throw new Error("not built: " + spec.component);
      nodes.push({ id, type: d.id, inputs: {}, params: {} });
      spec.inputs.forEach((s, k) => d.inputs[k] && feed(s, id, d.inputs[k].nick));
      wires.push({ from: [id, d.outputs[spec.out || 0].nick], to: [to, nick] });
    } else {
      const g = given(spec);
      nodes.push({ id, type: "test.k2." + g.type, inputs: {}, params: { tree: g.tree } });
      wires.push({ from: [id, "D"], to: [to, nick] });
    }
  };
  c.inputs.forEach((spec, k) => def.inputs[k] && feed(spec, "n", def.inputs[k].nick));
  return { def, nodes, wires };
}

/* an output's items as the fixture writes them; a mesh stays the engine's; nothing (an empty path, NaN) is null */
function items(t, a, b) {
  const v = t.values, s = t.stride, out = [];
  for (let i = a; i < b; i++) {
    if (v instanceof Paths) { const pts = []; for (let j = v.start[i]; j < v.start[i + 1]; j++) pts.push([v.P[3 * j], v.P[3 * j + 1], v.P[3 * j + 2]]); out.push(pts.length ? { type: "polyline", points: pts } : null); continue; }
    const x = s === 1 ? v[i] : Array.from(v.subarray ? v.subarray(i * s, i * s + s) : v.slice(i * s, i * s + s));
    if (x === null || x === undefined || (typeof x === "number" && Number.isNaN(x)) || (Array.isArray(x) && x.some(Number.isNaN))) out.push(null);
    else if (x instanceof Paths) out.push(items(new Tree(x, Shape.list(x.count)), 0, 1)[0]);
    else if (ArrayBuffer.isView(x)) out.push(Array.from(x));
    else if (v instanceof Uint8Array && s === 1) out.push(!!x);
    else out.push(x);
  }
  return out;
}
/* a mesh as Kangaroo moved it: its vertices where Kangaroo's are, in order, and the same faces (from any corner). Its
   area is not compared: Rhino measures a bent quad otherwise than as two triangles. */
const turned = (f) => { const k = f.indexOf(Math.min(...f)); return f.slice(k).concat(f.slice(0, k)).join(","); };
function sameMesh(m, want, tol) {
  const V = MS.vertices(m);
  if (V !== want.v.length) return false;
  for (let i = 0; i < V; i++) for (let k = 0; k < 3; k++) if (!near(m.P[3 * i + k], want.v[i][k], tol)) return false;
  const F = MS.faces(m).map(turned).sort().join(" "), G = want.f.map(turned).sort().join(" ");
  return F === G || !meshDiffers(m, want, false, false);
}
const near = (a, b, tol) => b === "nan" ? Number.isNaN(a) : Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));
/* a circle or free curve Kangaroo gave as NURBS, against the polyline the engine gives: the same ends and length, its points on the curve */
function onCurve(pts, nb) {
  const nc = { degree: nb.degree, cp: nb.points.flatMap((p) => p.slice(0, 3)), weights: nb.points.map((p) => p[3]), knots: [nb.knots[0], ...nb.knots, nb.knots[nb.knots.length - 1]] };
  const f = nurbsPts(nc, 1e-6).pts, d = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), tol = 2e-4 * Math.max(1, ...f.flat().map(Math.abs));
  if (!pts.length || d(pts[0], f[0]) > tol || d(pts[pts.length - 1], f[f.length - 1]) > tol) return false;
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += d(pts[i], pts[i - 1]);
  if (Math.abs(L - nb.length) > 0.01 * Math.max(nb.length, 1e-9)) return false;
  return pts.every((p) => { for (let i = 0; i + 1 < f.length; i++) { const a = f[i], ab = [0, 1, 2].map((k) => f[i + 1][k] - a[k]), l2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2, t = l2 > 0 ? Math.min(1, Math.max(0, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / l2)) : 0; if (d(p, [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t]) <= tol) return true; } return false; });
}
function close(a, b, tol) {
  if (a && b && a.type === "polyline" && b.type === "nurbs") return onCurve(a.points, b);
  if (b === "nan") return a === null || (typeof a === "number" && Number.isNaN(a));
  if (MS.isMesh(a)) return b && b.type === "mesh" ? sameMesh(a, b, tol) : false;
  if (b === null || b === undefined) return a === null || a === undefined;
  if (a && a.kind === "goal") return b.type === "GH_ObjectWrapper" || b.type === "goal";
  if (b.type === "GH_ObjectWrapper") return a !== null && a !== undefined;    // an object Grasshopper cannot show (a list, points): only that there is one
  if (b.type === "plane" && Array.isArray(a) && a.length === 9) return close([a.slice(0, 3), a.slice(3, 6), a.slice(6, 9)], [b.o, b.x, b.y], tol);
  if (typeof a === "number" && typeof b === "number") return near(a, b, tol);
  if (typeof a === "boolean" || typeof b === "boolean") return !!a === !!b;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => close(x, b[i], tol));
  if (a && b && typeof a === "object" && typeof b === "object") { const kb = Object.keys(b).filter((k) => k !== "type" || a.type); return kb.every((k) => close(a[k], b[k], tol)); }
  return a === b;
}
const brief = (rows) => JSON.stringify(rows, (k, v) => (MS.isMesh(v) ? `mesh ${MS.vertices(v)} v ${MS.faceCount(v)} f, area ${+MS.area(v).area.toFixed(6)}` : v && v.type === "mesh" ? `mesh ${v.v.length} v ${v.f.length} f, area ${v.area}` : typeof v === "number" ? +v.toPrecision(9) : v));
const TOL = 2e-6, STALE = [];

/** What differs between the engine's answer and Kangaroo's, as text; "" when nothing does; null when not built. */
export function differs(c, full) {
  const def = ofGuid(c.guid);
  if (!def) return null;
  const { nodes, wires } = graph(c), s = new Solver();
  s.load({ nodes, wires }); s.solve();
  const st = s.state("n"), outs = s.nodes.get("n").outputs || [], cut = full ? 6000 : 500, why = [];
  for (let o = 0; o < c.outputs.length; o++) {
    const want = JSON.parse(JSON.stringify(c.outputs[o].tree).replaceAll('"type":"line"', '"type":"polyline"')).filter((r) => r[1].length), t = outs[o];
    const got = t ? t.shape.paths.map((p, i) => [pathText(p), items(t, t.shape.offsets[i], t.shape.offsets[i + 1])]).filter((r) => r[1].length) : [];
    const same = close(got, want, TOL), excused = KNOWN[c.name + " :: " + c.outputs[o].nick];   // one output known to differ, the others compared
    if (excused) { if (same) STALE.push(c.name + " :: " + c.outputs[o].nick); continue; }
    if (!same) {
      const a = got.flatMap((r) => r[1]), b = want.flatMap((r) => r[1]);
      const gap = a.length === b.length && a.every((p, i) => Array.isArray(p) && Array.isArray(b[i])) ? Math.max(...a.map((p, i) => Math.hypot(...p.map((x, k) => x - b[i][k])))) : null;
      why.push(`${c.outputs[o].nick}: ${brief(got).slice(0, cut)}\n      Kangaroo: ${brief(want).slice(0, cut)}${gap !== null ? "\n      (points apart by " + gap.toPrecision(3) + " at most)" : ""}${st && st.message ? "\n      (" + st.message + ")" : ""}`);
    }
  }
  return why.join("\n      ");
}

test("Kangaroo2 as Rhino's Kangaroo answered", () => {
  const bad = [], stale = [], nodes = new Set(), built = new Set();
  let pass = 0, known = 0;
  for (const c of FIXES.flatMap((f) => JSON.parse(readFileSync(f, "utf8")).cases)) {
    if (c.defaults || c.error || (ONLY && !c.name.includes(ONLY))) continue;
    nodes.add(c.key);
    let d;
    try { d = differs(c, ALL); } catch (e) { d = e.message.startsWith("not built") ? null : "threw: " + (e.stack || e.message).split("\n").slice(0, 3).join(" | "); }
    if (d === null) continue;
    built.add(c.key);
    if (KNOWN[c.name]) { known++; if (!d) stale.push(c.name); continue; }
    if (d) bad.push(`${c.name}\n      ${d}`); else pass++;
  }
  console.log(`Kangaroo2: components with Kangaroo's answers: ${nodes.size}, built: ${built.size}, cases agreeing: ${pass}, differing: ${bad.length}, known differences: ${known}`);
  const show = ALL ? bad : bad.slice(0, 12);
  assert.ok(!bad.length, `${bad.length} cases differ from Kangaroo:\n  - ${show.join("\n  - ")}${bad.length > show.length ? `\n  … ${bad.length - show.length} more (MOTUS_NODES_ALL=1)` : ""}`);
  assert.ok(!stale.length && !STALE.length, "known_k2.json lists cases that now agree: " + stale.concat(STALE).join("; "));
});

test("every known difference names a case and says why", () => {
  const names = new Set(FIXES.flatMap((f) => JSON.parse(readFileSync(f, "utf8")).cases.map((c) => c.name)));
  for (const [k, why] of Object.entries(KNOWN)) { assert.ok(names.has(k.split(" :: ")[0]), "no such case: " + k); assert.ok(typeof why === "string" && why.length > 20, k); }
});

test("the solver is fast: 10,000 points, 30,000 goals, 100 iterations well under a second", () => {
  const n = 100, goals = [], at = (i, j) => [i, j, 0];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    if (i + 1 < n) goals.push(goal("Length", [...at(i, j), ...at(i + 1, j)], { L: 0.9, k: 1 }));
    if (j + 1 < n) goals.push(goal("Length", [...at(i, j), ...at(i, j + 1)], { L: 0.9, k: 1 }));
    goals.push(goal("Load", at(i, j), { F: Float64Array.of(0, 0, -0.01), w: 1 }));
  }
  goals.push(goal("Anchor", at(0, 0), { T: Float64Array.of(0, 0, 0), k: 1e4 }), goal("Anchor", at(n - 1, n - 1), { T: Float64Array.of(n - 1, n - 1, 0), k: 1e4 }));
  const t0 = performance.now(), sys = new System(goals, 1e-4), t1 = performance.now();
  for (let k = 0; k < 100; k++) sys.step(false);
  const t2 = performance.now();
  console.log(`Kangaroo2 speed: ${sys.N} particles, ${goals.length} goals: built in ${(t1 - t0).toFixed(0)} ms, 100 iterations in ${(t2 - t1).toFixed(0)} ms`);
  assert.equal(sys.N, n * n);
  assert.ok(t2 - t1 < 500, `100 iterations took ${t2 - t1} ms`);
  assert.ok(t1 - t0 < 1000, `building took ${t1 - t0} ms`);
});

test("StepSolver goes on from where it was across solves, and starts again when Animate is off", () => {
  const P = ofKey("Kangaroo2/Goals-Pt/Load"), S = ofKey("Kangaroo2/Main/StepSolver"), s = new Solver();
  s.load({ nodes: [{ id: "l", type: P.id, inputs: { P: { value: [0, 0, 0] }, FV: { value: [0, 0, -1] } }, params: {} },
    { id: "s", type: S.id, inputs: { Animate: { value: true }, SubIterations: { value: 2 } }, params: {} }], wires: [{ from: ["l", "U"], to: ["s", "GoalObjects"] }] });
  const zOf = () => s.nodes.get("s").outputs[1].values[2], its = () => s.nodes.get("s").outputs[0].values[0];
  const again = () => { s.nodes.get("s").last = null; s.solve(); };          // as the page would ask, Animate on
  s.solve(); assert.equal(its(), 2); assert.ok(Math.abs(zOf() + 3) < 1e-6);      // a free particle under a load of 1 keeps its speed: -1, then -3
  again(); assert.equal(its(), 4); assert.ok(Math.abs(zOf() + 10) < 1e-6);       // -6, -10
  s.set("s", "Animate", false); s.solve(); assert.equal(its(), 0); assert.ok(Math.abs(zOf()) < 1e-9);
  s.set("s", "Animate", true); s.solve(); assert.equal(its(), 2);
});
