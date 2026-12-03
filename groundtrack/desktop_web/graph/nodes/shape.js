/* motus · Nodes: motus > Shape as real geometry. What Grasshopper cannot say in one node: a shape along a path
   whose size at every point comes from the path's own data (speed * 0.5, tilt, any expression).
     Walls         Extrude By's walls as meshes: a height at every point, a direction, a base (the path, or a level)
     Pipe By       a tube along a path, its radius at every point; sides, caps (0 open, 1 flat, 2 round)
     Ribbon        a band along a path, its width at every point; flat about a normal, or upright along it
     Scatter Along points on and around a path, so many a metre, a spread across, a seed
     Fuse          spheres (or hanging capsules) along every path, unioned softly into one closed body (a field, surface nets)
     Slabs         thin rectangular slabs along every path, hanging along a direction, along the path or turned across it
     Floors        the paths cut at a level every so many m: a plate round where they cross (a soft outline), so thick
     Carve         a mass with the paths carved out of it (wide where slow): the volume the movement left
     Rooms         where the paths lingered as rooms, the paths between them as decks
     Camera Rooms  what each camera saw as a room, from the lens to where it saw people
     Anamorph      the drawing from one eye exactly, a volume from anywhere else: ribbons along the sight rays, or picture planes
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
import { wallDirection, SHADES, passNow } from "./motus.js";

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
  tip: "A tube along every path, its radius at every point from the paths' data (speed * 0.1). Caps: 0 open, 1 flat, 2 round. Shade (optional) as Extrude By's: stone, colour, plaster, dark; empty: the paths' colours.",
  inputs: [paths("C", "Paths"), { nick: "R", name: "Radius", type: "number", access: "tree", optional: true, value: 0.25 }, { nick: "S", name: "Sides", type: "integer", access: "tree", optional: true, value: 8 },
    { nick: "E", name: "Caps", type: "integer", access: "tree", optional: true, value: 1 }, { nick: "Sh", name: "Shade", type: "text", access: "tree", optional: true }],
  outputs: [{ nick: "P", name: "Pipes", ...MESH }],
  run: ([c, r, s, e, sh], node) => {
    if (!isPaths(c)) return [null];
    const b = c.values, R = perPoint(node, 1, b, one(r, 0.25), "Radius"), sides = Math.max(3, Math.min(64, Math.round(one(s, 8)))), caps = Math.round(one(e, 1)), col = pathColours(b);
    const shade = String(one(sh, "") || "").trim().toLowerCase();
    if (shade && !SHADES.includes(shade)) throw new Error("Shade takes " + SHADES.join(", "));
    return [eachPath(c, (a, z) => { const m = tube(b.P, a, z, R, sides, caps, col); if (shade) m.solid = shade; return m; })];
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
/** A sparse grid of cells V m wide over x0..x1, y0..y1, z0..z1: only bricks of 8 x 8 x 8 cells that are made (make) are kept,
    each with a field F (1e9 = far outside) and the nearest shape O; more fields by extra(brick). */
function sparse(x0, y0, z0, x1, y1, z1, V, maxCells, extra = null) {
  const nx = Math.ceil((x1 - x0) / V) + 1, ny = Math.ceil((y1 - y0) / V) + 1, nz = Math.ceil((z1 - z0) / V) + 1;
  const BX = (nx + 7) >> 3, BY = (ny + 7) >> 3, bricks = new Map(), list = [];
  const key = (bi, bj, bk) => bi + BX * (bj + BY * bk);
  const brickOf = (i, j, k) => (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? null : bricks.get(key(i >> 3, j >> 3, k >> 3)) || null);
  const cellOf = (i, j, k) => (i & 7) | ((j & 7) << 3) | ((k & 7) << 6);
  const make = (bi, bj, bk) => {
    const kk = key(bi, bj, bk);
    let br = bricks.get(kk);
    if (!br) {
      if ((list.length + 1) * 512 > maxCells) throw new Error(`more than ${(maxCells / 1e6).toFixed(1)} million cells: make the Voxel bigger, or take fewer paths`);
      br = { bi, bj, bk, F: new Float32Array(512).fill(FAR), O: new Int32Array(512).fill(-1), I: null };
      if (extra) extra(br);
      bricks.set(kk, br); list.push(br);
    }
    return br;
  };
  return { nx, ny, nz, x0, y0, z0, V, list, brickOf, cellOf, make, get: (bi, bj, bk) => bricks.get(key(bi, bj, bk)) || null };
}
const FAR = 1e9;
/** Round shapes into a field of the grid g (sparse): the distance to each capsule A -> B of radius R, joined by a soft minimum
    (K m; 0: hard) into g's field `field`; make: new bricks where a shape reaches (else only the bricks there are); own: the
    nearest shape's number into O. */
function stamp(g, field, A, B, R, K, make = true, own = true) {
  const { nx, ny, nz, x0, y0, z0, V } = g, n = R.length;
  for (let p = 0; p < n; p++) {
    const r = R[p];
    if (!(r > 0)) continue;
    const ax = A[3 * p], ay = A[3 * p + 1], az = A[3 * p + 2], bx = B[3 * p] - ax, by = B[3 * p + 1] - ay, bz = B[3 * p + 2] - az, bb = bx * bx + by * by + bz * bz, reach = r + K + 2 * V;
    const i0 = Math.max(0, Math.floor((Math.min(ax, ax + bx) - reach - x0) / V)), i1 = Math.min(nx - 1, Math.ceil((Math.max(ax, ax + bx) + reach - x0) / V));
    const j0 = Math.max(0, Math.floor((Math.min(ay, ay + by) - reach - y0) / V)), j1 = Math.min(ny - 1, Math.ceil((Math.max(ay, ay + by) + reach - y0) / V));
    const k0 = Math.max(0, Math.floor((Math.min(az, az + bz) - reach - z0) / V)), k1 = Math.min(nz - 1, Math.ceil((Math.max(az, az + bz) + reach - z0) / V));
    if (i0 > i1 || j0 > j1 || k0 > k1) continue;
    for (let bk = k0 >> 3; bk <= k1 >> 3; bk++) for (let bj = j0 >> 3; bj <= j1 >> 3; bj++) for (let bi = i0 >> 3; bi <= i1 >> 3; bi++) {
      const br = make ? g.make(bi, bj, bk) : g.get(bi, bj, bk);
      if (!br) continue;
      const F = br[field], O = br.O;
      for (let k = Math.max(k0, bk << 3), ke = Math.min(k1, (bk << 3) + 7); k <= ke; k++) {
        const pz = z0 + k * V - az;
        for (let j = Math.max(j0, bj << 3), je = Math.min(j1, (bj << 3) + 7); j <= je; j++) {
          const py = y0 + j * V - ay;
          for (let i = Math.max(i0, bi << 3), ie = Math.min(i1, (bi << 3) + 7); i <= ie; i++) {
            const px = x0 + i * V - ax, q = (i & 7) | ((j & 7) << 3) | ((k & 7) << 6);
            const h = bb > 0 ? Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / bb)) : 0;
            const dx = px - bx * h, dy = py - by * h, dz = pz - bz * h, d = Math.sqrt(dx * dx + dy * dy + dz * dz) - r, a = F[q];
            if (own && d < a) O[q] = p;                                // the nearest shape: its colour
            if (d < a + K) {
              if (K > 0) { const w = Math.max(K - Math.abs(a - d), 0) / K; F[q] = Math.min(a, d) - w * w * K * 0.25; }
              else F[q] = d;
            }
          }
        }
      }
    }
  }
}
/** Surface nets on the sparse grid g: a vertex in each cell its field F crosses 0 (at the mean of the crossings on its 12
    edges; a cell further than 2 V from the surface crosses none), a quad on each grid edge it crosses (the four cells round
    it), faces outwards. colourOf(i, j, k): r g b (0-255) at the grid point i j k (the cell's most inside corner), or null: white;
    no colourOf: no colours. */
