/* motus · Nodes: the types and Grasshopper's conversions between them. What converts, how it rounds, how a
   number is written and what fails is what Rhino 8's Grasshopper answered (tests/gh_parity/fixtures/types*.json,
   read by tests/graph/types.test.mjs):
   - a number becomes an integer by rounding, halves away from zero (2.5 -> 3, -2.5 -> -3);
   - a boolean is 1 or 0; a number is true unless it is 0;
   - text becomes a number if it reads as one; else it is an expression ("2*3", "pi"; "1,5" is a vector, and
     a vector or a point becomes a number as its length);
   - a number is written with 6 decimals at most, and as 1.2346e+6 from a million up and under 0.00001;
   - "1,2,3" and "{1,2,3}" are points ("1,2": z is 0); a number is no point;
   - a number n is the domain 0 to n; "1 to 4" a domain;
   - "255,0,0" is a colour, with four numbers the last is alpha; a vector is a colour as a normal is (-1..1
     to 0..255); a number is no colour; a text that is nothing known is transparent black.
   One item here is a number, a boolean, a text, or a plain array ([x, y, z], [a, b], [r, g, b, a] 0-255,
   a plane's 9 numbers). plans/node_editor/00_README.md, "Types and their storage". */

/** How a branch of n items is stored: the column and the numbers an item. null: a plain array. */
export const TYPES = {
  number: { column: Float64Array, stride: 1 }, integer: { column: Int32Array, stride: 1 }, boolean: { column: Uint8Array, stride: 1 },
  text: { column: null, stride: 1 }, path: { column: null, stride: 1 }, data: { column: null, stride: 1 },
  colour: { column: Uint8Array, stride: 4 }, domain: { column: Float64Array, stride: 2 }, domain2: { column: Float64Array, stride: 4 },
  point: { column: Float32Array, stride: 3 }, vector: { column: Float32Array, stride: 3 },
  plane: { column: Float64Array, stride: 9 }, transform: { column: Float64Array, stride: 16 },
  curve: { column: null, stride: 1 }, surface: { column: null, stride: 1 }, mesh: { column: null, stride: 1 },
  cloud: { column: null, stride: 1 }, field: { column: null, stride: 1 },
};
const NAMES = { number: "Number", integer: "Integer", boolean: "Boolean", text: "Text", point: "Point", vector: "Vector", domain: "Domain",
  colour: "Colour", plane: "Plane", curve: "Curve", data: "Generic Data" };
/** Grasshopper's own words for a conversion that fails. */
export const failure = (from, to) => `Data conversion failed from ${NAMES[from] || from} to ${NAMES[to] || to}`;

export const FAIL = undefined;
/** Text as an expression (expr.js sets it; without it only numbers, pi and e and vectors are read). */
let evaluate = null;
export function setEvaluator(fn) { evaluate = fn; }

/** Rounds as Grasshopper: halves away from zero. */
export const round = (x) => (x < 0 ? -Math.floor(0.5 - x) : Math.floor(x + 0.5));

const trimZeros = (s) => (s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s);
/** A number as Grasshopper writes it. */
export function numberText(x) {
  if (!Number.isFinite(x)) return Number.isNaN(x) ? "NaN" : x > 0 ? "∞" : "-∞";
  if (x === 0) return "0";
  const a = Math.abs(x);
  if (a >= 1e6 || a < 1e-5) {
    let e = Math.floor(Math.log10(a)), m = a / 10 ** e;
    if (+m.toFixed(4) >= 10) { m /= 10; e++; }
    if (+m.toFixed(4) < 1) { m *= 10; e--; }
    let t = trimZeros(m.toFixed(4));
    if (!t.includes(".")) t += ".0";
    return (x < 0 ? "-" : "") + t + "e" + (e < 0 ? "-" : "+") + Math.abs(e);
  }
  const t = trimZeros(x.toFixed(6));
  if (t === "-0") return "0";
  return t.includes(".") || Number.isInteger(x) ? t : t + ".0";
}

const NUM = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;
const numbers = (s) => { const p = s.split(",").map((t) => t.trim()); return p.every((t) => NUM.test(t)) ? p.map(Number) : null; };
const triple = (s) => {
  let t = s.trim();
  if (t.startsWith("{") && t.endsWith("}")) t = t.slice(1, -1);
  const n = numbers(t);
  return n && (n.length === 2 || n.length === 3) ? [n[0], n[1], n[2] || 0] : null;
};
const hypot3 = (v) => Math.hypot(v[0], v[1], v[2]);
const byte = (x) => Math.max(0, Math.min(255, round(x)));
const COLOURS = { black: [0, 0, 0], white: [255, 255, 255], red: [255, 0, 0], lime: [0, 255, 0], green: [0, 128, 0], blue: [0, 0, 255],
  yellow: [255, 255, 0], cyan: [0, 255, 255], aqua: [0, 255, 255], magenta: [255, 0, 255], fuchsia: [255, 0, 255], orange: [255, 165, 0],
  gray: [128, 128, 128], grey: [128, 128, 128], silver: [192, 192, 192], maroon: [128, 0, 0], olive: [128, 128, 0], navy: [0, 0, 128],
  purple: [128, 0, 128], teal: [0, 128, 128], pink: [255, 192, 203], brown: [165, 42, 42], beige: [245, 245, 220], violet: [238, 130, 238] };

