/* motus's Source nodes beside the Pass (nodes/source.js, the Pass's True paths in nodes/motus.js), on a made-up pass. */
import test from "node:test";
import assert from "node:assert/strict";
import { Solver } from "../../groundtrack/desktop_web/graph/core/solver.js";
import { ofKey } from "../../groundtrack/desktop_web/graph/core/registry.js";
import { Sender, Receiver } from "../../groundtrack/desktop_web/graph/core/carry.js";
import { mesh } from "../../groundtrack/desktop_web/graph/core/mesh.js";
import { Tree } from "../../groundtrack/desktop_web/graph/core/tree.js";
import "../../groundtrack/desktop_web/graph/nodes/index.js";
import { setPass, passFromPage } from "../../groundtrack/desktop_web/graph/nodes/motus.js";
import { contours } from "../../groundtrack/desktop_web/graph/nodes/source.js";

const b64 = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString("base64");
/* Three straight paths along x (2 m, 10 m, 4 m; y 0, 5, 10), a point every half second at 1 m: 2 m/s. The true points
   are the drawn ones 1 m further west and 2 m further south. Two cameras; South's ground is a 5 x 5 grid, 1 m cells,
   rising 1 m a cell to the east, from x 0 y 4 (its north-west cell's centre). The aerial: 4 px over 0 to 4 m, dark in
   the west, light in the east. */
function page(more = {}) {
  const sizes = [3, 11, 5], cam = [1, 0, 1], n = 19, P = new Float32Array(n * 3), Pt = new Float32Array(n * 3), start = new Uint32Array(4);
  const V = new Float32Array(n).fill(2), T = new Float32Array(n), H = new Float32Array(n), K = new Uint8Array(n), C = new Uint8Array(n), F = new Uint8Array(n), S = new Uint8Array(n);
  let j = 0;
  sizes.forEach((m, p) => {
    for (let i = 0; i < m; i++, j++) { P[j * 3] = i; P[j * 3 + 1] = p * 5; Pt[j * 3] = i - 1; Pt[j * 3 + 1] = p * 5 - 2; T[j] = i * 0.5; }
    start[p + 1] = j;
  });
  const z = new Float32Array(25);
  for (let i = 0; i < 5; i++) for (let c = 0; c < 5; c++) z[i * 5 + c] = c;
  const grey = Uint8Array.from({ length: 16 }, (_, k) => (k % 4) * 85);
  return { n, np: 3, P, Pt, Vt: new Float32Array(n).fill(3), start, V, T, H, K, C, F, S, cam: Uint8Array.from(cam), cams: ["North", "South"], kinds: ["solid", "predicted"], causes: ["none"], duration: 5,
    grounds: [{ name: "South", offset: [0, 0, 0], terrain: { nx: 5, ny: 5, x: 0, y: 4, step: 1, z: b64(z) } }, { name: "North", offset: [0, 0, 0] }],
    aerial: { jpg: "data:image/jpeg;base64,", extent: [0, 4, 0, 4], grey: b64(grey), px: 4, z: 0 },
    recording: { cameras: [{ name: "North", rows: 2, t: b64(Float32Array.of(0, 0.5)), T: b64(Float32Array.of(1, 1.5)), pan: b64(Float32Array.of(90, 95)), tilt: b64(Float32Array.of(10, 12)),
      roll: b64(Float32Array.of(0, -2)), gain: b64(Float32Array.of(1, 2)), phone: b64(Uint8Array.of(1, 1)), held: b64(Uint8Array.of(0, 1)) },
    { name: "South", rows: 1, t: b64(Float32Array.of(0.25)), T: b64(Float32Array.of(0.25)), pan: b64(Float32Array.of(180)), tilt: b64(Float32Array.of(5)), roll: b64(Float32Array.of(1)),
      gain: b64(Float32Array.of(1)), phone: b64(Uint8Array.of(0)), held: b64(Uint8Array.of(0)) }], events: [[0, "pass_start", ""], [0.4, "play", "North"]] },
    tracks: { cameras: ["North", "South"], clips: [{ name: "North", clip: "demo/v1", fps: 30, frames: 60, points: 3, tracks: 1 }, { name: "South", clip: "demo/v2", fps: 25, frames: 50, points: 2, tracks: 1 }],
      points: 5, paths: 2, classes: ["person"], kinds: ["solid", "predicted", "stitched", "interpolated"], P: b64(Float32Array.of(0, 0, 0, 1, 0, 0, 2, 0, 0, 5, 5, 0, 5, 6, 0)), T: b64(Float32Array.of(0, 1, 2, 0, 1)),
      V: b64(Float32Array.of(1, 1, 1, 1, 1)), K: b64(Uint8Array.of(0, 0, 1, 0, 0)), F: b64(Uint8Array.of(0, 0, 1, 0, 0)), start: b64(Uint32Array.of(0, 3, 5)), cam: b64(Uint8Array.of(0, 1)), cls: b64(Uint8Array.of(0, 0)) },
    ...more };
}
function solve(nodes, wires = [], data = page()) {
  setPass(passFromPage(data));
  const s = new Solver();
  s.load({ nodes, wires });
  s.solve();
  return s;
}
const node = (id, type, inputs = {}, params = {}) => ({ id, type, inputs, params });
const wire = (a, o, b, i) => ({ from: [a, o], to: [b, i] });
const ok = (s, id) => assert.equal(s.state(id).status, "ok", id + ": " + s.state(id).message);
const near = (a, b, eps = 1e-5) => assert.ok(Math.abs(a - b) < eps, a + " is not " + b);