function nets(g, colourOf = null) {
  const { list, brickOf, cellOf, nx, ny, nz, x0, y0, z0, V } = g;
  const Fat = (i, j, k) => { const b = brickOf(i, j, k); return b ? b.F[cellOf(i, j, k)] : FAR; };
  const CO = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const ED = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const INNER = [0, 1, 8, 9, 64, 65, 72, 73], gv = new Float64Array(8), near = 2 * V, P = [], col = colourOf ? [] : null;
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
        gv[e] = own ? F[c + INNER[e]] : Fat(i + CO[e][0], j + CO[e][1], k + CO[e][2]);
        if (gv[e] < 0) mask |= 1 << e;
        if (gv[e] < gv[lo]) lo = e;
      }
      if (mask === 0 || mask === 255) continue;
      let vx = 0, vy = 0, vz = 0, m = 0;
      for (const [e0, e1] of ED) {
        if (((mask >> e0) & 1) === ((mask >> e1) & 1)) continue;
        const t = gv[e0] / (gv[e0] - gv[e1]), a = CO[e0], b = CO[e1];
        vx += a[0] + t * (b[0] - a[0]); vy += a[1] + t * (b[1] - a[1]); vz += a[2] + t * (b[2] - a[2]); m++;
      }
      br.I[c] = P.length / 3;
      P.push(x0 + (i + vx / m) * V, y0 + (j + vy / m) * V, z0 + (k + vz / m) * V);
      if (col) { const q = colourOf(i + CO[lo][0], j + CO[lo][1], k + CO[lo][2]); if (q) col.push(q[0], q[1], q[2]); else col.push(255, 255, 255); }
    }
  }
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
  return outwards(MS.mesh(Float32Array.from(P), Uint32Array.from(tri), col ? Uint8Array.from(col) : null));
}
/** The same mesh with its faces turned so that the volume they close is positive (in place: a fresh mesh). */
function outwards(m) {
  const P = m.P, tri = m.tri;
  let vol = 0, ox = 0, oy = 0, oz = 0;
  const n = P.length / 3;
  for (let i = 0; i < n; i++) { ox += P[3 * i] / n; oy += P[3 * i + 1] / n; oz += P[3 * i + 2] / n; }
  for (let t = 0; t < tri.length; t += 3) {
    const a = 3 * tri[t], b = 3 * tri[t + 1], c = 3 * tri[t + 2];
    const ax = P[a] - ox, ay = P[a + 1] - oy, az = P[a + 2] - oz, bx = P[b] - ox, by = P[b + 1] - oy, bz = P[b + 2] - oz, cx = P[c] - ox, cy = P[c + 1] - oy, cz = P[c + 2] - oz;
    vol += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  if (vol < 0) for (let t = 0; t < tri.length; t += 3) { const x = tri[t + 1]; tri[t + 1] = tri[t + 2]; tri[t + 2] = x; }
  return m;
}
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
  const g = sparse(x0 - pad, y0 - pad, z0 - pad, x1 + pad, y1 + pad, z1 + pad, V, maxCells);
  stamp(g, "F", A, B, R, K, true, true);
  const colourOf = C ? (i, j, k) => { const b = g.brickOf(i, j, k), o = b ? b.O[g.cellOf(i, j, k)] : -1; return o >= 0 ? [C[3 * o], C[3 * o + 1], C[3 * o + 2]] : null; } : null;
  return nets(g, colourOf);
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

/* ---------- Floors: the paths cut at every level, a plate where they cross ---------- */
/** The plates: at every level z (from, from + S, ... up to the paths' top) the points where the paths cross it; round them a
    soft field (a disc of radius R at each, summed, cut at half: near points merge, a lone one gives a disc of 0.54 R); its
    outline (marching squares on a grid of V m) closed into a plate T thick, its top at the level. One closed mesh. */
export function floors(P, start, count, S, from, R, T, V, maxCells = 6e6) {
  const lv = new Map();                                               // level index -> [x, y, x, y, ...]
  let top = -Infinity;
  for (let i = 0; i < count; i++) for (let j = start[i]; j + 1 < start[i + 1]; j++) {
    const z0 = P[3 * j + 2], z1 = P[3 * j + 5];
    top = Math.max(top, z0, z1);
    const lo = Math.min(z0, z1), hi = Math.max(z0, z1);
    if (!(hi > lo)) continue;
    for (let k = Math.max(0, Math.floor((lo - from) / S) + 1); from + k * S <= hi; k++) {   // levels above lo, up to hi: a point on a level once
      const z = from + k * S;
      const t = (z - z0) / (z1 - z0);
      if (!lv.has(k)) lv.set(k, []);
      lv.get(k).push(P[3 * j] + (P[3 * j + 3] - P[3 * j]) * t, P[3 * j + 1] + (P[3 * j + 4] - P[3 * j + 1]) * t);
    }
  }
  const Pv = [], tri = [], keyOf = new Map();
  const vert = (x, y, z) => {                                          // welded: the plate is closed
    const key = Math.round(x * 1e4) + "," + Math.round(y * 1e4) + "," + Math.round(z * 1e4);
    let v = keyOf.get(key);
    if (v === undefined) { v = Pv.length / 3; Pv.push(x, y, z); keyOf.set(key, v); }
    return v;
  };
  const r2 = R * R, reach = Math.ceil(R / V), ISO = 0.5;
  for (const k of [...lv.keys()].sort((a, b) => a - b)) {
    const X = lv.get(k), z = from + k * S;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let q = 0; q < X.length; q += 2) { x0 = Math.min(x0, X[q]); x1 = Math.max(x1, X[q]); y0 = Math.min(y0, X[q + 1]); y1 = Math.max(y1, X[q + 1]); }
    x0 -= R + 2 * V; y0 -= R + 2 * V; x1 += R + 2 * V; y1 += R + 2 * V;
    const nx = Math.ceil((x1 - x0) / V) + 1, ny = Math.ceil((y1 - y0) / V) + 1;
    if (nx * ny > maxCells) throw new Error("Floors: the grid at " + z.toFixed(1) + " m is " + nx + " x " + ny + " cells: a bigger Voxel");
    const F = new Float32Array(nx * ny);
    for (let q = 0; q < X.length; q += 2) {
      const ix = Math.round((X[q] - x0) / V), iy = Math.round((X[q + 1] - y0) / V);
      for (let gy = Math.max(0, iy - reach); gy <= Math.min(ny - 1, iy + reach); gy++) for (let gx = Math.max(0, ix - reach); gx <= Math.min(nx - 1, ix + reach); gx++) {
        const dx = x0 + gx * V - X[q], dy = y0 + gy * V - X[q + 1], d2 = dx * dx + dy * dy;
        if (d2 < r2) { const w = 1 - d2 / r2; F[gy * nx + gx] += w * w; }
      }
    }
    const zb = z - T;
    for (let gy = 0; gy + 1 < ny; gy++) for (let gx = 0; gx + 1 < nx; gx++) {
      const c = [[gx, gy], [gx + 1, gy], [gx + 1, gy + 1], [gx, gy + 1]], f = c.map(([a, b]) => F[b * nx + a]);
      if (f[0] < ISO && f[1] < ISO && f[2] < ISO && f[3] < ISO) continue;
      const poly = [];                                                 // the inside of the cell, its corners anticlockwise: [x, y, on an edge]
      for (let e = 0; e < 4; e++) {
        const n = (e + 1) & 3, [ax, ay] = c[e], [bx, by] = c[n];
        if (f[e] >= ISO) poly.push([x0 + ax * V, y0 + ay * V, false]);
        if ((f[e] >= ISO) !== (f[n] >= ISO)) { const t = (ISO - f[e]) / (f[n] - f[e]); poly.push([x0 + (ax + (bx - ax) * t) * V, y0 + (ay + (by - ay) * t) * V, true]); }
      }
      const up = poly.map(([x, y]) => vert(x, y, z)), dn = poly.map(([x, y]) => vert(x, y, zb)), m = poly.length;
      for (let q = 1; q + 1 < m; q++) { tri.push(up[0], up[q], up[q + 1]); tri.push(dn[0], dn[q + 1], dn[q]); }
      for (let q = 0; q < m; q++) {                                    // the outline: from where it leaves the cell's inside to where it comes back
        const r = (q + 1) % m;
        if (poly[q][2] && poly[r][2]) tri.push(dn[q], dn[r], up[r], dn[q], up[r], up[q]);
      }
    }
  }
  return { mesh: MS.mesh(Float32Array.from(Pv), Uint32Array.from(tri)), levels: lv.size, top };
}

