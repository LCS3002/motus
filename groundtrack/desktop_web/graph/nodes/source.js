/* motus · Nodes: the Source nodes that read what the page has of the pass beside its paths (graph.py pass_data;
   the page hands it over with the pass: nodes/motus.js setPass), or of what the page loads when such a node is
   placed (nodes/motus.js want: Run, Recording, Cloud, Collage). No DOM, no three.js.
   - Run: every track of the pass's packages, the whole clip, as the run's tracker put them; a branch a camera.
   - Recording: the performance as numbers at each recorded row, a branch a camera; the events.
   - Cloud: each camera's point cloud (its Live package's cloud.bin) as points and their colours, a branch a camera.
   - Collage: saved passes as layers in the open pass's frame, a branch a layer.
   - Terrain: each camera's ground as a mesh, and its contours every S metres (marching squares on its height grid).
   - Aerial: the aerial as an image the view lays on the ground. Image Sampler: its brightness at points, by x and y.
   - Field: measured movement on a grid, per cell the mean velocity of the points of the paths in it. */
import { define } from "../core/registry.js";
import { Tree, Shape } from "../core/tree.js";
import { Paths, column } from "../core/paths.js";
import { mesh, gridFaces } from "../core/mesh.js";
import { passNow, toneOf, headings, want, waiting } from "./motus.js";

const isPaths = (t) => t && t.values instanceof Paths;
const one = (t, fallback) => (t && t.count ? t.values[0] : fallback);
function bytes(s) { const b = atob(s), n = b.length, u = new Uint8Array(n); for (let i = 0; i < n; i++) u[i] = b.charCodeAt(i); return u; }
const f32 = (s) => new Float32Array(bytes(s).buffer), u32 = (s) => new Uint32Array(bytes(s).buffer);
const memo = new WeakMap();                                          // what the page sent -> made from it, once
const once = (o, make) => { if (!memo.has(o)) memo.set(o, make(o)); return memo.get(o); };
const branches = (m) => Array.from({ length: m }, (_, i) => [i]);

/* ---------- Run ---------- */
define({ id: "motus.run", name: "Run", nick: "Run", tab: "motus", panel: "Source", form: "tree",
  tip: "Every track of the pass's clips, the whole clip and not only what was drawn, where the run's tracker put each point: a branch a camera. Camera: the cameras' names. Info: each clip, its frame rate, frames, tracks.",
  inputs: [],
  outputs: [{ nick: "C", name: "Paths", type: "curve" }, { nick: "Cam", name: "Camera", type: "text" }, { nick: "I", name: "Info", type: "text" }],
  run: (_, node) => {
    const [r] = want(node, ["tracks"]);
    if (r === undefined) return waiting(node, "the clips' tracks", 3);
    if (r && r.error) throw new Error(r.error);
    if (!r) return [null, null, null];
    return once(r, (r) => {
      const P = f32(r.P), V = f32(r.V), start = u32(r.start), cam = bytes(r.cam), m = r.cameras.length, offsets = new Uint32Array(m + 1);
      const b = new Paths(P, start, Object.freeze({ speed: column("number", V), time: column("number", f32(r.T)), kind: column("name", bytes(r.K), r.kinds),
        flags: column("number", bytes(r.F)), tone: column("number", toneOf(V)) }), Object.freeze({ camera: column("name", cam, r.cameras), class: column("name", bytes(r.cls), r.classes) }));
      for (let p = 0; p < cam.length; p++) offsets[cam[p] + 1]++;
      for (let c = 0; c < m; c++) offsets[c + 1] += offsets[c];
      const info = r.clips.map((c) => c.name + " · " + c.clip + " · " + c.fps + " fps · " + c.frames + " frames · " + (c.fps ? (c.frames / c.fps).toFixed(1) : "?") + " s · " + c.tracks + " tracks");
      return [new Tree(b, new Shape(branches(m), offsets)), Tree.list(r.cameras.slice()), Tree.list(info)];
    });
  } });

