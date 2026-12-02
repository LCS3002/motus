/* motus · Nodes: expressions, in Grasshopper's syntax: sin(x) * 2, {x, y, z}, if(a > b, a, b), speed * 0.5,
   kind == solid. A text is parsed into a tree and that tree is worked out over whole columns at once: every
   step is one loop over all points, so an expression on 100 000 points is a handful of loops, not 100 000
   calls. No eval and no generated code: only the operations listed here can run.

   Values while it works: a number (one, or a column), a vector (three of those), a name column (codes and
   their words: kind, class, camera ...), a word (solid, person: a name the data does not know is a word to
   compare with), a text.
   Names (plans/node_editor/00_README.md, "Expressions"): x (the incoming value), the data of the path by
   their words, index, along (0-1), distance (m), length (m), points; short forms t, i, u, len. pi, e.
   Not asked of Grasshopper yet: its full function list and the exact spelling of each. */
import { distances, lengths } from "./paths.js";
import { setEvaluator, numberText } from "./types.js";

/* ---------- reading ---------- */
const OPS = ["<=", ">=", "==", "!=", "<>", "&&", "||", "+", "-", "*", "/", "^", "%", "\\", "<", ">", "=", "!", "(", ")", "{", "}", ",", "&", "."];
function tokens(text) {
  const out = [];
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (/\s/.test(c)) { i++; continue; }
    let m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(text.slice(i));
    if (m) { out.push({ t: "num", v: Number(m[0]), at: i }); i += m[0].length; continue; }
    if (c === "×") { out.push({ t: "op", v: "*", at: i }); i++; continue; }
    m = /^[A-Za-z_À-￿][\wÀ-￿]*/.exec(text.slice(i));
    if (m) { out.push({ t: "id", v: m[0], at: i }); i += m[0].length; continue; }
    if (c === '"') { const j = text.indexOf('"', i + 1); if (j < 0) throw new Error("a text is not closed"); out.push({ t: "text", v: text.slice(i + 1, j), at: i }); i = j + 1; continue; }
    const op = OPS.find((o) => text.startsWith(o, i));
    if (!op) throw new Error(`"${c}" is not understood`);
    out.push({ t: "op", v: op, at: i }); i += op.length;
  }
  return out;
}
const LEVELS = [["||", "or"], ["&&", "and"], ["==", "=", "!=", "<>", "<", ">", "<=", ">="], ["&"], ["+", "-"], ["*", "/", "%", "\\"]];
/** A text as a tree: { op, a, b } | { num } | { id } | { text } | { call, args } | { vec: [x, y, z] } | { neg } | { not } | { member: 0-2, of }. */
export function parse(text) {
  const ts = tokens(text);
  let p = 0;
  const peek = () => ts[p], is = (v) => ts[p] && (ts[p].t === "op" || ts[p].t === "id") && String(ts[p].v).toLowerCase() === v;
  const need = (v) => { if (!is(v)) throw new Error(`"${v}" is missing`); p++; };
  const list = (close) => { const a = []; if (is(close)) { p++; return a; } for (;;) { a.push(level(0)); if (is(",")) { p++; continue; } need(close); return a; } };
  function level(k) {
    if (k === LEVELS.length) return unary();
    let a = level(k + 1);
    for (;;) {
      const op = LEVELS[k].find(is);
      if (!op) return a;
      p++;
      a = { op: { or: "||", and: "&&", "=": "==", "<>": "!=" }[op] || op, a, b: level(k + 1) };
    }
  }
  function unary() {
    if (is("-")) { p++; return { neg: unary() }; }
    if (is("+")) { p++; return unary(); }
    if (is("!") || is("not")) { p++; return { not: unary() }; }
    let a = primary();
    while (is(".")) {                                               // x.x, x.y, x.z: one coordinate of a point or a vector
      p++;
      const t = peek(), k = t && t.t === "id" ? "xyz".indexOf(t.v.toLowerCase()) : -1;
      if (k < 0 || t.v.length !== 1) throw new Error("after a point comes x, y or z");
      p++; a = { member: k, of: a };
    }
    if (is("^")) { p++; return { op: "^", a, b: unary() }; }
    return a;
  }
  function primary() {
    const t = peek();
    if (!t) throw new Error("the expression stops too early");
    p++;
    if (t.t === "num") return { num: t.v };
    if (t.t === "text") return { text: t.v };
    if (t.t === "id") { if (is("(")) { p++; return { call: t.v.toLowerCase(), args: list(")") }; } return { id: t.v }; }
    if (t.v === "(") { const a = level(0); need(")"); return a; }
    if (t.v === "{") { const a = list("}"); if (a.length < 2 || a.length > 3) throw new Error("a vector is {x, y, z}"); return { vec: [a[0], a[1], a[2] || { num: 0 }] }; }
    throw new Error(`"${t.v}" is not expected here`);
  }
  const tree = level(0);
  if (p < ts.length) throw new Error(`"${ts[p].v}" is not expected here`);
  return tree;
}

