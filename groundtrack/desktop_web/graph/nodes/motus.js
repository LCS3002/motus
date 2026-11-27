/* motus · Nodes: motus's own nodes and the three parameters every definition has (Number Slider, Panel,
   Param Viewer), on the engine (core/). Ports as plans/node_editor/tools/look_proto_data.py MOTUS lists them.
   - Pass: the saved pass the page has open, a branch a camera (setPass).
   - Filter: keeps the paths (or, where the answer changes along a path, the stretches of it) where an
     expression is true: length > x, speed > 2, kind == solid.
   - Extrude By: a height at every point from an expression (speed × x), carried as the datum "height"; the
     view stands a wall of that height on the path (look.walls).
   - Time Trim, Colour By: how the paths are drawn (look.trim, look.colour); the geometry is not cut.
     A Time Trim fed by the Clock follows the view's clock without solving again.
   - Rotate: about Z through the origin (Grasshopper's Rotate with the XY plane), real geometry.
   Not yet: Time Trim cutting the geometry (a Length after it still measures the whole path), Rotate's plane,
   Colour By's gradient. */
import { define } from "../core/registry.js";
import { Tree, Shape } from "../core/tree.js";
import { Paths, column, gather, follow } from "../core/paths.js";
import { onPaths } from "../core/expr.js";

const isPaths = (t) => t && t.values instanceof Paths;
const one = (t, fallback) => (t && t.count ? t.values[0] : fallback);
const paths = (nick, name, more = {}) => ({ nick, name, type: "curve", access: "tree", ...more });

/* ---------- the pass the page has open ---------- */
let PASS = { drawn: null, cameras: null, info: null, duration: 0 };
/** A camera's or a pass's paths as the Pass node gives them: `batch` ordered so that branch i is paths offsets[i]..offsets[i+1]. */
export function setPass({ batch, offsets, cameras, info, duration }) {
  PASS = { drawn: batch ? new Tree(batch, new Shape(cameras.map((_, i) => [i]), offsets)) : null,
    cameras: cameras ? new Tree(cameras.slice(), Shape.list(cameras.length)) : null, info: info ? Tree.item(info) : null, duration: duration || 0 };
}
/** The page's pass data (ui/graph.js D: P, start, V, T, H, K, C, F, cam, cams, kinds, causes) as the Pass node's batch. */
export function passFromPage(D) {
  /* flags: 1 a guess, 2 not joined to the point before (a gap in the footage). tone: the speed's place on the ramp, 0-255. */
  const base = new Paths(D.P, D.start, Object.freeze({ speed: column("number", D.V), time: column("number", D.T), heading: column("angle", D.H),
    kind: column("name", D.K, D.kinds), cause: column("name", D.C, D.causes), flags: column("number", D.F), tone: column("number", D.S) }),
    Object.freeze(D.cls && D.classes ? { camera: column("name", D.cam, D.cams), class: column("name", D.cls, D.classes) } : { camera: column("name", D.cam, D.cams) }));
  const ids = Array.from({ length: D.np }, (_, i) => i).sort((a, b) => D.cam[a] - D.cam[b] || a - b);
  const offsets = new Uint32Array(D.cams.length + 1);
  for (const i of ids) offsets[D.cam[i] + 1]++;
  for (let c = 0; c < D.cams.length; c++) offsets[c + 1] += offsets[c];
  return { batch: ids.every((v, i) => v === i) ? base : gather(base, ids), offsets, cameras: D.cams, duration: D.duration };
}
define({ id: "motus.pass", name: "Pass", nick: "Pass", tab: "motus", panel: "Source", form: "tree",
  inputs: [{ nick: "P", name: "Pass", type: "text", access: "tree", optional: true }],
  outputs: [{ nick: "D", name: "Drawn paths", type: "curve" }, { nick: "T", name: "True paths", type: "curve" }, { nick: "Cam", name: "Cameras", type: "text" }, { nick: "I", name: "Info", type: "text" }],
  run: () => [PASS.drawn, null, PASS.cameras, PASS.info] });

/* ---------- the clock: its time is set by the page (the input t), and what it gives is known as live ---------- */
export const LIVE = new WeakSet();                                 // the columns that hold the clock's time
define({ id: "motus.clock", name: "Clock", nick: "Clock", tab: "motus", panel: "Source", form: "tree",
  inputs: [{ nick: "t", name: "Time", type: "number", access: "tree", value: 0 }, { nick: "p", name: "Playing", type: "boolean", access: "tree", value: false }],
  outputs: [{ nick: "T", name: "Time", type: "number" }, { nick: "D", name: "Domain", type: "domain" }, { nick: "P", name: "Playing", type: "boolean" }],
  run: ([t, p]) => { const v = Float64Array.of(one(t, 0)); LIVE.add(v); return [new Tree(v, Shape.list(1)), new Tree(Float64Array.of(0, PASS.duration), Shape.list(1), 2), p]; } });

/* ---------- parameters ---------- */
define({ id: "params.slider", name: "Number Slider", nick: "Slider", tab: "Params", panel: "Input", form: "tree",
  inputs: [], outputs: [{ nick: "N", name: "Number", type: "number" }], run: (_, node) => [new Tree(Float64Array.of(+node.params.value || 0), Shape.list(1))] });
