/* motus > Shape > Carve, Rooms, Camera Rooms (nodes/shape.js): volumes made from the movement. */
import test from "node:test";
import assert from "node:assert/strict";
import * as MS from "../../groundtrack/desktop_web/graph/core/mesh.js";
import { carve, rooms, roomMeshes, passageMeshes, cameraRoom } from "../../groundtrack/desktop_web/graph/nodes/shape.js";

const segs = (pts, r) => {                                            // a polyline as capsules point to point, radius r
  const A = [], B = [], R = [];
  for (let k = 0; k + 1 < pts.length; k++) { A.push(...pts[k]); B.push(...pts[k + 1]); R.push(r); }
  return { A: Float64Array.from(A), B: Float64Array.from(B), R: Float64Array.from(R) };
};

test("carve: a block 0-6 m over a straight path at 3 m, a tunnel of radius 1.5 through it", () => {
  const s = segs([[-20, 0, 3], [-10, 0, 3], [0, 0, 3], [10, 0, 3], [20, 0, 3]], 1.5);
  const full = carve(s.A, s.B, new Float64Array(s.R.length), null, { E: 5, K: 0, V: 0.25, top: 6, edge: 0 });
  const cut = carve(s.A, s.B, s.R, null, { E: 5, K: 0, V: 0.25, top: 6, edge: 0 });
  assert.ok(MS.closed(full) && MS.closed(cut), "closed");
  const vf = MS.volume(full).volume, vc = MS.volume(cut).volume, tunnel = Math.PI * 1.5 * 1.5 * 40;
  assert.ok(vf > 0 && vc > 0, "outwards");
  assert.ok(Math.abs(vf - vc - tunnel) / tunnel < 0.08, `the tunnel takes ${(vf - vc).toFixed(1)} m3 for ${tunnel.toFixed(1)}`);
  const b = MS.bounds(full);
  assert.ok(Math.abs(b[2]) < 0.1 && Math.abs(b[5] - 6) < 0.1, "from 0 to 6 m: " + b[2] + " " + b[5]);
});

test("carve: the envelope round a path, cut flat, sliced, the channel walls in the path's colour", () => {
  const s = segs([[-15, 0, 0], [0, 0, 0], [15, 0, 0]], 1);
  const C = Uint8Array.of(255, 0, 0, 255, 0, 0);
  const m = carve(s.A, s.B, s.R, C, { E: 4, K: 1, V: 0.3 });
  assert.ok(MS.closed(m), "closed");
  let red = 0, plaster = 0;
  for (let i = 0; i < m.colour.length; i += 3) { if (m.colour[i] === 255 && m.colour[i + 1] === 0) red++; else if (m.colour[i] === 224) plaster++; }
  assert.ok(red > 100 && plaster > 100, `channel ${red}, mass ${plaster}`);
  const top = MS.bounds(carve(s.A, s.B, s.R, null, { E: 4, K: 1, V: 0.3, cut: 2 }))[5];
  assert.ok(top <= 2.01 && top > 1.8, "cut at 2 m: " + top);
  const sl = carve(s.A, s.B, new Float64Array(2), null, { E: 4, K: 0, V: 0.1, slices: [2, 0.4, 0] });
  const zs = new Set(); for (let i = 2; i < sl.P.length; i += 3) zs.add(Math.round(sl.P[i] * 10) / 10);
  assert.ok(zs.has(0) && zs.has(-0.4) && zs.has(2) && zs.has(1.6) && !zs.has(1), "plates 0.4 thick under 0, 2, -2 ...");
});

