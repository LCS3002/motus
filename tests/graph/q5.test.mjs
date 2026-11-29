// The node page's fifth round (ui/graph.js on the engine, in node): what a node loads when it is placed (the clips'
// tracks, the recording, the point clouds, a Collage's passes) fetched once and solved again, here and in the worker;
// Cloud's records; Collage's layers in one frame; a Data Recorder's items across a move to the worker and a reopen;
// Kangaroo2's Grab as the view sets it; Image Gallery's pictures. Made-up data only; the app is a stub.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { engine } from "../../groundtrack/desktop_web/graph/ui/engine_core.js";
import { Session } from "../../groundtrack/desktop_web/graph/core/worker.js";
import { Solver } from "../../groundtrack/desktop_web/graph/core/solver.js";
import { Tree } from "../../groundtrack/desktop_web/graph/core/tree.js";
import "../../groundtrack/desktop_web/graph/nodes/index.js";
import { cloudRecords, collageOf } from "../../groundtrack/desktop_web/graph/nodes/source.js";

const UI = new URL("../../groundtrack/desktop_web/graph/ui/", import.meta.url);
const src = (name) => fs.readFileSync(new URL(name, UI), "utf8");
const b64 = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString("base64");

/* 3 paths (12, 9, 20 points) of 2 cameras, as graph.py pass_data gives one: without its tracks and recording, which
   it says it has (has) */
function pass(more = {}) {
  const sizes = [12, 9, 20], n = 41, P = new Float32Array(n * 3), V = new Float32Array(n), T = new Float32Array(n), start = [0];
  let at = 0;
  sizes.forEach((m, p) => { for (let i = 0; i < m; i++, at++) { P[at * 3] = i * (p + 1); P[at * 3 + 1] = p * 5; V[at] = 1 + p + i * 0.1; T[at] = i * 0.5; } start.push(at); });
  return { site: "Demo", id: "20261104-191635", run: "demo/v1", when: "4 Nov 19:16", cameras: ["cam 1", "cam 2"], duration: 10, points: n, paths: 3,
    P: b64(P), V: b64(V), T: b64(T), H: b64(new Float32Array(n)), S: b64(new Uint8Array(n)), F: b64(new Uint8Array(n)), K: b64(new Uint8Array(n)), C: b64(new Uint8Array(n)),
    start: b64(Uint32Array.from(start)), len: b64(Float32Array.from(sizes, (m, p) => (m - 1) * (p + 1))), cam: b64(Uint8Array.of(0, 1, 1)), ramp: b64(new Uint8Array(768)),
    kinds: ["solid", "predicted"], causes: ["none"], aerial: null, centre: [100, 200, 0], from: "runs/demo/cam1/live",
    grounds: [{ name: "cam 1", run: "runs/demo/cam1/live", offset: [1, 2, 0] }, { name: "cam 2", run: "runs/demo/cam2/live", offset: [0, 0, 0] }],
    has: { tracks: true, recording: true }, ...more };
}
const PASSES = [{ id: "20261104-191635", when: "4 Nov 19:16", run: "runs/demo/cam1/live" }, { id: "20261103-120000", when: "3 Nov 12:00", run: "runs/demo/cam2/live" }];
const TRACKS = { cameras: ["cam 1", "cam 2"], clips: [{ name: "cam 1", clip: "demo/v1", fps: 30, frames: 60, points: 3, tracks: 1 }, { name: "cam 2", clip: "demo/v2", fps: 25, frames: 50, points: 2, tracks: 1 }],
  points: 5, paths: 2, classes: ["person"], kinds: ["solid", "predicted"], P: b64(Float32Array.of(0, 0, 0, 1, 0, 0, 2, 0, 0, 5, 5, 0, 5, 6, 0)), T: b64(Float32Array.of(0, 1, 2, 0, 1)),
  V: b64(Float32Array.of(1, 1, 1, 1, 1)), K: b64(Uint8Array.of(0, 0, 1, 0, 0)), F: b64(Uint8Array.of(0, 0, 0, 0, 0)), start: b64(Uint32Array.of(0, 3, 5)), cam: b64(Uint8Array.of(0, 1)), cls: b64(Uint8Array.of(0, 0)) };
