// The page's model (ui/graph.js) on the engine, in node: a node's key (two of one name in a tab), the definition as
// it is kept and written, undo on doc.js's History, and solving in the worker (core/worker.js, core/carry.js).
// A synthetic pass: three paths of two cameras. No DOM: the page's script gets a window of its own.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { engine } from "../../groundtrack/desktop_web/graph/ui/engine_core.js";
import { Session } from "../../groundtrack/desktop_web/graph/core/worker.js";
import { Sender, Receiver } from "../../groundtrack/desktop_web/graph/core/carry.js";
import { Solver } from "../../groundtrack/desktop_web/graph/core/solver.js";
import { Tree } from "../../groundtrack/desktop_web/graph/core/tree.js";
import { Paths } from "../../groundtrack/desktop_web/graph/core/paths.js";
import { diff, apply, History, empty, check } from "../../groundtrack/desktop_web/graph/core/doc.js";
import * as registry from "../../groundtrack/desktop_web/graph/core/registry.js";

const UI = new URL("../../groundtrack/desktop_web/graph/ui/", import.meta.url);
const src = (name) => fs.readFileSync(new URL(name, UI), "utf8");
const b64 = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString("base64");

function pass() {                                                   // 3 paths (12, 9, 20 points) of 2 cameras, as graph.py pass_data gives one
  const sizes = [12, 9, 20], n = 41, P = new Float32Array(n * 3), V = new Float32Array(n), T = new Float32Array(n), start = [0];
  let at = 0;
  sizes.forEach((m, p) => { for (let i = 0; i < m; i++, at++) { P[at * 3] = i * (p + 1); P[at * 3 + 1] = p * 5; V[at] = 1 + p + i * 0.1; T[at] = i * 0.5; } start.push(at); });
  return { site: "Demo", id: "20261104-191635", run: "demo/v1", when: "4 Nov 19:16", cameras: ["cam 1", "cam 2"], duration: 10, points: n, paths: 3,
    P: b64(P), V: b64(V), T: b64(T), H: b64(new Float32Array(n)), S: b64(new Uint8Array(n)), F: b64(new Uint8Array(n)), K: b64(new Uint8Array(n)), C: b64(new Uint8Array(n)),
    start: b64(Uint32Array.from(start)), len: b64(Float32Array.from(sizes, (m, p) => (m - 1) * (p + 1))), cam: b64(Uint8Array.of(0, 1, 1)), ramp: b64(new Uint8Array(768)),
    kinds: ["solid", "predicted"], causes: ["none"], aerial: null, grounds: [] };
}
/* the solver's worker as the page meets it: messages are copied both ways, as between threads */
class FakeWorker {
  constructor() {
    this.sent = []; this.queue = []; this.dead = false;
    this.session = new Session((m, transfer) => { const c = structuredClone(m, { transfer: transfer || [] }); setTimeout(() => { if (!this.dead && this.onmessage) this.onmessage({ data: c }); }, 0); },
      (f) => setTimeout(f, 0));
  }
  postMessage(m) { this.sent.push(m.type); const c = structuredClone(m); setTimeout(() => { if (!this.dead) this.session.receive(c); }, 0); }
  terminate() { this.dead = true; }
}
globalThis.Worker = FakeWorker;                                     // the page asks whether there are workers at all
/** The page's model on a window of its own. thread: "", "page" or "worker". */
function page({ thread = "page", worker = () => new FakeWorker(), data = true } = {}) {
  const made = [];
  const window = { MotusEngine: { ...engine, worker: () => { const w = worker(); made.push(w); return w; } }, location: { search: thread ? "?thread=" + thread : "" } };
  if (data) { window.MOTUS_PASS = pass(); window.MOTUS_PASSES = [{ id: "20261104-191635", when: "4 Nov 19:16" }]; }
  new Function("window", src("catalogue.js"))(window);
  new Function("window", src("graph.js"))(window);
  window.Graph.workers = made;
  return window.Graph;
}
const settle = async (G) => { for (let i = 0; i < 200 && (G.solving || i < 3); i++) await new Promise((ok) => setTimeout(ok, 2)); };
const by = (G, name) => G.nodes.find((n) => n.name === name);

