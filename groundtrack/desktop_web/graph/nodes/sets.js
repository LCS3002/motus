/* motus · Nodes: Grasshopper's Sets tab (List, Sequence, Sets, Text; the Tree panel is in trees.js). Ports from
   Grasshopper (ports.js); every node is checked against Grasshopper's own answers (tests/graph/nodes.test.mjs).
   A list here is an array of items: numbers, texts, a point's three numbers, a curve (a batch of one path). */
import { gh, NUM, INT, BOOL, TEXT } from "./kit.js";
import { Paths } from "../core/paths.js";
import { numberText } from "../core/types.js";

const E = "each";
const wrapAt = (i, n) => ((i % n) + n) % n;
/** What makes two items the same item (Grasshopper compares numbers within 1e-10, texts as they are). */
const keyOf = (v) => (v instanceof Paths ? "c" + Array.from(v.P).join(",") : typeof v === "object" && v !== null ? "v" + Array.from(v).join(",") : typeof v === "number" ? "n" + Math.round(v * 1e10) / 1e10 : typeof v + ":" + v);
const A = (l) => (l ? Array.from(l) : []);

/* ---------- List ---------- */
gh("Sets/List/List Length", { form: E, run: ([l]) => [l.length] });
gh("Sets/List/Reverse List", { form: E, run: ([l]) => [A(l).reverse()] });
gh("Sets/List/Item Index", { form: E, run: ([l, i]) => { const k = keyOf(i); return [A(l).findIndex((v) => keyOf(v) === k)]; } });
gh("Sets/List/Shift List", { form: E, run: ([l, s, w]) => {
  const a = A(l), n = a.length;
  if (!n) return [[]];
  if (w) { const k = wrapAt(s, n); return [a.slice(k).concat(a.slice(0, k))]; }
  return [s >= 0 ? a.slice(s) : a.slice(0, Math.max(0, n + s))];
} });
gh("Sets/List/Split List", { form: E, run: ([l, i]) => { const a = A(l), k = Math.min(Math.max(i, 0), a.length); return [a.slice(0, k), a.slice(k)]; } });
gh("Sets/List/Sub List", { form: E, run: ([l, d, w]) => {
  const a = A(l), n = a.length, lo = Math.round(Math.min(d[0], d[1])), hi = Math.round(Math.max(d[0], d[1])), out = [], idx = [];
  for (let i = lo; i <= hi; i++) { if (!w && (i < 0 || i >= n)) continue; if (!n) break; const k = w ? wrapAt(i, n) : i; out.push(a[k]); idx.push(k); }
  return [out, idx];
} });
gh("Sets/List/Sort List", { form: E, out: { A: {} }, run: ([k, a]) => {
  const order = Array.from(k, (_, i) => i).sort((x, y) => k[x] - k[y] || x - y);
  return [order.map((i) => k[i]), a && a.length === k.length ? order.map((i) => a[i]) : []];      // values of another length: the keys alone
} });
gh("Sets/List/Partition List", { form: E, out: { C: { tree: true } }, run: ([l, s]) => {
  const a = A(l), out = [];
  for (let at = 0, k = 0; at < a.length; k++) { const n = Math.max(1, s[k % s.length]); out.push(a.slice(at, at + n)); at += n; }
  return [out];
} });
gh("Sets/List/Dispatch", { form: E, run: ([l, p]) => { const a = [], b = []; A(l).forEach((v, i) => (p[i % p.length] ? a : b).push(v)); return [a, b]; } });
gh("Sets/List/Insert Items", { form: E, run: ([l, items, at, w]) => {      // an index past the end: the list grows to it, with nothing between
  const a = A(l), idx = A(at).slice(0, items ? items.length : 0);
  if (!w) { if (idx.some((i) => i < 0)) throw new Error("Insertion index is negative"); for (const i of idx) while (a.length < i) a.push(null); }
  const n = a.length, before = Array.from({ length: n + 1 }, () => []);
  idx.forEach((i, k) => before[w ? wrapAt(i, n + 1) : i].push(items[k]));
  const out = [];
  for (let i = 0; i <= n; i++) { out.push(...before[i]); if (i < n) out.push(a[i]); }
  return [out];
} });
gh("Sets/List/Replace Items", { form: E, run: ([l, items, at, w]) => {
  const a = A(l), n = a.length;
  A(at).forEach((i, k) => {
    if (!items || !items.length) return;
    let j = i;
    if (w && n) j = wrapAt(i, n); else if (j < 0 || j >= n) throw new Error("Index too high, it must already exist within the original list");
    a[j] = items[Math.min(k, items.length - 1)];
  });
  return [a];
} });
gh("Sets/List/Pick'n'Choose", { form: E, run: ([p, ...ins]) => { const out = []; A(p).forEach((s, k) => { const l = ins[s]; if (l && k < l.length) out.push(l[k]); }); return [out]; } });
gh("Sets/List/Weave", { form: E, run: ([p, ...ins]) => {
  const at = ins.map(() => 0), out = [], left = () => ins.some((l, s) => l && at[s] < l.length);
  for (let k = 0; left() && k < 1e7; k++) { const s = p[k % p.length], l = ins[s]; if (l && at[s] < l.length) out.push(l[at[s]++]); else if (l) at[s]++; if (!p.some((q) => ins[q] && at[q] < ins[q].length)) break; }
  return [out];
} });
gh("Sets/List/Sift Pattern", { form: E, run: ([l, p]) => { const a = A(l); return [0, 1].map((s) => a.map((v, i) => (p[i % p.length] === s ? v : null))); } });
gh("Sets/List/Replace Nulls", { form: E, run: ([l, r]) => { let n = 0; const a = A(l).map((v) => (v === null || (typeof v === "number" && Number.isNaN(v)) ? (r[Math.min(n++, r.length - 1)]) : v)); return [a, n]; } });
gh("Sets/List/Longest List", { form: E, run: ([a, b]) => { const n = Math.max(a.length, b.length), f = (l) => Array.from({ length: n }, (_, i) => l[Math.min(i, l.length - 1)]); return [f(a), f(b)]; } });
gh("Sets/List/Shortest List", { form: E, run: ([a, b]) => { const n = Math.min(a.length, b.length); return [A(a).slice(0, n), A(b).slice(0, n)]; } });
gh("Sets/List/Cross Reference", { form: E, run: ([a, b]) => { const x = [], y = []; for (const q of A(b)) for (const p of A(a)) { x.push(p); y.push(q); } return [x, y]; } });
gh("Sets/List/Combine Data", { form: E, run: (ins) => { const i = ins.findIndex((v) => v !== undefined && v !== null && !(typeof v === "number" && Number.isNaN(v))); return [i < 0 ? null : ins[i], i]; } });

