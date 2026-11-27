/* motus · Nodes: Grasshopper's Maths tab (Operators, Polynomials, Trig, Util, Domain, Script). Ports from
   Grasshopper (ports.js); every node is checked against Grasshopper's own answers (tests/graph/nodes.test.mjs).
   Where Grasshopper says "Generic Data" these work on numbers. */
import { gh, unary, binary, nums, NUM, INT, BOOL } from "./kit.js";
import { compile } from "../core/expr.js";

const U = (key, f) => gh(key, { form: "columns", in: { x: NUM }, out: { y: NUM }, run: unary(f) });
const two = (f) => ([a, b], n) => {                                    // two numbers in, two columns out (f writes them)
  const o1 = new Uint8Array(n), o2 = new Uint8Array(n), x = a.v, y = b.v;
  for (let j = 0; j < n; j++) f(x[a.one ? 0 : j], y[b.one ? 0 : j], o1, o2, j);
  return [o1, o2];
};
const bools = (...k) => Object.fromEntries(k.map((n) => [n, BOOL]));
const gate = (key, f) => gh(key, { form: "columns", out: { R: BOOL }, run: (cols, n) => {
  const o = new Uint8Array(n), here = cols.filter((c) => c.v !== null);
  for (let j = 0; j < n; j++) o[j] = f(...here.map((c) => c.v[c.one ? 0 : j])) ? 1 : 0;
  return [o];
} });

/* ---------- Operators ---------- */
const AB = { in: nums("A", "B"), out: { R: NUM } };
gh("Maths/Operators/Subtraction", { form: "columns", ...AB, run: ([a, b], n) => (a.v === null || b.v === null ? [(a.v === null ? b : a).v] : binary((x, y) => x - y)([a, b], n)) });
gh("Maths/Operators/Division", { form: "columns", ...AB, run: binary((x, y) => x / y) });
gh("Maths/Operators/Power", { form: "columns", ...AB, run: binary((x, y) => Math.pow(x, y)) });
gh("Maths/Operators/Modulus", { form: "columns", ...AB, run: binary((x, y) => x % y) });
gh("Maths/Operators/Integer Division", { form: "columns", run: ([a, b], n) => { const o = new Int32Array(n); for (let j = 0; j < n; j++) { const y = b.v[b.one ? 0 : j]; o[j] = y === 0 ? 0 : Math.trunc(a.v[a.one ? 0 : j] / y); } return [o]; } });
U("Maths/Operators/Negative", (x) => -x);
U("Maths/Operators/Absolute", Math.abs);
gh("Maths/Operators/Factorial", { form: "columns", out: { F: NUM }, run: ([a], n) => { const o = new Float64Array(n); for (let j = 0; j < n; j++) { let f = a.v[j] < 0 ? NaN : 1; for (let k = 2; k <= a.v[j]; k++) f *= k; o[j] = f; } return [o]; } });
const mass = (key, f, start) => gh(key, { form: "each", in: { I: NUM }, out: { R: NUM, Pr: NUM }, run: ([l]) => { let s = start; const pr = Array.from(l, (v) => (s = f(s, v))); return [s, pr]; } });
mass("Maths/Operators/Mass Addition", (s, v) => s + v, 0);
mass("Maths/Operators/Mass Multiplication", (s, v) => s * v, 1);
gh("Maths/Operators/Relative Differences", { form: "each", in: { V: NUM }, out: { D: NUM }, run: ([l]) => [Array.from(l, (v, i) => (i ? v - l[i - 1] : 0))] });      // as Grasshopper: the first is 0
gh("Maths/Operators/Equality", { form: "columns", run: two((x, y, eq, ne, j) => { eq[j] = x === y ? 1 : 0; ne[j] = x === y ? 0 : 1; }) });
gh("Maths/Operators/Larger Than", { form: "columns", run: two((x, y, a, b, j) => { a[j] = x > y ? 1 : 0; b[j] = x >= y ? 1 : 0; }) });
gh("Maths/Operators/Smaller Than", { form: "columns", run: two((x, y, a, b, j) => { a[j] = x < y ? 1 : 0; b[j] = x <= y ? 1 : 0; }) });
gh("Maths/Operators/Similarity", { form: "columns", run: ([a, b, t], n) => {
  const eq = new Uint8Array(n), dt = new Float64Array(n);
  for (let j = 0; j < n; j++) { const x = a.v[a.one ? 0 : j], y = b.v[b.one ? 0 : j], d = Math.abs(x - y); dt[j] = d; eq[j] = d <= Math.abs(t.v[t.one ? 0 : j]) * 0.01 * Math.max(Math.abs(x), Math.abs(y)) || d === 0 ? 1 : 0; }
  return [eq, dt];
} });
gate("Maths/Operators/Gate And", (...v) => v.every((x) => x));
gate("Maths/Operators/Gate Or", (...v) => v.some((x) => x));
gate("Maths/Operators/Gate Not", (a) => !a);
gate("Maths/Operators/Gate Xor", (a, b) => !!a !== !!b);
gate("Maths/Operators/Gate Xnor", (a, b) => !!a === !!b);
gate("Maths/Operators/Gate Nand", (a, b) => !(a && b));
gate("Maths/Operators/Gate Nor", (a, b) => !(a || b));
gate("Maths/Operators/Gate Majority", (a, b, c) => (a ? 1 : 0) + (b ? 1 : 0) + (c ? 1 : 0) >= 2);