test("a node's key is its tab, panel and name: two of one name in a tab are two nodes", () => {
  const G = page({ data: false }), keys = new Set(G.CAT.map((r) => r.key));
  assert.equal(keys.size, G.CAT.length);                            // no two rows share a key
  const a = G.ROW.get("Maths/Polynomials/Natural logarithm"), b = G.ROW.get("Maths/Util/Natural logarithm");
  assert.ok(a && b && a !== b);
  assert.equal(G.ROW.get("Maths/Natural logarithm"), G.CAT.find((r) => r.t === "Maths" && r.n === "Natural logarithm"));       // the short name: the first, as before
  const c1 = G.ROW.get("Maths/Domain/Construct Domain²"), c2 = G.ROW.get("Maths/Domain/Construct Domain² #2");
  assert.ok(c1 && c2 && c1 !== c2 && c1.n === c2.n);
  assert.notEqual(engine.guidOf(c1.key), engine.guidOf(c2.key));
  assert.equal(G.ROW.get("motus/Pass").key, "motus/Source/Pass");
  // every node the engine has is found from its own row, and from no other (one without a row cannot be placed: not the page's to find)
  let found = 0;
  for (const d of registry.all()) {
    const rows = G.CAT.filter((r) => r.t === d.tab && r.p === d.panel && r.n === d.name), mine = rows.filter((r) => !d.guid || !engine.guidOf(r.key) || engine.guidOf(r.key) === d.guid);
    if (!mine.length) continue;
    assert.ok(G.isLive(mine[0]), d.id + " computes from its row"); found++;
  }
  assert.ok(found >= 240);
  for (const r of G.CAT) if (G.isLive(r)) {
    const g = engine.guidOf(r.key), d = (g && registry.ofGuid(g)) || registry.ofKey(r.key);
    assert.ok(d && d.tab === r.t && d.panel === r.p && d.name === r.n, r.key);
    if (g && d.guid) assert.equal(d.guid, g, r.key);
  }
});

test("the registry finds a node by tab, panel and name; the short form finds the first of that name", () => {
  const run = () => [null];
  registry.define({ id: "test.ln_a", name: "Twin", tab: "TestTab", panel: "One", form: "columns", run });
  registry.define({ id: "test.ln_b", name: "Twin", tab: "TestTab", panel: "Two", form: "columns", run });
  try {
    assert.equal(registry.ofKey("TestTab/One/Twin").id, "test.ln_a");
    assert.equal(registry.ofKey("TestTab/Two/Twin").id, "test.ln_b");
    assert.equal(registry.ofKey("TestTab/Twin").id, "test.ln_a");
    assert.equal(registry.ofKey("TestTab/Three/Twin"), null);
  } finally { registry.forget("test.ln_a"); registry.forget("test.ln_b"); }
  assert.equal(registry.ofKey("TestTab/Twin"), null);
  assert.equal(registry.ofKey("Transform/Euclidean/Move"), registry.ofKey("Transform/Move"));
});

test("the two Natural logarithms and the two Construct Domain² can both be placed, kept and read back", () => {
  const G = page();
  const rows = ["Maths/Polynomials/Natural logarithm", "Maths/Util/Natural logarithm", "Maths/Domain/Construct Domain²", "Maths/Domain/Construct Domain² #2"].map((k) => G.ROW.get(k));
  rows.forEach((r, i) => G.add(r, i * 100, 0));
  assert.deepEqual(G.nodes.map((n) => n.key), rows.map((r) => r.key));
  const text = G.save(), H = page();
  assert.ok(H.load(text));
  assert.deepEqual(H.nodes.map((n) => n.row.x), rows.map((r) => r.x));           // each is its own row again, not the first of its name
  assert.deepEqual(H.nodes.map((n) => n.ins.length), rows.map((r) => r.i.length));
});

