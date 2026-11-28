/* motus · Nodes: Maths (Domain², Matrix, Time, Complex), plain Params, Path Mapper, colour spaces, Transform util and arrays.
   Every node is checked against Grasshopper's own answers (tests/gh_parity, pack p6; tests/graph/nodes.test.mjs).
   Values of their own kinds: a complex number, a time, a matrix, a group. Each is a small object with `is` (not `kind`:
   past the worker such an object becomes its text, which is what a Panel shows) and reads as Grasshopper writes it.
     complex  { is: "complex", re, im }
     time     { is: "time", day, tick }: days since 1 January 0001 and ticks (0.1 µs) into that day, as .NET counts
     matrix   { is: "matrix", rows, cols, v }: its numbers row by row
     group    { is: "group", items, name }: geometry as the engine holds it (a point's three numbers, a curve's batch)
   A box is fifteen numbers (nodes/surface.js): its plane's nine, then x, y and z from-to. */
import { define, get } from "../core/registry.js";
import { Tree, Shape, comparePaths, pathText } from "../core/tree.js";
import { Paths } from "../core/paths.js";
import { gh } from "./kit.js";
import { pick } from "./trees.js";
import { add, sub, mul, dot, cross, len, unit, planeN, O, X, Y, Z, plane } from "./vector.js";
import { I4, times, shift, through } from "./transform.js";
import { pts, poly, closed } from "./curve.js";

const E = "each", slug = (s) => s.toLowerCase().replace(/²/g, "2").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
const KINDS = { complex: 1, time: 1, matrix: 1, group: 1 };
const r9 = (x) => (Number.isFinite(x) ? Math.round(x * 1e9) / 1e9 : String(x).replace("Infinity", "inf").replace("NaN", "nan"));

/* ---------- the values ---------- */
const VALUE = { toString() { return said(this); } };
const make = (o) => Object.assign(Object.create(VALUE), o);
export const complex = (re, im) => make({ is: "complex", re, im });
export const matrix = (rows, cols, v) => make({ is: "matrix", rows, cols, v });
export const group = (items, name) => make({ is: "group", items, ...(name ? { name } : {}) });
const TD = 864000000000n, TS = 10000000;                            // ticks a day, ticks a second
export const time = (ticks) => { const t = BigInt(ticks); return make({ is: "time", day: Number(t / TD), tick: Number(t % TD) }); };
export const ticksOf = (t) => BigInt(t.day) * TD + BigInt(t.tick);
const isA = (v, is) => !!v && typeof v === "object" && v.is === is;

/* the proleptic Gregorian calendar, by day number (0: 1 January 0001) */
const EPOCH = 719162;                                               // days from 1 January 0001 to 1 January 1970
export function dayOf(y, m, d) {
  y -= m <= 2 ? 1 : 0;
  const era = Math.floor(y / 400), yoe = y - era * 400, doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  return era * 146097 + yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy - 719468 + EPOCH;
}
export function dateOf(day) {
  const z = day - EPOCH + 719468, era = Math.floor(z / 146097), doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100)), mp = Math.floor((5 * doy + 2) / 153), m = mp + (mp < 10 ? 3 : -9);
  return [yoe + era * 400 + (m <= 2 ? 1 : 0), m, doy - Math.floor((153 * mp + 2) / 5) + 1];
}
const leap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const monthDays = (y, m) => [31, leap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
const two = (x, n = 2) => String(x).padStart(n, "0");
/** A time as Grasshopper's fixtures write it: "2026-11-28 13:47:51.0000000". */
export function timeText(t) {
  const [y, m, d] = dateOf(t.day), s = Math.floor(t.tick / TS);
  return two(y, 4) + "-" + two(m) + "-" + two(d) + " " + two(Math.floor(s / 3600)) + ":" + two(Math.floor(s / 60) % 60) + ":" + two(s % 60) + "." + two(t.tick % TS, 7);
}
export function parseTime(text) {
  const g = /^(\d{1,4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2})(?:\.(\d{1,7}))?)?)?$/.exec(String(text).trim());
  if (!g) throw new Error("Not a time: " + text);
  const [, y, mo, d, h = 0, mi = 0, s = 0, f = ""] = g;
  return time(BigInt(dayOf(+y, +mo, +d)) * TD + BigInt(((+h * 60 + +mi) * 60 + +s) * TS + +(f.padEnd(7, "0") || 0)));
}
const num = (x) => (Number.isInteger(x) ? String(x) : String(+x.toPrecision(12)));
function said(v) {
  if (v.is === "complex") return num(v.re) + (v.im < 0 || Object.is(v.im, -0) ? " - " : " + ") + num(Math.abs(v.im)) + "i";
  if (v.is === "time") { const s = timeText(v); return s.endsWith(".0000000") ? s.slice(0, -8) : s.replace(/0+$/, ""); }
  if (v.is === "matrix") { const rows = []; for (let i = 0; i < v.rows; i++) rows.push(v.v.slice(i * v.cols, i * v.cols + v.cols).map(num).join("  ")); return rows.join(" · "); }
  if (v.is === "group") return "Group" + (v.name ? " (" + v.name + ")" : "") + " with " + v.items.length + (v.items.length === 1 ? " object" : " objects");
  return "";
}

