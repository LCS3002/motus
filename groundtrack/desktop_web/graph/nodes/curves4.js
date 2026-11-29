/* motus · Nodes: the last Curve, Vector and Intersect nodes, point clouds. Each checked against Grasshopper's own answers
   (cases in tests/gh_parity/extra_cases_q3.py: nodes.test.mjs for frames and curves, tests/graph/q3.test.mjs for the rest).
   A point cloud is { kind: "cloud", P, N, C, X, H }: its points (3 numbers each), and where it has them their normals,
   colours (r, g, b, a), extra values and hidden flags. The view does not draw a cloud: cloudPoints gives its points.
   Construct Exotic Date is in maths2.js; the Point Cloud container in display2.js (it lets points through as they are). */
import { gh } from "./kit.js";
import { define, get } from "../core/registry.js";
import { Tree } from "../core/tree.js";
import { numberText } from "../core/types.js";
import * as MS from "../core/mesh.js";
import { add, sub, mul, dot, cross, len, unit, O, X, Y, plane, perp } from "./vector.js";
import { need, pts, poly, at, tangent, nurbsPts, arcSteps } from "./curve.js";
import { curveOf } from "./curves2.js";
import { meshBoolean } from "./mesh2.js";
import { sphereGrid } from "./surface2.js";

const E = "each", TAU = 2 * Math.PI;
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
const warn = (node, text) => {                                      // a warning; several of one run (or of runs) one under another
  if (!node || node.status === "error") return;
  node.message = node.status === "warning" && node.message && !node.message.split("\n").includes(text) ? node.message + "\n" + text : node.status === "warning" && node.message ? node.message : text;
  node.status = "warning";
};
/** A node ports.js does not have: [nick, name, type, access, optional, value] in, [nick, name, type, "list" | "tree"] out. */
function later(key, guid, ins, outs, run, form = E) {
  const [tab, panel, ...rest] = key.split("/"), name = rest.join("/"), id = slug(tab) + "." + slug(name);
  if (get(id)) return;
  define({ id, guid, name, tab, panel, form, run,
    inputs: ins.map(([nick, nm, type, access, optional, value]) => ({ nick, name: nm, type, access: access || "item", optional: !!optional, ...(value !== undefined ? { value } : {}) })),
    outputs: outs.map(([nick, nm, type, kind]) => ({ nick, name: nm, type, list: kind === "list", ...(kind === "tree" ? { tree: true, last: true } : {}) })) });      // a tree: a branch {run; k} each
}
/** Rhino's length of a vector (ON_3dVector::Length: by its largest part), so that ties fall as they do there. */
function rlen(x, y, z) {
  let a = Math.abs(x), b = Math.abs(y), c = Math.abs(z), t;
  if (b >= a && b >= c) { t = a; a = b; b = t; } else if (c >= a && c >= b) { t = a; a = c; c = t; }
  if (a > 2.2250738585072014e-308) { t = 1 / a; b *= t; c *= t; return a * Math.sqrt(1 + b * b + c * c); }
  return a > 0 && Number.isFinite(a) ? a : 0;
}
const dist = (p, q) => rlen(q[0] - p[0], q[1] - p[1], q[2] - p[2]);

/* ---------- Perp Frame: the frame carried along the polyline without twisting ---------- */
/** Grasshopper's first frame on a straight piece: a world axis square to it where there is one (z, then x, then y), else Rhino's perpendicular. */
const startX = (T) => (T[2] === 0 ? [0, 0, 1] : T[0] === 0 ? [1, 0, 0] : T[1] === 0 ? [0, 1, 0] : unit(perp(T)));
gh("Curve/Analysis/Perp Frame", { form: E, run: ([c, t]) => {
  const q = pts(need(c)), n = q.length, e = 1e-9 * n, dir = (i) => unit(sub(q[i + 1], q[i]));
  if (!(t >= -e && t <= n - 1 + e)) throw new Error("Perpendicular frame could not be solved");
  t = Math.min(n - 1, Math.max(0, t));
  let s = Math.floor(t);
  if (s === t && s > 0) s--;                                         // on a corner: the piece that comes into it
  s = Math.min(s, n - 2);
  let x = startX(dir(0));
  for (let i = 1; i <= s; i++) { const N = dir(i), w = sub(x, mul(N, dot(x, N))); x = len(w) < 1e-12 ? startX(N) : unit(w); }   // over each corner: x laid square to the next piece
  return [plane(at(c, t), x, unit(cross(dir(s), x)))];
} });

