/* Package q2 (nodes/surface3.js): Network Surface, Patch, Fit Loft, Fillet Edge, the trims, Geodesic, Offset on Srf, and
   surfaces and breps cut by lines and curves, against what Rhino 8's Grasshopper answered (tests/gh_parity/fixtures/q2:
   made from extra_cases_q2.py by make_fixtures.py). As p9.test.mjs: a surface or brep is compared by its bounding box,
   area, closed or open, volume, and where Grasshopper's is one untrimmed face, 5 by 5 points on it; a curve against
   Grasshopper's NURBS curve by its ends, every point on it and its length within 1 %. Tolerances (a share of the size):
   1e-6 for what is cut or made of straight pieces; 1e-3 for what is fitted smooth (Fit Loft, Network Surface, a trimmed
   curved surface); 2e-3 for a rolling-ball fillet; 1e-2 for Patch (Rhino's is a fitted plate).
   Known differences: tests/gh_parity/known_q2.json, with their reason; they must still differ.
   MOTUS_NODES=<text>: only the nodes whose key holds it; MOTUS_NODES_ALL=1: every failure in full. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { Solver } from "../../groundtrack/desktop_web/graph/core/solver.js";
import { Tree, Shape, parsePath, pathText } from "../../groundtrack/desktop_web/graph/core/tree.js";
import { define, ofGuid } from "../../groundtrack/desktop_web/graph/core/registry.js";
import { TYPES } from "../../groundtrack/desktop_web/graph/core/types.js";
import { Paths } from "../../groundtrack/desktop_web/graph/core/paths.js";
import * as MS from "../../groundtrack/desktop_web/graph/core/mesh.js";
import "../../groundtrack/desktop_web/graph/nodes/index.js";
import { nurbsPts } from "../../groundtrack/desktop_web/graph/nodes/curve.js";
import { bsplineSurface, pointAt } from "../../groundtrack/desktop_web/graph/nodes/surface2.js";
import { meshOf } from "./wave2_parity.mjs";

const FIX = new URL("../gh_parity/fixtures/q2/", import.meta.url), KNOWN_FILE = new URL("../gh_parity/known_q2.json", import.meta.url);
const KNOWN = existsSync(KNOWN_FILE) ? JSON.parse(readFileSync(KNOWN_FILE, "utf8")) : {}, ONLY = process.env.MOTUS_NODES || "", ALL = !!process.env.MOTUS_NODES_ALL;
const TOL = [[/Patch/, 1e-2], [/Fillet Edge/, 2e-3], [/Fit Loft|Network Surface|Copy Trim|Retrim|Surface Split|Untrim/, 1e-3]];

for (const type of ["number", "integer", "boolean", "point", "vector", "plane", "domain", "domain2", "curve", "data"])
  define({ id: "test.q2." + type, name: "src " + type, nick: "src", tab: "Test", panel: "Test", form: "tree", inputs: [], outputs: [{ nick: "D", name: "Data", type }], run: (_, node) => [node.params.tree] });

/** A box (plane and three from-to) as a closed mesh of six faces, each its own brep face (as p9.test.mjs). */
function boxMesh(b) {
  const o = b.slice(0, 3), x = b.slice(3, 6), y = b.slice(6, 9), z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], P = [];
  for (const k of [0, 1]) for (const j of [0, 1]) for (const i of [0, 1]) { const a = b[9 + i], c = b[11 + j], d = b[13 + k]; P.push([0, 1, 2].map((q) => o[q] + x[q] * a + y[q] * c + z[q] * d)); }
  const ord = [0, 1, 3, 2, 4, 5, 7, 6], v = ord.map((k) => P[k]);
  return { v, f: [[0, 3, 2, 1], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7]] };
}
const withParts = (m) => { const st = MS.faceStarts(m), part = new Uint32Array(m.tri.length / 3); for (let i = 0; i + 1 < st.length; i++) for (let t = st[i]; t < st[i + 1]; t++) part[t] = i; m.part = part; return m; };
function item(kind, v) {
  if (kind === "srf") return bsplineSurface(v.pts, v.nu, v.deg[0], v.deg[1]);
  if (kind === "brep") return v.box ? withParts(meshOf(boxMesh(v.box))) : v.srf ? item("srf", v.srf) : withParts(meshOf(v.mesh));
  if (kind === "mesh") return meshOf(v);
  return v;
}
function feed(spec, nodes, wires, to, prefix) {
  if (spec.type === "node") {
    const def = ofGuid(spec.component);
    if (!def) throw new Error("not built: " + spec.component);
    const id = prefix + "n";
    nodes.push({ id, type: def.id, inputs: {}, params: {} });
    spec.inputs.forEach((s, k) => { if (s && def.inputs[k]) feed(s, nodes, wires, [id, def.inputs[k].nick], prefix + k); });
    wires.push({ from: [id, def.outputs[spec.out || 0].nick], to });
    return;
  }
  const kind = { polyline: "curve", line: "curve", srf: "data", brep: "data", mesh: "data" }[spec.type] || spec.type, rows = Object.entries(spec.tree).map(([p, v]) => [parsePath(p), v]);
  const shape = () => { const off = [0]; for (const r of rows) off.push(off[off.length - 1] + r[1].length); return new Shape(rows.map((r) => r[0]), Uint32Array.from(off)); };
  let tree;
  if (kind === "curve") {
    const P = [], start = [0];
    for (const [, items] of rows) for (const pl of items) { for (const p of pl) P.push(p[0], p[1], p[2]); start.push(P.length / 3); }
    tree = new Tree(new Paths(Float32Array.from(P), Uint32Array.from(start)), shape());
  } else if (kind === "data") tree = new Tree(rows.flatMap((r) => r[1].map((v) => item(spec.type, v))), shape(), 1);
  else { const T = TYPES[kind]; tree = Tree.from(rows.map(([p, v]) => [p, kind === "boolean" ? v.map(Number) : T.stride > 1 ? v.flat() : v]), T.stride, T.column || undefined); }
  nodes.push({ id: prefix, type: "test.q2." + kind, inputs: {}, params: { tree } });
  wires.push({ from: [prefix, "D"], to });
}

