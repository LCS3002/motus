/* What the view is handed beside paths (ui/view.js what, edges; ui/graph.js G.draws): points, planes and meshes.
   The page's two scripts are loaded as the page loads them, on a made-up pass; nothing is drawn here (no WebGL). */
import test from "node:test";
import assert from "node:assert/strict";
import { Solver } from "../../groundtrack/desktop_web/graph/core/solver.js";
import * as registry from "../../groundtrack/desktop_web/graph/core/registry.js";
import { Paths, distances, lengths } from "../../groundtrack/desktop_web/graph/core/paths.js";
import { Tree, Shape, pathText } from "../../groundtrack/desktop_web/graph/core/tree.js";
import "../../groundtrack/desktop_web/graph/nodes/index.js";
import { setPass, passFromPage } from "../../groundtrack/desktop_web/graph/nodes/motus.js";

/* a made-up mesh: a square of two faces, and a node that gives it twice (one with colours) */
const SQUARE = { kind: "mesh", P: Float32Array.of(0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0), tri: Uint32Array.of(0, 1, 2, 0, 2, 3) };
const TINTED = { ...SQUARE, colour: new Uint8Array(12).fill(200) };
registry.define({ id: "test.squares", name: "Squares", nick: "Sq", tab: "Test", panel: "Test", form: "tree", inputs: [],
  outputs: [{ nick: "M", name: "Mesh", type: "mesh" }], run: () => [new Tree([SQUARE, TINTED], Shape.list(2))] });

/* the pass as the page gets it (window.MOTUS_PASS): three straight paths along x, 2 m, 10 m and 4 m */
const b64 = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString("base64");
const sizes = [3, 11, 5], n = 19, P = new Float32Array(n * 3), start = new Uint32Array(4), T = new Float32Array(n), V = new Float32Array(n).fill(2);
let j = 0;
sizes.forEach((m, p) => { for (let i = 0; i < m; i++, j++) { P[j * 3] = i; P[j * 3 + 1] = p * 5; T[j] = i * 0.5; } start[p + 1] = j; });
const row = (t, name, ins, outs) => ({ t, n: name, k: name, p: "Test", s: "w1", b: 0, i: ins, o: outs });
globalThis.window = globalThis;
window.M = { clamp: (x, a, b) => Math.min(b, Math.max(a, x)) };
window.MotusEngine = { Solver, registry, Paths, distances, lengths, pathText, setPass, passFromPage };
window.NE_CATALOGUE = [
  row("motus", "Pass", [["P", "Pass", "Text"]], [["D", "Drawn paths", "Curve"], ["T", "True paths", "Curve"], ["Cam", "Cameras", "Text"], ["I", "Info", "Text"]]),
  row("Curve", "Divide Curve", [["C", "Curve", "Curve"], ["N", "Count", "Integer"], ["K", "Kinks", "Boolean"]], [["P", "Points", "Point"], ["T", "Tangents", "Vector"], ["t", "Parameters", "Number"]]),
  row("Vector", "XY Plane", [["O", "Origin", "Point"]], [["P", "Plane", "Plane"]]),
  row("Test", "Squares", [], [["M", "Mesh", "Mesh"]]),
  row("motus", "Pipe By", [["C", "Paths", "Paths"], ["R", "Radius", "Number"], ["S", "Sides", "Number"]], [["M", "Pipes", "Geometry"]]),
  row("motus", "Ribbon", [["C", "Paths", "Paths"], ["W", "Width", "Number"], ["N", "Normal", "Any"]], [["S", "Ribbons", "Geometry"]]),
  row("motus", "Walls", [["C", "Paths", "Paths"], ["H", "Height", "Number"], ["D", "Direction", "Vector"], ["B", "Base", "Number"]], [["W", "Walls", "Geometry"], ["T", "Top edges", "Paths"]]),
  row("Transform", "Move", [["G", "Geometry", "Geometry"], ["T", "Motion", "Vector"]], [["G", "Geometry", "Geometry"], ["X", "Transform", "Transform"]]),
];
window.MOTUS_PASS = { site: "Demo", id: "made-up", run: "demo/v1", when: "made up", cameras: ["North"], duration: 5, points: n, paths: 3,
  P: b64(P), S: b64(new Uint8Array(n)), F: b64(new Uint8Array(n)), T: b64(T), V: b64(V), H: b64(new Float32Array(n)), K: b64(new Uint8Array(n)), C: b64(new Uint8Array(n)),
  start: b64(start), len: b64(Float32Array.of(2, 10, 4)), cam: b64(new Uint8Array(3)), ramp: b64(new Uint8Array(768)), kinds: ["solid", "predicted"], causes: ["none", "footage", "live"] };
await import("../../groundtrack/desktop_web/graph/ui/graph.js");
await import("../../groundtrack/desktop_web/graph/ui/view.js");
const G = window.Graph, View = window.View;