/* ---------- Sequence ---------- */
gh("Sets/Sequence/Cull Pattern", { form: E, run: ([l, p]) => [A(l).filter((_, i) => p[i % p.length])] });
gh("Sets/Sequence/Cull Nth", { form: E, run: ([l, n]) => { if (n < 1) throw new Error("Cull frequency must be a positive integer"); return [A(l).filter((_, i) => (i + 1) % n !== 0)]; } });
gh("Sets/Sequence/Cull Index", { form: E, run: ([l, idx, w]) => {
  const a = A(l), n = a.length, gone = new Set();
  for (const i of idx) { if (w && n) gone.add(wrapAt(i, n)); else if (i >= 0 && i < n) gone.add(i); }
  return [a.filter((_, i) => !gone.has(i))];
} });
gh("Sets/Sequence/Range", { form: E, run: ([d, n]) => [n < 1 ? [d[0]] : Array.from({ length: n + 1 }, (_, i) => d[0] + (d[1] - d[0]) * i / n)] });
gh("Sets/Sequence/Fibonacci", { form: E, run: ([a, b, n]) => { const s = []; for (let i = 0; i < n + 2; i++) s.push(i === 0 ? a : i === 1 ? b : s[i - 1] + s[i - 2]); return [s]; } });
gh("Sets/Sequence/Duplicate Data", { form: E, run: ([d, n, o]) => {
  const a = A(d), out = [];
  if (o) for (let k = 0; k < n; k++) out.push(...a); else for (const v of a) for (let k = 0; k < n; k++) out.push(v);      // Order: the list again and again
  return [out];
} });
gh("Sets/Sequence/Repeat Data", { form: E, run: ([d, n]) => { const a = A(d); return [a.length ? Array.from({ length: Math.max(0, n) }, (_, i) => a[i % a.length]) : []]; } });
gh("Sets/Sequence/Stack Data", { form: E, run: ([d, s]) => { const out = []; A(d).forEach((v, i) => { for (let k = 0, n = s[i % s.length]; k < n; k++) out.push(v); }); return [out]; } });
gh("Sets/Sequence/Char Sequence", { form: E, run: ([c, pool, f]) => {
  const n = pool.length, out = [];
  for (let i = 0; i < c; i++) { let s = "", k = i; do { s = pool[k % n] + s; k = Math.floor(k / n) - 1; } while (k >= 0); out.push(f === undefined ? s : String(f).replace("{0}", s)); }
  return [out];
} });

