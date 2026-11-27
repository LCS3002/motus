/* motus · Nodes: the engine as the page's model (ui/graph.js) takes it: core/ and nodes/, without anything that
   draws. ui/engine.js adds Live's drawing parts for the view and hands it to the page; the tests load this file
   in node (tests/graph/page.test.mjs). */
import { Solver } from "../core/solver.js";
import * as registry from "../core/registry.js";
import * as doc from "../core/doc.js";
import { Paths, distances, lengths } from "../core/paths.js";
import { Tree, Shape, pathText } from "../core/tree.js";
import { numberText } from "../core/types.js";
import { Receiver } from "../core/carry.js";
import { PORTS } from "../nodes/ports.js";
import "../nodes/index.js";
import { setPass, passFromPage } from "../nodes/motus.js";
import { GRADIENTS, gradientAt, GRAPHS, graphAt, listItems, hexColour, SHOWN } from "../nodes/params.js";

export const engine = { Solver, registry, doc, Paths, Tree, Shape, distances, lengths, pathText, numberText, setPass, passFromPage, Receiver,
  /** The widgets' own tables (nodes/params.js): the gradients and graphs by name, a Value List's items, the previews. */
  widgets: { gradients: Object.keys(GRADIENTS), gradientAt, graphs: Object.keys(GRAPHS), graphAt, listItems, hexColour, shown: SHOWN },
  /** Grasshopper's own id of a node, by its key in nodes/ports.js ("Tab/Panel/Name", the second of two: "... #2"). */
  guidOf: (key) => (PORTS[key] ? PORTS[key].guid : null),
  /** The solver as a worker (core/worker.js), where the page can have one. */
  worker: () => new Worker(new URL("../core/worker.js", import.meta.url), { type: "module" }) };
