/* motus · Nodes prototype: the canvas. Grasshopper's capsules (inputs | name band | outputs) in the app's
   drafting black, with what the Sunglasses plugin adds built in: every node's full name above it, hidden
   when zoomed far out (group names large instead), and more inside a capsule when zoomed in. A port says
   its name in full (Grasshopper's Draw Full Names; its letters if asked), and an input that takes a datum of
   the paths says which, with its number in it: "Height  speed × 2.0". Drawn on a
   2D canvas in device pixels: a hairline is one device pixel at any zoom, and nothing is redrawn while
   nothing moves. plans/node_editor/03_canvas.md. */
(function () {
  "use strict";
  const M = window.M, G = window.Graph;
  const C = window.Canvas = { ms: 0, ground: 1, auto: true, full: true, viewer: "a", onSearch: null, onTip: null, onDown: null, onZoom: null, pend: null };
  const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  const clamp = M.clamp, smooth = M.smooth, mix = M.mix;
  const SANS = '"NE Geist", "Segoe UI", system-ui, sans-serif', MONO = '"NE Mono", ui-monospace, Consolas, monospace';
  const F = { name: [500, 11.5, SANS], port: [500, 10.5, MONO], val: [400, 10.5, MONO], band: [500, 9, MONO], small: [400, 9, MONO],
              num: [400, 11, MONO], mark: [500, 7.5, MONO], group: [500, 10.5, MONO], big: [500, 16, SANS] };
  const ROWH = 20, PADX = 9, PADY = 5, BAND = 22, SNAP = 5, REACH = 26, ZMIN = 0.2, ZMAX = 4;
  const wa = (a) => "rgba(255,255,255," + (a <= 0 ? 0 : a >= 1 ? 1 : Math.round(a * 1000) / 1000) + ")";
  const WARN = (a) => "rgba(229,207,106," + a.toFixed(3) + ")";
  let cv, ctx, edit, dpr = 1, cw = 1, ch = 1, s = 1, dirty = true;
  let ox = 0, oy = 0, exact = false, vx0 = 0, vy0 = 0, vx1 = 1, vy1 = 1;     // the part of the canvas that shows: its pane (css px; device px)
  const cam = C.cam = { x: 0, y: 0, z: 1 };
  let drag = null, hover = { type: null }, zoomGoal = null, zoomAt = null, glide = null, guides = [], wheelMouse = true, wheelT = 0, tipT = 0, editing = null;
  const ptr = { x: 0, y: 0, in: false, cx: 0, cy: 0 };
  const hot = new Map();                       // "node:side:index" -> { v }: the grip under the pointer grows
  const ghosts = [], ghostWires = [];          // what was just removed, fading
  const T = { name: 1, text: 1, rich: 0, far: 0 };     // how much of each level of detail shows at this zoom
  let wiredIn = new Set(), wiredOut = new Set(), srcOf = new Map();

  /* ---------- text ---------- */
  const mcx = document.createElement("canvas").getContext("2d"), widths = new Map();
  const fs = (f) => f[0] + " " + f[1] + "px " + f[2];
  function tw(str, f, ls) {
    const k = f[0] + "|" + f[1] + "|" + (f[2] === SANS ? "s" : "m") + (ls || 0) + "|" + str;
    let w = widths.get(k);
    if (w === undefined) {
      mcx.font = fs(f);
      if ("letterSpacing" in mcx) mcx.letterSpacing = (ls || 0) + "px";
      w = mcx.measureText(str).width;
      widths.set(k, w);
    }
    return w;
  }
  const fd = (f, size) => f[0] + " " + Math.round((size || f[1] * s) * 100) / 100 + "px " + f[2];
  function txt(str, x, y, f, colour, align, size) {
    ctx.font = fd(f, size); ctx.fillStyle = colour; ctx.textAlign = align || "left";
    ctx.fillText(str, x, y);
  }
  const fits = new Map();
  function fit(str, f, size, max) {            // cut to a width, with an ellipsis
    const k = str + "|" + Math.round(size) + "|" + Math.round(max / 4);
    let r = fits.get(k);
    if (r !== undefined) return r;
    ctx.font = fd(f, size);
    r = str;
    if (ctx.measureText(r).width > max) {
      let lo = 0, hi = str.length;
      while (lo < hi) { const m = (lo + hi + 1) >> 1; if (ctx.measureText(str.slice(0, m) + "…").width <= max) lo = m; else hi = m - 1; }
      r = lo > 1 ? str.slice(0, lo) + "…" : "";
    }
    if (fits.size > 4000) fits.clear();
    fits.set(k, r);
    return r;
  }

  /* ---------- layout, in world px (= css px at 100 %) ---------- */
  const label = (p) => (C.full ? p.n || p.k : p.k);                  // a port's name in full, or Grasshopper's letter
  function extra(n, i) {                       // what an input says after its name: its expression with the number in it, or what it holds
    const p = n.ins[i];
    if (p.expr) return G.exprText(n, i);
    if (p.value !== undefined && p.value !== null && !wiredIn.has(n.id + ":" + i)) return typeof p.value === "number" ? p.value.toFixed(1) : String(p.value);
    return "";
  }
  const markW = () => tw("DEG", F.mark) + 7;
  function subs(n) {                           // zoomed in, under each port's name: what is in it (or, under a letter, its name)
    if (n.subs) return n.subs;
    const of = (v, p) => (v ? G.describe(v, true) : p.ty === "Any" ? "" : p.ty);
    n.subs = [n.ins.map((p, i) => { if (!C.full) return p.n || ""; const w = srcOf.get(n.id + ":" + i); return of(w ? G.value(w.a, w.o) : G.arg(n, i), p); }),
              n.outs.map((p, i) => (C.full ? of(n.live ? G.value(n.id, i) : null, p) : p.n || ""))];
    return n.subs;
  }
  function layout(n) {
    n.subs = null;
    if (n.kind === "slider") { n.w = 178; n.h = 24; n.vw = 50; n.iy = []; n.oy = [12]; return; }
    if (GRIPPED[n.kind] || n.kind === "field") {  // a widget of one row: a grip to move it by, then what it holds
      if (n.kind === "list") { const it = G.items(n); n.item = it[Math.min(n.index, it.length - 1)] || null; }
      const t = n.kind === "list" ? (n.item ? n.item.name : "no items") : n.kind === "field" ? String(n.value) : "";
      n.w = t ? Math.round(clamp(tw(t, F.num) + GRIP + 2 * PADX + (n.kind === "list" ? 16 : 0), 78, 260)) : n.kind === "swatch" ? 64 : 88;
      n.h = 24; n.iy = []; n.oy = [12];
      return;
    }
    if (BOARD[n.kind]) { boardLayout(n); return; }
    if (n.kind === "mapper") { n.w = 96; n.h = 112; n.iy = [48]; n.oy = [48]; return; }
    if (n.kind === "pad") { n.w = 96; n.h = 112; n.iy = []; n.oy = [48]; return; }
    if (n.kind === "knob") { n.w = 72; n.h = 86; n.iy = []; n.oy = [34]; return; }
    if (n.kind === "panel") {
      n.lines = G.show(n);
      n.w = Math.round(clamp(Math.max(...n.lines.map((l) => tw(l, F.num))) + 2 * PADX + 2, 96, 280));
      n.h = Math.max(26, n.lines.length * 15 + 11);
      n.iy = [n.h / 2]; n.oy = [n.h / 2];
      return;
    }
    if (n.kind === "viewer") {                 // three layouts of the same content (C.viewer, or the node's own)
      const t = n.tree = G.tree(n), d = t.data, R = t.rows.length, st = n.style || C.viewer;
      n.iy = [13]; n.oy = [13];
      if (!d) { n.w = 160; n.h = 13 + 16 * (1 + R); }
      else if (st === "b") { n.w = 236; n.h = 13 + 16 * (1 + R) + 8 + 15 * 2 + 4; }
      else if (st === "c") { n.w = 286; n.h = 13 + 16 * (3 + d.point.length + d.path.length) + 4; }
      else { n.w = 286; n.h = 13 + 16 * (1 + R) + 2 * 22 + 16 * (d.point.length + d.path.length) + 2; }
      return;
    }
    if (n.kind === "param") { n.w = Math.round(Math.max(56, tw(n.nick, F.port) + 30)); n.h = 24; n.iy = [12]; n.oy = [12]; return; }
    let inW = 0, outW = 0;
    n.ins.forEach((p, i) => {
      const e = extra(n, i);
      let x = PADX + tw(label(p), F.port), ew = e ? tw(e, F.val) : 0;
      p.hx0 = p.hx1 = 0;                       // where a click takes the input's next choice (hit, "opt")
      if (p.canDeg) { p.hx0 = x + 4; x += 6 + markW(); p.hx1 = x + 2; }
      if (p.expr) {                            // a number that gains a digit under the hand does not shake the node
        if (p.ewOf !== p.expr) { p.ewOf = p.expr; p.ew = 0; }
        ew = p.ew = Math.max(p.ew, ew);
      }
      if (e) { if (p.exprs || p.picks) { p.hx0 = x + 4; p.hx1 = x + 7 + ew + 3; } x += 7 + ew; }
      inW = Math.max(inW, x + PADX);
    });
    for (const p of n.outs) outW = Math.max(outW, tw(label(p), F.port) + 2 * PADX);
    n.inW = n.ins.length ? Math.ceil(Math.max(36, inW)) : 0;
    n.outW = n.outs.length ? Math.ceil(Math.max(36, outW)) : 0;
    const rows = Math.max(n.ins.length, n.outs.length, 1), nick = tw(n.nick.toUpperCase(), F.band, 0.55);
    n.h = Math.ceil(Math.max(rows * ROWH + 2 * PADY, nick + (n.preview !== undefined ? 30 : 18)));
    n.w = n.inW + BAND + n.outW;
    n.iy = n.ins.map((p, i) => PADY + (n.h - 2 * PADY) * (i + 0.5) / n.ins.length);
    n.oy = n.outs.map((p, i) => PADY + (n.h - 2 * PADY) * (i + 0.5) / n.outs.length);
    if (n.ramp) n.h += 7;                      // a Gradient: its ramp along the foot
    if (n.legend) { n.lg = G.legend(n).rows.slice(0, 12); n.h += n.lg.length ? n.lg.length * 14 + 8 : 0; }      // a Legend: its rows under it
  }
  /* The page's own widgets (ui/graph.js WIDGET): a size each, and where a click does what (n.hits, in the node's own px). */
  const BOARD = { chart: 1, calendar: 1, clock: 1, wheel: 1, picker: 1, jump: 1, scribble: 1, recorder: 1, trigger: 1, gallery: 1 }, WHEEL = { cx: 66, cy: 64, r: 52 };
  const GAL = { x: 8, y: 8, w: 224, h: 150 };                        // an Image Gallery's picture, in the node's px
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  function boardLayout(n) {
    const k = n.kind, H = (x, y, w, h, part) => ({ x, y, w, h, part });
    n.hits = [];
    if (k === "chart") { n.w = 212; n.h = 128; n.iy = [64]; n.oy = [64]; n.hits = [H(8, 8, 196, 112, "body")]; return; }
    if (k === "gallery") { n.w = GAL.w + 16; n.h = GAL.h + 38; n.iy = [GAL.y + GAL.h / 2]; n.oy = []; n.hits = [H(4, GAL.y + GAL.h + 4, 36, 26, "before"), H(n.w - 40, GAL.y + GAL.h + 4, 36, 26, "after")]; return; }
    if (k === "calendar") {
      const [y, m] = G.month(n).split("-").map(Number), first = (new Date(y, m - 1, 1).getDay() + 6) % 7, days = new Date(y, m, 0).getDate();
      n.cal = { y, m, first, days };
      n.w = 176; n.h = 48 + 18 * Math.ceil((first + days) / 7) + 6; n.iy = []; n.oy = [14];
      n.hits = [H(4, 4, 26, 22, "prev"), H(146, 4, 26, 22, "next")];
      for (let d = 1; d <= days; d++) { const c = first + d - 1; n.hits.push(H(11 + 22 * (c % 7), 42 + 18 * Math.floor(c / 7), 22, 18, d)); }
      return;
    }
    if (k === "clock") { n.w = 96; n.h = 106; n.iy = []; n.oy = [44]; return; }
    if (k === "wheel") { n.w = 132; n.h = 154; n.iy = []; n.oy = [WHEEL.cy]; n.hits = [H(8, 134, 116, 18, "scheme")]; return; }
    if (k === "picker") { n.w = 176; n.h = 48; n.iy = [24]; n.oy = [24]; n.hits = [H(10, 4, 156, 20, "branch"), H(10, 24, 156, 20, "index")]; return; }
    if (k === "recorder") { n.w = 176; n.h = 66; n.iy = [33]; n.oy = [33]; n.hits = [H(10, 4, 156, 20, "on"), H(10, 44, 156, 18, "clear")]; return; }
    if (k === "trigger") { n.w = 168; n.h = 48; n.iy = []; n.oy = [24]; n.hits = [H(GRIP, 4, 140, 20, "on")]; return; }
    if (k === "jump") { n.w = Math.round(clamp(tw(n.name, F.num) + GRIP + 2 * PADX + 18, 88, 260)); n.h = 24; n.iy = []; n.oy = []; n.hits = [H(GRIP, 0, n.w - GRIP, 24, "go")]; return; }
    const ls = String(n.text || " ").split("\n");                     // a Scribble: its text, large, without a box
    n.w = Math.round(clamp(Math.max(...ls.map((l) => tw(l, F.big))) + 16, 40, 640)); n.h = ls.length * 22 + 10; n.iy = []; n.oy = [];
  }
  function layoutAll() {
    wiredIn = new Set(G.wires.map((w) => w.b + ":" + w.i));
    wiredOut = new Set(G.wires.map((w) => w.a + ":" + w.o));
    srcOf = new Map();
    for (const w of G.wires) if (!srcOf.has(w.b + ":" + w.i)) srcOf.set(w.b + ":" + w.i, w);
    if (widths.size > 6000) widths.clear();
    for (const n of G.nodes) layout(n);
  }
  const GRIP = 20, GRIPPED = { toggle: 1, button: 1, list: 1, swatch: 1 }, WG = (window.MotusEngine || {}).widgets || null;
  const track = (n) => ({ x0: n.vw + 12, w: n.w - n.vw - 24 });
  const round = (v, dec) => { const k = Math.pow(10, dec); return Math.round(v * k) / k; };

  /* ---------- world <-> the pane ---------- */
  const X = (wx) => Math.round((wx * cam.z + cam.x) * dpr), Y = (wy) => Math.round((wy * cam.z + cam.y) * dpr);
  const px = (v) => Math.max(1, Math.round(v * s)), odd = (v) => v | 1;
  const world = (x, y) => ({ x: (x - cam.x) / cam.z, y: (y - cam.y) / cam.z });
  C.toWorld = world;
  C.toScreen = (wx, wy) => ({ x: wx * cam.z + cam.x, y: wy * cam.z + cam.y });
  function zoomTo(x, y, z) {
    const w = world(x, y);
    cam.z = clamp(z, ZMIN, ZMAX); cam.x = x - w.x * cam.z; cam.y = y - w.y * cam.z;
    dirty = true;
    if (C.onZoom) C.onZoom(cam.z);
  }
  /* a port, in device px, as the node is drawn */
  function portAt(n, side, i) {
    const x0 = X(n.x), y0 = Y(n.y + n.dy);
    return side ? [x0 + px(n.w) - 0.5, y0 + Math.round(n.oy[i] * s) + 0.5] : [x0 + 0.5, y0 + Math.round(n.iy[i] * s) + 0.5];
  }
  const portW = (n, side, i) => (side ? [n.x + n.w, n.y + n.oy[i]] : [n.x, n.y + n.iy[i]]);

  /* ---------- wires ---------- */
  function curve(x1, y1, x2, y2, k) {
    const dx = x2 - x1, h = dx >= 0 ? clamp(dx * 0.5, 22 * k, 150 * k) : clamp(-dx * 0.5 + 40 * k, 60 * k, 220 * k);
    return [x1, y1, x1 + h, y1, x2 - h, y2, x2, y2];
  }
  function split(c, t) {                       // de Casteljau: the part before t, the part after
    const l = (a, b) => a + (b - a) * t;
    const ax = l(c[0], c[2]), ay = l(c[1], c[3]), bx = l(c[2], c[4]), by = l(c[3], c[5]), cx = l(c[4], c[6]), cy = l(c[5], c[7]);
    const dx = l(ax, bx), dy = l(ay, by), ex = l(bx, cx), ey = l(by, cy), fx = l(dx, ex), fy = l(dy, ey);
    return [[c[0], c[1], ax, ay, dx, dy, fx, fy], [fx, fy, ex, ey, cx, cy, c[6], c[7]]];
  }
  function part(c, t0, t1) {
    if (t0 <= 0 && t1 >= 1) return c;
    let r = c;
    if (t1 < 1) r = split(r, t1)[0];
    if (t0 > 0) r = split(r, t0 / Math.max(t1, 1e-4))[1];
    return r;
  }
  function trace(c) { ctx.beginPath(); ctx.moveTo(c[0], c[1]); ctx.bezierCurveTo(c[2], c[3], c[4], c[5], c[6], c[7]); }
  /* an item a hairline, a list a double line, a tree a double dashed line (as Grasshopper); none: dotted */
  function stroke(c, shape, alpha) {
    const lw = Math.max(1, dpr * clamp(cam.z, 0.8, 1.5));
    ctx.lineCap = "butt";
    if (shape === "item" || shape === "none") {
      ctx.setLineDash(shape === "none" ? [2 * lw, 3 * lw] : []);
      ctx.lineWidth = lw; ctx.strokeStyle = wa(shape === "none" ? alpha * 0.6 : alpha);
      trace(c); ctx.stroke();
    } else {
      ctx.setLineDash(shape === "tree" ? [7 * lw, 4 * lw] : []);
      ctx.lineWidth = lw * 3.4; ctx.strokeStyle = wa(alpha);
      trace(c); ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineWidth = lw * 1.4; ctx.strokeStyle = "#000";
      trace(c); ctx.stroke();
    }
    ctx.setLineDash([]);
  }
  function wireCurve(w) {
    const a = G.byId.get(w.a), b = G.byId.get(w.b);
    if (!a || !b || a.oy[w.o] === undefined || b.iy[w.i] === undefined) return null;
    const p = portAt(a, 1, w.o), q = portAt(b, 0, w.i);
    return curve(p[0], p[1], q[0], q[1], s);
  }
  function drawWire(w) {
    const c = wireCurve(w);
    if (!c) return;
    const a = G.byId.get(w.a), b = G.byId.get(w.b), al = Math.min(a.a, b.a);
    if (al < 0.01 || w.a_ <= 0.001) return;
    const minx = Math.min(c[0], c[6]) - 240 * s, maxx = Math.max(c[0], c[6]) + 240 * s, miny = Math.min(c[1], c[7]), maxy = Math.max(c[1], c[7]);
    if (maxx < vx0 || minx > vx1 || maxy < vy0 - 4 || miny > vy1 + 4) return;
    const shape = G.shape(G.value(w.a, w.o));
    const lit = Math.max(w.hot, G.selWire === w.id ? 1 : 0, hover.type === "wire" && hover.wire === w ? 0.7 : 0, Math.max(a.sl, b.sl) * 0.75, w.straight ? 1 : 0);
    ctx.globalAlpha = al;
    stroke(part(c, 0, w.a_), shape, mix(0.5, 1, lit));
    if (w.pulse >= 0 && w.pulse <= 1.2) {      // what was just connected runs down the wire once
      const lw = Math.max(1, dpr * clamp(cam.z, 0.8, 1.5));
      ctx.lineWidth = lw * 3.4; ctx.strokeStyle = wa(1 - smooth(0.9, 1.2, w.pulse)); ctx.lineCap = "butt";
      trace(part(c, clamp(w.pulse - 0.2, 0, 1), clamp(w.pulse, 0, 1))); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  function heat(id) {                          // what recomputes lights up, and fades when it stops
    const ids = G.down(id); ids.add(id);
    for (const w of G.wires) if (ids.has(w.a)) M.to(w, "hot", 0, 520, { from: 1, delay: 140 });
  }
  function pulse(w) { M.to(w, "pulse", 1.2, 420, { from: 0, ease: M.easeOut, done: () => { w.pulse = -1; } }); heat(w.b); }

  /* ---------- drawing ---------- */
  function grip(x, y, on, h, dim) {            // x, y: the pixel on the border it sits on
    const g = odd(Math.max(3, Math.round((5 + 4 * h) * clamp(cam.z, 0.6, 1.5) * dpr))), x0 = Math.floor(x) - (g >> 1), y0 = Math.floor(y) - (g >> 1);
    if (on || h > 0.6) { ctx.fillStyle = wa((0.78 + 0.22 * h) * dim); ctx.fillRect(x0, y0, g, g); }
    else { ctx.fillStyle = "#000"; ctx.fillRect(x0, y0, g, g); ctx.lineWidth = 1; ctx.strokeStyle = wa((0.5 + 0.5 * h) * dim); ctx.strokeRect(x0 + 0.5, y0 + 0.5, g - 1, g - 1); }
  }
  const heatOf = (n, side, i) => { const v = hot.get(n.id + ":" + side + ":" + i); return v ? v.v : 0; };
  function valid(n, side, i) {                 // while a wire is dragged: can it land here?
    if (!drag || drag.type !== "wire") return 1;
    return drag.targets.some((t) => t.node === n && t.side === side && t.index === i) ? 2 : 0;
  }
  function grips(n, x0, y0, W) {
    for (let side = 0; side < 2; side++) {
      const ys = side ? n.oy : n.iy, set = side ? wiredOut : wiredIn;
      for (let i = 0; i < ys.length; i++) {
        const v = valid(n, side, i), h = Math.max(heatOf(n, side, i), v === 2 ? 0.35 : 0);
        grip(side ? x0 + W - 1 : x0, y0 + Math.round(ys[i] * s), set.has(n.id + ":" + i), h, v === 0 ? 0.35 : 1);
      }
    }
  }
  function comp(n, x0, y0, W, H) {
    const xi = x0 + Math.round(n.inW * s), xo = xi + px(BAND), dimmed = n.state === "proto" ? 0.62 : 1, tx = T.text * dimmed, lamp = n.preview !== undefined;
    ctx.fillStyle = wa(0.05 + 0.07 * n.sl); ctx.fillRect(xi, y0, xo - xi, H);
    ctx.fillStyle = wa(0.13);
    if (n.inW) ctx.fillRect(xi, y0 + 1, 1, H - 2);
    if (n.outW) ctx.fillRect(xo - 1, y0 + 1, 1, H - 2);
    if (tx > 0.01) {                           // the short name, turned, in the band (Grasshopper without icons)
      ctx.save();
      ctx.translate(Math.round((xi + xo) / 2), y0 + Math.round(H / 2 + (lamp ? 4.5 * s : 0)));
      ctx.rotate(-Math.PI / 2);
      if ("letterSpacing" in ctx) ctx.letterSpacing = 0.55 * s + "px";
      txt(n.nick.toUpperCase(), 0, Math.round(3.2 * s), F.band, wa((0.5 + 0.5 * n.sl) * tx), "center");
      if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
      ctx.restore();
    }
    if (lamp) {                                // drawn in the view, or not
      const g = odd(px(5)), lx = Math.round((xi + xo) / 2) - (g >> 1), ly = y0 + px(6), h = hover.type === "lamp" && hover.node === n ? 1 : 0;
      if (n.preview) { ctx.fillStyle = wa(0.92); ctx.fillRect(lx, ly, g, g); }
      else { ctx.lineWidth = 1; ctx.strokeStyle = wa(0.4 + 0.5 * h); ctx.strokeRect(lx + 0.5, ly + 0.5, g - 1, g - 1); }
    }
    const rich = T.rich, lift = Math.round(rich * 3.6 * s), small = 9 * dpr, sb = rich > 0.01 ? subs(n) : null;      // zoomed in, each port says what is in it
    for (let i = 0; i < n.ins.length; i++) {
      const p = n.ins[i], yy = y0 + Math.round(n.iy[i] * s), base = yy + Math.round(3.7 * s) - lift, h = heatOf(n, 0, i), name = label(p);
      const on = hover.type === "opt" && hover.node === n && hover.index === i ? 1 : 0;
      let x = x0 + px(PADX);
      if (tx > 0.01) {
        txt(name, x, base, F.port, wa((0.74 + 0.26 * h) * tx), "left");
        x += tw(name, F.port) * s;
        if (p.canDeg) {                        // radians as Grasshopper, or degrees: it says which, and a click turns it over
          const mw = Math.round(markW() * s), mh = Math.round(10 * s), mx = Math.round(x + 6 * s), my = base - Math.round(8.4 * s);
          ctx.lineWidth = 1; ctx.strokeStyle = wa(Math.min(1, (p.deg ? 0.4 : 0.2) + 0.5 * on) * tx); ctx.strokeRect(mx + 0.5, my + 0.5, mw - 1, mh - 1);
          txt(p.deg ? "DEG" : "RAD", mx + mw / 2, my + Math.round(7.6 * s), F.mark, wa(Math.min(1, (p.deg ? 0.8 : 0.45) + 0.5 * on) * tx), "center");
          x = mx + mw;
        }
        const e = extra(n, i);
        if (e) {
          const ex = Math.round(x + 7 * s), pick = !!(p.exprs || p.picks);
          txt(e, ex, base, F.val, wa((pick ? 0.66 + 0.34 * on : 0.5) * tx), "left");
          if (pick) {                          // it can be clicked: dotted under it, as in the readout
            const d = Math.max(1, Math.round(dpr)), w = tw(e, F.val) * s, uy = base + Math.round(2.6 * s);
            ctx.fillStyle = wa((0.3 + 0.7 * on) * tx);
            if (on) ctx.fillRect(ex, uy, Math.round(w), d); else for (let q = 0; q < w; q += 3 * d) ctx.fillRect(ex + q, uy, d, d);
          }
        }
      }
      if (sb && sb[0][i]) txt(fit(sb[0][i], F.val, small, n.inW * s - px(PADX) - 3 * dpr), x0 + px(PADX), yy + Math.round(8 * s), F.val, wa(0.5 * rich * dimmed), "left", small);
    }
    for (let i = 0; i < n.outs.length; i++) {
      const p = n.outs[i], yy = y0 + Math.round(n.oy[i] * s), base = yy + Math.round(3.7 * s) - lift, h = heatOf(n, 1, i), x = x0 + W - px(PADX);
      if (tx > 0.01) txt(label(p), x, base, F.port, wa((0.74 + 0.26 * h) * tx), "right");
      if (sb && sb[1][i]) txt(fit(sb[1][i], F.val, small, n.outW * s - px(PADX) - 3 * dpr), x, yy + Math.round(8 * s), F.val, wa(0.5 * rich * dimmed), "right", small);
    }
  }
  function slider(n, x0, y0, W, H) {
    const xv = x0 + px(n.vw), tr = track(n), tx0 = x0 + Math.round(tr.x0 * s), tl = Math.round(tr.w * s), base = y0 + H - px(6);
    ctx.fillStyle = wa(0.13); ctx.fillRect(xv, y0 + 1, 1, H - 2);
    if (T.text > 0.01) {
      txt(n.value.toFixed(n.dec), xv - px(8), y0 + Math.round(H / 2 + 3.9 * s), F.num, wa(T.text), "right");
      ctx.fillStyle = wa(0.24 * T.text);       // dimension ticks
      for (let i = 0; i <= 20; i++) { const h = i % 5 === 0 ? px(5) : px(3); ctx.fillRect(tx0 + Math.round(tl * i / 20), base - h, 1, h); }
    }
    ctx.fillStyle = wa(0.24); ctx.fillRect(tx0, base, tl + 1, 1);
    const f = clamp((n.value - n.min) / (n.max - n.min || 1), 0, 1), xt = tx0 + Math.round(tl * f), pr = n.press || 0;
    const over = (hover.type === "thumb" && hover.node === n) || pr > 0.01 ? 1 : 0;
    ctx.fillStyle = "#fff"; ctx.fillRect(xt, y0 + px(4), 1, base - y0 - px(4) + 1);
    const k = odd(px(7)), ky = y0 + px(4);     // the thumb: a pick box on a line
    ctx.fillStyle = over ? "#fff" : "#000"; ctx.fillRect(xt - (k >> 1), ky, k, k);
    ctx.lineWidth = 1; ctx.strokeStyle = "#fff"; ctx.strokeRect(xt - (k >> 1) + 0.5, ky + 0.5, k - 1, k - 1);
    if (pr > 0.01) ticks(xt - (k >> 1), ky, k, k, pr, Math.round(2 * dpr), Math.round(3 * dpr));
  }
  /* The Param Viewer: Grasshopper's tree (a branch, its path, how many), and under it what the paths carry: every
     datum by its word, its range, and how its values spread. Layout a: the tree, then the data of a point and of a
     path. b: Grasshopper's own list, the data as two lines of words. c: one table, the cameras a row of it. */
  const vnum = (o, v) => (o.int || Math.abs(v) >= 100 ? String(Math.round(v)) : v.toFixed(1));
  const vrange = (o) => vnum(o, o.min) + " – " + vnum(o, o.max) + (o.unit ? " " + o.unit : "");
  const vcats = (o) => o.cats.map((c) => c.name + " " + (c.f >= 0.995 ? 100 : c.f < 0.01 ? "<1" : Math.round(c.f * 100)) + " %").join(" · ");
  function spread(o, x1, y, a) {               // 20 bins, a hairline under them
    const bw = Math.max(2, Math.round(2.6 * s)), w = bw * o.h.length, x = x1 - w, hh = px(10), lw = Math.max(1, Math.round(dpr));
    ctx.fillStyle = wa(0.18 * a); ctx.fillRect(x, y + lw, w, lw);
    ctx.fillStyle = wa(0.78 * a);
    for (let i = 0; i < o.h.length; i++) if (o.h[i] > 0) { const h = Math.max(lw, Math.round(hh * Math.sqrt(o.h[i]))); ctx.fillRect(x + i * bw, y + lw - h, bw - (bw > 2 ? 1 : 0), h); }
    return x;
  }
  function viewer(n, x0, y0, W) {
    const t = n.tree, d = t.data, st = n.style || C.viewer, left = x0 + px(PADX), right = x0 + W - px(PADX), a = T.text, lw = Math.max(1, Math.round(dpr));
    if (a < 0.01) return;
    const size = F.val[1] * s, rule = (y) => { ctx.fillStyle = wa(0.12 * a); ctx.fillRect(x0 + 1, y0 + px(y), W - 2, lw); };
    const cap = (str, y, x, al) => txt(str.toUpperCase(), x === undefined ? left : x, y0 + px(y), F.mark, wa(0.42 * a), al || "left", F.mark[1] * s * 1.12);
    const wide = (strs, f, least) => { ctx.font = fd(f); let w = 0; for (const x of strs) w = Math.max(w, ctx.measureText(x).width); return Math.max(least, Math.ceil(w)); };
    const pathW = wide(t.rows.slice(0, 64).map((r) => r.p), F.val, px(20)) + px(6);           // a branch's path ({0;9}), then its name
    const nameW = d ? wide(d.point.concat(d.path).map((o) => o.name).concat(["camera"]), F.port, px(50)) + px(8) : px(58);      // a datum's word (true_speed), then its range
    const branch = (r, y, named) => {
      const b0 = left + px(named ? 150 : 32), b1 = right - px(34);
      txt(r.p, left, y, F.val, wa(0.5 * a), "left");
      if (named) txt(fit(r.name || "", F.val, size, Math.max(px(40), px(144) - pathW)), left + pathW, y, F.val, wa(0.86 * a), "left");
      txt(G.fmt(r.n), right, y, F.val, wa(a), "right");
      ctx.fillStyle = wa(0.13 * a); ctx.fillRect(b0, y - px(4), b1 - b0, lw);
      ctx.fillStyle = wa(0.8 * a); ctx.fillRect(b0, y - px(4), Math.round((b1 - b0) * r.f), lw);
    };
    const datum = (o, yy, per) => {            // a row: the word, what has it, its range or its shares, its spread
      const y = y0 + px(yy), x = left + nameW + (per ? px(42) : 0);
      txt(o.name, left, y, F.port, wa(0.92 * a), "left");
      if (per) txt(per, left + nameW, y, F.val, wa(0.42 * a), "left");
      if (o.cats) { txt(fit(vcats(o), F.val, size, right - x), x, y, F.val, wa(0.7 * a), "left"); return; }
      const hx = st === "c" ? right : spread(o, right, y - px(1), a);
      txt(fit(vrange(o), F.val, size, hx - x - px(6)), x, y, F.val, wa(0.7 * a), "left");
    };
    txt(st === "b" && d ? "Data with " + t.rows.length + (t.rows.length === 1 ? " branch" : " branches") : fit(t.head, F.small, F.small[1] * s, right - left), left, y0 + px(16), F.small, wa(0.5 * a), "left");
    if (!d) { t.rows.forEach((r, i) => branch(r, y0 + px(16 + 16 * (i + 1)), false)); return; }
    const R = t.rows.length;
    if (st === "b") {                          // Grasshopper's own: {0} N = 51, then the data as words
      t.rows.forEach((r, i) => { const y = y0 + px(16 + 16 * (i + 1)); txt(r.p, left, y, F.val, wa(0.72 * a), "left"); txt("N = " + G.fmt(r.n), right, y, F.val, wa(a), "right"); });
      let y = 16 + 16 * R + 12;
      rule(y - 6);
      txt(fit("a point: " + d.point.map((o) => o.name).join(" · "), F.val, size, right - left), left, y0 + px(y + 9), F.val, wa(0.62 * a), "left");
      txt(fit("a path: " + d.path.map((o) => o.name).join(" · ") + " · camera", F.val, size, right - left), left, y0 + px(y + 24), F.val, wa(0.62 * a), "left");
      return;
    }
    if (st === "c") {                          // one table: the datum, who has it, from - to
      let y = 34;
      cap("carries", y - 2); cap("a", y - 2, left + nameW); cap("from – to", y - 2, left + nameW + px(42));
      rule(y + 4); y += 18;
      for (const o of d.point) { datum(o, y, "point"); y += 16; }
      for (const o of d.path) { datum(o, y, "path"); y += 16; }
      datum({ name: "camera", cats: t.rows.filter((r) => r.n > 0).map((r) => ({ name: r.name, f: r.n / Math.max(1, t.rows.reduce((q, z) => q + z.n, 0)) })) }, y, "path");
      return;
    }
    t.rows.forEach((r, i) => branch(r, y0 + px(16 + 16 * (i + 1)), true));
    let y = 16 + 16 * R + 8;                   // a: the tree, then a point's data, then a path's
    rule(y); cap("every point carries", y + 14); y += 22 + 8;
    for (const o of d.point) { datum(o, y); y += 16; }
    y -= 8;
    rule(y); cap("every path carries", y + 14); y += 22 + 8;
    for (const o of d.path) { datum(o, y); y += 16; }
  }
  /* The widgets of Params > Input (ui/graph.js WIDGET): left a grip (the node is moved by it), right what a click changes. */
  function widget(n, x0, y0, W, H) {
    const k = n.kind, xg = x0 + px(GRIP), mid = y0 + Math.round(H / 2 + 3.9 * s), a = T.text, over = hover.type === "widget" && hover.node === n ? 1 : 0;
    if (k === "mapper") {                      // the graph in a square, its name under it
      const m = px(8), gw = W - 2 * m, gh = px(96) - 2 * m, gx = x0 + m, gy = y0 + m;
      ctx.lineWidth = 1; ctx.strokeStyle = wa(0.13); ctx.strokeRect(gx + 0.5, gy + 0.5, gw - 1, gh - 1);
      if (WG) {
        ctx.strokeStyle = "#fff"; ctx.lineWidth = Math.max(1, Math.round(dpr)); ctx.beginPath();
        for (let i = 0; i <= 48; i++) { const x = i / 48, y = WG.graphAt(n.graph, x); ctx[i ? "lineTo" : "moveTo"](gx + x * (gw - 1) + 0.5, gy + (1 - y) * (gh - 1) + 0.5); }
        ctx.stroke(); ctx.lineWidth = 1;
      }
      if (a > 0.01) txt(n.graph, x0 + Math.round(W / 2), y0 + H - px(6), F.num, wa((0.74 + 0.26 * over) * a), "center");
      return;
    }
    if (k === "pad") {                         // an MD Slider: a place in a square, its x and y under it
      const m = px(8), gw = W - 2 * m, gh = px(96) - 2 * m, gx = x0 + m, gy = y0 + m, cx = gx + Math.round(n.px * (gw - 1)), cy = gy + Math.round((1 - n.py) * (gh - 1)), d = px(2);
      ctx.lineWidth = 1; ctx.strokeStyle = wa(0.13 + 0.17 * over); ctx.strokeRect(gx + 0.5, gy + 0.5, gw - 1, gh - 1);
      ctx.fillStyle = wa(0.13); ctx.fillRect(cx, gy, 1, gh); ctx.fillRect(gx, cy, gw, 1);
      ctx.fillStyle = "#fff"; ctx.fillRect(cx - d, cy - d, 2 * d + 1, 2 * d + 1);
      if (a > 0.01) txt(n.px.toFixed(2) + ", " + n.py.toFixed(2), x0 + Math.round(W / 2), y0 + H - px(6), F.num, wa((0.74 + 0.26 * over) * a), "center");
      return;
    }
    if (k === "knob") {                        // a Control Knob: three quarters of a ring, filled up to its number
      const r = px(24), cx = x0 + Math.round(W / 2), cy = y0 + px(34), f = clamp((n.value - n.min) / (n.max - n.min || 1), 0, 1), a0 = 0.75 * Math.PI, at = a0 + f * 1.5 * Math.PI;
      ctx.lineWidth = Math.max(1, Math.round(dpr)); ctx.strokeStyle = wa(0.2 + 0.2 * over); ctx.beginPath(); ctx.arc(cx, cy, r, a0, a0 + 1.5 * Math.PI); ctx.stroke();
      ctx.strokeStyle = "#fff"; ctx.beginPath(); ctx.arc(cx, cy, r, a0, at); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(at) * r * 0.45, cy + Math.sin(at) * r * 0.45); ctx.lineTo(cx + Math.cos(at) * r, cy + Math.sin(at) * r); ctx.stroke(); ctx.lineWidth = 1;
      if (a > 0.01) txt(String(n.value), cx, y0 + H - px(6), F.num, wa(a), "center");
      return;
    }
    ctx.fillStyle = wa(0.13); ctx.fillRect(xg, y0 + 1, 1, H - 2);
    ctx.fillStyle = wa(0.3);
    for (let i = -1; i <= 1; i++) ctx.fillRect(x0 + Math.round(px(GRIP) / 2) - 1, y0 + Math.round(H / 2) + i * px(4) - 1, 2, 2);
    if (k === "toggle" || k === "button") {     // a pick box: filled when true
      const b = odd(px(9)), bx = xg + px(8), by = y0 + ((H - b) >> 1), on = !!n.value;
      ctx.fillStyle = on ? "#fff" : "#000"; ctx.fillRect(bx, by, b, b);
      ctx.lineWidth = 1; ctx.strokeStyle = wa(on || over ? 1 : 0.6); ctx.strokeRect(bx + 0.5, by + 0.5, b - 1, b - 1);
      if (a > 0.01) txt(k === "button" ? "Button" : on ? "True" : "False", bx + b + px(7), mid, F.num, wa((on ? 1 : 0.74) * a), "left");
    } else if (k === "swatch") { ctx.fillStyle = n.colour; ctx.fillRect(xg + px(5), y0 + px(5), W - px(GRIP) - px(9), H - px(10)); }
    else if (a > 0.01) {                        // a list's item or a number
      txt(k === "field" ? String(n.value) : n.item ? n.item.name : "no items", xg + px(PADX), mid, F.num, wa(a), "left");
      if (k === "list") { const cx = x0 + W - px(11), cy = y0 + Math.round(H / 2) - px(1), r = px(3); ctx.fillStyle = wa((0.5 + 0.5 * over) * a); ctx.beginPath(); ctx.moveTo(cx - r, cy); ctx.lineTo(cx + r, cy); ctx.lineTo(cx, cy + r); ctx.fill(); }
    }
  }
  function foot(n, x0, y0, W, H) {              // a Gradient's ramp
    if (!WG) return;
    const m = 32, h = px(5);
    for (let i = 0; i < m; i++) {
      const a = x0 + 1 + Math.round((W - 2) * i / m), b = x0 + 1 + Math.round((W - 2) * (i + 1) / m);
      ctx.fillStyle = "rgb(" + WG.gradientAt(n.ramp, i / (m - 1)).join(",") + ")"; ctx.fillRect(a, y0 + H - h - 1, b - a, h);
    }
  }
  function legendFoot(n, x0, y0, W, H) {       // a Legend's rows under it: a colour and its tag
    const L = n.lg || [], top = y0 + H - px(L.length * 14 + 8), b = px(8), a = T.text;
    if (!L.length) return;
    ctx.fillStyle = wa(0.13); ctx.fillRect(x0 + 1, top, W - 2, 1);
    L.forEach((r, i) => {
      const y = top + px(6 + 14 * i);
      ctx.fillStyle = "rgb(" + r.colour.join(",") + ")"; ctx.fillRect(x0 + px(PADX), y + 1, b, b);
      if (a > 0.01) txt(fit(r.text, F.small, F.small[1] * s, W - px(PADX + 16)), x0 + px(PADX + 14), y + px(8), F.small, wa(0.78 * a), "left");
    });
  }
  const box = (x, y, on, over) => { const b = odd(px(9)); ctx.fillStyle = on ? "#fff" : "#000"; ctx.fillRect(x, y, b, b); ctx.lineWidth = 1; ctx.strokeStyle = wa(on || over ? 1 : 0.6); ctx.strokeRect(x + 0.5, y + 0.5, b - 1, b - 1); return b; };
  const caret = (cx, cy, r, al, left) => { ctx.fillStyle = wa(al); ctx.beginPath(); ctx.moveTo(cx + (left ? r : -r), cy - r); ctx.lineTo(cx + (left ? -r : r), cy); ctx.lineTo(cx + (left ? r : -r), cy + r); ctx.fill(); };
  /* Display > Graphs on the node: a Bar Graph's bars, a Quick Graph's line (or dots), a Pie Chart's slices and its
     largest tags, a Value Tracker's numbers over the last solves (one line each, the first eight). */
  function chart(n, x0, y0, W, H) {
    const d = G.chart(n), a = T.text, gx = x0 + px(14), gy = y0 + px(12), gw = W - px(28), gh = px(88), lw = Math.max(1, Math.round(dpr)), over = hover.type === "widget" && hover.node === n;
    ctx.lineWidth = 1; ctx.strokeStyle = wa(0.13); ctx.strokeRect(gx + 0.5, gy + 0.5, gw - 1, gh - 1);
    let note = d.count ? G.fmt(d.count) + (d.count === 1 ? " item" : " items") : "nothing in";
    const scale = (vs) => { let lo = 0, hi = 0; for (const v of vs) { lo = Math.min(lo, v); hi = Math.max(hi, v); } if (hi === lo) hi = lo + 1; return { lo, hi, y: (v) => gy + gh - 1 - Math.round((v - lo) / (hi - lo) * (gh - 3)) }; };
    if (n.chart === "pie") {
      const sl = d.slices, r = Math.round(gh / 2) - px(6), cx = gx + px(8) + r, cy = gy + Math.round(gh / 2);
      let t = -Math.PI / 2;
      sl.forEach((q, i) => {
        const e = t + q.f * 2 * Math.PI;
        ctx.fillStyle = wa(0.92 - 0.72 * i / Math.max(1, sl.length - 1)); ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, r, t, e); ctx.closePath(); ctx.fill();
        if (sl.length > 1) { ctx.strokeStyle = "#000"; ctx.lineWidth = lw; ctx.stroke(); }
        t = e;
      });
      if (a > 0.01) sl.slice(0, 6).forEach((q, i) => {
        const y = gy + px(12 + 13 * i), x = cx + r + px(12);
        ctx.fillStyle = wa(0.92 - 0.72 * i / Math.max(1, sl.length - 1)); ctx.fillRect(x, y - px(6), px(6), px(6));
        txt(fit(q.text, F.small, F.small[1] * s, gx + gw - x - px(40)), x + px(10), y, F.small, wa(0.8 * a), "left");
        txt(Math.round(q.f * 100) + " %", gx + gw - px(5), y, F.small, wa(0.6 * a), "right");
      });
      if (sl.length) note = sl.length + (sl.length === 1 ? " kind" : " kinds") + " · " + note;
    } else if (n.chart === "tracker") {
      const hs = n.history || [], m = Math.max(0, ...hs.map((h) => h.v.length)), all = hs.flatMap((h) => h.v), sc = scale(all), at = (i) => gx + px(2) + Math.round(i / Math.max(1, hs.length - 1) * (gw - px(4)));
      ctx.lineWidth = lw;
      for (let j = 0; j < m; j++) {
        ctx.strokeStyle = wa(0.95 - 0.1 * j); ctx.beginPath();
        let started = false;
        hs.forEach((h, i) => { if (j >= h.v.length) { started = false; return; } ctx[started ? "lineTo" : "moveTo"](at(i), sc.y(h.v[j])); started = true; });
        ctx.stroke();
        if (hs.length === 1) { ctx.fillStyle = "#fff"; ctx.fillRect(at(0) - lw, sc.y(hs[0].v[j]) - lw, 3 * lw, 3 * lw); }
      }
      note = hs.length ? hs.length + (hs.length === 1 ? " value" : " values") + " · " + G.nf(sc.lo) + " – " + G.nf(sc.hi) : "waits for a change";
    } else if (d.values.length) {
      const vs = d.values, sc = scale(vs), k = vs.length, zero = sc.y(0);
      ctx.fillStyle = wa(0.2); ctx.fillRect(gx + 1, zero, gw - 2, lw);
      if (n.chart === "bar") {
        ctx.fillStyle = wa(over ? 0.95 : 0.82);
        for (let i = 0; i < k; i++) { const xa = gx + px(2) + Math.floor(i * (gw - px(4)) / k), xb = gx + px(2) + Math.floor((i + 1) * (gw - px(4)) / k), y = sc.y(vs[i]); ctx.fillRect(xa, Math.min(y, zero), Math.max(1, xb - xa - (xb - xa > 3 ? 1 : 0)), Math.max(1, Math.abs(zero - y))); }
      } else {
        const at = (i) => gx + px(2) + Math.round(i / Math.max(1, k - 1) * (gw - px(4)));
        if (n.mode === "dots") { ctx.fillStyle = "#fff"; for (let i = 0; i < k; i++) ctx.fillRect(at(i) - lw, sc.y(vs[i]) - lw, 3 * lw, 3 * lw); }
        else { ctx.strokeStyle = "#fff"; ctx.lineWidth = lw; ctx.beginPath(); for (let i = 0; i < k; i++) ctx[i ? "lineTo" : "moveTo"](at(i), sc.y(vs[i])); ctx.stroke(); }
      }
      note += " · " + G.nf(sc.lo) + " – " + G.nf(sc.hi);
    }
    ctx.lineWidth = 1;
    if (a > 0.01) txt(fit(note, F.small, F.small[1] * s, gw), gx, y0 + H - px(8), F.small, wa(0.55 * a), "left");
    if (a > 0.01 && n.chart === "quick") txt(n.mode, gx + gw, y0 + H - px(8), F.small, wa((0.55 + 0.45 * over) * a), "right");
  }
  /* The page's own widgets: Calendar, Clock, Colour Wheel, Cherry Picker, Data Recorder, Trigger, Jump, Scribble. */
  function board(n, x0, y0, W, H) {
    const k = n.kind, a = T.text, lw = Math.max(1, Math.round(dpr)), on = (part) => (hover.type === "widget" && hover.node === n && hover.part === part ? 1 : 0), L = (x) => x0 + px(x), U = (y) => y0 + px(y);
    if (k === "chart") return chart(n, x0, y0, W, H);
    if (k === "gallery") {                     // one picture, whole in its frame; which of how many under it, with a caret each way
      const ss = n.shots || [], m = ss.length, i = m ? ((n.at | 0) % m + m) % m : 0, sh = m ? ss[i] : null, fx = L(GAL.x), fy = U(GAL.y), fw = px(GAL.w), fh = px(GAL.h);
      ctx.fillStyle = "#050505"; ctx.fillRect(fx, fy, fw, fh);
      if (sh && sh.img) {
        const k2 = Math.min(fw / sh.w, fh / sh.h), dw = Math.max(1, Math.round(sh.w * k2)), dh = Math.max(1, Math.round(sh.h * k2));
        ctx.drawImage(sh.img, fx + ((fw - dw) >> 1), fy + ((fh - dh) >> 1), dw, dh);
      } else if (a > 0.01) txt(sh ? (sh.error || "reading …") : n.galleryNote || "no pictures", fx + (fw >> 1), fy + (fh >> 1) + px(4), F.small, wa(0.45 * a), "center");
      ctx.lineWidth = 1; ctx.strokeStyle = wa(0.16); ctx.strokeRect(fx + 0.5, fy + 0.5, fw - 1, fh - 1);
      const yb = U(GAL.y + GAL.h + 17);
      if (m > 1) { caret(L(20), yb - px(4), px(3.5), 0.45 + 0.55 * on("before"), true); caret(L(GAL.w - 4), yb - px(4), px(3.5), 0.45 + 0.55 * on("after"), false); }
      if (a > 0.01 && m) txt(fit((i + 1) + " / " + m + "  " + sh.name, F.small, F.small[1] * s, W - px(84)), x0 + Math.round(W / 2), yb, F.small, wa(0.7 * a), "center");
      return;
    }
    if (k === "scribble") { if (a > 0.01) String(n.text || "").split("\n").forEach((l, i) => txt(l, L(8), U(22 + 22 * i), F.big, wa(0.88 * a), "left")); return; }
    if (k === "calendar") {
      const c = n.cal;
      if (a > 0.01) txt(MONTHS[c.m - 1] + " " + c.y, x0 + Math.round(W / 2), U(19), F.port, wa(a), "center");
      caret(L(17), U(15), px(3.5), 0.45 + 0.55 * on("prev"), true); caret(L(159), U(15), px(3.5), 0.45 + 0.55 * on("next"), false);
      if (a > 0.01) "MTWTFSS".split("").forEach((d, i) => txt(d, L(22 + 22 * i), U(36), F.mark, wa(0.42 * a), "center"));
      const today = new Date(), mine = String(n.date || "");
      for (let d = 1; d <= c.days; d++) {
        const q = c.first + d - 1, x = L(11 + 22 * (q % 7)), y = U(42 + 18 * Math.floor(q / 7)), day = c.y + "-" + String(c.m).padStart(2, "0") + "-" + String(d).padStart(2, "0"), sel = day === mine;
        if (sel) { ctx.fillStyle = "#fff"; ctx.fillRect(x + px(2), y + px(1), px(18), px(16)); }
        else if (on(d)) { ctx.lineWidth = 1; ctx.strokeStyle = wa(0.6); ctx.strokeRect(x + px(2) + 0.5, y + px(1) + 0.5, px(18) - 1, px(16) - 1); }
        if (a > 0.01) txt(String(d), x + px(11), y + px(13), F.small, sel ? "#000" : wa((today.getFullYear() === c.y && today.getMonth() + 1 === c.m && today.getDate() === d ? 1 : 0.72) * a), "center");
      }
      return;
    }
    if (k === "clock") {                       // a face and its hands, the time under it
      const cx = L(48), cy = U(44), r = px(34), [h, m, sec] = String(n.time || "00:00:00").split(":").map(Number), hand = (t, l, w) => { ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.sin(t) * l, cy - Math.cos(t) * l); ctx.stroke(); };
      ctx.lineWidth = lw; ctx.strokeStyle = wa(0.24); ctx.beginPath(); ctx.arc(cx, cy, r, 0, 2 * Math.PI); ctx.stroke();
      ctx.fillStyle = wa(0.5);
      for (let i = 0; i < 12; i++) { const t = i * Math.PI / 6, l = i % 3 ? px(3) : px(6); ctx.fillRect(Math.round(cx + Math.sin(t) * (r - l)), Math.round(cy - Math.cos(t) * (r - l)), lw, lw); for (let q = 1; q < l; q++) ctx.fillRect(Math.round(cx + Math.sin(t) * (r - q)), Math.round(cy - Math.cos(t) * (r - q)), lw, lw); }
      ctx.strokeStyle = "#fff";
      hand(((h % 12) + m / 60) * Math.PI / 6, r * 0.5, 2 * lw); hand((m + sec / 60) * Math.PI / 30, r * 0.78, lw);
      ctx.strokeStyle = wa(0.5); hand(sec * Math.PI / 30, r * 0.88, lw); ctx.lineWidth = 1;
      if (a > 0.01) txt(n.time || "", x0 + Math.round(W / 2), U(96), F.num, wa(a), "center");
      return;
    }
    if (k === "wheel") {                       // hue round the disc, saturation out from the middle; the scheme's colours under it
      const cx = L(WHEEL.cx), cy = U(WHEEL.cy), r = px(WHEEL.r);
      if (WG && ctx.createConicGradient) {
        const g = ctx.createConicGradient(0, cx, cy);
        for (let i = 0; i <= 12; i++) g.addColorStop(i / 12, "rgb(" + WG.hsv(i / 12, 1, 1).join(",") + ")");
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 2 * Math.PI); ctx.fill();
        const w = ctx.createRadialGradient(cx, cy, 0, cx, cy, r); w.addColorStop(0, "rgba(255,255,255,1)"); w.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = w; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 2 * Math.PI); ctx.fill();
      }
      const t = n.hue * 2 * Math.PI, mx = cx + Math.cos(t) * n.sat * r, my = cy + Math.sin(t) * n.sat * r, d = px(3);
      ctx.lineWidth = 1; ctx.strokeStyle = "#000"; ctx.strokeRect(Math.round(mx) - d - 0.5, Math.round(my) - d - 0.5, 2 * d + 2, 2 * d + 2); ctx.strokeStyle = "#fff"; ctx.strokeRect(Math.round(mx) - d + 0.5, Math.round(my) - d + 0.5, 2 * d, 2 * d);
      const cs = WG ? WG.palette(n.hue, n.sat, n.scheme) : [], sw = Math.floor((W - px(16)) / Math.max(1, cs.length));
      cs.forEach((c, i) => { ctx.fillStyle = "rgb(" + c.slice(0, 3).join(",") + ")"; ctx.fillRect(L(8) + i * sw, U(120), sw - (i < cs.length - 1 ? px(2) : 0), px(10)); });
      if (a > 0.01) txt(n.scheme, x0 + Math.round(W / 2), U(146), F.small, wa((0.6 + 0.4 * on("scheme")) * a), "center");
      return;
    }
    const row = (y, label, value, part, more) => {            // a line of a widget: what it is, what it holds, a caret when a click changes it
      if (a > 0.01) { txt(label, L(12), U(y), F.small, wa(0.5 * a), "left"); txt(value, L(more ? 150 : 162), U(y), F.num, wa((0.78 + 0.22 * on(part)) * a), "right"); }
      if (more) caret(L(158), U(y - 3.5), px(3), 0.4 + 0.6 * on(part), false);
    };
    if (k === "picker") {
      const t = n.args && n.args[0], nb = t ? t.branches : 0, b = nb ? Math.min(n.branch, nb - 1) : 0, m = t && t.count ? t.shape.size(b) : 0;
      row(18, "Branch", nb ? "{" + t.path(b).join(";") + "}  " + (b + 1) + "/" + nb : "none", "branch", nb > 1);
      row(38, "Item", m ? (((n.index % m) + m) % m) + "  " + ((((n.index % m) + m) % m) + 1) + "/" + m : "none", "index", m > 1);
      return;
    }
    if (k === "recorder") {
      const got = G.value(n.id, 0), kept = got ? got.count : 0;
      box(L(12), U(9), n.on, on("on"));
      if (a > 0.01) {
        txt(n.on ? "Recording" : "Paused", L(28), U(17), F.num, wa((n.on ? 1 : 0.74) * a), "left");
        txt(kept + " of " + n.limit + " kept", L(12), U(37), F.small, wa(0.6 * a), "left");
        txt("Forget", L(12), U(56), F.small, wa((0.5 + 0.5 * on("clear")) * a), "left");
      }
      return;
    }
    ctx.fillStyle = wa(0.13); ctx.fillRect(x0 + px(GRIP), y0 + 1, 1, H - 2);       // Trigger, Jump: a grip on the left
    ctx.fillStyle = wa(0.3);
    for (let i = -1; i <= 1; i++) ctx.fillRect(x0 + Math.round(px(GRIP) / 2) - 1, y0 + Math.round((k === "jump" ? H : px(24)) / 2) + i * px(4) - 1, 2, 2);
    if (k === "trigger") {
      box(L(GRIP + 8), U(8), n.on, on("on"));
      if (a > 0.01) {
        txt(n.on ? "Running" : "Stopped", L(GRIP + 24), U(16), F.num, wa((n.on ? 1 : 0.74) * a), "left");
        txt("every " + n.interval + " ms · " + (n.count | 0), L(GRIP + 8), U(38), F.small, wa(0.55 * a), "left");
      }
      return;
    }
    if (a > 0.01) txt(n.name, L(GRIP + PADX), y0 + Math.round(H / 2 + 3.9 * s), F.num, wa((0.78 + 0.22 * on("go")) * a), "left");      // a Jump
    caret(x0 + W - px(11), y0 + Math.round(H / 2), px(3), 0.5 + 0.5 * on("go"), false);
  }
  function jumpOn(n) {                         // to the next Jump on the canvas (by its place, left to right, then down), in the middle of the pane
    const js = G.nodes.filter((q) => q.kind === "jump").sort((p, q) => p.x - q.x || p.y - q.y), t = js[(js.indexOf(n) + 1) % js.length];
    if (!t || t === n) return false;
    halt(); C.auto = false;
    const o = { ease: M.easeInOut };
    M.to(cam, "x", Math.round(ox + cw / 2 - (t.x + t.w / 2) * cam.z), 420, o); M.to(cam, "y", Math.round(oy + ch / 2 - (t.y + t.h / 2) * cam.z), 420, o);
    G.select([t.id]);
    return true;
  }
  function ticks(x, y, w, h, k, off, len) {    // the pick box's corners
    const o = Math.round(off * k);
    ctx.lineWidth = 1; ctx.strokeStyle = wa(k);
    ctx.beginPath();
    for (const [cx, cy, dx, dy] of [[x - o, y - o, 1, 1], [x + w + o, y - o, -1, 1], [x - o, y + h + o, 1, -1], [x + w + o, y + h + o, -1, -1]]) {
      const ax = cx + (dx > 0 ? 0.5 : -0.5), ay = cy + (dy > 0 ? 0.5 : -0.5);
      ctx.moveTo(ax + dx * len, ay); ctx.lineTo(ax, ay); ctx.lineTo(ax, ay + dy * len);
    }
    ctx.stroke();
  }
  function drawNode(n) {
    if (n.a <= 0.004) return;
    const x0 = X(n.x), y0 = Y(n.y + n.dy), W = px(n.w), H = px(n.h), m = 60 * dpr;
    if (x0 + W < vx0 - m || y0 + H < vy0 - m || x0 > vx1 + m || y0 > vy1 + m) return;
    ctx.globalAlpha = n.a;
    const bare = n.kind === "scribble";                               // a Scribble is its text: a box only while it is pointed at or picked
    if (!bare) { ctx.fillStyle = "rgba(9,9,9,0.92)"; ctx.fillRect(x0, y0, W, H); }
    if (n.kind === "comp") { comp(n, x0, y0, W, H); if (n.ramp) foot(n, x0, y0, W, H); if (n.legend) legendFoot(n, x0, y0, W, H); }
    else if (BOARD[n.kind]) board(n, x0, y0, W, H);
    else if (GRIPPED[n.kind] || n.kind === "field" || n.kind === "mapper" || n.kind === "pad" || n.kind === "knob") widget(n, x0, y0, W, H);
    else if (n.kind === "slider") slider(n, x0, y0, W, H);
    else if (n.kind === "viewer") viewer(n, x0, y0, W);
    else if (n.kind === "panel") { if (T.text > 0.01) n.lines.forEach((l, i) => txt(l, x0 + px(PADX), y0 + px(17 + 15 * i), F.num, wa(0.78 * T.text), "left")); }
    else if (T.text > 0.01) txt(n.nick, x0 + Math.round(W / 2), y0 + Math.round(H / 2 + 3.7 * s), F.port, wa(0.74 * T.text * (n.state === "proto" ? 0.62 : 1)), "center");
    const warn = n.state === "empty";
    ctx.lineWidth = 1;
    ctx.strokeStyle = warn ? WARN(0.6 + 0.4 * n.sl) : wa(bare ? 0.5 * n.hv + 0.76 * n.sl : 0.24 + 0.24 * n.hv + 0.76 * n.sl);
    ctx.strokeRect(x0 + 0.5, y0 + 0.5, W - 1, H - 1);
    if (n.sl > 0.01) ticks(x0, y0, W, H, n.sl, Math.round(3 * dpr), Math.round(5 * dpr));
    grips(n, x0, y0, W);
    if (T.name > 0.01 && !bare) txt(n.name, x0 + Math.round(W / 2), y0 - px(7), F.name, wa((n.state === "proto" ? 0.5 : 0.74 + 0.26 * Math.max(n.sl, n.hv)) * T.name), "center");
    if (T.text > 0.01 && (n.kind === "comp" || n.textKey)) {
      const note = warn ? (n.note ? (n.note.length > 44 ? n.note.slice(0, 43) + "…" : n.note) : "no data") : n.state === "proto" ? (n.hv > 0.5 || n.sl > 0.5 ? "carries nothing yet" : "") : n.ms < 0.05 ? "<0.1 ms" : n.ms.toFixed(1) + " ms";
      const own = n.textKey && !warn ? (n[n.textKey] || "double-click: type it").split("\n").join("; ") : "";      // Path Mapper's mappings, Expression's expression
      if (own) txt((own.length > 44 ? own.slice(0, 43) + "…" : own) + (note ? "  ·  " + note : ""), x0, y0 + H + px(12), F.small, wa(0.6 * T.text), "left");      // the text, then the time, on one line
      else if (note) txt(note, x0 + W, y0 + H + px(12), F.small, warn ? WARN(0.9 * T.text) : wa(0.32 * T.text), "right");
    }
    ctx.globalAlpha = 1;
  }
  function crosses() {                         // the ground: registration crosses every 100
    const a0 = C.ground * 0.2;
    if (a0 < 0.004) return;
    const fine = smooth(0.4, 0.62, cam.z), w0 = world(ox, oy), w1 = world(ox + cw, oy + ch), arm = Math.round(3 * dpr);
    for (let gx = Math.floor(w0.x / 100) * 100; gx <= w1.x; gx += 100) for (let gy = Math.floor(w0.y / 100) * 100; gy <= w1.y; gy += 100) {
      const major = gx % 500 === 0 && gy % 500 === 0, a = a0 * (major ? 1 : fine);
      if (a < 0.004) continue;
      const x = X(gx), y = Y(gy);
      ctx.fillStyle = wa(a);
      ctx.fillRect(x - arm, y, arm * 2 + 1, 1); ctx.fillRect(x, y - arm, 1, arm * 2 + 1);
    }
  }
  function groupBox(g) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, a = 0;
    for (const id of g.ids) { const n = G.byId.get(id); if (!n) continue; x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y + n.dy); x1 = Math.max(x1, n.x + n.w); y1 = Math.max(y1, n.y + n.dy + n.h); a = Math.max(a, n.a); }
    return x0 === Infinity ? null : { x0: x0 - 16, y0: y0 - 40, x1: x1 + 16, y1: y1 + 22, a };
  }
  function groups() {
    for (const g of G.groups) {
      const b = groupBox(g);
      if (!b || b.a < 0.01) continue;
      const x0 = X(b.x0), y0 = Y(b.y0), W = X(b.x1) - x0, H = Y(b.y1) - y0;
      ctx.globalAlpha = b.a;
      ctx.fillStyle = wa(0.022); ctx.fillRect(x0, y0, W, H);
      ctx.lineWidth = 1; ctx.strokeStyle = wa(0.13); ctx.strokeRect(x0 + 0.5, y0 + 0.5, W - 1, H - 1);
      if ("letterSpacing" in ctx) ctx.letterSpacing = 0.2 * s + "px";
      if (T.name > 0.01) txt(g.name.toUpperCase(), x0 + px(8), y0 + px(15), F.group, wa(0.5 * T.name), "left");
      if (T.far > 0.01) {                      // far out the names of the groups are what is read
        const size = Math.min(H * 0.26, W / (g.name.length * 0.62), 26 * dpr);
        if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
        txt(g.name, x0 + W / 2, y0 + H / 2 + size * 0.35, F.name, wa(0.85 * T.far), "center", size);
      }
      if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
      ctx.globalAlpha = 1;
    }
  }
  function loose() {                           // the wire in the hand, or waiting for the search
    const d = drag && drag.type === "wire" ? drag : C.pend;
    if (!d) return;
    const from = d.a !== undefined, n = G.byId.get(from ? d.a : d.b);
    if (!n) return;
    const p = portAt(n, from ? 1 : 0, from ? d.o : d.i), k = d.k || 0;
    const ex = (mix(d.x, d.sx === undefined ? d.x : d.sx, k) * cam.z + cam.x) * dpr, ey = (mix(d.y, d.sy === undefined ? d.y : d.sy, k) * cam.z + cam.y) * dpr;
    let c = from ? curve(p[0], p[1], ex, ey, s) : curve(ex, ey, p[0], p[1], s);
    const r = d.r === undefined ? 1 : d.r;
    if (r < 1) c = from ? part(c, 0, r) : part(c, 1 - r, 1);
    stroke(c, from ? G.shape(G.value(d.a, d.o)) : "item", 0.95);
    if (r >= 1) { const g = odd(Math.round((5 + 3 * k) * dpr)); ctx.fillStyle = "#fff"; ctx.fillRect(Math.round(ex) - (g >> 1), Math.round(ey) - (g >> 1), g, g); }
  }
  function draw() {
    const t0 = performance.now();
    s = cam.z * dpr;
    vx0 = ox * dpr; vy0 = oy * dpr; vx1 = (ox + cw) * dpr; vy1 = (oy + ch) * dpr;
    T.name = smooth(0.42, 0.58, cam.z); T.text = smooth(0.33, 0.5, cam.z); T.rich = smooth(1.5, 1.8, cam.z); T.far = 1 - T.name;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.textBaseline = "alphabetic";
    crosses();
    groups();
    for (const w of ghostWires) { ctx.globalAlpha = w.a; stroke(w.c, w.shape, 0.6); ctx.globalAlpha = 1; }
    for (const w of G.wires) drawWire(w);
    for (const n of ghosts) drawNode(n);
    for (const n of G.nodes) drawNode(n);
    loose();
    if (guides.length) {
      ctx.fillStyle = wa(0.6);
      for (const g of guides) { if (g.v) ctx.fillRect(X(g.x), Y(g.y0), 1, Y(g.y1) - Y(g.y0)); else ctx.fillRect(X(g.x0), Y(g.y), X(g.x1) - X(g.x0), 1); }
    }
    if (drag && drag.type === "box" && drag.on) {
      const x0 = X(Math.min(drag.x0, drag.x1)), y0 = Y(Math.min(drag.y0, drag.y1)), W = Math.abs(X(drag.x1) - X(drag.x0)), H = Math.abs(Y(drag.y1) - Y(drag.y0));
      ctx.fillStyle = wa(0.04); ctx.fillRect(x0, y0, W, H);
      ctx.lineWidth = 1; ctx.strokeStyle = wa(0.85);
      ctx.setLineDash(drag.x1 < drag.x0 ? [4 * dpr, 3 * dpr] : []);       // right to left: what it touches
      ctx.strokeRect(x0 + 0.5, y0 + 0.5, Math.max(1, W - 1), Math.max(1, H - 1));
      ctx.setLineDash([]);
    }
    C.ms = performance.now() - t0;
  }

  /* ---------- what is under the pointer ---------- */
  function hit(wx, wy) {
    const r = 9 / cam.z;
    let best = null, bd = r;
    for (const n of G.nodes) {
      if (wx < n.x - r || wx > n.x + n.w + r || wy < n.y - r || wy > n.y + n.h + r) continue;
      for (let i = 0; i < n.iy.length; i++) { const d = Math.hypot(wx - n.x, wy - n.y - n.iy[i]); if (d < bd) { bd = d; best = { type: "in", node: n, index: i }; } }
      for (let i = 0; i < n.oy.length; i++) { const d = Math.hypot(wx - n.x - n.w, wy - n.y - n.oy[i]); if (d < bd) { bd = d; best = { type: "out", node: n, index: i }; } }
    }
    if (best) return best;
    for (let i = G.nodes.length - 1; i >= 0; i--) {
      const n = G.nodes[i];
      if (wx < n.x || wx > n.x + n.w || wy < n.y || wy > n.y + n.h) continue;
      if (n.kind === "slider" && wx > n.x + n.vw) {
        const tr = track(n), xt = n.x + tr.x0 + tr.w * clamp((n.value - n.min) / (n.max - n.min || 1), 0, 1);
        return { type: Math.abs(wx - xt) < 7 / Math.min(1, cam.z) ? "thumb" : "track", node: n };
      }
      if ((n.kind === "pad" && wx > n.x + 8 && wx < n.x + n.w - 8 && wy > n.y + 8 && wy < n.y + 88) || (n.kind === "knob" && Math.hypot(wx - n.x - n.w / 2, wy - n.y - 34) < 28)) return { type: "widget", node: n };
      if (BOARD[n.kind]) {                     // the page's own widgets: the part a click changes
        const lx = wx - n.x, ly = wy - n.y;
        if (n.kind === "wheel" && Math.hypot(lx - WHEEL.cx, ly - WHEEL.cy) <= WHEEL.r + 2) return { type: "widget", node: n, part: "disc" };
        for (const q of n.hits || []) if (lx >= q.x && lx <= q.x + q.w && ly >= q.y && ly <= q.y + q.h) return { type: "widget", node: n, part: q.part };
      }
      if ((GRIPPED[n.kind] && wx > n.x + GRIP) || (n.kind === "mapper" && wy > n.y + n.h - 18) || (n.ramp && wy > n.y + n.h - 9)) return { type: "widget", node: n };
      if (n.kind === "comp" && n.preview !== undefined && Math.abs(wx - (n.x + n.inW + BAND / 2)) < BAND / 2 && wy - n.y < 15) return { type: "lamp", node: n };
      if (n.kind === "comp" && wx - n.x < n.inW) for (let j = 0; j < n.ins.length; j++) {       // an input's choice: its expression, its datum, degrees
        const p = n.ins[j];
        if (p.hx1 > p.hx0 && wx - n.x >= p.hx0 && wx - n.x <= p.hx1 && Math.abs(wy - n.y - n.iy[j]) < ROWH / 2 - 1) return { type: "opt", node: n, index: j };
      }
      return { type: "node", node: n };
    }
    const tol = 5 / cam.z;
    for (let i = G.wires.length - 1; i >= 0; i--) {
      const w = G.wires[i], a = G.byId.get(w.a), b = G.byId.get(w.b);
      if (!a || !b) continue;
      const p = portW(a, 1, w.o), q = portW(b, 0, w.i);
      if (wx < Math.min(p[0], q[0]) - 230 || wx > Math.max(p[0], q[0]) + 230 || wy < Math.min(p[1], q[1]) - tol || wy > Math.max(p[1], q[1]) + tol) continue;
      const c = curve(p[0], p[1], q[0], q[1], 1);
      let lx = c[0], ly = c[1];
      for (let k = 1; k <= 24; k++) {
        const t = k / 24, u = 1 - t, x = u * u * u * c[0] + 3 * u * u * t * c[2] + 3 * u * t * t * c[4] + t * t * t * c[6], y = u * u * u * c[1] + 3 * u * u * t * c[3] + 3 * u * t * t * c[5] + t * t * t * c[7];
        const vx = x - lx, vy = y - ly, l2 = vx * vx + vy * vy || 1, f = clamp(((wx - lx) * vx + (wy - ly) * vy) / l2, 0, 1);
        if (Math.hypot(wx - lx - vx * f, wy - ly - vy * f) < tol) return { type: "wire", wire: w };
        lx = x; ly = y;
      }
    }
    return { type: null };
  }
  const same = (a, b) => a.type === b.type && a.node === b.node && a.index === b.index && a.wire === b.wire && a.part === b.part;
  function warm(h, v) {
    if (h.type !== "in" && h.type !== "out") return;
    const k = h.node.id + ":" + (h.type === "out" ? 1 : 0) + ":" + h.index;
    let o = hot.get(k);
    if (!o) { o = { v: 0 }; hot.set(k, o); }
    M.to(o, "v", v, v ? 110 : 200, v ? null : { done: () => hot.delete(k) });
  }
  function setHover(h) {
    if (same(h, hover)) return;
    warm(hover, 0); warm(h, 1);
    if (hover.node && hover.node !== h.node) M.to(hover.node, "hv", 0, 200);
    if (h.node && hover.node !== h.node) M.to(h.node, "hv", 1, 110);
    hover = h;
    cv.style.cursor = h.type === "in" || h.type === "out" ? "crosshair" : h.type === "thumb" || h.type === "track" ? "ew-resize" : h.type === "lamp" || h.type === "wire" || h.type === "opt" || h.type === "widget" ? "pointer" : "";
    clearTimeout(tipT);
    if (C.onTip) C.onTip(null);
    if (h.type && h.type !== "wire" && C.onTip) tipT = setTimeout(() => { if (!drag) C.onTip(tipOf(h), ptr.cx, ptr.cy); }, 520);
    dirty = true; M.wake();
  }
  function tipOf(h) {
    const n = h.node;
    if (h.type === "in") {
      const p = n.ins[h.index], src = G.source(n.id, h.index), from = src && G.byId.get(src.a);
      return "<b>" + esc(p.n || "Data") + "</b> <i>" + p.ty + "</i>" + (p.expr ? "<br>" + esc(G.exprText(n, h.index)) : "") +
             (from ? "<br>from " + esc(from.name) + (from.kind === "comp" ? " · " + esc(from.outs[src.o].n) : "") : "") +
             (src ? "<br><i>" + G.describe(G.value(src.a, src.o)) + "</i>" : "") + "<br><i>Drag: a wire. Shift: one more</i>";
    }
    if (h.type === "out") { const p = n.outs[h.index]; return "<b>" + esc(p.n || "Data") + "</b> <i>" + p.ty + "</i><br>" + (n.live ? G.describe(G.value(n.id, h.index)) : "<i>nothing: not in the prototype</i>"); }
    if (h.type === "opt") {
      const p = n.ins[h.index], v = G.arg(n, h.index), src = G.source(n.id, h.index), from = src && G.byId.get(src.a);
      const after = (list, cur) => list.slice(list.indexOf(cur) + 1).concat(list.slice(0, list.indexOf(cur))).map(esc).join(" · ");
      if (p.exprs) {
        return "<b>" + esc(p.n) + "</b> " + (p.ty === "Number" ? "at every point =" : "where") + " <b>" + esc(p.expr) + "</b>" +
               p.expr.split(/[^a-z]+/).filter((w) => G.DATA[w]).map((w) => "<br>" + w + ": <i>" + G.DATA[w] + "</i>").join("") +
               "<br>x: <i>" + (G.number(v) !== null ? G.nf(G.number(v)) : "no number") + (from ? ", from " + esc(from.name) : ", typed in the readout") + "</i>" +
               "<br><i>Click: " + after(p.exprs, p.expr) + "</i>";
      }
      if (p.menu && p.multi) return "<b>" + esc(p.n) + "</b> " + esc(p.value) + "<br><i>Click: which saved passes are its layers (" + p.picks.length + " of this site)</i>";
      if (p.menu) return "<b>" + esc(p.n) + "</b> " + esc(p.value) + "<br><i>Click: another saved pass (" + p.picks.length + ")</i>";
      if (p.picks) return "<b>" + esc(p.n) + "</b> " + esc(p.value) + (G.DATA[p.value] ? "<br><i>" + G.DATA[p.value] + "</i>" : "") + "<br><i>Click: " + after(p.picks, p.value) + "</i>";
      return "<b>" + esc(p.n) + "</b> in " + (p.deg ? "degrees" : "radians, as Grasshopper") + "<br><i>Click: " + (p.deg ? "radians" : "degrees") + "</i>";
    }
    const BT = { prev: "Click: the month before", next: "Click: the month after", disc: "Drag: the hue round the wheel, the saturation out from the middle", scheme: "Click: the next scheme (" + ((WG && WG.schemes) || []).join(", ") + ")",
      branch: "Click: the next branch", index: "Click: the next item", go: "Click: to the next Jump on the canvas", clear: "Click: forget what was kept",
      before: "Click: the picture before", after: "Click: the next picture",
      on: n.kind === "trigger" ? "Click: run or stop · double-click: the interval in ms" : "Click: record or pause · double-click: how many it keeps",
      body: n.chart === "quick" ? "Click: lines or dots" : n.chart === "tracker" ? "Click: start again" : "What comes in, drawn on the node" };
    if (h.type === "widget" && h.part !== undefined) return "<b>" + esc(n.name) + "</b><br><i>" + (typeof h.part === "number" ? "Click: this day · double-click: type a date" : BT[h.part] || "") + "</i>";
    if (n.kind === "scribble") return "<b>Scribble</b><br><i>Double-click: its text (a ; between lines)</i>";
    if (h.type === "widget") return "<b>" + esc(n.name) + "</b><br><i>" + (n.kind === "pad" ? "Drag: a place in the square, x and y from 0 to 1" : n.kind === "knob" ? "Drag round: a number · double-click: type it" : n.kind === "toggle" ? "Click: true or false" : n.kind === "button" ? "True while it is held down" :
      n.kind === "list" ? "Click: the next item · double-click: the items, name = value; name = value" : n.kind === "swatch" ? "Click: pick a colour" : n.kind === "mapper" ? "Click: the next graph" : "Click: the next gradient") + "</i>";
    if (n.kind === "field") return "<b>" + esc(n.name) + "</b><br><i>Double-click: type a number</i>";
    if (h.type === "lamp") return (n.preview ? "<b>Drawn</b> in the view" : "<b>Not drawn</b> in the view") + "<br><i>Click, or Ctrl+Q</i>";
    if (h.type === "thumb" || h.type === "track") return "<b>" + n.value.toFixed(n.dec) + "</b> <i>" + n.min + " to " + n.max + "</i><br><i>Shift: fine · double-click: type · arrows: a step</i>";
    if (n.kind === "slider") return "<b>" + esc(n.name) + "</b><br><i>Double-click: type a value</i>";
    return "<b>" + esc(n.name) + "</b> <i>" + n.row.t + " › " + n.row.p + "</i>" + (n.row.d ? "<br>" + esc(n.row.d) : "") + (n.state === "proto" ? "<br><i>Carries nothing yet: it carries nothing here</i>" : "");
  }

  /* ---------- pointer ---------- */
  const at = (e) => { const r = cv.getBoundingClientRect(); ptr.cx = e.clientX; ptr.cy = e.clientY; return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const halt = () => { glide = null; zoomGoal = null; M.stop(cam); };
  function appear(n, ms, delay) { M.to(n, "a", 1, ms, { from: 0, delay: delay || 0 }); M.to(n, "dy", 0, ms, { from: 7, delay: delay || 0 }); }
  function vanish(nodes, wires) {
    for (const w of wires) { const c = wireCurve(w); if (c) { const g = { c, shape: G.shape(G.value(w.a, w.o)), a: 1 }; ghostWires.push(g); M.to(g, "a", 0, 160, { done: () => ghostWires.splice(ghostWires.indexOf(g), 1) }); } }
    for (const n of nodes) { ghosts.push(n); M.to(n, "a", 0, 160, { done: () => ghosts.splice(ghosts.indexOf(n), 1) }); }
  }
  function targets(d) {
    const r = [];
    for (const n of G.nodes) {
      if (d.a !== undefined) { if (!G.cycle(d.a, n.id)) n.iy.forEach((y, i) => r.push({ node: n, side: 0, index: i, x: n.x, y: n.y + y })); }
      else if (!G.cycle(n.id, d.b)) n.oy.forEach((y, i) => r.push({ node: n, side: 1, index: i, x: n.x + n.w, y: n.y + y }));
    }
    return r;
  }
  function seek(w) {                           // the wire's end is drawn to a grip within reach
    const d = drag;
    let best = null, bd = Infinity;
    const over = G.nodes.slice().reverse().find((n) => w.x > n.x - 8 && w.x < n.x + n.w + 8 && w.y > n.y - 4 && w.y < n.y + n.h + 4);
    if (over) for (const t of d.targets) if (t.node === over) { const dd = Math.abs(t.y - w.y); if (dd < bd) { bd = dd; best = t; } }
    if (!best) { bd = REACH / cam.z; for (const t of d.targets) { const dd = Math.hypot(t.x - w.x, t.y - w.y); if (dd < bd) { bd = dd; best = t; } } }
    const no = !best && !!over;                // over a node that cannot take it: the pointer says so
    if (no !== !!d.no) { d.no = no; cv.style.cursor = no ? "not-allowed" : "crosshair"; }
    if ((best && d.snap && best.node === d.snap.node && best.index === d.snap.index) || (!best && !d.snap)) return;
    if (d.snap) warm({ type: d.snap.side ? "out" : "in", node: d.snap.node, index: d.snap.index }, 0);
    d.snap = best;
    if (best) { d.sx = best.x; d.sy = best.y; warm({ type: best.side ? "out" : "in", node: best.node, index: best.index }, 1); }
    M.to(d, "k", best ? 1 : 0, best ? 120 : 90, { ease: M.easeOut });
  }
  function snapMove(dx, dy) {                  // edges and middles line up; a wire pulls itself straight
    const p = drag.primary, o = drag.start.get(p.id), tol = SNAP / cam.z, L = o.x + dx, Tp = o.y + dy;
    let bx = null, by = null;
    const px_ = [L, L + p.w / 2, L + p.w], py_ = [Tp, Tp + p.h / 2, Tp + p.h];
    for (const w of G.wires) {
      const am = drag.start.has(w.a), bm = drag.start.has(w.b);
      if (am === bm) continue;
      const a = G.byId.get(w.a), b = G.byId.get(w.b), oa = drag.start.get(w.a), ob = drag.start.get(w.b);
      const ya = (am ? oa.y + dy : a.y) + a.oy[w.o], yb = (bm ? ob.y + dy : b.y) + b.iy[w.i], d = am ? yb - ya : ya - yb;
      if (Math.abs(d) < tol && (!by || Math.abs(d) * 0.6 < Math.abs(by.d))) by = { d, wire: w };
    }
    for (const q of G.nodes) {
      if (drag.start.has(q.id)) continue;
      if (Math.abs(q.x - L) > 900 || Math.abs(q.y - Tp) > 700) continue;
      const qx = [q.x, q.x + q.w / 2, q.x + q.w], qy = [q.y, q.y + q.h / 2, q.y + q.h];
      for (let i = 0; i < 3; i++) {
        const d = qx[i] - px_[i];
        if (Math.abs(d) < tol && (!bx || Math.abs(d) < Math.abs(bx.d))) bx = { d, x: qx[i], y0: Math.min(q.y, Tp) - 16, y1: Math.max(q.y + q.h, Tp + p.h) + 16 };
        const e = qy[i] - py_[i];
        if (Math.abs(e) < tol && (!by || (!by.wire && Math.abs(e) < Math.abs(by.d)))) by = { d: e, y: qy[i], x0: Math.min(q.x, L) - 16, x1: Math.max(q.x + q.w, L + p.w) + 16 };
      }
    }
    guides = [];
    for (const w of G.wires) w.straight = false;
    if (bx) guides.push({ v: 1, x: bx.x, y0: bx.y0 + (by ? by.d : 0), y1: bx.y1 + (by ? by.d : 0) });
    if (by && by.wire) by.wire.straight = true;
    else if (by) guides.push({ v: 0, y: by.y, x0: by.x0 + (bx ? bx.d : 0), x1: by.x1 + (bx ? bx.d : 0) });
    return [bx ? bx.d : 0, by ? by.d : 0];
  }
  function inBox() {
    const x0 = Math.min(drag.x0, drag.x1), x1 = Math.max(drag.x0, drag.x1), y0 = Math.min(drag.y0, drag.y1), y1 = Math.max(drag.y0, drag.y1), touch = drag.x1 < drag.x0;
    return G.nodes.filter((n) => (touch ? n.x < x1 && n.x + n.w > x0 && n.y < y1 && n.y + n.h > y0 : n.x >= x0 && n.x + n.w <= x1 && n.y >= y0 && n.y + n.h <= y1)).map((n) => n.id);
  }
  function setSlider(n, raw) {
    const v = round(clamp(raw, n.min, n.max), n.dec);
    if (v === n.value) return false;
    n.value = v;
    G.touch(); heat(n.id);
    return true;
  }
  const xOf = (n, v) => { const tr = track(n); return n.x + tr.x0 + tr.w * (v - n.min) / (n.max - n.min || 1); };
  const vAt = (n, x) => { const tr = track(n); return n.min + (x - n.x - tr.x0) / tr.w * (n.max - n.min); };

  function down(e) {
    const p = at(e), w = world(p.x, p.y);
    ptr.x = p.x; ptr.y = p.y; ptr.in = true;
    if (editing) commitEdit();
    if (C.onDown) C.onDown();
    cv.focus({ preventScroll: true });
    halt();
    clearTimeout(tipT);
    if (C.onTip) C.onTip(null);
    if (drag && drag.type === "carry") { if (e.button === 0) { drag = null; dirty = true; M.wake(); } return; }
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* a pointer that is already gone */ }
    if (e.button === 1 || e.button === 2) { C.auto = false; drag = { type: "pan", x: p.x, y: p.y, t: e.timeStamp, vx: 0, vy: 0 }; cv.style.cursor = "grabbing"; return; }
    if (e.button !== 0) return;
    const h = hit(w.x, w.y), n = h.node;
    if (h.type === "in" || h.type === "out") {
      if (h.type === "in") {
        const ws = G.wires.filter((q) => q.b === n.id && q.i === h.index), q = ws[ws.length - 1];
        if (q) { G.checkpoint(); G.cut(q.id); drag = { type: "wire", a: q.a, o: q.o, picked: [q.b, q.i] }; }
        else drag = { type: "wire", b: n.id, i: h.index };
      } else drag = { type: "wire", a: n.id, o: h.index };
      Object.assign(drag, { x: w.x, y: w.y, k: 0, snap: null });
      drag.targets = targets(drag);
      cv.style.cursor = "crosshair";
    } else if (h.type === "lamp") { G.checkpoint(); n.preview = !n.preview; G.touch(); }
    else if (h.type === "widget") {
      if (n.kind === "button") { G.hold(n, "value", true); heat(n.id); drag = { type: "hold", node: n }; }      // true while it is held: no step to undo
      else if (n.kind === "swatch") pickColour(n);
      else if (n.kind === "pad" || n.kind === "knob" || h.part === "disc") { G.checkpoint(); drag = { type: "dial", node: n, changed: dial(n, w) }; if (drag.changed) heat(n.id); }
      else if (n.kind === "jump") jumpOn(n);                      // the canvas moves: nothing to undo
      else { G.checkpoint(); if (G.press(n, h.part)) heat(n.id); else G.drop(); }
    }
    else if (h.type === "opt") { G.checkpoint(); if (G.next(n, h.index)) heat(n.id); else G.drop(); }
    else if (h.type === "thumb" || h.type === "track") {
      if (!G.sel.has(n.id) || G.sel.size > 1) G.select([n.id]);
      G.checkpoint();
      drag = { type: "slide", node: n, off: h.type === "thumb" ? w.x - xOf(n, n.value) : 0, raw: n.value, x: w.x, changed: false };
      if (h.type === "track") { drag.raw = vAt(n, w.x); drag.changed = setSlider(n, drag.raw); }
      M.to(n, "press", 1, 140, { from: n.press || 0 });
    } else if (h.type === "node") {
      G.front(n.id);
      if (e.shiftKey) G.select([n.id], "add"); else if (e.ctrlKey || e.metaKey) G.select([n.id], "remove"); else if (!G.sel.has(n.id)) G.select([n.id]);
      drag = { type: "move", x: w.x, y: w.y, on: false, primary: n, plain: !e.shiftKey && !e.ctrlKey && !e.metaKey, start: new Map([...G.sel].map((id) => [id, { x: G.byId.get(id).x, y: G.byId.get(id).y }])) };
      if (!drag.start.has(n.id)) drag = null;
    } else if (h.type === "wire") G.pickWire(h.wire.id);
    else drag = { type: "box", x0: w.x, y0: w.y, x1: w.x, y1: w.y, on: false, mode: e.shiftKey ? "add" : e.ctrlKey || e.metaKey ? "remove" : "set", base: new Set(G.sel), had: G.sel.size > 0 || !!G.selWire };
    dirty = true; M.wake();
  }
  function move(e) {
    const p = at(e), w = world(p.x, p.y);
    ptr.x = p.x; ptr.y = p.y; ptr.in = true;
    if (!drag) { setHover(hit(w.x, w.y)); return; }
    if (drag.type === "pan") {
      const dt = Math.max(1, e.timeStamp - drag.t), dx = p.x - drag.x, dy = p.y - drag.y;
      cam.x += dx; cam.y += dy;
      drag.vx = mix(drag.vx, dx / dt, 0.45); drag.vy = mix(drag.vy, dy / dt, 0.45);
      drag.x = p.x; drag.y = p.y; drag.t = e.timeStamp;
    } else if (drag.type === "carry") {
      const n = drag.node;
      n.x = Math.round(w.x - n.w / 2); n.y = Math.round(w.y - n.h / 2);
    } else if (drag.type === "move") {
      const dx = w.x - drag.x, dy = w.y - drag.y;
      if (!drag.on) { if (Math.hypot(dx, dy) * cam.z < 3) return; drag.on = true; G.checkpoint(); }
      const sn = e.altKey ? ((guides = []), [0, 0]) : snapMove(dx, dy);
      for (const [id, o] of drag.start) { const n = G.byId.get(id); n.x = Math.round(o.x + dx + sn[0]); n.y = Math.round(o.y + dy + sn[1]); }
    } else if (drag.type === "box") {
      drag.x1 = w.x; drag.y1 = w.y;
      if (!drag.on && Math.hypot(drag.x1 - drag.x0, drag.y1 - drag.y0) * cam.z > 3) drag.on = true;
      if (drag.on) {
        const ids = new Set(drag.mode === "set" ? [] : drag.base);
        for (const id of inBox()) if (drag.mode === "remove") ids.delete(id); else ids.add(id);
        if (ids.size !== G.sel.size || [...ids].some((i) => !G.sel.has(i))) G.select([...ids]);
      }
    } else if (drag.type === "wire") { drag.x = w.x; drag.y = w.y; seek(w); }
    else if (drag.type === "dial") { if (dial(drag.node, w)) drag.changed = true; }
    else if (drag.type === "slide") {
      const n = drag.node, tr = track(n);
      if (e.shiftKey) { drag.raw = clamp(drag.raw + (w.x - drag.x) / tr.w * (n.max - n.min) * 0.1, n.min, n.max); drag.off = w.x - xOf(n, drag.raw); }
      else drag.raw = clamp(vAt(n, w.x - drag.off), n.min, n.max);
      drag.x = w.x;
      if (setSlider(n, drag.raw)) drag.changed = true;
    }
    dirty = true; M.wake();
  }
  /* An MD Slider or a Control Knob under the pointer (w, on the canvas): the place in the square; the angle round the
     knob, three quarters of a turn from lower left to lower right. True: its value changed. */
  function dial(n, w) {
    if (n.kind === "pad") { const a = G.hold(n, "px", round(clamp((w.x - n.x - 8) / (n.w - 16), 0, 1), 2)), b = G.hold(n, "py", round(clamp(1 - (w.y - n.y - 8) / 80, 0, 1), 2)); return a || b; }
    if (n.kind === "wheel") {                  // a Colour Wheel: the hue by the angle, the saturation by how far out
      const dx = w.x - n.x - WHEEL.cx, dy = w.y - n.y - WHEEL.cy, a = G.hold(n, "hue", round((Math.atan2(dy, dx) / (2 * Math.PI) + 1) % 1, 3)), b = G.hold(n, "sat", round(clamp(Math.hypot(dx, dy) / WHEEL.r, 0, 1), 2));
      return a || b;
    }
    const turn = 2 * Math.PI, t = (((Math.atan2(w.y - n.y - 34, w.x - n.x - n.w / 2) - 0.375 * turn) % turn) + turn) % turn, f = t > 0.75 * turn ? (t > 0.875 * turn ? 0 : 1) : t / (0.75 * turn);
    return G.hold(n, "value", round(n.min + f * (n.max - n.min), 2));
  }
  function up(e) {
    if (!drag || drag.type === "carry") return;
    const d = drag;
    drag = null;
    cv.style.cursor = "";
    if (d.type === "pan") {
      if (e.timeStamp - d.t < 50 && Math.hypot(d.vx, d.vy) > 0.3 && !M.still) glide = { vx: clamp(d.vx, -4, 4), vy: clamp(d.vy, -4, 4) };
    } else if (d.type === "move") {
      for (const w of G.wires) w.straight = false;
      guides = [];
      if (!d.on && d.plain && G.sel.size > 1) G.select([d.primary.id]);
    } else if (d.type === "box") {
      if (!d.on && d.mode === "set" && d.had) G.select([]);
    } else if (d.type === "hold") { G.hold(d.node, "value", false); }
    else if (d.type === "dial") { if (!d.changed) G.drop(); }
    else if (d.type === "slide") {
      if (!d.changed) G.drop();
      M.to(d.node, "press", 0, 260);
    } else if (d.type === "wire") {
      if (d.snap) {
        warm({ type: d.snap.side ? "out" : "in", node: d.snap.node, index: d.snap.index }, 0);
        const a = d.a !== undefined ? d.a : d.snap.node.id, o = d.a !== undefined ? d.o : d.snap.index, b = d.a !== undefined ? d.snap.node.id : d.b, i = d.a !== undefined ? d.snap.index : d.i;
        const back = d.picked && d.picked[0] === b && d.picked[1] === i;
        if (!d.picked) G.checkpoint();
        const w = G.connect(a, o, b, i, e.shiftKey);
        if (!w || back) G.drop();
        if (w && !back) pulse(w);
      } else if (!d.picked) {
        const wp = world(ptr.x, ptr.y), h = hit(wp.x, wp.y);
        C.pend = d;
        if (h.type && h.type !== "wire") C.dropPend();           // over a node that cannot take it (a loop, no such side): it goes back
        else if (C.onSearch) C.onSearch(ptr.x, ptr.y, "");      // over nothing: which node should it go to?
      }
    }
    setHover(hit(world(ptr.x, ptr.y).x, world(ptr.x, ptr.y).y));
    dirty = true; M.wake();
  }
  function wheel(e) {
    e.preventDefault();
    const p = at(e), unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? ch : 1, dx = e.deltaX * unit, dy = e.deltaY * unit;
    if (e.timeStamp - wheelT > 260) wheelMouse = !e.ctrlKey && dx === 0 && Math.abs(dy) >= 48;     // a wheel's notch, or two fingers on a pad
    wheelT = e.timeStamp;
    glide = null; M.stop(cam); C.auto = false;
    if (editing) commitEdit();
    if (C.onTip) C.onTip(null);
    if (e.ctrlKey) zoomTo(p.x, p.y, cam.z * Math.exp(clamp(-dy * 0.012, -0.25, 0.25)));           // a pinch follows the fingers
    else if (wheelMouse) {
      let g = (zoomGoal === null ? Math.log(cam.z) : zoomGoal) - Math.sign(dy) * Math.min(1.5, Math.abs(dy) / 100) * 0.2;
      if (Math.abs(g) < 0.06) g = 0;           // 100 % holds a little
      zoomGoal = clamp(g, Math.log(ZMIN), Math.log(ZMAX)); zoomAt = [p.x, p.y];
    } else { cam.x -= dx; cam.y -= dy; }
    dirty = true; M.wake();
  }

  /* ---------- typing a value ---------- */
  let picker = null;                           // the browser's own colour picker, for a Colour Swatch
  function pickColour(n) {
    if (!picker) {
      picker = document.createElement("input"); picker.type = "color";
      picker.style.cssText = "position:fixed;width:1px;height:1px;opacity:0;pointer-events:none";
      document.body.appendChild(picker);
      picker.addEventListener("input", () => {
        const q = picker.node;
        if (!q || G.byId.get(q.id) !== q || picker.value === q.colour) return;
        if (!picker.stepped) { G.checkpoint(); picker.stepped = true; }                    // one step to undo a pick, however long it is dragged
        if (G.hold(q, "colour", picker.value)) heat(q.id);
      });
    }
    const p = C.toScreen(n.x, n.y + n.h);
    picker.node = n; picker.stepped = false; picker.value = n.colour;
    picker.style.left = p.x + "px"; picker.style.top = p.y + "px";
    picker.click();
  }
  const EDITS = { scribble: 1, trigger: 1, recorder: 1, calendar: 1 };       // double-click: what is typed (the text, the interval, the limit, the date)
  function openEdit(n) {
    const sl = n.kind === "slider", p = C.toScreen(n.x, n.y);
    editing = { n };
    edit.value = sl ? n.value.toFixed(n.dec) : n.kind === "field" || n.kind === "knob" ? String(n.value) : n.kind === "list" || n.kind === "scribble" ? (n.text || "").split("\n").join("; ") :
      n.kind === "trigger" ? String(n.interval) : n.kind === "recorder" ? String(n.limit) : n.kind === "calendar" ? n.date || "" : n.textKey ? (n[n.textKey] || "").split("\n").join("; ") : n.text || "";
    Object.assign(edit.style, { left: p.x - ox + "px", top: p.y - oy + "px", width: (sl ? n.vw : n.w) * cam.z + "px", height: n.h * cam.z + "px", fontSize: 11 * cam.z + "px", textAlign: sl ? "right" : "left" });
    edit.hidden = false; edit.focus({ preventScroll: true }); edit.select();
  }
  function commitEdit(cancel) {
    const e = editing;
    if (!e) return;
    editing = null; edit.hidden = true;
    if (cancel) return;
    const n = e.n;
    if (n.kind === "slider") {
      const v = parseFloat(edit.value.replace(",", "."));
      if (!isFinite(v) || v === n.value) return;
      G.checkpoint();
      n.min = Math.min(n.min, v); n.max = Math.max(n.max, v); n.value = round(v, n.dec);       // a value past the end moves the end
      G.touch(); heat(n.id);
    } else if (n.kind === "knob") {
      const v = parseFloat(edit.value.replace(",", "."));
      if (isFinite(v) && v !== n.value) { G.checkpoint(); n.min = Math.min(n.min, v); n.max = Math.max(n.max, v); G.hold(n, "value", v); heat(n.id); }      // a number past an end moves the end
    } else if (n.kind === "field") {
      const v = parseFloat(edit.value.replace(",", "."));
      if (isFinite(v) && v !== n.value) { G.checkpoint(); G.hold(n, "value", v); heat(n.id); }
    } else if (n.kind === "trigger" || n.kind === "recorder") {      // a Trigger's interval (ms, at least 20), a Recorder's limit (items)
      const v = Math.round(parseFloat(edit.value.replace(",", "."))), key = n.kind === "trigger" ? "interval" : "limit";
      if (isFinite(v) && v >= (key === "interval" ? 20 : 1) && v !== n[key]) { G.checkpoint(); n.due = 0; G.hold(n, key, v); heat(n.id); }
    } else if (n.kind === "calendar") {                                // a date typed: 2026-11-28
      const t = edit.value.trim(), d = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t), day = d ? d[1] + "-" + d[2].padStart(2, "0") + "-" + d[3].padStart(2, "0") : null;
      if (day && !isNaN(new Date(day + "T00:00:00")) && new Date(day + "T00:00:00").getDate() === +d[3] && day !== n.date) { G.checkpoint(); n.shown = null; G.hold(n, "date", day); heat(n.id); }
    } else {
      const t = n.kind === "list" || n.kind === "scribble" ? edit.value.split(";").map((l) => l.trim()).filter(Boolean).join("\n") : edit.value;      // a list's items, a Scribble's lines: one line, a ; between them
      const key = n.textKey || "text", own = n.textKey === "text" ? edit.value.split(";").map((l) => l.trim()).filter(Boolean).join("\n") : n.textKey ? edit.value.trim() : t;      // Path Mapper's mappings: one line, a ; between them
      if (own !== (n[key] || "")) { G.checkpoint(); G.hold(n, key, own); }
    }
  }

  /* ---------- what the app asks of it ---------- */
  C.invalidate = () => { dirty = true; M.wake(); };
  /* The whole definition as a picture (07): every node at 100 %, k device px a px, on the page's ground.
     Drawn again on a canvas of its own; the canvas on the page is left as it is. */
  C.capture = (k, bg) => {
    if (!G.nodes.length) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of G.nodes) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x + n.w); y1 = Math.max(y1, n.y + n.h); }
    const pad = 48, lim = 8192;
    k = Math.min(k || 2, lim / (x1 - x0 + 2 * pad), lim / (y1 - y0 + 2 * pad));
    const keep = { cv, ctx, dpr, cw, ch, ox, oy, x: cam.x, y: cam.y, z: cam.z, ms: C.ms, hover, guides };
    const out = document.createElement("canvas");
    try {
      cw = x1 - x0 + 2 * pad; ch = y1 - y0 + 2 * pad; ox = 0; oy = 0; dpr = k;
      out.width = Math.round(cw * k); out.height = Math.round(ch * k);
      cv = out; ctx = out.getContext("2d");
      cam.x = pad - x0; cam.y = pad - y0; cam.z = 1; hover = { type: null }; guides = [];
      draw();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = "destination-over"; ctx.globalAlpha = 1;
      ctx.fillStyle = bg || "#000"; ctx.fillRect(0, 0, out.width, out.height);
      ctx.globalCompositeOperation = "source-over";
    } finally {
      cv = keep.cv; ctx = keep.ctx; dpr = keep.dpr; cw = keep.cw; ch = keep.ch; ox = keep.ox; oy = keep.oy;
      cam.x = keep.x; cam.y = keep.y; cam.z = keep.z; hover = keep.hover; guides = keep.guides;
      draw(); C.ms = keep.ms;
    }
    return out;
  };
  /* The canvas is as large as the stage; its pane is the part that shows. bw, bh: the canvas in device px as
     the browser paints it (app.js asks a ResizeObserver), so a hairline is one px at 125 % and 150 % too. */
  C.resize = (bw, bh) => {
    const r = cv.getBoundingClientRect(), p = cv.parentElement.getBoundingClientRect();
    dpr = window.devicePixelRatio || 1;
    if (bw) exact = true;
    const w = bw || (exact ? cv.width : Math.max(1, Math.round(r.width * dpr))), h = bh || (exact ? cv.height : Math.max(1, Math.round(r.height * dpr)));
    const nx = p.left - r.left, ny = p.top - r.top, nw = Math.max(1, p.width), nh = Math.max(1, p.height);
    const sized = cv.width !== w || cv.height !== h, moved = nx !== ox || ny !== oy || nw !== cw || nh !== ch;
    if (sized) { cv.width = w; cv.height = h; }
    ox = nx; oy = ny; cw = nw; ch = nh;
    if (sized || moved) { draw(); dirty = false; }
  };
  C.fit = (animate, sel) => {
    const ns = sel && G.sel.size ? G.nodes.filter((n) => G.sel.has(n.id)) : G.nodes;
    if (!ns.length) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of ns) { x0 = Math.min(x0, n.x - 16); y0 = Math.min(y0, n.y - 30); x1 = Math.max(x1, n.x + n.w + 16); y1 = Math.max(y1, n.y + n.h + 20); }
    const top = 20, bottom = 120, side = 20;
    const z = clamp(Math.min((cw - 2 * side) / (x1 - x0), (ch - top - bottom) / (y1 - y0)), ZMIN, 1);
    const x = Math.round(ox + (cw - (x1 - x0) * z) / 2 - x0 * z), y = Math.round(oy + top + (ch - top - bottom - (y1 - y0) * z) / 2 - y0 * z);
    halt(); C.auto = true;
    const o = { ease: M.easeInOut, done: () => C.onZoom && C.onZoom(cam.z) };
    M.to(cam, "x", x, animate ? 420 : 0, o); M.to(cam, "y", y, animate ? 420 : 0, o); M.to(cam, "z", z, animate ? 420 : 0, o);
    dirty = true;
    if (C.onZoom) C.onZoom(z);
  };
  C.enter = () => {                            // the nodes rise in from the left, then the wires draw themselves
    const ns = G.nodes.slice().sort((a, b) => a.x - b.x || a.y - b.y), at_ = new Map();
    M.to(C, "ground", 1, 700, { from: 0 });
    const gap = Math.min(60, 420 / ns.length);                       // 8 nodes or 800: it is all there in under a second and a half
    ns.forEach((n, i) => { const d = 240 + i * gap; at_.set(n.id, d); appear(n, 520, d); });
    for (const w of G.wires) M.to(w, "a_", 1, 560, { from: 0, delay: Math.max(at_.get(w.a) || 0, at_.get(w.b) || 0) + 260, ease: M.easeOut });
  };
  /* a node from the palette: it comes to the pointer and is put down with a click */
  C.place = (row, o) => {
    G.checkpoint();
    const w = ptr.in ? world(ptr.x, ptr.y) : world(ox + cw / 2, oy + ch / 2);
    const n = G.add(row, w.x, w.y, o);
    n.x = Math.round(w.x - n.w / 2); n.y = Math.round(w.y - n.h / 2);
    appear(n, 240);
    G.select([n.id]);
    drag = { type: "carry", node: n };
    cv.focus({ preventScroll: true });
    C.invalidate();
    return n;
  };
  /* a node from the search: where the search was opened, wired to the wire that was let go there */
  C.addAt = (row, x, y, o) => {
    const w = world(x, y), pend = C.pend;
    C.pend = null;
    G.checkpoint();
    const n = G.add(row, w.x, w.y, o);
    let made = null;
    if (pend && pend.a !== undefined && n.iy.length) { n.x = Math.round(pend.x); n.y = Math.round(pend.y - n.iy[0]); made = G.connect(pend.a, pend.o, n.id, 0); }
    else if (pend && pend.b !== undefined && n.oy.length) { n.x = Math.round(pend.x - n.w); n.y = Math.round(pend.y - n.oy[0]); made = G.connect(n.id, 0, pend.b, pend.i); }
    else { n.x = Math.round(w.x - n.w / 2); n.y = Math.round(w.y - n.h / 2); }
    appear(n, 240);
    if (made) pulse(made);
    G.select([n.id]);
    C.invalidate();
    return n;
  };
  C.dropPend = () => {                         // the search was closed: the wire goes back
    const p = C.pend;
    if (!p) return;
    M.to(p, "r", 0, 200, { from: 1, ease: M.easeInOut, done: () => { if (C.pend === p) C.pend = null; C.invalidate(); } });
  };
  C.cancel = () => {                           // Esc
    if (editing) { commitEdit(true); return true; }
    if (drag && drag.type === "carry") { const n = drag.node; drag = null; vanish([n], []); G.remove([n.id]); G.drop(); return true; }
    if (drag && drag.type === "wire") { const d = drag; drag = null; cv.style.cursor = ""; if (d.picked) G.undo(); else { C.pend = d; C.dropPend(); } C.invalidate(); return true; }
    if (C.pend) { C.dropPend(); return true; }
    if (G.sel.size || G.selWire) { G.select([]); return true; }
    return false;
  };
  C.deleteSel = () => {
    if (G.selWire) { const w = G.wires.find((q) => q.id === G.selWire); G.checkpoint(); if (w) vanish([], [w]); G.cut(G.selWire); return; }
    if (!G.sel.size) return;
    G.checkpoint();
    const ids = new Set(G.sel);
    vanish(G.nodes.filter((n) => ids.has(n.id)), G.wires.filter((w) => ids.has(w.a) || ids.has(w.b)));
    G.remove([...ids]);
    G.select([]);
  };
  C.duplicate = () => { G.copy(); for (const n of G.paste(24, 24)) appear(n, 240); };
  C.paste = () => { for (const n of G.paste(24, 24)) appear(n, 240); };
  C.selectAll = () => G.select(G.nodes.map((n) => n.id));
  C.preview = () => {
    const ns = G.nodes.filter((n) => G.sel.has(n.id) && n.preview !== undefined);
    if (!ns.length) return;
    G.checkpoint();
    const on = !ns.every((n) => n.preview);
    for (const n of ns) n.preview = on;
    G.touch();
  };
  C.nudge = (dx, dy, big) => {
    const ns = G.nodes.filter((n) => G.sel.has(n.id));
    if (!ns.length) return false;
    if (ns.length === 1 && ns[0].kind === "slider" && dx) {
      const n = ns[0];
      G.checkpoint();
      if (!setSlider(n, n.value + dx * Math.pow(10, -n.dec) * (big ? 10 : 1))) G.drop();
      return true;
    }
    G.checkpoint();
    for (const n of ns) { n.x += dx * (big ? 10 : 1); n.y += dy * (big ? 10 : 1); }
    C.invalidate();
    return true;
  };
  C.zoomBy = (k) => { zoomGoal = clamp(Math.log(cam.z) + k, Math.log(ZMIN), Math.log(ZMAX)); if (Math.abs(zoomGoal) < 0.06) zoomGoal = 0; zoomAt = [ox + cw / 2, oy + ch / 2]; M.wake(); };
  C.pointer = () => ({ x: ptr.x, y: ptr.y, in: ptr.in });
  C.busy = () => !!drag;
  C.size = () => ({ w: cw, h: ch, x: ox, y: oy });       // the pane, and where it starts on the canvas
  /* for the look sheets: a state to photograph */
  C.pose = (what) => {
    const by = (name) => G.nodes.find((n) => n.name === name);
    if (what === "wire") {
      const a = by("Filter"), b = by("Param Viewer");
      drag = { type: "wire", a: a.id, o: 0, x: b.x - 4, y: b.y + 30, k: 1, snap: null, sx: b.x, sy: b.y + b.iy[0] };
      drag.targets = targets(drag);
      drag.snap = drag.targets.find((t) => t.node === b);
      hot.set(b.id + ":0:0", { v: 1 });
    } else if (what === "box") { drag = { type: "box", x0: 280, y0: 70, x1: 600, y1: 290, on: true, mode: "set", base: new Set() }; G.select(inBox()); }
    else if (what === "slide") { const n = by("Longer than"); n.press = 1; G.select([n.id]); }
    else if (what === "opt") hover = { type: "opt", node: by("Extrude By"), index: 1 };
    C.invalidate();
  };

  C.init = (canvas, input) => {
    cv = canvas; edit = input; ctx = cv.getContext("2d");
    cv.addEventListener("pointerdown", down);
    cv.addEventListener("pointermove", move);
    cv.addEventListener("pointerup", up);
    cv.addEventListener("pointercancel", up);
    cv.addEventListener("pointerleave", () => { ptr.in = false; if (!drag) setHover({ type: null }); });
    cv.addEventListener("wheel", wheel, { passive: false });
    cv.addEventListener("contextmenu", (e) => e.preventDefault());
    cv.addEventListener("dblclick", (e) => {
      const p = at(e), h = hit(world(p.x, p.y).x, world(p.x, p.y).y);
      if (h.node && (h.node.kind === "slider" || h.node.kind === "panel" || h.node.kind === "field" || h.node.kind === "knob" || h.node.kind === "list" || EDITS[h.node.kind] || h.node.textKey)) openEdit(h.node);
      else if (h.node && C.onRun && C.onRun(h.node)) return;            // an Output node: made (app.js Out)
      else if (!h.type && C.onSearch) C.onSearch(p.x, p.y, "");
    });
    edit.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") commitEdit(); else if (e.key === "Escape") commitEdit(true); });
    edit.addEventListener("blur", () => commitEdit());
    G.on("solved", () => { layoutAll(); dirty = true; M.wake(); });
    G.on("restored", () => { for (const n of G.nodes) n.sl = G.sel.has(n.id) ? 1 : 0; });
    G.on("select", () => { for (const n of G.nodes) { const t = G.sel.has(n.id) ? 1 : 0; if ((n.slTo || 0) !== t) { n.slTo = t; M.to(n, "sl", t, t ? 140 : 200, t ? { ease: M.easeOut } : null); } } dirty = true; M.wake(); });
    layoutAll();
    M.system((t, dt, moved) => {
      let busy = false;
      if (zoomGoal !== null) {
        const next = M.follow(Math.log(cam.z), zoomGoal, dt, 55);
        if (Math.abs(next - zoomGoal) < 0.002) { zoomTo(zoomAt[0], zoomAt[1], Math.exp(zoomGoal)); zoomGoal = null; } else { zoomTo(zoomAt[0], zoomAt[1], Math.exp(next)); busy = true; }
      }
      if (glide) {
        cam.x += glide.vx * dt; cam.y += glide.vy * dt;
        const k = Math.exp(-dt / 110);
        glide.vx *= k; glide.vy *= k;
        if (Math.hypot(glide.vx, glide.vy) < 0.02) glide = null; else busy = true;
        dirty = true;
      }
      if (dirty || moved) { draw(); dirty = false; }
      return busy;
    });
  };
  C.relayout = () => { widths.clear(); fits.clear(); layoutAll(); C.invalidate(); };
})();
