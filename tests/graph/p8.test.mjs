/* Package 8 (nodes/mesh2.js): the rest of the Mesh tab, the morphs on meshes and boxes, the mesh and solid booleans,
   against what Rhino 8's Grasshopper answered (tests/gh_parity/fixtures/p8/p8_shapes.json, made from extra_cases_p8.py by
   make_fixtures.py, then moved into p8/ since parity.test.mjs reads every fixture beside it). The morphs on points and
   curves are in fixtures/auto_pack_p8.json (nodes.test.mjs). Known differences: tests/gh_parity/known_p8.json.

   How an answer is compared, beyond wave2_parity.mjs's meshDiffers:
   - a brep is the engine's mesh: a box its six faces in Rhino's order (front, right, back, left, bottom, top), a mesh brep its mesh;
   - what a boolean or a split gives is compared by its shape only (bounds, area, closed, volume), not by Rhino's
     triangles; the pieces in any order;
   - curves cut from meshes and the MetaBall outlines (LOOSE): as many, closed or open alike, the same length and bounds;
   - a mesh point, a settings value: by the text Grasshopper writes for it; a twisted box: that there is one.
   MOTUS_NODES=<text>: only the nodes whose key holds it; MOTUS_NODES_ALL=1: every failure in full. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { meshDiffers, meshOf } from "./wave2_parity.mjs";
import { Solver } from "../../groundtrack/desktop_web/graph/core/solver.js";
import { Tree, Shape, parsePath, pathText } from "../../groundtrack/desktop_web/graph/core/tree.js";
import { define, ofGuid } from "../../groundtrack/desktop_web/graph/core/registry.js";
import { TYPES } from "../../groundtrack/desktop_web/graph/core/types.js";
import { Paths } from "../../groundtrack/desktop_web/graph/core/paths.js";
import * as MS from "../../groundtrack/desktop_web/graph/core/mesh.js";
import { arcPts, nurbsPts } from "../../groundtrack/desktop_web/graph/nodes/curve.js";
import "../../groundtrack/desktop_web/graph/nodes/index.js";

const FIX = new URL("../gh_parity/fixtures/p8/p8_shapes.json", import.meta.url), KNOWN_FILE = new URL("../gh_parity/known_p8.json", import.meta.url);
const KNOWN = existsSync(KNOWN_FILE) ? JSON.parse(readFileSync(KNOWN_FILE, "utf8")) : {}, ONLY = process.env.MOTUS_NODES || "", ALL = !!process.env.MOTUS_NODES_ALL;
const SHAPE = /^(Intersect\/Shape\/|Mesh\/Util\/Mesh Split Plane$|Mesh\/Triangulation\/(Quad Remesh|TriRemesh|ShrinkWrap)$)/;
const ORDERLESS = /^(Intersect\/Shape\/|Mesh\/Triangulation\/Convex Hull 3D$)/;
const LOOSE = /^(Intersect\/Physical\/(Mesh \| Mesh|Brep \| Brep)|Mesh\/Triangulation\/MetaBall.*)$/;

for (const type of ["number", "integer", "boolean", "text", "point", "vector", "plane", "domain", "colour", "curve", "mesh", "box"])
  define({ id: "test.p8." + type, name: "src " + type, nick: "src", tab: "Test", panel: "Test", form: "tree", inputs: [], outputs: [{ nick: "D", name: "Data", type }], run: (_, node) => [node.params.tree] });

/** A box brep as the engine's mesh: 8 corners, Rhino's six faces in its order, facing out. */
function boxMesh(b) {
  const o = b.slice(0, 3), x = b.slice(3, 6), y = b.slice(6, 9), z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], P = [];
  for (const [i, j, k] of [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]) for (let c = 0; c < 3; c++) P.push(o[c] + x[c] * b[9 + i] + y[c] * b[11 + j] + z[c] * b[13 + k]);
  return MS.fromFaces(Float32Array.from(P), [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [0, 3, 2, 1], [4, 5, 6, 7]]);
}
const SAMPLED = { arc: (v) => arcPts(v[0], v[1], v[2], v[3]), circle: (v) => arcPts(v[0], v[1], 0, 2 * Math.PI) };
function given(spec) {
  const kind = spec.type, type = { polyline: "curve", line: "curve", arc: "curve", circle: "curve", brep: "mesh" }[kind] || kind, rows = Object.entries(spec.tree).map(([p, v]) => [parsePath(p), v]);
  const shape = () => { const off = [0]; for (const r of rows) off.push(off[off.length - 1] + r[1].length); return new Shape(rows.map((r) => r[0]), Uint32Array.from(off)); };
  if (type === "curve") {
    const P = [], start = [0];
    for (const [, items] of rows) for (const it of items) { const pl = SAMPLED[kind] ? SAMPLED[kind](it) : it; for (const p of pl) P.push(p[0], p[1], p[2]); start.push(P.length / 3); }
    return { type, tree: new Tree(new Paths(Float32Array.from(P), Uint32Array.from(start)), shape()) };
  }
  if (type === "mesh") return { type, tree: new Tree(rows.flatMap((r) => r[1].map((m) => (m.box ? boxMesh(m.box) : meshOf(m.mesh || m)))), shape(), 1) };
  if (type === "box") return { type, tree: new Tree(Float64Array.from(rows.flatMap((r) => r[1].flat())), shape(), 15) };
  const T = TYPES[type];
  return { type, tree: Tree.from(rows.map(([p, v]) => [p, type === "boolean" ? v.map(Number) : T.stride > 1 ? v.flat() : v]), T.stride, T.column || undefined) };
}