test("rooms: two places where a path slows, a fast stretch between: two rooms, one link, a deck", () => {
  const P = [], speed = [];
  const add = (x, y, z, v) => { P.push(x, y, z); speed.push(v); };
  for (let k = 0; k < 40; k++) add(Math.cos(k / 3) * 3, Math.sin(k / 3) * 2, 1, 4);           // lingering round 0, 0
  for (let x = 6; x < 54; x += 2) add(x, 0, 1, 60);                                            // fast on
  for (let k = 0; k < 40; k++) add(60 + Math.cos(k / 3) * 4, Math.sin(k / 3) * 3, 1, 5);      // lingering round 60, 0
  const out = rooms(Float32Array.from(P), [0, P.length / 3], 1, Float64Array.from(speed), { slow: 15, cell: 3, keep: 0.5, most: 10, margin: 1, minH: 3 });
  assert.equal(out.rooms.length, 2);
  assert.deepEqual(out.links.map((l) => l[2]), [1]);
  const xs = out.rooms.map((r) => r.c[0]).sort((a, b) => a - b);
  assert.ok(Math.abs(xs[0]) < 1.5 && Math.abs(xs[1] - 60) < 1.5, "centres " + xs);
  for (const r of out.rooms) assert.ok(r.z[1] - r.z[0] >= 3 - 1e-9, "at least 3 m high");
  const box = roomMeshes(out.rooms, "solid", 0.3), open = roomMeshes(out.rooms, "open", 0.3), deck = passageMeshes(out.rooms, out.links, 1.2, 0.3);
  assert.equal(MS.vertices(box), 2 * 24);
  assert.equal(MS.vertices(open), 2 * 6 * 24);
  assert.equal(MS.vertices(deck), 24);
  assert.ok(MS.volume(box).volume > 0 && MS.volume(deck).volume > 0, "outwards");
});

test("camera room: a camera looking at points 20-30 m away: a closed pyramid, far wall where most of them are, in their colour", () => {
  const P = [], col = [], js = [];
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 600; k++) { const d = 20 + 10 * rnd(), a = (rnd() - 0.5) * 0.6, e = (rnd() - 0.5) * 0.3; P.push(d * Math.cos(a), d * Math.sin(a), 5 + d * e); col.push(0, 200, 0); js.push(k); }
  const at = [0, 0, 5], m = cameraRoom(Float32Array.from(P), js, at, Uint8Array.from(col), { nu: 6, nv: 3, reach: 0.9, smooth: 1, near: 0 });
  assert.ok(MS.closed(MS.welded(m, 1e-4)), "closed");
  assert.ok(MS.volume(m).volume > 0, "outwards");
  const b = MS.bounds(m);
  assert.ok(b[0] <= 1e-6 && b[3] > 24 && b[3] < 31, "from the camera to about 28 m: " + b[0] + " " + b[3]);
  let green = 0; for (let i = 0; i < m.colour.length; i += 3) if (m.colour[i + 1] === 200) green++;
  assert.equal(green, 7 * 4, "the far wall's corners in the colour seen");
  const t = cameraRoom(Float32Array.from(P), js, at, null, { nu: 4, nv: 2, reach: 0.5, smooth: 0, near: 8, floor: 3 });
  assert.ok(MS.closed(MS.welded(t, 1e-4)) && MS.volume(t).volume > 0, "truncated: closed, outwards");
  assert.ok(MS.bounds(t)[2] >= 3 - 1e-6, "not below the floor");
});

test("carve, engraved: a path 10 m up laid flat into a block 0-3 m: a half-round groove along its plan", () => {
  const s = segs([[-20, 0, 10], [0, 0, 10], [20, 0, 10]], 1);
  const full = carve(s.A, s.B, new Float64Array(2), null, { E: 5, K: 0, V: 0.2, top: 3, edge: 0, engrave: 0 });
  const cut = carve(s.A, s.B, s.R, null, { E: 5, K: 0, V: 0.2, top: 3, edge: 0, engrave: 0 });
  assert.ok(MS.closed(cut), "closed");
  const groove = Math.PI * 0.5 * 40, d = MS.volume(full).volume - MS.volume(cut).volume;
  assert.ok(Math.abs(d - groove) / groove < 0.1, `the groove takes ${d.toFixed(1)} m3 for ${groove.toFixed(1)}`);
});

