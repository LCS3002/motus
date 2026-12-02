/* motus · Nodes: motus > Shape as real geometry. What Grasshopper cannot say in one node: a shape along a path
   whose size at every point comes from the path's own data (speed * 0.5, tilt, any expression).
     Walls         Extrude By's walls as meshes: a height at every point, a direction, a base (the path, or a level)
     Pipe By       a tube along a path, its radius at every point; sides, caps (0 open, 1 flat, 2 round)
     Ribbon        a band along a path, its width at every point; flat about a normal, or upright along it
     Scatter Along points on and around a path, so many a metre, a spread across, a seed
     Fuse          spheres (or hanging capsules) along every path, unioned softly into one closed body (a field, surface nets)
     Slabs         thin rectangular slabs along every path, hanging along a direction, along the path or turned across it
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
import { wallDirection, SHADES } from "./motus.js";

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
/* ---------- Fuse: round shapes along every path, unioned softly into one body ---------- */
/** Round shapes (a sphere, or a capsule from a to b: "hanging"), radius r and colour c (r g b) each, as one closed body:
    the distance to each shape on a grid of cells V m wide, joined by a soft minimum (blend K m: the fillet where two
    meet; 0: a hard union), the surface where the distance is 0 by surface nets (a vertex in each cell the surface
    crosses, a quad on each grid edge it crosses), its faces turned outwards. The grid is sparse: only bricks of 8 × 8 × 8
    cells near a shape are kept, so a site 500 m wide costs what its paths cover. A, B: x y z a shape (B = A: a sphere),
    R: radii, C: r g b a shape (0-255) or null. maxCells: more cells than that say so instead. */