const num = (a, b, rel = 1e-6) => Math.abs(a - b) <= rel * Math.max(1, Math.abs(a), Math.abs(b));
const boxOf = (pts) => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (const p of pts) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], p[k]); b[3 + k] = Math.max(b[3 + k], p[k]); } return b; };
const lengthOf = (pts) => { let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]); return L; };
const sameBox = (a, b, rel) => { const size = Math.max(1, ...b.map(Math.abs)); return a.every((x, k) => Math.abs(x - b[k]) <= rel * size); };
/* a curve Grasshopper gives as NURBS: the engine's polyline on it (as nodes.test.mjs checks) */
function onCurve(pts, nb) {
  const f = nurbsPts({ degree: nb.degree, cp: nb.points.flatMap((p) => p.slice(0, 3)), weights: nb.points.map((p) => p[3]), knots: [nb.knots[0], ...nb.knots, nb.knots[nb.knots.length - 1]] }, 1e-6).pts, d = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  let size = 1;
  for (const q of f) size = Math.max(size, ...q.map(Math.abs));
  const tol = 2e-4 * size;
  if (!pts.length || d(pts[0], f[0]) > tol || d(pts[pts.length - 1], f[f.length - 1]) > tol || Math.abs(lengthOf(pts) - nb.length) > 0.01 * Math.max(nb.length, 1e-9)) return false;
  return pts.every((p) => { let best = Infinity; for (let i = 0; i < f.length - 1 && best > tol; i++) { const a = f[i], b = f[i + 1], ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2, t = l2 > 0 ? Math.min(1, Math.max(0, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / l2)) : 0; best = Math.min(best, d(p, [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t])); } return best <= tol; });
}
const r9 = (x) => (Number.isFinite(x) ? x : String(x).replace("Infinity", "inf").replace("NaN", "nan"));
function items(t, type) {
  const v = t.values, s = t.stride, out = [];
  if (v instanceof Paths) { for (let i = 0; i < v.count; i++) { const pts = []; for (let j = v.start[i]; j < v.start[i + 1]; j++) pts.push([v.P[3 * j], v.P[3 * j + 1], v.P[3 * j + 2]]); out.push(pts.length ? { type: "polyline", points: pts } : null); } return out; }
  for (let i = 0; i < t.count; i++) {
    const a = s === 1 ? v[i] : Array.from(ArrayBuffer.isView(v) ? v.subarray(i * s, i * s + s) : v.slice(i * s, i * s + s));
    if (a === null || a === undefined || (typeof a === "number" && Number.isNaN(a))) out.push(null);
    else if (MS.isMesh(a)) out.push(a);
    else if (type === "boolean" || (v instanceof Uint8Array && s === 1)) out.push(!!a);
    else if (s === 1 && a && a.kind === "meshpoint") out.push(a);
    else if (s === 1) out.push(typeof a === "number" ? r9(a) : ArrayBuffer.isView(a) ? Array.from(a) : a);
    else if (s === 2) out.push({ type: "domain", t: a.map(r9) });
    else if (s === 3) out.push(a.map(r9));
    else if (s === 4 && v instanceof Uint8Array) out.push({ type: "colour", rgba: a });
    else out.push(a);
  }
  return out;
}
/* Rhino measures a bent quad across its shorter diagonal; the engine's area takes the first: the answer's area stands for
   the engine's when the mesh measured Rhino's way has it */