/* ---------- Recording ---------- */
const REC = ["t", "T", "pan", "tilt", "roll", "gain", "phone", "held"];
define({ id: "motus.recording", name: "Recording", nick: "Record", tab: "motus", panel: "Source", form: "tree",
  tip: "The performance as numbers, at every row the pass recorded, a branch a camera: the pass's time and the clip's (s), the virtual camera's pan (clockwise from north), tilt (down is positive) and roll (its right side down is positive) in degrees, its gain, the phone that held it (0: the mouse) and whether the clutch was held. Events: what happened when (play, pause, SPACE, zero, lock ...).",
  inputs: [],
  outputs: [{ nick: "t", name: "Time", type: "number" }, { nick: "T", name: "Clip time", type: "number" }, { nick: "pan", name: "Pan", type: "number" }, { nick: "tilt", name: "Tilt", type: "number" },
    { nick: "roll", name: "Roll", type: "number" }, { nick: "gain", name: "Gain", type: "number" }, { nick: "phone", name: "Phone", type: "number" }, { nick: "held", name: "Held", type: "boolean" }, { nick: "E", name: "Events", type: "text" }],
  run: (_, node) => {
    const [r] = want(node, ["recording"]);
    if (r === undefined) return waiting(node, "the recording", 9);
    if (r && r.error) throw new Error(r.error);
    if (!r || !r.cameras || !r.cameras.length) throw new Error("This pass has no recording (saved before recordings were kept)");
    return once(r, (r) => {
      const out = REC.map((k) => {
        const rows = r.cameras.map((c, i) => [[i], k === "held" ? bytes(c[k]) : k === "phone" ? Float64Array.from(bytes(c[k])) : Float64Array.from(f32(c[k]))]);
        return Tree.from(rows);
      });
      const ev = r.events.map((e) => e[0].toFixed(2) + " s · " + e[1] + (e[2] ? " · " + e[2] : ""));
      return out.concat([Tree.list(ev)]);
    });
  } });

/* ---------- Cloud ---------- */
const CLOUD_RECORD = 16;                                             // live_cloud.py CLOUD_DTYPE: x y z f32 (the package's frame), r g b n u8
/** A camera's cloud.bin (an ArrayBuffer of records) as points in the page's frame (its package's frame moved by
    offset, as graph.py places its terrain) and their colours, r g b 255. */
export function cloudRecords(buf, offset = [0, 0, 0]) {
  if (buf.byteLength % CLOUD_RECORD) throw new Error("cloud.bin: " + buf.byteLength + " bytes is not whole records");
  const n = buf.byteLength / CLOUD_RECORD, dv = new DataView(buf), P = new Float32Array(3 * n), C = new Uint8Array(4 * n);
  for (let i = 0, o = 0; i < n; i++, o += CLOUD_RECORD) {
    P[3 * i] = dv.getFloat32(o, true) + offset[0]; P[3 * i + 1] = dv.getFloat32(o + 4, true) + offset[1]; P[3 * i + 2] = dv.getFloat32(o + 8, true) + offset[2];
    C[4 * i] = dv.getUint8(o + 12); C[4 * i + 1] = dv.getUint8(o + 13); C[4 * i + 2] = dv.getUint8(o + 14); C[4 * i + 3] = 255;
  }
  return { n, P, C };
}
define({ id: "motus.cloud", name: "Cloud", nick: "Cloud", tab: "motus", panel: "Source", form: "tree",
  tip: "Each camera's point cloud (what Live made of its surroundings: Point cloud, Make), as points in the pass's frame, a branch a camera, and their colours (the blurred video's). The view draws them small and faint, as Live does; their points go into any node that takes points.",
  inputs: [], outputs: [{ nick: "C", name: "Point cloud", type: "point" }, { nick: "Col", name: "Colours", type: "colour" }],
  tinted: [0, 1],                                                    // the view colours the points (output 0) by the colours (output 1)
  run: (_, node) => {
    const [c] = want(node, ["cloud"]);
    if (c === undefined) return waiting(node, "the point clouds", 2);
    if (c && c.error) throw new Error(c.error);
    if (!c || !c.cameras || !c.cameras.length) throw new Error("No camera of this pass has a point cloud: Live makes one (Point cloud, Make)");
    return once(c, (c) => {
      const names = passNow().cameras ? passNow().cameras.values : [], m = c.cameras.length, offsets = new Uint32Array(m + 1);
      c.cameras.forEach((k, i) => { offsets[i + 1] = offsets[i] + k.n; });
      const n = offsets[m], P = new Float32Array(3 * n), C = new Uint8Array(4 * n);
      c.cameras.forEach((k, i) => { P.set(k.P.subarray(0, 3 * k.n), 3 * offsets[i]); C.set(k.C.subarray(0, 4 * k.n), 4 * offsets[i]); });
      const shape = new Shape(c.cameras.map((k, i) => [names.indexOf(k.name) >= 0 ? names.indexOf(k.name) : i]), offsets);      // a branch a camera, by its place in the pass
      return [new Tree(P, shape, 3), new Tree(C, shape, 4)];
    });
  } });