/** A layer (graph.py pass_more "layer"): one path of 2 points from x0, about its own centre. */
const layer = (id, when, centre, x0) => ({ id, when, cameras: ["cam " + id.slice(-1)], kinds: ["solid"], classes: ["person"], centre, points: 2, paths: 1, duration: 1,
  P: b64(Float32Array.of(x0, 0, 0, x0 + 1, 0, 0)), T: b64(Float32Array.of(0, 1)), V: b64(Float32Array.of(1, 2)), K: b64(new Uint8Array(2)), F: b64(new Uint8Array(2)),
  start: b64(Uint32Array.of(0, 2)), cam: b64(Uint8Array.of(0)), cls: b64(Uint8Array.of(0)) });
/** cloud.bin records (live_cloud.py: x y z f32, r g b n u8). */
function cloudBin(pts) {
  const buf = new ArrayBuffer(16 * pts.length), dv = new DataView(buf);
  pts.forEach(([x, y, z, r, g, b], i) => { dv.setFloat32(16 * i, x, true); dv.setFloat32(16 * i + 4, y, true); dv.setFloat32(16 * i + 8, z, true); dv.setUint8(16 * i + 12, r); dv.setUint8(16 * i + 13, g); dv.setUint8(16 * i + 14, b); dv.setUint8(16 * i + 15, 1); });
  return buf;
}
/** The app as the page fetches from it: a URL's answer (JSON, an ArrayBuffer, or a status), every URL asked kept. */
function app(answers) {
  const asked = [];
  const fetch = async (url) => {
    asked.push(url);
    await new Promise((ok) => setTimeout(ok, 1));
    const k = Object.keys(answers).find((p) => url.includes(p)), a = k === undefined ? { status: 404 } : answers[k];
    const status = a && a.status && !a.body ? a.status : 200, body = a && a.body !== undefined ? a.body : a;
    return { ok: status < 400, status, json: async () => (status < 400 ? body : { error: "not found" }), arrayBuffer: async () => body };
  };
  return { fetch, asked };
}
class FakeWorker {                                                  // the solver's worker as the page meets it: messages copied both ways
  constructor() {
    this.sent = []; this.dead = false;
    this.session = new Session((m, transfer) => { const c = structuredClone(m, { transfer: transfer || [] }); setTimeout(() => { if (!this.dead && this.onmessage) this.onmessage({ data: c }); }, 0); },
      (f) => setTimeout(f, 0));
  }
  postMessage(m) { this.sent.push(m.type); const c = structuredClone(m); setTimeout(() => { if (!this.dead) this.session.receive(c); }, 0); }
  terminate() { this.dead = true; }
}
globalThis.Worker = FakeWorker;
/** The page's model on a window of its own, with the app's answers and, when asked, a view that says what it draws. */
function page({ thread = "page", answers = {}, data = pass(), view = false } = {}) {
  const made = [], a = app(answers);
  const window = { MotusEngine: { ...engine, worker: () => { const w = new FakeWorker(); made.push(w); return w; } }, location: { search: thread ? "?thread=" + thread : "" }, fetch: a.fetch };
  if (view) window.View = { what: (r, type) => (r && type === "point" && r.stride === 3 ? { points: r.values } : null) };
  if (data) { window.MOTUS_PASS = data; window.MOTUS_PASSES = PASSES; }
  new Function("window", src("catalogue.js"))(window);
  new Function("window", src("graph.js"))(window);
  window.Graph.workers = made; window.Graph.asked = a.asked;
  return window.Graph;
}
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function until(G, cond, what) {
  for (let i = 0; i < 400; i++) { if (!G.solving && cond()) return; await wait(2); }
  assert.fail("never: " + what);
}
const add = (G, key, x = 0, y = 0) => G.add(G.ROW.get(key), x, y);
const more = (G, what) => G.asked.filter((u) => u.includes("/api/graph/pass/more") && u.includes("what=" + what));

