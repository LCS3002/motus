/* motus · Nodes: the Data nodes (tab motus > Data) and the Camera, on the engine. What a path carries
   (core/paths.js: a datum a point, a datum a path) read, written, taken apart and put back:
   - Attribute, Set Attribute, Attribute List: one datum out as a tree (a branch a path), one written, their names.
   - Deconstruct Paths / Construct Paths: points, times and every point datum as plain trees, and back. Construct
     takes the data either as Deconstruct gave them (Data and Names) or straight from paths laid out alike.
   - Evaluate Data: a datum at a share (0 to 1) of each path's length.
   - Split By: a branch a value; a path is cut where a point datum changes. Sort By: the paths of a branch in order.
   - Promote: a point datum summed up into a path datum (speed -> speed_mean), a path datum spread to the points.
   - Smooth Data: a number datum averaged along each path (a bell so many metres wide): speed as swells, not spikes.
   - Resample: new points by count, length or time; the data follows (interpolate).
   - Shift: from one set of paths to another laid out alike, a vector and a distance a point.
   - Camera: the plane, frustum and lens of the pass's cameras (the page hands them over: passFromPage rigs).
   A name is a datum the paths carry (speed, time, kind, camera ...), one worked out (length, along, distance,
   index, points) or an expression over them (speed * 2). */
import { define } from "../core/registry.js";
import { Tree, Shape, comparePaths } from "../core/tree.js";
import { Paths, column, gather, follow, interpolate, distances } from "../core/paths.js";
import { compile, onPaths, pathEnv } from "../core/expr.js";
import { passNow, COLOUR_KEYS } from "./motus.js";
import { GRADIENTS, gradientAt } from "./params.js";

const isPaths = (t) => t && t.values instanceof Paths;
const one = (t, fallback) => (t && t.count ? t.values[0] : fallback);
const paths = (nick, name, more = {}) => ({ nick, name, type: "curve", access: "tree", ...more });
const name = (nick, nm, value) => ({ nick, name: nm, type: "text", access: "tree", optional: true, value });
const WORD = /^[A-Za-z_]\w*$/;

const carried = (b) => Object.keys(b.point).concat(Object.keys(b.path).filter((k) => !Object.hasOwn(b.point, k)));
/** A datum at every point: { kind: "number" | "angle" | "name", values, names }. */
export function datum(b, text) {
  const key = String(text === undefined || text === null ? "" : text).trim();
  if (!key) throw new Error("Which datum? Its name: " + carried(b).join(", "));
  const v = pathEnv(b)(key);
  if (v && v.codes) return { kind: "name", values: v.codes, names: v.names };
  if (v !== undefined && v !== null) return { kind: Object.hasOwn(b.point, key) ? b.point[key].kind : "number", values: v };
  let r = null;
  if (!WORD.test(key)) try { r = onPaths(compile(key), b); } catch { r = null; }
  if (!r || r.kind !== "number") throw new Error("The paths carry nothing called " + key + ". They carry: " + carried(b).join(", ") + "; worked out: length, along, distance, index, points");
  return { kind: "number", values: r.values };
}
/** A branch a path: the tree's own branch, then the path's number in it. Its items are the path's points. */
function each(c) {
  const ps = [];
  for (let br = 0; br < c.branches; br++) for (let k = 0, m = c.shape.size(br); k < m; k++) ps.push(c.shape.paths[br].concat(k));
  return new Shape(ps, c.values.start);
}
/** The other way: branches that were a path each, as the tree the paths came in. */
function grouped(shape) {
  const ps = shape.paths;
  if (!ps.every((q) => q.length > 1)) return Shape.list(ps.length);
  const out = [], offsets = [0];
  ps.forEach((q, i) => {
    const head = q.slice(0, -1);
    if (out.length && comparePaths(out[out.length - 1], head) === 0) offsets[offsets.length - 1] = i + 1;
    else { out.push(head); offsets.push(i + 1); }
  });
  return new Shape(out, offsets);
}
const asTexts = (d) => Array.from(d.values, (v) => d.names[v]);
const f64 = (a) => (a instanceof Float64Array ? a : Float64Array.from(a));
/** Values as a column: texts become names. */
function columnOf(values, Numbers) {
  if (typeof values[0] !== "string") return column("number", Numbers.from(values));
  const names = [], at = new Map(), codes = new Uint16Array(values.length);
  for (let j = 0; j < values.length; j++) {
    const s = String(values[j]);
    if (!at.has(s)) { at.set(s, names.length); names.push(s); }
    codes[j] = at.get(s);
  }
  return column("name", codes, names);
}

