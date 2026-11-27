/* motus · Nodes: motus > Shape as real geometry. What Grasshopper cannot say in one node: a shape along a path
   whose size at every point comes from the path's own data (speed * 0.5, tilt, any expression).
     Walls         Extrude By's walls as meshes: a height at every point, a direction, a base (the path, or a level)
     Pipe By       a tube along a path, its radius at every point; sides, caps (0 open, 1 flat, 2 round)
     Ribbon        a band along a path, its width at every point; flat about a normal, or upright along it
     Scatter Along points on and around a path, so many a metre, a spread across, a seed
     Blend Paths   between two sets of paths: point by point where they are laid out alike, else by the share of the way
   A mesh a path, in the tree of the paths (core/mesh.js). The data stays: every vertex takes the colour of the path
   point it came from (the speed ramp as Live draws it, white where the machine guessed; a "colour" datum first).
   Surfaces and breps are meshes here: there is no NURBS surface kernel.
   The builders work on the batch's columns: no object a point. Grasshopper has no such nodes: tests/graph/wave2.test.mjs. */
import { define } from "../core/registry.js";
import { Tree, Shape } from "../core/tree.js";
import { Paths, blend, distances, interpolate } from "../core/paths.js";
import { onPaths } from "../core/expr.js";
import { RAMP } from "../../live/projection.js";
import * as MS from "../core/mesh.js";

const isPaths = (t) => t && t.values instanceof Paths;
const one = (t, fallback) => (t && t.count ? (t.stride === 1 ? t.values[0] : Array.from(t.values.subarray ? t.values.subarray(0, t.stride) : t.values.slice(0, t.stride))) : fallback);
const paths = (nick, name, more = {}) => ({ nick, name, type: "curve", access: "tree", ...more });
/** An input's number at every point: its expression on the paths' data (x: the number wired in or typed), else that number. */
function perPoint(node, k, b, x, what) {
  const c = node && node.per ? node.per[k] : null;
  if (!c) return new Float64Array(b.points).fill(typeof x === "number" ? x : 0);
  const r = onPaths(c, b, x);
  if (r.kind !== "number") throw new Error(what + " needs a number at every point");
  return r.values;
}

/* ---------- the colour of every path point ---------- */
const LOG_LO = Math.log(1), SPAN = Math.log(40) - LOG_LO;
/** r g b for every point of a batch as the view colours its line, or null when the paths carry nothing to colour by. */
export function pathColours(b) {
  const n = b.points, pt = b.point, packed = pt.colour ? pt.colour.values : null, tone = pt.tone ? pt.tone.values : null, speed = pt.speed ? pt.speed.values : null;
  if (!packed && !tone && !speed) return null;
  const out = new Uint8Array(3 * n), kind = pt.kind, solid = kind ? kind.names.indexOf("solid") : -1, kv = kind ? kind.values : null;
  for (let j = 0; j < n; j++) {
    if (packed) { const c = packed[j]; out[3 * j] = c & 255; out[3 * j + 1] = (c >>> 8) & 255; out[3 * j + 2] = (c >>> 16) & 255; continue; }
    if (kv && kv[j] !== solid) { out[3 * j] = out[3 * j + 1] = out[3 * j + 2] = 255; continue; }
    let i;
    if (tone) i = Math.min(255, Math.max(0, tone[j] | 0));
    else { let x = (Math.log(speed[j] > 1e-6 ? speed[j] : 1e-6) - LOG_LO) / SPAN; x = x > 0 ? (x < 1 ? x : 1) : 0; i = Math.min(255, Math.floor(x * 256)); }
    out[3 * j] = RAMP[3 * i] * 255; out[3 * j + 1] = RAMP[3 * i + 1] * 255; out[3 * j + 2] = RAMP[3 * i + 2] * 255;
  }
  return out;
}
const paint = (col, v, src, j) => { col[3 * v] = src[3 * j]; col[3 * v + 1] = src[3 * j + 1]; col[3 * v + 2] = src[3 * j + 2]; };

/* ---------- the builders: one path (points a to e of a batch's P) -> a mesh ---------- */