/* ---------- Collage ---------- */
/** A pass as a layer (graph.py pass_more "layer"), its arrays as they are read. */
const layerOf = (l) => once(l, (l) => ({ P: f32(l.P), start: u32(l.start), V: f32(l.V), T: f32(l.T), K: bytes(l.K), F: bytes(l.F), cam: bytes(l.cam), cls: bytes(l.cls) }));
/** Layers (pass_more's, each in its own frame about its centre) as one batch in the frame about centre: a branch a layer. */
export function collageOf(layers, centre) {
  const parts = layers.map(layerOf), n = parts.reduce((s, q) => s + q.V.length, 0), m = parts.reduce((s, q) => s + q.start.length - 1, 0);
  const P = new Float32Array(3 * n), start = new Uint32Array(m + 1), V = new Float32Array(n), T = new Float32Array(n), K = new Uint8Array(n), F = new Uint8Array(n);
  const cam = new Uint8Array(m), cls = new Uint8Array(m), lay = new Uint16Array(m), cams = [], classes = [], offsets = new Uint32Array(layers.length + 1);
  const at = (list, name) => { let i = list.indexOf(name); if (i < 0) { i = list.length; list.push(name); } return i; };
  let i0 = 0, p0 = 0;
  layers.forEach((l, k) => {
    const q = parts[k], d = [0, 1, 2].map((c) => (+l.centre[c] || 0) - (+centre[c] || 0)), np = q.start.length - 1, nq = q.V.length;
    for (let i = 0; i < nq; i++) for (let c = 0; c < 3; c++) P[3 * (i0 + i) + c] = q.P[3 * i + c] + d[c];
    V.set(q.V, i0); T.set(q.T, i0); K.set(q.K, i0); F.set(q.F, i0);
    for (let p = 0; p < np; p++) {
      start[p0 + p + 1] = i0 + q.start[p + 1];
      cam[p0 + p] = at(cams, l.cameras[q.cam[p]] || "?"); cls[p0 + p] = at(classes, (l.classes || [])[q.cls[p]] || "person"); lay[p0 + p] = k;
    }
    i0 += nq; p0 += np; offsets[k + 1] = p0;
  });
  const names = layers.map((l) => l.when || l.id);
  const b = new Paths(P, start, Object.freeze({ speed: column("number", V), time: column("number", T), heading: column("angle", headings(P, start)),
    kind: column("name", K, (layers[0] && layers[0].kinds) || ["solid"]), flags: column("number", F), tone: column("number", toneOf(V)) }),
  Object.freeze({ camera: column("name", cam, cams), class: column("name", cls, classes), layer: column("name", lay, names) }));
  return { batch: b, shape: new Shape(branches(layers.length), offsets), names };
}
define({ id: "motus.collage", name: "Collage", nick: "Collage", tab: "motus", panel: "Source", form: "tree",
  tip: "Saved passes of the site as layers, a branch each, in the open pass's frame: what each drew, its paths with their speed, time and kind, and each path's camera, class and layer. Which passes: picked on the node (a click on Passes lists the site's), or wired in by their ids or times. Layer names: each pass's time. Info: its cameras, points and length.",
  inputs: [{ nick: "P", name: "Passes", type: "text", access: "tree", optional: true }],
  outputs: [{ nick: "C", name: "Paths", type: "curve" }, { nick: "L", name: "Layer names", type: "text" }, { nick: "I", name: "Info", type: "text" }],
  run: ([p], node) => {
    const picked = p && p.count ? Array.from(p.values, String) : ((node && node.params && node.params.passes) || []).map(String);
    const ids = [...new Set(picked.map((s) => s.trim()).filter(Boolean))];
    if (!ids.length) throw new Error("No passes: pick them on the node (Passes), or wire in their ids");
    const got = want(node, ids.map((id) => "layer:" + id)), bad = got.find((g) => g && g.error), left = got.filter((g) => g === undefined).length;
    if (bad) throw new Error(bad.error);
    if (left) return waiting(node, left === 1 ? "a pass" : left + " passes", 3);
    const c = collageOf(got, passNow().centre || [0, 0, 0]);
    const info = got.map((l) => (l.when || l.id) + " · " + l.cameras.length + (l.cameras.length === 1 ? " camera · " : " cameras · ") + l.points + " points · " + (+l.duration || 0).toFixed(1) + " s");
    return [new Tree(c.batch, c.shape), Tree.list(c.names), Tree.list(info)];
  } });

