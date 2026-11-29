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
import { setPass, passFromPage, setMore } from "../nodes/motus.js";
import { cloudRecords } from "../nodes/source.js";
import { MARKS } from "../nodes/display.js";
import { GRADIENTS, gradientAt, GRAPHS, graphAt, listItems, hexColour, SHOWN, settle, hsv } from "../nodes/params.js";
import { MARKS2, SCHEMES, palette, legendOf, materialOf, SYMBOLS, PATTERNS } from "../nodes/display2.js";

export const engine = { Solver, registry, doc, Paths, Tree, Shape, distances, lengths, pathText, numberText, setPass, passFromPage, Receiver,
  /** What a node loads when it is placed (nodes/motus.js want): handed over here; a camera's cloud.bin read. */
  setMore, cloudRecords,
  /** The widgets' own tables (nodes/params.js, nodes/display2.js): the gradients and graphs by name, a Value List's items, the previews,
      what Display's nodes write, point and fill in the view, the Colour Wheel's schemes, a Legend's rows, a material. */
  widgets: { gradients: Object.keys(GRADIENTS), gradientAt, graphs: Object.keys(GRAPHS), graphAt, listItems, hexColour, shown: SHOWN, marks: { ...MARKS, ...MARKS2 }, settle,
             schemes: Object.keys(SCHEMES), palette, hsv, legendOf, materialOf, symbols: SYMBOLS, patterns: PATTERNS },
  /** Grasshopper's own id of a node, by its key in nodes/ports.js ("Tab/Panel/Name", the second of two: "... #2"). */
  guidOf: (key) => (PORTS[key] ? PORTS[key].guid : null),
  /** The solver as a worker (core/worker.js), where the page can have one. */
  worker: () => new Worker(new URL("../core/worker.js", import.meta.url), { type: "module" }) };
