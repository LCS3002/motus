/* motus · Nodes: Grasshopper's Params tab (beside Number Slider, Panel and Param Viewer, which are in motus.js)
   and its Display tab.
   - Input: Boolean Toggle, Button, Value List, Digit Scroller, Colour Swatch / Picker, Gradient, Graph Mapper.
     What the page's widget holds comes as node.params (ui/graph.js paramsOf): value; text and index (a Value
     List: a line an item, "name = value"); colour ("#rrggbb"); ramp (a Gradient's name); graph (a Graph Mapper's).
   - Geometry, Primitive, Relay: what comes in goes out, as the node's type (the solver converts on the wire;
     items that come without a type, a Panel's lines, are converted here).
   - Display: colours made and split (hue, saturation and the rest 0 to 1, as Grasshopper; Split ARGB gives
     0 to 255: not asked of Grasshopper yet), and the previews. A preview gives nothing out: the page reads what
     came in and hands it to the view with its colour (ui/graph.js solve, SHOWN).
   - MD Slider, Control Knob, Data Dam. Text Tag, Point List and Vector Display are in display.js.
   Not here: Image Sampler, Jump, Legend. */
import { define, get } from "../core/registry.js";
import { Tree, Shape } from "../core/tree.js";
import { TYPES, convert, failure } from "../core/types.js";
import { PORTS } from "./ports.js";
import { gh } from "./kit.js";
import { RAMP } from "../../live/projection.js";

/** One of Grasshopper's nodes that has no ports of its own in ports.js (a parameter): its id and words from there. */
function param(key, id, spec) {
  const p = PORTS[key] || {}, [tab, panel, ...rest] = key.split("/");
  if (get(id)) return;
  define({ id, guid: p.guid, name: rest.join("/"), nick: p.nick || rest.join("/"), tab, panel, tip: p.desc, form: "tree", ...spec });
}
const number = (x) => new Tree(Float64Array.of(x), Shape.list(1));
const bool = (x) => new Tree(Uint8Array.of(x ? 1 : 0), Shape.list(1));

/* ---------- Input ---------- */
param("Params/Input/Boolean Toggle", "params.toggle", { inputs: [], outputs: [{ nick: "B", name: "Boolean", type: "boolean" }], run: (_, node) => [bool(node.params.value)] });
param("Params/Input/Button", "params.button", { inputs: [], outputs: [{ nick: "B", name: "Boolean", type: "boolean" }], run: (_, node) => [bool(node.params.value)] });
param("Params/Input/Digit Scroller", "params.digit_scroller", { inputs: [], outputs: [{ nick: "N", name: "Number", type: "number" }], run: (_, node) => [number(+node.params.value || 0)] });

/* An MD Slider: a place in a square, x and y from 0 to 1, as a point. A Control Knob: a number between its two ends.
   A Data Dam lets what comes in through at once (Grasshopper's holds it back until it is clicked). */
const part = (x) => Math.max(0, Math.min(1, +x || 0));
param("Params/Input/MD Slider", "params.md_slider", { inputs: [], outputs: [{ nick: "P", name: "Point", type: "point" }],
  run: (_, node) => [new Tree(Float32Array.of(part(node.params.px), part(node.params.py), 0), Shape.list(1), 3)] });
param("Params/Input/Control Knob", "params.control_knob", { inputs: [], outputs: [{ nick: "N", name: "Number", type: "number" }], run: (_, node) => [number(+node.params.value || 0)] });
gh("Params/Util/Data Dam", { form: "tree", run: ([t]) => [t] });

/** A Value List's items from its text: a line an item, "name = value"; a line without "=" is its own value. */
export function listItems(text) {
  return String(text || "").split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
    const k = l.indexOf("="), name = (k < 0 ? l : l.slice(0, k)).trim(), v = (k < 0 ? l : l.slice(k + 1)).trim();
    return { name, value: v !== "" && isFinite(Number(v)) ? Number(v) : v.replace(/^"(.*)"$/, "$1") };
  });
}
param("Params/Input/Value List", "params.value_list", { inputs: [], outputs: [{ nick: "V", name: "Value" }],
  run: (_, node) => {
    const items = listItems(node.params.text), it = items[Math.max(0, Math.min(items.length - 1, node.params.index | 0))];
    return [!it ? null : typeof it.value === "number" ? number(it.value) : new Tree([it.value], Shape.list(1))];
  } });

