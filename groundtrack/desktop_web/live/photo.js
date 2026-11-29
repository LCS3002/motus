/* Live's photo mode (29 Nov 2026, the user, for the final footage: "a photo mode with plan, axo, perspective modes etc
   to render properly", "an option to play with the lineweights and looks since i need to precisely adjust that stuff
   and as of now it looks very cluttered and dense often", "options for adjusting and remapping the color gradient
   mapping", "must be able to adjust frame and fov", "it should function a bit as its own mode in the ui, it's mainly to
   make the photos and renderings exactly how i choose them", "must enable ultra high res stuff"; projection: true
   orthographic; colour: speed stays, remappable).

   A mode of its own over the open scene (the collage as it stands; the clock paused): its own panel, a frame of the
   output's shape (what is inside it is what is rendered), its own camera and mouse:
     Plan, Axonometric and Elevations: true orthographic (parallel; a scale 1:n at the output's dpi);
     Perspective: an FOV (and its lens on a full-frame camera).
     Mouse over the view: drag turns (Plan: pans; Alt+drag turns the plan), right drag or Shift+drag pans, the wheel
     zooms (orthographic: about the pointer). Keys: 1 to 4 the views, F fits, Esc leaves.
   Looks: the drawn and guessed lines' widths and opacities, the guesses' colour, the moving dots, the cameras, the
   video, the ground's and the context's brightness and width; the speed ramp remapped (range, log or linear, gamma,
   invert, the gradient). Widths are pixels of the preview; a render widens them with its size, so it looks as the
   preview does, only finer.
   Render: a PNG of any size up to 32768 px a side (300 Mpx), in tiles the app puts together (live_photo.py), black or
   transparent, into runs/_photos/<day>/ with a .json of every setting beside it. Leaving puts Live back as it was. */
import * as THREE from "three";
import { setRampMap, RAMP_MAP, RAMP_DEFAULT, GRADIENTS } from "./projection.js";
import { GUESS_RGB } from "./tracks.js";
import { FADE, HEIGHT_FADE } from "./context.js";

const KEY = "motus-photo-v1";
const PANEL_W = 300, BAR_H = 44, MARGIN = 28;
const DEG = Math.PI / 180;
const ASPECTS = { "16:9": 16 / 9, "2.39:1": 2.39, "3:2": 1.5, "4:3": 4 / 3, "1:1": 1, "4:5": 0.8, "9:16": 9 / 16,
                  "A land": Math.SQRT2, "A port": 1 / Math.SQRT2 };
const PAPER = { A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594], A0: [1189, 841] };
const MAX_SIDE = 32768, MAX_PX = 300e6;
const SEAM = 32;                                  // px rendered past a tile's edge (a dot there would be cut)
const ISO = Math.atan(1 / Math.SQRT2) / DEG;      // 35.26°: isometric
const DEF = {
  view: "persp", fov: 35, elev: "S", guides: false,
  aspect: "16:9", customW: 3, customH: 2,
  size: "long", long: 7680, paper: "A1", dpi: 300,
  bg: "black", name: "",
  drawnW: 1.15, drawnA: 1, guessOn: true, guessW: 1.15, guessA: 1, guessCol: "#ffffff", heads: true, headSize: 4,
  cams: true, camsW: 1, camsA: 1, video: false,
  groundB: 1, groundW: 1, ctxB: 1, ctxW: 1,
  gFade0: null, gFade1: null,                     // the ground's fade from its camera (m); null: Live's (each camera's own)
  cFade0: FADE[0], cFade1: FADE[1], cKeep: HEIGHT_FADE[2],   // the context's: from, to (m), kept 45 m up
  grad: "motus", stops: ["#3b1a6b", "#ff8a3d"], lo: 1, hi: 40, log: true, gamma: 1, invert: false,
  cam: null,                                      // the photo camera, kept for the site it was set on
};
const ELEV = { N: 180, E: 270, S: 0, W: 90 };     // seen from the south: looking north (0°)