define({ id: "motus.attribute", name: "Attribute", nick: "Attr", tab: "motus", panel: "Data", form: "tree",
  tip: "One datum of the paths as plain values: a branch a path, a value a point. A name the paths carry (speed, time, kind, camera), one worked out (length, along, distance, index, points) or an expression (speed * 2).",
  inputs: [paths("C", "Paths"), name("N", "Name", "speed")],
  outputs: [{ nick: "V", name: "Values" }],
  run: ([c, n]) => {
    if (!isPaths(c)) return [null];
    const d = datum(c.values, one(n, "speed"));
    return [new Tree(d.kind === "name" ? asTexts(d) : f64(d.values), each(c))];
  } });

define({ id: "motus.set_attribute", name: "Set Attribute", nick: "Set", tab: "motus", panel: "Data", form: "tree",
  tip: "Writes a datum onto the paths under a name: one value a point, one a path, or one for all. Numbers or texts. With an expression on Values: worked out at every point.",
  inputs: [paths("C", "Paths"), name("N", "Name"), { nick: "V", name: "Values", access: "tree", optional: true }],
  outputs: [paths("C", "Paths")],
  run: ([c, n, v], node) => {
    if (!isPaths(c)) return [null];
    const b = c.values, key = String(one(n, "")).trim();
    if (!WORD.test(key)) throw new Error("Set Attribute needs a name of letters and digits, as an expression would read it");
    if (node.per[2]) {
      const r = onPaths(node.per[2], b, v && v.count && typeof v.values[0] === "number" ? v.values[0] : 0);
      if (r.kind !== "number") throw new Error("Values needs a number at every point");
      return [new Tree(b.withPath(key, null).withPoint(key, column("number", Float32Array.from(r.values))), c.shape)];
    }
    if (!v || !v.count) throw new Error("Set Attribute has no values to write");
    if (v.stride !== 1) throw new Error("Set Attribute writes numbers and texts");
    if (v.count === b.points) return [new Tree(b.withPath(key, null).withPoint(key, columnOf(v.values, Float32Array)), c.shape)];
    if (v.count !== b.count && v.count !== 1) throw new Error("Set Attribute got " + v.count + " values for " + b.points + " points on " + b.count + " paths: one a point, one a path, or one for all");
    const all = v.count === 1 ? new Array(b.count).fill(v.values[0]) : v.values;
    return [new Tree(b.withPoint(key, null).withPath(key, columnOf(all, Float64Array)), c.shape)];
  } });

define({ id: "motus.attribute_list", name: "Attribute List", nick: "List", tab: "motus", panel: "Data", form: "tree",
  tip: "The data the paths carry: their names, and of each whether it is a number, an angle or a name, a point or a path.",
  inputs: [paths("C", "Paths")],
  outputs: [{ nick: "N", name: "Names", type: "text" }, { nick: "T", name: "Types", type: "text" }],
  run: ([c]) => {
    if (!isPaths(c)) return [null, null];
    const b = c.values, pt = Object.keys(b.point), pa = Object.keys(b.path);
    return [Tree.list(pt.concat(pa)), Tree.list(pt.map((k) => b.point[k].kind + ", a point").concat(pa.map((k) => b.path[k].kind + ", a path")))];
  } });

define({ id: "motus.deconstruct_paths", name: "Deconstruct Paths", nick: "DePaths", tab: "motus", panel: "Data", form: "tree",
  tip: "The paths as plain trees, a branch a path: their points, their times, and every datum a point carries (a branch a path and datum, in the order of Names). Construct Paths puts them back. What a whole path carries (camera, class): Attribute.",
  inputs: [paths("C", "Paths")],
  outputs: [{ nick: "P", name: "Points", type: "point" }, { nick: "t", name: "Times", type: "number" }, { nick: "D", name: "Data" }, { nick: "N", name: "Names", type: "text" }],
  run: ([c]) => {
    if (!isPaths(c)) return [null, null, null, null];
    const b = c.values, shape = each(c), keys = Object.keys(b.point), m = keys.length;
    const time = b.point.time ? new Tree(f64(b.point.time.values), shape) : null;
    if (!m) return [new Tree(b.P, shape, 3), time, null, null];
    const plain = keys.some((k) => b.point[k].kind === "name"), all = plain ? new Array(b.points * m) : new Float64Array(b.points * m);
    const ps = [], offsets = new Uint32Array(b.count * m + 1);
    let at = 0;
    for (let i = 0; i < b.count; i++) for (let q = 0; q < m; q++) {
      const col = b.point[keys[q]], x = col.values;
      if (col.kind === "name") for (let j = b.start[i]; j < b.start[i + 1]; j++) all[at++] = col.names[x[j]];
      else for (let j = b.start[i]; j < b.start[i + 1]; j++) all[at++] = x[j];
      ps.push(shape.paths[i].concat(q));
      offsets[i * m + q + 1] = at;
    }
    return [new Tree(b.P, shape, 3), time, new Tree(all, new Shape(ps, offsets)), Tree.list(keys)];
  } });

