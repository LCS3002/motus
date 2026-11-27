/* motus · Nodes: the definition's file (runs/_graphs/<name>.motus-graph.json; plans/node_editor/00_README.md,
   "A definition"). Read, checked, written; and every change to it as a small operation that gives back the
   operation that undoes it. A definition is never changed in place: an edit gives a new one that shares
   what did not change. It holds no tracks and no people data: sources are named by run and pass.
   Readers keep the keys they do not know. */

export const FORMAT = "motus-graph", VERSION = 1;
const FLAGS = ["flatten", "graft", "simplify", "reverse", "per_point", "degrees"];

export const empty = (name = "") => ({ format: FORMAT, version: VERSION, name, site: "", nodes: [], wires: [], groups: [], canvas: { pan: [0, 0], zoom: 1 }, view: {} });

/** Older files brought to this version (there is one version so far). */
function upgrade(d) {
  if (d.version > VERSION) throw new Error(`this definition is from a newer motus (version ${d.version})`);
  return { ...d, version: VERSION };
}
const pair = (v) => Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === "string");
/** A parsed file made sound: { doc, problems: [text] }. What cannot be kept is left out and said. Throws if it is no definition at all. */
export function check(raw) {
  if (!raw || typeof raw !== "object" || raw.format !== FORMAT) throw new Error("this is not a motus definition");
  const d = upgrade(raw), problems = [], ids = new Set(), nodes = [];
  for (const n of Array.isArray(d.nodes) ? d.nodes : []) {
    if (!n || typeof n.id !== "string" || typeof n.type !== "string") { problems.push("a node without an id or a type was left out"); continue; }
    if (ids.has(n.id)) { problems.push(`two nodes are called ${n.id}: the second was left out`); continue; }
    ids.add(n.id);
    const pos = Array.isArray(n.pos) && n.pos.length === 2 && n.pos.every(Number.isFinite) ? n.pos : [0, 0];
    nodes.push({ ...n, pos, inputs: n.inputs && typeof n.inputs === "object" ? n.inputs : {}, params: n.params && typeof n.params === "object" ? n.params : {} });
  }
  const seen = new Set(), wires = [];
  for (const w of Array.isArray(d.wires) ? d.wires : []) {
    if (!w || !pair(w.from) || !pair(w.to) || !ids.has(w.from[0]) || !ids.has(w.to[0])) { problems.push("a wire to a node that is not there was left out"); continue; }
    const k = w.from.join("\u0000") + "\u0001" + w.to.join("\u0000");
    if (seen.has(k)) continue;
    seen.add(k); wires.push(w);
  }
  const groups = (Array.isArray(d.groups) ? d.groups : []).filter((g) => g && Array.isArray(g.nodes)).map((g) => ({ ...g, nodes: g.nodes.filter((id) => ids.has(id)) }));
  const c = d.canvas || {};
  const canvas = { ...c, pan: Array.isArray(c.pan) && c.pan.length === 2 && c.pan.every(Number.isFinite) ? c.pan : [0, 0], zoom: Number.isFinite(c.zoom) && c.zoom > 0 ? c.zoom : 1 };
  return { doc: { ...d, name: typeof d.name === "string" ? d.name : "", site: typeof d.site === "string" ? d.site : "", nodes, wires, groups, canvas, view: d.view && typeof d.view === "object" ? d.view : {} }, problems };
}
export function read(text) {
  let raw;
  try { raw = JSON.parse(text); } catch { throw new Error("this file is not a definition: it is not JSON"); }
  return check(raw);
}
/** The file's text: the same definition gives the same text. Typed columns and trees cannot be in a file. */
export function write(doc) {
  return JSON.stringify(doc, (k, v) => {
    if (ArrayBuffer.isView(v) || (v && typeof v === "object" && v.constructor && !["Object", "Array"].includes(v.constructor.name))) throw new Error("a definition holds values, not data: " + k);
    return v;
  }, 1) + "\n";
}
/** An id no node has yet. */
export function freshId(doc) { const ids = new Set(doc.nodes.map((n) => n.id)); let k = doc.nodes.length + 1; while (ids.has("n" + k)) k++; return "n" + k; }

const same = (a, b) => a.from[0] === b.from[0] && a.from[1] === b.from[1] && a.to[0] === b.to[0] && a.to[1] === b.to[1];
const nodeOf = (doc, id) => { const n = doc.nodes.find((x) => x.id === id); if (!n) throw new Error("there is no node " + id); return n; };
const swap = (doc, id, f) => ({ ...doc, nodes: doc.nodes.map((n) => (n.id === id ? f(n) : n)) });

