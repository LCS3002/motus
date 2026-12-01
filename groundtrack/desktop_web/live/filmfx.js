/* The film mode's picture (film.js): the portfolio film's grade (runs/_portfolio/_tools/film.py grade()), in WebGL.

   A frame: the 3D rendered (into a multisampled target) once or several times (motion blur: sub-frames over half a
   frame's time; a dissolve: the other shot's view), summed into a float target with weights; then the grade on it:
     bloom      the parts above 90/255, blurred at sigma 10 and 36 px (of 1920), added x0.8 and x0.5
     ground     the blacks lifted to a faint cool gradient (blue-grey above, near black below), never dead black
     curve      a gentle S-curve, mids lifted (x^2 (3 - 2x) 0.3 + 0.7 x)^0.9
     vignette   1 - 0.16 max(r - 0.6, 0)^1.6
     grain      normal, sigma 1.6 / 255, new every frame
   "plain" (the footage as filmed: vignette 0.10 from r 0.7, grain 1.2) blends into it at the opening. Then the overlay
   (labels, traces: a 2D canvas at the frame's size) and a fade. Out to the screen (a rectangle of the canvas) or into
   a target read back as a PNG. The canvas's output is linear (live.js): the values are the PNG's, as film.py's. */
import * as THREE from "three";