/* comparing */
const num = (a, b, rel = 1e-6) => Math.abs(a - b) <= rel * Math.max(1, Math.abs(a), Math.abs(b));
const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
function shapeDiffers(m, want, tol) {
  const b = MS.bounds(m), size = Math.max(1, ...(b || want.box).map(Math.abs)), a = MS.area(m).area, shut = MS.closed(m);
  if (want.uv && m.grid) for (let k = 0; k < 25; k++) { const p = pointAt(m, Math.floor(k / 5) / 4, (k % 5) / 4); if (dist(p, want.uv[k]) > Math.max(tol, 1e-6) * size) return `point at ${Math.floor(k / 5) / 4}, ${(k % 5) / 4}: ${p.map((x) => +x.toFixed(5))} for ${want.uv[k]}`; }
  if (!b || !b.every((x, k) => Math.abs(x - want.box[k]) <= tol * size + 1e-6)) return `bounds ${(b || []).map((x) => +x.toFixed(5))} for ${want.box}`;
  if (!num(a, want.area, tol + 1e-6)) return `area ${a} for ${want.area}`;
  if (shut !== want.closed) return `closed ${shut} for ${want.closed}`;
  if (shut && want.volume !== undefined && !num(Math.abs(MS.volume(m).volume), want.volume, tol + 1e-6)) return `volume ${MS.volume(m).volume} for ${want.volume}`;
  return "";
}
const onCurve = (pts, nb) => !curveWhy(pts, nb);
/** Why a polyline is not on Grasshopper's NURBS curve (its ends, its length, its furthest point), or "". */
function curveWhy(pts, nb) {
  const f = nurbsPts({ degree: nb.degree, cp: nb.points.flatMap((p) => p.slice(0, 3)), weights: nb.points.map((p) => p[3]), knots: [nb.knots[0], ...nb.knots, nb.knots[nb.knots.length - 1]] }, 1e-6).pts;
  let size = 1; for (const q of f) size = Math.max(size, ...q.map(Math.abs));
  const tol = 2e-4 * size;
  if (dist(pts[0], f[0]) > tol || dist(pts[pts.length - 1], f[f.length - 1]) > tol) return `ends ${+dist(pts[0], f[0]).toExponential(2)}, ${+dist(pts[pts.length - 1], f[f.length - 1]).toExponential(2)} apart`;
  let L = 0; for (let i = 1; i < pts.length; i++) L += dist(pts[i], pts[i - 1]);
  if (Math.abs(L - nb.length) > 0.01 * Math.max(nb.length, 1e-9)) return `length ${L} for ${nb.length}`;
  let worst = 0;
  for (const p of pts) { let best = Infinity; for (let i = 0; i + 1 < f.length; i++) { const a = f[i], ab = [0, 1, 2].map((k) => f[i + 1][k] - a[k]), l2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2, t = l2 > 0 ? Math.min(1, Math.max(0, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / l2)) : 0; best = Math.min(best, dist(p, [0, 1, 2].map((k) => a[k] + ab[k] * t))); } worst = Math.max(worst, best); }
  return worst > tol ? `a point ${+worst.toExponential(2)} off the curve (tolerance ${+tol.toExponential(2)}), length ${+L.toFixed(6)} for ${nb.length}` : "";
}
const nothing = (a) => a === null || a === "nan" || (typeof a === "number" && Number.isNaN(a)) || (Array.isArray(a) && a.every(nothing));
function close(a, b, tol) {
  if (MS.isMesh(a)) return b && (b.type === "brep" || b.type === "mesh") && !shapeDiffers(a, b, tol);
  if (b === null) return nothing(a);
  if (a && a.type === "polyline" && b.type === "nurbs") return onCurve(a.points, b);
  if (a && a.type === "polyline" && b.type === "polyline") return a.points.length === b.points.length && a.points.every((p, i) => dist(p, b.points[i]) <= 1e-6 * Math.max(1, ...b.points[i].map(Math.abs)));
  if (typeof a === "number" && typeof b === "number") return num(a, b, 1e-6);
  if (typeof a === "boolean" || typeof b === "boolean") return !!a === !!b;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => close(x, b[i], tol));
  if (a && b && typeof a === "object" && typeof b === "object") return Object.keys(b).every((k) => close(a[k], b[k], tol));
  return a === b;
}
function items(t, type) {
  const v = t.values, s = t.stride, out = [];
  if (v instanceof Paths) { for (let i = 0; i < v.count; i++) { const pts = []; for (let j = v.start[i]; j < v.start[i + 1]; j++) pts.push([v.P[3 * j], v.P[3 * j + 1], v.P[3 * j + 2]]); out.push(pts.length ? { type: "polyline", points: pts } : null); } return out; }
  for (let i = 0; i < t.count; i++) {
    const a = s === 1 ? v[i] : Array.from(v.subarray ? v.subarray(i * s, i * s + s) : v.slice(i * s, i * s + s));
    if (a === null || a === undefined) out.push(null);
    else if (MS.isMesh(a)) out.push(a);
    else if (type === "boolean" || (v instanceof Uint8Array && s === 1)) out.push(!!a);
    else out.push(a);
  }
  return out;
}
function sliceOf(t, i) {
  const a = t.shape.offsets[i], b = t.shape.offsets[i + 1], v = t.values;
  if (v instanceof Paths) return a === 0 && b === v.count ? v : new Paths(v.P.slice(v.start[a] * 3, v.start[b] * 3), Uint32Array.from(v.start.slice(a, b + 1), (x) => x - v.start[a]));
  return v.slice(a * t.stride, b * t.stride);
}
const brief = (x) => JSON.stringify(x, (k, v) => (MS.isMesh(v) ? `mesh ${MS.vertices(v)} v, area ${+MS.area(v).area.toFixed(6)}, box ${MS.bounds(v).map((q) => +q.toFixed(4))}${MS.closed(v) ? ", volume " + +MS.volume(v).volume.toFixed(6) : ""}` : v && v.type === "brep" ? `brep area ${v.area}, box ${v.box}${v.volume ? ", volume " + v.volume : ""}` : ArrayBuffer.isView(v) ? Array.from(v) : typeof v === "number" ? +v.toFixed(6) : v));
function differs(c) {
  const def = ofGuid(c.guid);
  if (!def) return null;
  const nodes = [{ id: "n", type: def.id, inputs: {}, params: {} }], wires = [];
  c.inputs.forEach((spec, k) => { if (spec && def.inputs[k]) feed(spec, nodes, wires, ["n", def.inputs[k].nick], "s" + k); });
  const s = new Solver();
  s.load({ nodes, wires }); s.solve();
  const st = s.state("n"), tol = (TOL.find(([re]) => re.test(c.key)) || [0, 1e-6])[1], cut = ALL ? 4000 : 500;
  for (let o = 0; o < c.outputs.length; o++) {
    const want = c.outputs[o].tree.filter((r) => r[1].length).map(([p, v]) => [p, v.map((x) => (x && x.type === "line" ? { ...x, type: "polyline" } : x))]), t = s.nodes.get("n").outputs ? s.nodes.get("n").outputs[o] : null;
    const got = t ? t.shape.paths.map((p, i) => [pathText(p), items(new Tree(sliceOf(t, i), Shape.list(t.shape.size(i)), t.stride), def.outputs[o].type)]).filter((r) => r[1].length) : [];
    if (!close(got, want, tol)) {
      let why = "";
      got.forEach((r, i) => r[1].forEach((x, k) => { const w = want[i] && want[i][1][k]; if (!why && MS.isMesh(x) && w && w.box) why = shapeDiffers(x, w, tol); if (!why && x && x.type === "polyline" && w && w.type === "nurbs") why = curveWhy(x.points, w); }));
      return `${c.outputs[o].nick}: ${brief(got).slice(0, cut)}\n      Grasshopper: ${brief(want).slice(0, cut)}${why ? "\n      (" + why + ")" : ""}${st.message ? "\n      (" + st.message + ")" : ""}`;
    }
  }
  return "";
}

test("q2: fitted surfaces, fillets, trims and cuts as Grasshopper answered", () => {
  const book = { cases: readdirSync(FIX).filter((f) => f.endsWith(".json")).sort().flatMap((f) => JSON.parse(readFileSync(new URL(f, FIX), "utf8")).cases) }, bad = [], stale = [], nodes = new Set(), built = new Set();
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
  console.log(`q2: nodes with Grasshopper's answers: ${nodes.size}, built: ${built.size}, cases agreeing: ${pass}, differing: ${bad.length}, known differences: ${known}`);
  const show = ALL ? bad : bad.slice(0, 14);
  assert.ok(!bad.length, `${bad.length} cases differ from Grasshopper:\n  - ${show.join("\n  - ")}${bad.length > show.length ? `\n  … ${bad.length - show.length} more (MOTUS_NODES_ALL=1)` : ""}`);
  assert.ok(!stale.length, "known_q2.json lists cases that now agree: " + stale.join("; "));
});
