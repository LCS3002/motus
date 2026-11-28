/* motus · Nodes: the solver. A definition's nodes in their order, each solved from its inputs' trees, and
   only when one of them is another tree than last time: a tree is never changed in place, so "the same
   object" is "the same data", and a node whose inputs are the same objects keeps its outputs (which are
   then the same objects for the nodes after it). No dirty flags to keep right.
   - an input's tree: its wires' outputs (several: merged by their paths, as Grasshopper), else its own
     value, else the node type's default; converted to the port's type; then flatten or graft, simplify, reverse
   - a node of the `columns` form is one call for all its branches (registry.js); when the inputs are not laid
     out alike, they are first laid out by Grasshopper's matching (match.js)
   - an input's expression: on every item (x is the item); with per_point it is handed to the node (node.per[k]),
     which works it out on every point of its paths (expr.js onPaths)
   - stop(): asked between nodes; a solve that is given up leaves what is solved and goes on next time
   - a wire loop is refused: its nodes are in error and give nothing
   plans/node_editor/02_core.md. No DOM: runs in node and in the worker. */
import { Tree, Shape, flatten, graft, simplify, reverse, merge } from "./tree.js";
import { match, itemAt, itemShape, listShape } from "./match.js";
import { TYPES, convert, failure, round } from "./types.js";
import { Paths, gather, concat } from "./paths.js";
import * as registry from "./registry.js";
import { compile } from "./expr.js";

const now = () => performance.now();
const isPaths = (v) => v instanceof Paths;

/** A value as it stands in a definition (a number, a text, [x, y, z], a list of them) as a tree of `type`. */
export function toTree(value, type) {
  if (value === null || value === undefined) return null;
  if (value instanceof Tree) return value;
  if (isPaths(value)) return new Tree(value, Shape.list(value.count));
  const T = TYPES[type] || TYPES.data, s = T.stride;
  let items = Array.isArray(value) && (s === 1 || Array.isArray(value[0])) ? value : [value];
  if (!T.column) return new Tree(items.slice(), Shape.list(items.length));
  if (type === "integer") items = items.map(round);
  if (s > 1) items = items.map((v) => {                               // a typed number or text into a domain, point, colour...: as that type (5: the domain 0 to 5)
    if (Array.isArray(v) && v.length === s) return v;
    const r = typeof v === "number" || typeof v === "string" ? convert(v, typeof v === "number" ? "number" : "text", type) : undefined;
    return Array.isArray(r) && r.length === s ? r : new Array(s).fill(NaN);
  });
  return new Tree(T.column.from(s === 1 ? items : items.flat()), Shape.list(items.length), s);
}

const QUICK = { "integer>number": (v) => Float64Array.from(v), "boolean>number": (v) => Float64Array.from(v), "number>integer": (v) => Int32Array.from(v, round),
  "boolean>integer": (v) => Int32Array.from(v), "number>boolean": (v) => Uint8Array.from(v, (x) => (x !== 0 ? 1 : 0)), "integer>boolean": (v) => Uint8Array.from(v, (x) => (x !== 0 ? 1 : 0)),
  "point>vector": (v) => v, "vector>point": (v) => v };
/** A tree of `from` as a tree of `to`: { tree, message }. Types that are not told apart (data) pass as they are. */
export function convertTree(t, from, to) {
  if (!t || from === to || to === "data" || from === "data" || !TYPES[to] || !TYPES[from]) return { tree: t, message: null };
  const q = QUICK[from + ">" + to];
  if (q) return { tree: new Tree(q(t.values), t.shape, t.stride), message: null };
  const s = t.stride, T = TYPES[to], out = [];
  let failed = false;
  for (let i = 0; i < t.count; i++) {
    const v = s === 1 ? t.values[i] : Array.from(t.values.subarray ? t.values.subarray(i * s, i * s + s) : t.values.slice(i * s, i * s + s));
    const r = convert(v, from, to);
    if (r === undefined) failed = true;
    if (T.stride === 1) out.push(r === undefined ? (T.column ? NaN : null) : r); else for (let c = 0; c < T.stride; c++) out.push(r === undefined ? NaN : r[c]);
  }
  return { tree: new Tree(T.column ? T.column.from(out) : out, t.shape, T.stride), message: failed ? failure(from, to) : null };
}

