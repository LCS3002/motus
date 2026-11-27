// index.js: the grid of points and the tree of segments, against looking at everything; and what they cost
// (printed; the limits are wide, so a busy laptop does not fail them). Made-up points only.
import test from "node:test";
import assert from "node:assert/strict";
import { Grid, Segments, gridOf, segmentsOf } from "../../groundtrack/desktop_web/graph/core/index.js";
import { Paths } from "../../groundtrack/desktop_web/graph/core/paths.js";

function rand(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
function cloud(n, seed, w = 200, h = 120, z = 3) { const r = rand(seed), P = new Float32Array(n * 3); for (let i = 0; i < n; i++) { P[i * 3] = r() * w - 40; P[i * 3 + 1] = r() * h + 500; P[i * 3 + 2] = r() * z; } return P; }
/* walks: paths of `per` points that wander, as tracks do */
function walks(paths, per, seed) {
  const r = rand(seed), P = new Float32Array(paths * per * 3), start = new Uint32Array(paths + 1);
  for (let p = 0, k = 0; p < paths; p++) {
    let x = r() * 300, y = r() * 200, a = r() * 6.28;
    for (let i = 0; i < per; i++, k++) { a += (r() - 0.5) * 0.6; x += Math.cos(a) * 0.4; y += Math.sin(a) * 0.4; P[k * 3] = x; P[k * 3 + 1] = y; P[k * 3 + 2] = r() * 0.2; }
    start[p + 1] = k;
  }
  return new Paths(P, start);
}
const d2 = (P, i, q) => (P[i * 3] - q[0]) ** 2 + (P[i * 3 + 1] - q[1]) ** 2 + (P[i * 3 + 2] - q[2]) ** 2;
function segDist(P, i, q) {
  const a = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], u = [P[i * 3 + 3] - a[0], P[i * 3 + 4] - a[1], P[i * 3 + 5] - a[2]], uu = u[0] ** 2 + u[1] ** 2 + u[2] ** 2;
  let t = uu ? ((q[0] - a[0]) * u[0] + (q[1] - a[1]) * u[1] + (q[2] - a[2]) * u[2]) / uu : 0;
  t = Math.min(1, Math.max(0, t));
  return Math.hypot(a[0] + u[0] * t - q[0], a[1] + u[1] * t - q[1], a[2] + u[2] * t - q[2]);
}

test("the grid: the nearest point and the points within a radius are the ones a full search finds", () => {
  const P = cloud(3000, 7), g = new Grid(P), r = rand(11);
  for (let k = 0; k < 400; k++) {
    const q = k % 5 === 0 ? [r() * 900 - 400, r() * 900 + 100, r() * 30 - 10] : [r() * 200 - 40, r() * 120 + 500, r() * 3];      // every fifth from outside the points
    let best = 0;
    for (let i = 1; i < 3000; i++) if (d2(P, i, q) < d2(P, best, q)) best = i;
    const got = g.nearest(q[0], q[1], q[2]);
    assert.equal(d2(P, got, q), d2(P, best, q));
    const rad = 1 + r() * 12, want = [];
    for (let i = 0; i < 3000; i++) if (d2(P, i, q) <= rad * rad) want.push(i);
    assert.deepEqual(g.within(q[0], q[1], q[2], rad).sort((a, b) => a - b), want);
    assert.equal(g.nearest(q[0], q[1], q[2], rad), want.length ? best : -1);      // no further than asked
  }
  // a point's own nearest other; points all in one place; one point; none
  const i = 17, other = g.nearest(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], Infinity, i);
  assert.notEqual(other, i); assert.ok(other >= 0);
  const same = new Float32Array(30).fill(2), gs = new Grid(same);
  assert.equal(gs.within(2, 2, 2, 0.001).length, 10); assert.ok(gs.nearest(50, -3, 2) >= 0);
  assert.equal(new Grid(Float32Array.of(1, 2, 3)).nearest(0, 0, 0), 0);
  assert.equal(new Grid(new Float32Array(0)).nearest(0, 0, 0), -1); assert.deepEqual(new Grid(new Float32Array(0)).within(0, 0, 0, 5), []);
  const line = Float32Array.from({ length: 300 }, (_, k) => (k % 3 === 0 ? k / 3 : 0)), gl = new Grid(line);      // all on one line: no height to the cells
  assert.equal(gl.nearest(41.4, 9, 0), 41); assert.deepEqual(gl.within(10, 0, 0, 1.5).sort((a, b) => a - b), [9, 10, 11]);
});