/* ---------- as a fixture writes them (tests/gh_parity/make_fixtures.py), for tests/graph/nodes.test.mjs ---------- */
const geomGH = (g) => (g instanceof Paths ? { type: "polyline", points: pts(g).map((p) => p.map(r9)) } : g && g.length === 3 ? Array.from(g, r9) : toGH(g) || g);
/** One of this file's values as a fixture writes it; undefined for any other value. */
export function toGH(a) {
  if (!a || typeof a !== "object" || !KINDS[a.is]) return undefined;
  if (a.is === "complex") return { type: "complex", t: [r9(a.re), r9(a.im)] };
  if (a.is === "time") return { type: "time", t: timeText(a) };
  if (a.is === "matrix") return { type: "matrix", rows: a.rows, cols: a.cols, v: a.v.map(r9) };
  return { type: "group", items: a.items.map(geomGH), ...(a.name ? { name: a.name } : {}) };
}
/** A fixture's input item of `type` as the engine holds it (null stays null); undefined when the type is not one of these. */
export function fromGH(type, v) {
  if (!(type in KINDS) && type !== "box") return undefined;
  if (v === null || v === undefined) return null;
  if (type === "complex") return complex(v[0], v[1]);
  if (type === "time") return parseTime(v);
  if (type === "matrix") return matrix(v.rows, v.cols, v.v.slice());
  if (type === "group") return group(v.map(([k, x]) => (k === "polyline" ? poly(x) : x)));
  return Array.from(v);                                             // a box: its fifteen numbers
}

/* ---------- a node that ports.js does not hold: its ports here, its words Grasshopper's (gh_components.json) ---------- */
function node(key, guid, nick, inputs, outputs, run, form = E) {
  const [tab, panel, ...rest] = key.split("/"), name = rest.join("/"), id = slug(tab) + "." + slug(name);
  if (get(id)) return;
  const port = ([n, nm, type, extra]) => ({ nick: n, name: nm, type, ...(extra || {}) });         // no type: geometry, as kit.js has it
  define({ id, guid, name, nick, tab, panel, form, run, inputs: inputs.map(port), outputs: outputs.map(port) });
}
const LIST = { access: "list" }, OPT = { optional: true }, OUTLIST = { list: true };
const need = (v, is, what) => { if (!isA(v, is)) throw new Error("A " + what + " is needed"); return v; };

/* ---------- Params: containers of the new kinds ---------- */
const CONTAINERS = [["Params/Primitive/Complex", "476c0cf8-bc3c-4f1c-a61a-6e91e1f8b91e", "C", "complex"], ["Params/Primitive/Time", "81dfff08-0c83-4f1b-a358-14791d642d9e", "Time", "time"],
  ["Params/Primitive/Matrix", "bd4a8a18-a3cc-40ba-965b-3be91fee563b", "Matrix", "matrix"], ["Params/Primitive/Guid", "faf6e3bb-4c84-4cbf-bd88-6d6a0db5667a", "ID", "text"],
  ["Params/Primitive/File Path", "06953bda-1d37-4d58-9b38-4b3c74e54c8f", "Path", "text"], ["Params/Primitive/Culture", "7fa15783-70da-485c-98c0-a099e6988c3e", "Culture", "text"],
  ["Params/Primitive/Unit System", "92bc91e8-b235-4eed-86d5-0aced5c9c4bf", "Unit System", "text"], ["Params/Geometry/Group", "b0851fc0-ab55-47d8-bdda-cc6306a40176", "Grp", "group"],
  ["Transform/Util/Transform Matrix", "93c24899-f456-4785-84f2-314958b9347b", "Matrix", "transform"]];
for (const [key, guid, nick, type] of CONTAINERS) {
  const name = key.split("/")[2], id = slug(key.split("/")[0]) + "." + slug(name);
  if (!get(id)) define({ id, guid, name, nick, tab: key.split("/")[0], panel: key.split("/")[1], form: "tree", run: ([t]) => [t],
    inputs: [{ nick: "D", name, type, access: "tree", optional: true }], outputs: [{ nick: "D", name, type }] });
}

/* ---------- Maths / Domain: Domain² ---------- */
gh("Maths/Domain/Deconstruct Domain²", { form: E, run: ([d]) => [d[0], d[1], d[2], d[3]] });
gh("Maths/Domain/Deconstruct Domain² #2", { form: E, run: ([d]) => [[d[0], d[1]], [d[2], d[3]]] });
gh("Maths/Domain/Divide Domain²", { form: E, run: ([d, u, v]) => {          // u outer, v inner, as Grasshopper lists them; a count under one: none
  const out = [], du = (d[1] - d[0]) / u, dv = (d[3] - d[2]) / v;
  for (let i = 0; i < u; i++) for (let j = 0; j < v; j++) out.push([d[0] + du * i, d[0] + du * (i + 1), d[2] + dv * j, d[2] + dv * (j + 1)]);
  return [out];
} });

/* ---------- Maths / Matrix ---------- */
const MX = "matrix";
node("Maths/Matrix/Construct Matrix", "54ac80cf-74f3-43f7-834c-0e3fe94632c6", "Matrix",
  [["R", "Rows", "integer", { value: 3 }], ["C", "Columns", "integer", { value: 3 }], ["V", "Values", "number", { access: "list", optional: true }]], [["M", "Matrix", MX]],
  ([r, c, v]) => {
    if (r < 1) throw new Error("Matrix must have at least one row");
    if (c < 1) throw new Error("Matrix must have at least one column");
    if (v && v.length) { if (v.length !== r * c) throw new Error("Amount of Matrix values must equal rows*columns"); return [matrix(r, c, Array.from(v))]; }
    const id = new Array(r * c).fill(0);
    for (let i = 0; i < Math.min(r, c); i++) id[i * c + i] = 1;
    return [matrix(r, c, id)];
  });
