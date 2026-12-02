/* motus · Nodes: the view. What the definition gives (the engine's paths, core/paths.js) drawn as Live draws
   a pass, with Live's own parts (ui/engine.js hands them over: live/lines.js, live/scene.js,
   live/projection.js on three.js): solid lines 1.15 px in the speed ramp as Live reads it (log, 1-40 m/s),
   the machine's guesses as white dots, a head on every path the clock is on, the site's context lines as the
   ground (Live's Ground › D, live/context.js, as the photo and film modes show it: fading out past the cameras;
   a site without them: each camera's own ground, its terrain with 1 m contours, its aerial at 30 % where it has
   no relief; ?ground=A, B or C asks for that) and Live's lens (35 degrees).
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
  /* The film's look (1 Dec, the user: "the graphics look, the lines etc ... should also be how we see things then so it
     looks same as movie"): live/film.js's, with the film's own settings (runs/_film/final.json look): the speed colours
     as the film maps them (its ramp: the photo mode's, log 10.7-48 m/s), the lines Live's at the film's width (frame
     width / 1500 x its Lines), the dashes fixed in the world at the film's scale, the context flat at its brightness,
     the cameras as bodies only (no reach over the ground), then the film's grade (live/filmfx.js: bloom, a faint cool
     ground, a gentle curve, vignette, grain). A transparent still is drawn without the grade. ?look=live: Live's plain look. */
  const FILM = asked.get("look") !== "live";
  const FILM_W = 1500, FILLK = 2.2;                                     // film.js: k = width / 1500; the dashes' scale (ppm = h/2 0.95 FILLK / R)
  let fx = null, fl = { kmul: 1, ctx: 1, flat: true }, Rwhole = 0, plain = false;
  V.film = FILM;
  let liveParts = null;          // Live's scene.js and tracks.js, asked for once (init)
  const draws = new Map();       // node id -> what it draws: Live's segments of its paths, and how it fades in or out
  let pick = null, lens = null;  // while a picture is made (capture): the only entries drawn, a View node's camera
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
    if (v.stride === 1 && Array.isArray(a)) {
      const m = a.filter(isMesh), im = a.filter((x) => !!x && x.kind === "image" && !!x.jpg && x.extent);
      if (m.length || im.length) w = { ...(m.length ? { meshes: m } : {}), ...(im.length ? { images: im } : {}) };
    }
    else if (type === "point" && v.stride === 3) w = { points: a instanceof Float32Array ? a : Float32Array.from(a) };
    else if (type === "plane" && v.stride === 9) w = { planes: a };
    told.set(a, w);
    return w;
  };
  const MANY_EDGES = 6000;
  /** The edges that belong to one face only (a mesh's outline and holes), from its faces and all its edges. */
  function outline(tri, all) {
    const count = new Map(), key = (a, b) => (a < b ? a * 4294967296 + b : b * 4294967296 + a);
    for (let i = 0; i + 2 < tri.length; i += 3) for (const [a, b] of [[tri[i], tri[i + 1]], [tri[i + 1], tri[i + 2]], [tri[i + 2], tri[i]]]) { const k = key(a, b); count.set(k, (count.get(k) || 0) + 1); }
    const out = [];
    for (let k = 0; k < all.length; k += 2) if (count.get(key(all[k], all[k + 1])) === 1) out.push(all[k], all[k + 1]);
    return Uint32Array.from(out);
  }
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
  /* Extrude By with a Thickness: the walls as solids, one colour, lit from the south-west and above, flat (each face's
     own normal from the screen's derivatives: no normals to send), the far side a little darker */
  const SOLID_VS = `attribute vec3 col; attribute vec3 nrm; varying vec3 vW; varying vec3 vC; varying vec3 vN;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vC = col; vN = mat3(modelMatrix) * nrm; gl_Position = projectionMatrix * viewMatrix * w; }`;
  /* each shade its light: uK key, uF fill, uA ambient, uS the sky's cool bounce from above, uE the camera-facing sheen */
  const SOLID_FS = `uniform float uAlpha; uniform float uK; uniform float uF; uniform float uA; uniform float uS; uniform float uE; uniform float uSm; varying vec3 vW; varying vec3 vC; varying vec3 vN;
void main() { vec3 n = uSm > 0.5 && dot(vN, vN) > 0.0 ? normalize(vN) : normalize(cross(dFdx(vW), dFdy(vW))); vec3 l = normalize(vec3(-0.45, -0.6, 0.66)), l2 = normalize(vec3(0.6, 0.5, 0.25));
  vec3 v = normalize(cameraPosition - vW); if (dot(n, v) < 0.0) n = -n;
  float k = max(dot(n, l), 0.0), f = max(dot(n, l2), 0.0), rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  vec3 c = vC * (uA + uK * k + uF * f) + uS * vec3(0.62, 0.72, 0.95) * max(n.z, 0.0) * vC + uE * rim * vC;
  gl_FragColor = vec4(c, uAlpha); }`;
  const SHADE_LIGHT = { stone: [0.78, 0.14, 0.16, 0.06, 0.0], colour: [0.62, 0.16, 0.34, 0.08, 0.35], plaster: [0.68, 0.12, 0.12, 0.1, 0.04], dark: [0.5, 0.1, 0.5, 0.1, 0.6] };
  const MESH_VS = `attribute vec3 col; varying vec3 vC;
void main() { vC = col; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  const MESH_FS = `uniform float uAlpha; varying vec3 vC;
void main() { gl_FragColor = vec4(vC, uAlpha * ${WALL}); }`;
  const FILL_FS = `uniform float uAlpha; varying vec3 vC;