export function fuse(A, B, R, C, K, V, maxCells = 2.4e7) {
  const n = R.length;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, rmax = 0, any = false;
  for (let p = 0; p < n; p++) {
    if (!(R[p] > 0)) continue;
    any = true;
    for (const S of [A, B]) {
      const x = S[3 * p], y = S[3 * p + 1], z = S[3 * p + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    if (R[p] > rmax) rmax = R[p];
  }
  if (!any) return MS.EMPTY();
  const pad = rmax + K + 3 * V;
  x0 -= pad; y0 -= pad; z0 -= pad; x1 += pad; y1 += pad; z1 += pad;
  const nx = Math.ceil((x1 - x0) / V) + 1, ny = Math.ceil((y1 - y0) / V) + 1, nz = Math.ceil((z1 - z0) / V) + 1;
  const BX = (nx + 7) >> 3, BY = (ny + 7) >> 3, FAR = 1e9, bricks = new Map(), list = [];
  const key = (bi, bj, bk) => bi + BX * (bj + BY * bk);
  const brickOf = (i, j, k) => (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? null : bricks.get(key(i >> 3, j >> 3, k >> 3)) || null);
  const cellOf = (i, j, k) => (i & 7) | ((j & 7) << 3) | ((k & 7) << 6);
  const Fat = (i, j, k) => { const b = brickOf(i, j, k); return b ? b.F[cellOf(i, j, k)] : FAR; };
  for (let p = 0; p < n; p++) {
    const r = R[p];
    if (!(r > 0)) continue;
    const ax = A[3 * p], ay = A[3 * p + 1], az = A[3 * p + 2], bx = B[3 * p] - ax, by = B[3 * p + 1] - ay, bz = B[3 * p + 2] - az, bb = bx * bx + by * by + bz * bz, reach = r + K + 2 * V;
    const i0 = Math.max(0, Math.floor((Math.min(ax, ax + bx) - reach - x0) / V)), i1 = Math.min(nx - 1, Math.ceil((Math.max(ax, ax + bx) + reach - x0) / V));
    const j0 = Math.max(0, Math.floor((Math.min(ay, ay + by) - reach - y0) / V)), j1 = Math.min(ny - 1, Math.ceil((Math.max(ay, ay + by) + reach - y0) / V));
    const k0 = Math.max(0, Math.floor((Math.min(az, az + bz) - reach - z0) / V)), k1 = Math.min(nz - 1, Math.ceil((Math.max(az, az + bz) + reach - z0) / V));
    for (let bk = k0 >> 3; bk <= k1 >> 3; bk++) for (let bj = j0 >> 3; bj <= j1 >> 3; bj++) for (let bi = i0 >> 3; bi <= i1 >> 3; bi++) {
      const kk = key(bi, bj, bk);
      let br = bricks.get(kk);
      if (!br) {
        if ((list.length + 1) * 512 > maxCells) throw new Error(`more than ${(maxCells / 1e6).toFixed(1)} million cells: make the Voxel bigger, or take fewer paths`);
        br = { bi, bj, bk, F: new Float32Array(512).fill(FAR), O: new Int32Array(512).fill(-1), I: null };
        bricks.set(kk, br); list.push(br);
      }
      const F = br.F, O = br.O;
      for (let k = Math.max(k0, bk << 3), ke = Math.min(k1, (bk << 3) + 7); k <= ke; k++) {
        const pz = z0 + k * V - az;
        for (let j = Math.max(j0, bj << 3), je = Math.min(j1, (bj << 3) + 7); j <= je; j++) {
          const py = y0 + j * V - ay;
          for (let i = Math.max(i0, bi << 3), ie = Math.min(i1, (bi << 3) + 7); i <= ie; i++) {
            const px = x0 + i * V - ax, q = (i & 7) | ((j & 7) << 3) | ((k & 7) << 6);
            const h = bb > 0 ? Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / bb)) : 0;
            const dx = px - bx * h, dy = py - by * h, dz = pz - bz * h, d = Math.sqrt(dx * dx + dy * dy + dz * dz) - r, a = F[q];
            if (d < a) O[q] = p;                                     // the nearest shape: its colour
            if (d < a + K) {
              if (K > 0) { const w = Math.max(K - Math.abs(a - d), 0) / K; F[q] = Math.min(a, d) - w * w * K * 0.25; }
              else F[q] = d;
            }
          }
        }
      }
    }
  }
  // surface nets: a vertex a crossed cell, at the mean of the crossings on its 12 edges (a cell further than 2 V from the surface crosses none)
  const CO = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const ED = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const INNER = [0, 1, 8, 9, 64, 65, 72, 73], g = new Float64Array(8), near = 2 * V, P = [], col = C ? [] : null;
  for (const br of list) br.I = new Int32Array(512).fill(-1);
  for (const br of list) {
    const F = br.F, I0 = br.bi << 3, J0 = br.bj << 3, K0 = br.bk << 3;
    for (let c = 0; c < 512; c++) {
      if (!(Math.abs(F[c]) < near)) continue;
      const i = I0 + (c & 7), j = J0 + ((c >> 3) & 7), k = K0 + (c >> 6);
      if (i >= nx - 1 || j >= ny - 1 || k >= nz - 1) continue;
      const own = (c & 7) < 7 && ((c >> 3) & 7) < 7 && (c >> 6) < 7;
      let mask = 0, lo = 0;
      for (let e = 0; e < 8; e++) {
        g[e] = own ? F[c + INNER[e]] : Fat(i + CO[e][0], j + CO[e][1], k + CO[e][2]);
        if (g[e] < 0) mask |= 1 << e;
        if (g[e] < g[lo]) lo = e;
      }
      if (mask === 0 || mask === 255) continue;
      let vx = 0, vy = 0, vz = 0, m = 0;
      for (const [e0, e1] of ED) {
        if (((mask >> e0) & 1) === ((mask >> e1) & 1)) continue;
        const t = g[e0] / (g[e0] - g[e1]), a = CO[e0], b = CO[e1];
        vx += a[0] + t * (b[0] - a[0]); vy += a[1] + t * (b[1] - a[1]); vz += a[2] + t * (b[2] - a[2]); m++;
      }
      br.I[c] = P.length / 3;
      P.push(x0 + (i + vx / m) * V, y0 + (j + vy / m) * V, z0 + (k + vz / m) * V);
      if (col) {
        const li = i + CO[lo][0], lj = j + CO[lo][1], lk = k + CO[lo][2], lb = brickOf(li, lj, lk), o = lb ? lb.O[cellOf(li, lj, lk)] : -1;
        if (o >= 0) col.push(C[3 * o], C[3 * o + 1], C[3 * o + 2]); else col.push(255, 255, 255);
      }
    }
  }
  // a quad on every grid edge the surface crosses: the four cells round it
  const Iat = (i, j, k) => { const b = brickOf(i, j, k); return b ? b.I[cellOf(i, j, k)] : -1; }, tri = [], at = [0, 0, 0], AX = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (const br of list) {
    const F = br.F, I0 = br.bi << 3, J0 = br.bj << 3, K0 = br.bk << 3;
    for (let c = 0; c < 512; c++) {
      if (!(Math.abs(F[c]) < near)) continue;
      at[0] = I0 + (c & 7); at[1] = J0 + ((c >> 3) & 7); at[2] = K0 + (c >> 6);
      const inside = F[c] < 0;
      for (let d = 0; d < 3; d++) {
        const e = AX[d];
        if ((Fat(at[0] + e[0], at[1] + e[1], at[2] + e[2]) < 0) === inside) continue;
        const u = AX[(d + 1) % 3], v = AX[(d + 2) % 3];
        const c0 = br.I[c], c1 = Iat(at[0] - u[0], at[1] - u[1], at[2] - u[2]), c2 = Iat(at[0] - u[0] - v[0], at[1] - u[1] - v[1], at[2] - u[2] - v[2]), c3 = Iat(at[0] - v[0], at[1] - v[1], at[2] - v[2]);
        if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) continue;
        if (inside) tri.push(c0, c1, c2, c0, c2, c3); else tri.push(c0, c2, c1, c0, c3, c2);
      }
    }
  }
  let vol = 0;                                                       // faces outwards: the volume they close is positive
  const ox = (x0 + x1) / 2, oy = (y0 + y1) / 2, oz = (z0 + z1) / 2;
  for (let t = 0; t < tri.length; t += 3) {
    const a = 3 * tri[t], b = 3 * tri[t + 1], c = 3 * tri[t + 2];
    const ax = P[a] - ox, ay = P[a + 1] - oy, az = P[a + 2] - oz, bx = P[b] - ox, by = P[b + 1] - oy, bz = P[b + 2] - oz, cx = P[c] - ox, cy = P[c + 1] - oy, cz = P[c + 2] - oz;
    vol += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  if (vol < 0) for (let t = 0; t < tri.length; t += 3) { const x = tri[t + 1]; tri[t + 1] = tri[t + 2]; tri[t + 2] = x; }
  return MS.mesh(Float32Array.from(P), Uint32Array.from(tri), col ? Uint8Array.from(col) : null);
}

