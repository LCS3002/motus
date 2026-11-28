/* motus · Nodes: the rest of wave 1 outside the Curve tab: the nodes that read a path mask, Expression, the triangle
   nodes, the seeded nodes (Jitter, Random Reduce), Sequence, Format, Match Text, planes from lines, the arrays,
   the nodes that take a transform. Ports from Grasshopper (ports.js); every node is checked against
   Grasshopper's own answers (tests/graph/nodes.test.mjs, tests/gh_parity/extra_cases_rest1.py).
   Not here, their rule could not be read from the answers: Plane Fit (the side its normal takes), Align Planes, Curve Array (its frames);
   Box Array (no box to give it yet). */
import { gh, unary } from "./kit.js";
import { comparePaths } from "../core/tree.js";
import { Paths } from "../core/paths.js";
import { numberText } from "../core/types.js";
import { compile } from "../core/expr.js";
import { pick } from "./trees.js";
import { DotNetRandom } from "./sets.js";
import { add, sub, mul, dot, cross, len, unit, O, X, Y, Z, plane, planeXY, turn, perp } from "./vector.js";
import { I4, times, shift, through } from "./transform.js";
import { pts, poly, closest } from "./curve.js";

const E = "each", T = "tree";
const XF = { type: "transform" };
const first = (t, or) => (t && t.count ? t.values[0] : or);
const warn = (node, m) => { if (node) { node.status = "warning"; node.message = m; } };
const line = (a, b) => poly([Array.from(a), Array.from(b)]);
const mid = (a, b) => mul(add(a, b), 0.5);
const has = (v) => v !== undefined && v !== null;
const mod = (a, n) => ((a % n) + n) % n;
const ends = (l) => { const p = pts(l); return [p[0], p[p.length - 1]]; };

/* ---------- path masks: {0;?;*}[item rule] ---------- */
const STAR = Symbol("any number of indices"), ONE = () => true;
const OUTSIDE = "Rule notation disallows the use of any symbol outside of '{ }' or '[ ]' blocks";
function rule(text) {                                               // one index of a mask: a test of a number
  let s = text.trim(), neg = false, f;
  if (s === "*") return STAR;
  if (s[0] === "!") { neg = true; s = s.slice(1).trim(); }
  if (s === "?") return ONE;
  let m;
  if (/^\(.*\)$/.test(s)) {
    const inner = s.slice(1, -1);
    if (/to/i.test(inner)) {                                        // (a to b), both ends in; Grasshopper reads each side's digits as one number
      const [l, r] = inner.split(/to/i).map((x) => Number(x.replace(/\D/g, ""))), lo = Math.min(l, r), hi = Math.max(l, r);
      f = (v) => v >= lo && v <= hi;
    } else if (inner.includes("...")) {                             // (a, b, ...) and (a, b, ..., limit): a sequence
      const parts = inner.split(",").map((x) => x.trim()), k = parts.indexOf("..."), a = Number(parts[0]), step = Number(parts[1]) - a, limit = k + 1 < parts.length ? Number(parts[k + 1]) : Infinity;
      f = (v) => step > 0 && v >= a && v <= limit && (v - a) % step === 0;
    } else { const set = inner.split(",").map((x) => Number(x.trim())); f = (v) => set.includes(v); }
  } else if ((m = /^(<=|>=|<|>)\s*(\d+)$/.exec(s))) { const n = Number(m[2]); f = { "<": (v) => v < n, "<=": (v) => v <= n, ">": (v) => v > n, ">=": (v) => v >= n }[m[1]]; }
  else if (/^\d+$/.test(s)) { const n = Number(s); f = (v) => v === n; }
  else if (/^[\d\s,]+$/.test(s)) f = () => false;                   // {0,1} without brackets: no error, and nothing fits
  else { const c = /[A-Za-z]/.exec(s); throw new Error(c ? `Char '${c[0]}' is not a recognized rule notation symbol` : "Rule notation is not understood: " + s); }
  return neg ? (v) => !f(v) : f;
}
/** A mask as { segs, item } (item: the rule in [ ], or null); null for an empty text; throws what Grasshopper says. */
function parseMask(text) {
  const t = String(text ?? "").trim();
  if (!t) return null;
  const m = /^\{([^{}]*)\}\s*(?:\[([^[\]]*)\])?$/.exec(t);
  if (!m) throw new Error(/^\[[^\]]*\]$/.test(t) ? "Rule notation disallows empty rules" : /^[^{}[\]]*$/.test(t) || /^\s*\{/.test(t) === false ? OUTSIDE : OUTSIDE);
  if (!m[1].trim()) throw new Error("Rule notation disallows the usage of empty '{ }' blocks");
  return { segs: m[1].split(";").map(rule), item: m[2] !== undefined ? rule(m[2]) : null };
}
function fits(segs, p, i = 0, j = 0) {
  if (i === segs.length) return j === p.length;
  if (segs[i] === STAR) { for (let k = j; k <= p.length; k++) if (fits(segs, p, i + 1, k)) return true; return false; }
  return j < p.length && segs[i](p[j]) && fits(segs, p, i + 1, j + 1);
}
const itemFits = (r, i) => r === null || r === STAR || r(i);
const masksOf = (t, node) => { const out = []; for (const m of t ? Array.from(t.values) : []) { try { const k = parseMask(m); if (k) out.push(k); else out.push(null); } catch (e) { warn(node, e.message); out.push(null); } } return out; };

