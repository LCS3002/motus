/* motus's own nodes on the engine (nodes/motus.js), solved the way the page solves them (ui/graph.js). */
import test from "node:test";
import assert from "node:assert/strict";
import { Solver } from "../../groundtrack/desktop_web/graph/core/solver.js";
import { ofKey } from "../../groundtrack/desktop_web/graph/core/registry.js";
import { Paths, lengths } from "../../groundtrack/desktop_web/graph/core/paths.js";
import "../../groundtrack/desktop_web/graph/nodes/index.js";
import { setPass, passFromPage } from "../../groundtrack/desktop_web/graph/nodes/motus.js";

/* A made-up pass, as the page holds one: three straight paths along x (2 m, 10 m, 4 m), two cameras. */
function page() {
  const sizes = [3, 11, 5], cam = [1, 0, 1], n = 19, P = new Float32Array(n * 3), start = new Uint32Array(4);
  const V = new Float32Array(n), T = new Float32Array(n), H = new Float32Array(n), K = new Uint8Array(n), C = new Uint8Array(n), F = new Uint8Array(n), S = new Uint8Array(n);
  let j = 0;
  sizes.forEach((m, p) => {
    for (let i = 0; i < m; i++, j++) { P[j * 3] = i; P[j * 3 + 1] = p * 5; V[j] = p === 1 ? (i < 6 ? 1 : 3) : 2; T[j] = i * 0.5; S[j] = 100; }
    start[p + 1] = j;
  });
  return { n, np: 3, P, start, V, T, H, K, C, F, S, cam: Uint8Array.from(cam), cams: ["North", "South"], kinds: ["solid", "predicted"], causes: ["none"], duration: 5 };
}
function solve(nodes, wires) {
  setPass(passFromPage(page()));
  const s = new Solver();
  s.load({ nodes, wires });
  s.solve();
  return s;
}
const pass = { id: "p", type: "motus.pass", inputs: {}, params: {} };
const wire = (a, o, b, i) => ({ from: [a, o], to: [b, i] });

test("the page's node names find the engine's nodes", () => {
  for (const key of ["motus/Pass", "motus/Filter", "motus/Extrude By", "motus/Time Trim", "motus/Colour By", "motus/Clock", "Transform/Rotate", "Transform/Move",
    "Params/Number Slider", "Params/Panel", "Params/Param Viewer", "Maths/Addition"]) assert.ok(ofKey(key), key);
  assert.ok(ofKey("Curve/Offset Curve"));
  assert.equal(ofKey("Surface/No Such Node"), null);                // (Loft, which stood here, is a node since 27 Nov)
  assert.equal(ofKey("motus/Source/Pass"), ofKey("motus/Pass"));    // with its panel: the same node
});

test("Pass: a branch a camera, every point's data with it", () => {
  const t = solve([pass], []).output("p", "D");
  assert.ok(t.values instanceof Paths);
  assert.deepEqual(t.shape.paths, [[0], [1]]);
  assert.deepEqual([t.shape.size(0), t.shape.size(1)], [1, 2]);            // North has the 10 m path, South the other two
  assert.deepEqual(Array.from(lengths(t.values)), [10, 2, 4]);
  assert.deepEqual(Object.keys(t.values.point).sort(), ["cause", "flags", "heading", "kind", "speed", "time", "tone", "true_speed"]);
  assert.deepEqual(solve([pass], []).output("p", "Cam").values, ["North", "South"]);
});

test("Filter: whole paths by a path's datum, stretches by a point's", () => {
  const f = (expr, value) => solve([pass, { id: "f", type: "motus.filter", inputs: { K: { value, expr, per_point: true } }, params: {} }], [wire("p", "D", "f", "C")]).output("f", "C");
  const long = f("length > x", 3);
  assert.deepEqual(Array.from(lengths(long.values)), [10, 4]);
  assert.deepEqual([long.shape.size(0), long.shape.size(1)], [1, 1]);      // the branches stay
  const fast = f("speed > x", 2.5);                                         // the 10 m path is fast from its 7th point on
  assert.equal(fast.count, 1);
  assert.equal(fast.values.points, 5);
  assert.equal(fast.values.P[0], 6);
  assert.equal(f("length > x", 99).count, 0);
});

