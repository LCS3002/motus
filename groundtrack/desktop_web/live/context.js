/* Live view: the site's built context as 3D lines (Ground › D Context; groundtrack/live_context.py). 29 Nov, the user: in
   the final piece "the height lines now must be actual context lines from Trafalgar Square in the 3D", "with the same
   hologrammy look as the stuff around there now". So they are drawn as the contours are: thin lines in the ground's
   greys (the built parts a step lighter, as the contours' every 5th), never hiding what is drawn after them, the
   brighter of overlapping lines kept (max blending, as the grounds), fading out past the cameras as the ground does and
   a little with height, cut by the section like the rest. Flat (optional): only what lies on the ground.
   Fat lines (LineMaterial), so the photo mode can set their width and widen them with its renders.
   context.bin: float32 segments (n x 2 x 3, the package's frame), then a uint8 kind a segment (context.json "kinds"):
   0 ground (an outline on the ground), 1 roof, 2 upright, 3 edge (kerb, wall, steps, a rim), 4 point (column, statue,
   tree). Loaded only while D is chosen. */
import * as THREE from "three";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { lineMaterial } from "./lines.js";
import { GROUND_LOOK } from "./scene.js";

const BUILT = new Set([1, 2, 4]);         // roofs, uprights, points: the lighter grey
export const FADE = [90, 240];            // full up to 90 m from the nearest camera, gone at 240 m
export const HEIGHT_FADE = [0, 45, 0.55]; // and down to 55 % by 45 m up (the photo mode can set all three)

/** context.bin -> {positions (2n vertices x 3), kinds (n), n}. */
export function parseContext(buf, n) {
  if (buf.byteLength !== 25 * n) throw new Error(`context.bin: ${buf.byteLength} bytes is not ${n} segments`);
  return { positions: new Float32Array(buf, 0, 6 * n), kinds: new Uint8Array(buf, 24 * n, n), n };
}

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class ContextView {
  /** parsed: parseContext's (the package's frame: the view adds the package's offset). */
  constructor(parsed) {
    this.n = parsed.n;
    this.pos = parsed.positions;
    this.built = new Uint8Array(parsed.n);
    for (let i = 0; i < parsed.n; i++) this.built[i] = BUILT.has(parsed.kinds[i]) ? 1 : 0;
    this.geo = new LineSegmentsGeometry();
    this.geo.setPositions(this.pos);
    this.col = new Float32Array(6 * parsed.n);
    this.geo.setColors(this.col);
    this.material = lineMaterial({ width: 1, vertexColors: true });
    this.material.blending = THREE.CustomBlending;       // as the grounds: the brighter line wins
    this.material.blendEquation = THREE.MaxEquation;
    this.material.depthWrite = false;
    this.lines = new LineSegments2(this.geo, this.material);
    this.lines.renderOrder = -9;                          // with the ground, under everything drawn
    this.lines.frustumCulled = false;
    this.lines.name = "context";
    this.look = "laptop"; this.flat = false; this.bright = 1; this.cams = [];
    this.fade = FADE.slice(); this.keep = HEIGHT_FADE[2];
    this._recolour();
  }

  /** The laptop's or the projector's greys (GROUND_LOOK B: the contours'). */
  setLook(look) { if (look !== this.look) { this.look = look; this._recolour(); } }

  /** Flat (29 Nov, the user: "be able to be flat like the heightfield lines look", optional, not the standard): only the
      outlines on the ground (footprints, kerbs, walls, steps, rims), in the lighter grey; nothing standing up. */
  setFlat(on) { if (!!on !== this.flat) { this.flat = !!on; this._recolour(); } }

  /** The photo mode: brightness (1: as the contours) and width (px; 1 as drawn). */
  setBrightness(b) { if (b !== this.bright) { this.bright = b; this._recolour(); } }
  setWidth(px) { this.material.linewidth = px; }

  /** The photo mode (29 Nov, the user: "adjust the vignette"): the fade from the cameras, full up to from (m), gone at
      to, and the brightness kept 45 m up (1: none lost with height). No arguments: Live's. */
  setFade(from = FADE[0], to = FADE[1], keep = HEIGHT_FADE[2]) {
    from = Math.max(0, from); to = Math.max(to, from + 0.01); keep = Math.min(1, Math.max(0, keep));
    if (from === this.fade[0] && to === this.fade[1] && keep === this.keep) return;
    this.fade = [from, to]; this.keep = keep;
    this._recolour();
  }

  /** The cameras the lines fade from (scene coordinates). */
  setCameras(points) {
    const o = this.lines.position, key = JSON.stringify([points, o.x, o.y]);
    if (key === this._camKey) return;
    this._camKey = key;
    this.cams = points.map((p) => [p[0] - o.x, p[1] - o.y]);
    this._recolour();
  }

  _recolour() {
    const [lo, hi] = (GROUND_LOOK[this.look] || GROUND_LOOK.laptop).B;
    const low = lo * this.bright, high = hi * 1.15 * this.bright;
    const P = this.pos, C = this.col, cams = this.cams;
    for (let i = 0; i < this.n; i++) {
      const b = this.built[i];
      const base = this.flat ? (b ? 0 : high) : (b ? high : low);
      for (let e = 0; e < 2; e++) {
        const j = 6 * i + 3 * e;
        let k = 0;
        if (base > 0) {
          let d = cams.length ? 1e18 : 0;
          for (const c of cams) { const dx = P[j] - c[0], dy = P[j + 1] - c[1]; d = Math.min(d, dx * dx + dy * dy); }
          k = base * (1 - smooth(this.fade[0], this.fade[1], Math.sqrt(d)));
          k *= 1 - (1 - this.keep) * smooth(HEIGHT_FADE[0], HEIGHT_FADE[1], P[j + 2]);
        }
        C[j] = C[j + 1] = C[j + 2] = k;
      }
    }
    this.geo.setColors(C);
  }

  dispose() {
    this.geo.dispose();
    this.material.dispose();
  }
}
