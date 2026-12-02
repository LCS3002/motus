/* motus · Nodes: the rest of the Curve tab. Ports from Grasshopper (ports.js); the nodes ports.js does not have
   (read later from Grasshopper) get theirs here, by hand from plans/node_editor/gh_components.json. Every node is
   checked against Grasshopper's own answers (tests/graph/nodes.test.mjs, cases in extra_cases_curves3.py).
   A curve is a polyline (curve.js); arcs, circles and free curves are sampled within a millimetre, true lengths given.
   Not here: what needs a NURBS surface (Curve On Surface, Geodesic, Iso Curve, Offset on Srf). */
import { gh } from "./kit.js";
import { define, get } from "../core/registry.js";
import { Paths, distances } from "../core/paths.js";
import { add, sub, mul, dot, cross, len, unit, O, X, Y, Z, plane, planeN, perp, turn } from "./vector.js";
import { need, closed, pts, poly, through, at, tangent, closest, paramAt, arcPts, nurbsPts, nurbsLength, FINE } from "./curve.js";
import { loop, circle3, angleIn, arcOf, curveOf, sampled, cubicThrough, spacing, spread } from "./curves2.js";

const E = "each", TAU = 2 * Math.PI, CURVE = { type: "curve" }, XY = [0, 0, 0, 1, 0, 0, 0, 1, 0];
const P3 = (p) => [p[0], p[1], p[2]], clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
/** A node ports.js does not have: [nick, name, type, access, optional, value] in, [nick, name, type, list] out. */
function later(key, guid, ins, outs, run, form = E) {
  const [tab, panel, ...rest] = key.split("/"), name = rest.join("/"), id = slug(tab) + "." + slug(name);
  if (get(id)) return;
  const named = () => { const seen = {}; return (n) => { seen[n] = (seen[n] || 0) + 1; return seen[n] > 1 ? n + seen[n] : n; }; }, own = named(), owned = named();      // two ports of one letter: the second is A2
  define({ id, guid, name, tab, panel, form, run,
    inputs: ins.map(([nick, nm, type, access, optional, value]) => ({ nick: own(nick), name: nm, type, access: access || "item", optional: !!optional, ...(value !== undefined ? { value } : {}) })),
    outputs: outs.map(([nick, nm, type, list]) => ({ nick: owned(nick), name: nm, type, list: !!list })) });
}
const circlePts = (p, r) => poly(loop(arcPts(p, r, 0, TAU)));
/** A circle given as a curve: its plane (x at its start) and radius. */
function round(c) { const a = arcOf(need(c)); if (!a || a.sweep < TAU - 1e-6) throw new Error("The curve is not a circle"); return a; }
/** The arc from s to e that leaves s in the direction d, as points (a line when d points at e). */
function arcSed(s, e, d) {
  const t = unit(d), c = sub(e, s), side = sub(c, mul(t, dot(c, t)));
  if (len(side) < 1e-9 * Math.max(1, len(c))) return [P3(s), P3(e)];
  const m = unit(side), r = dot(c, c) / (2 * dot(c, m)), o = add(s, mul(m, r)), p = plane(o, mul(m, -1), t), q = arcPts(p, r, 0, angleIn(p, e));
  q[0] = P3(s); q[q.length - 1] = P3(e);
  return q;
}
const arcEnd = (s, e, d) => { const c = unit(sub(e, s)), t = unit(d); return sub(mul(c, 2 * dot(t, c)), t); };      // the direction an arc arrives in: its start's, mirrored in the chord
const joinPts = (parts) => parts.reduce((a, q) => (a.length ? a.concat(q.slice(1)) : q.slice()), []);
const lengthOf = (P) => { let s = 0; for (let i = 1; i < P.length; i++) s += len(sub(P[i], P[i - 1])); return s; };

/* ---------- Analysis ---------- */
/** The nearest points of two segments (Ericson): [on the first, on the second, distance, s, t]. */
function segSeg(p1, q1, p2, q2) {
  const d1 = sub(q1, p1), d2 = sub(q2, p2), r = sub(p1, p2), a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r);
  let s = 0, t = 0;
  if (a <= 1e-18 && e > 1e-18) t = clamp(f / e);
  else if (a > 1e-18) {
    const c = dot(d1, r);
    if (e <= 1e-18) s = clamp(-c / a);
    else {
      const b = dot(d1, d2), den = a * e - b * b;
      s = den > 1e-18 ? clamp((b * f - c * e) / den) : 0; t = (b * s + f) / e;
      if (t < 0) { t = 0; s = clamp(-c / a); } else if (t > 1) { t = 1; s = clamp((b - c) / a); }
    }
  }
  const x = add(p1, mul(d1, s)), y = add(p2, mul(d2, t));
  return [x, y, len(sub(x, y)), s, t];
}
/** The nearest points of two curves: [on A, on B, distance, parameter on A, parameter on B]. */
function proximity(A, B) {
  const P = pts(A), Q = pts(B);
  let best = null;
  for (let i = 0; i < P.length - 1; i++) for (let j = 0; j < Q.length - 1; j++) { const r = segSeg(P[i], P[i + 1], Q[j], Q[j + 1]); if (!best || r[2] <= best[2] + 1e-12) best = [r[0], r[1], r[2], i + r[3], j + r[4]]; }      // a tie: the later on A, as Grasshopper
  return best;
}
gh("Curve/Analysis/Curve Proximity", { form: E, run: ([a, b]) => { const r = proximity(need(a), need(b)); return [r[0], r[1], r[2]]; } });
gh("Curve/Analysis/Curve Nearest Object", { form: E, run: ([c, G]) => {      // points and curves (a mesh is not looked at)
  need(c);
  let best = null;
  Array.from(G || []).forEach((g, i) => {
    const r = g instanceof Paths ? proximity(c, g) : g && g.length === 3 ? (() => { const q = closest(c, g); return [q.p, P3(g), q.d]; })() : null;
    if (r && (!best || r[2] < best[2] - 1e-12)) best = [r[0], r[1], r[2], i];
  });
  if (!best) throw new Error("No points or curves to look at");
  return [best[0], best[1], best[3]];
} });
/** Which side of c the point p lies on, seen against z: 1 left, -1 right, 0 on it. At a corner: the side both
    segments agree on, else the outside of the turn. */
