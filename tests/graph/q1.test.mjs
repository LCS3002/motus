/* Package q1: the surface morphs (nodes/morph2.js: Surface Morph, Map to Surface, Surface Box, Blend Box, Sporph, Splop,
   MorphToMesh, Mirror Surface) against what Rhino 8's Grasshopper answered (tests/gh_parity/fixtures/q1/q1_shapes.json:
   made from extra_cases_q1.py by make_fixtures.py, then moved into q1/). A point, a polyline's points and a mesh's
   vertices are compared one by one (within 1e-6 of their size); a twisted box Grasshopper does not write down: that
   there is one (its corners are compared through Box Morph, the cases of Surface Box and Blend Box asked of it).
   Known differences: tests/gh_parity/known_q1.json, with their reason; they must still differ.
   MOTUS_NODES=<text>: only the nodes whose key holds it; MOTUS_NODES_ALL=1: every failure in full. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { Solver } from "../../groundtrack/desktop_web/graph/core/solver.js";
import { Tree, Shape, parsePath, pathText } from "../../groundtrack/desktop_web/graph/core/tree.js";
import { define, ofGuid, ofKey } from "../../groundtrack/desktop_web/graph/core/registry.js";
import { TYPES } from "../../groundtrack/desktop_web/graph/core/types.js";
import { Paths } from "../../groundtrack/desktop_web/graph/core/paths.js";
import * as MS from "../../groundtrack/desktop_web/graph/core/mesh.js";
import "../../groundtrack/desktop_web/graph/nodes/index.js";
import { bsplineSurface } from "../../groundtrack/desktop_web/graph/nodes/surface2.js";
import { meshOf } from "./wave2_parity.mjs";

const FIXES = ["q1_shapes", "q1_more"].map((n) => new URL(`../gh_parity/fixtures/q1/${n}.json`, import.meta.url)).filter((u) => existsSync(u)), KNOWN_FILE = new URL("../gh_parity/known_q1.json", import.meta.url);
const KNOWN = existsSync(KNOWN_FILE) ? JSON.parse(readFileSync(KNOWN_FILE, "utf8")) : {}, ONLY = process.env.MOTUS_NODES || "", ALL = !!process.env.MOTUS_NODES_ALL;

for (const type of ["number", "integer", "boolean", "point", "vector", "plane", "domain", "domain2", "curve", "data"])
  define({ id: "test.q1." + type, name: "src " + type, nick: "src", tab: "Test", panel: "Test", form: "tree", inputs: [], outputs: [{ nick: "D", name: "Data", type }], run: (_, node) => [node.params.tree] });
define({ id: "test.q1.box", name: "src box", nick: "src", tab: "Test", panel: "Test", form: "tree", inputs: [], outputs: [{ nick: "D", name: "Data", type: "box" }], run: (_, node) => [node.params.tree] });

class NotBuilt extends Error {}
/** A case's input as nodes of the solver: a source node, or (type "node") another component fed the same way. */
function feed(spec, nodes, wires, to, prefix) {
  if (spec.type === "node") {
    const def = ofGuid(spec.component);
    if (!def) throw new NotBuilt(spec.component);
    const id = prefix + "n";
    nodes.push({ id, type: def.id, inputs: {}, params: {} });
    spec.inputs.forEach((s, k) => { if (s && def.inputs[k]) feed(s, nodes, wires, [id, def.inputs[k].nick], prefix + k); });
    wires.push({ from: [id, def.outputs[spec.out || 0].nick], to });
    return;
  }
  const kind = { polyline: "curve", line: "curve", srf: "data", mesh: "data" }[spec.type] || spec.type, rows = Object.entries(spec.tree).map(([p, v]) => [parsePath(p), v]);
  const shape = () => { const off = [0]; for (const r of rows) off.push(off[off.length - 1] + r[1].length); return new Shape(rows.map((r) => r[0]), Uint32Array.from(off)); };
  let tree;
  if (kind === "curve") {
    const P = [], start = [0];
    for (const [, items] of rows) for (const pl of items) { for (const p of pl) P.push(p[0], p[1], p[2]); start.push(P.length / 3); }
    tree = new Tree(new Paths(Float32Array.from(P), Uint32Array.from(start)), shape());
  } else if (kind === "data") tree = new Tree(rows.flatMap((r) => r[1].map((v) => (spec.type === "srf" ? bsplineSurface(v.pts, v.nu, v.deg[0], v.deg[1]) : meshOf(v)))), shape(), 1);
  else if (kind === "box") tree = new Tree(Float64Array.from(rows.flatMap((r) => r[1].flat())), shape(), 15);
  else { const T = TYPES[kind]; tree = Tree.from(rows.map(([p, v]) => [p, kind === "boolean" ? v.map(Number) : T.stride > 1 ? v.flat() : v]), T.stride, T.column || undefined); }
  nodes.push({ id: prefix, type: "test.q1." + kind, inputs: {}, params: { tree } });
  wires.push({ from: [prefix, "D"], to });
}

