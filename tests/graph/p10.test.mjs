// Job p10 (nodes/display2.js and the page): Display's graphs, dimensions, hatches, Make2D, materials, symbols and
// Legend; the Params widgets Calendar, Clock, Colour Wheel, Cherry Picker, Data Recorder, Trigger, Jump, Scribble;
// Suirify, Read File, Import Image, the geometry containers. Not Grasshopper's answers (nothing comes out, or a
// picture): what each gives, what the view is handed to draw, and the page's model driving the widgets. The pointer
// on every widget, old and new, is driven in the page itself (ui/app.js ?shot=mouse).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { engine } from "../../groundtrack/desktop_web/graph/ui/engine_core.js";
import { Solver } from "../../groundtrack/desktop_web/graph/core/solver.js";
import { Tree, Shape } from "../../groundtrack/desktop_web/graph/core/tree.js";
import { Paths } from "../../groundtrack/desktop_web/graph/core/paths.js";
import { MARKS2, make2d, parallelView, perspectiveView, legendOf, materialOf, palette, SCHEMES, suirify, pickItem, pictureMesh, rectOf, PATTERNS, SYMBOLS }
  from "../../groundtrack/desktop_web/graph/nodes/display2.js";

const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const pts = (...p) => new Tree(Float32Array.from(p.flat()), Shape.list(p.length), 3);
const curve = (...c) => { const n = c.reduce((s, q) => s + q.length, 0), P = new Float32Array(3 * n), st = new Uint32Array(c.length + 1); let k = 0; c.forEach((q, i) => { for (const p of q) P.set(p, 3 * k++); st[i + 1] = k; }); return new Tree(new Paths(P, st), Shape.list(c.length)); };
const nums = (...v) => new Tree(Float64Array.from(v), Shape.list(v.length));
const texts = (...v) => new Tree(v, Shape.list(v.length));
const ring = (x0, y0, x1, y1) => [[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0], [x0, y0, 0]];
const arc = (r, a0, a1, k = 64) => Array.from({ length: k + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / k; return [r * Math.cos(a), r * Math.sin(a), 0]; });
const text = (m) => m.labels.map((l) => l.text);
function solveOne(type, inputs, params = {}) {                      // one node on the engine, its outputs
  const s = new Solver();
  s.load({ nodes: [{ id: "a", type, inputs, params }], wires: [] });
  s.solve();
  return s.nodes.get("a");
}

/* ---------- dimensions ---------- */
test("a dimension says its measure (or its text, <> the measure) in its plane, with its lines and arrows", () => {
  let m = MARKS2["display.aligned_dimension"]([null, pts([0, 0, 0]), pts([10, 0, 0]), nums(2), texts("<> m"), nums(1)]);
  assert.deepEqual(text(m), ["10.00 m"]);
  assert.equal(m.arrows.length, 2); assert.ok(m.arrows.every((a) => a.head > 0 && near(a.a[1], 2)));      // drawn 2 m off
  assert.equal(m.lines.length, 2);                                                                          // the extension lines
  assert.deepEqual(m.labels[0].plane.slice(3), [1, 0, 0, 0, 1, 0]);                                          // reads left to right from above
  m = MARKS2["display.line_dimension"]([curve([[0, 0, 0], [3, 4, 0]]), null, null]);
  assert.deepEqual(text(m), ["5.00"]);
  m = MARKS2["display.linear_dimension"]([curve([[0, 0, 0], [10, 0, 0]]), pts([1, 3, 0]), pts([5, 6, 0]), null, null]);
  assert.deepEqual(text(m), ["4.00"]);                                                                       // along the line only
  m = MARKS2["display.serial_dimension"]([curve([[0, 0, 0], [10, 0, 0]]), pts([7, 1, 0], [1, 1, 0], [3, 2, 0]), null, null]);
  assert.deepEqual(text(m), ["2.00", "4.00"]);                                                                // sorted along it, a chain
  m = MARKS2["display.marker_dimension"]([curve([[1, 2, 0], [4, 6, 0]]), null, null]);
  assert.deepEqual([m.arrows.length, m.arrows[0].b, text(m)], [1, [1, 2, 0], ["1.00, 2.00, 0.00"]]);
});