gh("Sets/Tree/Path Compare", { form: E, out: { C: { type: undefined } }, run: ([p, m]) => { const k = parseMask(m); return [k ? fits(k.segs, p) : null]; } });
gh("Sets/Tree/Split Tree", { form: T, run: ([d, m], node) => {
  if (!d) return [null, null];
  const masks = masksOf(m, node).filter(Boolean), items = masks.some((k) => k.item !== null), P = [], N = [];
  for (let b = 0; b < d.branches; b++) {
    const p = d.path(b), on = masks.filter((k) => fits(k.segs, p)), a = d.shape.offsets[b], n = d.shape.size(b), ids = Array.from({ length: n }, (_, i) => a + i);
    if (!items) { (on.length ? P : N).push([p, ids]); continue; }   // no mask asks for items: whole branches
    const yes = ids.map((_, i) => on.some((k) => itemFits(k.item, i)));
    P.push([p, ids.map((id, i) => (yes[i] ? id : -1))]); N.push([p, ids.map((id, i) => (yes[i] ? -1 : id))]);   // else every branch stays in both, nothing in the places of the other side
  }
  return [pick(d, P), pick(d, N)];
} });
gh("Sets/Tree/Replace Paths", { form: T, run: ([d, s, r], node) => {
  if (!d) return [null];
  const masks = (s ? Array.from(s.values) : []).map(parseMask), to = r ? Array.from(r.values) : [], rows = [];
  if (masks.length !== to.length) warn(node, "Path search/replace requires equal numbers of search masks and paths.");
  for (let b = 0; b < d.branches; b++) {
    const p = d.path(b), k = masks.findIndex((q) => q && fits(q.segs, p));
    if (k >= to.length) break;                                      // a mask without a path: Grasshopper stops there, with what it had
    const q = k < 0 ? p : to[k], row = rows.find((x) => comparePaths(x[0], q) === 0), a = d.shape.offsets[b], ids = Array.from({ length: d.shape.size(b) }, (_, i) => a + i);
    if (row) row[1].push(...ids); else rows.push([q, ids]);
  }
  return [pick(d, rows)];
} });
function relative(A, B, o, wp, wi, node) {                          // each item of A with the item of B at its path + offset, its index + offset
  if (!A || !B) return [null, null];
  const m = /^\s*\{([^{}]*)\}\s*(?:\[\s*([+-]?\d+)\s*\])?\s*$/.exec(String(o ?? "")), off = m ? m[1].split(";").map((x) => x.trim()) : [];
  if (!m || !off.every((x) => /^[+-]?\d+$/.test(x))) { warn(node, "Offset mask is not valid"); return [pick(A, []), pick(B, [])]; }
  const io = m[2] ? Number(m[2]) : 0, ra = [], rb = [], lo = [], hi = [];
  for (const q of B.shape.paths) q.forEach((v, c) => { lo[c] = Math.min(lo[c] ?? v, v); hi[c] = Math.max(hi[c] ?? v, v); });
  for (let b = 0; b < A.branches; b++) {
    const p = A.path(b);
    if (p.length !== off.length) continue;
    let q = p.map((v, c) => v + Number(off[c]));
    if (wp) q = q.map((v, c) => (lo[c] === undefined ? v : lo[c] + mod(v - lo[c], hi[c] - lo[c] + 1)));
    const tb = B.shape.paths.findIndex((x) => comparePaths(x, q) === 0);
    if (tb < 0) continue;
    const n = B.shape.size(tb), ia = [], ib = [];
    for (let i = 0; i < A.shape.size(b); i++) {
      let j = i + io;
      if (wi && n) j = mod(j, n);
      if (j >= 0 && j < n) { ia.push(A.shape.offsets[b] + i); ib.push(B.shape.offsets[tb] + j); }
    }
    if (ia.length) { ra.push([p, ia]); rb.push([p, ib]); }
  }
  return [pick(A, ra), pick(B, rb)];
}
gh("Sets/Tree/Relative Item", { form: T, run: ([t, o, wp, wi], node) => relative(t, t, first(o, ""), first(wp, 0), first(wi, 0), node) });
gh("Sets/Tree/Relative Items", { form: T, run: ([a, b, o, wp, wi], node) => relative(a, b, first(o, ""), first(wp, 0), first(wi, 0), node) });