node("Maths/Matrix/Deconstruct Matrix", "3aa2a080-e322-4be3-8c6e-baf6c8000cf1", "DeMatrix", [["M", "Matrix", MX]],
  [["R", "Rows", "integer"], ["C", "Columns", "integer"], ["V", "Values", "number", OUTLIST]], ([m]) => { need(m, MX, "matrix"); return [m.rows, m.cols, m.v.slice()]; });
/** Rhino's inversion (ON_Matrix::Invert): full pivoting over the square part; a matrix it cannot invert comes back as far as it got. */
export function invert(m, tol) {
  const R = m.rows, C = m.cols, n = Math.min(R, C), a = [], I = [], col = [];
  for (let i = 0; i < R; i++) a.push(m.v.slice(i * C, i * C + C));
  for (let i = 0; i < C; i++) { I.push(new Array(R).fill(0)); if (i < R) I[i][i] = 1; }
  const swapRows = (M, i, j) => { const t = M[i]; M[i] = M[j]; M[j] = t; };
  let k;
  for (k = 0; k < n; k++) {
    let ix = k, jx = k, x = Math.abs(a[k][k]);
    for (let i = k; i < n; i++) for (let j = k; j < n; j++) if (Math.abs(a[i][j]) > x) { ix = i; jx = j; x = Math.abs(a[i][j]); }
    swapRows(a, k, ix); swapRows(I, k, ix);
    for (const row of a) { const t = row[k]; row[k] = row[jx]; row[jx] = t; }
    col[k] = jx;
    if (x <= tol) break;
    x = 1 / a[k][k]; a[k][k] = 1;
    for (let j = k + 1; j < C; j++) a[k][j] *= x;
    for (let j = 0; j < R; j++) I[k][j] *= x;
    for (let i = 0; i < n; i++) if (i !== k) {
      x = -a[i][k]; a[i][k] = 0;
      if (Math.abs(x) > tol) { for (let j = k + 1; j < C; j++) a[i][j] += x * a[k][j]; for (let j = 0; j < R; j++) I[i][j] += x * I[k][j]; }
    }
  }
  for (let i = k - 1; i >= 0; i--) if (i !== col[i]) swapRows(I, i, col[i]);
  return [matrix(C, R, I.flat()), k === n];
}
node("Maths/Matrix/Invert Matrix", "f986e79a-1215-4822-a1e7-3311dbdeb851", "MInvert", [["M", "Matrix", MX], ["t", "Tolerance", "number", { value: 0 }]],
  [["M", "Matrix", MX], ["S", "Success", "boolean"]], ([m, t]) => invert(need(m, MX, "matrix"), t || 0));
node("Maths/Matrix/Transpose Matrix", "0e90b1f3-b870-4e09-8711-4bf819675d90", "Transpose", [["M", "Matrix", MX]], [["M", "Matrix", MX]], ([m]) => {
  need(m, MX, "matrix");
  const v = []; for (let j = 0; j < m.cols; j++) for (let i = 0; i < m.rows; i++) v.push(m.v[i * m.cols + j]);
  return [matrix(m.cols, m.rows, v)];
});
const swapped = (rows) => ([m, a, b]) => {
  need(m, MX, "matrix");
  const what = rows ? "Row" : "Column", count = rows ? m.rows : m.cols;
  if (a < 0 || b < 0) throw new Error(what + " index must be larger than or equal to zero");
  if (a >= count || b >= count) throw new Error(what + " index must be smaller than the matrix " + what.toLowerCase() + " count");
  const v = m.v.slice();
  if (rows) for (let j = 0; j < m.cols; j++) { v[a * m.cols + j] = m.v[b * m.cols + j]; v[b * m.cols + j] = m.v[a * m.cols + j]; }
  else for (let i = 0; i < m.rows; i++) { v[i * m.cols + a] = m.v[i * m.cols + b]; v[i * m.cols + b] = m.v[i * m.cols + a]; }
  return [matrix(m.rows, m.cols, v)];
};
node("Maths/Matrix/Swap Columns", "4cebcaf7-9a6a-435b-8f8f-95a62bacb0f2", "SwapC", [["M", "Matrix", MX], ["A", "Column A", "integer"], ["B", "Column B", "integer"]], [["M", "Matrix", MX]], swapped(false));
node("Maths/Matrix/Swap Rows", "8600a3fc-30f0-4df6-b126-aaa79ece5bfe", "SwapR", [["M", "Matrix", MX], ["A", "Row A", "integer"], ["B", "Row B", "integer"]], [["M", "Matrix", MX]], swapped(true));
/* Display Matrix: Grasshopper draws the matrix as a grid on its own face; here it gives it as text, a line a row (a Panel shows it so) */
node("Maths/Matrix/Display Matrix", "b6d27aa4-a61f-4d08-b76e-1105fef0e9e4", "Matrix", [["M", "Matrix", MX, { access: "tree", optional: true }]], [["T", "Text", "text"]],
  ([t]) => [t ? t.with(Array.from(t.values, (m) => (isA(m, MX) ? said(m) : m === null || m === undefined ? null : String(m))), 1) : null], "tree");

/* ---------- Maths / Time ----------
   Grasshopper marks a time it made from a date alone with one tick, from a time of day alone with two (they show in its answers). */