function sideOf(c, p, z) {
  const r = closest(c, p), n = c.points, k = Math.round(r.t);
  if (r.d < 1e-9) return 0;
  const s = (i) => Math.sign(dot(cross(tangent(c, i + 0.5), sub(p, at(c, i))), z));
  if (Math.abs(r.t - k) > 1e-9 || k <= 0 || k >= n - 1) return s(Math.min(Math.max(Math.floor(r.t), 0), n - 2));
  const a = s(k - 1), b = s(k);
  return a === b || !b ? a : !a ? b : -Math.sign(dot(cross(tangent(c, k - 0.5), tangent(c, k + 0.5)), z));
}
gh("Curve/Analysis/Curve Side", { form: E, run: ([c, p, pl]) => { const s = sideOf(need(c), p, pl ? Z(pl) : [0, 0, 1]), S = -s; return [S, s > 0 ? 1 : 0, s < 0 ? 1 : 0]; } });
/** A closed flat curve: is p in it (2), on it (1) or out (0), and p in its plane. Open: null, p still in its plane. */
function inside(p, c) {
  const shut = closed(need(c)), P = shut ? pts(c).slice(0, -1) : pts(c), s = spread(P), x = s.axis[0], Zw = [0, 0, 1];
  let z = s.axis[2];
  if (P.every((v) => len(cross(sub(v, P[0]), x)) < 1e-9)) { const w = sub(Zw, mul(x, dot(Zw, x))); z = len(w) > 1e-9 ? unit(w) : unit(perp(x)); }      // a line: the plane through it nearest level
  const y = cross(z, x), q = sub(p, mul(z, dot(sub(p, s.m), z)));
  if (!shut) return [null, q];
  if (closest(c, q).d < FINE) return [1, q];
  const u = (v) => [dot(sub(v, s.m), x), dot(sub(v, s.m), y)], Q = P.map(u), [px, py] = u(q);
  let w = false;
  for (let i = 0, j = Q.length - 1; i < Q.length; j = i++) if ((Q[i][1] > py) !== (Q[j][1] > py) && px < Q[j][0] + (Q[i][0] - Q[j][0]) * (py - Q[j][1]) / (Q[i][1] - Q[j][1])) w = !w;
  return [w ? 2 : 0, q];
}
gh("Curve/Analysis/Point In Curve", { form: E, out: { R: { type: undefined } }, run: ([p, c]) => inside(p, c) });      // R: nothing for an open curve, so not a column of numbers
gh("Curve/Analysis/Point in Curves", { form: E, run: ([p, cs]) => {      // the first curve that holds it, else the first it lies on
  const all = Array.from(cs).map((c) => inside(p, c));                // an open curve holds nothing
  let i = all.findIndex((r) => r[0] === 2);
  if (i < 0) i = all.findIndex((r) => r[0] === 1);
  return i < 0 ? [0, -1, P3(p)] : [all[i][0], i, all[i][1]];
} });
later("Curve/Analysis/Extremes", "ebd6c758-19ae-4d74-aed7-b8a0392ff743", [["C", "Curve", "curve"], ["P", "Plane", "plane", "item", 0, XY]], [["H", "Highest", "point"], ["L", "Lowest", "point"]], ([c, p]) => {      // the first highest and lowest corner
  const P = pts(need(c)), z = Z(p || XY), h = P.map((q) => dot(q, z)), hi = Math.max(...h), lo = Math.min(...h);
  return [P[h.findIndex((v) => v > hi - 1e-9)], P[h.findIndex((v) => v < lo + 1e-9)]];
});
later("Curve/Analysis/Derivatives", "ab14760f-87a6-462e-b481-4a2c26a9a0d7", [["C", "Curve", "curve"], ["t", "Parameter", "number"]], [["P", "Point", "point"], ["1", "First derivative", "vector"]], ([c, t]) => {
  const k = Math.min(Math.max(Math.floor(t), 0), need(c).points - 2);
  return [at(c, t), sub(at(c, k + 1), at(c, k))];                    // a polyline's parameter runs 1 a segment: its derivative is the segment
});
later("Curve/Analysis/Torsion", "dbe9fce4-b6b3-465f-9615-34833c4763bd", [["C", "Curve", "curve"], ["t", "Parameter", "number"]], [["P", "Point", "point"], ["T", "Torsion", "number"]], ([c, t]) => [at(need(c), t), 0]);      // straight between corners: no torsion
later("Curve/Analysis/Curvature Graph", "7376fe41-74ec-497e-b367-1ffe5072608b", [["C", "Curve", "curve"], ["D", "Density", "integer", "item", 0, 1], ["S", "Scale", "integer", "item", 0, 100]], [["L", "Lines", "curve", 1]], ([c, , s]) => {
  const P = pts(need(c)), out = [], k = (s === undefined ? 100 : s) / 100;      // Grasshopper only draws it; here its hairs are lines: at each corner of a sampled curve, its curvature along the normal
  for (let i = 1; i < P.length - 1; i++) { const q = circle3(P[i - 1], P[i], P[i + 1]); if (q) out.push(poly([P[i], add(P[i], mul(unit(sub(O(q.p), P[i])), -k / q.r))])); }
  return [out];
});
if (!get("curve.point_on_curve")) define({ id: "curve.point_on_curve", guid: "7f6a9d34-0470-4bb7-aadd-07496bcbe572", name: "Point On Curve", nick: "CurvePoint", tab: "Curve", panel: "Analysis", form: E,
  tip: "A point at a share of the curve's parameter (the node's value, 0 to 1)", inputs: [{ nick: "C", name: "Curve", type: "curve" }], outputs: [{ nick: "P", name: "Point", type: "point" }],
  run: ([c], s) => { const f = s && s.params && s.params.value !== undefined ? clamp(+s.params.value) : 0.5; return [at(need(c), f * (c.points - 1))]; } });

/* ---------- Division: contours ---------- */
/** Where c crosses the planes at heights hs along z from o: per plane (a branch each, empty or not), its points
    and parameters. A stretch lying in a plane gives its start only. */
function contours(c, o, z, hs) {
  const P = pts(need(c)), h = P.map((p) => dot(sub(p, o), z)), Cs = [], Ts = [];
  for (const H of hs) {
    const ps = [], ts = [];
    for (let i = 0; i < P.length; i++) {
      const a = h[i] - H;
      if (Math.abs(a) < 1e-9) { if (!(closed(c) && i === P.length - 1) && !(i && Math.abs(h[i - 1] - H) < 1e-9)) { ps.push(P[i]); ts.push(i); } continue; }
      if (i < P.length - 1) { const b = h[i + 1] - H; if (a * b < 0 && Math.abs(b) >= 1e-9) { const f = a / (a - b); ps.push(add(P[i], mul(sub(P[i + 1], P[i]), f))); ts.push(i + f); } }
    }
    Cs.push(ps); Ts.push(ts);
  }
  return [Cs, Ts, h];
}
const TREE = { tree: true, last: true };                               // branches {curve's index; plane's}, as Grasshopper
gh("Curve/Division/Curve Contour", { form: E, out: { C: TREE, t: TREE }, run: ([c, p, n, d]) => {      // from the lowest step upward, the highest height left out (a plane there once at least)
  if (!(d > 0)) throw new Error("The distance must be more than nothing");
  const z = unit(n), h = pts(need(c)).map((q) => dot(sub(q, p), z)), top = Math.max(...h), hs = [];
  let k = Math.ceil(Math.min(...h) / d - 1e-9);
  do hs.push(k * d); while (++k * d < top - 1e-9 && hs.length < 1e5);
  return contours(c, p, z, hs).slice(0, 2);
} });
gh("Curve/Division/Contour (ex)", { form: E, out: { C: TREE, t: TREE }, run: ([c, pl, offs, ds]) => {      // the offsets as given, else the distances added up one after another (each once)
  let hs = offs && offs.length ? Array.from(offs) : null;
  if (!hs) {
    const D = Array.from(ds || []);
    if (!D.length) throw new Error("Offsets or distances are needed");
    let s = 0; hs = D.map((x) => (s += x));
  }
  return contours(c, O(pl), Z(pl), hs).slice(0, 2);
} });