void main() { gl_FragColor = vec4(vC, uAlpha); }`;
  /** Faces filled in their colours (P: x y z a vertex, tri, C: r g b 0-1 a vertex), alpha of their own: a hatch, a picture's mesh. */
  function filledFaces(P, tri, C, alpha, order) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("col", new THREE.BufferAttribute(C, 3));
    g.setIndex(new THREE.BufferAttribute(tri, 1));
    const o = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: MESH_VS, fragmentShader: FILL_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uAlpha: { value: 1 } } }));
    o.frustumCulled = false; o.renderOrder = order; o.userData.alpha = alpha;
    return o;
  }
  const SOLID_COLOUR = [0.72, 0.71, 0.68], PLASTER = [0.88, 0.84, 0.78], DARK = [0.075, 0.075, 0.085];
  /** The walls as closed slabs: on every run of sure segments (sure(i, p): point i-1 to i), at each point the base, the
      top (base + dir × height) and both again pushed out along the wall's normal (the path's tangent × dir, averaged
      at a bend) by the thickness; faces: the wall, its back, the top and bottom edges, the two ends of the run. */
  function solidWalls(P, H, st, np, sure, dir, thick, colAt, shade) {
    const [ux, uy, uz] = dir, pos = [], idx = [], cs = [];
    for (let p = 0; p < np; p++) {
      let i = st[p] + 1;
      while (i < st[p + 1]) {
        if (!sure(i, p)) { i++; continue; }
        let e = i;
        while (e + 1 < st[p + 1] && sure(e + 1, p)) e++;                 // the run: points i-1 .. e
        const v0 = pos.length / 3, n = e - i + 2;
        for (let j = i - 1; j <= e; j++) {
          const a = 3 * Math.max(j - 1, i - 1), b = 3 * Math.min(j + 1, e);
          let tx = P[b] - P[a], ty = P[b + 1] - P[a + 1], tz = P[b + 2] - P[a + 2];
          let nx = ty * uz - tz * uy, ny = tz * ux - tx * uz, nz = tx * uy - ty * ux;
          const l = Math.hypot(nx, ny, nz) || 1; nx = nx / l * thick; ny = ny / l * thick; nz = nz / l * thick;
          const x = P[3 * j], y = P[3 * j + 1], z = P[3 * j + 2] + LIFT, h = H[j], X = x + ux * h, Y = y + uy * h, Z = z + uz * h;
          pos.push(x, y, z, X, Y, Z, x + nx, y + ny, z + nz, X + nx, Y + ny, Z + nz);       // 0 base, 1 top, 2 base out, 3 top out
          const k3 = colAt(j); cs.push(...k3, ...k3, ...k3, ...k3);
        }
        const quad = (a, b, c, d) => idx.push(a, b, c, a, c, d);
        for (let k = 0; k + 1 < n; k++) {
          const A = v0 + 4 * k, B = A + 4;
          quad(A, B, B + 1, A + 1); quad(A + 2, A + 3, B + 3, B + 2);    // the wall, its back
          quad(A + 1, B + 1, B + 3, A + 3); quad(A, A + 2, B + 2, B);    // its far edge, its base
        }
        quad(v0, v0 + 1, v0 + 3, v0 + 2);                                 // the run's two ends
        const E = v0 + 4 * (n - 1); quad(E, E + 2, E + 3, E + 1);
        i = e + 1;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(pos), 3));
    g.setAttribute("col", new THREE.BufferAttribute(Float32Array.from(cs), 3));
    g.setIndex(new THREE.BufferAttribute(pos.length / 3 > 65535 ? Uint32Array.from(idx) : Uint16Array.from(idx), 1));
    const [K, F, A, S, E] = SHADE_LIGHT[shade] || SHADE_LIGHT.stone;
    const o = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: SOLID_VS, fragmentShader: SOLID_FS, side: THREE.DoubleSide,
      uniforms: { uAlpha: { value: 1 }, uTrim: { value: 1e9 }, uK: { value: K }, uF: { value: F }, uA: { value: A }, uS: { value: S }, uE: { value: E }, uSm: { value: 0 } } }));
    o.frustumCulled = false; o.renderOrder = 8; o.userData.solid = true;
    return o;
  }
  /** A body (Fuse; m.solid: its shade): opaque, lit as the solids, smooth (its vertex normals), in its own colours for
      "colour", else the shade's one colour or the preview's. */
  function solidBody(m, tint) {
    const n = Math.floor(m.P.length / 3), P = new Float32Array(3 * n), C = new Float32Array(3 * n), N3 = new Float32Array(3 * n), T = m.tri, shade = m.solid;
    const one3 = tint || (shade === "plaster" ? PLASTER : shade === "dark" ? DARK : SOLID_COLOUR), own = shade === "colour" && !tint && m.colour && m.colour.length >= 3 * n;
    for (let i = 0; i < 3 * n; i++) { P[i] = m.P[i] + (i % 3 === 2 ? LIFT : 0); C[i] = own ? m.colour[i] / 255 : one3[i % 3]; }
    for (let f = 0; f + 2 < T.length; f += 3) {
      const a = 3 * T[f], b = 3 * T[f + 1], c = 3 * T[f + 2];
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const v of [a, b, c]) { N3[v] += nx; N3[v + 1] += ny; N3[v + 2] += nz; }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("col", new THREE.BufferAttribute(C, 3)); g.setAttribute("nrm", new THREE.BufferAttribute(N3, 3));
    g.setIndex(new THREE.BufferAttribute(Uint32Array.from(T), 1));
    const [K, F, A, S, E] = SHADE_LIGHT[shade] || SHADE_LIGHT.stone;
    const o = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: SOLID_VS, fragmentShader: SOLID_FS, side: THREE.DoubleSide,
      uniforms: { uAlpha: { value: 1 }, uK: { value: K }, uF: { value: F }, uA: { value: A }, uS: { value: S }, uE: { value: E }, uSm: { value: 1 } } }));
    o.frustumCulled = false; o.renderOrder = 8; o.userData.solid = true;
    return o;
  }
  /** A preview node's one colour (d.tint, 0xrrggbb; ui/graph.js solve) as [r, g, b] 0 to 1; null: the look's own colours. */
  const tintOf = (d) => (typeof d.tint === "number" ? [(d.tint >> 16 & 255) / 255, (d.tint >> 8 & 255) / 255, (d.tint & 255) / 255] : null);
  /** A preview's colour an item (d.tints: r, g, b, a for each, 0-255; the last again): (item, out, at) writes it 0 to 1. null: one colour. */
  const tintsOf = (d) => {
    const T = d.tints, n = T ? T.length >> 2 : 0;
    return n > 1 ? (k, out, o) => { const j = 4 * Math.min(k, n - 1); out[o] = T[j] / 255; out[o + 1] = T[j + 1] / 255; out[o + 2] = T[j + 2] / 255; } : null;
  };
  function free(q) {
    if (!q.group) return;
    for (const o of q.tags || []) { o.material.map.dispose(); o.material.dispose(); if (o.userData.flat) o.geometry.dispose(); }
    q.tags = [];
    scene.remove(q.group);
    for (const s of q.segs) s.dispose();
    if (q.walls3) { q.walls3.geometry.dispose(); q.walls3.material.dispose(); }
    if (q.heads) { q.heads.geometry.dispose(); q.heads.material.map.dispose(); q.heads.material.dispose(); }
    for (const o of q.dots || []) { o.geometry.dispose(); o.material.map.dispose(); o.material.dispose(); }
    for (const o of q.faces || []) { o.geometry.dispose(); if (o.material.map) o.material.map.dispose(); o.material.dispose(); }
    q.group = null;
  }
  function build(q, d) {
    free(q);
    if (d.batch) paths(q, d);
    else { q.group = new THREE.Group(); q.segs = []; q.parts = []; q.walls3 = null; q.heads = null; q.headsAt = null; }
    extras(q, d);
    marks(q, d);
    scene.add(q.group);
    q.at = undefined;
  }
  /* points, planes and meshes: what a node gives beside paths */
  function extras(q, d) {
    const w = WIDTH * dpr, line = () => L.lineMaterial({ width: w, vertexColors: true });
    q.dots = []; q.faces = [];
    const tint = tintOf(d), per = tintsOf(d);
    const count = (list, each) => (list || []).reduce((s, a) => s + Math.floor(a.length / each), 0);
    const np = count(d.points, 3), npl = count(d.planes, 9);
    if (np) {                                                             // as Live's heads: a round dot, 4 px, white (a point carries no speed)
      const p = new Float32Array(3 * np);
      let o = 0;
      for (const a of d.points) { p.set(a.subarray(0, 3 * Math.floor(a.length / 3)), o); o += 3 * Math.floor(a.length / 3); }
      for (let i = 2; i < p.length; i += 3) p[i] += LIFT;
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(p, 3));
      if (per) { const cc = new Float32Array(3 * np); for (let k = 0; k < np; k++) per(k, cc, 3 * k); g.setAttribute("color", new THREE.BufferAttribute(cc, 3)); }
      const dots = new THREE.Points(g, new THREE.PointsMaterial({ size: HEAD * dpr, sizeAttenuation: !!d.size, vertexColors: !!per, color: tint && !per ? d.tint : 0xffffff, map: L.dotTexture(), alphaTest: d.soft ? 0.05 : 0.5, transparent: true, depthWrite: false }));
      dots.frustumCulled = false; dots.renderOrder = 12;
      dots.userData.across = d.size || 0; dots.userData.soft = !!d.soft;      // Dot Display, Cloud Display: that many metres across; a cloud faint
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
    const ms = (d.meshes || []).filter((m) => !m.opaque && !m.solid);
    for (const m of d.meshes || []) if (m.solid && !m.opaque && m.tri.length) { const o = solidBody(m, tint); q.faces.push(o); q.group.add(o); }
    for (const m of d.meshes || []) if (m.opaque) {                      // a picture's mesh (Import Image): solid, in its own colours, no edges
      const n = Math.floor(m.P.length / 3), P = new Float32Array(3 * n), C = new Float32Array(3 * n).fill(1);
      for (let i = 0; i < 3 * n; i++) { P[i] = m.P[i] + (i % 3 === 2 ? LIFT : 0); if (m.colour && m.colour.length >= 3 * n) C[i] = m.colour[i] / 255; }
      const f = filledFaces(P, Uint32Array.from(m.tri), C, 1, 3);
      q.faces.push(f); q.group.add(f);
    }
    let nv = 0, nt = 0;
    for (const m of ms) { nv += Math.floor(m.P.length / 3); nt += Math.floor(m.tri.length / 3); }
    if (nv && nt) {                                                       // every mesh of the node in one: faces as the walls are, edges as lines
      const pos = new Float32Array(3 * nv), cc = new Float32Array(3 * nv).fill(1), idx = new Uint32Array(3 * nt);
      let v0 = 0, t0 = 0, mi = 0;
      const own = [1, 1, 1], one = tint;
      for (const m of ms) {
        if (per) per(mi++, own, 0);
        const tint = per ? own : one;                                     // a preview with a colour a mesh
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
      const all = V.edges(tri, nv), ed = all.length / 2 > MANY_EDGES ? outline(tri, all) : all, s = new L.Segs(ed.length / 2, line(), { order: 9 });      // a dense mesh (a ground): its outline only
      for (let k = 0; k < ed.length; k += 2) {
        const a = 3 * ed[k], e = 3 * ed[k + 1];
        s.set(k / 2, pos[a], pos[a + 1], pos[a + 2], pos[e], pos[e + 1], pos[e + 2], cc[a], cc[a + 1], cc[a + 2], cc[e], cc[e + 1], cc[e + 2]);
      }
      s.commit(ed.length / 2);
      q.segs.push(s); q.parts.push({ s, t: null, a: EDGE }); q.group.add(s.obj);
    }
    for (const im of d.images || []) {                                    // an image (the Aerial, nodes/source.js): a picture on the ground, over its extent
      const [x0, x1, y0, y1] = im.extent, tex = new THREE.TextureLoader().load(im.jpg, () => { dirty = true; M.wake(); });
      const o = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, y1 - y0), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
      o.position.set((x0 + x1) / 2, (y0 + y1) / 2, (im.z || 0) + LIFT); o.renderOrder = 2; o.frustumCulled = false;
      q.faces.push(o); q.group.add(o);
    }
  }
  /* tags and arrows: what Display's nodes write and point (d.marks, nodes/display.js). A tag is a small picture of
     its text: one that faces the eye, 20 px high whatever the distance, or one that lies in its plane, in metres.
     An arrow is three lines: its shaft and a head a quarter of its length (0.6 m at most), or as long as it says.
     Beside them (nodes/display2.js): a dimension's lines, a hatch's fill, a symbol at a point (so many px across,
     facing the eye), a Legend (in its rectangle, or in the view's top right corner). Drawn in stills too. */
  const TAG_H = 40, TAG_FONT = 26, TAG_PAD = 8, TAG_PX = 20;
  function written(text, colour) {
    const c = document.createElement("canvas"), face = getComputedStyle(document.body).fontFamily || "sans-serif", font = "500 " + TAG_FONT + "px " + face;
    let x = c.getContext("2d");
    x.font = font;
    c.width = Math.max(8, Math.ceil(x.measureText(text).width) + 2 * TAG_PAD); c.height = TAG_H;
    x = c.getContext("2d");
    x.font = font; x.textBaseline = "middle"; x.fillStyle = colour ? "rgb(" + colour.join(",") + ")" : "#fff";
    x.fillText(text, TAG_PAD, TAG_H / 2 + 1);
    const t = new THREE.CanvasTexture(c);
    t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
    if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    return { t, ratio: c.width / c.height };
  }
  function marks(q, d) {
    q.tags = [];
    const m = d.marks;
    if (!m) return;
    if (m.arrows.length) {
      const s = new L.Segs(3 * m.arrows.length, L.lineMaterial({ width: WIDTH * dpr, vertexColors: true }), { order: 12 });
      let k = 0;
      for (const { a, b, colour, head } of m.arrows) {
        const r = colour ? colour[0] / 255 : 1, g = colour ? colour[1] / 255 : 1, bl = colour ? colour[2] / 255 : 1;
        const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], len = Math.hypot(dx, dy, dz) || 1, h = head > 0 ? Math.min(head, len) : Math.min(0.25 * len, 0.6);
        let sx = -dy, sy = dx, sl = Math.hypot(sx, sy);                   // across the arrow, level
        if (sl < 1e-6 * len) { sx = 1; sy = 0; sl = 1; }
        sx *= 0.4 * h / sl; sy *= 0.4 * h / sl;
        const bz = b[2] + LIFT, hx = b[0] - dx / len * h, hy = b[1] - dy / len * h, hz = bz - dz / len * h;
        s.set(k++, a[0], a[1], a[2] + LIFT, b[0], b[1], bz, r, g, bl);
        s.set(k++, b[0], b[1], bz, hx + sx, hy + sy, hz, r, g, bl);
        s.set(k++, b[0], b[1], bz, hx - sx, hy - sy, hz, r, g, bl);
      }
      s.commit(k);
      q.segs.push(s); q.parts.push({ s, t: null, a: 1 }); q.group.add(s.obj);
    }
    for (const l of m.labels) {
      const w = written(String(l.text).slice(0, 80), l.colour);
      let o;
      if (l.plane) {                                                      // Text Tag 3D: in its plane, its letters `size` metres high
        const p = l.plane, hm = l.size * TAG_H / TAG_FONT, wm = hm * w.ratio, j = Math.max(0, Math.min(8, l.just | 0)), g = new THREE.PlaneGeometry(wm, hm);
        g.translate((1 - j % 3) * wm / 2, (Math.floor(j / 3) - 1) * hm / 2, 0);
        o = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: w.t, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
        const X = new THREE.Vector3(p[3], p[4], p[5]), Y = new THREE.Vector3(p[6], p[7], p[8]);
        o.matrixAutoUpdate = false;
        o.matrix.makeBasis(X, Y, new THREE.Vector3().crossVectors(X, Y)).setPosition(p[0], p[1], p[2] + LIFT);
        o.userData.flat = true;
      } else {
        o = new THREE.Sprite(new THREE.SpriteMaterial({ map: w.t, transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: false }));
        o.center.set(0, 0);
        o.position.set(l.at[0], l.at[1], l.at[2] + LIFT);
        o.userData.ratio = w.ratio;
      }
      o.frustumCulled = false; o.renderOrder = 13;
      q.tags.push(o); q.group.add(o);
    }
    const ls = m.lines || [];
    if (ls.length) {                                                      // a dimension's lines, a hatch's pattern
      const s = new L.Segs(ls.length, L.lineMaterial({ width: WIDTH * dpr, vertexColors: true }), { order: 12 });
      ls.forEach(({ a, b, colour }, k) => { const c = colour ? colour.map((x) => x / 255) : [1, 1, 1]; s.set(k, a[0], a[1], a[2] + LIFT, b[0], b[1], b[2] + LIFT, c[0], c[1], c[2]); });
      s.commit(ls.length);
      q.segs.push(s); q.parts.push({ s, t: null, a: 0.9 }); q.group.add(s.obj);
    }
    for (const f of m.fills || []) {                                     // a hatch's region: its colours a vertex, or one
      const n = f.P.length / 3, P = new Float32Array(f.P), C = new Float32Array(3 * n);
      for (let i = 0; i < n; i++) { P[3 * i + 2] += LIFT * 0.5; for (let c = 0; c < 3; c++) C[3 * i + c] = (f.C ? f.C[4 * i + c] : f.colour ? f.colour[c] : 255) / 255; }
      const o = filledFaces(P, f.tri, C, f.alpha === undefined ? 0.9 : f.alpha, 7);
      q.faces.push(o); q.group.add(o);
    }
    const looks = new Map();
    for (const y of m.symbols || []) {                                    // a symbol: a small picture, facing the eye, its size in px
      const key = [y.style, y.size, y.size2, y.fill, y.edge, y.width].join("|");
      if (!looks.has(key)) looks.set(key, symbolPicture(y));
      const p = looks.get(key), o = new THREE.Sprite(new THREE.SpriteMaterial({ map: p.t, transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: false, rotation: y.rotation || 0 }));
      o.position.set(y.at[0], y.at[1], y.at[2] + LIFT);
      o.userData.ratio = 1; o.userData.k = p.px / TAG_PX;
      o.frustumCulled = false; o.renderOrder = 13;
      q.tags.push(o); q.group.add(o);
    }
    if (m.legend && m.legend.rows.length) {                              // a Legend: its colours and tags as one picture
      const w = legendPicture(m.legend.rows), r = m.legend.rect;
      let o;
      if (r && r.w > 0 && r.h > 0) {                                      // in its rectangle, from its top left, as large as fits
        let hm = r.h, wm = hm * w.ratio;
        if (wm > r.w) { wm = r.w; hm = wm / w.ratio; }
        const g = new THREE.PlaneGeometry(wm, hm), X = new THREE.Vector3(...r.x), Y = new THREE.Vector3(...r.y), at = r.o.map((v, i) => v + r.y[i] * r.h);
        g.translate(wm / 2, -hm / 2, 0);
        o = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: w.t, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
        o.matrixAutoUpdate = false;
        o.matrix.makeBasis(X, Y, new THREE.Vector3().crossVectors(X, Y)).setPosition(at[0], at[1], at[2] + LIFT);
        o.userData.flat = true;
      } else {
        o = new THREE.Sprite(new THREE.SpriteMaterial({ map: w.t, transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: false }));
        o.center.set(1, 0);
        o.userData.ratio = w.ratio; o.userData.k = w.px / TAG_PX; o.userData.hud = w.px;
      }
      o.frustumCulled = false; o.renderOrder = 14;
      q.tags.push(o); q.group.add(o);
    }
  }
  /* A symbol's picture, twice its size in px: its shape filled and edged (Symbol (Advanced)), or drawn in its one colour (Symbol (Simple)). */
  function symbolPicture(y) {
    const css = Math.ceil(Math.max(y.size, y.size2 || 0) + 2 * (y.width || 1) + 4), c = document.createElement("canvas"), k = 2, x = c.getContext("2d");
    c.width = c.height = css * k;
    const rgb = (v) => "rgba(" + v[0] + "," + v[1] + "," + v[2] + "," + ((v[3] === undefined ? 255 : v[3]) / 255) + ")", fill = y.fill ? rgb(y.fill) : "#fff", edge = y.edge ? rgb(y.edge) : null;
    const R = y.size / 2 * k, cx = c.width / 2, st = ["none", "dot", "circle", "square", "diamond", "triangle", "cross", "plus", "star"][y.style] || "dot";
    x.lineWidth = (y.width || 1) * k * (edge ? 1 : 1.4); x.lineJoin = "round";
    x.beginPath();
    const poly = (n, r0, r1, turn) => { for (let i = 0; i < n * (r1 ? 2 : 1); i++) { const r = r1 && i % 2 ? r1 : r0, a = turn + i * Math.PI * 2 / (n * (r1 ? 2 : 1)); x[i ? "lineTo" : "moveTo"](cx + r * Math.sin(a), cx - r * Math.cos(a)); } x.closePath(); };
    if (st === "dot" || st === "circle") x.arc(cx, cx, R, 0, 2 * Math.PI);
    else if (st === "square") x.rect(cx - R * 0.85, cx - R * 0.85, 1.7 * R, 1.7 * R);
    else if (st === "diamond") poly(4, R, 0, 0);
    else if (st === "triangle") poly(3, R, 0, 0);
    else if (st === "star") poly(5, R, Math.max(0.2, Math.min(0.9, (y.size2 || y.size / 2) / y.size)) * R, 0);
    else { const d = st === "cross" ? R * 0.75 : R; if (st === "cross") { x.moveTo(cx - d, cx - d); x.lineTo(cx + d, cx + d); x.moveTo(cx + d, cx - d); x.lineTo(cx - d, cx + d); } else { x.moveTo(cx - d, cx); x.lineTo(cx + d, cx); x.moveTo(cx, cx - d); x.lineTo(cx, cx + d); } }
    const open = st === "cross" || st === "plus";
    if (open) { x.strokeStyle = edge || fill; x.stroke(); }
    else if (st === "dot" || edge) { x.fillStyle = fill; x.fill(); if (edge) { x.strokeStyle = edge; x.stroke(); } }
    else { x.strokeStyle = fill; x.stroke(); }
    const t = new THREE.CanvasTexture(c);
    t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
    if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    return { t, px: css };
  }
  /* A Legend's picture: a row a colour, its square and its tag, on the view's black; px: its height in css px. */
  function legendPicture(rows) {
    const k = 2, RH = 16, PAD = 8, face = getComputedStyle(document.body).fontFamily || "sans-serif", font = "500 " + 11 * k + "px " + face, c = document.createElement("canvas");
    let x = c.getContext("2d");
    x.font = font;
    const tw = Math.max(20, ...rows.map((r) => x.measureText(r.text).width / k));
    c.width = Math.ceil((PAD * 2 + 12 + 8 + tw) * k); c.height = Math.ceil((PAD * 2 + RH * rows.length - 4) * k);
    x = c.getContext("2d");
    x.fillStyle = "rgba(0,0,0,0.72)"; x.fillRect(0, 0, c.width, c.height);
    x.strokeStyle = "rgba(255,255,255,0.24)"; x.lineWidth = k; x.strokeRect(k / 2, k / 2, c.width - k, c.height - k);
    x.font = font; x.textBaseline = "middle";
    rows.forEach((r, i) => {
      const y = (PAD + RH * i) * k;
      x.fillStyle = "rgb(" + r.colour.join(",") + ")"; x.fillRect(PAD * k, y, 12 * k, 12 * k);
      x.fillStyle = "rgba(255,255,255,0.86)"; x.fillText(r.text, (PAD + 20) * k, y + 6.5 * k);
    });
    const t = new THREE.CanvasTexture(c);
    t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
    if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    return { t, ratio: c.width / c.height, px: c.height / k };
  }
  function paths(q, d) {
    const b = d.batch, P = b.P, st = b.start, np = b.count, n = b.points, pt = b.point, col = (k) => (pt[k] ? pt[k].values : null);
    const F = col("flags"), T = col("time"), S = col("speed"), H = d.walls ? col("height") : null;
    const dist = E.distances(b), len = E.lengths(b, dist), of = new Uint32Array(n);
    let lo = Infinity, hi = -Infinity;
    for (let p = 0; p < np; p++) { if (len[p] < lo) lo = len[p]; if (len[p] > hi) hi = len[p]; for (let i = st[p]; i < st[p + 1]; i++) of[i] = p; }
    const key = d.colour, c = new Float32Array(6), tint = tintOf(d), per = tintsOf(d);
    /* Live's cause mode: who made a guess (the footage, or the hand in Live). Birds: a path whose class is bird, one colour */
    const Cz = col("cause"), cn = Cz && pt.cause.names ? pt.cause.names : [], BY_LIVE = cn.indexOf("live"), BY_FOOTAGE = cn.indexOf("footage");
    const causeOn = !!Cz && BY_LIVE >= 0 && (V.cause || key === "cause");
    const caused = (i) => causeOn && (Cz[i] === BY_LIVE || Cz[i - 1] === BY_LIVE) && Cz[i] !== BY_FOOTAGE && Cz[i - 1] !== BY_FOOTAGE;
    const cls = b.path && b.path.class, bird = cls && cls.names ? cls.names.indexOf("bird") : -1;
    const OWN = key === "own" ? col("colour") : null;                    // Colour By through a gradient: r, g, b packed in a number a point
    const colour = (i, o) => {                                            // a point's colour, as Live gives it (the speed) or by another datum
      const p = of[i];
      if (per) per(p, c, o);
      else if (tint) { c[o] = tint[0]; c[o + 1] = tint[1]; c[o + 2] = tint[2]; }
      else if (OWN) { const v = OWN[i]; c[o] = (v & 255) / 255; c[o + 1] = (v >>> 8 & 255) / 255; c[o + 2] = (v >>> 16 & 255) / 255; }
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
      const [ux, uy, uz] = (b.look && b.look.wallDir) || [0, 0, 1];      // Extrude By's Direction: up, or e.g. skewed down
      solid.forEach((i, k) => {
        const a = 3 * (i - 1), e = 3 * i, o = 12 * k, v = 4 * k, za = P[a + 2] + LIFT, ze = P[e + 2] + LIFT, ha = H[i - 1], he = H[i];
        colour(i - 1, 0); colour(i, 3);
        pos.set([P[a], P[a + 1], za, P[e], P[e + 1], ze, P[a] + ux * ha, P[a + 1] + uy * ha, za + uz * ha, P[e] + ux * he, P[e + 1] + uy * he, ze + uz * he], o);
        cc.set([c[0], c[1], c[2], c[3], c[4], c[5], c[0], c[1], c[2], c[3], c[4], c[5]], o);
        up[v + 2] = up[v + 3] = 1;
        tt.fill(T ? T[i] : 0, v, v + 4);
        idx.set([v, v + 1, v + 2, v + 2, v + 1, v + 3], 6 * k);
        sT.set(k, P[a] + ux * ha, P[a + 1] + uy * ha, za + uz * ha, P[e] + ux * he, P[e + 1] + uy * he, ze + uz * he, c[0], c[1], c[2], c[3], c[4], c[5]);
      });
      posts.forEach((i, k) => { const e = 3 * i, h = H[i]; colour(i, 0); sP.set(k, P[e], P[e + 1], P[e + 2] + LIFT, P[e] + ux * h, P[e + 1] + uy * h, P[e + 2] + LIFT + uz * h, c[0], c[1], c[2]); });
      sT.commit(m); sP.commit(posts.length);
      const thick = b.look && b.look.thick > 0 ? b.look.thick : 0;
      if (thick) {                                                        // solids: each wall pushed out along its normal by the Thickness
        const shade = (b.look && b.look.shade) || "stone";
        const one3 = shade === "plaster" ? PLASTER : shade === "dark" ? DARK : (tint || SOLID_COLOUR);
        const colAt = shade === "colour" && !tint ? (j) => { colour(j, 0); return [c[0], c[1], c[2]]; } : () => one3;
        q.walls3 = solidWalls(P, H, st, np, sure, [ux, uy, uz], thick, colAt, shade);
        q.parts[0].a = 0;                                                 // the paths' own lines would sit on the slabs' edges
        if (shade === "dark") {                                           // dark slabs: their top edges drawn in the paths' colours
          q.segs.push(sT); q.parts.push({ s: sT, t: times(solid), a: 1 }); sP.dispose();
        } else { sT.dispose(); sP.dispose(); }
      } else {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("col", new THREE.BufferAttribute(cc, 3));
        g.setAttribute("up", new THREE.BufferAttribute(up, 1)); g.setAttribute("tt", new THREE.BufferAttribute(tt, 1));
        g.setIndex(new THREE.BufferAttribute(idx, 1));
        q.walls3 = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: WALL_VS, fragmentShader: WALL_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
          uniforms: { uAlpha: { value: 1 }, uTrim: { value: 1e9 } } }));
        q.walls3.frustumCulled = false; q.walls3.renderOrder = 8;
        q.segs.push(sT, sP);
        q.parts.push({ s: sT, t: times(solid), a: 1 }, { s: sP, t: times(posts), a: 0.36 });
      }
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

  /* ---------- the ground: the site's context lines where it has them (Live's Ground › D, as the photo and film modes
     show the final piece; 1 Dec, the user: Nodes' view "the same we alr have from photo/cinematic mode"), else each
     camera's own, as Live makes it (its package's scene, terrain and aerial). ?ground=A, B or C: each camera's own. ---------- */
  const pkgOf = (run, name) => "/live/pkg/" + name + "?run=" + encodeURIComponent(run);
  const wantGround = asked.get("ground");
  const OWN = wantGround === "A" || wantGround === "B" || wantGround === "C";
  let ctx = null, ctxState = OWN ? "none" : "loading";                  // the context's ContextView (live/context.js)
  /* Live's context (syncContext): from the first camera whose package has it (every camera of a site has the same
     lines, each in its own frame), drawn once, fading out past the cameras; the cameras' grounds draw nothing (D) */
  async function context() {
    try {
      for (const g of D.grounds || []) {
        if (!g || !g.run) continue;
        const r = await fetch(pkgOf(g.run, "context.json"));
        if (!r.ok) continue;
        const head = await r.json(), b = await fetch(pkgOf(g.run, "context.bin"));
        if (!b.ok) throw new Error("context.bin: " + b.status);
        const view = new L.ContextView(L.parseContext(await b.arrayBuffer(), head.segments));
        view.lines.position.set(g.offset[0], g.offset[1], g.offset[2]);
        view.setCameras((D.grounds || []).filter((c) => c && c.camera && c.camera.C).map((c) => [c.camera.C[0] + c.offset[0], c.camera.C[1] + c.offset[1], c.camera.C[2] + c.offset[2]]));
        scene.add(view.lines); ctx = view; ctxState = "on"; ctxLook();
        dirty = true; M.wake();
        return;
      }
    } catch (e) { V.groundError = String(e.message || e); }
    ctxState = "none";                                                  // no context: each camera's own ground, as before
    for (const g of grounds) g.setMode(g.own);
    dirty = true; M.wake();
  }
  /** The context as the film has it: flat, at its brightness (film.js look). */
  function ctxLook() {
    if (!ctx || !FILM) return;
    ctx.setFlat(fl.flat !== false);
    ctx.material.opacity = fl.ctx ?? 1;
  }
  /** The film's settings (its look; its ramp, or the photo mode's where the film has none yet, as film.js filmColours). */
  async function filmLook() {
    const post = (url, body) => fetch(url, { method: "POST", headers: { "X-Groundtrack": "1", "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => (r.ok ? r.json() : {}));
    try { const r = await post("/api/live/film", { action: "load", name: "final" }); if (r && r.film && r.film.look) fl = { ...fl, ...r.film.look }; } catch (e) { /* the film's defaults */ }
    let ramp = fl.ramp || null;
    if (!ramp) try {
      const q = (await post("/api/live/photo", { action: "prefs" })).prefs;
      if (q && Number.isFinite(+q.lo) && Number.isFinite(+q.hi))
        ramp = { lo: +q.lo, hi: +q.hi, log: q.log !== false, gamma: +q.gamma || 1, invert: !!q.invert,
                 stops: !q.grad || q.grad === "motus" ? null : q.grad === "custom" ? q.stops : (L.GRADIENTS[q.grad] || null) };
    } catch (e) { /* Live's ramp */ }
    if (ramp && L.setRampMap(ramp)) { for (const q of draws.values()) q.stale = true; V.setDraws(G.draws || []); }
    ctxLook();
    dirty = true; M.wake();
  }
  /** The drawing's size as film.js geometry() takes it: the 90th percentile radius of the 85 % core about its median. */
  function radius() {
    const P = D.P, n = Math.floor((P ? P.length : 0) / 3), step = Math.max(1, Math.floor(n / 6000)), Q = [];
    for (let i = 0; i < n; i += step) { const x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2]; if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) Q.push([x, y, z]); }
    if (Q.length < 10) return 50;
    const med = (A) => [0, 1, 2].map((a) => { const v = A.map((p) => p[a]).sort((m, k) => m - k); return v[v.length >> 1]; });
    const m = med(Q), dd = Q.map((p) => Math.hypot(p[0] - m[0], p[1] - m[1], p[2] - m[2])), sd = [...dd].sort((a, b) => a - b);
    const core = Q.filter((_, i) => dd[i] <= sd[Math.floor(0.85 * (sd.length - 1))]), c = med(core);
    const rr = core.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2])).sort((a, b) => a - b);
    return Math.max(5, rr[Math.floor(0.9 * (rr.length - 1))]);
  }
  /** A camera as the film draws it (film.js bodies): the body only, its rays to the ground and its reach gone. */
  function bodies(cl) {
    cl.foot.obj.visible = false;
    const [r, g, b] = cl.rgb, fr = cl.frame;
    for (let i = 0; i < 4; i++) { const j = 3 * i + 1, x = fr.pos[6 * j], y = fr.pos[6 * j + 1], z = fr.pos[6 * j + 2]; fr.set(j, x, y, z, x, y, z, r, g, b); }
    fr.commit(12);
    fr.obj.renderOrder = 20; fr.material.depthTest = false; fr.material.opacity = 0.95; fr.material.filmW = 1.5;
  }
  async function ground(g) {
    const pkg = (name) => pkgOf(g.run, name);
    const ok = async (name) => { const r = await fetch(pkg(name)); if (!r.ok) throw new Error(name + ": " + r.status); return r; };
    try {
      const meta = await (await ok("scene.json")).json(), heights = new Float32Array(await (await ok("terrain.f32")).arrayBuffer());
      const tex = await new THREE.TextureLoader().loadAsync(pkg("aerial.jpg"));
      const sc = L.prepareScene(meta, heights), made = L.makeGround(sc, heights, tex);
      /* Live's own default is B, dark contours; on a ground with no relief there is nothing for contours to show: its aerial */
      let z0 = Infinity, z1 = -Infinity;
      for (let i = 0; i < heights.length; i += 7) { const z = heights[i]; if (z < z0) z0 = z; if (z > z1) z1 = z; }
      made.own = OWN ? wantGround : z1 - z0 < 1.5 ? "A" : "B";
      made.setMode(ctxState === "none" ? made.own : "D");                // D: the context draws the ground (Live's mode 3: nothing of its own)
      made.mesh.position.set(g.offset[0], g.offset[1], g.offset[2]);
      scene.add(made.mesh); grounds.push(made);
      dirty = true; M.wake();
      /* the camera itself, as Live's white ghost: its rays, its image's edge and what it sees of the ground */
      const parts = await liveParts, blank = document.createElement("canvas");
      blank.width = blank.height = 2;                                     // makeCameras wants a picture for its video plane: not shown here
      const ghost = parts.makeCameras(sc, blank).ghost;
      if (FILM) bodies(ghost);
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
    if (lens) {                                                         // a picture through a View node's camera (capture)
      const p = lens.position, t = lens.target, dx = t[0] - p[0], dy = t[1] - p[1], dist = Math.hypot(dx, dy, t[2] - p[2]) || 1, half = 12 / lens.lens;
      const down = Math.hypot(dx, dy) < 1e-6 * dist;                    // straight down or up: north is up in the picture
      camera.fov = 2 * Math.atan(half) / RAD; camera.aspect = vw / vh; camera.updateProjectionMatrix();
      camera.position.set(p[0], p[1], p[2]); camera.up.set(0, down ? 1 : 0, down ? 0 : 1); camera.lookAt(t[0], t[1], t[2]);
      return dist * half / TAN;
    }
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
    const all = [...draws.values()].filter((q) => !q.gone && !q.out), d = all.find((q) => q.batch), xs = [], ys = [], tops = [];
    const put = (a, per) => { for (let j = 0, n = Math.floor(a.length / per), step = n > 40000 ? 4 : 1; j < n; j += step) { const x = a[j * per], y = a[j * per + 1], z = a[j * per + 2]; if (x === x) { xs.push(fy * x - fx * y); ys.push(fx * s * x + fy * s * y + c * z); } } };
    for (const q of all) { for (const a of q.points || []) put(a, 3); for (const a of q.planes || []) put(a, 9); if (!d) for (const m of q.meshes || []) put(m.P, 3); }      // meshes frame only without paths (a ground mesh would take the frame)
    if (d) {
      const b = d.batch, P = b.P, F = b.point.flags ? b.point.flags.values : null, H = d.walls && b.point.height ? b.point.height.values : null;
      const [ux, uy, uz] = (b.look && b.look.wallDir) || [0, 0, 1];
      for (let j = 0, n = b.points, step = n > 40000 ? 4 : 2; j < n; j += step) {
        if (F && F[j] & 1) continue;                                      // a guess may leave the frame
        const x = P[j * 3], y = P[j * 3 + 1], z = P[j * 3 + 2];
        xs.push(fy * x - fx * y); ys.push(fx * s * x + fy * s * y + c * z);
        if (H) tops.push(ys[ys.length - 1] + H[j] * (fx * s * ux + fy * s * uy + c * uz));     // the wall's far edge, along its Direction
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
  function fresh(q, d) {                                                // built again only when what it draws is not the same
    if (q.batch !== d.batch || q.colour !== d.colour || q.tint !== d.tint || q.tints !== d.tints || q.size !== d.size || q.marks !== d.marks || q.walls !== d.walls || !q.group || q.stale || !same(q.points, d.points) || !same(q.planes, d.planes) || !same(q.meshes, d.meshes) || !same(q.images, d.images)) {
      q.batch = d.batch; q.colour = d.colour; q.tint = d.tint; q.tints = d.tints; q.size = d.size; q.marks = d.marks; q.walls = d.walls; q.points = d.points; q.planes = d.planes; q.meshes = d.meshes; q.images = d.images; q.stale = false;
      build(q, d);
    }
    q.trim = d.trim; q.op = d.opacity > 0 ? d.opacity : 1;            // a material's transparency (Custom Preview)
  }
  /* What an Output node has wired in (graph.js G.sinks): built beside the view's own, drawn in a picture of it only
     (capture, only), never by the view itself. Kept while the same; the ones not in list go. */
  function outs(list) {
    const ids = new Set();
    for (const d of list) {
      const id = "out" + d.id;
      let q = draws.get(id);
      if (!q) { q = { id, alpha: 1, dim: 1, out: true }; draws.set(id, q); }
      fresh(q, d); ids.add(id);
    }
    for (const q of [...draws.values()]) if (q.out && !ids.has(q.id)) { free(q); draws.delete(q.id); }
    return ids;
  }
  V.release = () => { if (V.ok) outs([]); };
  V.setDraws = (list) => {
    if (!V.ok) return;
    const seen = new Set(), anySel = list.some((d) => d.sel);
    for (const d of list) {
      seen.add(d.id);
      let q = draws.get(d.id);
      if (!q) { q = { id: d.id, alpha: 0, dim: 1 }; draws.set(d.id, q); M.to(q, "alpha", 1, 240); }
      else if (q.gone) { q.gone = false; M.to(q, "alpha", 1, 240); }
      fresh(q, d);
      const dim = anySel && !d.sel ? 0.22 : 1;
      if (dim !== q.dimTo) { q.dimTo = dim; M.to(q, "dim", dim, 240); }
    }
    for (const q of draws.values()) if (!seen.has(q.id) && !q.gone && !q.out) {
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
    const far = aim(vw, vh), k = FILM ? cw / FILM_W * (fl.kmul || 1) : 1, w = (FILM ? k : WIDTH) * dpr;      // the film's: Live's 1 px x width / 1500
    const ppm = FILM && Rwhole ? (vh / 2) * 0.95 * FILLK / Rwhole : (vh / 2) / (Math.max(far, 1) * TAN);       // pixels a metre: the film's, fixed in the world; else where it looks
    let hudAt = lens ? 12 : 72;                                           // the Legends in the lower right corner, one over the other (css px from the bottom: over the clock's bar)
    camera.updateMatrixWorld();
    for (const q of draws.values()) {
      if (!q.group) continue;
      q.group.visible = pick ? pick.has(q.id) : !q.out;
      const al = q.alpha * q.dim * (q.op || 1), live = q.trim === "clock", t = live ? V.clock : typeof q.trim === "number" ? q.trim : null;
      for (const part of q.parts) {
        const m = part.s.material, k = t === null || !part.t ? part.t ? part.t.length : part.s.n : upTo(part.t, t);
        part.s.n = k; part.s.geo.instanceCount = k;
        m.linewidth = w; m.opacity = part.a * al; m.resolution.set(vw, vh);
        if (m.dashed) { m.dashSize = 1.6 * w / ppm; m.gapSize = 3.2 * dpr / ppm + m.dashSize; }      // tracks.js setDashScale: dots about 1.6 px long, 4 px apart
      }
      if (q.walls3 && q.walls3.userData.solid) q.walls3.visible = al > 0.05;                   // a solid stays opaque
      else if (q.walls3) { q.walls3.material.uniforms.uAlpha.value = al; q.walls3.material.uniforms.uTrim.value = t === null ? 1e9 : t; }
      for (const o of q.faces) if (o.userData.solid) o.visible = al > 0.05; else if (o.material.uniforms) o.material.uniforms.uAlpha.value = al * (o.userData.alpha || 1); else o.material.opacity = 0.85 * al;      // an image: its own opacity; a fill its own
      for (const o of q.dots) {                                           // a dot of a size: that many metres across where it is (three scales by the canvas's half height)
        o.material.size = o.userData.across ? o.userData.across * vh / (cv.height * Math.tan(camera.fov / 2 * RAD)) : HEAD * dpr;
        o.material.opacity = o.userData.soft ? 0.45 * al : al; o.visible = al > 0.1;
      }
      const ty = TAG_PX * dpr * 2 * Math.tan(camera.fov / 2 * RAD) / vh;
      for (const o of q.tags || []) {
        o.material.opacity = al;
        if (o.userData.flat) continue;
        const k = o.userData.k || 1;                                      // a symbol, a Legend: so many px; a tag: 20
        o.scale.set(ty * k * o.userData.ratio, ty * k, 1);
        if (o.userData.hud && q.group.visible) { o.position.set(1 - 2 * 16 * dpr / vw, -1 + 2 * hudAt * dpr / vh, 0.5).unproject(camera); hudAt += o.userData.hud + 8; }
      }
      if (!q.heads) continue;
      const at = live ? V.clock : null;
      if (at !== q.at) { q.headsAt(at); q.at = at; }
      q.heads.material.size = HEAD * dpr; q.heads.material.opacity = al; q.heads.visible = al > 0.5;
    }
    for (const f of frames) for (const m of f.materials()) { m.linewidth = (m.filmW ? m.filmW * k : m.baseWidth) * dpr; m.resolution.set(vw, vh); }
    if (ctx) { ctx.setWidth(k * dpr); ctx.material.resolution.set(vw, vh); }   // Live's: 1 px (the film's: k)
    if (fx && !plain) {                                                  // the film's grade, into the pane
      fx.begin(vw, vh);
      fx.add(scene, camera, 1);
      fx.overlay(null);
      fx.finish({ seed: Math.random() * 1000, rect: { x: Math.round(ox * dpr), y: Math.round(oy * dpr), w: vw, h: vh, canvasW: cv.width, canvasH: cv.height } });
    } else renderer.render(scene, camera);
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
    if (FILM) {
      try { fx = L.makeFx(renderer); } catch (e) { fx = null; V.fxError = String(e.message || e); }      // Live's plain look then
      Rwhole = radius();
      filmLook();
    }
    if (!OWN) context();
    for (const g of D.grounds || []) ground(g);
    addEventListener("keydown", (e) => {                                 // C, as in Live: cause mode
      if (e.ctrlKey || e.metaKey || e.altKey || e.key.toLowerCase() !== "c" || /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) return;
      V.setCause(!V.cause);
    });

    const at = (e) => { const r = cv.parentElement.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const halt = () => { glide = null; for (const k of ["az", "el", "h", "tx", "ty", "tz"]) M.stop(cam, k); };
    /* Kangaroo2's Grab (ui/graph.js G.grabbable): while a Grab node is selected, a press within GRAB_PX of one of its
       solver's particles takes it, and the particle goes where the pointer has it, at the depth it was taken from,
       until the button is let go. Anywhere else the view turns as always. */
    const GRAB_PX = 8, v3 = THREE ? new THREE.Vector3() : null;
    let grabbing = null;
    const grabAt = (p) => {
      const g = G.grabbable && G.grabbable();
      if (!g || !v3) return null;
      camera.updateMatrixWorld();
      let best = -1, bd = GRAB_PX * GRAB_PX, bz = 0;
      for (let i = 0; i < g.count; i++) {
        v3.set(g.P[3 * i], g.P[3 * i + 1], g.P[3 * i + 2] + LIFT).project(camera);
        if (v3.z < -1 || v3.z > 1) continue;                               // behind the lens, or past what it sees
        const dx = (v3.x + 1) / 2 * cw - p[0], dy = (1 - v3.y) / 2 * ch - p[1], d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = i; bz = v3.z; }
      }
      return best < 0 ? null : { node: g.node, index: best, z: bz };
    };
    const grabTo = (p) => {
      v3.set(2 * p[0] / cw - 1, 1 - 2 * p[1] / ch, grabbing.z).unproject(camera);
      G.grab(grabbing.node, grabbing.index, [v3.x, v3.y, v3.z - LIFT]);
    };
    cv.addEventListener("pointerdown", (e) => {
      try { cv.setPointerCapture(e.pointerId); } catch (err) { /* a pointer that is already gone */ }
      if (e.button === 0 && !e.shiftKey && (grabbing = grabAt(at(e)))) { halt(); cv.style.cursor = "grabbing"; grabTo(at(e)); return; }
      halt(); zoomGoal = null; V.auto = false;
      cam.az = wrap(cam.az); cam.el = wrap(cam.el);
      const p = at(e);
      /* Upside down (over the top, or under and past it) the turning to the side is the other way, so what is
         near still follows the hand. Decided once, when the drag begins: it does not flip under the hand. */
      drag = { pan: e.button !== 0 || e.shiftKey, x: p[0], y: p[1], t: e.timeStamp, vaz: 0, vel: 0, side: Math.cos(cam.el * RAD) < 0 ? -1 : 1 };
      cv.style.cursor = "grabbing";
    });
    cv.addEventListener("pointermove", (e) => {
      if (grabbing) { grabTo(at(e)); return; }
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
      if (grabbing) { const g = grabbing; grabbing = null; cv.style.cursor = ""; G.grab(g.node, null); return; }      // let go: the solver has it again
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
  /* o.only: draw entries (graph.js G.sinks) drawn in place of the view's own. o.camera: a View node's { position,
     target, lens } in place of the view's. o.clear: nothing behind what is drawn (the PNG has alpha), the ground left
     out: the picture is drawn over black and over white, and what differs between the two is not there. */
  function cut(black, white) {
    const x = black.getContext("2d"), A = x.getImageData(0, 0, black.width, black.height), p = A.data;
    const B = white.getContext("2d").getImageData(0, 0, black.width, black.height).data;
    for (let i = 0; i < p.length; i += 4) {
      const a = 255 - Math.max(0, (B[i] - p[i] + B[i + 1] - p[i + 1] + B[i + 2] - p[i + 2]) / 3);
      if (a <= 0.5) { p[i] = p[i + 1] = p[i + 2] = p[i + 3] = 0; continue; }
      const k = 255 / a;
      p[i] *= k; p[i + 1] *= k; p[i + 2] *= k; p[i + 3] = a;
    }
    x.putImageData(A, 0, 0);
    return black;
  }
  V.capture = (w, h, o) => {
    if (!V.ok) return null;
    o = o || {};
    const hid = [];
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
      if (o.only) pick = outs(o.only);
      lens = o.camera || null;
      plain = !!o.clear;                                                 // a transparent still: without the grade (its alpha is what differs over black and white)
      if (o.clear) for (const m of [...grounds.map((g) => g.mesh), ...(ctx ? [ctx.lines] : [])]) if (m.visible) { m.visible = false; hid.push(m); }
      const shot = (behind) => {
        renderer.setClearColor(behind, 1);
        render();
        const c = document.createElement("canvas"); c.width = cv.width; c.height = cv.height;
        const c2 = c.getContext("2d", { willReadFrequently: !!o.clear });
        c2.fillStyle = "#000"; c2.fillRect(0, 0, c.width, c.height);
        c2.drawImage(cv, 0, 0);                                          // in the same task as the drawing: the buffer is still there
        return c;
      };
      out = shot(0x000000);
      if (o.clear) out = cut(out, shot(0xffffff));
    } finally {
      pick = null; lens = null; plain = false; camera.fov = FOV;
      for (const m of hid) m.visible = true;
      renderer.setClearColor(0x000000, 1);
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
