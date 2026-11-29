/* Package q3's nodes that take or give breps, meshes, clouds or Grasshopper's own kinds, against what Rhino 8's Grasshopper
   answered (tests/gh_parity/fixtures/q3/q3_shapes.json: made from extra_cases_q3.py SHAPES by make_fixtures.py, then moved
   into q3/). Perp Frame and Blend Curve Pt are in nodes.test.mjs (fixtures/auto_pack_q3.json).
   How answers are compared:
   - numbers, points, colours, booleans, clouds (points, normals, colours, values, flags): 1e-6.
   - a brep (Box Slits, Region Slits) by what can be measured of it: its box, area and volume (1e-6), closed or open;
     Deconstruct Brep of one: its corners as a set (1e-6), against the node's mesh (a mesh corner on a brep's edge aside).
   - Facet Dome's facets: each as a closed polygon from any corner, either way round, without corners on a straight line
     between their neighbours (1e-6); one cut to a disc (a NURBS curve there) by its points on ours and ours on it, and its
     length within 1 %. Its dome by its box (1e-4) and its area and volume (2 %): ours is a mesh.
   - Reduce Point Cloud (random): as many points, each one of the cloud's with what it carries.
   - Font, Shader, Earth Anchor Point: the text Grasshopper shows of them.
   Known differences: tests/gh_parity/known_q3.json under "q3 shapes · <case>"; they must still differ. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Solver } from "../../groundtrack/desktop_web/graph/core/solver.js";
import { Tree, Shape, parsePath, pathText } from "../../groundtrack/desktop_web/graph/core/tree.js";
import { define, ofGuid, ofKey } from "../../groundtrack/desktop_web/graph/core/registry.js";
import { TYPES } from "../../groundtrack/desktop_web/graph/core/types.js";
import { Paths } from "../../groundtrack/desktop_web/graph/core/paths.js";
import * as MS from "../../groundtrack/desktop_web/graph/core/mesh.js";
import { nurbsPts, FINE } from "../../groundtrack/desktop_web/graph/nodes/curve.js";
import { cloud, isCloud, cloudPoints } from "../../groundtrack/desktop_web/graph/nodes/curves4.js";
import "../../groundtrack/desktop_web/graph/nodes/index.js";

const BOOK = JSON.parse(readFileSync(new URL("../gh_parity/fixtures/q3/q3_shapes.json", import.meta.url), "utf8"));
const KNOWN = JSON.parse(readFileSync(new URL("../gh_parity/known_q3.json", import.meta.url), "utf8"));
const RANDOM = /^Vector\/Point\/Reduce Point Cloud/, DOME = /^Mesh\/Triangulation\/Facet Dome/, DEBREP = /^Surface\/Analysis\/Deconstruct Brep/;

for (const type of ["number", "integer", "boolean", "point", "vector", "plane", "colour", "curve", "mesh", "data", "text", "cloud"])
  define({ id: "q3.src." + type, name: "src " + type, nick: "src", tab: "Test", panel: "Test", form: "tree", inputs: [], outputs: [{ nick: "D", name: "Data", type }], run: (_, node) => [node.params.tree] });

const poly = (p) => new Paths(Float32Array.from(p.flat()), Uint32Array.of(0, p.length));
/** One item of a case as the engine holds it. */
function value(type, v) {
  if (type === "polyline" || type === "line") return poly(v);
  if (type === "cloud") return cloud(Float64Array.from(v.P.flat()), { N: v.n ? Float64Array.from(v.n.flat()) : null, C: v.c ? Uint8Array.from(v.c.flat()) : null });
  return v;
}
const KIND = { polyline: "curve", line: "curve", box: "data" };
function concat(cs) { const P = [], start = [0]; for (const c of cs) { P.push(...c.P); start.push(P.length / 3); } return new Paths(Float32Array.from(P), Uint32Array.from(start)); }
/** A case's input spec as source nodes and wires into (to, port). */
function wire(spec, to, port, nodes, wires) {
  if (!spec) return;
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
  if (kind === "curve" || kind === "data" || kind === "cloud" || kind === "text") {
    const off = [0];
    for (const r of rows) off.push(off[off.length - 1] + r[1].length);
    const all = rows.flatMap((r) => r[1]);
    tree = new Tree(kind === "curve" ? concat(all) : all, new Shape(rows.map((r) => r[0]), Uint32Array.from(off)), 1);
  } else {
    const T = TYPES[kind];
    tree = Tree.from(rows.map(([p, v]) => [p, kind === "boolean" ? v.map(Number) : T.stride > 1 ? v.flat() : v]), T.stride, T.column || undefined);
  }
  nodes.push({ id, type: "q3.src." + kind, inputs: {}, params: { tree } });
  wires.push({ from: [id, "D"], to: [to, port] });
}
/** Solves a case: the node's outputs as [[path, items]] each. */
function solve(c) {
  const def = ofGuid(c.component || c.guid) || ofKey(c.key);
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
    if (s > 1) { const q = Array.from(v.subarray(s * i, s * i + s)); return q.some(Number.isNaN) ? null : q; }
    const x = v[i];
    if (x === null || x === undefined || (typeof x === "number" && Number.isNaN(x))) return null;
    if (v instanceof Uint8Array) return !!x;
    return x;
  };
  return t.shape.paths.map((p, b) => { const o = []; for (let i = t.shape.offsets[b]; i < t.shape.offsets[b + 1]; i++) o.push(item(i)); return [pathText(p), o]; });
}