const TM = "time", NOW = new Date();
const atDay = (y, m, d) => {
  if (!(y >= 1 && y <= 9999)) throw new Error("Year numbers must range from 1 to 9999");
  if (!(m >= 1 && m <= 12)) throw new Error("Month numbers must range from 1 to 12");
  if (m === 2 && d === 29 && !leap(y)) throw new Error(y + " is not a leap year.");
  if (!(d >= 1 && d <= monthDays(y, m))) throw new Error("Day numbers must range from 1 to " + monthDays(y, m));
  return BigInt(dayOf(y, m, d)) * TD;
};
node("Maths/Time/Construct Date", "0c2f0932-5ddc-4ece-bd84-a3a059d3df7a", "Date",
  [["Y", "Year", "integer", { value: NOW.getFullYear() }], ["M", "Month", "integer", { value: NOW.getMonth() + 1 }], ["D", "Day", "integer", { value: NOW.getDate() }],
   ["h", "Hour", "integer", { value: 12 }], ["m", "Minute", "integer", { value: 0 }], ["s", "Second", "integer", { value: 0 }]], [["D", "Date", TM]],
  ([y, mo, d, h, mi, s]) => {
    const day = atDay(y, mo, d);
    if (!(h >= 0 && h <= 23)) throw new Error("Hour numbers must range from 0 to 23");
    if (!(mi >= 0 && mi <= 59)) throw new Error("Minute numbers must range from 0 to 59");
    if (!(s >= 0 && s <= 59)) throw new Error("Second numbers must range from 0 to 59");
    return [time(day + BigInt(((h * 60 + mi) * 60 + s) * TS))];
  });
node("Maths/Time/Construct Exotic Date", "e5ff52c5-40df-4f43-ac3b-d2418d05ae32", "DateEx", [["Y", "Year", "integer"], ["M", "Month", "integer"], ["D", "Day", "integer"]], [["T", "Time", TM]],
  ([y, m, d]) => [time(atDay(y, m, d) + 1n)]);                     // the Gregorian calendar: Grasshopper's other calendars are a menu not carried
node("Maths/Time/Construct Smooth Time", "f151b0b9-cef8-4809-96fc-9b14f1c3a7b9", "SmTime",
  [["D", "Days", "number", { value: 0 }], ["H", "Hours", "number", { value: 0 }], ["M", "Minutes", "number", { value: 0 }], ["S", "Seconds", "number", { value: 0 }]], [["T", "Time", TM]],
  ([d, h, m, s]) => {                                               // whole seconds
    const all = Math.trunc(d * 86400 + h * 3600 + m * 60 + s);
    if (all < 0) throw new Error("The days, hours, minutes and seconds must add up to a positive time");
    return [time(BigInt(all) * BigInt(TS) + 2n)];
  });
node("Maths/Time/Construct Time", "595aded2-8916-402d-87a3-a825244bbe3d", "Time",
  [["H", "Hour", "integer", { value: NOW.getHours() }], ["M", "Minute", "integer", { value: NOW.getMinutes() }], ["S", "Second", "integer", { value: 0 }]], [["T", "Time", TM]],
  ([h, m, s]) => [time(BigInt(Math.max(0, (h * 60 + m) * 60 + s)) * BigInt(TS) + 2n)]);
node("Maths/Time/Deconstruct Date", "d5e28df8-495b-4892-bca8-60748743d955", "DDate", [["D", "Date", TM]],
  [["Y", "Year", "integer"], ["M", "Month", "integer"], ["D", "Day", "integer"], ["h", "Hour", "integer"], ["m", "Minute", "integer"], ["s", "Second", "integer"]],
  ([t]) => { need(t, TM, "time"); const s = Math.floor(t.tick / TS); return [...dateOf(t.day), Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60]; });
node("Maths/Time/Combine Date & Time", "31534405-6573-4be6-8bf8-262e55847a3a", "CDate", [["D", "Date", TM], ["T", "Time", TM]], [["R", "Result", TM]],
  ([d, t]) => [time(BigInt(need(d, TM, "date").day) * TD + BigInt(Math.floor(need(t, TM, "time").tick / 10000) * 10000))]);     // the time of day to the millisecond
node("Maths/Time/Date Range", "38a4e722-ad5a-4229-a170-e27ae1345538", "RDate", [["A", "Time A", TM], ["B", "Time B", TM], ["N", "Count", "integer", { value: 10 }]],
  [["R", "Range", TM, OUTLIST]], ([a, b, n]) => {
    const A = ticksOf(need(a, TM, "time")), span = Number(ticksOf(need(b, TM, "time")) - A), c = Math.max(2, n), out = [];
    for (let k = 0; k < c; k++) out.push(time(A + BigInt(Math.round(span * k / (c - 1)))));
    return [out];
  });
node("Maths/Time/Interpolate Date", "4083802b-3dd9-4b13-9756-bf5441213e70", "IntDate", [["A", "Date A", TM], ["B", "Date B", TM], ["t", "Interpolation", "number", { value: 0 }]],
  [["D", "Date", TM]], ([a, b, t]) => {                            // in doubles, as .NET adds the ticks: a few ticks off far apart, as Grasshopper is
    const A = ticksOf(need(a, TM, "time")), B = ticksOf(need(b, TM, "time"));
    return [time(BigInt(Math.trunc(Number(A) + Number(B - A) * t)))];
  });

/* ---------- Maths / Util: complex numbers ---------- */
const CX = "complex";
node("Maths/Util/Create Complex", "63d12974-2915-4ccf-ac26-5d566c3bac92", "Complex", [["R", "Real", "number", { value: 0 }], ["i", "Imaginary", "number", { value: 0 }]],
  [["C", "Complex", CX]], ([r, i]) => [complex(r, i)]);
node("Maths/Util/Complex Components", "1f384257-b26b-4160-a6d3-1dcd89b64acd", "Complex", [["C", "Complex", CX]], [["R", "Real", "number"], ["i", "Imaginary", "number"]],
  ([c]) => { need(c, CX, "complex number"); return [c.re, c.im]; });