/* ---------- Maths ---------- */
gh("Maths/Util/Natural logarithm", { id: "maths.util_natural_logarithm", form: "columns", run: unary((n) => n * Math.E) });      // Util's: a factor of e (Polynomials has the logarithm)
gh("Maths/Util/Smooth Numbers", { form: T, run: ([t]) => [t || null] });                // Grasshopper eases towards new numbers over time; a solve here is the numbers themselves
gh("Maths/Domain/Construct Domain²", { form: E, run: ([u, v]) => [[u[0], u[1], v[0], v[1]]] });
gh("Maths/Domain/Construct Domain² #2", { form: E, run: ([u0, u1, v0, v1]) => [[u0, u1, v0, v1]] });
gh("Maths/Domain/Bounds 2D", { form: E, run: ([l]) => { if (!l.length) return [null]; const x = l.map((p) => p[0]), y = l.map((p) => p[1]); return [[Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)]]; } });

const COMPILED = new Map(), made = (text) => { if (!COMPILED.has(text)) COMPILED.set(text, compile(text)); return COMPILED.get(text); };
const COMPARES = new Set(["==", "=", "!=", "<>", "<", ">", "<=", ">=", "&&", "||", "and", "or"]);
const said = (v) => (typeof v === "number" ? numberText(v) : typeof v === "boolean" ? (v ? "True" : "False") : v && typeof v !== "string" && v.length !== undefined ? Array.from(v, numberText).join(",") : String(v ?? ""));
gh("Maths/Script/Expression", { form: E, run: ([x, y], node) => {     // the text is the node's own (params.expression); without one, the two values as text
  const text = node && node.params && node.params.expression;
  if (!text) return [said(x) + ", " + said(y)];
  const c = made(String(text)), env = { x, y };
  if (c.tree.id && Object.hasOwn(env, c.tree.id)) return [env[c.tree.id] ?? null];      // a name alone: its value, whatever it is
  const r = c.run((id) => (Object.hasOwn(env, id) ? (typeof env[id] === "boolean" ? Number(env[id]) : ArrayBuffer.isView(env[id]) ? Array.from(env[id]) : env[id]) : id === "pi" ? Math.PI : id === "e" ? Math.E : undefined), 1);
  if (r.kind === "vector") return [Array.from(r.values)];
  if (r.kind === "text") return [r.values[0]];
  const v = r.values[0];
  if (v === Infinity || v === -Infinity) throw new Error("Division by zero");
  return [COMPARES.has(c.tree.op) || c.tree.not ? v !== 0 : v];
} });