test("angles: Angular (and its reflex), Circular from A round to B, Arc's length, every corner of a mesh's faces", () => {
  const ang = (r) => text(MARKS2["display.angular_dimension"]([pts([0, 0, 0]), pts([5, 0, 0]), pts([0, 3, 0]), new Tree(Uint8Array.of(r), Shape.list(1)), null, null]));
  assert.deepEqual([ang(0), ang(1)], [["90.0°"], ["270.0°"]]);
  const circle = curve(arc(10, 0, 2 * Math.PI, 72));
  assert.deepEqual(text(MARKS2["display.circular_dimension"]([circle, pts([10, 0, 0]), pts([-10, 0, 0]), null, null])), ["180.0°"]);
  assert.deepEqual(text(MARKS2["display.circular_dimension"]([circle, pts([0, 20, 0]), pts([20, 0, 0]), null, null])), ["270.0°"]);
  const m = MARKS2["display.arc_dimension"]([curve(arc(10, 0, Math.PI / 2)), nums(1), null, null]), L = Number(text(m)[0]);
  assert.ok(near(L, 5 * Math.PI, 0.01), L);                                                                   // the arc's own length
  const square = { kind: "mesh", P: Float32Array.of(0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0), tri: Uint32Array.of(0, 1, 2, 0, 2, 3), quad: Uint32Array.of(0, 1, 2, 3) };
  const mm = MARKS2["display.angular_dimensions_mesh"]([new Tree([square], Shape.list(1)), null, null, null, null, null]);
  assert.ok(mm.labels.length >= 4 && mm.labels.every((l) => l.text === "90.0°" || l.text === "45.0°"), text(mm).join());
});

/* ---------- hatches ---------- */
test("a gradient hatch fills an outline less its hole, from one colour to the other; a pattern draws lines inside", () => {
  const B = curve(ring(0, 0, 10, 10), ring(3, 3, 7, 7)), m = MARKS2["display.gradient_hatch"]([B, null, null, null]);
  assert.equal(m.fills.length, 1);
  const f = m.fills[0];
  let area = 0;
  for (let t = 0; t < f.tri.length; t += 3) { const [a, b, c] = [f.tri[t], f.tri[t + 1], f.tri[t + 2]].map((i) => [f.P[3 * i], f.P[3 * i + 1]]); area += Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2; }
  assert.ok(near(area, 84, 1e-3), area);
  const at = (x) => { for (let i = 0; i < f.P.length / 3; i++) if (near(f.P[3 * i], x) && near(f.P[3 * i + 1], 0)) return Array.from(f.C.subarray(4 * i, 4 * i + 3)); };
  assert.deepEqual([at(0), at(10)], [[44, 96, 160], [236, 240, 244]]);                                       // left to right across it, without an axis
  const lines = MARKS2["display.pattern_hatch"]([B, new Tree(Int32Array.of(1), Shape.list(1)), nums(1), nums(0)]).lines;
  const mid = (l) => [(l.a[0] + l.b[0]) / 2, (l.a[1] + l.b[1]) / 2];
  const inner = lines.filter((l) => Math.abs(l.a[0] - l.b[0]) > 1e-6 && Math.abs(l.a[1] - l.b[1]) > 1e-6);   // the 45° pattern, not the outlines
  assert.ok(inner.length > 10 && inner.every((l) => { const [x, y] = mid(l); return x > -1e-6 && x < 10 + 1e-6 && y > -1e-6 && y < 10 + 1e-6 && !(x > 3 + 1e-6 && x < 7 - 1e-6 && y > 3 + 1e-6 && y < 7 - 1e-6); }));
  const solid = MARKS2["display.pattern_hatch"]([B, new Tree(Int32Array.of(0), Shape.list(1)), null, null]);
  assert.deepEqual([solid.fills.length, solid.lines.length, PATTERNS[0]], [1, 0, "Solid"]);
});

/* ---------- Make2D ---------- */
const BOX = { kind: "mesh", P: Float32Array.of(-1, -1, -1, 1, -1, -1, 1, 1, -1, -1, 1, -1, -1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1),
  tri: Uint32Array.of(0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7) };