export function makePhoto(api) {
  const { renderer, scene3 } = api;
  const st = { ...DEF, ...load() };
  st.stops = Array.isArray(st.stops) && st.stops.length >= 2 ? st.stops : DEF.stops.slice();
  const pc = new THREE.PerspectiveCamera(35, 1, 0.05, 1e5);
  const oc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.5, 12000);
  const V = { target: new THREE.Vector3(), az: 0, el: 35, dist: 100, worldH: 100, plan: 0 };   // the photo camera
  let active = false, built = false, saved = null, busy = false, drag = null, rect = { x: 0, y: 0, w: 1, h: 1 };
  // Walk (the user, 29 Nov: "give me a WASD walking mode"): the view first person, its pivot at the eye (G)
  let walk = false, walkT = 0;
  const held = new Set();
  const $ = (s) => document.querySelector(s);
  const panel = $("#photo-panel"), frameEl = $("#photo-frame");

  function load() { try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { return {}; } }
  /* Kept by the app too (runs/_photos/photo_mode.json): the page's storage goes with the app's port, new at every
     start (29 Nov: a restart lost the user's look). The app's copy wins when the page opens. */
  let prefsTimer = 0, prefsIn = false;
  function save() {
    const L = api.L();
    if (L && active) st.cam = { site: L.site, target: V.target.toArray(), az: V.az, el: V.el, dist: V.dist, worldH: V.worldH, plan: V.plan };
    try { localStorage.setItem(KEY, JSON.stringify(st)); } catch {}
    if (!prefsIn) return;                               // not before the app's copy is in (it would be overwritten)
    clearTimeout(prefsTimer);
    prefsTimer = setTimeout(() => api.postJson("/api/live/photo", { action: "prefs", set: st }).catch(() => {}), 600);
  }
  api.postJson("/api/live/photo", { action: "prefs" }).then((r) => {
    if (r.prefs && !active) {
      Object.assign(st, DEF, r.prefs);
      st.stops = Array.isArray(st.stops) && st.stops.length >= 2 ? st.stops : DEF.stops.slice();
      try { localStorage.setItem(KEY, JSON.stringify(st)); } catch {}
    }
  }).catch(() => {}).finally(() => { prefsIn = true; });

  // ------------------------------------------------------------------------------------------------ the camera
  const ortho = () => st.view !== "persp";
  const dirOf = (az, el) => new THREE.Vector3(Math.sin(az * DEG) * Math.cos(el * DEG), Math.cos(az * DEG) * Math.cos(el * DEG), -Math.sin(el * DEG));
  const elNow = () => (st.view === "plan" ? 90 : st.view === "elev" ? 0 : V.el);
  const azNow = () => (st.view === "plan" ? V.plan : V.az);

  /** The photo camera for an aspect (w / h), placed from V. */
  function cam(aspect) {
    const el = elNow(), az = azNow(), d = dirOf(az, el);
    const c = ortho() ? oc : pc;
    if (el > 89.9) c.up.set(Math.sin(az * DEG), Math.cos(az * DEG), 0);     // plan: its turn is the screen's up
    else c.up.set(0, 0, 1);
    if (ortho()) {
      const h = V.worldH / 2;
      Object.assign(oc, { left: -h * aspect, right: h * aspect, top: h, bottom: -h, zoom: 1 });
      oc.position.copy(V.target).addScaledVector(d, -4000);
    } else {
      pc.fov = st.fov; pc.aspect = aspect;
      pc.position.copy(V.target).addScaledVector(d, -V.dist);
    }
    c.lookAt(V.target);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    return c;
  }

  /** Metres a preview pixel (css) at the target. */
  const viewH = () => (ortho() ? V.worldH : 2 * V.dist * Math.tan(st.fov * DEG / 2));
  const mpp = () => viewH() / Math.max(1, rect.h);

  /** From Live's view: where it looks, from where. */
  function fromLive() {
    const c = api.camera, d = new THREE.Vector3(0, 0, -1).applyQuaternion(c.quaternion);
    const dist = Math.max(1, api.locked() ? 30 : c.position.distanceTo(api.orbit.target));
    V.target.copy(c.position).addScaledVector(d, dist);
    V.dist = dist;
    V.az = (Math.atan2(d.x, d.y) / DEG + 360) % 360;
    V.el = Math.max(-89, Math.min(89, -Math.asin(Math.max(-1, Math.min(1, d.z))) / DEG));
    V.worldH = 2 * dist * Math.tan(c.fov * DEG / 2);
    pc.near = c.near; pc.far = c.far;
    st.fov = Math.round(c.fov * 10) / 10;
  }

  /** Frame what is drawn (the layers in the view; else the cameras and the ground they reach). */
  function fit() {
    const pts = api.scenePoints();
    if (!pts.length) { say("Fit: nothing in the view", true); return; }
    const a = aspect(), c = cam(a), inv = c.matrixWorldInverse;
    const box = new THREE.Box3(), v = new THREE.Vector3();
    for (const p of pts) box.expandByPoint(v.set(p[0], p[1], p[2]).applyMatrix4(inv));
    const ctr = box.getCenter(new THREE.Vector3()).applyMatrix4(c.matrixWorld);
    const need = 1.08 * Math.max(box.max.y - box.min.y, (box.max.x - box.min.x) / a);
    V.target.copy(ctr);
    if (ortho()) V.worldH = need;
    else V.dist = need / 2 / Math.tan(st.fov * DEG / 2) + (box.max.z - box.min.z) / 2;
    sync();
  }

  // ------------------------------------------------------------------------------------------------ the frame
  function aspect() {
    if (st.size === "paper") return st.aspect === "A port" ? 1 / Math.SQRT2 : Math.SQRT2;
    if (st.aspect === "custom") return Math.max(0.05, st.customW / Math.max(0.05, st.customH));
    return ASPECTS[st.aspect] || 16 / 9;
  }

  /** The output in pixels, its dpi and its size on paper. */
  function outSize() {
    if (st.size === "paper") {
      let [w, h] = PAPER[st.paper] || PAPER.A1;
      if (st.aspect === "A port") [w, h] = [h, w];
      return { W: Math.round(w / 25.4 * st.dpi), H: Math.round(h / 25.4 * st.dpi), dpi: st.dpi, mm: [w, h] };
    }
    const a = aspect(), L = Math.max(16, Math.round(st.long));
    const W = a >= 1 ? L : Math.round(L * a), H = a >= 1 ? Math.round(L / a) : L;
    return { W, H, dpi: st.dpi, mm: [W / st.dpi * 25.4, H / st.dpi * 25.4] };
  }

  function layout() {
    const W = window.innerWidth, H = window.innerHeight;
    const aw = W - PANEL_W - 2 * MARGIN, ah = H - BAR_H - 2 * MARGIN - 18, a = aspect();
    let w = aw, h = aw / a;
    if (h > ah) { h = ah; w = ah * a; }
    rect = { x: Math.round(MARGIN + (aw - w) / 2), y: Math.round(BAR_H + MARGIN + (ah - h) / 2), w: Math.max(1, Math.round(w)), h: Math.max(1, Math.round(h)) };
    Object.assign(frameEl.style, { left: rect.x + "px", top: rect.y + "px", width: rect.w + "px", height: rect.h + "px" });
    frameEl.classList.toggle("guides", !!st.guides);
  }

  // ------------------------------------------------------------------------------------------------ the look
  /** Widths and the like for a render k times the preview's width (1: the preview); kDev: the same in device pixels
      (the ground's lines are a device pixel wide). Visibility through the materials, so Live's own (eyes, Solo) stays. */
  function style(k = 1, kDev = 1) {
    const L = api.L();
    if (!L) return;
    const K = api.look(), look = api.groundLook();
    for (const s of [...L.spots, ...L.parked]) {
      const t = s.tracks, [, gg, gh] = t.ghost.map((o) => o.material);
      t.solid.material.linewidth = st.drawnW * k; t.solid.material.opacity = st.drawnA;
      t.guess.material.linewidth = st.guessW * k; t.guess.material.opacity = st.guessA;
      t.guess.material.visible = gg.visible = st.guessOn;
      t.headMat.visible = gh.visible = st.heads;
      t.headMat.size = st.headSize * k;
      t._ghosts();
      const line = (seg, op) => {
        if (!seg) return;
        const m = seg.material;
        m.linewidth = m.baseWidth * K.frame * st.camsW * k; m.opacity = op * st.camsA; m.visible = st.cams;
      };
      line(s.cams.ghost.frame, K.ghost); line(s.cams.ghost.foot, K.ghost);
      line(s.cams.virt.frame, K.virt); line(s.cams.virt.foot, K.virt); line(s.cams.virt.axes, 1);
      s.cams.plane.material.visible = st.video && st.cams;
      const g = s.ground.material.uniforms, [lo, hi] = api.S.ground === "C" ? look.C : look.B;
      g.lineCol.value.setScalar(lo * st.groundB);
      g.majorCol.value.setScalar(hi * st.groundB);
      g.aerialGain.value = look.aerial * st.groundB;
      g.lineScale.value = st.groundW * kDev;
      const f0 = liveFade(s);                     // the vignette: Live's, or the panel's (never past the ground's edge)
      if (st.gFade0 == null) g.fade.value.copy(f0);
      else {
        const b = Math.min(Math.max(st.gFade1 ?? f0.y, 1), f0.y), a = Math.min(Math.max(0, st.gFade0), b - 0.5);
        g.fade.value.set(a, b);
      }
    }
    const p = api.past;
    p.solidMat.linewidth = st.drawnW * k; p.solidMat.opacity = st.drawnA;
    p.guessMat.linewidth = st.guessW * k; p.guessMat.opacity = st.guessA;
    p.guessMat.visible = p.ghostGuess.visible = st.guessOn;
    p._ghosts();
    const cv = api.contextView();
    if (cv) { cv.setBrightness(st.ctxB); cv.setWidth(st.ctxW * k); cv.setFade(st.cFade0, st.cFade1, st.cKeep); }
  }

  /** The ground's fade the panel shows: the panel's, or Live's (the first camera's: each has its own). */
  function groundFade() {
    if (st.gFade0 != null) return [st.gFade0, st.gFade1];
    const L = api.L(), s = L && [...L.spots, ...L.parked][0];
    if (!s) return [FADE[0], FADE[1]];
    const f = liveFade(s);
    return [Math.round(f.x), Math.round(f.y)];
  }

  /** A spot's ground fade as Live has it (kept on its material the first time the mode changes it). */
  function liveFade(s) {
    const m = s.ground.material;
    return (m.userData.liveFade ??= m.uniforms.fade.value.clone());
  }

  /** Live's own visibility and widths again (applyLook does the rest). */
  function unstyle() {
    const L = api.L();
    if (!L) return;
    for (const s of [...L.spots, ...L.parked]) {
      const t = s.tracks;
      for (const m of [t.guess.material, t.headMat, ...t.ghost.map((o) => o.material), ...s.cams.materials()]) m.visible = true;
      s.ground.material.uniforms.lineScale.value = 1;
      s.ground.material.uniforms.fade.value.copy(liveFade(s));
    }
    api.past.guessMat.visible = api.past.ghostGuess.visible = true;
    const cv = api.contextView();
    if (cv) { cv.setBrightness(1); cv.setWidth(1); cv.setFade(); }
  }

  /** The dotted lines' dots for ppm pixels a metre at the target (the size on screen as Live's). */
  function dashes(ppm) {
    const L = api.L();
    for (const s of [...L.spots, ...L.parked]) {
      s.tracks.setDashScale(ppm);
      const f = s.cams.virt.foot.material;
      f.dashSize = 6 / ppm; f.gapSize = 5 / ppm;
    }
    api.past.setDashScale(ppm);
  }

  /** The colours: the speed ramp's mapping and the guesses' colour (Live's own when the mode is left). */
  function colours(on) {
    const m = on ? { lo: st.lo, hi: st.hi, log: st.log, gamma: st.gamma, invert: st.invert,
                     stops: st.grad === "motus" ? null : st.grad === "custom" ? st.stops : GRADIENTS[st.grad] }
      : { ...RAMP_DEFAULT, stops: null };
    const g = on ? [1, 3, 5].map((i) => parseInt(st.guessCol.slice(i, i + 2), 16) / 255) : [1, 1, 1];
    const gChanged = g.some((v, i) => Math.abs(v - GUESS_RGB[i]) > 1e-6);
    GUESS_RGB[0] = g[0]; GUESS_RGB[1] = g[1]; GUESS_RGB[2] = g[2];
    if (setRampMap(m) || gChanged) api.recolour();
    if (on) { st.lo = RAMP_MAP.lo; st.hi = RAMP_MAP.hi; st.gamma = RAMP_MAP.gamma; }   // as the mapping took them
    drawRamp();
  }

  // ------------------------------------------------------------------------------------------------ enter, leave
  function enter() {
    const L = api.L();
    if (active || !L) return;
    if (!built) build();
    api.pause();
    saved = { orbit: api.orbit.enabled, section: L.section ? [L.section.pivot.visible, L.section.helper.visible] : null };
    if (L.section) { L.section.pivot.visible = false; L.section.helper.visible = false; }   // its cut stays, not its handles
    api.orbit.enabled = false;
    const mouse = api.mouse();
    if (mouse) mouse.enabled = false;
    if (st.cam && st.cam.site === L.site) {
      const c = st.cam;
      V.target.fromArray(c.target); Object.assign(V, { az: c.az, el: c.el, dist: c.dist, worldH: c.worldH, plan: c.plan || 0 });
      pc.near = api.camera.near; pc.far = api.camera.far;
    } else fromLive();
    active = true;
    document.body.classList.add("photo-on");
    panel.hidden = false; frameEl.hidden = false;
    $("#photo-btn").setAttribute("aria-pressed", "true");
    colours(true);
    layout();
    sync();
    say("The clock is paused. Esc or Leave: Live as it was.");
  }

  function leave() {
    if (!active || busy) return;
    save();
    active = false;
    document.body.classList.remove("photo-on");
    panel.hidden = true; frameEl.hidden = true;
    $("#photo-btn").setAttribute("aria-pressed", "false");
    const L = api.L();
    unstyle();
    if (L && L.section && saved.section) [L.section.pivot.visible, L.section.helper.visible] = saved.section;
    colours(false);
    api.orbit.enabled = saved.orbit;
    const mouse = api.mouse();
    if (mouse) mouse.enabled = true;
    renderer.setScissorTest(false);
    api.restore();                       // Live's own look (widths, the ground) and size again
  }

  // ------------------------------------------------------------------------------------------------ the preview
  function render() {
    walkStep();
    layout();
    const el = renderer.domElement, Wc = el.clientWidth, Hc = el.clientHeight;
    style(1, 1);
    const c = cam(rect.w / rect.h);
    dashes(1 / mpp());
    const y = Hc - rect.y - rect.h;
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, Wc, Hc);
    renderer.setClearColor(0x0c0c0e, 1);
    renderer.clear();
    renderer.setViewport(rect.x, y, rect.w, rect.h);
    renderer.setScissor(rect.x, y, rect.w, rect.h);
    renderer.setScissorTest(true);
    renderer.setClearColor(0x000000, 1);
    renderer.render(scene3, c);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, Wc, Hc);
  }

  // ------------------------------------------------------------------------------------------------ the render
  async function renderOut() {
    if (busy) return;
    const L = api.L();
    const { W, H } = outSize();
    if (W > MAX_SIDE || H > MAX_SIDE || W * H > MAX_PX) { say(`${W} × ${H}: too large (at most ${MAX_SIDE} px a side, ${MAX_PX / 1e6} Mpx)`, true); return; }
    busy = true;
    const btn = $("#ph-render");
    btn.disabled = true;
    hold(true);                                         // the preview held still while the tiles go through the canvas
    const gl = renderer.getContext();
    const maxT = Math.min(4096, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), ...gl.getParameter(gl.MAX_VIEWPORT_DIMS)) - 2 * SEAM;
    const nx = Math.ceil(W / maxT), ny = Math.ceil(H / maxT), tw = Math.ceil(W / nx), th = Math.ceil(H / ny);
    const pr = renderer.getPixelRatio();
    const k = W / rect.w, kDev = W / (rect.w * pr);     // fat lines and dots: css px; the ground: device px
    const stamp = new Date().toTimeString().slice(0, 8).replace(/:/g, "");
    const name = (st.name || `${L.site}_${st.view === "elev" ? `elev${st.elev}` : st.view}_${stamp}`).trim();
    let id = null;
    try {
      const r0 = await api.postJson("/api/live/photo", { action: "begin", w: W, h: H, bg: st.bg, name, settings: settings() });
      id = r0.id;
      const c = cam(W / H);
      style(k, kDev);
      dashes(k / mpp());
      renderer.setPixelRatio(1);
      renderer.setScissorTest(false);
      renderer.setClearColor(0x000000, 1);
      const one = nx * ny === 1, M = one ? 0 : SEAM;
      let n = 0;
      const t0 = performance.now(), N = nx * ny;
      api.viewHide(true);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const x = i * tw, y = j * th, w = Math.min(tw, W - x), h = Math.min(th, H - y);
        progress(n / N, `Rendering ${++n} / ${N} · ${W} × ${H} · ${Math.round((performance.now() - t0) / 1000)} s`);
        if (one) c.clearViewOffset(); else c.setViewOffset(W, H, x - M, y - M, w + 2 * M, h + 2 * M);   // past its edges
        renderer.setSize(w + 2 * M, h + 2 * M, false);
        renderer.setViewport(0, 0, w + 2 * M, h + 2 * M);
        renderer.render(scene3, c);
        const buf = new Uint8Array(w * h * 4);
        gl.readPixels(M, M, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
        await sendTile(id, x, y, w, h, buf);
      }
      api.viewHide(false);
      progress(1, `Rendered in ${Math.round((performance.now() - t0) / 1000)} s · the PNG is written…`);
      const r = await api.postJson("/api/live/photo", { action: "end", id });   // answers at once: the app writes it
      id = null;
      saving(r, performance.now());
    } catch (e) {
      say(`Render: ${e.message}`, true);
      if (id) api.postJson("/api/live/photo", { action: "cancel", id }).catch(() => {});
    } finally {
      api.viewHide(false);
      pc.clearViewOffset(); oc.clearViewOffset();
      renderer.setPixelRatio(pr);
      api.resize();
      busy = false;
      hold(false);
      info();
    }
  }

  /** The PNG being written by the app (live_photo: its own thread): asked every second, the panel free meanwhile. */
  let saveSeq = 0;
  function saving(r, t0) {
    const short = r.path.split(/[\\/]/).slice(-3).join("/"), seq = ++saveSeq;
    const tick = async () => {
      if (seq !== saveSeq) return;                      // a newer render speaks now (this one is still written)
      if (busy) { setTimeout(tick, 500); return; }      // (asked first while the render is still finishing)
      let s;
      try { s = await api.postJson("/api/live/photo", { action: "status", id: r.id }); }
      catch (e) { say(`Saving ${short}: ${e.message}`, true); return; }
      if (s.error) { say(`Saving ${short}: ${s.error}`, true); return; }
      if (s.done) { say(`Saved ${short} · ${r.w} × ${r.h}`, false, r.path); return; }
      say(`Writing ${short} · ${Math.round((performance.now() - t0) / 1000)} s (you can go on)`);
      setTimeout(tick, 1000);
    };
    tick();
  }

  /* While the tiles render, the canvas is resized to each tile and nothing else is drawn: the frame shows the preview
     held still (a copy taken just before), a bar and the time under it, the panel and keys locked (a change mid-way
     would differ between tiles). */
  let holdEl = null;
  function hold(on) {
    if (!on) { if (holdEl) { holdEl.remove(); holdEl = null; } panel.inert = false; return; }
    api.viewHide(true); render(); api.viewHide(false);  // the preview drawn now, copied in the same task
    const el = renderer.domElement, pr = el.width / Math.max(1, el.clientWidth);
    const snap = document.createElement("canvas");
    snap.width = Math.max(1, Math.round(rect.w * pr)); snap.height = Math.max(1, Math.round(rect.h * pr));
    snap.getContext("2d").drawImage(el, rect.x * pr, rect.y * pr, snap.width, snap.height, 0, 0, snap.width, snap.height);
    holdEl = document.createElement("div");
    holdEl.className = "photo-hold";
    Object.assign(snap.style, { left: rect.x + "px", top: rect.y + "px", width: rect.w + "px", height: rect.h + "px" });
    const bar = document.createElement("div");
    bar.className = "ph-bar";
    Object.assign(bar.style, { left: rect.x + "px", top: rect.y + rect.h + 26 + "px", width: rect.w + "px" });
    bar.innerHTML = "<i></i><span></span>";
    holdEl.append(snap, bar);
    document.body.append(holdEl);
    panel.inert = true;
  }

  function progress(f, text) {
    if (holdEl) {
      holdEl.querySelector(".ph-bar i").style.width = `${Math.round(100 * f)}%`;
      holdEl.querySelector(".ph-bar span").textContent = text;
    }
    say(text);
  }

  /* A tile goes in bands of at most 8 MB (29 Nov: whole 49 MB tiles once stopped the window's requests), each
     given 60 s: a request that does not come back ends the render with a message, never a page waiting for ever.
     buf's rows are bottom-up (readPixels): band r0..r1 is the image's rows y + h - r1 .. y + h - r0. */
  const BAND = 8 * 1024 * 1024;
  async function sendTile(id, x, y, w, h, buf) {
    const rows = Math.max(1, Math.floor(BAND / (4 * w)));
    for (let r0 = 0; r0 < h; r0 += rows) {
      const r1 = Math.min(h, r0 + rows), body = buf.subarray(4 * w * r0, 4 * w * r1);
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 60000);
      let r;
      try {
        r = await fetch(`/api/live/photo/tile?id=${id}&x=${x}&y=${y + h - r1}&w=${w}&h=${r1 - r0}`,
                        { method: "POST", headers: { "X-Groundtrack": "1", "Content-Type": "application/octet-stream" }, body, signal: ctl.signal });
      } catch (e) {
        throw new Error(ctl.signal.aborted ? "the app did not take a tile in 60 s (restart motus and render again)" : e.message);
      } finally { clearTimeout(timer); }
      if (!r.ok) { let m = `${r.status}`; try { m = (await r.json()).error || m; } catch {} throw new Error(m); }
    }
  }

  /** Every setting of this render (the .json beside the PNG): enough to make it again. */
  function settings() {
    const L = api.L(), o = outSize();
    const look = {};
    for (const k of Object.keys(DEF)) if (!["view", "fov", "elev", "name", "cam", "guides"].includes(k)) look[k] = st[k];
    return {
      site: L.site, view: st.view, elevation_from: st.view === "elev" ? st.elev : null, fov: st.view === "persp" ? st.fov : null,
      camera: { target: V.target.toArray(), turn: azNow(), down: elNow(), dist: ortho() ? null : V.dist, height_m: ortho() ? V.worldH : null },
      scale: ortho() ? `1:${Math.round(scaleN())}` : null,
      output: { w: o.W, h: o.H, dpi: o.dpi, mm: o.mm.map((v) => Math.round(v)), aspect: st.aspect, size: st.size, paper: st.paper, bg: st.bg },
      look, ground: api.S.ground, context_flat: !!api.S.contextFlat, section: !!(L.section && L.section.enabled),
      layers: api.past.items.length, passes: [...new Set(api.past.items.map((it) => String(it.key)))],
    };
  }

  /** The orthographic scale: 1 : n on the output at its dpi. */
  function scaleN() {
    const { H, dpi } = outSize();
    return V.worldH * dpi / (H * 0.0254);
  }

  // ------------------------------------------------------------------------------------------------ the mouse
  const overView = (e) => !!(e.target && e.target.closest && e.target.closest("#stage"));
  function onDown(e) {
    if (!overView(e)) return;
    e.preventDefault(); e.stopPropagation();       // Live's orbit, picking and steering never see it
    const inside = e.clientX >= rect.x - 4 && e.clientX <= rect.x + rect.w + 4 && e.clientY >= rect.y - 4 && e.clientY <= rect.y + rect.h + 4;
    if (busy || !inside) return;
    const pan = e.button === 2 || e.button === 1 || e.shiftKey || (st.view === "plan" && e.button === 0 && !e.altKey);
    drag = { x: e.clientX, y: e.clientY, id: e.pointerId, kind: pan ? "pan" : "turn" };
  }
  function onMove(e) {
    if (!drag || e.pointerId !== drag.id) return;
    e.stopPropagation();
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY;
    if (drag.kind === "pan") {
      const c = cam(rect.w / rect.h), m = walk ? 0.03 : mpp();
      const right = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 1);
      V.target.addScaledVector(right, -dx * m).addScaledVector(up, dy * m);
    } else if (st.view === "plan") V.plan = (V.plan - dx * 0.3 + 360) % 360;
    else {
      V.az = (V.az - dx * 0.3 + 360) % 360;
      if (st.view !== "elev") V.el = Math.max(st.view === "axo" ? 1 : -89, Math.min(89, V.el + dy * 0.3));
    }
    sync(true);
  }
  function onUp(e) { if (drag && e.pointerId === drag.id) { drag = null; e.stopPropagation(); save(); } }
  function onWheel(e) {
    if (!overView(e)) return;
    e.preventDefault(); e.stopPropagation();
    if (busy) return;
    const f = Math.pow(1.0015, e.deltaY);
    if (ortho()) {
      const c = cam(rect.w / rect.h), m = mpp();
      const u = e.clientX - (rect.x + rect.w / 2), v = (rect.y + rect.h / 2) - e.clientY;   // about the pointer
      const right = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 1);
      V.target.addScaledVector(right, u * m * (1 - f)).addScaledVector(up, v * m * (1 - f));
      V.worldH = Math.max(0.5, Math.min(20000, V.worldH * f));
    } else if (walk) V.target.addScaledVector(dirOf(V.az, V.el), -e.deltaY * 0.01 * (e.shiftKey ? 4 : 1));   // a step along the view
    else V.dist = Math.max(0.5, Math.min(20000, V.dist * f));
    sync(true);
    if (walk) save();
  }
  window.addEventListener("pointerdown", (e) => { if (active) onDown(e); }, true);
  window.addEventListener("pointermove", (e) => { if (active) onMove(e); }, true);
  window.addEventListener("pointerup", (e) => { if (active) onUp(e); }, true);
  window.addEventListener("contextmenu", (e) => { if (active && overView(e)) e.preventDefault(); }, true);
  window.addEventListener("wheel", (e) => { if (active) onWheel(e); }, { capture: true, passive: false });
  window.addEventListener("keyup", (e) => {
    const had = held.size;
    held.delete(e.code);
    if (e.key === "Shift") held.delete("Shift");
    if (active && walk && had && !held.size) save();
  }, true);
  window.addEventListener("blur", () => held.clear());

  /** Walk on / off. On: the pivot comes to the eye (0.3 m ahead), the camera where it is; off: the pivot 20 m ahead. */
  function setWalk(on) {
    if (!active) return;
    if (on && st.view !== "persp") setView("persp");
    const d = dirOf(V.az, V.el), C = V.target.clone().addScaledVector(d, -V.dist);
    walk = !!on; held.clear();
    V.dist = walk ? 0.3 : 20;
    V.target.copy(C).addScaledVector(d, V.dist);
    const b = $("#ph-walk");
    if (b) b.setAttribute("aria-pressed", String(walk));
    const h = $("#ph-walk-hint");
    if (h) h.hidden = !walk;
    sync(); save();
  }

  /** Each frame while walking: W A S D along the ground, Q / E down / up, Shift faster (4 m/s, 16). */
  function walkStep() {
    const now = performance.now(), dt = Math.min(0.1, (now - (walkT || now)) / 1000);
    walkT = now;
    if (!walk || !held.size || busy) return;
    const fw = dirOf(V.az, 0), rt = dirOf(V.az + 90, 0), m = new THREE.Vector3();
    if (held.has("KeyW")) m.add(fw);
    if (held.has("KeyS")) m.sub(fw);
    if (held.has("KeyD")) m.add(rt);
    if (held.has("KeyA")) m.sub(rt);
    if (held.has("KeyE")) m.z += 0.6;
    if (held.has("KeyQ")) m.z -= 0.6;
    if (m.lengthSq() < 1e-9) return;
    V.target.addScaledVector(m, (held.has("Shift") ? 16 : 4) * dt);
  }

  /** Live's keys while the mode is on (live.js hands them here). */
  function key(e) {
    const t = e.target, typing = t && (/^(SELECT|TEXTAREA)$/.test(t.tagName) || (t.tagName === "INPUT" && !["range", "checkbox", "button"].includes(t.type)));
    if (busy) { e.preventDefault(); return; }         // rendering: nothing changes mid-way
    if (e.key === "Escape") { if (typing) t.blur(); else leave(); e.preventDefault(); return; }
    if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Shift") held.add("Shift");
    if (walk && /^Key[WASDQE]$/.test(e.code)) { held.add(e.code); e.preventDefault(); return; }
    if (e.key === "g" || e.key === "G") { setWalk(!walk); e.preventDefault(); return; }
    const views = { 1: "plan", 2: "axo", 3: "elev", 4: "persp" };
    if (views[e.key]) { setView(views[e.key]); e.preventDefault(); }
    else if (e.key === "f" || e.key === "F") { fit(); e.preventDefault(); }
    else if (e.key === "r" || e.key === "R") { leave(); e.preventDefault(); }
  }

  function setView(v) {
    if (v === st.view) return;
    if (walk && v !== "persp") { walk = false; held.clear(); V.dist = 20; const b = $("#ph-walk"); if (b) b.setAttribute("aria-pressed", "false"); const h = $("#ph-walk-hint"); if (h) h.hidden = true; }
    const h = viewH(), was = ortho();
    st.view = v;
    if (ortho() && !was) V.worldH = h;                                  // the same size of view
    if (!ortho() && was) V.dist = h / 2 / Math.tan(st.fov * DEG / 2);
    if (v === "elev") V.az = ELEV[st.elev];
    if (v === "axo" && (V.el < 5 || V.el > 85)) V.el = ISO;
    sync();
  }

  // ------------------------------------------------------------------------------------------------ the panel
  function build() {
    built = true;
    const sec = (title, body) => `<section><h3 class="label">${title}</h3>${body}</section>`;
    const opts = (g, list) => `<div class="opts" data-pg="${g}">${list.map(([v, t, tip]) => `<button data-v="${v}" title="${tip || t}">${t}</button>`).join("")}</div>`;
    const num = (id, label, min, max, step, tip) =>
      `<label class="pslider" title="${tip || label}"><span class="label">${label}</span><input type="range" data-k="${id}" min="${min}" max="${max}" step="${step}"><input type="number" class="pnum" data-k="${id}" step="${step}"></label>`;
    const chk = (id, label, tip) => `<label class="check" title="${tip || label}"><input type="checkbox" data-k="${id}"> ${label}</label>`;
    panel.innerHTML = [
      `<div class="ph-head"><h2 class="label">Photo</h2><span class="ph-esc">Esc</span><div class="grow"></div><button class="btn sm" id="ph-leave" title="Back to Live as it was (Esc, R)">Leave</button></div>`,
      sec("View <span class=\"key\">1–4</span>", opts("view", [["plan", "Plan", "Plan: straight down, orthographic (1)"], ["axo", "Axo", "Axonometric: parallel, at an angle (2)"],
          ["elev", "Elev", "Elevation: level, orthographic (3)"], ["persp", "Persp", "Perspective, with an FOV (4)"]]) +
        `<div data-show="elev">${opts("elev", [["N", "From N", "Standing north, looking south"], ["E", "From E", "Standing east, looking west"], ["S", "From S", "Standing south, looking north"], ["W", "From W", "Standing west, looking east"]])}</div>` +
        `<div data-show="axo">${opts("axopre", [["iso", "Iso", "Isometric: 35.26° down"], ["30", "30°"], ["45", "45°"], ["60", "60°"]])}</div>` +
        num("az", "Turn", 0, 360, 0.1, "Which way the view looks: degrees from north (plan: the screen's up)") +
        num("el", "Down", -89, 89, 0.1, "How far the view looks down (degrees; below 0: up)") +
        `<div data-show="persp">${num("fov", "FOV", 5, 120, 0.1, "The field of view: degrees, top to bottom of the frame")}<p class="hint" id="ph-lens"></p></div>` +
        `<div data-show="ortho">${num("worldH", "Height", 1, 2000, 0.1, "The frame's height in metres")}` +
        `<label class="pslider" title="The scale on the output at its dpi; type one to set it"><span class="label">Scale</span><span class="ph-one">1 :</span><input type="number" class="pnum" id="ph-scale" min="1" step="1"></label></div>` +
        `<div class="row"><button class="btn sm" id="ph-fit" title="Frame what is drawn (F)">Fit <span class="key">F</span></button><button class="btn sm" id="ph-live" title="Where Live's view looked from">Live's view</button><div class="grow"></div>${chk("guides", "Thirds", "Thirds and the centre over the frame (not rendered)")}</div>` +
        `<div class="row"><button class="btn sm" id="ph-walk" aria-pressed="false" title="Walk: the view first person (G)">Walk <span class="key">G</span></button><p class="hint grow" id="ph-walk-hint" hidden>W A S D · Q / E down / up · Shift faster · drag looks · wheel steps</p></div>`),
      sec("Frame", opts("aspect", [["16:9", "16:9"], ["2.39:1", "2.39"], ["3:2", "3:2"], ["4:3", "4:3"], ["1:1", "1:1"], ["4:5", "4:5"], ["9:16", "9:16"]]) +
        opts("aspect", [["A land", "A ↔", "A paper, landscape (√2)"], ["A port", "A ↕", "A paper, portrait"], ["custom", "Custom"]]) +
        `<div data-show="custom">${num("customW", "W", 0.1, 10, 0.01, "Width")}${num("customH", "H", 0.1, 10, 0.01, "Height")}</div>` +
        opts("size", [["long", "Pixels", "The long side in pixels"], ["paper", "Paper", "A paper size at the dpi"]]) +
        `<div data-show="long">${opts("longpre", [["3840", "4K"], ["7680", "8K"], ["15360", "16K"], ["23040", "24K"]])}${num("long", "Long", 256, 32768, 1, "The long side in pixels")}</div>` +
        `<div data-show="paper">${opts("paper", Object.keys(PAPER).map((p) => [p, p]))}</div>` +
        num("dpi", "dpi", 72, 1200, 1, "Dots an inch: the paper's pixels and the scale's") +
        `<p class="hint" id="ph-out"></p>`),
      sec("Lines", num("drawnW", "Drawn", 0.1, 12, 0.05, "The drawn lines' width (px of the preview)") + num("drawnA", "Opacity", 0, 1, 0.01, "The drawn lines' opacity") +
        chk("guessOn", "Guessed (dotted)", "The guessed lines (where a track was guessed)") + num("guessW", "Width", 0.1, 12, 0.05, "The guessed lines' width") +
        num("guessA", "Opacity", 0, 1, 0.01, "The guessed lines' opacity") +
        `<label class="pslider" title="The guessed lines' colour"><span class="label">Colour</span><input type="color" data-k="guessCol"></label>` +
        chk("heads", "Moving dots") + num("headSize", "Size", 0.5, 20, 0.1, "The moving dots' size (px)") +
        chk("cams", "Cameras") + num("camsW", "Width", 0.1, 8, 0.05, "The cameras' lines, times Live's") + num("camsA", "Opacity", 0, 1, 0.01, "The cameras' lines, times Live's") +
        chk("video", "Video picture", "The video in the cameras' picture planes (where Live has it on)")),
      sec("Colour <span class=\"hint\">speed</span>", opts("grad", [["motus", "motus"], ["viridis", "Viridis"], ["magma", "Magma"], ["inferno", "Inferno"]]) +
        opts("grad", [["plasma", "Plasma"], ["grey", "Grey"], ["custom", "Custom"]]) +
        `<div data-show="gcustom"><div class="ph-stops" id="ph-stops"></div></div>` +
        `<canvas class="ph-ramp" id="ph-ramp" width="256" height="12"></canvas><div class="ph-ramp-l"><span id="ph-lo-l"></span><span id="ph-hi-l"></span></div>` +
        num("lo", "Low", 0, 20, 0.01, "Speed (m/s) at the gradient's start: slower is all start") + num("hi", "High", 0.5, 120, 0.1, "Speed (m/s) at its end: faster is all end") +
        opts("scale", [["log", "Log", "Even steps of ratio (as Live)"], ["lin", "Linear", "Even steps of m/s"]]) +
        num("gamma", "Gamma", 0.1, 5, 0.01, "Below 1: more of the gradient's end; above 1: more of its start") +
        `<div class="row">${chk("invert", "Invert")}<div class="grow"></div><button class="btn sm" id="ph-col-reset" title="The colours as Live draws them: motus, log 1 to 40 m/s">Live's colours</button></div>`),
      sec("Ground", opts("ground", [["A", "Aerial"], ["B", "Contours"], ["C", "Grid"], ["D", "Context"], ["none", "Off"]]) +
        `<div data-show="gnd">${num("groundB", "Opacity", 0, 4, 0.01, "The ground's opacity (1: Live's; above 1 brighter). On black, and in a transparent render's alpha, its brightness is its opacity")}` +
        `<div data-show="gline">${num("groundW", "Width", 0.25, 8, 0.05, "The contours' and the grid's lines (1: a pixel)")}</div>` +
        num("gFade0", "Fade at", 0, 1000, 1, "Vignette: the ground full up to this far from its camera, then fading (m)") +
        num("gFade1", "Gone at", 1, 1000, 1, "Vignette: gone this far from its camera (m; at most the ground's edge)") +
        `<div class="row"><p class="hint grow" id="ph-gfade"></p><button class="btn sm" data-fade-reset title="The ground's fade as Live has it (each camera's own)">Live's fade</button></div></div>` +
        `<div data-show="ctx">${chk("ctxflat", "Context flat", "Only what lies on the ground")}${num("ctxB", "Opacity", 0, 4, 0.01, "The context lines' opacity (1: Live's; above 1 brighter). On black, and in a transparent render's alpha, their brightness is their opacity")}${num("ctxW", "Width", 0.1, 8, 0.05, "The context lines' width (px)")}` +
        num("cFade0", "Fade at", 0, 2000, 1, "Vignette: the context lines full up to this far from the nearest camera, then fading (m; Live's 90)") +
        num("cFade1", "Gone at", 1, 2000, 1, "Vignette: gone this far from the nearest camera (m; Live's 240)") +
        num("cKeep", "Up high", 0, 1, 0.01, "How much of their brightness the lines keep 45 m up (1: none lost with height; Live's 0.55)") +
        `<div class="row"><div class="grow"></div><button class="btn sm" data-fade-reset title="The context's fade as Live has it">Live's fade</button></div></div>`),
      sec("Render", opts("bg", [["black", "Black"], ["transparent", "Transparent", "Alpha from brightness: over black it is the black render exactly"]]) +
        `<label class="pslider wide" title="The file's name (runs/_photos/<day>/); empty: site, view and time"><span class="label">Name</span><input type="text" class="ptext" id="ph-name" placeholder="site_view_time" spellcheck="false"></label>` +
        `<button class="btn" id="ph-render" title="Render the frame at the output's size into runs/_photos/">Render PNG</button><p class="hint ph-say" id="ph-say"></p>`),
    ].join("");
    panel.addEventListener("click", (e) => {
      const b = e.target.closest("[data-pg] button");
      if (!b) return;
      const g = b.parentElement.dataset.pg, v = b.dataset.v;
      if (g === "view") setView(v);
      else if (g === "elev") { st.elev = v; V.az = ELEV[v]; }
      else if (g === "axopre") V.el = v === "iso" ? ISO : +v;
      else if (g === "longpre") { st.long = +v; st.size = "long"; }
      else if (g === "aspect") { st.aspect = v; if (st.size === "paper" && !v.startsWith("A")) st.size = "long"; }
      else if (g === "paper") { st.paper = v; if (!st.aspect.startsWith("A")) st.aspect = "A land"; }
      else if (g === "size") { st.size = v; if (v === "paper" && !st.aspect.startsWith("A")) st.aspect = "A land"; }
      else if (g === "grad") { st.grad = v; colours(true); }
      else if (g === "scale") { st.log = v === "log"; if (st.log && st.lo <= 0) st.lo = 0.1; colours(true); }
      else if (g === "ground") api.setGround(v);
      else if (g === "bg") st.bg = v;
      sync();
    });
    panel.addEventListener("input", (e) => {
      const el = e.target, k = el.dataset.k;
      if (!k) return;
      const v = el.type === "checkbox" ? el.checked : el.type === "color" ? el.value : +el.value;
      if (el.type === "number" && (el.value === "" || !Number.isFinite(v))) return;
      if (k === "az") { if (st.view === "plan") V.plan = v; else V.az = v; }
      else if (k === "el") V.el = v;
      else if (k === "worldH") V.worldH = Math.max(0.5, v);
      else if (k === "ctxflat") api.setContextFlat(v);
      else if (k === "gFade0" || k === "gFade1") {
        const f = groundFade();
        if (st.gFade0 == null) { st.gFade0 = f[0]; st.gFade1 = f[1]; }
        st[k] = v;
        if (k === "gFade0" && st.gFade1 <= v) st.gFade1 = v + 1;
        if (k === "gFade1" && st.gFade0 >= v) st.gFade0 = Math.max(0, v - 1);
      }
      else if (k === "cFade0" || k === "cFade1") {
        st[k] = v;
        if (k === "cFade0" && st.cFade1 <= v) st.cFade1 = v + 1;
        if (k === "cFade1" && st.cFade0 >= v) st.cFade0 = Math.max(0, v - 1);
      }
      else st[k] = v;
      if (["lo", "hi", "gamma", "invert", "guessCol"].includes(k)) colours(true);
      sync(el);
    });
    $("#ph-scale").addEventListener("change", (e) => {
      const n = +e.target.value, { H, dpi } = outSize();
      if (n > 0) { V.worldH = n * H * 0.0254 / dpi; sync(); }
    });
    $("#ph-name").addEventListener("input", (e) => { st.name = e.target.value; save(); });
    $("#ph-leave").onclick = () => leave();
    $("#ph-fit").onclick = () => fit();
    $("#ph-walk").onclick = () => setWalk(!walk);
    $("#ph-live").onclick = () => { fromLive(); sync(); };
    $("#ph-render").onclick = () => renderOut();
    for (const b of panel.querySelectorAll("[data-fade-reset]")) b.onclick = () => {
      if (api.S.ground === "D") Object.assign(st, { cFade0: FADE[0], cFade1: FADE[1], cKeep: HEIGHT_FADE[2] });
      else Object.assign(st, { gFade0: null, gFade1: null });
      sync();
    };
    $("#ph-col-reset").onclick = () => { Object.assign(st, { grad: "motus", lo: 1, hi: 40, log: true, gamma: 1, invert: false }); colours(true); sync(); };
    stopsUi();
  }

  function stopsUi() {
    const el = $("#ph-stops");
    el.innerHTML = st.stops.map((c, i) => `<input type="color" value="${c}" data-i="${i}" title="Stop ${i + 1}">`).join("") +
      `<button class="btn sm" data-add title="Another stop">+</button>${st.stops.length > 2 ? `<button class="btn sm" data-del title="The last stop away">−</button>` : ""}`;
    el.oninput = (e) => { const i = e.target.dataset.i; if (i != null) { st.stops[+i] = e.target.value; colours(true); save(); } };
    el.onclick = (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.dataset.add != null && st.stops.length < 8) st.stops.push(st.stops[st.stops.length - 1]);
      else if (b.dataset.del != null) st.stops.pop();
      else return;
      stopsUi(); colours(true); save();
    };
  }

  function drawRamp() {
    const c = $("#ph-ramp");
    if (!c) return;
    const g = c.getContext("2d"), lut = RAMP_MAP.lut, img = g.createImageData(256, 1);
    for (let i = 0; i < 256; i++) {
      const x = RAMP_MAP.invert ? 255 - i : i, j = 3 * x;
      img.data[4 * i] = lut[j] * 255; img.data[4 * i + 1] = lut[j + 1] * 255; img.data[4 * i + 2] = lut[j + 2] * 255; img.data[4 * i + 3] = 255;
    }
    for (let y = 0; y < c.height; y++) g.putImageData(img, 0, y);
    $("#ph-lo-l").textContent = `${+st.lo.toFixed(2)} m/s`;
    $("#ph-hi-l").textContent = `${st.log ? "log · " : "linear · "}${st.gamma !== 1 ? `γ ${+st.gamma.toFixed(2)} · ` : ""}${+st.hi.toFixed(2)} m/s`;
  }

  /** The panel shows the settings (not the field being typed in: from). */
  function sync(from) {
    if (!built) return;
    const gf = groundFade();
    const vals = { ...st, az: azNow(), el: elNow(), worldH: V.worldH, gFade0: gf[0], gFade1: gf[1] };
    for (const el of panel.querySelectorAll("[data-k]")) {
      const k = el.dataset.k;
      if (el === from && el.type === "number") continue;
      if (k === "ctxflat") { el.checked = !!api.S.contextFlat; continue; }
      if (el.type === "checkbox") el.checked = !!vals[k];
      else if (el.type === "color") el.value = vals[k];
      else if (vals[k] != null) el.value = el.type === "number" ? String(+(+vals[k]).toFixed(+el.step >= 1 ? 0 : 2)) : vals[k];
    }
    const pressed = (g, v) => panel.querySelectorAll(`[data-pg="${g}"] button`).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === v)));
    pressed("view", st.view); pressed("elev", st.view === "elev" && Math.abs(V.az - ELEV[st.elev]) < 0.01 ? st.elev : "");
    pressed("aspect", st.aspect); pressed("size", st.size); pressed("paper", st.paper);
    pressed("longpre", String(st.long)); pressed("grad", st.grad); pressed("scale", st.log ? "log" : "lin"); pressed("bg", st.bg);
    pressed("ground", api.S.ground); pressed("axopre", Math.abs(V.el - ISO) < 0.01 ? "iso" : String(Math.round(V.el * 100) / 100));
    const show = { elev: st.view === "elev", axo: st.view === "axo", persp: st.view === "persp", ortho: ortho(), custom: st.aspect === "custom",
                   long: st.size === "long", paper: st.size === "paper", gcustom: st.grad === "custom", ctx: api.S.ground === "D",
                   gnd: ["A", "B", "C"].includes(api.S.ground), gline: api.S.ground === "B" || api.S.ground === "C" };
    for (const el of panel.querySelectorAll("[data-show]")) el.hidden = !show[el.dataset.show];
    for (const el of panel.querySelectorAll('[data-k="el"]')) el.disabled = st.view === "plan" || st.view === "elev";
    $("#ph-gfade").textContent = st.gFade0 == null ? "Live's: each camera's own" : "the same for every camera";
    const nm = $("#ph-name");
    if (document.activeElement !== nm) nm.value = st.name;
    drawRamp();
    info();
    if (!drag) save();
  }

  function info() {
    const o = outSize(), mp = o.W * o.H / 1e6;
    const tooBig = o.W > MAX_SIDE || o.H > MAX_SIDE || o.W * o.H > MAX_PX;
    $("#ph-out").innerHTML = `${o.W} × ${o.H} px · ${mp.toFixed(1)} Mpx<br>${Math.round(o.mm[0])} × ${Math.round(o.mm[1])} mm at ${o.dpi} dpi` +
      (tooBig ? `<br><b>Too large: at most ${MAX_SIDE} px a side, ${MAX_PX / 1e6} Mpx</b>` : "");
    $("#ph-render").disabled = busy || tooBig;
    const sc = $("#ph-scale");
    if (document.activeElement !== sc) sc.value = ortho() ? String(Math.round(scaleN())) : "";
    $("#ph-lens").textContent = `≈ ${Math.round(12 / Math.tan(st.fov * DEG / 2))} mm lens (full frame, the frame's height)`;
    const what = st.view === "persp" ? `Perspective · FOV ${st.fov}°` : st.view === "plan" ? "Plan" : st.view === "elev" ? `Elevation · ${Math.round(V.az)}°` : `Axo · ${V.el.toFixed(1)}°`;
    frameEl.dataset.info = `${what}${ortho() ? ` · 1:${Math.round(scaleN())} at ${o.dpi} dpi` : ""} · ${o.W} × ${o.H}`;
  }

  function say(msg, bad = false, path = null) {
    const el = $("#ph-say");
    if (!el) return;
    el.textContent = msg;
    el.classList.toggle("bad", !!bad);
    if (path) {
      for (const [label, folder] of [["Open", false], ["Folder", true]]) {      // the PNG, or Explorer with it selected
        const b = document.createElement("button");
        b.className = "btn sm"; b.textContent = label;
        b.title = folder ? "Its folder, the PNG selected" : "The PNG in the image viewer";
        b.onclick = () => api.postJson("/api/live/photo", { action: "open", path, folder }).catch((e) => say(`Open: ${e.message}`, true));
        el.append(" ", b);
      }
    }
  }

  return {
    get active() { return active; },
    get busy() { return busy; },
    enter, leave, render, key, fit,
    toggle() { if (active) leave(); else enter(); },
  };
}