/* triangles: nothing when the three points are in one line */
const flat3 = (a, b, c) => len(cross(sub(b, a), sub(c, a))) < 1e-12;
const foot = (p, a, b) => { const d = sub(b, a); return add(a, mul(d, dot(sub(p, a), d) / dot(d, d))); };
const NONE4 = [null, null, null, null];
gh("Maths/Trig/Centroid", { form: E, run: ([a, b, c]) => (flat3(a, b, c) ? NONE4 : [mul(add(add(a, b), c), 1 / 3), line(mid(a, b), c), line(mid(b, c), a), line(mid(c, a), b)]) });
gh("Maths/Trig/Orthocentre", { form: E, run: ([a, b, c]) => {
  if (flat3(a, b, c)) return NONE4;
  const fa = foot(c, a, b), fb = foot(a, b, c), n = cross(sub(b, a), sub(c, a)), d1 = cross(n, sub(b, a)), d2 = cross(n, sub(c, b));      // two altitudes meet: c + s d1 = a + t d2
  const w = sub(a, c), k = cross(d1, d2), s = dot(cross(w, d2), k) / dot(k, k);
  return [add(c, mul(d1, s)), line(fa, c), line(fb, a), line(foot(b, c, a), b)];
} });
gh("Maths/Trig/Incentre", { form: E, run: ([a, b, c]) => {
  if (flat3(a, b, c)) return NONE4;
  const la = len(sub(c, b)), lb = len(sub(a, c)), lc = len(sub(b, a)), s = la + lb + lc;
  const meet = (p, q, wp, wq) => add(mul(p, wp / (wp + wq)), mul(q, wq / (wp + wq)));       // where the bisector meets the far edge
  return [add(add(mul(a, la / s), mul(b, lb / s)), mul(c, lc / s)), line(a, meet(b, c, lb, lc)), line(b, meet(c, a, lc, la)), line(c, meet(a, b, la, lb))];
} });
gh("Maths/Trig/Circumcentre", { form: E, run: ([a, b, c]) => {
  if (flat3(a, b, c)) return NONE4;
  const n = cross(sub(b, a), sub(c, a));
  const hit = (o, d, p, q) => { const e = sub(q, p), k = cross(d, e), kk = dot(k, k); if (kk < 1e-24) return null; const s = dot(cross(sub(p, o), e), k) / kk, u = dot(cross(sub(p, o), d), k) / kk; return s > 1e-12 && u >= -1e-9 && u <= 1 + 1e-9 ? [s, add(o, mul(d, s))] : null; };
  const bis = (p, q, r) => {                                        // from the middle of p q, square to it, into the triangle, to the first other edge
    const m = mid(p, q); let d = cross(n, sub(q, p)); if (dot(d, sub(r, m)) < 0) d = mul(d, -1);
    const h = [hit(m, d, q, r), hit(m, d, r, p)].filter(Boolean).sort((x, y) => x[0] - y[0]);
    return h.length ? line(m, h[0][1]) : null;
  };
  const ab = sub(b, a), ac = sub(c, a), centre = add(a, mul(add(mul(cross(n, ab), dot(ac, ac)), mul(cross(n, ac), -dot(ab, ab))), 1 / (2 * dot(n, n))));
  return [centre, bis(a, b, c), bis(b, c, a), bis(c, a, b)];
} });
const NAMES3 = ["Alpha", "Beta", "Gamma"];
function triangle(angles, sides) {                                  // angle i faces side i; what cannot be worked out stays empty
  const A = angles.map((v) => (has(v) ? v : null)), S = sides.map((v) => (has(v) ? v : null)), known = (l) => l.filter((v) => v !== null).length;
  A.forEach((v, i) => { if (v !== null && v <= 0) throw new Error(NAMES3[i] + " angle is set to zero or less"); });
  const sum = A.reduce((s, v) => s + (v || 0), 0);
  if (known(A) === 3 && Math.abs(sum - Math.PI) > 1e-9) throw new Error("Alpha, Beta and Gamma angles do not sum up to Pi");
  if (known(A) === 2 && sum >= Math.PI) throw new Error("The two angles leave nothing for the third");
  if (known(S) === 3) for (let i = 0; i < 3; i++) if (S[i] >= S[(i + 1) % 3] + S[(i + 2) % 3]) throw new Error("ABC".charAt(i) + " edge length is larger than the other two combined");
  for (let guard = 0; guard < 12; guard++) {
    if (known(S) === 3) { for (let i = 0; i < 3; i++) if (A[i] === null) { const j = S[(i + 1) % 3], k = S[(i + 2) % 3]; A[i] = Math.acos((j * j + k * k - S[i] * S[i]) / (2 * j * k)); } break; }
    if (known(A) === 2) { const i = A.indexOf(null); A[i] = Math.PI - A[(i + 1) % 3] - A[(i + 2) % 3]; continue; }
    let i = [0, 1, 2].find((q) => A[q] !== null && S[q] === null && S[(q + 1) % 3] !== null && S[(q + 2) % 3] !== null);
    if (i !== undefined) { const j = S[(i + 1) % 3], k = S[(i + 2) % 3]; S[i] = Math.sqrt(j * j + k * k - 2 * j * k * Math.cos(A[i])); continue; }
    i = [0, 1, 2].find((q) => A[q] !== null && S[q] !== null);
    if (i === undefined) break;
    const ratio = S[i] / Math.sin(A[i]);
    let m = [0, 1, 2].find((q) => S[q] !== null && A[q] === null);
    if (m !== undefined) { const s = S[m] / ratio; if (s > 1) throw new Error("No triangle has these lengths and this angle"); A[m] = Math.asin(s); continue; }      // Grasshopper never ends on this one
    m = [0, 1, 2].find((q) => A[q] !== null && S[q] === null);
    if (m !== undefined) { S[m] = ratio * Math.sin(A[m]); continue; }
    break;
  }
  return [...A, ...S];
}
gh("Maths/Trig/Triangle Trigonometry", { form: E, run: ([al, be, ga, a, b, c]) => triangle([al, be, ga], [a, b, c]) });
gh("Maths/Trig/Right Trigonometry", { form: E, run: ([al, be, p, q, r]) => { const [x, y, , a, b, c] = triangle([al, be, Math.PI / 2], [q, p, r]); return [x, y, b, a, c]; } });

