/* Grasshopper's Params and Display tabs (nodes/params.js): the engine's nodes on a solver, then the page's widgets
   (ui/graph.js: what a click changes, what is saved, what a preview hands the view) on a made-up pass.
   Nothing is drawn here (no canvas, no WebGL). */
import test from "node:test";
import assert from "node:assert/strict";
import { engine } from "../../groundtrack/desktop_web/graph/ui/engine_core.js";
import { Solver } from "../../groundtrack/desktop_web/graph/core/solver.js";
import * as registry from "../../groundtrack/desktop_web/graph/core/registry.js";
import { listItems, hexColour, gradientAt, graphAt, GRADIENTS, hsl, hsv, split } from "../../groundtrack/desktop_web/graph/nodes/params.js";

function solve(nodes, wires = []) {
  const s = new Solver();
  s.load({ nodes, wires: wires.map(([a, o, b, i]) => ({ from: [a, o], to: [b, i] })) });
  s.solve();
  return (id, o = 0) => { const n = s.nodes.get(id), t = n.outputs && n.outputs[o]; return { status: n.status, message: n.message, v: t ? Array.from(t.values) : null, t }; };
}

test("toggle, button, digit scroller: what the widget holds comes out", () => {
  const at = solve([{ id: "t", type: "params.toggle", params: { value: true } }, { id: "f", type: "params.toggle", params: {} },
    { id: "b", type: "params.button", params: { value: false } }, { id: "d", type: "params.digit_scroller", params: { value: 12.5 } }]);
  assert.deepEqual([at("t").v, at("f").v, at("b").v, at("d").v], [[1], [0], [0], [12.5]]);
  assert.ok(at("t").t.values instanceof Uint8Array);
});

test("value list: a line an item, name = value; a number or a text", () => {
  assert.deepEqual(listItems("One = 1\n Two=2.5 \n\nBy = speed\nplain"), [{ name: "One", value: 1 }, { name: "Two", value: 2.5 }, { name: "By", value: "speed" }, { name: "plain", value: "plain" }]);
  const text = "One = 1\nTwo = 2.5\nBy = speed";
  const at = solve([{ id: "a", type: "params.value_list", params: { text, index: 1 } }, { id: "b", type: "params.value_list", params: { text, index: 2 } },
    { id: "c", type: "params.value_list", params: { text, index: 9 } }, { id: "e", type: "params.value_list", params: { text: "", index: 0 } }]);
  assert.deepEqual([at("a").v, at("b").v, at("c").v, at("e").v], [[2.5], ["speed"], ["speed"], null]);          // past the end: the last
});

test("colour swatch and gradient", () => {
  assert.deepEqual(hexColour("#3366cc"), [51, 102, 204, 255]);
  assert.deepEqual(hexColour("nothing"), [255, 255, 255, 255]);
  assert.deepEqual(gradientAt("grey", 0), [38, 38, 38]);
  assert.deepEqual(gradientAt("grey", 7), [255, 255, 255]);                           // held at its ends
  assert.deepEqual(gradientAt("sea", 0.5), [36, 150, 190]);                           // on a stop
  assert.equal(gradientAt("speed", 0.3).length, 3);
  for (const k in GRADIENTS) for (const x of [0, 0.5, 1]) {                           // no default is the project's orange or violet
    const [r, g, b] = gradientAt(k, x);
    if (k !== "speed") assert.ok(!(r > 220 && g > 110 && g < 180 && b < 60) && !(r > 110 && r < 200 && g < 110 && b > 180), k + " at " + x);
  }
  const at = solve([{ id: "s", type: "params.colour_swatch", params: { colour: "#3366cc" } },
    { id: "g", type: "params.gradient", params: { ramp: "grey" }, inputs: { L0: { value: 10 }, L1: { value: 20 }, t: { value: 20 } } },
    { id: "n", type: "params.gradient", params: { ramp: "grey" } }]);
  assert.deepEqual(at("s").v, [51, 102, 204, 255]);
  assert.equal(at("s").t.stride, 4);
  assert.deepEqual(at("g").v, [255, 255, 255, 255]);                                  // 20 in 10 to 20: the top
  assert.equal(at("n").v, null);                                                      // no number: no colour
});

