/* motus · Nodes: Grasshopper's Sets > Tree panel (Graft, Flatten, Simplify and Merge are among the first nodes,
   proof.js). Ports from Grasshopper (ports.js); every node is checked against Grasshopper's own answers
   (tests/graph/nodes.test.mjs). These nodes take whole trees: a kernel gets a tree an input (or nothing).
   Not here yet: the nodes that read a path mask (Split Tree, Path Compare, Replace Paths, Relative Item/s). */
import { gh } from "./kit.js";
import { match, itemAt } from "../core/match.js";
import { Tree, Shape, comparePaths, flatten, trim, shiftPaths } from "../core/tree.js";
import { Paths, gather } from "../core/paths.js";

const T = "tree";
const first = (t, or) => (t && t.count ? t.values[0] : or);
const list = (t) => (t ? Array.from(t.values) : []);
const isNull = (v) => v === null || v === undefined || (typeof v === "number" && Number.isNaN(v));
/** A tree of items of t: rows [[path, [item numbers]]] (-1: nothing there). Sorted as Grasshopper sorts. */
export function pick(t, rows) {
  const sorted = rows.slice().sort((a, b) => comparePaths(a[0], b[0])), offsets = [0], ids = [];
  for (const r of sorted) { for (const i of r[1]) ids.push(i); offsets.push(ids.length); }
  const v = t.values, s = t.stride, shape = new Shape(sorted.map((r) => r[0].slice()), Uint32Array.from(offsets));
  if (v instanceof Paths) { if (ids.some((i) => i < 0)) throw new Error("A curve is missing among the curves"); return new Tree(gather(v, ids), shape, 1); }
  const typed = ArrayBuffer.isView(v), out = typed ? new (v instanceof Uint8Array || v instanceof Int32Array ? Float64Array : v.constructor)(ids.length * s) : new Array(ids.length * s);
  ids.forEach((i, k) => { for (let c = 0; c < s; c++) out[k * s + c] = i < 0 ? (typed ? NaN : null) : v[i * s + c]; });
  return new Tree(typed && !ids.some((i) => i < 0) && out.constructor !== v.constructor ? v.constructor.from(out) : out, shape, s);
}
const span = (t, b) => { const o = []; for (let i = t.shape.offsets[b]; i < t.shape.offsets[b + 1]; i++) o.push(i); return o; };
const all = (t) => t.shape.paths.map((p, b) => [p, span(t, b)]);

