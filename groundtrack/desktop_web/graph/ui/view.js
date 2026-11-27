/* motus · Nodes: the view. What the definition gives (the engine's paths, core/paths.js) drawn as Live draws
   a pass, with Live's own parts (ui/engine.js hands them over: live/lines.js, live/scene.js,
   live/projection.js on three.js): solid lines 1.15 px in the speed ramp as Live reads it (log, 1-40 m/s),
   the machine's guesses as white dots, a head on every path the clock is on, each camera's own ground (its
   terrain with 1 m contours, its aerial at 30 % where it has no relief; ?ground=A, B or C) and Live's lens
   (35 degrees).
   A node's paths are written once into Live's segment buffers, in the order of their time, so the clock
   only says how many are drawn. Walls (Extrude By: the datum "height") are the one thing Live has not.
   What other nodes give is drawn too (what, extras): points as Live's heads (4 px dots), planes as a small frame
   (their x and y axis, 1 m, the y greyer), meshes ({ kind: "mesh", P, tri, colour? }) in the walls' look: faint
   faces and their edges as Live's lines.
   From Live also: each camera's frame and its footprint on the ground (scene.js makeCameras, the start camera's
   white ghost; ?cameras=0 or setCameras), cause mode (C, ?cause=1, or a look coloured by "cause": the guesses
   Live caused violet, the footage's white, the solid lines dimmed) and birds beige (a path whose class is bird).
   The camera turns all the way round: under the ground, over the top. */