test("the catalogue's names find the Source nodes and Image Sampler", () => {
  for (const n of ["Run", "Recording", "Terrain", "Aerial", "Field"]) assert.ok(ofKey("motus/Source/" + n), n);
  assert.ok(ofKey("Params/Input/Image Sampler"));
});

test("Pass: True paths are the drawn ones where the tracker put them, laid out alike, with their own speed", () => {
  const s = solve([node("p", "motus.pass"), node("sh", "motus.shift")], [wire("p", "T", "sh", "T"), wire("p", "D", "sh", "D")]);
  ok(s, "p");
  const D = s.output("p", "D"), T = s.output("p", "T"), d = D.values, t = T.values;
  assert.deepEqual(Array.from(t.start), Array.from(d.start));
  assert.deepEqual(T.shape.offsets, D.shape.offsets);
  for (let k = 0; k < d.points; k++) { near(t.P[3 * k], d.P[3 * k] - 1); near(t.P[3 * k + 1], d.P[3 * k + 1] - 2); }
  assert.equal(t.point.speed.values[0], 3);
  assert.equal(d.point.speed.values[0], 2);
  near(t.point.heading.values[1], 90);                               // eastwards
  ok(s, "sh");
  const v = s.output("sh", "V").values;                              // from true to drawn: 1 m east, 2 m north, at every point
  near(v[0], 1); near(v[1], 2); near(s.output("sh", "L").values[0], Math.hypot(1, 2));
  const none = solve([node("p", "motus.pass")], [], page({ Pt: null }));
  assert.equal(none.output("p", "T"), null);
  assert.ok(none.output("p", "D"));
});

test("Terrain: each camera's ground as a mesh and its contours at the step", () => {
  const s = solve([node("t", "motus.terrain")]);
  ok(s, "t");
  const m = s.output("t", "S").values[0];
  assert.equal(m.kind, "mesh");
  assert.equal(m.P.length, 75);
  assert.equal(m.tri.length / 3, 32);
  assert.deepEqual(Array.from(m.P.slice(0, 3)), [0, 4, 0]);
  assert.deepEqual(Array.from(m.P.slice(72, 75)), [4, 0, 4]);         // south-east, highest
  const c = s.output("t", "C"), b = c.values;
  assert.equal(c.branches, 1);
  assert.deepEqual(Array.from(b.path.height.values), [1, 2, 3, 4]);   // level 0 is the ground's lowest: the whole grid is at it or above
  assert.equal(b.read("camera", 0), "South");
  for (let k = 0; k < 4; k++) {
    assert.equal(b.size(k), 5);
    for (let q = b.start[k]; q < b.start[k + 1]; q++) { near(b.P[3 * q], k + 1); near(b.P[3 * q + 2], k + 1); }
  }
  const s2 = solve([node("t", "motus.terrain", { S: { value: 2 } })]);
  assert.deepEqual(Array.from(s2.output("t", "C").values.path.height.values), [2, 4]);
  const none = solve([node("t", "motus.terrain")], [], page({ grounds: [{ name: "North", offset: [0, 0, 0] }] }));
  assert.equal(none.output("t", "S"), null);
});

test("contours: a hill gives a closed line round it, a saddle two", () => {
  const z = new Float32Array(25);
  z[12] = 2;
  const [loop] = contours(z, 5, 5, 1.5);
  assert.ok(loop.closed);
  assert.equal(loop.xy.length / 2, 5);
  for (let q = 0; q < 4; q++) near(Math.abs(loop.xy[2 * q] - 2) + Math.abs(loop.xy[2 * q + 1] - 2), 0.25);
  const saddle = contours(Float32Array.of(1, 0, 0, 1), 2, 2, 0.5);
  assert.equal(saddle.length, 2);
  assert.ok(saddle.every((l) => !l.closed && l.xy.length === 4));
});