/* ---------- Blend Curve Pt: a blend from A's end to B's start through P, one bulge for both ends ---------- */
const BULGE_MAX = 290 / 3;                                           // the most Grasshopper bulges a blend (read off its answers)
gh("Curve/Spline/Blend Curve Pt", { form: E, run: ([a, b, p, k], node) => {
  a = need(a); b = need(b);
  let cont = k === undefined || k === null ? 2 : k;
  if (cont < 1) { warn(node, "Invalid continuity, tangency assumed"); cont = 1; } else if (cont > 2) { warn(node, "Invalid continuity, curvature assumed"); cont = 2; }
  const pa = at(a, a.points - 1), pb = at(b, 0), ta = tangent(a, a.points - 1), tb = tangent(b, 0), d = len(sub(pb, pa));
  if (d < 1e-12) return [poly([pa, pb])];
  const part = (s) => {                                              // the blend at s as A(s) + f H(s), f the bulge
    const u = 1 - s;
    if (cont === 1) { const B1 = 3 * u * u * s, B2 = 3 * u * s * s; return [add(mul(pa, u * u * u + B1), mul(pb, B2 + s * s * s)), mul(sub(mul(ta, B1), mul(tb, B2)), d)]; }
    const B = [u ** 5, 5 * u ** 4 * s, 10 * u ** 3 * s * s, 10 * u * u * s ** 3, 5 * u * s ** 4, s ** 5];
    return [add(mul(pa, B[0] + B[1] + B[2]), mul(pb, B[3] + B[4] + B[5])), mul(sub(mul(ta, B[1] + 2 * B[2]), mul(tb, 2 * B[3] + B[4])), 0.4 * d)];
  };
  const fit = (s) => { const [A, H] = part(s), hh = dot(H, H), f = hh > 0 ? Math.min(BULGE_MAX, Math.max(0, dot(sub(p, A), H) / hh)) : 0; return [len(sub(add(A, mul(H, f)), p)), f, s]; };
  const tol = 1e-6 * Math.max(1, d, len(p)), w = clamp01(dot(sub(p, pa), sub(pb, pa)) / (d * d));
  let best = [len(sub(add(pa, mul(sub(pb, pa), w)), p)), 0, w];      // P on the straight line between: no bulge (a fit at once)
  if (best[0] > tol) {
    for (let i = 0; i <= 400; i++) { const r = fit(i / 400); if (r[0] < best[0]) best = r; }
    let lo = Math.max(0, best[2] - 1 / 400), hi = Math.min(1, best[2] + 1 / 400);
    for (let it = 0; it < 80; it++) { const m1 = lo + (hi - lo) * 0.381966, m2 = lo + (hi - lo) * 0.618034; if (fit(m1)[0] < fit(m2)[0]) hi = m2; else lo = m1; }
    const r = fit((lo + hi) / 2);
    if (r[0] < best[0]) best = r;
  }
  if (best[0] > tol) warn(node, "Blend could not be fitted to point.");
  const f = best[1], h = 0.4 * f * d;
  const nc = cont === 1 ? curveOf(3, [pa, add(pa, mul(ta, f * d)), sub(pb, mul(tb, f * d)), pb], [0, 0, 0, 0, 1, 1, 1, 1])
    : curveOf(5, [pa, add(pa, mul(ta, h)), add(pa, mul(ta, 2 * h)), sub(pb, mul(tb, 2 * h)), sub(pb, mul(tb, h)), pb], [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1]);
  return [poly(nurbsPts(nc).pts)];
} });

/* ---------- point clouds ---------- */
export const isCloud = (v) => !!v && v.kind === "cloud";
export const cloud = (P, { N = null, C = null, X = null, H = null } = {}) => ({ kind: "cloud", P, N, C, X, H });
export const cloudCount = (c) => c.P.length / 3;
/** A cloud's points as [x, y, z] each: what the view can draw of it. */
export function cloudPoints(c) { const o = []; for (let i = 0; i < c.P.length; i += 3) o.push([c.P[i], c.P[i + 1], c.P[i + 2]]); return o; }
const triples = (a) => { const o = []; for (let i = 0; i < a.length; i += 3) o.push([a[i], a[i + 1], a[i + 2]]); return o; };
const quads = (a) => { const o = []; for (let i = 0; i < a.length; i += 4) o.push([a[i], a[i + 1], a[i + 2], a[i + 3]]); return o; };
/** What comes into a cloud input: a cloud, or a point as a cloud of one (as Grasshopper casts it). */
function asCloud(v) {
  if (isCloud(v)) return v;
  if (v && v.length === 3 && typeof v[0] === "number") return cloud(Float64Array.from(v));
  throw new Error("A point cloud is needed");
}
const ANYCLOUD = { Cloud: { type: undefined } };                    // a cloud input takes points too (core/types.js has no cloud conversion)
const NO_CLOUD = Object.freeze({ kind: "cloud", P: new Float64Array(0), N: null, C: null, X: null, H: null });     // Attributes with no cloud wired: one to start from (so its lists sit at {path; 0}, as Grasshopper)
/** The cloud of these points of c, each with what it carries. */
function picked(c, ids) {
  const take = (a, s, C) => { if (!a) return null; const o = new C(ids.length * s); ids.forEach((i, k) => { for (let j = 0; j < s; j++) o[k * s + j] = a[i * s + j]; }); return o; };
  return cloud(take(c.P, 3, Float64Array), { N: take(c.N, 3, Float64Array), C: take(c.C, 4, Uint8Array), X: take(c.X, 1, Float64Array), H: take(c.H, 1, Uint8Array) });
}

gh("Vector/Point/Point Cloud Attributes", { form: E, in: { Cloud: { type: undefined, value: NO_CLOUD } }, run: ([c, L, Nn, Cc, Xx, Hh], node) => {
  c = c === undefined || c === null ? null : asCloud(c);
  const given = (l) => (l && l.length ? Array.from(l) : null);
  let P = given(L) ? given(L).map((p) => [p[0], p[1], p[2]]) : c ? cloudPoints(c) : [];
  const n = P.length, fitted = (l, what) => {                       // a list fitted to the points: its last repeated or the rest left out (one item: for every point, quietly)
    if (!l) return null;
    if (l.length !== n && l.length !== 1) warn(node, `Number of ${what} and point locations do not match`);
    return Array.from({ length: n }, (_, i) => l[Math.min(i, l.length - 1)]);
  };
  const N = fitted(given(Nn) ? given(Nn).map((v) => [v[0], v[1], v[2]]) : c && c.N ? triples(c.N) : null, "normal vectors");
  const C = fitted(given(Cc) ? given(Cc).map((v) => [v[0], v[1], v[2], v[3]]) : c && c.C ? quads(c.C) : null, "colours");
  const Xv = fitted(given(Xx) || (c && c.X ? Array.from(c.X) : null), "extra values");
  const H = fitted(given(Hh) ? given(Hh).map(Boolean) : c && c.H ? Array.from(c.H, Boolean) : null, "hidden values");
  if (!n) return [null, [], [], [], [], []];
  const out = cloud(Float64Array.from(P.flat()), { N: N && Float64Array.from(N.flat()), C: C && Uint8Array.from(C.flat()), X: Xv && Float64Array.from(Xv), H: H && Uint8Array.from(H, Number) });
  return [out, P, N || [], C || [], Xv || [], H || []];
} });
gh("Vector/Point/Point Cloud Closest Point", { form: E, in: ANYCLOUD, run: ([p, c]) => {
  c = asCloud(c);
  let bi = -1, bd = Infinity;
  for (let i = 0, n = cloudCount(c); i < n; i++) { const d = dist(p, [c.P[3 * i], c.P[3 * i + 1], c.P[3 * i + 2]]); if (d < bd) { bd = d; bi = i; } }
  if (bi < 0) throw new Error("The cloud has no points");
  return [[c.P[3 * bi], c.P[3 * bi + 1], c.P[3 * bi + 2]], bi, bd];
} });
/** Reduce: as many points as asked for, picked at random (one taken out at a time, the last put in its place, as Grasshopper);
    as many as the cloud has or more, or none: nothing. The same cloud and count give the same points each time. */