/** "#rrggbb" (or "#rrggbbaa") as [r, g, b, a]; anything else: white. */
export function hexColour(s) {
  const m = /^#?([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(String(s || "").trim());
  return m ? [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16), m[2] ? parseInt(m[2], 16) : 255] : [255, 255, 255, 255];
}
const swatch = { inputs: [], outputs: [{ nick: "C", name: "Colour", type: "colour" }], run: (_, node) => [new Tree(Uint8Array.from(hexColour(node.params.colour)), Shape.list(1), 4)] };
param("Params/Input/Colour Swatch", "params.colour_swatch", swatch);
param("Params/Input/Colour Picker", "params.colour_picker", swatch);

/* A gradient: stops [at, r, g, b], at rising 0 to 1. "speed" is the ramp motus draws speed in (Live's own table). */
export const GRADIENTS = { speed: null, grey: [[0, 38, 38, 38], [1, 255, 255, 255]],
  sea: [[0, 10, 28, 64], [0.5, 36, 150, 190], [1, 236, 250, 255]], "blue to red": [[0, 44, 96, 224], [0.5, 240, 240, 240], [1, 222, 52, 44]],
  spectrum: [[0, 60, 80, 230], [0.25, 40, 200, 220], [0.5, 70, 200, 90], [0.75, 240, 220, 60], [1, 225, 50, 45]] };
/** A gradient's colour at x (0 to 1, held at its ends) as [r, g, b] 0-255. name: one of GRADIENTS, else the speed ramp. */
export function gradientAt(name, x) {
  const g = GRADIENTS[name];
  x = x !== x ? 0 : Math.max(0, Math.min(1, x));
  if (!g) { const i = 3 * Math.min(255, Math.floor(x * 256)); return [Math.round(RAMP[i] * 255), Math.round(RAMP[i + 1] * 255), Math.round(RAMP[i + 2] * 255)]; }
  let k = 1;
  while (k < g.length - 1 && g[k][0] < x) k++;
  const a = g[k - 1], b = g[k], f = Math.max(0, Math.min(1, (x - a[0]) / (b[0] - a[0] || 1)));
  return [1, 2, 3].map((c) => Math.round(a[c] + (b[c] - a[c]) * f));
}
gh("Params/Input/Gradient", { form: "each", id: "params.gradient",
  run: ([l0, l1, t], node) => (t === null || t === undefined ? [null] : [[...gradientAt(node.params.ramp, (t - l0) / (l1 - l0 || 1)), 255]]) });

/* A graph mapper: 0 to 1 in, 0 to 1 out (a number outside is held at the ends). */
export const GRAPHS = { linear: (x) => x, power: (x) => x * x, root: (x) => Math.sqrt(x), ease: (x) => 0.5 - 0.5 * Math.cos(Math.PI * x),
  bell: (x) => Math.sin(Math.PI * x), wave: (x) => 0.5 + 0.5 * Math.sin(2 * Math.PI * x), steps: (x) => Math.min(4, Math.floor(x * 5)) / 4, flip: (x) => 1 - x };
export const graphAt = (name, x) => (GRAPHS[name] || GRAPHS.linear)(x !== x ? 0 : Math.max(0, Math.min(1, x)));
param("Params/Input/Graph Mapper", "params.graph_mapper", { inputs: [{ nick: "N", name: "Number", type: "number", access: "tree", optional: true }], outputs: [{ nick: "N", name: "Number", type: "number" }],
  run: ([t], node) => [t ? new Tree(Float64Array.from(t.values, (x) => graphAt(node.params.graph, x)), t.shape) : null] });

/* ---------- Geometry, Primitive, Relay: containers ---------- */
const kindOf = (v) => (typeof v === "number" ? "number" : typeof v === "boolean" ? "boolean" : typeof v === "string" ? "text" : null);
/** A tree whose items carry no type (plain items: a Panel's lines) as the type `to`. */
export function settle(t, to) {
  const T = TYPES[to];
  if (!t || !T || !T.column || t.stride !== 1 || !Array.isArray(t.values) || T.stride === t.stride && to === "data") return t;
  const out = [];
  for (const v of t.values) {
    const from = Array.isArray(v) && v.length === T.stride ? to : kindOf(v), r = from ? convert(v, from, to) : undefined;
    if (r === undefined) throw new Error(failure(from || "data", to));
    if (T.stride === 1) out.push(r); else for (let c = 0; c < T.stride; c++) out.push(r[c]);
  }
  return new Tree(T.column.from(out), t.shape, T.stride);
}
const CONTAINERS = { "Geometry/Point": "point", "Geometry/Vector": "vector", "Geometry/Plane": "plane", "Geometry/Curve": "curve", "Geometry/Line": "curve",
  "Geometry/Circle": "curve", "Geometry/Circular Arc": "curve", "Geometry/Rectangle": "curve", "Geometry/Mesh": "mesh", "Geometry/Surface": "", "Geometry/Box": "", "Geometry/Twisted Box": "",
  "Geometry/Geometry": "", "Geometry/Transform": "transform", "Primitive/Boolean": "boolean", "Primitive/Integer": "integer", "Primitive/Number": "number",
  "Primitive/Text": "text", "Primitive/Colour": "colour", "Primitive/Domain": "domain", "Primitive/Domain²": "domain2", "Primitive/Data": "", "Primitive/Data Path": "path",
  "Util/Relay": "" };