node("Maths/Util/Complex Argument", "be715e4c-d6d8-447b-a9c3-6fea700d0b83", "Arg", [["C", "Complex", CX]], [["A", "Argument", "number"]], ([c]) => [Math.atan2(need(c, CX, "complex number").im, c.re)]);
node("Maths/Util/Complex Conjugate", "7d2a6064-51f0-45b2-adc4-f417b30dcd15", "z*", [["C", "Complex", CX]], [["C", "Conjugate", CX]], ([c]) => [complex(need(c, CX, "complex number").re, -c.im)]);
node("Maths/Util/Complex Modulus", "88fb33f9-f467-452b-a0e3-44bdb78a9b06", "CMod", [["C", "Complex", CX]], [["M", "Modulus", "number"]],
  ([c]) => [Math.sqrt(need(c, CX, "complex number").re ** 2 + c.im ** 2)]);   // not hypot: past 1e154 Grasshopper's is infinite too

/* ---------- Sets / Tree: Path Mapper ----------
   Its mappings as text, a line each: "{A;B}(i) -> {B}(i)". A source names each number of a path (a number there names it
   too: it does not pick) and, in brackets, an item's index; a path of another length is not mapped. A target works each
   number out of those names (+ - * / \ for whole division, % and brackets); with an index the item goes to that place in
   its branch (what was there before is replaced, places between are nothing), without one it comes after the others.
   Every mapping is applied to every branch. */
function expr(text) {
  const tok = String(text).match(/\d+(?:\.\d+)?|[A-Za-z_][A-Za-z0-9_]*|[-+*/\\%()]/g) || [];
  let at = 0;
  const peek = () => tok[at], next = () => tok[at++];
  const atom = () => {
    const t = next();
    if (t === "(") { const v = sum(); if (next() !== ")") throw new Error("A bracket is not closed in " + text); return v; }
    if (t === "-") { const v = atom(); return (e) => -v(e); }
    if (t === "+") return atom();
    if (/^\d/.test(t)) { const x = +t; return () => x; }
    if (t && /^[A-Za-z_]/.test(t)) return (e) => { if (!(t in e)) throw new Error("Path Mapper does not know " + t); return e[t]; };
    throw new Error("Path Mapper cannot read " + text);
  };
  const prod = () => {
    let v = atom();
    while (["*", "/", "\\", "%"].includes(peek())) {
      const op = next(), a = v, b = atom();
      v = op === "*" ? (e) => a(e) * b(e) : op === "/" ? (e) => a(e) / b(e) : op === "\\" ? (e) => Math.trunc(a(e) / b(e)) : (e) => a(e) % b(e);
    }
    return v;
  };
  const sum = () => { let v = prod(); while (peek() === "+" || peek() === "-") { const op = next(), a = v, b = prod(); v = op === "+" ? (e) => a(e) + b(e) : (e) => a(e) - b(e); } return v; };
  const f = sum();
  if (at < tok.length) throw new Error("Path Mapper cannot read " + text);
  return (e) => even(f(e));
}
/** Rounded to the nearest whole number, a half to the even one (.NET's Math.Round). */
export const even = (x) => { const r = Math.round(x); return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r; };
/** "{A;B}(i)" -> { parts: ["A", "B"], index: "i" } (source) or { parts: [f, f], index: f } (target). */
function mask(text, target) {
  const g = /^\s*\{([^}]*)\}\s*(?:\(([^)]*(?:\([^)]*\)[^)]*)*)\))?\s*$/.exec(text);
  if (!g) throw new Error("Path Mapper cannot read " + text);
  const parts = g[1].split(";").map((s) => s.trim());
  return target ? { parts: parts.map(expr), index: g[2] !== undefined ? expr(g[2]) : null } : { parts, index: g[2] !== undefined ? g[2].trim() : null };
}
export function mappings(text) {
  return String(text || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
    const [a, b] = l.split(/->|→|=>/);
    if (b === undefined) throw new Error("A mapping reads \"{A;B} -> {B}\": " + l);
    return { from: mask(a, false), to: mask(b, true) };
  });
}
export function pathMap(t, maps) {
  const out = new Map(), put = (p) => { const k = pathText(p); if (!out.has(k)) out.set(k, [p, []]); return out.get(k)[1]; };
  for (let b = 0; b < t.branches; b++) {
    const p = t.path(b), a = t.shape.offsets[b], z = t.shape.offsets[b + 1];
    for (const { from, to } of maps) {
      if (from.parts.length !== p.length) continue;
      const env = {};
      from.parts.forEach((n, k) => { env[n] = p[k]; });
      for (let j = a; j < z; j++) {
        if (from.index) env[from.index] = j - a;
        const ids = put(to.parts.map((f) => f(env)));
        if (to.index) { const at = to.index(env); if (at < 0) continue; while (ids.length <= at) ids.push(-1); ids[at] = j; } else ids.push(j);
      }
      if (z === a && !to.index && !from.index) put(to.parts.map((f) => f(env)));
    }
  }
  return pick(t, [...out.values()]);
}
define({ id: "sets.path_mapper", guid: "f9b89a46-bc5d-4f7a-9a6f-134f93ac3af9", name: "Path Mapper", nick: "Path Mapper", tab: "Sets", panel: "Tree",
  tip: "Perform lexical operations on data trees. Its mappings, a line each: {A;B}(i) -> {B}(i)", form: "tree",
  inputs: [{ nick: "D", name: "Data", access: "tree", optional: true }], outputs: [{ nick: "D", name: "Data" }],
  run: ([t], node) => { if (!t) return [null]; const maps = mappings(node.params && node.params.text); return [maps.length ? pathMap(t, maps) : t]; } });

