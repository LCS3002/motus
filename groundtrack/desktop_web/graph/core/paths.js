/* motus · Nodes: the Curve batch. Many paths in a few columns: P (x y z of every point, float32), start
   (where each path begins, paths + 1), data that every point carries (speed, time, kind ...), data that
   every path carries (camera, track, class ...), and which paths are closed. A node gets a batch and gives
   a new one; columns that did not change are shared, never copied or changed in place.

   The data rules of plans/node_editor/00_README.md, as helpers:
     keep         the points moved: new P, everything else shared
     follow       points selected, reordered or repeated (also: a new vertex takes the data of the point it came from)
     interpolate  new points on the same path: numbers linearly, names from the nearer point, angles the short way
     blend        two batches of the same layout: numbers as the positions, names from A below 0.5, else B
     concat       batches joined; a datum one side lacks is empty there (NaN, or the name "")
   A data column: { kind: "number" | "angle" | "name", values, names? } (name: codes into names; angle: degrees).
   No DOM, no three.js. */

/** A data column. */
export const column = (kind, values, names = null) => Object.freeze({ kind, values, names });
const EMPTY = Object.freeze({});

export class Paths {
  /** P: Float32Array 3n. start: Uint32Array, paths + 1, start[0] = 0. point / path: { name: column }. closed: Uint8Array or null. */
  constructor(P, start, point = EMPTY, path = EMPTY, closed = null, nurbs = null, look = null) {
    if (P.length !== 3 * start[start.length - 1]) throw new Error("paths: P has " + P.length / 3 + " points, start wants " + start[start.length - 1]);
    this.P = P; this.start = start; this.point = point; this.path = path; this.closed = closed;
    this.nurbs = nurbs;                                             // { degree, knots, weights } per path where it is one, else null
    this.look = look;                                               // how the view draws it: { colour, trim, walls }, or null (Live's look)
    Object.freeze(this);
  }
  get count() { return this.start.length - 1; }
  get points() { return this.start[this.start.length - 1]; }
  /** As a tree's column: an item is a path. */
  get length() { return this.start.length - 1; }
  slice(a, b) { return a === 0 && b === this.count ? this : gather(this, Array.from({ length: b - a }, (_, i) => a + i)); }
  size(i) { return this.start[i + 1] - this.start[i]; }
  /** One path's points: a view. */
  pointsOf(i) { return this.P.subarray(3 * this.start[i], 3 * this.start[i + 1]); }
  /** One path's values of a point datum: a view. */
  dataOf(i, name) { return this.point[name].values.subarray(this.start[i], this.start[i + 1]); }
  /** A path datum as it reads: the name, or the number. */
  read(name, i) { const c = this.path[name]; return c.kind === "name" ? c.names[c.values[i]] : c.values[i]; }

  /** keep: the same paths with moved points. */
  keep(P) { return new Paths(P, this.start, this.point, this.path, this.closed, null, this.look); }
  /** The same paths drawn another way: the given keys over the look it has. */
  withLook(look) { return new Paths(this.P, this.start, this.point, this.path, this.closed, this.nurbs, Object.freeze({ ...(this.look || {}), ...look })); }
  /** The same geometry with one point datum set or replaced (null: taken away). */
  withPoint(name, col) { return new Paths(this.P, this.start, set(this.point, name, col), this.path, this.closed, this.nurbs, this.look); }
  withPath(name, col) { return new Paths(this.P, this.start, this.point, set(this.path, name, col), this.closed, this.nurbs, this.look); }
}
function set(cols, name, col) {
  const o = { ...cols };
  if (col) o[name] = col; else delete o[name];
  return Object.freeze(o);
}
const like = (a, n) => new a.constructor(n);

/** Whole paths chosen, in the order given (Cull, Sort, Split By, List Item on a batch). */
export function gather(b, ids) {
  const m = ids.length, start = new Uint32Array(m + 1);
  for (let k = 0; k < m; k++) start[k + 1] = start[k] + b.size(ids[k]);
  const n = start[m], P = new Float32Array(3 * n), point = {};
  const names = Object.keys(b.point), outs = names.map((nm) => like(b.point[nm].values, n));
  for (let k = 0; k < m; k++) {
    const a = b.start[ids[k]], e = b.start[ids[k] + 1], at = start[k];
    P.set(b.P.subarray(3 * a, 3 * e), 3 * at);
    for (let c = 0; c < names.length; c++) outs[c].set(b.point[names[c]].values.subarray(a, e), at);
  }
  names.forEach((nm, c) => { point[nm] = column(b.point[nm].kind, outs[c], b.point[nm].names); });
  const path = {};
  for (const nm of Object.keys(b.path)) {
    const src = b.path[nm], v = like(src.values, m);
    for (let k = 0; k < m; k++) v[k] = src.values[ids[k]];
    path[nm] = column(src.kind, v, src.names);
  }
  let closed = null;
  if (b.closed) { closed = new Uint8Array(m); for (let k = 0; k < m; k++) closed[k] = b.closed[ids[k]]; }
  return new Paths(P, start, Object.freeze(point), Object.freeze(path), closed, b.nurbs ? Array.from(ids, (i) => b.nurbs[i]) : null, b.look);
}

