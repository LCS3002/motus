// expr.js: expressions over columns. Synthetic numbers only.
import test from "node:test";
import assert from "node:assert/strict";
import { compile, parse, onPaths } from "../../groundtrack/desktop_web/graph/core/expr.js";
import { convert } from "../../groundtrack/desktop_web/graph/core/types.js";
import { Paths, column } from "../../groundtrack/desktop_web/graph/core/paths.js";

const one = (text, env = {}) => compile(text).run(env, 1).values[0];
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test("numbers, precedence, functions", () => {
  near(one("1 + 2 * 3"), 7); near(one("(1 + 2) * 3"), 9); near(one("2 ^ 3 ^ 2"), 512); near(one("-2 ^ 2"), -4);
  near(one("10 % 4"), 2); near(one("7 \\ 2"), 3); near(one("sin(pi / 2) + cos(0)"), 2); near(one("sqrt(16) + abs(-1)"), 5);
  near(one("min(3, 1, 2)"), 1); near(one("max(3, 1)"), 3); near(one("round(2.5)"), 3); near(one("round(-2.5)"), -3); near(one("round(3.14159, 2)"), 3.14);
  near(one("if(2 > 1, 10, 20)"), 10); near(one("if(2 > 1 and 1 > 2, 10, 20)"), 20); near(one("if(not 0 || 0, 1, 2)"), 1);
  near(one("x × 0.5", { x: 8 }), 4); near(one("clamp(12, 0, 10)"), 10); near(one("1e3 + .5"), 1000.5);
  near(one("length({3, 4, 0})"), 5); near(one("{1, 2, 3} * {1, 1, 1}"), 6);
});

test("what is wrong is said, nothing else runs", () => {
  assert.throws(() => parse("1 +"), /too early/);
  assert.throws(() => parse("(1"), /missing/);
  assert.throws(() => parse("1 $ 2"), /not understood/);
  assert.throws(() => one("nosuch(1)"), /no function/);
  assert.throws(() => one("sin(1, 2)"), /wrong number/);
  assert.throws(() => one("constructor(1)"), /no function/);
  assert.throws(() => one("{1, 2, 3} + 1"), /cannot be added/);
});

test("columns: one loop a step, the result one number an item", () => {
  const x = Float64Array.of(1, 2, 3), r = compile("x * 2 + index").run({ x, index: Float64Array.of(0, 1, 2) }, 3);
  assert.equal(r.kind, "number"); assert.deepEqual(Array.from(r.values), [2, 5, 8]);
  const v = compile("{0, 0, x * 0.5}").run({ x }, 3);
  assert.equal(v.kind, "vector"); assert.deepEqual(Array.from(v.values), [0, 0, 0.5, 0, 0, 1, 0, 0, 1.5]);
  assert.deepEqual(Array.from(compile("7").run({}, 2).values), [7, 7]);
  assert.deepEqual([...compile("speed * 0.5 + sin(t)").names].sort(), ["speed", "t"]);
});

const batch = () => new Paths(Float32Array.of(0, 0, 0, 3, 0, 0, 3, 4, 0, 0, 0, 0, 0, 2, 0), Uint32Array.of(0, 3, 5),
  { speed: column("number", Float32Array.of(1, 2, 4, 10, 20)), time: column("number", Float32Array.of(0, 1, 2, 5, 6)), kind: column("name", Uint8Array.of(0, 1, 0, 0, 0), ["solid", "predicted"]) },
  { class: column("name", Uint8Array.of(0, 1), ["person", "bird"]) });

test("on paths: their data by its words, and index, along, distance, length, points", () => {
  const b = batch(), run = (t) => Array.from(onPaths(compile(t), b).values);
  assert.deepEqual(run("speed * 0.5"), [0.5, 1, 2, 5, 10]);
  assert.deepEqual(run("index"), [0, 1, 2, 0, 1]); assert.deepEqual(run("i"), [0, 1, 2, 0, 1]);
  assert.deepEqual(run("distance"), [0, 3, 7, 0, 2]); assert.deepEqual(run("length"), [7, 7, 7, 2, 2]); assert.deepEqual(run("points"), [3, 3, 3, 2, 2]);
  assert.deepEqual(run("along"), [0, 3 / 7, 1, 0, 1].map((v) => Math.fround(v) && v)); assert.deepEqual(run("t + len"), [7, 8, 9, 7, 8]);
  assert.deepEqual(run("kind == solid"), [1, 0, 1, 1, 1]); assert.deepEqual(run("kind != Solid"), [0, 1, 0, 0, 0]);
  assert.deepEqual(run("if(class == bird, 9, speed)"), [1, 2, 4, 9, 9]);
  assert.deepEqual(run("if(kind == \"predicted\", 0, 1)"), [1, 0, 1, 1, 1]);
  const v = onPaths(compile("{0, 0, speed}"), b); assert.equal(v.values[14], 20);
  assert.deepEqual(Array.from(onPaths(compile("x + speed"), b, 100).values), [101, 102, 104, 110, 120]);
});

test("text plugged into a number is an expression, as in Grasshopper", () => {
  assert.equal(convert("2*3", "text", "number"), 6);
  assert.equal(convert("abc", "text", "number"), undefined);
});

test("fast enough: ten steps on 100 000 points under 8 ms", () => {
  const n = 100000, speed = Float64Array.from({ length: n }, (_, j) => j % 13), time = Float64Array.from({ length: n }, (_, j) => j / 30);
  const c = compile("if(speed > 2, speed * 0.5 + sin(time) * 2, 0) + along * 3 - index / 100");
  const env = { speed, time, along: time, index: time };
  let best = Infinity;
  for (let k = 0; k < 15; k++) { const t = performance.now(); c.run(env, n); best = Math.min(best, performance.now() - t); }
  console.log(`TIMES an expression of ten steps on 100 000 points: ${best.toFixed(2)} ms`);
  assert.ok(best < 8, best.toFixed(2) + " ms");
});

test("as Grasshopper: & joins as text, x.x is a coordinate, % keeps the sign of the first", () => {
  const run = (text, env) => compile(text).run(env || {}, 1);
  assert.deepEqual(run("x & y", { x: "a", y: "b" }), { kind: "text", values: ["ab"] });
  assert.deepEqual(run("x & 1.5 & \"m\"", { x: "h " }).values, ["h 1.5m"]);
  assert.equal(run("x.x + x.z * 10", { x: [1, 2, 3] }).values[0], 31);
  assert.equal(run("{4, 5, 6}.y").values[0], 5);
  assert.throws(() => run("x.x", { x: 2 }), /point or a vector/);
  assert.throws(() => compile("x.w"), /x, y or z/);
  assert.deepEqual([run("-7 % 3").values[0], run("7 % 3").values[0], run("mod(-7, 3)").values[0]], [-1, 1, 2]);
  assert.equal(run("1.5 + .5").values[0], 2);                         // a number's own point is still a number's
});
