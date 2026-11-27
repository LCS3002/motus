/* motus · Nodes: a Grasshopper node from its own ports (ports.js, read from Grasshopper) and a kernel.
   gh("Maths/Operators/Subtraction", { form, run, in: { A: { type: "number" } }, out: { R: { type: "number" } } })
   Only the kernel and what the table cannot say (a port's type where Grasshopper says "Generic Data", a list
   output's type) is written in a node file. Small kernels for the usual shapes are here too. */
import { define, get } from "../core/registry.js";
import { PORTS } from "./ports.js";

const CURVES = { line: "curve", circle: "curve", arc: "curve", rectangle: "curve" }, ANY = { geometry: 1 };
const slug = (s) => s.toLowerCase().replace(/²/g, "2").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

/** Defines the node `key` ("Tab/Panel/Name"). spec: { form, run, in: { nick: { type, access, value, optional } }, out: { nick: { type, list } }, id } */
export function gh(key, spec) {
  const p = PORTS[key];
  if (!p) throw new Error("ports.js has no " + key);
  const [tab, panel, ...rest] = key.split("/"), name = rest.join("/").replace(/ #2$/, "");
  const id = spec.id || slug(tab) + "." + slug(rest.join("/"));
  if (get(id)) return;                                              // one of the first nodes (proof.js) has it
  const over = spec.in || {}, oout = spec.out || {};
  const seen = {}, own = (nick) => { seen[nick] = (seen[nick] || 0) + 1; return seen[nick] > 1 ? nick + seen[nick] : nick; };   // two ports of one letter (Offset Curve's C and C): the second is C2
  const ins = p.in.map((q) => own(q[0]));
  for (const k in seen) delete seen[k];
  const outs = p.out.map((q) => own(q[0]));
  define({ id, guid: p.guid, name, nick: p.nick, tab, panel, form: spec.form, run: spec.run, tip: p.desc,
    inputs: p.in.map(([nick, nm, type, access, optional, value], k) => {
      const o = over[nick] || over[k] || {};
      const port = { nick: ins[k], name: nm, type: ANY[type] ? undefined : CURVES[type] || type || undefined, access: spec.form === "tree" ? "tree" : access, optional: !!optional, ...o };
      if (port.value === undefined && value !== undefined) port.value = value && value.list ? value.list : value;
      return port;
    }),
    outputs: p.out.map(([nick, nm, type, access], k) => ({ nick: outs[k], name: nm, type: ANY[type] ? undefined : CURVES[type] || type || undefined, list: access === "list", ...(oout[nick] || oout[k] || {}) })) });
}

/* ---------- kernels ---------- */
/** One number in, one out, for every item: a `columns` kernel. */
export const unary = (f) => ([a], n) => { const x = a.v, o = new Float64Array(n); for (let j = 0; j < n; j++) o[j] = f(x[j]); return [o]; };
/** Two numbers in, one out; either side may be one item for all. */
export const binary = (f) => ([a, b], n) => {
  const x = a.v, y = b.v, o = new Float64Array(n);
  if (a.one) { const c = x[0]; for (let j = 0; j < n; j++) o[j] = f(c, y[j]); }
  else if (b.one) { const c = y[0]; for (let j = 0; j < n; j++) o[j] = f(x[j], c); }
  else for (let j = 0; j < n; j++) o[j] = f(x[j], y[j]);
  return [o];
};
/** A column's item j as numbers: `at(c, j, stride)` reads where one item stands for all. */
export const at = (c, j) => (c.one ? 0 : j);
/** The number tab's own shorthand for ports. */
export const NUM = { type: "number" }, INT = { type: "integer" }, BOOL = { type: "boolean" }, TEXT = { type: "text" };
export const nums = (...nicks) => Object.fromEntries(nicks.map((k) => [k, NUM]));