define({ id: "motus.floors", name: "Floors", nick: "Floors", tab: "motus", panel: "Shape", form: "tree",
  tip: "The paths cut at a level every Spacing m (the first at From): at each a plate round where they cross, Thickness m thick under the level. Reach: the soft outline's radius round a crossing (m; near crossings merge into one plate, a lone one is a disc of about half the Reach); Voxel: the outline's grid (m; smaller: finer, slower). Shade as Extrude By's: stone, colour, plaster, dark.",
  inputs: [paths("C", "Paths"), { nick: "S", name: "Spacing", type: "number", access: "tree", optional: true, value: 3.5 },
    { nick: "F", name: "From", type: "number", access: "tree", optional: true }, { nick: "R", name: "Reach", type: "number", access: "tree", optional: true, value: 4 },
    { nick: "T", name: "Thickness", type: "number", access: "tree", optional: true, value: 0.35 }, { nick: "V", name: "Voxel", type: "number", access: "tree", optional: true, value: 0.5 },
    { nick: "Sh", name: "Shade", type: "text", access: "tree", optional: true }],
  outputs: [{ nick: "B", name: "Floors", ...MESH }, { nick: "N", name: "Levels", type: "integer" }],
  run: ([c, s, f, r, t, v, sh]) => {
    if (!isPaths(c)) return [null, null];
    const b = c.values, S = +one(s, 3.5), R = +one(r, 4), T = +one(t, 0.35), V = +one(v, 0.5), from = f && f.count ? +one(f, S) : S;
    if (!(S > 0)) throw new Error("Spacing is metres, more than 0");
    if (!(R > 0)) throw new Error("Reach is metres, more than 0");
    if (!(T > 0)) throw new Error("Thickness is metres, more than 0");
    if (!(V >= 0.05)) throw new Error("Voxel is metres, 0.05 or more");
    const shade = String(one(sh, "") || "stone").trim().toLowerCase() || "stone";
    if (!SHADES.includes(shade)) throw new Error("Shade takes " + SHADES.join(", "));
    const out = floors(b.P, b.start, b.count, S, from, R, T, V);
    out.mesh.solid = shade;
    return [Tree.item(out.mesh), Tree.item(out.levels)];
  } });

/* ---------- Space: volumes made from the movement (Carve, Rooms, Camera Rooms) ---------- */
const PLASTER8 = [224, 214, 199];
/** A mass with the paths carved out of it. The mass: every place within E m of a sample capsule (A -> B; a soft union, K m)
    or, with o.top, a block from o.bottom (0) to o.top over the paths' plan (within E m of them in plan); cut flat at o.cut;
    o.slices [S, T, from]: only plates T m thick under every level from + k S; o.engrave (with o.top): the channels laid flat,
    so many m under the top (the plan of the paths cut into the block). The channels: the capsules again, of radius R
    each (wide where slow, narrow where fast, say), taken away, their edges rounded (o.edge m). C: r g b a capsule (0-255) or
    null: the channels' walls in their colours, the mass plaster; null: no colours. One closed body (surface nets). */
export function carve(A, B, R, C, o, maxCells = 3e7) {
  const n = R.length, V = o.V, E = o.E, K = o.K || 0, KC = o.edge === undefined ? 0.5 : o.edge, block = Number.isFinite(o.top);
  const bottom = Number.isFinite(o.bottom) ? o.bottom : 0, cut = Number.isFinite(o.cut) ? o.cut : Infinity, sl = o.slices || null;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let p = 0; p < n; p++) for (const S of [A, B]) {
    const x = S[3 * p], y = S[3 * p + 1], z = S[3 * p + 2];
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  if (!(n > 0) || !(x1 >= x0)) return MS.EMPTY();
  const pad = E + K + 3 * V;
  let zlo = z0 - pad, zhi = z1 + pad;
  if (block) { zlo = bottom - 3 * V; zhi = o.top + 3 * V; }
  zhi = Math.min(zhi, cut + 3 * V);
  if (!(zhi > zlo)) return MS.EMPTY();
  const g = sparse(x0 - pad, y0 - pad, zlo, x1 + pad, y1 + pad, zhi, V, maxCells, (br) => { br.M = new Float32Array(512).fill(FAR); br.H = new Float32Array(512).fill(FAR); });
  const { nx, ny, nz } = g;
  if (!block) stamp(g, "M", A, B, new Float64Array(n).fill(E), K, true, false);
  else {                                                               // the plan's distance to the paths, then the block over it
    const D2 = new Float32Array(nx * ny).fill(FAR), reach = E + K + 2 * V, gx0 = g.x0, gy0 = g.y0;
    for (let p = 0; p < n; p++) {
      const ax = A[3 * p], ay = A[3 * p + 1], bx = B[3 * p] - ax, by = B[3 * p + 1] - ay, bb = bx * bx + by * by;
      const i0 = Math.max(0, Math.floor((Math.min(ax, ax + bx) - reach - gx0) / V)), i1 = Math.min(nx - 1, Math.ceil((Math.max(ax, ax + bx) + reach - gx0) / V));
      const j0 = Math.max(0, Math.floor((Math.min(ay, ay + by) - reach - gy0) / V)), j1 = Math.min(ny - 1, Math.ceil((Math.max(ay, ay + by) + reach - gy0) / V));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const px = gx0 + i * V - ax, py = gy0 + j * V - ay, h = bb > 0 ? Math.min(1, Math.max(0, (px * bx + py * by) / bb)) : 0;
        const d = Math.hypot(px - bx * h, py - by * h) - E, q = j * nx + i, a = D2[q];
        if (d < a + K) { if (K > 0) { const w = Math.max(K - Math.abs(a - d), 0) / K; D2[q] = Math.min(a, d) - w * w * K * 0.25; } else D2[q] = d; }
      }
    }
    for (let bj = 0; bj << 3 < ny; bj++) for (let bi = 0; bi << 3 < nx; bi++) {
      let near = false;
      for (let j = bj << 3; j < Math.min(ny, (bj << 3) + 8) && !near; j++) for (let i = bi << 3; i < Math.min(nx, (bi << 3) + 8); i++) if (D2[j * nx + i] < 3 * V) { near = true; break; }
      if (!near) continue;
      for (let bk = 0; bk << 3 < nz; bk++) {
        const br = g.make(bi, bj, bk);
        for (let c = 0; c < 512; c++) {
          const i = (bi << 3) + (c & 7), j = (bj << 3) + ((c >> 3) & 7), k = (bk << 3) + (c >> 6);
          if (i >= nx || j >= ny || k >= nz) continue;
          const z = g.z0 + k * V;
          br.M[c] = Math.max(D2[j * nx + i], bottom - z, z - o.top);
        }
      }
    }
  }
  for (const br of g.list) {                                           // the cut and the slices: in z only
    if (!(cut < Infinity) && !sl) continue;
    for (let c = 0; c < 512; c++) {
      const z = g.z0 + ((br.bk << 3) + (c >> 6)) * V;
      let m = br.M[c];
      if (cut < Infinity) m = Math.max(m, z - cut);
      if (sl) { const [S, T, from] = sl, kk = Math.round((z - from + T / 2) / S), cz = from + kk * S - T / 2; m = Math.max(m, Math.abs(z - cz) - T / 2); }
      br.M[c] = m;
    }
  }
  if (block && Number.isFinite(o.engrave)) {                           // engraved: the channels laid flat, o.engrave m under the top
    const zt = o.top - o.engrave;
    A = Float64Array.from(A); B = Float64Array.from(B);
    for (let p = 0; p < n; p++) { A[3 * p + 2] = zt; B[3 * p + 2] = zt; }
  }
  stamp(g, "H", A, B, R, Math.min(KC, 1), false, true);
  for (const br of g.list) {                                           // the mass less the channels, a round edge where they meet
    const M = br.M, H = br.H, F = br.F;
    for (let c = 0; c < 512; c++) {
      const a = M[c], b = -H[c];
      if (KC > 0) { const w = Math.max(KC - Math.abs(a - b), 0) / KC; F[c] = Math.max(a, b) + w * w * KC * 0.25; } else F[c] = Math.max(a, b);
    }
  }
  const colourOf = C ? (i, j, k) => {
    const br = g.brickOf(i, j, k);
    if (!br) return null;
    const c = g.cellOf(i, j, k), q = br.O[c];
    return q >= 0 && -br.H[c] >= br.M[c] ? [C[3 * q], C[3 * q + 1], C[3 * q + 2]] : PLASTER8;
  } : null;
  return nets(g, colourOf);
}

/** Where the paths lingered, as rooms; how they went on between rooms, as passages. speed: a point's speed; a point slower
    than o.slow lingers there for the time it stands for (half the way to each neighbour, at its speed). The lingering summed
    in cells o.cell m wide (each cell with its 26 neighbours), the strongest o.keep share of the cells kept, joined where they
    touch: a room each (the o.most biggest by time; a box round its lingering points, turned to their main direction in plan or
    to o.align degrees, o.margin m more each side, at least o.minH m high). A path that leaves a room and later enters another
    links the two. Returns { rooms: [{ c: [x, y], u: [x, y], a: [lo, hi], b: [lo, hi], z: [lo, hi], dwell }], links: [[i, j, n]] }. */
