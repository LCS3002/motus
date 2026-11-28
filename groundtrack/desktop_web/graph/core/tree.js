import { Paths, gather, concat } from "./paths.js";
/* motus · Nodes: data trees, as Grasshopper's. A tree is one column of values and a shape: the branches'
   paths ({a;b;c}) in order and where each branch begins in the column. Branches are slices, never copies,
   and two trees made from the same paths share one Shape object, so "the same layout" is one comparison
   (match.js runs such inputs flat). Nothing here changes a tree in place.
   plans/node_editor/02_core.md. No DOM, no three.js: runs in node and in the worker. */

/** Grasshopper's order of paths: element by element, a shorter path before a longer one it begins. */
export function comparePaths(a, b) {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return a.length - b.length;
}
export const pathText = (p) => "{" + p.join(";") + "}";
export function parsePath(text) {
  const m = /^\s*\{\s*(-?\d+(?:\s*;\s*-?\d+)*)\s*\}\s*$/.exec(text);
  if (!m) throw new Error("not a path: " + text);
  return m[1].split(";").map((s) => parseInt(s, 10));
}

/** The layout of a tree: paths in order, offsets (branches + 1) into the column, in items. Frozen and shared. */
export class Shape {
  constructor(paths, offsets) {
    if (offsets.length !== paths.length + 1) throw new Error("a shape needs one more offset than paths");
    this.paths = paths;
    this.offsets = offsets instanceof Uint32Array ? offsets : Uint32Array.from(offsets);
    this.count = this.offsets[paths.length];
    Object.freeze(this);
  }
  get branches() { return this.paths.length; }
  size(i) { return this.offsets[i + 1] - this.offsets[i]; }
  /** One branch {0} of n items: what a plain list is. */
  static list(n) { return new Shape([[0]], [0, n]); }
  /** The same paths and branch lengths (true at once for the same object). */
  equals(o) {
    if (o === this) return true;
    if (!o || o.paths.length !== this.paths.length || o.count !== this.count) return false;
    for (let i = 0; i < this.paths.length; i++) {
      if (o.offsets[i + 1] !== this.offsets[i + 1] || comparePaths(o.paths[i], this.paths[i]) !== 0) return false;
    }
    return true;
  }
}

/** A column of values (a typed array, or a plain array for text and mixed data) with `stride` numbers an item. */
export class Tree {
  constructor(values, shape, stride = 1) {
    if (values.length !== shape.count * stride) throw new Error("a tree's column has " + values.length + " values, its shape wants " + shape.count * stride);
    this.values = values; this.shape = shape; this.stride = stride;
    Object.freeze(this);
  }
  get count() { return this.shape.count; }
  get branches() { return this.shape.paths.length; }
  path(i) { return this.shape.paths[i]; }
  /** A branch's values: a view of the column (typed arrays), a slice of a plain array. */
  branch(i) {
    const a = this.shape.offsets[i] * this.stride, b = this.shape.offsets[i + 1] * this.stride;
    return ArrayBuffer.isView(this.values) ? this.values.subarray(a, b) : this.values.slice(a, b);
  }
  /** The same layout over other values (what a node that maps item to item returns). */
  with(values, stride = this.stride) { return new Tree(values, this.shape, stride); }

  static empty() { return new Tree([], new Shape([], [0])); }
  static item(v) { return new Tree([v], Shape.list(1)); }
  static list(values, stride = 1) { return new Tree(values, Shape.list(values.length / stride), stride); }
  /** From [[path, items], ...] in any order; sorted as Grasshopper sorts. Items of one kind of array throughout. */
  static from(rows, stride = 1, Column = null) {
    const sorted = rows.slice().sort((a, b) => comparePaths(a[0], b[0]));
    const offsets = new Uint32Array(sorted.length + 1);
    sorted.forEach((r, i) => { offsets[i + 1] = offsets[i] + r[1].length / stride; });
    const total = offsets[sorted.length] * stride;
    const C = Column || (sorted.length && ArrayBuffer.isView(sorted[0][1]) ? sorted[0][1].constructor : null);
    let values;
    if (C) { values = new C(total); sorted.forEach((r, i) => values.set(r[1], offsets[i] * stride)); }
    else { values = []; for (const r of sorted) for (const v of r[1]) values.push(v); }
    return new Tree(values, new Shape(sorted.map((r) => r[0].slice()), offsets), stride);
  }
  /** [[path as text, items as a plain array], ...]: for tests and the Param Viewer. */
  rows() { return this.shape.paths.map((p, i) => [pathText(p), Array.from(this.branch(i))]); }
}

/* ---------- what every input can do to its tree (Grasshopper's Flatten, Graft, Simplify, Reverse) ---------- */

/** Everything in one branch, in order. The column is shared. */
export function flatten(t, path = [0]) {
  if (t.branches === 1 && comparePaths(t.path(0), path) === 0) return t;
  return new Tree(t.values, new Shape([path.slice()], [0, t.count]), t.stride);
}
/* Graft, Simplify, Trim, Shift Paths and Merge below do what Rhino 8's Grasshopper answered
   (tests/gh_parity/fixtures/trees.json, matching2.json; read by tests/graph/parity.test.mjs). */

/** Every item in a branch of its own: its branch's path with the item's index added. An empty branch stays,
    empty, as {path;0}. The column is shared. */
export function graft(t) {
  const paths = [], offsets = [0];
  for (let b = 0; b < t.branches; b++) {
    const p = t.path(b), n = t.shape.size(b), at = t.shape.offsets[b];
    if (!n) { paths.push(p.concat(0)); offsets.push(at); }
    for (let i = 0; i < n; i++) { paths.push(p.concat(i)); offsets.push(at + i + 1); }
  }
  return new Tree(t.values, new Shape(paths, offsets), t.stride);
}
/** Simplify: an index that is the same in every path is taken away, front to back, as long as no path is
    left empty. One branch alone stays as it is. The column is shared. */