test("a slider drives Filter, and only what depends on it solves again", () => {
  const nodes = (v) => [pass, { id: "s", type: "params.slider", inputs: {}, params: v },
    { id: "f", type: "motus.filter", inputs: { K: { expr: "length > x", per_point: true } }, params: {} }];
  const wires = [wire("p", "D", "f", "C"), wire("s", "N", "f", "K")];
  setPass(passFromPage(page()));
  const s = new Solver(), three = { value: 3 };
  s.load({ nodes: nodes(three), wires }); s.solve();
  assert.equal(s.output("f", "C").count, 2);
  const before = s.output("f", "C");
  s.load({ nodes: nodes(three), wires }); s.solve();                      // the same definition again: nothing runs
  assert.equal(s.output("f", "C"), before);
  s.load({ nodes: nodes({ value: 5 }), wires }); s.solve();
  assert.equal(s.output("f", "C").count, 1);
});

test("Extrude By: a height at every point, drawn as walls", () => {
  const t = solve([pass, { id: "e", type: "motus.extrude_by", inputs: { H: { value: 0.5, expr: "speed × x", per_point: true } }, params: {} }], [wire("p", "D", "e", "C")]).output("e", "W");
  const b = t.values;
  assert.equal(b.look.walls, true);
  assert.deepEqual(Array.from(b.point.height.values.slice(0, 11)), [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1.5, 1.5, 1.5, 1.5, 1.5]);
  assert.equal(b.P, solve([pass], []).output("p", "D").values.P.constructor === Float32Array ? b.P : null);
});

test("Extrude By's Direction: up by default, -Z, or a vector made 1 long (e.g. skewed down)", () => {
  const walls = (D) => solve([pass, { id: "e", type: "motus.extrude_by", inputs: { H: { value: 2 }, ...(D === undefined ? {} : { D: { value: D } }) }, params: {} }], [wire("p", "D", "e", "C")]).output("e", "W").values.look;
  assert.equal(walls(undefined).wallDir, undefined);
  assert.equal(walls("Z").wallDir, undefined);
  assert.deepEqual(Array.from(walls("-Z").wallDir), [0, 0, -1]);
  const d = walls("{3, 0, -4}").wallDir;
  assert.ok(Math.abs(d[0] - 0.6) < 1e-9 && d[1] === 0 && Math.abs(d[2] + 0.8) < 1e-9);
  assert.equal(walls("{3, 0, -4}").walls, true);
  const bad = solve([pass, { id: "e", type: "motus.extrude_by", inputs: { H: { value: 2 }, D: { value: "sideways" } }, params: {} }], [wire("p", "D", "e", "C")]);
  assert.equal(bad.state("e").status, "error");
  assert.match(bad.state("e").message, /Direction takes/);
});

test("Extrude By's Thickness: the walls become solids (look.thick, metres); none or 0: walls as before", () => {
  const look = (T) => { const s = solve([pass, { id: "e", type: "motus.extrude_by", inputs: { H: { value: 2 }, D: { value: "{0.3, 0, -1}" }, ...(T === undefined ? {} : { T: { value: T } }) }, params: {} }], [wire("p", "D", "e", "C")]);
    return s.state("e").status === "ok" ? s.output("e", "W").values.look : s.state("e").message; };
  assert.equal(look(undefined).thick, undefined);
  assert.equal(look(0).thick, undefined);
  assert.equal(look(1.5).thick, 1.5);
  assert.ok(look(1.5).wallDir[2] < 0);
  assert.match(look(-1), /Thickness/);
});

test("Extrude By's Shade: stone by default (no look.shade), colour, plaster or dark; anything else an error", () => {
  const run = (S) => solve([pass, { id: "e", type: "motus.extrude_by", inputs: { H: { value: 2 }, T: { value: 0.2 }, ...(S === undefined ? {} : { S: { value: S } }) }, params: {} }], [wire("p", "D", "e", "C")]);
  assert.equal(run(undefined).output("e", "W").values.look.shade, undefined);
  assert.equal(run("stone").output("e", "W").values.look.shade, undefined);
  for (const k of ["colour", "plaster", "dark"]) assert.equal(run(k).output("e", "W").values.look.shade, k);
  assert.equal(run(" Dark ").output("e", "W").values.look.shade, "dark");
  const bad = run("gold");
  assert.equal(bad.state("e").status, "error");
  assert.match(bad.state("e").message, /Shade takes stone, colour, plaster, dark/);
});

