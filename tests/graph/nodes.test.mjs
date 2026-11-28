/* Every node the engine has, against what Rhino 8's Grasshopper answered for it (tests/gh_parity/fixtures/auto_*.json,
   made by auto_cases.py + make_fixtures.py): the same inputs wired in, every output compared, paths and values.
   A node the engine does not have yet is counted, not failed. A case where the engine knowingly differs is in
   tests/gh_parity/known.json with its reason, and must still differ (else the entry is stale).
   A curve that is not a polyline (an arc, a circle, a free curve) is a polyline here, sampled on the true curve:
   Grasshopper's answer for it is its NURBS form, and the engine's agrees when its ends are Grasshopper's, every
   one of its points lies on Grasshopper's curve and the two lengths are within 1 %.
   MOTUS_NODES=<text>: only the nodes whose key holds it; MOTUS_NODES_ALL=1: print every failure in full. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { Solver } from "../../groundtrack/desktop_web/graph/core/solver.js";
import { Tree, Shape, parsePath, pathText } from "../../groundtrack/desktop_web/graph/core/tree.js";
import { define, ofGuid } from "../../groundtrack/desktop_web/graph/core/registry.js";
import { TYPES } from "../../groundtrack/desktop_web/graph/core/types.js";
import { Paths } from "../../groundtrack/desktop_web/graph/core/paths.js";
import "../../groundtrack/desktop_web/graph/nodes/index.js";
import { arcPts, nurbsPts, clampedKnots } from "../../groundtrack/desktop_web/graph/nodes/curve.js";
import { fromFaces } from "../../groundtrack/desktop_web/graph/core/mesh.js";
import { fromGH, toGH } from "../../groundtrack/desktop_web/graph/nodes/maths2.js";      // complex, time, matrix, group, box: as a fixture writes them and back

const DIR = new URL("../gh_parity/fixtures/", import.meta.url), KNOWN_FILE = new URL("../gh_parity/known.json", import.meta.url);
const KNOWN = existsSync(KNOWN_FILE) ? JSON.parse(readFileSync(KNOWN_FILE, "utf8")) : {};
for (const f of readdirSync(new URL("../gh_parity/", import.meta.url)).filter((f) => /^known_.+\.json$/.test(f))) Object.assign(KNOWN, JSON.parse(readFileSync(new URL("../gh_parity/" + f, import.meta.url), "utf8")));   // a file a work package
const ONLY = process.env.MOTUS_NODES || "";

/* a case's input as a source node: what a Grasshopper parameter of that type gives */
const SRC = { polyline: "curve", line: "curve", arc: "curve", circle: "curve", nurbs: "curve" };
/* inputs that are not polylines, as the engine holds them: [plane, radius, from, to], [plane, radius], [degree, points] */
const SAMPLED = {
  arc: (v) => arcPts(v[0], v[1], v[2], v[3]),
  circle: (v) => arcPts(v[0], v[1], 0, 2 * Math.PI),
  nurbs: (v) => nurbsPts({ degree: v[0], cp: v[1].flat(), weights: null, knots: clampedKnots(v[1].length, v[0]) }).pts,
};
for (const type of ["number", "integer", "boolean", "text", "point", "vector", "plane", "domain", "colour", "curve", "path", "transform", "mesh", "domain2", "box", "complex", "time", "matrix", "group"])
  define({ id: "test.src." + type, name: "src " + type, nick: "src", tab: "Test", panel: "Test", form: "tree", inputs: [], outputs: [{ nick: "D", name: "Data", type }], run: (_, node) => [node.params.tree] });

function polylines(rows) {                                          // [[path, [polyline, ...]]] -> a tree of paths
  const P = [], start = [0], offsets = [0];
  for (const [, items] of rows) { for (const pl of items) { for (const p of pl) P.push(p[0], p[1], p[2]); start.push(P.length / 3); } offsets.push(start.length - 1); }
  return new Tree(new Paths(Float32Array.from(P), Uint32Array.from(start)), new Shape(rows.map((r) => r[0]), Uint32Array.from(offsets)));
}
function given(spec) {
  const type = SRC[spec.type] || spec.type, rows = Object.entries(spec.tree).map(([p, v]) => [parsePath(p), v]);
  if (type === "curve") return { type, tree: polylines(SAMPLED[spec.type] ? rows.map(([p, v]) => [p, v.map(SAMPLED[spec.type])]) : rows) };
  if (type === "path") return { type, tree: Tree.from(rows.map(([p, v]) => [p, v.map(parsePath)])) };
  if (type === "mesh") return { type, tree: Tree.from(rows.map(([p, v]) => [p, v.map((m) => fromFaces(Float32Array.from(m.v.flat()), m.f))])) };      // { v, f } as a case writes it
  if (fromGH(type, null) !== undefined) return { type, tree: Tree.from(rows.map(([p, v]) => [p, v.map((x) => fromGH(type, x))])) };
  const T = TYPES[type];
  return { type, tree: Tree.from(rows.map(([p, v]) => [p, type === "boolean" ? v.map(Number) : T.stride > 1 ? v.flat() : v]), T.stride, T.column || undefined) };
}

