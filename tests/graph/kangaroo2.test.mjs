/* Kangaroo2, the parts built last (nodes/kangaroo_tools.js, kangaroo_6dof.js, kangaroo_goals2.js, Grab's engine side);
   their cases against Rhino's answers run with the others in kangaroo.test.mjs (fixtures/k2b, known_k2b.json). Here:
   Grab held by the page, known_k2b.json's names, and the solver's speed with particles that turn. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Solver } from "../../groundtrack/desktop_web/graph/core/solver.js";
import { ofKey } from "../../groundtrack/desktop_web/graph/core/registry.js";
import { System, goal } from "../../groundtrack/desktop_web/graph/nodes/kangaroo_core.js";
import "../../groundtrack/desktop_web/graph/nodes/index.js";

const A = ofKey("Kangaroo2/Goals-Pt/Anchor"), G = ofKey("Kangaroo2/Main/Grab"), S = ofKey("Kangaroo2/Main/Solver"), St = ofKey("Kangaroo2/Main/StepSolver");
/* two anchored particles (the first firm, the second weak) and a Grab, into a solver */
function grabbed(solver, inputs = {}) {
  const s = new Solver();
  s.load({ nodes: [
    { id: "a", type: A.id, inputs: { P: { value: [0, 0, 0] } }, params: {} },
    { id: "b", type: A.id, inputs: { P: { value: [1, 0, 0] }, Strength: { value: 1 } }, params: {} },
    { id: "g", type: G.id, inputs: {}, params: {} },
    { id: "s", type: solver.id, inputs, params: {} }],
  wires: [{ from: ["a", "A"], to: ["s", "GoalObjects"] }, { from: ["b", "A"], to: ["s", "GoalObjects"] }, { from: ["g", "G"], to: ["s", "GoalObjects"] }] });
  return s;
}
const V = (s, i) => Array.from(s.nodes.get("s").outputs[1].values.subarray(3 * i, 3 * i + 3));

test("Grab: the particle the page holds (params grab: {index, to}) is pulled there, and let go when it is cleared", () => {
  const s = grabbed(S);
  s.solve();
  assert.deepEqual(V(s, 1).map((x) => +x.toFixed(6)), [1, 0, 0]);
  s.setParams("g", { grab: { index: 1, to: [1, 2, 0] } }); s.solve();
  const p = V(s, 1);
  assert.ok(Math.abs(p[0] - 1) < 1e-4 && Math.abs(p[1] - 2) < 1e-3 && Math.abs(p[2]) < 1e-6, "held at " + p);
  assert.ok(Math.hypot(...V(s, 0)) < 1e-3, "the other particle stays");
  s.setParams("g", {}); s.solve();
  assert.ok(Math.hypot(V(s, 1)[0] - 1, V(s, 1)[1], V(s, 1)[2]) < 1e-6, "let go: back on its anchor");
  s.setParams("g", { grab: { index: 7, to: [1, 2, 0] } }); s.solve();                        // a number past the particles: nothing held
  assert.ok(Math.abs(V(s, 1)[1]) < 1e-6);
});

test("Grab: a StepSolver goes on from where it was while a particle is dragged", () => {
  const s = grabbed(St, { Animate: { value: true }, SubIterations: { value: 5 } }), again = () => { s.nodes.get("s").last = null; s.solve(); };
  const its = () => s.nodes.get("s").outputs[0].values[0];
  s.solve(); assert.equal(its(), 5);
  s.setParams("g", { grab: { index: 1, to: [1, 2, 0] } }); s.solve();
  assert.equal(its(), 10, "not started again");
  const y1 = V(s, 1)[1];
  assert.ok(y1 > 0.5, "pulled up: " + y1);
  s.setParams("g", { grab: { index: 1, to: [1, 3, 0] } }); again();
  assert.equal(its(), 15);
  assert.ok(V(s, 1)[1] > y1);
});

test("particles that turn: only a system with 6-dof goals has orientations; 1000 rigid bodies, 100 iterations well under a second", () => {
  const plain = new System([goal("Length", [0, 0, 0, 1, 0, 0], { L: 2, k: 1 })], 1e-4);
  assert.equal(plain.six, false); assert.equal(plain.R, undefined);
  const RPS = ofKey("Kangaroo2/Goals-6dof/RigidPointSet"), goals = [], shape = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let b = 0; b < 1000; b++) {
    const o = [3 * (b % 32), 3 * Math.floor(b / 32), 0], pts = shape.map((p) => p.map((x, k) => x + o[k]));
    goals.push(RPS.run([pts, null, 10], {})[0], goal("Load", pts[1], { F: Float64Array.of(0, 0, -0.001), w: 1 }));
  }
  const sys = new System(goals, 1e-4), t0 = performance.now();
  for (let k = 0; k < 100; k++) sys.step(false);
  const ms = performance.now() - t0;
  console.log(`Kangaroo2 6-dof speed: ${sys.N} particles (1000 bodies), 100 iterations in ${ms.toFixed(0)} ms`);
  assert.ok(sys.six && sys.N === 5000);
  assert.ok(ms < 1000, `100 iterations took ${ms} ms`);
  const at = (i) => Array.from(sys.X.subarray(3 * i, 3 * i + 3)), d = (i, j) => Math.hypot(...at(i).map((x, k) => x - at(j)[k]));
  const turned = Math.hypot(...Array.from(sys.R.subarray(0, 9)).map((x, k) => x - [1, 0, 0, 0, 1, 0, 0, 0, 1][k]));
  assert.ok(turned > 1e-3, "the loaded corner turns the body: " + turned);
  for (const [i, j, l] of [[1, 2, 1], [1, 4, 1], [2, 3, Math.SQRT2], [2, 4, Math.SQRT2], [3, 4, Math.SQRT2]]) assert.ok(Math.abs(d(i, j) - l) < 2e-3, `the body keeps its shape: ${d(i, j)}`);   // particle 0: the first body's centre, then its points
});

test("every k2b known difference names a case and says why", () => {
  const names = new Set(["k2/k2.json", "k2b/k2b.json"].flatMap((f) => JSON.parse(readFileSync(new URL("../gh_parity/fixtures/" + f, import.meta.url), "utf8")).cases.map((c) => c.name)));
  for (const [k, why] of Object.entries(JSON.parse(readFileSync(new URL("../gh_parity/known_k2b.json", import.meta.url), "utf8")))) {
    assert.ok(names.has(k.split(" :: ")[0]), "no such case: " + k); assert.ok(typeof why === "string" && why.length > 20, k);
  }
});
