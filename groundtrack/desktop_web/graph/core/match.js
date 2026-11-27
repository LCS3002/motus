/* motus · Nodes: Grasshopper's data matching. Which branch of each input meets which, how the items inside
   meet, and what the output's paths are. Every rule here is what Rhino 8's Grasshopper answered
   (tests/gh_parity/fixtures/matching*.json, read by tests/graph/match.test.mjs), not what a text says:

   - Branches meet by order. A tree with fewer branches gives its last one again.
   - The output's paths come from the master: the input whose paths are the longest ({0;0} before {5}); of
     equals, the first input. Past the master's last branch, its last path counts on in its last index
     ({0;1}, then {0;2}, {0;3}).
   - Inside a meeting, item inputs meet by order and a shorter list gives its last item again (longest list).
     One meeting of items is a run.
   - An item input whose branch is empty: no run, and the output keeps that branch, empty.
     (Line, Series.) If the input may be left empty (Addition's), the empty branch counts as not there instead.
   - An output that is one item a run fills the branch. An output that is a list a run gets a branch of its own,
     the path with the run's number added ({0;0}, {0;1}), if the node has an item input; a node of list inputs
     only runs once a branch and its list keeps the path.
   - An input that must have data and has none: nothing is solved ("failed to collect data").
   plans/node_editor/02_core.md. */
import { Shape } from "./tree.js";

const depth = (t) => { let d = 0; for (const p of t.shape.paths) if (p.length > d) d = p.length; return d; };

/**
 * inputs: [{ tree, access: "item" | "list" | "tree", optional }] in the node's order (tree null: nothing wired or set).
 * Returns { fail } or the plan: { n, paths, pick, runs, total, anyItem, flat } where n is the number of meetings,
 * pick[k][i] the branch of input k in meeting i (-1: none), runs[i] the runs of meeting i.
 */
export function match(inputs) {
  let master = -1, best = -1, n = 0;
  for (let k = 0; k < inputs.length; k++) {
    const q = inputs[k], has = q.tree && q.tree.branches > 0;
    if (!has) { if (!q.optional) return { fail: k }; continue; }
    if (q.access === "tree") continue;                              // a tree input is taken whole: it meets nothing
    const d = depth(q.tree);
    if (d > best) { best = d; master = k; }
    if (q.tree.branches > n) n = q.tree.branches;
  }
  if (master < 0) {                                                 // tree inputs only (or none): one meeting, the node names its own paths
    return { n: 1, paths: [[0]], pick: inputs.map(() => new Int32Array([-1])), runs: new Uint32Array([1]), total: 1, anyItem: false, flat: false };
  }
  const m = inputs[master].tree, paths = new Array(n);
  for (let i = 0; i < n; i++) {
    if (i < m.branches) paths[i] = m.path(i);
    else { const p = m.path(m.branches - 1).slice(); p[p.length - 1] += i - m.branches + 1; paths[i] = p; }
  }
  const pick = inputs.map((q) => {
    const a = new Int32Array(n), b = q.tree ? q.tree.branches : 0;
    for (let i = 0; i < n; i++) a[i] = !b || q.access === "tree" ? -1 : Math.min(i, b - 1);
    return a;
  });
  const anyItem = inputs.some((q) => q.access === "item" && q.tree && q.tree.branches > 0);
  const runs = new Uint32Array(n);
  let total = 0;
  for (let i = 0; i < n; i++) {
    let r = 1;
    if (anyItem) {
      r = 0;
      for (let k = 0; k < inputs.length; k++) {
        if (inputs[k].access !== "item" || pick[k][i] < 0) continue;
        const s = inputs[k].tree.shape.size(pick[k][i]);
        if (s === 0) { if (inputs[k].optional) { pick[k][i] = -1; continue; } r = 0; break; }
        if (s > r) r = s;
      }
    }
    runs[i] = r; total += r;
  }
  /* The flat route: every item input has the master's own layout (the same paths: they come from the same
     geometry), so a node is one loop over whole columns, whatever the number of branches. */
  let flat = anyItem;
  for (const q of inputs) if (q.access === "item" && q.tree && q.tree.branches > 0 && q.tree.shape !== m.shape && !q.tree.shape.equals(m.shape)) { flat = false; break; }
  if (inputs.some((q) => q.access === "list" && q.tree && q.tree.branches > 0)) flat = false;
  return { n, paths, pick, runs, total, anyItem, flat, master };
}

/** Where in input k's column the item of meeting i, run r is (in items; multiply by the stride). */
export function itemAt(plan, inputs, k, i, r) {
  const sh = inputs[k].tree.shape, b = plan.pick[k][i], s = sh.size(b);
  return sh.offsets[b] + (r < s ? r : s - 1);
}

/** The shape of an output that is one item a run. */
export function itemShape(plan) {
  const off = new Uint32Array(plan.n + 1);
  for (let i = 0; i < plan.n; i++) off[i + 1] = off[i] + plan.runs[i];
  return new Shape(plan.paths, off);
}

/** The shape of an output that is a list a run; counts[j] is the length of the j-th run's list, in the plan's order. */
export function listShape(plan, counts) {
  const paths = [], off = [0];
  let j = 0, at = 0;
  for (let i = 0; i < plan.n; i++) {
    if (!plan.anyItem) { at += counts[j++]; paths.push(plan.paths[i]); off.push(at); continue; }
    if (plan.runs[i] === 0) { paths.push(plan.paths[i].concat(0)); off.push(at); continue; }      // the branch stays, empty
    for (let r = 0; r < plan.runs[i]; r++) { at += counts[j++]; paths.push(plan.paths[i].concat(r)); off.push(at); }
  }
  return new Shape(paths, off);
}