/* an output's items as the fixture writes them */
const r9 = (x) => (Number.isFinite(x) ? x : String(x).replace("Infinity", "inf").replace("NaN", "nan"));
function items(t, type) {
  if (!t) return null;
  const v = t.values, s = t.stride, out = [];
  if (v instanceof Paths) { for (let i = 0; i < v.count; i++) { const pts = []; for (let j = v.start[i]; j < v.start[i + 1]; j++) pts.push([v.P[3 * j], v.P[3 * j + 1], v.P[3 * j + 2]]); out.push({ type: "polyline", points: pts }); } return out; }
  for (let i = 0; i < t.count; i++) {
    const a = s === 1 ? v[i] : Array.from(ArrayBuffer.isView(v) ? v.subarray(i * s, i * s + s) : v.slice(i * s, i * s + s));
    if (a === null || a === undefined) out.push(null);
    else if (type === "boolean" || (v instanceof Uint8Array && s === 1)) out.push(!!a);
    else if (s === 1 && toGH(a) !== undefined) out.push(toGH(a));
    else if (s === 1) out.push(typeof a === "number" ? r9(a) : Array.isArray(a) ? pathText(a) : a);
    else if (s === 2) out.push({ type: "domain", t: a.map(r9) });
    else if (s === 3) out.push(a.map(r9));
    else if (s === 4 && v instanceof Uint8Array) out.push({ type: "colour", rgba: a });
    else if (s === 4) out.push({ type: "domain2", t: a.map(r9) });
    else if (s === 16) out.push({ type: "transform", m: a.map(r9) });
    else if (s === 9) out.push({ type: "plane", o: a.slice(0, 3).map(r9), x: a.slice(3, 6).map(r9), y: a.slice(6, 9).map(r9) });
    else out.push(a);
  }
  return out;
}
const nothing = (a) => a === "nan" || a === null || (Array.isArray(a) && a.every(nothing)) || (a && typeof a === "object" && !Array.isArray(a) && Object.entries(a).every(([k, v]) => k === "type" || nothing(v)));
/* Grasshopper's curve as a fine polyline: its NURBS form evaluated (Rhino writes the knots without the two outer ones) */
function fine(nb) {
  const nc = { degree: nb.degree, cp: nb.points.flatMap((p) => p.slice(0, 3)), weights: nb.points.map((p) => p[3]), knots: [nb.knots[0], ...nb.knots, nb.knots[nb.knots.length - 1]] };
  return nurbsPts(nc, 1e-6).pts;
}
function onCurve(pts, nb) {
  if (!pts.length) return false;
  const f = fine(nb), d = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  let size = 1;
  for (const q of f) size = Math.max(size, Math.abs(q[0]), Math.abs(q[1]), Math.abs(q[2]));
  const tol = 2e-4 * size;
  if (d(pts[0], f[0]) > tol || d(pts[pts.length - 1], f[f.length - 1]) > tol) return false;
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += d(pts[i], pts[i - 1]);
  if (Math.abs(L - nb.length) > 0.01 * Math.max(nb.length, 1e-9)) return false;
  for (const p of pts) {
    let best = Infinity;
    for (let i = 0; i < f.length - 1 && best > tol; i++) {
      const a = f[i], b = f[i + 1], ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2];
      const t = l2 > 0 ? Math.min(1, Math.max(0, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / l2)) : 0;
      best = Math.min(best, d(p, [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t]));
    }
    if (best > tol) return false;
  }
  return true;
}
function close(a, b) {
  if (a && b && a.type === "polyline" && b.type === "nurbs") return onCurve(a.points, b);
  if (b === null && nothing(a)) return true;
  if (Array.isArray(a) && b === null && a.length && a.every((x) => x === "nan")) return true;     // nothing, in a column of points                       // nothing, in a column of numbers
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
  if (typeof a === "string" && typeof b === "string") return a.toLowerCase() === b.toLowerCase() || a === b;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => close(x, b[i]));
  if (a && b && typeof a === "object" && typeof b === "object") { const ka = Object.keys(a), kb = Object.keys(b); return ka.length === kb.length && kb.every((k) => close(a[k], b[k])); }
  return a === b;
}
/** What differs between the engine's answer and Grasshopper's, as text; "" when nothing does. */
function differs(c, def) {
  const nodes = [{ id: "n", type: def.id, inputs: {}, params: c.set && c.set.Expression !== undefined ? { expression: c.set.Expression } : c.lexers ? { text: c.lexers.map((l) => l.join(" -> ")).join("\n") } : {} }], wires = [];      // Expression: its text is the component's own
  c.inputs.forEach((spec, k) => {
    if (!spec || !def.inputs[k]) return;
    const g = given(spec);
    nodes.push({ id: "s" + k, type: "test.src." + g.type, inputs: {}, params: { tree: g.tree } });
    wires.push({ from: ["s" + k, "D"], to: ["n", def.inputs[k].nick] });
  });
  const s = new Solver();
  s.load({ nodes, wires }); s.solve();
  const st = s.state("n");
  for (let o = 0; o < c.outputs.length; o++) {
    const want = JSON.parse(JSON.stringify(c.outputs[o].tree).replaceAll('"type":"line"', '"type":"polyline"')), t = s.nodes.get("n").outputs ? s.nodes.get("n").outputs[o] : null;
    const got = t ? t.shape.paths.map((p, i) => [pathText(p), items(new Tree(sliceOf(t, i), Shape.list(t.shape.size(i)), t.stride), def.outputs[o].type)]) : [];
    const some = (rows) => rows.filter((r) => r[1].length);          // a branch with nothing in it and no branch: the same answer here
    if (!close(some(got), some(want)) || (some(want).length === 0 && got.length !== want.length && want.length > 0 && got.length > 0))
      return `${c.outputs[o].nick}: ${JSON.stringify(got).slice(0, 300)}\n      Grasshopper: ${JSON.stringify(want).slice(0, 300)}${st.message ? "\n      (" + st.message + ")" : ""}`;
  }
  return "";
}
function sliceOf(t, i) {
  const a = t.shape.offsets[i], b = t.shape.offsets[i + 1], v = t.values;
  if (v instanceof Paths) { const ids = []; for (let k = a; k < b; k++) ids.push(k); return ids.length === v.count ? v : new Paths(v.P.slice(v.start[a] * 3, v.start[b] * 3), Uint32Array.from(v.start.slice(a, b + 1), (x) => x - v.start[a])); }
  return v.slice(a * t.stride, b * t.stride);
}