test("Time Trim and Colour By say how the paths are drawn; the Clock's time is live", () => {
  const s = solve([pass, { id: "c", type: "motus.clock", inputs: { t: { value: 1.5 }, p: { value: false } }, params: {} },
    { id: "t", type: "motus.time_trim", inputs: {}, params: {} }, { id: "t2", type: "motus.time_trim", inputs: { T: { value: 2 } }, params: {} },
    { id: "k", type: "motus.colour_by", inputs: { B: { value: "time" } }, params: {} }, { id: "bad", type: "motus.colour_by", inputs: { B: { value: "mood" } }, params: {} }],
  [wire("p", "D", "t", "C"), wire("c", "T", "t", "T"), wire("p", "D", "t2", "C"), wire("t", "C", "k", "C"), wire("p", "D", "bad", "C")]);
  assert.equal(s.output("c", "T").values[0], 1.5);
  assert.deepEqual(Array.from(s.output("c", "D").values), [0, 5]);
  assert.equal(s.output("t", "C").values.look.trim, "clock");
  assert.equal(s.output("t2", "C").values.look.trim, 2);
  assert.deepEqual(s.output("k", "C").values.look, { trim: "clock", colour: "time" });      // the look rides on
  assert.equal(s.state("bad").status, "error");
  assert.match(s.state("bad").message, /mood/);
});

test("Rotate turns the geometry itself and keeps the data", () => {
  const t = solve([pass, { id: "r", type: "transform.rotate", inputs: { A: { value: 90, expr: "rad(x)" } }, params: {} }], [wire("p", "D", "r", "G")]).output("r", "G");
  const b = t.values;                                                       // the first path: (0,5) to (10,5), a quarter turn: (-5,0) to (-5,10)
  assert.ok(Math.abs(b.P[0] + 5) < 1e-5 && Math.abs(b.P[1]) < 1e-5);
  assert.ok(Math.abs(b.P[30] + 5) < 1e-5 && Math.abs(b.P[31] - 10) < 1e-5);
  assert.equal(b.point.speed.values[6], 3);
  assert.deepEqual(t.shape.paths, [[0], [1]]);
});

test("a Param Viewer and a Panel pass on what they get", () => {
  const s = solve([pass, { id: "v", type: "params.viewer", inputs: {}, params: {} }, { id: "n", type: "params.panel", inputs: {}, params: { text: "a\nb" } }], [wire("p", "D", "v", "D")]);
  assert.equal(s.output("v", "D"), s.output("p", "D"));
  assert.deepEqual(s.output("n", "D").values, ["a", "b"]);
});

test("Offset Curve moves every path to its side and keeps its data; Extrude By walls the moved paths", () => {
  const s = solve([pass, { id: "o", type: "curve.offset_curve", inputs: { D: { value: 2 } }, params: {} },
    { id: "e", type: "motus.extrude_by", inputs: { H: { value: 0.5, expr: "speed × x", per_point: true } }, params: {} }], [wire("p", "D", "o", "C"), wire("o", "C", "e", "C")]);
  const o = s.output("o", "C").values, w = s.output("e", "W").values;
  assert.equal(s.state("o").status, "ok", s.state("o").message);
  assert.equal(o.count, 3);
  assert.ok(Math.abs(o.P[0]) < 1e-6 && Math.abs(o.P[1] - 3) < 1e-6);        // the 10 m path, y 5: 2 m to the right of its direction (+x) is y 3
  assert.equal(o.point.speed.values[6], 3);
  assert.equal(w.look.walls, true);
  assert.ok(Math.abs(w.P[1] - 3) < 1e-6);
  assert.deepEqual(Array.from(w.point.height.values.slice(0, 11)), [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1.5, 1.5, 1.5, 1.5, 1.5]);
});
