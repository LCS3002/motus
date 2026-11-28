/* Package p7's nodes that take or give meshes, boxes, fields or regions, against what Rhino 8's Grasshopper answered
   (tests/gh_parity/fixtures/p7/p7_shapes.json: made from extra_cases_p7.py SHAPES by make_fixtures.py, then moved into p7/).
   The rest of p7 (grids, points, Plane Region, IsoVist) is in nodes.test.mjs (fixtures/auto_pack_p7.json).
   An input fed by another component (a field) is that component here too; several sources into one input are one list.
   A brep is a mesh here ({ mesh } as it is, { box } as its six faces).
   How answers are compared:
   - numbers, points, booleans: 1e-6; meshes: vertices (1e-5), faces and colours exactly.
   - curves cut from a mesh and regions (LOOSE): as a set of polylines, each without the points that lie on a straight line
     between their neighbours, a closed one from any of its corners and either way round, an open one either way.
   - Populate (RANDOM): Grasshopper's choice among its tries is not learnt, so as many points, each on the shape.
   - Contour: Grasshopper failed on it headless (an object it wants from Rhino's document), so its levels are checked against
     Brep | Plane at the same heights.
   Known differences: tests/gh_parity/known_p7.json under "p7 shapes · <case>"; they must still differ. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Solver } from "../../groundtrack/desktop_web/graph/core/solver.js";
import { Tree, Shape, parsePath, pathText } from "../../groundtrack/desktop_web/graph/core/tree.js";
import { define, ofGuid, ofKey } from "../../groundtrack/desktop_web/graph/core/registry.js";
import { TYPES } from "../../groundtrack/desktop_web/graph/core/types.js";
import { Paths } from "../../groundtrack/desktop_web/graph/core/paths.js";
import * as MS from "../../groundtrack/desktop_web/graph/core/mesh.js";
import "../../groundtrack/desktop_web/graph/nodes/index.js";

const BOOK = JSON.parse(readFileSync(new URL("../gh_parity/fixtures/p7/p7_shapes.json", import.meta.url), "utf8"));
const KNOWN = JSON.parse(readFileSync(new URL("../gh_parity/known_p7.json", import.meta.url), "utf8"));
const LOOSE = /^Intersect\/(Mathematical\/Brep \| (Plane|Line)|Shape\/Region )/, RANDOM = /^Vector\/Grid\/Populate /, CONTOUR = /^Intersect\/Mathematical\/Contour/;

for (const type of ["number", "integer", "boolean", "point", "vector", "plane", "colour", "curve", "mesh", "data"])
  define({ id: "p7.src." + type, name: "src " + type, nick: "src", tab: "Test", panel: "Test", form: "tree", inputs: [], outputs: [{ nick: "D", name: "Data", type }], run: (_, node) => [node.params.tree] });

const meshOf = (m) => MS.fromFaces(Float32Array.from(m.v.flat()), m.f);
const BOXF = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
function boxMesh(b) {                                                // a box (plane, x, y, z from-to) as six four-sided faces
  const z = cz(b), at = (u, v, w) => [0, 1, 2].map((k) => b[k] + b[3 + k] * u + b[6 + k] * v + z[k] * w);
  const v = [[b[9], b[11], b[13]], [b[10], b[11], b[13]], [b[10], b[12], b[13]], [b[9], b[12], b[13]], [b[9], b[11], b[14]], [b[10], b[11], b[14]], [b[10], b[12], b[14]], [b[9], b[12], b[14]]].map(([u, w, z]) => at(u, w, z));
  return MS.fromFaces(Float32Array.from(v.flat()), BOXF);
}
const cz = (b) => [b[4] * b[8] - b[5] * b[7], b[5] * b[6] - b[3] * b[8], b[3] * b[7] - b[4] * b[6]];
const poly = (p) => new Paths(Float32Array.from(p.flat()), Uint32Array.of(0, p.length));
/** One item of a case as the engine holds it. */
function value(type, v) {
  if (type === "polyline" || type === "line") return poly(v);
  if (type === "mesh") return meshOf(v);
  if (type === "brep") return v.mesh ? meshOf(v.mesh) : boxMesh(v.box);
  return v;
}
const KIND = { polyline: "curve", line: "curve", brep: "mesh", box: "data" };
/** A case's input spec as source nodes and wires into (to, port). */
function wire(spec, to, port, nodes, wires) {
  if (!spec) return;
  if (Array.isArray(spec)) {
    if (spec.every((s) => s && s.type !== "node")) {                // several plain sources: one list of data, in order
      const items = spec.flatMap((s) => Object.values(s.tree).flat().map((v) => value(s.type, v)));
      const id = "s" + nodes.length;
      nodes.push({ id, type: "p7.src.data", inputs: {}, params: { tree: Tree.list(items) } });
      wires.push({ from: [id, "D"], to: [to, port] });
    } else for (const s of spec) wire(s, to, port, nodes, wires);
    return;
  }
  const id = "s" + nodes.length;
  if (spec.type === "node") {
    const def = ofGuid(spec.component);
    if (!def) throw new Error("no node for " + spec.component);
    nodes.push({ id, type: def.id, inputs: {}, params: {} });
    spec.inputs.forEach((s, k) => wire(s, id, def.inputs[k].nick, nodes, wires));
    wires.push({ from: [id, def.outputs[spec.out || 0].nick], to: [to, port] });
    return;
  }
  const kind = KIND[spec.type] || spec.type, rows = Object.entries(spec.tree).map(([p, v]) => [parsePath(p), v.map((x) => value(spec.type, x))]);
  let tree;
  if (kind === "curve" || kind === "mesh" || kind === "data") {
    const off = [0];
    for (const r of rows) off.push(off[off.length - 1] + r[1].length);
    const all = rows.flatMap((r) => r[1]);
    tree = new Tree(kind === "curve" ? concat(all) : all, new Shape(rows.map((r) => r[0]), Uint32Array.from(off)), 1);
  } else {
    const T = TYPES[kind];
    tree = Tree.from(rows.map(([p, v]) => [p, kind === "boolean" ? v.map(Number) : T.stride > 1 ? v.flat() : v]), T.stride, T.column || undefined);
  }
  nodes.push({ id, type: "p7.src." + kind, inputs: {}, params: { tree } });
  wires.push({ from: [id, "D"], to: [to, port] });
}
function concat(cs) { const P = [], start = [0]; for (const c of cs) { P.push(...c.P); start.push(P.length / 3); } return new Paths(Float32Array.from(P), Uint32Array.from(start)); }

