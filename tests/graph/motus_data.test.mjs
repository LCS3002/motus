/* motus's Data nodes and the Camera on the engine (nodes/data.js), on a made-up pass. */
import test from "node:test";
import assert from "node:assert/strict";
import { Solver } from "../../groundtrack/desktop_web/graph/core/solver.js";
import { ofKey } from "../../groundtrack/desktop_web/graph/core/registry.js";
import { pathLines } from "../../groundtrack/desktop_web/graph/core/display.js";
import "../../groundtrack/desktop_web/graph/nodes/index.js";
import { setPass, passFromPage } from "../../groundtrack/desktop_web/graph/nodes/motus.js";

/* Three straight paths along x (2 m, 10 m, 4 m; y 0, 5, 10), two cameras: the 10 m one is North's, the others South's.
   The 10 m path walks at 1 m/s for its first six points, then at 3; the others at 2. A point every half second.
   One camera stands 2 m up, 10 m east of the page's middle, and looks north, level. */
function page() {
  const sizes = [3, 11, 5], cam = [1, 0, 1], n = 19, P = new Float32Array(n * 3), start = new Uint32Array(4);
  const V = new Float32Array(n), T = new Float32Array(n), H = new Float32Array(n), K = new Uint8Array(n), C = new Uint8Array(n), F = new Uint8Array(n), S = new Uint8Array(n);
  let j = 0;
  sizes.forEach((m, p) => {
    for (let i = 0; i < m; i++, j++) { P[j * 3] = i; P[j * 3 + 1] = p * 5; V[j] = p === 1 ? (i < 6 ? 1 : 3) : 2; T[j] = i * 0.5; S[j] = 100; }
    start[p + 1] = j;
  });
  return { n, np: 3, P, start, V, T, H, K, C, F, S, cam: Uint8Array.from(cam), cams: ["North", "South"], kinds: ["solid", "predicted"], causes: ["none"], duration: 5,
    grounds: [{ name: "South", offset: [10, 0, 0], camera: { C: [0, 0, 2], R: [1, 0, 0, 0, 0, -1, 0, 1, 0], f: [100, 100], c: [50, 100], size: [100, 200], far: 50 } }, { name: "North", offset: [0, 0, 0] }] };
}
function solve(nodes, wires) {
  setPass(passFromPage(page()));
  const s = new Solver();
  s.load({ nodes, wires });
  s.solve();
  return s;
}
const pass = { id: "p", type: "motus.pass", inputs: {}, params: {} };
const node = (id, type, inputs = {}, params = {}) => ({ id, type, inputs, params });
const wire = (a, o, b, i) => ({ from: [a, o], to: [b, i] });
const ok = (s, id) => assert.equal(s.state(id).status, "ok", id + ": " + s.state(id).message);
const near = (a, b, eps = 1e-5) => assert.ok(Math.abs(a - b) < eps, a + " is not " + b);

test("the catalogue's names find the Data nodes and the Camera", () => {
  for (const n of ["Attribute", "Set Attribute", "Attribute List", "Deconstruct Paths", "Construct Paths", "Evaluate Data", "Split By", "Sort By", "Promote", "Smooth Data", "Resample", "Shift", "Colour By"]) assert.ok(ofKey("motus/Data/" + n), n);
  assert.ok(ofKey("motus/Source/Camera"));
});

test("Attribute: a datum as plain values, a branch a path", () => {
  const s = solve([pass, node("a", "motus.attribute"), node("c", "motus.attribute", { N: { value: "camera" } }), node("l", "motus.attribute", { N: { value: "length" } }),
    node("e", "motus.attribute", { N: { value: "speed * 2" } }), node("bad", "motus.attribute", { N: { value: "mood" } })],
  ["a", "c", "l", "e", "bad"].map((id) => wire("p", "D", id, "C")));
  assert.deepEqual(s.output("a", "V").rows(), [["{0;0}", [1, 1, 1, 1, 1, 1, 3, 3, 3, 3, 3]], ["{1;0}", [2, 2, 2]], ["{1;1}", [2, 2, 2, 2, 2]]]);
  assert.deepEqual(s.output("c", "V").rows()[1], ["{1;0}", ["South", "South", "South"]]);
  assert.deepEqual(s.output("l", "V").rows()[2], ["{1;1}", [4, 4, 4, 4, 4]]);
  assert.deepEqual(s.output("e", "V").rows()[1], ["{1;0}", [4, 4, 4]]);
  assert.equal(s.state("bad").status, "error");
  assert.match(s.state("bad").message, /mood.*speed/);
});