(function () {
  "use strict";
  const M = window.M, G = window.Graph, E = window.MotusEngine, L = E && E.live, THREE = L && L.THREE;
  const V = window.View = { ok: false, auto: true, clock: 0, playing: false, preset: "axo", head: 0, shown: 0, ms: 0, onclock: null };
  const RAD = Math.PI / 180, clamp = M.clamp;
  const PRESET = { plan: { az: 0, el: 90 }, axo: { az: -34, el: 36 } };
  V.PRESET = PRESET;
  const cam = V.cam = { tx: 0, ty: 0, tz: 0, az: PRESET.axo.az, el: PRESET.axo.el, h: 90 };       // what it looks at (m), azimuth / elevation (deg, any), half the height seen there (m)
  const FOV = 35, TAN = Math.tan(FOV / 2 * RAD);                        // live.js: the view's lens
  const WIDTH = 1.15, HEAD = 4, LIFT = 0.05;                            // tracks.js: a line's width (px), a head (px), above the ground (m)
  const WALL = 0.17, POST = 2.5, GONE = 0.2;                            // a wall's fill; a post every 2.5 m; a head stays 0.2 s after its path's end
  let renderer, scene, camera, cv, D, cw = 1, ch = 1, ox = 0, oy = 0, exact = false, dpr = 1, dirty = true, drag = null, glide = null, zoomGoal = null, zoomAt = null, rate = 1;
  const TICK = 1, EDGE = 0.45, DIM = 0.3;                               // a plane's axes (m); a mesh's edges; tracks.js DIM: the solid lines in cause mode
  let BEIGE = [226 / 255, 206 / 255, 168 / 255], VIOLET = [0x9b / 255, 0x82 / 255, 0xd9 / 255];      // tracks.js BEIGE, scene.js VIOLET: Live's own once its modules are in (init)
  const here = typeof document !== "undefined" && document.currentScript ? document.currentScript.src : "";
  const asked = typeof location !== "undefined" ? new URLSearchParams(location.search) : new Map();
  V.cause = asked.get("cause") === "1"; V.cameras = asked.get("cameras") !== "0";
  let liveParts = null;          // Live's scene.js and tracks.js, asked for once (init)
  const draws = new Map();       // node id -> what it draws: Live's segments of its paths, and how it fades in or out
  const grounds = [], frames = [];

  /* ---------- what a wire's value draws, if it is not paths ---------- */
  const isMesh = (m) => !!m && m.kind === "mesh" && !!m.P && !!m.tri;
  const told = new WeakMap();    // a column -> what it draws: the same answer (the same arrays) while the column is the same
  /** A tree of points (stride 3), planes (stride 9: origin, x, y) or meshes (a plain column of { kind: "mesh", P, tri,
      colour? }) as { points } / { planes } / { meshes }; anything else (numbers, vectors, text, paths): null. */
  V.what = (v, type) => {
    if (!v || !v.count || !v.values || (E && v.values instanceof E.Paths)) return null;
    const a = v.values;
    if (told.has(a)) return told.get(a);
    let w = null;
    if (v.stride === 1 && Array.isArray(a)) { const m = a.filter(isMesh); if (m.length) w = { meshes: m }; }
    else if (type === "point" && v.stride === 3) w = { points: a instanceof Float32Array ? a : Float32Array.from(a) };
    else if (type === "plane" && v.stride === 9) w = { planes: a };
    told.set(a, w);
    return w;
  };
  /** A mesh's edges, each once: pairs of vertex numbers from its faces (3 a face). */
  V.edges = (tri, nv) => {
    const keys = new Float64Array(tri.length);
    let k = 0;
    for (let f = 0; f + 2 < tri.length; f += 3) for (let e = 0; e < 3; e++) {
      const a = tri[f + e], b = tri[f + (e + 1) % 3];
      if (a === b || a >= nv || b >= nv) continue;
      keys[k++] = a < b ? a * nv + b : b * nv + a;
    }
    const s = keys.subarray(0, k).sort(), out = new Uint32Array(2 * k);
    let m = 0;
    for (let i = 0; i < k; i++) if (!i || s[i] !== s[i - 1]) { out[m++] = Math.floor(s[i] / nv); out[m++] = s[i] % nv; }
    return out.subarray(0, m);
  };

  /* ---------- a node's paths as Live's segments ---------- */
  const WALL_VS = `attribute vec3 col; attribute float up; attribute float tt; varying vec3 vC; varying float vUp; varying float vT;
void main() { vC = col; vUp = up; vT = tt; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  const WALL_FS = `uniform float uAlpha; uniform float uTrim; varying vec3 vC; varying float vUp; varying float vT;
void main() { if (vT > uTrim) discard; gl_FragColor = vec4(vC, uAlpha * ${WALL} * (0.34 + 0.66 * vUp * vUp)); }`;
  const ramp = (x, out, o) => { const i = 3 * Math.min(255, Math.floor(clamp(x, 0, 1) * 256)); out[o] = L.RAMP[i]; out[o + 1] = L.RAMP[i + 1]; out[o + 2] = L.RAMP[i + 2]; };
  const upTo = (a, t) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] <= t) lo = m + 1; else hi = m; } return lo; };      // how many of a (rising) are <= t
  const MESH_VS = `attribute vec3 col; varying vec3 vC;
void main() { vC = col; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  const MESH_FS = `uniform float uAlpha; varying vec3 vC;
void main() { gl_FragColor = vec4(vC, uAlpha * ${WALL}); }`;
  /** A preview node's one colour (d.tint, 0xrrggbb; ui/graph.js solve) as [r, g, b] 0 to 1; null: the look's own colours. */
  const tintOf = (d) => (typeof d.tint === "number" ? [(d.tint >> 16 & 255) / 255, (d.tint >> 8 & 255) / 255, (d.tint & 255) / 255] : null);
  function free(q) {
    if (!q.group) return;
    scene.remove(q.group);
    for (const s of q.segs) s.dispose();
    if (q.walls3) { q.walls3.geometry.dispose(); q.walls3.material.dispose(); }
    if (q.heads) { q.heads.geometry.dispose(); q.heads.material.map.dispose(); q.heads.material.dispose(); }
    for (const o of q.dots || []) { o.geometry.dispose(); o.material.map.dispose(); o.material.dispose(); }
    for (const o of q.faces || []) { o.geometry.dispose(); o.material.dispose(); }
    q.group = null;
  }
  function build(q, d) {
    free(q);
    if (d.batch) paths(q, d);
    else { q.group = new THREE.Group(); q.segs = []; q.parts = []; q.walls3 = null; q.heads = null; q.headsAt = null; }
    extras(q, d);
    scene.add(q.group);
    q.at = undefined;
  }
  /* points, planes and meshes: what a node gives beside paths */
  function extras(q, d) {
    const w = WIDTH * dpr, line = () => L.lineMaterial({ width: w, vertexColors: true });
    q.dots = []; q.faces = [];
    const tint = tintOf(d);
    const count = (list, per) => (list || []).reduce((s, a) => s + Math.floor(a.length / per), 0);
    const np = count(d.points, 3), npl = count(d.planes, 9);
    if (np) {                                                             // as Live's heads: a round dot, 4 px, white (a point carries no speed)
      const p = new Float32Array(3 * np);
      let o = 0;
      for (const a of d.points) { p.set(a.subarray(0, 3 * Math.floor(a.length / 3)), o); o += 3 * Math.floor(a.length / 3); }
      for (let i = 2; i < p.length; i += 3) p[i] += LIFT;
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(p, 3));
      const dots = new THREE.Points(g, new THREE.PointsMaterial({ size: HEAD * dpr, sizeAttenuation: false, color: tint ? d.tint : 0xffffff, map: L.dotTexture(), alphaTest: 0.5, transparent: true, depthWrite: false }));
      dots.frustumCulled = false; dots.renderOrder = 12;
      q.dots.push(dots); q.group.add(dots);
    }
    if (npl) {                                                            // a frame: the x axis white, the y axis grey, from the origin
      const s = new L.Segs(2 * npl, line(), { order: 11 });
      let k = 0;
      for (const a of d.planes) for (let i = 0; i + 8 < a.length; i += 9) {
        const x = a[i], y = a[i + 1], z = a[i + 2] + LIFT;
        if (x !== x) continue;
        s.set(k++, x, y, z, x + TICK * a[i + 3], y + TICK * a[i + 4], z + TICK * a[i + 5], 1, 1, 1);
        s.set(k++, x, y, z, x + TICK * a[i + 6], y + TICK * a[i + 7], z + TICK * a[i + 8], 0.5, 0.5, 0.5);
      }
      s.commit(k);
      q.segs.push(s); q.parts.push({ s, t: null, a: 1 }); q.group.add(s.obj);
    }
    const ms = d.meshes || [];
    let nv = 0, nt = 0;
    for (const m of ms) { nv += Math.floor(m.P.length / 3); nt += Math.floor(m.tri.length / 3); }
    if (nv && nt) {                                                       // every mesh of the node in one: faces as the walls are, edges as lines
      const pos = new Float32Array(3 * nv), cc = new Float32Array(3 * nv).fill(1), idx = new Uint32Array(3 * nt);
      let v0 = 0, t0 = 0;
      for (const m of ms) {
        const n = Math.floor(m.P.length / 3), f = 3 * Math.floor(m.tri.length / 3), C = !tint && m.colour && m.colour.length >= 3 * n ? m.colour : null;
        for (let i = 0; i < 3 * n; i++) { pos[3 * v0 + i] = m.P[i] + (i % 3 === 2 ? LIFT : 0); if (C) cc[3 * v0 + i] = C[i] / 255; else if (tint) cc[3 * v0 + i] = tint[i % 3]; }
        for (let i = 0; i < f; i += 3) {                                  // a face that names a vertex the mesh has not: left out
          const a = m.tri[i], b = m.tri[i + 1], c = m.tri[i + 2];
          if (a < n && b < n && c < n) { idx[t0++] = v0 + a; idx[t0++] = v0 + b; idx[t0++] = v0 + c; }
        }
        v0 += n;
      }
      const tri = idx.subarray(0, t0), g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("col", new THREE.BufferAttribute(cc, 3));
      g.setIndex(new THREE.BufferAttribute(tri, 1));
      const faces = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: MESH_VS, fragmentShader: MESH_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        uniforms: { uAlpha: { value: 1 } } }));
      faces.frustumCulled = false; faces.renderOrder = 8;
      q.faces.push(faces); q.group.add(faces);
      const ed = V.edges(tri, nv), s = new L.Segs(ed.length / 2, line(), { order: 9 });
      for (let k = 0; k < ed.length; k += 2) {
        const a = 3 * ed[k], e = 3 * ed[k + 1];
        s.set(k / 2, pos[a], pos[a + 1], pos[a + 2], pos[e], pos[e + 1], pos[e + 2], cc[a], cc[a + 1], cc[a + 2], cc[e], cc[e + 1], cc[e + 2]);
      }
      s.commit(ed.length / 2);
      q.segs.push(s); q.parts.push({ s, t: null, a: EDGE }); q.group.add(s.obj);
    }
  }
  function paths(q, d) {
    const b = d.batch, P = b.P, st = b.start, np = b.count, n = b.points, pt = b.point, col = (k) => (pt[k] ? pt[k].values : null);
    const F = col("flags"), T = col("time"), S = col("speed"), H = d.walls ? col("height") : null;
    const dist = E.distances(b), len = E.lengths(b, dist), of = new Uint32Array(n);
    let lo = Infinity, hi = -Infinity;
    for (let p = 0; p < np; p++) { if (len[p] < lo) lo = len[p]; if (len[p] > hi) hi = len[p]; for (let i = st[p]; i < st[p + 1]; i++) of[i] = p; }
    const key = d.colour, c = new Float32Array(6), tint = tintOf(d);
    /* Live's cause mode: who made a guess (the footage, or the hand in Live). Birds: a path whose class is bird, one colour */
    const Cz = col("cause"), cn = Cz && pt.cause.names ? pt.cause.names : [], BY_LIVE = cn.indexOf("live"), BY_FOOTAGE = cn.indexOf("footage");
    const causeOn = !!Cz && BY_LIVE >= 0 && (V.cause || key === "cause");
    const caused = (i) => causeOn && (Cz[i] === BY_LIVE || Cz[i - 1] === BY_LIVE) && Cz[i] !== BY_FOOTAGE && Cz[i - 1] !== BY_FOOTAGE;
    const cls = b.path && b.path.class, bird = cls && cls.names ? cls.names.indexOf("bird") : -1;
    const colour = (i, o) => {                                            // a point's colour, as Live gives it (the speed) or by another datum
      const p = of[i];
      if (tint) { c[o] = tint[0]; c[o + 1] = tint[1]; c[o + 2] = tint[2]; }
      else if (bird >= 0 && cls.values[p] === bird) { c[o] = BEIGE[0]; c[o + 1] = BEIGE[1]; c[o + 2] = BEIGE[2]; }
      else if (key === "time") ramp(T ? T[i] / (D.duration || 1) : 0, c, o);
      else if (key === "length") ramp((len[p] - lo) / Math.max(hi - lo, 0.1), c, o);
      else if (key === "along") ramp(dist[i] / (len[p] || 1), c, o);
      else if (S) L.rampColor(S[i], c, o); else { c[o] = c[o + 1] = c[o + 2] = 1; }
    };
    const joined = (i, p) => i > st[p] && i < st[p + 1] && !(F && F[i] & 2);                     // point i-1 to point i is drawn (no gap in the footage)
    const guessed = (i) => !!F && !!((F[i] & 1) || (F[i - 1] & 1));                                // the machine guessed there
    const sure = (i, p) => joined(i, p) && !guessed(i);
    let solid = [], guess = [], posts = [];
    for (let p = 0; p < np; p++) for (let i = st[p]; i < st[p + 1]; i++) {
      if (joined(i, p)) (guessed(i) ? guess : solid).push(i);
      const before = sure(i, p), after = sure(i + 1, p);
      if (H && (before || after) && (!before || !after || Math.floor(dist[i] / POST) !== Math.floor(dist[i - 1] / POST))) posts.push(i);
    }
    const byTime = (a) => (T ? Uint32Array.from(a).sort((x, y) => T[x] - T[y]) : Uint32Array.from(a));
    const times = (a) => (T ? Float32Array.from(a, (i) => T[i]) : null);
    solid = byTime(solid); guess = byTime(guess); posts = byTime(posts);
    const w = WIDTH * dpr, line = (o) => L.lineMaterial({ width: w, vertexColors: true, ...o });
    const sS = new L.Segs(solid.length, line({}), { order: 10 });
    const sG = new L.Segs(guess.length, line({ dashed: true, dash: 0.12, gap: 0.3 }), { distances: true, order: 11 });
    solid.forEach((i, k) => {
      const a = 3 * (i - 1), e = 3 * i;
      colour(i - 1, 0); colour(i, 3);
      sS.set(k, P[a], P[a + 1], P[a + 2] + LIFT, P[e], P[e + 1], P[e + 2] + LIFT, c[0], c[1], c[2], c[3], c[4], c[5]);
    });
    guess.forEach((i, k) => {
      const a = 3 * (i - 1), e = 3 * i;
      const v = caused(i) ? VIOLET : null;                                // tracks.js: violet when Live caused it, the footage's own stays white
      sG.set(k, P[a], P[a + 1], P[a + 2] + LIFT, P[e], P[e + 1], P[e + 2] + LIFT, v ? v[0] : 1, v ? v[1] : 1, v ? v[2] : 1);
      sG.setDist(k, dist[i - 1], dist[i]);
    });
    sS.commit(solid.length); sG.commit(guess.length);
    q.group = new THREE.Group();
    q.segs = [sS, sG];
    q.parts = [{ s: sS, t: times(solid), a: causeOn ? DIM : H ? 0.5 : 1 }, { s: sG, t: times(guess), a: 1 }];
    q.walls3 = null;
    if (H) {                                                              // a wall on every sure segment, its top edge, its posts
      const m = solid.length, pos = new Float32Array(12 * m), cc = new Float32Array(12 * m), up = new Float32Array(4 * m), tt = new Float32Array(4 * m), idx = new Uint32Array(6 * m);
      const sT = new L.Segs(m, line({}), { order: 10 }), sP = new L.Segs(posts.length, line({}), { order: 9 });
      solid.forEach((i, k) => {
        const a = 3 * (i - 1), e = 3 * i, o = 12 * k, v = 4 * k, za = P[a + 2] + LIFT, ze = P[e + 2] + LIFT;
        colour(i - 1, 0); colour(i, 3);
        pos.set([P[a], P[a + 1], za, P[e], P[e + 1], ze, P[a], P[a + 1], za + H[i - 1], P[e], P[e + 1], ze + H[i]], o);
        cc.set([c[0], c[1], c[2], c[3], c[4], c[5], c[0], c[1], c[2], c[3], c[4], c[5]], o);
        up[v + 2] = up[v + 3] = 1;
        tt.fill(T ? T[i] : 0, v, v + 4);
        idx.set([v, v + 1, v + 2, v + 2, v + 1, v + 3], 6 * k);
        sT.set(k, P[a], P[a + 1], za + H[i - 1], P[e], P[e + 1], ze + H[i], c[0], c[1], c[2], c[3], c[4], c[5]);
      });
      posts.forEach((i, k) => { const e = 3 * i; colour(i, 0); sP.set(k, P[e], P[e + 1], P[e + 2] + LIFT, P[e], P[e + 1], P[e + 2] + LIFT + H[i], c[0], c[1], c[2]); });
      sT.commit(m); sP.commit(posts.length);
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("col", new THREE.BufferAttribute(cc, 3));
      g.setAttribute("up", new THREE.BufferAttribute(up, 1)); g.setAttribute("tt", new THREE.BufferAttribute(tt, 1));
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      q.walls3 = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: WALL_VS, fragmentShader: WALL_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        uniforms: { uAlpha: { value: 1 }, uTrim: { value: 1e9 } } }));
      q.walls3.frustumCulled = false; q.walls3.renderOrder = 8;
      q.segs.push(sT, sP);
      q.parts.push({ s: sT, t: times(solid), a: 1 }, { s: sP, t: times(posts), a: 0.36 });
      q.group.add(q.walls3);
    }
    /* heads, as Live's: a dot where each path is now (the clock's time), in its colour there; a guess's is white */
    const hg = new THREE.BufferGeometry(), hp = new Float32Array(3 * np + 3), hc = new Float32Array(3 * np + 3);
    hg.setAttribute("position", new THREE.BufferAttribute(hp, 3).setUsage(THREE.DynamicDrawUsage));
    hg.setAttribute("color", new THREE.BufferAttribute(hc, 3).setUsage(THREE.DynamicDrawUsage));
    q.heads = new THREE.Points(hg, new THREE.PointsMaterial({ size: HEAD * dpr, sizeAttenuation: false, vertexColors: true, map: L.dotTexture(), alphaTest: 0.5, transparent: true, depthWrite: false }));
    q.heads.frustumCulled = false; q.heads.renderOrder = 12;
    q.headsAt = (t) => {
      let k = 0;
      if (T && t !== null) for (let p = 0; p < np; p++) {
        const a = st[p], e = st[p + 1];
        if (e <= a || T[a] > t || T[e - 1] < t - GONE) continue;
        let i0 = a, i1 = e;
        while (i0 < i1) { const m = (i0 + i1) >> 1; if (T[m] <= t) i0 = m + 1; else i1 = m; }
        const i = i0 - 1;
        hp[3 * k] = P[3 * i]; hp[3 * k + 1] = P[3 * i + 1]; hp[3 * k + 2] = P[3 * i + 2] + LIFT;
        if (F && F[i] & 1) { const v = causeOn && Cz[i] === BY_LIVE ? VIOLET : null; c[0] = v ? v[0] : 1; c[1] = v ? v[1] : 1; c[2] = v ? v[2] : 1; } else colour(i, 0);
        hc[3 * k] = c[0]; hc[3 * k + 1] = c[1]; hc[3 * k + 2] = c[2];
        k++;
      }
      hg.setDrawRange(0, k);
      hg.attributes.position.needsUpdate = true; hg.attributes.color.needsUpdate = true;
    };
    q.group.add(...q.segs.map((s) => s.obj), q.heads);
  }

  /* ---------- the ground: each camera's own, as Live makes it (its package's scene, terrain and aerial) ---------- */
  async function ground(g) {
    const pkg = (name) => "/live/pkg/" + name + "?run=" + encodeURIComponent(g.run);
    const ok = async (name) => { const r = await fetch(pkg(name)); if (!r.ok) throw new Error(name + ": " + r.status); return r; };
    try {
      const meta = await (await ok("scene.json")).json(), heights = new Float32Array(await (await ok("terrain.f32")).arrayBuffer());
      const tex = await new THREE.TextureLoader().loadAsync(pkg("aerial.jpg"));
      const sc = L.prepareScene(meta, heights), made = L.makeGround(sc, heights, tex);
      /* Live's own default is B, dark contours; on a ground with no relief there is nothing for contours to show: its aerial */
      let z0 = Infinity, z1 = -Infinity;
      for (let i = 0; i < heights.length; i += 7) { const z = heights[i]; if (z < z0) z0 = z; if (z > z1) z1 = z; }
      const want = new URLSearchParams(location.search).get("ground");
      made.setMode(want === "A" || want === "B" || want === "C" ? want : z1 - z0 < 1.5 ? "A" : "B");
      made.mesh.position.set(g.offset[0], g.offset[1], g.offset[2]);
      scene.add(made.mesh); grounds.push(made);
      dirty = true; M.wake();
      /* the camera itself, as Live's white ghost: its rays, its image's edge and what it sees of the ground */
      const parts = await liveParts, blank = document.createElement("canvas");
      blank.width = blank.height = 2;                                     // makeCameras wants a picture for its video plane: not shown here
      const ghost = parts.makeCameras(sc, blank).ghost;
      ghost.group.position.set(g.offset[0], g.offset[1], g.offset[2]);
      ghost.group.visible = V.cameras;
      scene.add(ghost.group); frames.push(ghost);
      dirty = true; M.wake();
    } catch (e) { V.groundError = String(e.message || e); }                // a camera without a package: its lines alone
  }
  V.setCameras = (on) => { V.cameras = !!on; for (const f of frames) f.group.visible = V.cameras; dirty = true; M.wake(); };
  /** Cause mode, as Live's C: every drawing made again in its colours. */
  V.setCause = (on) => {
    V.cause = !!on;
    for (const q of draws.values()) if (q.batch) q.stale = true;
    if (V.ok) V.setDraws(G.draws);
  };

  /* ---------- the camera: Live's lens, turning about the point it looks at, all the way round ---------- */
  const wrap = (a) => a - 360 * Math.round(a / 360), toward = (a, to) => to + wrap(a - to);      // an angle, the short way to another
  function basis() {                                                    // elevation 90: from above. 0: from the side. Under 0: from below. Over 90: over the top
    const az = cam.az * RAD, el = cam.el * RAD, c = Math.cos(el), s = Math.sin(el), fx = Math.sin(az), fy = Math.cos(az);
    return { d: [fx * c, fy * c, -s], up: [fx * s, fy * s, c], r: [fy, -fx, 0], s, c };
  }
  function aim(vw, vh) {                                                // cam.h: half the height seen where it looks; the lens sets how far away that is
    const b = basis(), far = cam.h / TAN;
    camera.aspect = vw / vh; camera.updateProjectionMatrix();
    camera.position.set(cam.tx - b.d[0] * far, cam.ty - b.d[1] * far, cam.tz - b.d[2] * far);
    camera.up.set(b.up[0], b.up[1], b.up[2]);
    camera.lookAt(cam.tx, cam.ty, cam.tz);
    return far;
  }
  /* What it looks at moves in the picture's plane (x to the right, y up, in metres). Where the ground is seen at an
     angle it also slides along the view, back to the height it had: it stays on the ground, and the turning stays
     about what is looked at. Seen from the side there is no such point, and it moves up and down with the hand. */
  function slide(x, y) {
    const b = basis(), w = M.smooth(0.12, 0.3, Math.abs(b.s)), k = w > 0 ? w * b.c * y / b.s : 0;
    cam.tx += b.r[0] * x + b.up[0] * y + b.d[0] * k;
    cam.ty += b.r[1] * x + b.up[1] * y + b.d[1] * k;
    cam.tz += b.up[2] * y + b.d[2] * k;
  }
  function zoomAbout(px, py, h) {                                       // what is under the pointer stays (about) under it
    const k = 2 / ch, x = (px - cw / 2) * k, y = (ch / 2 - py) * k, h0 = cam.h;
    cam.h = clamp(h, 1.5, 400);
    slide(x * (h0 - cam.h), y * (h0 - cam.h));
  }
  /* the frame that holds what is drawn, seen from a preset */
  function framing(name) {
    const p = PRESET[name], az = p.az * RAD, el = p.el * RAD, c = Math.cos(el), s = Math.sin(el), fx = Math.sin(az), fy = Math.cos(az);
    const all = [...draws.values()].filter((q) => !q.gone), d = all.find((q) => q.batch), xs = [], ys = [], tops = [];
    const put = (a, per) => { for (let j = 0, n = Math.floor(a.length / per), step = n > 40000 ? 4 : 1; j < n; j += step) { const x = a[j * per], y = a[j * per + 1], z = a[j * per + 2]; if (x === x) { xs.push(fy * x - fx * y); ys.push(fx * s * x + fy * s * y + c * z); } } };
    for (const q of all) { for (const a of q.points || []) put(a, 3); for (const a of q.planes || []) put(a, 9); for (const m of q.meshes || []) put(m.P, 3); }
    if (d) {
      const b = d.batch, P = b.P, F = b.point.flags ? b.point.flags.values : null, H = d.walls && b.point.height ? b.point.height.values : null;
      for (let j = 0, n = b.points, step = n > 40000 ? 4 : 2; j < n; j += step) {
        if (F && F[j] & 1) continue;                                      // a guess may leave the frame
        const x = P[j * 3], y = P[j * 3 + 1], z = P[j * 3 + 2];
        xs.push(fy * x - fx * y); ys.push(fx * s * x + fy * s * y + c * z);
        if (H) tops.push(ys[ys.length - 1] + c * H[j]);
      }
    }
    if (xs.length < (d ? 8 : 1)) return { az: p.az, el: p.el, h: 40, tx: 0, ty: 0 };
    xs.sort((a, b) => a - b); ys.sort((a, b) => a - b); tops.sort((a, b) => a - b);
    const lo = Math.floor(xs.length * 0.01), hi = Math.ceil(xs.length * 0.99) - 1;      // the body of the drawing: a stray path may leave the frame
    let y0 = ys[lo], y1 = ys[hi];
    if (tops.length) { y0 = Math.min(y0, tops[Math.floor(tops.length * 0.01)]); y1 = Math.max(y1, tops[Math.ceil(tops.length * 0.99) - 1]); }
    /* The view's own controls take a strip above (how it is moved, its presets) and one below (the clock):
       the frame is the room between them, and its middle sits that much above the pane's. */
    const above = 44, below = 74, room = Math.max(120, ch - above - below);
    const mx = (xs[lo] + xs[hi]) / 2, ex = (xs[hi] - xs[lo]) / 2, ey = (y1 - y0) / 2, h = Math.max(ey * ch / room, ex * ch / cw, 6) * 1.3;      // the lens shows what is near larger: room for it
    const my = (y0 + y1) / 2 - (below - above) * h / ch, k = c * my / s;
    return { az: p.az, el: p.el, h, tx: fy * mx + fx * s * my + fx * c * k, ty: -fx * mx + fy * s * my + fy * c * k };
  }
  V.fit = (name, animate) => {
    if (!V.ok) return;
    V.preset = name || V.preset;
    const f = framing(V.preset);
    glide = null; zoomGoal = null; V.auto = true;
    cam.az = toward(cam.az, f.az); cam.el = toward(cam.el, f.el);      // the short way back, from wherever it was turned to
    const o = { ease: M.easeInOut };
    for (const [k, v] of [["az", f.az], ["el", f.el], ["h", f.h], ["tx", f.tx], ["ty", f.ty], ["tz", 0]]) M.to(cam, k, v, animate ? 760 : 0, o);
    dirty = true; M.wake();
  };

  /* ---------- what the definition draws ---------- */
  const same = (a, b) => a === b || (!!a && !!b && a.length === b.length && a.every((x, i) => x === b[i]));      // the same arrays, whatever list holds them
  V.setDraws = (list) => {
    if (!V.ok) return;
    const seen = new Set(), anySel = list.some((d) => d.sel);
    for (const d of list) {
      seen.add(d.id);
      let q = draws.get(d.id);
      if (!q) { q = { id: d.id, alpha: 0, dim: 1 }; draws.set(d.id, q); M.to(q, "alpha", 1, 240); }
      else if (q.gone) { q.gone = false; M.to(q, "alpha", 1, 240); }
      if (q.batch !== d.batch || q.colour !== d.colour || q.tint !== d.tint || q.walls !== d.walls || !q.group || q.stale || !same(q.points, d.points) || !same(q.planes, d.planes) || !same(q.meshes, d.meshes)) {
        q.batch = d.batch; q.colour = d.colour; q.tint = d.tint; q.walls = d.walls; q.points = d.points; q.planes = d.planes; q.meshes = d.meshes; q.stale = false;
        build(q, d);
      }
      q.trim = d.trim;
      const dim = anySel && !d.sel ? 0.22 : 1;
      if (dim !== q.dimTo) { q.dimTo = dim; M.to(q, "dim", dim, 240); }
    }
    for (const q of draws.values()) if (!seen.has(q.id) && !q.gone) {
      q.gone = true;
      M.to(q, "alpha", 0, 200, { done: () => { if (q.gone) { free(q); draws.delete(q.id); } } });
    }
    dirty = true; M.wake();
  };

  /* ---------- the clock ---------- */
  function clockMoved() { G.tick(V.clock, V.playing); if (V.onclock) V.onclock(); dirty = true; }
  V.setClock = (t, scrub) => {
    V.clock = clamp(t, 0, D ? D.duration : 0);
    if (scrub) { V.playing = false; rate = 1; M.to(V, "head", 1, 0); M.to(V, "head", 0, 600, { delay: 500 }); }
    clockMoved(); M.wake();
  };
  V.toggle = () => {
    if (!V.ok) return;
    M.stop(V, "clock");
    V.playing = !V.playing; rate = 1;
    if (V.playing && V.clock >= D.duration - 0.05) V.clock = 0;
    M.to(V, "head", V.playing ? 1 : 0, V.playing ? 140 : 600);
    clockMoved(); M.wake();
  };
  V.enter = () => {                                                     // the pass draws itself once
    if (!V.ok) return;
    M.to(V, "shown", 1, 1100, { from: 0, ease: M.easeOut });
    if (M.still) { V.clock = D.duration; clockMoved(); return; }
    V.clock = 0; V.head = 1; rate = 12;
    M.to(V, "clock", D.duration, 3000, { delay: 350, ease: M.easeInOut, done: () => { rate = 1; M.to(V, "head", 0, 700); clockMoved(); } });
    clockMoved();
  };

  /* ---------- drawing ---------- */
  function render() {
    const t0 = performance.now();
    const vw = Math.max(1, Math.round(cw * dpr)), vh = Math.max(1, Math.round(ch * dpr));
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, cv.width, cv.height);
    renderer.clear();
    renderer.setViewport(Math.round(ox * dpr), cv.height - Math.round(oy * dpr) - vh, vw, vh);      // the pane, on a canvas as large as the stage
    const far = aim(vw, vh), ppm = (vh / 2) / (Math.max(far, 1) * TAN), w = WIDTH * dpr;           // pixels a metre where it looks
    for (const q of draws.values()) {
      if (!q.group) continue;
      const al = q.alpha * q.dim, live = q.trim === "clock", t = live ? V.clock : typeof q.trim === "number" ? q.trim : null;
      for (const part of q.parts) {
        const m = part.s.material, k = t === null || !part.t ? part.t ? part.t.length : part.s.n : upTo(part.t, t);
        part.s.n = k; part.s.geo.instanceCount = k;
        m.linewidth = w; m.opacity = part.a * al; m.resolution.set(vw, vh);
        if (m.dashed) { m.dashSize = 1.6 * w / ppm; m.gapSize = 3.2 * dpr / ppm + m.dashSize; }      // tracks.js setDashScale: dots about 1.6 px long, 4 px apart
      }
      if (q.walls3) { q.walls3.material.uniforms.uAlpha.value = al; q.walls3.material.uniforms.uTrim.value = t === null ? 1e9 : t; }
      for (const o of q.faces) o.material.uniforms.uAlpha.value = al;
      for (const o of q.dots) { o.material.size = HEAD * dpr; o.material.opacity = al; o.visible = al > 0.1; }
      if (!q.heads) continue;
      const at = live ? V.clock : null;
      if (at !== q.at) { q.headsAt(at); q.at = at; }
      q.heads.material.size = HEAD * dpr; q.heads.material.opacity = al; q.heads.visible = al > 0.5;
    }
    for (const f of frames) for (const m of f.materials()) { m.linewidth = m.baseWidth * dpr; m.resolution.set(vw, vh); }
    renderer.render(scene, camera);
    V.ms = performance.now() - t0;
  }
  V.resize = (bw, bh) => {                                             // as the node canvas: stage-sized, the pane is what shows
    if (!V.ok) return;
    const r = cv.getBoundingClientRect(), p = cv.parentElement.getBoundingClientRect();
    dpr = window.devicePixelRatio || 1;
    if (bw) exact = true;
    const w = bw || (exact ? cv.width : Math.max(1, Math.round(r.width * dpr))), h = bh || (exact ? cv.height : Math.max(1, Math.round(r.height * dpr)));
    const nx = p.left - r.left, ny = p.top - r.top, nw = Math.max(1, p.width), nh = Math.max(1, p.height);
    const sized = cv.width !== w || cv.height !== h, moved = nx !== ox || ny !== oy || nw !== cw || nh !== ch;
    if (sized) renderer.setSize(w, h, false);
    ox = nx; oy = ny; cw = nw; ch = nh;
    if (sized || moved) { render(); dirty = false; }
  };
  function system(t, dt, moved) {
    if (!V.ok) return false;
    let busy = false;
    if (zoomGoal !== null) {
      const cur = Math.log(cam.h), next = M.follow(cur, zoomGoal, dt, 60);
      if (Math.abs(next - zoomGoal) < 0.0008) { zoomAbout(zoomAt[0], zoomAt[1], Math.exp(zoomGoal)); zoomGoal = null; }
      else { zoomAbout(zoomAt[0], zoomAt[1], Math.exp(next)); busy = true; }
      dirty = true;
    }
    if (glide) {
      cam.az += glide.az * dt; cam.el += glide.el * dt;
      const k = Math.exp(-dt / 170);
      glide.az *= k; glide.el *= k;
      if (Math.hypot(glide.az, glide.el) < 0.004) glide = null; else busy = true;
      dirty = true;
    }
    if (V.playing) {
      V.clock += dt / 1000;
      if (V.clock >= D.duration) { V.clock = D.duration; V.playing = false; M.to(V, "head", 0, 700); }
      clockMoved(); busy = busy || V.playing;
    } else if (M.moving(V, "clock")) clockMoved();
    if (dirty || moved) { render(); dirty = false; }
    return busy;
  }

  V.init = (canvas) => {
    cv = canvas; D = G.D;
    if (!D) return false;
    if (!THREE) { V.error = "its drawing code did not load"; return false; }
    try {
      THREE.ColorManagement.enabled = false;                            // live.js: colours are sRGB values, shown as written
      renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: "high-performance" });
      renderer.setPixelRatio(1);
      renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
      renderer.setClearColor(0x000000, 1);
      renderer.autoClear = false;
      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 4000);
    } catch (e) { V.error = String(e.message || e); return false; }
    V.ok = true;
    liveParts = Promise.all([import(new URL("../../live/scene.js", here).href), import(new URL("../../live/tracks.js", here).href)]).then(([s, t]) => {
      BEIGE = t.BEIGE; VIOLET = [(s.VIOLET >> 16 & 255) / 255, (s.VIOLET >> 8 & 255) / 255, (s.VIOLET & 255) / 255];
      return s;
    });
    liveParts.catch((e) => { V.groundError = String(e.message || e); });
    for (const g of D.grounds || []) ground(g);
    addEventListener("keydown", (e) => {                                 // C, as in Live: cause mode
      if (e.ctrlKey || e.metaKey || e.altKey || e.key.toLowerCase() !== "c" || /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) return;
      V.setCause(!V.cause);
    });

    const at = (e) => { const r = cv.parentElement.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const halt = () => { glide = null; for (const k of ["az", "el", "h", "tx", "ty", "tz"]) M.stop(cam, k); };
    cv.addEventListener("pointerdown", (e) => {
      try { cv.setPointerCapture(e.pointerId); } catch (err) { /* a pointer that is already gone */ }
      halt(); zoomGoal = null; V.auto = false;
      cam.az = wrap(cam.az); cam.el = wrap(cam.el);
      const p = at(e);
      /* Upside down (over the top, or under and past it) the turning to the side is the other way, so what is
         near still follows the hand. Decided once, when the drag begins: it does not flip under the hand. */
      drag = { pan: e.button !== 0 || e.shiftKey, x: p[0], y: p[1], t: e.timeStamp, vaz: 0, vel: 0, side: Math.cos(cam.el * RAD) < 0 ? -1 : 1 };
      cv.style.cursor = "grabbing";
    });
    cv.addEventListener("pointermove", (e) => {
      if (!drag) return;
      const p = at(e), dx = p[0] - drag.x, dy = p[1] - drag.y, dt = Math.max(1, e.timeStamp - drag.t);
      if (drag.pan) slide(-dx * 2 * cam.h / ch, dy * 2 * cam.h / ch);          // the picture goes with the hand
      else {
        const da = dx * 0.28 * drag.side, de = dy * 0.28;                // no stop anywhere: round and round, under and over
        cam.az += da; cam.el += de;
        drag.vaz = M.mix(drag.vaz, da / dt, 0.5); drag.vel = M.mix(drag.vel, de / dt, 0.5);
      }
      drag.x = p[0]; drag.y = p[1]; drag.t = e.timeStamp;
      dirty = true; M.wake();
    });
    const up = (e) => {
      if (!drag) return;
      if (!drag.pan && e.timeStamp - drag.t < 60 && Math.hypot(drag.vaz, drag.vel) > 0.03 && !M.still) glide = { az: clamp(drag.vaz, -0.6, 0.6), el: clamp(drag.vel, -0.6, 0.6) };
      drag = null; cv.style.cursor = "";
      M.wake();
    };
    cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
    cv.addEventListener("wheel", (e) => {
      e.preventDefault(); halt(); V.auto = false;
      const p = at(e), unit = e.deltaMode === 1 ? 33 : 1, d = clamp(e.deltaY * unit, -240, 240);
      zoomGoal = clamp((zoomGoal === null ? Math.log(cam.h) : zoomGoal) + d * (e.ctrlKey ? 0.01 : 0.0018), Math.log(1.5), Math.log(400));
      zoomAt = p; M.wake();
    }, { passive: false });
    cv.addEventListener("dblclick", () => V.fit(V.preset, true));
    cv.addEventListener("contextmenu", (e) => e.preventDefault());
    M.system(system);
    return true;
  };
  V.invalidate = () => { dirty = true; M.wake(); };

  /* ---------- out: the view as a picture (07) ---------- */
  /* Drawn again at w x h px, not copied from the screen: the same camera and height seen, the lines as wide for
     the picture's size as they are for the pane's. h left out: the pane's shape. A size the GPU does not give in
     one piece is made smaller, in shape. Returns a canvas of its own (black behind, as the view), or null. */
  V.captureSize = (w, h) => {
    w = Math.max(16, Math.round(w || 3840));
    return [w, Math.max(16, Math.round(h || w * ch / cw))];
  };
  V.capture = (w, h) => {
    if (!V.ok) return null;
    [w, h] = V.captureSize(w, h);
    const keep = { w: cv.width, h: cv.height, cw, ch, ox, oy, dpr, ms: V.ms }, gl = renderer.getContext();
    const max = renderer.capabilities.maxTextureSize || 4096;
    let k = Math.min(1, max / w, max / h), out = null;
    try {
      for (let i = 0; i < 4; i++) {
        const W = Math.max(2, Math.round(w * k)), H = Math.max(2, Math.round(h * k));
        renderer.setSize(W, H, false);
        if (gl.drawingBufferWidth >= W && gl.drawingBufferHeight >= H) break;
        k *= Math.min(gl.drawingBufferWidth / W, gl.drawingBufferHeight / H) * 0.98;      // cut by the browser: smaller, and again
      }
      dpr = cv.height / keep.ch; cw = cv.width / dpr; ch = keep.ch; ox = 0; oy = 0;
      render();
      out = document.createElement("canvas"); out.width = cv.width; out.height = cv.height;
      const c2 = out.getContext("2d");
      c2.fillStyle = "#000"; c2.fillRect(0, 0, out.width, out.height);
      c2.drawImage(cv, 0, 0);                                            // in the same task as the drawing: the buffer is still there
    } finally {
      cw = keep.cw; ch = keep.ch; ox = keep.ox; oy = keep.oy; dpr = keep.dpr;
      renderer.setSize(keep.w, keep.h, false);
      render(); dirty = false; V.ms = keep.ms;
    }
    return out;
  };
  /* The clock at t for a frame of a video: the definition solved there (awaited when it solves beside the page). */
  V.frameAt = async (t) => {
    V.playing = false; V.clock = clamp(t, 0, D ? D.duration : 0);
    clockMoved();
    for (let i = 0; G.solving && i < 2000; i++) await new Promise((r) => setTimeout(r, 4));
  };
})();