test("graph mapper: 0 to 1 through the graph, a branch as it came", () => {
  assert.deepEqual([graphAt("linear", 0.25), graphAt("power", 0.5), graphAt("flip", 0.25), graphAt("power", 3), graphAt("unknown", 0.4)], [0.25, 0.25, 0.75, 1, 0.4]);
  assert.ok(Math.abs(graphAt("ease", 0.5) - 0.5) < 1e-12 && Math.abs(graphAt("bell", 0.5) - 1) < 1e-12);
  const at = solve([{ id: "p", type: "params.panel", params: { text: "0\n0.5\n1" } }, { id: "n", type: "params.number" }, { id: "m", type: "params.graph_mapper", params: { graph: "power" } }],
    [["p", "D", "n", "D"], ["n", "D", "m", "N"]]);
  assert.deepEqual(at("m").v, [0, 0.25, 1]);
});

test("containers: what comes in goes out as the node's type", () => {
  const at = solve([{ id: "p", type: "params.panel", params: { text: "1.4\n2.5\n-2.5" } }, { id: "i", type: "params.integer" }, { id: "n", type: "params.number" },
    { id: "b", type: "params.boolean" }, { id: "t", type: "params.text" }, { id: "pp", type: "params.panel", params: { text: "1,2,3" } }, { id: "pt", type: "params.point" },
    { id: "c", type: "params.colour" }, { id: "bad", type: "params.panel", params: { text: "not a number at all ]" } }, { id: "nb", type: "params.number" },
    { id: "r", type: "params.relay" }, { id: "e", type: "params.curve" }, { id: "sl", type: "params.slider", params: { value: 2.5 } }, { id: "i2", type: "params.integer" }],
    [["p", "D", "i", "D"], ["p", "D", "n", "D"], ["n", "D", "b", "D"], ["n", "D", "t", "D"], ["pp", "D", "pt", "D"], ["pp", "D", "c", "D"], ["bad", "D", "nb", "D"],
      ["pt", "D", "r", "D"], ["sl", "N", "i2", "D"]]);
  assert.deepEqual(at("i").v, [1, 3, -3]);                                            // halves away from zero, as Grasshopper
  assert.ok(at("i").t.values instanceof Int32Array);
  assert.deepEqual(at("n").v, [1.4, 2.5, -2.5]);
  assert.deepEqual(at("b").v, [1, 1, 1]);
  assert.deepEqual(at("t").v, ["1.4", "2.5", "-2.5"]);
  assert.deepEqual([at("pt").v, at("pt").t.stride], [[1, 2, 3], 3]);
  assert.deepEqual(at("c").v, [1, 2, 3, 255]);
  assert.equal(at("nb").status, "error");
  assert.match(at("nb").message, /Data conversion failed from Text to Number/);
  assert.equal(at("r").t, at("pt").t);                                                // a relay: the same tree
  assert.equal(at("e").v, null);
  assert.deepEqual(at("i2").v, [3]);                                                  // a typed wire: the solver's own conversion
  for (const k of ["point", "vector", "plane", "curve", "line", "mesh", "number", "integer", "boolean", "text", "colour", "domain", "data", "data_path", "relay"]) assert.ok(registry.get("params." + k), k);
});

test("colours made and split", () => {
  assert.deepEqual([hsl(0, 1, 0.5), hsl(1 / 3, 1, 0.5), hsl(0, 0, 1), hsv(2 / 3, 1, 1), hsv(0, 0, 0.5)], [[255, 0, 0], [0, 255, 0], [255, 255, 255], [0, 0, 255], [128, 128, 128]]);
  const q = split([0, 128, 255]);
  assert.deepEqual(hsv(q.h, q.sv, q.v), [0, 128, 255]);
  assert.deepEqual(hsl(q.h, q.sl, q.l), [0, 128, 255]);
  const at = solve([{ id: "rgb", type: "display.colour_rgb", inputs: { R: { value: 300 }, G: { value: 128 }, A: { value: 200 } } },
    { id: "f", type: "display.colour_rgb_f", inputs: { R: { value: 1 }, B: { value: 0.5 } } }, { id: "h", type: "display.colour_hsv", inputs: { H: { value: 0.5 } } },
    { id: "l", type: "display.colour_hsl" }, { id: "a", type: "display.split_argb" }, { id: "v", type: "display.split_ahsv" }, { id: "sl", type: "display.split_ahsl" }],
    [["rgb", "C", "a", "C"], ["h", "C", "v", "C"], ["l", "C", "sl", "C"]]);
  assert.deepEqual(at("rgb").v, [255, 128, 0, 200]);
  assert.deepEqual(at("f").v, [255, 0, 128, 255]);
  assert.deepEqual(at("h").v, [0, 255, 255, 255]);
  assert.deepEqual(at("l").v, [255, 0, 0, 255]);                                      // Grasshopper's defaults: hue 0, saturation 1, luminance 0.5
  assert.deepEqual([0, 1, 2, 3].map((o) => at("a", o).v[0]), [200, 255, 128, 0]);
  assert.deepEqual([0, 1, 2, 3].map((o) => at("v", o).v[0]), [1, 0.5, 1, 1]);
  assert.deepEqual([0, 1, 2, 3].map((o) => at("sl", o).v[0]), [1, 0, 1, 0.5]);
});