test("the definition as it is written: nodes, wires, values, layout and the pass's name; no data", () => {
  const G = page();
  G.demo();
  G.name = "Walls";
  G.layout = () => ({ pan: [12, -7], zoom: 1.5, auto: false });
  const text = G.save(), d = JSON.parse(text);
  assert.equal(d.format, "motus-graph"); assert.equal(d.name, "Walls"); assert.equal(d.site, "Demo");
  assert.deepEqual(d.pass, { id: "20261104-191635", when: "4 Nov 19:16", run: "demo/v1" });
  assert.deepEqual(d.canvas, { pan: [12, -7], zoom: 1.5, auto: false });
  assert.equal(d.nodes.length, 8); assert.equal(d.wires.length, 7); assert.equal(d.groups.length, 1);
  assert.deepEqual(Object.keys(d).sort(), ["canvas", "format", "groups", "name", "nodes", "pass", "site", "version", "view", "wires"]);
  const longer = d.nodes.find((n) => n.name === "Longer than");
  assert.deepEqual(longer.params, { value: 12, min: 0, max: 40, dec: 1 }); assert.equal(longer.type, "Params/Input/Number Slider");
  const walls = d.nodes.find((n) => n.type === "motus/Shape/Extrude By");
  assert.deepEqual(walls.inputs, { H: { value: 0.5, expr: "speed × x" }, D: { value: "Z" } });      // the Direction (up, or a vector) is written; what cannot be set (the base) is not
  assert.deepEqual(d.nodes.find((n) => n.type === "motus/Source/Pass").inputs, {});    // which pass is open is the page's, not the definition's
  assert.deepEqual(d.wires[0], { from: ["n1", "D"], to: ["n3", "C"], id: d.wires[0].id });
  for (const n of d.nodes) for (const v of [...Object.values(n.params), ...Object.values(n.inputs).flatMap((c) => Object.values(c))]) assert.ok(["number", "string", "boolean"].includes(typeof v));
  assert.ok(text.length < 4000);                                    // 41 points went in: none came out
  // read back, on another page: the same nodes, wires and values; undo starts again
  const H = page(), r = H.load(text);
  assert.equal(r.name, "Walls"); assert.equal(r.lost, 0); assert.deepEqual(r.canvas, { pan: [12, -7], zoom: 1.5, auto: false });
  assert.equal(H.content(), G.content());
  assert.equal(H.undo(), false);
  assert.equal(G.describe(G.value(by(G, "Extrude By").id, 0)), H.describe(H.value(by(H, "Extrude By").id, 0)));
  // a node this page does not know is left out and counted; a file that is no definition is refused
  d.nodes.push({ id: "n99", type: "Nowhere/No/Node", pos: [0, 0] }); d.wires.push({ from: ["n99", "A"], to: ["n3", "C"] });
  const K = page(), k = K.load(JSON.stringify(d));
  assert.equal(k.lost, 1); assert.equal(K.nodes.length, 8); assert.equal(K.wires.length, 7);
  assert.throws(() => K.load("{\"format\": \"other\"}"), /not a motus definition/);
  assert.equal(K.load(JSON.stringify({ format: "motus-graph", version: 1, nodes: [] })), false);
  assert.equal(K.nodes.length, 8);                                  // and what was on the canvas stays
});

test("a definition kept before the panel was in the key (localStorage) still opens", () => {
  const old = { seq: 9, nodes: [
    { id: 1, key: "motus/Pass", name: "Pass", x: -54, y: 60, preview: false, ins: [{ value: "17 Nov 21:46" }] },
    { id: 2, key: "Params/Number Slider", name: "Longer than", x: 40, y: 222, value: 7, min: 0, max: 40, dec: 1, ins: [] },
    { id: 3, key: "motus/Filter", name: "Filter", x: 252, y: 96, preview: true, ins: [{}, { value: 0, expr: "length > x" }] },
    { id: 4, key: "Transform/Rotate", name: "Rotate", x: 400, y: 96, preview: true, ins: [{}, { value: 90, deg: true }, { value: "XY" }] },
    { id: 5, key: "Maths/Natural logarithm", name: "Natural logarithm", x: 0, y: 400, ins: [{}] },
    { id: 6, key: "Gone/Node", name: "?", x: 0, y: 0, ins: [] }],
    wires: [[7, 1, 0, 3, 0], [8, 2, 0, 3, 1], [9, 3, 0, 4, 0], [10, 6, 0, 4, 0]], groups: [{ id: 11, name: "Group", ids: [3, 4, 6] }] };
  const G = page(), r = G.load(JSON.stringify(old));
  assert.ok(r); assert.equal(r.name, "");
  assert.deepEqual(G.nodes.map((n) => [n.id, n.key]), [[1, "motus/Source/Pass"], [2, "Params/Input/Number Slider"], [3, "motus/Data/Filter"], [4, "Transform/Euclidean/Rotate"], [5, G.ROW.get("Maths/Natural logarithm").key]]);
  assert.deepEqual(G.wires.map((w) => [w.id, w.a, w.o, w.b, w.i]), [[7, 1, 0, 3, 0], [8, 2, 0, 3, 1], [9, 3, 0, 4, 0]]);
  assert.deepEqual(G.groups, [{ id: 11, name: "Group", ids: [3, 4] }]);
  assert.equal(by(G, "Longer than").value, 7); assert.equal(by(G, "Filter").ins[1].expr, "length > x"); assert.equal(by(G, "Rotate").ins[1].deg, true); assert.equal(by(G, "Rotate").ins[1].value, 90);
  assert.equal(by(G, "Pass").ins[0].value, "4 Nov 19:16");          // the pass that is open now, not the one it was kept on
  assert.equal(G.value(3, 0).count, 3);                             // and it solves: longer than 7 m is every path
  const n = G.add(G.ROW.get("Params/Panel"), 0, 0);
  assert.ok(n.id > 11);                                             // a new node takes no number that is in use
});

