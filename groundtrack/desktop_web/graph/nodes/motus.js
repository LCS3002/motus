/* motus · Nodes: motus's own nodes and the three parameters every definition has (Number Slider, Panel,
   Param Viewer), on the engine (core/). Ports as plans/node_editor/tools/look_proto_data.py MOTUS lists them.
   - Pass: the saved pass the page has open, a branch a camera (setPass).
   - Filter: keeps the paths (or, where the answer changes along a path, the stretches of it) where an
     expression is true: length > x, speed > 2, kind == solid.
   - Extrude By: a height at every point from an expression (speed × x), carried as the datum "height"; the
     view stands a wall of that height on the path (look.walls), up or along the Direction (look.wallDir: a
     vector made 1 long, e.g. skewed down); with a Thickness the wall is pushed out along its normal into a slab,
     drawn solid (look.thick, metres: opaque, lit); its Shade (look.shade): stone (one grey, the default), colour (the
     paths' own colours on the slabs), plaster (warm white), dark (near-black slabs, their top edges in the paths' colours).
   - Time Trim, Colour By: how the paths are drawn (look.trim, look.colour); the geometry is not cut.
     A Time Trim fed by the Clock follows the view's clock without solving again.
   - Rotate: about Z through the origin (Grasshopper's Rotate with the XY plane), real geometry.
   Not yet: Time Trim cutting the geometry (a Length after it still measures the whole path), Rotate's plane. */
import { define } from "../core/registry.js";
import { Tree, Shape } from "../core/tree.js";
import { Paths, column, gather, follow } from "../core/paths.js";
import { onPaths } from "../core/expr.js";

const isPaths = (t) => t && t.values instanceof Paths;
const one = (t, fallback) => (t && t.count ? t.values[0] : fallback);
const paths = (nick, name, more = {}) => ({ nick, name, type: "curve", access: "tree", ...more });

/* ---------- the pass the page has open ---------- */
let PASS = { drawn: null, truth: null, cameras: null, info: null, duration: 0, rigs: [], aerial: null, centre: [0, 0, 0] };
/** The pass as it was set: for the nodes of other files that read it (nodes/data.js, the Camera; nodes/source.js). */
export const passNow = () => PASS;
/* ---------- what a node loads only when it is placed ---------- */
/* The clips' full tracks (Run), the recording (Recording), the cameras' clouds (Cloud), other passes (Collage) are not
   in the pass the page opens with. A node asks for them by a key (want); the page fetches what was asked once
   (ui/graph.js, More), hands it over here and to the worker (setMore), and the node solves again. A value: what came;
   null: there is none; { error }: it could not be had; not there (undefined): on its way. */
const MORE = new Map();
/** What has come for a key so far (undefined: nothing yet). */
export const moreNow = (key) => MORE.get(key);
export function setMore(key, value) { MORE.set(key, value); }
/** A node's run asks for keys: their values, in order (undefined where one is not here yet); node.need: the keys
    not here yet, which the page fetches. */
export function want(node, keys) {
  const got = keys.map((k) => MORE.get(k));
  if (node) node.need = keys.filter((_, i) => got[i] === undefined);
  return got;
}
/** A node whose data is on its way: it says so (a warning) and gives nothing, out outputs. */
export function waiting(node, what, out) {
  if (node) { node.status = "warning"; node.message = "Loading " + what + " …"; }
  return Array.from({ length: out }, () => null);
}
/** A camera's or a pass's paths as the Pass node gives them: `batch` ordered so that branch i is paths offsets[i]..offsets[i+1];
    `truth` the same paths where the run's tracker put them. aerial: graph.py pass_data's, as it came. What is loaded
    later starts again with every pass; recording and tracks, when given (graph.py pass_more's; null: the pass has none),
    are as if loaded. */
