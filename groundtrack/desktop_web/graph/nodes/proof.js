/* motus · Nodes: the first nodes, to prove the engine (plans/node_editor/02_core.md, step 4). Names, nicknames,
   ports and GUIDs are Grasshopper's (plans/node_editor/gh_components.json). They move to their panels'
   files in job 05. */
import { define } from "../core/registry.js";
import { transformed } from "../core/mesh.js";
import { graft, flatten, simplify, merge } from "../core/tree.js";
import { Paths } from "../core/paths.js";
import { onPaths } from "../core/expr.js";
import { round } from "../core/types.js";

const num = (nick, name, more = {}) => ({ nick, name, type: "number", ...more });

function arith(op) {                                                // numbers; a side that is not there gives the other back
  return ([a, b], n) => {
    if (a.v === null || b.v === null) return [(a.v === null ? b : a).v];
    const out = new Float64Array(n), x = a.v, y = b.v;
    if (a.one) { const c = x[0]; for (let j = 0; j < n; j++) out[j] = op(c, y[j]); }
    else if (b.one) { const c = y[0]; for (let j = 0; j < n; j++) out[j] = op(x[j], c); }
    else for (let j = 0; j < n; j++) out[j] = op(x[j], y[j]);
    return [out];
  };
}
define({ id: "maths.addition", guid: "a0d62394-a118-422d-abb3-6af115c75b25", name: "Addition", nick: "A+B", tab: "Maths", panel: "Operators", form: "columns",
  inputs: [num("A", "A", { optional: true }), num("B", "B", { optional: true })], outputs: [num("R", "Result")], run: arith((x, y) => x + y) });
define({ id: "maths.multiplication", guid: "ce46b74e-00c9-43c4-805a-193b69ea4a11", name: "Multiplication", nick: "A×B", tab: "Maths", panel: "Operators", form: "columns",
  inputs: [num("A", "A", { optional: true }), num("B", "B", { optional: true })], outputs: [num("R", "Result")], run: arith((x, y) => x * y) });

define({ id: "sets.series", guid: "e64c5fb1-845c-4ab1-8911-5f338516ba67", name: "Series", nick: "Series", tab: "Sets", panel: "Sequence", form: "each",
  inputs: [num("S", "Start", { value: 0 }), num("N", "Step", { value: 1 }), { nick: "C", name: "Count", type: "integer", value: 10 }],
  outputs: [num("S", "Series", { list: true })],
  run: ([s, n, c]) => [Array.from({ length: Math.max(0, c) }, (_, j) => s + n * j)] });
define({ id: "sets.list_item", guid: "59daf374-bc21-4a5e-8282-5504fb7ae9ae", name: "List Item", nick: "Item", tab: "Sets", panel: "List", form: "each",
  inputs: [{ nick: "L", name: "List", access: "list" }, { nick: "i", name: "Index", type: "integer", value: 0 }, { nick: "W", name: "Wrap", type: "boolean", value: true }],
  outputs: [{ nick: "i", name: "Item" }],
  run: ([l, i, w]) => { const n = l.length; if (!n) return [null]; const k = w ? ((i % n) + n) % n : i; if (k < 0 || k >= n) throw new Error("Index out of range"); return [l[k]]; } });
define({ id: "sets.graft", guid: "87e1d9ef-088b-4d30-9dda-8a7448a17329", name: "Graft Tree", nick: "Graft", tab: "Sets", panel: "Tree", form: "tree",
  inputs: [{ nick: "T", name: "Tree", access: "tree" }], outputs: [{ nick: "T", name: "Tree" }], run: ([t]) => [t ? graft(t) : null] });
define({ id: "sets.simplify", guid: "1303da7b-e339-4e65-a051-82c4dce8224d", name: "Simplify Tree", nick: "Simplify", tab: "Sets", panel: "Tree", form: "tree",
  inputs: [{ nick: "T", name: "Tree", access: "tree" }], outputs: [{ nick: "T", name: "Tree" }], run: ([t]) => [t ? simplify(t) : null] });
define({ id: "sets.merge", guid: "3cadddef-1e2b-4c09-9390-0e8f78f7609f", name: "Merge", nick: "Merge", tab: "Sets", panel: "Tree", form: "tree",
  inputs: [{ nick: "D1", name: "Data 1", access: "tree", optional: true }, { nick: "D2", name: "Data 2", access: "tree", optional: true }], outputs: [{ nick: "R", name: "Result" }],
  run: (ts) => [merge(ts)] });

/** Move: paths (every path by its own vector, or all by one; with an expression per point, every point by its own:
    {0, 0, speed * 2}) or points. The paths' data is kept. */
define({ id: "transform.move", guid: "e9eb1dcf-92f6-4d4d-84ae-96222d60f56b", name: "Move", nick: "Move", tab: "Transform", panel: "Euclidean", form: "columns",
  inputs: [{ nick: "G", name: "Geometry" }, { nick: "T", name: "Motion", type: "vector", value: [0, 0, 10] }],
  outputs: [{ nick: "G", name: "Geometry" }, { nick: "X", name: "Transform", type: "transform" }],
  run: ([g, t], n, node) => {
    const X = new Float64Array(16 * n);
    for (let i = 0; i < n; i++) { const k = t.one ? 0 : 3 * i; X.set([1, 0, 0, t.v ? t.v[k] : 0, 0, 1, 0, t.v ? t.v[k + 1] : 0, 0, 0, 1, t.v ? t.v[k + 2] : 0, 0, 0, 0, 1], 16 * i); }
    if (Array.isArray(g.v) && g.v.some((m) => m && m.kind === "mesh"))      // meshes: each by its own vector, or all by one
      return [{ values: g.v.map((m, i) => (m && m.kind === "mesh" ? transformed(m, Array.from(X.subarray(16 * (g.one ? 0 : i), 16 * (g.one ? 0 : i) + 16))) : null)), stride: 1 }, { values: X, stride: 16 }];
    const T = t.v, paths = g.v instanceof Paths, src = paths ? g.v.P : g.v, out = new Float32Array(src.length);
    if (paths && node.per[1]) {
      const r = onPaths(node.per[1], g.v, T ? [T[0], T[1], T[2]] : undefined);
      if (r.kind !== "vector") throw new Error("Motion per point needs a vector: {x, y, z}");
      const v = r.values;
      for (let j = 0; j < src.length; j++) out[j] = src[j] + v[j];
    } else if (t.one || n === 1) {
      const x = T[0], y = T[1], z = T[2];
      for (let j = 0; j < src.length; j += 3) { out[j] = src[j] + x; out[j + 1] = src[j + 1] + y; out[j + 2] = src[j + 2] + z; }
    } else if (paths) {
      const st = g.v.start;
      for (let i = 0; i < n; i++) { const x = T[3 * i], y = T[3 * i + 1], z = T[3 * i + 2]; for (let j = 3 * st[i]; j < 3 * st[i + 1]; j += 3) { out[j] = src[j] + x; out[j + 1] = src[j + 1] + y; out[j + 2] = src[j + 2] + z; } }
    } else for (let j = 0; j < src.length; j++) out[j] = src[j] + T[j];
    return [paths ? g.v.keep(out) : { values: out, stride: 3 }, { values: X, stride: 16 }];
  } });
export const PROOF = true;
void round;