export function rooms(P, start, count, speed, o) {
  const N = start[count], w = new Float64Array(N), cell = o.cell, slow = o.slow;
  const dist = (j, k) => Math.hypot(P[3 * k] - P[3 * j], P[3 * k + 1] - P[3 * j + 1], P[3 * k + 2] - P[3 * j + 2]);
  for (let i = 0; i < count; i++) for (let j = start[i]; j < start[i + 1]; j++) {
    const l = (j > start[i] ? dist(j - 1, j) / 2 : 0) + (j + 1 < start[i + 1] ? dist(j, j + 1) / 2 : 0);
    w[j] = l / Math.max(speed[j], 1);
  }
  const K3 = (a, b, c) => ((a + 2048) * 4096 + (b + 2048)) * 4096 + (c + 2048);
  const ci = (j) => [Math.floor(P[3 * j] / cell), Math.floor(P[3 * j + 1] / cell), Math.floor(P[3 * j + 2] / cell)];
  const own = new Map();
  for (let j = 0; j < N; j++) if (speed[j] < slow) { const [a, b, c] = ci(j), k = K3(a, b, c); own.set(k, (own.get(k) || 0) + w[j]); }
  if (!own.size) return { rooms: [], links: [] };
  const blur = new Map(), un = (k) => [Math.floor(k / 4096 / 4096) - 2048, (Math.floor(k / 4096) % 4096) - 2048, (k % 4096) - 2048];
  for (const [k, v] of own) { const [a, b, c] = un(k); for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const q = K3(a + dx, b + dy, c + dz); blur.set(q, (blur.get(q) || 0) + v); } }
  const vals = Array.from(blur.values()).sort((x, y) => x - y), thr = vals[Math.min(vals.length - 1, Math.max(0, Math.floor((1 - o.keep) * (vals.length - 1))))];
  const comp = new Map();
  let nc = 0;
  for (const [k, v] of blur) {                                         // the kept cells, joined where they touch (26 neighbours)
    if (v < thr || comp.has(k)) continue;
    const id = nc++, stack = [k];
    comp.set(k, id);
    while (stack.length) {
      const [a, b, c] = un(stack.pop());
      for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const q = K3(a + dx, b + dy, c + dz);
        if (!comp.has(q) && (blur.get(q) || 0) >= thr) { comp.set(q, id); stack.push(q); }
      }
    }
  }
  const pts = Array.from({ length: nc }, () => []), dw = new Float64Array(nc);
  for (let j = 0; j < N; j++) if (speed[j] < slow) { const [a, b, c] = ci(j), id = comp.get(K3(a, b, c)); if (id !== undefined) { pts[id].push(j); dw[id] += w[j]; } }
  const order = Array.from({ length: nc }, (_, i) => i).filter((i) => pts[i].length >= 3).sort((x, y) => dw[y] - dw[x]).slice(0, o.most);
  const out = order.map((id) => {
    const js = pts[id];
    let sw = 0, mx = 0, my = 0;
    for (const j of js) { sw += w[j]; mx += w[j] * P[3 * j]; my += w[j] * P[3 * j + 1]; }
    mx /= sw; my /= sw;
    let th;
    if (Number.isFinite(o.align)) th = o.align * Math.PI / 180;
    else {
      let xx = 0, xy = 0, yy = 0;
      for (const j of js) { const dx = P[3 * j] - mx, dy = P[3 * j + 1] - my; xx += w[j] * dx * dx; xy += w[j] * dx * dy; yy += w[j] * dy * dy; }
      th = 0.5 * Math.atan2(2 * xy, xx - yy);
    }
    const ux = Math.cos(th), uy = Math.sin(th);
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const j of js) {
      const dx = P[3 * j] - mx, dy = P[3 * j + 1] - my, a = dx * ux + dy * uy, b = -dx * uy + dy * ux, z = P[3 * j + 2];
      a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    }
    const m = o.margin;
    z0 -= m / 2; z1 = Math.max(z1 + m / 2, z0 + o.minH);
    return { c: [mx, my], u: [ux, uy], a: [a0 - m, a1 + m], b: [b0 - m, b1 + m], z: [z0, z1], dwell: dw[id] };
  });
  const inside = (r, x, y, z) => { const dx = x - r.c[0], dy = y - r.c[1], a = dx * r.u[0] + dy * r.u[1], b = -dx * r.u[1] + dy * r.u[0]; return a >= r.a[0] && a <= r.a[1] && b >= r.b[0] && b <= r.b[1] && z >= r.z[0] && z <= r.z[1]; };
  const links = new Map();
  for (let i = 0; i < count; i++) {
    let last = -1;
    for (let j = start[i]; j < start[i + 1]; j++) {
      let r = -1;
      for (let q = 0; q < out.length; q++) if (inside(out[q], P[3 * j], P[3 * j + 1], P[3 * j + 2])) { r = q; break; }
      if (r < 0 || r === last) continue;
      if (last >= 0) { const k = Math.min(last, r) + "," + Math.max(last, r); links.set(k, (links.get(k) || 0) + 1); }
      last = r;
    }
  }
  return { rooms: out, links: Array.from(links, ([k, v]) => [...k.split(",").map(Number), v]).sort((x, y) => y[2] - x[2]) };
}
/** A room's corner: s, t, h in 0..1 along its length, width and height. */
const roomAt = (r, s, t, h) => {
  const a = r.a[0] + (r.a[1] - r.a[0]) * s, b = r.b[0] + (r.b[1] - r.b[0]) * t;
  return [r.c[0] + a * r.u[0] - b * r.u[1], r.c[1] + a * r.u[1] + b * r.u[0], r.z[0] + (r.z[1] - r.z[0]) * h];
};
/** The rooms as boxes (kind solid or glass), or as open pavilions (open: a floor and a roof T thick, four posts). */
export function roomMeshes(list, kind, T) {
  const V = [], tri = [];
  for (const r of list) {
    if (kind !== "open") { pushBox(V, tri, (p, q, s) => roomAt(r, p, q, s)); continue; }
    const H = r.z[1] - r.z[0], h = Math.min(0.45, T / Math.max(H, 1e-6)), L = r.a[1] - r.a[0], W = r.b[1] - r.b[0], ps = Math.min(0.45, 2 * T / Math.max(L, 1e-6)), pt = Math.min(0.45, 2 * T / Math.max(W, 1e-6));
    pushBox(V, tri, (p, q, s) => roomAt(r, p, q, s * h));
    pushBox(V, tri, (p, q, s) => roomAt(r, p, q, 1 - h + s * h));
    for (const [s0, t0] of [[0, 0], [1 - ps, 0], [0, 1 - pt], [1 - ps, 1 - pt]]) pushBox(V, tri, (p, q, s) => roomAt(r, s0 + p * ps, t0 + q * pt, h + s * (1 - 2 * h)));
  }
  return MS.mesh(Float32Array.from(V), Uint32Array.from(tri));
}
/** A deck between the floors of two linked rooms (centre to centre), W m wide (× the root of how many paths link them), T thick. */
export function passageMeshes(list, links, W, T, least = 1) {
  const V = [], tri = [];
  for (const [i, j, n] of links) {
    if (n < least) continue;
    const A = [list[i].c[0], list[i].c[1], list[i].z[0]], B = [list[j].c[0], list[j].c[1], list[j].z[0]];
    const dx = B[0] - A[0], dy = B[1] - A[1], dz = B[2] - A[2], L = Math.hypot(dx, dy, dz), hl = Math.hypot(dx, dy);
    if (!(L > 1e-6)) continue;
    const ux = hl > 1e-9 ? -dy / hl : 1, uy = hl > 1e-9 ? dx / hl : 0, w = W * Math.sqrt(n) / 2;
    const tx = dx / L, ty = dy / L, tz = dz / L, nx = ty * 0 - tz * uy, ny = tz * ux - tx * 0, nz = tx * uy - ty * ux;
    pushBox(V, tri, (p, q, s) => [A[0] + dx * p + ux * (2 * q - 1) * w + nx * T * s, A[1] + dy * p + uy * (2 * q - 1) * w + ny * T * s, A[2] + dz * p + nz * T * s]);
  }
  return MS.mesh(Float32Array.from(V), Uint32Array.from(tri));
}