export function setPass({ batch, truth, offsets, cameras, info, duration, rigs, grounds, aerial, centre, recording, tracks }) {
  const shape = batch ? new Shape(cameras.map((_, i) => [i]), offsets) : null;
  PASS = { drawn: batch ? new Tree(batch, shape) : null, truth: batch && truth ? new Tree(truth, shape) : null,
    cameras: cameras ? new Tree(cameras.slice(), Shape.list(cameras.length)) : null, info: info ? Tree.item(info) : null, duration: duration || 0, rigs: rigs || [],
    grounds: grounds || [], aerial: aerial || null, centre: centre || [0, 0, 0] };
  MORE.clear();
  if (recording !== undefined) MORE.set("recording", recording);
  if (tracks !== undefined) MORE.set("tracks", tracks);
}
/** The speed's place on the ramp, 0-255 (as graph.py's S). */
const toneOf = (V) => { const S = new Uint8Array(V.length), L = Math.log(40); for (let i = 0; i < V.length; i++) S[i] = Math.round(Math.min(1, Math.max(0, Math.log(Math.max(V[i], 1)) / L)) * 255); return S; };
/** Degrees clockwise from north along each path (central differences; a point that does not move keeps the one before). */
function headings(P, start) {
  const H = new Float32Array(P.length / 3);
  for (let p = 0; p + 1 < start.length; p++) {
    let h = 0;
    for (let i = start[p], a = start[p], b = start[p + 1] - 1; i <= b; i++) {
      const j0 = Math.max(a, i - 1), j1 = Math.min(b, i + 1), dx = P[3 * j1] - P[3 * j0], dy = P[3 * j1 + 1] - P[3 * j0 + 1];
      if (Math.hypot(dx, dy) > 1e-4) h = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
      H[i] = h;
    }
  }
  return H;
}
export { toneOf, headings };
/** The page's pass data (ui/graph.js D: P, start, V, T, H, K, C, F, cam, cams, kinds, causes) as the Pass node's batch. */
export function passFromPage(D) {
  /* flags: 1 a guess, 2 not joined to the point before (a gap in the footage). tone: the speed's place on the ramp, 0-255. */
  /* speed: as drawn (the line's own speed on the ground, the hand's moves in it, as Live colours it); true_speed: the
     person's, where the run's tracker put them */
  const Vt = D.Vt && D.Vt.length === D.V.length ? D.Vt : D.V;
  const cols = (V, H, S) => Object.freeze({ speed: column("number", V), true_speed: column("number", Vt), time: column("number", D.T), heading: column("angle", H),
    kind: column("name", D.K, D.kinds), cause: column("name", D.C, D.causes), flags: column("number", D.F), tone: column("number", S) });
  /* a path's camera, class, layer (a stacked camera's drawings, one a layer) and the pass it was drawn in (graph.py) */
  const per = { camera: column("name", D.cam, D.cams) };
  if (D.cls && D.classes) per.class = column("name", D.cls, D.classes);
  if (D.lay && D.layers && D.lay.length === D.np) per.layer = column("name", D.lay, D.layers);
  if (D.lpass && D.passes && D.lpass.length === D.np) per.pass = column("name", D.lpass, D.passes);
  Object.freeze(per);
  const base = new Paths(D.P, D.start, cols(D.V, D.H, D.S), per);
  /* True paths: the same points where the run's tracker put them (graph.py Pt), their own speed and heading; the rest as drawn */
  const truth = D.Pt && D.Pt.length === D.P.length ? new Paths(D.Pt, D.start, cols(Vt, headings(D.Pt, D.start), Vt === D.V ? D.S : toneOf(Vt)), per) : null;
  const ids = Array.from({ length: D.np }, (_, i) => i).sort((a, b) => D.cam[a] - D.cam[b] || a - b), same = ids.every((v, i) => v === i);
  const offsets = new Uint32Array(D.cams.length + 1);
  for (const i of ids) offsets[D.cam[i] + 1]++;
  for (let c = 0; c < D.cams.length; c++) offsets[c + 1] += offsets[c];
  return { batch: same ? base : gather(base, ids), truth: truth && (same ? truth : gather(truth, ids)), offsets, cameras: D.cams, duration: D.duration,
    rigs: (D.grounds || []).filter((g) => g && g.camera).sort((a, b) => D.cams.indexOf(a.name) - D.cams.indexOf(b.name)),   // each camera as it was calibrated (graph.py pass_data)
    grounds: (D.grounds || []).filter((g) => g && g.terrain).sort((a, b) => D.cams.indexOf(a.name) - D.cams.indexOf(b.name)), aerial: D.aerial, centre: D.centre,
    recording: D.recording, tracks: D.tracks };
}
define({ id: "motus.pass", name: "Pass", nick: "Pass", tab: "motus", panel: "Source", form: "tree",
  inputs: [{ nick: "P", name: "Pass", type: "text", access: "tree", optional: true }],
  outputs: [{ nick: "D", name: "Drawn paths", type: "curve" }, { nick: "T", name: "True paths", type: "curve" }, { nick: "Cam", name: "Cameras", type: "text" }, { nick: "I", name: "Info", type: "text" }],
  run: () => [PASS.drawn, PASS.truth, PASS.cameras, PASS.info] });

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
    { nick: "D", name: "Direction", type: "text", access: "tree", optional: true }, { nick: "B", name: "Base", access: "tree", optional: true },
    { nick: "T", name: "Thickness", type: "number", access: "tree", optional: true },
    { nick: "S", name: "Shade", type: "text", access: "tree", optional: true }],
  outputs: [{ nick: "W", name: "Walls", type: "curve" }],
  run: ([c, h, d, _b, th, sh], node) => {
    if (!isPaths(c)) return [null];
    const b = c.values, r = perPoint(node, 1, b, one(h, 0));
    if (r.kind !== "number") throw new Error("Height needs a number at every point");
    const dir = wallDirection(d), t = +one(th, 0);
    if (!Number.isFinite(t) || t < 0) throw new Error("Thickness is metres, 0 or more");
    const look = { walls: true };
    if (dir) look.wallDir = dir;
    if (t > 0) look.thick = t;                                        // each wall pushed out along its normal: a solid, drawn opaque
    const shade = String(one(sh, "") || "").trim().toLowerCase();
    if (shade && !SHADES.includes(shade)) throw new Error("Shade takes " + SHADES.join(", "));
    if (shade && shade !== "stone") look.shade = shade;
    return [new Tree(b.withPoint("height", column("number", Float32Array.from(r.values))).withLook(look), c.shape)];
  } });
