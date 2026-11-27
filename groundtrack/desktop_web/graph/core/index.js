/* motus · Nodes: finding what is near. A uniform grid for points (the nearest, all within a radius) and a tree
   of boxes for the segments of a batch of paths (the closest place on any path, the segments that reach into a
   box). Each is built once for its geometry and found again by that geometry's identity (gridOf, segmentsOf):
   a column is never changed in place, so the same array is the same points.
   The grid's cells lie in x and y (a site is flat next to its width); distances are in x, y and z.
   plans/node_editor/02_core.md. No DOM. */

const sq = (x) => x * x;

export class Grid {
  /** P: Float32Array, x y z a point. cell: the cell's side in metres (0: about two points a cell). */
  constructor(P, cell = 0) {
    const n = P.length / 3;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < n; i++) { const x = P[i * 3], y = P[i * 3 + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (!n) x0 = y0 = x1 = y1 = 0;
    const w = x1 - x0, h = y1 - y0;
    if (!(cell > 0)) cell = Math.sqrt(2 * (w || 1) * (h || 1) / Math.max(1, n)) || 1;
    this.P = P; this.n = n; this.x0 = x0; this.y0 = y0;
    this.nx = Math.max(1, Math.min(4096, Math.ceil(w / cell))); this.ny = Math.max(1, Math.min(4096, Math.ceil(h / cell)));
    this.cw = w / this.nx || cell; this.ch = h / this.ny || cell;
    const cells = this.nx * this.ny, at = new Uint32Array(n), start = new Uint32Array(cells + 1);
    for (let i = 0; i < n; i++) { const c = this._cx(P[i * 3]) + this._cy(P[i * 3 + 1]) * this.nx; at[i] = c; start[c + 1]++; }
    for (let c = 0; c < cells; c++) start[c + 1] += start[c];
    const fill = start.slice(0, cells), order = new Uint32Array(n);
    for (let i = 0; i < n; i++) order[fill[at[i]]++] = i;
    this.start = start; this.order = order;                         // cell c holds the points order[start[c] .. start[c + 1]]
  }
  _cx(x) { const c = Math.floor((x - this.x0) / this.cw); return c < 0 ? 0 : c >= this.nx ? this.nx - 1 : c; }
  _cy(y) { const c = Math.floor((y - this.y0) / this.ch); return c < 0 ? 0 : c >= this.ny ? this.ny - 1 : c; }
  /** Every point no further than r from (x, y, z): their numbers, pushed onto out. In no order. */
  within(x, y, z, r, out = []) {
    const P = this.P, r2 = r * r, a = this._cx(x - r), b = this._cx(x + r), c = this._cy(y - r), d = this._cy(y + r);
    if (x + r < this.x0 || y + r < this.y0 || x - r > this.x0 + this.cw * this.nx || y - r > this.y0 + this.ch * this.ny) return out;
    for (let cy = c; cy <= d; cy++) for (let k = this.start[a + cy * this.nx], e = this.start[b + cy * this.nx + 1]; k < e; k++) {
      const i = this.order[k];
      if (sq(P[i * 3] - x) + sq(P[i * 3 + 1] - y) + sq(P[i * 3 + 2] - z) <= r2) out.push(i);
    }
    return out;
  }
  /** The point nearest to (x, y, z), no further than max: its number, or -1. skip: a point not to be found (itself). */
  nearest(x, y, z, max = Infinity, skip = -1) {
    if (!this.n) return -1;
    const P = this.P, nx = this.nx, ny = this.ny, qx = Math.floor((x - this.x0) / this.cw), qy = Math.floor((y - this.y0) / this.ch), c = Math.min(this.cw, this.ch);
    const far = Math.max(Math.abs(qx), Math.abs(qx - (nx - 1)), Math.abs(qy), Math.abs(qy - (ny - 1)));
    let best = -1, b2 = max * max;
    const cellRow = (cy, xa, xb) => {                                // the cells xa..xb of row cy, where the grid has them
      if (cy < 0 || cy >= ny) return;
      if (xa < 0) xa = 0;
      if (xb >= nx) xb = nx - 1;
      if (xa > xb) return;
      for (let k = this.start[xa + cy * nx], e = this.start[xb + cy * nx + 1]; k < e; k++) {
        const i = this.order[k], d = sq(P[i * 3] - x) + sq(P[i * 3 + 1] - y) + sq(P[i * 3 + 2] - z);
        if (d < b2 && i !== skip) { b2 = d; best = i; }
      }
    };
    /* rings of cells around the point's own: after ring k nothing unseen is nearer than k cells */
    for (let k = Math.max(0, -qx, qx - (nx - 1), -qy, qy - (ny - 1)); k <= far; k++) {
      if (k === 0) cellRow(qy, qx, qx);
      else {
        cellRow(qy - k, qx - k, qx + k); cellRow(qy + k, qx - k, qx + k);
        for (let cy = Math.max(0, qy - k + 1), e = Math.min(ny - 1, qy + k - 1); cy <= e; cy++) { cellRow(cy, qx - k, qx - k); cellRow(cy, qx + k, qx + k); }
      }
      if (b2 <= sq(k * c)) break;
    }
    return best;
  }
}

const LEAF = 8;
/* a number's 16 bits spread to every second bit */
const spread = (v) => { v = (v | (v << 8)) & 0x00ff00ff; v = (v | (v << 4)) & 0x0f0f0f0f; v = (v | (v << 2)) & 0x33333333; return (v | (v << 1)) & 0x55555555; };

export class Segments {
  /** The segments of a batch of paths (core/paths.js): a segment is named by its first point's number. */
  constructor(batch) {
    const P = batch.P, start = batch.start, np = start.length - 1;
    let m = 0;
    for (let p = 0; p < np; p++) m += Math.max(0, start[p + 1] - start[p] - 1);
    const seg = new Uint32Array(m);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, j = 0;
    for (let p = 0; p < np; p++) for (let i = start[p]; i < start[p + 1] - 1; i++) {
      seg[j++] = i;
      const x = (P[i * 3] + P[i * 3 + 3]) / 2, y = (P[i * 3 + 1] + P[i * 3 + 4]) / 2;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    /* in the order of a curve that fills the plane (Morton), so neighbours in the order are neighbours on the ground */
    const kx = 65535 / ((x1 - x0) || 1), ky = 65535 / ((y1 - y0) || 1), key = new Uint32Array(m);
    for (let k = 0; k < m; k++) { const i = seg[k]; key[k] = (spread(((P[i * 3] + P[i * 3 + 3]) / 2 - x0) * kx) | (spread(((P[i * 3 + 1] + P[i * 3 + 4]) / 2 - y0) * ky) << 1)) >>> 0; }
    let a = seg, b = new Uint32Array(m), ka = key, kb = new Uint32Array(m);
    const count = new Uint32Array(256);
    for (let shift = 0; shift < 32; shift += 8) {                   // sorted by the key, a byte at a time
      count.fill(0);
      for (let k = 0; k < m; k++) count[(ka[k] >>> shift) & 255]++;
      for (let c = 0, s = 0; c < 256; c++) { const t = count[c]; count[c] = s; s += t; }
      for (let k = 0; k < m; k++) { const to = count[(ka[k] >>> shift) & 255]++; b[to] = a[k]; kb[to] = ka[k]; }
      [a, b] = [b, a]; [ka, kb] = [kb, ka];
    }
    this.P = P; this.seg = a; this.count = m;
    /* a tree of halves of that order: node k covers seg[first[k] .. last[k]], its box is box[6k ..]; kid[k] and kid[k] + 1 are its halves (0: a leaf) */
    const max = Math.max(1, 4 * Math.ceil(m / LEAF));
    this.first = new Uint32Array(max); this.last = new Uint32Array(max); this.kid = new Uint32Array(max); this.box = new Float32Array(max * 6);
    this.nodes = 1;
    if (m) this._build(0, 0, m); else this.box.fill(NaN, 0, 6);
  }
  _build(k, lo, hi) {
    const P = this.P, B = this.box;
    this.first[k] = lo; this.last[k] = hi;
    if (hi - lo <= LEAF) {
      let a = Infinity, b = Infinity, c = Infinity, d = -Infinity, e = -Infinity, f = -Infinity;
      for (let s = lo; s < hi; s++) for (let q = this.seg[s] * 3, end = q + 6; q < end; q += 3) {
        if (P[q] < a) a = P[q]; if (P[q] > d) d = P[q];
        if (P[q + 1] < b) b = P[q + 1]; if (P[q + 1] > e) e = P[q + 1];
        if (P[q + 2] < c) c = P[q + 2]; if (P[q + 2] > f) f = P[q + 2];
      }
      B[k * 6] = a; B[k * 6 + 1] = b; B[k * 6 + 2] = c; B[k * 6 + 3] = d; B[k * 6 + 4] = e; B[k * 6 + 5] = f;
      return;
    }
    const l = this.nodes, r = l + 1, mid = (lo + hi) >> 1;
    this.nodes += 2; this.kid[k] = l;
    this._build(l, lo, mid); this._build(r, mid, hi);
    for (let q = 0; q < 3; q++) { B[k * 6 + q] = Math.min(B[l * 6 + q], B[r * 6 + q]); B[k * 6 + 3 + q] = Math.max(B[l * 6 + 3 + q], B[r * 6 + 3 + q]); }
  }
  /** How far (squared) a box is from a point: 0 inside. */
  _far(k, x, y, z) {
    const B = this.box, q = k * 6;
    const dx = x < B[q] ? B[q] - x : x > B[q + 3] ? x - B[q + 3] : 0, dy = y < B[q + 1] ? B[q + 1] - y : y > B[q + 4] ? y - B[q + 4] : 0, dz = z < B[q + 2] ? B[q + 2] - z : z > B[q + 5] ? z - B[q + 5] : 0;
    return dx * dx + dy * dy + dz * dz;
  }
  /** The place on any segment closest to (x, y, z), no further than max: { segment, t (0 at its first point to 1), distance, point }, or null. */
  closest(x, y, z, max = Infinity) {
    if (!this.count) return null;
    /* the nearest point of the paths is on a segment: nothing further than it has to be looked at (a hair more, for
       the rounding; a path of one point has no segment, and then everything is looked at after all) */
    const v = gridOf(this.P).nearest(x, y, z, max), P0 = this.P;
    if (v >= 0) {
      const lim = Math.sqrt(sq(P0[v * 3] - x) + sq(P0[v * 3 + 1] - y) + sq(P0[v * 3 + 2] - z)) * 1.00001 + 1e-9, got = this._closest(x, y, z, lim < max ? lim : max);
      if (got) return got;
    }
    return this._closest(x, y, z, max);
  }
  _closest(x, y, z, max) {
    const P = this.P, stack = this._stack || (this._stack = new Uint32Array(128)), dist = this._dist || (this._dist = new Float64Array(128));
    let b2 = max * max, bs = -1, bt = 0, top = 0;
    stack[0] = 0; dist[0] = this._far(0, x, y, z);
    while (top >= 0) {
      const k = stack[top], dk = dist[top--];
      if (dk > b2) continue;
      const l = this.kid[k];
      if (l) {                                                        // the nearer half first: the other is often not needed
        const dl = this._far(l, x, y, z), dr = this._far(l + 1, x, y, z), near = dl <= dr;
        stack[++top] = near ? l + 1 : l; dist[top] = near ? dr : dl;
        stack[++top] = near ? l : l + 1; dist[top] = near ? dl : dr;
        continue;
      }
      for (let s = this.first[k]; s < this.last[k]; s++) {
        const i = this.seg[s] * 3, ax = P[i], ay = P[i + 1], az = P[i + 2], ux = P[i + 3] - ax, uy = P[i + 4] - ay, uz = P[i + 5] - az, uu = ux * ux + uy * uy + uz * uz;
        let t = uu > 0 ? ((x - ax) * ux + (y - ay) * uy + (z - az) * uz) / uu : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const d = sq(ax + ux * t - x) + sq(ay + uy * t - y) + sq(az + uz * t - z);
        if (d < b2 || (d === b2 && bs < 0)) { b2 = d; bs = this.seg[s]; bt = t; }
      }
    }
    if (bs < 0) return null;
    const i = bs * 3;
    return { segment: bs, t: bt, distance: Math.sqrt(b2), point: [P[i] + (P[i + 3] - P[i]) * bt, P[i + 1] + (P[i + 4] - P[i + 1]) * bt, P[i + 2] + (P[i + 5] - P[i + 2]) * bt] };
  }
  /** The segments whose own box reaches into the box lo .. hi ([x, y, z] each): their numbers, pushed onto out. In no order. */
  inBox(lo, hi, out = []) {
    if (!this.count) return out;
    const P = this.P, B = this.box, stack = [0];
    while (stack.length) {
      const k = stack.pop(), q = k * 6;
      if (B[q] > hi[0] || B[q + 3] < lo[0] || B[q + 1] > hi[1] || B[q + 4] < lo[1] || B[q + 2] > hi[2] || B[q + 5] < lo[2]) continue;
      const l = this.kid[k];
      if (l) { stack.push(l, l + 1); continue; }
      for (let s = this.first[k]; s < this.last[k]; s++) {
        const i = this.seg[s] * 3;
        let ok = true;
        for (let c = 0; c < 3 && ok; c++) { const a = P[i + c], b = P[i + 3 + c]; if ((a < b ? a : b) > hi[c] || (a > b ? a : b) < lo[c]) ok = false; }
        if (ok) out.push(this.seg[s]);
      }
    }
    return out;
  }
}

const grids = new WeakMap(), trees = new WeakMap();
/** The grid of a column of points: built the first time, the same one after. */
export function gridOf(P) { let g = grids.get(P); if (!g) { g = new Grid(P); grids.set(P, g); } return g; }
/** The segment tree of a batch of paths: built the first time; found again by the batch's points and layout (Move's output has new points, Colour By's the same). */
export function segmentsOf(batch) {
  const had = trees.get(batch.P);
  if (had && had.start === batch.start) return had.tree;
  const tree = new Segments(batch);
  trees.set(batch.P, { start: batch.start, tree });
  return tree;
}
