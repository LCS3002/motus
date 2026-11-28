/* Two inputs that stopped the page: two wires of curves into one input (core/tree.js merge), and a typed number in a
   Domain input (core/solver.js toTree: 5 is the domain 0 to 5). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { Tree, Shape, merge } from "../../groundtrack/desktop_web/graph/core/tree.js";
import { Paths } from "../../groundtrack/desktop_web/graph/core/paths.js";
import { toTree } from "../../groundtrack/desktop_web/graph/core/solver.js";

const batch = (xs) => {                                                // one path a list of x: points (x, 0, 0)
  const start = new Uint32Array(xs.length + 1), P = [];
  xs.forEach((l, i) => { for (const x of l) P.push(x, 0, 0); start[i + 1] = start[i] + l.length; });
  return new Paths(Float32Array.from(P), start, {}, {});
};

test("two trees of curves merge branch by branch, in the order the wires came", () => {
  const a = new Tree(batch([[0, 1], [2, 3, 4]]), new Shape([[0], [1]], [0, 1, 2]));
  const b = new Tree(batch([[9, 8]]), Shape.list(1));
  const m = merge([a, b]);
  assert.deepEqual(m.shape.paths, [[0], [1]]);
  assert.deepEqual(Array.from(m.shape.offsets), [0, 2, 3]);
  assert.ok(m.values instanceof Paths);
  assert.equal(m.values.count, 3);
  const xs = (i) => Array.from({ length: m.values.size(i) }, (_, k) => m.values.P[3 * (m.values.start[i] + k)]);
  assert.deepEqual([xs(0), xs(1), xs(2)], [[0, 1], [9, 8], [2, 3, 4]]);
});

test("curves and other things in one input: a plain column, a curve an item", () => {
  const a = new Tree(batch([[0, 1]]), Shape.list(1)), b = new Tree([null], Shape.list(1));
  const m = merge([a, b]);
  assert.equal(m.count, 2);
  assert.ok(m.values[0] instanceof Paths && m.values[1] === null);
});

test("a typed number in a Domain input is the domain 0 to it; a domain stays", () => {
  assert.deepEqual(Array.from(toTree(5, "domain").values), [0, 5]);
  assert.deepEqual(Array.from(toTree([2, 7], "domain").values), [2, 7]);
  assert.equal(toTree(3, "number").values[0], 3);
});

test("a tree of curves and a tree of meshes in one input: one plain column", () => {
  const a = new Tree(batch([[0, 1]]), Shape.list(1)), mesh = { kind: "mesh", P: new Float32Array(9), tri: Uint32Array.of(0, 1, 2) };
  const m = merge([a, new Tree([mesh], Shape.list(1))]);
  assert.equal(m.count, 2);
  assert.ok(m.values[0] instanceof Paths && m.values[1] === mesh);
});