/** follow: new paths whose points are points of b (from[j]: the point each comes from; owner[k]: the path of b
    that new path k belongs to, for its path data). */
export function follow(b, from, start, owner) {
  const n = from.length, P = new Float32Array(3 * n), point = {};
  for (let j = 0; j < n; j++) { const s = 3 * from[j]; P[3 * j] = b.P[s]; P[3 * j + 1] = b.P[s + 1]; P[3 * j + 2] = b.P[s + 2]; }
  for (const nm of Object.keys(b.point)) {
    const src = b.point[nm], v = like(src.values, n);
    for (let j = 0; j < n; j++) v[j] = src.values[from[j]];
    point[nm] = column(src.kind, v, src.names);
  }
  return new Paths(P, start, Object.freeze(point), pathData(b, owner), null, null, b.look);
}
function pathData(b, owner) {
  const path = {};
  for (const nm of Object.keys(b.path)) {
    const src = b.path[nm], v = like(src.values, owner.length);
    for (let k = 0; k < owner.length; k++) v[k] = src.values[owner[k]];
    path[nm] = column(src.kind, v, src.names);
  }
  return Object.freeze(path);
}
const shortWay = (a, b, t) => { let d = (((b - a) % 360) + 540) % 360 - 180; if (d === -180 && b > a) d = 180; return a + d * t; };

/** interpolate: new points on b's paths. Point j lies between points from[j] and from[j] + 1 of b, at[j] (0-1) of
    the way (at 0: the point itself; the last point of a path: from = it, at = 0). */
export function interpolate(b, from, at, start, owner) {
  const n = from.length, P = new Float32Array(3 * n), point = {};
  for (let j = 0; j < n; j++) {
    const s = 3 * from[j], t = at[j];
    if (t === 0) { P[3 * j] = b.P[s]; P[3 * j + 1] = b.P[s + 1]; P[3 * j + 2] = b.P[s + 2]; continue; }
    for (let c = 0; c < 3; c++) P[3 * j + c] = b.P[s + c] + (b.P[s + 3 + c] - b.P[s + c]) * t;
  }
  for (const nm of Object.keys(b.point)) {
    const src = b.point[nm], x = src.values, v = like(x, n);
    if (src.kind === "name") for (let j = 0; j < n; j++) v[j] = x[at[j] < 0.5 ? from[j] : from[j] + 1];
    else if (src.kind === "angle") for (let j = 0; j < n; j++) v[j] = at[j] === 0 ? x[from[j]] : shortWay(x[from[j]], x[from[j] + 1], at[j]);
    else for (let j = 0; j < n; j++) v[j] = at[j] === 0 ? x[from[j]] : x[from[j]] + (x[from[j] + 1] - x[from[j]]) * at[j];
    point[nm] = column(src.kind, v, src.names);
  }
  return new Paths(P, start, Object.freeze(point), pathData(b, owner), null, null, b.look);
}

/** blend: a and b have the same layout (the same start); t is one number or one a point. */
export function blend(a, b, t) {
  if (a.points !== b.points || a.count !== b.count) throw new Error("blend: the two batches are not laid out alike");
  const n = a.points, each = typeof t !== "number", P = new Float32Array(3 * n), point = {};
  for (let j = 0; j < n; j++) { const w = each ? t[j] : t; for (let c = 0; c < 3; c++) P[3 * j + c] = a.P[3 * j + c] + (b.P[3 * j + c] - a.P[3 * j + c]) * w; }
  for (const nm of Object.keys(a.point)) {
    const x = a.point[nm], y = b.point[nm];
    if (!y || y.kind !== x.kind) continue;                          // a datum only one has: not carried
    const v = like(x.values, n);
    if (x.kind === "name") {
      const same = x.names === y.names, names = same ? x.names : x.names.concat(y.names.filter((s) => !x.names.includes(s)));
      const map = same ? null : y.names.map((s) => names.indexOf(s));
      for (let j = 0; j < n; j++) v[j] = (each ? t[j] : t) < 0.5 ? x.values[j] : same ? y.values[j] : map[y.values[j]];
      point[nm] = column("name", v, names);
      continue;
    }
    for (let j = 0; j < n; j++) { const w = each ? t[j] : t; v[j] = x.kind === "angle" ? shortWay(x.values[j], y.values[j], w) : x.values[j] + (y.values[j] - x.values[j]) * w; }
    point[nm] = column(x.kind, v);
  }
  return new Paths(P, a.start, Object.freeze(point), (typeof t === "number" ? t : 0) < 0.5 ? a.path : b.path, a.closed, null);
}

