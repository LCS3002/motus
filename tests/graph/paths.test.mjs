// paths.js: the Curve batch and the data rules. Synthetic paths only.
import test from "node:test";
import assert from "node:assert/strict";
import { Paths, column, gather, follow, interpolate, blend, concat, distances, lengths, nurbsPoint, sampleNurbs, fromTracks } from "../../groundtrack/desktop_web/graph/core/paths.js";

const f32 = (...v) => Float32Array.from(v), u32 = (...v) => Uint32Array.from(v);
// two paths: three points along x, two along y
const batch = () => new Paths(f32(0, 0, 0, 1, 0, 0, 3, 0, 0, 0, 5, 0, 0, 9, 0), u32(0, 3, 5),
  { speed: column("number", f32(1, 2, 4, 10, 20)), kind: column("name", Uint8Array.of(0, 0, 1, 0, 0), ["solid", "predicted"]), heading: column("angle", f32(350, 10, 20, 90, 90)) },
  { camera: column("name", Uint8Array.of(0, 1), ["north", "roof"]), track: column("number", u32(7, 8)) });

test("a batch is views of its columns and cannot be changed", () => {
  const b = batch();
  assert.equal(b.count, 2); assert.equal(b.points, 5);
  assert.deepEqual(Array.from(b.pointsOf(1)), [0, 5, 0, 0, 9, 0]);
  assert.equal(b.pointsOf(1).buffer, b.P.buffer);
  assert.deepEqual(Array.from(b.dataOf(0, "speed")), [1, 2, 4]);
  assert.equal(b.read("camera", 1), "roof");
  assert.throws(() => { "use strict"; b.P = null; });
  assert.throws(() => new Paths(f32(0, 0, 0), u32(0, 2)));
});

test("keep: moved points share everything else", () => {
  const b = batch(), m = b.keep(b.P.map((v) => v + 1));
  assert.equal(m.point, b.point); assert.equal(m.path, b.path); assert.equal(m.start, b.start);
  assert.equal(m.P[0], 1); assert.equal(b.P[0], 0);
});

test("gather: whole paths, their point and path data with them", () => {
  const g = gather(batch(), [1, 0, 1]);
  assert.deepEqual(Array.from(g.start), [0, 2, 5, 7]);
  assert.deepEqual(Array.from(g.point.speed.values), [10, 20, 1, 2, 4, 10, 20]);
  assert.deepEqual([0, 1, 2].map((i) => g.read("camera", i)), ["roof", "north", "roof"]);
  assert.deepEqual(Array.from(g.path.track.values), [8, 7, 8]);
});

test("follow: every new point takes the data of the point it came from", () => {
  const g = follow(batch(), u32(2, 1, 1, 4), u32(0, 3, 4), [0, 1]);
  assert.deepEqual(Array.from(g.P), [3, 0, 0, 1, 0, 0, 1, 0, 0, 0, 9, 0]);
  assert.deepEqual(Array.from(g.point.speed.values), [4, 2, 2, 20]);
  assert.deepEqual(Array.from(g.point.kind.values), [1, 0, 0, 0]);
  assert.equal(g.read("camera", 1), "roof");
});

test("interpolate: numbers linearly, names from the nearer point, angles the short way", () => {
  const g = interpolate(batch(), u32(0, 0, 1, 1, 2), f32(0, 0.5, 0.25, 0.75, 0), u32(0, 5), [0]);
  assert.deepEqual(Array.from(g.P).filter((_, i) => i % 3 === 0), [0, 0.5, 1.5, 2.5, 3]);
  assert.deepEqual(Array.from(g.point.speed.values), [1, 1.5, 2.5, 3.5, 4]);
  assert.deepEqual(Array.from(g.point.kind.values), [0, 0, 0, 1, 1]);
  assert.deepEqual(Array.from(g.point.heading.values), [350, 360, 12.5, 17.5, 20]);
});

test("blend: numbers as the positions, names from A below a half", () => {
  const a = batch(), b = a.keep(a.P.map((v) => v + 2)).withPoint("speed", column("number", f32(3, 4, 6, 12, 22)))
    .withPoint("kind", column("name", Uint8Array.of(0, 0, 0, 0, 0), ["stitched"]));
  const lo = blend(a, b, 0.25), hi = blend(a, b, 0.75);
  assert.equal(lo.P[0], 0.5); assert.equal(hi.P[0], 1.5);
  assert.deepEqual(Array.from(lo.point.speed.values), [1.5, 2.5, 4.5, 10.5, 20.5]);
  assert.equal(lo.point.kind.names[lo.point.kind.values[2]], "predicted");
  assert.equal(hi.point.kind.names[hi.point.kind.values[2]], "stitched");
  assert.equal(lo.start, a.start);
});