gh("Sets/Tree/Clean Tree", { form: T, run: ([n, x, e, t]) => {
  if (!t) return [null];
  const drop = first(n, 1) || first(x, 1), s = t.stride, v = t.values;
  const gone = (i) => { if (v instanceof Paths) return false; for (let c = 0; c < s; c++) if (!isNull(v[i * s + c])) return false; return true; };
  let rows = all(t).map(([p, ids]) => [p, drop ? ids.filter((i) => !gone(i)) : ids]);
  if (first(e, 0)) rows = rows.filter((r) => r[1].length);
  return [pick(t, rows)];
} });
gh("Sets/Tree/Flatten Tree", { form: T, id: "sets.flatten", run: ([t, p]) => [t ? flatten(t, first(p, [0])) : null] });
gh("Sets/Tree/Prune Tree", { form: T, run: ([t, n0, n1]) => {
  if (!t) return [null];
  const lo = first(n0, 0), hi = first(n1, 0);
  return [pick(t, all(t).filter((r) => r[1].length >= lo && (hi <= 0 || r[1].length <= hi)))];
} });
gh("Sets/Tree/Tree Statistics", { form: T, out: { P: { type: "path" }, L: { type: "integer" }, C: { type: "integer" } }, run: ([t]) => {
  if (!t || !t.branches) return [null, null, null];
  const at = [t.path(0)];
  return [new Tree(t.shape.paths.map((p) => p.slice()), new Shape(at, [0, t.branches])), new Tree(Int32Array.from(t.shape.paths, (_, b) => t.shape.size(b)), new Shape(at, [0, t.branches])),
    new Tree(Int32Array.of(t.branches), new Shape(at, [0, 1]))];
} });
gh("Sets/Tree/Trim Tree", { form: T, run: ([t, d]) => [t ? trim(t, first(d, 1)) : null] });
gh("Sets/Tree/Shift Paths", { form: T, run: ([t, o]) => [t ? shiftPaths(t, first(o, -1)) : null] });
gh("Sets/Tree/Unflatten Tree", { form: T, run: ([t, g], node) => {      // the items of T, in order, in the branches of the guide
  if (!t || !g) return [null];
  if (t.count > g.count && node) { node.status = "warning"; node.message = "Flattened tree has more items than guide tree."; }
  if (t.count < g.count) throw new Error("Guide tree has more items than the flattened tree.");
  let at = 0;
  return [pick(t, g.shape.paths.map((p, b) => [p, Array.from({ length: g.shape.size(b) }, () => at++)]))];
} });
gh("Sets/Tree/Entwine", { form: T, run: (ts) => {                        // every input flattened, a branch each: {0;0}, {0;1} ...
  const live = ts.map((t, k) => [t, k]).filter((x) => x[0] && x[0].branches);
  if (!live.length) return [null];
  const same = live.every((x) => x[0].stride === live[0][0].stride && x[0].values.constructor === live[0][0].values.constructor);
  if (live[0][0].values instanceof Paths) { if (!same) throw new Error("Curves and other data cannot share a tree"); }
  const rows = live.map(([t, k]) => [[0, k], t.values instanceof Paths ? t.values : same ? t.values : Array.from(t.values)]);
  if (live[0][0].values instanceof Paths) {
    const offsets = [0]; for (const r of rows) offsets.push(offsets[offsets.length - 1] + r[1].count);
    return [new Tree(rows.length === 1 ? rows[0][1] : gather(concatPaths(rows.map((r) => r[1])), Array.from({ length: offsets[rows.length] }, (_, i) => i)), new Shape(rows.map((r) => r[0]), Uint32Array.from(offsets)), 1)];
  }
  if (!same && live.some((x) => x[0].stride !== 1)) throw new Error("Data of different kinds cannot share a tree");
  return [Tree.from(rows, live[0][0].stride)];
} });
gh("Sets/Tree/Explode Tree", { form: T, run: ([t], node) => { const n = node && node.def ? node.def.outputs.length : 2; return Array.from({ length: n }, (_, b) => (t && b < t.branches ? pick(t, [[t.path(b), span(t, b)]]) : null)); } });
gh("Sets/Tree/Flip Matrix", { form: T, run: ([t]) => {                   // rows to columns: item i of every branch in branch {..;i}
  if (!t || !t.branches) return [null];
  const head = t.path(0).slice(0, -1), most = Math.max(...t.shape.paths.map((_, b) => t.shape.size(b)));
  return [pick(t, Array.from({ length: most }, (_, i) => [head.concat(i), t.shape.paths.map((_, b) => (i < t.shape.size(b) ? t.shape.offsets[b] + i : -1))]))];
} });
gh("Sets/Tree/Match Tree", { form: T, run: ([t, g]) => {                 // the branches of T under the paths of the guide
  if (!t || !g) return [null];
  if (t.branches !== g.branches) throw new Error("Input trees must have equal number of paths");
  return [new Tree(t.values, new Shape(g.shape.paths.map((p) => p.slice()), t.shape.offsets), t.stride)];
} });
gh("Sets/Tree/Stream Filter", { form: T, run: ([g, ...ins]) => { const k = first(g, 0); if (k < 0 || k >= ins.length) throw new Error("Filter index too high."); return [ins[k] || null]; } });
gh("Sets/Tree/Stream Gate", { form: T, run: ([s, g], node) => {
  const n = node && node.def ? node.def.outputs.length : 2, k = first(g, 0);
  if (k < 0 || k >= n) throw new Error("Gate index too high.");
  return Array.from({ length: n }, (_, i) => (i === k ? s || null : null));
} });
const branchAt = (t, p) => t.shape.paths.findIndex((q) => comparePaths(q, p) === 0);
gh("Sets/Tree/Tree Branch", { form: T, run: ([t, p]) => {
  if (!t || !p) return [null];
  const rows = [];
  for (const q of list(p)) { const b = branchAt(t, q); if (b < 0) throw new Error("Path {" + q.join(";") + "} does not exist within this tree"); if (!rows.some((r) => comparePaths(r[0], q) === 0)) rows.push([q, span(t, b)]); }
  return [pick(t, rows)];
} });
gh("Sets/Tree/Tree Item", { form: T, run: ([t, p, i, w], node) => {      // an item that is not there: nothing in its place, and a warning
  if (!t || !p || !p.count) return [null];
  const ins = [{ tree: p, access: "item" }, { tree: i && i.count ? i : null, access: "item", optional: true }, { tree: w && w.count ? w : null, access: "item", optional: true }];
  ins.sort((x, y) => (y.tree ? y.tree.branches : 0) - (x.tree ? x.tree.branches : 0));      // of paths as long, the input with more branches names the output's ({0} against {7}, {8}: {7}, {8})
  const P = ins.findIndex((q) => q.tree === p), I = ins.findIndex((q) => q.tree && q.tree === i), W = ins.findIndex((q) => q.tree && q.tree === w);
  const plan = match(ins), rows = [];
  if (plan.fail !== undefined) return [null];
  const val = (k, m, r, or) => (k >= 0 && ins[k].tree && plan.pick[k][m] >= 0 ? ins[k].tree.values[itemAt(plan, ins, k, m, r)] : or);
  const fail = (m) => { if (node) { node.status = "warning"; node.message = m; } return -1; };
  for (let m = 0; m < plan.n; m++) {                                 // P, i and W meet as items do; the paths are the meeting's
    const ids = [];
    for (let r = 0; r < plan.runs[m]; r++) {
      const q = val(P, m, r), b = branchAt(t, q);
      if (b < 0) { ids.push(fail("Path {" + q.join(";") + "} does not exist within this tree")); continue; }
      const size = t.shape.size(b);
      let at = val(I, m, r, 0);
      if (val(W, m, r, true) && size) at = ((at % size) + size) % size;
      ids.push(at < 0 ? fail("Supplied index too low, no possible solution") : at >= size ? fail("Supplied index too high, no possible solution") : t.shape.offsets[b] + at);
    }
    rows.push([plan.paths[m], ids]);
  }
  if (rows.length === 1 && rows[0][0].length === 1 && rows[0][0][0] === 0) rows[0][0] = t.path(0);      // one branch {0}: the tree's first path instead
  return [pick(t, rows)];
} });
gh("Sets/Tree/Construct Path", { form: "each", run: ([i]) => [Array.from(i)] });
gh("Sets/Tree/Deconstruct Path", { form: "each", run: ([p]) => [Array.from(p)] });

function concatPaths(batches) {
  const P = [], start = [0];
  for (const b of batches) for (let i = 0; i < b.count; i++) { for (let j = b.start[i] * 3; j < b.start[i + 1] * 3; j++) P.push(b.P[j]); start.push(P.length / 3); }
  return new Paths(Float32Array.from(P), Uint32Array.from(start));
}