function rhinoArea(m) {
  let s = 0;
  const q = (i) => [m.P[3 * i], m.P[3 * i + 1], m.P[3 * i + 2]], d = (u, v) => Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]);
  const tri = (a, b, c) => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; return Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2; };
  for (const f of MS.faces(m)) { const [a, b, c, e] = f.map(q); s += f.length === 3 ? tri(a, b, c) : d(a, c) <= d(b, e) ? tri(a, b, c) + tri(a, c, e) : tri(a, b, e) + tri(b, c, e); }
  return s;
}
function rhinoVolume(m) {
  let s = 0;
  const q = (i) => [m.P[3 * i], m.P[3 * i + 1], m.P[3 * i + 2]], d = (u, v) => Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]);
  const tet = (a, b, c) => (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  for (const f of MS.faces(m)) { const [a, b, c, e] = f.map(q); s += f.length === 3 ? tet(a, b, c) : d(a, c) <= d(b, e) ? tet(a, b, c) + tet(a, c, e) : tet(a, b, e) + tet(b, c, e); }
  return s;
}
const near = (x, y) => Math.abs(Math.abs(x) - Math.abs(y)) <= 1e-5 * Math.max(1, Math.abs(y));
function asRhino(m, want) {
  if (!want || !near(rhinoArea(m), want.area)) return want;
  const w = { ...want, area: MS.area(m).area };
  if (want.volume !== undefined && MS.closed(m) && near(rhinoVolume(m), want.volume)) w.volume = MS.volume(m).volume;
  return w;
}
/* a point on a mesh: the same face, its weights within float precision */
const sameMeshPoint = (a, text) => { const r = /^(\d+)\[([^\]]*)\]$/, x = r.exec(String(a)), y = r.exec(text); if (!x || !y || x[1] !== y[1]) return false; const u = x[2].split(";").map(Number), v = y[2].split(";").map(Number); return u.length === v.length && u.every((t, i) => Math.abs(t - v[i]) <= 3e-6); };
const nothing = (a) => a === "nan" || a === null || (Array.isArray(a) && a.every(nothing));
function close(a, b, key) {
  if (b && b.type === "GH_MeshPoint") return a !== null && sameMeshPoint(a, b.text);
  if (b && (b.type === "GH_MeshingParameters" || b.type === "QuadRemeshSettingsGoo")) return a !== null && String(a) === b.text;
  if (b && b.type === "GH_TwistedBox") return !!a && a.length === 24;
  if (MS.isMesh(a)) return b && (b.type === "mesh" || b.type === "brep") ? !meshDiffers(a, asRhino(a, SHAPE.test(key) ? { ...b, type: "brep" } : b), false, false) : false;
  if (b === null && nothing(a)) return true;
  if (a && b && a.type === "polyline" && b.type === "nurbs") return onCurve(a.points, b);
  if (a && b && a.type === "polyline" && b.type === "polyline" && LOOSE.test(key)) {
    const shut = (p) => p.length > 2 && lengthOf([p[0], p[p.length - 1]]) < 1e-6;
    return shut(a.points) === shut(b.points) && num(lengthOf(a.points), lengthOf(b.points), 1e-5) && sameBox(boxOf(a.points), boxOf(b.points), 1e-5);
  }
  if (typeof a === "number" && typeof b === "number") return num(a, b);
  if (typeof a === "string" && typeof b === "string") return a.toLowerCase() === b.toLowerCase();
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    if (ORDERLESS.test(key) && a.length && (MS.isMesh(a[0]) || typeof a[0] === "number" || (Array.isArray(a[0]) && a[0].length === 2 && typeof a[0][0] === "string"))) {
      if (Array.isArray(a[0]) && typeof a[0][0] === "string") return a.every((x, i) => x[0] === b[i][0] && close(x[1], b[i][1], key));      // rows: the items within each in any order
      const used = new Set();
      return b.every((y) => { const i = a.findIndex((x, k) => !used.has(k) && close(x, y, key)); if (i < 0) return false; used.add(i); return true; });
    }
    return a.every((x, i) => close(x, b[i], key));
  }
  if (a && b && typeof a === "object" && typeof b === "object") { const ka = Object.keys(a), kb = Object.keys(b); return ka.length === kb.length && kb.every((k) => close(a[k], b[k], key)); }
  return a === b;
}
const brief = (rows) => JSON.stringify(rows, (k, v) => (MS.isMesh(v) ? `mesh ${MS.vertices(v)} v ${MS.faceCount(v)} f, area ${+MS.area(v).area.toFixed(6)}${MS.closed(v) ? ", volume " + +MS.volume(v).volume.toFixed(6) : ""}` : v && v.type === "mesh" ? `mesh ${v.v.length} v ${v.f.length} f, area ${v.area}` : v && v.type === "brep" ? `brep area ${v.area}${v.closed ? ", volume " + v.volume : ""}` : v && v.kind === "meshpoint" ? v.text : ArrayBuffer.isView(v) ? Array.from(v) : v));
function sliceOf(t, i) {
  const a = t.shape.offsets[i], b = t.shape.offsets[i + 1], v = t.values;
  if (v instanceof Paths) return a === 0 && b === v.count ? v : new Paths(v.P.slice(v.start[a] * 3, v.start[b] * 3), Uint32Array.from(v.start.slice(a, b + 1), (x) => x - v.start[a]));
  return v.slice(a * t.stride, b * t.stride);
}
function differs(c) {
  const def = ofGuid(c.guid);
  if (!def) return null;
  const nodes = [{ id: "n", type: def.id, inputs: {}, params: {} }], wires = [];
  c.inputs.forEach((spec, k) => {
    if (!spec || !def.inputs[k]) return;
    const g = given(spec);
    nodes.push({ id: "s" + k, type: "test.p8." + g.type, inputs: {}, params: { tree: g.tree } });
    wires.push({ from: ["s" + k, "D"], to: ["n", def.inputs[k].nick] });
  });
  const s = new Solver();
  s.load({ nodes, wires }); s.solve();
  const st = s.state("n"), cut = ALL ? 4000 : 400;
  for (let o = 0; o < c.outputs.length; o++) {
    const want = JSON.parse(JSON.stringify(c.outputs[o].tree).replaceAll('"type":"line"', '"type":"polyline"')), t = s.nodes.get("n").outputs ? s.nodes.get("n").outputs[o] : null;
    const got = t ? t.shape.paths.map((p, i) => [pathText(p), items(new Tree(sliceOf(t, i), Shape.list(t.shape.size(i)), t.stride), def.outputs[o].type)]) : [];
    const some = (rows) => rows.filter((r) => r[1].length);
    if (!close(some(got), some(want), c.key)) {
      let why = "";
      const g = some(got), w = some(want);
      if (g.length === w.length) g.forEach((r, i) => r[1].forEach((x, k) => { if (!why && MS.isMesh(x) && w[i][1][k] && w[i][1][k].box) why = meshDiffers(x, asRhino(x, SHAPE.test(c.key) ? { ...w[i][1][k], type: "brep" } : w[i][1][k]), false, false); }));
      return `${c.outputs[o].nick}: ${brief(got).slice(0, cut)}\n      Grasshopper: ${brief(want).slice(0, cut)}${why ? "\n      (" + why + ")" : ""}${st.message ? "\n      (" + st.message + ")" : ""}`;
    }
  }
  return "";
}