test("undo and redo are the engine's History: steps are edits, and what comes back is what was", () => {
  const G = page();
  G.demo();
  const c0 = G.content(), slider = by(G, "Height scale"), walls = by(G, "Extrude By"), wall0 = G.describe(G.value(walls.id, 0));
  assert.deepEqual(G.steps(), [0, 0]);
  // a slider dragged: one checkpoint, many values, one step
  G.checkpoint(); for (const v of [0.6, 0.9, 1.2]) { slider.value = v; G.touch(); }
  const c1 = G.content();
  // a node added and wired (two checkpoints, as the canvas makes them)
  G.checkpoint(); const move = G.add(G.ROW.get("Transform/Move"), 900, 250);
  G.checkpoint(); const w = G.connect(walls.id, 0, move.id, 0);
  const c3 = G.content(), ids = [move.id, w.id];
  // a checkpoint that nothing follows, and one that is dropped, leave no step
  G.checkpoint(); G.checkpoint(); G.drop();
  assert.deepEqual(G.steps(), [3, 0]);
  // a node moved, renamed, its lamp put out; then deleted with its wires and its place in the group
  G.checkpoint(); walls.x += 40; walls.y -= 10; walls.preview = false; G.touch();
  const c4 = G.content();
  G.checkpoint(); G.remove([walls.id]);
  assert.equal(G.groups[0].ids.length, 1); assert.equal(G.wires.length, 5);
  assert.deepEqual(G.steps(), [5, 0]);
  assert.ok(G.undo()); assert.equal(G.content(), c4);
  assert.deepEqual(G.groups[0].ids.length, 2); assert.equal(G.wires.length, 8);
  assert.ok(G.undo()); assert.equal(G.content(), c3);
  assert.deepEqual([G.nodes.find((n) => n.name === "Move").id, G.wires[G.wires.length - 1].id], ids);       // the same numbers: what points at them still does
  assert.ok(G.undo()); assert.ok(G.undo()); assert.equal(G.content(), c1);
  assert.equal(by(G, "Height scale").value, 1.2);
  assert.ok(G.undo()); assert.equal(G.content(), c0);
  assert.equal(G.describe(G.value(by(G, "Extrude By").id, 0)), wall0);             // and it is solved again
  assert.equal(G.undo(), false); assert.deepEqual(G.steps(), [0, 5]);
  for (const c of [c1, null, c3, c4]) { assert.ok(G.redo()); if (c) assert.equal(G.content(), c); }
  assert.ok(G.redo()); assert.equal(G.redo(), false);
  assert.equal(G.nodes.some((n) => n.name === "Extrude By"), false);
  // a change after an undo: what was undone cannot come back
  assert.ok(G.undo()); G.checkpoint(); by(G, "Longer than").value = 3; G.touch();
  assert.equal(G.redo(), false); assert.deepEqual(G.steps(), [5, 0]);
  // a wire picked up and put back (the canvas: checkpoint, cut, undo)
  const before = G.content(), first = G.wires[0];
  G.checkpoint(); G.cut(first.id); assert.ok(G.undo()); assert.equal(G.content(), before); assert.equal(G.wires[0].id, first.id);
  // copy and paste is one step; the order of the nodes (which is in front) comes back too
  G.select([by(G, "Filter").id, by(G, "Longer than").id]); G.copy();
  const made = G.paste(40, 40);
  assert.equal(made.length, 2); assert.equal(G.wires.length, 9); assert.equal(made[1].ins.length, by(G, "Filter").ins.length);
  G.checkpoint(); G.front(G.nodes[0].id);
  const order = G.nodes.map((n) => n.id);
  assert.ok(G.undo()); assert.notDeepEqual(G.nodes.map((n) => n.id), order);
  assert.ok(G.redo()); assert.deepEqual(G.nodes.map((n) => n.id), order);
  assert.ok(G.undo()); assert.ok(G.undo()); assert.equal(G.content(), before);
});