/* ---------- Polynomials ---------- */
U("Maths/Polynomials/Cube", (x) => x * x * x);
U("Maths/Polynomials/Cube Root", Math.cbrt);
U("Maths/Polynomials/Square", (x) => x * x);
U("Maths/Polynomials/Square Root", Math.sqrt);
U("Maths/Polynomials/One Over X", (x) => 1 / x);
U("Maths/Polynomials/Power of 10", (x) => Math.pow(10, x));
U("Maths/Polynomials/Power of 2", (x) => Math.pow(2, x));
U("Maths/Polynomials/Power of E", Math.exp);
U("Maths/Polynomials/Logarithm", Math.log10);
U("Maths/Polynomials/Natural logarithm", Math.log);
gh("Maths/Polynomials/Log N", { form: "columns", run: binary((v, b) => Math.log(v) / Math.log(b)) });

/* ---------- Trig ---------- */
U("Maths/Trig/Sine", Math.sin); U("Maths/Trig/Cosine", Math.cos); U("Maths/Trig/Tangent", Math.tan);
U("Maths/Trig/ArcSine", Math.asin); U("Maths/Trig/ArcCosine", Math.acos); U("Maths/Trig/ArcTangent", Math.atan);
U("Maths/Trig/Sinc", (x) => (x === 0 ? 1 : Math.sin(x) / x));
const over = (v) => (v === 0 ? Number.MAX_VALUE : 1 / v);            // Grasshopper: the largest number there is, not infinity
U("Maths/Trig/CoSecant", (x) => over(Math.sin(x))); U("Maths/Trig/Secant", (x) => over(Math.cos(x))); U("Maths/Trig/CoTangent", (x) => over(Math.tan(x)));
gh("Maths/Trig/Degrees", { form: "columns", run: unary((r) => r * 180 / Math.PI) });
gh("Maths/Trig/Radians", { form: "columns", run: unary((d) => d * Math.PI / 180) });

/* ---------- Util ---------- */
const factor = (key, c) => gh(key, { form: "columns", run: unary((n) => n * c) });
factor("Maths/Util/Pi", Math.PI);
factor("Maths/Util/Natural logarithm", Math.E);
factor("Maths/Util/Golden Ratio", (1 + Math.sqrt(5)) / 2);
factor("Maths/Util/Epsilon", Number.MIN_VALUE);
gh("Maths/Util/Maximum", { form: "columns", ...AB, run: binary(Math.max) });
gh("Maths/Util/Minimum", { form: "columns", ...AB, run: binary(Math.min) });
gh("Maths/Util/Extremes", { form: "columns", in: nums("A", "B"), out: { "V-": NUM, "V+": NUM }, run: ([a, b], n) => {
  if (a.v === null || b.v === null) { const v = (a.v === null ? b : a).v; return [v, v]; }
  return [binary(Math.min)([a, b], n)[0], binary(Math.max)([a, b], n)[0]];
} });
const half = (x) => (x < 0 ? -Math.floor(0.5 - x) : Math.floor(x + 0.5));
gh("Maths/Util/Round", { form: "columns", run: ([a], n) => { const r = new Int32Array(n), f = new Int32Array(n), c = new Int32Array(n); for (let j = 0; j < n; j++) { r[j] = half(a.v[j]); f[j] = Math.floor(a.v[j]); c[j] = Math.ceil(a.v[j]); } return [r, f, c]; } });
gh("Maths/Util/Average", { form: "each", in: { I: NUM }, out: { AM: NUM }, run: ([l]) => [l.length ? l.reduce((s, v) => s + v, 0) / l.length : null] });
gh("Maths/Util/Weighted Average", { form: "each", in: { I: NUM }, out: { AM: NUM }, run: ([l, w]) => {
  let s = 0, t = 0;
  if (w.length !== l.length) throw new Error("The number of weights must be the number of values");
  for (let i = 0; i < l.length; i++) { s += l[i] * w[i]; t += w[i]; }
  return [s / t];
} });
gh("Maths/Util/Clamp", { form: "each", in: { V: NUM }, out: { C: NUM }, run: ([v, d]) => [Math.max(Math.min(v, d[1]), d[0])] });        // as Grasshopper, also on a domain that runs backwards
gh("Maths/Util/Truncate", { form: "each", in: { I: NUM }, out: { T: NUM }, run: ([l, t]) => {
  const s = Array.from(l).sort((a, b) => a - b), x = Math.max(t, 0) * s.length / 2, f = Math.floor(x);
  const k = x - f === 0.5 ? f + (f & 1) : Math.round(x);            // .NET rounds a half to the even number
  return [2 * k >= s.length ? [] : s.slice(k, s.length - k)];
} });
gh("Maths/Util/Interpolate data", { form: "each", in: { D: NUM }, out: { V: NUM }, run: ([l, t]) => {
  if (!l.length) return [null];
  const x = Math.min(Math.max(t, 0), 1) * (l.length - 1), i = Math.min(Math.floor(x), l.length - 2);
  return [l.length === 1 ? l[0] : l[i] + (l[i + 1] - l[i]) * (x - i)];
} });
gh("Maths/Util/Blur Numbers", { form: "each", run: ([l, s, it, lock, wrap]) => {
  let a = Array.from(l);
  const n = a.length;
  if (n < 3) wrap = false;                                            // as Grasshopper: two numbers have no ring
  for (let k = 0; k < it; k++) {
    const b = a.slice();
    for (let i = 0; i < n; i++) {
      if (lock && !wrap && (i === 0 || i === n - 1)) continue;
      const p = i > 0 ? a[i - 1] : wrap ? a[n - 1] : null, q = i < n - 1 ? a[i + 1] : wrap ? a[0] : null;      // an end has one neighbour
      const m = p === null ? q : q === null ? p : (p + q) / 2;
      if (m !== null) b[i] = a[i] + (m - a[i]) * s;
    }
    a = b;
  }
  return [a];
} });

