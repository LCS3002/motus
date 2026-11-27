/* Wave 2: the mesh itself (core/mesh.js), motus' Shape nodes as meshes (made-up paths), and the nodes that take or give
   a mesh, a box or a surface against Grasshopper's answers (wave2_parity.mjs: how they are compared).
   MOTUS_NODES=<text>: only the nodes whose key holds it; MOTUS_NODES_ALL=1: every failure in full. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { differs } from "./wave2_parity.mjs";

const FIX = new URL("../gh_parity/fixtures/wave2/wave2_shapes.json", import.meta.url), KNOWN_FILE = new URL("../gh_parity/known_wave2.json", import.meta.url);
const KNOWN = existsSync(KNOWN_FILE) ? JSON.parse(readFileSync(KNOWN_FILE, "utf8")) : {}, ONLY = process.env.MOTUS_NODES || "", ALL = !!process.env.MOTUS_NODES_ALL;

test("meshes, boxes and surfaces as Grasshopper answered", () => {
  const book = JSON.parse(readFileSync(FIX, "utf8")), bad = [], stale = [], nodes = new Set(), built = new Set();
  let pass = 0, known = 0;
  for (const c of book.cases) {
    if (c.error || (ONLY && !String(c.key).includes(ONLY))) continue;
    nodes.add(c.key);
    let d;
    try { d = differs(c, ALL); } catch (e) { d = "threw: " + (e.stack || e.message).split("\n").slice(0, 3).join(" | "); }
    if (d === null) continue;
    built.add(c.key);
    if (KNOWN[c.name]) { known++; if (!d) stale.push(c.name); continue; }
    if (d) bad.push(`${c.name}\n      ${d}`); else pass++;
  }
  console.log(`wave 2 shapes: nodes with Grasshopper's answers: ${nodes.size}, built: ${built.size}, cases agreeing: ${pass}, differing: ${bad.length}, known differences: ${known}`);
  const show = ALL ? bad : bad.slice(0, 12);
  assert.ok(!bad.length, `${bad.length} cases differ from Grasshopper:\n  - ${show.join("\n  - ")}${bad.length > show.length ? `\n  … ${bad.length - show.length} more (MOTUS_NODES_ALL=1)` : ""}`);
  assert.ok(!stale.length, "known_wave2.json lists cases that now agree: " + stale.join("; "));
  assert.ok(ONLY || built.size >= 40);
});
