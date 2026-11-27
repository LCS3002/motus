/* motus · Nodes: what the view draws. A previewed output (a tree of paths, or of points) becomes plain
   buffers that go to the page without a copy:
     lines:  a, b (Float32Array 3 a segment: its two ends), rgb (Uint8Array 3 a segment), guess (Uint8Array, 1: drawn
             dashed), dash (Float32Array 2 a segment: metres along its path at a and at b, so dashes do not crawl)
     points: p (Float32Array 3 a point), rgb (Uint8Array 3 a point)
     box:    [minx, miny, minz, maxx, maxy, maxz], or null when there is nothing
   The look is the one Live draws (its lexicon): a path coloured by the speed ramp as Live has it (log 1-40 m/s)
   when it carries a speed; white where the machine guessed (kind is not solid), dashed. A path with a datum
   "colour" (a packed 0xAABBGGRR a point, what Colour By gives) is drawn in it. Without any: white.
   draft: every k-th path only, for the frame while a slider is dragged. */
import { RAMP } from "../../live/projection.js";
import { Paths, distances } from "./paths.js";

const LOG_LO = Math.log(1), SPAN = Math.log(40) - LOG_LO;
function ramp(v, out, o) {                                          // projection.rampColor, into bytes
  let x = (Math.log(v > 1e-6 ? v : 1e-6) - LOG_LO) / SPAN;
  x = x > 0 ? (x < 1 ? x : 1) : 0;
  const i = 3 * Math.min(255, Math.floor(x * 256));
  out[o] = RAMP[i] * 255; out[o + 1] = RAMP[i + 1] * 255; out[o + 2] = RAMP[i + 2] * 255;
}

/** One batch of paths as segments. step: every step-th path. */
export function pathLines(b, step = 1) {
  let segs = 0;
  for (let i = 0; i < b.count; i += step) segs += Math.max(0, b.size(i) - 1 + (b.closed && b.closed[i] ? 1 : 0));
  const a = new Float32Array(3 * segs), bb = new Float32Array(3 * segs), rgb = new Uint8Array(3 * segs), guess = new Uint8Array(segs), dash = new Float32Array(2 * segs);
  const P = b.P, d = distances(b), speed = b.point.speed ? b.point.speed.values : null, colour = b.point.colour ? b.point.colour.values : null;
  const kind = b.point.kind, solid = kind ? kind.names.indexOf("solid") : -1, kv = kind ? kind.values : null;
  let s = 0;
  for (let i = 0; i < b.count; i += step) {
    const j0 = b.start[i], j1 = b.start[i + 1], closed = b.closed && b.closed[i] && j1 - j0 > 2;
    for (let j = j0; j + 1 < j1 || (closed && j < j1); j++) {
      const q = j + 1 < j1 ? j + 1 : j0;
      a[3 * s] = P[3 * j]; a[3 * s + 1] = P[3 * j + 1]; a[3 * s + 2] = P[3 * j + 2];
      bb[3 * s] = P[3 * q]; bb[3 * s + 1] = P[3 * q + 1]; bb[3 * s + 2] = P[3 * q + 2];
      const g = kv !== null && (kv[j] !== solid || kv[q] !== solid);
      if (colour) { const c = colour[q]; rgb[3 * s] = c & 255; rgb[3 * s + 1] = (c >>> 8) & 255; rgb[3 * s + 2] = (c >>> 16) & 255; }
      else if (g || !speed) { rgb[3 * s] = 255; rgb[3 * s + 1] = 255; rgb[3 * s + 2] = 255; }
      else ramp(speed[q], rgb, 3 * s);
      guess[s] = g ? 1 : 0;
      dash[2 * s] = d[j]; dash[2 * s + 1] = q > j ? d[q] : d[j] + Math.hypot(P[3 * q] - P[3 * j], P[3 * q + 1] - P[3 * j + 1], P[3 * q + 2] - P[3 * j + 2]);
      s++;
    }
  }
  return { a, b: bb, rgb, guess, dash, count: segs };
}

function boxOf(arrays) {
  const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  let any = false;
  for (const p of arrays) for (let j = 0; j < p.length; j += 3) {
    if (p[j] !== p[j]) continue;
    any = true;
    for (let c = 0; c < 3; c++) { const v = p[j + c]; if (v < box[c]) box[c] = v; if (v > box[3 + c]) box[3 + c] = v; }
  }
  return any ? box : null;
}
function joinTyped(parts, T) { if (parts.length === 1) return parts[0]; const o = new T(parts.reduce((s, p) => s + p.length, 0)); let at = 0; for (const p of parts) { o.set(p, at); at += p.length; } return o; }

/**
 * Previewed trees -> { lines, points, box, transfer }. `transfer`: the buffers, to hand to postMessage.
 * A tree of paths gives lines; a tree of points (stride 3) gives points; anything else gives nothing.
 */
export function display(trees, { draft = 1 } = {}) {
  const L = [], pts = [];
  for (const t of trees) {
    if (!t || !t.count) continue;
    if (t.values instanceof Paths) L.push(pathLines(t.values, draft));
    else if (t.stride === 3 && ArrayBuffer.isView(t.values)) pts.push(t.values);
  }
  const lines = { a: joinTyped(L.map((l) => l.a), Float32Array), b: joinTyped(L.map((l) => l.b), Float32Array), rgb: joinTyped(L.map((l) => l.rgb), Uint8Array),
    guess: joinTyped(L.map((l) => l.guess), Uint8Array), dash: joinTyped(L.map((l) => l.dash), Float32Array), count: L.reduce((s, l) => s + l.count, 0) };
  if (!L.length) for (const k of ["a", "b", "dash"]) lines[k] = new Float32Array(0);
  if (!L.length) for (const k of ["rgb", "guess"]) lines[k] = new Uint8Array(0);
  const p = pts.length ? Float32Array.from(joinTyped(pts, Float32Array)) : new Float32Array(0);    // a copy: the tree keeps its own
  const points = { p, rgb: new Uint8Array(p.length).fill(255), count: p.length / 3 };
  return { lines, points, box: boxOf([lines.a, lines.b, p]), draft,
    transfer: [lines.a.buffer, lines.b.buffer, lines.rgb.buffer, lines.guess.buffer, lines.dash.buffer, points.p.buffer, points.rgb.buffer] };
}
