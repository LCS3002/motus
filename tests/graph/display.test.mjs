/* Display's tags and arrows (nodes/display.js MARKS: what the view writes and points), the widgets added beside
   them (MD Slider, Control Knob, Data Dam) and a real boolean out of the engine. */
import test from "node:test";
import assert from "node:assert/strict";
import { Solver } from "../../groundtrack/desktop_web/graph/core/solver.js";
import { Tree } from "../../groundtrack/desktop_web/graph/core/tree.js";
import "../../groundtrack/desktop_web/graph/nodes/index.js";
import { MARKS, MOST } from "../../groundtrack/desktop_web/graph/nodes/display.js";

const pts = (...xyz) => Tree.list(Float32Array.from(xyz), 3), col = (...c) => Tree.list(Uint8Array.from(c), 4);

test("Text Tag: a tag a point, the longest list, the last text and colour again; black reads as none", () => {
  const m = MARKS["display.text_tag"]([pts(0, 0, 0, 1, 2, 3, 4, 5, 6), Tree.list(["a", "b"]), col(255, 0, 0, 255, 0, 0, 0, 255)]);
  assert.deepEqual(m.labels.map((l) => [l.at, l.text, l.colour]), [[[0, 0, 0], "a", [255, 0, 0]], [[1, 2, 3], "b", null], [[4, 5, 6], "b", null]]);
  assert.equal(m.arrows.length, 0);
  assert.equal(MARKS["display.text_tag"]([pts(0, 0, 0), null, null]).labels.length, 0);            // no text: nothing written
  const typed = MARKS["display.text_tag"]([Tree.list(["1,2,3"]), Tree.list(["p"]), Tree.list(["0,128,255"])]);      // a Panel's lines
  assert.deepEqual(typed.labels, [{ at: [1, 2, 3], text: "p", colour: [0, 128, 255] }]);
});

test("Text Tag 3D: in its plane, its size in metres, its justification", () => {
  const plane = Tree.list(Float64Array.of(1, 2, 3, 1, 0, 0, 0, 1, 0), 9);
  const [l] = MARKS["display.text_tag_3d"]([plane, Tree.list(["x"]), Tree.list(Float64Array.of(2.5)), null, null]).labels;
  assert.deepEqual([l.at, l.size, l.just, l.plane.length, l.colour], [[1, 2, 3], 2.5, 7, 9, null]);
});

test("Point List numbers the points of every branch from 0; Point Order points from each to the next", () => {
  const two = Tree.from([[[0], Float32Array.of(0, 0, 0, 1, 0, 0)], [[1], Float32Array.of(5, 5, 0, 6, 5, 0, 7, 5, 0)]], 3);
  assert.deepEqual(MARKS["display.point_list"]([two]).labels.map((l) => l.text), ["0", "1", "0", "1", "2"]);
  const o = MARKS["display.point_order"]([two]).arrows;
  assert.deepEqual(o.map((a) => [a.a[0], a.b[0]]), [[0, 1], [5, 6], [6, 7]]);                       // none from one branch into the next
});

test("Vector Display: an arrow from the anchor along the vector; no anchor: from the origin; a null vector: none", () => {
  const a = MARKS["display.vector_display"]([pts(1, 1, 0, 2, 2, 0), pts(0, 0, 3)]).arrows;
  assert.deepEqual(a.map((x) => [x.a, x.b]), [[[1, 1, 0], [1, 1, 3]], [[2, 2, 0], [2, 2, 3]]]);
  assert.deepEqual(MARKS["display.vector_display"]([null, pts(1, 0, 0, 0, 0, 0)]).arrows, [{ a: [0, 0, 0], b: [1, 0, 0], colour: null }]);
  assert.deepEqual(MARKS["display.vector_display_ex"]([pts(0, 0, 0), pts(0, 1, 0), col(10, 20, 30, 255)]).arrows[0].colour, [10, 20, 30]);
});

test("no more than MOST tags a node, and it says so", () => {
  const many = Tree.list(new Float32Array(3 * (MOST + 50)), 3), m = MARKS["display.point_list"]([many]);
  assert.equal(m.labels.length, MOST); assert.equal(m.cut, true);
  assert.equal(MARKS["display.point_list"]([pts(0, 0, 0)]).cut, false);
});

test("the Display nodes solve with nothing out and keep what came in; MD Slider, Control Knob, Data Dam", () => {
  const s = new Solver();
  s.load({ nodes: [{ id: "pad", type: "params.md_slider", inputs: {}, params: { px: 0.25, py: 2 } }, { id: "knob", type: "params.control_knob", inputs: {}, params: { value: 7.5, min: 0, max: 10 } },
    { id: "dam", type: "params.data_dam", inputs: {}, params: {} }, { id: "list", type: "display.point_list", inputs: {}, params: {} },
    { id: "tag", type: "display.text_tag", inputs: {}, params: {} }, { id: "vec", type: "display.vector_display", inputs: {}, params: {} }],
  wires: [{ from: ["pad", "P"], to: ["dam", "A"] }, { from: ["dam", "A"], to: ["list", "P"] }, { from: ["pad", "P"], to: ["vec", "A"] }, { from: ["pad", "P"], to: ["vec", "V"] }] });
  s.solve();
  const pad = s.nodes.get("pad").outputs[0];
  assert.deepEqual([pad.stride, Array.from(pad.values)], [3, [0.25, 1, 0]]);                        // x and y held 0 to 1
  assert.deepEqual(Array.from(s.nodes.get("knob").outputs[0].values), [7.5]);
  assert.equal(s.nodes.get("dam").outputs[0].values, pad.values);                                    // let through as it is
  for (const id of ["list", "tag", "vec"]) { assert.notEqual(s.nodes.get(id).status, "error", id); assert.equal(s.nodes.get(id).outputs.length, 0); }
  assert.deepEqual(MARKS["display.point_list"](s.nodes.get("list").memo.map((m) => m && m.tree)).labels, [{ at: [0.25, 1, 0], text: "0", colour: null }]);
  assert.equal(MARKS["display.vector_display"](s.nodes.get("vec").memo.map((m) => m && m.tree)).arrows.length, 1);
});