for (const k in CONTAINERS) {
  const type = CONTAINERS[k] || undefined, name = k.split("/")[1], id = "params." + name.toLowerCase().replace(/²/g, "2").replace(/[^a-z0-9]+/g, "_");
  const port = { nick: "D", name, access: "tree", optional: true, ...(type ? { type } : {}) };
  param("Params/" + k, id, { inputs: [port], outputs: [{ nick: "D", name, ...(type ? { type } : {}) }], run: ([t]) => [type ? settle(t, type) : t] });
}

/* ---------- Display: colours ---------- */
const byte = (x) => Math.max(0, Math.min(255, Math.round(x))), unit = (x) => Math.max(0, Math.min(1, x));
const hue = (p, q, t) => { t = ((t % 1) + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
export function hsl(h, s, l) {                                      // all 0 to 1 -> [r, g, b] 0-255
  s = unit(s); l = unit(l);
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  return [hue(p, q, h + 1 / 3), hue(p, q, h), hue(p, q, h - 1 / 3)].map((x) => byte(x * 255));
}
export function hsv(h, s, v) {
  s = unit(s); v = unit(v); h = ((h % 1) + 1) % 1 * 6;
  const i = Math.floor(h), f = h - i, p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f));
  return [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i % 6].map((x) => byte(x * 255));
}
/** [r, g, b] 0-255 as hue, saturation (of HSV and of HSL), value and luminance, all 0 to 1. */
export function split(c) {
  const r = c[0] / 255, g = c[1] / 255, b = c[2] / 255, hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo, l = (hi + lo) / 2;
  const h = !d ? 0 : (hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4) / 6;
  return { h, sv: hi ? d / hi : 0, v: hi, sl: !d ? 0 : d / (1 - Math.abs(2 * l - 1)), l };
}
const NUMS = { A: { type: "number" }, H: { type: "number" }, S: { type: "number" }, L: { type: "number" }, V: { type: "number" }, R: { type: "number" }, G: { type: "number" }, B: { type: "number" } };
gh("Display/Colour/Colour RGB", { form: "each", run: ([a, r, g, b]) => [[byte(r), byte(g), byte(b), byte(a)]] });
gh("Display/Colour/Colour RGB (f)", { form: "each", run: ([a, r, g, b]) => [[byte(r * 255), byte(g * 255), byte(b * 255), byte(a * 255)]] });
gh("Display/Colour/Colour HSL", { form: "each", run: ([a, h, s, l]) => [[...hsl(h, s, l), byte(a * 255)]] });
gh("Display/Colour/Colour HSV", { form: "each", run: ([a, h, s, v]) => [[...hsv(h, s, v), byte(a * 255)]] });
gh("Display/Colour/Split ARGB", { form: "each", out: NUMS, run: ([c]) => [c[3], c[0], c[1], c[2]] });
gh("Display/Colour/Split AHSV", { form: "each", out: NUMS, run: ([c]) => { const q = split(c); return [c[3] / 255, q.h, q.sv, q.v]; } });
gh("Display/Colour/Split AHSL", { form: "each", out: NUMS, run: ([c]) => { const q = split(c); return [c[3] / 255, q.h, q.sl, q.l]; } });

/* ---------- Display: previews. Nothing comes out; the page draws what came in (SHOWN: which input, which colour). ---------- */
const COLOUR = { type: "colour", optional: true, value: undefined }, nothing = () => [];
gh("Display/Preview/Custom Preview", { form: "tree", run: nothing, in: { M: COLOUR } });
gh("Display/Preview/Custom Curve Preview", { form: "tree", run: nothing, in: { C2: COLOUR, L: { optional: true } } });
gh("Display/Preview/Dot Display", { form: "tree", run: nothing, in: { C: COLOUR, S: { optional: true } } });
gh("Display/Preview/Cloud Display", { form: "tree", run: nothing, in: { C: COLOUR, S: { optional: true } } });
/** A preview node's inputs: [what is drawn, its colour, its size (dots: metres across), "soft": a cloud], by the engine's id. */
export const SHOWN = { "display.custom_preview": [0, 1], "display.custom_curve_preview": [0, 2], "display.dot_display": [0, 1, 2], "display.cloud_display": [0, 1, 2, "soft"] };