gh("Vector/Point/Reduce Point Cloud", { form: E, in: ANYCLOUD, run: ([c, k]) => {
  c = asCloud(c);
  const n = cloudCount(c);
  if (!(k > 0) || k >= n) return [null];
  const ids = Array.from({ length: n }, (_, i) => i);
  let s = (n * 2654435761 + k * 40503) >>> 0;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  while (ids.length > k) { const j = Math.floor(rnd() * ids.length); ids[j] = ids[ids.length - 1]; ids.pop(); }
  return [picked(c, ids)];
} });

/* Sections of a cloud: the points within 0.1 of the plane (Grasshopper's fixed thickness), laid onto it, joined into one
   open polyline: from the first in the cloud, the nearest point left to either end joined on (to the tail when as near);
   a point nearer than 0.05 to the end it would join is left out. One point: no curve. */
const PC_TOL = 0.1, PC_MIN = 0.05;
function section(c, o, u) {
  const P = c.P, on = [];
  for (let i = 0; i < P.length; i += 3) { const p = [P[i], P[i + 1], P[i + 2]], h = dot(sub(p, o), u); if (Math.abs(h) <= PC_TOL) on.push(sub(p, mul(u, h))); }
  if (on.length < 2) return null;
  const used = new Uint8Array(on.length), line = [on[0]];
  used[0] = 1;
  for (let left = on.length - 1; left > 0; left--) {
    const head = line[0], tail = line[line.length - 1];
    let it = -1, dt = Infinity, ih = -1, dh = Infinity;
    for (let i = 0; i < on.length; i++) if (!used[i]) { const a = dist(tail, on[i]), b = dist(head, on[i]); if (a < dt) { dt = a; it = i; } if (b < dh) { dh = b; ih = i; } }
    if (dt <= dh) { used[it] = 1; if (dt >= PC_MIN) line.push(on[it]); } else { used[ih] = 1; if (dh >= PC_MIN) line.unshift(on[ih]); }
  }
  return line.length >= 2 ? poly(line) : null;
}
gh("Intersect/Mathematical/Point Cloud Section", { form: E, in: ANYCLOUD, out: { Curves: { type: "curve", list: true } }, run: ([c, pl]) => {
  const l = section(asCloud(c), O(pl), unit(cross(X(pl), Y(pl))));
  return [l ? [l] : []];
} });
/** Contours: planes square to the direction, a distance apart (a tenth of the cloud's depth unless given), from the cloud's
    lowest point along it; limited: from Start to Start + Direction only. */
gh("Intersect/Mathematical/Point Cloud Contour", { form: E, in: ANYCLOUD, out: { Curves: { type: "curve", list: true } }, run: ([c, s, dir, step, limit]) => {
  c = asCloud(c);
  const D = dir && len(dir) > 0 ? dir : [0, 0, 1], u = unit(D), P = c.P;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < P.length; i += 3) { const h = P[i] * u[0] + P[i + 1] * u[1] + P[i + 2] * u[2]; lo = Math.min(lo, h); hi = Math.max(hi, h); }
  if (!(hi >= lo)) return [[]];
  const d = step > 0 ? step : (hi - lo) / 10, out = [];
  const a = limit ? (s ? dot(s, u) : lo) : lo, end = limit ? a + len(D) : hi, eps = 1e-9 * Math.max(1, Math.abs(a), Math.abs(end));
  for (let k = 0; d > 0 ? a + k * d <= end + eps : k === 0; k++) { const l = section(c, mul(u, a + k * d), u); if (l) out.push(l); if (k > 100000) break; }
  return [out];
} });

/* ---------- Params > Primitive: Font, Shader, Earth Anchor Point, as the text Grasshopper shows of them ---------- */
const FONTS = ["Arial", "Arial Black", "Bahnschrift", "Calibri", "Cambria", "Cambria Math", "Candara", "Comic Sans MS", "Consolas", "Constantia", "Corbel", "Courier New",
  "Ebrima", "Franklin Gothic Medium", "Gabriola", "Gadugi", "Georgia", "Impact", "Ink Free", "Javanese Text", "Leelawadee UI", "Lucida Console", "Lucida Sans Unicode",
  "Malgun Gothic", "Microsoft Sans Serif", "Microsoft YaHei", "MS Gothic", "MV Boli", "Myanmar Text", "Nirmala UI", "Palatino Linotype", "Segoe Print", "Segoe Script",
  "Segoe UI", "Segoe UI Symbol", "SimSun", "Sitka", "Sylfaen", "Symbol", "Tahoma", "Times New Roman", "Trebuchet MS", "Verdana", "Webdings", "Wingdings", "Yu Gothic"];