function pick(values, idx, stride) {                                // a column's items idx, as a new column
  if (isPaths(values)) return gather(values, idx);
  const n = idx.length;
  if (!ArrayBuffer.isView(values)) { const o = new Array(n * stride); for (let j = 0; j < n; j++) for (let c = 0; c < stride; c++) o[j * stride + c] = values[idx[j] * stride + c]; return o; }
  const o = new values.constructor(n * stride);
  if (stride === 1) for (let j = 0; j < n; j++) o[j] = values[idx[j]];
  else for (let j = 0; j < n; j++) for (let c = 0; c < stride; c++) o[j * stride + c] = values[idx[j] * stride + c];
  return o;
}
function join(cols) {                                               // columns one after another
  if (cols.length === 1) return cols[0];
  if (isPaths(cols[0])) return concat(cols);
  if (!ArrayBuffer.isView(cols[0])) return cols.flat();
  const o = new cols[0].constructor(cols.reduce((s, c) => s + c.length, 0));
  let at = 0;
  for (const c of cols) { o.set(c, at); at += c.length; }
  return o;
}
const single = (t) => t.count === 1 && t.branches === 1;
/** Two values of a definition are the same: the same thing, or small lists that read the same. */
const sameValue = (a, b) => a === b || (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.length < 64 && JSON.stringify(a) === JSON.stringify(b));
/** What a columns node gave for an output: a column, or { values, stride } when its type does not say the stride. */
const boxed = (c) => !ArrayBuffer.isView(c) && !Array.isArray(c) && !isPaths(c);
const bare = (c) => (boxed(c) ? c.values : c);

export class Solver {
  constructor() { this.nodes = new Map(); this.order = []; this.loops = new Set(); }

  /** A whole definition (plans/node_editor/00_README.md, "A definition"). Nodes of unknown types stay, in error. */
  load(doc) {
    const old = this.nodes;
    this.nodes = new Map();
    for (const n of doc.nodes || []) {
      const was = old.get(n.id), def = registry.get(n.type);
      const s = was && was.def === def ? was : { def, outputs: null, last: null, status: "new", message: "", ms: 0, memo: [] };
      const params = n.params || {};
      s.id = n.id; s.inputs = n.inputs || {}; s.params = s === was && was.params && JSON.stringify(was.params) === JSON.stringify(params) ? was.params : params; s.enabled = n.enabled !== false; s.sources = def ? def.inputs.map(() => []) : [];
      if (!(was && was.def === def && s.own)) s.own = def ? def.inputs.map(() => null) : [];
      this.nodes.set(n.id, s);
    }
    for (const w of doc.wires || []) {
      const a = this.nodes.get(w.from[0]), b = this.nodes.get(w.to[0]);
      if (!a || !b || !a.def || !b.def) continue;
      const o = a.def.outputs.findIndex((p) => p.nick === w.from[1]), i = b.def.inputs.findIndex((p) => p.nick === w.to[1]);
      if (o >= 0 && i >= 0) b.sources[i].push([a, o]);
    }
    this._sort();
  }
  _sort() {                                                         // Kahn: sources first; what is left is in a loop
    const deg = new Map(), after = new Map();
    for (const s of this.nodes.values()) { deg.set(s, 0); after.set(s, []); }
    for (const s of this.nodes.values()) for (const src of s.sources) for (const [a] of src) { deg.set(s, deg.get(s) + 1); after.get(a).push(s); }
    const q = [...this.nodes.values()].filter((s) => !deg.get(s));
    this.order = [];
    while (q.length) { const s = q.shift(); this.order.push(s); for (const b of after.get(s)) { deg.set(b, deg.get(b) - 1); if (!deg.get(b)) q.push(b); } }
    this.loops = new Set([...this.nodes.values()].filter((s) => deg.get(s) > 0));
    for (const s of this.loops) { s.outputs = null; s.last = null; s.status = "error"; s.message = "This node is in a loop of wires"; }
  }
  /** One input's own value (a slider dragged, a number typed). */
  set(id, nick, value) {
    const s = this.nodes.get(id);
    if (!s) return;
    s.inputs = { ...s.inputs, [nick]: { ...(s.inputs[nick] || {}), value } };
  }
  /** A node's own options changed. */
  setParams(id, params) { const s = this.nodes.get(id); if (s) s.params = params; }