/* ---------- Display / Colour: CMYK, L*ab, LCH, XYZ (Rhino's own: sRGB under D65, the XYZ held between 0 and 1) ---------- */
const byte = (x) => Math.max(0, Math.min(255, even(x)));
const gamma = (c) => (c > 0.0031308 ? 1.055 * Math.pow(c, 1 / 2.4) - 0.055 : 12.92 * c);
const fromXYZ = (x, y, z) => {
  [x, y, z] = [x, y, z].map((v) => Math.max(0, Math.min(1, v)));
  return [[3.2404542, -1.5371385, -0.4985314], [-0.969266, 1.8760108, 0.041556], [0.0556434, -0.2040259, 1.0572252]].map((r) => byte(255 * gamma(r[0] * x + r[1] * y + r[2] * z)));
};
const lab = (l, a, b) => {                                          // l, a, b from 0 to 1 as Grasshopper takes them: L* 0 to 100, a* and b* a hundred times
  const L = 100 * Math.max(0, Math.min(1, l)), fy = (L + 16) / 116, fx = fy + 100 * a / 500, fz = fy - 100 * b / 200;
  const f = (t) => (t * t * t > 0.008856 ? t * t * t : (t - 16 / 116) / 7.787);
  return fromXYZ(f(fx) * 0.95047, f(fy), f(fz) * 1.08883);
};
gh("Display/Colour/Colour CMYK", { form: E, run: ([c, m, y, k]) => [[byte(255 * (1 - c) * (1 - k)), byte(255 * (1 - m) * (1 - k)), byte(255 * (1 - y) * (1 - k)), 255]] });
gh("Display/Colour/Colour L*ab", { form: E, run: ([al, l, a, b]) => [[...lab(l, a, b), byte(255 * al)]] });
gh("Display/Colour/Colour LCH", { form: E, run: ([al, l, c, h]) => [[...lab(l, c * Math.cos(2 * Math.PI * h), c * Math.sin(2 * Math.PI * h)), byte(255 * al)]] });
gh("Display/Colour/Colour XYZ", { form: E, run: ([al, x, y, z]) => [[...fromXYZ(x, y, z), byte(255 * al)]] });

/* ---------- Transform / Affine: Box, Rectangle and Triangle Mapping ---------- */
const frameOf = (b) => { const x = X(b), y = Y(b); return { o: O(b), ax: [x, y, cross(x, y)], t0: [b[9], b[11], b[13]], size: [b[10] - b[9], b[12] - b[11], b[14] - b[13]] }; };
/** The affine map that takes box s onto box t, each of its axes stretched from one to the other. */
export function boxMap(s, t) {
  const S = frameOf(s), T = frameOf(t), m = I4(), r = S.size.map((w, k) => T.size[k] / w);
  if (r.some((x) => !Number.isFinite(x))) throw new Error("The source has no size along an axis");
  let tr = T.o;
  for (let k = 0; k < 3; k++) tr = add(tr, mul(T.ax[k], T.t0[k] - (dot(S.ax[k], S.o) + S.t0[k]) * r[k]));
  for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) { let v = 0; for (let k = 0; k < 3; k++) v += r[k] * T.ax[k][i] * S.ax[k][j]; m[4 * i + j] = v; } m[4 * i + 3] = tr[i]; }
  return m;
}
/** A rectangle from a curve as Grasshopper reads one: four corners, the first at its plane's origin, x along the first side. */
function rectangle(c) {
  const p = c instanceof Paths ? pts(c) : null;
  if (!p || p.length !== 5 || !closed(c)) throw new Error("Data conversion failed from Curve to Rectangle");
  const u = sub(p[1], p[0]), v = sub(p[3], p[0]), w = len(u), h = len(v);
  if (!(w > 0 && h > 0) || Math.abs(dot(u, v)) > 1e-6 * w * h || len(sub(add(p[0], add(u, v)), p[2])) > 1e-6 * (w + h)) throw new Error("Data conversion failed from Curve to Rectangle");
  const x = unit(u), n = unit(cross(u, v));
  return [...p[0], ...x, ...cross(n, x), 0, w, 0, h, 0, 1];
}
function triangle(c) {
  const p = c instanceof Paths ? pts(c) : null;
  if (!p || p.length < 3) throw new Error("A triangle is needed");
  const e1 = sub(p[1], p[0]), e2 = sub(p[2], p[0]), n = cross(e1, e2);
  if (!(len(n) > 0)) throw new Error("The triangle has no area");
  return [p[0], e1, e2, unit(n)];
}
const inv3 = (a, b, c) => {                                         // the inverse of the matrix with columns a, b, c: rows
  const d = dot(a, cross(b, c));
  return [mul(cross(b, c), 1 / d), mul(cross(c, a), 1 / d), mul(cross(a, b), 1 / d)];
};
export function triangleMap(s, t) {
  const [s0, e1, e2, ns] = triangle(s), [t0, f1, f2, nt] = triangle(t), rows = inv3(e1, e2, ns), m = I4();
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m[4 * i + j] = f1[i] * rows[0][j] + f2[i] * rows[1][j] + nt[i] * rows[2][j];
  for (let i = 0; i < 3; i++) m[4 * i + 3] = t0[i] - (m[4 * i] * s0[0] + m[4 * i + 1] * s0[1] + m[4 * i + 2] * s0[2]);
  return m;
}
const mapped = (key, matrixOf) => gh(key, { form: E, out: { X: { type: "transform" } },
  run: ([g, s, t]) => { const m = matrixOf(s, t); return [through(g, m), m]; } });