test("the segments: the closest place on any path and the segments in a box are the ones a full search finds", () => {
  const b = walks(40, 60, 3), P = b.P, t = new Segments(b), r = rand(5), segs = [];
  for (let p = 0; p < 40; p++) for (let i = b.start[p]; i < b.start[p + 1] - 1; i++) segs.push(i);
  assert.equal(t.count, 40 * 59);                                   // a path's last point starts no segment
  assert.deepEqual(Array.from(t.seg).sort((x, y) => x - y), segs);
  for (let k = 0; k < 300; k++) {
    const q = [r() * 340 - 20, r() * 240 - 20, r() * 2 - 0.5];
    let best = Infinity;
    for (const i of segs) best = Math.min(best, segDist(P, i, q));
    const c = t.closest(q[0], q[1], q[2]);
    assert.ok(Math.abs(c.distance - best) < 1e-4, c.distance + " " + best);
    assert.ok(Math.abs(segDist(P, c.segment, q) - best) < 1e-4); assert.ok(c.t >= 0 && c.t <= 1);
    assert.ok(Math.abs(Math.hypot(c.point[0] - q[0], c.point[1] - q[1], c.point[2] - q[2]) - c.distance) < 1e-4);
    assert.equal(t.closest(q[0], q[1], q[2], best * 0.5), null);    // no further than asked
    const lo = [q[0] - 6, q[1] - 4, -1], hi = [q[0] + 6, q[1] + 4, 1], want = [];
    for (const i of segs) if ([0, 1, 2].every((c2) => Math.min(P[i * 3 + c2], P[i * 3 + 3 + c2]) <= hi[c2] && Math.max(P[i * 3 + c2], P[i * 3 + 3 + c2]) >= lo[c2])) want.push(i);
    assert.deepEqual(t.inBox(lo, hi).sort((x, y) => x - y), want);
  }
  const none = new Segments(new Paths(new Float32Array(3), Uint32Array.of(0, 1)));     // one point: no segment
  assert.equal(none.count, 0); assert.equal(none.closest(0, 0, 0), null); assert.deepEqual(none.inBox([0, 0, 0], [1, 1, 1]), []);
  const one = new Segments(new Paths(Float32Array.of(0, 0, 0, 10, 0, 0), Uint32Array.of(0, 2)));
  assert.deepEqual(one.closest(4, 3, 0), { segment: 0, t: 0.4, distance: 3, point: [4, 0, 0] });
});

test("built once for a geometry, found again by its identity", () => {
  const b = walks(5, 20, 9);
  assert.equal(gridOf(b.P), gridOf(b.P));
  assert.equal(segmentsOf(b), segmentsOf(b));
  assert.equal(segmentsOf(b.withLook({ colour: "time" })), segmentsOf(b));             // the same points and layout drawn another way: the same tree
  const moved = b.keep(b.P.map((v) => v + 1));
  assert.notEqual(segmentsOf(moved), segmentsOf(b)); assert.notEqual(gridOf(moved.P), gridOf(b.P));
});

test("what they cost on 100 000 and 1 000 000 points", (t) => {
  const ms = (f) => { const t0 = performance.now(); f(); return performance.now() - t0; }, best = (f) => Math.min(ms(f), ms(f), ms(f));
  for (const [n, limits] of [[100000, [60, 100, 150, 400]], [1000000, [600, 300, 1500, 800]]]) {
    const b = walks(n / 200, 200, 21), P = b.P, r = rand(2), Q = Float32Array.from({ length: 3 * 20000 }, (_, k) => (k % 3 === 0 ? r() * 300 : k % 3 === 1 ? r() * 200 : 0));
    let g, s, hits = 0;
    const tg = best(() => { g = new Grid(P); }), ts = best(() => { s = new Segments(b); });
    const tn = best(() => { for (let k = 0; k < 20000; k++) hits += g.nearest(Q[k * 3], Q[k * 3 + 1], 0) >= 0; });
    const tc = best(() => { for (let k = 0; k < 20000; k++) hits += s.closest(Q[k * 3], Q[k * 3 + 1], 0) ? 1 : 0; });
    assert.equal(hits, 6 * 20000);
    t.diagnostic(`${n} points: grid built ${tg.toFixed(1)} ms, 20 000 nearest points ${tn.toFixed(1)} ms; segment tree built ${ts.toFixed(1)} ms, 20 000 closest places ${tc.toFixed(1)} ms`);
    assert.ok(tg < limits[0], "grid " + tg); assert.ok(tn < limits[1], "nearest " + tn); assert.ok(ts < limits[2], "tree " + ts); assert.ok(tc < limits[3], "closest " + tc);
  }
});