/* ---------- Terrain ---------- */
/* Marching squares, a cell at a time: its corners a (north-west), b (north-east), c (south-east), d (south-west), the
   bits 8 4 2 1 where they are at the level or above; the edges it crosses, 0 north, 1 east, 2 south, 3 west. */
const CROSS = [[], [[3, 2]], [[2, 1]], [[3, 1]], [[0, 1]], null, [[0, 2]], [[3, 0]], [[3, 0]], [[0, 2]], null, [[0, 1]], [[3, 1]], [[2, 1]], [[3, 2]], []];
/** The contour lines of a grid at a level, as polylines: each a list of x, y (in cells: column, row). */
export function contours(z, nx, ny, level) {
  const at = new Map(), ends = new Map(), segs = [];
  const edge = (i, j, e) => (e === 0 ? 2 * (i * nx + j) : e === 2 ? 2 * ((i + 1) * nx + j) : e === 3 ? 2 * (i * nx + j) + 1 : 2 * (i * nx + j + 1) + 1);
  const place = (id) => {                                            // where the level crosses an edge, by its two ends
    if (at.has(id)) return;
    const k = id >> 1, i = Math.floor(k / nx), j = k % nx, i2 = id & 1 ? i + 1 : i, j2 = id & 1 ? j : j + 1;
    const za = z[i * nx + j], zb = z[i2 * nx + j2], t = zb === za ? 0.5 : (level - za) / (zb - za);
    at.set(id, [j + (j2 - j) * t, i + (i2 - i) * t]);
  };
  for (let i = 0; i + 1 < ny; i++) for (let j = 0; j + 1 < nx; j++) {
    const a = z[i * nx + j], b = z[i * nx + j + 1], c = z[(i + 1) * nx + j + 1], d = z[(i + 1) * nx + j];
    const k = (a >= level ? 8 : 0) | (b >= level ? 4 : 0) | (c >= level ? 2 : 0) | (d >= level ? 1 : 0);
    let pairs = CROSS[k];
    if (!pairs) { const high = (a + b + c + d) / 4 >= level; pairs = (k === 5) === high ? [[3, 0], [2, 1]] : [[0, 1], [3, 2]]; }
    for (const [e0, e1] of pairs) {
      const p = edge(i, j, e0), q = edge(i, j, e1), s = segs.length;
      place(p); place(q); segs.push([p, q]);
      for (const id of [p, q]) { const l = ends.get(id); if (l) l.push(s); else ends.set(id, [s]); }
    }
  }
  const used = new Uint8Array(segs.length), lines = [];
  const walk = (from, s) => {                                        // from one end of segment s onwards, the edges passed
    const ids = [];
    for (let cur = from, seg = s; seg >= 0;) {
      used[seg] = 1;
      const [p, q] = segs[seg], next = p === cur ? q : p;
      ids.push(next);
      seg = (ends.get(next) || []).find((t) => !used[t]) ?? -1;
      cur = next;
    }
    return ids;
  };
  for (let s = 0; s < segs.length; s++) {
    if (used[s]) continue;
    const p = segs[s][0], fwd = walk(p, s), other = (ends.get(p) || []).find((t) => !used[t]), back = other === undefined ? [] : walk(p, other);
    const ids = back.reverse().concat([p], fwd);
    lines.push({ xy: ids.flatMap((id) => at.get(id)), closed: ids.length > 3 && ids[0] === ids[ids.length - 1] });
  }
  return lines;
}
/** A camera's terrain (graph.py _terrain: nx, ny, the north-west cell's centre x y, step, heights z) as a mesh and its contours. */
function terrainOf(t, step, name) {
  const z = once(t, (t) => f32(t.z)), nx = t.nx, ny = t.ny, P = new Float32Array(3 * nx * ny);
  for (let i = 0; i < ny; i++) for (let j = 0; j < nx; j++) { const v = i * nx + j; P[3 * v] = t.x + j * t.step; P[3 * v + 1] = t.y - i * t.step; P[3 * v + 2] = z[v]; }
  const { tri, quad } = gridFaces(ny, nx), surface = mesh(P, tri, null, quad), lines = [];
  let lo = Infinity, hi = -Infinity;
  for (const v of z) { if (v < lo) lo = v; if (v > hi) hi = v; }
  if (step > 0 && (hi - lo) / step > 400) throw new Error("Contour step: over 400 lines on this ground; a larger step");
  if (step > 0 && hi > lo) for (let q = Math.ceil(lo / step); q * step <= hi; q++) for (const c of contours(z, nx, ny, q * step)) lines.push({ ...c, level: q * step });
  return { surface, lines, name };
}
define({ id: "motus.terrain", name: "Terrain", nick: "Terrain", tab: "motus", panel: "Source", form: "tree",
  tip: "The ground of each camera, as Live draws it: its heights as a surface (a mesh), and its contour lines every S metres (closed where they close), a branch a camera. Each line carries its height.",
  inputs: [{ nick: "S", name: "Contour step", type: "number", access: "tree", optional: true, value: 1 }],
  outputs: [{ nick: "S", name: "Surface", type: "mesh" }, { nick: "C", name: "Contours", type: "curve" }],
  run: ([s]) => {
    const step = +one(s, 1) || 0, rigs = (passNow().grounds || []).filter((g) => g && g.terrain);
    if (!rigs.length) return [null, null];
    const made = rigs.map((g) => terrainOf(g.terrain, step, String(g.name)));
    const all = made.flatMap((m) => m.lines), start = new Uint32Array(all.length + 1), offsets = new Uint32Array(made.length + 1);
    all.forEach((l, k) => { start[k + 1] = start[k] + l.xy.length / 2; });
    const P = new Float32Array(3 * start[all.length]), height = new Float32Array(all.length), closed = new Uint8Array(all.length), cam = new Uint16Array(all.length);
    let k = 0;
    made.forEach((m, i) => {
      const t = rigs[i].terrain;
      for (const l of m.lines) {
        for (let q = 0; q < l.xy.length / 2; q++) { const o = 3 * (start[k] + q); P[o] = t.x + l.xy[2 * q] * t.step; P[o + 1] = t.y - l.xy[2 * q + 1] * t.step; P[o + 2] = l.level; }
        height[k] = l.level; closed[k] = l.closed ? 1 : 0; cam[k] = i; k++;
      }
      offsets[i + 1] = k;
    });
    const lines = new Paths(P, start, undefined, Object.freeze({ height: column("number", height), camera: column("name", cam, made.map((m) => m.name)) }), closed);
    return [new Tree(made.map((m) => m.surface), new Shape(branches(made.length), made.map((_, i) => i).concat(made.length))), new Tree(lines, new Shape(branches(made.length), offsets))];
  } });