/** A wall: every point and the same point moved by its height along dir (bottom 2k, top 2k + 1). level: the bottom at that z, else on the path. */
export function wall(P, a, e, H, dir, level = null, col = null) {
  const n = e - a;
  if (n < 2) return MS.EMPTY();
  const V = new Float32Array(6 * n), C = col ? new Uint8Array(6 * n) : null, { tri, quad } = MS.gridFaces(n, 2);
  for (let k = 0; k < n; k++) {
    const j = a + k, x = P[3 * j], y = P[3 * j + 1], z = level === null ? P[3 * j + 2] : level, h = H[j] === H[j] ? H[j] : 0;
    V[6 * k] = x; V[6 * k + 1] = y; V[6 * k + 2] = z;
    V[6 * k + 3] = x + dir[0] * h; V[6 * k + 4] = y + dir[1] * h; V[6 * k + 5] = z + dir[2] * h;
    if (C) { paint(C, 2 * k, col, j); paint(C, 2 * k + 1, col, j); }
  }
  return MS.mesh(V, tri, C, quad);
}

/** A band: every point moved half its width to either side (left 2k, right 2k + 1). nor: the band's normal (flat about it), or,
    upright, the direction the band stands along. Corners are mitred (up to three times the width). */
export function band(P, a, e, W, nor, upright = false, col = null) {
  const n = e - a;
  if (n < 2) return MS.EMPTY();
  const V = new Float32Array(6 * n), C = col ? new Uint8Array(6 * n) : null, { tri, quad } = MS.gridFaces(n, 2, false, !upright);
  const nl = Math.hypot(nor[0], nor[1], nor[2]) || 1, nx = nor[0] / nl, ny = nor[1] / nl, nz = nor[2] / nl;
  let px = 0, py = 0, pz = 0, had = false;                             // the side of the segment before
  for (let k = 0; k < n; k++) {
    const j = a + k;
    let sx = nx, sy = ny, sz = nz, scale = 1;
    if (!upright) {
      let ax = 0, ay = 0, az = 0, bx = 0, by = 0, bz = 0, hasA = false, hasB = false;
      if (k > 0) { const dx = P[3 * j] - P[3 * j - 3], dy = P[3 * j + 1] - P[3 * j - 2], dz = P[3 * j + 2] - P[3 * j - 1]; ax = dy * nz - dz * ny; ay = dz * nx - dx * nz; az = dx * ny - dy * nx; const l = Math.hypot(ax, ay, az); if (l > 1e-12) { ax /= l; ay /= l; az /= l; hasA = true; } }
      if (k < n - 1) { const dx = P[3 * j + 3] - P[3 * j], dy = P[3 * j + 4] - P[3 * j + 1], dz = P[3 * j + 5] - P[3 * j + 2]; bx = dy * nz - dz * ny; by = dz * nx - dx * nz; bz = dx * ny - dy * nx; const l = Math.hypot(bx, by, bz); if (l > 1e-12) { bx /= l; by /= l; bz /= l; hasB = true; } }
      if (!hasA && had) { ax = px; ay = py; az = pz; hasA = true; }     // a segment along the normal has no side: its neighbour's
      if (hasB) { px = bx; py = by; pz = bz; had = true; }
      if (hasA && hasB) {
        sx = ax + bx; sy = ay + by; sz = az + bz;
        const l = Math.hypot(sx, sy, sz);
        if (l > 1e-9) { sx /= l; sy /= l; sz /= l; scale = 1 / Math.max(1 / 3, sx * ax + sy * ay + sz * az); } else { sx = bx; sy = by; sz = bz; }
      } else if (hasA) { sx = ax; sy = ay; sz = az; } else if (hasB) { sx = bx; sy = by; sz = bz; } else { sx = sy = sz = 0; }
    }
    const w = (W[j] === W[j] ? W[j] : 0) * scale / 2;
    V[6 * k] = P[3 * j] - sx * w; V[6 * k + 1] = P[3 * j + 1] - sy * w; V[6 * k + 2] = P[3 * j + 2] - sz * w;      // left of the way it runs, seen against the normal (upright: the lower edge)
    V[6 * k + 3] = P[3 * j] + sx * w; V[6 * k + 4] = P[3 * j + 1] + sy * w; V[6 * k + 5] = P[3 * j + 2] + sz * w;
    if (C) { paint(C, 2 * k, col, j); paint(C, 2 * k + 1, col, j); }
  }
  return MS.mesh(V, tri, C, quad);
}