export const SHADES = ["stone", "colour", "plaster", "dark"];
/** Extrude By's Direction: Z (up, the default), -Z, or a vector ({x, y, z}, three numbers, a wired vector), made 1 long.
    null: straight up, as before. */
export function wallDirection(d) {
  if (!d || !d.count) return null;
  let v = d.stride === 3 ? [d.values[0], d.values[1], d.values[2]] : d.values[0];
  if (typeof v === "string") {
    const s = v.trim().toUpperCase();
    if (s === "" || s === "Z" || s === "+Z") return null;
    if (s === "-Z") return Object.freeze([0, 0, -1]);
    const m = s.replace(/[{}()[\]]/g, "").split(/[,;\s]+/).filter(Boolean).map(Number);
    if (m.length !== 3 || m.some((x) => !Number.isFinite(x))) throw new Error("Direction takes Z, -Z or a vector such as {0.3, 0, -1}");
    v = m;
  }
  if (!Array.isArray(v) && !(v && v.length === 3)) throw new Error("Direction takes Z, -Z or a vector such as {0.3, 0, -1}");
  const n = Math.hypot(+v[0], +v[1], +v[2]);
  if (!(n > 0)) throw new Error("Direction cannot be a vector of no length");
  const u = [+v[0] / n, +v[1] / n, +v[2] / n];
  return u[0] === 0 && u[1] === 0 && u[2] === 1 ? null : Object.freeze(u);
}

define({ id: "motus.time_trim", name: "Time Trim", nick: "Trim", tab: "motus", panel: "Data", form: "tree",
  inputs: [paths("C", "Paths"), { nick: "T", name: "Until", type: "number", access: "tree", optional: true }],
  outputs: [paths("C", "Paths")],
  run: ([c, t]) => {
    if (!isPaths(c)) return [null];
    if (!t || !t.count) return [c];
    return [new Tree(c.values.withLook({ trim: LIVE.has(t.values) ? "clock" : t.values[0] }), c.shape)];
  } });

/* ---------- Output (07): a view, and three nodes that take what is wired in. Nothing comes out of those: the page
   reads their inputs when the node is run (ui/graph.js G.sinks, ui/app.js Out). ---------- */
const wired = (nick, name, type = "data", more = {}) => ({ nick, name, type, access: "tree", optional: true, ...more });
/** A camera: where it stands and what it looks at (the page's metres), its lens in mm on a 36 x 24 mm frame. */
define({ id: "motus.view", name: "View", nick: "View", tab: "motus", panel: "Output", form: "tree",
  inputs: [wired("P", "Position", "point"), wired("T", "Target", "point"), wired("L", "Lens", "number", { value: 35 })],
  outputs: [{ nick: "V", name: "View", type: "data" }],
  run: ([p, t, l]) => {
    if (!p || !p.count) return [null];
    const at = (v, i) => +v.values[i] || 0, position = [at(p, 0), at(p, 1), at(p, 2)], target = t && t.count ? [at(t, 0), at(t, 1), at(t, 2)] : [0, 0, 0];
    if (position.every((v, i) => v === target[i])) throw new Error("Position and Target are the same point");
    return [new Tree([Object.freeze({ kind: "view", position, target, lens: Math.min(1200, Math.max(4, +one(l, 35) || 35)) })], Shape.list(1))];
  } });
const sink = (id, name, more) => define({ id, name, nick: name, tab: "motus", panel: "Output", form: "tree", inputs: [wired("G", "Geometry"), ...more], outputs: [], run: () => [] });
sink("motus.still", "Still", [wired("V", "View"), wired("S", "Size"), wired("T", "Transparent", "boolean", { value: false })]);
sink("motus.video", "Video", [wired("V", "View"), wired("D", "Domain", "domain")]);
sink("motus.bake", "Bake", [wired("N", "Name", "text")]);

export const COLOUR_KEYS = ["speed", "time", "length", "along", "cause"];
/* Colour By itself: nodes/data.js (it reads a Gradient, and the gradients are of nodes/params.js, which comes after this file). */