/** Solves a case: the node's outputs as [[path, items]] each, items as the fixture writes them. */
function solve(c) {
  const def = ofKey(c.key) || ofGuid(c.guid);
  if (!def) return null;
  const nodes = [{ id: "n", type: def.id, inputs: {}, params: {} }], wires = [];
  c.inputs.forEach((spec, k) => def.inputs[k] && wire(spec, "n", def.inputs[k].nick, nodes, wires));
  const s = new Solver();
  s.load({ nodes, wires }); s.solve();
  const outs = s.nodes.get("n").outputs || [];
  return { def, state: s.state("n"), rows: def.outputs.map((p, o) => (outs[o] ? rowsOf(outs[o]) : [])) };
}
function rowsOf(t) {
  const v = t.values, s = t.stride, item = (i) => {
    if (v instanceof Paths) { const q = []; for (let j = v.start[i]; j < v.start[i + 1]; j++) q.push([v.P[3 * j], v.P[3 * j + 1], v.P[3 * j + 2]]); return q.length ? { type: "polyline", points: q } : null; }
    if (s === 3) { const q = Array.from(v.subarray(3 * i, 3 * i + 3)); return q.some(Number.isNaN) ? null : q; }
    const x = v[i];
    if (x === null || x === undefined || (typeof x === "number" && Number.isNaN(x))) return null;
    if (v instanceof Uint8Array) return !!x;
    if (MS.isMesh(x)) return { type: "mesh", v: Array.from({ length: x.P.length / 3 }, (_, k) => Array.from(x.P.subarray(3 * k, 3 * k + 3))), f: MS.faces(x), c: x.colour ? Array.from({ length: x.colour.length / 3 }, (_, k) => [...x.colour.subarray(3 * k, 3 * k + 3), 255]) : null };
    return x;
  };
  return t.shape.paths.map((p, b) => { const o = []; for (let i = t.shape.offsets[b]; i < t.shape.offsets[b + 1]; i++) o.push(item(i)); return [pathText(p), o]; });
}

