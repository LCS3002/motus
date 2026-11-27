// node --test tests/graph : the node editor's core, without a browser. Synthetic numbers only.
import test from "node:test";
import assert from "node:assert/strict";
import { Tree, Shape, comparePaths, pathText, parsePath, flatten, graft, simplify, reverse, trim } from "../../groundtrack/desktop_web/graph/core/tree.js";

const f = (...v) => Float64Array.from(v);

test("paths sort as Grasshopper sorts them, and read back from their text", () => {
  const ps = [[0, 10], [0, 2], [1], [0], [0, 2, 0]].sort(comparePaths).map(pathText);
  assert.deepEqual(ps, ["{0}", "{0;2}", "{0;2;0}", "{0;10}", "{1}"]);
  assert.deepEqual(parsePath("{0; 3;12}"), [0, 3, 12]);
  assert.throws(() => parsePath("0;1"));
});

test("a tree's branches are views of one column", () => {
  const t = Tree.from([[[1], f(4, 5)], [[0], f(1, 2, 3)]]);
  assert.deepEqual(t.rows(), [["{0}", [1, 2, 3]], ["{1}", [4, 5]]]);
  assert.equal(t.branch(1).buffer, t.values.buffer);
  assert.throws(() => new Tree(f(1, 2), Shape.list(3)));
});

test("points keep three numbers an item", () => {
  const t = Tree.from([[[0], Float32Array.from([0, 0, 0, 1, 1, 1])], [[1], Float32Array.from([2, 2, 2])]], 3);
  assert.equal(t.count, 3);
  assert.deepEqual(Array.from(t.branch(1)), [2, 2, 2]);
  assert.deepEqual(Array.from(reverse(t).branch(0)), [1, 1, 1, 0, 0, 0]);
});

test("flatten and graft share the column; trim joins branches", () => {
  const t = Tree.from([[[0, 0], f(1, 2)], [[0, 1], f(3)]]);
  const fl = flatten(t), gr = graft(t), tr = trim(t);
  assert.deepEqual(fl.rows(), [["{0}", [1, 2, 3]]]);
  assert.deepEqual(gr.rows(), [["{0;0;0}", [1]], ["{0;0;1}", [2]], ["{0;1;0}", [3]]]);
  assert.deepEqual(tr.rows(), [["{0}", [1, 2, 3]]]);
  for (const x of [fl, gr]) assert.equal(x.values, t.values);
});

test("simplify takes away what all paths share", () => {
  const t = Tree.from([[[0, 0, 1], f(1)], [[0, 0, 2], f(2)]]);
  assert.deepEqual(simplify(t).rows(), [["{1}", [1]], ["{2}", [2]]]);
  assert.deepEqual(simplify(Tree.from([[[0, 3, 4], f(9)]])).rows(), [["{0;3;4}", [9]]]);
  const u = Tree.from([[[0], f(1)], [[0, 1], f(2)]]);
  assert.deepEqual(simplify(u).rows(), u.rows());
});

test("the same layout is one comparison", () => {
  const t = Tree.from([[[0], f(1, 2)], [[1], f(3)]]);
  assert.equal(t.with(f(7, 8, 9)).shape, t.shape);
  assert.ok(t.shape.equals(Tree.from([[[0], f(0, 0)], [[1], f(0)]]).shape));
  assert.ok(!t.shape.equals(Tree.from([[[0], f(0)], [[1], f(0, 0)]]).shape));
});
