/* motus > Shape > Fuse (nodes/shape.js): round shapes along the paths unioned softly into one closed body. */
import test from "node:test";
import assert from "node:assert/strict";
import { Solver } from "../../groundtrack/desktop_web/graph/core/solver.js";
import * as MS from "../../groundtrack/desktop_web/graph/core/mesh.js";

const vol = (m) => MS.volume(m).volume;
/** bounds as { min: [x, y, z], max: [x, y, z] } */
const box = (m) => { const b = MS.bounds(m); return { min: b.slice(0, 3), max: b.slice(3) }; };
import "../../groundtrack/desktop_web/graph/nodes/index.js";
import { setPass, passFromPage } from "../../groundtrack/desktop_web/graph/nodes/motus.js";
import { fuse } from "../../groundtrack/desktop_web/graph/nodes/shape.js";

const ball = (x, y, z) => [x, y, z];

test("fuse: one sphere is a closed body, faces outwards, its volume a sphere's", () => {
  const m = fuse(ball(0, 0, 0), ball(0, 0, 0), Float64Array.of(2), null, 0, 0.2);
  assert.ok(MS.closed(m), "closed");
  const v = vol(m), want = 4 / 3 * Math.PI * 8;
  assert.ok(v > 0, "outwards");
  assert.ok(Math.abs(v - want) / want < 0.06, `volume ${v.toFixed(2)} for ${want.toFixed(2)}`);
  let far = 0;
  for (let i = 0; i < m.P.length; i += 3) far = Math.max(far, Math.abs(Math.hypot(m.P[i], m.P[i + 1], m.P[i + 2]) - 2));
  assert.ok(far < 0.15, "every vertex near the sphere: " + far);
});

test("fuse: two spheres apart stay two; a blend fills between them; a capsule hangs along its direction", () => {
  const A = [0, 0, 0, 3, 0, 0], R = Float64Array.of(1, 1);
  const hard = fuse(A, A, R, null, 0, 0.15), soft = fuse(A, A, R, null, 3, 0.15);
  const two = 2 * 4 / 3 * Math.PI;
  assert.ok(Math.abs(vol(hard) - two) / two < 0.08);
  assert.ok(vol(soft) > vol(hard) * 1.08, "the blend adds a fillet");
  let mid = 0;                                                       // the soft one is joined at x = 1.5
  for (let i = 0; i < soft.P.length; i += 3) if (Math.abs(soft.P[i] - 1.5) < 0.1) mid++;
  assert.ok(mid > 0);
  for (let i = 0; i < hard.P.length; i += 3) assert.ok(Math.abs(hard.P[i] - 1.5) > 0.3, "nothing between the hard ones");
  const cap = fuse([0, 0, 0], [0, 0, -4], Float64Array.of(0.5), null, 0, 0.1), b = box(cap);
  assert.ok(b.min[2] < -4.3 && b.max[2] > 0.3 && b.max[2] < 0.7, JSON.stringify(b));
});

test("fuse: colours from the nearest shape; nothing to fuse: an empty mesh; a grid too fine says so", () => {
  const m = fuse([0, 0, 0, 10, 0, 0], [0, 0, 0, 10, 0, 0], Float64Array.of(1, 1), [255, 0, 0, 0, 0, 255], 0, 0.25);
  for (let v = 0; v < m.P.length / 3; v++) {
    const red = m.colour[3 * v] === 255;
    assert.equal(red, m.P[3 * v] < 5);
  }
  assert.equal(fuse([0, 0, 0], [0, 0, 0], Float64Array.of(0), null, 1, 1).tri.length, 0);
  assert.throws(() => fuse([0, 0, 0], [0, 0, 0], Float64Array.of(3), null, 0, 0.2, 5000), /million cells: make the Voxel bigger/);
});

/* the node on a made-up pass: two straight paths 20 m apart along x, 30 m and 10 m long */
function solve(inputs, more = [], wires = [], high = 0) {
  const n = 41, P = new Float32Array(n * 3), start = Uint32Array.of(0, 31, 41), V = new Float32Array(n), z = new Float32Array(n);
  for (let j = 0; j < n; j++) { const p = j < 31 ? 0 : 1, i = p ? j - 31 : j; P[3 * j] = i; P[3 * j + 1] = p * 20; P[3 * j + 2] = p * high; V[j] = 2 + p * 20; }
  setPass(passFromPage({ n, np: 2, P, start, V, T: z, H: z, K: new Uint8Array(n), C: new Uint8Array(n), F: new Uint8Array(n), S: new Uint8Array(n).fill(100), cam: Uint8Array.of(0, 0), cams: ["A"], kinds: ["solid"], causes: ["none"], duration: 3 }));
  const s = new Solver();
  s.load({ nodes: [{ id: "p", type: "motus.pass", inputs: {}, params: {} }, { id: "f", type: "motus.fuse", inputs, params: {} }, ...more],
    wires: [{ from: ["p", "D"], to: ["f", "C"] }, ...wires] });
  s.solve();
  return s;
}