test("what a value draws: points, planes, meshes; not numbers, vectors or paths", () => {
  const pts = Tree.list(Float32Array.of(0, 0, 0, 1, 2, 3), 3);
  assert.deepEqual(Object.keys(View.what(pts, "point")), ["points"]);
  assert.equal(View.what(pts, "point").points, pts.values);                        // the column itself, not a copy
  assert.equal(View.what(pts, "point"), View.what(pts, "point"));                  // the same answer while the column is the same
  assert.equal(View.what(Tree.list(Float32Array.of(0, 0, 1), 3), "vector"), null);
  assert.equal(View.what(Tree.list(Float32Array.of(0, 0, 1), 3), undefined), null);
  const pts64 = View.what(Tree.list(Float64Array.of(4, 5, 6), 3), "point").points;
  assert.ok(pts64 instanceof Float32Array && pts64[2] === 6);
  const pl = Tree.list(Float64Array.of(0, 0, 0, 1, 0, 0, 0, 1, 0), 9);
  assert.equal(View.what(pl, "plane").planes, pl.values);
  assert.equal(View.what(Tree.list(Float64Array.of(1, 2, 3)), "number"), null);
  assert.deepEqual(View.what(Tree.list([SQUARE, "a text", null, TINTED]), undefined).meshes, [SQUARE, TINTED]);
  assert.equal(View.what(Tree.list(["a", "b"]), "text"), null);
  assert.equal(View.what(null, "point"), null);
  assert.equal(View.what(new Tree(new Paths(P, start, {}, {}), Shape.list(3)), "curve"), null);
});

test("a mesh's edges, each once", () => {
  assert.deepEqual(Array.from(View.edges(SQUARE.tri, 4)), [0, 1, 0, 2, 0, 3, 1, 2, 2, 3]);      // the diagonal 0-2 is in both faces: once
  assert.deepEqual(Array.from(View.edges(Uint32Array.of(0, 1, 9, 2, 2, 3), 4)), [0, 1, 2, 3]);    // a vertex it has not, a face folded on itself
  assert.equal(View.edges(new Uint32Array(0), 0).length, 0);
});

test("G.draws: a node's points, planes and meshes beside the paths", () => {
  const r = (k) => G.ROW.get(k);
  const pass = G.add(r("motus/Pass"), 0, 0);
  assert.equal(G.draws.length, 1);
  assert.ok(G.draws[0].batch && G.draws[0].n === 3 && !G.draws[0].points);
  const div = G.add(r("Curve/Divide Curve"), 200, 0), xy = G.add(r("Vector/XY Plane"), 400, 0), sq = G.add(r("Test/Squares"), 0, 200);
  G.connect(pass.id, 0, div.id, 0); G.connect(div.id, 0, xy.id, 0);
  const of = (node) => G.draws.find((d) => d.id === node.id);
  assert.equal(G.draws[0].id, pass.id);                                             // paths first
  const d = of(div);
  assert.ok(d && !d.batch && d.points.length === 1 && !d.planes && !d.meshes);      // its points; not its tangents (vectors) or parameters
  assert.equal(d.points[0].length, 3 * 33); assert.equal(d.pts, 33);                // 3 paths, 10 pieces each: 11 points a path
  assert.deepEqual(Array.from(d.points[0].slice(0, 6), (x) => +x.toFixed(4)), [0, 0, 0, 0.2, 0, 0]);
  const p = of(xy);
  assert.ok(p && p.planes.length === 1 && p.planes[0].length === 9 * 33 && !p.points);
  assert.deepEqual(of(sq).meshes, [SQUARE, TINTED]);
  const before = d.points[0];
  G.solve();
  assert.equal(of(div).points[0], before);                                          // nothing changed: the same arrays (the view does not build again)
  div.preview = false; G.touch();
  assert.equal(of(div), undefined);                                                 // its lamp off: not drawn
  assert.ok(of(xy));
});

test("the real mesh nodes reach the view: Pipe By, Ribbon and Walls on a pass, and a moved mesh", () => {
  const r = (k) => G.ROW.get(k), of = (node) => G.draws.find((d) => d.id === node.id);
  const pass = G.add(r("motus/Pass"), 0, 400);
  for (const key of ["motus/Pipe By", "motus/Ribbon", "motus/Walls"]) {
    assert.ok(r(key), key + " is in the catalogue");
    const n = G.add(r(key), 200, 400);
    G.connect(pass.id, 0, n.id, 0);
    const d = of(n);
    assert.ok(d && d.meshes && d.meshes.length, key + " is drawn as a mesh");
    assert.ok(d.meshes[0].kind === "mesh" && d.meshes[0].P.length > 0 && d.meshes[0].tri.length > 0);
    assert.equal(n.preview, true);                                                  // a geometry node has its lamp, on
    if (key === "motus/Pipe By") { const mv = G.add(r("Transform/Move"), 400, 400); G.connect(n.id, 0, mv.id, 0); const m = of(mv); assert.ok(m && m.meshes && Math.abs(m.meshes[0].P[2] - d.meshes[0].P[2] - 10) < 1e-4); }
  }
});