mapped("Transform/Affine/Box Mapping", (s, t) => boxMap(s, t));
mapped("Transform/Affine/Rectangle Mapping", (s, t) => boxMap(rectangle(s), rectangle(t)));
mapped("Transform/Affine/Triangle Mapping", triangleMap);

/* ---------- Transform / Array: Box Array, Curve Array ---------- */
gh("Transform/Array/Box Array", { form: E, out: { X: { type: "transform" } }, run: ([g, b, nx, ny, nz]) => {
  const F = frameOf(b), ms = [], c = [nx, ny, nz], step = F.size.map((w, a) => w * Math.sign(c[a]));     // a count under nought: as many the other way
  for (let k = 0; k < Math.abs(nz); k++) for (let j = 0; j < Math.abs(ny); j++) for (let i = 0; i < Math.abs(nx); i++)
    ms.push(shift(add(add(mul(F.ax[0], i * step[0]), mul(F.ax[1], j * step[1])), mul(F.ax[2], k * step[2]))));
  return [ms.map((m) => through(g, m)), ms];
} });
/* Curve Array: the curve divided by length (a closed one into N equal parts, an open one N - 1), each copy turned with a
   frame carried along it: at the start the tangent and Perp(tangent) × tangent; then that side kept square to the
   tangent, and where a corner lies between two places the frame is carried by two reflections (Wang's rotation minimising frame). */
function along(c, n) {
  const P = pts(c), shut = closed(c), L = [0];
  for (let i = 1; i < P.length; i++) L.push(L[i - 1] + len(sub(P[i], P[i - 1])));
  const total = L[L.length - 1], out = [];
  for (let k = 0; k < n; k++) {
    const s = n === 1 ? 0 : shut ? total * k / n : total * k / (n - 1);
    let i = 1;
    while (i < P.length - 1 && L[i] < s - 1e-9) i++;
    const d = L[i] - L[i - 1], f = d > 0 ? (s - L[i - 1]) / d : 0;
    out.push({ s, p: add(P[i - 1], mul(sub(P[i], P[i - 1]), f)), t: unit(sub(P[i], P[i - 1])) });
  }
  return { at: out, corners: L.slice(1, -1) };
}
const perpU = (v) => unit(X(planeN([0, 0, 0], v)));
const reflect = (v, n, c) => sub(v, mul(n, 2 * dot(n, v) / c));
export function curveFrames(c, n) {
  const { at, corners } = along(c, n), frames = [];
  let u = null, prev = null;
  for (const s of at) {
    if (!u) u = unit(cross(perpU(s.t), s.t));
    else if (corners.some((l) => l > prev.s + 1e-9 && l < s.s - 1e-9)) {
      const v1 = sub(s.p, prev.p), c1 = dot(v1, v1);
      let tL = prev.t, uL = u;
      if (c1 > 1e-18) { tL = reflect(tL, v1, c1); uL = reflect(uL, v1, c1); }
      const v2 = sub(s.t, tL), c2 = dot(v2, v2);
      u = c2 > 1e-18 ? reflect(uL, v2, c2) : uL;
    } else {
      const q = sub(u, mul(s.t, dot(u, s.t)));
      if (len(q) > 1e-9) u = unit(q); else { u = perpU(s.t); if (dot(u, prev.t) < 0) u = mul(u, -1); }
    }
    frames.push({ p: s.p, f: [s.t, u, cross(s.t, u)] });
    prev = s;
  }
  return frames;
}
gh("Transform/Array/Curve Array", { form: E, out: { X: { type: "transform" } }, run: ([g, c, n]) => {
  if (!(c instanceof Paths) || c.points < 2) throw new Error("A curve is needed");
  const fr = curveFrames(c, Math.max(0, n)), ms = fr.map(({ p, f }) => {
    const m = I4(), f0 = fr[0].f;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { let v = 0; for (let a = 0; a < 3; a++) v += f[a][i] * f0[a][j]; m[4 * i + j] = v; }
    const q = fr[0].p;
    for (let i = 0; i < 3; i++) m[4 * i + 3] = p[i] - (m[4 * i] * q[0] + m[4 * i + 1] * q[1] + m[4 * i + 2] * q[2]);
    return m;
  });
  return [ms.map((m) => through(g, m)), ms];
} });

/* ---------- Transform / Util: groups ---------- */
const GR = "group";
const own = (g) => (g instanceof Paths || g === null || typeof g !== "object" || isA(g, GR) || g.kind ? g : Array.from(g));     // a point's numbers copied: the column's view moves on
node("Transform/Util/Group", "874eebe7-835b-4f4f-9811-97e031c41597", "Group", [["G", "Geometry", undefined, LIST]], [["G", "Group", GR]],
  ([g]) => [group((g || []).filter((x) => x !== null && x !== undefined).map(own))]);
node("Transform/Util/Merge Group", "15204c6d-bba8-403d-9e8f-6660ab8e0df5", "GMerge", [["A", "Group A", GR], ["B", "Group B", GR]], [["G", "Group", GR]],
  ([a, b]) => [group([...need(a, GR, "group").items, ...need(b, GR, "group").items])]);