/* ---------- Aerial, Image Sampler ---------- */
/** The pass's aerial (graph.py _aerial: jpg, extent x0 x1 y0 y1, grey px a side, z) as the value Aerial gives. */
const imageOf = (a) => once(a, (a) => Object.freeze({ kind: "image", jpg: a.jpg, extent: a.extent.slice(), z: +a.z || 0, px: a.px || 0, grey: a.grey ? bytes(a.grey) : null }));
define({ id: "motus.aerial", name: "Aerial", nick: "Aerial", tab: "motus", panel: "Source", form: "tree",
  tip: "The aerial under the pass (of the camera that drew most), in grey: drawn in the view as a picture on the ground when its lamp is on, and what Image Sampler reads.",
  inputs: [], outputs: [{ nick: "I", name: "Image", type: "image" }],
  run: () => { const a = passNow().aerial; if (!a) throw new Error("This pass has no aerial"); return [Tree.item(imageOf(a))]; } });

/** Brightness 0 to 1 at x, y (bilinear), or NaN off the image. */
function grey(im, x, y) {
  const [x0, x1, y0, y1] = im.extent, n = im.px, u = (x - x0) / (x1 - x0) * n - 0.5, v = (y1 - y) / (y1 - y0) * n - 0.5;
  if (!(u >= -0.5 && u <= n - 0.5 && v >= -0.5 && v <= n - 0.5)) return NaN;
  const i = Math.max(0, Math.min(n - 1, Math.floor(u))), j = Math.max(0, Math.min(n - 1, Math.floor(v))), i1 = Math.min(n - 1, i + 1), j1 = Math.min(n - 1, j + 1);
  const fu = Math.max(0, Math.min(1, u - i)), fv = Math.max(0, Math.min(1, v - j)), g = im.grey;
  return ((g[j * n + i] * (1 - fu) + g[j * n + i1] * fu) * (1 - fv) + (g[j1 * n + i] * (1 - fu) + g[j1 * n + i1] * fu) * fv) / 255;
}
define({ id: "params.image_sampler", name: "Image Sampler", nick: "Image", tab: "Params", panel: "Input", form: "tree",
  tip: "The image's brightness at points, by their x and y (the aerial's, when no image is wired): as a colour (grey) and as a number, 0 dark to 1 light. Off the image: black and nothing. For the points of paths: Deconstruct Paths first.",
  inputs: [{ nick: "I", name: "Image", type: "image", access: "tree", optional: true }, { nick: "P", name: "Points", type: "point", access: "tree" }],
  outputs: [{ nick: "C", name: "Colour", type: "colour" }, { nick: "B", name: "Brightness", type: "number" }],
  run: ([img, p]) => {
    const a = img && img.count ? img.values[0] : passNow().aerial ? imageOf(passNow().aerial) : null;
    if (!a || a.kind !== "image" || !a.grey) throw new Error("No image to sample: wire in the Aerial");
    if (!p || !p.count) return [null, null];
    const XY = p.values, n = p.count, st = p.stride, B = new Float64Array(n), C = new Uint8Array(4 * n);
    for (let k = 0; k < n; k++) {
      const g = grey(a, XY[st * k], XY[st * k + 1]);
      B[k] = g; const c = g === g ? Math.round(g * 255) : 0;
      C[4 * k] = C[4 * k + 1] = C[4 * k + 2] = c; C[4 * k + 3] = 255;
    }
    return [new Tree(C, p.shape, 4), new Tree(B, p.shape)];
  } });