function toNumber(v, from) {
  if (from === "number" || from === "integer") return v;
  if (from === "boolean") return v ? 1 : 0;
  if (from === "point" || from === "vector") return hypot3(v);
  if (from === "text") {
    const t = v.trim();
    if (NUM.test(t)) return Number(t);
    if (/^pi$/i.test(t)) return Math.PI;
    if (/^e$/i.test(t)) return Math.E;
    const p = triple(t);
    if (p) return hypot3(p);
    if (evaluate) { const r = evaluate(t); if (typeof r === "number" && !Number.isNaN(r)) return r; if (Array.isArray(r)) return hypot3(r); }
  }
  return FAIL;
}
function toBoolean(v, from) {
  if (from === "boolean") return !!v;
  if (from === "number" || from === "integer") return v !== 0;
  if (from === "text") {
    const t = v.trim().toLowerCase();
    if (t === "true" || t === "yes" || t === "1") return true;
    if (t === "false" || t === "no" || t === "0") return false;
  }
  return FAIL;
}
function toText(v, from) {
  if (from === "text") return v;
  if (from === "number") return numberText(v);
  if (from === "integer") return String(v);
  if (from === "boolean") return v ? "True" : "False";
  if (from === "point" || from === "vector") return "{" + [v[0], v[1], v[2]].map(numberText).join(", ") + "}";
  if (from === "domain") return numberText(v[0]) + " To " + numberText(v[1]);       // not asked of Grasshopper yet
  if (from === "path") return v;
  return FAIL;
}
function toPoint(v, from) {
  if (from === "point" || from === "vector") return v;
  if (from === "text") return triple(v) || FAIL;
  if (from === "plane") return [v[0], v[1], v[2]];
  return FAIL;
}
function toDomain(v, from) {
  if (from === "domain") return v;
  if (from === "number" || from === "integer") return [0, v];
  if (from === "text") {
    const m = /^(.+?)\s+to\s+(.+)$/i.exec(v.trim());
    const n = m ? [m[1].trim(), m[2].trim()].map((t) => (NUM.test(t) ? Number(t) : NaN)) : numbers(v);
    if (n && n.length === 2 && !n.some(Number.isNaN)) return n;
    if (n && n.length === 1 && !Number.isNaN(n[0])) return [0, n[0]];
  }
  return FAIL;
}
function toColour(v, from) {
  if (from === "colour") return v;
  if (from === "point" || from === "vector") return [byte((v[0] + 1) * 127.5), byte((v[1] + 1) * 127.5), byte((v[2] + 1) * 127.5), 255];
  if (from === "text") {
    const t = v.trim().toLowerCase(), n = numbers(t);
    if (n && n.length === 3) return [byte(n[0]), byte(n[1]), byte(n[2]), 255];
    if (n && n.length === 4) return [byte(n[0]), byte(n[1]), byte(n[2]), byte(n[3])];
    const h = /^#([0-9a-f]{6})([0-9a-f]{2})?$/.exec(t);
    if (h) return [parseInt(h[1].slice(0, 2), 16), parseInt(h[1].slice(2, 4), 16), parseInt(h[1].slice(4, 6), 16), h[2] ? parseInt(h[2], 16) : 255];
    if (COLOURS[t]) return [...COLOURS[t], 255];
    return [0, 0, 0, 0];
  }
  return FAIL;
}
const CONVERT = {
  number: toNumber,
  integer: (v, from) => { if (from === "integer") return v; const n = toNumber(v, from); return n === FAIL ? FAIL : round(n); },
  boolean: toBoolean, text: toText, point: toPoint, vector: toPoint, domain: toDomain, colour: toColour,
  plane: (v, from) => (from === "plane" ? v : from === "point" ? [v[0], v[1], v[2], 1, 0, 0, 0, 1, 0] : FAIL),
  data: (v) => v, path: (v, from) => (from === "path" || from === "text" ? v : FAIL),
};

/** One item of type `from` as type `to`, or FAIL (undefined). */
export function convert(v, from, to) {
  if (v === null || v === undefined) return FAIL;
  if (from === to) return v;
  const f = CONVERT[to];
  return f ? f(v, from) : FAIL;
}
/** Does `from` plug into `to` at all (for the wire that is being dragged)? */
export function converts(from, to) {
  if (from === to || to === "data" || from === "data") return true;
  const probe = { number: 1, integer: 1, boolean: true, text: "1", point: [0, 0, 0], vector: [0, 0, 0], domain: [0, 1], colour: [0, 0, 0, 255], plane: [0, 0, 0, 1, 0, 0, 0, 1, 0], path: "{0}" };
  return from in probe && convert(probe[from], from, to) !== FAIL;
}
/** A list of items as `to`: { items (null where one failed), message (Grasshopper's, if any failed) }. */
export function convertList(items, from, to) {
  if (from === to) return { items, message: null };
  let failed = false;
  const out = Array.from(items, (v) => { const r = convert(v, from, to); if (r === FAIL) { failed = true; return null; } return r; });
  return { items: out, message: failed ? failure(from, to) : null };
}