function joined(cols, counts, total) {                              // one datum over several batches; a batch without it: empty
  const first = cols.find((c) => c);
  if (first.kind === "name") {
    const names = [""], v = new Uint16Array(total);
    let at = 0;
    cols.forEach((c, k) => {
      if (c) { const map = c.names.map((s) => { let i = names.indexOf(s); if (i < 0) { i = names.length; names.push(s); } return i; }); for (let j = 0; j < counts[k]; j++) v[at + j] = map[c.values[j]]; }
      at += counts[k];
    });
    return column("name", v, names);
  }
  const v = new (first.values instanceof Float64Array ? Float64Array : Float32Array)(total);
  let at = 0;
  cols.forEach((c, k) => { if (c) v.set(c.values, at); else v.fill(NaN, at, at + counts[k]); at += counts[k]; });
  return column(first.kind, v);
}
/** concat: batches joined into one, in order. */
export function concat(batches) {
  const bs = batches.filter((b) => b && b.count);
  if (bs.length === 1) return bs[0];
  const n = bs.reduce((s, b) => s + b.points, 0), m = bs.reduce((s, b) => s + b.count, 0);
  const P = new Float32Array(3 * n), start = new Uint32Array(m + 1);
  let at = 0, k = 0;
  for (const b of bs) { P.set(b.P, 3 * at); for (let i = 0; i < b.count; i++) start[++k] = at + b.start[i + 1]; at += b.points; }
  const point = {}, path = {};
  for (const nm of new Set(bs.flatMap((b) => Object.keys(b.point)))) point[nm] = joined(bs.map((b) => b.point[nm]), bs.map((b) => b.points), n);
  for (const nm of new Set(bs.flatMap((b) => Object.keys(b.path)))) path[nm] = joined(bs.map((b) => b.path[nm]), bs.map((b) => b.count), m);
  let closed = null;
  if (bs.some((b) => b.closed)) { closed = new Uint8Array(m); let q = 0; for (const b of bs) { if (b.closed) closed.set(b.closed, q); q += b.count; } }
  const looked = bs.find((b) => b.look);                             // how the first of them is drawn
  return new Paths(P, start, Object.freeze(point), Object.freeze(path), closed, null, looked ? looked.look : null);
}

/* ---------- measures ---------- */

/** Metres along its path at every point (0 at each path's first). */
export function distances(b) {
  const d = new Float32Array(b.points);
  for (let i = 0; i < b.count; i++) {
    let s = 0;
    for (let j = b.start[i] + 1; j < b.start[i + 1]; j++) { s += Math.hypot(b.P[3 * j] - b.P[3 * j - 3], b.P[3 * j + 1] - b.P[3 * j - 2], b.P[3 * j + 2] - b.P[3 * j - 1]); d[j] = s; }
  }
  return d;
}
/** Every path's length in metres. */
export function lengths(b, d = distances(b)) {
  const L = new Float64Array(b.count);
  for (let i = 0; i < b.count; i++) if (b.size(i)) L[i] = d[b.start[i + 1] - 1];
  return L;
}

/* ---------- NURBS: kept as degree, control points, weights and knots, sampled when drawn ---------- */