test("Set Attribute writes one value a path, or works one out at every point; Attribute List names them", () => {
  const s = solve([pass, node("names", "params.panel", {}, { text: "a\nb\nc" }), node("w", "motus.set_attribute", { N: { value: "who" } }),
    node("x", "motus.set_attribute", { N: { value: "twice" }, V: { value: 2, expr: "speed * x", per_point: true } }), node("l", "motus.attribute_list"),
    node("few", "motus.set_attribute", { N: { value: "who" } }), node("two", "params.panel", {}, { text: "a\nb" })],
  [wire("p", "D", "w", "C"), wire("names", "D", "w", "V"), wire("w", "C", "x", "C"), wire("x", "C", "l", "C"), wire("p", "D", "few", "C"), wire("two", "D", "few", "V")]);
  ok(s, "x");
  const b = s.output("x", "C").values;
  assert.deepEqual([0, 1, 2].map((i) => b.read("who", i)), ["a", "b", "c"]);
  assert.deepEqual(Array.from(b.point.twice.values.slice(4, 8)), [2, 2, 6, 6]);
  assert.equal(b.P, s.output("p", "D").values.P);                     // the geometry is shared
  const names = s.output("l", "N").values, types = s.output("l", "T").values;
  assert.equal(types[names.indexOf("twice")], "number, a point");
  assert.equal(types[names.indexOf("who")], "name, a path");
  assert.equal(types[names.indexOf("heading")], "angle, a point");
  assert.match(s.state("few").message, /2 values for 19 points on 3 paths/);
});

test("Deconstruct Paths and Construct Paths: apart and back, the data with them", () => {
  const s = solve([pass, node("d", "motus.deconstruct_paths"), node("c", "motus.construct_paths"),
    node("m", "transform.move", { T: { value: [0, 0, 1] } }), node("c2", "motus.construct_paths")],
  [wire("p", "D", "d", "C"), wire("d", "P", "c", "P"), wire("d", "D", "c", "D"), wire("d", "N", "c", "N"),
    wire("d", "P", "m", "G"), wire("m", "G", "c2", "P"), wire("p", "D", "c2", "D")]);
  const a = s.output("p", "D"), d = s.output("d", "P");
  assert.deepEqual(d.shape.paths, [[0, 0], [1, 0], [1, 1]]);
  assert.equal(d.stride, 3);
  assert.deepEqual(s.output("d", "t").rows()[1], ["{1;0}", [0, 0.5, 1]]);
  assert.equal(s.output("d", "D").branches, 3 * s.output("d", "N").count);
  ok(s, "c");
  const t = s.output("c", "C"), b = t.values;
  assert.deepEqual(t.shape.paths, [[0], [1]]);
  assert.deepEqual(Array.from(t.shape.offsets), [0, 1, 3]);
  assert.deepEqual(Array.from(b.P), Array.from(a.values.P));
  assert.deepEqual(Array.from(b.point.speed.values), Array.from(a.values.point.speed.values));
  assert.equal(b.point.kind.kind, "name");
  assert.equal(b.point.kind.names[b.point.kind.values[3]], "solid");
  ok(s, "m"); ok(s, "c2");
  const m = s.output("c2", "C").values;                               // moved as plain points, the data taken from the paths they came from
  assert.equal(m.P[2], 1);
  assert.equal(m.point.speed, a.values.point.speed);
  assert.equal(m.read("camera", 2), "South");
});

test("Evaluate Data: a datum at a share of each path's length", () => {
  const s = solve([pass, node("h", "motus.evaluate_data"), node("e", "motus.evaluate_data", { t: { value: 0.55 } }), node("k", "motus.evaluate_data", { N: { value: "camera" }, t: { value: 1 } })],
    [wire("p", "D", "h", "C"), wire("p", "D", "e", "C"), wire("p", "D", "k", "C")]);
  assert.deepEqual(s.output("h", "V").rows(), [["{0;0}", [1]], ["{1;0}", [2]], ["{1;1}", [2]]]);
  near(s.output("e", "V").values[0], 2);                              // 5.5 m along: between 1 m/s and 3 m/s
  assert.deepEqual(s.output("k", "V").values, ["North", "South", "South"]);
});