/* ---------- comparing ---------- */
const num = (a, b, tol = 1e-6) => typeof a === "number" && typeof b === "number" && Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));
const near = (a, b, tol = 1e-6) => a.length === b.length && a.every((x, i) => num(x, b[i], tol));
const nothing = (a) => a === null || a === undefined || (a && a.type === "polyline" && !a.points.length);
const cloudOf = (c) => ({ P: cloudPoints(c), n: c.N ? group(c.N, 3) : undefined, c: c.C ? group(c.C, 4) : undefined, x: c.X ? Array.from(c.X) : undefined, h: c.H ? Array.from(c.H, Boolean) : undefined });
const group = (a, s) => { const o = []; for (let i = 0; i < a.length; i += s) o.push(Array.from(a.subarray(i, i + s))); return o; };
function sameCloud(g, w) {
  const a = cloudOf(g);
  for (const k of ["P", "n", "c", "x", "h"]) {
    if (!w[k] && !a[k]) continue;
    if (!w[k] || !a[k] || w[k].length !== a[k].length) return false;
    if (!w[k].every((x, i) => (Array.isArray(x) ? near(a[k][i], x) : typeof x === "boolean" ? x === a[k][i] : num(a[k][i], x)))) return false;
  }
  return true;
}
/** A brep of Grasshopper's against a mesh of ours: box, area, volume, closed. */
function sameBrep(m, w, loose = false) {
  if (!MS.isMesh(m)) return false;
  const b = MS.bounds(m), size = Math.max(1, ...w.box.map(Math.abs)), tol = loose ? 1e-4 : 1e-6;
  if (!b || !b.every((x, k) => Math.abs(x - w.box[k]) <= tol * size)) return false;
  const rel = loose ? 0.02 : 1e-6;
  if (!num(MS.area(m).area, w.area, rel)) return false;
  if (w.volume !== undefined && !num(Math.abs(MS.volume(m).volume), w.volume, rel)) return false;
  return MS.closed(m) === !!w.closed;
}
/** A closed polygon with its corners only, from any corner, either way round. */
function corners(q) {
  q = q.slice();
  if (q.length > 1 && near(q[0], q[q.length - 1])) q.pop();
  const on = (a, b, x) => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [x[0] - a[0], x[1] - a[1], x[2] - a[2]], l = Math.hypot(...u) || 1; return Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / l < 1e-6 * Math.max(1, l); };
  for (let changed = true; changed && q.length > 2;) {
    changed = false;
    for (let i = 0; i < q.length; i++) { const a = q[(i - 1 + q.length) % q.length], b = q[(i + 1) % q.length]; if (near(a, q[i]) || on(a, b, q[i])) { q.splice(i, 1); changed = true; break; } }
  }
  return q;
}
function samePolygon(a, b) {
  const p = corners(a), q = corners(b);
  if (p.length !== q.length) return false;
  for (const r of [q, q.slice().reverse()]) for (let k = 0; k < r.length; k++) if (p.every((x, i) => near(x, r[(i + k) % r.length], 1e-5))) return true;
  return false;
}
/* Grasshopper's curve as a fine polyline: its NURBS form evaluated (Rhino writes the knots without the two outer ones) */
const fine = (nb) => nurbsPts({ degree: nb.degree, cp: nb.points.flatMap((p) => p.slice(0, 3)), weights: nb.points.map((p) => p[3]), knots: [nb.knots[0], ...nb.knots, nb.knots[nb.knots.length - 1]] }, 1e-6).pts;
const d3 = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
function toLine(p, f) {
  let best = Infinity;
  for (let i = 0; i + 1 < f.length; i++) {
    const a = f[i], b = f[i + 1], ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2, t = l2 > 0 ? Math.min(1, Math.max(0, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / l2)) : 0;
    best = Math.min(best, d3(p, [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t]));
  }
  return best;
}
/** A closed curve of ours (points) and Grasshopper's NURBS: each on the other, as long within 1 %. */
function sameLoop(pts, nb) {
  const f = fine(nb), size = Math.max(1, ...f.flat().map(Math.abs)), tol = 2e-4 * size;
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += d3(pts[i], pts[i - 1]);
  return Math.abs(L - nb.length) <= 0.01 * nb.length && pts.every((p) => toLine(p, f) <= tol) && f.every((p) => toLine(p, pts) <= tol + FINE);      // ours: arcs sampled within FINE
}
function close(g, w, c) {
  if (w === null || w === undefined) return nothing(g);
  if (g === null || g === undefined) return false;
  if (typeof w === "number") return num(g, w);
  if (typeof w === "boolean") return g === w;
  if (typeof w === "string") return g === w;
  if (Array.isArray(w)) return Array.isArray(g) && near(g, w);
  if (w.type === "colour") return Array.isArray(g) && near(g, w.rgba);
  if (w.type === "cloud") return isCloud(g) && sameCloud(g, w);
  if (w.type === "brep") return sameBrep(g, w, DOME.test(c.key));
  if (w.text !== undefined) return g === w.text;
  if (w.type === "polyline" || w.type === "line") return g.type === "polyline" && (DOME.test(c.key) ? samePolygon(g.points, w.points) : g.points.length === w.points.length && g.points.every((p, i) => near(p, w.points[i], 1e-5)));
  if (w.type === "nurbs") return g.type === "polyline" && sameLoop(g.points, w);
  return JSON.stringify(g) === JSON.stringify(w);
}
const some = (rows) => rows.filter((r) => r[1].length && !r[1].every(nothing));
function differs(c) {
  if (DEBREP.test(c.key)) return debrep(c);
  const got = solve(c);
  if (!got) return "not built";
  const fail = (o, g, w) => `${c.outputs[o].nick}: ${JSON.stringify(g, brief).slice(0, 400)}\n      Grasshopper: ${JSON.stringify(w).slice(0, 400)}${got.state.message ? "\n      (" + got.state.message + ")" : ""}`;
  for (let o = 0; o < c.outputs.length; o++) {
    const want = some(c.outputs[o].tree), g = some(got.rows[o] || []);
    if (RANDOM.test(c.key)) {                                        // as many points, each the cloud's own with what it carries
      const w = want.flatMap((r) => r[1])[0], m = g.flatMap((r) => r[1])[0];
      if (!w || !m) { if (w || m) return fail(o, m, w); continue; }
      const src = Object.values(c.inputs[0].tree)[0][0], a = cloudOf(m), P = src.P;
      if (a.P.length !== w.P.length) return fail(o, `${a.P.length} points`, `${w.P.length} points`);
      const bad = a.P.findIndex((p, i) => { const k = P.findIndex((q) => near(p, q)); return k < 0 || (src.c && !near(a.c[i], src.c[k])); });
      if (bad >= 0) return fail(o, ["not the cloud's", a.P[bad]], "");
      continue;
    }
    if (g.length !== want.length || !g.every((r, i) => r[0] === want[i][0] && r[1].length === want[i][1].length && r[1].every((x, k) => close(x, want[i][1][k], c)))) return fail(o, g, want);
  }
  return "";
}
/** Deconstruct Brep of a slits node: each brep's corners as a set, against our mesh's (of Facet Dome's sphere: its two
    poles, among our mesh's corners). */