/* ---------- Primitive ---------- */
const LINE = [["L", "Line", "curve"]];
later("Curve/Primitive/Line 2Plane", "510c4a63-b9bf-42e7-9d07-9d71290264da", [["L", "Line", "curve"], ["A", "Plane A", "plane"], ["B", "Plane B", "plane"]], LINE, ([l, A, B]) => {
  const P = pts(need(l)), a = P[0], d = sub(P[P.length - 1], a);
  const hit = (pl) => { const n = Z(pl), den = dot(d, n); if (Math.abs(den) < 1e-12) throw new Error("The line runs along a plane"); return add(a, mul(d, dot(sub(O(pl), a), n) / den)); };
  return [poly([hit(A), hit(B)])];
});
later("Curve/Primitive/Line 4Pt", "b9fde5fa-d654-4306-8ee1-6b69e6757604", [["L", "Line", "curve"], ["A", "Point A", "point"], ["B", "Point B", "point"]], LINE, ([l, A, B]) => {
  const P = pts(need(l)), a = P[0], d = sub(P[P.length - 1], a), dd = dot(d, d) || 1, on = (q) => add(a, mul(d, dot(sub(q, a), d) / dd));
  return [poly([on(A), on(B)])];
});
const TWO = [["T1", "Tangent 1", "curve"], ["T2", "Tangent 2", "curve"]];
later("Curve/Primitive/Tangent Lines", "ea0f0996-af7a-481d-8099-09c041e6c2d5", [["P", "Point", "point"], ["C", "Circle", "curve"]], TWO, ([p, c]) => {
  const k = round(c), o = O(k.p), z = Z(k.p), q = sub(p, mul(z, dot(sub(p, o), z))), d = len(sub(q, o));
  if (d <= k.r) throw new Error("The point lies inside the circle");
  const u = unit(sub(q, o)), v = cross(z, u), a = Math.acos(k.r / d), t = (s) => add(o, mul(add(mul(u, Math.cos(a)), mul(v, s * Math.sin(a))), k.r));
  return [poly([P3(p), t(1)]), poly([P3(p), t(-1)])];
});
function tangentLines(A, B, inner) {
  const a = round(A), b = round(B), o1 = O(a.p), o2 = O(b.p), z = Z(a.p), d = len(sub(o2, o1)), u = unit(sub(o2, o1)), v = cross(z, u), c = (inner ? a.r + b.r : a.r - b.r) / d;
  if (!(Math.abs(c) <= 1)) throw new Error(inner ? "The circles overlap" : "One circle lies inside the other");
  const s = Math.sqrt(1 - c * c), line = (k) => { const n = add(mul(u, c), mul(v, k * s)); return poly([add(o1, mul(n, a.r)), add(o2, mul(n, inner ? -b.r : b.r))]); };
  return [line(1), line(-1)];
}
later("Curve/Primitive/Tangent Lines (Ex)", "d6d68c93-d00f-4cd5-ba89-903c7f6be64c", [["A", "Circle A", "curve"], ["B", "Circle B", "curve"]], TWO, ([a, b]) => tangentLines(a, b, false));
later("Curve/Primitive/Tangent Lines (In)", "e0168047-c46a-48c6-8595-2fb3d8574f23", [["A", "Circle A", "curve"], ["B", "Circle B", "curve"]], TWO, ([a, b]) => tangentLines(a, b, true));
/** The circle nearest points in their plane: an algebraic fit (Kåsa), then made true to their distances (Gauss and Newton). */
later("Curve/Primitive/Circle Fit", "be52336f-a2e1-43b1-b5f5-178ba489508a", [["P", "Points", "point", "list"]], [["C", "Circle", "curve"], ["R", "Radius", "number"], ["D", "Deviation", "number"]], ([v]) => {
  const P = Array.from(v, P3);
  if (P.length < 3) throw new Error("Three points or more are needed");
  const s = spread(P), z = s.axis[2], x = s.axis[0], y = cross(z, x), uv = P.map((p) => [dot(sub(p, s.m), x), dot(sub(p, s.m), y)]);
  const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], R = [0, 0, 0];
  for (const [a, b] of uv) { const row = [a, b, 1], w = -(a * a + b * b); for (let i = 0; i < 3; i++) { R[i] += row[i] * w; for (let j = 0; j < 3; j++) M[i][j] += row[i] * row[j]; } }
  const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]), D0 = det(M);
  if (Math.abs(D0) < 1e-18) throw new Error("The points lie on a line");
  const sol = [0, 1, 2].map((k) => det(M.map((row, i) => row.map((q, j) => (j === k ? R[i] : q)))) / D0);
  let cx = -sol[0] / 2, cy = -sol[1] / 2, r = Math.sqrt(Math.max(0, cx * cx + cy * cy - sol[2]));
  for (let it = 0; it < 50; it++) {                                    // least squares of the distances: (cx, cy, r)
    const J = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], g = [0, 0, 0];
    for (const [a, b] of uv) { const d = Math.hypot(a - cx, b - cy) || 1e-12, row = [(cx - a) / d, (cy - b) / d, -1], e = d - r; for (let i = 0; i < 3; i++) { g[i] -= row[i] * e; for (let j = 0; j < 3; j++) J[i][j] += row[i] * row[j]; } }
    const dj = det(J); if (Math.abs(dj) < 1e-18) break;
    const st = [0, 1, 2].map((k) => det(J.map((row, i) => row.map((q, j) => (j === k ? g[i] : q)))) / dj);
    cx += st[0]; cy += st[1]; r += st[2];
    if (Math.hypot(...st) < 1e-13) break;
  }
  const o = add(s.m, add(mul(x, cx), mul(y, cy)));
  let dev = 0;
  for (const p of P) { const w = sub(p, o), h = dot(w, z); dev = Math.max(dev, Math.hypot(len(sub(w, mul(z, h))) - r, h)); }
  return [circlePts(plane(o, x, y), r), r, dev];
});
/** The segment of c nearest p, as a line in the plane: [a point on it, its unit direction]. */
const nearLine = (c, p) => { const r = closest(need(c), p), k = Math.min(Math.max(Math.floor(r.t), 0), c.points - 2); return [at(c, k), tangent(c, k + 0.5)]; };
/** A circle that touches the lines (a point, a direction) in the plane z: centre nearest p. 2 lines: the centre nearest p on a bisector; 3: of the four that touch all three. */
function touching(L, p, z, curves = null) {
  const N = L.map(([, d]) => unit(cross(z, d))), o = L[0][0], x = unit(L[0][1]), y = cross(z, x), u = (q) => [dot(sub(q, o), x), dot(sub(q, o), y)];
  const n2 = N.map((n) => [dot(n, x), dot(n, y)]), c2 = L.map(([a]) => u(a)), P = u(p);
  let best = null;
  for (let m = 0; m < (L.length === 3 ? 4 : 2); m++) {
    const sg = [1, m & 1 ? -1 : 1, m & 2 ? -1 : 1], rows = n2.map((n, i) => [n[0], n[1], -sg[i], n[0] * c2[i][0] + n[1] * c2[i][1]]);
    let cx, cy, r;
    if (L.length === 3) {
      const d3 = (a) => a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]);
      const A = rows.map((q) => q.slice(0, 3)), D = d3(A);
      if (Math.abs(D) < 1e-12) continue;
      [cx, cy, r] = [0, 1, 2].map((k) => d3(A.map((q, i) => q.map((v, j) => (j === k ? rows[i][3] : v)))) / D);
    } else {
      const det = rows[0][0] * rows[1][1] - rows[0][1] * rows[1][0];
      if (Math.abs(det) < 1e-12) continue;
      const at2 = (rr) => { const b0 = rows[0][3] - rows[0][2] * rr, b1 = rows[1][3] - rows[1][2] * rr; return [(b0 * rows[1][1] - rows[0][1] * b1) / det, (rows[0][0] * b1 - b0 * rows[1][0]) / det]; };
      const c0 = at2(0), w = sub([...at2(1), 0], [...c0, 0]);
      r = -((c0[0] - P[0]) * w[0] + (c0[1] - P[1]) * w[1]) / (w[0] * w[0] + w[1] * w[1]);
      [cx, cy] = at2(r);
    }
    if (!(r > 1e-12)) { if (r < -1e-12) r = -r; else continue; }
    const dd = Math.hypot(cx - P[0], cy - P[1]);
    if (!best || dd < best.dd - 1e-12) best = { dd, o: add(o, add(mul(x, cx), mul(y, cy))), r };
  }
  if (!best) throw new Error("No circle touches these curves");
  if (curves && L.some(([q], i) => closest(curves[i], sub(best.o, mul(N[i], dot(sub(best.o, q), N[i])))).d > 1e-6 * Math.max(1, best.r))) throw new Error("The circle nearest the point touches the curves' lines beyond their ends");      // as Grasshopper: nothing then
  const t = sub(best.o, mul(N[0], dot(sub(best.o, L[0][0]), N[0]))), ax = unit(sub(t, best.o));      // its start where it touches the first
  return circlePts(plane(best.o, ax, cross(z, ax)), best.r);
}
/** Circle TanTan as Grasshopper answers it: it touches B where B comes nearest P, on P's side, and A (the smallest
    circle that touches a segment of A within it); it starts where it touches B, running the way B runs. */