/* ---------- working out ---------- */
const N = (v) => ({ k: "n", v });
const col = (x) => typeof x !== "number";
function map1(a, f, n) { if (!col(a)) return f(a); const o = new Float64Array(n); for (let j = 0; j < n; j++) o[j] = f(a[j]); return o; }
function map2(a, b, f, n) {
  const ca = col(a), cb = col(b);
  if (!ca && !cb) return f(a, b);
  const o = new Float64Array(n);
  if (ca && cb) for (let j = 0; j < n; j++) o[j] = f(a[j], b[j]);
  else if (ca) for (let j = 0; j < n; j++) o[j] = f(a[j], b);
  else for (let j = 0; j < n; j++) o[j] = f(a, b[j]);
  return o;
}
// the four that are in every expression: their own loops
function arith(op, a, b, n) {
  const ca = col(a), cb = col(b);
  if (!ca && !cb) return op === "+" ? a + b : op === "-" ? a - b : op === "*" ? a * b : a / b;
  const o = new Float64Array(n);
  if (op === "+") { if (ca && cb) for (let j = 0; j < n; j++) o[j] = a[j] + b[j]; else if (ca) for (let j = 0; j < n; j++) o[j] = a[j] + b; else for (let j = 0; j < n; j++) o[j] = a + b[j]; }
  else if (op === "-") { if (ca && cb) for (let j = 0; j < n; j++) o[j] = a[j] - b[j]; else if (ca) for (let j = 0; j < n; j++) o[j] = a[j] - b; else for (let j = 0; j < n; j++) o[j] = a - b[j]; }
  else if (op === "*") { if (ca && cb) for (let j = 0; j < n; j++) o[j] = a[j] * b[j]; else if (ca) for (let j = 0; j < n; j++) o[j] = a[j] * b; else for (let j = 0; j < n; j++) o[j] = a * b[j]; }
  else { if (ca && cb) for (let j = 0; j < n; j++) o[j] = a[j] / b[j]; else if (ca) for (let j = 0; j < n; j++) o[j] = a[j] / b; else for (let j = 0; j < n; j++) o[j] = a / b[j]; }
  return o;
}
const BIN = Object.assign(Object.create(null), { "^": Math.pow, "%": (a, b) => a % b, "\\": (a, b) => Math.trunc(a / b),      // % as Grasshopper: the sign of the first (-7 % 3 is -1)
  "<": (a, b) => +(a < b), ">": (a, b) => +(a > b), "<=": (a, b) => +(a <= b), ">=": (a, b) => +(a >= b), "==": (a, b) => +(a === b), "!=": (a, b) => +(a !== b),
  "&&": (a, b) => +(a !== 0 && b !== 0), "||": (a, b) => +(a !== 0 || b !== 0) });
const RAD = Math.PI / 180;
const away = (x) => (x < 0 ? -Math.floor(0.5 - x) : Math.floor(x + 0.5));
const F1 = Object.assign(Object.create(null), { sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
  sqrt: Math.sqrt, abs: Math.abs, exp: Math.exp, ln: Math.log, log: Math.log10, log10: Math.log10, floor: Math.floor, ceil: Math.ceil, trunc: Math.trunc, fix: Math.trunc,
  sign: Math.sign, rad: (x) => x * RAD, deg: (x) => x / RAD, sqr: (x) => x * x });
const F2 = Object.assign(Object.create(null), { atan2: Math.atan2, pow: Math.pow, mod: (a, b) => a - b * Math.floor(a / b), min: Math.min, max: Math.max });
const CONST = Object.assign(Object.create(null), { pi: Math.PI, e: Math.E, true: 1, false: 0 });