define({ id: "motus.construct_paths", name: "Construct Paths", nick: "Paths", tab: "motus", panel: "Data", form: "tree",
  tip: "Paths from points, a branch a path. Their data: either Data and Names as Deconstruct Paths gives them, or paths wired into Data, whose data are taken over (every point's where they have the same points a path, else each path's own only).",
  inputs: [{ nick: "P", name: "Points", type: "point", access: "tree" }, { nick: "D", name: "Data", access: "tree", optional: true }, { nick: "N", name: "Names", type: "text", access: "tree", optional: true }],
  outputs: [paths("C", "Paths")],
  run: ([p, d, n]) => {
    if (!p || !p.count) return [null];
    if (p.stride !== 3 || isPaths(p)) throw new Error("Construct Paths needs points, a branch a path");
    const P = p.values instanceof Float32Array ? p.values : Float32Array.from(p.values), start = p.shape.offsets, np = p.branches, shape = grouped(p.shape);
    if (isPaths(d)) {
      const s = d.values;
      if (s.count !== np) throw new Error("The points make " + np + " paths, the paths the data come from are " + s.count);
      let alike = s.points === P.length / 3;
      for (let i = 0; alike && i <= np; i++) if (s.start[i] !== start[i]) alike = false;
      return [new Tree(new Paths(P, start, alike ? s.point : undefined, s.path, alike ? s.closed : null, null, s.look), shape)];
    }
    if (!d || !d.count) return [new Tree(new Paths(P, start), shape)];
    const keys = n && n.count ? Array.from(n.values, String) : null, m = keys ? keys.length : 0;
    if (!m) throw new Error("Construct Paths needs the data's Names, as Deconstruct Paths gives them");
    if (d.branches !== np * m) throw new Error("Construct Paths has " + d.branches + " branches of data for " + np + " paths and " + m + " names: a branch a path and name");
    const point = {};
    for (let q = 0; q < m; q++) {
      const vals = new Array(P.length / 3);
      for (let i = 0; i < np; i++) {
        const br = d.branch(i * m + q);
        if (br.length !== start[i + 1] - start[i]) throw new Error(keys[q] + " has " + br.length + " values on a path of " + (start[i + 1] - start[i]) + " points");
        for (let j = 0; j < br.length; j++) vals[start[i] + j] = br[j];
      }
      point[keys[q]] = columnOf(vals, Float32Array);
    }
    return [new Tree(new Paths(P, start, Object.freeze(point)), shape)];
  } });

const turn = (a, b, t) => a + ((((b - a) % 360) + 540) % 360 - 180) * t;
define({ id: "motus.evaluate_data", name: "Evaluate Data", nick: "Eval", tab: "motus", panel: "Data", form: "tree",
  tip: "A datum at a place along each path: the parameter is the share of its length, 0 its start, 1 its end. Between two points a number is read off the straight line between theirs, a name from the nearer one. Several parameters: several values a path.",
  inputs: [paths("C", "Paths"), name("N", "Name", "speed"), { nick: "t", name: "Parameter", type: "number", access: "tree", optional: true, value: 0.5 }],
  outputs: [{ nick: "V", name: "Value" }],
  run: ([c, n, t]) => {
    if (!isPaths(c)) return [null];
    const b = c.values, d = datum(b, one(n, "speed")), x = d.values, len = distances(b), ts = t && t.count ? Array.from(t.values, Number) : [0.5], m = ts.length;
    const out = d.kind === "name" ? new Array(b.count * m) : new Float64Array(b.count * m), ps = [], offsets = new Uint32Array(b.count + 1), base = each(c).paths;
    for (let i = 0; i < b.count; i++) {
      const a = b.start[i], e = b.start[i + 1];
      for (let q = 0; q < m && e > a; q++) {
        const s = Math.max(0, Math.min(1, ts[q])) * len[e - 1];
        let j = a;
        while (j + 2 < e && len[j + 1] < s) j++;
        const l = j + 1 < e ? len[j + 1] - len[j] : 0, f = l > 0 ? Math.min(1, Math.max(0, (s - len[j]) / l)) : 0;
        out[i * m + q] = d.kind === "name" ? d.names[x[f < 0.5 ? j : j + 1]] : f === 0 ? x[j] : d.kind === "angle" ? turn(x[j], x[j + 1], f) : x[j] + (x[j + 1] - x[j]) * f;
      }
      ps.push(base[i]); offsets[i + 1] = (i + 1) * m;
    }
    return [new Tree(out, new Shape(ps, offsets))];
  } });