/* comparing */
const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
const near = (p, q) => dist(p, q) <= 1e-6 * Math.max(1, ...q.map(Math.abs));
function same(a, b) {
  if (b === null) return a === null || a === undefined || (Array.isArray(a) && a.every((x) => Number.isNaN(x)));
  if (b.type === "GH_TwistedBox") return !!a && a.length === 24 && a.every(Number.isFinite);
  if (b.type === "polyline") return !!a && a.type === "polyline" && a.points.length === b.points.length && a.points.every((p, i) => near(p, b.points[i]));
  if (b.type === "mesh") {
    if (!MS.isMesh(a) || MS.vertices(a) !== b.v.length) return false;
    for (let i = 0; i < b.v.length; i++) if (!near([a.P[3 * i], a.P[3 * i + 1], a.P[3 * i + 2]], b.v[i])) return false;
    return JSON.stringify(MS.faces(a)) === JSON.stringify(b.f);
  }
  if (Array.isArray(b) && b.length === 3 && typeof b[0] === "number") return !!a && a.length === 3 && near(a, b);
  return JSON.stringify(a) === JSON.stringify(b);
}
function items(t) {
  const v = t.values, s = t.stride, out = [];
  if (v instanceof Paths) { for (let i = 0; i < v.count; i++) { const pts = []; for (let j = v.start[i]; j < v.start[i + 1]; j++) pts.push([v.P[3 * j], v.P[3 * j + 1], v.P[3 * j + 2]]); out.push(pts.length ? { type: "polyline", points: pts } : null); } return out; }
  for (let i = 0; i < t.count; i++) {
    const a = s === 1 ? v[i] : Array.from(v.subarray ? v.subarray(i * s, i * s + s) : v.slice(i * s, i * s + s));
    out.push(a === undefined ? null : a);
  }
  return out;
}
function sliceOf(t, i) {
  const a = t.shape.offsets[i], b = t.shape.offsets[i + 1], v = t.values;
  if (v instanceof Paths) return a === 0 && b === v.count ? v : new Paths(v.P.slice(v.start[a] * 3, v.start[b] * 3), Uint32Array.from(v.start.slice(a, b + 1), (x) => x - v.start[a]));
  return v.slice(a * t.stride, b * t.stride);
}
const brief = (x) => JSON.stringify(x, (k, v) => (MS.isMesh(v) ? { v: Array.from({ length: MS.vertices(v) }, (_, i) => Array.from(v.P.slice(3 * i, 3 * i + 3), (q) => +q.toFixed(6))), f: MS.faces(v) } : ArrayBuffer.isView(v) ? Array.from(v) : typeof v === "number" ? +v.toFixed(6) : v));
/** What differs from Grasshopper's answer, as text ("" when nothing does); null when the node is not built. */
function differs(c) {
  const def = ofGuid(c.guid);
  if (!def) return null;
  const nodes = [{ id: "n", type: def.id, inputs: {}, params: {} }], wires = [];
  try { c.inputs.forEach((spec, k) => { if (spec && def.inputs[k]) feed(spec, nodes, wires, ["n", def.inputs[k].nick], "s" + k); }); } catch (e) { if (e instanceof NotBuilt) return null; throw e; }
  const s = new Solver();
  s.load({ nodes, wires }); s.solve();
  const st = s.state("n"), cut = ALL ? 6000 : 700;
  for (let o = 0; o < c.outputs.length; o++) {
    const want = c.outputs[o].tree.filter((r) => r[1].length && !r[1].every((x) => x === null)), t = s.nodes.get("n").outputs ? s.nodes.get("n").outputs[o] : null;
    const got = t ? t.shape.paths.map((p, i) => [pathText(p), items(new Tree(sliceOf(t, i), Shape.list(t.shape.size(i)), t.stride))]).filter((r) => r[1].length && !r[1].every((x) => x === null)) : [];
    const ok = got.length === want.length && got.every((r, i) => r[0] === want[i][0] && r[1].length === want[i][1].length && r[1].every((x, k) => same(x, want[i][1][k])));
    if (!ok) return `${c.outputs[o].nick}: ${brief(got).slice(0, cut)}\n      Grasshopper: ${brief(want).slice(0, cut)}${st.message ? "\n      (" + st.message + ")" : ""}`;
  }
  return "";
}