/* ---------- Domain ---------- */
const DOM = { type: "domain" };
gh("Maths/Domain/Construct Domain", { form: "each", out: { I: DOM }, run: ([a, b]) => [[a, b]] });
gh("Maths/Domain/Deconstruct Domain", { form: "each", run: ([d]) => [d[0], d[1]] });
gh("Maths/Domain/Bounds", { form: "each", run: ([l]) => [l.length ? [Math.min(...l), Math.max(...l)] : null] });
gh("Maths/Domain/Consecutive Domains", { form: "each", run: ([l, add]) => {
  const out = [];
  if (add) { let s = l[0]; for (let i = 1; i < l.length; i++) { out.push([s, s + l[i]]); s += l[i]; } }      // the first is where it starts
  else for (let i = 0; i + 1 < l.length; i++) out.push([l[i], l[i + 1]]);
  return [out];
} });
gh("Maths/Domain/Divide Domain", { form: "each", run: ([d, c]) => [Array.from({ length: Math.max(0, c) }, (_, i) => [d[0] + (d[1] - d[0]) * i / c, d[0] + (d[1] - d[0]) * (i + 1) / c])] });
gh("Maths/Domain/Find Domain", { form: "each", run: ([ds, n, strict]) => {
  const inside = (d, v) => { const lo = Math.min(d[0], d[1]), hi = Math.max(d[0], d[1]); return strict ? v > lo && v < hi : v >= lo && v <= hi; };
  const dist = (d, v) => { const lo = Math.min(d[0], d[1]), hi = Math.max(d[0], d[1]); return v < lo ? lo - v : v > hi ? v - hi : 0; };
  let first = -1, near = -1, best = Infinity;
  ds.forEach((d, i) => { if (first < 0 && inside(d, n)) first = i; const k = dist(d, n); if (k < best) { best = k; near = i; } });
  return [first, first >= 0 ? first : near];
} });
gh("Maths/Domain/Includes", { form: "each", run: ([v, d]) => { const lo = Math.min(d[0], d[1]), hi = Math.max(d[0], d[1]); return [v >= lo && v <= hi ? 1 : 0, v < lo ? lo - v : v > hi ? v - hi : 0]; } });
gh("Maths/Domain/Remap Numbers", { form: "each", run: ([v, s, t]) => {
  const m = t[0] + (t[1] - t[0]) * (v - s[0]) / (s[1] - s[0]), lo = Math.min(t[0], t[1]), hi = Math.max(t[0], t[1]);
  return [m, m < lo ? lo : m > hi ? hi : m];
} });

/* ---------- Script ---------- */
gh("Maths/Script/Evaluate", { form: "each", in: { x: NUM, y: NUM }, out: { R: NUM }, run: ([e, x, y]) => {
  const r = compile(String(e)).run({ x: Float64Array.of(x === undefined ? 0 : x), y: Float64Array.of(y === undefined ? 0 : y) }, 1);
  return [r.kind === "number" ? r.values[0] : Array.from(r.values)];
} });