/** What one camera saw, as a room: from the camera at `at`, towards the points js of P (the paths it drew), framed on them
    (the mean way they lie; 2-98 % of them across and up), cut in o.nu x o.nv cells; in each the room reaches as far as
    o.reach (a share: 0.85 = past 85 % of the points seen there; cells with none take their neighbours'), smoothed o.smooth
    times; from the camera itself (a pyramid) or from o.near m; not below o.floor. The far wall in the colours seen there
    (col: r g b a point, 0-255), the rest plaster. One closed mesh. */
export function cameraRoom(P, js, at, col, o) {
  let tx = 0, ty = 0, tz = 0;
  for (const j of js) { const dx = P[3 * j] - at[0], dy = P[3 * j + 1] - at[1], dz = P[3 * j + 2] - at[2], l = Math.hypot(dx, dy, dz); if (l > 1e-6) { tx += dx / l; ty += dy / l; tz += dz / l; } }
  const tl = Math.hypot(tx, ty, tz);
  if (!(tl > 0)) return MS.EMPTY();
  const to = [tx / tl, ty / tl, tz / tl], hl = Math.hypot(to[0], to[1]) || 1, right = [to[1] / hl, -to[0] / hl, 0];
  const up = [right[1] * to[2] - right[2] * to[1], right[2] * to[0] - right[0] * to[2], right[0] * to[1] - right[1] * to[0]];
  const U = [], Vv = [], D = [], J = [];
  for (const j of js) {
    const dx = P[3 * j] - at[0], dy = P[3 * j + 1] - at[1], dz = P[3 * j + 2] - at[2], zc = dx * to[0] + dy * to[1] + dz * to[2];
    if (!(zc > 0.5)) continue;
    U.push((dx * right[0] + dy * right[1] + dz * right[2]) / zc); Vv.push((dx * up[0] + dy * up[1] + dz * up[2]) / zc); D.push(Math.hypot(dx, dy, dz)); J.push(j);
  }
  if (U.length < 3) return MS.EMPTY();
  const pc = (a, f) => { const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.max(0, Math.round(f * (s.length - 1))))]; };
  const u0 = pc(U, 0.02), u1 = pc(U, 0.98), v0 = pc(Vv, 0.02), v1 = pc(Vv, 0.98), nu = o.nu, nv = o.nv;
  if (!(u1 > u0) || !(v1 > v0)) return MS.EMPTY();
  const bins = Array.from({ length: nu * nv }, () => []), cs = new Float64Array(3 * nu * nv), cn = new Float64Array(nu * nv);
  for (let q = 0; q < U.length; q++) {
    const iu = Math.min(nu - 1, Math.max(0, Math.floor((U[q] - u0) / (u1 - u0) * nu))), iv = Math.min(nv - 1, Math.max(0, Math.floor((Vv[q] - v0) / (v1 - v0) * nv))), b = iv * nu + iu;
    bins[b].push(D[q]);
    if (col) { const j = J[q]; cs[3 * b] += col[3 * j]; cs[3 * b + 1] += col[3 * j + 1]; cs[3 * b + 2] += col[3 * j + 2]; cn[b]++; }
  }
  const far = new Float64Array(nu * nv).fill(NaN), rgb = new Float64Array(3 * nu * nv).fill(NaN);
  bins.forEach((a, b) => { if (a.length) { far[b] = pc(a, o.reach); if (cn[b]) for (let k = 0; k < 3; k++) rgb[3 * b + k] = cs[3 * b + k] / cn[b]; } });
  const nb = (b) => { const iu = b % nu, iv = (b / nu) | 0, out = []; for (let dv = -1; dv <= 1; dv++) for (let du = -1; du <= 1; du++) { const a = iu + du, c = iv + dv; if ((du || dv) && a >= 0 && a < nu && c >= 0 && c < nv) out.push(c * nu + a); } return out; };
  for (let pass = 0; pass < nu + nv; pass++) {                         // the empty cells take their neighbours'
    let left = 0;
    const f2 = far.slice(), r2 = rgb.slice();
    for (let b = 0; b < nu * nv; b++) {
      if (far[b] === far[b]) continue;
      let s = 0, m = 0, sr = 0, sg = 0, sb = 0, mc = 0;
      for (const q of nb(b)) { if (far[q] === far[q]) { s += far[q]; m++; } if (rgb[3 * q] === rgb[3 * q]) { sr += rgb[3 * q]; sg += rgb[3 * q + 1]; sb += rgb[3 * q + 2]; mc++; } }
      if (m) f2[b] = s / m; else left++;
      if (mc) { r2[3 * b] = sr / mc; r2[3 * b + 1] = sg / mc; r2[3 * b + 2] = sb / mc; }
    }
    far.set(f2); rgb.set(r2);
    if (!left) break;
  }
  for (let s = 0; s < o.smooth; s++) {
    const f2 = far.slice();
    for (let b = 0; b < nu * nv; b++) { const q = nb(b).filter((x) => Math.abs((x % nu) - (b % nu)) + Math.abs(((x / nu) | 0) - ((b / nu) | 0)) === 1); if (q.length) f2[b] = 0.5 * far[b] + 0.5 * q.reduce((t, x) => t + far[x], 0) / q.length; }
    far.set(f2);
  }
  const corner = (iu, iv, arr, k = 0, st = 1) => {                     // a corner's value: the mean of the cells round it
    let s = 0, m = 0;
    for (const [a, c] of [[iu - 1, iv - 1], [iu, iv - 1], [iu - 1, iv], [iu, iv]]) if (a >= 0 && a < nu && c >= 0 && c < nv) { const v = arr[st * (c * nu + a) + k]; if (v === v) { s += v; m++; } }
    return m ? s / m : NaN;
  };
  const dir = (iu, iv) => {
    const u = u0 + (u1 - u0) * iu / nu, v = v0 + (v1 - v0) * iv / nv, x = right[0] * u + up[0] * v + to[0], y = right[1] * u + up[1] * v + to[1], z = right[2] * u + up[2] * v + to[2], l = Math.hypot(x, y, z);
    return [x / l, y / l, z / l];
  };
  const floor = Number.isFinite(o.floor) ? o.floor : -Infinity, near = o.near > 0 ? o.near : 0;
  const Pv = [], Cv = [], tri = [];
  const put = (p, c) => { Pv.push(p[0], p[1], Math.max(floor, p[2])); Cv.push(c[0], c[1], c[2]); return Pv.length / 3 - 1; };
  const at3 = (iu, iv, d) => { const q = dir(iu, iv); return [at[0] + q[0] * d, at[1] + q[1] * d, at[2] + q[2] * d]; };
  const W = nu + 1, farAt = (iu, iv) => corner(iu, iv, far), seen = (iu, iv) => { const c = [0, 1, 2].map((k) => corner(iu, iv, rgb, k, 3)); return c[0] === c[0] ? c.map(Math.round) : PLASTER8; };
  const fv = [], nvx = [];
  for (let iv = 0; iv <= nv; iv++) for (let iu = 0; iu <= nu; iu++) fv.push(put(at3(iu, iv, Math.max(near + 0.5, farAt(iu, iv))), col ? seen(iu, iv) : PLASTER8));
  if (near) for (let iv = 0; iv <= nv; iv++) for (let iu = 0; iu <= nu; iu++) nvx.push(put(at3(iu, iv, near), PLASTER8));
  for (let iv = 0; iv < nv; iv++) for (let iu = 0; iu < nu; iu++) {
    const a = iv * W + iu, b = a + 1, c = a + W + 1, d = a + W;
    tri.push(fv[a], fv[b], fv[c], fv[a], fv[c], fv[d]);
    if (near) tri.push(nvx[a], nvx[c], nvx[b], nvx[a], nvx[d], nvx[c]);
  }
  const ring = [];                                                     // the frame's edge, once round
  for (let iu = 0; iu < nu; iu++) ring.push([iu, 0]);
  for (let iv = 0; iv < nv; iv++) ring.push([nu, iv]);
  for (let iu = nu; iu > 0; iu--) ring.push([iu, nv]);
  for (let iv = nv; iv > 0; iv--) ring.push([0, iv]);
  const apex = near ? -1 : put(at, PLASTER8);
  for (let k = 0; k < ring.length; k++) {                              // the sides: their own vertices (a crisp edge), plaster
    const [a, b] = [ring[k], ring[(k + 1) % ring.length]];
    const fa = put(at3(a[0], a[1], Math.max(near + 0.5, farAt(a[0], a[1]))), PLASTER8), fb = put(at3(b[0], b[1], Math.max(near + 0.5, farAt(b[0], b[1]))), PLASTER8);
    if (near) { const na = put(at3(a[0], a[1], near), PLASTER8), nb2 = put(at3(b[0], b[1], near), PLASTER8); tri.push(fa, nb2, fb, fa, na, nb2); }
    else tri.push(fa, apex, fb);
  }
  for (let t = 0; t < tri.length; t += 3) {                            // each face outwards: away from the camera's axis, or from the camera
    const a = 3 * tri[t], b = 3 * tri[t + 1], c = 3 * tri[t + 2];
    const ex = Pv[b] - Pv[a], ey = Pv[b + 1] - Pv[a + 1], ez = Pv[b + 2] - Pv[a + 2], fx = Pv[c] - Pv[a], fy = Pv[c + 1] - Pv[a + 1], fz = Pv[c + 2] - Pv[a + 2];
    const nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx;
    const mx = (Pv[a] + Pv[b] + Pv[c]) / 3 - at[0], my = (Pv[a + 1] + Pv[b + 1] + Pv[c + 1]) / 3 - at[1], mz = (Pv[a + 2] + Pv[b + 2] + Pv[c + 2]) / 3 - at[2];
    const along = mx * to[0] + my * to[1] + mz * to[2], side = t >= 6 * nu * nv * (near ? 2 : 1);
    const ox = side ? mx - to[0] * along : mx, oy = side ? my - to[1] * along : my, oz = side ? mz - to[2] * along : mz;
    const nearFace = !side && near && Math.floor(t / 6) % 2 === 1;
    if ((nx * ox + ny * oy + nz * oz > 0) === !!nearFace) { const x = tri[t + 1]; tri[t + 1] = tri[t + 2]; tri[t + 2] = x; }
  }
  return MS.mesh(Float32Array.from(Pv), Uint32Array.from(tri), col ? Uint8Array.from(Cv) : null);
}