test("the pass the page opens carries no tracks or recording: a Run fetches the clips' tracks once, then solves again", async () => {
  const G = page({ answers: { "what=tracks": TRACKS } });
  assert.equal(G.D.tracks, undefined); assert.equal(G.D.recording, undefined);      // not loaded yet: the pass has them (has)
  assert.equal(G.asked.length, 0);                                  // nothing fetched until a node asks
  const run = add(G, "motus/Source/Run");
  assert.match(run.note, /Loading the clips' tracks/);
  assert.equal(G.value(run.id, 0), null);
  await until(G, () => G.value(run.id, 0), "the Run's paths");
  assert.equal(more(G, "tracks").length, 1);
  assert.match(more(G, "tracks")[0], /run=runs%2Fdemo%2Fcam1%2Flive&id=20261104-191635&what=tracks/);     // the run the pass was opened with
  assert.equal(G.value(run.id, 0).values.count, 2);
  assert.equal(run.note, "");
  const again = add(G, "motus/Source/Run", 0, 200);                 // a second one: what came is used, not fetched again
  assert.equal(G.value(again.id, 0).values.count, 2);
  assert.equal(more(G, "tracks").length, 1);
  const file = G.save();
  assert.ok(!file.includes(TRACKS.P) && !file.includes("tracks"), "a definition never holds the tracks");
});

test("a pass that has no recording says so without asking; one that could not be had says why", async () => {
  const none = page({ data: pass({ has: { tracks: false, recording: false } }) });
  assert.equal(none.D.recording, null); assert.equal(none.D.tracks, null);
  const r = add(none, "motus/Source/Recording"), t = add(none, "motus/Source/Run", 0, 200);
  assert.equal(r.state, "empty"); assert.match(r.note, /no recording/);
  assert.equal(none.value(t.id, 0), null);
  assert.equal(none.asked.length, 0);
  const bad = page({ answers: { "what=recording": { status: 500, body: { error: "the run's recording cannot be read" } } } });
  const b = add(bad, "motus/Source/Recording");
  await until(bad, () => b.state === "empty", "the Recording's error");
  assert.match(b.note, /cannot be read/);
});

test("in the worker: the worker's node asks, the page fetches and hands it over, and it solves there again", async () => {
  const G = page({ thread: "worker", answers: { "what=tracks": TRACKS } });
  const run = add(G, "motus/Source/Run");
  await until(G, () => G.value(run.id, 0), "the Run's paths from the worker");
  assert.equal(G.thread, "worker");
  assert.equal(G.value(run.id, 0).values.count, 2);
  assert.equal(G.value(run.id, 1).values.join(), "cam 1,cam 2");
  assert.ok(G.workers[0].sent.includes("more"));
  assert.equal(more(G, "tracks").length, 1);
  /* a worker started after it came gets it with the pass */
  const H = page({ thread: "", answers: { "what=tracks": TRACKS } });
  const r2 = add(H, "motus/Source/Run");
  await until(H, () => H.value(r2.id, 0), "the Run's paths on the page");
  assert.equal(H.thread, "page"); assert.equal(H.workers.length, 0);
});

test("Cloud: each camera's cloud.bin, moved by its offset, a branch a camera, drawn small in its colours", async () => {
  const one = cloudRecords(cloudBin([[1, 2, 3, 10, 20, 30], [4, 5, 6, 40, 50, 60]]), [10, 0, -1]);
  assert.equal(one.n, 2);
  assert.deepEqual(Array.from(one.P), [11, 2, 2, 14, 5, 5]);
  assert.deepEqual(Array.from(one.C), [10, 20, 30, 255, 40, 50, 60, 255]);
  assert.throws(() => cloudRecords(new ArrayBuffer(20)), /not whole records/);
  const G = page({ view: true, answers: { "cloud.json?run=runs%2Fdemo%2Fcam1%2Flive": { points: 2 }, "cloud.bin?run=runs%2Fdemo%2Fcam1%2Flive": cloudBin([[0, 0, 0, 255, 0, 0], [1, 1, 1, 0, 255, 0]]) } });
  const c = add(G, "motus/Source/Cloud");
  assert.match(c.note, /Loading the point clouds/);
  await until(G, () => G.value(c.id, 0), "the cloud");
  const P = G.value(c.id, 0), C = G.value(c.id, 1);
  assert.deepEqual(Array.from(P.values), [1, 2, 0, 2, 3, 1]);       // cam 1's offset; cam 2 has none (404): left out
  assert.deepEqual(P.shape.paths, [[0]]);
  assert.deepEqual(Array.from(C.values), [255, 0, 0, 255, 0, 255, 0, 255]);
  assert.ok(!G.asked.some((u) => u.includes("cloud.bin?run=runs%2Fdemo%2Fcam2")));
  const d = G.draws.find((x) => x.id === c.id);
  assert.ok(d && d.points && d.tints, "the view draws the points in their colours");
  assert.equal(d.size, 0.09); assert.equal(d.soft, true);
  const none = page({ answers: {} }), n2 = add(none, "motus/Source/Cloud");
  await until(none, () => n2.state === "empty", "no cloud");
  assert.match(n2.note, /No camera of this pass has a point cloud/);
});

test("Collage: the passes picked on the node, each fetched as a layer, in the open pass's frame, a branch each", async () => {
  const c = collageOf([layer("a-1", "A", [100, 200, 0], 0), layer("b-2", "B", [110, 190, 0], 0)], [100, 200, 0]);
  assert.deepEqual(Array.from(c.batch.P), [0, 0, 0, 1, 0, 0, 10, -10, 0, 11, -10, 0]);
  assert.deepEqual(c.names, ["A", "B"]);
  assert.equal(c.batch.read("layer", 1), "B"); assert.equal(c.batch.read("camera", 1), "cam 2");
  const G = page({ answers: { "id=20261104-191635&what=layer": layer("20261104-191635", "4 Nov 19:16", [100, 200, 0], 0), "id=20261103-120000&what=layer": layer("20261103-120000", "3 Nov 12:00", [100, 205, 0], 3) } });
  const k = add(G, "motus/Source/Collage");
  assert.deepEqual(k.passes, ["20261104-191635", "20261103-120000"]);      // the open pass and the one before it, to start
  assert.equal(k.ins[0].value, "2 passes");
  await until(G, () => G.value(k.id, 0), "the collage");
  const t = G.value(k.id, 0);
  assert.deepEqual(t.shape.paths, [[0], [1]]);
  assert.deepEqual(Array.from(t.values.P.slice(6, 9)), [3, 5, 0]);  // the second pass, moved into the open one's frame
  assert.deepEqual(G.value(k.id, 1).values, ["4 Nov 19:16", "3 Nov 12:00"]);
  assert.match(more(G, "layer")[1], /run=runs%2Fdemo%2Fcam2%2Flive/);       // each pass from its own run
  assert.ok(G.pickPass(k, "20261104-191635"));                     // out again: one layer
  assert.equal(k.ins[0].value, "1 pass");
  assert.deepEqual(G.value(k.id, 1).values, ["3 Nov 12:00"]);
  assert.equal(more(G, "layer").length, 2);
  const file = JSON.parse(G.save()), kept = file.nodes.find((n) => n.type === k.key);
  assert.deepEqual(kept.params, { passes: ["20261103-120000"] });  // which passes, never their paths
  const H = page({ answers: {} });
  assert.ok(H.load(G.save()));
  assert.deepEqual(H.nodes.find((n) => n.key === k.key).passes, ["20261103-120000"]);
});

test("Data Recorder: its items go with it to the worker, and into the file when they are a few numbers", async () => {
  const S = page();
  const sl = add(S, "Params/Input/Number Slider"), rec = add(S, "Params/Util/Data Recorder", 200, 0);
  S.connect(sl.id, 0, rec.id, 0);
  for (const v of [6, 7]) { sl.value = v; S.touch(); }
  assert.deepEqual(Array.from(S.value(rec.id, 0).values), [5, 6, 7]);
  const def = S.definition(), kept = def.nodes.find((n) => n.type === rec.key).params;
  assert.deepEqual(kept.log, [5, 6, 7]); assert.equal(kept.logKind, "Float64Array:1");
  /* opened again, here: it starts with what it had, and what comes in now is not taken twice */
  const H = page();
  assert.ok(H.load(S.save()));
  const r2 = H.nodes.find((n) => n.key === rec.key), s2 = H.nodes.find((n) => n.key === sl.key);
  assert.deepEqual(Array.from(H.value(r2.id, 0).values), [5, 6, 7]);
  s2.value = 8; H.touch();
  assert.deepEqual(Array.from(H.value(r2.id, 0).values), [5, 6, 7, 8]);
  /* a page that moves to the worker at its first solve: the worker's recorder starts with the page's items */
  const W = page({ thread: "worker" }), plain = JSON.parse(S.save());
  delete plain.nodes.find((n) => n.type === rec.key).params.log;
  assert.ok(W.load(plain));
  const r3 = W.nodes.find((n) => n.key === rec.key), s3 = W.nodes.find((n) => n.key === sl.key);
  await until(W, () => (W.answers || 0) > 0, "the worker's answer");
  assert.equal(W.thread, "worker");
  assert.deepEqual(Array.from(W.value(r3.id, 0).values), [7]);      // recorded on the page's thread, not again in the worker
  s3.value = 9; W.touch();
  await until(W, () => W.value(r3.id, 0) && W.value(r3.id, 0).count === 2, "the worker's second item");
  assert.deepEqual(Array.from(W.value(r3.id, 0).values), [7, 9]);
  /* the engine's side: a seed of another kind is not taken */
  const s = new Solver();
  s.load({ nodes: [{ id: "r", type: "params.data_recorder", inputs: {}, params: { seed: { kind: "paths:1", items: [1] } } }], wires: [] });
  s.solve();
  assert.equal(s.output("r", "D"), null);
});

test("Kangaroo2 Grab: the view finds the particles of the solver a selected Grab feeds, and sets index and to", () => {
  const G = page();
  const pt = add(G, "Vector/Point/Construct Point"), anchor = add(G, "Kangaroo2/Goals-Pt/Anchor", 200, 0), grab = add(G, "Kangaroo2/Main/Grab", 200, 200);
  const merge = add(G, "Sets/Tree/Merge", 400, 0), solver = add(G, "Kangaroo2/Main/Solver", 600, 0);
  G.connect(pt.id, 0, anchor.id, 0); G.connect(anchor.id, 0, merge.id, 0); G.connect(grab.id, 0, merge.id, 1); G.connect(merge.id, 0, solver.id, 0);
  assert.equal(G.grabbable(), null);                                // nothing selected: the view turns
  G.select([grab.id]);
  const g = G.grabbable();
  assert.ok(g, "the selected Grab's particles");
  assert.equal(g.node, grab); assert.equal(g.solver, solver);
  assert.equal(g.count, 1); assert.deepEqual(Array.from(g.P.slice(0, 3)), [0, 0, 0]);
  G.grab(grab, 0, [1.234567, 2, 3]);
  assert.deepEqual(grab.grab, { index: 0, to: [1.2346, 2, 3] });
  const file = G.save();
  assert.ok(!file.includes("1.2346"), "a drag is not kept with the definition");
  G.grab(grab, null);
  assert.equal(grab.grab, null);
});

test("Image Gallery: pictures by their paths and a folder's, read through the app, one at a time on the node", async () => {
  const made = [];
  globalThis.document = {};
  globalThis.Image = class { set src(u) { this.url = u; made.push(u); } };
  try {
    const G = page({ answers: { "/api/graph/pictures?path=C%3A%2Fpics%2Fmore": { folder: "C:/pics/more", pictures: ["C:/pics/more/b.jpg", "C:/pics/more/c.png"], more: false } } });
    const panel = add(G, "Params/Input/Panel"), gal = add(G, "Display/Graphs/Image Gallery", 200, 0);
    assert.equal(gal.kind, "gallery"); assert.equal(gal.ins[0].n, "Files");
    panel.text = "C:/pics/a.png\nC:/pics/more";
    G.connect(panel.id, 0, gal.id, 0);
    await until(G, () => gal.shots && gal.shots.length === 3, "the folder's pictures");
    assert.deepEqual(gal.shots.map((s) => s.name), ["a.png", "b.jpg", "c.png"]);
    assert.ok(made.every((u) => u.startsWith("/file?path=") && u.endsWith("&w=480")));
    assert.equal(G.asked.filter((u) => u.includes("/api/graph/pictures")).length, 1);
    assert.ok(G.press(gal, "after")); assert.ok(G.press(gal, "after")); assert.ok(G.press(gal, "after"));
    assert.equal(gal.at, 0);                                        // round again
    assert.ok(G.press(gal, "before")); assert.equal(gal.at, 2);
    const kept = JSON.parse(G.save()).nodes.find((n) => n.type === gal.key).params;
    assert.deepEqual(kept, { at: 2 });
  } finally { delete globalThis.document; delete globalThis.Image; }
});