test("Make2D: from above a box hides its bottom and what passes through it; its outline is one curve", () => {
  const r = make2d([BOX, [[-3, 0, 0], [3, 0, 0]]]);
  const vis = r.visible.filter((c) => c.i === 0), hid = r.hidden.filter((c) => c.i === 0);
  assert.deepEqual(vis.map((c) => [c.type, c.pts.length]), [["Silhouette", 5]]);                            // the top square, closed
  assert.deepEqual(hid.map((c) => c.type), ["Crease"]);                                                     // the bottom, one ring too
  assert.ok(r.visible.concat(r.hidden).every((c) => c.pts.every((p) => p[2] === 0)));                       // drawn on the ground
  const line = (l) => l.filter((c) => c.i === 1).map((c) => c.pts.map((p) => p[0]));
  assert.deepEqual([line(r.visible), line(r.hidden)], [[[-3, -1], [1, 3]], [[-1, 1]]]);
});
test("Make2D: a parallel view lies in its frame's plane; a perspective one draws nearer larger; a clipping plane keeps its side", () => {
  const side = parallelView([[-5, -10, -5], [5, -10, -5], [5, -10, 5], [-5, -10, 5], [-5, -10, -5]]), r = make2d([BOX], [], side);
  assert.ok(r.visible.length && r.hidden.length && r.visible.concat(r.hidden).every((c) => c.pts.every((p) => near(p[1], -10, 1e-5))));
  const eye = perspectiveView([0, 0, 10], ring(-5, -5, 5, 5).map((p) => [p[0], p[1], 5])), q = make2d([BOX], [], eye);
  const most = (cs) => Math.max(...cs.flatMap((c) => c.pts.map((p) => Math.abs(p[0]))));
  assert.ok(near(most(q.visible), 5 / 9, 1e-4) && near(most(q.hidden), 5 / 9, 1e-4));                     // the top square at 5/9, the rest under it
  assert.ok(q.hidden.some((c) => c.pts.some((p) => near(Math.abs(p[0]), 5 / 11, 1e-4))));                  // the bottom: smaller, hidden
  const cut = make2d([[[-3, 5, 0], [3, 5, 0]]], [[0, 0, 0, 0, 1, 0, 0, 0, 1]]);                            // a plane facing +x
  assert.deepEqual(cut.visible.map((c) => c.pts.map((p) => p[0])), [[0, 3]]);
  assert.throws(() => perspectiveView([0, 0, 5], ring(-5, -5, 5, 5).map((p) => [p[0], p[1], 5])), /in the frame's plane/);
});
test("Make2D as a node: its six outputs, curves with their item and type", () => {
  const run = engine.registry.get("display.make2d").run([new Tree([BOX], Shape.list(1)), null, null, null, null], {});
  assert.equal(run.length, 6);
  assert.deepEqual([run[0].count, Array.from(run[1].values), run[2].values, run[3].count, run[5].values], [1, [0], ["Silhouette"], 1, ["Crease"]]);
});

/* ---------- materials, symbols, Legend ---------- */
test("a material is made and taken apart; a colour is a material too; Symbol Display hands the view its symbols", () => {
  const mk = solveOne("display.create_material", { T: { value: 0.25 } }), m = mk.outputs[0].values[0];
  assert.deepEqual([m.kind, m.diffuse, m.transparency, m.shine], ["material", [255, 255, 255, 255], 0.25, 30]);
  const dm = engine.registry.get("display.deconstruct_material").run([m], {});
  assert.deepEqual(dm, [[255, 255, 255, 255], [255, 255, 255, 255], [0, 0, 0, 255], 0.25, 30]);
  assert.deepEqual(materialOf([10, 20, 30, 51]).diffuse, [10, 20, 30, 51]);
  assert.ok(near(materialOf([10, 20, 30, 51]).transparency, 0.8));
  const star = engine.registry.get("display.symbol_advanced").run([8, 16, 7, 0.5, [0, 0, 255, 255], [255, 255, 255, 255], 2, true], {})[0];
  const ms = MARKS2["display.symbol_display"]([pts([1, 2, 3], [4, 5, 6]), new Tree([star], Shape.list(1))]);
  assert.deepEqual(ms.symbols.map((y) => [y.at, SYMBOLS[y.style], y.size, y.rotation]), [[[1, 2, 3], "star", 16, 0.5], [[4, 5, 6], "star", 16, 0.5]]);
  assert.equal(MARKS2["display.symbol_display"]([pts([0, 0, 0]), null]).symbols[0].style, 1);               // no symbol: a dot
  const none = engine.registry.get("display.symbol_simple").run([0, 6, 0, null], {})[0];
  assert.equal(MARKS2["display.symbol_display"]([pts([0, 0, 0]), new Tree([none], Shape.list(1))]).symbols.length, 0);
});
test("a Legend: Grasshopper's four colours and fish by default, the last colour again for more tags, its rectangle", () => {
  const d = legendOf([null, null, null]);
  assert.deepEqual(d.rows.map((r) => r.text), []);                                                          // nothing in: the node's defaults come from the engine
  const L = solveOne("display.legend", {}), m = MARKS2["display.legend"]([null, null, null]);
  assert.equal(L.status === "error", false);
  assert.equal(m.legend, null);
  const D = engine.registry.get("display.legend").inputs, C = new Tree(Uint8Array.from(D[0].value.flat()), Shape.list(4), 4), T = texts(...D[1].value, "Old Fish");
  const g = legendOf([C, T, curve(ring(0, 0, 4, 2))]);
  assert.deepEqual(g.rows.map((r) => r.text), ["One Fish", "Two Fish", "Red Fish", "Blue Fish", "Old Fish"]);
  assert.deepEqual(g.rows[4].colour, [0, 0, 128]);
  assert.deepEqual([g.rect.o, g.rect.w, g.rect.h], [[0, 0, 0], 4, 2]);
  assert.deepEqual(rectOf(ring(0, 0, 4, 2)).x, [1, 0, 0]);
});

/* ---------- Params ---------- */
test("the widgets' nodes give what the page holds: a date, a time, a palette, a beat; the Cherry Picker its item", () => {
  assert.deepEqual(solveOne("params.calendar", {}, { date: "2026-11-28" }).outputs[0].values, ["2026-11-28"]);
  assert.deepEqual(solveOne("params.clock", {}, { time: "09:05:00" }).outputs[0].values, ["09:05:00"]);
  assert.deepEqual(Array.from(solveOne("params.trigger", {}, { count: 7 }).outputs[0].values), [7]);
  assert.deepEqual(Object.keys(SCHEMES).map((k) => palette(0.6, 0.5, k).length), [1, 2, 3, 4, 3, 4]);
  assert.deepEqual(palette(0, 1, "complement").map((c) => c.slice(0, 3)), [[255, 0, 0], [0, 255, 255]]);
  assert.equal(solveOne("params.colour_wheel", {}, { hue: 0.6, sat: 0.6, scheme: "triad" }).outputs[0].count, 3);
  const t = Tree.from([[[0, 0], Float64Array.of(1, 2, 3)], [[0, 1], Float64Array.of(4)]]);
  assert.deepEqual([pickItem(t, 0, 4).values[0], pickItem(t, 1, 0).values[0], pickItem(t, -1, -1).values[0], pickItem(null, 0, 0)], [2, 4, 4, null]);
});
test("Suirify leaves out the places every path shares; a Data Recorder keeps what is new, up to its limit", () => {
  const t = Tree.from([[[0, 3, 0], Float64Array.of(1)], [[0, 3, 1], Float64Array.of(2)], [[0, 3, 2], Float64Array.of(3)]]);
  assert.deepEqual(suirify(t).shape.paths, [[0], [1], [2]]);
  const one = Tree.from([[[0, 1], Float64Array.of(1)]]);
  assert.deepEqual(suirify(one).shape.paths, [[0]]);
  const odd = Tree.from([[[0], Float64Array.of(1)], [[0, 1], Float64Array.of(2)]]);
  assert.equal(suirify(odd), odd);                                                                          // paths of two lengths: as they are
  const s = new Solver(), rec = (value, params) => { s.load({ nodes: [{ id: "r", type: "params.data_recorder", inputs: { D: { value } }, params }], wires: [] }); s.solve(); const o = s.nodes.get("r").outputs[0]; return o ? Array.from(o.values) : null; };
  assert.deepEqual(rec(1, { on: true, limit: 3, clear: 0 }), [1]);
  assert.deepEqual(rec(1, { on: true, limit: 3, clear: 0 }), [1]);                                          // the same: not again
  rec(2, { on: true, limit: 3, clear: 0 }); rec(3, { on: true, limit: 3, clear: 0 });
  assert.deepEqual(rec(4, { on: true, limit: 3, clear: 0 }), [2, 3, 4]);                                    // the oldest go
  assert.deepEqual(rec(5, { on: false, limit: 3, clear: 0 }), [2, 3, 4]);                                   // paused
  assert.equal(rec(5, { on: true, limit: 3, clear: 1 }), null);                                              // forgotten
});
test("Read File gives a file's lines once the page has it; Import Image its picture as a mesh, a colour a vertex", () => {
  const rf = solveOne("params.read_file", { F: { value: "a.txt" } });
  assert.match(rf.message, /Reading a\.txt/);
  assert.deepEqual(solveOne("params.read_file", { F: { value: "a.txt" } }, { files: { "a.txt": { text: "one\r\ntwo\n" } } }).outputs[0].values, ["one", "two"]);
  assert.match(solveOne("params.read_file", { F: { value: "b" } }, { files: { b: { error: "no such file" } } }).message, /no such file/);
  const rgba = Uint8Array.of(255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255);           // red green / blue white, top row first
  const m = pictureMesh({ w: 2, h: 2, rgba }, { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], w: 4, h: 2 }, 2, 2);
  assert.deepEqual([m.P.length / 3, m.tri.length / 3, m.opaque], [4, 2, true]);
  assert.deepEqual([Array.from(m.P.subarray(9, 12)), Array.from(m.colour.subarray(0, 3)), Array.from(m.colour.subarray(9, 12))], [[4, 2, 0], [0, 0, 255], [0, 255, 0]]);
  const data = Buffer.from(rgba).toString("base64"), im = solveOne("params.import_image", { F: { value: "p.png" } }, { pictures: { "p.png": { w: 2, h: 2, data } } });
  assert.deepEqual([im.status, im.outputs[0].values[0].P.length / 3], ["ok", 48 * 48]);
});
test("the graphs let through what comes in, as numbers or as text; the containers as it is", () => {
  assert.deepEqual(Array.from(engine.registry.get("display.bar_graph").run([texts("1", "2.5")], {})[0].values), [1, 2.5]);
  assert.throws(() => engine.registry.get("display.quick_graph").run([texts("a")], {}), /numbers/);
  const m = new Tree([BOX], Shape.list(1));
  for (const id of ["params.brep", "params.extrusion", "params.mesh_face", "params.field", "params.group", "params.point_cloud", "params.geometry_cache"]) assert.equal(engine.registry.get(id).run([m], {})[0], m, id);
});