/* ---------- Sets ---------- */
gh("Sets/List/Null Item", { form: E, run: ([v]) => [!has(v), !has(v), ""] });      // asked of Grasshopper with items that are there only
gh("Sets/Sequence/Jitter", { form: E, out: { V: { list: true }, I: { list: true } }, run: ([l, j, seed]) => {       // each item draws a place within J x the list's length of its own; the list sorted by those places
  const n = l.length, w = Math.round(Math.min(Math.max(j, 0), 1) * n), r = new DotNetRandom(seed);
  const keys = l.map((_, i) => { const lo = Math.max(0, i - w), hi = Math.min(n, i + w); return lo + Math.floor(r.next() * (hi - lo)); });
  const idx = l.map((_, i) => i).sort((a, b) => keys[a] - keys[b] || a - b);
  return [idx.map((i) => l[i]), idx];
} });
gh("Sets/Sequence/Random Reduce", { form: E, out: { L: { list: true } }, run: ([l, red, seed], node) => {      // a random number an item, sorted, the first n - R kept
  if (red < 0) { warn(node, "Reduction number cannot be negative"); return [[]]; }
  if (red === 0) return [Array.from(l)];                             // nothing to take out: the list as it is
  const r = new DotNetRandom(seed), keys = l.map(() => r.next());
  return [l.map((_, i) => i).sort((a, b) => keys[a] - keys[b] || a - b).slice(0, Math.max(0, l.length - red)).map((i) => l[i])];
} });
gh("Sets/Sequence/Sequence", { form: E, run: ([notation, n, initial], node) => {      // [N-1] + [N-2]: [N-k] is the value k places back
  const text = String(notation ?? "").trim();
  if (!text) { warn(node, "Notation cannot be empty"); return [[]]; }
  const body = text.replace(/\[\s*N\s*-\s*(\d+)\s*\]/gi, (_, k) => (Number(k) > 0 ? " _r" + Number(k) + " " : "[0]"));
  if (/[[\]]/.test(body)) throw new Error("Sequence notation parser did not resolve correctly for: " + text);
  const out = Array.from(initial || []).slice(0, Math.max(0, n));
  let c = null;
  try { c = made(body); if (c.names && Array.from(c.names).some((id) => !/^_r\d+$/.test(id) && id !== "pi" && id !== "e")) c = null; } catch { c = null; }      // a name it does not know, a broken text: 0 for every new term
  while (out.length < n) {
    let v = 0;
    if (c) { const at = out.length; try { v = c.run((id) => (id === "pi" ? Math.PI : id === "e" ? Math.E : out[at - Number(id.slice(2))] ?? 0), 1).values[0]; } catch { v = 0; } }
    out.push(v);
  }
  return [out];
} });
const many = (v) => !!v && typeof v !== "string" && v.length > 0;
function editDistance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
  return row[b.length];
}
gh("Sets/Sets/Find similar member", { form: E, run: ([d, set], node) => {   // numbers by their difference, points by their distance, text (and a mix) by the letters to change
  if (many(d) && d.length === 9) { warn(node, "Invalid cast: planes cannot be compared"); return [null, null]; }
  const far = (a, b) => (typeof a === "number" && typeof b === "number" ? Math.abs(a - b) : many(a) && many(b) && a.length === b.length ? Math.hypot(...Array.from(a, (x, i) => x - b[i])) : editDistance(said(a), said(b)));
  let best = -1, bd = Infinity;
  set.forEach((s, i) => { const f = far(d, s); if (f < bd) { bd = f; best = i; } });
  return best < 0 ? [null, null] : [set[best], best];
} });