const same = (x, y) => x === y || (x !== x && y !== y);
const MOST = 4096;
define({ id: "motus.split_by", name: "Split By", nick: "Split", tab: "motus", panel: "Data", form: "tree",
  tip: "A branch for every value of a datum: camera, class, kind, cause, track. A path is cut where the value changes along it; a stretch of one point between two others is left out. Values: what each branch has.",
  inputs: [paths("C", "Paths"), name("B", "By", "camera")],
  outputs: [paths("C", "Paths"), { nick: "V", name: "Values" }],
  run: ([c, by]) => {
    if (!isPaths(c)) return [null, null];
    const b = c.values, d = datum(b, one(by, "camera")), x = d.values, st = b.start, pieces = [];
    let whole = true;
    for (let br = 0; br < c.branches; br++) for (let p = c.shape.offsets[br]; p < c.shape.offsets[br + 1]; p++) {
      for (let a = st[p], j = a + 1; j <= st[p + 1]; j++) {
        if (j < st[p + 1] && same(x[j], x[a])) continue;
        const all = a === st[p] && j === st[p + 1];
        if (j - a >= 2 || all) pieces.push({ br, v: x[a], a, e: j, p });
        if (!all) whole = false;
        a = j;
      }
    }
    const values = [...new Set(pieces.map((q) => (q.v !== q.v ? NaN : q.v)))].sort((u, v) => (u !== u) - (v !== v) || u - v);
    if (values.length > MOST) throw new Error("Split By " + one(by, "camera") + " would make " + values.length + " branches: it wants a datum of few values (camera, class, kind, track)");
    const rank = new Map(values.map((v, i) => [v, i]));
    for (const q of pieces) q.r = rank.get(q.v !== q.v ? NaN : q.v);
    pieces.sort((u, v) => u.br - v.br || u.r - v.r);                  // stable: within a value, the order they came in
    const ps = [], offsets = [0], said = [];
    pieces.forEach((q, k) => {
      const prev = pieces[k - 1];
      if (prev && prev.br === q.br && prev.r === q.r) offsets[offsets.length - 1] = k + 1;
      else { ps.push(c.shape.paths[q.br].concat(q.r)); offsets.push(k + 1); said.push(d.kind === "name" ? d.names[q.v] : q.v); }
    });
    let out;
    if (whole) out = gather(b, pieces.map((q) => q.p));
    else {
      const n = pieces.reduce((s, q) => s + q.e - q.a, 0), from = new Uint32Array(n), start = new Uint32Array(pieces.length + 1);
      let at = 0;
      pieces.forEach((q, k) => { for (let j = q.a; j < q.e; j++) from[at++] = j; start[k + 1] = at; });
      out = follow(b, from, start, pieces.map((q) => q.p));
    }
    return [new Tree(out, new Shape(ps, offsets)), new Tree(d.kind === "name" ? said : Float64Array.from(said), new Shape(ps, ps.map((_, i) => i).concat(ps.length)))];
  } });