function tanTan(A, B, p, z) {
  const q = closest(need(B), p), T = q.p, db = tangent(B, Math.min(Math.max(Math.floor(q.t), 0), B.points - 2) + 0.5), PA = pts(need(A));
  let n = unit(cross(z, db)), best = null;
  if (dot(sub(p, T), n) < 0) n = mul(n, -1);
  for (let i = 0; i < PA.length - 1; i++) {
    const a = PA[i], L = len(sub(PA[i + 1], a)), d = unit(sub(PA[i + 1], a)), na = unit(cross(z, d)), s0 = dot(sub(T, a), na), k = dot(n, na);
    for (const sg of [1, -1]) {
      const r = s0 / (sg - k), c = add(T, mul(n, r)), f = dot(sub(c, a), d);
      if (r > 1e-9 && (!best || r < best.r) && f > -1e-9 && f < L + 1e-9) best = { r, c };
    }
  }
  if (!best) throw new Error("No circle touches these curves");
  return circlePts(plane(best.c, unit(sub(T, best.c)), unit(db)), best.r);
}
later("Curve/Primitive/Circle TanTan", "50b204ef-d3de-41bb-a006-02fba2d3f709", [["A", "Curve A", "curve"], ["B", "Curve B", "curve"], ["P", "Point", "point"]], [["C", "Circle", "curve"]], ([a, b, p]) => [tanTan(a, b, p, [0, 0, 1])]);
later("Curve/Primitive/Circle TanTanTan", "dcaa922d-5491-4826-9a22-5adefa139f43", [["A", "Curve A", "curve"], ["B", "Curve B", "curve"], ["C", "Curve C", "curve"], ["P", "Point", "point"]], [["C", "Circle", "curve"]], ([a, b, c, p]) => [touching([nearLine(a, p), nearLine(b, p), nearLine(c, p)], p, [0, 0, 1], [a, b, c])]);
const CORNERS = [["A", "Corner A", "point"], ["B", "Corner B", "point"], ["C", "Corner C", "point"]];
later("Curve/Primitive/InCircle", "28b1c4d4-ab1c-4309-accd-1b7a954ed948", CORNERS, [["C", "Circle", "curve"], ["P", "Plane", "plane"], ["R", "Radius", "number"]], ([a, b, c]) => {
  const la = len(sub(b, c)), lb = len(sub(c, a)), lc = len(sub(a, b)), s = la + lb + lc, n = cross(sub(b, a), sub(c, a));
  if (len(n) < 1e-12) throw new Error("The corners lie on a line");
  const I = mul(add(add(mul(a, la), mul(b, lb)), mul(c, lc)), 1 / s), r = len(n) / s, p = planeN(I, n);      // its plane from the normal, x as Rhino chooses it
  return [circlePts(p, r), p, r];
});
later("Curve/Primitive/InEllipse", "679a9c6a-ab97-4c20-b02c-680f9a9a1a44", CORNERS, [["E", "Ellipse", "curve"], ["P", "Plane", "plane"]], ([a, b, c]) => {      // Steiner's: through the middles of the sides, centred on the triangle's; G + cos t (B - A) / 2√3 + sin t (C - G) / 2, as Grasshopper starts it
  const G = mul(add(add(a, b), c), 1 / 3), u = mul(sub(b, a), 1 / (2 * Math.sqrt(3))), v = mul(sub(c, G), 0.5);
  if (len(cross(u, v)) < 1e-12) throw new Error("The corners lie on a line");
  const R = len(u) + len(v), n = Math.max(64, 2 * Math.ceil(TAU / (2 * Math.acos(Math.max(-1, 1 - FINE / R))))), q = [];
  for (let k = 0; k < n; k++) q.push(add(G, add(mul(u, Math.cos(TAU * k / n)), mul(v, Math.sin(TAU * k / n)))));
  const x = unit(sub(b, a)), w = sub(c, a), y = unit(sub(w, mul(x, dot(w, x))));
  return [poly(loop(q)), plane(P3(a), x, y)];
});
later("Curve/Primitive/BiArc", "75f4b0fd-9721-47b1-99e7-9c098b342e67", [["S", "Start Point", "point"], ["Ts", "Start Tangent", "vector"], ["E", "End Point", "point"], ["Te", "End Tangent", "vector"], ["R", "Ratio", "number", "item", 0, 0.5]],
  [["A1", "First arc", "curve"], ["A2", "Second arc", "curve"], ["B", "Bi-Arc", "curve"]], ([s, ts, e, te, R]) => {      // two arcs that meet tangent: their handles d1 and d2, d1 / (d1 + d2) the ratio (0.5: equal; 1 gives nothing, as in Grasshopper), the meeting point between them
  if (R === undefined) R = 0.5;
  if (!(R > 0 && R < 1)) throw new Error("The ratio lies between 0 and 1");
  const q = biarc(s, ts, e, te, R);
  if (!q) throw new Error("No bi-arc joins these");
  return [poly(q[0]), poly(q[1]), poly(joinPts(q))];
});
/** Two arcs from s (leaving along ts) to e (arriving along te) that meet tangent, d1 / (d1 + d2) = R of their handles: their points, or null. */
function biarc(s, ts, e, te, R) {
  const t1 = unit(ts), t2 = unit(te), v = sub(e, s), k = (1 - R) / R, A = 2 * k * (dot(t1, t2) - 1), B = -2 * dot(v, add(t1, mul(t2, k))), C = dot(v, v);
  let d1;
  if (Math.abs(A) < 1e-12) d1 = -C / B; else { const q = Math.sqrt(Math.max(0, B * B - 4 * A * C)), r = [(-B + q) / (2 * A), (-B - q) / (2 * A)]; d1 = r.filter((x) => x > 0).sort((x, y) => x - y)[0]; if (d1 === undefined) d1 = Math.abs(r[0]) < Math.abs(r[1]) ? r[0] : r[1]; }
  if (!Number.isFinite(d1) || Math.abs(d1) < 1e-12) return null;      // handles that point back are taken too (as Grasshopper closes a PolyArc)
  const d2 = d1 * k, p1 = add(s, mul(t1, d1)), p2 = sub(e, mul(t2, d2)), J = mul(add(mul(p1, d2), mul(p2, d1)), 1 / (d1 + d2));
  return [arcSed(s, J, t1), arcSed(J, e, arcEnd(s, J, t1))];
}
later("Curve/Primitive/Modified Arc", "9d8dec9c-3fd1-481c-9c3d-75ea5e15eb1a", [["A", "Arc", "curve"], ["R", "Radius", "number", "item", 1], ["A", "Angle", "domain", "item", 1]], [["A", "Arc", "curve"]], ([c, r, dom]) => {      // the arc's plane is not kept here: its x points at the arc's start
  const a = arcOf(need(c));
  if (!a) throw new Error("The curve is not an arc");
  const a0 = dom ? dom[0] : 0, a1 = dom ? dom[1] : a.sweep, q = arcPts(a.p, r === undefined ? a.r : r, a0, a1);
  return [poly(Math.abs(a1 - a0) >= TAU - 1e-9 ? loop(q) : q)];
});
later("Curve/Primitive/Tangent Arcs", "f1c0783b-60e9-42a7-8081-925bc755494c", [["A", "Circle A", "curve"], ["B", "Circle B", "curve"], ["R", "Radius", "number"]], [["A", "Arc A", "curve"], ["B", "Arc B", "curve"]], ([A, B, R]) => {      // arcs of radius R touching both from outside, from A to B the short way
  const a = round(A), b = round(B), o1 = O(a.p), o2 = O(b.p), z = Z(a.p), d = len(sub(o2, o1)), u = unit(sub(o2, o1)), v = cross(z, u), r1 = R + a.r, r2 = R + b.r;
  const f = (d * d + r1 * r1 - r2 * r2) / (2 * d), h2 = r1 * r1 - f * f;
  if (h2 < 0) throw new Error("No arc of that radius touches both");
  const arc = (k) => {
    const c = add(add(o1, mul(u, f)), mul(v, k * Math.sqrt(h2))), t1 = add(c, mul(unit(sub(o1, c)), R)), t2 = add(c, mul(unit(sub(o2, c)), R)), x = unit(sub(t1, c)), w = unit(cross(z, x));
    let s = Math.atan2(dot(sub(t2, c), w), dot(sub(t2, c), x));
    const q = arcPts(plane(c, x, w), R, 0, s); q[q.length - 1] = t2;
    return poly(q);
  };
  return [arc(-1), arc(1)];                                           // A: its centre to the right of A to B
});
later("Curve/Primitive/Polygon Edge", "f4568ce6-aade-4511-8f32-f27d8a6bf9e9", [["E0", "Edge Start", "point"], ["E1", "Edge End", "point"], ["P", "Plane Point", "point"], ["S", "Segments", "integer", "item", 0, 6]],
  [["P", "Polygon", "curve"], ["C", "Centre", "point"], ["Rc", "Corner Radius", "number"], ["Rc", "Edge Radius", "number"]], ([e0, e1, p, S]) => {
  if (!(S >= 3)) throw new Error("A polygon has three sides or more");
  const L = len(sub(e1, e0)), m = mul(add(e0, e1), 0.5), x = unit(sub(e1, e0)), w = sub(p, m), side = sub(w, mul(x, dot(w, x)));
  if (len(side) < 1e-12 || !L) throw new Error("The plane point lies on the edge's line");
  const y = unit(side), z = cross(x, y), ap = L / 2 / Math.tan(Math.PI / S), c = add(m, mul(y, ap)), r0 = sub(e0, c), q = [];
  for (let k = 0; k <= S; k++) q.push(k === S ? P3(e0) : add(c, turn(r0, z, k * TAU / S)));
  q[1] = P3(e1);
  return [poly(q), c, L / 2 / Math.sin(Math.PI / S), ap];
});