export function simplify(t) {
  if (t.branches < 2) return t;
  let ps = t.shape.paths, changed = false;
  const shortest = Math.min(...ps.map((p) => p.length));
  for (let i = 0, at = 0; i < shortest; i++) {                      // i: the index as given, at: where it is now
    const v = ps[0][at];
    if (ps.every((p) => p[at] === v) && ps.every((p) => p.length > 1)) { ps = ps.map((p) => p.slice(0, at).concat(p.slice(at + 1))); changed = true; }
    else at++;
  }
  return changed ? new Tree(t.values, new Shape(ps, t.shape.offsets), t.stride) : t;
}
/** The items of every branch in the opposite order; the branches stay where they are. */
export function reverse(t) {
  const s = t.stride, out = ArrayBuffer.isView(t.values) ? new t.values.constructor(t.values.length) : new Array(t.values.length);
  for (let b = 0; b < t.branches; b++) {
    const a = t.shape.offsets[b], e = t.shape.offsets[b + 1];
    for (let i = a; i < e; i++) { const j = a + e - 1 - i; for (let c = 0; c < s; c++) out[j * s + c] = t.values[i * s + c]; }
  }
  return new Tree(out, t.shape, s);
}
/** Branches under new paths: those that now share one are joined, in the order they come. `rename` gives a
    path or null (the branch is left out). */
function regroup(t, rename) {
  const rows = new Map();
  for (let b = 0; b < t.branches; b++) {
    const q = rename(t.path(b));
    if (!q) continue;
    const k = q.join(";");
    if (!rows.has(k)) rows.set(k, [q, []]);
    rows.get(k)[1].push(b);
  }
  const sorted = [...rows.values()].sort((x, y) => comparePaths(x[0], y[0]));
  const typed = ArrayBuffer.isView(t.values), s = t.stride, offsets = [0];
  let n = 0;
  for (const r of sorted) { for (const b of r[1]) n += t.shape.size(b); offsets.push(n); }
  const out = typed ? new t.values.constructor(n * s) : new Array(n * s);
  let at = 0;
  for (const r of sorted) for (const b of r[1]) {
    const a = t.shape.offsets[b] * s, e = t.shape.offsets[b + 1] * s;
    for (let i = a; i < e; i++) out[at++] = t.values[i];
  }
  return new Tree(out, new Shape(sorted.map((r) => r[0]), offsets), s);
}
/** Trim Tree: the last `depth` indices of every path go and what then shares a path is joined. A path with
    no more than `depth` indices is left out (Grasshopper: "The collapse depth is too large"). */
export function trim(t, depth = 1) {
  if (depth <= 0) return t;
  return regroup(t, (p) => (p.length > depth ? p.slice(0, p.length - depth) : null));
}
/** Merge for trees of curves (a column that is a batch of paths): branch by branch, in the order the trees came. */
function mergeCurves(live) {
  const asPaths = live.map((t) => (t.values instanceof Paths ? t.values : null));
  if (asPaths.some((b) => !b)) {                                      // curves and other things in one input: a plain column, a curve an item
    const plain = live.map((t) => (t.values instanceof Paths ? new Tree(Array.from({ length: t.count }, (_, i) => gather(t.values, [i])), t.shape, 1) : t));
    return merge(plain);
  }
  const all = concat(asPaths), base = [], rows = new Map();
  let at = 0;
  for (const b of asPaths) { base.push(at); at += b.count; }
  live.forEach((t, i) => {
    for (let k = 0; k < t.branches; k++) {
      const key = t.path(k).join(";");
      if (!rows.has(key)) rows.set(key, [t.path(k), []]);
      for (let j = t.shape.offsets[k]; j < t.shape.offsets[k + 1]; j++) rows.get(key)[1].push(base[i] + j);
    }
  });
  const sorted = [...rows.values()].sort((a, b) => comparePaths(a[0], b[0])), ids = [], offsets = new Uint32Array(sorted.length + 1);
  sorted.forEach((r, i) => { for (const j of r[1]) ids.push(j); offsets[i + 1] = ids.length; });
  return new Tree(all && all.count ? gather(all, ids) : asPaths[0], new Shape(sorted.map((r) => r[0].slice()), offsets));
}

/** Shift Paths: offset > 0 takes that many indices from the front of every path, < 0 from the back. */
export function shiftPaths(t, offset) {
  if (!offset) return t;
  const k = Math.abs(offset);
  return regroup(t, (p) => (p.length > k ? (offset > 0 ? p.slice(k) : p.slice(0, p.length - k)) : null));
}
/** Merge: all branches of all trees by their paths; a path that several have holds their items one tree after another. */
export function merge(trees) {
  const live = trees.filter((t) => t && t.branches);
  if (!live.length) return Tree.empty();
  if (live.some((t) => t.values instanceof Paths)) return mergeCurves(live);
  const rows = new Map();
  for (const t of live) for (let b = 0; b < t.branches; b++) {
    const k = t.path(b).join(";");
    if (!rows.has(k)) rows.set(k, [t.path(b), []]);
    rows.get(k)[1].push(...(ArrayBuffer.isView(t.values) ? Array.from(t.branch(b)) : t.branch(b)));
  }
  const typed = live.every((t) => ArrayBuffer.isView(t.values) && t.values.constructor === live[0].values.constructor);
  return Tree.from([...rows.values()].map((r) => [r[0], typed ? live[0].values.constructor.from(r[1]) : r[1]]), live[0].stride);
}