/* .NET's String.Format, as far as Grasshopper was asked: {0}, {0,8}, {0:F2}, {{ }}; a culture's comma and its groups */
const CULTURES = { "de-de": [",", "."], "fr-fr": [",", " "] };
function fixed(x, n, even) {                                        // a number to n decimals; a tie goes to the even digit (F, N) or away from zero (0.0 patterns)
  const a = Math.abs(x), p = 10 ** n, s = a * p, f = Math.floor(s);
  let r = s - f === 0.5 ? (even ? (f % 2 ? f + 1 : f) : f + 1) : Math.round(s);
  let t = n > 15 ? a.toFixed(n) : String(r);
  if (n <= 15) { t = t.padStart(n + 1, "0"); if (n) t = t.slice(0, -n) + "." + t.slice(-n); }
  return [x < 0 && Number(t) !== 0 ? "-" : "", t];
}
const grouped = (int, sep) => int.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
const expo = (x, digits, e, width) => { const [m, p] = x.toExponential(digits).split("e"); return m + e + (p[0] === "-" ? "-" : "+") + p.slice(1).padStart(width, "0"); };
function plain(x) {                                                 // a number without a format: the shortest text that reads back
  if (!Number.isFinite(x)) return Number.isNaN(x) ? "NaN" : x > 0 ? "Infinity" : "-Infinity";
  const a = Math.abs(x);
  if (a !== 0 && (a >= 1e15 || a < 1e-5)) { const [m, p] = x.toExponential().split("e"); return m + "E" + (p[0] === "-" ? "-" : "+") + p.slice(1).padStart(2, "0"); }
  return String(x);
}
function numberFormat(x, f, [dec, grp]) {
  const m = /^([A-Za-z])(\d*)$/.exec(f), local = (t) => t.replace(".", dec);
  if (m) {
    const k = m[1].toUpperCase(), n = m[2] === "" ? null : Number(m[2]);
    if (k === "F") { const [s, t] = fixed(x, n ?? 3, true); return s + local(t); }
    if (k === "N" || k === "C") { const [s, t] = fixed(x, n ?? (k === "C" ? 2 : 3), true), [i, d] = t.split("."); return s + (k === "C" ? "$" : "") + grouped(i, grp) + (d ? dec + d : ""); }
    if (k === "P") { const [s, t] = fixed(x * 100, n ?? 3, true), [i, d] = t.split("."); return s + grouped(i, grp) + (d ? dec + d : "") + " %"; }
    if (k === "E") return local(expo(x, n ?? 6, m[1], 3));
    if (k === "D" && Number.isInteger(x)) return (x < 0 ? "-" : "") + String(Math.abs(x)).padStart(n ?? 1, "0");
    if (k === "X" && Number.isInteger(x)) { const h = (x < 0 ? x + 2 ** 32 : x).toString(16).padStart(n ?? 1, "0"); return m[1] === "X" ? h.toUpperCase() : h; }
    if (k === "R" || (k === "G" && !n)) return local(plain(x));
    if (k === "G") { const e = x === 0 ? 0 : Math.floor(Math.log10(Math.abs(Number(x.toPrecision(n))))); if (e >= n || e < -5) { const [mm, p] = x.toExponential(n - 1).split("e"); return local(String(Number(mm))) + (m[1] === "G" ? "E" : "e") + (p[0] === "-" ? "-" : "+") + p.slice(1).padStart(2, "0"); } return local(String(Number(x.toPrecision(n)))); }
    throw new Error("Format specifier was invalid.");
  }
  const q = /^([^0#.,]*)([0#,]*)(?:\.([0#]*))?(.*)$/.exec(f), pct = f.includes("%"), decimals = (q[3] || "").length, [s, t] = fixed(pct ? x * 100 : x, decimals, false);      // a pattern of 0 and #
  let [i, d = ""] = t.split(".");
  const need = (q[3] || "").lastIndexOf("0") + 1;
  while (d.length > need && d.endsWith("0")) d = d.slice(0, -1);
  i = i.replace(/^0+/, "").padStart((q[2].match(/0/g) || []).length, "0");
  if (q[2].includes(",")) i = grouped(i, grp);
  return q[1] + s + i + (d ? dec + d : "") + q[4];
}
gh("Sets/Text/Format", { form: E, in: { C: { optional: true } }, run: ([format, culture, ...data]) => {
  const cu = CULTURES[String(culture ?? "").toLowerCase()] || [".", ","];
  const one = (v, f) => (!has(v) ? "" : typeof v === "number" ? (f ? numberFormat(v, f, cu) : plain(v).replace(".", cu[0])) : said(v));
  return [String(format).replace(/\{\{|\}\}|\{\s*(-?\w+)\s*(?:,\s*(-?\d+))?\s*(?::([^{}]*))?\}/g, (all, i, width, f) => {
    if (all === "{{") return "{";
    if (all === "}}") return "}";
    if (!/^\d+$/.test(i) || Number(i) >= data.length) throw new Error(`The format template specifies an '{${i}}' placeholder which doesn't exist.`);
    const t = one(data[Number(i)], f), w = Number(width || 0);
    return w < 0 ? t.padEnd(-w) : t.padStart(w);
  })];
} });
const likeRegex = (p) => "^" + p.replace(/\[(!?)([^\]]*)\]|[\s\S]/g, (c, not, set) => (set !== undefined ? "[" + (not ? "^" : "") + set.replace(/[\\\]^]/g, "\\$&") + "]" : c === "*" ? "[\\s\\S]*" : c === "?" ? "[\\s\\S]" : c === "#" ? "\\d" : c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))) + "$";
gh("Sets/Text/Match Text", { form: E, run: ([text, pattern, regex, cs]) => {     // Pattern: * ? # [a-c] over the whole text; RegEx: found anywhere; both given: both
  const flags = cs ? "" : "i", t = String(text ?? "");
  return [(has(pattern) && pattern !== "" ? new RegExp(likeRegex(String(pattern)), flags).test(t) : true) && (has(regex) ? new RegExp(String(regex), flags).test(t) : true)];
} });