test("doc.js diff: the edit that makes one definition into another, and History takes it back", () => {
  const a = check({ format: "motus-graph", version: 1, nodes: [{ id: "a", type: "t", pos: [0, 0], inputs: { A: { value: 1, expr: "x" } }, params: { v: 1 } }, { id: "b", type: "t", pos: [1, 1] }, { id: "c", type: "t" }],
    wires: [{ from: ["a", "o"], to: ["b", "i"], id: 4 }, { from: ["b", "o"], to: ["c", "i"], id: 5 }], groups: [{ name: "g", nodes: ["a", "b"] }] }).doc;
  const b = check({ format: "motus-graph", version: 1, later: 3, nodes: [{ id: "c", type: "other" }, { id: "d", type: "t", pos: [5, 5] }, { id: "a", type: "t", pos: [9, 0], inputs: { A: { value: 2 }, B: { degrees: true } }, params: { v: 2 }, name: "A" }],
    wires: [{ from: ["d", "o"], to: ["c", "i"], id: 9 }, { from: ["a", "o"], to: ["c", "i"], id: 8 }], groups: [] }).doc;
  const e = diff(a, b), h = new History(a);
  assert.deepEqual(h.do(e), b);
  assert.deepEqual(h.doc.nodes.map((n) => n.id), ["c", "d", "a"]); assert.deepEqual(h.doc.wires.map((w) => w.id), [9, 8]);       // in b's order
  assert.deepEqual(h.undo(), a); assert.deepEqual(h.redo(), b);
  assert.deepEqual(diff(b, b).ops, []); assert.deepEqual(diff(a, JSON.parse(JSON.stringify(a))).ops, []);
  assert.deepEqual(diff(a, { ...a, nodes: [a.nodes[1], a.nodes[0], a.nodes[2]] }).ops, [{ op: "order", nodes: ["b", "a", "c"] }]);
  assert.deepEqual(diff(a, { ...a, wires: [a.wires[1], a.wires[0]] }).ops.map((o) => o.op), ["order"]);
  assert.deepEqual(diff(a, apply(a, { op: "move", id: "b", pos: [3, 4] }).doc).ops, [{ op: "move", id: "b", pos: [3, 4] }]);
  assert.deepEqual(diff(a, apply(a, { op: "input", id: "a", nick: "A", key: "value", value: 7 }).doc).ops, [{ op: "input", id: "a", nick: "A", key: "value", value: 7 }]);
  assert.throws(() => apply(a, { op: "order", nodes: ["a", "b"] }), /every node once/);
  assert.throws(() => apply(a, { op: "order", wires: [a.wires[0]] }), /every wire once/);
  assert.deepEqual(diff(empty(), empty()).ops, []);
});

test("what crosses to the page: a thing is sent once, and what did not change is the same object", () => {
  const s = new Solver(), send = new Sender(), recv = new Receiver();
  engine.setPass(engine.passFromPage({ P: new Float32Array(18), start: Uint32Array.of(0, 2, 6), V: new Float32Array(6), T: new Float32Array(6), H: new Float32Array(6), K: new Uint8Array(6), C: new Uint8Array(6),
    F: new Uint8Array(6), S: new Uint8Array(6), cam: Uint8Array.of(0, 1), cams: ["a", "b"], kinds: ["solid"], causes: ["none"], np: 2, duration: 3 }));
  const doc = (z) => ({ nodes: [{ id: "p", type: "motus.pass" }, { id: "m", type: "transform.move", inputs: { T: { value: [0, 0, z] } } }, { id: "t", type: "motus.colour_by", inputs: { B: { value: "time" } } }],
    wires: [{ from: ["p", "D"], to: ["m", "G"] }, { from: ["m", "G"], to: ["t", "C"] }] });
  const trees = () => ["p", "m", "t"].map((id) => s.nodes.get(id).outputs[0]);
  const cross = () => { const p = send.pack(trees()), m = structuredClone({ refs: p.refs, made: p.made, gone: p.gone }, { transfer: p.transfer }); return { m, out: recv.take(m) }; };
  s.load(doc(1)); s.solve();
  const a = cross(), [p1, m1, t1] = a.out, mine = trees();
  assert.ok(p1 instanceof Tree && p1.values instanceof Paths && m1.values instanceof Paths);
  assert.deepEqual(Array.from(m1.values.P), Array.from(mine[1].values.P)); assert.equal(m1.values.P[2], 1);
  assert.notEqual(m1.values.P, mine[1].values.P);                   // a copy: the worker keeps its own
  assert.equal(mine[1].values.P.length, 18);                        // which was not taken from it
  assert.equal(m1.values.point.speed.values, p1.values.point.speed.values);       // Move shares the pass's data on the page too
  assert.equal(m1.shape, p1.shape); assert.equal(t1.values.P, m1.values.P); assert.equal(t1.values.look.colour, "time");
  assert.deepEqual(p1.shape.paths, [[0], [1]]); assert.deepEqual(m1.values.path.camera.names, ["a", "b"]);
  // nothing changed: nothing is sent, and the same objects come back
  const b = cross();
  assert.equal(b.m.made.length, 0); assert.deepEqual(b.m.gone, []);
  assert.ok(b.out.every((t, i) => t === a.out[i]));
  // Move's vector changed: its points and the trees after it are new, the pass and its data are not sent again
  s.load(doc(2)); s.solve();
  const c = cross(), kinds = c.m.made.map((d) => d.k).sort().join("");
  assert.equal(c.out[0], p1); assert.notEqual(c.out[1], m1); assert.equal(c.out[1].values.P[2], 2);
  assert.equal(kinds, "cpptt");                                     // one column (the points), two batches, two trees
  assert.equal(c.out[1].values.point.speed.values, p1.values.point.speed.values);
  assert.ok(c.m.gone.length >= 3);                                  // the old points, batches and trees: forgotten on both sides
  assert.equal(recv.objs.size, send.held.size);
  // text and other plain values cross as they are
  const txt = new Tree(["a", "b", null], p1.shape.constructor.list(3));
  assert.deepEqual(recv.take(structuredClone(send.pack([txt]))).map((t) => t.values), [["a", "b", null]]);
  assert.throws(() => new Receiver().take({ refs: [5], made: [], gone: [] }), /does not hold/);
});