/* ---------- Spline ---------- */
const points = (v) => Array.from(v, P3).filter((p, i, a) => !i || len(sub(p, a[i - 1])) > 0);
gh("Curve/Spline/Interpolate (t)", { form: E, run: ([v, ts, te, kind]) => {      // through the points, leaving and arriving along the tangents given (none: as Interpolate)
  const k = kind === undefined || kind === 1 ? 1 : kind === 0 ? 0 : 2;      // any other spacing: the square root of the chords (as Grasshopper answers 5)
  const P = points(v), n = P.length, s = ts && len(ts) > 0 ? unit(ts) : null, e = te && len(te) > 0 ? mul(unit(te), -1) : null, T = spacing(P, k, false);
  if (n < 2) throw new Error("Insufficient interpolation points for a curve");
  if (n === 2) { const L = len(sub(P[1], P[0])); return sampled(curveOf(3, [P[0], add(P[0], mul(s || unit(sub(P[1], P[0])), L / 3)), add(P[1], mul(e || unit(sub(P[0], P[1])), L / 3)), P[1]], [0, 0, 0, 0, T[1], T[1], T[1], T[1]]), false); }
  return sampled(cubicThrough(P, T, s, e), false);
} });
gh("Curve/Spline/Kinky Curve", { form: E, run: ([v, d, ang]) => {      // a curve through points that breaks where the polyline turns more than the angle
  const P = points(v), n = P.length, a = ang === undefined ? 0.174532925 : ang;
  if (n < 2) throw new Error("Insufficient vertices for a curve");
  if (d !== 1 && d !== 3) throw new Error("A curve through points is made here with degree 1 or 3 only");
  const cuts = [0];
  for (let i = 1; i < n - 1; i++) if (Math.acos(clamp(dot(unit(sub(P[i], P[i - 1])), unit(sub(P[i + 1], P[i]))), -1, 1)) > a) cuts.push(i);
  cuts.push(n - 1);
  const parts = [];
  let L = 0, T = 0;
  for (let k = 0; k < cuts.length - 1; k++) {
    const Q = P.slice(cuts[k], cuts[k + 1] + 1), ts = spacing(Q, d === 3 && Q.length > 2 ? 0 : 1, false);      // a smooth stretch: one a span (uniform), a straight one: its length
    T += ts[ts.length - 1];
    if (d === 1 || Q.length === 2) { parts.push(Q); L += lengthOf(Q); continue; }
    const nc = cubicThrough(Q, ts);
    parts.push(nurbsPts(nc).pts); L += nurbsLength(nc);
  }
  return [poly(joinPts(parts)), L, [0, T]];
} });
gh("Curve/Spline/PolyArc", { form: E, run: ([v, t, shut]) => {      // arcs one after another, each leaving the way the last arrived; no tangent: the first is a line
  const P = points(v), n = P.length;
  if (n < 2) throw new Error("Insufficient vertices for a curve");
  let dir = t && len(t) > 0 ? unit(t) : null;
  const parts = [], first = dir || unit(sub(P[1], P[0]));
  for (let i = 0; i < n - 1; i++) {
    const a = P[i], b = P[i + 1], q = dir ? arcSed(a, b, dir) : [a, b];
    parts.push(q); dir = dir && q.length > 2 ? arcEnd(a, b, dir) : unit(sub(b, a));      // after a line (no arc leaves that way): its direction
  }
  if (shut) { const q = biarc(P[n - 1], dir, P[0], first, 0.5); if (q) parts.push(...q); else parts.push(arcSed(P[n - 1], P[0], dir)); }      // closed: two arcs back, arriving the way it left (as Grasshopper)
  return [poly(joinPts(parts))];
} });
gh("Curve/Spline/Tangent Curve", { form: E, run: ([v, T, blend, d]) => {      // control points: each point, and either side of it handles along its tangent, the blend of the chord long; one curve of the degree over them, its knots even (as Grasshopper: it passes the points only where its handles line up)
  const P = Array.from(v, P3), D = Array.from(T, P3), n = P.length, b = blend === undefined ? 0.5 : blend;
  if (n < 2 || D.length < n) throw new Error("A tangent for every point is needed");
  const g = Math.max(3, d % 2 ? Math.round(d) : Math.round(d) + 1 || 3), h = (g - 1) / 2, cps = [P[0]], knots = [];      // the degree odd, 3 at least: (degree - 1) / 2 handles a side, one after another, the blend of the chord in all
  for (let i = 0; i < n - 1; i++) {
    const L = len(sub(P[i + 1], P[i])), a = mul(unit(D[i]), b * L / h), e = mul(unit(D[i + 1]), b * L / h);
    for (let k = 1; k <= h; k++) cps.push(add(P[i], mul(a, k)));
    for (let k = h; k >= 1; k--) cps.push(sub(P[i + 1], mul(e, k)));
    cps.push(P[i + 1]);
  }
  const m = cps.length;
  for (let i = 0; i < m + g + 1; i++) knots.push(Math.min(Math.max(i - g, 0), m - g));
  const L = nurbsLength(curveOf(g, cps, knots));                       // its domain: 0 to its length
  return sampled(curveOf(g, cps, knots.map((k) => k * L / (m - g))), false);
} });
later("Curve/Spline/Knot Vector", "846470bd-4918-4d00-9388-7e022b2cba73", [["N", "Count", "integer"], ["D", "Degree", "integer", "item", 0, 3], ["P", "Periodic", "boolean", "item", 0, false]], [["K", "Knots", "number", 1]], ([n, d, per]) => {
  if (!(d >= 1) || !(n >= 2)) throw new Error("Not enough control points for that degree");
  if (n < d + 1) d = n - 1;                                           // too few points: the degree they allow (Grasshopper warns and does the same)
  const k = [];
  for (let i = 0; i < n + d - 1; i++) k.push(per ? i : Math.min(Math.max(i - (d - 1), 0), n - d));      // Rhino's: the two outer knots left out; periodic: 0, 1, 2 ...
  return [k];
});
later("Curve/Spline/Nurbs Curve PWK", "1f8e1ff7-8278-4421-b39d-350e71d85d37", [["P", "Points", "point", "list"], ["W", "Weights", "number", "list", 1], ["K", "Knots", "number", "list"]], [["C", "Curve", "curve"], ["L", "Length", "number"], ["D", "Domain", "domain"]], ([v, w, K]) => {
  const P = Array.from(v, P3), n = P.length, k = Array.from(K), d = k.length - n + 1;
  if (d < 1) throw new Error("There must be as many knots as points plus the degree less one");
  for (let i = 1; i < k.length; i++) if (k[i] < k[i - 1]) throw new Error("The knots must not go down");
  const W = w && w.length ? P.map((_, i) => w[Math.min(i, w.length - 1)]) : null;
  if (d === 1 && !W) return [poly(P), lengthOf(P), [k[0], k[k.length - 1]]];
  return sampled({ degree: d, cp: P.flat(), weights: W, knots: [k[0], ...k, k[k.length - 1]] }, false);
});
/** A blend from the end of a to the start of b: a line (0), a cubic that leaves and arrives along them (1), or one of degree 5 that also starts and ends straight (2 and up: the curvature of a path's end is nothing). */
function blendPts(a, b, fa, fb, cont) {
  const pa = at(a, a.points - 1), pb = at(b, 0), ta = tangent(a, a.points - 1), tb = tangent(b, 0), d = len(sub(pb, pa));
  if (!(cont > 0) || d < 1e-12) return [[pa, pb], d];
  if (cont === 1) { const nc = curveOf(3, [pa, add(pa, mul(ta, fa * d)), sub(pb, mul(tb, fb * d)), pb], [0, 0, 0, 0, 1, 1, 1, 1]); return [nurbsPts(nc).pts, nurbsLength(nc)]; }      // handles: the bulge times the gap (degree 3), 0.4 of it a step (degree 5, any continuity above 1)
  const h = 0.4 * fa * d, g = 0.4 * fb * d, nc = curveOf(5, [pa, add(pa, mul(ta, h)), add(pa, mul(ta, 2 * h)), sub(pb, mul(tb, 2 * g)), sub(pb, mul(tb, g)), pb], [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1]);
  return [nurbsPts(nc).pts, nurbsLength(nc)];
}
gh("Curve/Spline/Blend Curve", { form: E, run: ([a, b, fa, fb, c]) => [poly(blendPts(need(a), need(b), fa === undefined ? 1 : fa, fb === undefined ? 1 : fb, c === undefined ? 2 : c)[0])] });
gh("Curve/Spline/Connect Curves", { form: E, run: ([cs, c, shut, bulge]) => {      // each to the next by a blend, and the last to the first when closed
  const C = Array.from(cs).map(need), f = bulge === undefined ? 1 : bulge, k = c === undefined ? 2 : c, parts = [];
  if (!C.length) throw new Error("No curves to connect");
  C.forEach((q, i) => {
    parts.push(pts(q));
    const nx = i < C.length - 1 ? C[i + 1] : shut && C.length > 0 ? C[0] : null;
    if (nx && len(sub(at(q, q.points - 1), at(nx, 0))) > 1e-9) parts.push(blendPts(q, nx, f, f, k)[0]);
  });
  return [poly(joinPts(parts))];
} });
gh("Curve/Spline/Catenary", { form: E, run: ([a, b, L, g]) => {      // the chain of length L hanging from a and b under gravity g; too short: the line between
  const up = mul(unit(g || [0, 0, -1]), -1), D = sub(b, a), v = dot(D, up), hv = sub(D, mul(up, v)), h = len(hv);
  if (!(L > len(D) + 1e-9) || h < 1e-9) return [poly([P3(a), P3(b)])];
  const x = mul(hv, 1 / h), want = Math.sqrt(L * L - v * v), f = (k) => 2 * k * Math.sinh(h / (2 * k)) - want;
  let lo = 1e-6 * h, hi = 1e6 * h;
  for (let i = 0; i < 200; i++) { const m = Math.sqrt(lo * hi); if (f(m) > 0) lo = m; else hi = m; }
  const k = Math.sqrt(lo * hi), x0 = h / 2 - k * Math.asinh(v / (2 * k * Math.sinh(h / (2 * k)))), y = (s) => k * Math.cosh((s - x0) / k) - k * Math.cosh(x0 / k);
  const n = 49, q = [];                                                // 50 points, even across, as Grasshopper gives it
  for (let i = 0; i <= n; i++) { const s = h * i / n; q.push(add(add(a, mul(x, s)), mul(up, y(s)))); }
  q[n] = P3(b);
  return [poly(q)];
} });