/** One value a path of a datum a point: a number's mean (min, max, sum, first, last), a name's first or last. */
function summed(b, d, how) {
  const x = d.values, texts = d.kind === "name", out = texts ? new Array(b.count) : new Float64Array(b.count);
  if (texts && how !== "first" && how !== "last") throw new Error("A name has a first and a last along a path, no " + how);
  for (let i = 0; i < b.count; i++) {
    const a = b.start[i], e = b.start[i + 1];
    if (how === "first" || how === "last") { const v = e > a ? x[how === "first" ? a : e - 1] : NaN; out[i] = texts ? d.names[v] || "" : v; continue; }
    let s = 0, lo = Infinity, hi = -Infinity, m = 0;
    for (let j = a; j < e; j++) { const v = x[j]; if (v !== v) continue; s += v; m++; if (v < lo) lo = v; if (v > hi) hi = v; }
    out[i] = !m ? NaN : how === "sum" ? s : how === "min" ? lo : how === "max" ? hi : s / m;
  }
  return out;
}
const SUMMARIES = ["mean", "min", "max", "first", "last", "sum"];

define({ id: "motus.sort_by", name: "Sort By", nick: "Sort", tab: "motus", panel: "Data", form: "tree",
  tip: "The paths of every branch in the order of a datum, smallest first: length, points, track, or the mean along the path of a datum a point carries (speed, time). Names in the order of the alphabet. Descending: largest first.",
  inputs: [paths("C", "Paths"), name("B", "By", "length"), { nick: "D", name: "Descending", type: "boolean", access: "tree", optional: true, value: false }],
  outputs: [paths("C", "Paths")],
  run: ([c, by, down]) => {
    if (!isPaths(c)) return [null];
    const b = c.values, d = datum(b, one(by, "length")), key = summed(b, d, d.kind === "name" ? "first" : "mean"), sign = one(down, false) ? -1 : 1, ids = [];
    const order = d.kind === "name" ? (u, v) => sign * (key[u] < key[v] ? -1 : key[u] > key[v] ? 1 : 0) || u - v : (u, v) => (key[u] !== key[u]) - (key[v] !== key[v]) || sign * (key[u] - key[v]) || u - v;
    for (let br = 0; br < c.branches; br++) {
      const part = Array.from({ length: c.shape.size(br) }, (_, k) => c.shape.offsets[br] + k).sort(order);
      for (const i of part) ids.push(i);
    }
    return [new Tree(ids.every((v, i) => v === i) ? b : gather(b, ids), c.shape)];
  } });

define({ id: "motus.promote", name: "Promote", nick: "Promote", tab: "motus", panel: "Data", form: "tree",
  tip: "What every point carries, summed up into one value a path: mean, min, max, first, last or sum, kept under the name and the summary (speed and mean: speed_mean), so an expression can say speed > speed_mean. And back: a datum a path carries (camera, speed_mean), given to each of its points.",
  inputs: [paths("C", "Paths"), name("N", "Name", "speed"), name("M", "Summary", "mean")],
  outputs: [paths("C", "Paths")],
  run: ([c, n, m]) => {
    if (!isPaths(c)) return [null];
    const b = c.values, key = String(one(n, "speed")).trim(), how = String(one(m, "mean")).trim().toLowerCase();
    if (!Object.hasOwn(b.point, key) && Object.hasOwn(b.path, key)) {                 // a path's own, to its points
      const src = b.path[key], v = new src.values.constructor(b.points);
      for (let i = 0; i < b.count; i++) v.fill(src.values[i], b.start[i], b.start[i + 1]);
      return [new Tree(b.withPoint(key, column(src.kind, v, src.names)), c.shape)];
    }
    if (!SUMMARIES.includes(how)) throw new Error("Promote knows " + SUMMARIES.join(", ") + ", not " + how);
    const d = datum(b, key);
    return [new Tree(b.withPath((WORD.test(key) ? key : "value") + "_" + how, columnOf(summed(b, d, how), Float64Array)), c.shape)];
  } });