/* .NET's System.Random, as Grasshopper seeds it: the same numbers for a seed */
export class DotNetRandom {
  constructor(seed) {
    const MBIG = 2147483647, a = new Int32Array(56);
    let mj = 161803398 - (seed === -2147483648 ? MBIG : Math.abs(seed | 0)), mk = 1;
    a[55] = mj;
    for (let i = 1; i < 55; i++) { const ii = (21 * i) % 55; a[ii] = mk; mk = mj - mk; if (mk < 0) mk += MBIG; mj = a[ii]; }
    for (let k = 1; k < 5; k++) for (let i = 1; i < 56; i++) { let v = a[i] - a[1 + (i + 30) % 55]; if (v < 0) v += MBIG; a[i] = v; }
    this.a = a; this.i = 0; this.p = 21;
  }
  sample() {
    const a = this.a;
    if (++this.i >= 56) this.i = 1;
    if (++this.p >= 56) this.p = 1;
    let v = a[this.i] - a[this.p];
    if (v === 2147483647) v--;
    if (v < 0) v += 2147483647;
    a[this.i] = v;
    return v;
  }
  next() { return this.sample() * (1 / 2147483647); }                   // 0 <= x < 1
  int(max) { return Math.floor(this.next() * max); }
}
gh("Sets/Sequence/Random", { form: E, out: { R: NUM }, run: ([d, n, s]) => { const r = new DotNetRandom(s); return [Array.from({ length: Math.max(0, n) }, () => d[0] + (d[1] - d[0]) * r.next())]; } });

/* ---------- Sets ---------- */
const uniq = (l) => { const seen = new Map(), out = [], map = []; for (const v of A(l)) { const k = keyOf(v); if (!seen.has(k)) { seen.set(k, out.length); out.push(v); } map.push(seen.get(k)); } return [out, map]; };
const keys = (l) => new Set(A(l).map(keyOf));
gh("Sets/Sets/Create Set", { form: E, run: ([l]) => uniq(l) });
gh("Sets/Sets/Set Union", { form: E, run: (ls) => [uniq(ls.filter(Boolean).flatMap(A))[0]] });
gh("Sets/Sets/Set Intersection", { form: E, run: (ls) => { const [a, ...rest] = ls.filter(Boolean), ks = rest.map(keys); return [uniq(a)[0].filter((v) => ks.every((k) => k.has(keyOf(v))))]; } });
gh("Sets/Sets/Set Difference", { form: E, run: ([a, b]) => { const k = keys(b); return [uniq(a)[0].filter((v) => !k.has(keyOf(v)))]; } });
gh("Sets/Sets/Set Difference (S)", { form: E, run: ([a, b]) => { const ka = keys(a), kb = keys(b); return [uniq(a)[0].filter((v) => !kb.has(keyOf(v))).concat(uniq(b)[0].filter((v) => !ka.has(keyOf(v))))]; } });
gh("Sets/Sets/Set Majority", { form: E, run: ([a, b, c]) => { const ks = [keys(a), keys(b), keys(c)]; return [uniq([...A(a), ...A(b), ...A(c)])[0].filter((v) => ks.filter((k) => k.has(keyOf(v))).length >= 2)]; } });
gh("Sets/Sets/Disjoint", { form: E, run: ([a, b]) => { const k = keys(b); return [A(a).some((v) => k.has(keyOf(v))) ? 0 : 1]; } });
gh("Sets/Sets/SubSet", { form: E, run: ([a, b]) => { const k = keys(a); return [A(b).every((v) => k.has(keyOf(v))) ? 1 : 0]; } });
gh("Sets/Sets/Member Index", { form: E, run: ([s, m]) => { const k = keyOf(m), idx = []; A(s).forEach((v, i) => { if (keyOf(v) === k) idx.push(i); }); return [idx, idx.length]; } });
gh("Sets/Sets/Replace Members", { form: E, run: ([s, f, r]) => { const at = new Map(A(f).map((v, i) => [keyOf(v), i])); return [A(s).map((v) => { const i = at.get(keyOf(v)); return i === undefined || !r || i >= r.length ? v : r[i]; })]; } });
gh("Sets/Sets/Delete Consecutive", { form: E, run: ([s, w]) => {
  const a = A(s), out = a.filter((v, i) => i === 0 || keyOf(v) !== keyOf(a[i - 1]));
  if (w && out.length > 1 && keyOf(out[0]) === keyOf(out[out.length - 1])) out.pop();
  return [out, a.length - out.length];
} });
gh("Sets/Sets/Carthesian Product", { form: E, out: { P: { tree: true } }, run: ([a, b]) => {      // as Grasshopper 8 answers: the pairs of two lists of one length
  if (a.length !== b.length) throw new Error("A and B must have the same cardinality");
  return [A(a).map((x, i) => [x, b[i]])];
} });
gh("Sets/Sets/Key/Value Search", { form: E, run: ([k, v, s]) => { const i = A(k).findIndex((x) => keyOf(x) === keyOf(s)); if (i < 0 || i >= v.length) throw new Error("Key not found"); return [v[i]]; } });

