// solver.js with the first real nodes (nodes/proof.js): the answers Grasshopper gave, through the whole engine;
// what is solved again and what is not; loops; giving up; and the speed of the fast form.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Tree, parsePath, graft, flatten, simplify, reverse } from "../../groundtrack/desktop_web/graph/core/tree.js";
import { Solver, toTree } from "../../groundtrack/desktop_web/graph/core/solver.js";
import { Paths, column } from "../../groundtrack/desktop_web/graph/core/paths.js";
import * as registry from "../../groundtrack/desktop_web/graph/core/registry.js";
import "../../groundtrack/desktop_web/graph/nodes/proof.js";

const book = (n) => JSON.parse(readFileSync(new URL(`../gh_parity/fixtures/${n}.json`, import.meta.url), "utf8")).cases;
const COLS = { number: Float64Array, integer: Int32Array };
const FLAGS = { graft, flatten, simplify, reverse };
function given(spec) {
  let t = Tree.from(Object.entries(spec.tree).map(([p, v]) => [parsePath(p), COLS[spec.type].from(v)]), 1, COLS[spec.type]);
  for (const f of spec.flags || []) t = FLAGS[f](t);
  return t;
}
const one = (type, inputs, wires = []) => { const s = new Solver(); s.load({ nodes: [{ id: "n", type, inputs }], wires }); return s; };

test("the answers of Grasshopper, through the solver and the real nodes", () => {
  const ids = { "Addition": "maths.addition", "Series": "sets.series", "List Item": "sets.list_item", "Graft Tree": "sets.graft", "Flatten Tree": "sets.flatten", "Simplify Tree": "sets.simplify", "Merge": "sets.merge" };
  let n = 0;
  for (const set of ["matching", "matching2", "trees"]) for (const c of book(set)) {
    const def = registry.get(ids[c.component]);
    if (!def || c.inputs.some((i) => i && !COLS[i.type])) continue;
    const inputs = {};
    c.inputs.forEach((spec, k) => { if (spec) inputs[def.inputs[k].nick] = { value: given(spec) }; });
    const s = one(def.id, inputs);
    s.solve();
    const t = s.output("n");
    assert.deepEqual(t ? t.rows() : [], c.outputs[0].tree, `${set}: ${c.name} (${s.state("n").message})`);
    n++;
  }
  assert.ok(n >= 50, n + " cases");
});

test("a value in a definition becomes a tree of the type of its port", () => {
  assert.deepEqual(toTree(2.5, "integer").rows(), [["{0}", [3]]]);
  assert.deepEqual(toTree([1, 2], "number").rows(), [["{0}", [1, 2]]]);
  const p = toTree([1, 2, 3], "point"); assert.equal(p.count, 1); assert.equal(p.stride, 3);
  assert.equal(toTree([[1, 2, 3], [4, 5, 6]], "vector").count, 2);
  assert.equal(toTree(null, "number"), null);
});

const chain = () => {
  const s = new Solver();
  s.load({ nodes: [{ id: "a", type: "sets.series", inputs: { C: { value: 4 } } }, { id: "b", type: "maths.addition", inputs: { B: { value: 10 } } },
      { id: "c", type: "maths.multiplication", inputs: { B: { value: 2 } } }, { id: "d", type: "maths.addition", inputs: { A: { value: 1 }, B: { value: 1 } } }],
    wires: [{ from: ["a", "S"], to: ["b", "A"] }, { from: ["b", "R"], to: ["c", "A"] }] });
  return s;
};
test("only what changed is solved again", () => {
  const s = chain();
  assert.deepEqual(s.solve().solved, ["a", "d", "b", "c"]);
  assert.deepEqual(s.output("c").rows(), [["{0;0}", [20, 22, 24, 26]]]);
  const kept = s.output("b");
  assert.deepEqual(s.solve().solved, []);
  s.set("c", "B", 3);
  assert.deepEqual(s.solve().solved, ["c"]);
  assert.equal(s.output("b"), kept);
  assert.deepEqual(s.output("c").rows(), [["{0;0}", [30, 33, 36, 39]]]);
  s.set("a", "C", 2.5);                                             // a number into an integer port: 3
  assert.deepEqual(s.solve().solved, ["a", "b", "c"]);
  assert.deepEqual(s.output("c").rows(), [["{0;0}", [30, 33, 36]]]);
  assert.equal(s.state("c").status, "ok"); assert.deepEqual(s.state("c").counts, [3]);
});

test("input flags, several wires into one input, a node switched off", () => {
  const s = new Solver();
  const doc = { nodes: [{ id: "a", type: "sets.series", inputs: { C: { value: 2 } } }, { id: "b", type: "sets.series", inputs: { S: { value: 5 }, C: { value: 1 } } },
      { id: "m", type: "maths.addition", inputs: { A: { flatten: true }, B: { value: 100 } } }], wires: [{ from: ["a", "S"], to: ["m", "A"] }, { from: ["b", "S"], to: ["m", "A"] }] };
  s.load(doc); s.solve();
  assert.deepEqual(s.output("m").rows(), [["{0}", [100, 101, 105]]]);
  doc.nodes[1].enabled = false; s.load(doc); s.solve();
  assert.deepEqual(s.output("m").rows(), [["{0}", [100, 101]]]);
});