/* ---------- the page ---------- */
const SQUARE = { kind: "mesh", P: Float32Array.of(0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0), tri: Uint32Array.of(0, 1, 2, 0, 2, 3), colour: new Uint8Array(12).fill(200) };
registry.define({ id: "test.square", name: "Square", nick: "Sq", tab: "Test", panel: "Test", form: "tree", inputs: [],
  outputs: [{ nick: "M", name: "Mesh", type: "mesh" }], run: () => [new engine.Tree([SQUARE], engine.Shape.list(1))] });
const b64 = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString("base64");
const sizes = [3, 11, 5], n = 19, P = new Float32Array(n * 3), start = new Uint32Array(4), T = new Float32Array(n);
let j = 0;
sizes.forEach((m, p) => { for (let i = 0; i < m; i++, j++) { P[j * 3] = i; P[j * 3 + 1] = p * 5; T[j] = i * 0.5; } start[p + 1] = j; });
const row = (t, p, name, ins = [], outs = []) => ({ t, n: name, k: name, p, s: "w1", b: 0, i: ins, o: outs });
globalThis.window = globalThis;
window.M = { clamp: (x, a, b) => Math.min(b, Math.max(a, x)) };
window.MotusEngine = engine;
window.NE_CATALOGUE = [
  row("motus", "Source", "Pass", [["P", "Pass", "Text"]], [["D", "Drawn paths", "Curve"], ["T", "True paths", "Curve"], ["Cam", "Cameras", "Text"], ["I", "Info", "Text"]]),
  ...["Number Slider", "Panel", "Boolean Toggle", "Button", "Value List", "Digit Scroller", "Colour Swatch", "Graph Mapper"].map((k) => row("Params", "Input", k)),
  row("Params", "Input", "Gradient", [["L0", "Lower limit", "Number"], ["L1", "Upper limit", "Number"], ["t", "Parameter", "Number"]], [["C", "Colour", "Colour"]]),
  row("Params", "Primitive", "Integer"), row("Params", "Geometry", "Point"), row("Test", "Test", "Square", [], [["M", "Mesh", "Mesh"]]),
  row("Display", "Preview", "Custom Preview", [["G", "Geometry", "Geometry"], ["M", "Material", "Any"]], []),
  row("Display", "Preview", "Dot Display", [["P", "Point", "Point"], ["C", "Colour", "Colour"], ["S", "Size", "Number"]], []),
];
window.MOTUS_PASS = { site: "Demo", id: "made-up", run: "demo/v1", when: "made up", cameras: ["North"], duration: 5, points: n, paths: 3,
  P: b64(P), S: b64(new Uint8Array(n)), F: b64(new Uint8Array(n)), T: b64(T), V: b64(new Float32Array(n).fill(2)), H: b64(new Float32Array(n)), K: b64(new Uint8Array(n)), C: b64(new Uint8Array(n)),
  start: b64(start), len: b64(Float32Array.of(2, 10, 4)), cam: b64(new Uint8Array(3)), ramp: b64(new Uint8Array(768)), kinds: ["solid", "predicted"], causes: ["none", "footage", "live"] };
await import("../../groundtrack/desktop_web/graph/ui/graph.js");
await import("../../groundtrack/desktop_web/graph/ui/view.js");
const G = window.Graph, r = (k) => G.ROW.get(k), val = (node, o = 0) => { const t = G.value(node.id, o); return t ? Array.from(t.values) : null; };