/** A single value as text, for &: a number as Grasshopper writes it. */
function said(v) {
  if (v.k === "text") return v.s;
  if (v.k === "word") return v.w;
  if (v.k === "n" && !col(v.v)) return numberText(v.v);
  if (v.k === "v" && v.c.every((x) => !col(x))) return "{" + v.c.map(numberText).join(", ") + "}";
  throw new Error("& joins single values");
}
function num(v, what) { if (v.k !== "n") throw new Error(what + " needs numbers"); return v.v; }
function compare(op, a, b, n) {                                     // names against words: by code
  const eq = op === "==";
  if (op !== "==" && op !== "!=") throw new Error("names compare with == and != only");
  const word = (v) => (v.k === "word" ? v.w : v.k === "text" ? v.s : null);
  if (a.k !== "name") { const t = a; a = b; b = t; }
  if (a.k !== "name") { const x = word(a), y = word(b); return N(+((x !== null && x === y) === eq)); }
  const o = new Float64Array(n);
  if (b.k === "name") { for (let j = 0; j < n; j++) o[j] = +((a.names[a.codes[j]] === b.names[b.codes[j]]) === eq); return N(o); }
  const w = word(b);
  if (w === null) throw new Error("a name compares with a word");
  const code = a.names.findIndex((s) => s.toLowerCase() === w.toLowerCase());
  for (let j = 0; j < n; j++) o[j] = +((a.codes[j] === code) === eq);
  return N(o);
}
function work(t, env, n) {
  if (t.num !== undefined) return N(t.num);
  if (t.text !== undefined) return { k: "text", s: t.text };
  if (t.id !== undefined) {
    const v = env(t.id);
    if (v !== undefined) return v;
    const c = CONST[t.id.toLowerCase()];
    return c !== undefined ? N(c) : { k: "word", w: t.id };
  }
  if (t.neg) { const a = work(t.neg, env, n); if (a.k === "v") return { k: "v", c: a.c.map((x) => map1(x, (y) => -y, n)) }; return N(map1(num(a, "-"), (y) => -y, n)); }
  if (t.not) return N(map1(num(work(t.not, env, n), "not"), (y) => +(y === 0), n));
  if (t.vec) return { k: "v", c: t.vec.map((x) => num(work(x, env, n), "a vector")) };
  if (t.of) { const a = work(t.of, env, n); if (a.k !== "v") throw new Error("only a point or a vector has x, y and z"); return N(a.c[t.member]); }
  if (t.op) {
    const a = work(t.a, env, n), b = work(t.b, env, n), op = t.op;
    if (op === "&") return { k: "text", s: said(a) + said(b) };       // joined as text
    if (a.k !== "n" && a.k !== "v" || b.k !== "n" && b.k !== "v") return compare(op, a, b, n);
    if (a.k === "v" || b.k === "v") {                               // vectors: + and - with a vector, * and / with a number
      if (op === "+" || op === "-") { if (a.k !== "v" || b.k !== "v") throw new Error("a vector and a number cannot be added"); return { k: "v", c: a.c.map((x, i) => arith(op, x, b.c[i], n)) }; }
      if (op === "*" && a.k === "v" && b.k === "v") return N(arith("+", arith("+", arith("*", a.c[0], b.c[0], n), arith("*", a.c[1], b.c[1], n), n), arith("*", a.c[2], b.c[2], n), n));
      if (op === "*" || op === "/") { const v = a.k === "v" ? a : b, s = a.k === "v" ? b : a; if (op === "/" && a.k !== "v") throw new Error("a number cannot be divided by a vector"); return { k: "v", c: v.c.map((x) => arith(op, x, s.v, n)) }; }
      throw new Error(`"${op}" does not work on vectors`);
    }
    if (op === "+" || op === "-" || op === "*" || op === "/") return N(arith(op, a.v, b.v, n));
    return N(map2(a.v, b.v, BIN[op], n));
  }
  const f = t.call, args = t.args.map((x) => work(x, env, n));
  if (f === "if") {
    if (args.length !== 3) throw new Error("if(test, then, else)");
    const c = num(args[0], "if"), a = args[1], b = args[2];
    const pick = (x, y) => { if (!col(c)) return c !== 0 ? x : y; const o = new Float64Array(n), cx = col(x), cy = col(y); for (let j = 0; j < n; j++) o[j] = c[j] !== 0 ? (cx ? x[j] : x) : cy ? y[j] : y; return o; };
    if (a.k === "v" && b.k === "v") return { k: "v", c: a.c.map((x, i) => pick(x, b.c[i])) };
    return N(pick(num(a, "if"), num(b, "if")));
  }
  if (f === "length" && args.length === 1 && args[0].k === "v") { const [x, y, z] = args[0].c; return N(map1(arith("+", arith("+", arith("*", x, x, n), arith("*", y, y, n), n), arith("*", z, z, n), n), Math.sqrt, n)); }
  if (f === "round") { const a = num(args[0], f); if (args.length === 1) return N(map1(a, away, n)); return N(map2(a, num(args[1], f), (x, d) => { const m = 10 ** d; return away(x * m) / m; }, n)); }
  if (f === "clamp" && args.length === 3) return N(map2(map2(num(args[0], f), num(args[1], f), Math.max, n), num(args[2], f), Math.min, n));
  if ((f === "min" || f === "max") && args.length > 2) return N(args.map((a) => num(a, f)).reduce((x, y) => map2(x, y, F2[f], n)));
  if (F1[f] && args.length === 1) return N(map1(num(args[0], f), F1[f], n));
  if (F2[f] && args.length === 2) return N(map2(num(args[0], f), num(args[1], f), F2[f], n));
  throw new Error(F1[f] || F2[f] ? `${f}() has the wrong number of values` : `there is no function ${f}()`);
}

