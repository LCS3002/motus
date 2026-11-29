/* motus · Nodes prototype: the page around the canvas and the view. The bar, the layouts (split, over
   the view, the view alone: Tab), Grasshopper's tabs as text with their panels as a sheet, the search
   (double-click), the selected node's readout, the clock, the status line, the keys. */
(function () {
  "use strict";
  const M = window.M, G = window.Graph, V = window.View, C = window.Canvas, D = G.D;
  const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const q = new URLSearchParams(location.search), body = document.body, stage = $("#stage"), fmt = G.fmt;
  let mode = "split", layoutMode = "split", over = "nodes";

  /* ---------- a row of choices: the rule slides under the chosen one ---------- */
  function thumb(seg, sel) {
    const on = seg.querySelector(sel || '[aria-selected="true"]'), t = seg.querySelector(".seg-thumb, .tab-thumb");
    if (!t) return;
    if (!on) { t.style.opacity = 0; return; }
    t.style.opacity = 1; t.style.width = on.offsetWidth + "px"; t.style.transform = "translateX(" + on.offsetLeft + "px)";
  }
  function choose(seg, attr, value) {
    for (const b of seg.querySelectorAll("button")) b.setAttribute("aria-selected", b.dataset[attr] === value);
    thumb(seg);
  }

  /* ---------- the layouts ---------- */
  function setMode(m) {
    if (m !== "view") layoutMode = m;
    mode = m; body.dataset.mode = m;
    choose($("#modes"), "mode", m);
    closeSheet(); closeSearch();
    if (m === "view") { C.cancel(); over = "view"; }
    M.to(C, "ground", m === "over" ? 0 : 1, 340);                     // over the drawing, its own crosses are the ground
    showTip(null);
  }
  $("#modes").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) setMode(b.dataset.mode); });
  $("#vseg").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) setView(b.dataset.view); });
  const opts = () => { for (const b of $("#vopts").children) b.setAttribute("aria-pressed", String(!!(b.dataset.opt === "cameras" ? V.cameras : V.cause))); };
  $("#vopts").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.opt === "cameras") V.setCameras(!V.cameras); else V.setCause(!V.cause); opts(); });
  addEventListener("keyup", opts);                                  // C switches the cause in the view itself
  setTimeout(opts, 0);
  function setView(name) { choose($("#vseg"), "view", name); V.fit(name, true); }
  $("#nodePane").addEventListener("pointerenter", () => { over = "nodes"; });
  $("#viewPane").addEventListener("pointerenter", () => { over = "view"; });

  const divider = $("#divider");
  divider.addEventListener("pointerdown", (e) => {
    try { divider.setPointerCapture(e.pointerId); } catch (err) { /* gone */ }
    stage.classList.add("drag");
    const mv = (ev) => stage.style.setProperty("--split", (M.clamp(ev.clientX / innerWidth, 0.26, 0.78) * 100).toFixed(2) + "%");
    const end = () => { stage.classList.remove("drag"); divider.removeEventListener("pointermove", mv); divider.removeEventListener("pointerup", end); divider.removeEventListener("pointercancel", end); };
    divider.addEventListener("pointermove", mv); divider.addEventListener("pointerup", end); divider.addEventListener("pointercancel", end);
  });
  divider.addEventListener("dblclick", () => stage.style.removeProperty("--split"));

  /* ---------- the palette: tabs, a tab's panels as a sheet ---------- */
  const tabs = $("#tabs"), sheet = $("#sheet");
  let sheetTab = "", sheetT = 0;
  tabs.innerHTML = G.TABS.map((t, i) => '<button data-tab="' + t + '" style="--i:' + i + '" aria-expanded="false">' + t + "</button>").join("") +
    '<span class="hint label" style="--i:12">Double-click the canvas: search</span><i class="tab-thumb"></i>';
  tabs.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) (sheetTab === b.dataset.tab ? closeSheet() : openSheet(b.dataset.tab)); });
  function ports(r) { const k = C.full ? 1 : 0; return (r.i.map((p) => p[k]).join(", ") || "none") + " → " + (r.o.map((p) => p[k]).join(", ") || "none"); }
  function openSheet(tab) {
    closeSearch();
    clearTimeout(sheetT);
    const panels = G.panels(tab), all = panels.reduce((a, p) => a + p.rows.length, 0), kept = panels.reduce((a, p) => a + p.rows.filter(G.carried).length, 0);
    sheetTab = tab;
    for (const b of tabs.querySelectorAll("button")) b.setAttribute("aria-expanded", b.dataset.tab === tab);
    thumb(tabs, '[aria-expanded="true"]');
    const base = "<b>" + esc(tab) + "</b> " + all + " nodes" + (kept < all ? ", " + kept + " carried" : "") + ". Click one: it comes to the pointer.";
    sheet.innerHTML = '<div class="cols">' + panels.map((p, i) =>
      '<div class="col" style="--i:' + i + '"><h6>' + esc(p.name) + "<i>" + p.rows.length + '</i></h6><div class="list">' +
      p.rows.map((r) => '<button class="it' + (r.b ? " b" : "") + (G.carried(r) ? "" : " soon") + '" data-x="' + r.x + '">' + esc(r.n) + "</button>").join("") + "</div></div>").join("") +
      '</div><div class="foot"><span id="sheetInfo">' + base + '</span><span class="legend">white: the basic ones · grey: the rest · faint: not carried</span></div>';
    sheet.dataset.base = base;
    sheet.hidden = false; sheet.classList.remove("out");
  }
  function closeSheet() {
    if (!sheetTab) return;
    sheetTab = "";
    for (const b of tabs.querySelectorAll("button")) b.setAttribute("aria-expanded", "false");
    thumb(tabs, '[aria-expanded="true"]');
    sheet.classList.add("out");
    sheetT = setTimeout(() => { sheet.hidden = true; sheet.classList.remove("out"); }, 160);
  }
  sheet.addEventListener("pointerover", (e) => {
    const b = e.target.closest(".it"), info = $("#sheetInfo");
    if (!info) return;
    if (!b) { info.innerHTML = sheet.dataset.base; return; }
    const r = G.CAT[+b.dataset.x];
    info.innerHTML = "<b>" + esc(r.n) + "</b> " + esc(r.k) + " · " + esc(ports(r)) + (r.d ? " · " + esc(r.d) : "") + " · " + esc(G.STATUS[r.s] || r.s) + (G.isLive(r) ? " · computes here" : "");
  });
  sheet.addEventListener("click", (e) => {
    const b = e.target.closest(".it");
    if (!b || b.classList.contains("soon")) return;
    closeSheet();
    C.place(G.CAT[+b.dataset.x]);
  });

  /* ---------- the search ---------- */
  const search = $("#search"), sin = $("#searchIn"), hitsEl = $("#hits");
  let hits = [], hi = 0, sat = null, searchT = 0;
  function openSearch(x, y, first) {
    closeSheet();
    clearTimeout(searchT);
    const size = C.size();
    sat = { x, y };
    search.hidden = false; search.classList.remove("out");
    search.style.left = Math.round(M.clamp(x - size.x + 4, 8, Math.max(8, size.w - 350))) + "px";
    search.style.top = Math.round(M.clamp(y - size.y + 4, 8, Math.max(8, size.h - 280))) + "px";
    sin.value = first || "";
    sin.focus();
    rank();
  }
  function closeSearch(keep) {
    if (search.hidden || search.classList.contains("out")) return;
    search.classList.add("out");
    searchT = setTimeout(() => { search.hidden = true; search.classList.remove("out"); }, 140);
    if (!keep) C.dropPend();
    $("#cv").focus({ preventScroll: true });
  }
  function score(r, s) {
    const n = r.n.toLowerCase(), k = (r.k || "").toLowerCase();
    let v = 0;
    if (n === s) v = 1000; else if (k === s) v = 900;
    else if (n.startsWith(s)) v = 800 - n.length;
    else if (n.split(/[\s|]+/).some((w) => w.startsWith(s))) v = 620 - n.length;
    else if (k.startsWith(s)) v = 560 - k.length;
    else if (n.includes(s)) v = 420 - n.indexOf(s);
    else { let j = 0; for (const c of n) if (c === s[j]) j++; if (j === s.length && s.length > 2) v = 160 - n.length; }
    if (!v) return 0;
    return v + (r.t === "motus" ? 60 : 0) + (r.b ? 30 : 0) + (r.s === "w1" ? 40 : r.s === "w2" ? 20 : r.s === "later" ? 8 : G.carried(r) ? 0 : -400) + (G.isLive(r) ? 25 : 0);
  }
  function rank() {
    const s = sin.value.trim(), ql = s.toLowerCase(), slider = G.ROW.get("Params/Number Slider"), panel = G.ROW.get("Params/Panel");
    const range = s.match(/^(-?\d+(?:\.\d+)?)\s*<\s*(-?\d+(?:\.\d+)?)\s*<\s*(-?\d+(?:\.\d+)?)$/), dec = (t) => (t.split(".")[1] || "").length;
    hits = []; hi = 0;
    if (range) hits.push({ row: slider, sub: range[1] + " < " + range[2] + " < " + range[3], o: { min: +range[1], max: +range[3], value: +range[2], dec: Math.max(dec(range[1]), dec(range[2]), dec(range[3])) } });
    else if (/^-?\d+(\.\d+)?$/.test(s)) {
      const v = parseFloat(s), top = Math.abs(v) <= 10 ? 10 : Math.pow(10, Math.ceil(Math.log10(Math.abs(v))));
      hits.push({ row: slider, sub: (v < 0 ? -top : 0) + " < " + s + " < " + top, o: { min: v < 0 ? -top : 0, max: top, value: v, dec: dec(s) } });
    } else if (s[0] === '"' || s.startsWith("//")) { const t = s.replace(/^("|\/\/\s*)/, "").replace(/"$/, ""); hits.push({ row: panel, sub: "“" + t + "”", o: { text: t } }); }
    else if (ql) hits = G.CAT.map((r) => ({ row: r, v: score(r, ql) })).filter((h) => h.v > 0).sort((a, b) => b.v - a.v).slice(0, 9);
    else hits = ["motus/Pass", "motus/Filter", "motus/Extrude By", "Transform/Rotate", "motus/Time Trim", "motus/Colour By", "motus/Clock", "Params/Number Slider", "Params/Panel", "Params/Param Viewer"].map((k) => ({ row: G.ROW.get(k) })).filter((h) => h.row);
    hitsEl.innerHTML = hits.length ? hits.map((h, i) =>
      '<div class="hit' + (i === hi ? " on" : "") + (G.carried(h.row) ? "" : " soon") + '" data-i="' + i + '"><span>' + esc(h.row.n) + "</span><small>" + esc(h.sub || h.row.k || "") + "</small><em>" +
      esc(G.carried(h.row) ? h.row.t + " › " + h.row.p : G.STATUS[h.row.s] || "not carried") + "</em></div>").join("")
      : '<div class="none">Nothing called that in ' + fmt(G.CAT.length) + " nodes</div>";
  }
  function point(i) {
    if (!hits.length) return;
    hi = (i + hits.length) % hits.length;
    [...hitsEl.children].forEach((el, j) => el.classList.toggle("on", j === hi));
  }
  function take(i) {
    const h = hits[i];
    if (!h || !G.carried(h.row)) return;
    closeSearch(true);
    C.addAt(h.row, sat.x, sat.y, h.o);
  }
  sin.addEventListener("input", rank);
  sin.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "ArrowDown") { e.preventDefault(); point(hi + 1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); point(hi - 1); }
    else if (e.key === "Enter") { e.preventDefault(); take(hi); }
    else if (e.key === "Escape") { e.preventDefault(); closeSearch(); }
    else if (e.key === "Tab") e.preventDefault();
  });
  hitsEl.addEventListener("pointermove", (e) => { const el = e.target.closest(".hit"); if (el && +el.dataset.i !== hi) point(+el.dataset.i); });
  hitsEl.addEventListener("click", (e) => { const el = e.target.closest(".hit"); if (el) take(+el.dataset.i); });
  C.onSearch = openSearch;
  C.onDown = () => { closeSearch(); closeSheet(); };
  document.addEventListener("pointerdown", (e) => {
    if (!e.target.closest("#search, #cv")) closeSearch();
    if (!e.target.closest("#sheet, #tabs, #cv")) closeSheet();
    showTip(null);
  }, true);

  /* ---------- the selected node, read out ---------- */
  const readoutEl = $("#readout");
  const KEYS = "<b>Double-click</b> search · <b>drag a grip</b> a wire · <b>right-drag</b> pan · <b>F</b> frame · <b>Tab</b> the view alone · <b>Space</b> the clock";
  function readout(fresh) {
    const ids = [...G.sel];
    let h;
    if (ids.length === 1 && G.byId.get(ids[0])) {
      const n = G.byId.get(ids[0]), r = n.row;
      h = '<div class="head">' + esc(n.name) + " <span>" + esc(n.name !== r.n ? r.n + " · " : "") + esc(r.t + " › " + r.p) + (n.live ? "" : " · carries nothing yet") + "</span></div>";
      if (r.d) h += '<div class="desc">' + esc(r.d) + "</div>";
      h += "<table>";
      if (n.kind === "slider") h += '<tr><td class="io">value</td><td class="k"><span class="v" data-act="slide">' + n.value.toFixed(n.dec) + '</span></td><td class="n">' + n.min + " to " + n.max + "</td></tr>";
      const cell = (p) => (C.full ? '<td class="k">' + esc(p.n || "Data") + "</td>" : '<td class="k">' + esc(p.k) + '</td><td class="n">' + esc(p.n) + "</td>");
      let picks = false;
      n.ins.forEach((p, i) => {
        const src = G.source(n.id, i), from = src && G.byId.get(src.a);
        let v = "";
        if (p.expr) v += '<span class="v pick" data-act="next" data-i="' + i + '">' + esc(p.expr) + "</span> ";
        if (p.picks) v += '<span class="v pick" data-act="next" data-i="' + i + '">' + esc(p.value) + "</span> ";
        else if (p.fixed) v += esc(p.value) + " ";
        else if (!from && typeof p.value === "number") v += (p.expr ? "x = " : "") + '<span class="v" data-act="num" data-i="' + i + '">' + p.value.toFixed(1) + "</span> ";
        if (from) v += '<span class="from">' + (p.expr ? "x " : "") + "← " + esc(from.name) + (from.kind === "comp" ? " · " + esc(C.full ? from.outs[src.o].n : from.outs[src.o].k) : "") + "</span> <span class=\"n\">" + esc(G.describe(G.value(src.a, src.o))) + "</span>";
        if (p.canDeg) v += '<span class="mark' + (p.deg ? " on" : "") + '" data-act="next" data-i="' + i + '">' + (p.deg ? "deg" : "rad") + "</span>";
        if (p.exprs || (p.picks && !p.menu)) picks = true;
        h += '<tr><td class="io">in</td>' + cell(p) + "<td>" + v + "</td></tr>";
      });
      n.outs.forEach((p, i) => { h += '<tr><td class="io">out</td>' + cell(p) + "<td>" + esc(n.live ? G.describe(G.value(n.id, i)) : "nothing") + "</td></tr>"; });
      h += "</table>";
      if (picks) h += '<div class="keys" style="margin-top:4px"><b>Click</b> what is dotted under: another datum of the paths, here or on the node</div>';
      if (n.preview !== undefined) h += '<div class="keys" style="margin-top:4px"><b>Ctrl+Q</b> ' + (n.preview ? "drawn in the view" : "not drawn in the view") + "</div>";
    } else if (ids.length > 1) h = '<div class="head">' + ids.length + " nodes <span>selected</span></div><div class=\"keys\"><b>Ctrl+G</b> group · <b>Ctrl+D</b> duplicate · <b>Del</b> delete · <b>arrows</b> move · <b>Alt</b> while dragging: no snap</div>";
    else if (G.selWire) {
      const w = G.wires.find((x) => x.id === G.selWire), a = w && G.byId.get(w.a), b = w && G.byId.get(w.b);
      h = w && a && b ? '<div class="head">Wire <span>' + esc(a.name) + " → " + esc(b.name) + '</span></div><div class="desc">' + esc(G.describe(G.value(w.a, w.o))) + '</div><div class="keys"><b>Del</b> cut it · drag its end off the grip to move it</div>' : "";
    } else h = '<div class="keys">' + KEYS + "</div>";
    readoutEl.innerHTML = h;
    if (fresh) { readoutEl.classList.remove("fresh"); void readoutEl.offsetWidth; readoutEl.classList.add("fresh"); }
  }
  readoutEl.addEventListener("click", (e) => {
    const el = e.target.closest("[data-act]"), n = G.byId.get([...G.sel][0]);
    if (!el || !n) return;
    const p = n.ins[+el.dataset.i], act = el.dataset.act;
    if (act === "next" && p) { G.checkpoint(); if (!G.next(n, +el.dataset.i)) G.drop(); }
  });
  readoutEl.addEventListener("pointerdown", (e) => {
    const el = e.target.closest('[data-act="num"], [data-act="slide"]'), n = G.byId.get([...G.sel][0]);
    if (!el || !n) return;
    e.preventDefault();
    const i = +el.dataset.i, slide = el.dataset.act === "slide";
    let x = e.clientX, raw = slide ? n.value : n.ins[i].value;
    G.checkpoint();
    const mv = (ev) => {
      raw += (ev.clientX - x) * (ev.shiftKey ? 0.01 : 0.1); x = ev.clientX;
      if (slide) n.value = Math.round(M.clamp(raw, n.min, n.max) * Math.pow(10, n.dec)) / Math.pow(10, n.dec); else n.ins[i].value = Math.round(raw * 10) / 10;
      G.touch();
    };
    const end = () => { document.removeEventListener("pointermove", mv); document.removeEventListener("pointerup", end); };
    document.addEventListener("pointermove", mv); document.addEventListener("pointerup", end);
  });

  /* ---------- the status line, the clock ---------- */
  function status() {
    $("#stSolve").innerHTML = (G.solving ? "Solving <b>" : "Solved <b>") + (G.ms < 0.05 ? "&lt;0.1" : G.ms.toFixed(1)) + " ms</b>" + (G.thread === "worker" ? " beside the page" : "");
    $("#stGraph").innerHTML = "<b>" + fmt(G.nodes.length) + "</b> nodes · <b>" + fmt(G.wires.length) + "</b> wires";
    const d = G.draws[0];
    $("#stData").innerHTML = !D ? "" : d ? "<b>" + fmt(d.n) + "</b>" + (d.n <= D.np ? " of " + fmt(D.np) : "") + " paths drawn · <b>" + fmt(d.pts) + "</b> points" : "Nothing drawn: no node's preview is on";      // more than the pass has: a Run's or a Collage's
    tl.classList.toggle("idle", !G.clockUsed);
    document.documentElement.dataset.thread = G.thread + (G.solving ? " solving" : "") + (G.workerError ? " · " + G.workerError : "");       // where it solves, for whoever looks
  }
  let drawn = "";
  setInterval(() => {
    const t = "Draw <b>" + C.ms.toFixed(1) + "</b> + <b>" + V.ms.toFixed(1) + " ms</b>";
    if (t !== drawn) { drawn = t; $("#stFrame").innerHTML = t; }
  }, 500);
  C.onZoom = (z) => { $("#stZoom").textContent = Math.round(z * 100) + " %"; };
  /* a port's name in full (the default), or Grasshopper's letter: its Display > Draw Full Names */
  function setNames(full) {
    C.full = full;
    $("#stNames").innerHTML = "Names <b>" + (full ? "full" : "letters") + "</b>";
    C.relayout();
    if (C.auto) C.fit(true);
    readout(false);
  }
  $("#stNames").addEventListener("click", () => setNames(!C.full));
  /* the Param Viewer's three layouts, to choose from */
  function setViewer(k) {
    C.viewer = k;
    $("#stViewer").innerHTML = "Viewer <b>" + k.toUpperCase() + "</b>";
    C.relayout();
    if (C.auto) C.fit(true);
  }
  $("#stViewer").addEventListener("click", () => setViewer({ a: "b", b: "c", c: "a" }[C.viewer]));

  /* ---------- the Pass node's list: the saved passes, one click opens another. A Collage's: a click takes a pass
     into its layers or out of them, and the list stays open ---------- */
  const menu = document.createElement("div");
  menu.className = "search menu"; menu.hidden = true; menu.style.width = "420px";
  $("#nodePane").appendChild(menu);
  let mx = 0, my = 0, layering = null;                              // layering: the Collage the list picks for
  window.addEventListener("pointermove", (e) => { mx = e.clientX; my = e.clientY; }, true);
  window.addEventListener("pointerdown", (e) => { mx = e.clientX; my = e.clientY; if (!menu.hidden && !menu.contains(e.target)) menu.hidden = true; }, true);
  function menuRows() {
    const list = G.PASSES, picked = layering ? new Set(layering.passes || []) : null;
    menu.innerHTML = '<div class="none" style="padding-bottom:5px">' + (layering ? "Layers of the Collage: click a pass to take it in or out" : "Saved passes of " + esc(D.site)) + "</div>" + list.map((p) => {
      const on = picked ? picked.has(p.id) : p.id === D.id;
      return '<div class="hit' + (on ? " on" : "") + '" data-id="' + esc(p.id) + '"><span>' + esc(p.when) + "</span><small>" + p.cameras.length + (p.cameras.length === 1 ? " camera · " : " cameras · ") +
        fmt(p.points) + " points · " + p.duration.toFixed(1) + " s</small><em>" + (picked ? (on ? "layer " + ([...picked].indexOf(p.id) + 1) : "") : p.id === D.id ? "open" : "") + "</em></div>";
    }).join("");
  }
  function openMenu(x, y, node) {
    const r = $("#nodePane").getBoundingClientRect(), list = G.PASSES;
    layering = node && node.ins.some((p) => p.multi) ? node : null;
    menuRows();
    menu.hidden = false;
    menu.style.left = Math.round(M.clamp(x - r.left + 6, 8, Math.max(8, r.width - 430))) + "px";
    menu.style.top = Math.round(M.clamp(y - r.top + 10, 8, Math.max(8, r.height - 40 - 25 * list.length))) + "px";
  }
  G.on("menu", (m) => { if (G.PASSES.length) openMenu(mx, my, m && m.node); });
  menu.addEventListener("click", (e) => {
    const el = e.target.closest(".hit");
    if (!el) return;
    if (layering) { G.checkpoint(); if (G.pickPass(layering, el.dataset.id)) menuRows(); else G.drop(); return; }
    menu.hidden = true;
    if (el.dataset.id === D.id) return;
    const q = new URLSearchParams(location.search);          // the page opens again on that pass (the prototype holds one at a time)
    q.set("pass", el.dataset.id); q.delete("shot");
    location.search = q.toString();
  });
  const tl = $("#tl"), tlThumb = $("#tlThumb"), tlTime = $("#tlTime"), tlPlay = $("#tlPlay");
  const clockText = (t) => Math.floor(t / 60) + ":" + (t % 60 < 10 ? "0" : "") + (t % 60).toFixed(1);
  V.onclock = () => {
    tlThumb.style.transform = "translateX(" + ((tl.clientWidth - 1) * (D.duration ? V.clock / D.duration : 0)).toFixed(1) + "px)";
    tlTime.textContent = clockText(V.clock) + " / " + clockText(D.duration);
    const t = V.playing ? "Clock · playing" : "Clock";
    if (tlPlay.textContent !== t) tlPlay.textContent = t;
  };
  tlPlay.addEventListener("pointerdown", (e) => e.stopPropagation());
  tlPlay.addEventListener("click", () => V.toggle());
  tl.addEventListener("pointerdown", (e) => {
    try { tl.setPointerCapture(e.pointerId); } catch (err) { /* gone */ }
    const scrub = (ev) => { const r = tl.getBoundingClientRect(); V.setClock(M.clamp((ev.clientX - r.left) / r.width, 0, 1) * D.duration, true); };
    const end = () => { tl.removeEventListener("pointermove", scrub); tl.removeEventListener("pointerup", end); tl.removeEventListener("pointercancel", end); };
    scrub(e);
    tl.addEventListener("pointermove", scrub); tl.addEventListener("pointerup", end); tl.addEventListener("pointercancel", end);
  });

  /* ---------- the definition as a file: runs/_graphs/<name>/definition.json, through the app ---------- */
  /* Save writes what G.save gives (nodes, wires, values, layout, the pass's name and time: no tracks); the app
     keeps it in runs/_graphs/ and nowhere else. The first Save asks for a name; a click on the name renames the
     file. Open lists what is there. What is on the canvas is also kept on this laptop as it changes (boot). */
  const Files = (() => {
    const nameEl = $("#stName"), markEl = $("#stMark");
    let saved = null, onFile = false, noteT = 0, armed = "";        // saved: the content as the file has it
    let replace = "", replaceT = 0;                                 // a name that is taken: for a few seconds, Save again replaces that file
    let opening = "";                                               // the opening definition's content: nothing is lost by leaving it
    const api = async (path, body) => {
      const r = await fetch(path, body ? { method: "POST", headers: { "Content-Type": "application/json", "X-Groundtrack": "1" }, body: JSON.stringify(body) } : undefined);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "the app answered " + r.status);
      return j;
    };
    function show() {
      nameEl.textContent = G.name || "Untitled";
      if (!noteT) markEl.textContent = G.name && saved !== null && G.content() !== saved ? " · edited" : "";
    }
    function note(text, ms) {
      clearTimeout(noteT);
      markEl.textContent = " · " + text;
      noteT = setTimeout(() => { noteT = 0; show(); }, ms || 3600);
    }
    const fail = (e) => note(String(e && e.message ? e.message : e), 6000);
    /* a name typed where the name stands */
    const box = document.createElement("input");
    box.className = "edit"; box.type = "text"; box.spellcheck = false; box.autocomplete = "off"; box.hidden = true; box.maxLength = 60;
    box.placeholder = "a name for this definition";
    box.style.cssText = "position:fixed;z-index:30;height:24px;width:240px;bottom:27px";
    document.body.appendChild(box);
    let then = null;
    function ask(done) {
      const r = $("#stFile").getBoundingClientRect();
      then = done;
      box.style.left = Math.round(M.clamp(r.left - 8, 8, innerWidth - 250)) + "px";
      box.value = G.name; box.hidden = false; box.focus(); box.select();
    }
    function closeBox(take) {
      if (box.hidden) return;
      const v = box.value.trim(), f = then;
      box.hidden = true; then = null;
      $("#cv").focus({ preventScroll: true });
      if (take && v && f) f(v);
    }
    box.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") closeBox(true); else if (e.key === "Escape") closeBox(false); });
    box.addEventListener("blur", () => closeBox(false));
    async function write(name) {
      try {
        const d = JSON.parse(G.save());
        const r = await api("/api/graph/definition/save", { name, definition: d, replace: (onFile && name === G.name) || replace === name });
        if (r.exists) { replace = name; clearTimeout(replaceT); replaceT = setTimeout(() => { replace = ""; }, 7000); note("there is a " + r.name + " already: Save again replaces it", 7000); return; }
        replace = "";
        G.name = r.name; onFile = true; saved = G.content();
        keepFile();
        note("saved " + r.saved.split(" ").pop());
        nameEl.textContent = G.name;
      } catch (e) { fail(e); }
    }
    function save() { if (replace) write(replace); else if (G.name && onFile) write(G.name); else ask(write); }
    function rename() {
      if (!G.name || !onFile) { ask(write); return; }
      ask(async (to) => {
        if (to === G.name) return;
        try {
          const r = await api("/api/graph/definition/rename", { name: G.name, to });
          if (r.exists) { note("there is a " + r.name + " already", 5000); return; }
          G.name = r.name; keepFile(); show(); note("renamed");
        } catch (e) { fail(e); }
      });
    }
    /* the list of what is saved, over the status line */
    const list = document.createElement("div");
    list.className = "search menu"; list.hidden = true;
    list.style.cssText = "position:fixed;z-index:30;width:460px;bottom:27px;max-height:60vh;overflow-y:auto;transform-origin:bottom left";
    document.body.appendChild(list);
    window.addEventListener("pointerdown", (e) => { if (!list.hidden && !list.contains(e.target) && !e.target.closest("#stOpen")) list.hidden = true; }, true);
    async function open() {
      if (!list.hidden) { list.hidden = true; return; }
      armed = "";
      try {
        const rows = (await api("/api/graph/definitions")).definitions, r = $("#stOpen").getBoundingClientRect();
        list.innerHTML = '<div class="none" style="padding-bottom:5px">' + (rows.length ? "Saved definitions" : "No definition is saved yet. Save writes one to runs/_graphs/") + "</div>" + rows.map((d) =>
          '<div class="hit' + (d.name === G.name ? " on" : "") + '" data-name="' + esc(d.name) + '"><span>' + esc(d.name) + "</span><small>" + d.nodes + (d.nodes === 1 ? " node" : " nodes") + " · saved " + esc(d.saved) +
          "</small><em>" + esc([d.site, d.pass].filter(Boolean).join(" · ")) + "</em></div>").join("");
        list.style.left = Math.round(M.clamp(r.left - 10, 8, innerWidth - 470)) + "px";
        list.hidden = false;
      } catch (e) { fail(e); }
    }
    const unsaved = () => (G.name && onFile ? G.content() !== saved : G.nodes.length > 0 && G.content() !== opening);
    list.addEventListener("click", (e) => {
      const el = e.target.closest(".hit");
      if (!el) return;
      const name = el.dataset.name;
      if (unsaved() && armed !== name) { armed = name; el.querySelector("em").textContent = "the canvas is not saved: click again"; return; }
      list.hidden = true;
      load(name);
    });
    async function load(name) {
      try {
        const r = await api("/api/graph/definition?name=" + encodeURIComponent(name)), got = G.load(r.definition);
        if (!got) { note("nothing in " + name + " that this page knows", 6000); return; }
        G.name = r.name; onFile = true; saved = G.content(); replace = "";
        keepFile();
        C.relayout();
        const c = got.canvas;
        if (c && c.auto === false && c.zoom > 0) { C.fit(false); C.auto = false; C.cam.x = c.pan[0]; C.cam.y = c.pan[1]; C.cam.z = c.zoom; C.onZoom(c.zoom); C.invalidate(); }
        else C.fit(false);
        show();
        note(got.lost ? got.lost + (got.lost === 1 ? " node" : " nodes") + " of it not known here: left out" : "opened", got.lost ? 7000 : 2400);
      } catch (err) { fail(err); }
    }
    /* which file the canvas is, kept beside the definition on this laptop */
    let fileKey = "";
    function keepFile() { try { if (fileKey) localStorage.setItem(fileKey, JSON.stringify({ name: G.name, saved })); } catch (e) { /* no room */ } }
    function start(key, kept) {
      fileKey = key + ".file";
      opening = kept ? "" : G.content();
      try {
        const f = kept && G.name ? JSON.parse(localStorage.getItem(fileKey) || "null") : null;
        if (f && f.name === G.name && typeof f.saved === "string") { saved = f.saved; onFile = true; }
        else if (!kept) localStorage.removeItem(fileKey);
      } catch (e) { /* as not saved */ }
      show();
    }
    $("#stSave").addEventListener("click", save);
    $("#stOpen").addEventListener("click", open);
    $("#stFile").addEventListener("click", rename);
    return { save, open, load, write, rename, show, start, forget: () => { try { localStorage.removeItem(fileKey); } catch (e) { /* nothing kept */ } } };
  })();
  G.layout = () => ({ pan: [Math.round(C.cam.x * 100) / 100, Math.round(C.cam.y * 100) / 100], zoom: Math.round(C.cam.z * 10000) / 10000, auto: !!C.auto });

  /* ---------- a control explains itself ---------- */
  const tip = $("#tip");
  let tipT = 0;
  function showTip(html, x, y) {
    clearTimeout(tipT);
    if (!html) { tip.hidden = true; return; }
    tip.innerHTML = html; tip.hidden = false;
    const r = tip.getBoundingClientRect();
    tip.style.left = Math.round(M.clamp(x + 12, 8, innerWidth - r.width - 8)) + "px";
    tip.style.top = Math.round(y + 20 + r.height > innerHeight - 8 ? y - r.height - 10 : y + 20) + "px";
  }
  C.onTip = showTip;
  document.addEventListener("pointerover", (e) => {
    const t = e.target.closest ? e.target.closest("[data-tip]") : null;
    if (e.target.id === "cv") return;
    showTip(null);
    if (t) tipT = setTimeout(() => { const r = t.getBoundingClientRect(); showTip(esc(t.dataset.tip), r.left - 12, r.bottom - 12); }, 520);
  });

  /* ---------- keys ---------- */
  window.addEventListener("keydown", (e) => {
    const typing = /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName), ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (e.key === "Tab") { e.preventDefault(); if (!typing) setMode(mode === "view" ? layoutMode : "view"); return; }
    if (typing) return;
    if (e.key === "Escape") { if (sheetTab) closeSheet(); else C.cancel(); return; }
    if (ctrl) {
      const act = { z: () => (e.shiftKey ? G.redo() : G.undo()), y: () => G.redo(), a: C.selectAll, d: C.duplicate, c: G.copy, v: C.paste, g: G.group, q: C.preview, s: Files.save, o: Files.open }[k];
      if (act) { e.preventDefault(); act(); }
      return;
    }
    if (e.key === " ") { e.preventDefault(); V.toggle(); return; }
    if (mode === "view" || over === "view") {
      if (k === "1") setView("plan"); else if (k === "2") setView("axo"); else if (k === "f" || e.key === "Home") V.fit(V.preset, true);
      return;
    }
    if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); C.deleteSel(); }
    else if (k === "f" || e.key === "Home") C.fit(true, k === "f");
    else if (e.key === "+" || e.key === "=") C.zoomBy(0.2);
    else if (e.key === "-") C.zoomBy(-0.2);
    else if (e.key.startsWith("Arrow")) {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (C.nudge(d[0], d[1], e.shiftKey)) e.preventDefault();
    }
  });

  /* ---------- look sheets: ?shot=a,b puts the page in a state to photograph ---------- */
  function shot(names) {
    const by = (name) => G.nodes.find((n) => n.name === name);
    const acts = {
      search: () => openSearch(330, 330, "ext"),
      number: () => openSearch(330, 330, "0<2.5<10"),
      sheet: () => openSheet("Transform"),
      motus: () => openSheet("motus"),
      over: () => setMode("over"),
      view: () => setMode("view"),
      plan: () => { choose($("#vseg"), "view", "plan"); V.fit("plan", false); },
      select: () => G.select([by("Extrude By").id]),
      filter: () => G.select([by("Filter").id]),
      opt: () => C.pose("opt"),
      letters: () => setNames(false),
      vb: () => setViewer("b"),
      vc: () => setViewer("c"),
      passes: () => { const n = by("Pass"), p = C.toScreen(n.x + 60, n.y + n.h / 2), r = $("#cv").getBoundingClientRect(); openMenu(r.left + p.x, r.top + p.y); },
      viewers: () => {                                         // the three layouts side by side, on the same wire
        const f = by("Filter"), v = by("Param Viewer"), x = v.x, y = v.y;
        v.style = "a";
        const b = G.add(G.ROW.get("Params/Param Viewer"), x + 310, y, { style: "b", name: "Param Viewer · B" });
        const c = G.add(G.ROW.get("Params/Param Viewer"), x + 570, y, { style: "c", name: "Param Viewer · C" });
        v.name = "Param Viewer · A";
        G.connect(f.id, 0, b.id, 0); G.connect(f.id, 0, c.id, 0);
        C.relayout(); C.auto = false;
        const z = 1.4, sz = C.size();
        C.cam.z = z; C.cam.x = Math.round(window.innerWidth / 2 - (x + 428) * z); C.cam.y = Math.round(sz.y + sz.h / 2 - (y + 110) * z); C.onZoom(z); C.invalidate();
      },
      flat: () => { by("Height scale").value = 0; G.touch(); },
      tall: () => { by("Height scale").value = 1.5; G.touch(); },
      time: () => { by("Extrude By").ins[1].expr = "time × x"; by("Height scale").value = 0.8; G.touch(); },
      under: () => { V.auto = false; V.cam.el = -24; V.invalidate(); },
      side: () => { V.auto = false; V.cam.el = 0; V.cam.tz = 6; V.invalidate(); },
      top: () => { V.auto = false; V.cam.el = 128; V.invalidate(); },
      wire: () => C.pose("wire"),
      box: () => C.pose("box"),
      slide: () => C.pose("slide"),
      near: () => { const n = by("Extrude By"); C.auto = false; C.cam.z = 2.2; C.cam.x = Math.round(C.size().w / 2 - (n.x + n.w / 2) * 2.2); C.cam.y = Math.round(C.size().y + C.size().h / 2 - 60 - (n.y + n.h / 2) * 2.2); C.onZoom(2.2); C.invalidate(); },
      z50: () => { C.auto = false; C.cam.z = 0.5; C.cam.x = 0; C.cam.y = C.size().y; C.onZoom(0.5); C.invalidate(); },
      z100: () => { C.auto = false; C.cam.z = 1; C.cam.x = 0; C.cam.y = C.size().y; C.onZoom(1); C.invalidate(); },
      far: () => { C.auto = false; C.cam.z = 0.36; C.cam.x = 140; C.cam.y = 200 + C.size().y; C.onZoom(0.36); C.invalidate(); },
      colour: () => { const t = by("Extrude By"), n = G.add(G.ROW.get("motus/Colour By"), t.x + t.w + 40, t.y + 12); t.preview = false; n.ins[1].value = "length"; G.connect(t.id, 0, n.id, 0); G.select([n.id]); C.fit(false); },
      short: () => { by("Longer than").value = 3; G.touch(); },
      half: () => V.setClock(D.duration * 0.12, true),
      empty: () => { const n = G.add(G.ROW.get("Surface/Extrude"), 250, 330); G.select([n.id]); },
      files: () => Files.open(),
      still: () => new Promise((ok) => setTimeout(ok, 2500)).then(() => Out.still(+q.get("w") || 0)).then((r) => { document.documentElement.dataset.out = JSON.stringify(r); }),
      canvaspng: () => Out.canvas().then((r) => { document.documentElement.dataset.out = JSON.stringify(r); }),
      video: () => Out.film({ to: +q.get("to") || 0 }).then((r) => { document.documentElement.dataset.out = JSON.stringify(r); }),
      bake: () => new Promise((ok) => setTimeout(ok, 2500)).then(() => Out.bake()).then((r) => { document.documentElement.dataset.out = JSON.stringify(r); }),
      clear: () => new Promise((ok) => setTimeout(ok, 2500)).then(() => Out.still(+q.get("w") || 0, 0, { clear: true })).then((r) => { document.documentElement.dataset.out = JSON.stringify(r); }),
      sinks: () => {                                           // the Output nodes on the Filter's paths, through a View, each run as a double-click runs it
        const f = by("Filter"), put = (k, dx, dy) => G.add(G.ROW.get(k), f.x + dx, f.y + dy), pt = put("Vector/Construct Point", 200, 260), vw = put("motus/View", 420, 260), dm = put("Maths/Construct Domain", 420, 400);
        [60, -80, 50].forEach((v, i) => { pt.ins[i].value = v; });
        dm.ins[0].value = 0; dm.ins[1].value = 0.4;
        G.connect(pt.id, 0, vw.id, 0);
        const ns = { still: put("motus/Still", 640, 120), video: put("motus/Video", 640, 260), bake: put("motus/Bake", 640, 400) }, made = {};
        for (const k in ns) { G.connect(f.id, 0, ns[k].id, 0); if (k !== "bake") G.connect(vw.id, 0, ns[k].id, 1); }
        G.connect(dm.id, 0, ns.video.id, 2);
        if (q.get("clear")) ns.still.ins[3].value = 1;
        G.touch(); C.fit(false);
        return new Promise((ok) => setTimeout(ok, 2500)).then(async () => { for (const k in ns) made[k] = await Out.run(G.sinks.get(ns[k].id)); document.documentElement.dataset.out = JSON.stringify(made); });
      },
      name: () => Files.rename(),
      saveas: () => { if (q.get("as")) Files.write(q.get("as")); },
      twins: () => { ["Maths/Polynomials/Natural logarithm", "Maths/Util/Natural logarithm"].forEach((k, i) => { const n = G.add(G.ROW.get(k), 40 + i * 260, 420); if (i) G.select([n.id]); }); },
      undo: () => { G.checkpoint(); by("Height scale").value = 1.5; G.touch(); G.checkpoint(); G.remove([by("Filter").id]); G.undo(); },      // a slider moved, a node deleted, the deletion taken back
      mouse: () => { document.documentElement.dataset.out = JSON.stringify(mouseCheck()); },
    };
    for (const n of names.split(",")) if (acts[n]) acts[n]();
  }
  /* ?shot=mouse: every widget placed beside the definition and driven by the pointer as a hand would (events on the
     canvas and on its typing field; ?thread=page), what each then holds written to data-out: { check: [got, wanted] }. */
  function mouseCheck() {
    const cv = $("#cv"), ed = $("#edit"), out = {}, made = [], x0 = Math.max(0, ...G.nodes.map((n) => n.x + n.w)) + 200;
    let col = 0, row = 0;
    const put = (key, o) => { const n = G.add(G.ROW.get(key), x0 + col * 260, 40 + row * 190, o); made.push(n); if (++col > 5) { col = 0; row++; } return n; };
    const ptAt = (n, lx, ly) => { const p = C.toScreen(n.x + lx, n.y + ly), r = cv.getBoundingClientRect(); return { clientX: r.left + p.x, clientY: r.top + p.y }; };
    const fire = (type, n, lx, ly) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, buttons: type === "pointerup" ? 0 : 1, ...ptAt(n, lx, ly) }));
    const click = (n, lx, ly) => { fire("pointerdown", n, lx, ly); fire("pointerup", n, lx, ly); };
    const dbl = (n, lx, ly) => cv.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, ...ptAt(n, lx, ly) }));
    const type = (text) => { ed.value = text; ed.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); };
    const check = (k, got, want) => { out[k] = [got, want]; };
    const val = (n) => { const t = G.value(n.id, 0); return t ? Array.from(t.values).map((v) => (typeof v === "number" ? Math.round(v * 1000) / 1000 : v)) : null; };
    const run = (k, f) => { try { f(); } catch (e) { out[k] = ["threw: " + (e.message || e), "no error"]; } };
    G.select([]); C.auto = false; C.cam.z = 1; C.cam.x = 40 - x0; C.cam.y = C.size().y + 40;      // at 100 %: a grip is 9 px across, as a hand finds it
    run("toggle", () => { const n = put("Params/Boolean Toggle"); click(n, 40, 12); check("toggle", [n.value, val(n)], [true, [1]]); });
    run("button", () => { const n = put("Params/Button"); fire("pointerdown", n, 40, 12); const held = val(n); fire("pointerup", n, 40, 12); check("button", [held, val(n)], [[1], [0]]); });
    run("list", () => { const n = put("Params/Value List"); click(n, 40, 12); const a = [n.index, val(n)]; dbl(n, 40, 12); type("A = 5; B = 7"); check("list", [a, G.items(n).length, val(n)], [[1, [2]], 2, [7]]); });
    run("digits", () => { const n = put("Params/Digit Scroller"); dbl(n, 40, 12); type("3,25"); check("digits", val(n), [3.25]); });
    run("swatch", () => { const n = put("Params/Colour Swatch"); click(n, 40, 12); const p = document.querySelector("input[type=color]"); p.value = "#3366cc"; p.dispatchEvent(new Event("input")); check("swatch", val(n), [51, 102, 204, 255]); });
    run("slider", () => {
      const n = put("Params/Number Slider"), x = (f) => n.vw + 12 + (n.w - n.vw - 24) * f;
      fire("pointerdown", n, x(0.2), 12); fire("pointermove", n, x(0.8), 12); fire("pointerup", n, x(0.8), 12);
      const dragged = n.value; dbl(n, 20, 12); type("4");
      check("slider", [dragged, val(n)], [8, [4]]);
    });
    run("mapper", () => { const n = put("Params/Graph Mapper"), was = n.graph; click(n, 48, n.h - 6); check("mapper", n.graph !== was, true); });
    run("gradient", () => { const n = put("Params/Gradient"), was = n.ramp; click(n, n.w / 2, n.h - 3); check("gradient", n.ramp !== was, true); });
    run("pad", () => { const n = put("Params/MD Slider"); fire("pointerdown", n, 8 + 0.25 * (n.w - 16), 8 + 80 * 0.25); fire("pointermove", n, 8 + 0.5 * (n.w - 16), 8 + 80 * 0.5); fire("pointerup", n, 8 + 0.5 * (n.w - 16), 8 + 80 * 0.5); check("pad", val(n), [0.5, 0.5, 0]); });
    run("knob", () => { const n = put("Params/Control Knob"); fire("pointerdown", n, n.w / 2, 14); fire("pointerup", n, n.w / 2, 14); const a = n.value; dbl(n, n.w / 2, 34); type("12"); check("knob", [a, n.value, n.max], [5, 12, 12]); });
    run("calendar", () => {
      const n = put("Params/Input/Calendar"), m0 = G.month(n);
      click(n, 158, 15); const m1 = G.month(n);
      const hit = n.hits.find((h) => h.part === 15); click(n, hit.x + 10, hit.y + 9);
      const picked = n.date; dbl(n, 88, 100); type("2026-02-03");
      check("calendar", [m1 !== m0, picked === m1 + "-15", val(n)], [true, true, ["2026-02-03"]]);
    });
    run("clock", () => { const n = put("Params/Input/Clock"), a = val(n)[0]; G.beat(Date.now() + 2000); check("clock", [/^\d\d:\d\d:\d\d$/.test(a), val(n)[0] !== a], [true, true]); });
    run("wheel", () => {
      const n = put("Params/Input/Colour Wheel");
      fire("pointerdown", n, 66 + 26, 64); fire("pointermove", n, 66, 64 + 52); fire("pointerup", n, 66, 64 + 52);
      const hs = [n.hue, n.sat], k = val(n).length / 4, was = n.scheme; click(n, 66, 143);
      check("wheel", [hs, k, n.scheme !== was, val(n).length / 4], [[0.25, 1], 3, true, 4]);
    });
    run("picker", () => {
      const n = put("Params/Util/Cherry Picker"), p = put("Params/Panel"); G.hold(p, "text", "a\nb\nc"); G.connect(p.id, 0, n.id, 0);
      click(n, 80, 34); click(n, 80, 34); check("picker", [n.index, val(n)], [2, ["c"]]);
    });
    run("jump", () => { const a = put("Params/Util/Jump"), b = put("Params/Util/Jump"); click(a, 40, 12); check("jump", G.sel.has(b.id), true); G.select([]); });
    run("scribble", () => { const n = put("Params/Util/Scribble"); dbl(n, 10, 10); type("A note; on two lines"); check("scribble", n.text, "A note\non two lines"); });
    run("recorder", () => {
      const n = put("Params/Util/Data Recorder"), s = put("Params/Number Slider"); G.connect(s.id, 0, n.id, 0);
      G.hold(s, "value", 2); G.hold(s, "value", 3);
      const kept = val(n); click(n, 40, 14); G.hold(s, "value", 4); const paused = val(n); click(n, 30, 53);
      check("recorder", [kept, paused, val(n), n.on], [[5, 2, 3], [5, 2, 3], null, false]);
    });
    run("trigger", () => {
      const n = put("Params/Util/Trigger"), t = Date.now() + 100000; click(n, 60, 14);
      G.beat(t); G.beat(t + 600); const one = val(n); dbl(n, 60, 38); type("250"); G.beat(t + 700); G.beat(t + 1000);
      check("trigger", [n.on, one, n.interval, val(n)], [true, [1], 250, [2]]);
      click(n, 60, 14);
    });
    run("charts", () => {
      const p = put("Params/Panel"), b = put("Display/Graphs/Bar Graph"), q = put("Display/Graphs/Quick Graph"), pie = put("Display/Graphs/Pie Chart"), tr = put("Display/Graphs/Value Tracker"), s = put("Params/Number Slider");
      G.hold(p, "text", "3\n1\n4\n1\n5\n9\n2\n6"); for (const c of [b, q, pie]) G.connect(p.id, 0, c.id, 0);
      G.connect(s.id, 0, tr.id, 0); G.hold(s, "value", 2); G.hold(s, "value", 7);
      const hist = (tr.history || []).map((h) => h.v[0]);
      click(q, 100, 60); const mode = q.mode; click(tr, 100, 60);
      check("charts", [G.chart(b).values.length, mode, G.chart(pie).slices.length, hist.slice(-2), (tr.history || []).length], [8, "dots", 7, [2, 7], 0]);
    });
    run("legend", () => { const n = put("Display/Graphs/Legend"); C.relayout(); const d = G.draws.find((x) => x.id === n.id); check("legend", [(n.lg || []).length, !!(d && d.marks && d.marks.legend)], [4, true]); });
    C.relayout(); G.select(made.map((n) => n.id)); C.fit(false, true); G.select([]);
    if (+q.get("z") > 0) { const z = +q.get("z"); C.cam.z = z; C.cam.x = 20 - made[+q.get("from") || 0].x * z; C.cam.y = C.size().y + 30 - made[+q.get("from") || 0].y * z; C.onZoom(z); C.invalidate(); }      // &z=1&from=12: a closer look
    out.failed = Object.keys(out).filter((k) => JSON.stringify(out[k][0]) !== JSON.stringify(out[k][1]));
    return out;
  }

  /* ---------- out (07): a still, a video over the clock, the canvas; runs/_graphs/<name>/out/ ---------- */
  const Out = (() => {
    const HEAD = { "X-Groundtrack": "1" }, FPS = 25;
    const said = new Map();
    let video = null;                                               // the video being made: { stop }
    const say = (el, text, ms) => {                                 // a control says what happened, then is itself again
      if (!said.has(el)) said.set(el, { label: el.textContent, t: 0 });
      const s = said.get(el);
      clearTimeout(s.t); el.innerHTML = text;
      if (ms) s.t = setTimeout(() => { el.textContent = s.label; }, ms);
    };
    const answer = async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error || "the app answered " + r.status); return j; };
    const json = (path, body) => fetch(path, { method: "POST", headers: { ...HEAD, "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(answer);
    const png = (canvas) => new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error("the picture could not be made"))), "image/png"));
    const send = async (path, q, canvas) => fetch(path + "?" + new URLSearchParams(q), { method: "POST", headers: { ...HEAD, "Content-Type": "image/png" }, body: await png(canvas) }).then(answer);
    const leaf = (file) => esc(String(file).split("/").pop());

    async function image(el, kind, make) {
      try {
        const c = make();
        if (!c) { say(el, kind === "canvas" ? "no nodes" : "no view", 3000); return null; }
        say(el, "writing");
        const r = await send("/api/graph/out/image", { name: G.name || "", kind }, c);
        say(el, "<b>" + leaf(r.file) + "</b> " + c.width + " × " + c.height, 6000);
        return r;
      } catch (e) { say(el, esc(e.message || e), 6000); return null; }
    }
    /* o: { only, camera, clear } (view.js capture): an Output node's wired geometry, its View, nothing behind. */
    const still = async (w, h, o) => { const r = await image($("#stStill"), "still", () => V.capture(w || 3840, h, o)); V.release(); return r; };
    /* An Output node (graph.js G.sinks): what is wired into its inputs, read when it is run. */
    const arg = (n, i) => (n.args && n.args[i] && n.args[i].count ? n.args[i] : null);
    const viewOf = (n) => { const v = arg(n, 1), c = v && v.values[0]; return c && c.kind === "view" ? c : null; };
    const px = (v) => Math.min(16384, Math.max(0, Math.round(+v || 0)));
    function run(s) {                                               // a double-click on the node
      const n = s.node, el = $(s.kind === "still" ? "#stStill" : s.kind === "video" ? "#stVideo" : "#stBake");
      if (s.kind === "video" && video) return film();               // again: stop
      if (!s.draw) { say(el, "nothing wired into " + esc(n.name), 4000); return Promise.resolve(null); }
      if (s.kind === "bake") return bake(n);
      if (s.kind === "still") { const z = arg(n, 2), t = arg(n, 3); return still(z ? px(z.values[0]) : 0, z && z.values.length > 1 ? px(z.values[1]) : 0, { only: [s.draw], camera: viewOf(n), clear: !!(t && t.values[0]) }); }
      const d = arg(n, 2);
      return film({ sink: n.id, from: d ? +d.values[0] || 0 : 0, to: d ? +d.values[1] || 0 : 0 });
    }

    /* Bake: geometry as files (graph.py bake). The arrays go as base64; a datum goes when it has one value a point or a path. */
    const b64 = (a) => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
    const f32 = (a) => (a instanceof Float32Array ? a : Float32Array.from(a));
    function data(cols, n) {
      const r = {};
      for (const k in cols) {
        const c = cols[k], v = c && c.values;
        if (!v || v.length !== n || !(ArrayBuffer.isView(v) || typeof v[0] === "number")) continue;
        r[k] = c.kind === "name" && c.names ? { v: b64(Float32Array.from(v)), names: Array.from(c.names, String) } : { v: b64(Float32Array.from(v)) };
      }
      return r;
    }
    function geometry(list) {
      const g = { paths: [], meshes: [], points: [] }, seen = new Set();
      const once = (x) => !seen.has(x) && !!seen.add(x);
      for (const d of list) {
        const b = d.batch;
        if (b && once(b)) g.paths.push({ P: b64(f32(b.P)), start: b64(Uint32Array.from(b.start)), point: data(b.point, b.points), path: data(b.path, b.count) });
        for (const m of d.meshes || []) if (once(m)) g.meshes.push(Object.assign({ P: b64(f32(m.P)), tri: b64(Uint32Array.from(m.tri)) }, m.colour ? { colour: b64(Uint8Array.from(m.colour)) } : {}));
        for (const p of d.points || []) if (once(p)) g.points.push(b64(f32(p)));
      }
      return g;
    }
    /* node: that Bake node. Without one: every Bake node with something wired in, or, with none, everything drawn. */
    async function bake(node) {
      const el = $("#stBake"), sinks = [...G.sinks.values()].filter((s) => s.kind === "bake" && s.draw && (!node || s.node === node));
      const label = (s) => { const t = arg(s.node, 1); return String((t && t.values[0]) || s.node.name || "bake"); };
      const jobs = sinks.length ? sinks.map((s) => ({ label: label(s), list: [s.draw] })) : node ? [] : [{ label: G.name || "bake", list: G.draws }];
      let r = null;
      try {
        if (!jobs.some((j) => j.list.length)) { say(el, "nothing to bake", 3000); return null; }
        say(el, "baking");
        for (const j of jobs) r = await json("/api/graph/out/bake", Object.assign({ name: G.name || "", label: j.label, centre: (D && D.centre) || [0, 0, 0] }, geometry(j.list)));
        say(el, "<b>" + leaf(r.file) + "</b> " + r.paths + " paths" + (r.meshes ? ", " + r.meshes + " meshes" : "") + (r.points ? ", " + r.points + " points" : "") + (jobs.length > 1 ? " · " + jobs.length + " bakes" : ""), 8000);
      } catch (e) { say(el, esc(e.message || e), 7000); return null; }
      return r;
    }
    const canvas = () => image($("#stCanvas"), "canvas", () => C.capture(2, getComputedStyle(document.body).backgroundColor));

    async function film(o) {
      const el = $("#stVideo");
      if (video) { video.stop = true; return null; }
      if (!V.ok || !D || !(D.duration > 0)) { say(el, "no clock to run", 3000); return null; }
      o = o || {};
      const name = G.name || "", was = V.clock, job = video = { stop: false };
      const t0 = Math.max(0, o.from || 0), t1 = Math.min(D.duration, o.to || D.duration), n = Math.max(1, Math.round((t1 - t0) * FPS) + 1);
      let token = "", r = null;
      const how = () => {                                           // a Video node: what is wired into it at this frame, through its View
        const s = o.sink ? G.sinks.get(o.sink) : null;
        return s ? { only: s.draw ? [s.draw] : [], camera: viewOf(s.node) } : undefined;
      };
      try {
        token = (await json("/api/graph/out/video/begin", { name })).token;
        for (let i = 0; i < n && !job.stop; i++) {
          await V.frameAt(Math.min(t1, t0 + i / FPS));
          await send("/api/graph/out/frame", { name, token, frame: i }, V.capture(o.w || 1920, o.h || 1080, how()));
          say(el, "Video <b>" + Math.round(100 * (i + 1) / n) + " %</b> · stop");
        }
        if (!job.stop) say(el, "Video · writing");
        r = await json("/api/graph/out/video/end", { name, token, fps: FPS, cancel: job.stop });
        say(el, r.cancelled ? "stopped" : r.video ? "<b>" + leaf(r.file) + "</b>" : "<b>" + r.frames + "</b> frames in " + leaf(r.file) + " (no ffmpeg)", 7000);
      } catch (e) {
        if (token) json("/api/graph/out/video/end", { name, token, cancel: true }).catch(() => {});
        say(el, esc(e.message || e), 7000);
      }
      video = null;
      V.release();
      V.setClock(was);
      return r;
    }
    $("#stStill").addEventListener("click", (e) => still(0, 0, e.shiftKey ? { clear: true } : undefined));
    $("#stCanvas").addEventListener("click", () => canvas());
    $("#stVideo").addEventListener("click", () => film());
    $("#stBake").addEventListener("click", () => bake());
    C.onRun = (n) => { const s = G.sinks && G.sinks.get(n.id); if (s) run(s); return !!s; };
    return { still, canvas, film, bake, run };
  })();
  window.Out = Out;

  /* ---------- start ---------- */
  async function boot() {
    if (M.still) body.classList.add("still");
    for (const sel of [".bar", ".status"]) $$(sel + " > *").forEach((el, i) => el.style.setProperty("--i", i));
    $(".back").addEventListener("click", () => { location.href = "/"; });
    $("#meta").textContent = D ? D.site + " · pass " + D.when + " · " + D.cams.length + " cameras · " + fmt(D.n) + " points" : "no pass data";
    if (q.has("az")) { V.PRESET.axo.az = +q.get("az"); V.PRESET.axo.el = +q.get("el") || 36; }
    C.init($("#cv"), $("#edit"));
    const ok = V.init($("#gl"));
    if (!D || !ok) { $("#nodata").hidden = false; if (D) $("#nodata").lastElementChild.textContent = "The view needs WebGL2 (" + (V.error || "not available") + ")."; }
    G.on("solved", () => { V.setDraws(G.draws); status(); readout(false); });
    G.on("select", () => { V.setDraws(G.draws); readout(true); });
    G.on("change", status);
    try { await Promise.all(['500 12px "NE Geist"', '500 11px "NE Mono"', '400 11px "NE Mono"'].map((f) => document.fonts.load(f))); } catch (e) { /* the fallbacks draw */ }
    const exact = (el, fn) => {                                       // a canvas in device px, as the browser paints it
      const ro = new ResizeObserver((es) => { const b = es[0].devicePixelContentBoxSize; if (b && b[0]) fn(b[0].inlineSize, b[0].blockSize); else fn(); });
      try { ro.observe(el, { box: "device-pixel-content-box" }); } catch (e) { ro.observe(el); }
    };
    exact($("#cv"), C.resize); exact($("#gl"), V.resize);
    new ResizeObserver(() => C.resize()).observe($("#nodePane"));
    new ResizeObserver(() => { V.resize(); if (V.onclock && D) V.onclock(); }).observe($("#viewPane"));
    addEventListener("resize", () => {                                 // until a hand has moved them, both stay framed
      thumb($("#modes")); thumb($("#vseg")); thumb(tabs, '[aria-expanded="true"]');
      C.resize(); V.resize();
      if (C.auto) C.fit(false);
      if (V.auto) V.fit(V.preset, false);
    });
    setMode(q.get("mode") || "split");
    choose($("#vseg"), "view", "axo");
    C.resize(); V.resize();
    /* The definition is kept on this laptop, one a site: it opens as it was left. New (the status line) starts again. */
    const KEY = "motus.nodes." + (D ? D.site : "");
    let kept = false, saving = 0;
    if (q.has("stress")) G.stress(+q.get("stress") || 500);
    else {
      try { const s = !q.has("fresh") && !q.get("shot") && !q.get("open") && localStorage.getItem(KEY); kept = !!s && !!G.load(s); } catch (e) { kept = false; }
      if (!kept) { G.name = ""; G.demo(); }
    }
    Files.start(KEY, kept && !q.get("shot"));
    if (q.has("fresh") || q.get("open")) { const u = new URLSearchParams(location.search); u.delete("fresh"); u.delete("open"); history.replaceState(null, "", location.pathname + (u.toString() ? "?" + u : "")); }
    const keep = () => { clearTimeout(saving); saving = setTimeout(() => { try { if (D && !q.has("stress")) localStorage.setItem(KEY, G.save()); } catch (e) { /* no room: not kept */ } Files.show(); }, 400); };
    G.on("change", keep); addEventListener("pointerup", keep); addEventListener("keyup", keep);
    $("#stNew").addEventListener("click", () => { clearTimeout(saving); try { localStorage.removeItem(KEY); } catch (e) { /* nothing kept */ } Files.forget(); const u = new URLSearchParams(location.search); u.set("fresh", "1"); location.search = u.toString(); });
    C.relayout();
    C.fit(false);
    V.fit("axo", false);
    readout(false); status();
    C.enter(); V.enter();                                             // before the first frame: nothing shows and then hides
    if (D && V.ok) V.onclock();
    if (q.get("open")) Files.load(q.get("open"));                      // ?open=<name>: a saved definition, by its name
    if (q.get("shot")) shot(q.get("shot"));
    if (q.has("fast")) { body.classList.add("still"); body.classList.remove("boot"); M.run(+q.get("fast") || 9000, !!+q.get("fast")); }
    else requestAnimationFrame(() => requestAnimationFrame(() => body.classList.remove("boot")));
  }
  window.NE = { setMode, openSearch, openSheet, shot, setNames, setViewer };
  boot();
})();