const FONT = new Map(FONTS.map((f) => [f.toLowerCase(), f]));
/** What an item of a tree is, in Grasshopper's words: [value, kind]. */
function kindOf(t, i) {
  const v = t.values, s = t.stride;
  if (s === 3) return [Array.from(v.subarray(3 * i, 3 * i + 3)), "Point"];
  if (s === 4) return [Array.from(v.subarray(4 * i, 4 * i + 4)), "Colour"];
  if (s === 9) return [Array.from(v.subarray(9 * i, 9 * i + 9)), "Plane"];
  const x = v[i];
  if (v instanceof Uint8Array) return [!!x, "Boolean"];
  if (v instanceof Int32Array) return [x, "Integer"];
  if (typeof x === "number") return [x, "Number"];
  if (typeof x === "string") return [x, "Text"];
  return [x, x && x.kind === "mesh" ? "Mesh" : x && x.points !== undefined ? "Curve" : "Data"];
}
function primitive(name, nick, guid, to, conv) {
  const id = "params." + slug(name);
  if (get(id)) return;
  define({ id, guid, name, nick, tab: "Params", panel: "Primitive", form: "tree", inputs: [{ nick, name, access: "tree", optional: true }], outputs: [{ nick, name, type: "text" }],
    run: ([t], node) => {
      if (!t) return [t];
      const items = [];
      for (let i = 0; i < t.count; i++) {
        const [v, kind] = kindOf(t, i), r = v === null || v === undefined ? null : conv(v, kind);
        if (r === undefined) warn(node, `Data conversion failed from ${kind} to ${to}`);
        items.push(r === undefined ? null : r);
      }
      return [new Tree(items, t.shape, 1)];
    } });
}
primitive("Font", "Font", "91cba8ac-25ed-4ce5-9c14-59e806e573eb", "Font", (v, k) => {
  if (k !== "Text") return undefined;
  const f = FONT.get(v.trim().toLowerCase());
  return f ? f + " Standard" : "[Not on device] " + v.trim();
});
primitive("Shader", "Shader", "288cfe66-f3dc-4c9a-bb96-ef81f47fe724", "Shader", (v, k) => (k === "Colour" || k === "Text" ? "Display Material" : undefined));
primitive("Earth Anchor Point", "Anchor", "b3e57997-7c12-42cb-930e-eb74b6b7988f", "Earth Location", (v, k) => {
  if (k === "Plane") return "Unknown";
  if (k !== "Text") return undefined;
  const n = v.split(",").map((x) => x.trim()).filter(Boolean).map(Number);
  return n.length === 2 && n.every(Number.isFinite) ? `${numberText(n[0])}, ${numberText(n[1])} : ` : undefined;
});

/* ---------- Box Slits, Region Slits: two that cross each cut halfway along the line where their middles meet ---------- */
/** A box (plane, then x, y and z from-to) as six four-sided faces, outward. */
function boxMesh(o, ax, iv) {
  const at3 = (i, j, k) => add(add(add(o, mul(ax[0], iv[0][i])), mul(ax[1], iv[1][j])), mul(ax[2], iv[2][k]));
  const v = [at3(0, 0, 0), at3(1, 0, 0), at3(1, 1, 0), at3(0, 1, 0), at3(0, 0, 1), at3(1, 0, 1), at3(1, 1, 1), at3(0, 1, 1)];
  return MS.fromFaces(Float32Array.from(v.flat()), [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]);
}
/** A slab: its middle plane (centre, normal), half its thickness, and the box itself. Not a slab (two sides as thin): null. */
function slab(b) {
  const o = [b[0], b[1], b[2]], x = unit([b[3], b[4], b[5]]), y = unit([b[6], b[7], b[8]]), ax = [x, y, cross(x, y)], iv = [[b[9], b[10]], [b[11], b[12]], [b[13], b[14]]];
  const size = iv.map((r) => Math.abs(r[1] - r[0])), order = [0, 1, 2].sort((i, j) => size[i] - size[j]);
  const box = { o, ax, iv: iv.map((r) => [Math.min(...r), Math.max(...r)]) };
  if (!(size[order[0]] < size[order[1]] - 1e-9 * Math.max(1, size[order[1]]))) return { box, thin: null };
  const t = order[0], c = add(add(add(o, mul(ax[0], (iv[0][0] + iv[0][1]) / 2)), mul(ax[1], (iv[1][0] + iv[1][1]) / 2)), mul(ax[2], (iv[2][0] + iv[2][1]) / 2));
  return { box, thin: { c, n: ax[t], half: size[t] / 2 } };
}
/** The line where two planes (point, normal) meet: [a point, its direction (not unit)], or null when they run alike. */
function meet(c1, n1, c2, n2) {
  const d = cross(n1, n2), dd = dot(d, d);
  if (dd < 1e-18) return null;
  const h1 = dot(n1, c1), h2 = dot(n2, c2);
  return [mul(add(mul(cross(n2, d), h1), mul(cross(d, n1), h2)), 1 / dd), d];
}
/** The stretch of the line p + s d (d unit) inside a box: [s0, s1] or null. */
function inBox(p, d, { o, ax, iv }) {
  let s0 = -Infinity, s1 = Infinity;
  for (let k = 0; k < 3; k++) {
    const a = dot(sub(p, o), ax[k]), v = dot(d, ax[k]);
    if (Math.abs(v) < 1e-12) { if (a < iv[k][0] - 1e-9 || a > iv[k][1] + 1e-9) return null; continue; }
    let t0 = (iv[k][0] - a) / v, t1 = (iv[k][1] - a) / v;
    if (t0 > t1) [t0, t1] = [t1, t0];
    s0 = Math.max(s0, t0); s1 = Math.min(s1, t1);
  }
  return s1 > s0 ? [s0, s1] : null;
}
/** Who of two takes which half of where they cross: "start" (the first takes the half from the line's start), "end", or null
    (neither cut would reach an edge: they are left as they are). `first`: the order tried when both would. */