function names(t, out = new Set()) {
  if (!t || typeof t !== "object") return out;
  if (t.id !== undefined) out.add(t.id);
  for (const k of ["a", "b", "neg", "not", "of"]) if (t[k]) names(t[k], out);
  for (const x of t.args || t.vec || []) names(x, out);
  return out;
}

const SHORT = Object.assign(Object.create(null), { t: "time", i: "index", u: "along", len: "length" });
/**
 * A text made ready: { text, tree, names, run(env, n) }.
 * run: env is { name: a number | a column of n numbers | { codes, names } (a name column) | [x, y, z] of numbers or columns }
 * or a function of a name; n the number of items. -> { kind: "number", values (Float64Array n) } or
 * { kind: "vector", values (Float32Array 3n) }, or (x & y, single values) { kind: "text", values: [the text] }.
 */
export function compile(text) {
  const tree = parse(text);
  const run = (env, n) => {
    const look = typeof env === "function" ? env : (id) => (Object.hasOwn(env, id) ? env[id] : SHORT[id] && Object.hasOwn(env, SHORT[id]) ? env[SHORT[id]] : undefined);
    const r = work(tree, (id) => {
      const v = look(id);
      if (v === undefined || v === null) return undefined;
      if (typeof v === "number" || ArrayBuffer.isView(v)) return N(v);
      if (typeof v === "string") return { k: "text", s: v };
      if (Array.isArray(v)) return { k: "v", c: v };
      if (v.codes) return { k: "name", codes: v.codes, names: v.names };
      return undefined;
    }, n);
    if (r.k === "n") { if (col(r.v)) return { kind: "number", values: r.v instanceof Float64Array ? r.v : Float64Array.from(r.v) }; return { kind: "number", values: new Float64Array(n).fill(r.v) }; }
    if (r.k === "v") { const o = new Float32Array(3 * n); r.c.forEach((x, c) => { if (col(x)) for (let j = 0; j < n; j++) o[3 * j + c] = x[j]; else for (let j = 0; j < n; j++) o[3 * j + c] = x; }); return { kind: "vector", values: o }; }
    if (r.k === "text" && tree.op === "&") return { kind: "text", values: [r.s] };
    throw new Error("the expression gives no number");
  };
  return Object.freeze({ text, tree, names: names(tree), run });
}

/** The names an expression can use on a batch of paths, each worked out only when asked for. `x`: the incoming value. */
export function pathEnv(b, x = undefined) {
  const memo = new Map();
  const made = {
    index: () => { const o = new Float64Array(b.points); for (let i = 0; i < b.count; i++) for (let j = b.start[i], k = 0; j < b.start[i + 1]; j++) o[j] = k++; return o; },
    distance: () => distances(b),
    along: () => { const d = distances(b), o = new Float64Array(b.points); for (let i = 0; i < b.count; i++) { const L = b.size(i) ? d[b.start[i + 1] - 1] : 0; for (let j = b.start[i]; j < b.start[i + 1]; j++) o[j] = L ? d[j] / L : 0; } return o; },
    length: () => spread(b, lengths(b)),
    points: () => spread(b, Float64Array.from({ length: b.count }, (_, i) => b.size(i))),
    z: () => { const o = new Float64Array(b.points); for (let j = 0; j < b.points; j++) o[j] = b.P[3 * j + 2]; return o; },      // the point's height
  };
  return (id) => {
    if (id === "x") return x;
    const has = (o, k) => Object.hasOwn(o, k);
    const name = has(b.point, id) || has(b.path, id) || has(made, id) ? id : SHORT[id] || id.toLowerCase();
    if (memo.has(name)) return memo.get(name);
    let v;
    const c = has(b.point, name) ? b.point[name] : null, p = has(b.path, name) ? b.path[name] : null;
    if (c) v = c.kind === "name" ? { codes: c.values, names: c.names } : c.values;
    else if (p) v = p.kind === "name" ? { codes: spread(b, p.values), names: p.names } : spread(b, p.values);
    else if (has(made, name)) v = made[name]();
    memo.set(name, v);
    return v;
  };
}
/** A value a path, as a value a point. */
function spread(b, per) { const o = new (per.constructor === Uint8Array || per.constructor === Uint16Array ? per.constructor : Float64Array)(b.points); for (let i = 0; i < b.count; i++) o.fill(per[i], b.start[i], b.start[i + 1]); return o; }

/** An expression on every point of a batch: -> { kind, values } with one item a point. */
export const onPaths = (compiled, b, x) => compiled.run(pathEnv(b, x), b.points);

// text that is plugged into a number is an expression (types.js)
setEvaluator((text) => { try { const r = compile(text).run({}, 1); return r.kind === "number" ? r.values[0] : r.kind === "vector" ? Array.from(r.values) : undefined; } catch { return undefined; } });