/**
 * One edit: -> { doc, undo } (undo: the operation that takes it back). The operations:
 *   { op: "add_node", node, at? }            { op: "remove_node", id }   (its wires go with it)
 *   { op: "move", id, pos }                  { op: "node", id, key, value }   (nick, preview, enabled, params ...)
 *   { op: "input", id, nick, key, value }    (value, expr, flatten, graft, simplify, reverse, per_point; undefined takes it away)
 *   { op: "add_wire", wire, at? }            { op: "remove_wire", wire }
 *   { op: "doc", key, value }                (name, site, canvas, view, groups)
 *   { op: "order", nodes: [ids] }            { op: "order", wires: [wire] }   (the same nodes or wires, in another order)
 *   { op: "batch", ops: [...] }              (one step for undo)
 */
export function apply(doc, e) {
  switch (e.op) {
    case "add_node": {
      if (doc.nodes.some((n) => n.id === e.node.id)) throw new Error("there is a node " + e.node.id + " already");
      const nodes = doc.nodes.slice(); nodes.splice(e.at === undefined ? nodes.length : e.at, 0, { pos: [0, 0], inputs: {}, params: {}, ...e.node });
      return { doc: { ...doc, nodes }, undo: { op: "remove_node", id: e.node.id } };
    }
    case "remove_node": {
      const at = doc.nodes.findIndex((n) => n.id === e.id);
      if (at < 0) throw new Error("there is no node " + e.id);
      const gone = doc.wires.map((w, i) => [w, i]).filter(([w]) => w.from[0] === e.id || w.to[0] === e.id);
      const groups = doc.groups.map((g) => (g.nodes.includes(e.id) ? { ...g, nodes: g.nodes.filter((id) => id !== e.id) } : g));
      const undo = { op: "batch", ops: [{ op: "add_node", node: doc.nodes[at], at }, ...gone.map(([w, i]) => ({ op: "add_wire", wire: w, at: i })), { op: "doc", key: "groups", value: doc.groups }] };
      return { doc: { ...doc, nodes: doc.nodes.filter((n) => n.id !== e.id), wires: doc.wires.filter((w) => w.from[0] !== e.id && w.to[0] !== e.id), groups }, undo };
    }
    case "move": { const n = nodeOf(doc, e.id); return { doc: swap(doc, e.id, (x) => ({ ...x, pos: e.pos })), undo: { op: "move", id: e.id, pos: n.pos } }; }
    case "node": {
      if (e.key === "id" || e.key === "type") throw new Error("a node keeps its id and its type");
      const n = nodeOf(doc, e.id);
      return { doc: swap(doc, e.id, (x) => { const y = { ...x }; if (e.value === undefined) delete y[e.key]; else y[e.key] = e.value; return y; }), undo: { op: "node", id: e.id, key: e.key, value: n[e.key] } };
    }
    case "input": {
      const n = nodeOf(doc, e.id), was = (n.inputs[e.nick] || {})[e.key];
      if (e.key !== "value" && e.key !== "expr" && !FLAGS.includes(e.key)) throw new Error("an input has no " + e.key);
      return { doc: swap(doc, e.id, (x) => { const cfg = { ...(x.inputs[e.nick] || {}) }; if (e.value === undefined) delete cfg[e.key]; else cfg[e.key] = e.value; const inputs = { ...x.inputs, [e.nick]: cfg }; if (!Object.keys(cfg).length) delete inputs[e.nick]; return { ...x, inputs }; }),
        undo: { op: "input", id: e.id, nick: e.nick, key: e.key, value: was } };
    }
    case "add_wire": {
      nodeOf(doc, e.wire.from[0]); nodeOf(doc, e.wire.to[0]);
      if (doc.wires.some((w) => same(w, e.wire))) return { doc, undo: { op: "batch", ops: [] } };
      const wires = doc.wires.slice(); wires.splice(e.at === undefined ? wires.length : e.at, 0, e.wire);
      return { doc: { ...doc, wires }, undo: { op: "remove_wire", wire: e.wire } };
    }
    case "remove_wire": {
      const at = doc.wires.findIndex((w) => same(w, e.wire));
      if (at < 0) return { doc, undo: { op: "batch", ops: [] } };
      return { doc: { ...doc, wires: doc.wires.filter((_, i) => i !== at) }, undo: { op: "add_wire", wire: doc.wires[at], at } };
    }
    case "doc": {
      if (["format", "version", "nodes", "wires"].includes(e.key)) throw new Error("not set this way: " + e.key);
      const d = { ...doc, [e.key]: e.value };
      if (e.value === undefined) delete d[e.key];
      return { doc: d, undo: { op: "doc", key: e.key, value: doc[e.key] } };
    }
    case "order": {
      if (e.nodes) {
        const by = new Map(doc.nodes.map((n) => [n.id, n]));
        if (e.nodes.length !== by.size || new Set(e.nodes).size !== by.size || !e.nodes.every((id) => by.has(id))) throw new Error("an order names every node once");
        return { doc: { ...doc, nodes: e.nodes.map((id) => by.get(id)) }, undo: { op: "order", nodes: doc.nodes.map((n) => n.id) } };
      }
      const left = doc.wires.slice(), wires = [];
      for (const w of e.wires || []) { const at = left.findIndex((x) => same(x, w)); if (at < 0) throw new Error("an order names every wire once"); wires.push(left.splice(at, 1)[0]); }
      if (left.length) throw new Error("an order names every wire once");
      return { doc: { ...doc, wires }, undo: { op: "order", wires: doc.wires } };
    }
    case "batch": {
      const undo = [];
      let d = doc;
      for (const o of e.ops) { const r = apply(d, o); d = r.doc; undo.unshift(r.undo); }
      return { doc: d, undo: { op: "batch", ops: undo } };
    }
    default: throw new Error("no such edit: " + e.op);
  }
}