/* ---------- the page ---------- */
const UI = new URL("../../groundtrack/desktop_web/graph/ui/", import.meta.url), src = (n) => fs.readFileSync(new URL(n, UI), "utf8");
const b64 = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString("base64");
function page() {
  const n = 4, P = Float32Array.of(0, 0, 0, 1, 0, 0, 2, 0, 0, 3, 0, 0);
  const window = { MotusEngine: engine, location: { search: "?thread=page" }, MOTUS_PASS: { site: "Demo", id: "p", run: "demo/v1", when: "now", cameras: ["c"], duration: 5, points: n, paths: 1, P: b64(P),
    V: b64(new Float32Array(n)), T: b64(new Float32Array(n)), H: b64(new Float32Array(n)), S: b64(new Uint8Array(n)), F: b64(new Uint8Array(n)), K: b64(new Uint8Array(n)), C: b64(new Uint8Array(n)),
    start: b64(Uint32Array.of(0, n)), len: b64(Float32Array.of(3)), cam: b64(Uint8Array.of(0)), ramp: b64(new Uint8Array(768)), kinds: ["solid"], causes: ["none"], aerial: null, grounds: [] } };
  new Function("window", src("catalogue.js"))(window);
  new Function("window", src("graph.js"))(window);
  return window.Graph;
}
const G = page(), put = (key, x = 0, y = 0) => { const r = G.ROW.get(key); assert.ok(r, key); return G.add(r, x, y); };
const val = (n, o = 0) => { const t = G.value(n.id, o); return t ? Array.from(t.values) : null; };
const KEYS = ["Display/Graphs/Bar Graph", "Display/Graphs/Pie Chart", "Display/Graphs/Quick Graph", "Display/Graphs/Value Tracker", "Display/Graphs/Legend",
  ...["Aligned", "Line", "Linear", "Marker", "Serial", "Angular", "Arc", "Circular"].map((k) => "Display/Dimensions/" + k + " Dimension"), "Display/Dimensions/Angular Dimensions (Mesh)",
  "Display/Dimensions/Gradient Hatch", "Display/Dimensions/Pattern Hatch", "Display/Dimensions/Make2D", "Display/Dimensions/Make2D Parallel View", "Display/Dimensions/Make2D Perspective View",
  "Display/Preview/Create Material", "Display/Preview/Deconstruct Material", "Display/Preview/Symbol (Simple)", "Display/Preview/Symbol (Advanced)", "Display/Preview/Symbol Display",
  "Params/Input/Calendar", "Params/Input/Clock", "Params/Input/Colour Wheel", "Params/Input/Import Image", "Params/Input/Read File",
  "Params/Util/Cherry Picker", "Params/Util/Jump", "Params/Util/Scribble", "Params/Util/Data Recorder", "Params/Util/Trigger", "Params/Util/Suirify",
  ...["Brep", "Extrusion", "Mesh Face", "Field", "Group", "Point Cloud", "Geometry Cache"].map((k) => "Params/Geometry/" + k)];

