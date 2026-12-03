/* motus > Shape > Floors (nodes/shape.js): the paths cut at every level, a plate round where they cross. */
import test from "node:test";
import assert from "node:assert/strict";
import * as MS from "../../groundtrack/desktop_web/graph/core/mesh.js";
import { floors } from "../../groundtrack/desktop_web/graph/nodes/shape.js";

test("floors: a path rising 0-10 m gives a closed disc at 3.5 and 7 m, about half the reach wide, T thick", () => {
  const P = Float32Array.of(0, 0, 0, 0.1, 0, 10), out = floors(P, [0, 2], 1, 3.5, 3.5, 4, 0.4, 0.1);
  assert.equal(out.levels, 2);
  assert.ok(MS.closed(out.mesh), "closed");
  const v = MS.volume(out.mesh).volume, r = 4 * Math.sqrt(1 - Math.SQRT1_2), want = 2 * Math.PI * r * r * 0.4;
  assert.ok(v > 0, "outwards");
  assert.ok(Math.abs(v - want) / want < 0.05, `volume ${v.toFixed(3)} for ${want.toFixed(3)}`);
  const b = MS.bounds(out.mesh);
  assert.ok(Math.abs(b[2] - 3.1) < 1e-4 && Math.abs(b[5] - 7) < 1e-4, "from 3.1 to 7 m: " + b[2] + " " + b[5]);
});

test("floors: two crossings near each other merge into one plate, far apart stay two", () => {
  const two = (d) => floors(Float32Array.of(0, 0, 0, 0, 0, 5, d, 0, 0, d, 0, 5), [0, 2, 4], 2, 3, 3, 4, 0.3, 0.1).mesh;
  const parts = (m) => { const p = new Int32Array(m.P.length / 3).map((_, i) => i), f = (i) => (p[i] === i ? i : (p[i] = f(p[i])));
    for (let t = 0; t < m.tri.length; t += 3) { p[f(m.tri[t + 1])] = f(m.tri[t]); p[f(m.tri[t + 2])] = f(m.tri[t]); }
    return new Set(Array.from({ length: m.P.length / 3 }, (_, i) => f(i))).size; };
  assert.equal(parts(two(3)), 1);
  assert.equal(parts(two(10)), 2);
});
