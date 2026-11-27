// The answer book: every case Rhino 8's Grasshopper solved (tests/gh_parity/fixtures, made by make_fixtures.py)
// solved again here by tree.js and match.js. The node bodies below are the test's own, as small as they can be:
// what is tested is the pairing of inputs and the output's paths.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { Tree, parsePath, flatten, graft, simplify, reverse, trim, shiftPaths, merge } from "../../groundtrack/desktop_web/graph/core/tree.js";
import { match, itemAt, itemShape, listShape } from "../../groundtrack/desktop_web/graph/core/match.js";

const DIR = new URL("../gh_parity/fixtures/", import.meta.url);
const item = (optional = false) => ({ access: "item", optional });
const list = () => ({ access: "list", optional: false });

function divide(c, n) {                                             // n equal lengths along a line or a polyline
  const pts = c.points || c, seg = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) { const d = Math.hypot(...pts[i].map((v, k) => v - pts[i - 1][k])); seg.push(d); total += d; }
  const out = [];
  for (let j = 0; j <= n; j++) {
    let want = (total * j) / n, i = 0;
    while (i < seg.length - 1 && want > seg[i]) want -= seg[i++];
    const t = seg[i] ? want / seg[i] : 0;
    out.push(pts[i].map((v, k) => v + (pts[i + 1][k] - v) * t));
  }
  return out;
}
const NODES = {
  "Addition": { inputs: [item(true), item(true)], out: "item", fn: (a) => a.filter((v) => v !== undefined).reduce((x, y) => x + y) },
  "Line": { inputs: [item(), item()], out: "item", fn: ([a, b]) => ({ type: "line", points: [a, b] }) },
  "Series": { inputs: [item(), item(), item()], out: "list", fn: ([s, n, c]) => Array.from({ length: c }, (_, j) => s + n * j) },
  "List Item": { inputs: [list(), item(), item(true)], out: "item", fn: ([l, i]) => l[((i % l.length) + l.length) % l.length] },
  "Mass Addition": { inputs: [list()], out: "item", fn: ([l]) => l.reduce((x, y) => x + y, 0) },
  "Reverse List": { inputs: [list()], out: "list", fn: ([l]) => l.slice().reverse() },
  "Cross Reference": { inputs: [list(), list()], out: "list", fn: ([a, b]) => b.flatMap(() => a) },
  "Divide Curve": { inputs: [item(), item(), item(true)], out: "list", fn: ([c, n]) => divide(c.points ? c : { points: c }, n) },
};
const TREES = {
  "Graft Tree": (t) => graft(t[0]), "Flatten Tree": (t) => flatten(t[0]), "Simplify Tree": (t) => simplify(t[0]),
  "Trim Tree": (t) => trim(t[0], t[1].values[0]), "Shift Paths": (t) => shiftPaths(t[0], t[1].values[0]), "Merge": (t) => merge(t),
};
const FLAGS = { graft, flatten, simplify, reverse };

function tree(spec) {
  if (!spec) return null;
  let t = Tree.from(Object.entries(spec.tree).map(([p, v]) => [parsePath(p), spec.type === "line" ? v.map((l) => ({ points: l })) : v]));
  for (const f of spec.flags || []) t = FLAGS[f](t);
  return t;
}
function run(def, trees) {
  const inputs = def.inputs.map((d, k) => ({ tree: trees[k] || null, ...d }));
  const plan = match(inputs);
  if (plan.fail !== undefined) return [];
  const vals = [], counts = [];
  for (let i = 0; i < plan.n; i++) for (let r = 0; r < plan.runs[i]; r++) {
    const out = def.fn(inputs.map((q, k) => {
      if (plan.pick[k][i] < 0) return undefined;
      return q.access === "item" ? q.tree.values[itemAt(plan, inputs, k, i, r)] : q.tree.branch(plan.pick[k][i]);
    }));
    if (def.out === "item") vals.push(out); else { counts.push(out.length); vals.push(...out); }
  }
  return new Tree(vals, def.out === "item" ? itemShape(plan) : listShape(plan, counts)).rows();
}
function same(a, b, where) {
  if (typeof a === "number" && typeof b === "number") return assert.ok(Math.abs(a - b) < 1e-6, `${where}: ${a} is not ${b}`);
  if (Array.isArray(b)) { assert.ok(Array.isArray(a) && a.length === b.length, `${where}: ${JSON.stringify(a)} is not ${JSON.stringify(b)}`); return b.forEach((v, i) => same(a[i], v, where + "/" + i)); }
  if (b && typeof b === "object") return same(a.points, b.points, where);
  assert.equal(a, b, where);
}

let cases = 0;
for (const file of readdirSync(DIR).filter((f) => f.endsWith(".json") && !f.startsWith("types") && !f.startsWith("auto_")).sort()) {
  const book = JSON.parse(readFileSync(new URL(file, DIR), "utf8"));
  test(`${file}: as Grasshopper ${book.info.rhino} answered`, () => {
    for (const c of book.cases) {
      assert.ok(!c.error, `${c.name}: the fixture holds an error: ${c.error}`);
      const trees = c.inputs.map(tree);
      const got = TREES[c.component] ? TREES[c.component](trees).rows() : run(NODES[c.component], trees);
      same(got, c.outputs[0].tree, c.name);
      cases++;
    }
  });
}
test("the answer book is not empty", () => assert.ok(cases >= 75, cases + " cases"));