/* ---------- Vector ---------- */
gh("Vector/Plane/Line + Line", { form: E, run: ([la, lb]) => {
  const [a0, a1] = ends(la), [b0, b1] = ends(lb), da = sub(a1, a0), db = sub(b1, b0);
  if (len(da) < 1e-12 || len(db) < 1e-12) return [null];
  if (len(cross(unit(da), unit(db))) < 1e-12 && len(cross(unit(da), sub(b0, a0))) < 1e-12) throw new Error("Lines are co-linear, plane orientation is undefined");
  return [planeXY(a0, da, db)];
} });
gh("Vector/Plane/Line + Pt", { form: E, run: ([l, p]) => {
  const [a0, a1] = ends(l), d = sub(a1, a0);
  if (len(d) < 1e-12) return [null];
  if (len(cross(unit(d), sub(p, a0))) < 1e-12) throw new Error("Line and point are co-linear, plane orientation is undefined");
  return [planeXY(a0, d, sub(p, a0))];
} });
gh("Vector/Plane/Adjust Plane", { form: E, run: ([p, n], node) => {   // the smallest turn that takes the plane's normal to N
  if (len(n) < 1e-12) { warn(node, "Normal vector cannot be zero-length"); return [p]; }
  const z = unit(Z(p)), w = unit(n), c = Math.min(1, Math.max(-1, dot(z, w)));
  let axis = cross(z, w);
  if (len(axis) < 1e-6) { if (c > 0) return [p]; axis = perp(z); }
  const a = Math.acos(c);
  return [plane(O(p), turn(X(p), axis, a), turn(Y(p), axis, a))];
} });
gh("Vector/Plane/Align Plane", { form: E, run: ([p, d], node) => {    // the plane turned about its normal until x points along D, and by how much
  if (len(d) < 1e-12) { warn(node, "Cannot straighten a plane with a zero-length guide vector."); return [p, 0]; }
  const dx = dot(d, X(p)), dy = dot(d, Y(p)), a = Math.hypot(dx, dy) < 1e-12 * len(d) ? Math.PI / 2 : Math.atan(dy / dx) + (dx < 0 ? Math.PI : 0);
  return [plane(O(p), turn(X(p), Z(p), a), turn(Y(p), Z(p), a)), a];
} });
const CODES = { 1: "x", 2: "xy", 3: "xz", 4: "xyz", 6: "y" };          // the masks Grasshopper was asked by number
function coordMask(m) {
  if (!has(m)) return "xyz";
  if (typeof m === "number") return CODES[m] || null;
  const s = String(m).toLowerCase().replace(/[\s,]/g, "");
  if (!/^[xyz]{1,3}$/.test(s) || new Set(s).size !== s.length) throw new Error("Data conversion failed from Text to Coordinate Mask");
  return s;
}
gh("Vector/Point/Numbers to Points", { form: E, in: { M: { value: "xyz" } }, run: ([l, m], node) => {
  let mask;
  try { mask = coordMask(m); if (!mask) throw new Error("Invalid coordinate mask."); } catch (e) { warn(node, e.message); return [[]]; }
  const k = mask.length, out = [];
  if (l.length % k) { warn(node, "The amount of numbers must be a multiple of " + (k === 2 ? "two" : "three") + "."); return [[]]; }
  for (let i = 0; i < l.length; i += k) { const p = [0, 0, 0]; for (let c = 0; c < k; c++) p["xyz".indexOf(mask[c])] = l[i + c]; out.push(p); }
  return [out];
} });
gh("Vector/Point/Points to Numbers", { form: E, in: { M: { value: "xyz" } }, run: ([l, m], node) => {
  let mask;
  try { mask = coordMask(m); } catch (e) { warn(node, e.message); return [[]]; }
  if (!mask) return [[]];
  return [l.flatMap((p) => Array.from(mask, (c) => p["xyz".indexOf(c)]))];
} });
gh("Vector/Point/Cull Duplicates", { form: E, run: ([l, tol]) => {    // each point joins the nearest later one within the tolerance: their weighted middle, in the later one's place
  if (l.length === 1) return [l, [], []];
  const g = l.map((p, i) => ({ p, w: 1, i }));
  for (let i = 0; i < g.length; i++) {
    if (!g[i]) continue;
    let best = -1, bd = Infinity;
    for (let j = i + 1; j < g.length; j++) { if (!g[j]) continue; const d = len(sub(g[i].p, g[j].p)); if (d <= tol && d < bd) { bd = d; best = j; } }
    if (best < 0) continue;
    const a = g[i], b = g[best], w = a.w + b.w;
    g[best] = { p: mul(add(mul(a.p, a.w), mul(b.p, b.w)), 1 / w), w, i: -1 }; g[i] = null;
  }
  const left = g.filter(Boolean);
  return [left.map((x) => x.p), left.map((x) => x.i), left.map((x) => x.w)];
} });
gh("Vector/Point/Sort Along Curve", { form: E, run: ([l, c]) => {
  const t = l.map((p) => closest(c, p).t), idx = l.map((_, i) => i).sort((a, b) => t[a] - t[b] || a - b);
  return [idx.map((i) => l[i]), idx];
} });