function halves(a, b, e, first) {
  const L0 = Math.max(a[0], b[0]), L1 = Math.min(a[1], b[1]);
  if (!(L1 - L0 > e)) return null;
  const sA = Math.abs(L0 - a[0]) < e, eA = Math.abs(L1 - a[1]) < e, sB = Math.abs(L0 - b[0]) < e, eB = Math.abs(L1 - b[1]) < e;
  const can = { start: sA && eB, end: eA && sB }, other = first === "start" ? "end" : "start";
  const side = can[first] ? first : can[other] ? other : null;
  return side && { side, L0, L1, M: (L0 + L1) / 2 };
}
later("Intersect/Shape/Box Slits", "2d3b6ef3-5c26-4e2f-bcb3-8ffb9fb0f7c3", [["B", "Boxes", "box", "list"], ["G", "Gap", "number", "item", true, 0]],
  [["B", "Breps", "mesh", "tree"], ["T", "Topology", "integer", "tree"]], ([bs, G], node) => {
    const S = Array.from(bs || [], slab), g = G > 0 ? G : 0, cuts = S.map(() => []);
    let size = 1;
    for (const s of S) for (let k = 0; k < 3; k++) size = Math.max(size, Math.abs(dot(s.box.o, s.box.ax[k])) + Math.abs(s.box.iv[k][0]) + Math.abs(s.box.iv[k][1]));
    const big = 10 * size, e = 1e-7 * size;
    if (S.some((s) => !s.thin)) warn(node, "Box must be a clear slab, in that one dimension is clearly shorter than the other two");
    for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) {
      const A = S[i].thin, B = S[j].thin;
      if (!A || !B) continue;
      const m = meet(A.c, A.n, B.c, B.n);
      if (!m) continue;
      let d = unit(m[1]);
      const big3 = [0, 1, 2].reduce((q, k) => (Math.abs(d[k]) > Math.abs(d[q]) + 1e-12 ? k : q), 0);
      if (d[big3] < 0) d = mul(d, -1);                                 // along the world's way (Grasshopper's halves do not follow the order of the two)
      const a = inBox(m[0], d, S[i].box), b = inBox(m[0], d, S[j].box), h = a && b && halves(a, b, e, "start");
      if (!h) continue;
      const cut = (own, by, away) => {                                  // by's slab (widened by the gap), from the middle to past own's end
        const w = cross(by.n, d), r = away ? [h.M, h.M + big] : [h.M - big, h.M];
        cuts[own].push(boxMesh(m[0], [by.n, d, w], [[dot(sub(by.c, m[0]), by.n) - by.half - g, dot(sub(by.c, m[0]), by.n) + by.half + g], r, [-big, big]]));
      };
      cut(i, B, h.side === "end"); cut(j, A, h.side !== "end");
    }
    return [S.map((s, i) => (s.thin ? [cuts[i].reduce((mm, c) => meshBoolean(mm, c, "difference"), boxMesh(s.box.o, s.box.ax, s.box.iv))] : [])), S.map(() => [])];
  });

/* Region Slits: a slit W wide, centred on where the two planes meet, from the middle of their overlap (and G past it) out
   through the edge; the first takes the half along the meeting line (its normal across the second's, the curves' own way round). */