define({ id: "motus.smooth_data", name: "Smooth Data", nick: "Smooth", tab: "motus", panel: "Data", form: "tree",
  tip: "A number datum averaged along each path: a bell curve so many metres wide (Width), by distance along the path, the ends kept. Written back under its name, or under Out. Speed calmed from spikes to swells, e.g. for Extrude By.",
  inputs: [paths("C", "Paths"), name("N", "Name", "speed"), { nick: "W", name: "Width", type: "number", access: "tree", optional: true, value: 10 }, name("O", "Out")],
  outputs: [paths("C", "Paths")],
  run: ([c, n, w, o]) => {
    if (!isPaths(c)) return [null];
    const b = c.values, key = String(one(n, "speed")).trim(), out = String(one(o, "") || (WORD.test(key) ? key : "smooth")).trim(), W = +one(w, 10);
    if (!WORD.test(out)) throw new Error("Smooth Data writes under a name of letters and digits, as an expression would read it");
    const d = datum(b, key);
    if (d.kind === "name") throw new Error("Smooth Data smooths numbers: " + key + " is a name");
    const v = d.values, r = new Float32Array(b.points);
    if (!(W > 0)) { for (let j = 0; j < b.points; j++) r[j] = v[j]; return [new Tree(b.withPath(out, null).withPoint(out, column("number", r)), c.shape)]; }
    const s = distances(b), sig = W / 4, reach = W / 2;          // the bell: half its weight within W/4 either side, cut at W/2
    for (let i = 0; i < b.count; i++) {
      const a = b.start[i], e = b.start[i + 1];
      let lo = a, hi = a;
      for (let j = a; j < e; j++) {
        while (s[j] - s[lo] > reach) lo++;
        while (hi + 1 < e && s[hi + 1] - s[j] <= reach) hi++;
        let sw = 0, sv = 0;
        for (let q = lo; q <= hi; q++) {
          const x = v[q];
          if (!Number.isFinite(x)) continue;
          const ds = (s[q] - s[j]) / sig, len = ((q + 1 < e ? s[q + 1] : s[q]) - (q > a ? s[q - 1] : s[q])) / 2 || 1e-6;   // each point by the length it stands for
          const wt = Math.exp(-0.5 * ds * ds) * len;
          sw += wt; sv += wt * x;
        }
        r[j] = sw > 0 ? sv / sw : v[j];
      }
    }
    return [new Tree(b.withPath(out, null).withPoint(out, column("number", r)), c.shape)];
  } });

define({ id: "motus.resample", name: "Resample", nick: "Resample", tab: "motus", panel: "Data", form: "tree",
  tip: "New points on every path, the data read off at each. Count: so many, evenly along its length, both ends among them. Length: one every so many metres. Time: one every so many seconds. Length goes before Time, Time before Count; the path's last point is always kept.",
  inputs: [paths("C", "Paths"), { nick: "N", name: "Count", type: "integer", access: "tree", optional: true, value: 10 },
    { nick: "L", name: "Length", type: "number", access: "tree", optional: true }, { nick: "T", name: "Time", type: "number", access: "tree", optional: true }],
  outputs: [paths("C", "Paths")],
  run: ([c, n, l, t]) => {
    if (!isPaths(c)) return [null];
    const b = c.values, L = +one(l, 0), dt = +one(t, 0), N = Math.round(one(n, 10)), byTime = !(L > 0) && dt > 0;
    if (byTime && !b.point.time) throw new Error("These paths carry no time: Resample by Length or Count");
    if (!(L > 0) && !byTime && !(N >= 2)) throw new Error("Resample needs a Count of 2 or more, a Length or a Time");
    const key = byTime ? b.point.time.values : distances(b), from = [], at = [], start = new Uint32Array(b.count + 1);
    for (let i = 0; i < b.count; i++) {
      const a = b.start[i], e = b.start[i + 1];
      const k0 = key[a], total = e > a ? key[e - 1] - k0 : 0;
      if (e - a < 2 || !(total > 0)) { for (let j = a; j < e; j++) { from.push(j); at.push(0); } start[i + 1] = from.length; continue; }   // nothing to measure along: as it is
      const step = L > 0 ? L : byTime ? dt : total / (N - 1);
      const m = step > 0 && total > 0 ? Math.min(4e6, L > 0 || byTime ? Math.floor(total / step + 1e-9) : N - 1) : 0;
      let j = a;
      for (let q = 0; q <= m; q++) {
        const s = k0 + q * step;
        if (s >= key[e - 1] - 1e-9 * (total || 1)) break;                 // the end: added below, once
        while (j + 2 < e && key[j + 1] <= s) j++;
        const w = key[j + 1] - key[j], f = w > 0 ? Math.max(0, Math.min(1, (s - key[j]) / w)) : 0;
        from.push(j); at.push(f);
      }
      from.push(e - 1); at.push(0);
      start[i + 1] = from.length;
    }
    const F = Uint32Array.from(from), A = Float32Array.from(at);
    let out = interpolate(b, F, A, start, Array.from({ length: b.count }, (_, i) => i));
    /* what is no measure is not read off a line: a colour from the nearer point, a guess or a gap in the footage from the stretch the point lies on */
    if (b.point.colour) { const x = b.point.colour.values, v = new x.constructor(F.length); for (let k = 0; k < F.length; k++) v[k] = x[A[k] < 0.5 ? F[k] : F[k] + 1]; out = out.withPoint("colour", column("number", v)); }
    if (b.point.flags) { const x = b.point.flags.values, v = new Uint8Array(F.length); for (let k = 0; k < F.length; k++) v[k] = A[k] > 0 ? x[F[k] + 1] | (x[F[k]] & 1) : x[F[k]]; out = out.withPoint("flags", column("number", v)); }
    return [new Tree(out, c.shape)];
  } });