  _input(s, k) {
    const port = s.def.inputs[k], cfg = s.inputs[port.nick] || {}, srcs = s.sources[k];
    const memo = s.memo[k] || (s.memo[k] = { key: [], flags: "", tree: null, message: null });
    let key, flags = (cfg.flatten ? "f" : "") + (cfg.graft ? "g" : "") + (cfg.simplify ? "s" : "") + (cfg.reverse ? "r" : "") + (cfg.expr ? (cfg.per_point ? "|p|" : "|x|") + cfg.expr : "");
    if (srcs.length) key = srcs.map(([a, o]) => (a.outputs ? a.outputs[o] : null));
    else {
      const v = cfg.value !== undefined ? cfg.value : port.value;
      if (!s.own[k] || !sameValue(s.own[k].src, v)) s.own[k] = { src: v, tree: toTree(v, port.type) };
      key = [s.own[k].tree];
    }
    if (flags === memo.flags && key.length === memo.key.length && key.every((t, i) => t === memo.key[i])) return memo;
    let message = null, parts = key;
    if (srcs.length) parts = key.map((t, i) => { const r = convertTree(t, srcs[i][0].def.outputs[srcs[i][1]].type, port.type); if (r.message) message = r.message; return r.tree; });
    const live = parts.filter((t) => t);
    let tree = !live.length ? null : live.length === 1 ? live[0] : merge(live);
    if (tree) {
      if (cfg.flatten) tree = flatten(tree); else if (cfg.graft) tree = graft(tree);
      if (cfg.simplify) tree = simplify(tree);
      if (cfg.reverse) tree = reverse(tree);
    }
    // an expression on the input: on every item (x is the item), or, per point, handed to the node (memo.per)
    memo.per = null;
    if (cfg.expr) {
      let c = null;
      try { c = compile(cfg.expr); } catch (e) { message = "Expression: " + e.message; }
      if (c && cfg.per_point) memo.per = c;
      else if (c && tree) {
        if (tree.stride !== 1 || !ArrayBuffer.isView(tree.values)) message = "An expression works on numbers";
        else try {
          const r = c.run({ x: tree.values instanceof Float64Array ? tree.values : Float64Array.from(tree.values) }, tree.count);
          if (r.kind !== "number") message = "The expression gives no number";
          else tree = new Tree(port.type === "integer" ? Int32Array.from(r.values, round) : port.type === "boolean" ? Uint8Array.from(r.values, (v) => +(v !== 0)) : r.values, tree.shape);
        } catch (e) { message = "Expression: " + e.message; }
      }
    }
    memo.key = key; memo.flags = flags; memo.tree = tree; memo.message = message;
    return memo;
  }

  /** Solves what has to be. stop(): asked before every node; true gives up (the rest waits for the next solve).
      -> { done, solved: [ids of the nodes that ran] } */
  solve({ stop = null } = {}) {
    const solved = [];
    for (const s of this.order) {
      if (!s.def) { s.status = "error"; s.message = "No such node"; s.outputs = null; continue; }
      const ins = s.def.inputs.map((_, k) => this._input(s, k)), trees = ins.map((m) => m.tree);
      const last = s.last;
      s.per = ins.map((m) => m.per || null);
      if (last && last.params === s.params && last.enabled === s.enabled && trees.every((t, k) => t === last.trees[k]) && s.per.every((c, k) => (c && c.text) === last.per[k])) continue;
      if (stop && stop()) return { done: false, solved };
      const t0 = now();
      s.message = ins.map((m) => m.message).find((m) => m) || "";
      s.status = s.message ? "warning" : "ok";
      try { s.outputs = s.enabled ? this._run(s, trees) : null; }
      catch (e) { s.outputs = null; s.status = "error"; s.message = String(e && e.message ? e.message : e); }
      s.ms = now() - t0;
      s.last = { trees, params: s.params, enabled: s.enabled, per: s.per.map((c) => c && c.text) };
      solved.push(s.id);
    }
    return { done: true, solved };
  }

  _run(s, trees) {
    const def = s.def;
    if (def.form === "tree") return def.run(trees, s);
    const inputs = def.inputs.map((p, k) => ({ tree: trees[k], access: p.access, optional: p.optional }));
    const plan = match(inputs);
    if (plan.fail !== undefined) { s.status = "warning"; s.message = `Input parameter ${def.inputs[plan.fail].nick} failed to collect data`; return null; }
    return def.form === "columns" ? this._columns(s, inputs, plan) : this._each(s, inputs, plan);
  }