test("the page: every node of the job computes here and can be placed, whatever the catalogue said", () => {
  for (const k of KEYS) { const r = G.ROW.get(k); assert.ok(r && G.isLive(r) && G.carried(r), k); }
  const kinds = { "Params/Input/Calendar": "calendar", "Params/Input/Clock": "clock", "Params/Input/Colour Wheel": "wheel", "Params/Util/Cherry Picker": "picker", "Params/Util/Jump": "jump",
    "Params/Util/Scribble": "scribble", "Params/Util/Data Recorder": "recorder", "Params/Util/Trigger": "trigger", "Display/Graphs/Bar Graph": "chart", "Params/Util/Suirify": "param", "Params/Geometry/Brep": "param" };
  for (const [k, kind] of Object.entries(kinds)) { const n = put(k); assert.deepEqual([n.kind, n.live, n.state], [kind, true, "ok"], k); }
  G.remove(G.nodes.map((n) => n.id));
});

test("the page: Calendar, Clock, Colour Wheel, Cherry Picker, Trigger, Data Recorder and the graphs, as a click and a beat change them", () => {
  const cal = put("Params/Input/Calendar");
  assert.match(val(cal)[0], /^\d{4}-\d\d-\d\d$/);
  cal.date = "2026-01-31"; G.touch();
  assert.ok(G.press(cal, "prev")); assert.equal(G.month(cal), "2025-12");
  assert.ok(G.press(cal, 24)); assert.deepEqual(val(cal), ["2025-12-24"]);
  assert.ok(!G.press(cal, 24));                                                                             // that day already
  const clock = put("Params/Input/Clock"), at = new Date(2026, 10, 28, 9, 5, 7).getTime();
  assert.ok(G.beat(at)); assert.deepEqual(val(clock), ["09:05:07"]);
  assert.ok(!G.beat(at + 300));                                                                            // the same second
  G.remove([clock.id]);
  const wheel = put("Params/Input/Colour Wheel");
  assert.equal(val(wheel).length / 4, 3);
  G.hold(wheel, "hue", 0); G.hold(wheel, "sat", 1);
  assert.deepEqual(val(wheel).slice(0, 3), [255, 0, 0]);
  assert.ok(G.press(wheel, "scheme")); assert.equal(wheel.scheme, "square"); assert.equal(val(wheel).length / 4, 4);
  const pn = put("Params/Input/Panel"), pick = put("Params/Util/Cherry Picker");
  G.hold(pn, "text", "a\nb\nc"); G.connect(pn.id, 0, pick.id, 0);
  assert.deepEqual(val(pick), ["a"]);
  assert.ok(G.press(pick, "index")); assert.ok(G.press(pick, "index")); assert.deepEqual(val(pick), ["c"]);
  assert.ok(!G.press(pick, "branch"));                                                                      // one branch: nothing to turn to
  const tr = put("Params/Util/Trigger"), t0 = Date.now() + 1e6;
  assert.ok(!G.beat(t0)); assert.ok(G.press(tr, "on"));
  G.beat(t0); assert.ok(G.beat(t0 + 501)); assert.deepEqual(val(tr), [1]);
  G.press(tr, "on"); assert.ok(!G.beat(t0 + 5000));                                                         // stopped
  const sl = put("Params/Input/Number Slider"), rec = put("Params/Util/Data Recorder"), track = put("Display/Graphs/Value Tracker"), quick = put("Display/Graphs/Quick Graph"), pie = put("Display/Graphs/Pie Chart");
  G.connect(sl.id, 0, rec.id, 0); G.connect(sl.id, 0, track.id, 0);
  for (const v of [2, 3]) { sl.value = v; G.touch(); }
  assert.deepEqual(val(rec), [5, 2, 3]);
  assert.deepEqual(track.history.map((h) => h.v[0]), [5, 2, 3]);
  G.touch(); assert.equal(track.history.length, 3);                                                         // solved again, nothing new: not again
  assert.ok(G.press(rec, "on")); sl.value = 4; G.touch(); assert.deepEqual(val(rec), [5, 2, 3]);
  assert.ok(G.press(rec, "clear")); assert.equal(val(rec), null);
  assert.ok(G.press(track)); assert.equal(track.history.length, 0);
  G.hold(pn, "text", "3\n1\n4\n1"); G.connect(pn.id, 0, quick.id, 0); G.connect(pn.id, 0, pie.id, 0);
  assert.deepEqual(G.chart(quick).values, [3, 1, 4, 1]);
  assert.deepEqual(G.chart(pie).slices.map((s) => [s.text, s.f]), [["1", 0.5], ["3", 0.25], ["4", 0.25]]);
  assert.ok(G.press(quick)); assert.equal(quick.mode, "dots");
  G.remove(G.nodes.map((n) => n.id));
});

