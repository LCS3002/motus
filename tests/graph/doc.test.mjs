// doc.js (the definition file and its edits), display.js (what the view draws), worker.js (the messages).
import test from "node:test";
import assert from "node:assert/strict";
import { empty, check, read, write, apply, History, freshId } from "../../groundtrack/desktop_web/graph/core/doc.js";
import { display, pathLines } from "../../groundtrack/desktop_web/graph/core/display.js";
import { Session } from "../../groundtrack/desktop_web/graph/core/worker.js";
import { Paths, column } from "../../groundtrack/desktop_web/graph/core/paths.js";
import { toTree } from "../../groundtrack/desktop_web/graph/core/solver.js";

const demo = () => {
  let d = empty("demo");
  for (const e of [{ op: "add_node", node: { id: "a", type: "sets.series", pos: [0, 0], inputs: { C: { value: 3 } } } },
    { op: "add_node", node: { id: "b", type: "maths.addition", pos: [200, 0], inputs: { B: { value: 10 } } } },
    { op: "add_wire", wire: { from: ["a", "S"], to: ["b", "A"] } }]) d = apply(d, e).doc;
  return d;
};

test("a definition goes to text and back the same", () => {
  const d = demo(), t = write(d), r = read(t);
  assert.deepEqual(r.doc, d); assert.deepEqual(r.problems, []); assert.equal(write(r.doc), t);
  assert.throws(() => read("{"), /not JSON/);
  assert.throws(() => read("{\"format\": \"x\"}"), /not a motus definition/);
  assert.throws(() => check({ format: "motus-graph", version: 99 }), /newer/);
  assert.throws(() => write({ ...d, nodes: [{ id: "x", type: "y", inputs: { G: { value: new Float32Array(3) } } }] }), /not data/);
});

test("a file with faults is read as far as it is sound, and says what was left out; unknown keys stay", () => {
  const r = check({ format: "motus-graph", version: 1, later: 7, nodes: [{ id: "a", type: "t", extra: 1 }, { id: "a", type: "t" }, { type: "t" }, { id: "b", type: "t", pos: ["x", 0] }],
    wires: [{ from: ["a", "o"], to: ["b", "i"] }, { from: ["a", "o"], to: ["b", "i"] }, { from: ["a", "o"], to: ["gone", "i"] }], groups: [{ name: "g", nodes: ["a", "gone"] }], canvas: { zoom: -1 } });
  assert.equal(r.doc.nodes.length, 2); assert.equal(r.doc.nodes[0].extra, 1); assert.equal(r.doc.later, 7);
  assert.deepEqual(r.doc.nodes[1].pos, [0, 0]); assert.equal(r.doc.wires.length, 1); assert.deepEqual(r.doc.groups[0].nodes, ["a"]);
  assert.equal(r.doc.canvas.zoom, 1); assert.equal(r.problems.length, 3);
});

test("every edit can be undone, and shares what it did not change", () => {
  const d0 = demo(), h = new History(d0);
  const edits = [{ op: "move", id: "a", pos: [5, 6] }, { op: "input", id: "b", nick: "B", key: "value", value: 11 }, { op: "input", id: "b", nick: "A", key: "graft", value: true },
    { op: "node", id: "b", key: "nick", value: "sum" }, { op: "doc", key: "name", value: "other" }, { op: "remove_wire", wire: { from: ["a", "S"], to: ["b", "A"] } },
    { op: "batch", ops: [{ op: "add_node", node: { id: freshId(d0), type: "maths.addition" } }, { op: "add_wire", wire: { from: ["a", "S"], to: ["n3", "A"] } }] }, { op: "remove_node", id: "a" }];
  const states = [write(d0)];
  for (const e of edits) states.push(write(h.do(e)));
  assert.equal(h.doc.nodes.length, 2); assert.equal(h.doc.wires.length, 0);
  for (let k = edits.length - 1; k >= 0; k--) assert.equal(write(h.undo()), states[k], "undo of " + edits[k].op);
  assert.equal(h.undo(), null);
  for (let k = 1; k <= edits.length; k++) assert.equal(write(h.redo()), states[k], "redo of " + edits[k - 1].op);
  const moved = apply(d0, { op: "move", id: "a", pos: [1, 1] }).doc;
  assert.equal(moved.nodes[1], d0.nodes[1]); assert.equal(moved.wires, d0.wires); assert.deepEqual(d0.nodes[0].pos, [0, 0]);
  assert.throws(() => apply(d0, { op: "node", id: "a", key: "type", value: "x" }));
  assert.throws(() => apply(d0, { op: "move", id: "zz", pos: [0, 0] }), /no node/);
});