test("the worker's messages: the pass, a definition, every node's trees back; the newest definition wins", async () => {
  const out = [], queue = [], s = new Session((m, transfer) => out.push(structuredClone(m, { transfer: transfer || [] })), (f) => queue.push(f));
  const run = async () => { for (let i = 0; i < 50; i++) { while (queue.length) queue.shift()(); await null; await null; } };
  const D = { P: Float32Array.from({ length: 18 }, (_, i) => i), start: Uint32Array.of(0, 2, 6), V: new Float32Array(6), T: new Float32Array(6), H: new Float32Array(6), K: new Uint8Array(6), C: new Uint8Array(6),
    F: new Uint8Array(6), S: new Uint8Array(6), cam: Uint8Array.of(0, 1), cams: ["a", "b"], kinds: ["solid"], causes: ["none"], np: 2, duration: 3 };
  const doc = (z) => ({ nodes: [{ id: "2", type: "transform.move", inputs: { T: { value: [0, 0, z] } } }, { id: "1", type: "motus.pass" }, { id: "9", type: "no.such" }], wires: [{ from: ["1", "D"], to: ["2", "G"] }] });
  s.receive({ type: "pass", pass: D, info: "a pass" });
  for (let z = 1; z <= 5; z++) s.receive({ type: "solve", seq: z, doc: doc(z) });
  await run();
  assert.deepEqual(out.map((m) => [m.type, m.seq]), [["solved", 5]]);          // five definitions, one answer: the last
  const m = out[0], recv = new Receiver(), trees = recv.take(m);
  assert.deepEqual(m.nodes.map(([id, n]) => [id, n.status, n.outs, n.args]), [["2", "ok", 2, 2], ["1", "ok", 4, 1], ["9", "error", 0, 0]]);       // in the definition's order, not the numbers'
  assert.equal(trees.length, 9);                                    // Move's 2 outputs and 2 inputs, Pass's 4 outputs and 1 input
  assert.equal(trees[4].values.count, 2); assert.equal(trees[7].values[0], "a pass");
  assert.equal(trees[0].values.P[2], 2 + 5);                        // the pass's z, moved by the last vector
  assert.equal(trees[2], trees[4]);                                 // Move's input is the Pass's output: one object
  s.receive({ type: "solve", seq: 6, doc: doc(5) }); await run();
  assert.equal(out[1].made.length, 0);                              // nothing changed: nothing crosses
  s.receive({ type: "solve", seq: 7, doc: { nodes: [{ id: "1", type: "motus.pass" }], wires: [["bad"]] } }); await run();
  assert.equal(out[2].type, "error");
  s.receive({ type: "solve", seq: 8, doc: doc(6) }); await run();
  assert.equal(out[3].type, "solved"); assert.equal(new Receiver().take(out[3])[0].values.P[2], 2 + 6);       // after a failure everything is sent again
});