test("the page: what a widget holds is written with the definition and read back; a text input's text reaches the engine", () => {
  const cal = put("Params/Input/Calendar"), wheel = put("Params/Input/Colour Wheel"), sc = put("Params/Util/Scribble"), tr = put("Params/Util/Trigger"), rec = put("Params/Util/Data Recorder"), q = put("Display/Graphs/Quick Graph");
  const rf = put("Params/Input/Read File"), pick = put("Params/Util/Cherry Picker");
  G.hold(cal, "date", "2026-03-04"); G.hold(wheel, "hue", 0.3); G.press(wheel, "scheme"); G.hold(sc, "text", "two\nlines"); G.hold(tr, "interval", 250); G.hold(rec, "limit", 9); G.press(q);
  G.hold(pick, "index", 2);
  rf.ins[0].value = "notes.txt"; G.touch();
  const d = JSON.parse(JSON.stringify(G.definition())), by = (name) => d.nodes.find((n) => n.type.endsWith("/" + name));
  assert.deepEqual([by("Calendar").params, by("Clock"), by("Scribble").params, by("Trigger").params, by("Data Recorder").params, by("Quick Graph").params, by("Read File").inputs],
    [{ date: "2026-03-04" }, undefined, { text: "two\nlines" }, { on: false, interval: 250 }, { on: true, limit: 9 }, { mode: "dots" }, { F: { value: "notes.txt" } }]);
  G.load(d);
  const back = (k) => G.nodes.find((n) => n.key === k);
  assert.deepEqual([back("Params/Input/Calendar").date, back("Params/Input/Colour Wheel").scheme, back("Params/Input/Colour Wheel").hue, back("Params/Util/Scribble").text, back("Params/Util/Trigger").interval,
    back("Params/Util/Data Recorder").limit, back("Display/Graphs/Quick Graph").mode, back("Params/Util/Cherry Picker").index], ["2026-03-04", "square", 0.3, "two\nlines", 250, 9, "dots", 2]);
  assert.match(back("Params/Input/Read File").note, /Reading notes\.txt/);                                 // no app in node to read it: it waits
  G.remove(G.nodes.map((n) => n.id));
});

