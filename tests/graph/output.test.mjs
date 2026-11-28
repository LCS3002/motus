/* motus > Output on the engine (nodes/motus.js): View gives a camera; Still, Video and Bake give nothing and keep
   what is wired into them for the page to read (ui/graph.js G.sinks). */
import test from "node:test";
import assert from "node:assert/strict";
import { Solver } from "../../groundtrack/desktop_web/graph/core/solver.js";
import { ofKey } from "../../groundtrack/desktop_web/graph/core/registry.js";
import "../../groundtrack/desktop_web/graph/nodes/index.js";

const id = (key) => { const d = ofKey(key); assert.ok(d, key + " is a node"); return d.id; };

test("View: a camera from a position, a target and a lens; none without a position", () => {
  const s = new Solver();
  s.load({ nodes: [{ id: "p", type: id("Vector/Point/Construct Point"), inputs: { X: { value: 60 }, Y: { value: -80 }, Z: { value: 50 } }, params: {} },
    { id: "v", type: "motus.view", inputs: { L: { value: 50 } }, params: {} }, { id: "bare", type: "motus.view", inputs: {}, params: {} },
    { id: "still", type: "motus.still", inputs: {}, params: {} }],
  wires: [{ from: ["p", "Pt"], to: ["v", "P"] }, { from: ["v", "V"], to: ["still", "V"] }, { from: ["p", "Pt"], to: ["still", "G"] }] });
  s.solve();
  const v = s.nodes.get("v").outputs[0].values[0];
  assert.deepEqual([v.kind, v.position, v.target, v.lens], ["view", [60, -80, 50], [0, 0, 0], 50]);
  assert.equal(s.nodes.get("bare").outputs[0] || null, null);
  const st = s.nodes.get("still");
  assert.notEqual(st.status, "error");
  assert.equal(st.outputs.length, 0);                                   // nothing comes out
  assert.equal(st.memo[0].tree.stride, 3);                              // what is wired into G is kept as it came: a point
  assert.equal(st.memo[1].tree.values[0], v);                           // and the View
});

test("Still, Video and Bake are the catalogue's rows, port for port", () => {
  const ports = { "motus.view": ["P", "T", "L"], "motus.still": ["G", "V", "S", "T"], "motus.video": ["G", "V", "D"], "motus.bake": ["G", "N"] };
  for (const [k, want] of Object.entries(ports)) {
    const d = ofKey("motus/Output/" + k.split(".")[1].replace(/^./, (c) => c.toUpperCase()));
    assert.equal(d.id, k);
    assert.deepEqual(d.inputs.map((p) => p.nick), want);
  }
});