function debrep(c) {
  const inner = c.inputs[0], got = solve({ component: inner.component, inputs: inner.inputs });
  if (!got) return "not built";
  const ours = got.rows[inner.out || 0], want = c.outputs[2].tree;
  if (inner.out) {
    const m = ours[0] && ours[0][1][0], v = m ? Array.from({ length: m.P.length / 3 }, (_, k) => Array.from(m.P.subarray(3 * k, 3 * k + 3))) : [];
    const missing = want[0][1].filter((p) => !v.some((q) => near(p, q, 1e-6)));
    return missing.length ? `poles missing ${JSON.stringify(missing)}` : "";
  }
  if (ours.length !== want.length) return `${ours.length} breps for ${want.length}`;
  for (let i = 0; i < want.length; i++) {
    const m = ours[i][1][0], w = want[i][1], v = m ? Array.from({ length: m.P.length / 3 }, (_, k) => Array.from(m.P.subarray(3 * k, 3 * k + 3))) : [], u = [];
    for (const p of v) if (!u.some((q) => near(p, q, 1e-6))) u.push(p);
    const edges = c.outputs[1].tree[i][1].map((l) => l.points), onEdge = (p) => edges.some((l) => toLine(p, l) <= 1e-6 * Math.max(1, ...p.map(Math.abs)));
    const missing = w.filter((p) => !u.some((q) => near(p, q, 1e-6))), extra = u.filter((p) => !w.some((q) => near(p, q, 1e-6)) && !onEdge(p));     // a mesh's corner on one of the brep's edges is no corner
    if (missing.length || extra.length) return `brep ${i}: corners missing ${JSON.stringify(missing)}, extra ${JSON.stringify(extra)}`;
  }
  return "";
}
const brief = (k, v) => (MS.isMesh(v) ? `mesh ${MS.vertices(v)} v, area ${+MS.area(v).area.toFixed(6)}, box ${MS.bounds(v).map((q) => +q.toFixed(4))}` : isCloud(v) ? cloudOf(v) : ArrayBuffer.isView(v) ? Array.from(v) : typeof v === "number" ? +v.toFixed(6) : v);