/** A point of a NURBS curve at parameter u (de Boor). cp: 3 numbers a control point; knots: cp + degree + 1 of them. */
export function nurbsPoint(degree, cp, weights, knots, u, out = [0, 0, 0]) {
  const n = cp.length / 3 - 1, lo = knots[degree], hi = knots[n + 1];
  u = Math.min(Math.max(u, lo), hi);
  let k = degree;
  if (u >= hi) { k = n; while (k > degree && knots[k] >= hi) k--; } else while (k < n && knots[k + 1] <= u) k++;
  const d = [];
  for (let j = 0; j <= degree; j++) { const i = k - degree + j, w = weights ? weights[i] : 1; d.push([cp[3 * i] * w, cp[3 * i + 1] * w, cp[3 * i + 2] * w, w]); }
  for (let r = 1; r <= degree; r++) for (let j = degree; j >= r; j--) {
    const i = k - degree + j, den = knots[i + degree - r + 1] - knots[i], a = den ? (u - knots[i]) / den : 0;
    for (let c = 0; c < 4; c++) d[j][c] = (1 - a) * d[j - 1][c] + a * d[j][c];
  }
  const w = d[degree][3] || 1;
  out[0] = d[degree][0] / w; out[1] = d[degree][1] / w; out[2] = d[degree][2] / w;
  return out;
}
/** A NURBS curve as a polyline no further than `tolerance` (m) from it: spans halved until the middle is on the chord. */
export function sampleNurbs(degree, cp, weights, knots, tolerance = 0.01, maxDepth = 12) {
  const n = cp.length / 3 - 1, pts = [], at = (u) => nurbsPoint(degree, cp, weights, knots, u, [0, 0, 0]);
  const add = (u0, p0, u1, p1, depth) => {
    const um = (u0 + u1) / 2, pm = at(um);
    const dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2], L = Math.hypot(dx, dy, dz) || 1;
    const ex = pm[0] - p0[0], ey = pm[1] - p0[1], ez = pm[2] - p0[2];
    const off = Math.hypot(ey * dz - ez * dy, ez * dx - ex * dz, ex * dy - ey * dx) / L;
    if (depth < maxDepth && (off > tolerance || (depth < 2 && degree > 1))) { add(u0, p0, um, pm, depth + 1); add(um, pm, u1, p1, depth + 1); }
    else pts.push(p1[0], p1[1], p1[2]);
  };
  let u0 = knots[degree], p0 = at(u0);
  pts.push(p0[0], p0[1], p0[2]);
  for (let k = degree; k <= n; k++) {
    const u1 = knots[k + 1];
    if (u1 <= u0) continue;
    const p1 = at(u1);
    if (degree === 1) pts.push(p1[0], p1[1], p1[2]); else add(u0, p0, u1, p1, 0);
    u0 = u1; p0 = p1;
  }
  return Float32Array.from(pts);
}

/* ---------- a camera of a pass, as paths ---------- */

const KINDS = ["solid", "predicted", "stitched", "interpolated", "dropped"], CAUSES = ["none", "footage", "live"];
const DROPPED = 4, NOT_YET = 255;
/**
 * What the machine drew of one camera, as a batch: one path per track and part, in the track's own order.
 * tracks: Live's parseTracks result (tid, frame, t, speed, cls, index { order, starts }).
 * drawing: a pass's camera (unpackPass: X, part, kind, cause), or null: the run as it lies (tracks.X, all solid
 * unless the footage's own src says a guess).
 * A dropped or not yet drawn point ends the path there and is left out ("cut", as Live draws it); with
 * dropped: "bridge" the path goes on over it. Paths of one point are left out.
 * classes: the names of tracks.cls's codes, if known. Point data: time (s), speed (m/s), frame, kind, cause.
 * Path data: track, part, class.
 */
export function fromTracks(tracks, drawing = null, { dropped = "cut", classes = null, minPoints = 2 } = {}) {
  const { order, starts } = tracks.index, X = drawing ? drawing.X : tracks.X;
  const from = [], start = [0], track = [], part = [], cls = [];
  const out = (i) => drawing && (drawing.kind[i] === DROPPED || drawing.kind[i] === NOT_YET);
  for (let k = 0; k + 1 < starts.length; k++) {
    let begun = from.length, p = -1;
    const close = (i) => {
      if (from.length - begun >= minPoints) { start.push(from.length); track.push(tracks.tid[i]); part.push(p < 0 ? 0 : p); cls.push(tracks.cls[i]); }
      else from.length = begun;
      begun = from.length;
    };
    let last = order[starts[k]];
    for (let r = starts[k]; r < starts[k + 1]; r++) {
      const i = order[r];
      if (out(i)) { if (dropped === "cut") { close(last); p = -1; } continue; }
      const q = drawing ? drawing.part[i] : 0;
      if (p >= 0 && q !== p) close(last);
      p = q; from.push(i); last = i;
    }
    close(last);
  }
  const n = from.length, P = new Float32Array(3 * n), time = new Float32Array(n), speed = new Float32Array(n), frame = new Uint32Array(n);
  const kind = new Uint8Array(n), cause = new Uint8Array(n);
  for (let j = 0; j < n; j++) {
    const i = from[j];
    P[3 * j] = X[3 * i]; P[3 * j + 1] = X[3 * i + 1]; P[3 * j + 2] = X[3 * i + 2];
    time[j] = tracks.t[i]; speed[j] = tracks.speed[i]; frame[j] = tracks.frame[i];
    kind[j] = drawing ? drawing.kind[i] : tracks.src[i] ? 1 : 0;
    cause[j] = drawing ? drawing.cause[i] : tracks.src[i] ? 1 : 0;
  }
  const names = classes || Array.from({ length: 256 }, (_, c) => String(c));
  return new Paths(P, Uint32Array.from(start),
    Object.freeze({ time: column("number", time), speed: column("number", speed), frame: column("number", frame), kind: column("name", kind, KINDS), cause: column("name", cause, CAUSES) }),
    Object.freeze({ track: column("number", Uint32Array.from(track)), part: column("number", Uint16Array.from(part)), class: column("name", Uint8Array.from(cls), names) }));
}