test("Split By: a branch a value, a path cut where the value changes along it", () => {
  const s = solve([pass, node("c", "motus.split_by"), node("v", "motus.split_by", { B: { value: "speed" } }), node("f", "trees.flatten_tree"), node("c1", "motus.split_by")],
    [wire("p", "D", "c", "C"), wire("p", "D", "v", "C"), wire("p", "D", "f", "T"), wire("f", "T", "c1", "C")]);
  assert.deepEqual(s.output("c", "C").rows().map((r) => [r[0], r[1].length]), [["{0;0}", 1], ["{1;1}", 2]]);
  assert.deepEqual(s.output("c", "V").values, ["North", "South"]);
  assert.equal(s.output("c", "C").values.point.speed.values.length, 19);
  const t = s.output("v", "C"), b = t.values;
  assert.deepEqual(t.shape.paths, [[0, 0], [0, 2], [1, 1]]);
  assert.deepEqual(Array.from(s.output("v", "V").values), [1, 3, 2]);
  assert.deepEqual([0, 1, 2, 3].map((i) => b.size(i)), [6, 5, 3, 5]);
  assert.equal(b.pointsOf(1)[0], 6);                                  // the faster stretch begins at its own first point
  assert.equal(b.read("camera", 1), "North");
  if (s.state("f").status === "ok") assert.deepEqual(s.output("c1", "C").rows().map((r) => [r[0], r[1].length]), [["{0;0}", 1], ["{0;1}", 2]]);   // all in one branch: split by camera
});

test("Sort By orders the paths of each branch; Promote sums a datum up for each path, and gives a path's to its points", () => {
  const s = solve([pass, node("s", "motus.sort_by", { D: { value: true } }), node("up", "motus.sort_by"), node("m", "motus.promote"), node("x", "motus.promote", { M: { value: "max" } }),
    node("back", "motus.promote", { N: { value: "speed_mean" } }), node("bad", "motus.promote", { M: { value: "mode" } })],
  [wire("p", "D", "s", "C"), wire("p", "D", "up", "C"), wire("p", "D", "m", "C"), wire("p", "D", "x", "C"), wire("m", "C", "back", "C"), wire("p", "D", "bad", "C")]);
  assert.deepEqual([0, 1, 2].map((i) => s.output("s", "C").values.size(i)), [11, 5, 3]);
  assert.equal(s.output("up", "C").values, s.output("p", "D").values);      // as it was: nothing copied
  const b = s.output("m", "C").values;
  near(b.path.speed_mean.values[0], 21 / 11);
  assert.equal(b.path.speed_mean.values[1], 2);
  assert.equal(s.output("x", "C").values.path.speed_max.values[0], 3);
  near(s.output("back", "C").values.point.speed_mean.values[10], 21 / 11);
  assert.match(s.state("bad").message, /mode/);
});

test("Resample: new points by count, length or time, the data read off at each", () => {
  const s = solve([pass, node("n", "motus.resample", { N: { value: 5 } }), node("l", "motus.resample", { L: { value: 4 } }), node("t", "motus.resample", { T: { value: 1 } })],
    [wire("p", "D", "n", "C"), wire("p", "D", "l", "C"), wire("p", "D", "t", "C")]);
  ok(s, "n"); ok(s, "l"); ok(s, "t");
  const b = s.output("n", "C").values, x = (q, i) => Array.from({ length: q.size(i) }, (_, k) => q.pointsOf(i)[3 * k]);
  assert.deepEqual(x(b, 0), [0, 2.5, 5, 7.5, 10]);
  assert.deepEqual(Array.from(b.dataOf(0, "speed")), [1, 1, 1, 3, 3]);
  assert.deepEqual(Array.from(b.dataOf(0, "time")), [0, 1.25, 2.5, 3.75, 5]);
  assert.deepEqual(x(b, 1), [0, 0.5, 1, 1.5, 2]);
  assert.equal(b.read("camera", 1), "South");
  assert.deepEqual(x(s.output("l", "C").values, 0), [0, 4, 8, 10]);   // every 4 m, and its end
  assert.deepEqual(x(s.output("l", "C").values, 1), [0, 2]);
  assert.deepEqual(x(s.output("t", "C").values, 1), [0, 2]);          // every second
  assert.deepEqual(x(s.output("t", "C").values, 0), [0, 2, 4, 6, 8, 10]);
  assert.deepEqual(s.output("n", "C").shape, s.output("p", "D").shape);
});