test("camera room: one cell, smoothed: a clean truncated pyramid (no smoothing over missing neighbours)", () => {
  const P = Float32Array.of(20, -3, 3, 20, 3, 3, 25, -3, 7, 25, 3, 7, 22, 0, 5), js = [0, 1, 2, 3, 4];
  const m = cameraRoom(P, js, [0, 0, 5], null, { nu: 1, nv: 1, reach: 0.85, smooth: 2, near: 3 });
  assert.ok(Array.from(m.P).every(Number.isFinite), "all finite");
  assert.ok(MS.closed(MS.welded(m, 1e-4)) && MS.volume(m).volume > 0, "closed, outwards");
});

import { anamorphRays, anamorphPlanes, anamorphPanels } from "../../groundtrack/desktop_web/graph/nodes/shape.js";

test("anamorph, rays: every ribbon lies on the sight rays from the eye (edge-on there), D m long", () => {
  const P = Float32Array.of(10, 5, 2, 20, 8, 3, 30, 4, 6), eye = [0, 0, 1.5];
  const m = anamorphRays(P, [0, 3], 1, eye, Float64Array.of(4, 4, 4), 0.25, null);
  assert.equal(MS.vertices(m), 6);
  assert.equal(MS.triangles(m), 4);
  for (let j = 0; j < 3; j++) {
    const a = [0, 1, 2].map((c) => m.P[6 * j + c] - eye[c]), b = [0, 1, 2].map((c) => m.P[6 * j + 3 + c] - eye[c]), p = [0, 1, 2].map((c) => P[3 * j + c] - eye[c]);
    const cr = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    assert.ok(Math.hypot(...cr) < 1e-3 * Math.hypot(...a) * Math.hypot(...b), "on one ray");
    assert.ok(Math.abs(Math.hypot(...b) - Math.hypot(...a) - 4) < 1e-4, "4 m long");
    assert.ok(Math.abs(Math.hypot(...p) - Math.hypot(...a) - 1) < 1e-4, "a quarter in front");
  }
});

test("anamorph, planes: each point slid along its ray onto the nearest plane, the path broken where it changes plane", () => {
  const eye = [0, 0, 0], target = [100, 0, 0];
  const P = Float32Array.of(10, 1, 1, 12, 2, 1, 50, 3, 2, 52, 4, 2, 90, 5, 3, 95, 6, 3);
  const out = anamorphPlanes(P, [0, 6], 1, eye, target, 2);
  assert.equal(out.depths.length, 2);
  for (let j = 0; j < 6; j++) {
    const q = [out.P[3 * j], out.P[3 * j + 1], out.P[3 * j + 2]], p = [P[3 * j], P[3 * j + 1], P[3 * j + 2]];
    assert.ok(out.depths.some((d) => Math.abs(q[0] - d) < 1e-3), "on a plane: " + q[0]);
    assert.ok(Math.abs(q[1] / q[0] - p[1] / p[0]) < 1e-5 && Math.abs(q[2] / q[0] - p[2] / p[0]) < 1e-5, "the same ray");
  }
  assert.equal(Array.from(out.cut).reduce((s, v) => s + v, 0), 1, "one break");
  const panels = anamorphPanels(eye, out.frame, out.depths, out.panels, 0.2);
  assert.equal(MS.vertices(panels), 2 * 24);
});

test("anamorph, frames: a plane's board as four bars round its edge", () => {
  const fr = { axis: [1, 0, 0], right: [0, -1, 0], up: [0, 0, 1] };
  const m = anamorphPanels([0, 0, 0], fr, [50], [[-10, 10, -5, 5]], 0, 0.5);
  assert.equal(MS.vertices(m), 4 * 24);
  const b = MS.bounds(m);
  assert.ok(Math.abs(b[1] + 10) < 1e-4 && Math.abs(b[4] - 10) < 1e-4 && Math.abs(b[5] - 5) < 1e-4, "the rectangle's extent");
});