/* ---------- comparing ---------- */
const close = (a, b, tol = 1e-6) => {
  if (a === null || b === null) return (a === null || nothing(a)) && (b === null || nothing(b));
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => close(x, b[i], tol));
  if (a && b && typeof a === "object" && typeof b === "object") {
    if (a.type === "mesh" || b.type === "mesh") return close(a.v, b.v, 1e-5) && JSON.stringify(a.f) === JSON.stringify(b.f) && (!b.c || JSON.stringify(a.c) === JSON.stringify(b.c));
    if (a.type === "polyline" && b.type === "polyline") return close(a.points, b.points, tol);
  }
  return a === b;
};
const nothing = (a) => a === null || (a && a.type === "polyline" && !a.points.length);
const some = (rows) => rows.filter((r) => r[1].length);
/** A polyline in a form that does not depend on where it starts or which way it runs (LOOSE). */
function canon(pl) {
  let q = pl.points.map((p) => p.map((x) => Math.round(x * 1e5) / 1e5 + 0));
  const shut = q.length > 3 && q[0].every((x, k) => x === q[q.length - 1][k]);
  if (shut) q = q.slice(0, -1);
  const on = (a, b, x) => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [x[0] - a[0], x[1] - a[1], x[2] - a[2]]; return Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) < 1e-6; };
  for (let changed = true; changed && q.length > 2;) {
    changed = false;
    for (let i = shut ? 0 : 1; i < (shut ? q.length : q.length - 1); i++) if (on(q[(i - 1 + q.length) % q.length], q[(i + 1) % q.length], q[i])) { q.splice(i, 1); changed = true; break; }
  }
  const key = (r) => JSON.stringify(r), forms = [];
  if (shut) for (const r of [q, q.slice().reverse()]) for (let k = 0; k < r.length; k++) forms.push(key([...r.slice(k), ...r.slice(0, k)]));
  else forms.push(key(q), key(q.slice().reverse()));
  return (shut ? "closed " : "open ") + forms.sort()[0];
}
function differs(c) {
  const got = solve(c);
  if (!got) return "not built";
  const fail = (o, g, w) => `${c.outputs[o].nick}: ${JSON.stringify(g).slice(0, 400)}\n      Grasshopper: ${JSON.stringify(w).slice(0, 400)}${got.state.message ? "\n      (" + got.state.message + ")" : ""}`;
  for (let o = 0; o < c.outputs.length; o++) {
    const want = some(c.outputs[o].tree.map(([p, v]) => [p, v.map((x) => (x && x.type === "line" ? { type: "polyline", points: x.points } : x))])), g = some(got.rows[o] || []);
    if (RANDOM.test(c.key)) {                                        // as many points, each on the shape
      const n = want.reduce((s, r) => s + r[1].length, 0), m = g.reduce((s, r) => s + r[1].length, 0);
      if (n !== m) return fail(o, `${m} points`, `${n} points`);
      const bad = g.flatMap((r) => r[1]).find((p) => !onShape(c, p));
      if (bad) return fail(o, ["off the shape", bad], "");
      continue;
    }
    if (LOOSE.test(c.key) && o === 0) {
      const a = g.flatMap((r) => r[1]).filter((x) => !nothing(x)).map(canon).sort(), b = want.flatMap((r) => r[1]).filter((x) => !nothing(x)).map(canon).sort();
      if (JSON.stringify(a) !== JSON.stringify(b)) return fail(o, a, b);
      continue;
    }
    const nulls = (rows) => rows.every((r) => r[1].every(nothing));
    if (nulls(g) && nulls(want)) continue;
    if (g.length !== want.length || !g.every((r, i) => r[0] === want[i][0] && r[1].length === want[i][1].length && r[1].every((x, k) => close(x, want[i][1][k])))) return fail(o, g, want);
  }
  return "";
}
/** Is p on what a Populate case fills? (a rectangle, a box, a mesh or a curve; 1e-5 off at most) */
function onShape(c, p) {
  const spec = c.inputs[0], v = Object.values(spec.tree)[0][0], tol = 1e-5;
  if (spec.type === "box") {
    const o = v.slice(0, 3), x = v.slice(3, 6), y = v.slice(6, 9), z = cz(v), d = p.map((q, k) => q - o[k]), dt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    return dt(d, x) >= v[9] - tol && dt(d, x) <= v[10] + tol && dt(d, y) >= v[11] - tol && dt(d, y) <= v[12] + tol && dt(d, z) >= v[13] - tol && dt(d, z) <= v[14] + tol;
  }
  if (spec.type === "mesh") {
    const m = meshOf(v);
    for (const f of MS.faces(m)) {
      const A = Array.from(m.P.subarray(3 * f[0], 3 * f[0] + 3));
      for (let k = 1; k + 1 < f.length; k++) if (inTri(p, A, Array.from(m.P.subarray(3 * f[k], 3 * f[k] + 3)), Array.from(m.P.subarray(3 * f[k + 1], 3 * f[k + 1] + 3)), tol)) return true;
    }
    return false;
  }
  const q = v;                                                        // a polyline: a rectangle (Populate 2D) or a curve (Populate Geometry)
  if (c.key.endsWith("2D")) { const o = q[0]; return inTri(p, o, q[1], q[2], tol) || inTri(p, o, q[2], q[3], tol); }
  for (let i = 0; i + 1 < q.length; i++) if (segDist(p, q[i], q[i + 1]) <= tol) return true;
  return false;
}
function inTri(p, a, b, c, tol) {
  const sub = (u, w) => u.map((x, k) => x - w[k]), cr = (u, w) => [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], dt = (u, w) => u[0] * w[0] + u[1] * w[1] + u[2] * w[2];
  const n = cr(sub(b, a), sub(c, a)), l = Math.hypot(...n);
  if (Math.abs(dt(sub(p, a), n)) / l > tol) return false;
  return [[a, b], [b, c], [c, a]].every(([u, w]) => dt(cr(sub(w, u), sub(p, u)), n) / l >= -tol * Math.hypot(...sub(w, u)));
}
function segDist(p, a, b) {
  const ab = b.map((x, k) => x - a[k]), l2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2, t = l2 ? Math.min(1, Math.max(0, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / l2)) : 0;
  return Math.hypot(p[0] - a[0] - ab[0] * t, p[1] - a[1] - ab[1] * t, p[2] - a[2] - ab[2] * t);
}