test("the page: each widget computes, and a click changes it", () => {
  const tg = G.add(r("Params/Boolean Toggle"), 0, 0), bt = G.add(r("Params/Button"), 0, 40), li = G.add(r("Params/Value List"), 0, 80),
    ds = G.add(r("Params/Digit Scroller"), 0, 120), sw = G.add(r("Params/Colour Swatch"), 0, 160), gm = G.add(r("Params/Graph Mapper"), 200, 0), gr = G.add(r("Params/Gradient"), 200, 160);
  assert.deepEqual([tg, bt, li, ds, sw, gm, gr].map((q) => q.kind), ["toggle", "button", "list", "field", "swatch", "mapper", "comp"]);
  for (const q of [tg, bt, li, ds, sw, gm, gr]) assert.ok(q.live && q.state !== "proto", q.name);
  assert.deepEqual([val(tg), val(bt), val(li), val(ds), val(sw)], [[0], [0], [1], [1], [255, 255, 255, 255]]);
  assert.ok(G.press(tg)); assert.deepEqual(val(tg), [1]);
  assert.ok(G.press(li)); assert.deepEqual([li.index, val(li)], [1, [2]]);
  G.press(li); G.press(li); assert.equal(li.index, 0);                                // round again
  assert.ok(G.hold(li, "text", "Slow = 0.5")); assert.deepEqual([G.items(li).length, val(li), G.press(li)], [1, [0.5], false]);
  assert.ok(G.hold(bt, "value", true)); assert.deepEqual(val(bt), [1]);
  assert.ok(!G.hold(bt, "value", true));                                              // held already: nothing to solve
  G.hold(bt, "value", false); assert.deepEqual(val(bt), [0]);
  G.hold(ds, "value", 7.25); assert.deepEqual(val(ds), [7.25]);
  G.hold(sw, "colour", "#3366cc"); assert.deepEqual(val(sw), [51, 102, 204, 255]);
  G.connect(ds.id, 0, gm.id, 0); G.hold(ds, "value", 0.5);
  assert.deepEqual(val(gm), [0.5]);
  assert.ok(G.press(gm)); assert.deepEqual([gm.graph, val(gm)], ["power", [0.25]]);
  assert.equal(gr.ramp, "speed");
  gr.ins[2].value = 1; G.press(gr);
  assert.deepEqual([gr.ramp, val(gr)], ["grey", [255, 255, 255, 255]]);
  assert.ok(!G.press(ds));                                                            // a number is typed, not clicked
});

test("the page: a copy holds what the widget held (the saved form)", () => {
  G.select(G.nodes.map((q) => q.id)); G.copy();
  const before = G.nodes.length, made = G.paste(20, 20), by = (kind) => made.find((q) => q.kind === kind);
  assert.equal(made.length, before);
  assert.deepEqual([by("toggle").value, by("button").value, by("list").text, by("list").index, by("field").value, by("swatch").colour, by("mapper").graph, made.find((q) => q.ramp).ramp],
    [true, false, "Slow = 0.5", 0, 0.5, "#3366cc", "power", "grey"]);
  assert.deepEqual(val(by("swatch")), [51, 102, 204, 255]);
  G.remove(G.nodes.map((q) => q.id));
});

test("the page: a container computes, a preview hands the view what came in, in its colour", () => {
  const pass = G.add(r("motus/Pass"), 0, 0), sw = G.add(r("Params/Colour Swatch"), 0, 100), cp = G.add(r("Display/Custom Preview"), 300, 0);
  const of = (node) => G.draws.find((d) => d.id === node.id);
  assert.ok(cp.live && cp.state === "ok" && !of(cp));                                 // nothing in: nothing drawn, and no warning
  G.connect(pass.id, 0, cp.id, 0);
  assert.ok(of(cp).batch && of(cp).n === 3);
  assert.equal(of(cp).tint, 0xffffff);                                                // no colour: white
  assert.equal(of(pass).tint, undefined);                                             // the pass itself: its own look
  G.connect(sw.id, 0, cp.id, 1); G.hold(sw, "colour", "#3366cc");
  assert.equal(of(cp).tint, 0x3366cc);
  const pn = G.add(r("Params/Panel"), 0, 200), pt = G.add(r("Params/Point"), 150, 200), dd = G.add(r("Display/Dot Display"), 300, 200), it = G.add(r("Params/Integer"), 150, 260);
  G.hold(pn, "text", "1,2,3"); G.connect(pn.id, 0, pt.id, 0); G.connect(pt.id, 0, dd.id, 0); G.connect(sw.id, 0, dd.id, 1);
  assert.equal(pt.kind, "param");
  assert.deepEqual(val(pt), [1, 2, 3]);
  assert.deepEqual(Array.from(of(pt).points[0]), [1, 2, 3]);                          // a Point container draws its points, as Grasshopper
  assert.deepEqual([Array.from(of(dd).points[0]), of(dd).tint], [[1, 2, 3], 0x3366cc]);
  G.hold(pn, "text", "2.5"); G.connect(pn.id, 0, it.id, 0);
  assert.deepEqual(val(it), [3]);
  const sq = G.add(r("Test/Square"), 0, 320), cm = G.add(r("Display/Custom Preview"), 300, 320);
  G.connect(sq.id, 0, cm.id, 0); G.connect(sw.id, 0, cm.id, 1);
  assert.deepEqual([of(cm).meshes, of(cm).tint], [[SQUARE], 0x3366cc]);
});
