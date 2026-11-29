/* motus · Nodes: the solver behind messages (plans/node_editor/00_README.md, "Page ↔ solver"). In the app this
   file is a module worker; in node the same Session is used directly (tests).
   To the solver:  { type: "doc", doc }                       a whole definition
                   { type: "set", id, nick, value, seq, drag } one value; while drag is true the view gets a draft
                   { type: "data", id, nick, value, seq }      as set, for what a source loaded (a batch of paths)
                   { type: "show", ids }                       the nodes whose outputs are drawn
                   { type: "read", id, nick, from, count, tag } rows of an output, for a panel or the inspector
                   { type: "pass", pass, info }                the saved pass the page has open (its arrays: nodes/motus.js passFromPage)
                   { type: "more", key, value }                what a node asked for and the page loaded (nodes/motus.js setMore)
                   { type: "solve", seq, doc }                 the page's own way (ui/graph.js): a whole definition, and every
                                                               node's trees back
   To the page:    { type: "state", seq, nodes: { id: { status, message, ms, counts } }, ms }
                   { type: "display", seq, draft, lines, points, box }       (buffers transferred)
                   { type: "rows", tag, total, branches, rows: [[path, [items]]] }
                   { type: "solved", seq, ms, nodes: [[id, { status, message, ms, outs, args, need }]], refs, made, gone }
                                                               the trees of every node's outputs, then of its inputs, in the
                                                               nodes' order, as core/carry.js sends them (a thing once); need:
                                                               the keys a node asked for that are not here yet
                   { type: "error", message }
   The newest value wins: values that arrive while a solve waits replace each other, and only the last is solved. */
import { Solver } from "./solver.js";
import { display } from "./display.js";
import { pathText } from "./tree.js";
import { numberText } from "./types.js";
import { Paths } from "./paths.js";
import { Sender } from "./carry.js";
import "../nodes/index.js";
import { setPass, passFromPage, setMore } from "../nodes/motus.js";

const SLICE = 8;            // ms of solving before the messages that wait are let in
const now = () => performance.now();

