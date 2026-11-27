/* motus · Nodes: the node definitions. One entry a node type:
     { id: "maths.addition", guid (Grasshopper's, if it is one of its components), name, nick, tab, panel,
       inputs:  [{ nick, name, type, access: "item" | "list" | "tree", optional, value (its default) }],
       outputs: [{ nick, name, type, list (a list comes out of every run) }],
       form: "columns" | "each" | "tree", run }
   The forms (plans/node_editor/00_README.md, "A node"):
     columns  run(cols, n, node) -> [column per output]. cols[k] = { v, one }: v is input k's n items as one column
              (a typed array with its type's stride, a plain array, or a Paths batch), or, with one: true, a single
              item that every run gets. An input without data: v null. The fast form: one call for all branches.
     each     run(args, node) -> [value per output]: one run at a time; an item input gives an item, a list input its
              branch. The slow form, for odd nodes and for nodes that give a list per run.
     tree     run(trees, node) -> [Tree per output]: whole trees (Graft, Merge, Path Mapper).
   Names, nicknames and ports of Grasshopper's own nodes are its own (plans/node_editor/gh_components.json). */

const byId = new Map(), byGuid = new Map(), byKey = new Map();
const keysOf = (d) => [d.tab + "/" + d.panel + "/" + d.name, d.tab + "/" + d.name];

export function define(def) {
  if (!def.id || !def.run || !["columns", "each", "tree"].includes(def.form)) throw new Error("a node needs an id, a form and a run: " + (def.id || def.name));
  if (byId.has(def.id)) throw new Error("two nodes are called " + def.id);
  const d = Object.freeze({ nick: def.name, tab: "", panel: "", ...def,
    inputs: Object.freeze((def.inputs || []).map((p) => Object.freeze({ access: "item", optional: false, type: "data", name: p.nick, ...p }))),
    outputs: Object.freeze((def.outputs || []).map((p) => Object.freeze({ type: "data", list: false, name: p.nick, ...p }))) });
  byId.set(d.id, d);
  if (d.guid) byGuid.set(d.guid, d);
  for (const k of keysOf(d)) if (!byKey.has(k)) byKey.set(k, d);
  return d;
}
export const get = (id) => byId.get(id) || null;
export const ofGuid = (guid) => byGuid.get(guid) || null;
export const all = () => [...byId.values()];
/** By tab, panel and name, as the catalogue lists it: "Maths/Util/Natural logarithm", "motus/Source/Pass". Two nodes
    of one name in a tab (Natural logarithm under Polynomials and under Util) are told apart by their panel. The short
    form "Tab/Name" is still read (the page's own code, definitions kept before 27 Nov): the first defined of that name.
    Two of Grasshopper's nodes share even their panel (Construct Domain², Fillet): those are told apart by ofGuid. */
export const ofKey = (key) => byKey.get(key) || null;
/** For tests: a registry without what a test defined. */
export function forget(id) { const d = byId.get(id); if (d) { byId.delete(id); if (d.guid && byGuid.get(d.guid) === d) byGuid.delete(d.guid); for (const k of keysOf(d)) if (byKey.get(k) === d) byKey.delete(k); } }
