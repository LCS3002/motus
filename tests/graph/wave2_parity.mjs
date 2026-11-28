/* Wave 2's nodes that take or give a mesh, a face, a box or a surface, against what Rhino 8's Grasshopper answered
   (tests/gh_parity/fixtures/wave2/wave2_shapes.json: made from extra_cases_wave2.py by make_fixtures.py as fixtures/wave2_shapes.json, then moved into wave2/, since parity.test.mjs reads every fixture beside it). Used by
   wave2.test.mjs; kept apart so the comparison can move into nodes.test.mjs as it is.

   How a mesh is compared (surfaces and breps are meshes in the engine):
   - with Grasshopper's mesh: as many vertices and faces, the same set of vertices (in any order), the same area,
     closed or open alike, the same volume when closed; and, when the vertices come in Grasshopper's order too, the same
     faces (a face may start at any of its corners) and the same colours.
   - with Grasshopper's surface or brep: the same bounding box, the same area, closed or open alike, the same volume
     when closed. Exactly for what is flat-sided; within 2 % for what is round (ROUND: a pipe, a sphere, a cylinder,
     a cone are 24 or 48 sided here), within 1 % for a ruled piece that is twisted (TWISTED: cut 8 by 8 here).
   - curves cut from a mesh (LOOSE): as many, closed or open alike, the same length and bounding box, since Rhino's
     come with extra points where they cross the mesh's edges.
   A box is { o, x, y, d } (its plane and from-to along x, y, z), a face { i } (its corners' numbers). */
import { Solver } from "../../groundtrack/desktop_web/graph/core/solver.js";
import { Tree, Shape, parsePath, pathText } from "../../groundtrack/desktop_web/graph/core/tree.js";
import { define, ofGuid } from "../../groundtrack/desktop_web/graph/core/registry.js";
import { TYPES } from "../../groundtrack/desktop_web/graph/core/types.js";
import { Paths } from "../../groundtrack/desktop_web/graph/core/paths.js";
import * as MS from "../../groundtrack/desktop_web/graph/core/mesh.js";
import "../../groundtrack/desktop_web/graph/nodes/index.js";

const ROUND = /^Surface\/(Freeform\/Pipe( Variable)?|Primitive\/(Sphere|Cylinder|Cone))$/, TWISTED = /^Surface\/Freeform\/(Ruled Surface|Loft|4Point Surface)$/, LOOSE = /^Intersect\/Mathematical\/Mesh \| Plane$/;

for (const type of ["number", "integer", "boolean", "text", "point", "vector", "plane", "domain", "colour", "curve", "mesh", "face", "box"])
  define({ id: "test.w2." + type, name: "src " + type, nick: "src", tab: "Test", panel: "Test", form: "tree", inputs: [], outputs: [{ nick: "D", name: "Data", type }], run: (_, node) => [node.params.tree] });

/** A mesh as a case writes it ({ v, f, c? }) as the engine's. */
export function meshOf(m) {
  return MS.fromFaces(Float32Array.from(m.v.flat()), m.f, m.c ? Uint8Array.from(m.c.flatMap((c) => c.slice(0, 3))) : undefined);
}
function given(spec) {
  const type = { polyline: "curve", line: "curve" }[spec.type] || spec.type, rows = Object.entries(spec.tree).map(([p, v]) => [parsePath(p), v]);
  const shape = () => { const off = [0]; for (const r of rows) off.push(off[off.length - 1] + r[1].length); return new Shape(rows.map((r) => r[0]), Uint32Array.from(off)); };
  if (type === "curve") {
    const P = [], start = [0];
    for (const [, items] of rows) for (const pl of items) { for (const p of pl) P.push(p[0], p[1], p[2]); start.push(P.length / 3); }
    return { type, tree: new Tree(new Paths(Float32Array.from(P), Uint32Array.from(start)), shape()) };
  }
  if (type === "mesh") return { type, tree: new Tree(rows.flatMap((r) => r[1].map(meshOf)), shape(), 1) };
  if (type === "face") return { type, tree: new Tree(rows.flatMap((r) => r[1]), shape(), 1) };
  if (type === "box") return { type, tree: new Tree(Float64Array.from(rows.flatMap((r) => r[1].flat())), shape(), 15) };
  const T = TYPES[type];
  return { type, tree: Tree.from(rows.map(([p, v]) => [p, type === "boolean" ? v.map(Number) : T.stride > 1 ? v.flat() : v]), T.stride, T.column || undefined) };
}