node("Transform/Util/Named Group", "19e1c6e9-6823-4c37-a222-db06efbd998b", "Group",
  [["G", "Group", GR, OPT], ["G", "Geometry", undefined, { access: "list", optional: true }], ["N", "Name", "text", OPT]].map((p, k) => (k === 1 ? ["G2", ...p.slice(1)] : p)),
  [["G", "Group", GR], ["G2", "Geometry", undefined, { tree: true, last: true }], ["N", "Name", "text"]],      // its geometry a branch a run: {0} -> {0;0}
  ([g, geo, name]) => {                                             // geometry given: the group holds that instead
    const some = (geo || []).filter((x) => x !== null && x !== undefined).map(own), items = some.length || !isA(g, GR) ? some : g.items.slice();
    const nm = name !== undefined && name !== null ? String(name) : g && g.name;
    return [group(items, nm), [items], nm === undefined ? null : nm];
  });
node("Transform/Util/Split Group", "fd03419e-e1cc-4603-8a57-6dfa56ed5dec", "GSplit", [["G", "Group", GR], ["I", "Indices", "integer", LIST], ["W", "Wrap", "boolean", { value: false }]],
  [["A", "Group A", GR], ["B", "Group B", GR]], ([g, ids, wrap]) => {
    const n = need(g, GR, "group").items.length, take = new Set();
    for (const i of ids || []) { const k = wrap && n ? ((i % n) + n) % n : i; if (k >= 0 && k < n) take.add(k); }
    return [group(g.items.filter((_, k) => take.has(k)), g.name), group(g.items.filter((_, k) => !take.has(k)), g.name)];
  });
node("Transform/Util/Ungroup", "a45f59c8-11c1-4ea7-9e10-847061b80d75", "Ungroup", [["G", "Group", GR]], [["G", "Geometry", undefined, OUTLIST]], ([g]) => [need(g, GR, "group").items.slice()]);

/* ---------- Vector / Plane: Plane Fit, Align Planes ---------- */
/** The symmetric 3 × 3 matrix's eigen vectors (Jacobi), with their values. */
function eigen(A) {
  const mm = (P, Q) => P.map((r) => [0, 1, 2].map((j) => r[0] * Q[0][j] + r[1] * Q[1][j] + r[2] * Q[2][j]));
  let a = A.map((r) => r.slice()), v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let it = 0; it < 60; it++) {
    let p = 0, q = 1;
    for (const [i, j] of [[0, 2], [1, 2]]) if (Math.abs(a[i][j]) > Math.abs(a[p][q])) { p = i; q = j; }
    if (Math.abs(a[p][q]) < 1e-300) break;
    const th = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = (th >= 0 ? 1 : -1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
    const J = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    J[p][p] = c; J[q][q] = c; J[p][q] = s; J[q][p] = -s;
    a = mm(mm(J[0].map((_, i) => J.map((r) => r[i])), a), J); v = mm(v, J);
  }
  return [0, 1, 2].map((k) => ({ value: a[k][k], vector: [v[0][k], v[1][k], v[2][k]] }));
}
gh("Vector/Plane/Plane Fit", { form: E, run: ([P]) => {
  const ps = (P || []).filter((p) => p && p.length === 3 && p.every(Number.isFinite));
  if (ps.length === 1) return [plane(Array.from(ps[0]), [1, 0, 0], [0, 1, 0]), null];
  if (ps.length < 3) return [[0, 0, 0, 1, 0, 0, 0, 1, 0], 0];      // "Plane could not be fitted": the world's XY
  const c = [0, 1, 2].map((k) => ps.reduce((s, p) => s + p[k], 0) / ps.length), C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const p of ps) { const d = sub(p, c); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i][j] += d[i] * d[j]; }
  const e = eigen(C).reduce((a, b) => (b.value < a.value - 1e-12 * Math.max(1, Math.abs(a.value)) ? b : a)), n = unit(e.vector);
  return [planeN(mul(n, dot(c, n)), n), Math.max(...ps.map((p) => Math.abs(dot(sub(p, c), n))))];
} });
/* Align Planes: each plane turned about its own normal so its x follows the one before (the master first, if given):
   the x before laid onto the plane, reversed where the normals face apart; where the normals are square to each other
   within a degree (Rhino's IsPerpendicularTo), or that x stands on the plane, the frame before is carried over by the
   least rotation. The normals do not change. */
const SQUARE = Math.sin(Math.PI / 180);
function alignTo(pl, before) {
  const n = Z(pl), nb = unit(Z(before)), xb = X(before), d = dot(unit(n), nb), q = sub(xb, mul(unit(n), dot(xb, unit(n))));
  let x;
  if (Math.abs(d) > SQUARE && len(q) > 1e-9) x = mul(unit(q), d < 0 ? -1 : 1);
  else {
    const k = cross(nb, unit(n)), s = len(k);
    if (s < 1e-12) return pl;
    const ax = mul(k, 1 / s), c = Math.max(-1, Math.min(1, dot(nb, unit(n)))), a = Math.atan2(s, c);
    x = add(add(mul(xb, Math.cos(a)), mul(cross(ax, xb), Math.sin(a))), mul(ax, dot(ax, xb) * (1 - Math.cos(a))));
    x = unit(sub(x, mul(unit(n), dot(x, unit(n)))));
  }
  return plane(O(pl), x, cross(unit(n), x));
}
gh("Vector/Plane/Align Planes", { form: E, out: { P: { tree: true, last: true } }, run: ([P, M]) => {      // a branch a run, {0} -> {0;0}, master or none
  const out = [];
  let before = M && M.length === 9 ? Array.from(M) : null;
  for (const p of P || []) { if (!p) { out.push(null); continue; } const a = before ? alignTo(Array.from(p), before) : Array.from(p); out.push(a); before = a; }
  return [[out]];
} });