const text = (v) => (v === undefined ? "" : JSON.stringify(v));
/**
 * The edit that makes definition `a` into `b`: one batch (no ops: they are the same), so a page that changes its
 * own picture of the definition can hand History what changed since the last time, as a step that undoes.
 * Nodes are the same node by their id, wires by their ends. After apply(a, diff(a, b)) the nodes, wires, groups
 * and every other key read as b's, in b's order.
 */
export function diff(a, b) {
  const ops = [];
  let d = a;
  const push = (e) => { ops.push(e); d = apply(d, e).doc; };
  const inB = new Map(b.nodes.map((n) => [n.id, n]));
  for (const w of a.wires) if (!b.wires.some((x) => same(x, w))) push({ op: "remove_wire", wire: w });
  for (const n of a.nodes) { const m = inB.get(n.id); if (!m || m.type !== n.type) push({ op: "remove_node", id: n.id }); }
  const have = new Map(d.nodes.map((n) => [n.id, n]));
  for (const n of b.nodes) {
    const was = have.get(n.id);
    if (!was) { push({ op: "add_node", node: n }); continue; }
    if (was === n || text(was) === text(n)) continue;
    if (text(was.pos) !== text(n.pos)) push({ op: "move", id: n.id, pos: n.pos });
    for (const k of new Set([...Object.keys(was), ...Object.keys(n)])) {
      if (k === "id" || k === "type" || k === "pos" || text(was[k]) === text(n[k])) continue;
      const x = was.inputs || {}, y = n.inputs || {}, nicks = new Set([...Object.keys(x), ...Object.keys(y)]);
      const fine = k === "inputs" && [...nicks].every((q) => Object.keys({ ...x[q], ...y[q] }).every((f) => f === "value" || f === "expr" || FLAGS.includes(f)));
      if (!fine) { push({ op: "node", id: n.id, key: k, value: n[k] }); continue; }
      for (const q of nicks) for (const f of Object.keys({ ...x[q], ...y[q] })) if (text((x[q] || {})[f]) !== text((y[q] || {})[f])) push({ op: "input", id: n.id, nick: q, key: f, value: (y[q] || {})[f] });
    }
  }
  if (d.nodes.some((n, i) => n.id !== b.nodes[i].id)) push({ op: "order", nodes: b.nodes.map((n) => n.id) });
  for (const w of b.wires) if (!d.wires.some((x) => same(x, w))) push({ op: "add_wire", wire: w });
  if (d.wires.some((w, i) => !same(w, b.wires[i]))) push({ op: "order", wires: b.wires });
  for (const k of new Set([...Object.keys(d), ...Object.keys(b)])) if (!["format", "version", "nodes", "wires"].includes(k) && text(d[k]) !== text(b[k])) push({ op: "doc", key: k, value: b[k] });
  return { op: "batch", ops };
}

/** Undo and redo over a definition. do(edit) -> the new definition; undo() / redo() -> it, or null when there is none. */
export class History {
  constructor(doc, limit = 200) { this.doc = doc; this.back = []; this.forward = []; this.limit = limit; }
  do(edit) { const r = apply(this.doc, edit); if (r.doc === this.doc) return this.doc; this.back.push(r.undo); if (this.back.length > this.limit) this.back.shift(); this.forward = []; return (this.doc = r.doc); }
  undo() { const e = this.back.pop(); if (!e) return null; const r = apply(this.doc, e); this.forward.push(r.undo); return (this.doc = r.doc); }
  redo() { const e = this.forward.pop(); if (!e) return null; const r = apply(this.doc, e); this.back.push(r.undo); return (this.doc = r.doc); }
}