test("Fuse: the paths' spheres as one body, solid in its shade, coloured by the paths; Smooth Mesh keeps it solid", () => {
  const s = solve({ R: { value: 1.2 }, S: { value: 2 }, K: { value: 1 }, V: { value: 0.4 }, Sh: { value: "colour" } },
    [{ id: "m", type: "mesh.smooth_mesh", inputs: { S: { value: 0.5 }, I: { value: 4 } }, params: {} }], [{ from: ["f", "B"], to: ["m", "M"] }]);
  assert.equal(s.state("f").status, "ok", s.state("f").message);
  const t = s.output("f", "B"), m = t.values[0];
  assert.equal(t.count, 1);
  assert.equal(m.solid, "colour");
  assert.ok(MS.closed(m));
  assert.equal(m.colour.length, m.P.length);
  const b = box(m);
  assert.ok(b.min[0] < -1 && b.max[0] > 30 && b.min[1] < -1 && b.max[1] > 21, JSON.stringify(b));   // both paths, as one mesh
  assert.equal(s.state("m").status, "ok", s.state("m").message);
  assert.equal(s.output("m", "M").values[0].solid, "colour");
});

test("Fuse: radius by an expression, hanging capsules, and what it refuses", () => {
  const fast = solve({ R: { value: 0.1, expr: "speed × x", per_point: true }, V: { value: 0.4 }, K: { value: 0 } });
  const b = box(fast.output("f", "B").values[0]);
  assert.ok(b.max[1] > 22 && b.max[1] < 22.8, "the fast path's spheres 2.2 m: " + b.max[1]);          // speed 22 there
  assert.equal(fast.output("f", "B").values[0].solid, "stone");
  const hang = solve({ R: { value: 0.5 }, D: { value: "-Z" }, H: { value: 3 }, V: { value: 0.3 }, K: { value: 0 } });
  assert.ok(box(hang.output("f", "B").values[0]).min[2] < -3.3);
  for (const [inputs, msg] of [[{ S: { value: 0 } }, /Spacing/], [{ V: { value: 0.01 } }, /Voxel/], [{ K: { value: -1 } }, /Blend/], [{ Sh: { value: "gold" } }, /Shade takes/]]) {
    const st = solve(inputs).state("f");
    assert.equal(st.status, "error"); assert.match(st.message, msg);
  }
});

/* motus > Shape > Slabs: thin boxes along the paths */
function slabs(inputs, high = 0) {
  return solve({}, [{ id: "s", type: "motus.slabs", inputs, params: {} }], [{ from: ["p", "D"], to: ["s", "C"] }], high);
}

test("Slabs: a box every Spacing m, hanging along the Direction, faces outwards; across the path at 90°", () => {
  const s = slabs({ S: { value: 2 }, L: { value: 2 }, H: { value: 1 }, T: { value: 0.1 }, D: { value: "-Z" }, Sh: { value: "plaster" } });
  assert.equal(s.state("s").status, "ok", s.state("s").message);
  const m = s.output("s", "B").values[0];
  assert.equal(m.solid, "plaster");
  assert.equal(m.P.length / 3, 21 * 24);                             // 16 on the 30 m path, 5 on the 9 m one
  assert.ok(Math.abs(vol(m) - 21 * 2 * 1 * 0.1) < 1e-3, "volume " + vol(m));
  const b = box(m);
  assert.ok(Math.abs(b.min[2] + 1) < 1e-5 && Math.abs(b.max[2]) < 1e-5 && Math.abs(b.min[0] + 1) < 1e-5 && Math.abs(b.max[0] - 31) < 1e-5 && Math.abs(b.min[1] + 0.05) < 1e-5, JSON.stringify(b));
  const fin = box(slabs({ S: { value: 2 }, L: { value: 2 }, T: { value: 0.1 }, A: { value: 90 } }).output("s", "B").values[0]);
  assert.ok(Math.abs(fin.min[0] + 0.05) < 1e-5 && Math.abs(fin.min[1] + 1) < 1e-5 && Math.abs(fin.max[2] - 1) < 1e-5, JSON.stringify(fin));
});

test("Slabs: depth from the data, colours from the paths, and what it refuses", () => {
  const s = slabs({ H: { value: 0.1, expr: "speed × x", per_point: true }, Sh: { value: "colour" } });
  const m = s.output("s", "B").values[0], b = box(m);
  assert.ok(Math.abs(b.max[2] - 2.2) < 1e-4, "the fast path's slabs 2.2 m deep: " + b.max[2]);
  assert.equal(m.colour.length, m.P.length);
  for (const [inputs, msg] of [[{ S: { value: 0 } }, /Spacing/], [{ T: { value: 0 } }, /Thickness/], [{ Sh: { value: "gold" } }, /Shade takes/], [{ D: { value: "up" } }, /Direction takes/]]) {
    const st = slabs(inputs).state("s");
    assert.equal(st.status, "error"); assert.match(st.message, msg);
  }
});