/** For every path a place every S m along it, the first at its start: each(j, t, i), the share t of the way from point j
    to j + 1 of path i. */
function everyAlong(b, S, each) {
  const P = b.P;
  for (let i = 0; i < b.count; i++) {
    const a = b.start[i], e = b.start[i + 1];
    if (e - a < 1) continue;
    each(a, 0, i);
    let acc = 0, next = S;
    for (let j = a; j + 1 < e; j++) {
      const L = Math.hypot(P[3 * j + 3] - P[3 * j], P[3 * j + 4] - P[3 * j + 1], P[3 * j + 5] - P[3 * j + 2]);
      while (L > 0 && acc + L >= next) { each(j, (next - acc) / L, i); next += S; }
      acc += L;
    }
  }
}

define({ id: "motus.fuse", name: "Fuse", nick: "Fuse", tab: "motus", panel: "Shape", form: "tree",
  tip: "Round shapes along every path, unioned softly into one body: a sphere every Spacing m, its Radius at every point from the paths' data (speed share × 3); Blend: the fillet where two meet (m; 0: a hard union); Voxel: the grid's cell (m; smaller: finer, slower). A Direction and a Depth hang each sphere into a capsule (e.g. {1.7, 0.5, -1}, Depth from the data). Shade as Extrude By's: stone, colour (the paths' colours), plaster, dark. Smooth Mesh after it calms the surface.",
  inputs: [paths("C", "Paths"), { nick: "R", name: "Radius", type: "number", access: "tree", optional: true, value: 1 },
    { nick: "S", name: "Spacing", type: "number", access: "tree", optional: true, value: 3 }, { nick: "K", name: "Blend", type: "number", access: "tree", optional: true, value: 2 },
    { nick: "V", name: "Voxel", type: "number", access: "tree", optional: true, value: 1 }, { nick: "D", name: "Direction", type: "text", access: "tree", optional: true },
    { nick: "H", name: "Depth", type: "number", access: "tree", optional: true, value: 0 }, { nick: "Sh", name: "Shade", type: "text", access: "tree", optional: true }],
  outputs: [{ nick: "B", name: "Body", ...MESH }],
  run: ([c, r, s, k, v, d, h, sh], node) => {
    if (!isPaths(c)) return [null];
    const b = c.values, Rr = perPoint(node, 1, b, one(r, 1), "Radius"), Hh = perPoint(node, 6, b, one(h, 0), "Depth");
    const S = +one(s, 3), K = +one(k, 2), V = +one(v, 1);
    if (!(S > 0)) throw new Error("Spacing is metres, more than 0");
    if (!(K >= 0)) throw new Error("Blend is metres, 0 or more");
    if (!(V >= 0.1)) throw new Error("Voxel is metres, 0.1 or more");
    const dir = wallDirection(d) || [0, 0, 1], shade = String(one(sh, "") || "stone").trim().toLowerCase() || "stone";
    if (!SHADES.includes(shade)) throw new Error("Shade takes " + SHADES.join(", "));
    const col = pathColours(b), P = b.P, A = [], B = [], R = [], C = col ? [] : null;
    const emit = (j, t) => {                                         // a shape at the share t of the way from point j to j + 1
      const e = t > 0 ? j + 1 : j, lerp = (x, y) => x + (y - x) * t;
      const x = lerp(P[3 * j], P[3 * e]), y = lerp(P[3 * j + 1], P[3 * e + 1]), z = lerp(P[3 * j + 2], P[3 * e + 2]);
      const rr = lerp(Rr[j], Rr[e]), hh = lerp(Hh[j], Hh[e]) || 0;
      if (!(rr > 0)) return;
      A.push(x, y, z); B.push(x + dir[0] * hh, y + dir[1] * hh, z + dir[2] * hh); R.push(rr);
      if (C) C.push(Math.round(lerp(col[3 * j], col[3 * e])), Math.round(lerp(col[3 * j + 1], col[3 * e + 1])), Math.round(lerp(col[3 * j + 2], col[3 * e + 2])));
    };
    everyAlong(b, S, emit);
    const body = fuse(A, B, Float64Array.from(R), C, K, V);
    body.solid = shade;
    return [Tree.item(body)];
  } });