/* Surface Closest Point (surface2.js) past a surface's edges: Grasshopper's own nearest points are the middle of a point
   and its mirror in Mirror Surface with Frame off (q1 1 on S3, q1 5 on S4: points over, under and past every edge). */
test("q1: Surface Closest Point finds Grasshopper's nearest points, past the edges too", () => {
  const book = FIXES.flatMap((u) => JSON.parse(readFileSync(u, "utf8")).cases), def = ofKey("Surface/Analysis/Surface Closest Point");
  let n = 0;
  for (const name of ["Transform/Morph/Mirror Surface · q1 1", "Transform/Morph/Mirror Surface · q1 5"]) {
    const m = book.find((c) => c.name === name);
    if (!m || !def) continue;
    const pts = m.inputs[0].tree["{0}"], mids = m.outputs[0].tree[0][1].map((q, i) => q.map((x, k) => (x + pts[i][k]) / 2));
    const d = differs({ guid: def.guid, inputs: [m.inputs[0], m.inputs[1]], outputs: [{ nick: "P", tree: [["{0}", mids]] }] });
    assert.equal(d, "", name + ": " + d);
    n += mids.length;
  }
  assert.ok(n > 0);
});

test("q1: the surface morphs as Grasshopper answered", () => {
  const book = { cases: FIXES.flatMap((u) => JSON.parse(readFileSync(u, "utf8")).cases) }, bad = [], stale = [], nodes = new Set(), built = new Set();
  let pass = 0, known = 0;
  for (const c of book.cases) {
    if (c.error || (ONLY && !String(c.key).includes(ONLY))) continue;
    nodes.add(c.key);
    let d;
    try { d = differs(c); } catch (e) { d = "threw: " + (e.stack || e.message).split("\n").slice(0, 3).join(" | "); }
    if (d === null) continue;
    built.add(c.key);
    if (KNOWN[c.name]) { known++; if (!d) stale.push(c.name); continue; }
    if (d) bad.push(`${c.name}\n      ${d}`); else pass++;
  }
  console.log(`q1: nodes with Grasshopper's answers: ${nodes.size}, built: ${built.size}, cases agreeing: ${pass}, differing: ${bad.length}, known differences: ${known}`);
  const show = ALL ? bad : bad.slice(0, 12);
  assert.ok(!bad.length, `${bad.length} cases differ from Grasshopper:\n  - ${show.join("\n  - ")}${bad.length > show.length ? `\n  … ${bad.length - show.length} more (MOTUS_NODES_ALL=1)` : ""}`);
  assert.ok(!stale.length, "known_q1.json lists cases that now agree: " + stale.join("; "));
});