export class Session {
  /** post(message, transfer): how answers leave. later(f): how a solve is put off until the waiting messages are in. */
  constructor(post, later = (f) => setTimeout(f, 0)) {
    this.post = post; this.later = later; this.solver = new Solver();
    this.pending = new Map(); this.shown = []; this.seq = 0; this.drag = false; this.waiting = false; this.dirtyShow = false;
    this.want = null; this.running = false; this.sender = new Sender();
  }
  receive(m) {
    try {
      if (m.type === "doc") { this.solver.load(m.doc); this.pending.clear(); this._soon(); }
      else if (m.type === "set" || m.type === "data") { this.pending.set(m.id + "\u0000" + m.nick, m); if (m.seq > this.seq) this.seq = m.seq; this.drag = !!m.drag; this._soon(); }
      else if (m.type === "show") { this.shown = m.ids.slice(); this.dirtyShow = true; this._soon(); }
      else if (m.type === "read") this._rows(m);
      else if (m.type === "pass") { const pass = passFromPage(m.pass); pass.info = m.info || null; setPass(pass); }
      else if (m.type === "more") setMore(m.key, m.value);
      else if (m.type === "solve") { this.want = m; this._soon(); }
    } catch (e) { this.post({ type: "error", message: String(e && e.message ? e.message : e) }); }
  }
  _soon() { if (this.waiting) return; this.waiting = true; this.later(() => { this.waiting = false; if (this.want || this.running) this.answer(); else this.flush(); }); }
  /** The page's own way: the newest definition asked for, solved, and every node's state and trees sent back.
      It solves SLICE ms at a time: between two slices the messages that wait are let in, and a newer definition
      takes over from there (what is solved and still holds stays solved; the older one is not answered). */
  async answer() {
    if (this.running) return;                                       // the loop below takes this.want
    this.running = true;
    try {
      let m = null, ms = 0;
      for (;;) {
        if (this.want) { m = this.want; this.want = null; this.solver.load(m.doc); ms = 0; }
        const t = now(), r = this.solver.solve({ stop: () => now() - t > SLICE });
        ms += now() - t;
        if (r.done && !this.want) break;
        await new Promise((ok) => this.later(ok));
      }
      const nodes = [], trees = [];
      for (const [id, s] of this.solver.nodes) {
        const outs = s.def ? s.def.outputs.map((_, o) => (s.outputs && s.outputs[o]) || null) : [], args = s.def ? s.def.inputs.map((_, k) => (s.memo[k] ? s.memo[k].tree : null)) : [];
        nodes.push([id, { status: s.status, message: s.message, ms: s.ms, outs: outs.length, args: args.length, ...(s.need && s.need.length ? { need: s.need.slice() } : {}) }]);
        for (const t of outs) trees.push(t);
        for (const t of args) trees.push(t);
      }
      const p = this.sender.pack(trees);
      this.post({ type: "solved", seq: m.seq, ms, nodes, refs: p.refs, made: p.made, gone: p.gone }, p.transfer);
    } catch (e) { this.sender = new Sender(); this.post({ type: "error", message: String(e && e.message ? e.message : e) }); }
    finally { this.running = false; }
  }
  /** Solves with everything that has arrived, and answers. */
  flush() {
    try {
      for (const m of this.pending.values()) this.solver.set(m.id, m.nick, m.value);
      this.pending.clear();
      const t0 = performance.now(), r = this.solver.solve(), nodes = {};
      for (const id of this.solver.nodes.keys()) nodes[id] = this.solver.state(id);
      this.post({ type: "state", seq: this.seq, nodes, ms: performance.now() - t0 });
      if (r.solved.some((id) => this.shown.includes(id)) || this.dirtyShow) {
        this.dirtyShow = false;
        const trees = this.shown.flatMap((id) => { const s = this.solver.nodes.get(id); return s && s.outputs ? s.outputs : []; });
        const d = display(trees, { draft: this.drag ? this._draft(trees) : 1 });
        this.post({ type: "display", seq: this.seq, draft: d.draft > 1, lines: d.lines, points: d.points, box: d.box }, d.transfer);
      }
    } catch (e) { this.post({ type: "error", message: String(e && e.message ? e.message : e) }); }
  }
  _draft(trees) {                                                   // while dragging: no more than about 150 000 points drawn
    let n = 0;
    for (const t of trees) if (t && t.values instanceof Paths) n += t.values.points;
    return Math.max(1, Math.ceil(n / 150000));
  }
  _rows(m) {
    const t = this.solver.output(m.id, m.nick);
    if (!t) return this.post({ type: "rows", tag: m.tag, total: 0, branches: 0, rows: [] });
    const from = m.from || 0, count = m.count || 100, rows = [];
    const text = (j) => {
      if (t.values instanceof Paths) return `Path (${t.values.size(j)} points)`;
      if (t.stride === 1) { const v = t.values[j]; return typeof v === "number" ? (Number.isInteger(v) && !(t.values instanceof Float64Array) ? String(v) : numberText(v)) : String(v); }
      return "{" + Array.from(t.values.slice(j * t.stride, j * t.stride + t.stride), numberText).join(", ") + "}";
    };
    for (let b = 0; b < t.branches; b++) {
      const a = t.shape.offsets[b], e = t.shape.offsets[b + 1];
      if (e <= from || a >= from + count) continue;
      const items = [];
      for (let j = Math.max(a, from); j < Math.min(e, from + count); j++) items.push(text(j));
      rows.push([pathText(t.path(b)), items]);
    }
    this.post({ type: "rows", tag: m.tag, total: t.count, branches: t.branches, rows });
  }
}

// as a worker
if (typeof self !== "undefined" && typeof self.postMessage === "function" && typeof window === "undefined") {
  /* putting a solve off: a message to itself, which waits its turn behind the page's messages (a timer would be held back 4 ms) */
  const ch = new MessageChannel(), queue = [];
  ch.port1.onmessage = () => queue.shift()();
  const session = new Session((m, transfer) => self.postMessage(m, transfer || []), (f) => { queue.push(f); ch.port2.postMessage(0); });
  self.onmessage = (e) => session.receive(e.data);
}