const files = readdirSync(DIR).filter((f) => f.startsWith("auto_") && f.endsWith(".json")).sort();
const tally = { nodes: new Set(), built: new Set(), pass: 0, fail: 0, known: 0, missing: new Set() };
for (const file of files) {
  const book = JSON.parse(readFileSync(new URL(file, DIR), "utf8"));
  test(`${file}: the engine's nodes as Grasshopper ${book.info.rhino} answered`, () => {
    const bad = [], stale = [];
    for (const c of book.cases) {
      if (c.error || (ONLY && !String(c.key).includes(ONLY))) continue;
      tally.nodes.add(c.key);
      const def = ofGuid(c.guid);
      if (!def) { tally.missing.add(c.key); continue; }
      tally.built.add(c.key);
      let d;
      try { d = differs(c, def); } catch (e) { d = "threw: " + (e.stack || e.message).split("\n").slice(0, 3).join(" | "); }
      const known = KNOWN[c.name];
      if (known) { tally.known++; if (!d) stale.push(c.name); continue; }
      if (d) { tally.fail++; bad.push(`${c.name}\n      ${d}`); } else tally.pass++;
    }
    const show = process.env.MOTUS_NODES_ALL ? bad : bad.slice(0, 12);
    assert.ok(!bad.length, `${bad.length} cases differ from Grasshopper:\n  - ${show.join("\n  - ")}${bad.length > show.length ? `\n  … ${bad.length - show.length} more (MOTUS_NODES_ALL=1)` : ""}`);
    assert.ok(!stale.length, "known.json lists cases that now agree: " + stale.join("; "));
  });
}
test("how far the nodes are", () => {
  console.log(`nodes with Grasshopper's answers: ${tally.nodes.size}, built: ${tally.built.size}, cases agreeing: ${tally.pass}, differing: ${tally.fail}, known differences: ${tally.known}`);
  if (process.env.MOTUS_NODES_MISSING) console.log("not built: " + [...tally.missing].sort().join(", "));
  assert.ok(ONLY || tally.built.size >= 5);
});