const batch = () => new Paths(Float32Array.of(0, 0, 0, 3, 0, 0, 3, 4, 0, 9, 9, 1, 9, 9, 3), Uint32Array.of(0, 3, 5),
  { speed: column("number", Float32Array.of(1, 1, 40, 5, 5)), kind: column("name", Uint8Array.of(0, 0, 0, 0, 1), ["solid", "predicted"]) }, {});

test("paths as the view draws them: the speed ramp, guesses white and dashed, distances for the dashes", () => {
  const l = pathLines(batch());
  assert.equal(l.count, 3);
  assert.deepEqual(Array.from(l.a.slice(3, 6)), [3, 0, 0]); assert.deepEqual(Array.from(l.b.slice(3, 6)), [3, 4, 0]);
  assert.deepEqual(Array.from(l.guess), [0, 0, 1]);
  assert.deepEqual(Array.from(l.rgb.slice(6, 9)), [255, 255, 255]);
  assert.notDeepEqual(Array.from(l.rgb.slice(0, 3)), Array.from(l.rgb.slice(3, 6)));     // 1 m/s and 40 m/s: the two ends of the ramp
  assert.deepEqual(Array.from(l.dash), [0, 3, 3, 7, 0, 2]);
  const d = display([toTree(batch(), "curve"), toTree([[1, 2, 3]], "point"), toTree([1, 2], "number")]);
  assert.equal(d.lines.count, 3); assert.equal(d.points.count, 1); assert.deepEqual(d.box, [0, 0, 0, 9, 9, 3]);
  assert.equal(display([toTree(batch(), "curve")], { draft: 2 }).lines.count, 2);
  assert.equal(display([]).box, null);
  const c = batch().withPoint("colour", column("colour", Uint32Array.of(0xff0000ff, 0xff0000ff, 0xff0000ff, 0xff00ff00, 0xff00ff00)));
  assert.deepEqual(Array.from(pathLines(c).rgb.slice(0, 3)), [255, 0, 0]);
});

test("the messages: a definition in, state and display out; the newest value wins", () => {
  const out = [], queue = [], s = new Session((m) => out.push(m), (f) => queue.push(f));
  const run = () => { while (queue.length) queue.shift()(); };
  const d = apply(demo(), { op: "add_node", node: { id: "m", type: "transform.move", inputs: { T: { value: [0, 0, 1] } } } }).doc;
  s.receive({ type: "doc", doc: d }); s.receive({ type: "show", ids: ["m"] }); s.receive({ type: "data", id: "m", nick: "G", value: batch(), seq: 1 });
  run();
  assert.deepEqual(out.map((m) => m.type), ["state", "display"]);
  assert.equal(out[0].nodes.b.status, "ok"); assert.deepEqual(out[0].nodes.b.counts, [3]);
  assert.equal(out[1].lines.count, 3); assert.equal(out[1].lines.a[2], 1); assert.equal(out[1].draft, false);
  out.length = 0;
  for (let z = 2; z <= 9; z++) s.receive({ type: "set", id: "m", nick: "T", value: [0, 0, z], seq: z, drag: true });
  assert.equal(queue.length, 1);                                    // eight values, one solve
  run();
  assert.deepEqual(out.map((m) => m.type), ["state", "display"]); assert.equal(out[1].seq, 9); assert.equal(out[1].lines.a[2], 9);
  out.length = 0;
  s.receive({ type: "set", id: "b", nick: "B", value: 1, seq: 10 }); run();
  assert.deepEqual(out.map((m) => m.type), ["state"]);              // not shown: nothing to draw again
  s.receive({ type: "read", id: "b", nick: "R", from: 1, count: 2, tag: "p" });
  assert.deepEqual(out[1], { type: "rows", tag: "p", total: 3, branches: 1, rows: [["{0;0}", ["2", "3"]]] });
  s.receive({ type: "read", id: "m", nick: "G", tag: "q" });
  assert.deepEqual(out[2].rows, [["{0}", ["Path (3 points)", "Path (2 points)"]]]);
});
