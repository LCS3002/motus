/* Package p6 (nodes/maths2.js) by hand: what the comparison with Grasshopper (tests/graph/nodes.test.mjs, pack p6) does
   not show. A Panel's text for the new values, past the worker too; Path Mapper's mappings as a node holds them; the
   calendar; the containers; a matrix shown as text; groups carried through. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { Solver } from "../../groundtrack/desktop_web/graph/core/solver.js";
import { Tree, Shape } from "../../groundtrack/desktop_web/graph/core/tree.js";
import { Sender, Receiver } from "../../groundtrack/desktop_web/graph/core/carry.js";
import { get, ofKey } from "../../groundtrack/desktop_web/graph/core/registry.js";
import "../../groundtrack/desktop_web/graph/nodes/index.js";
import { complex, matrix, group, parseTime, timeText, dayOf, dateOf, mappings, pathMap, even, invert } from "../../groundtrack/desktop_web/graph/nodes/maths2.js";

const solve = (nodes, wires = []) => { const s = new Solver(); s.load({ nodes, wires }); s.solve(); return s; };
const rows = (t) => t.rows();

test("the new values read as Grasshopper writes them, in a Panel and past the worker", () => {
  assert.equal(String(complex(3, -4)), "3 - 4i");
  assert.equal(String(complex(0.5, 2)), "0.5 + 2i");
  assert.equal(String(parseTime("2026-11-28 13:47:51")), "2026-11-28 13:47:51");
  assert.equal(String(parseTime("2026-11-28 13:47:51.25")), "2026-11-28 13:47:51.25");
  assert.equal(String(matrix(2, 2, [1, 2, 3, 4.5])), "1  2 · 3  4.5");                  // a Panel shows one item a line at " · "
  assert.equal(String(group([[1, 2, 3]], "walls")), "Group (walls) with 1 object");
  const t = new Tree([complex(1, 2), parseTime("2001-02-03 04:05:06")], Shape.list(2));
  const [back] = new Receiver().take(new Sender().pack([t]));                              // what the page gets from the worker: their text
  assert.deepEqual(Array.from(back.values), ["1 + 2i", "2001-02-03 04:05:06"]);
});

test("the calendar: day numbers both ways, leap years, the ends of .NET's", () => {
  for (const [y, m, d] of [[1, 1, 1], [1600, 2, 29], [1900, 3, 1], [1970, 1, 1], [2024, 2, 29], [2026, 11, 28], [9999, 12, 31]]) assert.deepEqual(dateOf(dayOf(y, m, d)), [y, m, d]);
  assert.equal(dayOf(1, 1, 1), 0);
  assert.equal(dayOf(1970, 1, 1), 719162);
  assert.equal(timeText(parseTime("0001-01-01 00:00:00.0000002")), "0001-01-01 00:00:00.0000002");
});

test("Construct Date, then Deconstruct Date: the same numbers; a day that is not there warns and gives nothing", () => {
  const s = solve([{ id: "d", type: get("maths.construct_date").id, inputs: { Y: { value: 2024 }, M: { value: 2 }, D: { value: 29 }, h: { value: 23 }, m: { value: 5 }, s: { value: 9 } } },
    { id: "x", type: "maths.deconstruct_date", inputs: {} }], [{ from: ["d", "D"], to: ["x", "D"] }]);
  assert.deepEqual(s.nodes.get("x").outputs.map((t) => t.values[0]), [2024, 2, 29, 23, 5, 9]);
  const bad = solve([{ id: "d", type: "maths.construct_date", inputs: { Y: { value: 2023 }, M: { value: 2 }, D: { value: 29 } } }]);
  assert.equal(bad.nodes.get("d").outputs[0].values[0], null);
  assert.match(bad.state("d").message, /2023 is not a leap year/);
});

test("Path Mapper: its mappings are the node's text, a line each; none: the tree as it came", () => {
  const t = Tree.from([[[0, 0], [1, 2, 3]], [[0, 1], [4, 5]], [[1, 0], [6]], [[1, 1], [7, 8, 9, 10]]]);
  assert.deepEqual(rows(pathMap(t, mappings("{A;B} -> {B}"))), [["{0}", [1, 2, 3, 6]], ["{1}", [4, 5, 7, 8, 9, 10]]]);
  assert.deepEqual(rows(pathMap(t, mappings("{A;B}(i) -> {i\\2}"))), [["{0}", [1, 2, 4, 5, 6, 7, 8]], ["{1}", [3, 9, 10]]]);
  assert.deepEqual(rows(pathMap(t, mappings("{A;B}(i) -> {A}(i)"))), [["{0}", [4, 5, 3]], ["{1}", [7, 8, 9, 10]]]);
  assert.deepEqual(rows(pathMap(t, mappings("{A;B} -> {B}\n{A;B} → {A;B;7}"))).map((r) => r[0]), ["{0}", "{0;0;7}", "{0;1;7}", "{1}", "{1;0;7}", "{1;1;7}"]);
  assert.throws(() => mappings("{A;B} {B}"), /A mapping reads/);
  const s = solve([{ id: "m", type: "sets.path_mapper", inputs: {}, params: { text: "{A} -> {A;5}" } }, { id: "src", type: "params.data", inputs: { D: { value: 1 } } }],
    [{ from: ["src", "D"], to: ["m", "D"] }]);
  assert.deepEqual(rows(s.nodes.get("m").outputs[0]), [["{0;5}", [1]]]);
  const none = solve([{ id: "m", type: "sets.path_mapper", inputs: {} }, { id: "src", type: "params.data", inputs: { D: { value: 1 } } }], [{ from: ["src", "D"], to: ["m", "D"] }]);
  assert.deepEqual(rows(none.nodes.get("m").outputs[0]), [["{0}", [1]]]);
});

test("a half rounds to the even number, as .NET's Math.Round", () => {
  assert.deepEqual([0.5, 1.5, 2.5, -0.5, -1.5, 178.5, 2.4, 2.6].map(even), [0, 2, 2, -0, -2, 178, 2, 3]);
});

test("a matrix: built, shown as text by Display Matrix, inverted back", () => {
  const s = solve([{ id: "c", type: "maths.construct_matrix", inputs: { R: { value: 2 }, C: { value: 2 }, V: { value: [4, 7, 2, 6] } } },
    { id: "v", type: "maths.display_matrix", inputs: {} }], [{ from: ["c", "M"], to: ["v", "M"] }]);
  assert.deepEqual(Array.from(s.nodes.get("v").outputs[0].values), ["4  7 · 2  6"]);
  const [inv, ok] = invert(matrix(2, 2, [4, 7, 2, 6]), 0);
  assert.ok(ok);
  const [back] = invert(inv, 0);
  back.v.forEach((x, i) => assert.ok(Math.abs(x - [4, 7, 2, 6][i]) < 1e-12));
});

test("the containers: Complex, Time, Matrix, Guid, File Path, Culture, Unit System, Group and Transform Matrix pass on what they get", () => {
  for (const k of ["Params/Primitive/Complex", "Params/Primitive/Time", "Params/Primitive/Matrix", "Params/Primitive/Guid", "Params/Primitive/File Path",
    "Params/Primitive/Culture", "Params/Primitive/Unit System", "Params/Geometry/Group", "Transform/Util/Transform Matrix"]) {
    const d = ofKey(k);
    assert.ok(d && d.guid, k);
    const t = Tree.item("x");
    assert.equal(d.run([t], { params: {} })[0], t);
  }
});

test("a group: points and curves in, Ungroup gives them back; Split Group by index, wrapped", () => {
  const s = solve([{ id: "p", type: "params.point", inputs: { D: { value: [[1, 2, 3], [4, 5, 6], [7, 8, 9]] } } }, { id: "g", type: "transform.group", inputs: {} },
    { id: "u", type: "transform.ungroup", inputs: {} }, { id: "x", type: "transform.split_group", inputs: { I: { value: [4] }, W: { value: true } } }],
    [{ from: ["p", "D"], to: ["g", "G"] }, { from: ["g", "G"], to: ["u", "G"] }, { from: ["g", "G"], to: ["x", "G"] }]);
  const g = s.nodes.get("g").outputs[0].values[0];
  assert.equal(String(g), "Group with 3 objects");
  assert.deepEqual(Array.from(s.nodes.get("u").outputs[0].values), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(s.nodes.get("x").outputs.map((t) => t.values[0].items.map((p) => p[0])), [[4], [1, 7]]);
});