const clamp01 = (x) => Math.min(1, Math.max(0, x));
function inPoly(q, p, tol = 0) {                                    // even-odd; within tol of an edge counts as in (from vector2.js)
  let c = false;
  for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
    const a = q[i], b = q[j], ab = [b[0] - a[0], b[1] - a[1]], l2 = ab[0] * ab[0] + ab[1] * ab[1];
    if (tol > 0) { const t = l2 > 0 ? clamp01(((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1]) / l2) : 0; if (Math.hypot(p[0] - a[0] - ab[0] * t, p[1] - a[1] - ab[1] * t) <= tol) return true; }
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < a[0] + (p[1] - a[1]) / (b[1] - a[1]) * (b[0] - a[0])) c = !c;
  }
  return c;
}
function cut2(p, q, r, s, eps) {                                    // where 2D segments pq and rs meet (from vector2.js)
  const d1 = [q[0] - p[0], q[1] - p[1]], d2 = [s[0] - r[0], s[1] - r[1]], w = [r[0] - p[0], r[1] - p[1]], den = d1[0] * d2[1] - d1[1] * d2[0];
  const l1 = Math.hypot(...d1), l2 = Math.hypot(...d2);
  if (!l1 || !l2) return [];
  if (Math.abs(den) > 1e-12 * l1 * l2) {
    const t = (w[0] * d2[1] - w[1] * d2[0]) / den, u = (w[0] * d1[1] - w[1] * d1[0]) / den, et = eps / l1, eu = eps / l2;
    return t >= -et && t <= 1 + et && u >= -eu && u <= 1 + eu ? [[clamp01(t), clamp01(u)]] : [];
  }
  if (Math.abs(w[0] * d1[1] - w[1] * d1[0]) / l1 > eps) return [];
  const on1 = (x) => ((x[0] - p[0]) * d1[0] + (x[1] - p[1]) * d1[1]) / (l1 * l1), on2 = (x) => ((x[0] - r[0]) * d2[0] + (x[1] - r[1]) * d2[1]) / (l2 * l2), out = [];
  const add2 = (t, u) => { if (t >= -eps / l1 && t <= 1 + eps / l1 && u >= -eps / l2 && u <= 1 + eps / l2) out.push([clamp01(t), clamp01(u)]); };
  add2(on1(r), 0); add2(on1(s), 1); add2(0, on2(p)); add2(1, on2(q));
  return out;
}
/** Polygons A and B (lists of 2D rings) put together by keep(inA, inB): rings, inside on the left (from vector2.js). */
function overlay(A, B, keep) {
  const rings = [...A, ...B], edges = [];
  let size = 1;
  for (const r of rings) for (const p of r) size = Math.max(size, Math.abs(p[0]), Math.abs(p[1]));
  const eps = 1e-9 * size;
  for (const r of rings) for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; if (Math.hypot(q[0] - p[0], q[1] - p[1]) > eps) edges.push({ p, q, ts: [0, 1] }); }
  for (let i = 0; i < edges.length; i++) for (let j = i + 1; j < edges.length; j++) for (const [t, u] of cut2(edges[i].p, edges[i].q, edges[j].p, edges[j].q, eps)) { edges[i].ts.push(t); edges[j].ts.push(u); }
  const V = [], id = (p) => { for (let k = 0; k < V.length; k++) if (Math.abs(V[k][0] - p[0]) <= eps && Math.abs(V[k][1] - p[1]) <= eps) return k; V.push(p); return V.length - 1; };
  const seen = new Set(), pieces = [];
  for (const e of edges) {
    const ts = [...new Set(e.ts)].sort((a, b) => a - b), at2 = (t) => [e.p[0] + (e.q[0] - e.p[0]) * t, e.p[1] + (e.q[1] - e.p[1]) * t];
    for (let k = 0; k + 1 < ts.length; k++) {
      const a = id(at2(ts[k])), b = id(at2(ts[k + 1])), key = Math.min(a, b) + "," + Math.max(a, b);
      if (a === b || seen.has(key)) continue;
      seen.add(key); pieces.push([a, b]);
    }
  }
  const ins = (p) => keep(A.map((r) => inPoly(r, p)), B.map((r) => inPoly(r, p))), out = new Map(), kept = [];
  for (const [a, b] of pieces) {
    const p = V[a], q = V[b], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], l = Math.hypot(q[0] - p[0], q[1] - p[1]), n = [-(q[1] - p[1]) / l, (q[0] - p[0]) / l], d = Math.max(eps * 10, l * 1e-6);
    const left = ins([m[0] + n[0] * d, m[1] + n[1] * d]), right = ins([m[0] - n[0] * d, m[1] - n[1] * d]);
    if (left === right) continue;
    const e = left ? [a, b] : [b, a];
    kept.push(e);
    if (!out.has(e[0])) out.set(e[0], []);
    out.get(e[0]).push(e);
  }
  const used = new Set(), res = [];
  for (const e0 of kept) {
    if (used.has(e0)) continue;
    const loop = [e0[0]];
    let e = e0;
    used.add(e);
    for (let g = 0; g < kept.length && e[1] !== e0[0]; g++) {
      const din = [V[e[1]][0] - V[e[0]][0], V[e[1]][1] - V[e[0]][1]];
      let best = null, ba = Infinity;
      for (const f of out.get(e[1]) || []) {
        if (used.has(f)) continue;
        const dout = [V[f[1]][0] - V[f[0]][0], V[f[1]][1] - V[f[0]][1]], ang = Math.atan2(din[0] * dout[1] - din[1] * dout[0], din[0] * dout[0] + din[1] * dout[1]);
        if (ang < ba) { ba = ang; best = f; }
      }
      if (!best) break;
      loop.push(e[1]); used.add(best); e = best;
    }
    if (loop.length >= 3) res.push(loop.map((k) => V[k]));
  }
  return res;
}
const area2 = (q) => { let s = 0; for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
/** A closed planar curve as a region: its plane (o, x, y, normal the curve's own way round) and its corners there. */
function region(c) {
  const q = pts(need(c));
  if (q.length < 4 || len(sub(q[0], q[q.length - 1])) > 1e-9 * Math.max(1, len(q[0]))) throw new Error("A region must be a closed curve");
  q.pop();
  let n = [0, 0, 0];
  for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; n = add(n, [(a[1] - b[1]) * (a[2] + b[2]), (a[2] - b[2]) * (a[0] + b[0]), (a[0] - b[0]) * (a[1] + b[1])]); }
  const z = unit(n), x = unit(perp(z)), y = cross(z, x), o = q[0];
  return { o, x, y, z, ring: q.map((p) => [dot(sub(p, o), x), dot(sub(p, o), y)]) };
}
const to3 = (R, [u, v]) => add(R.o, add(mul(R.x, u), mul(R.y, v)));
const to2 = (R, p) => [dot(sub(p, R.o), R.x), dot(sub(p, R.o), R.y)];
/** Where the line p + s d (d unit) runs inside a region: its first stretch [s0, s1], or null. */
function inRegion(p, d, R) {
  const a = to2(R, p), b = to2(R, add(p, d)), v = [b[0] - a[0], b[1] - a[1]], ss = [], q = R.ring;
  for (let i = 0; i < q.length; i++) {
    const s0 = q[i], s1 = q[(i + 1) % q.length], e = [s1[0] - s0[0], s1[1] - s0[1]], den = v[0] * e[1] - v[1] * e[0];
    if (Math.abs(den) < 1e-14) continue;
    const w = [s0[0] - a[0], s0[1] - a[1]], s = (w[0] * e[1] - w[1] * e[0]) / den, t = (w[0] * v[1] - w[1] * v[0]) / den;
    if (t >= -1e-12 && t <= 1 + 1e-12) ss.push(s);
  }
  ss.sort((x, y) => x - y);
  const u = ss.filter((s, i) => i === 0 || s - ss[i - 1] > 1e-9);
  return u.length >= 2 ? [u[0], u[1]] : null;
}
function regionMesh(R, rings) {
  const out = [];
  for (const r of rings) {
    if (area2(r) <= 0) continue;
    const xy = r.flat(), tri = MS.fill(xy, [r.map((_, i) => i)]);
    out.push(MS.mesh(Float32Array.from(r.flatMap((p) => to3(R, p))), Uint32Array.from(tri)));
  }
  return out.length === 1 ? out[0] : out.length ? MS.merge(out) : null;
}
later("Intersect/Shape/Region Slits", "0feeeaca-8f1f-4d7c-a24a-8e7dd68604a2", [["R", "Regions", "curve", "list"], ["W", "Width", "number"], ["G", "Gap", "number", "item", true, 0]],
  [["R", "Regions", "mesh", "tree"], ["T", "Topology", "integer", "tree"]], ([cs, W, G]) => {
    const R = Array.from(cs || [], region), g = G > 0 ? G : 0, w = Math.max(0, W) / 2, shapes = R.map((r) => [r.ring]);
    let size = 1;
    for (const r of R) for (const p of r.ring) size = Math.max(size, len(to3(r, p)));
    const big = 10 * size, e = 1e-7 * size;
    for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) {
      const m = meet(R[i].o, R[i].z, R[j].o, R[j].z);
      if (!m) continue;
      const d = unit(m[1]), a = inRegion(m[0], d, R[i]), b = inRegion(m[0], d, R[j]), h = a && b && halves(a, b, e, "end");
      if (!h) continue;
      const slit = (k, away) => {                                       // the slit's rectangle in region k's plane, cut out of it
        const r = R[k], across = unit(cross(r.z, d)), s = away ? [h.M - g, h.M + big] : [h.M - big, h.M + g];
        const rect = [[s[0], -w], [s[1], -w], [s[1], w], [s[0], w]].map(([t, v]) => to2(r, add(add(m[0], mul(d, t)), mul(across, v))));
        if (area2(rect) < 0) rect.reverse();
        shapes[k] = overlay(shapes[k], [rect], (ia, ib) => ia.some(Boolean) && !ib.some(Boolean));
      };
      slit(i, h.side === "end"); slit(j, h.side !== "end");
    }
    return [R.map((r, i) => { const m = regionMesh(r, shapes[i]); return m ? [m] : []; }), R.map(() => [])];
  });

