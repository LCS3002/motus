/* motus · Nodes: what crosses between the solver's worker and the page (core/worker.js "solved", ui/graph.js).
   The page reads a wire's value as the engine's own tree, so the worker's trees are made again on the page:
   a Tree, its Shape, a batch of Paths and every column each have a number, and a thing is sent once. What the
   page already holds is named by its number alone, so a tree that did not change is the same object on the
   page as last time (the view and the canvas tell "changed" by that), and Move's output shares its data
   columns with its input there too.
   A column goes as a copy whose buffer is transferred: the worker keeps its own (its caches are keyed on them),
   and nothing is copied twice. What no node gives any more is listed as gone, and both sides forget it. */
import { Tree, Shape } from "./tree.js";
import { Paths, column } from "./paths.js";

/* a plain array (text, mixed data) as something a message can hold; a value with a kind (a mesh, an image, a view) as it is: the message copies it */
const plain = (a) => a.map((x) => (x === null || x === undefined || typeof x !== "object" ? x : Array.isArray(x) ? plain(x) : ArrayBuffer.isView(x) ? Array.from(x) : typeof x.kind === "string" ? x : String(x)));

export class Sender {
  constructor() { this.ids = new WeakMap(); this.next = 1; this.held = new Set(); }
  /** trees: [Tree | null] -> { refs: [number, 0 for nothing], made: [what the other side does not hold yet, parts first], gone: [numbers], transfer } */
  pack(trees) {
    const made = [], transfer = [], seen = new Set();
    const ref = (o, parts) => {                                     // parts(fresh): refers to its parts, and describes itself when it is new there
      let k = this.ids.get(o);
      if (!k) { k = this.next++; this.ids.set(o, k); }
      if (seen.has(k)) return k;
      seen.add(k);
      const fresh = !this.held.has(k), d = parts(fresh);
      if (fresh) { this.held.add(k); d.id = k; made.push(d); }
      return k;
    };
    const col = (a) => (a === null || a === undefined ? 0 : ref(a, (fresh) => {
      if (!fresh) return null;
      if (!ArrayBuffer.isView(a)) return { k: "a", a: plain(a) };
      const c = a.slice(); transfer.push(c.buffer);
      return { k: "c", a: c };
    }));
    const data = (o) => { const r = {}; for (const n of Object.keys(o || {})) r[n] = { kind: o[n].kind, names: o[n].names || null, v: col(o[n].values) }; return r; };
    const batch = (b) => ref(b, () => ({ k: "p", P: col(b.P), start: col(b.start), point: data(b.point), path: data(b.path), closed: col(b.closed), nurbs: b.nurbs || null, look: b.look || null }));
    const shape = (s) => ref(s, () => ({ k: "s", paths: s.paths, offsets: col(s.offsets) }));
    const tree = (t) => (t instanceof Tree ? ref(t, () => ({ k: "t", v: t.values instanceof Paths ? batch(t.values) : col(t.values), s: shape(t.shape), st: t.stride })) : 0);
    const refs = trees.map(tree), gone = [];
    for (const k of this.held) if (!seen.has(k)) { gone.push(k); this.held.delete(k); }
    return { refs, made, gone, transfer };
  }
}

export class Receiver {
  constructor() { this.objs = new Map(); }
  /** What Sender.pack gave, after the message: -> [Tree | null], the same objects as last time where they did not change. */
  take({ refs, made, gone }) {
    const o = this.objs;
    const get = (k) => { if (!k) return null; const v = o.get(k); if (v === undefined) throw new Error("the solver named something the page does not hold"); return v; };
    const data = (m) => { const r = {}; for (const n of Object.keys(m)) r[n] = column(m[n].kind, get(m[n].v), m[n].names); return Object.freeze(r); };
    for (const d of made) {
      if (d.k === "c" || d.k === "a") o.set(d.id, d.a);
      else if (d.k === "s") o.set(d.id, new Shape(d.paths, get(d.offsets)));
      else if (d.k === "p") o.set(d.id, new Paths(get(d.P), get(d.start), data(d.point), data(d.path), get(d.closed), d.nurbs, d.look ? Object.freeze(d.look) : null));
      else if (d.k === "t") o.set(d.id, new Tree(get(d.v), get(d.s), d.st));
    }
    const trees = refs.map(get);
    for (const k of gone) o.delete(k);
    return trees;
  }
}