test("Shift: from one set of paths to the same paths elsewhere, a vector and a distance a point", () => {
  const s = solve([pass, node("m", "transform.move", { T: { value: [0, 3, 4] } }), node("s", "motus.shift"), node("r", "motus.resample", { N: { value: 4 } }), node("bad", "motus.shift")],
    [wire("p", "D", "m", "G"), wire("m", "G", "s", "D"), wire("p", "D", "s", "T"), wire("p", "D", "r", "C"), wire("r", "C", "bad", "D"), wire("p", "D", "bad", "T")]);
  ok(s, "s");
  const v = s.output("s", "V"), l = s.output("s", "L");
  assert.equal(v.stride, 3);
  assert.deepEqual(v.shape.paths, [[0, 0], [1, 0], [1, 1]]);
  assert.deepEqual(Array.from(v.values.slice(0, 3)), [0, 3, 4]);
  assert.ok(Array.from(l.values).every((d) => Math.abs(d - 5) < 1e-6) && l.count === 19);
  assert.match(s.state("bad").message, /12 points/);
});

test("Colour By: through a gradient by name, with a Gradient node's colours, and any datum through the speed ramp", () => {
  const s = solve([pass, node("grey", "params.panel", {}, { text: "grey" }), node("k", "motus.colour_by", { B: { value: "time" } }),
    node("a", "motus.attribute"), node("g", "params.gradient", { L1: { value: 4 } }, { ramp: "grey" }), node("own", "motus.colour_by"),
    node("h", "motus.colour_by", { B: { value: "index" } }), node("plain", "motus.colour_by", { B: { value: "length" } }),
    node("no", "params.panel", {}, { text: "mauve" }), node("bad", "motus.colour_by")],
  [wire("p", "D", "k", "C"), wire("grey", "D", "k", "G"), wire("p", "D", "a", "C"), wire("a", "V", "g", "t"), wire("p", "D", "own", "C"), wire("g", "C", "own", "G"),
    wire("p", "D", "h", "C"), wire("p", "D", "plain", "C"), wire("p", "D", "bad", "C"), wire("no", "D", "bad", "G")]);
  ok(s, "k"); ok(s, "g"); ok(s, "own"); ok(s, "h");
  const rgb = (v) => [v & 255, v >>> 8 & 255, v >>> 16 & 255];
  const k = s.output("k", "C").values;
  assert.equal(k.look.colour, "own");
  assert.deepEqual(rgb(k.point.colour.values[0]), [38, 38, 38]);     // time 0: the gradient's start
  assert.deepEqual(rgb(k.point.colour.values[10]), [255, 255, 255]); // the last point of the 10 m path, 5 s: its end
  assert.equal(k.P, s.output("p", "D").values.P);
  const o = s.output("own", "C").values;                              // a colour a point, as the Gradient made them from the speed (0 to 4 m/s)
  assert.deepEqual(rgb(o.point.colour.values[11]), [147, 147, 147]);
  assert.deepEqual(rgb(o.point.colour.values[0]), [92, 92, 92]);
  const lines = pathLines(o);                                         // and so it is drawn
  assert.deepEqual(Array.from(lines.rgb.slice(0, 3)), [92, 92, 92]);
  assert.equal(s.output("h", "C").values.look.colour, "own");
  assert.notEqual(s.output("h", "C").values.point.colour.values[0], s.output("h", "C").values.point.colour.values[10]);
  assert.deepEqual(s.output("plain", "C").values.look, { colour: "length" });        // Live's own keys: as before, nothing written
  assert.match(s.state("bad").message, /gradient's name/);
});

test("Camera: each calibrated camera's plane, frustum and lens, where the page has it", () => {
  const s = solve([node("c", "motus.camera")], []);
  ok(s, "c");
  assert.deepEqual(s.output("c", "N").values, ["South"]);             // North came without a calibration: left out
  assert.deepEqual(Array.from(s.output("c", "P").values), [10, 0, 2, 1, 0, 0, 0, 0, 1]);      // where it stands; X its right, Y up
  near(s.output("c", "L").values[0], 2 * Math.atan(0.5) * 180 / Math.PI);
  const f = s.output("c", "F").values;
  assert.equal(f.count, 5);
  assert.deepEqual(Array.from(f.pointsOf(0)), [10, 0, 2, 7, 6, 8]);   // to its image's upper left corner, 6 m out: 3 m to the left, 6 m up
  assert.deepEqual(Array.from(f.closed), [0, 0, 0, 0, 1]);
  assert.deepEqual(Array.from(f.pointsOf(4)), [7, 6, 8, 13, 6, 8, 13, 6, -4, 7, 6, -4]);
  setPass(passFromPage({ ...page(), grounds: undefined }));
  const none = new Solver();
  none.load({ nodes: [node("c", "motus.camera")], wires: [] }); none.solve();
  assert.equal(none.output("c", "P"), null);
});

test("a stacked pass: each path's layer and the pass it was drawn in, and the person's true speed beside the drawn", () => {
  const D = { ...page(), lay: Uint16Array.of(2, 0, 1), layers: ["South", "21:39 · South", "21:42 · North"], lpass: Uint16Array.of(1, 0, 1), passes: ["28 Nov 21:39", "28 Nov 21:42"],
    Vt: new Float32Array(19).fill(0.8) };
  setPass(passFromPage(D));
  const s = new Solver();
  s.load({ nodes: [pass, node("l", "motus.split_by", { B: { value: "layer" } }), node("p2", "motus.attribute", { N: { value: "pass" } }),
    node("t", "motus.attribute", { N: { value: "true_speed" } }), node("s", "motus.attribute")],
  wires: [wire("p", "D", "l", "C"), wire("p", "D", "p2", "C"), wire("p", "D", "t", "C"), wire("p", "D", "s", "C")] });
  s.solve();
  ok(s, "l"); ok(s, "p2"); ok(s, "t");
  assert.deepEqual([...s.output("l", "V").values].sort(), ["21:39 · South", "21:42 · North", "South"]);
  assert.deepEqual(s.output("p2", "V").rows().map((r) => r[1][0]), ["28 Nov 21:39", "28 Nov 21:42", "28 Nov 21:42"]);
  assert.ok(s.output("t", "V").values.every((v) => Math.abs(v - 0.8) < 1e-6));
  assert.deepEqual(s.output("s", "V").rows()[1], ["{1;0}", [2, 2, 2]]);              // speed stays as drawn
  setPass(passFromPage(page()));                                                     // a pass without layers: no layer datum, nothing fails
  const s2 = new Solver();
  s2.load({ nodes: [pass, node("l", "motus.attribute", { N: { value: "layer" } })], wires: [wire("p", "D", "l", "C")] });
  s2.solve();
  assert.equal(s2.state("l").status, "error");
});

test("Smooth Data averages a datum along each path, by distance: the step from 1 to 3 m/s becomes a slope", () => {
  const s = solve([pass, node("m", "motus.smooth_data", { W: { value: 4 } }), node("o", "motus.smooth_data", { W: { value: 4 }, O: { value: "calm" } }),
    node("z", "motus.smooth_data", { W: { value: 0 } }), node("bad", "motus.smooth_data", { N: { value: "camera" } })],
  [wire("p", "D", "m", "C"), wire("p", "D", "o", "C"), wire("p", "D", "z", "C"), wire("p", "D", "bad", "C")]);
  ok(s, "m");
  const v = Array.from(s.output("m", "C").values.point.speed.values.slice(0, 11));
  near(v[0], 1, 1e-3); near(v[10], 3, 1e-3);                                  // far from the step: as they were
  assert.ok(v[5] > 1.2 && v[5] < 2 && v[6] > 2 && v[6] < 2.8, v.join(" "));   // at the step: in between
  for (let j = 1; j < 11; j++) assert.ok(v[j] >= v[j - 1] - 1e-6);            // and it only rises
  assert.equal(s.output("m", "C").values.point.speed.values[11], 2);          // the other paths: 2 throughout
  assert.ok(s.output("o", "C").values.point.calm && s.output("o", "C").values.point.speed.values[6] === 3);   // under Out: speed kept
  assert.equal(s.output("z", "C").values.point.speed.values[6], 3);           // Width 0: as it was
  assert.match(s.state("bad").message, /numbers/);
});