test("the page hands the view a dimension's lines and text, a Legend, a material's colour and transparency, the symbols", () => {
  const p = (x, y) => { const n = put("Vector/Point/Construct Point"); n.ins[0].value = x; n.ins[1].value = y; return n; };
  const a = p(0, 0), b = p(6, 8), ln = put("Curve/Primitive/Line"), dim = put("Display/Dimensions/Line Dimension");
  G.connect(a.id, 0, ln.id, 0); G.connect(b.id, 0, ln.id, 1); G.connect(ln.id, 0, dim.id, 0);
  const of = (n) => G.draws.find((d) => d.id === n.id);
  assert.deepEqual(of(dim).marks.labels.map((l) => l.text), ["10.00"]);
  assert.ok(of(dim).marks.arrows.length === 2);
  const lg = put("Display/Graphs/Legend");
  assert.deepEqual(of(lg).marks.legend.rows.map((r) => r.text), ["One Fish", "Two Fish", "Red Fish", "Blue Fish"]);
  assert.equal(G.legend(lg).rows.length, 4);
  const mat = put("Display/Preview/Create Material"), sw = put("Params/Input/Colour Swatch"), cp = put("Display/Preview/Custom Preview");
  mat.ins[3].value = 0.75; G.hold(sw, "colour", "#3366cc");
  G.connect(sw.id, 0, mat.id, 0); G.connect(ln.id, 0, cp.id, 0); G.connect(mat.id, 0, cp.id, 1);
  assert.deepEqual([of(cp).tint, of(cp).opacity], [0x3366cc, 0.25]);
  const sd = put("Display/Preview/Symbol Display"), sy = put("Display/Preview/Symbol (Simple)");
  G.connect(b.id, 0, sd.id, 0); G.connect(sy.id, 0, sd.id, 1);
  assert.deepEqual(of(sd).marks.symbols.map((y) => [y.at, SYMBOLS[y.style]]), [[[6, 8, 0], "dot"]]);
  const im = put("Params/Input/Import Image");
  im.ins[0].value = "p.png"; im.pictures = { "p.png": { w: 1, h: 1, data: Buffer.from([9, 8, 7, 255]).toString("base64") } }; G.touch();
  const pic = G.value(im.id, 0).values[0];                                                                  // the view draws it solid (view.js: opaque)
  assert.deepEqual([im.state, pic.opaque, pic.colour[0], im.preview], ["ok", true, 9, true]);
  G.remove(G.nodes.map((n) => n.id));
});