const num = (a, b, rel = 1e-6) => Math.abs(a - b) <= rel * Math.max(1, Math.abs(a), Math.abs(b));
const boxOf = (pts) => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (const p of pts) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], p[k]); b[3 + k] = Math.max(b[3 + k], p[k]); } return b; };
const lengthOf = (pts) => { let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]); return L; };
const sameBox = (a, b, rel) => { const size = Math.max(1, ...b.map(Math.abs)); return a.every((x, k) => Math.abs(x - b[k]) <= rel * size); };
const turned = (f) => { const k = f.indexOf(Math.min(...f)); return f.slice(k).concat(f.slice(0, k)).join(","); };

/** What differs between the engine's mesh and Grasshopper's mesh or brep, as text; "" when nothing does. */
export function meshDiffers(m, want, round, twisted) {
  if (!MS.isMesh(m)) return "not a mesh";
  if (!MS.vertices(m) && want.v && !want.v.length) return "";
  const rel = round ? 0.02 : twisted ? 0.01 : 1e-5, b = MS.bounds(m), a = MS.area(m).area, shut = MS.closed(m);
  if (!b || !sameBox(b, want.box, round ? 0.01 : 1e-5)) return `bounds ${(b || []).map((x) => +x.toFixed(4))} for ${want.box}`;
  if (!num(a, want.area, rel)) return `area ${a} for ${want.area}`;
  if (shut !== want.closed) return `closed ${shut} for ${want.closed}`;
  if (shut && want.volume !== undefined && !num(Math.abs(MS.volume(m).volume), Math.abs(want.volume), rel)) return `volume ${MS.volume(m).volume} for ${want.volume}`;
  if (want.type !== "mesh") return "";
  const V = MS.vertices(m), F = MS.faces(m);
  if (V !== want.v.length) return `${V} vertices for ${want.v.length}`;
  if (F.length !== want.f.length) return `${F.length} faces for ${want.f.length}`;
  const mine = [], key = (p, q) => p[0] - q[0] || p[1] - q[1] || p[2] - q[2], r5 = (p) => p.map((x) => Math.round(x * 1e4) / 1e4 + 0);
  for (let i = 0; i < V; i++) mine.push([m.P[3 * i], m.P[3 * i + 1], m.P[3 * i + 2]]);
  const inOrder = mine.every((p, i) => p.every((x, k) => Math.abs(x - want.v[i][k]) < 1e-4));
  if (!inOrder) {
    const s = mine.map(r5).sort(key), w = want.v.map(r5).sort(key);
    if (!s.every((p, i) => p.every((x, k) => Math.abs(x - w[i][k]) < 2e-4))) return "other vertices";
    return "";
  }
  const at = (v, f) => turned(f.map((i) => v.findIndex((p) => p.every((x, k) => Math.abs(x - v[i][k]) < 1e-4))));      // corners by where they are: vertices at one place count as one
  const fs = F.map((f) => at(mine, f)).sort(), ws = want.f.map((f) => at(want.v, f)).sort();
  if (fs.join(" ") !== ws.join(" ")) return `faces ${JSON.stringify(F).slice(0, 200)} for ${JSON.stringify(want.f).slice(0, 200)}`;
  if (want.c) { if (!m.colour) return "no colours"; for (let i = 0; i < V; i++) for (let k = 0; k < 3; k++) if (Math.abs(m.colour[3 * i + k] - want.c[i][k]) > 1) return "other colours"; }
  else if (m.colour) return "colours where Grasshopper has none";
  return "";
}

