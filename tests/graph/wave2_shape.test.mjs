/* Wave 2 without Grasshopper: the mesh itself (core/mesh.js) and motus' Shape nodes as meshes, on made-up paths. */
import test from "node:test";
import assert from "node:assert/strict";
import { Solver } from "../../groundtrack/desktop_web/graph/core/solver.js";
import { Tree, Shape } from "../../groundtrack/desktop_web/graph/core/tree.js";
import { define } from "../../groundtrack/desktop_web/graph/core/registry.js";
import { Paths, lengths } from "../../groundtrack/desktop_web/graph/core/paths.js";
import * as MS from "../../groundtrack/desktop_web/graph/core/mesh.js";
import "../../groundtrack/desktop_web/graph/nodes/index.js";
import { setPass, passFromPage } from "../../groundtrack/desktop_web/graph/nodes/motus.js";
import { curveCurve } from "../../groundtrack/desktop_web/graph/nodes/intersect.js";

const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} is not ${b}`);
const TET = MS.fromFaces(Float32Array.from([0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 0, 2]), [[0, 2, 1], [0, 1, 3], [1, 2, 3], [0, 3, 2]]);
const M1 = MS.fromFaces(Float32Array.from([0, 0, 0, 4, 0, 0, 4, 3, 0, 0, 3, 0, 6, 1.5, 1]), [[0, 1, 2, 3], [1, 4, 2]], Uint8Array.from([255, 0, 0, 0, 255, 0, 0, 0, 255, 9, 9, 9, 7, 7, 7]));

test("a mesh: faces, area, volume, edges, joined, mirrored, welded", () => {
  assert.equal(MS.vertices(M1), 5);
  assert.equal(MS.faceCount(M1), 2);                                  // a four-sided face is two triangles that know they are one
  assert.deepEqual(MS.faces(M1), [[0, 1, 2, 3], [1, 4, 2]]);
  near(MS.area(M1).area, 12 + 1.5 * Math.hypot(2, 1));
  assert.equal(MS.closed(M1), false);
  assert.equal(MS.closed(TET), true);
  near(MS.volume(TET).volume, 8 / 6);
  assert.deepEqual(Array.from(MS.bounds(M1)), [0, 0, 0, 6, 3, 1]);
  const two = MS.merge([M1, M1]);
  assert.deepEqual(MS.faces(two), [[0, 1, 2, 3], [1, 4, 2], [5, 6, 7, 8], [6, 9, 7]]);
  assert.equal(two.colour.length, 30);
  assert.equal(MS.vertices(MS.welded(two)), 5);
  near(MS.volume(MS.transformed(TET, [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])).volume, 8 / 6);      // a mirror turns the faces back
  near(MS.volume(MS.flipped(TET)).volume, -8 / 6);
});
test("a flat outline filled: a hole, a corner that turns in", () => {
  const areaOf = (xy, t) => { let a = 0; for (let k = 0; k < t.length; k += 3) { const [p, q, r] = [t[k], t[k + 1], t[k + 2]]; a += ((xy[2 * q] - xy[2 * p]) * (xy[2 * r + 1] - xy[2 * p + 1]) - (xy[2 * q + 1] - xy[2 * p + 1]) * (xy[2 * r] - xy[2 * p])) / 2; } return a; };
  const hole = [0, 0, 4, 0, 4, 4, 0, 4, 1, 1, 2, 1, 2, 2, 1, 2];        // the corners of the hole on the diagonals of the square
  near(areaOf(hole, MS.fill(hole, [[0, 1, 2, 3], [4, 5, 6, 7]])), 15);
  const el = [0, 0, 6, 0, 6, 2, 2, 2, 2, 5, 0, 5];
  near(areaOf(el, MS.fill(el, [[0, 1, 2, 3, 4, 5]])), 18);
});

/* a made-up pass: three straight paths along x (2 m, 10 m, 4 m), two cameras; the 10 m one at 1 m/s, then 3 */
function page() {
  const sizes = [3, 11, 5], n = 19, P = new Float32Array(n * 3), start = new Uint32Array(4), V = new Float32Array(n), T = new Float32Array(n), S = new Uint8Array(n).fill(100);
  let j = 0;
  sizes.forEach((m, p) => { for (let i = 0; i < m; i++, j++) { P[j * 3] = i; P[j * 3 + 1] = p * 5; V[j] = p === 1 ? (i < 6 ? 1 : 3) : 2; T[j] = i * 0.5; } start[p + 1] = j; });
  return { n, np: 3, P, start, V, T, H: new Float32Array(n), K: new Uint8Array(n), C: new Uint8Array(n), F: new Uint8Array(n), S, cam: Uint8Array.from([1, 0, 1]), cams: ["North", "South"], kinds: ["solid", "predicted"], causes: ["none"], duration: 5 };
}
const wire = (a, o, b, i) => ({ from: [a, o], to: [b, i] }), pass = { id: "p", type: "motus.pass", inputs: {}, params: {} };
function solve(nodes, wires) {
  setPass(passFromPage(page()));
  const s = new Solver();
  s.load({ nodes, wires }); s.solve();
  for (const n of nodes) assert.notEqual(s.state(n.id).status, "error", n.id + ": " + s.state(n.id).message);
  return s;
}
const shape = (type, inputs) => solve([pass, { id: "n", type, inputs, params: {} }], [wire("p", "D", "n", "C")]);

test("Walls: a mesh a path, a height at every point", () => {
  const s = shape("motus.walls", { H: { value: 0.5, expr: "speed × x", per_point: true } }), w = s.output("n", "W"), top = s.output("n", "T").values, m = w.values[0];
  assert.deepEqual(w.shape.paths, [[0], [1]]);
  assert.equal(w.count, 3);
  assert.equal(MS.faceCount(m), 10);
  near(MS.area(m).area, 2.5 + 1 + 6);                                   // 0.5 high for 5 m, up to 1.5 over 1 m, 1.5 for 4 m
  assert.equal(m.colour.length, 3 * MS.vertices(m));
  assert.equal(top.P[3 * 10 + 2], 1.5);
  assert.ok(top.point.speed);                                           // the top edges are the paths still, with their data
});
test("Pipe By: closed tubes, the radius from the data", () => {
  const m = shape("motus.pipe_by", {}).output("n", "P").values[0];
  assert.equal(MS.closed(m), true);
  near(Math.abs(MS.volume(m).volume), 2 * Math.SQRT2 * 0.25 * 0.25 * 10, 1e-4);      // eight sides, flat caps
  assert.equal(MS.closed(shape("motus.pipe_by", { E: { value: 0 } }).output("n", "P").values[0]), false);
  near(MS.bounds(shape("motus.pipe_by", { R: { value: 0.1, expr: "speed × x", per_point: true } }).output("n", "P").values[0])[5], 0.3, 1e-5);
});
test("Ribbon: a band of the given width, its two edges as paths", () => {
  const s = shape("motus.ribbon", {}), m = s.output("n", "R").values[0], L = s.output("n", "L").values, R = s.output("n", "Rt").values;
  near(MS.area(m).area, 5);
  near(Math.abs(L.P[1] - R.P[1]), 0.5);
  assert.deepEqual(Array.from(lengths(L)), [10, 2, 4]);
  assert.ok(L.point.speed && R.point.speed);
});
test("Scatter Along: so many points a metre, the same seed the same points, each with the data of its path", () => {
  const run = (inputs) => shape("motus.scatter_along", inputs), a = run({ D: { value: 2 } }), P = a.output("n", "P"), C = a.output("n", "C").values;
  assert.ok(Math.abs(P.shape.size(0) - 20) <= 1);
  assert.equal(C.points, P.count);
  assert.equal(C.point.speed.values.length, P.count);
  assert.deepEqual(Array.from(run({ D: { value: 2 } }).output("n", "P").values), Array.from(P.values));
  assert.notDeepEqual(Array.from(run({ D: { value: 2 }, N: { value: 7 } }).output("n", "P").values), Array.from(P.values));
  assert.ok(Array.from(run({ D: { value: 2 }, S: { value: 1 } }).output("n", "P").values).every((x, k) => k % 3 !== 1 || Math.min(Math.abs(x), Math.abs(x - 5), Math.abs(x - 10)) <= 1));
});
test("Blend Paths: between two sets, the data kept", () => {
  const nodes = [pass, { id: "m", type: "transform.move", inputs: { T: { value: [0, 2, 4] } }, params: {} }, { id: "n", type: "motus.blend_paths", inputs: { F: { value: 0.25 } }, params: {} }];
  const c = solve(nodes, [wire("p", "D", "m", "G"), wire("p", "D", "n", "A"), wire("m", "G", "n", "B")]).output("n", "C").values;
  assert.deepEqual([c.P[0], c.P[1], c.P[2]], [0, 5.5, 1]);                // the first path in the tree is the one at y 5: a quarter of the way to y 7, z 4
  assert.ok(c.point.speed);
});

/* a pass's worth of paths: 350 paths, 24 500 points */
function crowd(count = 350, size = 70) {
  let a = 12345;
  const rnd = () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }, P = new Float32Array(count * size * 3), start = new Uint32Array(count + 1);
  for (let i = 0; i < count; i++) {
    let x = rnd() * 40, y = rnd() * 40, h = rnd() * 6.283;
    for (let j = 0; j < size; j++) { const k = 3 * (i * size + j); P[k] = x; P[k + 1] = y; h += (rnd() - 0.5) * 0.6; x += Math.cos(h) * 0.5; y += Math.sin(h) * 0.5; }
    start[i + 1] = (i + 1) * size;
  }
  return new Paths(P, start);
}
define({ id: "test.shape.src", name: "src", nick: "src", tab: "Test", panel: "Test", form: "tree", inputs: [], outputs: [{ nick: "D", name: "Data", type: "curve" }], run: (_, node) => [node.params.tree] });
const src = (b) => ({ id: "s", type: "test.shape.src", inputs: {}, params: { tree: new Tree(b, Shape.list(b.count)) } });
test("the Shape nodes on 24 500 points", () => {
  const b = crowd(), t0 = performance.now(), s = new Solver(), ids = ["motus.walls", "motus.pipe_by", "motus.ribbon", "motus.scatter_along"];
  s.load({ nodes: [src(b), ...ids.map((type, k) => ({ id: "n" + k, type, inputs: k ? {} : { H: { value: 1 } }, params: {} }))], wires: ids.map((_, k) => wire("s", "D", "n" + k, "C")) });
  s.solve();
  const ms = performance.now() - t0;
  ids.forEach((_, k) => assert.notEqual(s.state("n" + k).status, "error", s.state("n" + k).message));
  assert.equal(s.output("n0", "W").count, 350);
  assert.equal(MS.closed(s.output("n1", "P").values[7]), true);
  assert.ok(ms < 3000, "solved in " + ms.toFixed(0) + " ms");
});
test("Multiple Curves on many paths: the grid finds what asking every pair finds", () => {
  const b = crowd(60, 45), list = [], want = [];
  for (let i = 0; i < b.count; i++) list.push(new Paths(b.P.slice(3 * b.start[i], 3 * b.start[i + 1]), Uint32Array.of(0, b.size(i))));
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) for (const h of curveCurve(list[i], list[j])) want.push([i, j, h.ta, h.tb]);
  assert.ok(want.length > 50);
  const s = new Solver();
  s.load({ nodes: [src(b), { id: "x", type: "intersect.multiple_curves", inputs: {}, params: {} }], wires: [wire("s", "D", "x", "C")] });
  s.solve();
  const iA = s.output("x", "iA").values, iB = s.output("x", "iB").values, tA = s.output("x", "tA").values;
  assert.equal(iA.length, want.length);
  want.forEach((w, k) => { assert.equal(iA[k], w[0]); assert.equal(iB[k], w[1]); near(tA[k], w[2], 1e-9); });
});