/* ---------- Facet Dome: the sphere that fits the points best, a flat facet on it at each point ---------- */
const STILL = Math.sqrt(2.220446049250313e-16);                     // the step at which Grasshopper's fit stops (at most 2048 steps)
/** Späth's fit: the centre moved to where the mean distance and the mean way to it agree, from c0, in the points' own space. */
function spath(P, c0) {
  const n = P.length, k = c0.length, m = new Array(k).fill(0);
  for (const p of P) for (let i = 0; i < k; i++) m[i] += p[i] / n;
  let c = c0.slice(), r = 0;
  for (let it = 0; it < 2048; it++) {
    const u = new Array(k).fill(0);
    r = 0;
    for (const p of P) { const v = c.map((x, i) => x - p[i]), l = Math.hypot(...v); r += l / n; if (l > 0) for (let i = 0; i < k; i++) u[i] += v[i] / l / n; }
    const nc = m.map((x, i) => x + r * u[i]), step = Math.hypot(...nc.map((x, i) => x - c[i]));
    c = nc;
    if (step < STILL) break;
  }
  r = P.reduce((s, p) => s + Math.hypot(...c.map((x, i) => x - p[i])), 0) / n;
  return [c, r];
}
/** The sphere of the points: from their middle; points on a plane: the circle there (Kåsa's fit, then Späth's). */
function sphereOf(P) {
  const n = P.length, m = [0, 1, 2].map((i) => P.reduce((s, p) => s + p[i], 0) / n);
  let a = P[0], b = P[0], far = -1;
  for (const p of P) { const d = len(sub(p, a)); if (d > far) { far = d; b = p; } }
  let c = null, ar = -1;
  for (const p of P) { const x = len(cross(sub(b, a), sub(p, a))); if (x > ar) { ar = x; c = p; } }
  const size = Math.max(1, far), z = ar > 1e-12 * size * size ? unit(cross(sub(b, a), sub(c, a))) : null;
  if (z && P.every((p) => Math.abs(dot(sub(p, m), z)) <= 1e-9 * size)) {
    const x = unit(perp(z)), y = cross(z, x), Q = P.map((p) => [dot(sub(p, m), x), dot(sub(p, m), y)]);
    const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], v = [0, 0, 0];
    for (const [u, w] of Q) { const row = [u, w, 1], s = -(u * u + w * w); for (let i = 0; i < 3; i++) { v[i] += row[i] * s; for (let j = 0; j < 3; j++) M[i][j] += row[i] * row[j]; } }
    const D = solve3(M, v), [c2, r] = spath(Q, D ? [-D[0] / 2, -D[1] / 2] : [0, 0]);
    return [add(m, add(mul(x, c2[0]), mul(y, c2[1]))), r];
  }
  return spath(P, m);
}
function solve3(A, b) {
  const M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < 3; i++) {
    let p = i;
    for (let k = i + 1; k < 3; k++) if (Math.abs(M[k][i]) > Math.abs(M[p][i])) p = k;
    if (Math.abs(M[p][i]) < 1e-300) return null;
    [M[i], M[p]] = [M[p], M[i]];
    for (let k = 0; k < 3; k++) if (k !== i) { const f = M[k][i] / M[i][i]; for (let j = i; j <= 3; j++) M[k][j] -= f * M[i][j]; }
  }
  return M.map((r, i) => r[3] / r[i]);
}
/** A convex polygon (3D points) cut down to where a·p <= h. */
function clip(poly3, a, h, e = 1e-9 * Math.max(1, Math.abs(h))) {     // within e of the plane: on it
  const out = [], n = poly3.length;
  for (let i = 0; i < n; i++) {
    const p = poly3[i], q = poly3[(i + 1) % n], on = (x) => (Math.abs(x) <= e ? 0 : x), dp = on(dot(a, p) - h), dq = on(dot(a, q) - h);
    if (dp <= 0) out.push(p);
    if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) out.push(add(p, mul(sub(q, p), dp / (dp - dq))));
  }
  return out;
}
/** A facet cut down to the disc of radius R about its point: its edges inside, arcs between (anticlockwise, as the facet runs). */
function disc(F, q, n, R) {
  const x = unit(perp(n)), y = cross(n, x), P2 = F.map((p) => [dot(sub(p, q), x), dot(sub(p, q), y)]), out = [], m = P2.length, ins = (p) => Math.hypot(p[0], p[1]) <= R;
  const back = (u, v) => add(q, add(mul(x, u), mul(y, v))), cuts = [];
  for (let i = 0; i < m; i++) {
    const a = P2[i], b = P2[(i + 1) % m], d = [b[0] - a[0], b[1] - a[1]], A = d[0] * d[0] + d[1] * d[1], B = 2 * (a[0] * d[0] + a[1] * d[1]), C = a[0] * a[0] + a[1] * a[1] - R * R, D = B * B - 4 * A * C;
    if (ins(a)) out.push({ p: a });
    if (D > 0 && A > 0) for (const t of [(-B - Math.sqrt(D)) / (2 * A), (-B + Math.sqrt(D)) / (2 * A)]) if (t > 0 && t < 1) { const p = [a[0] + d[0] * t, a[1] + d[1] * t]; out.push({ p, cut: true, enter: B + 2 * A * t < 0 }); cuts.push(p); }
  }
  if (!cuts.length) {
    if (out.length === m) return F.concat([F[0]]);                    // all inside the disc
    if (!inPoly(P2, [0, 0])) return null;
    const k = arcSteps(R, TAU), c = [];
    for (let i = 0; i <= k; i++) c.push(back(R * Math.cos(TAU * i / k), R * Math.sin(TAU * i / k)));
    return c;
  }
  let s = out.findIndex((o) => o.cut && o.enter);
  const ring = out.slice(s).concat(out.slice(0, s)), line = [];
  for (let i = 0; i < ring.length; i++) {
    const o = ring[i];
    line.push(back(o.p[0], o.p[1]));
    if (o.cut && !o.enter) {                                          // out of the disc: round it to where the facet comes back in
      const nx = ring[(i + 1) % ring.length].p, a0 = Math.atan2(o.p[1], o.p[0]);
      let sw = Math.atan2(nx[1], nx[0]) - a0;
      while (sw <= 0) sw += TAU;
      const k = arcSteps(R, sw);
      for (let j = 1; j < k; j++) line.push(back(R * Math.cos(a0 + sw * j / k), R * Math.sin(a0 + sw * j / k)));
    }
  }
  line.push(line[0]);
  return line;
}
later("Mesh/Triangulation/Facet Dome", "190c0070-8cbf-4347-94c2-d84bbb488d55", [["P", "Points", "point", "list"], ["B", "Box", "box", "item", true], ["R", "Radius", "number", "item", true]],
  [["P", "Pattern", "curve", "tree"], ["D", "Dome", "mesh"]], ([ps, bx, R], node) => {
    const P = Array.from(ps || [], (p) => [p[0], p[1], p[2]]);
    if (P.length < 4) { warn(node, "Insufficient points for pattern. You need at least four."); return [[[]], null]; }
    const [c, r] = sphereOf(P);
    let lim;                                                         // the facets' bounds: the box, else the points' box grown by its diagonal every way
    if (bx) { const s = slab(bx).box; lim = s.ax.flatMap((a, k) => [[mul(a, -1), -(dot(s.o, a) + s.iv[k][0])], [a, dot(s.o, a) + s.iv[k][1]]]); }
    else {
      const lo = [0, 1, 2].map((i) => Math.min(...P.map((p) => p[i]))), hi = [0, 1, 2].map((i) => Math.max(...P.map((p) => p[i]))), g = len(sub(hi, lo));
      lim = [0, 1, 2].flatMap((i) => { const a = [0, 0, 0]; a[i] = 1; return [[mul(a, -1), -(lo[i] - g)], [a, hi[i] + g]]; });
    }
    const N = P.map((p) => unit(sub(p, c))), Q = N.map((n) => add(c, mul(n, r))), S = 4 * (r + len(sub(P[0], c)) + lim.reduce((s, [, h]) => s + Math.abs(h), 0)), out = [];
    for (let i = 0; i < P.length; i++) {
      const n = N[i], x = unit(perp(n)), y = cross(n, x);
      let F = [[-S, -S], [S, -S], [S, S], [-S, S]].map(([u, v]) => add(Q[i], add(mul(x, u), mul(y, v))));
      for (const [a, h] of lim) F = clip(F, a, h);
      for (let j = 0; j < P.length && F.length; j++) if (j !== i) F = clip(F, N[j], dot(N[j], Q[j]));
      if (F.length < 3) continue;
      const f = R > 0 ? disc(F, Q[i], n, R) : F.concat([F[0]]);
      if (f) out.push(poly(f));
    }
    return [[out], sphereGrid(plane(c, [1, 0, 0], [0, 1, 0]), r)];
  });