const VERT = `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const ADD = `uniform sampler2D tSrc; uniform float uW; varying vec2 vUv;
void main() { gl_FragColor = vec4(texture2D(tSrc, vUv).rgb * uW, 1.0); }`;

const BRIGHT = `uniform sampler2D tSrc; varying vec2 vUv;
void main() { vec3 c = texture2D(tSrc, vUv).rgb; gl_FragColor = vec4(max(c - 90.0 / 255.0, 0.0), 1.0); }`;

const BLUR = `uniform sampler2D tSrc; uniform vec2 uDir; uniform float uSigma; varying vec2 vUv;
void main() {
  vec3 s = texture2D(tSrc, vUv).rgb; float w = 1.0;
  int R = int(ceil(3.0 * uSigma));
  for (int i = 1; i < 64; i++) {
    if (i > R) break;
    float g = exp(-0.5 * float(i * i) / (uSigma * uSigma));
    s += g * (texture2D(tSrc, vUv + uDir * float(i)).rgb + texture2D(tSrc, vUv - uDir * float(i)).rgb);
    w += 2.0 * g;
  }
  gl_FragColor = vec4(s / w, 1.0);
}`;

const GRADE = `uniform sampler2D tSrc, tB1, tB2, tOver; uniform vec2 uSize; uniform float uPlain, uFade, uSeed, uOver, uFlip;
varying vec2 vUv;
float hash(vec2 p) { p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
vec3 gauss(vec2 px) {
  vec3 u1 = vec3(hash(px + uSeed), hash(px + uSeed + 17.3), hash(px + uSeed + 41.7));
  vec3 u2 = vec3(hash(px - uSeed + 7.1), hash(px - uSeed + 29.9), hash(px - uSeed + 63.5));
  return sqrt(-2.0 * log(max(u1, 1e-6))) * cos(6.2831853 * u2);
}
void main() {
  vec2 px = vUv * uSize;                                   // pixels, y up
  float yd = (1.0 - vUv.y) * uSize.y;                      // pixels from the top (film.py's yy)
  vec3 c = texture2D(tSrc, vUv).rgb;
  float r = length(vec2((px.x - uSize.x * 0.5) / (uSize.x * 0.5), (yd - uSize.y * 0.5) / (uSize.y * 0.5)));
  vec3 n = gauss(floor(px));
  // plain: the footage as filmed
  vec3 p = c * (1.0 - 0.10 * pow(max(r - 0.7, 0.0), 1.6)) + n * (1.2 / 255.0);
  // the grade
  vec3 f = c + 0.8 * texture2D(tB1, vUv).rgb + 0.5 * texture2D(tB2, vUv).rgb;
  float top = 1.0 - yd / uSize.y;
  vec3 bg = (vec3(10.0, 14.0, 20.0) * top + vec3(6.0, 7.0, 9.0) * (1.0 - top)) / 255.0;
  f = f + bg * (1.0 - clamp(f, 0.0, 1.0));
  vec3 x = clamp(f, 0.0, 1.0);
  x = pow(x * x * (3.0 - 2.0 * x) * 0.3 + x * 0.7, vec3(0.9));
  x *= 1.0 - 0.16 * pow(max(r - 0.6, 0.0), 1.6);
  x += n * (1.6 / 255.0);
  vec3 o = clamp(mix(x, clamp(p, 0.0, 1.0), uPlain), 0.0, 1.0);
  if (uOver > 0.5) { vec4 ov = texture2D(tOver, vec2(vUv.x, uFlip > 0.5 ? 1.0 - vUv.y : vUv.y)); o = mix(o, ov.rgb, ov.a); }
  gl_FragColor = vec4(o * uFade, 1.0);
}`;

export function makeFx(renderer) {
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  const sc = new THREE.Scene();
  sc.add(quad);
  const mat = (frag, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms,
    depthTest: false, depthWrite: false, toneMapped: false, ...extra });
  const mAdd = mat(ADD, { tSrc: { value: null }, uW: { value: 1 } },
    { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
  const mBright = mat(BRIGHT, { tSrc: { value: null } });
  const mBlur = mat(BLUR, { tSrc: { value: null }, uDir: { value: new THREE.Vector2() }, uSigma: { value: 1 } });
  const mGrade = mat(GRADE, { tSrc: { value: null }, tB1: { value: null }, tB2: { value: null }, tOver: { value: null },
    uSize: { value: new THREE.Vector2() }, uPlain: { value: 0 }, uFade: { value: 1 }, uSeed: { value: 0 }, uOver: { value: 0 }, uFlip: { value: 1 } });
  const overTex = new THREE.CanvasTexture(document.createElement("canvas"));
  overTex.colorSpace = THREE.NoColorSpace; overTex.minFilter = THREE.LinearFilter; overTex.generateMipmaps = false;
  let T = null, W = 0, H = 0, readBuf = null, readCanvas = null;

  function target(w, h, opts = {}) {
    const t = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...opts });
    t.texture.colorSpace = THREE.NoColorSpace;
    t.texture.generateMipmaps = false;
    return t;
  }

  /** The targets for a frame w x h (device pixels). */
  function size(w, h) {
    w = Math.max(2, w | 0); h = Math.max(2, h | 0);
    if (T && W === w && H === h) return;
    if (T) for (const t of Object.values(T)) t.dispose();
    W = w; H = h;
    const h2 = [Math.max(1, w >> 1), Math.max(1, h >> 1)], h4 = [Math.max(1, w >> 2), Math.max(1, h >> 2)];
    T = {
      scene: target(w, h, { samples: 4, depthBuffer: true }),
      acc: target(w, h, { type: THREE.HalfFloatType }),
      b1a: target(...h2, { type: THREE.HalfFloatType }), b1b: target(...h2, { type: THREE.HalfFloatType }),
      b2a: target(...h4, { type: THREE.HalfFloatType }), b2b: target(...h4, { type: THREE.HalfFloatType }),
      out: target(w, h),
    };
  }

  function pass(m, to, keep = false) {
    quad.material = m;
    renderer.setRenderTarget(to);
    if (to) renderer.setViewport(0, 0, to.width / renderer.getPixelRatio(), to.height / renderer.getPixelRatio());
    const auto = renderer.autoClear;
    if (keep) renderer.autoClear = false;                            // (adding to what is there: render() would clear it first)
    renderer.render(sc, cam);
    renderer.autoClear = auto;
  }

  /** Begin a frame w x h device pixels: the sum cleared. */
  function begin(w, h) {
    size(w, h);
    renderer.setRenderTarget(T.acc);
    renderer.setClearColor(0x000000, 1);
    renderer.clear(true, false, false);
  }

  /** The 3D seen by camera c, added to the frame with weight wt. cssW x cssH: the frame in CSS pixels (the lines'
      widths are CSS pixels, as in Live). */
  function add(scene3, c, wt = 1) {
    const pr = renderer.getPixelRatio(), auto = renderer.autoClear;
    renderer.setRenderTarget(T.scene);
    renderer.setViewport(0, 0, W / pr, H / pr);
    renderer.setScissorTest(false);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    renderer.autoClear = false;
    renderer.render(scene3, c);
    renderer.autoClear = auto;
    mAdd.uniforms.tSrc.value = T.scene.texture;
    mAdd.uniforms.uW.value = wt;
    pass(mAdd, T.acc, true);                                         // summed: sub-frames (motion blur), a dissolve's two shots
  }

  /** The overlay (a canvas at the frame's size, transparent), or null. */
  function overlay(cv) {
    if (!cv) { mGrade.uniforms.uOver.value = 0; return; }
    if (overTex.image !== cv) { overTex.image = cv; }
    overTex.needsUpdate = true;
    mGrade.uniforms.tOver.value = overTex;
    mGrade.uniforms.uOver.value = 1;
  }

  /** The grade on the sum, then out: to the screen at rect {x, y (from the top), w, h} (CSS pixels) or, without a rect,
      into the out target. plain 0..1 (the footage's own look), fade 0..1, seed: the grain's. */
  function finish({ plain = 0, fade = 1, seed = Math.random() * 1000, rect = null } = {}) {
    const sx = W / 1920;
    mBright.uniforms.tSrc.value = T.acc.texture;
    pass(mBright, T.b1a);
    const blur = (a, b, sigma) => {
      mBlur.uniforms.uSigma.value = Math.min(20, sigma);
      mBlur.uniforms.tSrc.value = a.texture; mBlur.uniforms.uDir.value.set(1 / a.width, 0); pass(mBlur, b);
      mBlur.uniforms.tSrc.value = b.texture; mBlur.uniforms.uDir.value.set(0, 1 / b.height); pass(mBlur, a);
    };
    mAdd.uniforms.tSrc.value = T.b1a.texture; mAdd.uniforms.uW.value = 1;
    renderer.setRenderTarget(T.b2a); renderer.clear(true, false, false); pass(mAdd, T.b2a);   // the bright parts, at a quarter
    blur(T.b1a, T.b1b, 10 * sx / 2);                                                         // sigma 10 px of 1920, at half size
    blur(T.b2a, T.b2b, 36 * sx / 4);                                                         // sigma 36 px, at a quarter
    const u = mGrade.uniforms;
    u.tSrc.value = T.acc.texture; u.tB1.value = T.b1a.texture; u.tB2.value = T.b2a.texture;
    u.uSize.value.set(W, H); u.uPlain.value = plain; u.uFade.value = fade; u.uSeed.value = seed % 1000;
    u.uFlip.value = 0;                                                                      // a CanvasTexture is flipped already
    if (rect) {                                                     // (rect.canvasW / canvasH: the canvas in the renderer's units, where they are not its CSS size: Nodes' view)
      const el = renderer.domElement, Hc = rect.canvasH ?? el.clientHeight;
      quad.material = mGrade;
      renderer.setRenderTarget(null);
      renderer.setViewport(rect.x, Hc - rect.y - rect.h, rect.w, rect.h);
      renderer.setScissor(rect.x, Hc - rect.y - rect.h, rect.w, rect.h);
      renderer.setScissorTest(true);
      renderer.render(sc, cam);
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, rect.canvasW ?? el.clientWidth, Hc);
    } else pass(mGrade, T.out);
    renderer.setRenderTarget(null);
  }

  /** The out target as a PNG (a Blob). */
  async function png() {
    if (!readBuf || readBuf.length !== 4 * W * H) readBuf = new Uint8Array(4 * W * H);
    renderer.readRenderTargetPixels(T.out, 0, 0, W, H, readBuf);
    if (!readCanvas) readCanvas = document.createElement("canvas");
    readCanvas.width = W; readCanvas.height = H;
    const g = readCanvas.getContext("2d"), img = g.createImageData(W, H), row = 4 * W;
    for (let y = 0; y < H; y++) img.data.set(readBuf.subarray((H - 1 - y) * row, (H - y) * row), y * row);   // GL rows are bottom-up
    g.putImageData(img, 0, 0);
    return new Promise((res) => readCanvas.toBlob(res, "image/png"));
  }

  return { begin, add, overlay, finish, png, get size() { return [W, H]; } };
}