test("package 8's meshes, booleans and morphs as Grasshopper answered", () => {
  const book = JSON.parse(readFileSync(FIX, "utf8")), bad = [], stale = [], nodes = new Set(), built = new Set();
  let pass = 0, known = 0;
  for (const c of book.cases) {
    if (c.error || !c.inputs || (ONLY && !String(c.key).includes(ONLY))) continue;
    nodes.add(c.key);
    let d;
    try { d = differs(c); } catch (e) { d = "threw: " + (e.stack || e.message).split("\n").slice(0, 3).join(" | "); }
    if (d === null) continue;
    built.add(c.key);
    if (KNOWN[c.name]) { known++; if (!d) stale.push(c.name); continue; }
    if (d) bad.push(`${c.name}\n      ${d}`); else pass++;
  }
  console.log(`package 8 shapes: nodes with Grasshopper's answers: ${nodes.size}, built: ${built.size}, cases agreeing: ${pass}, differing: ${bad.length}, known differences: ${known}`);
  const show = ALL ? bad : bad.slice(0, 12);
  assert.ok(!bad.length, `${bad.length} cases differ from Grasshopper:\n  - ${show.join("\n  - ")}${bad.length > show.length ? `\n  … ${bad.length - show.length} more (MOTUS_NODES_ALL=1)` : ""}`);
  assert.ok(!stale.length, "known_p8.json lists cases that now agree: " + stale.join("; "));
  assert.ok(ONLY || built.size >= 40);
});
