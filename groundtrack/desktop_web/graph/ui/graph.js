/* motus · Nodes: the definition as the page holds it (nodes, wires, groups), undo, and its solving by the
   engine (core/, through ui/engine.js: window.MotusEngine). A node computes when the engine has it (by
   Grasshopper's own id, else by its tab, panel and name); every other node of the catalogue can be placed and
   wired but carries nothing yet. The definition is also what is kept, undone (core/doc.js History) and written
   to a file (runs/_graphs/, through the app). What a wire carries is the engine's own tree (core/tree.js); a tree of paths is a
   batch (core/paths.js) and how it is drawn rides with it (its look: colour, trim, walls). */
(function () {
  "use strict";
  const CAT = window.NE_CATALOGUE || [];
  const TABS = ["motus", "Params", "Maths", "Sets", "Vector", "Curve", "Surface", "Mesh", "Intersect", "Transform", "Display", "Kangaroo2"];
  const STATUS = {
    motus: "motus's own", w1: "wave 1", w2: "wave 2", later: "later",
    "no:nurbs": "not carried: NURBS", "no:subd": "not carried: SubD", "no:rhino": "not carried: Rhino's own document",
    "no:kangaroo": "not carried: Kangaroo", "no:script": "not carried: scripts", "no:other": "not carried",
  };
  /* A node's key is its tab, panel and name ("Maths/Util/Natural logarithm"): a tab has nodes of one name in two
     panels. Two of Grasshopper's share even the panel (Construct Domain², Fillet): the second is "... #2", as
     nodes/ports.js names it. The short "Tab/Name" still finds the first of that name: this page's own code says
     "motus/Pass", and so do the definitions kept before the panel was in the key. */
  const shortOf = (r) => r.t + "/" + r.n;
  const ROW = new Map(), twice = new Map();
  CAT.forEach((r, i) => {
    let k = r.t + "/" + r.p + "/" + r.n;
    const c = (twice.get(k) || 0) + 1;
    twice.set(k, c);
    if (c > 1) k += " #" + c;
    r.x = i; r.key = k; ROW.set(k, r);
  });
  CAT.forEach((r) => { if (!ROW.has(shortOf(r))) ROW.set(shortOf(r), r); });
  const keyOf = (r) => r.key;
  const called = (r) => (ROW.get(shortOf(r)) === r ? shortOf(r) : "");     // the short name, for the one that has it
  const is = (n, short) => !!n && n.row === ROW.get(short);
  const fmt = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  const nf = (v) => (Math.abs(v * 10 - Math.round(v * 10)) < 1e-6 ? v.toFixed(1) : v.toFixed(2));      // 12.0, 0.5, 0.55

  /* ---------- the pass ---------- */
  function bytes(s) { const b = atob(s), n = b.length, u = new Uint8Array(n); for (let i = 0; i < n; i++) u[i] = b.charCodeAt(i); return u; }
  const P0 = window.MOTUS_PASS;
  let D = null;
  if (P0) {
    const f32 = (s) => new Float32Array(bytes(s).buffer), u32 = (s) => new Uint32Array(bytes(s).buffer);
    /* Recording and the clips' tracks are loaded when a node asks (More, below): none when the pass says it has none (has) */
    const later = (k) => (P0[k] !== undefined ? P0[k] : P0.has && P0.has[k] === false ? null : undefined);
    D = { site: P0.site, id: P0.id, run: P0.run, from: P0.from || "", cams: P0.cameras, duration: P0.duration, n: P0.points, np: P0.paths,
          P: f32(P0.P), S: bytes(P0.S), F: bytes(P0.F), T: f32(P0.T), start: u32(P0.start), len: f32(P0.len), cam: bytes(P0.cam),
          ramp: bytes(P0.ramp), aerial: P0.aerial, grounds: P0.grounds || [], centre: P0.centre || [0, 0, 0],
          cls: P0.cls ? bytes(P0.cls) : new Uint8Array(P0.paths), classes: P0.classes || ["person"],
          Pt: P0.Pt ? f32(P0.Pt) : null, Vt: P0.Vt ? f32(P0.Vt) : null, recording: later("recording"), tracks: later("tracks"),      // True paths (nodes/motus.js)
          lay: P0.lay ? new Uint16Array(bytes(P0.lay).buffer) : null, layers: P0.layers || null,      // a path's layer and the pass it was drawn in (graph.py)
          lpass: P0.lpass ? new Uint16Array(bytes(P0.lpass).buffer) : null, passes: P0.passes || null };
    D.V = new Float32Array(D.n);          // the speed itself, m/s, a point
    if (P0.V) D.V.set(f32(P0.V)); else for (let i = 0; i < D.n; i++) D.V[i] = Math.exp(D.S[i] / 255 * Math.log(40));     // a pass.js from before: off the ramp's byte
    D.d = new Float32Array(D.n);          // metres along its path, a point
    D.u = new Float32Array(D.n);          // 0 to 1 along its path
    for (let p = 0; p < D.np; p++) {
      const a = D.start[p], b = D.start[p + 1];
      for (let i = a + 1; i < b; i++) D.d[i] = D.d[i - 1] + Math.hypot(D.P[i * 3] - D.P[i * 3 - 3], D.P[i * 3 + 1] - D.P[i * 3 - 2]);
      const L = D.d[b - 1] || 1;
      for (let i = a; i < b; i++) D.u[i] = D.d[i] / L;
    }
    D.all = new Uint8Array(D.np).fill(1);
    D.H = P0.H ? f32(P0.H) : new Float32Array(D.n);                      // heading, degrees, a point
    D.K = P0.K ? bytes(P0.K) : D.F.map((f) => f & 1);                    // kind: solid, or one of the guesses
    D.C = P0.C ? bytes(P0.C) : new Uint8Array(D.n);                      // cause of a guess
    D.kinds = P0.kinds || ["solid", "guess"]; D.causes = P0.causes || ["none"];
    D.when = P0.when || P0.id;
    for (const k of ["P", "S", "F", "T", "V", "H", "K", "C", "start", "len", "cam", "cls", "ramp", "Pt", "Vt", "lay", "lpass"]) delete P0[k];      // read: their text goes (twice their size again)
  }
  const PASSES = window.MOTUS_PASSES || [];                              // the saved passes a Pass node can read (passes.js)

  const G = window.Graph = { nodes: [], wires: [], groups: [], sel: new Set(), selWire: 0, seq: 0, out: new Map(), draws: [], ms: 0,
                             clock: 0, playing: false, clockUsed: false, clockLive: false, D, CAT, TABS, STATUS, ROW, fmt, byId: new Map(), PASSES };
  const subs = {};
  G.on = (ev, fn) => { (subs[ev] = subs[ev] || []).push(fn); };
  const emit = (ev, a) => { (subs[ev] || []).forEach((f) => f(a)); };
  G.carried = (r) => !String(r.s).startsWith("no") || G.isLive(r);       // one Grasshopper's catalogue says is not carried, but the engine has (Make2D, Calendar): carried
  G.panels = (tab) => {
    const m = new Map();
    for (const r of CAT) if (r.t === tab) { if (!m.has(r.p)) m.set(r.p, []); m.get(r.p).push(r); }
    return [...m].map(([name, rows]) => ({ name, rows: rows.slice().sort((a, b) => b.b - a.b) }));
  };

  /* ---------- values: the engine's trees ---------- */
  const E = window.MotusEngine || null;
  const isPaths = (v) => !!v && !!E && v.values instanceof E.Paths;
  let passInfo = "";
  if (D && E) {
    const pass = E.passFromPage(D);
    passInfo = pass.info = D.site + " · " + D.id + " · " + D.cams.length + " cameras · " + fmt(D.n) + " points · " + D.duration.toFixed(1) + " s";
    E.setPass(pass);
  }
  /** A single number a wire carries, or null. */
  G.number = (v) => (v && !isPaths(v) && v.count === 1 && v.stride === 1 && typeof v.values[0] === "number" && !(v.values instanceof Uint8Array) ? v.values[0] : null);
  function item(v, j) {                                             // one item as it reads
    const st = v.stride, a = v.values;
    if (st === 1) { const x = a[j]; return a instanceof Uint8Array ? (x ? "True" : "False") : typeof x === "number" ? nf(x) : String(x); }
    if (st === 2) return nf(a[j * 2]) + " to " + nf(a[j * 2 + 1]);
    return "{" + Array.from(a.slice(j * st, j * st + st), nf).join(", ") + "}";
  }
  G.describe = (v, short) => {                                      // short: the count alone
    if (!v) return "no data";
    if (isPaths(v)) return fmt(v.count) + (v.values.look && v.values.look.walls ? " walls" : " paths") + (short ? "" : " · " + v.branches + (v.branches === 1 ? " branch" : " branches"));
    if (v.count === 1) return item(v, 0);
    return fmt(v.count) + " items" + (short || v.branches < 2 ? "" : " · " + v.branches + " branches");
  };
  G.shape = (v) => (!v ? "none" : v.branches > 1 ? "tree" : v.count > 1 ? "list" : "item");

  /* ---------- what computes ---------- */
  /* An input can carry an expression over the paths' own data, in their own names; x is the number wired in, or
     typed. The real thing is Grasshopper's expression language over every datum (02_core.md, expr.js): here a few
     to choose from, and a click takes the next. */
  const DATA = { speed: "how fast, m/s, at every point", time: "seconds since the pass began, at every point", along: "0 at a path's start to 1 at its end",
                 length: "a path's length, m", points: "how many points a path has" };
  const EXPR = { "length > x": (len, n, x) => len > x, "length < x": (len, n, x) => len < x, "points > x": (len, n, x) => n > x };
  const HEIGHT = { "speed × x": 0, "time × x": 1, "along × x": 2, "x": 3 };          // the view's shader knows these four (view.js, lift)
  G.DATA = DATA;
  const DEFS = new Map();
  function defOf(key) {                                             // the engine's node for a catalogue row, if it has one
    if (!E) return null;
    if (DEFS.has(key)) return DEFS.get(key);
    const row = ROW.get(key), full = row ? row.key : key, g = E.guidOf ? E.guidOf(full) : null;
    let d = (g && E.registry.ofGuid(g)) || E.registry.ofKey(full);
    if (!d && row && called(row)) {                                 // a catalogue whose panels are not the engine's (one made by hand): by tab and name,
      const s = E.registry.ofKey(shortOf(row));                     // unless that node has a row of its own
      if (s && !ROW.has(s.tab + "/" + s.panel + "/" + s.name)) d = s;
    }
    if (d && g && d.guid && d.guid !== g) d = null;                 // of two that share tab, panel and name: not the other one
    DEFS.set(key, d);
    return d;
  }
  const NAMES = ["speed", "true_speed", "time", "heading", "kind", "cause", "camera", "class", "layer", "pass", "length", "along", "distance", "index", "points"];      // the data a pass's paths carry, and the ones worked out (nodes/data.js)
  const SETUP = {
    "motus/Pass": (n) => {                                            // which pass: said on the node; a click lists the others
      n.preview = true;
      if (n.ins[0] && D) { n.ins[0].value = D.when; n.ins[0].picks = PASSES.map((p) => p.when); n.ins[0].menu = true; }
    },
    "motus/Collage": (n) => {                                         // which passes: picked on the node from the site's (app.js's list), the open one and the one before it to start
      n.preview = true;
      if (!n.passes) n.passes = D ? [D.id].concat(PASSES.filter((p) => p.id !== D.id).slice(0, 1).map((p) => p.id)) : [];
      if (n.ins[0]) { n.ins[0].menu = true; n.ins[0].multi = true; n.ins[0].picks = PASSES.map((p) => p.when); n.ins[0].value = G.picked(n); }
    },
    "motus/Filter": (n) => { n.ins[1].expr = "length > x"; n.ins[1].exprs = Object.keys(EXPR); n.ins[1].value = 0; n.preview = true; },
    "motus/Extrude By": (n) => {
      n.ins[1].expr = "speed × x"; n.ins[1].exprs = Object.keys(HEIGHT); n.ins[1].value = 0.5;
      n.ins[2].value = "Z"; n.ins[3].value = "the path"; n.ins[3].fixed = true; n.preview = true;         // Direction: Z, -Z or a vector ({0.3, 0, -1})
    },
    "Transform/Rotate": (n) => { n.ins[1].deg = false; n.ins[1].canDeg = true; n.ins[2].value = "XY"; n.ins[2].fixed = true; n.preview = true; },
    "motus/Time Trim": (n) => { n.preview = true; },
    "Params/Gradient": (n) => { n.ramp = "speed"; },
    "motus/Colour By": (n) => { n.ins[1].value = "speed"; n.ins[1].picks = ["speed", "true_speed", "time", "length", "along", "cause", "heading", "kind", "camera", "layer", "pass"]; n.preview = true; },
    "motus/Attribute": (n) => { n.ins[1].value = "speed"; n.ins[1].picks = NAMES; },
    "motus/Evaluate Data": (n) => { n.ins[1].value = "speed"; n.ins[1].picks = NAMES; n.ins[2].value = 0.5; },
    "motus/Split By": (n) => { n.ins[1].value = "camera"; n.ins[1].picks = ["camera", "layer", "pass", "class", "kind", "cause"]; n.preview = true; },
    "motus/Sort By": (n) => { n.ins[1].value = "length"; n.ins[1].picks = ["length", "points", "speed", "true_speed", "time", "camera", "layer", "pass", "class"]; },
    "motus/Promote": (n) => { n.ins[1].value = "speed"; n.ins[1].picks = NAMES; n.ins[2].value = "mean"; n.ins[2].picks = ["mean", "min", "max", "first", "last", "sum"]; },
    "motus/Resample": (n) => { n.ins[1].value = 10; n.preview = true; },
    "motus/Deconstruct Paths": (n) => { n.preview = false; },                 // its points are the paths' own: a lamp, off
    "motus/Terrain": (n) => { n.preview = false; },                          // the ground Live draws already: a lamp, off (on, its surface)
    "Display/Legend": (n) => { n.legend = true; },                           // its rows under the node too (ui/canvas.js)
  };
  G.isLive = (r) => !!defOf(keyOf(r));
  /** A Collage's Passes as it reads on the node: how many are picked. */
  G.picked = (n) => { const k = (n.passes || []).length; return k ? k + (k === 1 ? " pass" : " passes") : "none"; };
  /** A pass into a Collage, or out of it (app.js's list): its layers in the site's order, the newest first. */
  G.pickPass = (n, id) => {
    const s = (n.passes || []).slice(), i = s.indexOf(id), at = (x) => { const k = PASSES.findIndex((p) => p.id === x); return k < 0 ? 1e9 : k; };
    if (i >= 0) s.splice(i, 1); else if (s.length < 64) s.push(id); else return false;
    n.passes = s.sort((a, b) => at(a) - at(b));
    if (n.ins[0]) n.ins[0].value = G.picked(n);
    changed();
    return true;
  };
  /* The widgets of Params > Input beside the slider and the panel: the node's kind (ui/canvas.js draws it), what it
     gives, and what it holds when placed. A Gradient stays a node with ports and holds its ramp's name (SETUP). */
  const WD = (E && E.widgets) || { gradients: ["speed"], graphs: ["linear"], listItems: () => [], shown: {}, marks: {} };
  const WIDGET = { "Params/Boolean Toggle": ["toggle", "Boolean", { value: false }], "Params/Button": ["button", "Boolean", { value: false }],
    "Params/Value List": ["list", "Any", { text: "One = 1\nTwo = 2\nThree = 3", index: 0 }], "Params/Digit Scroller": ["field", "Number", { value: 1 }],
    "Params/Colour Swatch": ["swatch", "Colour", { colour: "#ffffff" }], "Params/Colour Picker": ["swatch", "Colour", { colour: "#ffffff" }],
    "Params/Graph Mapper": ["mapper", "Number", { graph: "linear" }],
    "Params/MD Slider": ["pad", "Point", { px: 0.5, py: 0.5 }], "Params/Control Knob": ["knob", "Number", { value: 0, min: 0, max: 10 }],
    /* by their whole key: [kind, what it gives (none: ""), what it holds when placed, what it takes (none: absent)] */
    "Params/Input/Calendar": ["calendar", "Text", { date: "" }], "Params/Input/Clock": ["clock", "Text", { time: "" }],
    "Params/Input/Colour Wheel": ["wheel", "Colour", { hue: 0.6, sat: 0.6, scheme: "triad" }],          // blue, rose, green: not the orange and violet the app keeps for itself
    "Params/Util/Cherry Picker": ["picker", "Any", { branch: 0, index: 0 }, "Any"], "Params/Util/Jump": ["jump", "", {}], "Params/Util/Scribble": ["scribble", "", { text: "A note" }],
    "Params/Util/Data Recorder": ["recorder", "Any", { on: true, limit: 100, clear: 0 }, "Any"], "Params/Util/Trigger": ["trigger", "Number", { on: false, interval: 500, count: 0 }],
    "Display/Graphs/Bar Graph": ["chart", "Number", { chart: "bar" }, "Number"], "Display/Graphs/Pie Chart": ["chart", "Text", { chart: "pie" }, "Text"],
    "Display/Graphs/Quick Graph": ["chart", "Number", { chart: "quick", mode: "line" }, "Number"], "Display/Graphs/Value Tracker": ["chart", "Number", { chart: "tracker" }, "Number"],
    "Display/Graphs/Image Gallery": ["gallery", "", { at: 0 }, "Text"] };
  const MODES = ["line", "dots"];                                    // a Quick Graph's
  const two = (x) => String(x).padStart(2, "0");
  const dayOf = (d) => d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate()), hms = (d) => two(d.getHours()) + ":" + two(d.getMinutes()) + ":" + two(d.getSeconds());
  /** What a widget holds, as it is saved and as the engine gets it (node.params). */
  /** Nodes with a text of their own (the engine's params key, its first text): Path Mapper's mappings, Expression's expression. */
  const TYPED = { "Sets/Path Mapper": ["text", ""], "Maths/Expression": ["expression", "x + y"] };
  function held(n) {
    if (n.textKey) return { [n.textKey]: n[n.textKey] || "" };
    const k = n.kind;
    return k === "toggle" || k === "field" ? { value: n.value } : k === "list" ? { text: n.text, index: n.index } : k === "swatch" ? { colour: n.colour } : k === "mapper" ? { graph: n.graph } : k === "pad" ? { px: n.px, py: n.py } : k === "knob" ? { value: n.value, min: n.min, max: n.max } :
      k === "calendar" ? { date: n.date } : k === "wheel" ? { hue: n.hue, sat: n.sat, scheme: n.scheme } : k === "picker" ? { branch: n.branch, index: n.index } : k === "scribble" ? { text: n.text } :
      k === "recorder" ? { on: n.on, limit: n.limit } : k === "trigger" ? { on: n.on, interval: n.interval } : k === "chart" ? (n.chart === "quick" ? { mode: n.mode } : {}) : k === "clock" || k === "jump" ? {} :
      k === "gallery" ? { at: n.at | 0 } : n.passes ? { passes: n.passes.slice() } : n.ramp ? { ramp: n.ramp } : null;
  }
  G.items = (n) => WD.listItems(n.text);
  /** The month a Calendar shows ("2026-11"): the one it was turned to, else its date's. */
  G.month = (n) => n.shown || String(n.date || dayOf(new Date())).slice(0, 7);
  /** A click on a widget (part: which part of it, ui/canvas.js): a toggle turns, a list and a graph and a gradient take
      their next; a Calendar turns its month or takes a day; a Cherry Picker its next branch or item; a Recorder or a
      Trigger goes on or off, a Recorder forgets; a Quick Graph draws the other way, a Value Tracker starts again. False: nothing changed. */
  G.press = (n, part) => {
    const after = (list, v) => list[(list.indexOf(v) + 1) % list.length];
    if (n.kind === "toggle") n.value = !n.value;
    else if (n.kind === "list") { const m = G.items(n).length; if (m < 2) return false; n.index = (n.index + 1) % m; }
    else if (n.kind === "mapper") n.graph = after(WD.graphs, n.graph);
    else if (n.kind === "calendar") {
      if (part === "prev" || part === "next") { const [y, m] = G.month(n).split("-").map(Number), d = new Date(y, m - 1 + (part === "next" ? 1 : -1), 1); n.shown = d.getFullYear() + "-" + two(d.getMonth() + 1); }
      else if (part > 0) { const day = G.month(n) + "-" + two(part); if (day === n.date) return false; n.date = day; }
      else return false;
    } else if (n.kind === "wheel" && part === "scheme") n.scheme = after(WD.schemes || ["one"], n.scheme);
    else if (n.kind === "picker" && (part === "branch" || part === "index")) {
      const t = n.args && n.args[0], nb = t ? t.branches : 0;
      if (!t || !t.count) return false;
      if (part === "branch") { if (nb < 2) return false; n.branch = (n.branch + 1) % nb; n.index = 0; } else { const m = t.shape.size(Math.min(n.branch, nb - 1)); if (m < 2) return false; n.index = (n.index + 1) % m; }
    } else if ((n.kind === "recorder" || n.kind === "trigger") && part === "on") { n.on = !n.on; n.due = 0; }
    else if (n.kind === "recorder" && part === "clear") n.clear = (n.clear | 0) + 1;
    else if (n.kind === "chart" && n.chart === "quick") n.mode = after(MODES, n.mode);
    else if (n.kind === "chart" && n.chart === "tracker") { if (!n.history || !n.history.length) return false; n.history = []; emit("solved"); return true; }
    else if (n.kind === "gallery" && (part === "before" || part === "after")) { const m = (n.shots || []).length; if (m < 2) return false; n.at = ((n.at | 0) % m + (part === "after" ? 1 : m - 1)) % m; }
    else if (n.ramp) n.ramp = after(WD.gradients, n.ramp);
    else return false;
    changed();
    return true;
  };
  /** A widget's value set by hand: a button held or let go, a colour picked, a number or a list typed. */
  G.hold = (n, key, v) => { if (n[key] === v) return false; n[key] = v; if (n.kind === "list") n.index = Math.min(n.index, Math.max(0, G.items(n).length - 1)); changed(); return true; };

  /* ---------- nodes ---------- */
  const port = (q) => ({ k: q[0], n: q[1], ty: q[2] });
  function make(row, x, y, o) {
    const k = called(row);
    const n = { id: 0, key: keyOf(row), row, name: row.n, nick: row.k || row.n, x, y, w: 0, h: 0, kind: "comp", ins: row.i.map(port), outs: row.o.map(port),
                live: !!defOf(keyOf(row)), state: "ok", ms: 0, a: 1, dy: 0, hv: 0, sl: 0 };
    const any = () => [{ k: "", n: "Data", ty: "Any" }];
    if (k === "Params/Number Slider") { n.kind = "slider"; n.min = 0; n.max = 10; n.dec = 1; n.value = 5; n.ins = []; n.outs = [{ k: "", n: "Number", ty: "Number" }]; }
    else if (k === "Params/Panel") { n.kind = "panel"; n.text = ""; n.ins = any(); n.outs = any(); }
    else if (k === "Params/Param Viewer") { n.kind = "viewer"; n.ins = any(); n.outs = any(); }
    else if (WIDGET[k] || WIDGET[row.key]) {
      const wd = WIDGET[k] || WIDGET[row.key];
      n.kind = wd[0]; n.ins = wd[3] ? [{ k: "", n: wd[3] === "Any" ? "Data" : wd[3], ty: wd[3] }] : []; n.outs = wd[1] ? [{ k: "", n: wd[1] === "Any" ? "Data" : wd[1], ty: wd[1] }] : []; Object.assign(n, wd[2]);
      if (n.kind === "mapper") n.ins = [{ k: "", n: "Number", ty: "Number" }];
      if (n.kind === "gallery") n.ins = [{ k: "F", n: "Files", ty: "Text" }];
      if (n.kind === "calendar") n.date = dayOf(new Date());
      if (n.kind === "clock") n.time = hms(new Date());
    }
    else if (!n.ins.length && !n.outs.length) { n.kind = "param"; n.ins = any(); n.outs = any(); }
    if (SETUP[k]) SETUP[k](n);
    if (k === "Kangaroo2/StepSolver") { n.stepper = true; n.tick = 0; }      // steps on the page's beat while its Animate is on (keepBeat)
    if (TYPED[k]) { n.textKey = TYPED[k][0]; if (typeof n[n.textKey] !== "string") n[n.textKey] = TYPED[k][1]; }      // a node with a text of its own: typed on a double-click
    if (n.kind === "comp" && n.live && n.preview === undefined) {      // a node that gives geometry has a lamp, on: drawn in the view as Grasshopper would
      const d = defOf(keyOf(row)), GEO = { curve: 1, point: 1, plane: 1, mesh: 1, image: 1 };
      if (d && d.outputs.some((p) => GEO[p.type] || (!p.type && (d.tab === "Transform" || d.tab === "Surface" || d.tab === "Mesh")))) n.preview = true;
    }
    if (o) Object.assign(n, o);
    return n;
  }
  function add(row, x, y, o) {
    const n = make(row, x, y, o);
    n.id = ++G.seq;
    G.nodes.push(n); G.byId.set(n.id, n);
    return n;
  }
  G.add = (row, x, y, o) => { const n = add(row, x, y, o); changed(); return n; };
  G.remove = (ids) => {
    const s = new Set(ids);
    G.nodes = G.nodes.filter((n) => !s.has(n.id));
    G.wires = G.wires.filter((w) => !s.has(w.a) && !s.has(w.b));
    for (const g of G.groups) g.ids = g.ids.filter((i) => !s.has(i));
    G.groups = G.groups.filter((g) => g.ids.length);
    s.forEach((i) => { G.byId.delete(i); G.sel.delete(i); });
    changed();
  };
  function down(id, seen) { for (const w of G.wires) if (w.a === id && !seen.has(w.b)) { seen.add(w.b); down(w.b, seen); } return seen; }
  G.down = (id) => down(id, new Set());
  G.cycle = (a, b) => a === b || down(b, new Set()).has(a);          // would a wire a -> b close a loop?
  function wire(a, o, b, i) { const w = { id: ++G.seq, a: a.id || a, o, b: b.id || b, i, a_: 1, hot: 0, pulse: -1 }; G.wires.push(w); return w; }
  G.connect = (a, o, b, i, keep) => {
    if (G.cycle(a, b)) return null;
    if (G.wires.some((w) => w.a === a && w.o === o && w.b === b && w.i === i)) return null;
    if (!keep) G.wires = G.wires.filter((w) => !(w.b === b && w.i === i));
    const w = wire(a, o, b, i);
    changed();
    return w;
  };
  G.cut = (id) => { G.wires = G.wires.filter((w) => w.id !== id); if (G.selWire === id) G.selWire = 0; changed(); };
  G.front = (id) => { const i = G.nodes.findIndex((n) => n.id === id); if (i >= 0 && i < G.nodes.length - 1) G.nodes.push(G.nodes.splice(i, 1)[0]); };

  /* ---------- solving: the engine ---------- */
  const solver = E ? new E.Solver() : null, memoParams = new Map();
  function paramsOf(n) {                                            // a node's own values, the same object while they are the same
    const o = n.kind === "slider" ? { value: n.value } : n.kind === "panel" ? { text: n.text || "" } : n.kind === "button" ? { value: !!n.value } : n.kind === "clock" ? { time: n.time } :
      n.kind === "trigger" ? { on: !!n.on, interval: n.interval, count: n.count | 0 } : n.kind === "recorder" ? { on: !!n.on, limit: n.limit, clear: n.clear | 0 } : { ...(held(n) || {}) };
    if (n.stepper) o.tick = n.tick | 0;                                // a StepSolver's beat: a new step (not kept with the definition)
    if (n.files) o.files = n.files;                                   // what the page has read for Read File and Import Image (reads, below): not kept with the definition
    if (n.pictures) o.pictures = n.pictures;
    if (n.got) o.got = n.got;                                         // how much of what it asked for has come (More, below): it solves again
    if (n.grab) o.grab = n.grab;                                      // a Grab node's particle, dragged in the view (G.grab)
    if (n.seed && n.kind === "recorder") o.seed = n.seed;             // a Data Recorder's items, from before a reopen or a move to the worker (keepLog)
    const k = JSON.stringify(o), was = memoParams.get(n.id);
    if (was && was.k === k) return was.o;
    memoParams.set(n.id, { k, o });
    return o;
  }
  function inputsOf(n, def) {
    if (def.id === "motus.clock") return { t: { value: G.clock }, p: { value: !!G.playing } };
    const out = {};
    def.inputs.forEach((q, i) => {
      const p = n.ins[i];
      if (!p || p.fixed || p.multi) return;                         // a Collage's Passes says what is picked (its params): not a value
      const cfg = {};
      if (typeof p.value === "number" || (typeof p.value === "string" && (p.picks || q.type === "text"))) cfg.value = p.value;      // a text input's own text (a file's path, a dimension's text) too
      if (p.expr) { cfg.expr = p.expr; cfg.per_point = true; }
      else if (p.deg) cfg.expr = "rad(x)";
      out[q.nick] = cfg;
    });
    return out;
  }
  const WAIT = {};                                                  // a node the worker was not asked about yet
  const pageState = (id) => { const s = solver.nodes.get(String(id)); return s ? { status: s.status, message: s.message, ms: s.ms, outputs: s.outputs || [], args: s.memo.map((m) => (m ? m.tree : null)), need: s.need && s.need.length ? s.need : null } : null; };
  function defsNow() { const defs = new Map(); for (const n of G.nodes) { const d = defOf(n.key); if (d) defs.set(n.id, d); } return defs; }
  /* The definition as the engine solves it: the nodes it has, their values, the wires between them. */
  function engineDoc(defs) {
    const wires = [];
    for (const w of G.wires) {
      const a = defs.get(w.a), b = defs.get(w.b);
      if (a && b && a.outputs[w.o] && b.inputs[w.i]) wires.push({ from: [String(w.a), a.outputs[w.o].nick], to: [String(w.b), b.inputs[w.i].nick] });
    }
    return { nodes: G.nodes.filter((n) => defs.has(n.id)).map((n) => ({ id: String(n.id), type: defs.get(n.id).id, inputs: inputsOf(n, defs.get(n.id)), params: paramsOf(n) })), wires };
  }
  let engineMs = 0;
  const SINKS = { "motus.still": "still", "motus.video": "video", "motus.bake": "bake" };      // motus > Output (nodes/motus.js): run from the page (app.js Out)
  const CLOUD_DOT = 0.09;                                           // m: a cloud's point, as Live's (live/cloud.js LOOK.laptop)

  /* ---------- what the page keeps of what came in: a Value Tracker's history, the files Read File and Import Image read ---------- */
  const HISTORY = 120;
  function track(n) {                                               // a Value Tracker: the first numbers that came in, each time they are new
    const a = n.args[0];
    if (a === n.trackOf) return;
    n.trackOf = a;
    if (!a || !a.count || a.stride !== 1 || !ArrayBuffer.isView(a.values)) return;
    (n.history = n.history || []).push({ t: Date.now(), v: Array.from(a.values.subarray(0, 8), Number) });
    if (n.history.length > HISTORY) n.history.splice(0, n.history.length - HISTORY);
  }
  /** What a graph on the canvas draws (ui/canvas.js): numbers (the first 512), or a Pie Chart's slices (a text and how often it came, the largest first). */
  G.chart = (n) => {
    const v = n.args ? n.args[0] : null;
    if (n.chartOf === v && n.chartData) return n.chartData;
    n.chartOf = v;
    const out = { values: [], count: v && !isPaths(v) ? v.count : 0, slices: [] };
    if (out.count && n.chart === "pie") {
      const m = new Map();
      for (let i = 0; i < v.count; i++) { const k = v.stride === 1 ? String(typeof v.values[i] === "number" ? nf(v.values[i]) : v.values[i]) : item(v, i); m.set(k, (m.get(k) || 0) + 1); }
      out.slices = [...m].map(([text, k]) => ({ text, f: k / v.count })).sort((a, b) => b.f - a.f);
    } else if (out.count && v.stride === 1) for (let i = 0; i < Math.min(512, v.count); i++) { const x = Number(v.values[i]); if (x === x) out.values.push(x); }
    return (n.chartData = out);
  };
  /** A Legend's rows and rectangle (nodes/display2.js legendOf), as the canvas and the view draw them. */
  G.legend = (n) => { if (!n.args || !WD.legendOf) return { rows: [], rect: null }; if (n.legendOf !== n.args) { n.legendOf = n.args; try { n.legendData = WD.legendOf(n.args); } catch (e) { n.legendData = { rows: [], rect: null }; } } return n.legendData; };
  /* Read File and Import Image: the file is read through the app (its text: /api/app/text; a picture: /file, made
     smaller), once a path, and handed to the node (paramsOf). In the page only: in node there is no app to ask. */
  const READ = new Map();
  const b64 = (u) => { let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  const readText = (p) => fetch("/api/app/text?path=" + encodeURIComponent(p)).then((r) => r.json().then((j) => (r.ok ? { text: String(j.text) } : { error: j.error || "the app answered " + r.status })))
    .catch((e) => ({ error: String(e.message || e) }));
  const readPicture = (p) => new Promise((ok) => {
    const im = new Image();
    im.onload = () => {
      const k = Math.min(1, 160 / Math.max(im.width, im.height, 1)), w = Math.max(1, Math.round(im.width * k)), h = Math.max(1, Math.round(im.height * k)), c = document.createElement("canvas");
      c.width = w; c.height = h;
      const x = c.getContext("2d");
      x.drawImage(im, 0, 0, w, h);
      ok({ w, h, data: b64(new Uint8Array(x.getImageData(0, 0, w, h).data.buffer)) });
    };
    im.onerror = () => ok({ error: "No picture could be read at " + p });
    im.src = "/file?path=" + encodeURIComponent(p) + "&w=320";
  });
  function reads(n, def) {
    const kind = !def ? null : def.id === "params.read_file" ? "files" : def.id === "params.import_image" ? "pictures" : null, f = kind ? n.args[0] : null;
    if (!f || typeof document === "undefined" || !Array.isArray(f.values)) return;
    for (const p of new Set(f.values.filter((x) => typeof x === "string" && x))) {
      if ((n[kind] || {})[p]) continue;
      const key = kind + "|" + p;
      if (!READ.has(key)) READ.set(key, kind === "files" ? readText(p) : readPicture(p));
      READ.get(key).then((r) => { if (G.byId.get(n.id) !== n || (n[kind] || {})[p]) return; n[kind] = { ...(n[kind] || {}), [p]: r }; G.solve(); });
    }
  }

  /* ---------- what a node loads when it is placed (nodes/motus.js want) ---------- */
  /* A Run, a Recording, a Cloud or a Collage asks for what the pass the page opened with does not carry (its state's
     need, after a solve here or in the worker). Each key is fetched from the app once, handed to the engine here and
     to the worker (setMore), and the nodes that asked solve again: their params carry how much has come (got), which
     the solver takes as a new value. What could not be had comes as { error }, and the node says why. */
  const MORE = new Map();                                           // key -> { done, value }
  const ask_ = window.fetch ? window.fetch.bind(window) : typeof fetch === "function" ? fetch : null;
  const getJSON = async (url) => { const r = await ask_(url), j = await r.json(); if (!r.ok) throw new Error((j && j.error) || "the app answered " + r.status); return j; };
  const moreURL = (run, id, what) => "/api/graph/pass/more?run=" + encodeURIComponent(run) + "&id=" + encodeURIComponent(id) + "&what=" + what;
  const LOADERS = {
    tracks: () => getJSON(moreURL(D.from, D.id, "tracks")),
    recording: () => getJSON(moreURL(D.from, D.id, "recording")),
    cloud: async () => {                                            // each camera's cloud.bin, as Live fetches it, in the page's frame
      const one = async (g) => {
        const q = "?run=" + encodeURIComponent(g.run), head = await ask_("/live/pkg/cloud.json" + q);
        if (!head.ok) return null;                                  // this camera has none
        const r = await ask_("/live/pkg/cloud.bin" + q);
        if (!r.ok) throw new Error(g.name + "'s point cloud could not be read (" + r.status + ")");
        return { name: g.name, ...E.cloudRecords(await r.arrayBuffer(), g.offset || [0, 0, 0]) };
      };
      const cams = (await Promise.all((D.grounds || []).filter((g) => g && g.run).map(one))).filter(Boolean);
      return cams.length ? { cameras: cams } : null;
    },
    layer: (x) => {                                                 // a saved pass of the site, by its id or its time
      const p = PASSES.find((q) => q.id === x || q.when === x);
      if (!p) throw new Error("This site has no saved pass " + x);
      return getJSON(moreURL(p.run, p.id, "layer"));
    },
  };
  function arrived(key, value) {
    const s = MORE.get(key);
    s.done = true; s.value = value === undefined ? null : value;
    E.setMore(key, s.value);
    if (W) W.worker.postMessage({ type: "more", key, value: s.value });
    let any = false;
    for (const n of G.nodes) if (n.need && n.need.includes(key)) { (n.fed = n.fed || new Set()).add(key); n.got = (n.got | 0) + 1; any = true; }
    if (any) G.solve();
  }
  function load(key) {
    const i = key.indexOf(":"), f = LOADERS[i < 0 ? key : key.slice(0, i)];
    MORE.set(key, { done: false, value: undefined });
    Promise.resolve().then(() => { if (!f) throw new Error("Nothing is loaded as " + key); if (!ask_) throw new Error("There is no app to ask"); return f(i < 0 ? "" : key.slice(i + 1)); })
      .then((v) => v, (e) => ({ error: String(e && e.message ? e.message : e) }))
      .then((v) => arrived(key, v));
  }
  /** After a solve: what the node asked for and is not here, fetched; what came already but not to the solve that
      asked (an answer older than it), handed over again, once. */
  function needs(n, st) {
    n.need = st && st.need && st.need.length ? st.need : null;
    if (!n.need || !D) return;
    let again = false;
    for (const k of n.need) {
      const s = MORE.get(k);
      if (!s) load(k);
      else if (s.done && !(n.fed = n.fed || new Set()).has(k)) {
        n.fed.add(k); n.got = (n.got | 0) + 1; again = true;
        if (W) W.worker.postMessage({ type: "more", key: k, value: s.value });
      }
    }
    if (again) Promise.resolve().then(() => G.solve());
  }
  G.more = (key) => { const s = MORE.get(key); return s && s.done ? s.value : undefined; };

  /* ---------- Image Gallery: pictures drawn on the node ---------- */
  /* What comes in: pictures by their paths, or folders of them (the app lists a folder's: /api/graph/pictures, not a
     run's own), or what an Import Image wired in reads. Each read once through the app (/file, made smaller). */
  const SHOTS = new Map(), FOLDERS = new Map(), PICTURE = /\.(png|jpe?g|bmp|gif|webp)$/i, SHOTS_MAX = 48;
  function shotOf(p) {
    if (!SHOTS.has(p)) {
      const s = { path: p, name: p.split(/[\\/]/).pop(), img: null, w: 0, h: 0, error: "" };
      SHOTS.set(p, s);
      const im = new Image();
      im.onload = () => { s.img = im; s.w = im.naturalWidth || 1; s.h = im.naturalHeight || 1; emit("solved"); };
      im.onerror = () => { s.error = "cannot be read"; emit("solved"); };
      im.src = "/file?path=" + encodeURIComponent(p) + "&w=480";
    }
    return SHOTS.get(p);
  }
  function gallery(n) {
    if (typeof document === "undefined") return;
    const w = G.source(n.id, 0), up = w ? G.byId.get(w.a) : null, upDef = up ? defOf(up.key) : null;
    const t = upDef && upDef.id === "params.import_image" ? up.args && up.args[0] : n.args && n.args[0];       // an Import Image: the files it reads
    const paths = t && Array.isArray(t.values) ? [...new Set(t.values.filter((x) => typeof x === "string" && x.trim()).map((x) => x.trim()))] : [];
    const list = [];
    n.galleryNote = paths.length ? "" : "no pictures";
    for (const p of paths) {
      if (PICTURE.test(p)) { list.push(p); continue; }
      const f = FOLDERS.get(p);
      if (!f) {
        const s = {};
        FOLDERS.set(p, s);
        getJSON("/api/graph/pictures?path=" + encodeURIComponent(p)).then((r) => { s.list = r.pictures; }, (e) => { s.error = String(e.message || e); }).then(() => G.solve());
        n.galleryNote = "reading the folder …";
      } else if (f.list) list.push(...f.list);
      else if (f.error) n.galleryNote = f.error;
    }
    n.shots = list.slice(0, SHOTS_MAX).map(shotOf);
  }

  /* ---------- a Data Recorder's items: kept across a move to the worker, and a reopen ---------- */
  /* What it holds is its node's in the solver (display2.js): a solver of its own (the worker's, the next page's) starts
     empty, so the page keeps the items it gives out (plain ones, LOG_CARRIED at most) and hands them over as its seed.
     A definition (the file, this laptop's copy) keeps them when they are few numbers or texts (LOG_KEPT): no points or
     paths go into a file. */
  const LOG_CARRIED = 2000, LOG_KEPT = 64;
  function keepLog(n, t) {
    if (t === n.logOf) return;
    n.logOf = t;
    n.log = null;
    if (!t || !t.count || isPaths(t) || t.count > LOG_CARRIED) return;
    const v = t.values, st = t.stride, plain = Array.isArray(v);
    if (plain && v.some((x) => typeof x !== "string" && typeof x !== "number" && typeof x !== "boolean")) return;
    const items = [];
    for (let i = 0; i < t.count; i++) items.push(st === 1 ? (plain ? v[i] : Number(v[i])) : Array.from(v.slice(i * st, i * st + st), Number));
    n.log = { kind: (plain ? "plain" : v.constructor.name) + ":" + st, items };
  }
  const logKept = (n) => (n.log && n.log.items.length <= LOG_KEPT && /:1$/.test(n.log.kind) ? n.log : null);

  /* ---------- what ticks: a Clock's time, a Trigger's beat ---------- */
  /** The clocks and the triggers at this moment (ms since 1970; now when left out). True: one moved, and it was solved again. */
  G.beat = (now) => {
    now = now === undefined ? Date.now() : now;
    let moved = false;
    for (const n of G.nodes) {
      if (n.kind === "clock") { const t = hms(new Date(now)); if (t !== n.time) { n.time = t; moved = true; } }
      else if (n.kind === "trigger" && n.on) { if (!n.due) n.due = now + Math.max(20, n.interval); else if (now >= n.due) { n.count = (n.count | 0) + 1; n.due = now + Math.max(20, n.interval); moved = true; } }
    }
    for (const n of G.nodes) if (n.stepper && animating(n)) { n.tick = (n.tick | 0) + 1; moved = true; }
    if (moved) G.solve();
    return moved;
  };
  /** A StepSolver whose Animate (its sixth input, as it was solved) is on, and that solved. */
  const animating = (n) => n.state === "ok" && !!(n.args && n.args[5] && n.args[5].count && n.args[5].values[0]);
  let beating = 0;
  function keepBeat() {                                             // a page with a Clock, or a Trigger that is on, beats ten times a second
    const any = G.nodes.some((n) => n.kind === "clock" || (n.kind === "trigger" && n.on) || (n.stepper && animating(n)));
    if (any && !beating && typeof document !== "undefined") beating = setInterval(() => G.beat(), 100);
    else if (!any && beating) { clearInterval(beating); beating = 0; }
  }
  /* A solve. got: the worker's answer ({ nodes: id -> { status, message, ms, outputs, args }, ms }) when it solved;
     without one the engine solves here, on the page's thread. Either way a wire's value is the engine's own tree. */
  function solve(got) {
    const t0 = performance.now(), out = new Map();
    G.draws = []; G.sinks = new Map();
    if (!solver || !D) { for (const n of G.nodes) { n.state = "proto"; n.args = []; } G.out = out; G.ms = 0; return; }
    const defs = defsNow();
    if (!got) { solver.load(engineDoc(defs)); solver.solve(); engineMs = performance.now() - t0; }
    for (const n of G.nodes) {
      const def = defs.get(n.id), st = !def ? null : got ? got.nodes.get(String(n.id)) || WAIT : pageState(n.id);
      n.note = "";
      if (!st) { n.state = "proto"; n.args = n.ins.map(() => null); n.ms = 0; out.set(n.id, n.outs.map(() => null)); continue; }
      if (st === WAIT) {                                              // placed since the worker was asked: it keeps what it had
        out.set(n.id, G.out.get(n.id) || n.outs.map(() => null));
        n.args = n.args || n.ins.map(() => null);
        if (n.state === "proto") n.state = "ok";
        continue;
      }
      const res = n.outs.map((_, o) => st.outputs[o] || null);
      out.set(n.id, res);
      n.args = n.ins.map((_, i) => st.args[i] || null);
      n.ms = st.ms;
      if (n.kind === "chart" && n.chart === "tracker") track(n);
      if (st.status === "error" || st.status === "warning") n.note = st.message;
      reads(n, def);
      needs(n, st);
      if (n.kind === "recorder") keepLog(n, res[0]);
      else if (n.kind === "gallery") gallery(n);
      n.state = st.status === "error" || (n.kind === "comp" && n.ins.length && n.outs.length && res[0] == null) ? "empty" : "ok";
    }
    G.out = out;
    /* What the view draws of a node: its paths (the first output) when its lamp is on; the points, planes and meshes
       of any output (view.js what) unless its lamp is off: a node without a lamp shows them, as Grasshopper would. */
    const what = window.View && window.View.what;
    for (const n of G.nodes) if (n.live && n.preview !== false) {
      const res = out.get(n.id), def = defs.get(n.id), sink = def ? SINKS[def.id] : null, show = sink ? [0] : def ? WD.shown[def.id] : null, v = show ? n.args[show[0]] : n.preview ? res[0] : null;
      const d = { id: n.id, batch: null, colour: "speed", trim: null, walls: false, n: 0, pts: 0, sel: !sink && G.sel.has(n.id) };
      if (show && !sink) {                                            // a preview: what came in, in its colours: one for all, or one an item (a path, a point, a mesh; the last again); white without one
        let c = n.args[show[1]];
        if (c && c.stride === 1 && WD.settle) {                         // a Panel's lines read as colours, a material (Create Material) as its diffuse and transparency: once
          if (!n.tinted || n.tinted.src !== c) {
            let to = null, op = 1;
            try {
              const ms = Array.isArray(c.values) && c.values.some((x) => x && x.kind === "material") ? c.values.map((x) => WD.materialOf(x)) : null;
              if (ms) { to = new E.Tree(Uint8Array.from(ms.flatMap((m) => (m ? m.diffuse : [255, 255, 255, 255]))), c.shape, 4); op = ms[0] ? 1 - ms[0].transparency : 1; }
              else to = WD.settle(c, "colour");
            } catch (e) { to = null; }
            n.tinted = { src: c, to, op };
          }
          if (n.tinted.op < 1) d.opacity = Math.max(0.05, n.tinted.op);
          c = n.tinted.to;
        }
        const wired = G.wires.some((w) => w.b === n.id && w.i === show[1]), s = show[2] ? n.args[show[2]] : null;
        d.tint = wired && c && c.stride === 4 && c.count ? (c.values[0] << 16) | (c.values[1] << 8) | c.values[2] : 0xffffff;
        if (wired && c && c.stride === 4 && c.count > 1) d.tints = c.values;
        if (show[2]) { d.size = s && s.count && s.values[0] > 0 ? +s.values[0] : 1; d.soft = show[3] === "soft"; }      // Dot Display, Cloud Display: dots that wide, in metres
      }
      if (def && def.tinted && !show && !sink) {                      // points in the colours the node gives with them (Cloud): small and faint, as Live draws a cloud
        const c = res[def.tinted[1]];
        if (c && c.stride === 4 && c.count > 1) d.tints = c.values;
        d.size = CLOUD_DOT; d.soft = true;
      }
      const mk = !sink && def && WD.marks ? WD.marks[def.id] : null;   // Display's tags and arrows (nodes/display.js): made again only when what came in is not the same
      if (mk) {
        const was = n.marked;
        if (!was || was.args.length !== n.args.length || was.args.some((a, i) => a !== n.args[i])) { let m = null; try { m = mk(n.args); } catch (e) { m = null; } n.marked = { args: n.args, marks: m }; }
        const m = n.marked.marks;
        if (m && (m.labels.length || m.arrows.length || (m.lines && m.lines.length) || (m.fills && m.fills.length) || (m.symbols && m.symbols.length) || m.legend)) d.marks = m;
        if (m && m.cut && !n.note) n.note = "Only the first 400 are drawn";
      }
      if (isPaths(v) && v.count) {
        const b = v.values, look = b.look || {};
        Object.assign(d, { batch: b, colour: look.colour || "speed", trim: look.trim === undefined ? null : look.trim, walls: !!look.walls, n: b.count, pts: b.points });
      }
      if (what && def) (show ? [v] : res).forEach((r, o) => {
        const w = !r ? null : show ? what(r, r.stride === 3 ? "point" : r.stride === 9 ? "plane" : "") : def.outputs[o] ? what(r, def.outputs[o].type) : null;
        if (!w) return;
        if (w.points) { (d.points = d.points || []).push(w.points); if (!d.batch) d.pts += w.points.length / 3; }
        if (w.planes) (d.planes = d.planes || []).push(w.planes);
        if (w.meshes) d.meshes = (d.meshes || []).concat(w.meshes);
        if (w.images) d.images = (d.images || []).concat(w.images);
      });
      const any = !!(d.batch || d.points || d.planes || d.meshes || d.images || d.marks);
      if (sink) G.sinks.set(n.id, { kind: sink, node: n, draw: any ? d : null });      // an Output node: what is wired into it, not drawn by the view
      else if (any) G.draws.push(d);
    }
    G.draws.sort((a, b) => !a.batch - !b.batch);                       // paths first: the status line counts the first
    const clocks = new Set(G.nodes.filter((n) => is(n, "motus/Clock")).map((n) => n.id));
    G.clockUsed = G.wires.some((w) => clocks.has(w.a));
    G.clockLive = G.wires.some((w) => clocks.has(w.a) && w.o === 0 && G.byId.get(w.b) && !is(G.byId.get(w.b), "motus/Time Trim")) ||
                  G.wires.some((w) => clocks.has(w.a) && w.o === 2);
    G.ms = got ? got.ms : performance.now() - t0;
    keepBeat();
  }

  /* ---------- where it solves ---------- */
  /* Here, on the page's thread, while a solve is shorter than a frame: the picture is new in the same frame. Once a
     solve has taken longer, in the worker (core/worker.js) from then on: the canvas and the view keep their frames,
     the newest definition wins, and the answer's trees are made again here (core/carry.js), a thing sent once.
     While an answer is on its way the page shows the last one. If the worker cannot be had or fails: here again.
     ?thread=page keeps it here, ?thread=worker starts there. */
  const FRAME = 16, THREAD = new URLSearchParams((window.location || {}).search || "").get("thread");
  let W = null, noWorker = THREAD === "page";
  G.thread = "page"; G.solving = false; G.workerError = "";
  function ask() {
    if (W.busy) { W.again = true; return; }
    W.busy = true; W.again = false; G.solving = true;
    W.worker.postMessage({ type: "solve", seq: ++W.seq, doc: engineDoc(defsNow()) });
  }
  function toPage(why) {
    try { W.worker.terminate(); } catch (e) { /* gone */ }
    W = null; noWorker = true; G.thread = "page"; G.solving = false; G.workerError = String(why || "");
    solve(); emit("solved");
  }
  function heard(m) {
    if (!W) return;
    if (m.type === "error") { toPage(m.message); return; }
    if (m.type !== "solved") return;
    W.busy = false;
    const nodes = new Map();
    try {
      const trees = W.recv.take(m);
      let at = 0;
      for (const [id, s] of m.nodes) { nodes.set(id, { status: s.status, message: s.message, ms: s.ms, outputs: trees.slice(at, at + s.outs), args: trees.slice(at + s.outs, at + s.outs + s.args), need: s.need || null }); at += s.outs + s.args; }
    } catch (e) { toPage(e.message); return; }
    W.last = { nodes, ms: m.ms };
    G.solving = W.again; G.answers = (G.answers || 0) + 1;
    solve(W.last); emit("solved");
    if (W && W.again) ask();
  }
  function toWorker() {
    if (W || noWorker || !E.worker || typeof Worker === "undefined") return;
    const nodes = new Map();
    for (const id of solver.nodes.keys()) nodes.set(id, pageState(id));
    try {
      const w = E.worker();
      W = { worker: w, recv: new E.Receiver(), busy: false, again: false, seq: 0, last: { nodes, ms: G.ms } };
      w.onmessage = (e) => heard(e.data);
      w.onerror = (e) => { if (e && e.preventDefault) e.preventDefault(); if (W && W.worker === w) toPage((e && e.message) || "the solver's worker stopped"); };
      w.postMessage({ type: "pass", info: passInfo, pass: { P: D.P, start: D.start, V: D.V, T: D.T, H: D.H, K: D.K, C: D.C, F: D.F, S: D.S, cam: D.cam, cams: D.cams, cls: D.cls, classes: D.classes, kinds: D.kinds, causes: D.causes, grounds: D.grounds, np: D.np, duration: D.duration,
        Pt: D.Pt, Vt: D.Vt, lay: D.lay, layers: D.layers, lpass: D.lpass, passes: D.passes, aerial: D.aerial, centre: D.centre, recording: D.recording, tracks: D.tracks } });
      for (const [key, s] of MORE) if (s.done) w.postMessage({ type: "more", key, value: s.value });      // what the nodes loaded so far
      for (const n of G.nodes) if (n.kind === "recorder") n.seed = n.log || null;                        // a Recorder's items: the worker's solver starts with them
    } catch (e) { W = null; noWorker = true; G.workerError = String(e && e.message ? e.message : e); return; }
    G.thread = "worker";
    ask();
  }
  function run() {
    if (W) { solve(W.last); ask(); return; }
    solve();
    if (solver && D && (engineMs > FRAME || THREAD === "worker")) toWorker();
  }
  function changed() { run(); emit("solved"); emit("change"); }
  G.solve = () => { run(); emit("solved"); };
  G.touch = changed;
  G.tick = (clock, playing) => {                                    // the view's clock moved
    const flip = playing !== G.playing;
    G.clock = clock; G.playing = playing;
    if (!(G.clockLive || (flip && G.clockUsed))) return;
    if (W) ask(); else { run(); emit("solved"); }                   // in the worker: the picture follows with its answer
  };
  G.value = (id, o) => { const r = G.out.get(id); return r ? r[o] || null : null; };
  G.source = (id, i) => G.wires.find((w) => w.b === id && w.i === i) || null;
  G.arg = (n, i) => (n.args ? n.args[i] || null : null);            // what came into an input at the last solve
  G.nf = nf;
  /* ---------- Kangaroo2's Grab, dragged in the view (ui/view.js) ---------- */
  /* While a Grab node is selected, its particles are those of the solvers it feeds: their V, every particle's place in
     the order the solver numbers them. A press near one in the view takes it; while the button is held the Grab
     node's params carry { index, to } (that particle, where the pointer has it), and the solver pulls it there. */
  const GRAB = "k2.main.grab";
  /** The selected Grab node, the solver it feeds and that solver's particles ({ node, solver, P, count }), or null. */
  G.grabbable = () => {
    for (const id of G.sel) {
      const n = G.byId.get(id), d = n && defOf(n.key);
      if (!d || d.id !== GRAB) continue;
      for (const s of G.down(n.id)) {
        const m = G.byId.get(s), e = m && defOf(m.key), o = e && e.id.startsWith("k2.") ? e.outputs.findIndex((p) => p.nick === "V") : -1, v = o >= 0 ? G.value(m.id, o) : null;
        if (v && v.stride === 3 && v.count) return { node: n, solver: m, P: v.values, count: v.count };
      }
    }
    return null;
  };
  /** A particle held where the pointer has it (index null: let go); the Grab node solves again with it. */
  G.grab = (n, index, to) => {
    const g = index === null || index === undefined ? null : { index: index | 0, to: to.map((x) => Math.round(x * 1e4) / 1e4) };
    if (JSON.stringify(g) === JSON.stringify(n.grab || null)) return;
    n.grab = g;
    G.solve();
  };
  /* an input's expression as it reads: x replaced by the number it has now */
  G.exprText = (n, i) => {
    const p = n.ins[i], v = G.arg(n, i);
    const x = G.number(v);
    return p.expr ? p.expr.replace(/\bx\b/, x !== null ? nf(x) : "x") : "";
  };
  /* an input's choice (an expression, a datum, degrees or radians): the next one */
  G.next = (n, i) => {
    const p = n.ins[i];
    if (p.menu) { emit("menu", { node: n, index: i }); return false; }   // a list to choose from (the page opens it)
    if (p.exprs) p.expr = p.exprs[(p.exprs.indexOf(p.expr) + 1) % p.exprs.length];
    else if (p.picks) p.value = p.picks[(p.picks.indexOf(p.value) + 1) % p.picks.length];
    else if (p.canDeg) p.deg = !p.deg;
    else return false;
    changed();
    return true;
  };

  /* what a Panel and a Param Viewer show */
  G.show = (n) => {
    const v = G.value(n.id, 0);
    if (!v) return n.text ? String(n.text).split("\n") : [""];
    if (isPaths(v)) return [fmt(v.count) + " paths", v.branches + (v.branches === 1 ? " branch" : " branches"), fmt(v.values.points) + " points"];
    if (v.count === 1) return String(item(v, 0)).split(" · ");
    const lines = [];
    for (let j = 0; j < Math.min(v.count, 40); j++) lines.push(j + "  " + item(v, j));
    if (v.count > 40) lines.push("… " + fmt(v.count - 40) + " more");
    return lines;
  };
  /* What the paths in a wire carry: every datum with its unit, whether a point or a path has it, its range, and how
     its values spread (20 bins). The speed and the heading of a guess are not measured: left out of theirs. */
  const BINS = 20;
  const KNOWN = { speed: ["m/s", 0.1, 100, true], time: ["s", 0, 0, false], heading: ["°", 0, 360, false, true], height: ["m", 0, 0, false] };
  function carried(b) {
    const mk = (name, unit, lo, hi, log, int) => ({ name, unit, lo, hi, log, int, min: Infinity, max: -Infinity, h: new Float32Array(BINS) });
    const put = (o, x) => {
      if (x !== x) return;
      if (x < o.min) o.min = x;
      if (x > o.max) o.max = x;
      const t = o.log ? Math.log(Math.max(x, o.lo) / o.lo) / Math.log(o.hi / o.lo) : (x - o.lo) / ((o.hi - o.lo) || 1);
      o.h[t >= 1 ? BINS - 1 : t <= 0 ? 0 : Math.floor(t * BINS)]++;
    };
    const done = (o) => {
      let m = 0;
      for (const c of o.h) if (c > m) m = c;
      if (m) for (let i = 0; i < BINS; i++) o.h[i] /= m;
      if (o.min === Infinity) o.min = o.max = 0;
      return o;
    };
    const n = b.points, kind = b.point.kind, solid = kind ? kind.names.indexOf("solid") : -1, point = [];
    for (const name of Object.keys(b.point)) {
      const c = b.point[name];
      if (name === "flags" || name === "tone") continue;
      if (c.kind === "name") {
        const cnt = new Float64Array(c.names.length);
        for (let i = 0; i < n; i++) cnt[c.values[i]]++;
        point.push({ name, cats: c.names.map((nm, i) => ({ name: nm, f: n ? cnt[i] / n : 0 })).filter((x) => x.f > 0).sort((x, y) => y.f - x.f) });
        continue;
      }
      const k = KNOWN[name] || ["", 0, 0, false];
      let lo = k[1], hi = k[2];
      if (!hi) { hi = -Infinity; for (let i = 0; i < n; i++) if (c.values[i] > hi) hi = c.values[i]; if (!(hi > lo)) hi = lo + 1; }
      const o = mk(name, k[0], lo, hi, k[3], k[4]), measured = name === "speed" || name === "heading";
      for (let i = 0; i < n; i++) if (!measured || !kind || kind.values[i] === solid) put(o, c.values[i]);
      point.push(done(o));
    }
    const le = mk("length", "m", 0.5, 500, true), cnt = mk("points", "", 1, 2000, true, true), L = E.lengths(b);
    for (let p = 0; p < b.count; p++) { put(le, L[p]); put(cnt, b.size(p)); }
    return { point, path: [done(le), done(cnt)] };
  }
  G.tree = (n) => {
    const v = G.value(n.id, 0);
    if (!v) return { head: "no data", rows: [] };
    const br = v.branches, sizes = Array.from({ length: br }, (_, i) => v.shape.size(i)), max = Math.max(1, ...sizes);
    const rows = sizes.slice(0, 24).map((c, i) => ({ p: E.pathText(v.path(i)), n: c, f: c / max }));
    if (isPaths(v)) {
      const b = v.values, cam = b.path.layer || b.path.camera;          // a branch's name: its first path's layer (a stacked pass's: when, and the camera), else camera
      if (n.treeOf !== v) { n.treeOf = v; n.treeData = carried(b); }
      rows.forEach((r, i) => { if (cam && sizes[i]) r.name = cam.names[cam.values[v.shape.offsets[i]]]; });
      return { head: br + (br === 1 ? " branch · " : " branches · ") + fmt(v.count) + " paths · " + fmt(b.points) + " points", data: n.treeData,
               what: b.look && b.look.walls ? "walls" : "paths", rows };
    }
    return { head: br + (br === 1 ? " branch · " : " branches · ") + fmt(v.count) + (v.count === 1 ? " item" : " items"), rows };
  };

  /* ---------- selection ---------- */
  G.select = (ids, mode) => {
    if (mode === "add") ids.forEach((i) => G.sel.add(i));
    else if (mode === "remove") ids.forEach((i) => G.sel.delete(i));
    else if (mode === "toggle") ids.forEach((i) => (G.sel.has(i) ? G.sel.delete(i) : G.sel.add(i)));
    else G.sel = new Set(ids);
    G.selWire = 0;
    for (const d of G.draws) d.sel = G.sel.has(d.id);
    emit("select");
  };
  G.pickWire = (id) => { G.sel = new Set(); G.selWire = id; for (const d of G.draws) d.sel = false; emit("select"); };

  /* ---------- the definition: what is kept, undone and written to a file ---------- */
  /* The page's nodes and wires as a definition (core/doc.js; plans/node_editor/00_README.md, "A definition"): a
     node's key, place, name, lamp and values, a wire's two ends by their ports' letters, the groups. It holds no
     data: what a wire carries is solved again from the pass that is open. A port that says which pass is open
     (Pass) or cannot be set is not written. */
  const nid = (id) => "n" + id;
  function nicks(ports) {                                           // a port by its letter; the second of one letter is "C2" (as nodes/kit.js), one without a letter "#0"
    const seen = {};
    return ports.map((p, i) => { const k = p.k || "#" + i; seen[k] = (seen[k] || 0) + 1; return seen[k] > 1 ? k + seen[k] : k; });
  }
  const portAt = (ports, nick) => { const at = nicks(ports).indexOf(nick); return at >= 0 ? at : /^#\d+$/.test(nick) && +nick.slice(1) < ports.length ? +nick.slice(1) : -1; };
  function record(n, full) {                                        // full: as a file keeps it (a Recorder's few items too); else as undo steps through it
    const o = { id: nid(n.id), type: n.key, pos: [n.x, n.y] }, nk = nicks(n.ins);
    if (n.name !== n.row.n) o.name = n.name;
    if (n.preview !== undefined) o.preview = !!n.preview;
    o.inputs = {};
    n.ins.forEach((p, i) => {
      if (p.fixed || p.menu) return;
      const c = {};
      if ((typeof p.value === "number" && isFinite(p.value)) || typeof p.value === "string") c.value = p.value;
      if (p.expr) c.expr = p.expr;
      if (p.deg) c.degrees = true;
      if (Object.keys(c).length) o.inputs[nk[i]] = c;
    });
    o.params = n.kind === "slider" ? { value: n.value, min: n.min, max: n.max, dec: n.dec } : n.kind === "panel" && n.text ? { text: n.text } : held(n) || {};
    const kept = full && n.kind === "recorder" ? logKept(n) : null;
    if (kept) o.params = { ...o.params, log: kept.items.slice(), logKind: kept.kind };
    return o;
  }
  function rowOf(type) {
    const r = ROW.get(type), d = !r && E ? E.registry.get(type) : null;       // the engine's own id ("transform.move"): a file written by hand
    return r || (d ? ROW.get(d.tab + "/" + d.panel + "/" + d.name) || null : null);
  }
  function fromRecord(r, id) {
    const row = rowOf(r.type);
    if (!row) return null;
    const n = make(row, r.pos[0], r.pos[1]), nk = nicks(n.ins), P = r.params || {};
    if (typeof r.name === "string" && r.name) n.name = r.name;
    if (typeof r.preview === "boolean") n.preview = r.preview;
    if (n.kind === "slider") for (const k of ["value", "min", "max", "dec"]) if (typeof P[k] === "number") n[k] = P[k];
    if (n.kind === "panel" && typeof P.text === "string") n.text = P.text;
    const mine = held(n);                                            // a widget: what it held, where the file has it in its own kind
    if (mine) for (const k in mine) if (typeof P[k] === typeof mine[k] && (k !== "ramp" || WD.gradients.includes(P[k])) && (k !== "graph" || WD.graphs.includes(P[k]))) n[k] = P[k];
    if (n.kind === "recorder" && Array.isArray(P.log) && /^\w+:1$/.test(String(P.logKind || "")) && P.log.length <= LOG_KEPT && P.log.every((x) => typeof x === "number" || typeof x === "string" || typeof x === "boolean"))
      n.seed = { kind: P.logKind, items: P.log.slice() };              // what it had recorded: its solver starts with it
    if (Array.isArray(P.passes) && mine && mine.passes) { n.passes = P.passes.filter((x) => typeof x === "string").slice(0, 64); if (n.ins[0] && n.ins[0].multi) n.ins[0].value = G.picked(n); }      // a Collage's passes
    n.ins.forEach((p, i) => {
      const c = (r.inputs || {})[nk[i]];
      if (!c || p.fixed || p.menu) return;
      if (typeof c.value === "number" || typeof c.value === "string") p.value = c.value;
      if (typeof c.expr === "string" && c.expr) p.expr = c.expr;
      if (p.canDeg) p.deg = c.degrees === true;
    });
    n.id = id;
    return n;
  }
  /* the nodes, wires and groups alone: what undo steps through */
  function content(full) {
    const memo = new Map(), nk = (n, side) => { const k = side + n.id; if (!memo.has(k)) memo.set(k, nicks(side === "o" ? n.outs : n.ins)); return memo.get(k); };
    const wires = [];
    for (const w of G.wires) {
      const a = G.byId.get(w.a), b = G.byId.get(w.b);
      if (a && b) wires.push({ from: [nid(w.a), nk(a, "o")[w.o] || "#" + w.o], to: [nid(w.b), nk(b, "i")[w.i] || "#" + w.i], id: w.id });
    }
    return { format: "motus-graph", version: 1, name: "", site: "", nodes: G.nodes.map((n) => record(n, full)), wires,
             groups: G.groups.map((g) => ({ id: g.id, name: g.name, nodes: g.ids.map(nid) })), canvas: { pan: [0, 0], zoom: 1 }, view: {} };
  }
  G.name = "";                                                      // the definition's name, when it is a file (runs/_graphs/<name>/)
  G.layout = null;                                                  // the page says where the canvas stands: () -> { pan, zoom, auto }
  /** The whole definition, as it is written: with its name, the site, the pass it was made on and the canvas's place. */
  G.definition = () => ({ ...content(true), name: G.name, site: D ? D.site : "", pass: D ? { id: D.id, when: D.when, run: D.run } : null,
                          canvas: G.layout ? G.layout() : { pan: [0, 0], zoom: 1 } });
  /** What undo steps through, as text: two definitions with the same text are the same nodes, wires and values. */
  G.content = () => JSON.stringify(content());
  /* a definition's nodes, wires and groups onto the page -> how many of its nodes this page does not know */
  function build(d) {
    const used = new Set(), num = new Map(), nodes = [], byId = new Map();
    let top = G.seq, lost = 0;
    for (const r of d.nodes) { const m = /^n([1-9]\d*)$/.exec(r.id); if (m && !used.has(+m[1])) { num.set(r.id, +m[1]); used.add(+m[1]); top = Math.max(top, +m[1]); } }
    const own = (v) => { if (Number.isInteger(v) && v > 0 && !used.has(v)) { used.add(v); top = Math.max(top, v); return v; } return 0; };
    const wid = d.wires.map((w) => own(w.id)), gid = d.groups.map((g) => own(g.id));
    const fresh = () => { while (used.has(++top)); used.add(top); return top; };
    for (const r of d.nodes) {
      if (!num.has(r.id)) num.set(r.id, fresh());
      const n = fromRecord(r, num.get(r.id));
      if (n) { nodes.push(n); byId.set(n.id, n); } else lost++;
    }
    const wires = [];
    d.wires.forEach((w, k) => {
      const a = byId.get(num.get(w.from[0])), b = byId.get(num.get(w.to[0]));
      const o = a ? portAt(a.outs, w.from[1]) : -1, i = b ? portAt(b.ins, w.to[1]) : -1;
      if (o >= 0 && i >= 0) wires.push({ id: wid[k] || fresh(), a: a.id, o, b: b.id, i, a_: 1, hot: 0, pulse: -1 });
    });
    G.seq = top;
    G.nodes = nodes; G.byId = byId; G.wires = wires;
    G.groups = d.groups.map((g, k) => ({ id: gid[k] || fresh(), name: typeof g.name === "string" ? g.name : "Group", ids: g.nodes.map((id) => num.get(id)).filter((id) => byId.has(id)) })).filter((g) => g.ids.length);
    G.seq = top;
    G.sel = new Set([...G.sel].filter((i) => byId.has(i)));
    G.selWire = 0;
    emit("restored");
    changed();
    emit("select");
    return lost;
  }
  /* a definition as the page kept it before 27 Nov (keys "Tab/Name", ports by their number), as one of today */
  function legacy(s) {
    const nodes = [];
    for (const q of s.nodes) {
      const row = q && ROW.get(q.key);
      if (!row) continue;
      const n = make(row, +q.x || 0, +q.y || 0);
      for (const k of ["name", "value", "min", "max", "dec", "text", "preview"]) if (q[k] !== undefined && q[k] !== null) n[k] = q[k];
      (q.ins || []).forEach((p, i) => { if (n.ins[i] && p) for (const k of ["value", "expr", "deg"]) if (p[k] !== undefined && p[k] !== null) n.ins[i][k] = p[k]; });
      n.id = q.id;
      nodes.push(n);
    }
    const by = new Map(nodes.map((n) => [n.id, n])), wires = [];
    for (const w of s.wires || []) {
      const a = by.get(w[1]), b = by.get(w[3]);
      if (a && b && a.outs[w[2]] && b.ins[w[4]]) wires.push({ from: [nid(a.id), nicks(a.outs)[w[2]]], to: [nid(b.id), nicks(b.ins)[w[4]]], id: w[0] });
    }
    return { format: "motus-graph", version: 1, name: "", nodes: nodes.map(record), wires, groups: (s.groups || []).map((g) => ({ id: g.id, name: g.name, nodes: (g.ids || []).map(nid) })) };
  }
  /** The definition as text (the page keeps it on this laptop between visits; the app writes it to a file). */
  G.save = () => E.doc.write(G.definition());
  /** A definition from its text, or as read: onto the page. -> false (it has no node this page knows), or
      { name, pass, canvas, lost, problems }. Throws when it is no definition. Undo starts again. */
  G.load = (src) => {
    let s = typeof src === "string" ? JSON.parse(src) : src;
    if (s && !s.format && Array.isArray(s.nodes)) s = legacy(s);
    const r = E.doc.check(s), d = r.doc;
    if (!d.nodes.some((n) => rowOf(n.type))) return false;
    G.sel = new Set();
    const lost = build(d);
    G.name = d.name || "";
    H = null;
    return { name: G.name, pass: d.pass || null, canvas: s.canvas ? d.canvas : null, lost, problems: r.problems };
  };

  /* ---------- undo, copy ---------- */
  /* Undo is the engine's History (core/doc.js): steps are small edits, not copies of the definition. The page
     changes its own nodes in place, so a step is what differs since the last one (doc.js diff): checkpoint() closes
     the step before a change, and a checkpoint that nothing follows leaves no step. */
  let H = null;
  function commit() {
    if (!E) return;
    const now = content();
    if (!H) { H = new E.doc.History(now); return; }
    const e = E.doc.diff(H.doc, now);
    if (e.ops.length) H.do(e);
  }
  G.checkpoint = commit;
  G.drop = () => {};                                                // the last checkpoint changed nothing: there is no step to take away
  G.undo = () => { if (!E) return false; commit(); const d = H.undo(); if (!d) return false; build(d); return true; };
  G.redo = () => { if (!E) return false; commit(); const d = H.redo(); if (!d) return false; build(d); return true; };
  G.steps = () => { commit(); return H ? [H.back.length, H.forward.length] : [0, 0]; };
  let clip = null;
  G.copy = () => {
    if (!G.sel.size) return;
    const ids = new Set(G.sel);
    clip = { nodes: G.nodes.filter((n) => ids.has(n.id)).map(record), wires: G.wires.filter((w) => ids.has(w.a) && ids.has(w.b)).map((w) => [nid(w.a), w.o, nid(w.b), w.i]) };
  };
  G.paste = (dx, dy) => {
    if (!clip) return [];
    G.checkpoint();
    const map = new Map(), made = [];
    for (const s of clip.nodes) {
      const n = fromRecord(s, ++G.seq);
      if (!n) continue;
      n.x += dx; n.y += dy;
      G.nodes.push(n); G.byId.set(n.id, n); map.set(s.id, n.id); made.push(n);
    }
    for (const w of clip.wires) if (map.has(w[0]) && map.has(w[2])) wire(map.get(w[0]), w[1], map.get(w[2]), w[3]);
    clip.nodes.forEach((s) => { s.pos = [s.pos[0] + dx, s.pos[1] + dy]; });
    changed();
    G.select(made.map((n) => n.id));
    return made;
  };
  G.group = () => {
    if (G.sel.size < 1) return null;
    G.checkpoint();
    const g = { id: ++G.seq, name: "Group", ids: [...G.sel] };
    G.groups.push(g);
    emit("change");
    return g;
  };

  /* ---------- the definition it opens with ---------- */
  /* The pass, its longer paths, as far as the clock has come, and on each a wall as high as its speed: the
     question of 26 Nov (how are the paths extruded by their speed?) answered where it can be dragged. */
  G.demo = () => {
    if (!D) return;
    const r = (k) => ROW.get(k);
    const pass = add(r("motus/Pass"), -54, 60, { preview: false });
    const longer = add(r("Params/Number Slider"), 40, 222, { name: "Longer than", min: 0, max: 40, value: 12 });
    const filter = add(r("motus/Filter"), 252, 96, { preview: false });
    const tree = add(r("Params/Param Viewer"), 509, -182);
    const clock = add(r("motus/Clock"), 300, 204);
    const trim = add(r("motus/Time Trim"), 509, 138, { preview: false });
    const scale = add(r("Params/Number Slider"), 453, 273, { name: "Height scale", min: 0, max: 2, value: 0.5, dec: 2 });
    const walls = add(r("motus/Extrude By"), 665, 250);
    wire(pass, 0, filter, 0); wire(longer, 0, filter, 1); wire(filter, 0, trim, 0); wire(clock, 0, trim, 1);
    wire(filter, 0, tree, 0); wire(trim, 0, walls, 0); wire(scale, 0, walls, 1);
    G.groups.push({ id: ++G.seq, name: "Height by speed", ids: [scale.id, walls.id] });
    changed();
  };
  /* ?stress=500: a canvas full of nodes and wires, to read the draw time in the status line */
  G.stress = (count) => {
    const rows = CAT.filter((r) => G.carried(r) && r.i.length && r.o.length);
    const cols = Math.ceil(Math.sqrt(count * 1.6)), made = [];
    for (let i = 0; i < count; i++) made.push(add(rows[(i * 37) % rows.length], 40 + (i % cols) * 300, 60 + Math.floor(i / cols) * 170));
    let k = 0;
    for (let i = 0; i < made.length; i++) for (const j of [i + 1, i + cols + 1]) {       // always to the next column
      const a = made[i], b = made[j];
      if (!b || i % cols === cols - 1) continue;
      wire(a, k % a.outs.length, b, k % b.ins.length); k++;
    }
    changed();
  };
})();