test("Aerial and Image Sampler: the aerial's brightness at points, off it nothing", () => {
  const at = [[0.5, 2, 0], [3.5, 2, 0], [2, 2, 0], [9, 9, 0]];
  const s = solve([node("a", "motus.aerial"), ...at.map((p, k) => node("i" + k, "params.image_sampler", { P: { value: p } }))], at.map((_, k) => wire("a", "I", "i" + k, "I")));
  ok(s, "a");
  assert.equal(s.output("a", "I").values[0].kind, "image");
  const B = at.map((_, k) => (ok(s, "i" + k), s.output("i" + k, "B").values[0])), C = (k) => Array.from(s.output("i" + k, "C").values);
  near(B[0], 0); near(B[1], 1); near(B[2], 0.5); assert.ok(Number.isNaN(B[3]));
  assert.equal(s.output("i1", "C").stride, 4);
  assert.deepEqual(C(1), [255, 255, 255, 255]);
  assert.deepEqual(C(3), [0, 0, 0, 255]);
  const paths = solve([node("p", "motus.pass"), node("d", "motus.deconstruct_paths"), node("i", "params.image_sampler")], [wire("p", "D", "d", "C"), wire("d", "P", "i", "P")]);      // no image wired: the pass's aerial
  ok(paths, "i");
  assert.equal(paths.output("i", "B").count, 19);
  assert.equal(paths.output("i", "B").branches, 3);
  const none = solve([node("a", "motus.aerial")], [], page({ aerial: null }));
  assert.equal(none.state("a").status, "error");
});

test("Recording: the performance as numbers, a branch a camera, and the events", () => {
  const s = solve([node("r", "motus.recording")]);
  ok(s, "r");
  assert.deepEqual(s.output("r", "pan").rows().map((r) => [r[0], Array.from(r[1])]), [["{0}", [90, 95]], ["{1}", [180]]]);
  assert.deepEqual(Array.from(s.output("r", "t").values), [0, 0.5, 0.25]);
  assert.deepEqual(Array.from(s.output("r", "T").values), [1, 1.5, 0.25]);
  assert.deepEqual(Array.from(s.output("r", "phone").values), [1, 1, 0]);
  assert.ok(s.output("r", "phone").values instanceof Float64Array);
  assert.deepEqual(Array.from(s.output("r", "held").values), [0, 1, 0]);
  assert.deepEqual(s.output("r", "E").values, ["0.00 s · pass_start", "0.40 s · play · North"]);
  const none = solve([node("r", "motus.recording")], [], page({ recording: null }));
  assert.equal(none.state("r").status, "error");
  assert.match(none.state("r").message, /no recording/);
});

test("Run: every track of the pass's clips, a branch a camera", () => {
  const s = solve([node("r", "motus.run")]);
  ok(s, "r");
  const c = s.output("r", "C"), b = c.values;
  assert.equal(b.count, 2); assert.equal(b.points, 5);
  assert.deepEqual(c.rows().map((r) => [r[0], r[1].length]), [["{0}", 1], ["{1}", 1]]);
  assert.equal(b.read("camera", 1), "South");
  assert.equal(b.point.kind.names[b.point.kind.values[2]], "predicted");
  assert.deepEqual(s.output("r", "Cam").values, ["North", "South"]);
  assert.equal(s.output("r", "I").values[0], "North · demo/v1 · 30 fps · 60 frames · 2.0 s · 1 tracks");
  const none = solve([node("r", "motus.run")], [], page({ tracks: null }));
  assert.equal(none.output("r", "C"), null);
});

test("Field: per cell the mean velocity of the points in it", () => {
  const s = solve([node("p", "motus.pass"), node("f", "motus.field")], [wire("p", "D", "f", "C")]);
  ok(s, "f");
  assert.deepEqual(Array.from(s.output("f", "N").values), [2, 5, 5, 4]);
  const P = s.output("f", "P").values, V = s.output("f", "V").values;
  assert.deepEqual(Array.from(P.slice(0, 3)), [2.5, 2.5, 0]);
  assert.deepEqual(Array.from(P.slice(6, 9)), [7.5, 7.5, 0]);
  for (let k = 0; k < 4; k++) { near(V[3 * k], 2); near(V[3 * k + 1], 0); }
  const big = solve([node("p", "motus.pass"), node("f", "motus.field", { S: { value: 100 } })], [wire("p", "D", "f", "C")]);
  assert.deepEqual(Array.from(big.output("f", "N").values), [16]);
  const bad = solve([node("p", "motus.pass"), node("f", "motus.field", { S: { value: 0 } })], [wire("p", "D", "f", "C")]);
  assert.equal(bad.state("f").status, "error");
});

test("a mesh and an image cross from the worker as themselves", () => {
  const m = mesh(Float32Array.of(0, 0, 0, 1, 0, 0, 0, 1, 0), Uint32Array.of(0, 1, 2)), im = Object.freeze({ kind: "image", jpg: "data:", extent: [0, 1, 0, 1] });
  const pack = new Sender().pack([Tree.list([m, im])]), got = new Receiver().take(structuredClone(pack));
  assert.equal(got[0].values[0].kind, "mesh");
  assert.deepEqual(Array.from(got[0].values[0].tri), [0, 1, 2]);
  assert.equal(got[0].values[1].kind, "image");
});