  _columns(s, inputs, plan) {
    const def = s.def, here = inputs.map((q) => q.tree && q.tree.branches > 0);
    const wrap = (cols, shape) => def.outputs.map((p, o) => {
      const c = cols[o];
      if (c === null || c === undefined) return null;
      if (c instanceof Tree) return c;
      const v = bare(c);
      return new Tree(v, shape, isPaths(v) ? 1 : (boxed(c) && c.stride) || (TYPES[p.type] || TYPES.data).stride);
    });
    // the flat route: one input gives the layout, the others have the same or are one item for all
    let big = -1;
    for (let k = 0; k < inputs.length; k++) if (here[k] && !single(inputs[k].tree)) { big = k; break; }
    if (big < 0) big = plan.master;
    const B = inputs[big].tree;
    let flat = plan.master === big || single(inputs[plan.master].tree) && plan.n === B.branches && plan.paths.every((p, i) => p === B.path(i));
    if (flat) for (let k = 0; k < inputs.length && flat; k++) if (here[k] && k !== big && !single(inputs[k].tree) && inputs[k].tree.shape !== B.shape && !inputs[k].tree.shape.equals(B.shape)) flat = false;
    if (flat && plan.total === B.count) {
      const cols = inputs.map((q, k) => (!here[k] ? { v: null, one: false } : k !== big && single(q.tree) ? { v: q.tree.values, one: true } : { v: q.tree.values, one: false }));
      return wrap(def.run(cols, B.count, s), B.shape);
    }
    // laid out by the matching: every run's item of every input, in one column each
    const partial = inputs.some((q, k) => here[k] && plan.pick[k].some((b) => b < 0) && plan.pick[k].some((b) => b >= 0));
    const lay = (i0, i1) => {
      let total = 0;
      for (let i = i0; i < i1; i++) total += plan.runs[i];
      const cols = inputs.map((q, k) => {
        if (!here[k] || plan.pick[k][i0] < 0) return { v: null, one: false };
        const idx = new Uint32Array(total);
        for (let i = i0, j = 0; i < i1; i++) for (let r = 0; r < plan.runs[i]; r++) idx[j++] = itemAt(plan, inputs, k, i, r);
        return { v: pick(q.tree.values, idx, q.tree.stride), one: false };
      });
      return total ? def.run(cols, total, s) : null;
    };
    const shape = itemShape(plan);
    if (!partial) { const out = lay(0, plan.n); return out ? wrap(out, shape) : def.outputs.map(() => new Tree([], shape)); }
    const parts = [];
    for (let i = 0; i < plan.n; i++) { const o = lay(i, i + 1); if (o) parts.push(o); }
    if (!parts.length) return def.outputs.map(() => new Tree([], shape));
    return wrap(def.outputs.map((_, o) => ({ values: join(parts.map((p) => bare(p[o]))), stride: boxed(parts[0][o]) ? parts[0][o].stride : 0 })), shape);
  }