define({ id: "motus.shift", name: "Shift", nick: "Shift", tab: "motus", panel: "Data", form: "tree",
  tip: "From the true paths to the drawn ones, point by point: the vector and how far, a branch a path. The two sets must be laid out alike (the same paths, the same points a path): a pass's true and drawn paths, or paths and the same paths moved.",
  inputs: [paths("D", "Drawn paths"), paths("T", "True paths")],
  outputs: [{ nick: "V", name: "Vectors", type: "vector" }, { nick: "L", name: "Distances", type: "number" }],
  run: ([td, tt]) => {
    if (!isPaths(td) || !isPaths(tt)) return [null, null];
    const a = td.values, b = tt.values;
    let alike = a.count === b.count && a.points === b.points;
    for (let i = 0; alike && i <= a.count; i++) if (a.start[i] !== b.start[i]) alike = false;
    if (!alike) throw new Error("Shift pairs point with point: the drawn paths have " + a.count + " paths and " + a.points + " points, the true ones " + b.count + " and " + b.points);
    const n = a.points, V = new Float64Array(3 * n), D = new Float64Array(n), shape = each(td);
    for (let j = 0; j < n; j++) {
      const x = a.P[3 * j] - b.P[3 * j], y = a.P[3 * j + 1] - b.P[3 * j + 1], z = a.P[3 * j + 2] - b.P[3 * j + 2];
      V[3 * j] = x; V[3 * j + 1] = y; V[3 * j + 2] = z; D[j] = Math.hypot(x, y, z);
    }
    return [new Tree(V, shape, 3), new Tree(D, shape)];
  } });

/* ---------- colour ---------- */
const pack = (r, g, b) => ((r & 255) | ((g & 255) << 8) | ((b & 255) << 16)) >>> 0;
define({ id: "motus.colour_by", name: "Colour By", nick: "Colour", tab: "motus", panel: "Data", form: "tree",
  tip: "Colours the paths by a datum. Without a Gradient: speed, time, length, along and cause as Live draws them, any other datum through the speed ramp from its smallest to its largest. Gradient: a gradient's name (speed, grey, sea, blue to red, spectrum), or colours: one a point or one a path are taken as they are (a Gradient node fed from Attribute), fewer are the gradient's stops.",
  inputs: [paths("C", "Paths"), name("B", "By", "speed"), { nick: "G", name: "Gradient", access: "tree", optional: true }],
  outputs: [paths("C", "Paths")],
  run: ([c, by, g]) => {
    if (!isPaths(c)) return [null];
    const b = c.values, key = String(one(by, "speed")).trim(), wired = !!(g && g.count), n = b.points;
    if (!wired && COLOUR_KEYS.includes(key)) return [new Tree(b.withLook({ colour: key }), c.shape)];
    const out = new Uint32Array(n), own = () => [new Tree(b.withPoint("colour", column("number", out)).withLook({ colour: "own" }), c.shape)];
    let at = (x) => gradientAt("speed", x);                           // a share 0 to 1 -> [r, g, b]
    if (wired && g.stride === 4) {
      const v = g.values, m = g.count, rgb = (k) => pack(Math.round(v[4 * k]), Math.round(v[4 * k + 1]), Math.round(v[4 * k + 2]));
      if (m === n) { for (let j = 0; j < n; j++) out[j] = rgb(j); return own(); }
      if (m === b.count) { for (let i = 0; i < m; i++) out.fill(rgb(i), b.start[i], b.start[i + 1]); return own(); }
      at = (x) => { const s = x * (m - 1), k = Math.max(0, Math.min(m - 2, Math.floor(s))), f = m > 1 ? s - k : 0, q = m > 1 ? k + 1 : 0; return [0, 1, 2].map((ch) => Math.round(v[4 * k + ch] + (v[4 * q + ch] - v[4 * k + ch]) * f)); };
    } else if (wired) {
      const ramp = String(g.values[0]).trim().toLowerCase();
      if (g.stride !== 1 || !Object.hasOwn(GRADIENTS, ramp)) throw new Error("Gradient takes colours or a gradient's name (" + Object.keys(GRADIENTS).join(", ") + ")");
      at = (x) => gradientAt(ramp, x);
    }
    const d = datum(b, key), x = d.values;
    let lo = Infinity, hi = -Infinity;
    for (let j = 0; j < n; j++) { const v = x[j]; if (v < lo) lo = v; if (v > hi) hi = v; }
    const LOG40 = Math.log(40), share = d.kind === "name" ? (v) => v / Math.max(1, d.names.length - 1) : key === "speed" ? (v) => Math.log(v > 1 ? v : 1) / LOG40 : (v) => (hi > lo ? (v - lo) / (hi - lo) : 0);
    for (let j = 0; j < n; j++) { const s = share(x[j]), q = at(s !== s ? 0 : Math.max(0, Math.min(1, s))); out[j] = pack(q[0], q[1], q[2]); }
    return own();
  } });