/* ---------- Util: fillets, a loose offset, projections ---------- */
/** c with its corners rounded: size(turn) gives [how far back the arc starts, its radius]; a corner without room stays. */
function rounded(c, size, only = null) {
  const P = pts(need(c)), shut = closed(c), m = shut ? P.length - 1 : P.length, out = [], at = [];      // at: each new point's parameter on c (its data comes from there)
  for (let i = 0; i < m; i++) {
    const prev = shut ? P[(i - 1 + m) % m] : P[i - 1], next = shut ? P[(i + 1) % m] : P[i + 1];
    if (!prev || !next || (only !== null && i !== only)) { out.push([P[i]]); at.push([i]); continue; }
    const a = unit(sub(P[i], prev)), b = unit(sub(next, P[i])), phi = Math.acos(clamp(dot(a, b), -1, 1)), lp = len(sub(P[i], prev)), ln = len(sub(next, P[i]));
    const [t, r] = phi > 1e-9 ? size(phi, Math.min(lp, ln)) : [0, 0];
    if (!(r > 0) || t > lp + 1e-9 || t > ln + 1e-9) { out.push([P[i]]); at.push([i]); continue; }
    const t1 = sub(P[i], mul(a, t)), inward = unit(sub(b, mul(a, dot(a, b)))), o = add(t1, mul(inward, r)), q = arcPts(plane(o, mul(inward, -1), a), r, 0, phi);
    q[0] = t1; q[q.length - 1] = add(P[i], mul(b, t));
    out.push(q);
    const u0 = i - t / lp, u1 = i + t / ln, k = q.length - 1;
    at.push(q.map((_, j) => { const u = u0 + (u1 - u0) * (k ? j / k : 0); return shut ? (u + m) % m : u; }));
  }
  const turn = (x) => (shut && only !== null ? x.slice(only).concat(x.slice(0, only)) : x);      // closed, one corner: it starts where that corner's arc does (as Grasshopper)
  const flat = turn(out).flat(), us = turn(at).flat();
  if (shut) { flat.push(flat[0].slice()); us.push(us[0]); }
  return typeof c.keep === "function" && c.point && Object.keys(c.point).length ? through(c, us).keep(Float32Array.from(flat.flat())) : poly(flat);      // a path's data goes with it (motus' lines keep their speed)
}
gh("Curve/Util/Fillet", { form: E, run: ([c, r]) => [rounded(c, (phi, side) => { const t = Math.min(r * Math.tan(phi / 2), side / 2); return [t, t / Math.tan(phi / 2)]; })] });      // an arc reaches half its shorter side at most (as Grasshopper)
gh("Curve/Util/Fillet #2", { form: E, run: ([c, t, r]) => {      // the corner nearest the parameter only, the radius as given; t: that corner's parameter. Past the curve's end: the curve as it was, no t
  const n = need(c).points, m = closed(c) ? n - 1 : n;
  if (t > n - 1 + 1e-9 || t < -1e-9) return [c, null];
  const k = closed(c) ? Math.round(t) % m : Math.min(Math.max(Math.round(t), 1), n - 2);
  return [rounded(c, (phi) => [r * Math.tan(phi / 2), r], k), k];
} });
gh("Curve/Util/Fillet Distance", { form: E, run: ([c, dist]) => [rounded(c, (phi) => [dist, dist / Math.tan(phi / 2)])] });
gh("Curve/Util/Offset Curve Loose", { form: E, run: ([c, d, pl]) => {      // every corner moved to the side (the plane's, of its two directions' mean) by d / cos(half its turn), as Grasshopper; no side: it stays
  need(c);
  const z = pl ? Z(pl) : [0, 0, 1], n = c.points, Q = pts(c), shut = closed(c), T = [];
  for (let i = 0; i < n - 1; i++) T.push(unit(sub(Q[i + 1], Q[i])));
  const P = Q.map((p, i) => {
    const a = i > 0 ? T[i - 1] : shut ? T[n - 2] : null, b = i < n - 1 ? T[i] : shut ? T[0] : null, w = cross(a && b ? add(a, b) : a || b, z);
    return len(w) < 1e-12 ? P3(p) : add(p, mul(unit(w), d / (a && b ? Math.sqrt(Math.max(1e-12, (1 + dot(a, b)) / 2)) : 1)));
  });
  return [c.keep(Float32Array.from(P.flat()))];
} });
/** A mesh's triangles as [a, b, c] points. */
function triangles(m) { const T = [], P = m.P, t = m.tri, p = (i) => [P[3 * i], P[3 * i + 1], P[3 * i + 2]]; for (let k = 0; k < t.length; k += 3) T.push([p(t[k]), p(t[k + 1]), p(t[k + 2])]); return T; }
/** Where the line p + s d meets a triangle: s, or null. */
function rayTri(p, d, [a, b, c]) {
  const e1 = sub(b, a), e2 = sub(c, a), h = cross(d, e2), det = dot(e1, h);
  if (Math.abs(det) < 1e-14) return null;
  const s = sub(p, a), u = dot(s, h) / det, q = cross(s, e1), v = dot(d, q) / det;
  if (u < -1e-9 || v < -1e-9 || u + v > 1 + 1e-9) return null;
  return dot(e2, q) / det;
}
/** The point of a triangle nearest p (Ericson). */
function nearTri(p, [a, b, c]) {
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), d1 = dot(ab, ap), d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return a;
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return add(a, mul(ab, d1 / (d1 - d3)));
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return add(a, mul(ac, d2 / (d2 - d6)));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return add(b, mul(sub(c, b), (d4 - d3) / ((d4 - d3) + (d5 - d6))));
  const den = 1 / (va + vb + vc);
  return add(a, add(mul(ab, vb * den), mul(ac, vc * den)));
}
/** c's points, with more where c crosses the mesh's edges seen along d (on a flat mesh: none). */
function onEdges(c, T, d) {
  const P = pts(c), n0 = unit(cross(sub(T[0][1], T[0][0]), sub(T[0][2], T[0][0]))), flat = T.every((t) => len(cross(unit(cross(sub(t[1], t[0]), sub(t[2], t[0]))), n0)) < 1e-9);
  if (flat) return P;
  const z = unit(d), x = unit(perp(z)), y = cross(z, x), u = (q) => [dot(q, x), dot(q, y)], edges = [];
  for (const t of T) for (let k = 0; k < 3; k++) edges.push([u(t[k]), u(t[(k + 1) % 3])]);
  const out = [P[0]];
  for (let i = 0; i < P.length - 1; i++) {
    const a = u(P[i]), b = u(P[i + 1]), r = [b[0] - a[0], b[1] - a[1]], fs = [];
    for (const [e, f] of edges) { const s = [f[0] - e[0], f[1] - e[1]], den = r[0] * s[1] - r[1] * s[0]; if (Math.abs(den) < 1e-14) continue; const w = [e[0] - a[0], e[1] - a[1]], tt = (w[0] * s[1] - w[1] * s[0]) / den, uu = (w[0] * r[1] - w[1] * r[0]) / den; if (tt > 1e-9 && tt < 1 - 1e-9 && uu >= -1e-9 && uu <= 1 + 1e-9) fs.push(tt); }
    for (const f of [...new Set(fs.map((q) => Math.round(q * 1e9) / 1e9))].sort((p, q) => p - q)) out.push(add(P[i], mul(sub(P[i + 1], P[i]), f)));
    out.push(P[i + 1]);
  }
  return out;
}
const meshOf = (m) => { if (!m || m.kind !== "mesh") throw new Error("A mesh is needed (a surface here is a mesh)"); return m; };
gh("Curve/Util/Project Curve", { form: E, out: { C: { list: true } }, in: { B: { type: undefined } }, run: ([c, m, d]) => {      // onto a mesh or a plane, along d; points that miss the mesh are left out
  need(c);
  const dir = d && len(d) > 0 ? d : [0, 0, 1];
  if (m && m.length === 9) { const n = Z(m), den = dot(dir, n); if (Math.abs(den) < 1e-12) throw new Error("The direction runs along the plane"); return [[c.keep(Float32Array.from(pts(c).flatMap((p) => add(p, mul(dir, dot(sub(O(m), p), n) / den)))))]]; }
  const T = triangles(meshOf(m)), out = [];
  for (const p of onEdges(c, T, dir)) { let best = null; for (const t of T) { const s = rayTri(p, dir, t); if (s !== null && (best === null || Math.abs(s) < Math.abs(best) - 1e-12)) best = s; } if (best !== null) out.push(add(p, mul(dir, best))); }
  return [out.length > 1 ? [poly(out)] : []];
} });
gh("Curve/Util/Pull Curve", { form: E, out: { C: { list: true } }, in: { S: { type: undefined } }, run: ([c, m]) => {      // each point to the nearest of the mesh
  need(c);
  const T = triangles(meshOf(m)), out = onEdges(c, T, (() => { const t = T[0]; return cross(sub(t[1], t[0]), sub(t[2], t[0])); })()).map((p) => {
    let best = null, bd = Infinity;
    for (const t of T) { const q = nearTri(p, t), dd = len(sub(p, q)); if (dd < bd - 1e-12) { bd = dd; best = q; } }
    return best;
  });
  return [[poly(out)]];
} });
