/* motus · Nodes: Grasshopper's Display tab, what is written and pointed in the view: Text Tag, Text Tag 3D,
   Point List, Point Order, Vector Display, Vector Display Ex.
   Nothing comes out of these nodes. The page reads what came in (ui/graph.js solve) and asks MARKS for what the
   view draws of it (ui/view.js marks): { labels: [{ at: [x, y, z], text, colour?: [r, g, b] 0-255, plane?: the 9
   numbers of a plane, size?: metres, just? }], arrows: [{ a, b, colour? }] }. A label without a plane faces the
   eye at one size on the screen; one with a plane lies in it, `size` metres high (Text Tag 3D).
   Inputs are matched as Grasshopper does it: branch by branch, the longest list, the last item again.
   Not asked of Grasshopper (nothing comes out to record): Text Tag 3D's justification is read as 0-8, a row of
   three (left, centre, right) for top, middle and bottom; Point List's size is not used. Not here: Legend. */
import { gh } from "./kit.js";
import { settle } from "./params.js";

const nothing = () => [], OPT = { optional: true, value: undefined };
/** No more than this many labels or arrows a node: the view makes a small picture a label. */
export const MOST = 400;

/** A tree's branches as lists of items (an item of several numbers as a plain array). */
function rows(t) {
  const out = [];
  if (!t || !t.count) return out;
  for (let b = 0; b < t.branches; b++) {
    const v = t.branch(b), s = t.stride, row = [];
    for (let i = 0; i + s <= v.length; i += s) row.push(s === 1 ? v[i] : Array.from(v.slice(i, i + s)));
    out.push(row);
  }
  return out;
}
/** f(items, index in its branch) for every item of the longest list, branch by branch; an input without data: undefined. */
function each(trees, f) {
  const R = trees.map(rows), nb = Math.max(0, ...R.map((r) => r.length));
  for (let b = 0; b < nb; b++) {
    const row = R.map((r) => (r.length ? r[Math.min(b, r.length - 1)] : [])), n = Math.max(...row.map((r) => r.length));
    for (let i = 0; i < n; i++) f(row.map((r) => (r.length ? r[Math.min(i, r.length - 1)] : undefined)), i);
  }
}
/** An input as the type its port asks for, where it came without one (a Panel's lines); what cannot be read: nothing. */
const as = (t, type) => { try { return settle(t, type); } catch (e) { return null; } };
const ok = (p) => Array.isArray(p) && p[0] === p[0] && p[1] === p[1] && p[2] === p[2];
const rgb = (c) => (Array.isArray(c) && c.length >= 3 && (c[0] || c[1] || c[2]) ? [c[0], c[1], c[2]] : null);      // none, or Grasshopper's own black: the view's white
const words = (t) => (t === null || t === undefined ? "" : String(t));
const made = (labels, arrows) => ({ labels: labels.slice(0, MOST), arrows: arrows.slice(0, MOST), cut: labels.length > MOST || arrows.length > MOST });

gh("Display/Dimensions/Text Tag", { form: "tree", run: nothing, in: { C: OPT } });
gh("Display/Dimensions/Text Tag 3D", { form: "tree", run: nothing, in: { C: OPT } });
gh("Display/Vector/Point List", { form: "tree", run: nothing });
gh("Display/Vector/Point Order", { form: "tree", run: nothing });
gh("Display/Vector/Vector Display", { form: "tree", run: nothing });
gh("Display/Vector/Vector Display Ex", { form: "tree", run: nothing, in: { C: OPT } });

/** What a Display node writes and points in the view, from its inputs (trees, null where nothing came in). */
export const MARKS = {
  "display.text_tag": ([L, T, C]) => {
    const labels = [];
    each([as(L, "point"), T, as(C, "colour")], ([p, t, c]) => { if (ok(p) && words(t)) labels.push({ at: p.slice(0, 3), text: words(t), colour: rgb(c) }); });
    return made(labels, []);
  },
  "display.text_tag_3d": ([L, T, S, C, J]) => {
    const labels = [];
    each([L, T, S, as(C, "colour"), J], ([p, t, s, c, j]) => {
      if (ok(p) && p.length === 9 && words(t)) labels.push({ at: p.slice(0, 3), plane: p, text: words(t), size: s > 0 ? s : 1, colour: rgb(c), just: j === undefined ? 7 : j | 0 });
    });
    return made(labels, []);
  },
  "display.point_list": ([P]) => {
    const labels = [];
    each([as(P, "point")], ([p], i) => { if (ok(p)) labels.push({ at: p, text: String(i), colour: null }); });
    return made(labels, []);
  },
  "display.point_order": ([P]) => {
    const arrows = [];
    for (const row of rows(as(P, "point"))) for (let i = 1; i < row.length; i++) if (ok(row[i - 1]) && ok(row[i])) arrows.push({ a: row[i - 1], b: row[i], colour: null });
    return made([], arrows);
  },
  "display.vector_display": ([A, V]) => MARKS["display.vector_display_ex"]([A, V, null]),
  "display.vector_display_ex": ([P, V, C]) => {
    const arrows = [];
    each([as(P, "point"), as(V, "vector"), as(C, "colour")], ([p, v, c]) => {
      p = ok(p) ? p : [0, 0, 0];                                        // no anchor: from the origin, as Grasshopper
      if (ok(v) && (v[0] || v[1] || v[2])) arrows.push({ a: p, b: [p[0] + v[0], p[1] + v[1], p[2] + v[2]], colour: rgb(c) });
    });
    return made([], arrows);
  },
};