/* ---------- the pass's cameras ---------- */
/** A camera as the page hands it over (graph.py pass_data grounds: name, offset, camera { C, R, f, c, size, far }):
    where it stands, its right, its up and where it looks, in the page's frame. R: the rows are those three (down, not up). */
function rig(g) {
  const k = g.camera, R = k.R, o = g.offset || [0, 0, 0];
  return { at: [k.C[0] + o[0], k.C[1] + o[1], k.C[2] + o[2]], right: [R[0], R[1], R[2]], up: [-R[3] || 0, -R[4] || 0, -R[5] || 0], to: [R[6], R[7], R[8]], k };
}
define({ id: "motus.camera", name: "Camera", nick: "Camera", tab: "motus", panel: "Source", form: "tree",
  tip: "The cameras of the pass, as they were calibrated, one after another: each one's plane (where it stands; X to its right, Y up, it looks against Z), its frustum (the four rays to its image's corners and the image's edge) and its lens (the angle it sees across, in degrees).",
  inputs: [],
  outputs: [{ nick: "P", name: "Plane", type: "plane" }, { nick: "F", name: "Frustum", type: "curve" }, { nick: "L", name: "Lens", type: "number" }, { nick: "N", name: "Names", type: "text" }],
  run: () => {
    const rigs = (passNow().rigs || []).filter((g) => g && g.camera), m = rigs.length;
    if (!m) return [null, null, null, null];
    const planes = new Float64Array(9 * m), lens = new Float64Array(m), P = new Float32Array(3 * 12 * m), start = new Uint32Array(5 * m + 1), closed = new Uint8Array(5 * m), cam = new Uint16Array(5 * m);
    rigs.forEach((g, i) => {
      const r = rig(g), k = r.k, [W, H] = k.size, depth = Math.min(10, Math.max(3, 0.12 * (k.far || 0)));
      planes.set([...r.at, ...r.right, ...r.up], 9 * i);
      lens[i] = 2 * Math.atan(W / (2 * k.f[0])) * 180 / Math.PI;
      const corners = [[0, 0], [W, 0], [W, H], [0, H]].map(([u, v]) => {
        const x = (u - k.c[0]) / k.f[0] * depth, y = -(v - k.c[1]) / k.f[1] * depth;
        return [0, 1, 2].map((q) => r.at[q] + r.right[q] * x + r.up[q] * y + r.to[q] * depth);
      });
      let at = 12 * i;
      corners.forEach((q, e) => { P.set(r.at, 3 * at); P.set(q, 3 * at + 3); at += 2; start[5 * i + e + 1] = at; });
      corners.forEach((q) => { P.set(q, 3 * at); at++; });
      start[5 * i + 5] = at; closed[5 * i + 4] = 1; cam.fill(i, 5 * i, 5 * i + 5);
    });
    const names = rigs.map((g) => String(g.name));
    const frustum = new Paths(P, start, undefined, Object.freeze({ camera: column("name", cam, names) }), closed);
    return [new Tree(planes, Shape.list(m), 9), new Tree(frustum, new Shape(rigs.map((_, i) => [i]), rigs.map((_, i) => 5 * i).concat(5 * m))), new Tree(lens, Shape.list(m)), Tree.list(names)];
  } });