test("a loop of wires is refused, an unknown node and a throwing node are in error, the rest solves", () => {
  const s = new Solver();
  s.load({ nodes: [{ id: "x", type: "maths.addition", inputs: { B: { value: 1 } } }, { id: "y", type: "maths.addition", inputs: { B: { value: 1 } } }, { id: "z", type: "no.such" },
      { id: "l", type: "sets.list_item", inputs: { L: { value: [1, 2] }, i: { value: 5 }, W: { value: false } } }, { id: "ok", type: "maths.addition", inputs: { A: { value: 1 }, B: { value: 2 } } }],
    wires: [{ from: ["x", "R"], to: ["y", "A"] }, { from: ["y", "R"], to: ["x", "A"] }] });
  assert.ok(s.solve().done);
  assert.equal(s.state("x").status, "error"); assert.match(s.state("y").message, /loop/);
  assert.equal(s.state("z").status, "error");
  assert.equal(s.state("l").status, "error"); assert.match(s.state("l").message, /out of range/);
  assert.deepEqual(s.output("ok").rows(), [["{0}", [3]]]);
});

test("a solve that is given up goes on where it stopped", () => {
  const s = chain();
  let asked = 0;
  const r = s.solve({ stop: () => ++asked > 2 });
  assert.equal(r.done, false); assert.equal(r.solved.length, 2);
  assert.equal(s.solve().solved.length, 2);
  assert.deepEqual(s.output("c").rows(), [["{0;0}", [20, 22, 24, 26]]]);
});

const crowd = (paths, per) => {                                     // synthetic: `paths` paths of `per` points
  const n = paths * per, P = new Float32Array(3 * n), start = new Uint32Array(paths + 1), speed = new Float32Array(n);
  for (let j = 0; j < n; j++) { P[3 * j] = j % 977; P[3 * j + 1] = j % 31; speed[j] = j % 7; }
  for (let i = 0; i <= paths; i++) start[i] = i * per;
  return new Paths(P, start, { speed: column("number", speed) }, {});
};
const best = (f, times = 9) => { let b = Infinity; for (let k = 0; k < times; k++) { const t = performance.now(); f(); b = Math.min(b, performance.now() - t); } return b; };

test("Move keeps the data of the paths and shares their layout", () => {
  const b = crowd(3, 4), s = one("transform.move", { G: { value: b }, T: { value: [1, 2, 3] } });
  s.solve();
  const out = s.output("n").values;
  assert.equal(out.point, b.point); assert.equal(out.start, b.start);
  assert.deepEqual([out.P[0], out.P[1], out.P[2]], [1, 2, 3]);
  s.set("n", "T", [[0, 0, 1], [0, 0, 2], [0, 0, 3]]);              // a vector a path
  s.solve();
  const z = s.output("n").values.P;
  assert.deepEqual([z[2], z[14], z[26]], [1, 2, 3]);
});

test("an expression on an input: on every item, or on every point of the paths", () => {
  const a = one("maths.addition", { A: { value: [1, 2, 3], expr: "x * 10" }, B: { value: 1 } });
  a.solve();
  assert.deepEqual(a.output("n").rows(), [["{0}", [11, 21, 31]]]);
  const bad = one("maths.addition", { A: { value: 1, expr: "x +" }, B: { value: 1 } });
  bad.solve();
  assert.equal(bad.state("n").status, "warning"); assert.match(bad.state("n").message, /Expression/);
  const b = crowd(2, 3), m = one("transform.move", { G: { value: b }, T: { value: [0, 0, 0], expr: "{0, 0, speed * 0.5}", per_point: true } });
  m.solve();
  const z = Array.from({ length: 6 }, (_, j) => m.output("n").values.P[3 * j + 2]);
  assert.deepEqual(z, [0, 0.5, 1, 1.5, 2, 2.5]);
  assert.equal(m.output("n").values.point, b.point);
  assert.deepEqual(m.solve().solved, []);
  m.nodes.get("n").inputs = { ...m.nodes.get("n").inputs, T: { value: [0, 0, 0], expr: "{0, 0, index}", per_point: true } };
  assert.deepEqual(m.solve().solved, ["n"]);
  assert.equal(m.output("n").values.P[17], 2);
});

test("fast enough: Move on 1 000 000 points under 8 ms, 20 000 branches of a number each under 2 ms", () => {
  const b = crowd(10000, 100), s = one("transform.move", { G: { value: b }, T: { value: [0, 0, 1] } });
  s.solve();
  let z = 1;
  const move = best(() => { s.set("n", "T", [0, 0, ++z]); s.solve(); });
  assert.equal(s.output("n").values.P[2], z);
  const tree = graft(toTree(Array.from({ length: 20000 }, (_, i) => i), "number"));
  const a = one("maths.addition", { A: { value: tree }, B: { value: 1 } });
  a.solve();
  let k = 1;
  const add = best(() => { a.set("n", "B", ++k); a.solve(); });
  assert.equal(a.output("n").values[5], 5 + k); assert.equal(a.output("n").shape, tree.shape);
  console.log(`TIMES Move on 1 000 000 points: ${move.toFixed(2)} ms; Addition on 20 000 branches: ${add.toFixed(3)} ms`);
  assert.ok(move < 8, `Move took ${move.toFixed(2)} ms`);
  assert.ok(add < 2, `Addition took ${add.toFixed(3)} ms`);
});