test("a long solve is cut into slices: a newer definition takes over between two", async () => {
  const ran = [];
  registry.define({ id: "test.slow", name: "Slow", tab: "Test", panel: "Test", form: "tree", inputs: [{ nick: "A", access: "tree", optional: true }], outputs: [{ nick: "R" }],
    run: (trees, node) => { ran.push(node.id + ":" + node.params.k); const t = performance.now(); while (performance.now() - t < 10); return [Tree.item(node.params.k)]; } });
  try {
    const out = [], queue = [], s = new Session((m) => out.push(m), (f) => queue.push(f));
    const doc = (k) => ({ nodes: ["a", "b", "c"].map((id) => ({ id, type: "test.slow", params: { k: id === "c" ? k : 0 } })), wires: [{ from: ["a", "R"], to: ["b", "A"] }, { from: ["b", "R"], to: ["c", "A"] }] });
    s.receive({ type: "solve", seq: 1, doc: doc(1) });
    queue.shift()();                                                // the first slice: a ran (10 ms, over the slice's 8), then it gives way
    await null; await null;
    assert.deepEqual(ran, ["a:0"]); assert.equal(out.length, 0); assert.equal(queue.length, 1);
    s.receive({ type: "solve", seq: 2, doc: doc(2) });              // a newer definition comes in while it waits
    for (let i = 0; i < 20; i++) { while (queue.length) queue.shift()(); await null; await null; }
    assert.deepEqual(ran, ["a:0", "b:0", "c:2"]);                   // a was not solved again; c only with the newer value
    assert.deepEqual(out.map((m) => [m.type, m.seq]), [["solved", 2]]);
    assert.ok(out[0].ms >= 20);
  } finally { registry.forget("test.slow"); }
});

test("the page solves in the worker: the same values as on its own thread, the canvas never waits", async () => {
  const A = page({ thread: "page" }), B = page({ thread: "worker" });
  A.demo(); B.demo();
  assert.equal(A.thread, "page"); assert.equal(B.thread, "worker"); assert.equal(B.workers.length, 1);
  assert.equal(B.solving, true);                                    // asked, and the page goes on
  assert.equal(B.describe(B.value(by(B, "Extrude By").id, 0)), A.describe(A.value(by(A, "Extrude By").id, 0)));      // meanwhile: what the page solved itself
  let solved = 0;
  B.on("solved", () => solved++);
  await settle(B);
  assert.equal(B.solving, false); assert.ok(solved >= 1);
  const same = () => { for (const n of A.nodes) { const m = B.byId.get(n.id); n.outs.forEach((_, o) => assert.equal(B.describe(B.value(m.id, o)), A.describe(A.value(n.id, o)), n.name + " " + o)); assert.equal(m.state, n.state, n.name); } };
  same();
  assert.deepEqual(B.draws.map((d) => [d.id, d.n, d.pts, d.walls]), A.draws.map((d) => [d.id, d.n, d.pts, d.walls]));
  assert.ok(B.value(by(B, "Filter").id, 0).values instanceof Paths);
  // a slider dragged: many values while the worker is busy, the last one is what it answers
  const kept = B.value(by(B, "Pass").id, 0);
  for (const v of [30, 20, 5, 12]) { for (const G of [A, B]) { by(G, "Longer than").value = v; G.touch(); } }
  assert.equal(B.solving, true);
  await settle(B);
  same();
  assert.equal(B.value(by(B, "Filter").id, 0).count, 2);            // longer than 12 m: two of the three paths (11, 16 and 57 m)
  assert.equal(B.value(by(B, "Pass").id, 0), kept);                 // what did not change is the same object: the view does not build it again
  assert.ok(B.workers[0].sent.filter((t) => t === "solve").length <= 4);
  assert.deepEqual(B.workers[0].sent.slice(0, 2), ["pass", "solve"]);
  // a node placed while the worker is asked: it is there at once, its value follows
  const n = B.add(B.ROW.get("Transform/Move"), 0, 600), w = B.connect(by(B, "Filter").id, 0, n.id, 0);
  assert.ok(w && B.byId.get(n.id) && B.value(n.id, 0) === null && n.state === "ok");
  await settle(B);
  assert.equal(B.value(n.id, 0).count, 2);
  // undo there too
  B.checkpoint(); B.remove([n.id]); await settle(B);
  assert.ok(B.undo()); await settle(B);
  assert.equal(B.value(n.id, 0).count, 2);
});