  /* The `each` form: the kernel once a run, on plain values. An item is a number, a text, or (a point, a plane,
     a colour) its numbers; a curve is a batch of one path; a list is an array of items. What comes back is put
     together again by what it is: paths into one batch, items of several numbers into one column. A run that
     throws gives nothing for that run (Grasshopper: a null item) and the node warns. An output marked `tree`
     gives a list of lists: a branch each, under the run's path. */
  _each(s, inputs, plan) {
    const def = s.def, vals = def.outputs.map(() => []), counts = def.outputs.map(() => []), subs = def.outputs.map(() => []);
    /* A boolean into a port that takes anything is true or false, not 1 or 0 (a port of a type gets its type's numbers). */
    const truth = inputs.map((q, k) => !!q && !!q.tree && !def.inputs[k].type && q.tree.stride === 1 && q.tree.values instanceof Uint8Array);
    const itemOf = (t, at, k) => {
      const v = t.values, st = t.stride;
      if (isPaths(v)) return gather(v, [at]);
      return st === 1 ? (truth[k] ? !!v[at] : v[at]) : v.subarray ? v.subarray(at * st, at * st + st) : v.slice(at * st, at * st + st);
    };
    const listOf = (t, b, at) => {
      const a = t.shape.offsets[b], e = t.shape.offsets[b + 1];
      if (t.stride === 1 && !isPaths(t.values)) return truth[at] ? Array.from(t.values.subarray(a, e), Boolean) : t.values.slice(a, e);
      const out = new Array(e - a);
      for (let k = a; k < e; k++) out[k - a] = itemOf(t, k, at);
      return out;
    };
    for (let i = 0; i < plan.n; i++) for (let r = 0; r < plan.runs[i]; r++) {
      const args = inputs.map((q, k) => {
        const b = plan.pick[k][i];
        if (b < 0) return undefined;
        return q.access === "list" ? listOf(q.tree, b, k) : itemOf(q.tree, itemAt(plan, inputs, k, i, r), k);
      });
      let out;
      try { out = def.run(args, s); } catch (e) { out = []; s.status = "error"; s.message = String(e && e.message ? e.message : e); }
      def.outputs.forEach((p, o) => {
        if (p.tree) { const ls = out[o] || []; subs[o].push(ls.length); for (const l of ls) { counts[o].push(l.length); for (const v of l) vals[o].push(v); } }
        else if (p.list) { const l = out[o] || []; counts[o].push(l.length); for (const v of l) vals[o].push(v); }
        else vals[o].push(out[o] === undefined ? null : out[o]);
      });
    }
    const one = itemShape(plan);
    return def.outputs.map((p, o) => {
      let shape = p.list ? listShape(plan, counts[o]) : one;
      if (p.tree) {                                                   // a run's lists: branches {run's path; k}
        const runs = listShape(plan, subs[o]), paths = [], off = [0];
        let c = 0, at = 0;
        for (let b = 0; b < runs.paths.length; b++) for (let k = 0, m = runs.size(b); k < m; k++) {
          const q = runs.paths[b];                                    // p.last: the run's index takes the place of its path's last number ({0} -> {i;k}, as Grasshopper's contours)
          at += counts[o][c++]; paths.push((p.last && plan.anyItem && q.length > 1 ? q.slice(0, -2).concat(q[q.length - 1]) : q).concat(k)); off.push(at);
        }
        shape = new Shape(paths, Uint32Array.from(off));
      }
      const T = TYPES[p.type] || TYPES.data, all = vals[o], first = all.find((v) => v !== null && v !== undefined);
      if (isPaths(first)) {
        const none = new first.constructor(new Float32Array(0), Uint32Array.of(0, 0));      // nothing, among curves: a path without points
        return new Tree(all.length === 1 ? first : concat(all.map((v) => (isPaths(v) ? v : none))), shape, 1);
      }
      if (first !== undefined && typeof first === "object" && typeof first.length === "number" && !(Array.isArray(first) && T.stride === 1 && !T.column && p.type)) {
        const st = T.stride > 1 ? T.stride : first.length, C = T.column || (ArrayBuffer.isView(first) ? first.constructor : Float64Array), col = new C(all.length * st);
        if (C !== Uint8Array) col.fill(NaN);
        all.forEach((v, k) => { if (v !== null && v !== undefined) col.set(v, k * st); });
        return new Tree(col, shape, st);
      }
      if (T.column && T.stride > 1) return new Tree(new T.column(all.length * T.stride).fill(T.column === Uint8Array ? 0 : NaN), shape, T.stride);   // nothing at all
      if (T.column) return new Tree(T.column.from(all, (v) => (v === null || v === undefined ? NaN : v)), shape, T.stride);
      if (all.length && all.every((v) => typeof v === "boolean")) return new Tree(Uint8Array.from(all, Number), shape, 1);      // booleans: a column of them
      return new Tree(all.length && all.every((v) => typeof v === "number") ? Float64Array.from(all) : all, shape, 1);
    });
  }

  /** A node's output tree (null: nothing). */
  output(id, nick) {
    const s = this.nodes.get(id);
    if (!s || !s.outputs || !s.def) return null;
    return s.outputs[nick === undefined ? 0 : s.def.outputs.findIndex((p) => p.nick === nick)] || null;
  }
  /** What the page shows of a node: { status: "ok" | "warning" | "error" | "new", message, ms, counts }. */
  state(id) {
    const s = this.nodes.get(id);
    return s ? { status: s.status, message: s.message, ms: s.ms, counts: s.outputs ? s.outputs.map((t) => (t ? t.count : 0)) : [] } : null;
  }
}