/** A box as 6 faces of 4 vertices each (its faces flat when drawn smooth): corner(u, v, w) for u, v, w in 0, 1; faces outwards. */
function pushBox(P, tri, corner) {
  const c = [];
  for (let k = 0; k < 8; k++) c.push(corner(k & 1, (k >> 1) & 1, (k >> 2) & 1));
  const mid = [0, 1, 2].map((q) => c.reduce((s, p) => s + p[q], 0) / 8);
  for (const f of [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]]) {
    const [a, b, d] = [c[f[0]], c[f[1]], c[f[2]]], n = [(b[1] - a[1]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[1] - a[1]), (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]), (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0])];
    let fx = 0, fy = 0, fz = 0;
    for (const k of f) { fx += c[k][0] / 4; fy += c[k][1] / 4; fz += c[k][2] / 4; }
    const out = n[0] * (fx - mid[0]) + n[1] * (fy - mid[1]) + n[2] * (fz - mid[2]) >= 0, v0 = P.length / 3;
    for (const k of f) P.push(c[k][0], c[k][1], c[k][2]);
    if (out) tri.push(v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3); else tri.push(v0, v0 + 2, v0 + 1, v0, v0 + 3, v0 + 2);
  }
}

define({ id: "motus.slabs", name: "Slabs", nick: "Slabs", tab: "motus", panel: "Shape", form: "tree",
  tip: "Thin rectangular slabs along every path, one every Spacing m, hanging from the path along Direction (Z, -Z, a vector; normal, -normal: square to the path, to its left or right; bend: to the inside of each turn; a number after it tilts it, normal -0.6 hangs it down): Length along the path (Angle turns it about the Direction: 90, a fin across the path), Depth (m along the Direction) and Length from the paths' data, Thickness (m); Scale sizes the whole slab (from the data: z, the height, speed); Spread scatters each slab square to the path, up to so many m either side (a Seed). Where they overlap they read as one body. Shade as Extrude By's: stone, colour (the paths' colours), plaster, dark",
  inputs: [paths("C", "Paths"), { nick: "S", name: "Spacing", type: "number", access: "tree", optional: true, value: 2 },
    { nick: "L", name: "Length", type: "number", access: "tree", optional: true, value: 2 }, { nick: "H", name: "Depth", type: "number", access: "tree", optional: true, value: 1 },
    { nick: "T", name: "Thickness", type: "number", access: "tree", optional: true, value: 0.1 }, { nick: "A", name: "Angle", type: "number", access: "tree", optional: true, value: 0 },
    { nick: "D", name: "Direction", type: "text", access: "tree", optional: true }, { nick: "Sh", name: "Shade", type: "text", access: "tree", optional: true },
    { nick: "K", name: "Scale", type: "number", access: "tree", optional: true, value: 1 }, { nick: "N", name: "Spread", type: "number", access: "tree", optional: true, value: 0 },
    { nick: "Sd", name: "Seed", type: "integer", access: "tree", optional: true, value: 1 }],
  outputs: [{ nick: "B", name: "Body", ...MESH }],
  run: ([c, s, l, h, th, an, d, sh, k, sp, seed], node) => {
    if (!isPaths(c)) return [null];
    const b = c.values, Ll = perPoint(node, 2, b, one(l, 2), "Length"), Hh = perPoint(node, 3, b, one(h, 1), "Depth");
    const Kk = perPoint(node, 8, b, one(k, 1), "Scale"), Nn = perPoint(node, 9, b, one(sp, 0), "Spread"), s0 = Math.round(one(seed, 1));
    const S = +one(s, 2), T = +one(th, 0.1), ang = (+one(an, 0) || 0) * Math.PI / 180;
    if (!(S > 0)) throw new Error("Spacing is metres, more than 0");
    if (!(T > 0)) throw new Error("Thickness is metres, more than 0");
    const dt = String(one(d, "") ?? "").trim().toLowerCase(), nm = /^(-?normal|bend)(?:\s+([-+]?\d*\.?\d+))?$/.exec(dt);
    const fixed = nm ? null : wallDirection(d) || [0, 0, 1], drop = nm && nm[2] ? +nm[2] : 0, shade = String(one(sh, "") || "stone").trim().toLowerCase() || "stone";
    if (!SHADES.includes(shade)) throw new Error("Shade takes " + SHADES.join(", "));
    const col = pathColours(b), P = b.P, V = [], tri = [], C = col ? [] : null, ca = Math.cos(ang), sa = Math.sin(ang);
    let rand = null, was = -1;
    everyAlong(b, S, (j, t, i) => {
      const a0 = b.start[i], end = b.start[i + 1], e = t > 0 ? j + 1 : j, lerp = (x, y) => x + (y - x) * t;
      if (i !== was) { rand = rng(s0 * 7919 + i * 104729 + 1); was = i; }
      const off = (2 * rand() - 1) * (lerp(Nn[j], Nn[e]) || 0), sc = lerp(Kk[j], Kk[e]), len = lerp(Ll[j], Ll[e]) * sc, dep = lerp(Hh[j], Hh[e]) * sc, T1 = T * sc;
      if (!(len > 0) || !(dep > 0) || !(T1 > 0)) return;
      const j0 = j + 1 < end ? j : j - 1;                            // the way the path goes there
      if (j0 < a0) return;
      let ax = P[3 * j0 + 3] - P[3 * j0], ay = P[3 * j0 + 4] - P[3 * j0 + 1], az = P[3 * j0 + 5] - P[3 * j0 + 2];
      const hl = Math.hypot(ax, ay), hx = hl > 1e-9 ? -ay / hl : 0, hy = hl > 1e-9 ? ax / hl : 0;      // square to the path in plan, to its left
      let u = fixed;
      if (!u) {                                                      // along the normal: left, right, or the inside of the turn (the way it bends over a few points)
        if (!(hl > 1e-9)) return;
        let side = nm[1] === "-normal" ? -1 : 1;
        if (nm[1] === "bend") {
          const p = Math.max(a0, j0 - 3), q = Math.min(end - 1, j0 + 4), m = Math.min(Math.max(j0, p + 1), q - 1);
          const t1x = P[3 * m] - P[3 * p], t1y = P[3 * m + 1] - P[3 * p + 1], t2x = P[3 * q] - P[3 * m], t2y = P[3 * q + 1] - P[3 * m + 1];
          side = t1x * t2y - t1y * t2x < 0 ? -1 : 1;
        }
        const ul = Math.hypot(1, drop);
        u = [side * hx / ul, side * hy / ul, drop / ul];
      }
      const along = ax * u[0] + ay * u[1] + az * u[2];
      ax -= along * u[0]; ay -= along * u[1]; az -= along * u[2];       // across the Direction
      const al = Math.hypot(ax, ay, az);
      if (!(al > 1e-9)) return;
      ax /= al; ay /= al; az /= al;
      const cx = u[1] * az - u[2] * ay, cy = u[2] * ax - u[0] * az, cz = u[0] * ay - u[1] * ax;
      const lx = ax * ca + cx * sa, ly = ay * ca + cy * sa, lz = az * ca + cz * sa;   // the slab's length, turned by Angle about the Direction
      const nx = u[1] * lz - u[2] * ly, ny = u[2] * lx - u[0] * lz, nz = u[0] * ly - u[1] * lx;   // its thickness
      const ox = lerp(P[3 * j], P[3 * e]) + hx * off, oy = lerp(P[3 * j + 1], P[3 * e + 1]) + hy * off, oz = lerp(P[3 * j + 2], P[3 * e + 2]);
      pushBox(V, tri, (p, q, r) => {
        const a = (p - 0.5) * len, w = q * dep, z = (r - 0.5) * T1;
        return [ox + lx * a + u[0] * w + nx * z, oy + ly * a + u[1] * w + ny * z, oz + lz * a + u[2] * w + nz * z];
      });
      if (C) { const r = Math.round(lerp(col[3 * j], col[3 * e])), g = Math.round(lerp(col[3 * j + 1], col[3 * e + 1])), bl = Math.round(lerp(col[3 * j + 2], col[3 * e + 2])); for (let k = 0; k < 24; k++) C.push(r, g, bl); }
    });
    const body = MS.mesh(Float32Array.from(V), Uint32Array.from(tri), C ? Uint8Array.from(C) : null);
    body.solid = shade;
    return [Tree.item(body)];
  } });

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