/** Every S m along each path a sample; a capsule from each to the next (A -> B), its radius the two's mean (Rr: a point's),
    its colour the first's (col: r g b a point, or null). */
function capsules(b, S, Rr, col) {
  const A = [], B = [], R = [], C = col ? [] : null, P = b.P;
  let last = null, was = -1;
  everyAlong(b, S, (j, t, i) => {
    const e = t > 0 ? j + 1 : j, lerp = (x, y) => x + (y - x) * t;
    const p = [lerp(P[3 * j], P[3 * e]), lerp(P[3 * j + 1], P[3 * e + 1]), lerp(P[3 * j + 2], P[3 * e + 2])], r = lerp(Rr[j], Rr[e]);
    const c = col ? [0, 1, 2].map((k) => Math.round(lerp(col[3 * j + k], col[3 * e + k]))) : null;
    if (i === was && last) { A.push(...last.p); B.push(...p); R.push((last.r + r) / 2); if (C) C.push(...last.c); }
    last = { p, r, c }; was = i;
  });
  return { A: Float64Array.from(A), B: Float64Array.from(B), R: Float64Array.from(R), C: C ? Uint8Array.from(C) : null };
}
const SPACE_SHADES = [...SHADES, "glass"];
/** A shade input: one of SPACE_SHADES (glass: drawn see-through, its edges as lines). */
function spaceShade(sh, fallback) {
  const s = String(one(sh, "") || fallback).trim().toLowerCase() || fallback;
  if (!SPACE_SHADES.includes(s)) throw new Error("Shade takes " + SPACE_SHADES.join(", "));
  return s;
}
const shaded = (m, s) => { if (s !== "glass") m.solid = s; return m; };

define({ id: "motus.carve", name: "Carve", nick: "Carve", tab: "motus", panel: "Shape", form: "tree",
  tip: "A mass with the paths carved out of it: the volume is what the movement left, the paths the voids through it. The mass: everything within Reach m of the paths (Blend: its softness), or, with a Height, a block from the ground (0) up to it over the paths' plan; Cut: flat at that height; Slices \"S T\": only plates T m thick every S m (a sliced model); Engrave (with a Height): the paths laid flat that many m under the block's top, their plan cut into it. The channels: a tube along every path, its Radius at every point from the data (wide where slow: 2.5 - 2 * speed share), rounded where they meet the mass. Spacing: the samples along the paths (m); Voxel: the grid (m). Shade: colour (the channels in the paths' colours, the mass plaster), stone, plaster, dark, glass.",
  inputs: [paths("C", "Paths"), { nick: "R", name: "Radius", type: "number", access: "tree", optional: true, value: 1.5 },
    { nick: "E", name: "Reach", type: "number", access: "tree", optional: true, value: 6 }, { nick: "H", name: "Height", type: "number", access: "tree", optional: true },
    { nick: "K", name: "Blend", type: "number", access: "tree", optional: true, value: 3 }, { nick: "Cu", name: "Cut", type: "number", access: "tree", optional: true },
    { nick: "Sl", name: "Slices", type: "text", access: "tree", optional: true }, { nick: "S", name: "Spacing", type: "number", access: "tree", optional: true, value: 2 },
    { nick: "V", name: "Voxel", type: "number", access: "tree", optional: true, value: 0.8 }, { nick: "Sh", name: "Shade", type: "text", access: "tree", optional: true },
    { nick: "En", name: "Engrave", type: "number", access: "tree", optional: true }],
  outputs: [{ nick: "B", name: "Body", ...MESH }],
  run: ([c, r, e, h, k, cu, sl, s, v, sh, en], node) => {
    if (!isPaths(c)) return [null];
    const b = c.values, Rr = perPoint(node, 1, b, one(r, 1.5), "Radius"), E = +one(e, 6), K = +one(k, 3), S = +one(s, 2), V = +one(v, 0.8);
    if (!(E > 0)) throw new Error("Reach is metres, more than 0");
    if (!(S > 0)) throw new Error("Spacing is metres, more than 0");
    if (!(V >= 0.1)) throw new Error("Voxel is metres, 0.1 or more");
    const top = h && h.count ? +one(h) : NaN, cut = cu && cu.count ? +one(cu) : NaN;
    let slices = null;
    const st = String(one(sl, "") || "").trim();
    if (st) {
      const q = st.split(/[\s,]+/).map(Number);
      if (!(q[0] > 0) || !(q[1] > 0) || q[1] >= q[0]) throw new Error("Slices: \"S T\": a plate T m thick every S m (T less than S), from an optional third number");
      slices = [q[0], q[1], Number.isFinite(q[2]) ? q[2] : q[0]];
    }
    const shade = spaceShade(sh, "colour"), cap = capsules(b, S, Rr, shade === "colour" ? pathColours(b) : null);
    const engrave = en && en.count ? +one(en) : NaN;
    if (Number.isFinite(engrave) && !Number.isFinite(top)) throw new Error("Engrave cuts the paths' plan into a block: give it a Height");
    const body = carve(cap.A, cap.B, cap.R, cap.C, { E, K, V, top, cut, slices, bottom: 0, engrave });
    return [Tree.item(shaded(body, shade))];
  } });