/* ---------- Text ---------- */
const S = (v) => (typeof v === "number" ? numberText(v) : String(v));
gh("Sets/Text/Text Length", { form: E, run: ([t]) => [S(t).length] });
gh("Sets/Text/Characters", { form: E, run: ([t]) => { const c = Array.from(S(t)); return [c, c.map((x) => x.codePointAt(0))]; } });
gh("Sets/Text/Concatenate", { form: E, run: (ts) => [ts.filter((t) => t !== undefined).map(S).join("")] });
gh("Sets/Text/Text Join", { form: E, run: ([t, j]) => [A(t).map(S).join(j === undefined ? "" : S(j))] });
gh("Sets/Text/Text Split", { form: E, run: ([t, c]) => { const set = new Set(Array.from(S(c))), out = [""]; for (const ch of S(t)) { if (set.has(ch)) out.push(""); else out[out.length - 1] += ch; } return [out]; } });
gh("Sets/Text/Text Case", { form: E, run: ([t]) => [S(t).toUpperCase(), S(t).toLowerCase()] });
gh("Sets/Text/Text Fragment", { form: E, run: ([t, i, n]) => { const s = S(t); if (i < 0 || i > s.length) return [""]; return [n === undefined ? s.slice(i) : s.slice(i, i + Math.max(0, n))]; } });
gh("Sets/Text/Text Trim", { form: E, run: ([t, s, e]) => { let x = S(t); if (s) x = x.replace(/^\s+/, ""); if (e) x = x.replace(/\s+$/, ""); return [x]; } });
gh("Sets/Text/Replace Text", { form: E, run: ([t, f, r]) => [f === undefined || f === "" ? S(t) : S(t).split(S(f)).join(r === undefined ? "" : S(r))] });
gh("Sets/Text/Text Distance", { form: E, run: ([a, b, c]) => {
  let x = S(a), y = S(b);
  if (!c) { x = x.toLowerCase(); y = y.toLowerCase(); }
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) { const cur = [i]; for (let j = 1; j <= y.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1)); prev = cur; }
  return [prev[y.length]];
} });
gh("Sets/Text/Sort Text", { form: E, run: ([k, v]) => {
  const ks = A(k).map(S), order = ks.map((_, i) => i).sort((a, b) => ks[a].localeCompare(ks[b], "en", { sensitivity: "variant" }) || a - b);
  return [order.map((i) => ks[i]), v && v.length === ks.length ? order.map((i) => v[i]) : []];
} });