/* ---------- Transform ---------- */
const frame = (p) => { const x = X(p), y = Y(p), z = unit(Z(p)), o = O(p); return [x[0], y[0], z[0], o[0], x[1], y[1], z[1], o[1], x[2], y[2], z[2], o[2], 0, 0, 0, 1]; };
const unframe = (p) => { const x = X(p), y = Y(p), z = unit(Z(p)), o = O(p); return [x[0], x[1], x[2], -dot(x, o), y[0], y[1], y[2], -dot(y, o), z[0], z[1], z[2], -dot(z, o), 0, 0, 0, 1]; };
const corners = (g) => (g instanceof Paths ? pts(g) : [g]);
const centre = (g) => { const p = corners(g), lo = [0, 1, 2].map((c) => Math.min(...p.map((q) => q[c]))), hi = [0, 1, 2].map((c) => Math.max(...p.map((q) => q[c]))); return mid(lo, hi); };
const copies = (g, ms) => [has(g) ? ms.map((m) => through(g, m)) : [], ms];
function inverse(m) {                                               // Gauss-Jordan; null when there is none
  const a = [0, 1, 2, 3].map((r) => [...m.slice(4 * r, 4 * r + 4), ...[0, 1, 2, 3].map((c) => (c === r ? 1 : 0))]);
  for (let c = 0; c < 4; c++) {
    let p = c;
    for (let r = c + 1; r < 4; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    if (Math.abs(a[p][c]) < 1e-12) return null;
    [a[c], a[p]] = [a[p], a[c]];
    const d = a[c][c];
    for (let k = 0; k < 8; k++) a[c][k] /= d;
    for (let r = 0; r < 4; r++) if (r !== c) { const f = a[r][c]; for (let k = 0; k < 8; k++) a[r][k] -= f * a[c][k]; }
  }
  return a.flatMap((r) => r.slice(4));
}
gh("Transform/Util/Compound", { form: E, in: { T: XF }, out: { X: XF }, run: ([l]) => [l.reduce((m, t) => times(t, m), I4())] });      // the first in the list acts first
gh("Transform/Util/Split", { form: E, in: { T: XF }, out: { F: { ...XF, list: true } }, run: ([t]) => [[t]] });      // a transform made here is one piece
gh("Transform/Util/Inverse Transform", { form: E, in: { T: XF }, out: { T: XF }, run: ([t]) => [inverse(t) || I4()] });      // none (a flattening): Grasshopper gives the identity
gh("Transform/Util/Transform", { form: E, in: { T: XF }, run: ([g, t]) => [through(g, t)] });
/* Curve Array: not here. Its copies turn with a frame along the curve whose rule could not be read from Grasshopper's answers. */
gh("Transform/Array/Rectangular Array", { form: E, out: { X: XF }, run: ([g, cell, nx, ny]) => {      // the cell's first edge is the x step, its second the y step
  const p = pts(cell), dx = sub(p[1], p[0]), dy = sub(p[2], p[1]), ms = [];
  if (nx > 0 && ny > 0) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) ms.push(shift(add(mul(dx, i), mul(dy, j))));
  return copies(g, ms);
} });
gh("Transform/Array/Kaleidoscope", { form: E, out: { X: XF }, run: ([g, p, s], node) => {      // every second copy mirrored, the others turned: mirrors at the geometry's direction + k pi / S
  if (s <= 0) { warn(node, "Segment count must be larger than zero"); return [[], []]; }
  const ms = [I4()], f = frame(p), u = unframe(p);
  let phi = null;
  if (has(g)) { const q = sub(centre(g), O(p)), x = dot(q, X(p)), y = dot(q, Y(p)); if (Math.hypot(x, y) > 1e-12) phi = Math.atan2(y, x); }
  for (let k = 1; k < s; k++) {
    const a = phi === null || k % 2 === 0 ? k * 2 * Math.PI / s : 2 * (phi + k * Math.PI / s), c = Math.cos(a), si = Math.sin(a);
    const m = phi !== null && k % 2 ? [c, si, 0, 0, si, -c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] : [c, -si, 0, 0, si, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    ms.push(times(times(f, m), u));
  }
  return copies(g, ms);
} });
gh("Transform/Euclidean/Move Away From", { form: E, out: { X: XF }, run: ([g, e, d]) => {      // from the emitter's nearest point towards the middle of the geometry
  const c = centre(g), q = e instanceof Paths ? closest(e, c).p : e, v = sub(c, q), m = len(v) < 1e-12 ? I4() : shift(mul(unit(v), d));
  return [through(g, m), m];
} });
gh("Transform/Euclidean/Move To Plane", { form: E, out: { X: XF }, run: ([g, p, above, below]) => {      // the geometry's lowest point (along the plane's normal) comes onto the plane
  const n = unit(Z(p)), low = Math.min(...corners(g).map((q) => dot(sub(q, O(p)), n)));
  const m = (low > 0 && above) || (low < 0 && below) ? shift(mul(n, -low)) : I4();
  return [through(g, m), m];
} });