test("concat: joined, and a datum one side lacks is empty there", () => {
  const a = batch(), b = new Paths(f32(1, 1, 1, 2, 2, 2), u32(0, 2), { speed: column("number", f32(7, 8)), tilt: column("number", f32(0.1, 0.2)) }, { camera: column("name", Uint8Array.of(0), ["drone"]) });
  const c = concat([a, b]);
  assert.deepEqual(Array.from(c.start), [0, 3, 5, 7]);
  assert.deepEqual(Array.from(c.point.speed.values), [1, 2, 4, 10, 20, 7, 8]);
  assert.ok(Number.isNaN(c.point.tilt.values[0])); assert.ok(Math.abs(c.point.tilt.values[6] - 0.2) < 1e-6);
  assert.deepEqual([0, 1, 2].map((i) => c.read("camera", i)), ["north", "roof", "drone"]);
  assert.equal(c.point.kind.names[c.point.kind.values[5]], "");
  assert.ok(Number.isNaN(c.path.track.values[2]));
  assert.equal(concat([a]), a);
});

test("distances and lengths", () => {
  const b = batch();
  assert.deepEqual(Array.from(distances(b)), [0, 1, 3, 0, 4]);
  assert.deepEqual(Array.from(lengths(b)), [3, 4]);
});

test("a NURBS curve: its ends, a quarter circle, and its sampling to a tolerance", () => {
  // degree 2 quarter circle of radius 1: (1,0) (1,1) (0,1), weights 1, sqrt(1/2), 1
  const cp = [1, 0, 0, 1, 1, 0, 0, 1, 0], w = [1, Math.SQRT1_2, 1], k = [0, 0, 0, 1, 1, 1];
  assert.deepEqual(nurbsPoint(2, cp, w, k, 0), [1, 0, 0]);
  assert.deepEqual(nurbsPoint(2, cp, w, k, 1), [0, 1, 0]);
  for (const u of [0.1, 0.5, 0.9]) { const p = nurbsPoint(2, cp, w, k, u); assert.ok(Math.abs(Math.hypot(p[0], p[1]) - 1) < 1e-12); }
  const coarse = sampleNurbs(2, cp, w, k, 0.05), fine = sampleNurbs(2, cp, w, k, 0.0005);
  assert.ok(fine.length > coarse.length);
  for (let j = 0; j + 5 < fine.length; j += 3) {                    // every chord's middle is within the tolerance of the circle
    const mx = (fine[j] + fine[j + 3]) / 2, my = (fine[j + 1] + fine[j + 4]) / 2;
    assert.ok(1 - Math.hypot(mx, my) < 0.0005);
  }
  // a degree 1 curve is its control points
  assert.deepEqual(Array.from(sampleNurbs(1, [0, 0, 0, 2, 0, 0, 2, 3, 0], null, [0, 0, 1, 2, 2])), [0, 0, 0, 2, 0, 0, 2, 3, 0]);
});

test("a camera of a pass as paths: one per track and part, cut where a point was dropped", () => {
  // two tracks, interleaved by frame as tracks.bin is: track 5 has 5 points, track 9 has 2
  const tid = u32(5, 9, 5, 9, 5, 5, 5), n = 7;
  const order = u32(0, 2, 4, 5, 6, 1, 3), starts = u32(0, 5, 7);
  const tracks = { n, tid, frame: u32(0, 0, 1, 1, 2, 3, 4), t: f32(0, 0, 0.1, 0.1, 0.2, 0.3, 0.4), speed: f32(1, 5, 1, 5, 1, 1, 1),
    cls: Uint8Array.of(0, 14, 0, 14, 0, 0, 0), src: new Uint8Array(n), X: Float32Array.from({ length: 21 }, (_, i) => i), index: { order, starts } };
  const run = fromTracks(tracks, null, { classes: Object.assign(Array(15).fill(""), { 0: "person", 14: "bird" }) });
  assert.deepEqual(Array.from(run.start), [0, 5, 7]);
  assert.deepEqual([run.read("class", 0), run.read("class", 1)], ["person", "bird"]);
  assert.deepEqual(Array.from(run.dataOf(1, "speed")), [5, 5]);
  assert.deepEqual(Array.from(run.pointsOf(1)), [3, 4, 5, 9, 10, 11]);
  // drawn: track 5's third point dropped, its last two a new part
  const drawing = { X: tracks.X.map((v) => v + 100), part: Uint16Array.of(0, 0, 0, 0, 0, 1, 1), kind: Uint8Array.of(0, 0, 0, 0, 4, 0, 2), cause: Uint8Array.of(0, 0, 0, 0, 2, 0, 1) };
  const cut = fromTracks(tracks, drawing);
  assert.deepEqual(Array.from(cut.start), [0, 2, 4, 6]);
  assert.deepEqual(Array.from(cut.path.track.values), [5, 5, 9]);
  assert.deepEqual(Array.from(cut.path.part.values), [0, 1, 0]);
  assert.equal(cut.P[0], 100);
  assert.equal(cut.point.kind.names[cut.point.kind.values[3]], "stitched");
  assert.equal(cut.point.cause.names[cut.point.cause.values[3]], "footage");
  const bridged = fromTracks(tracks, { ...drawing, part: new Uint16Array(n) }, { dropped: "bridge" });
  assert.deepEqual(Array.from(bridged.start), [0, 4, 6]);
});