/** A vector square to d (unit), as steady as can be. */
function square(dx, dy, dz) {
  const ax = Math.abs(dx), ay = Math.abs(dy), az = Math.abs(dz);
  let x, y, z;
  if (az <= ax && az <= ay) { x = -dy; y = dx; z = 0; } else if (ay <= ax) { x = dz; y = 0; z = -dx; } else { x = 0; y = -dz; z = dy; }
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}
/**
 * A tube: a ring of `sides` vertices at every point (ring k: vertices k * sides ...), in the plane that halves the
 * corner (mitred, as Grasshopper's Pipe on a polyline), its radius R[j] there. caps: 0 open, 1 flat, 2 round. A path
 * that ends where it began is closed into a ring (no caps); the frame is carried along without twisting.
 */
export function tube(P, a, e, R, sides, caps = 0, col = null) {
  let n = e - a;
  const shut = n > 3 && Math.hypot(P[3 * a] - P[3 * e - 3], P[3 * a + 1] - P[3 * e - 2], P[3 * a + 2] - P[3 * e - 1]) < 1e-9;
  if (shut) n--;                                                       // the last point is the first
  if (n < 2) return MS.EMPTY();
  const segs = shut ? n : n - 1, D = new Float64Array(3 * segs);
  for (let k = 0; k < segs; k++) {
    const j = a + k, q = shut && k === n - 1 ? a : j + 1;
    let dx = P[3 * q] - P[3 * j], dy = P[3 * q + 1] - P[3 * j + 1], dz = P[3 * q + 2] - P[3 * j + 2];
    const l = Math.hypot(dx, dy, dz);
    if (l > 1e-12) { dx /= l; dy /= l; dz /= l; } else if (k > 0) { dx = D[3 * k - 3]; dy = D[3 * k - 2]; dz = D[3 * k - 1]; } else { dx = 0; dy = 0; dz = 1; }
    D[3 * k] = dx; D[3 * k + 1] = dy; D[3 * k + 2] = dz;
  }
  /* the frame of every ring: U, V (not unit at a corner: the ring is stretched in the mitre) */
  const U = new Float64Array(3 * n), V = new Float64Array(3 * n);
  let u = square(D[0], D[1], D[2]), v = [D[1] * u[2] - D[2] * u[1], D[2] * u[0] - D[0] * u[2], D[0] * u[1] - D[1] * u[0]];
  const joint = (k0, k1) => {                                          // u, v square to segment k0 -> their mitred shapes [mu, mv], and u, v become square to segment k1
    const ax = D[3 * k0], ay = D[3 * k0 + 1], az = D[3 * k0 + 2], bx = D[3 * k1], by = D[3 * k1 + 1], bz = D[3 * k1 + 2];
    let hx = ax + bx, hy = ay + by, hz = az + bz;
    const hl = Math.hypot(hx, hy, hz);
    if (hl < 1e-9) return [u.slice(), v.slice()];                      // straight back: no mitre
    hx /= hl; hy /= hl; hz /= hl;
    const den = ax * hx + ay * hy + az * hz, sharp = den < 0.2;        // a hairpin: cut square instead of a spike
    const mit = (w) => { const s = (w[0] * hx + w[1] * hy + w[2] * hz) / (sharp ? 1 : den); return sharp ? [w[0] - hx * s, w[1] - hy * s, w[2] - hz * s] : [w[0] - ax * s, w[1] - ay * s, w[2] - az * s]; };
    const mu = mit(u), mv = mit(v);
    const on = (w) => { const s = w[0] * bx + w[1] * by + w[2] * bz; const x = w[0] - bx * s, y = w[1] - by * s, z = w[2] - bz * s, l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
    u = on(mu); v = [by * u[2] - bz * u[1], bz * u[0] - bx * u[2], bx * u[1] - by * u[0]];
    return [mu, mv];
  };
  const set = (k, mu, mv) => { U[3 * k] = mu[0]; U[3 * k + 1] = mu[1]; U[3 * k + 2] = mu[2]; V[3 * k] = mv[0]; V[3 * k + 1] = mv[1]; V[3 * k + 2] = mv[2]; };
  let twist = 0;
  if (!shut) {
    set(0, u, v);
    for (let k = 1; k < n - 1; k++) { const [mu, mv] = joint(k - 1, k); set(k, mu, mv); }
    set(n - 1, u, v);
  } else {
    const u0 = u.slice(), v0 = v.slice();
    for (let k = 1; k < n; k++) { const [mu, mv] = joint(k - 1, k); set(k, mu, mv); }
    const [mu, mv] = joint(n - 1, 0); set(0, mu, mv);
    twist = Math.atan2(u[0] * v0[0] + u[1] * v0[1] + u[2] * v0[2], u[0] * u0[0] + u[1] * u0[1] + u[2] * u0[2]);      // how far the frame came round turned
  }
  const round = caps === 2 && !shut ? Math.max(2, sides >> 2) : 0, flat = caps === 1 && !shut;
  const extra = round ? 2 * ((round - 1) * sides + 1) : flat ? 2 : 0, nv = n * sides + extra;
  const X = new Float32Array(3 * nv), C = col ? new Uint8Array(3 * nv) : null, fs = [];
  const cs = new Float64Array(sides), sn = new Float64Array(sides);
  for (let s = 0; s < sides; s++) { cs[s] = Math.cos(2 * Math.PI * s / sides); sn[s] = Math.sin(2 * Math.PI * s / sides); }
  for (let k = 0; k < n; k++) {
    const j = a + k, r = Math.abs(R[j] === R[j] ? R[j] : 0), t = shut ? -twist * ((k + n - 1) % n) / n : 0, ct = Math.cos(t), st = Math.sin(t);
    for (let s = 0; s < sides; s++) {
      const c = r * (cs[s] * ct - sn[s] * st), q = r * (sn[s] * ct + cs[s] * st), o = 3 * (k * sides + s);
      X[o] = P[3 * j] + U[3 * k] * c + V[3 * k] * q; X[o + 1] = P[3 * j + 1] + U[3 * k + 1] * c + V[3 * k + 1] * q; X[o + 2] = P[3 * j + 2] + U[3 * k + 2] * c + V[3 * k + 2] * q;
      if (C) paint(C, k * sides + s, col, j);
    }
  }
  const { tri, quad } = MS.gridFaces(n, sides + 1, shut);              // the grid's seam: vertex s = sides is s = 0 again
  for (let k = 0; k < tri.length; k++) { const i = Math.floor(tri[k] / (sides + 1)), s = tri[k] % (sides + 1); tri[k] = i * sides + (s % sides); }
  if (!extra) return MS.mesh(X, flipGrid(tri), C, quad);
  /* the ends: a flat lid about a middle vertex, or half a ball of rings and a pole */
  let at = n * sides;
  const body = MS.faces(MS.mesh(X, flipGrid(tri), null, quad));
  for (const end of [0, 1]) {
    const k = end ? n - 1 : 0, j = a + k, r = Math.abs(R[j] === R[j] ? R[j] : 0), dk = end ? segs - 1 : 0, sgn = end ? 1 : -1;
    const dx = D[3 * dk] * sgn, dy = D[3 * dk + 1] * sgn, dz = D[3 * dk + 2] * sgn;      // out of the end
    let ring = k * sides;
    for (let h = 1; h < round; h++) {
      const f = Math.PI / 2 * h / round, c = Math.cos(f), up = r * Math.sin(f);
      for (let s = 0; s < sides; s++) {
        const src = 3 * (k * sides + s), o = 3 * (at + s);
        X[o] = P[3 * j] + (X[src] - P[3 * j]) * c + dx * up; X[o + 1] = P[3 * j + 1] + (X[src + 1] - P[3 * j + 1]) * c + dy * up; X[o + 2] = P[3 * j + 2] + (X[src + 2] - P[3 * j + 2]) * c + dz * up;
        if (C) paint(C, at + s, col, j);
        const s1 = (s + 1) % sides;
        fs.push(end ? [ring + s, ring + s1, at + s1, at + s] : [ring + s1, ring + s, at + s, at + s1]);
      }
      ring = at; at += sides;
    }
    const tip = round ? r : 0;
    X[3 * at] = P[3 * j] + dx * tip; X[3 * at + 1] = P[3 * j + 1] + dy * tip; X[3 * at + 2] = P[3 * j + 2] + dz * tip;
    if (C) paint(C, at, col, j);
    for (let s = 0; s < sides; s++) { const s1 = (s + 1) % sides; fs.push(end ? [ring + s, ring + s1, at] : [ring + s1, ring + s, at]); }
    at++;
  }
  return MS.fromFaces(X, body.concat(fs), C);
}
/** gridFaces looks along u × v; a tube's rings run the other way round, so its faces are turned to look outwards. */
function flipGrid(tri) { for (let k = 0; k < tri.length; k += 6) { const b = tri[k + 1], d = tri[k + 5]; tri[k + 1] = d; tri[k + 5] = b; } return tri; }

/* ---------- the nodes ---------- */
/** A mesh a path, in the paths' own tree. */
const eachPath = (c, make) => { const b = c.values, out = new Array(b.count); for (let i = 0; i < b.count; i++) out[i] = make(b.start[i], b.start[i + 1], i); return new Tree(out, c.shape); };
const MESH = { type: "mesh" };

define({ id: "motus.walls", name: "Walls", nick: "Walls", tab: "motus", panel: "Shape", form: "tree",
  tip: "Extrude By as geometry: a wall on every path, its height at every point from the paths' data (speed * 0.5). Height left empty: the height Extrude By gave. Base: a level (z) the walls stand on; empty: on the path itself.",
  inputs: [paths("C", "Paths"), { nick: "H", name: "Height", type: "number", access: "tree", optional: true }, { nick: "D", name: "Direction", type: "vector", access: "tree", optional: true, value: [0, 0, 1] },
    { nick: "B", name: "Base", type: "number", access: "tree", optional: true }],
  outputs: [{ nick: "W", name: "Walls", ...MESH }, { nick: "T", name: "Top edges", type: "curve" }],
  run: ([c, h, d, base], node) => {
    if (!isPaths(c)) return [null, null];
    const b = c.values, own = b.point.height && !(h && h.count) && !node.per[1];
    const H = own ? b.point.height.values : perPoint(node, 1, b, one(h, 1), "Height");
    const dir = one(d, [0, 0, 1]), l = Math.hypot(dir[0], dir[1], dir[2]);
    if (!(l > 0)) throw new Error("The direction has no length");
    const u = [dir[0] / l, dir[1] / l, dir[2] / l], level = base && base.count ? base.values[0] : null, col = pathColours(b);
    const top = new Float32Array(b.P.length);
    for (let j = 0; j < b.points; j++) { const x = H[j] === H[j] ? H[j] : 0; top[3 * j] = b.P[3 * j] + u[0] * x; top[3 * j + 1] = b.P[3 * j + 1] + u[1] * x; top[3 * j + 2] = (level === null ? b.P[3 * j + 2] : level) + u[2] * x; }
    return [eachPath(c, (a, e) => wall(b.P, a, e, H, u, level, col)), new Tree(b.keep(top), c.shape)];
  } });

define({ id: "motus.pipe_by", name: "Pipe By", nick: "Pipe", tab: "motus", panel: "Shape", form: "tree",
  tip: "A tube along every path, its radius at every point from the paths' data (speed * 0.1). Caps: 0 open, 1 flat, 2 round.",
  inputs: [paths("C", "Paths"), { nick: "R", name: "Radius", type: "number", access: "tree", optional: true, value: 0.25 }, { nick: "S", name: "Sides", type: "integer", access: "tree", optional: true, value: 8 },
    { nick: "E", name: "Caps", type: "integer", access: "tree", optional: true, value: 1 }],
  outputs: [{ nick: "P", name: "Pipes", ...MESH }],
  run: ([c, r, s, e], node) => {
    if (!isPaths(c)) return [null];
    const b = c.values, R = perPoint(node, 1, b, one(r, 0.25), "Radius"), sides = Math.max(3, Math.min(64, Math.round(one(s, 8)))), caps = Math.round(one(e, 1)), col = pathColours(b);
    return [eachPath(c, (a, z) => tube(b.P, a, z, R, sides, caps, col))];
  } });

define({ id: "motus.ribbon", name: "Ribbon", nick: "Ribbon", tab: "motus", panel: "Shape", form: "tree",
  tip: "A band along every path, its width at every point from the paths' data. Flat about the normal (up: it lies on the ground); upright: it stands along the normal instead.",
  inputs: [paths("C", "Paths"), { nick: "W", name: "Width", type: "number", access: "tree", optional: true, value: 0.5 }, { nick: "N", name: "Normal", type: "vector", access: "tree", optional: true, value: [0, 0, 1] },
    { nick: "U", name: "Upright", type: "boolean", access: "tree", optional: true, value: false }],
  outputs: [{ nick: "R", name: "Ribbons", ...MESH }, { nick: "L", name: "Left edges", type: "curve" }, { nick: "Rt", name: "Right edges", type: "curve" }],
  run: ([c, w, nrm, up], node) => {
    if (!isPaths(c)) return [null, null, null];
    const b = c.values, W = perPoint(node, 1, b, one(w, 0.5), "Width"), nor = one(nrm, [0, 0, 1]), upright = !!one(up, 0), col = pathColours(b);
    if (!(Math.hypot(nor[0], nor[1], nor[2]) > 0)) throw new Error("The normal has no length");
    const L = new Float32Array(b.P.length), R = new Float32Array(b.P.length);
    const t = eachPath(c, (a, e) => {
      const m = band(b.P, a, e, W, nor, upright, col);
      if (m.P.length) for (let k = 0; k < e - a; k++) for (let q = 0; q < 3; q++) { L[3 * (a + k) + q] = m.P[6 * k + q]; R[3 * (a + k) + q] = m.P[6 * k + 3 + q]; } else { L.set(b.P.subarray(3 * a, 3 * e), 3 * a); R.set(b.P.subarray(3 * a, 3 * e), 3 * a); }
      return m;
    });
    return [t, new Tree(b.keep(L), c.shape), new Tree(b.keep(R), c.shape)];
  } });

/** A seeded run of numbers 0-1 (mulberry32): the same seed, the same scatter. */
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
define({ id: "motus.scatter_along", name: "Scatter Along", nick: "Scatter", tab: "motus", panel: "Shape", form: "tree",
  tip: "Points on and around every path: so many a metre at every point (from the paths' data), a spread across (m, in the ground plan), a seed. The points come as paths of one point after another along their path, so each keeps the data of where it sits.",
  inputs: [paths("C", "Paths"), { nick: "D", name: "Density", type: "number", access: "tree", optional: true, value: 1 }, { nick: "S", name: "Spread", type: "number", access: "tree", optional: true, value: 0 },
    { nick: "N", name: "Seed", type: "integer", access: "tree", optional: true, value: 1 }],
  outputs: [{ nick: "P", name: "Points", type: "point" }, { nick: "C", name: "Scattered", type: "curve" }, { nick: "t", name: "Parameters", type: "number" }],
  run: ([c, d, s, seed], node) => {
    if (!isPaths(c)) return [null, null, null];
    const b = c.values, Dn = perPoint(node, 1, b, one(d, 1), "Density"), Sp = perPoint(node, 2, b, one(s, 0), "Spread"), len = distances(b), P = b.P, s0 = Math.round(one(seed, 1));
    const from = [], frac = [], off = [], start = [0], T = [];
    for (let i = 0; i < b.count; i++) {
      const a = b.start[i], e = b.start[i + 1], rand = rng(s0 * 7919 + i * 104729 + 1);
      let acc = rand(), cum = 0;                                         // a point each time the density, added up along the way, passes a whole number
      for (let j = a; j + 1 < e; j++) {
        const l = len[j + 1] - len[j], d0 = Math.max(0, Dn[j] === Dn[j] ? Dn[j] : 0), d1 = Math.max(0, Dn[j + 1] === Dn[j + 1] ? Dn[j + 1] : 0), add = l * (d0 + d1) / 2;
        while (add > 0 && acc <= cum + add && from.length < 4e6) {
          const want = (acc - cum) / add;                                 // the share of this segment's points before it -> how far along (the density runs straight from d0 to d1)
          const f = Math.abs(d1 - d0) < 1e-12 ? want : (-d0 + Math.sqrt(d0 * d0 + want * (d1 * d1 - d0 * d0))) / (d1 - d0);
          from.push(j); frac.push(Math.min(1, Math.max(0, f))); off.push((rand() * 2 - 1) * (Sp[j] + (Sp[j + 1] - Sp[j]) * f)); T.push(j - a + f);
          acc += 1;
        }
        cum += add;
      }
      start.push(from.length);
    }
    const n = from.length, out = interpolate(b, Uint32Array.from(from), Float32Array.from(frac), Uint32Array.from(start), Array.from({ length: b.count }, (_, i) => i));
    const X = new Float32Array(out.P);
    for (let k = 0; k < n; k++) {                                         // aside, square to the way the path runs in the ground plan
      if (!off[k]) continue;
      const j = from[k], dx = P[3 * j + 3] - P[3 * j], dy = P[3 * j + 4] - P[3 * j + 1], l = Math.hypot(dx, dy);
      if (l > 1e-12) { X[3 * k] += -dy / l * off[k]; X[3 * k + 1] += dx / l * off[k]; }
    }
    const offsets = new Uint32Array(c.branches + 1);
    for (let br = 0; br < c.branches; br++) offsets[br + 1] = start[c.shape.offsets[br + 1]];
    const shape = new Shape(c.shape.paths, offsets);
    return [new Tree(X, shape, 3), new Tree(out.keep(X), c.shape), new Tree(Float64Array.from(T), shape)];
  } });

/** Path k of batch b at m shares of its length: xyz. */
function alongShares(b, k, shares, len) {
  const a = b.start[k], e = b.start[k + 1], total = len[e - 1], out = new Float32Array(3 * shares.length), P = b.P;
  let j = a;
  for (let q = 0; q < shares.length; q++) {
    const s = shares[q] * total;
    while (j + 2 < e && len[j + 1] < s) j++;
    const l = len[j + 1] - len[j], f = l > 0 ? Math.min(1, Math.max(0, (s - len[j]) / l)) : 0;
    for (let c = 0; c < 3; c++) out[3 * q + c] = P[3 * j + c] + (P[3 * j + 3 + c] - P[3 * j + c]) * f;
  }
  return out;
}
define({ id: "motus.blend_paths", name: "Blend Paths", nick: "Blend", tab: "motus", panel: "Shape", form: "tree",
  tip: "Between two sets of paths, path by path: 0 is A, 1 is B, and beyond. Where they are laid out alike (true and drawn, two passes of one clip) point by point, the data blended too; else every point of A goes towards B's point at the same share of the way, with A's data. The factor may come from A's data at every point.",
  inputs: [paths("A", "Paths A"), paths("B", "Paths B"), { nick: "F", name: "Factor", type: "number", access: "tree", optional: true, value: 0.5 }],
  outputs: [paths("C", "Paths")],
  run: ([ta, tb, f], node) => {
    if (!isPaths(ta) || !isPaths(tb)) return [null];
    const a = ta.values, b = tb.values, F = perPoint(node, 2, a, one(f, 0.5), "Factor");
    if (a.count !== b.count) throw new Error("The two sets have " + a.count + " and " + b.count + " paths: Blend Paths pairs them one to one");
    let alike = a.points === b.points;
    for (let i = 0; alike && i <= a.count; i++) if (a.start[i] !== b.start[i]) alike = false;
    if (alike) {
      const whole = node.per[2] ? null : F[0], out = blend(a, b, whole === null ? F : whole);
      return [new Tree(a.look ? out.withLook(a.look) : out, ta.shape)];
    }
    const la = distances(a), lb = distances(b), X = new Float32Array(a.P.length);
    for (let i = 0; i < a.count; i++) {
      const s = a.start[i], e = a.start[i + 1], total = e > s ? la[e - 1] : 0, n = e - s;
      if (!n) continue;
      if (b.size(i) < 2) { X.set(a.P.subarray(3 * s, 3 * e), 3 * s); continue; }
      const shares = new Float64Array(n);
      for (let k = 0; k < n; k++) shares[k] = total > 0 ? la[s + k] / total : n > 1 ? k / (n - 1) : 0;
      const Q = alongShares(b, i, shares, lb);
      for (let k = 0; k < n; k++) { const w = F[s + k]; for (let q = 0; q < 3; q++) X[3 * (s + k) + q] = a.P[3 * (s + k) + q] + (Q[3 * k + q] - a.P[3 * (s + k) + q]) * w; }
    }
    return [new Tree(a.keep(X), ta.shape)];
  } });