test("the page: Path Mapper's mappings and Expression's expression are typed on the node, reach the engine and are saved", () => {
  const pn = put("Params/Input/Panel"), pm = put("Sets/Tree/Path Mapper"), ex = put("Maths/Script/Expression");
  assert.deepEqual([pm.textKey, ex.textKey, ex.expression], ["text", "expression", "x + y"]);
  G.hold(pn, "text", "a\nb"); G.connect(pn.id, 0, pm.id, 0);
  G.hold(pm, "text", "{A}(i) -> {i}");
  const t = G.value(pm.id, 0);
  assert.deepEqual(t.shape.paths, [[0], [1]]);                                              // a branch an item: the mapping reached the engine
  G.hold(ex, "expression", "x * 2"); ex.ins[0].value = 4; G.touch();
  assert.deepEqual(val(ex), [8]);
  const saved = G.definition(), back = saved.nodes.find((r) => r.type.endsWith("Path Mapper")), e2 = saved.nodes.find((r) => r.type.endsWith("Expression"));
  assert.equal(back.params.text, "{A}(i) -> {i}"); assert.equal(e2.params.expression, "x * 2");
  G.remove(G.nodes.map((n) => n.id));
});

test("the page: a StepSolver with Animate on steps on the page's beat; off, it stops; Kangaroo2 is a tab", () => {
  assert.ok(G.TABS ? G.TABS.includes("Kangaroo2") : true);
  const pt = put("Vector/Construct Point"), load = put("Kangaroo2/Load"), step = put("Kangaroo2/StepSolver"), on = put("Params/Input/Boolean Toggle");
  G.connect(pt.id, 0, load.id, 0); G.connect(load.id, 0, step.id, 0); G.connect(on.id, 0, step.id, 5);
  G.hold(on, "value", true);
  assert.ok(step.stepper);
  const its = () => val(step, 0)[0];
  const i0 = its();
  assert.ok(G.beat(Date.now())); const i1 = its();
  assert.ok(G.beat(Date.now())); const i2 = its();
  assert.ok(i1 > i0 && i2 > i1, [i0, i1, i2].join(" "));
  G.hold(on, "value", false);
  assert.ok(!G.beat(Date.now()));                                                    // Animate off: no beat for it
  assert.equal(G.definition().nodes.find((r) => r.type.endsWith("StepSolver")).params.tick, undefined);      // the beat is not kept with the definition
  G.remove(G.nodes.map((n) => n.id));
});
