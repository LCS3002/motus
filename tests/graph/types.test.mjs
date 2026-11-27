// types.js against what Grasshopper answered (tests/gh_parity/fixtures/types*.json).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { convert, convertList, converts, failure, round, numberText, FAIL } from "../../groundtrack/desktop_web/graph/core/types.js";

const book = (n) => JSON.parse(readFileSync(new URL(`../gh_parity/fixtures/${n}.json`, import.meta.url), "utf8")).cases;
const CASES = Object.fromEntries(book("types").map((c) => [c.name, c]));
const given = (c, k = 0) => ({ type: c.inputs[k].type, items: c.inputs[k].tree["{0}"] });
const out = (c, k = 0) => c.outputs[k].tree[0][1];
const near = (a, b, w) => assert.ok(a === b || Math.abs(a - b) < 1e-6, `${w}: ${a} is not ${b}`);
const LATER = new Set(["2*3"]);                                    // an expression: expr.js

test("integers: rounded, halves away from zero", () => {
  for (const name of ["integer from numbers", "integer from text", "integer from booleans"]) {
    const c = CASES[name], g = given(c, 2);
    g.items.forEach((v, i) => {
      const r = convert(v, g.type, "integer");
      assert.equal(r === FAIL ? 0 : r, c.outputs[0].tree[i][1].length, `${name}: ${v}`);
    });
  }
  const c = book("types2")[3], idx = c.inputs[1].tree["{0}"], got = out(c);
  idx.forEach((v, i) => assert.equal(((round(v) % 10) + 10) % 10, got[i] - 10, "index " + v));
  assert.equal(convertList(["abc"], "text", "integer").message, CASES["integer from text"].messages[0]);
});

test("numbers from text, booleans, integers and points", () => {
  for (const name of ["number from text", "number from booleans", "number from integers", "number from a point"]) {
    const c = CASES[name], g = given(c);
    g.items.forEach((v, i) => {
      if (LATER.has(v)) return;
      const want = out(c)[i], r = convert(v, g.type, "number");
      if (want === null) assert.equal(r, FAIL, `${name}: ${v}`); else near(r, want[0], `${name}: ${v}`);
    });
  }
  assert.equal(failure("text", "number"), CASES["number from text"].messages[0]);
});

test("booleans", () => {
  for (const name of ["boolean from numbers", "boolean from integers", "boolean from text"]) {
    const c = CASES[name], g = given(c);
    g.items.forEach((v, i) => { const want = out(c)[i], r = convert(v, g.type, "boolean"); assert.equal(r === FAIL ? null : !r, want, `${name}: ${v}`); });
  }
});

test("text: numbers as Grasshopper writes them", () => {
  for (const c of [CASES["text from numbers"], CASES["text from integers"], CASES["text from booleans"], CASES["text from points"], book("types2")[0]]) {
    const g = given(c);
    g.items.forEach((v, i) => assert.equal(convert(v, g.type, "text") + "|", out(c)[i], `${c.name}: ${v}`));
  }
  assert.equal(numberText(-0), "0");
  const c = CASES["text length of numbers"];
  given(c).items.forEach((v, i) => assert.equal(numberText(v).length, out(c)[i]));
});

test("points, vectors, domains, colours, planes", () => {
  for (const name of ["point from text", "point from a number"]) {
    const c = CASES[name], g = given(c);
    g.items.forEach((v, i) => {
      const r = convert(v, g.type, "point"), want = [0, 1, 2].map((k) => out(c, k)[i]);
      if (want[0] === null) assert.equal(r, FAIL, `${name}: ${v}`); else assert.deepEqual(r, want, `${name}: ${v}`);
    });
  }
  for (const name of ["vector from a point", "vector from text", "vector from a number"]) {
    const c = CASES[name], g = given(c);
    g.items.forEach((v, i) => { const r = convert(v, g.type, "vector"), want = out(c)[i]; if (want === null) assert.equal(r, FAIL); else near(Math.hypot(...r), want, name); });
  }
  for (const name of ["domain from numbers", "domain from text"]) {
    const c = CASES[name], g = given(c);
    g.items.forEach((v, i) => assert.deepEqual(convert(v, g.type, "domain"), [out(c, 0)[i], out(c, 1)[i]], `${name}: ${v}`));
  }
  for (const name of ["colour from text", "colour from a point", "colour from numbers"]) {
    const c = CASES[name], g = given(c);
    g.items.forEach((v, i) => {
      const r = convert(v, g.type, "colour"), want = [1, 2, 3, 0].map((k) => out(c, k)[i]);
      if (want[0] === null) assert.equal(r, FAIL, `${name}: ${v}`); else assert.deepEqual(r, want.map((x) => Math.round(x * 255)), `${name}: ${v}`);
    });
  }
  const c = CASES["plane from a point"];
  assert.deepEqual(convert(given(c).items[0], "point", "plane"), [...out(c, 0)[0], ...out(c, 1)[0], ...out(c, 2)[0]]);
});

test("what plugs into what", () => {
  assert.ok(converts("integer", "number") && converts("point", "plane") && converts("number", "domain") && converts("text", "colour"));
  assert.ok(!converts("number", "point") && !converts("number", "colour") && !converts("curve", "number"));
});