test("Slabs: along the normals (left, right, tilted), scaled, spread square to the path, sized by height (z)", () => {
  const body = (inputs, high) => { const s = slabs(inputs, high); assert.equal(s.state("s").status, "ok", s.state("s").message); return s.output("s", "B").values[0]; };
  const left = box(body({ D: { value: "normal" } }));                 // paths along +x: left is +y; the slab lies flat, its thickness up
  assert.ok(Math.abs(left.min[1]) < 1e-5 && Math.abs(left.max[1] - 21) < 1e-5 && Math.abs(left.max[2] - 0.05) < 1e-5, JSON.stringify(left));
  const right = box(body({ D: { value: "-normal" } }));
  assert.ok(Math.abs(right.min[1] + 1) < 1e-5 && Math.abs(right.max[1] - 20) < 1e-5);
  const down = box(body({ D: { value: "normal -1" } }));              // 45° down to the left: 1 m along it is 0.707 across and down, half the thickness 0.035 more
  assert.ok(Math.abs(down.max[1] - (20.7071 + 0.0354)) < 1e-3 && down.min[2] < -0.7, JSON.stringify(down));
  const big = box(body({ D: { value: "-Z" }, K: { value: 2 } }));
  assert.ok(Math.abs(big.min[2] + 2) < 1e-5 && Math.abs(big.min[0] + 2) < 1e-5 && Math.abs(big.min[1] + 0.1) < 1e-5, JSON.stringify(big));
  const sp = body({ D: { value: "-Z" }, N: { value: 3 } }), again = body({ D: { value: "-Z" }, N: { value: 3 } }), other = body({ D: { value: "-Z" }, N: { value: 3 }, Sd: { value: 2 } });
  const b = box(sp);
  assert.ok(b.min[1] >= -3.06 && b.min[1] < -0.5 && b.max[1] > 20.5 && b.max[1] <= 23.06, JSON.stringify(b));
  assert.deepEqual(Array.from(sp.P), Array.from(again.P));            // the same seed, the same scatter
  assert.notDeepEqual(Array.from(sp.P), Array.from(other.P));
  const tall = body({ D: { value: "-Z" }, K: { value: 1, expr: "z × x", per_point: true } }, 2);   // only the path 2 m up has slabs, 2 m deep
  assert.equal(tall.P.length / 3, 5 * 24);
  const t = box(tall);
  assert.ok(Math.abs(t.min[2]) < 1e-5 && Math.abs(t.max[2] - 2) < 1e-5 && t.min[1] > 19, JSON.stringify(t));
  const bend = slabs({ D: { value: "bend" } }).state("s");
  assert.equal(bend.status, "ok");
});

test("Fillet Distance keeps a path's data: the arc's points take the speed from where they lie on the corner's two sides", () => {
  const n = 3, P = Float32Array.of(0, 0, 0, 10, 0, 0, 10, 10, 0), V = Float32Array.of(2, 4, 6), z = new Float32Array(n);   // an L: (0,0) -> (10,0) -> (10,10)
  setPass(passFromPage({ n, np: 1, P, start: Uint32Array.of(0, 3), V, T: z, H: z, K: new Uint8Array(n), C: new Uint8Array(n), F: new Uint8Array(n), S: new Uint8Array(n).fill(100), cam: Uint8Array.of(0), cams: ["A"], kinds: ["solid"], causes: ["none"], duration: 3 }));
  const s = new Solver();
  s.load({ nodes: [{ id: "p", type: "motus.pass", inputs: {}, params: {} }, { id: "f", type: "curve.fillet_distance", inputs: { D: { value: 2 } }, params: {} }],
    wires: [{ from: ["p", "D"], to: ["f", "C"] }] });
  s.solve();
  assert.equal(s.state("f").status, "ok", s.state("f").message);
  const c = s.output("f", "C").values, sp = c.point.speed.values;
  assert.ok(c.points > 4, "the corner became an arc: " + c.points);
  assert.ok(Math.abs(c.P[3] - 8) < 1e-4 && Math.abs(sp[1] - 3.6) < 1e-4, "the arc starts 2 m before the corner, 0.8 of the way: speed 3.6, got " + sp[1]);
  const k = c.points - 2;                                            // the arc's end, 2 m after the corner
  assert.ok(Math.abs(c.P[3 * k + 1] - 2) < 1e-4 && Math.abs(sp[k] - 4.4) < 1e-4, "speed 4.4, got " + sp[k]);
  assert.equal(sp[0], 2); assert.equal(sp[c.points - 1], 6);
});