define({ id: "motus.rooms", name: "Rooms", nick: "Rooms", tab: "motus", panel: "Shape", form: "tree",
  tip: "Where the paths lingered, as rooms; where they went on from one to another, as passages. A point slower than Slow lingers for the time it stands for; the lingering summed in cells Cell m wide, the strongest Keep share of them kept and joined where they touch: a room each (the Most biggest), a box round its lingering, turned to its main direction (or to Align degrees, the same for all), Margin m more each side, at least Height m high. Kind: solid, open (a floor, a roof and four posts) or glass. A path that leaves one room and later enters another links them: a deck between their floors, Width m wide (x the root of how many paths), when at least Least paths do. Thickness: the plates and decks (m). Shade as Extrude By's, or glass.",
  inputs: [paths("C", "Paths"), { nick: "Sl", name: "Slow", type: "number", access: "tree", optional: true, value: 15 },
    { nick: "Ce", name: "Cell", type: "number", access: "tree", optional: true, value: 4 }, { nick: "Kp", name: "Keep", type: "number", access: "tree", optional: true, value: 0.3 },
    { nick: "N", name: "Most", type: "integer", access: "tree", optional: true, value: 12 }, { nick: "M", name: "Margin", type: "number", access: "tree", optional: true, value: 1 },
    { nick: "H", name: "Height", type: "number", access: "tree", optional: true, value: 3 }, { nick: "A", name: "Align", type: "number", access: "tree", optional: true },
    { nick: "Ki", name: "Kind", type: "text", access: "tree", optional: true }, { nick: "W", name: "Width", type: "number", access: "tree", optional: true, value: 1.2 },
    { nick: "T", name: "Thickness", type: "number", access: "tree", optional: true, value: 0.4 }, { nick: "L", name: "Least", type: "integer", access: "tree", optional: true, value: 2 },
    { nick: "Sh", name: "Shade", type: "text", access: "tree", optional: true }],
  outputs: [{ nick: "R", name: "Rooms", ...MESH }, { nick: "P", name: "Passages", ...MESH }, { nick: "N", name: "Count", type: "integer" }],
  run: ([c, sl, ce, kp, n, m, h, al, ki, w, t, l, sh]) => {
    if (!isPaths(c)) return [null, null, null];
    const b = c.values;
    if (!b.point.speed) throw new Error("the paths carry no speed");
    const o = { slow: +one(sl, 15), cell: +one(ce, 4), keep: +one(kp, 0.3), most: Math.max(1, Math.round(one(n, 12))), margin: +one(m, 1), minH: +one(h, 3), align: al && al.count ? +one(al) : NaN };
    if (!(o.cell > 0)) throw new Error("Cell is metres, more than 0");
    if (!(o.keep > 0 && o.keep <= 1)) throw new Error("Keep is a share, more than 0, at most 1");
    const kind = String(one(ki, "") || "solid").trim().toLowerCase() || "solid";
    if (!["solid", "open", "glass"].includes(kind)) throw new Error("Kind takes solid, open, glass");
    const T = +one(t, 0.4), shade = spaceShade(sh, kind === "glass" ? "glass" : "plaster");
    const out = rooms(b.P, b.start, b.count, b.point.speed.values, o);
    const R = shaded(roomMeshes(out.rooms, kind, T), shade), Ps = shaded(passageMeshes(out.rooms, out.links, +one(w, 1.2), T, Math.round(one(l, 2))), shade === "glass" ? "plaster" : shade);
    return [Tree.item(R), Tree.item(Ps), Tree.item(out.rooms.length)];
  } });

define({ id: "motus.camera_rooms", name: "Camera Rooms", nick: "CamRooms", tab: "motus", panel: "Shape", form: "tree",
  tip: "What each camera saw, as a room (a camera obscura): from the camera, towards the paths it drew (each path's camera), framed on them; cut in Grid \"u v\" cells across and up, in each the room reaching as far as Reach (a share: 0.85 = past 85 % of the paths seen there), Smooth times calmed; from the camera itself or from Near m on; not below Floor. The far wall in the colours seen there (Shade colour), the rest plaster; stone, plaster, dark, glass. A room a camera.",
  inputs: [paths("C", "Paths"), { nick: "G", name: "Grid", type: "text", access: "tree", optional: true }, { nick: "R", name: "Reach", type: "number", access: "tree", optional: true, value: 0.85 },
    { nick: "Sm", name: "Smooth", type: "integer", access: "tree", optional: true, value: 2 }, { nick: "N", name: "Near", type: "number", access: "tree", optional: true, value: 0 },
    { nick: "F", name: "Floor", type: "number", access: "tree", optional: true }, { nick: "Sh", name: "Shade", type: "text", access: "tree", optional: true }],
  outputs: [{ nick: "R", name: "Rooms", ...MESH }, { nick: "N", name: "Names", type: "text" }],
  run: ([c, gr, re, sm, ne, fl, sh]) => {
    if (!isPaths(c)) return [null, null];
    const b = c.values, cam = b.path.camera;
    if (!cam || cam.kind !== "name") throw new Error("the paths carry no camera");
    const q = String(one(gr, "") || "12 6").trim().split(/[\s,x]+/).map((x) => Math.round(+x)), nu = q[0] || 12, nv = q[1] || nu;
    if (!(nu >= 1 && nv >= 1 && nu * nv <= 10000)) throw new Error("Grid: \"u v\", whole numbers from 1");
    const o = { nu, nv, reach: Math.min(1, Math.max(0, +one(re, 0.85))), smooth: Math.max(0, Math.round(one(sm, 2))), near: Math.max(0, +one(ne, 0)), floor: fl && fl.count ? +one(fl) : NaN };
    const shade = spaceShade(sh, "colour"), col = shade === "colour" || shade === "glass" ? pathColours(b) : null;
    const num = (s) => { const m = /(\d{3,})\D*$/.exec(String(s)); return m ? m[1] : String(s); };
    const rigs = new Map();
    for (const g of passNow().rigs || []) if (g && g.camera && !rigs.has(num(g.name))) { const k = g.camera, off = g.offset || [0, 0, 0]; rigs.set(num(g.name), [k.C[0] + off[0], k.C[1] + off[1], k.C[2] + off[2]]); }
    const by = new Map();
    for (let i = 0; i < b.count; i++) {
      const name = cam.names[cam.values[i]], key = num(name);
      if (!rigs.has(key)) continue;
      if (!by.has(key)) by.set(key, { name, js: [] });
      for (let j = b.start[i]; j < b.start[i + 1]; j++) by.get(key).js.push(j);
    }
    if (!by.size) throw new Error("no camera of the pass drew these paths");
    const keys = [...by.keys()].sort(), meshes = keys.map((k) => shaded(cameraRoom(b.P, by.get(k).js, rigs.get(k), col, o), shade));
    return [Tree.list(meshes), Tree.list(keys.map((k) => by.get(k).name))];
  } });

/* ---------- Anamorph: a volume that is the film's frame from one eye, and opens up from anywhere else ---------- */
/** The view's frame: axis (the eye to the target), right (level), up. */
function eyeFrame(eye, target) {
  let ax = target[0] - eye[0], ay = target[1] - eye[1], az = target[2] - eye[2];
  const l = Math.hypot(ax, ay, az) || 1; ax /= l; ay /= l; az /= l;
  const hl = Math.hypot(ax, ay) || 1, right = [ay / hl, -ax / hl, 0];
  return { axis: [ax, ay, az], right, up: [right[1] * az - right[2] * ay, right[2] * ax - right[0] * az, right[0] * ay - right[1] * ax] };
}
/** Rays: every path swept along its own sight rays from the eye: at each point a ribbon from D·F m nearer the eye to D·(1-F)
    m beyond (D: a point's depth). From the eye each ribbon is seen edge-on: the drawing exactly; from anywhere else, a volume. */
export function anamorphRays(P, start, count, eye, D, F, col = null) {
  const V = [], tri = [], C = col ? [] : null;
  for (let i = 0; i < count; i++) {
    const a = start[i], e = start[i + 1];
    if (e - a < 2) continue;
    const v0 = V.length / 3;
    for (let j = a; j < e; j++) {
      let ux = P[3 * j] - eye[0], uy = P[3 * j + 1] - eye[1], uz = P[3 * j + 2] - eye[2];
      const l = Math.hypot(ux, uy, uz) || 1; ux /= l; uy /= l; uz /= l;
      const n = D[j] * F, f = D[j] * (1 - F);
      V.push(P[3 * j] - ux * n, P[3 * j + 1] - uy * n, P[3 * j + 2] - uz * n, P[3 * j] + ux * f, P[3 * j + 1] + uy * f, P[3 * j + 2] + uz * f);
      if (C) C.push(col[3 * j], col[3 * j + 1], col[3 * j + 2], col[3 * j], col[3 * j + 1], col[3 * j + 2]);
    }
    for (let k = 0; k + 1 < e - a; k++) { const p = v0 + 2 * k; tri.push(p, p + 1, p + 3, p, p + 3, p + 2); }
  }
  return MS.mesh(Float32Array.from(V), Uint32Array.from(tri), C ? Uint8Array.from(C) : null);
}
/** Planes: the drawing on N picture planes square to the view (from the eye to the target), spread over the depths it really
    has (2-98 %): each point slid along its sight ray onto the nearest plane, a path broken where it changes plane. From the eye
    nothing moves. Returns { P, cut (the points after which a path breaks), depths, panels: per plane the points' extent in its
    right / up [r0, r1, u0, u1] (null: none) }. Points behind the eye (nearer than 0.5 m along the view) stay where they are. */