define({ id: "params.panel", name: "Panel", nick: "Panel", tab: "Params", panel: "Input", form: "tree",
  inputs: [{ nick: "D", name: "Data", access: "tree", optional: true }], outputs: [{ nick: "D", name: "Data" }],
  run: ([t], node) => [t || (node.params.text ? new Tree(String(node.params.text).split("\n"), Shape.list(String(node.params.text).split("\n").length)) : null)] });
define({ id: "params.viewer", name: "Param Viewer", nick: "Viewer", tab: "Params", panel: "Util", form: "tree",
  inputs: [{ nick: "D", name: "Data", access: "tree", optional: true }], outputs: [{ nick: "D", name: "Data" }], run: ([t]) => [t] });

/* ---------- on paths ---------- */
/** An expression's value at every point (x: the number wired in or typed); without an expression, x itself. */
function perPoint(node, k, b, x) {
  const c = node.per[k];
  if (!c) return { kind: "number", values: new Float64Array(b.points).fill(typeof x === "number" ? x : 0) };
  return onPaths(c, b, x);
}

define({ id: "motus.filter", name: "Filter", nick: "Filter", tab: "motus", panel: "Data", form: "tree",
  inputs: [paths("C", "Paths"), { nick: "K", name: "Keep if", type: "number", access: "tree", optional: true, value: 0 }],
  outputs: [paths("C", "Paths")],
  run: ([c, k], node) => {
    if (!isPaths(c)) return [null];
    if (!node.per[1]) return [c];
    const b = c.values, r = perPoint(node, 1, b, one(k, 0));
    if (r.kind !== "number") throw new Error("Keep if needs an answer that is true or false");
    const keep = r.values, st = b.start, from = [], start = [0], owner = [], offsets = new Uint32Array(c.branches + 1);
    let whole = true;
    for (let br = 0; br < c.branches; br++) {
      for (let p = c.shape.offsets[br]; p < c.shape.offsets[br + 1]; p++) {
        let run = 0;
        for (let j = st[p]; j <= st[p + 1]; j++) {                    // the stretches of the path where it is true
          if (j < st[p + 1] && keep[j] !== 0) { run++; continue; }
          if (run >= 2) { for (let q = j - run; q < j; q++) from.push(q); start.push(from.length); owner.push(p); if (run !== st[p + 1] - st[p]) whole = false; }
          else if (run === 1 && st[p + 1] - st[p] === 1) { from.push(j - 1); start.push(from.length); owner.push(p); }
          else if (run === 1) whole = false;
          run = 0;
        }
      }
      offsets[br + 1] = owner.length;
    }
    const out = whole ? gather(b, owner) : follow(b, Uint32Array.from(from), Uint32Array.from(start), owner);
    return [new Tree(out, new Shape(c.shape.paths, offsets))];
  } });

define({ id: "motus.extrude_by", name: "Extrude By", nick: "Extrude", tab: "motus", panel: "Shape", form: "tree",
  inputs: [paths("C", "Paths"), { nick: "H", name: "Height", type: "number", access: "tree", optional: true, value: 1 },
    { nick: "D", name: "Direction", access: "tree", optional: true }, { nick: "B", name: "Base", access: "tree", optional: true }],
  outputs: [{ nick: "W", name: "Walls", type: "curve" }],
  run: ([c, h], node) => {
    if (!isPaths(c)) return [null];
    const b = c.values, r = perPoint(node, 1, b, one(h, 0));
    if (r.kind !== "number") throw new Error("Height needs a number at every point");
    return [new Tree(b.withPoint("height", column("number", Float32Array.from(r.values))).withLook({ walls: true }), c.shape)];
  } });

define({ id: "motus.time_trim", name: "Time Trim", nick: "Trim", tab: "motus", panel: "Data", form: "tree",
  inputs: [paths("C", "Paths"), { nick: "T", name: "Until", type: "number", access: "tree", optional: true }],
  outputs: [paths("C", "Paths")],
  run: ([c, t]) => {
    if (!isPaths(c)) return [null];
    if (!t || !t.count) return [c];
    return [new Tree(c.values.withLook({ trim: LIVE.has(t.values) ? "clock" : t.values[0] }), c.shape)];
  } });

export const COLOUR_KEYS = ["speed", "time", "length", "along", "cause"];
define({ id: "motus.colour_by", name: "Colour By", nick: "Colour", tab: "motus", panel: "Data", form: "tree",
  inputs: [paths("C", "Paths"), { nick: "B", name: "By", type: "text", access: "tree", optional: true, value: "speed" }, { nick: "G", name: "Gradient", access: "tree", optional: true }],
  outputs: [paths("C", "Paths")],
  run: ([c, by]) => {
    if (!isPaths(c)) return [null];
    const key = String(one(by, "speed"));
    if (!COLOUR_KEYS.includes(key)) throw new Error("Colour By knows speed, time, length, along and cause so far, not " + key);
    return [new Tree(c.values.withLook({ colour: key }), c.shape)];
  } });