test("q3: breps, facets, clouds and Grasshopper's own kinds as Grasshopper answered", () => {
  const bad = [], stale = [], tally = { pass: 0, known: 0 };
  for (const c of BOOK.cases) {
    if (c.error) continue;
    const d = differs(c), k = KNOWN["q3 shapes · " + c.name];
    if (k) { tally.known++; if (!d) stale.push(c.name); continue; }
    if (d) bad.push(`${c.name}\n        ${d}`); else tally.pass++;
  }
  console.log(`q3 shapes: ${tally.pass} agree, ${bad.length} differ, ${tally.known} known differences`);
  assert.ok(!stale.length, "known_q3.json lists cases that now agree: " + stale.join("; "));
  assert.ok(!bad.length, bad.length + " cases differ from Grasshopper:\n    - " + bad.join("\n    - "));
});

test("q3: a cloud's points for the view; a point into a cloud input is a cloud of one", () => {
  const c = cloud(Float64Array.of(0, 0, 0, 1, 2, 3));
  assert.deepEqual(cloudPoints(c), [[0, 0, 0], [1, 2, 3]]);
  const got = solve({ key: "Vector/Point/Point Cloud Closest Point", inputs: [{ type: "point", tree: { "{0}": [[1, 1, 1]] } }, { type: "point", tree: { "{0}": [[1, 2, 3]] } }] });
  assert.deepEqual(got.rows[1], [["{0}", [0]]]);
  assert.ok(num(got.rows[2][0][1][0], Math.sqrt(5)));
});