test("without a worker, or when it fails, the page solves on its own thread", async () => {
  const none = page({ thread: "worker", worker: () => { throw new Error("no workers here"); } });
  none.demo();
  assert.equal(none.thread, "page"); assert.match(none.workerError, /no workers/);
  assert.equal(none.value(by(none, "Filter").id, 0).count, 2);      // longer than 12 m: two paths
  class Broken extends FakeWorker { postMessage(m) { if (m.type === "solve") setTimeout(() => this.onmessage({ data: { type: "error", message: "it broke" } }), 0); } }
  const G = page({ thread: "worker", worker: () => new Broken() });
  G.demo();
  assert.equal(G.thread, "worker");
  by(G, "Longer than").value = 3; G.touch();
  await settle(G);
  assert.equal(G.thread, "page"); assert.equal(G.solving, false); assert.equal(G.workerError, "it broke");
  assert.equal(G.value(by(G, "Filter").id, 0).count, 3);            // solved here, with the value set meanwhile
  by(G, "Longer than").value = 30; G.touch();
  assert.equal(G.value(by(G, "Filter").id, 0).count, 1);
  // a small definition stays on the page's thread by itself
  const S = page({ thread: "" });
  S.demo(); assert.equal(S.thread, "page"); assert.equal(S.workers.length, 0);
});

test("Extrude By's Direction, Thickness and Shade typed on the page reach the solver", () => {
  const G = page(), row = (k) => G.ROW.get(k);
  const pass = G.add(row("motus/Source/Pass"), 0, 0), ex = G.add(row("motus/Shape/Extrude By"), 200, 0);
  G.connect(pass.id, 0, ex.id, 0);
  ex.ins[2].value = "{3, 0, -4}"; ex.ins[4].value = 0.5; ex.ins[5].value = "plaster";
  G.touch();
  const look = G.value(ex.id, 0).values.look;
  assert.equal(look.shade, "plaster");
  assert.ok(Math.abs(look.wallDir[0] - 0.6) < 1e-9 && Math.abs(look.wallDir[2] + 0.8) < 1e-9, JSON.stringify(look));
  assert.equal(look.thick, 0.5);
});

test("previews with a colour an item, Display tags as marks, MD Slider and Control Knob kept in the file", () => {
  const G = page(), row = (k) => G.ROW.get(k);
  const pass = G.add(row("motus/Source/Pass"), 0, 0), cols = G.add(row("Params/Input/Panel"), 0, 100), pre = G.add(row("Display/Preview/Custom Preview"), 200, 0);
  const pad = G.add(row("Params/Input/MD Slider"), 0, 200), knob = G.add(row("Params/Input/Control Knob"), 0, 320), list = G.add(row("Display/Vector/Point List"), 200, 200);
  cols.text = "255,0,0\n0,255,0";
  G.connect(pass.id, 0, pre.id, 0); G.connect(cols.id, 0, pre.id, 1); G.connect(pad.id, 0, list.id, 0);
  G.touch();
  const d = G.draws.find((x) => x.id === pre.id), m = G.draws.find((x) => x.id === list.id);
  assert.equal(d.tint, 0xff0000);                                   // the first colour, as before
  assert.deepEqual(Array.from(d.tints), [255, 0, 0, 255, 0, 255, 0, 255]);      // and one a path: a Panel's lines read as colours
  assert.deepEqual(m.marks.labels, [{ at: [0.5, 0.5, 0], text: "0", colour: null }]);
  const same = m.marks, tints = d.tints;
  G.touch();
  assert.equal(G.draws.find((x) => x.id === list.id).marks, same);  // nothing came in anew: the same marks, the view keeps what it built
  assert.equal(G.draws.find((x) => x.id === pre.id).tints, tints);
  assert.equal(G.hold(pad, "px", 0.75), true);
  assert.deepEqual(G.draws.find((x) => x.id === list.id).marks.labels[0].at, [0.75, 0.5, 0]);
  G.hold(knob, "value", 7.5);
  assert.deepEqual(Array.from(G.value(knob.id, 0).values), [7.5]);
  const H = page();
  assert.ok(H.load(G.save()));
  assert.deepEqual([by(H, "MD Slider").px, by(H, "MD Slider").py, by(H, "Control Knob").value, by(H, "Control Knob").max], [0.75, 0.5, 7.5, 10]);
  assert.deepEqual([by(H, "MD Slider").kind, by(H, "Control Knob").kind], ["pad", "knob"]);
});