/* an output's items as the fixture writes them; a mesh stays the engine's */
const r9 = (x) => (Number.isFinite(x) ? x : String(x).replace("Infinity", "inf").replace("NaN", "nan"));
function items(t, type) {
  const v = t.values, s = t.stride, out = [];
  if (v instanceof Paths) { for (let i = 0; i < v.count; i++) { const pts = []; for (let j = v.start[i]; j < v.start[i + 1]; j++) pts.push([v.P[3 * j], v.P[3 * j + 1], v.P[3 * j + 2]]); out.push({ type: "polyline", points: pts }); } return out; }
  for (let i = 0; i < t.count; i++) {
    const a = s === 1 ? v[i] : Array.from(ArrayBuffer.isView(v) ? v.subarray(i * s, i * s + s) : v.slice(i * s, i * s + s));
    if (a === null || a === undefined) out.push(null);
    else if (MS.isMesh(a)) out.push(a);
    else if (type === "box" && a.length === 15) out.push({ type: "box", o: Array.from(a.slice(0, 3)), x: Array.from(a.slice(3, 6)), y: Array.from(a.slice(6, 9)), d: Array.from(a.slice(9, 15)) });
    else if (type === "face" && (Array.isArray(a) || ArrayBuffer.isView(a))) out.push({ type: "face", i: Array.from(a) });
    else if (type === "boolean" || (v instanceof Uint8Array && s === 1)) out.push(!!a);
    else if (s === 1) out.push(typeof a === "number" ? r9(a) : a);
    else if (s === 2) out.push({ type: "domain", t: a.map(r9) });
    else if (s === 3) out.push(a.map(r9));
    else if (s === 4 && v instanceof Uint8Array) out.push({ type: "colour", rgba: a });
    else if (s === 9) out.push({ type: "plane", o: a.slice(0, 3).map(r9), x: a.slice(3, 6).map(r9), y: a.slice(6, 9).map(r9) });
    else if (s === 15) out.push({ type: "box", o: a.slice(0, 3), x: a.slice(3, 6), y: a.slice(6, 9), d: a.slice(9, 15) });
    else out.push(a);
  }
  return out;
}
const nothing = (a) => a === "nan" || a === null || (Array.isArray(a) && a.every(nothing));
function close(a, b, key) {
  if (MS.isMesh(a)) return b && (b.type === "mesh" || b.type === "brep") ? !meshDiffers(a, b, ROUND.test(key), TWISTED.test(key)) : false;
  if (b === null && nothing(a)) return true;
  if (a && b && a.type === "polyline" && b.type === "polyline" && LOOSE.test(key)) {
    const shut = (p) => p.length > 2 && lengthOf([p[0], p[p.length - 1]]) < 1e-6;
    return shut(a.points) === shut(b.points) && num(lengthOf(a.points), lengthOf(b.points), 1e-5) && sameBox(boxOf(a.points), boxOf(b.points), 1e-5);
  }
  if (typeof a === "number" && typeof b === "number") return num(a, b);
  if (typeof a === "string" && typeof b === "string") return a.toLowerCase() === b.toLowerCase();
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => close(x, b[i], key));
  if (a && b && typeof a === "object" && typeof b === "object") { const ka = Object.keys(a), kb = Object.keys(b); return ka.length === kb.length && kb.every((k) => close(a[k], b[k], key)); }
  return a === b;
}
const brief = (rows) => JSON.stringify(rows, (k, v) => (MS.isMesh(v) ? `mesh ${MS.vertices(v)} v ${MS.faceCount(v)} f, area ${+MS.area(v).area.toFixed(6)}` : v && v.type === "mesh" ? `mesh ${v.v.length} v ${v.f.length} f, area ${v.area}` : v && v.type === "brep" ? `brep area ${v.area}${v.closed ? ", volume " + v.volume : ""}` : ArrayBuffer.isView(v) ? Array.from(v) : v));
function sliceOf(t, i) {
  const a = t.shape.offsets[i], b = t.shape.offsets[i + 1], v = t.values;
  if (v instanceof Paths) return a === 0 && b === v.count ? v : new Paths(v.P.slice(v.start[a] * 3, v.start[b] * 3), Uint32Array.from(v.start.slice(a, b + 1), (x) => x - v.start[a]));
  return v.slice(a * t.stride, b * t.stride);
}
/** A case of the fixture solved: what differs from Grasshopper's answer, as text; "" when nothing does; null when the node is not built. */
export function differs(c, full) {
  const def = ofGuid(c.guid);
  if (!def) return null;
  const nodes = [{ id: "n", type: def.id, inputs: {}, params: {} }], wires = [];
  c.inputs.forEach((spec, k) => {
    if (!spec || !def.inputs[k]) return;
    const g = given(spec);
    nodes.push({ id: "s" + k, type: "test.w2." + g.type, inputs: {}, params: { tree: g.tree } });
    wires.push({ from: ["s" + k, "D"], to: ["n", def.inputs[k].nick] });
  });
  const s = new Solver();
  s.load({ nodes, wires }); s.solve();
  const st = s.state("n"), cut = full ? 4000 : 400;
  for (let o = 0; o < c.outputs.length; o++) {
    const want = JSON.parse(JSON.stringify(c.outputs[o].tree).replaceAll('"type":"line"', '"type":"polyline"')), t = s.nodes.get("n").outputs ? s.nodes.get("n").outputs[o] : null;
    const got = t ? t.shape.paths.map((p, i) => [pathText(p), items(new Tree(sliceOf(t, i), Shape.list(t.shape.size(i)), t.stride), def.outputs[o].type)]) : [];
    const some = (rows) => rows.filter((r) => r[1].length);
    if (!close(some(got), some(want), c.key)) {
      let why = "";
      const g = some(got), w = some(want);
      if (g.length === w.length) g.forEach((r, i) => r[1].forEach((x, k) => { if (!why && MS.isMesh(x) && w[i][1][k] && w[i][1][k].box) why = meshDiffers(x, w[i][1][k], ROUND.test(c.key), TWISTED.test(c.key)); }));
      return `${c.outputs[o].nick}: ${brief(got).slice(0, cut)}\n      Grasshopper: ${brief(want).slice(0, cut)}${why ? "\n      (" + why + ")" : ""}${st.message ? "\n      (" + st.message + ")" : ""}`;
    }
  }
  return "";
}