test("p7: meshes, boxes, fields and regions as Grasshopper answered", () => {
  const bad = [], stale = [], tally = { pass: 0, known: 0, skipped: 0 };
  for (const c of BOOK.cases) {
    if (CONTOUR.test(c.key)) { tally.skipped++; continue; }
    const d = differs(c), k = KNOWN["p7 shapes · " + c.name];
    if (k) { tally.known++; if (!d) stale.push(c.name); continue; }
    if (d) bad.push(`${c.name}\n        ${d}`); else tally.pass++;
  }
  console.log(`p7 shapes: ${tally.pass} agree, ${bad.length} differ, ${tally.known} known differences, ${tally.skipped} Contour cases (no answer)`);
  assert.ok(!stale.length, "known_p7.json lists cases that now agree: " + stale.join("; "));
  assert.ok(!bad.length, bad.length + " cases differ from Grasshopper:\n    - " + bad.join("\n    - "));
});

test("p7: Contour and Contour (ex) cut where Brep | Plane does, at their levels", () => {
  const box = { type: "brep", tree: { "{0}": [{ box: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 4, 0, 3, 0, 2] }] } }, P = (...v) => ({ type: "point", tree: { "{0}": v } }), N = (...v) => ({ type: "number", tree: { "{0}": v } });
  const one = (key, inputs) => solve({ key, inputs, outputs: [] });
  const cut = (z) => one("Intersect/Mathematical/Brep | Plane", [box, { type: "plane", tree: { "{0}": [[0, 0, z, 1, 0, 0, 0, 1, 0]] } }]).rows[0].flatMap((r) => r[1]).map(canon);
  const c = one("Intersect/Mathematical/Contour", [box, P([0, 0, 0]), { type: "vector", tree: { "{0}": [[0, 0, 1]] } }, N(0.5)]).rows[0];
  assert.deepEqual(c.map((r) => r[0]), ["{0;0}", "{0;1}", "{0;2}", "{0;3}"]);      // 0, 0.5, 1, 1.5: the top (2) left out, as Curve Contour
  c.forEach((r, k) => assert.deepEqual(r[1].map(canon), cut(k * 0.5)));
  assert.equal(canon(c[2][1][0]), canon({ points: [[0, 0, 1], [4, 0, 1], [4, 3, 1], [0, 3, 1], [0, 0, 1]] }));
  const x = one("Intersect/Mathematical/Contour (ex)", [box, { type: "plane", tree: { "{0}": [[0, 0, 0, 1, 0, 0, 0, 1, 0]] } }, null, N(0.5, 0.25)]).rows[0];
  assert.deepEqual(x.map((r) => r[1].map(canon)), [cut(0.5), cut(0.75)]);      // the distances added up
  const none = one("Intersect/Mathematical/Contour (ex)", [box, null, null, null]);
  assert.match(none.state.message || "", /Distances or Offsets/);
});