/* ---------- Field ---------- */
define({ id: "motus.field", name: "Field", nick: "Field", tab: "motus", panel: "Source", form: "tree",
  tip: "Measured movement on a grid of cells S metres wide: in each cell a path passes through, its middle, the mean velocity of the paths' points in it (m/s, a vector) and how many points that is. From each point's step to the next over its time.",
  inputs: [{ nick: "C", name: "Paths", type: "curve", access: "tree" }, { nick: "S", name: "Cell", type: "number", access: "tree", optional: true, value: 5 }],
  outputs: [{ nick: "P", name: "Points", type: "point" }, { nick: "V", name: "Vectors", type: "vector" }, { nick: "N", name: "Counts", type: "number" }],
  run: ([c, s]) => {
    if (!isPaths(c)) return [null, null, null];
    const cell = +one(s, 5);
    if (!(cell > 0)) throw new Error("Cell needs a size above 0");
    const b = c.values, P = b.P, st = b.start, T = b.point.time ? b.point.time.values : null, cells = new Map();
    if (!T) throw new Error("The paths carry no time: a velocity needs it");
    for (let p = 0; p < b.count; p++) for (let i = st[p]; i + 1 < st[p + 1]; i++) {
      const dt = T[i + 1] - T[i];
      if (!(dt > 0)) continue;
      const x = P[3 * i], y = P[3 * i + 1], key = Math.floor(x / cell) + "," + Math.floor(y / cell);
      let q = cells.get(key);
      if (!q) cells.set(key, (q = [Math.floor(x / cell), Math.floor(y / cell), 0, 0, 0, 0, 0]));
      q[2] += (P[3 * i + 3] - x) / dt; q[3] += (P[3 * i + 4] - y) / dt; q[4] += (P[3 * i + 5] - P[3 * i + 2]) / dt; q[5] += P[3 * i + 2]; q[6]++;
    }
    const list = [...cells.values()].sort((u, v) => u[1] - v[1] || u[0] - v[0]), m = list.length;
    const at = new Float64Array(3 * m), vec = new Float64Array(3 * m), N = new Float64Array(m);
    list.forEach((q, k) => { at.set([(q[0] + 0.5) * cell, (q[1] + 0.5) * cell, q[5] / q[6]], 3 * k); vec.set([q[2] / q[6], q[3] / q[6], q[4] / q[6]], 3 * k); N[k] = q[6]; });
    return [Tree.list(at, 3), Tree.list(vec, 3), Tree.list(N)];
  } });