export function anamorphPlanes(P, start, count, eye, target, N) {
  const { axis } = eyeFrame(eye, target), fr = eyeFrame(eye, target), n = start[count];
  const zv = new Float64Array(n);
  for (let j = 0; j < n; j++) zv[j] = (P[3 * j] - eye[0]) * axis[0] + (P[3 * j + 1] - eye[1]) * axis[1] + (P[3 * j + 2] - eye[2]) * axis[2];
  const front = Array.from(zv).filter((z) => z > 0.5).sort((x, y) => x - y);
  if (!front.length) return { P: Float32Array.from(P), cut: new Uint8Array(n), depths: [], panels: [] };
  const pc = (f) => front[Math.min(front.length - 1, Math.max(0, Math.round(f * (front.length - 1))))], d0 = pc(0.02), d1 = pc(0.98);
  const depths = Array.from({ length: N }, (_, k) => (N === 1 ? (d0 + d1) / 2 : d0 + (d1 - d0) * k / (N - 1)));
  const Q = Float32Array.from(P), plane = new Int32Array(n).fill(-1), ext = depths.map(() => [Infinity, -Infinity, Infinity, -Infinity]);
  for (let j = 0; j < n; j++) {
    if (!(zv[j] > 0.5)) continue;
    let k = 0;
    for (let q = 1; q < N; q++) if (Math.abs(depths[q] - zv[j]) < Math.abs(depths[k] - zv[j])) k = q;
    const s = depths[k] / zv[j];
    for (let c = 0; c < 3; c++) Q[3 * j + c] = eye[c] + (P[3 * j + c] - eye[c]) * s;
    plane[j] = k;
    const dx = Q[3 * j] - eye[0], dy = Q[3 * j + 1] - eye[1], dz = Q[3 * j + 2] - eye[2], r = dx * fr.right[0] + dy * fr.right[1] + dz * fr.right[2], u = dx * fr.up[0] + dy * fr.up[1] + dz * fr.up[2], x = ext[k];
    x[0] = Math.min(x[0], r); x[1] = Math.max(x[1], r); x[2] = Math.min(x[2], u); x[3] = Math.max(x[3], u);
  }
  const cut = new Uint8Array(n);
  for (let i = 0; i < count; i++) for (let j = start[i]; j + 1 < start[i + 1]; j++) if (plane[j] !== plane[j + 1]) cut[j] = 1;
  return { P: Q, cut, depths, panels: ext.map((x) => (x[0] <= x[1] ? x : null)), frame: fr };
}
/** The panels: per plane a rectangle (or a slab T thick, behind the plane) in the view's right / up, at its depth; frame W > 0:
    only its edge, four bars W m square. */
export function anamorphPanels(eye, fr, depths, rects, T, W = 0) {
  const V = [], tri = [];
  depths.forEach((d, k) => {
    const r = rects[k];
    if (!r) return;
    const at = (a, b, back) => [0, 1, 2].map((c) => eye[c] + fr.axis[c] * (d + back) + fr.right[c] * a + fr.up[c] * b);
    if (W > 0) {
      const bar = (a0, a1, b0, b1) => pushBox(V, tri, (p, q, s) => at(a0 + (a1 - a0) * p, b0 + (b1 - b0) * q, 0.05 + s * W));
      bar(r[0], r[1], r[2], r[2] + W); bar(r[0], r[1], r[3] - W, r[3]); bar(r[0], r[0] + W, r[2] + W, r[3] - W); bar(r[1] - W, r[1], r[2] + W, r[3] - W);
      return;
    }
    if (T > 0) pushBox(V, tri, (p, q, s) => at(r[0] + (r[1] - r[0]) * p, r[2] + (r[3] - r[2]) * q, 0.05 + s * T));
    else { const v0 = V.length / 3; for (const [p, q] of [[0, 0], [1, 0], [1, 1], [0, 1]]) V.push(...at(r[0] + (r[1] - r[0]) * p, r[2] + (r[3] - r[2]) * q, 0.05)); tri.push(v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3); }
  });
  return MS.mesh(Float32Array.from(V), Uint32Array.from(tri));
}
/** The same points as paths broken after every point marked in cut (the data kept; a path's own data to each of its parts). */
function breakPaths(b, cut, P) {
  const st = [0], from = [];
  for (let i = 0; i < b.count; i++) {
    for (let j = b.start[i]; j < b.start[i + 1]; j++) if (cut[j] && j + 1 < b.start[i + 1]) { st.push(j + 1); from.push(i); }
    st.push(b.start[i + 1]); from.push(i);
  }
  const pathCols = {};
  for (const [k, c] of Object.entries(b.path)) { const v = new c.values.constructor(from.length); from.forEach((i, q) => { v[q] = c.values[i]; }); pathCols[k] = Object.freeze({ kind: c.kind, values: v, names: c.names }); }
  const closed = b.closed ? Uint8Array.from(from.map((i) => b.closed[i])) : null;
  return { paths: new Paths(P, Uint32Array.from(st), b.point, Object.freeze(pathCols), closed, null, b.look), from };
}
const xyz = (t, what) => {
  const v = t && t.count ? (t.stride === 3 ? Array.from(t.values.subarray ? t.values.subarray(0, 3) : t.values.slice(0, 3)) : String(t.values[0]).trim().replace(/[{}]/g, "").split(/[\s,]+/).map(Number)) : null;
  if (!v || v.length < 3 || !v.slice(0, 3).every(Number.isFinite)) throw new Error(what + ": x y z (m), e.g. -196 -173 48");
  return v.slice(0, 3);
};

define({ id: "motus.anamorph", name: "Anamorph", nick: "Anamorph", tab: "motus", panel: "Shape", form: "tree",
  tip: "A volume that is exactly the drawing from one eye (a film camera's place) and opens up from anywhere else. Kind rays: every path swept along its own sight rays from the Eye into a ribbon Depth m long (from the data: slow longer), Front the share of it nearer the eye; edge-on from the eye. Kind planes: the drawing slid along its sight rays onto Planes picture planes square to the view (Eye to Target), spread over the depths it really has, each path broken where it changes plane; Lines: the drawing so moved; Panels: each plane's board round its lines (Margin m), Thickness m (0: a sheet); Kind frames: the same planes, each board only its frame, bars Thickness m square (0.4). Shade as Extrude By's, or glass.",
  inputs: [paths("C", "Paths"), { nick: "E", name: "Eye", type: "text", access: "tree" }, { nick: "T", name: "Target", type: "text", access: "tree", optional: true },
    { nick: "K", name: "Kind", type: "text", access: "tree", optional: true }, { nick: "D", name: "Depth", type: "number", access: "tree", optional: true, value: 6 },
    { nick: "F", name: "Front", type: "number", access: "tree", optional: true, value: 0.5 }, { nick: "N", name: "Planes", type: "integer", access: "tree", optional: true, value: 6 },
    { nick: "M", name: "Margin", type: "number", access: "tree", optional: true, value: 2 }, { nick: "Th", name: "Thickness", type: "number", access: "tree", optional: true, value: 0 },
    { nick: "Sh", name: "Shade", type: "text", access: "tree", optional: true }],
  outputs: [{ nick: "B", name: "Body", ...MESH }, { nick: "L", name: "Lines", type: "curve" }],
  run: ([c, e, t, k, d, f, n, m, th, sh], node) => {
    if (!isPaths(c)) return [null, null];
    const b = c.values, eye = xyz(e, "Eye"), kind = String(one(k, "") || "rays").trim().toLowerCase() || "rays";
    if (!["rays", "planes", "frames"].includes(kind)) throw new Error("Kind takes rays, planes, frames");
    if (kind === "rays") {
      const shade = spaceShade(sh, "colour"), D = perPoint(node, 4, b, one(d, 6), "Depth"), F = Math.min(1, Math.max(0, +one(f, 0.5)));
      return [Tree.item(shaded(anamorphRays(b.P, b.start, b.count, eye, D, F, shade === "colour" || shade === "glass" ? pathColours(b) : null), shade)), c];
    }
    const target = xyz(t, "Target"), N = Math.max(1, Math.min(64, Math.round(one(n, 6)))), M = +one(m, 2), T = Math.max(0, +one(th, 0)), shade = spaceShade(sh, "glass");
    const out = anamorphPlanes(b.P, b.start, b.count, eye, target, N), br = breakPaths(b, out.cut, out.P);
    const offsets = [0];                                                // the tree's branches over the broken paths
    for (let q = 0, i = 0; q < c.shape.paths.length; q++) { const end = c.shape.offsets[q + 1]; while (i < br.from.length && br.from[i] < end) i++; offsets.push(i); }
    const rects = out.panels.map((r) => (r ? [r[0] - M, r[1] + M, r[2] - M, r[3] + M] : null));
    const panels = shaded(anamorphPanels(eye, out.frame || eyeFrame(eye, target), out.depths, rects, T, kind === "frames" ? Math.max(0.05, T || 0.4) : 0), kind === "frames" && !(sh && sh.count) ? "plaster" : shade);
    return [Tree.item(panels), new Tree(br.paths, new Shape(c.shape.paths, offsets))];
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
