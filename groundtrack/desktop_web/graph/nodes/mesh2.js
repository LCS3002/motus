/* motus · Nodes: the rest of the Mesh tab, Transform morphs, mesh and solid booleans. Ports from Grasshopper (ports.js,
   and below those it does not have yet); checked against Grasshopper's own answers (tests/graph/p8.test.mjs on
   tests/gh_parity/fixtures/p8, tests/graph/nodes.test.mjs on fixtures/auto_pack_p8.json).
   A brep or a surface is a mesh here (core/mesh.js), so the solid nodes are mesh nodes on it: Solid Union is Mesh
   Union, Split Brep is Mesh Split. The boolean (meshBoolean, below) cuts each face only along the planes of the other's
   faces that cross it, sorts the pieces by rays (outside, inside, lying flat on the other), and welds them again; exact on
   flat-sided shapes. Rhino measures a bent quad across its shorter diagonal, and so do the cuts here. A morph moves the points of what it is given: a point, a curve's points (a polyline
   stays one), a mesh's vertices. */
import { gh } from "./kit.js";
import { PORTS } from "./ports.js";
import { Paths } from "../core/paths.js";
import { compile } from "../core/expr.js";
import * as MS from "../core/mesh.js";
import { add, sub, mul, dot, cross, len, unit, O, X, Y, Z, plane, perp } from "./vector.js";
import { poly, closed as shut } from "./curve.js";
import { circle3 } from "./curves2.js";
import { arcPts } from "./curve.js";

/* Grasshopper's ports of the nodes ports.js does not hold yet (read from Grasshopper as ports.js is). */
const MORE = {"Mesh/Primitive/Mesh Spray":{"guid":"edcf10e1-02a0-48a4-ae2d-70c50d903dc8","nick":"MSpray","desc":"Assign colours to a mesh based on spray points.","in":[["M","Mesh","mesh","item",0],["P","Points","point","list",0],["C","Colours","colour","list",0]],"out":[["M","Mesh","mesh","item"]]},
"Mesh/Triangulation/Convex Hull 3D":{"guid":"1faf27ba-663c-47c9-afc0-e476db3479e3","nick":"Hull3D","desc":"Compute the non planar, convex hull for a collection of points","in":[["P","Points","point","list",0]],"out":[["H","Hull","mesh","item"],["I","Indices","integer","list"]]},
"Mesh/Triangulation/Substrate":{"guid":"415750fd-c0ec-4411-84d0-01f28ab23066","nick":"Substrate","desc":"Substrate algorithm inspired by Jared Tarbell (Complexification.net)","in":[["B","Border","rectangle","item",1],["N","Count","integer","item",0,100],["A","Angles","number","list",0,{"list":[0.1,0.3,0.5]}],["D","Deviation","number","item",0,0.0],["S","Seed","integer","item",0,5]],"out":[["S","Substrate","line","list"]]},
"Mesh/Triangulation/Voronoi 3D":{"guid":"ba9bb57a-61cf-4207-a1c4-994e371ba4f9","nick":"Voronoi³","desc":"Volumetric voronoi diagram for a collection of points","in":[["P","Points","point","list",0],["B","Box","box","item",1]],"out":[["C","Cells","brep","list"],["B","Boundary","boolean","list"]]},
"Mesh/Triangulation/Voronoi Cell":{"guid":"7b181be1-30e7-4a97-915a-1b461741aef8","nick":"VCell","desc":"Compute a single 3D Voronoi cell","in":[["P","Point","point","item",0],["N","Neighbours","point","list",0],["B","Box","box","item",1]],"out":[["C","Cell","brep","item"]]},
"Mesh/Triangulation/Quad Remesh":{"guid":"1a17d3f0-c8f8-4ee9-8dab-ea1c29db6a49","nick":"QRMesh","desc":"Perform quad-remeshing on a shape.","in":[["G","Geometry","geometry","item",0],["C","Guides","curve","list",1],["S","Settings","","item",1]],"out":[["M","Mesh","mesh","item"]]},
"Mesh/Triangulation/Quad Remesh Settings":{"guid":"27be41c6-50f8-4021-800d-ae8f9883640a","nick":"QRSettings","desc":"Create setting for Quad-remeshing.","in":[["Tc","Target Count","integer","item",0,1000],["As","Adaptive Size","number","item",0,0.0],["Ac","Adaptive Count","boolean","item",0,false],["Te","Target Edge Length","number","item",1],["He","Hard Edges","boolean","item",0,false],["Se","Seam Edges","integer","item",0,0],["Sy","Symmetry","integer","item",0,0],["Gc","Guide Curves","integer","item",0,0]],"out":[["S","Settings","","item"]]},
"Mesh/Triangulation/ShrinkWrap":{"guid":"af684a85-eb3c-4d62-8931-cc2820855100","nick":"Wrap","desc":"ShrinkWrap a mesh or point cloud object","in":[["G","Geometry","geometry","list",0],["E","Edge Length","number","item",1],["O","Offset","number","item",0,0.0],["S","Smoothing","integer","item",0,0],["P","Optimization","integer","item",0,10],["F","Fill Holes","boolean","item",0,true]],"out":[["M","Mesh","mesh","item"]]},
"Mesh/Triangulation/TriRemesh":{"guid":"866222ee-6093-4af8-8944-2f9264885385","nick":"TriRemesh","desc":"Convert a Brep or Mesh into a mesh of near equilateral triangles","in":[["Geometry","Geometry","geometry","item",0],["Target","Target","mesh","item",1],["Sharp","Sharp","boolean","item",1],["Features","Features","","list",1],["Length","Length","number","item",1],["Iters","Iterations","integer","item",0,25]],"out":[["T","Triangulation","mesh","item"],["D","Dual","mesh","item"],["C","Creases","line","list"]]},
"Mesh/Util/Mesh Brep":{"guid":"60e7defa-8b21-4ee1-99aa-a9223d6134ff","nick":"Mesh","desc":"Create a mesh that approximates Brep geometry","in":[["B","Brep","brep","item",0],["S","Settings","","item",1]],"out":[["M","Mesh","mesh","item"]]},
"Mesh/Util/Settings (Custom)":{"guid":"4a0180e5-d8f9-46e7-bd34-ced804601462","nick":"Custom Mesh Settings","desc":"Represents custom mesh settings.","in":[["Stitch","Stitch Seams","boolean","item",0,true],["Planes","Simple Planes","boolean","item",0,false],["Refine","Refine","boolean","item",0,true],["Min","Min Count","integer","item",0,16],["Max","Max Count","integer","item",0,400],["Aspect","Aspect Ratio","number","item",0,20.0],["Max Dist","Max Distance","number","item",0,0.0],["Max Angle","Max Angle","number","item",0,20.0],["Min Edge","Min Edge","number","item",0,0.0],["Max Edge","Max Edge","number","item",0,0.0]],"out":[["S","Settings","","item"]]},
"Mesh/Util/Settings (Quality)":{"guid":"1b0ee096-cc76-4847-8941-04a9e256de76","nick":"Smooth","desc":"Represents 'Smooth & slower' mesh settings.","in":[],"out":[["S","Settings","","item"]]},
"Mesh/Util/Settings (Speed)":{"guid":"255ca3e9-2c1e-443a-a404-e76b5c63f4cb","nick":"Jagged","desc":"Represents 'Jagged & faster' mesh settings.","in":[],"out":[["S","Settings","","item"]]},
"Mesh/Util/Simple Mesh":{"guid":"c3f9cea5-6fd4-4db5-959b-08cd08ed9fe1","nick":"SMesh","desc":"Create a mesh that represents a Brep as simply as possible","in":[["B","Brep","brep","item",0]],"out":[["M","Mesh","mesh","item"]]},
"Mesh/Util/Mesh Shadow":{"guid":"c3dce3e8-c9cc-413c-a93f-732434282fdd","nick":"MShadow","desc":"Compute the shadow outline for a mesh object","in":[["M","Mesh","mesh","item",0],["L","Light","vector","item",0,[-0.0,-0.0,-1.0]],["P","Plane","plane","item",0,[0.0,0.0,0.0,1.0,0.0,0.0,0.0,1.0,0.0]]],"out":[["O","Outlines","curve","list"]]},
"Mesh/Util/Align Vertices":{"guid":"db661dd7-63a4-44c6-91f2-6faab2471383","nick":"AlignVert","desc":"Align nearby vertices in a mesh","in":[["M","Mesh","mesh","item",0],["T","Tolerance","number","item",0,0.01]],"out":[["R","Result","mesh","item"],["N","Count","integer","item"]]},
"Mesh/Util/Exposure":{"guid":"a78e3fbc-d199-4bd9-8df0-fc4c2743eb31","nick":"Exposure","desc":"Solve mesh exposure for a collection of energy rays and obstructions.","in":[["S","Shape","mesh","item",0],["O","Obstructions","mesh","list",1],["R","Rays","vector","list",0],["E","Energy","number","list",1],["L","Lambert","boolean","item",0,false]],"out":[["E","Exposure","number","list"],["R","Range","domain","item"]]},
"Mesh/Util/Occlusion":{"guid":"1583bd7e-4ab7-4439-b922-d6f8cd63c399","nick":"Occ","desc":"Solve occlusion for a collection of view rays and obstructions.","in":[["S","Samples","point","list",0],["O","Obstructions","mesh","list",0],["R","Rays","vector","list",0]],"out":[["H","Hits","integer","list"],["O","Occlusion","boolean","tree"]]},
"Intersect/Physical/Brep | Brep":{"guid":"904e4b56-484a-4814-b35f-aa4baf362117","nick":"BBX","desc":"Solve intersection events for two Breps.","in":[["A","Brep A","brep","item",0],["B","Brep B","brep","item",0]],"out":[["C","Curves","curve","list"],["P","Points","point","list"]]},
"Intersect/Physical/Brep | Curve":{"guid":"20ef81e8-df15-4a0c-acf1-993a7607cafb","nick":"BCX","desc":"Solve intersection events for a Brep and a curve.","in":[["B","Brep","brep","item",0],["C","Curve","curve","item",0]],"out":[["C","Curves","curve","list"],["P","Points","point","list"]]},
"Intersect/Physical/Mesh | Mesh":{"guid":"21b6a605-9568-4bf8-acc1-631565d609d7","nick":"MMX","desc":"Mesh Mesh intersection","in":[["A","Mesh A","mesh","item",0],["B","Mesh B","mesh","item",0]],"out":[["X","Intersections","curve","list"]]},
"Intersect/Physical/Clash":{"guid":"4439a51b-8d24-4924-b8e2-f77e7f8f5bec","nick":"Clash","desc":"Perform clash analysis on a set of shapes.","in":[["A","First Set","mesh","list",0],["B","Second Set","mesh","list",0],["D","Distance","number","item",0,0.0],["L","Result Limit","integer","item",0,100]],"out":[["N","Clash Count","integer","item"],["P","Clash Points","point","list"],["R","Clash Radii","number","list"],["i","First Index","integer","list"],["j","Second index","integer","list"]]},
"Intersect/Shape/Boundary Volume":{"guid":"b57bf805-046a-4360-ad76-51aeddfe9720","nick":"BVol","desc":"Create a closed polysurface from boundary surfaces","in":[["B","Boundaries","brep","list",0]],"out":[["S","Solid","brep","item"]]},
"Intersect/Shape/Solid Difference":{"guid":"fab11c30-2d9c-4d15-ab3c-2289f1ae5c21","nick":"SDiff","desc":"Perform a solid difference on two Brep sets.","in":[["A","Breps A","brep","list",0],["B","Breps B","brep","list",0]],"out":[["R","Result","brep","list"]]},
"Intersect/Shape/Solid Intersection":{"guid":"5723c845-cafc-442d-a667-8c76532845e6","nick":"SInt","desc":"Perform a solid intersection on two Brep sets.","in":[["A","Breps A","brep","list",0],["B","Breps B","brep","list",0]],"out":[["R","Result","brep","list"]]},
"Intersect/Shape/Solid Union":{"guid":"10434a15-da85-4281-bb64-a2b3a995b9c6","nick":"SUnion","desc":"Perform a solid union on a set of Breps.","in":[["B","Breps","brep","list",0]],"out":[["R","Result","brep","list"]]},
"Intersect/Shape/Split Brep":{"guid":"ef6b26f4-f820-48d6-b0c5-85898ef8888b","nick":"Split","desc":"Split one brep with another.","in":[["B","Brep","brep","item",0],["C","Cutter","brep","item",1]],"out":[["R","Result","brep","list"]]},
"Intersect/Shape/Split Brep Multiple":{"guid":"03f22640-ff80-484e-bb53-a4025c5faa07","nick":"SplitMul","desc":"Split one brep with a bunch of others.","in":[["B","Brep","brep","item",0],["C","Cutters","brep","list",1]],"out":[["R","Result","brep","list"]]},
"Intersect/Shape/Trim Solid":{"guid":"f0b70e8e-7337-4ce4-a7bb-317fc971f918","nick":"Trim","desc":"Cut holes into a shape with a set of solid cutters.","in":[["S","Shape","brep","item",0],["T","Cutters","brep","list",0]],"out":[["R","Result","brep","list"]]},
"Intersect/Shape/Mesh Difference":{"guid":"4f3147f4-9fcd-4a7e-be0e-b1841caa5f97","nick":"MDif","desc":"Perform a solid difference on two sets of meshes","in":[["A","Meshes A","mesh","list",0],["B","Meshes B","mesh","list",0]],"out":[["R","Result","mesh","list"]]},
"Intersect/Shape/Mesh Intersection":{"guid":"95aef4f6-66fc-477e-b8f8-32395a837831","nick":"MInt","desc":"Perform a solid intersection on a set of meshes","in":[["A","Meshes A","mesh","list",0],["B","Meshes B","mesh","list",0]],"out":[["R","Result","mesh","list"]]},
"Intersect/Shape/Mesh Split":{"guid":"afbf2fe0-4965-48d2-8470-9e991540093b","nick":"MSplit","desc":"Mesh Mesh split","in":[["M","Mesh","mesh","item",0],["S","Splitters","mesh","list",0]],"out":[["R","Result","mesh","list"]]},
"Intersect/Shape/Mesh Union":{"guid":"88060a82-0bf7-46bb-9af8-bdc860cf7e1d","nick":"MUnion","desc":"Perform a solid union on a set of meshes","in":[["M","Meshes","mesh","list",0]],"out":[["R","Result","mesh","list"]]},
"Transform/Morph/Box Morph":{"guid":"d8940ff0-dd4a-4e74-9361-54df537b50db","nick":"Morph","desc":"Morph an object into a twisted box.","in":[["G","Geometry","geometry","item",0],["R","Reference","box","item",0],["T","Target","twistedbox","item",0]],"out":[["G","Geometry","geometry","item"]]},
"Transform/Morph/Twisted Box":{"guid":"124de0f5-65f8-4ae0-8f61-8fb066e2ba02","nick":"TBox","desc":"Create a twisted box from corner points.","in":[["A","Corner A","point","item",0],["B","Corner B","point","item",0],["C","Corner C","point","item",0],["D","Corner D","point","item",0],["E","Corner E","point","item",0],["F","Corner F","point","item",0],["G","Corner G","point","item",0],["H","Corner H","point","item",0]],"out":[["B","Twisted Box","twistedbox","item"]]}};
for (const k in MORE) if (!PORTS[k]) PORTS[k] = { kind: "component", ...MORE[k] };

const E = "each", MESH = { type: "mesh" }, ANY = { type: undefined }, TAU = 2 * Math.PI;
const ss = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));      // Rhino's morphs ease in and out: 3t² - 2t³
const pt = (P, i) => [P[3 * i], P[3 * i + 1], P[3 * i + 2]];
const isPt = (g) => g && !(g instanceof Paths) && !MS.isMesh(g) && g.length === 3;

/* ---------- morphs: a point function over all a geometry's points ---------- */
/** g with every point p moved by f(o, k) (o[k..k+2] the point, written in place). A polyline stays one. */
function morphed(g, f) {
  if (g === undefined || g === null) return null;
  const P = g instanceof Paths || MS.isMesh(g) ? g.P : isPt(g) ? g : null;
  if (!P) throw new Error("This geometry cannot be morphed");
  const o = Float64Array.from(P);
  for (let k = 0; k < o.length; k += 3) f(o, k);
  if (g instanceof Paths) return g.keep(Float32Array.from(o));
  if (MS.isMesh(g)) return MS.moved(g, Float32Array.from(o));
  return [o[0], o[1], o[2]];
}
const box3 = (g) => { const P = g instanceof Paths || MS.isMesh(g) ? g.P : g, b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let k = 0; k < P.length; k += 3) for (let c = 0; c < 3; c++) { b[c] = Math.min(b[c], P[k + c]); b[3 + c] = Math.max(b[3 + c], P[k + c]); } return b; };
/** Rigid: the geometry moved whole, as the morph moves its bounding box's centre, turned as the morph turns the world
    plane there, the way openNURBS morphs a plane (ON_Plane::Morph): one step s = sqrt(max |centre| * sqrt(eps) + 2^-32)
    along x, y and z, each axis where its step lands (as a unit), see turnOf. */
function rigid(g, f) {
  if (g === undefined || g === null) return null;
  const b = box3(g), c = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], at = (p) => { const o = Float64Array.from(p); f(o, 0); return [o[0], o[1], o[2]]; };
  const c2 = at(c), s = Math.sqrt(Math.max(...c.map(Math.abs)) * 1.4901161193847656e-8 + 2.3283064365386963e-10);
  const R = turnOf([0, 1, 2].map((k) => { const e = [0, 0, 0]; e[k] = s; return unit(sub(at(add(c, e)), c2)); }));
  const m = (p) => { const d = sub(p, c); return add(c2, add(add(mul(R[0], d[0]), mul(R[1], d[1])), mul(R[2], d[2]))); };
  return morphed(g, (o, k) => { const q = m([o[k], o[k + 1], o[k + 2]]); o[k] = q[0]; o[k + 1] = q[1]; o[k + 2] = q[2]; });
}
/** Three unit axes as a turn (its columns), as openNURBS squares a morphed plane: an axis that is nothing is the cross of
    the other two; each axis is added to the cross of the other two, then x kept, y made square to it and z = x × y. */
export function turnOf([a, b, z]) {
  if (!len(a)) a = unit(cross(b, z));
  if (!len(b)) b = unit(cross(z, a));
  if (!len(z)) z = unit(cross(a, b));
  const x = unit(add(a, unit(cross(b, z)))), y0 = add(b, unit(cross(z, a))), y = unit(sub(y0, mul(x, dot(y0, x))));
  return [x, y, cross(x, y)];
}
const node = (key, f, inputs) => gh(key, { form: E, out: { G: ANY }, run: (args) => { const [g, ...rest] = args, m = f(...rest); return [m.rigid ? (m.translate ? rigidShift(g, m.f) : rigid(g, m.f)) : morphed(g, m.f)]; } });
/** Rigid along an axis (Stretch): the whole moved as its bounding box's centre is. */
function rigidShift(g, f) {
  if (g === undefined || g === null) return null;
  const b = box3(g), o = Float64Array.of((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2), c = Array.from(o);
  f(o, 0);
  const d = [o[0] - c[0], o[1] - c[1], o[2] - c[2]];
  return morphed(g, (q, k) => { q[k] += d[0]; q[k + 1] += d[1]; q[k + 2] += d[2]; });
}
const axisOf = (x) => { if (!(x instanceof Paths) || x.points < 2) throw new Error("An axis line is needed"); const a = pt(x.P, 0), b = pt(x.P, x.points - 1), L = len(sub(b, a)); if (!(L > 0)) throw new Error("The axis has no length"); return { a, d: mul(sub(b, a), 1 / L), L }; };

/* Stretch: along the axis, its length to L, eased (3t² - 2t³ of the way along); past the end all moves by the change. */
node("Transform/Morph/Stretch", (x, L, r) => {
  const { a, d, L: L0 } = axisOf(x), k = L - L0;
  return { rigid: !!r, translate: true, f: (o, i) => { const s = ss(((o[i] - a[0]) * d[0] + (o[i + 1] - a[1]) * d[1] + (o[i + 2] - a[2]) * d[2]) / L0) * k; o[i] += d[0] * s; o[i + 1] += d[1] * s; o[i + 2] += d[2] * s; } };
});
/* Taper: across the axis scaled from R0 to R1 (eased, or straight on and past the ends when infinite); flat: one way only. */
node("Transform/Morph/Taper", (x, r0, r1, flat, inf, r) => {
  const { a, d, L } = axisOf(x), u = unit(perp(d));
  if (!(Math.abs(r0) > 0)) throw new Error("The start radius must not be zero");
  return { rigid: !!r, f: (o, i) => {
    const v = [o[i] - a[0], o[i + 1] - a[1], o[i + 2] - a[2]], s = dot(v, d), t = s / L, k = (r0 + (r1 - r0) * (inf ? t : ss(t))) / r0;
    const w = flat ? mul(u, dot(v, u)) : sub(v, mul(d, s));
    o[i] += w[0] * (k - 1); o[i + 1] += w[1] * (k - 1); o[i + 2] += w[2] * (k - 1);
  } };
});
/** p turned about the line through a (direction d, unit) by an angle, in place. */
function turnAt(o, i, a, d, ang) {
  const c = Math.cos(ang), s = Math.sin(ang), v = [o[i] - a[0], o[i + 1] - a[1], o[i + 2] - a[2]], kv = cross(d, v), kd = dot(d, v) * (1 - c);
  for (let q = 0; q < 3; q++) o[i + q] = a[q] + v[q] * c + kv[q] * s + d[q] * kd;
}
/* Twist: about the axis by A, eased along it (straight on and past the ends when infinite). */
node("Transform/Morph/Twist", (x, A, inf, r) => {
  const { a, d, L } = axisOf(x);
  return { rigid: !!r, f: (o, i) => { const t = ((o[i] - a[0]) * d[0] + (o[i + 1] - a[1]) * d[1] + (o[i + 2] - a[2]) * d[2]) / L; turnAt(o, i, a, d, A * (inf ? t : ss(t))); } };
});
/* Maelstrom: about the plane's normal, by A beyond R1 and not at all within R0 (eased between; the two may swap; one radius: A every R of the way out). */
node("Transform/Morph/Maelstrom", (p, r0, r1, A, r) => {
  const o0 = O(p), x = X(p), y = Y(p), n = unit(Z(p));
  return { rigid: !!r, f: (o, i) => { const v = [o[i] - o0[0], o[i + 1] - o0[1], o[i + 2] - o0[2]], rr = Math.hypot(dot(v, x), dot(v, y)); turnAt(o, i, o0, n, r1 === r0 ? A * rr / r1 : A * ss((rr - r0) / (r1 - r0))); } };
});
/** An arc as the engine holds it (its points) back to centre, radius, frame and sweep. */
function arcOf(c) {
  if (!(c instanceof Paths) || c.points < 3) throw new Error("Bending arc is not valid");
  const n = c.points, a = pt(c.P, 0), m = pt(c.P, n >> 1), b = pt(c.P, n - 1), k = circle3(a, m, b) || (n > 3 ? circle3(a, pt(c.P, 1), b) : null);
  if (!k) throw new Error("Bending arc is not valid");
  const o = O(k.p), x = X(k.p), y = Y(k.p), q = sub(b, o);
  let sweep = Math.atan2(dot(q, y), dot(q, x));
  if (sweep <= 1e-9) sweep += TAU;
  return { o, r: k.r, x, y, z: cross(x, y), sweep };
}
/* Bend: the arc's start tangent (as long as the arc) bent onto the arc; behind the start nothing moves, past the end all turns with the end. */
node("Transform/Morph/Bend Deform", (arc) => {
  const { o, r, x, y, z, sweep } = arcOf(arc), S = add(o, mul(x, r)), L = r * sweep, ce = Math.cos(sweep), se = Math.sin(sweep);
  return { f: (q, i) => {
    const v = [q[i] - S[0], q[i + 1] - S[1], q[i + 2] - S[2]], s = dot(v, y);
    if (s <= 0) return;
    const d = dot(v, x), h = dot(v, z), R = r + d, f = Math.min(s, L) / r, c = Math.cos(f), sn = Math.sin(f), e = s > L ? s - L : 0;
    for (let k = 0; k < 3; k++) q[i + k] = o[k] + R * (c * x[k] + sn * y[k]) + h * z[k] + e * (-se * x[k] + ce * y[k]);
  } };
});
/* Mirror Curve: each point through its nearest point on the curve (on the tangent past the ends, with T). */
node("Transform/Morph/Mirror Curve", (c, tan) => {
  if (!(c instanceof Paths) || c.points < 2) throw new Error("A curve is needed");
  const n = c.points, P = c.P, open = !shut(c);
  return { f: (o, i) => {
    let best = Infinity, b0 = 0, b1 = 0, b2 = 0;
    for (let s = 0; s < n - 1; s++) {
      const a = 3 * s, ex = P[a + 3] - P[a], ey = P[a + 4] - P[a + 1], ez = P[a + 5] - P[a + 2], l2 = ex * ex + ey * ey + ez * ez;
      let f = l2 > 0 ? ((o[i] - P[a]) * ex + (o[i + 1] - P[a + 1]) * ey + (o[i + 2] - P[a + 2]) * ez) / l2 : 0;
      if (!(tan && open && ((s === 0 && f < 0) || (s === n - 2 && f > 1)))) f = f < 0 ? 0 : f > 1 ? 1 : f;
      const qx = P[a] + ex * f, qy = P[a + 1] + ey * f, qz = P[a + 2] + ez * f, dd = (o[i] - qx) ** 2 + (o[i + 1] - qy) ** 2 + (o[i + 2] - qz) ** 2;
      if (dd < best - 1e-18) { best = dd; b0 = qx; b1 = qy; b2 = qz; }
    }
    o[i] = 2 * b0 - o[i]; o[i + 1] = 2 * b1 - o[i + 1]; o[i + 2] = 2 * b2 - o[i + 2];
  } };
});
/* Point Deform: the control points at the given points moved by their motions (a polyline's corners, a mesh's vertices). */
gh("Transform/Morph/Point Deform", { form: E, out: { G: ANY }, run: ([g, ps, ms]) => {
  if (isPt(g)) throw new Error("Geometry of type Point cannot be deformed by control-points");
  const n = Math.min(ps.length, ms.length);
  return [morphed(g, (o, k) => { for (let j = 0; j < n; j++) if (Math.hypot(o[k] - ps[j][0], o[k + 1] - ps[j][1], o[k + 2] - ps[j][2]) < 1e-3) { o[k] += ms[j][0]; o[k + 1] += ms[j][1]; o[k + 2] += ms[j][2]; } })];
} });
/** Spatial Deform: every point moved by the forces' mean, weighted by the falloff of its distance to each. */
function spatial(g, S, F, weigh) {
  const n = Math.min(S.length, F.length);
  if (!n) return morphed(g, () => {});
  return morphed(g, (o, k) => {
    const d = new Float64Array(n);
    for (let j = 0; j < n; j++) d[j] = Math.hypot(o[k] - S[j][0], o[k + 1] - S[j][1], o[k + 2] - S[j][2]);
    const w = weigh(d);
    let sw = 0, x = 0, y = 0, z = 0, hit = -1;
    for (let j = 0; j < n; j++) { if (d[j] === 0) { hit = j; break; } sw += w[j]; x += w[j] * F[j][0]; y += w[j] * F[j][1]; z += w[j] * F[j][2]; }
    if (hit >= 0) { o[k] += F[hit][0]; o[k + 1] += F[hit][1]; o[k + 2] += F[hit][2]; return; }
    if (sw !== 0 && Number.isFinite(sw)) { o[k] += x / sw; o[k + 1] += y / sw; o[k + 2] += z / sw; }
  });
}
gh("Transform/Morph/Spatial Deform", { form: E, out: { G: ANY }, run: ([g, S, F]) => [spatial(g, S, F, (d) => d.map((x) => 1 / x))] });
const FALLOFF = new Map();
gh("Transform/Morph/Spatial Deform (custom)", { form: E, out: { G: ANY }, run: ([g, S, F, f]) => {
  const text = String(f === undefined || f === null ? "1.0/x" : f);
  if (!FALLOFF.has(text)) FALLOFF.set(text, compile(text));
  const e = FALLOFF.get(text);
  return [spatial(g, S, F, (d) => { try { return e.run({ x: d }, d.length).values; } catch { return d.map(() => 1); } })];      // a falloff that gives no number: all alike
} });

/* Flow: along the base curve, out to the side and up (frames carried along without twist, the first one flat: side = tangent x world z)
   onto the target at the same length (or the same share of it, Stretch); past the ends on their tangents. */
function frames(c, rev) {
  const p = [];
  for (let i = 0; i < c.points; i++) p.push(pt(c.P, i));
  const q = [p[0]];
  for (let i = 1; i < p.length; i++) if (len(sub(p[i], q[q.length - 1])) > 1e-12) q.push(p[i]);
  if (q.length < 2) throw new Error("A curve with length is needed");
  const segs = [], at = [0];
  let T = unit(sub(q[1], q[0])), N = cross(T, [0, 0, 1]);
  if (len(N) < 1e-9) N = cross(T, [1, 0, 0]);
  N = unit(N);
  for (let i = 0; i + 1 < q.length; i++) {
    const T1 = unit(sub(q[i + 1], q[i]));
    if (i) { const c1 = 1 + dot(T, T1); N = c1 > 1e-12 ? unit(sub(N, mul(add(T, T1), dot(N, T1) / c1))) : mul(N, -1); }
    T = T1;
    const L = len(sub(q[i + 1], q[i]));
    segs.push({ a: q[i], T, N, B: cross(T, N), L });
  }
  if (rev) { segs.reverse(); segs.forEach((g, i) => { segs[i] = { a: add(g.a, mul(g.T, g.L)), T: mul(g.T, -1), N: g.N, B: mul(g.B, -1), L: g.L }; }); }      // reversed: the same frames, run the other way
  segs.forEach((g, i) => at.push(at[i] + g.L));
  return { segs, at, L: at[at.length - 1] };
}
function flowAt(fr, s) {                                            // the segment at a length along (past the ends: the end ones)
  let k = 0;
  while (k < fr.segs.length - 1 && s > fr.at[k + 1]) k++;
  return { g: fr.segs[k], u: s - fr.at[k] };
}
gh("Transform/Morph/Flow", { form: E, out: { G: ANY }, run: ([g, c0, c1, r0, r1, st, r]) => {
  if (!(c0 instanceof Paths) || !(c1 instanceof Paths)) throw new Error("Base and target curves are needed");
  const A = frames(c0, r0), B = frames(c1, r1), k = st ? B.L / A.L : 1;
  const f = (o, i) => {
    const p = [o[i], o[i + 1], o[i + 2]];
    let best = Infinity, s = 0, v = 0, w = 0;
    A.segs.forEach((g, j) => {
      const d = sub(p, g.a);
      let u = dot(d, g.T);
      if (!(j === 0 && u < 0) && !(j === A.segs.length - 1 && u > g.L)) u = Math.min(g.L, Math.max(0, u));
      const e = sub(d, mul(g.T, u)), dd = len(e);
      if (dd < best - 1e-12) { best = dd; s = A.at[j] + u; v = dot(e, g.N); w = dot(e, g.B); }
    });
    const { g, u } = flowAt(B, s * k), q = add(add(add(g.a, mul(g.T, u)), mul(g.N, v)), mul(g.B, w));
    o[i] = q[0]; o[i + 1] = q[1]; o[i + 2] = q[2];
  };
  return [r ? rigid(g, f) : morphed(g, f)];
} });

/* Box Morph: from the reference box into the twisted box (its 8 corners, Rhino's order: the bottom x0y0 x1y0 x1y1 x0y1, then the top). */
const corners = (b) => { const o = O(b), x = X(b), y = Y(b), z = unit(cross(x, y)), at = (i, j, k) => add(add(add(o, mul(x, b[9 + i])), mul(y, b[11 + j])), mul(z, b[13 + k])); return [at(0, 0, 0), at(1, 0, 0), at(1, 1, 0), at(0, 1, 0), at(0, 0, 1), at(1, 0, 1), at(1, 1, 1), at(0, 1, 1)]; };
const twisted = (t) => { if (!t) throw new Error("A twisted box is needed"); const n = t.length === 15 ? corners(t) : t.length === 24 ? Array.from({ length: 8 }, (_, i) => [t[3 * i], t[3 * i + 1], t[3 * i + 2]]) : null; if (!n) throw new Error("A twisted box is needed"); return n; };
gh("Transform/Morph/Twisted Box", { form: E, out: { B: { type: undefined } }, run: (cs) => { if (cs.some((c) => !c)) throw new Error("Eight corners are needed"); return [Float64Array.from(cs.flatMap((c) => Array.from(c)))]; } });
gh("Transform/Morph/Box Morph", { form: E, out: { G: ANY }, in: { T: { type: undefined } }, run: ([g, ref, tb]) => {
  if (!ref || ref.length !== 15) throw new Error("A reference box is needed");
  const C = twisted(tb), o = O(ref), x = unit(X(ref)), y = unit(Y(ref)), z = unit(cross(x, y)), sx = ref[10] - ref[9], sy = ref[12] - ref[11], sz = ref[14] - ref[13];
  return [morphed(g, (q, i) => {
    const d = [q[i] - o[0], q[i + 1] - o[1], q[i + 2] - o[2]], u = (dot(d, x) - ref[9]) / sx, v = (dot(d, y) - ref[11]) / sy, w = (dot(d, z) - ref[13]) / sz;
    const W = [(1 - u) * (1 - v) * (1 - w), u * (1 - v) * (1 - w), u * v * (1 - w), (1 - u) * v * (1 - w), (1 - u) * (1 - v) * w, u * (1 - v) * w, u * v * w, (1 - u) * v * w];
    for (let k = 0; k < 3; k++) { let s = 0; for (let c = 0; c < 8; c++) s += W[c] * C[c][k]; q[i + k] = s; }
  })];
} });

/* ---------- a box tree over a mesh's triangles (typed arrays): boxes that overlap, rays, the nearest point ---------- */
/** { m, P, T (triangles a node holds, by their numbers), lo/hi (a node's box), kid (first child, or -1 a leaf), from/to (its triangles) } */
export function triTree(m) {
  const P = m.P, tri = m.tri, n = tri.length / 3, bb = new Float64Array(6 * n), ids = new Uint32Array(n);
  for (let t = 0; t < n; t++) {
    ids[t] = t;
    for (let c = 0; c < 3; c++) { const a = P[3 * tri[3 * t] + c], b = P[3 * tri[3 * t + 1] + c], d = P[3 * tri[3 * t + 2] + c]; bb[6 * t + c] = Math.min(a, b, d); bb[6 * t + 3 + c] = Math.max(a, b, d); }
  }
  const cap = Math.max(1, 2 * n), box = new Float64Array(6 * cap), kid = new Int32Array(cap).fill(-1), from = new Uint32Array(cap), to = new Uint32Array(cap);
  let count = 1;
  const st = [0, 0, n];
  while (st.length) {
    const e = st.pop(), s = st.pop(), nd = st.pop();
    const o = 6 * nd;
    for (let c = 0; c < 3; c++) { box[o + c] = Infinity; box[o + 3 + c] = -Infinity; }
    for (let k = s; k < e; k++) { const t = 6 * ids[k]; for (let c = 0; c < 3; c++) { if (bb[t + c] < box[o + c]) box[o + c] = bb[t + c]; if (bb[t + 3 + c] > box[o + 3 + c]) box[o + 3 + c] = bb[t + 3 + c]; } }
    from[nd] = s; to[nd] = e;
    if (e - s <= 4) continue;
    let ax = 0, w = -1;
    for (let c = 0; c < 3; c++) if (box[o + 3 + c] - box[o + c] > w) { w = box[o + 3 + c] - box[o + c]; ax = c; }
    const mid = (box[o + ax] + box[o + 3 + ax]) / 2;
    let i = s, j = e - 1;
    while (i <= j) { const t = 6 * ids[i]; if (bb[t + ax] + bb[t + 3 + ax] < 2 * mid) i++; else { const x = ids[i]; ids[i] = ids[j]; ids[j] = x; j--; } }
    if (i === s || i === e) i = (s + e) >> 1;
    kid[nd] = count; count += 2;
    st.push(kid[nd], s, i, kid[nd] + 1, i, e);
  }
  return { m, P, tri, ids, bb, box, kid, from, to };
}
/** Every triangle whose box meets the box lo..hi (6 numbers): f(t). */
function overlapping(tr, q, f) {
  const st = [0], b = tr.box;
  while (st.length) {
    const nd = st.pop(), o = 6 * nd;
    if (b[o] > q[3] || b[o + 3] < q[0] || b[o + 1] > q[4] || b[o + 4] < q[1] || b[o + 2] > q[5] || b[o + 5] < q[2]) continue;
    if (tr.kid[nd] < 0) { for (let k = tr.from[nd]; k < tr.to[nd]; k++) { const t = tr.ids[k], u = 6 * t; if (!(tr.bb[u] > q[3] || tr.bb[u + 3] < q[0] || tr.bb[u + 1] > q[4] || tr.bb[u + 4] < q[1] || tr.bb[u + 2] > q[5] || tr.bb[u + 5] < q[2])) f(t); } }
    else st.push(tr.kid[nd], tr.kid[nd] + 1);
  }
}
/** Where a ray (o + t d, t over lo..hi) first meets the mesh: t, or Infinity. any: stop at the first. */
export function rayHit(tr, o, d, lo = 1e-9, hi = Infinity, any = false) {
  const P = tr.P, tri = tr.tri, b = tr.box, inv = [1 / d[0], 1 / d[1], 1 / d[2]], st = [0];
  let best = hi;
  while (st.length) {
    const nd = st.pop(), q = 6 * nd;
    let t0 = lo, t1 = best;
    for (let c = 0; c < 3; c++) {
      let a = (b[q + c] - o[c]) * inv[c], e = (b[q + 3 + c] - o[c]) * inv[c];
      if (a > e) { const x = a; a = e; e = x; }
      if (Number.isNaN(a)) { a = -Infinity; e = Infinity; }
      if (a > t0) t0 = a; if (e < t1) t1 = e;
    }
    if (t0 > t1) continue;
    if (tr.kid[nd] >= 0) { st.push(tr.kid[nd], tr.kid[nd] + 1); continue; }
    for (let k = tr.from[nd]; k < tr.to[nd]; k++) {
      const t = tr.ids[k], A = 3 * tri[3 * t], B = 3 * tri[3 * t + 1], C = 3 * tri[3 * t + 2];
      const e1x = P[B] - P[A], e1y = P[B + 1] - P[A + 1], e1z = P[B + 2] - P[A + 2], e2x = P[C] - P[A], e2y = P[C + 1] - P[A + 1], e2z = P[C + 2] - P[A + 2];
      const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x, det = e1x * px + e1y * py + e1z * pz;
      if (Math.abs(det) < 1e-14) continue;
      const iv = 1 / det, sx = o[0] - P[A], sy = o[1] - P[A + 1], sz = o[2] - P[A + 2], u = (sx * px + sy * py + sz * pz) * iv;
      if (u < -1e-9 || u > 1 + 1e-9) continue;
      const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (d[0] * qx + d[1] * qy + d[2] * qz) * iv;
      if (v < -1e-9 || u + v > 1 + 1e-9) continue;
      const tt = (e2x * qx + e2y * qy + e2z * qz) * iv;
      if (tt > lo && tt < best) { best = tt; if (any) return best; }
    }
  }
  return best;
}
/** The point of triangle a b c nearest to p, with its weights on a, b, c. */
function nearTri(p, a, b, c) {
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), d1 = dot(ab, ap), d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return [a, 1, 0, 0];
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return [b, 0, 1, 0];
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return [add(a, mul(ab, v)), 1 - v, v, 0]; }
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return [c, 0, 0, 1];
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return [add(a, mul(ac, w)), 1 - w, 0, w]; }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + d5 - d6); return [add(b, mul(sub(c, b), w)), 0, 1 - w, w]; }
  const den = 1 / (va + vb + vc), v = vb * den, w = vc * den;
  return [add(add(a, mul(ab, v)), mul(ac, w)), 1 - v - w, v, w];
}
/** The mesh's point nearest to p: { p, d, t (triangle), w (weights) }; ties go to the later triangle. */
function nearestOn(tr, p) {
  const P = tr.P, tri = tr.tri, b = tr.box, st = [0];
  let best = Infinity, r = null;
  const boxD = (q) => { let s = 0; for (let c = 0; c < 3; c++) { const e = p[c] < b[q + c] ? b[q + c] - p[c] : p[c] > b[q + 3 + c] ? p[c] - b[q + 3 + c] : 0; s += e * e; } return Math.sqrt(s); };
  while (st.length) {
    const nd = st.pop();
    if (boxD(6 * nd) > best + 1e-12) continue;
    if (tr.kid[nd] >= 0) { st.push(tr.kid[nd], tr.kid[nd] + 1); continue; }
    for (let k = tr.from[nd]; k < tr.to[nd]; k++) {
      const t = tr.ids[k], q = nearTri(p, pt(P, tri[3 * t]), pt(P, tri[3 * t + 1]), pt(P, tri[3 * t + 2])), d = len(sub(p, q[0]));
      if (d < best - 1e-12 || (d <= best + 1e-12 && r && t > r.t)) { best = Math.min(best, d); r = { p: q[0], d, t, w: [q[1], q[2], q[3]] }; }
    }
  }
  return r;
}

/* ---------- convex polygons: their planes, a mesh's faces as them, one cut by a plane ---------- */
const FRONT = 1, BACK = 2, SPAN = 3;
function polyPlane(p) {                                             // Newell's normal and the plane's offset
  let nx = 0, ny = 0, nz = 0, cx = 0, cy = 0, cz = 0;
  const k = p.length / 3;
  for (let i = 0; i < k; i++) {
    const j = (i + 1) % k, a = 3 * i, b = 3 * j;
    nx += (p[a + 1] - p[b + 1]) * (p[a + 2] + p[b + 2]); ny += (p[a + 2] - p[b + 2]) * (p[a] + p[b]); nz += (p[a] - p[b]) * (p[a + 1] + p[b + 1]);
    cx += p[a]; cy += p[a + 1]; cz += p[a + 2];
  }
  const l = Math.hypot(nx, ny, nz);
  if (!(l > 1e-20)) return null;
  const n = [nx / l, ny / l, nz / l];
  return { n, w: (n[0] * cx + n[1] * cy + n[2] * cz) / k };
}
/** A mesh's faces as polygons (a quad that is not flat: its two triangles). tag: the face's number. */
function polysOf(m, eps) {
  const out = [], P = m.P, fs = MS.faces(m);
  const push = (ids, tag) => { const p = new Float64Array(3 * ids.length); ids.forEach((v, k) => { p[3 * k] = P[3 * v]; p[3 * k + 1] = P[3 * v + 1]; p[3 * k + 2] = P[3 * v + 2]; }); const pl = polyPlane(p); if (pl) out.push({ p, n: pl.n, w: pl.w, tag }); };
  fs.forEach((f, i) => {
    if (f.length === 4) {
      const p = new Float64Array(12); f.forEach((v, k) => { p[3 * k] = P[3 * v]; p[3 * k + 1] = P[3 * v + 1]; p[3 * k + 2] = P[3 * v + 2]; });
      const pl = polyPlane(p);
      if (pl && f.every((v) => Math.abs(dot(pl.n, pt(P, v)) - pl.w) <= 1e-6 * eps)) { out.push({ p, n: pl.n, w: pl.w, tag: i }); return; }      // flat to the last digits: one face; else two triangles, whose planes hold their corners exactly
      const d = (x, y) => Math.hypot(P[3 * x] - P[3 * y], P[3 * x + 1] - P[3 * y + 1], P[3 * x + 2] - P[3 * y + 2]);      // a bent quad across its shorter diagonal, as Rhino takes it
      if (d(f[1], f[3]) < d(f[0], f[2])) { push([f[0], f[1], f[3]], i); push([f[1], f[2], f[3]], i); } else { push([f[0], f[1], f[2]], i); push([f[0], f[2], f[3]], i); }
      return;
    }
    push(f, i);
  });
  return out;
}
const flipPoly = (q) => { const k = q.p.length / 3, p = new Float64Array(q.p.length); for (let i = 0; i < k; i++) { const j = k - 1 - i; p[3 * i] = q.p[3 * j]; p[3 * i + 1] = q.p[3 * j + 1]; p[3 * i + 2] = q.p[3 * j + 2]; } return { p, n: mul(q.n, -1), w: -q.w, tag: q.tag }; };
const lexLess = (p, i, j) => p[3 * i] < p[3 * j] || (p[3 * i] === p[3 * j] && (p[3 * i + 1] < p[3 * j + 1] || (p[3 * i + 1] === p[3 * j + 1] && p[3 * i + 2] < p[3 * j + 2])));
/** A polygon by a plane into coplanar-front, coplanar-back, front and back (lists). An edge's new point is worked out from its lesser end, so two faces that share the edge get the same point. */
function split(pl, q, cf, cb, f, b, eps) {
  const n = pl.n, w = pl.w, p = q.p, k = p.length / 3, ds = new Float64Array(k), ts = new Uint8Array(k);
  let type = 0;
  for (let i = 0; i < k; i++) { const t = n[0] * p[3 * i] + n[1] * p[3 * i + 1] + n[2] * p[3 * i + 2] - w; ds[i] = t; ts[i] = t < -eps ? BACK : t > eps ? FRONT : 0; type |= ts[i]; }
  if (type === 0) { (dot(n, q.n) > 0 ? cf : cb).push(q); return; }
  if (type === FRONT) { f.push(q); return; }
  if (type === BACK) { b.push(q); return; }
  const F = [], B = [];
  for (let i = 0; i < k; i++) {
    const j = (i + 1) % k, ti = ts[i], tj = ts[j];
    if (ti !== BACK) F.push(p[3 * i], p[3 * i + 1], p[3 * i + 2]);
    if (ti !== FRONT) B.push(p[3 * i], p[3 * i + 1], p[3 * i + 2]);
    if ((ti | tj) === SPAN) {
      const [a, c] = lexLess(p, j, i) ? [j, i] : [i, j], t = ds[a] / (ds[a] - ds[c]);
      const x = p[3 * a] + (p[3 * c] - p[3 * a]) * t, y = p[3 * a + 1] + (p[3 * c + 1] - p[3 * a + 1]) * t, z = p[3 * a + 2] + (p[3 * c + 2] - p[3 * a + 2]) * t;
      F.push(x, y, z); B.push(x, y, z);
    }
  }
  if (F.length >= 9) f.push({ p: Float64Array.from(F), n: q.n, w: q.w, tag: q.tag });
  if (B.length >= 9) b.push({ p: Float64Array.from(B), n: q.n, w: q.w, tag: q.tag });
}
/* ---------- the boolean: each face cut along the lines where the other surface crosses it, then each piece kept or not by
   where it lies (outside, inside, or flat on a face of the other) ---------- */
/** For each face of a and of b: the cuts (the planes of the other's triangles that cross it; where they lie flat on it, planes
    up from their edges) and the other's triangles that lie flat on it (with whether they face the same way). A cut is the
    other triangle's own plane, so two faces that share an edge cut it at the very same point. */
function crossings(a, b, eps, PA, PB) {
  const sa = shortSplit(a), sb = shortSplit(b), ta = sa.m, tb = sb.m, pa = triPlanes(sa, PA), pb = triPlanes(sb, PB), cuts = [new Map(), new Map()], flat = [new Map(), new Map()], q = new Float64Array(6);
  const cutAt = (k, face, c, w) => {
    let L = cuts[k].get(face);
    if (!L) cuts[k].set(face, (L = []));
    for (const x of L) { const s = dot(x.n, c); if ((s > 1 - 1e-12 && Math.abs(x.w - w) <= eps) || (s < -1 + 1e-12 && Math.abs(x.w + w) <= eps)) return; }
    L.push({ n: c, w });
  };
  const lies = (k, face, T, n, same) => { let L = flat[k].get(face); if (!L) flat[k].set(face, (L = [])); L.push({ T, n, same }); };
  const tri = (m, t) => [pt(m.P, m.tri[3 * t]), pt(m.P, m.tri[3 * t + 1]), pt(m.P, m.tri[3 * t + 2])];
  const up = (n, p, q) => { const c = unit(cross(n, sub(q, p))); return [c, dot(c, p)]; };      // the plane up from edge p q of a face (normal n)
  for (let t = 0; t < ta.tri.length / 3; t++) {
    const T = tri(ta, t), fa = sa.face[t];
    for (let c = 0; c < 3; c++) { q[c] = Math.min(T[0][c], T[1][c], T[2][c]) - eps; q[3 + c] = Math.max(T[0][c], T[1][c], T[2][c]) + eps; }
    const nT = pa[t].n, wT = pa[t].w;
    overlapping(sb.tree, q, (u) => {
      const U = tri(tb, u), fb = sb.face[u], nU = pb[u].n, wU = pb[u].w;
      if (Math.abs(dot(nT, nU)) > 1 - 1e-9 && U.every((p) => Math.abs(dot(nT, p) - wT) <= eps)) {      // flat on each other: each cut along the other's edges
        const same = dot(nT, nU) > 0;
        for (let k = 0; k < 3; k++) { cutAt(0, fa, ...up(nU, U[k], U[(k + 1) % 3])); cutAt(1, fb, ...up(nT, T[k], T[(k + 1) % 3])); }
        lies(0, fa, U, nU, same); lies(1, fb, T, nT, same);
        return;
      }
      if (!triTri(T[0], T[1], T[2], U[0], U[1], U[2], eps)) return;
      cutAt(0, fa, nU, wU); cutAt(1, fb, nT, wT);
    });
  }
  return { cuts, flat };
}
/** The plane of each of a split mesh's triangles: its face's, when the face is one flat polygon (so both halves of a flat
    quad give one plane, not two that nearly agree). */
function triPlanes(s, polys) {
  const byFace = new Map(), out = new Array(s.face.length), seen = new Map();
  for (const q of polys) { if (!byFace.has(q.tag)) byFace.set(q.tag, []); byFace.get(q.tag).push(q); }
  for (let t = 0; t < s.face.length; t++) {
    const f = s.face[t], L = byFace.get(f), k = seen.get(f) || 0;
    seen.set(f, k + 1);
    const q = L && (L.length === 1 ? L[0] : L[k]);
    if (q) { out[t] = q; continue; }
    const T = [0, 1, 2].map((j) => pt(s.m.P, s.m.tri[3 * t + j])), n = unit(cross(sub(T[1], T[0]), sub(T[2], T[0])));
    out[t] = { n, w: dot(n, T[0]) };
  }
  return out;
}
/** Polygons cut by their faces' cuts (each piece convex, wholly on one side of every crossing). */
function cutPolys(polys, cuts, eps) {
  const out = [];
  for (const q of polys) {
    const cs = cuts.get(q.tag);
    if (!cs) { out.push(q); continue; }
    let ps = [q];
    for (const c of cs) { const nx = []; for (const r of ps) split(c, r, nx, nx, nx, nx, eps); ps = nx; }
    for (const r of ps) out.push(r);
  }
  return out;
}
const DIRS = [[0.5345, 0.2673, 0.8018], [-0.3015, 0.9045, 0.3015], [0.8729, -0.2182, 0.4364], [0.1104, -0.4417, -0.8903], [-0.7071, -0.5657, 0.4243]].map(unit);
/** How often a ray from o along d goes through the mesh; -1 if it grazes an edge or a corner, or starts on the surface. */
function crossCount(tr, o, d, eps) {
  const P = tr.P, tri = tr.tri, b = tr.box, inv = [1 / d[0], 1 / d[1], 1 / d[2]], st = [0], e9 = 1e-9;
  let n = 0;
  while (st.length) {
    const nd = st.pop(), q = 6 * nd;
    let t0 = -eps, t1 = Infinity;
    for (let c = 0; c < 3; c++) {
      let a = (b[q + c] - o[c]) * inv[c], e = (b[q + 3 + c] - o[c]) * inv[c];
      if (a > e) { const x = a; a = e; e = x; }
      if (Number.isNaN(a)) { a = -Infinity; e = Infinity; }
      if (a > t0) t0 = a; if (e < t1) t1 = e;
    }
    if (t0 > t1) continue;
    if (tr.kid[nd] >= 0) { st.push(tr.kid[nd], tr.kid[nd] + 1); continue; }
    for (let k = tr.from[nd]; k < tr.to[nd]; k++) {
      const t = tr.ids[k], A = 3 * tri[3 * t], B = 3 * tri[3 * t + 1], C = 3 * tri[3 * t + 2];
      const e1x = P[B] - P[A], e1y = P[B + 1] - P[A + 1], e1z = P[B + 2] - P[A + 2], e2x = P[C] - P[A], e2y = P[C + 1] - P[A + 1], e2z = P[C + 2] - P[A + 2];
      const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x, det = e1x * px + e1y * py + e1z * pz;
      const nl = Math.hypot(e1y * e2z - e1z * e2y, e1z * e2x - e1x * e2z, e1x * e2y - e1y * e2x);
      if (!(nl > 0)) continue;
      if (Math.abs(det) < 1e-9 * nl) continue;                       // along the face: the faces round it say
      const iv = 1 / det, sx = o[0] - P[A], sy = o[1] - P[A + 1], sz = o[2] - P[A + 2], u = (sx * px + sy * py + sz * pz) * iv;
      if (u < -e9 || u > 1 + e9) continue;
      const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (d[0] * qx + d[1] * qy + d[2] * qz) * iv;
      if (v < -e9 || u + v > 1 + e9) continue;
      const tt = (e2x * qx + e2y * qy + e2z * qz) * iv;
      if (tt < -eps) continue;
      if (tt <= eps || u < e9 || v < e9 || u + v > 1 - e9) return -1;
      n++;
    }
  }
  return n;
}
/** Where polygons (pieces of self's faces) lie against the other mesh: 1 outside, 2 inside, 3 flat on a face of it facing
    the same way, 4 facing the other way. Closed: by rays; open: by the side of the nearest face. Faces neither cut nor flat
    that hang together are one test. */
function where(polys, self, other, cuts, flat, eps) {
  const so = shortSplit(other), shut = MS.closed(other), res = new Uint8Array(polys.length), F = MS.faces(self), V = MS.vertices(self);
  const side = (p, q) => {                                         // rays from the middle, else from halfway to each corner; else the nearest face's side
    if (shut) for (let k = -1; k < (q ? q.p.length / 3 : 0); k++) {
      const o = k < 0 ? p : [(p[0] + q.p[3 * k]) / 2, (p[1] + q.p[3 * k + 1]) / 2, (p[2] + q.p[3 * k + 2]) / 2];
      for (const d of DIRS) { const n = crossCount(so.tree, o, d, eps); if (n >= 0) return n % 2 ? 2 : 1; }
    }
    const r = nearestOn(so.tree, p);
    if (!r) return 1;
    const t = so.m.tri, T = [pt(so.m.P, t[3 * r.t]), pt(so.m.P, t[3 * r.t + 1]), pt(so.m.P, t[3 * r.t + 2])];
    return dot(sub(p, r.p), cross(sub(T[1], T[0]), sub(T[2], T[0]))) > 0 ? 1 : 2;
  };
  const up = new Int32Array(F.length).map((_, i) => i), edge = new Map();
  const root = (i) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
  F.forEach((f, i) => {
    if (cuts.has(i) || flat.has(i)) return;
    for (let k = 0; k < f.length; k++) { const x = f[k], y = f[(k + 1) % f.length], key = x < y ? x * V + y : y * V + x, j = edge.get(key); if (j === undefined) edge.set(key, i); else { const r = root(i), s = root(j); if (r !== s) up[r] = s; } }
  });
  const memo = new Map();
  polys.forEach((q, i) => {
    const p = q.p, k = p.length / 3, c = [0, 0, 0];
    for (let j = 0; j < k; j++) { c[0] += p[3 * j] / k; c[1] += p[3 * j + 1] / k; c[2] += p[3 * j + 2] / k; }
    const fl = flat.get(q.tag);
    if (fl) for (const { T, n, same } of fl) if ([0, 1, 2].every((j) => dot(cross(sub(T[(j + 1) % 3], T[j]), sub(c, T[j])), n) >= -eps * len(sub(T[(j + 1) % 3], T[j])))) { res[i] = same ? 3 : 4; return; }
    if (!cuts.has(q.tag) && !fl) { const r = root(q.tag); if (!memo.has(r)) memo.set(r, side(c, q)); res[i] = memo.get(r); return; }
    res[i] = side(c, q);
  });
  return res;
}
const tolOf = (...ms) => { let s = 1; for (const m of ms) { const b = MS.bounds(m); if (b) for (const x of b) s = Math.max(s, Math.abs(x)); } return 1e-7 * s; };

/** Polygons back to a mesh: corners at one place made one, a corner that lies on another face's edge put into that edge
    too (so the faces close up), four-sided faces kept, the rest cut into triangles. */
function polysToMesh(polys, tol) {
  const P = [], cells = new Map(), fs = [], cs = 1 / (8 * tol);
  const hash = (i, j, k) => ((i * 73856093) ^ (j * 19349663) ^ (k * 83492791)) | 0;
  const at = (x, y, z) => {
    const X = x * cs, Y = y * cs, Z = z * cs, i = Math.floor(X), j = Math.floor(Y), k = Math.floor(Z);
    const a0 = X - i < 0.125 ? -1 : 0, a1 = X - i > 0.875 ? 1 : 0, b0 = Y - j < 0.125 ? -1 : 0, b1 = Y - j > 0.875 ? 1 : 0, c0 = Z - k < 0.125 ? -1 : 0, c1 = Z - k > 0.875 ? 1 : 0;      // a cell's neighbours only near its sides
    for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) for (let c = c0; c <= c1; c++) {
      const l = cells.get(hash(i + a, j + b, k + c));
      if (l) for (const v of l) if (Math.abs(P[3 * v] - x) <= tol && Math.abs(P[3 * v + 1] - y) <= tol && Math.abs(P[3 * v + 2] - z) <= tol) return v;
    }
    const v = P.length / 3, h = hash(i, j, k);
    P.push(x, y, z);
    if (!cells.has(h)) cells.set(h, []);
    cells.get(h).push(v);
    return v;
  };
  for (const q of polys) {
    const ids = [];
    for (let k = 0; k < q.p.length; k += 3) { const v = at(q.p[k], q.p[k + 1], q.p[k + 2]); if (ids[ids.length - 1] !== v) ids.push(v); }
    while (ids.length > 1 && ids[0] === ids[ids.length - 1]) ids.pop();
    if (ids.length < 3) continue;
    /* a sliver (thinner than the tolerance: its area under tol × its rim) is left out, else its edges would seem to close others */
    let nx = 0, ny = 0, nz = 0, rim = 0;
    for (let i = 0; i < ids.length; i++) { const a = 3 * ids[i], b = 3 * ids[(i + 1) % ids.length]; nx += (P[a + 1] - P[b + 1]) * (P[a + 2] + P[b + 2]); ny += (P[a + 2] - P[b + 2]) * (P[a] + P[b]); nz += (P[a] - P[b]) * (P[a + 1] + P[b + 1]); rim += Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]); }
    if (Math.hypot(nx, ny, nz) / 2 > tol * rim) fs.push({ ids, n: q.n, tag: q.tag });
  }
  /* corners on edges: an edge used once gets the corners that lie on it, found along the other once-used edges from its ends */
  for (let pass = 0; pass < 3; pass++) {
    const V = P.length / 3, use = new Map();
    for (const f of fs) for (let i = 0; i < f.ids.length; i++) { const a = f.ids[i], b = f.ids[(i + 1) % f.ids.length], k = a < b ? a * V + b : b * V + a; use.set(k, (use.get(k) || 0) + 1); }
    const near = new Map(), link = (a, b) => { let l = near.get(a); if (!l) near.set(a, (l = [])); l.push(b); };
    for (const f of fs) for (let i = 0; i < f.ids.length; i++) { const a = f.ids[i], b = f.ids[(i + 1) % f.ids.length]; if (use.get(a < b ? a * V + b : b * V + a) === 1) { link(a, b); link(b, a); } }
    if (!near.size) break;
    let changed = false;
    for (const f of fs) {
      const out = [];
      for (let i = 0; i < f.ids.length; i++) {
        const a = f.ids[i], b = f.ids[(i + 1) % f.ids.length];
        out.push(a);
        if (use.get(a < b ? a * V + b : b * V + a) !== 1) continue;
        const ax = P[3 * a], ay = P[3 * a + 1], az = P[3 * a + 2], ex = P[3 * b] - ax, ey = P[3 * b + 1] - ay, ez = P[3 * b + 2] - az, l2 = ex * ex + ey * ey + ez * ez;
        if (!(l2 > 0)) continue;
        const mid = [], seen = new Set([a, b]), st = [a, b];
        while (st.length) for (const v of near.get(st.pop()) || []) {
          if (seen.has(v)) continue;
          seen.add(v);
          const t = ((P[3 * v] - ax) * ex + (P[3 * v + 1] - ay) * ey + (P[3 * v + 2] - az) * ez) / l2;
          if (t <= 1e-9 || t >= 1 - 1e-9) continue;
          const dx = ax + ex * t - P[3 * v], dy = ay + ey * t - P[3 * v + 1], dz = az + ez * t - P[3 * v + 2];
          if (dx * dx + dy * dy + dz * dz <= 4 * tol * tol) { mid.push([t, v]); st.push(v); }
        }
        if (mid.length) { mid.sort((x, y) => x[0] - y[0]); for (const [, v] of mid) out.push(v); changed = true; }
      }
      f.ids = out;
    }
    if (!changed) break;
  }
  /* faces: a four-sided one as it is, others into triangles (ears that are not flat) */
  const faces = [], tags = [];
  const side = (a, b, p, n) => { const ux = P[3 * b] - P[3 * a], uy = P[3 * b + 1] - P[3 * a + 1], uz = P[3 * b + 2] - P[3 * a + 2], vx = P[3 * p] - P[3 * a], vy = P[3 * p + 1] - P[3 * a + 1], vz = P[3 * p + 2] - P[3 * a + 2]; return ((uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2]) / (Math.hypot(ux, uy, uz) || 1); };
  const flat = (a, b, c, n) => side(a, b, c, n) <= tol;                       // c not clearly left of a→b: a flat or a turned-in corner
  /* an ear: a corner that turns the right way with no other corner of the face in or on its triangle */
  const ear = (ids, a, b, c, n) => { if (flat(a, b, c, n)) return false; for (const p of ids) if (p !== a && p !== b && p !== c && side(a, b, p, n) >= -tol && side(b, c, p, n) >= -tol && side(c, a, p, n) >= -tol) return false; return true; };
  for (const f of fs) {
    let ids = f.ids;
    if (ids.length === 4 && !ids.some((_, i) => flat(ids[(i + 3) % 4], ids[i], ids[(i + 1) % 4], f.n))) { faces.push(ids); tags.push(f.tag); continue; }
    ids = ids.slice();
    let miss = 0, i = 0;
    while (ids.length > 3 && miss <= ids.length) {
      const k = ids.length, a = ids[(i + k - 1) % k], b = ids[i % k], c = ids[(i + 1) % k];
      if (ear(ids, a, b, c, f.n)) { faces.push([a, b, c]); tags.push(f.tag); ids.splice(i % k, 1); miss = 0; } else { i++; miss++; }
    }
    if (ids.length > 3) for (let k = 1; k + 1 < ids.length; k++) { if (!flat(ids[0], ids[k], ids[k + 1], f.n)) { faces.push([ids[0], ids[k], ids[k + 1]]); tags.push(f.tag); } }      // no ear left: a fan
    else if (ids.length === 3 && !flat(ids[0], ids[1], ids[2], f.n)) { faces.push(ids); tags.push(f.tag); }
  }
  const m = MS.fromFaces(Float32Array.from(P), faces);
  m.tags = tags;
  return m;
}
/** A mesh's pieces that hang together (faces that share an edge), each a mesh of its own. */
export function pieces(m) {
  const fs = MS.faces(m), V = MS.vertices(m), up = new Int32Array(fs.length).map((_, i) => i), edge = new Map();
  const root = (i) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
  fs.forEach((f, i) => f.forEach((a, k) => { const b = f[(k + 1) % f.length], key = a < b ? a * V + b : b * V + a, j = edge.get(key); if (j === undefined) edge.set(key, i); else { const r = root(i), s = root(j); if (r !== s) up[r] = s; } }));
  const groups = new Map();
  fs.forEach((f, i) => { const r = root(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(i); });
  if (groups.size <= 1) return fs.length ? [m] : [];
  return [...groups.values()].map((ids) => MS.pickFaces(m, ids));
}
/** The boolean of two closed meshes, as one mesh: op "union", "difference" (a less b) or "intersection". */
export function meshBoolean(a, b, op) {
  const KA = { union: [1, 3], intersection: [2, 3], difference: [1, 4] }[op], KB = { union: [1], intersection: [2], difference: [2] }[op];
  if (!KA) throw new Error("meshBoolean: union, difference or intersection");
  const tol = tolOf(a, b), eps = 10 * tol, PA = polysOf(a, eps), PB = polysOf(b, eps), { cuts, flat } = crossings(a, b, eps, PA, PB), keep = [];
  const A = cutPolys(PA, cuts[0], eps), B = cutPolys(PB, cuts[1], eps), wa = where(A, a, b, cuts[0], flat[0], eps), wb = where(B, b, a, cuts[1], flat[1], eps);
  A.forEach((q, i) => { if (KA.includes(wa[i])) keep.push(q); });      // a's: outside (union, difference) or inside, and where both lie flat: once
  B.forEach((q, i) => { if (KB.includes(wb[i])) keep.push(op === "difference" ? flipPoly(q) : q); });
  const m = sealed(polysToMesh(keep, tol), eps);
  delete m.tags;
  return m;
}
/** Slits closed (where the two surfaces' cuts did not quite meet): the corners of open edges within a few eps of each other
    made one, then each open loop thinner than a few eps filled with a fan; wide holes stay. */
function sealed(m, eps) {
  const V = MS.vertices(m), P = m.P, open = (fs) => { const use = new Map(); for (const f of fs) for (let k = 0; k < f.length; k++) { const a = f[k], b = f[(k + 1) % f.length], key = a < b ? a * V + b : b * V + a; use.set(key, (use.get(key) || 0) + 1); } return use; };
  let fs = MS.faces(m), use = open(fs);
  const loose = new Set();
  for (const f of fs) for (let k = 0; k < f.length; k++) { const a = f[k], b = f[(k + 1) % f.length]; if (use.get(a < b ? a * V + b : b * V + a) === 1) { loose.add(a); loose.add(b); } }
  if (!loose.size) return m;
  const to = new Int32Array(V).map((_, i) => i), cells = new Map(), cs = 1 / (4 * eps), hash = (i, j, k) => ((i * 73856093) ^ (j * 19349663) ^ (k * 83492791)) | 0;
  const put = (v) => { const h = hash(Math.floor(P[3 * v] * cs), Math.floor(P[3 * v + 1] * cs), Math.floor(P[3 * v + 2] * cs)); if (!cells.has(h)) cells.set(h, []); cells.get(h).push(v); };
  for (const f of fs) for (const v of f) if (!loose.has(v) && to[v] === v) { put(v); to[v] = -1 - v; }      // the closed corners first, marked once
  for (let v = 0; v < V; v++) if (to[v] < 0) to[v] = -1 - to[v];
  for (const v of [...loose].sort((x, y) => x - y)) {
    const i = Math.floor(P[3 * v] * cs), j = Math.floor(P[3 * v + 1] * cs), k = Math.floor(P[3 * v + 2] * cs);
    let hit = -1;
    for (let a = -1; a <= 1 && hit < 0; a++) for (let b = -1; b <= 1 && hit < 0; b++) for (let c = -1; c <= 1 && hit < 0; c++) { const l = cells.get(hash(i + a, j + b, k + c)); if (l) for (const u of l) if (Math.hypot(P[3 * u] - P[3 * v], P[3 * u + 1] - P[3 * v + 1], P[3 * u + 2] - P[3 * v + 2]) <= 4 * eps) { hit = u; break; } }
    if (hit >= 0) { to[v] = hit; continue; }
    const h = hash(i, j, k); if (!cells.has(h)) cells.set(h, []); cells.get(h).push(v);
  }
  fs = fs.map((f) => { const g = []; for (const v of f) { const u = to[v]; if (g[g.length - 1] !== u) g.push(u); } if (g.length > 1 && g[0] === g[g.length - 1]) g.pop(); return g; }).filter((g) => g.length >= 3 && new Set(g).size === g.length);
  use = open(fs);
  const next = new Map();
  for (const f of fs) for (let k = 0; k < f.length; k++) { const a = f[k], b = f[(k + 1) % f.length]; if (use.get(a < b ? a * V + b : b * V + a) === 1) { if (!next.has(a)) next.set(a, []); next.get(a).push(b); } }
  const add2 = [];
  for (const s of [...next.keys()]) {
    while (next.has(s) && next.get(s).length) {
      const ring = [s];
      let v = next.get(s).pop();
      while (v !== s && next.has(v) && next.get(v).length && ring.length < 10000) { ring.push(v); v = next.get(v).pop(); }
      if (v !== s || ring.length < 3) continue;
      let nx = 0, ny = 0, nz = 0, rim = 0;
      for (let i = 0; i < ring.length; i++) { const a = 3 * ring[i], b = 3 * ring[(i + 1) % ring.length]; nx += (P[a + 1] - P[b + 1]) * (P[a + 2] + P[b + 2]); ny += (P[a + 2] - P[b + 2]) * (P[a] + P[b]); nz += (P[a] - P[b]) * (P[a + 1] + P[b + 1]); rim += Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]); }
      if (Math.hypot(nx, ny, nz) / 2 > 4 * eps * rim) continue;
      for (let i = 1; i + 1 < ring.length; i++) add2.push([ring[0], ring[i + 1], ring[i]]);      // the loop's edges the other way round
    }
  }
  const r = MS.fromFaces(m.P, fs.concat(add2), m.colour);
  if (m.tags) r.tags = m.tags;
  return r;
}
/** a's surface cut where b's crosses it: { out, in } (the parts outside b and inside it; b open: in front of its faces and behind). */
function cutBy(a, b, tol) {
  const eps = 10 * tol, PA = polysOf(a, eps), { cuts, flat } = crossings(a, b, eps, PA, polysOf(b, eps)), A = cutPolys(PA, cuts[0], eps), wa = where(A, a, b, cuts[0], flat[0], eps), r = { out: [], in: [] };
  A.forEach((q, i) => (wa[i] === 1 || wa[i] === 3 ? r.out : r.in).push(q));
  return r;
}

/* ---------- where two meshes cross: triangle by triangle, the bits joined into polylines ---------- */
/** Where triangles a b c and d e f cross: [p, q] or null (flat on each other: null). */
function triTri(a, b, c, d, e, f, eps) {
  const n2 = cross(sub(e, d), sub(f, d)), l2 = len(n2), n1 = cross(sub(b, a), sub(c, a)), l1 = len(n1);
  if (!(l1 > 0) || !(l2 > 0)) return null;
  const u2 = mul(n2, 1 / l2), u1 = mul(n1, 1 / l1), w2 = dot(u2, d), w1 = dot(u1, a);
  const s1 = [dot(u2, a) - w2, dot(u2, b) - w2, dot(u2, c) - w2], s2 = [dot(u1, d) - w1, dot(u1, e) - w1, dot(u1, f) - w1];
  const side = (s) => (s.every((x) => x > eps) || s.every((x) => x < -eps) ? 1 : s.every((x) => Math.abs(x) <= eps) ? 2 : 0);
  if (side(s1) || side(s2)) return null;
  const L = cross(u1, u2);
  const cut = (P, s) => { const o = []; for (let i = 0; i < 3; i++) { const j = (i + 1) % 3; if (Math.abs(s[i]) <= eps) o.push(P[i]); else if ((s[i] > eps && s[j] < -eps) || (s[i] < -eps && s[j] > eps)) o.push(add(P[i], mul(sub(P[j], P[i]), s[i] / (s[i] - s[j])))); } return o; };
  const A = cut([a, b, c], s1), B = cut([d, e, f], s2);
  if (A.length < 2 || B.length < 2) return null;
  const span = (Q) => { let lo = Q[0], hi = Q[0]; for (const q of Q) { if (dot(q, L) < dot(lo, L)) lo = q; if (dot(q, L) > dot(hi, L)) hi = q; } return [lo, hi]; };
  const [a0, a1] = span(A), [b0, b1] = span(B), lo = dot(a0, L) > dot(b0, L) ? a0 : b0, hi = dot(a1, L) < dot(b1, L) ? a1 : b1;
  if (dot(hi, L) - dot(lo, L) <= eps * len(L)) return null;
  return [lo, hi];
}
/** Bits of line (pairs of points) joined end to end into polylines (a closed one ends where it began). */
function chain(segs, tol) {
  const P = [], cells = new Map(), cs = 1 / (4 * tol), hash = (i, j, k) => ((i * 73856093) ^ (j * 19349663) ^ (k * 83492791)) | 0;
  const id = (p) => {
    const i = Math.floor(p[0] * cs), j = Math.floor(p[1] * cs), k = Math.floor(p[2] * cs);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) { const l = cells.get(hash(i + a, j + b, k + c)); if (l) for (const v of l) if (len(sub(P[v], p)) <= tol) return v; }
    const h = hash(i, j, k); P.push(p); if (!cells.has(h)) cells.set(h, []); cells.get(h).push(P.length - 1); return P.length - 1;
  };
  const adj = new Map(), seen = new Set();
  for (const [p, q] of segs) {
    const a = id(p), b = id(q);
    if (a === b) continue;
    const key = a < b ? a + "," + b : b + "," + a;
    if (seen.has(key)) continue;
    seen.add(key);
    for (const [x, y] of [[a, b], [b, a]]) { if (!adj.has(x)) adj.set(x, []); adj.get(x).push(y); }
  }
  const used = new Set(), out = [], ek = (a, b) => (a < b ? a + "," + b : b + "," + a);
  const walk = (s) => {
    const line = [s];
    let cur = s;
    for (;;) {
      const nx = (adj.get(cur) || []).find((y) => !used.has(ek(cur, y)));
      if (nx === undefined) break;
      used.add(ek(cur, nx)); line.push(nx); cur = nx;
      if (nx === s) break;
    }
    return line;
  };
  const starts = [...adj.keys()].filter((v) => adj.get(v).length % 2 === 1).concat([...adj.keys()]);
  for (const s of starts) while ((adj.get(s) || []).some((y) => !used.has(ek(s, y)))) { const l = walk(s); if (l.length > 1) out.push(l); }
  /* a loop that meets another line at a point goes into it there (one line through the point twice, as Rhino joins them) */
  for (let again = true; again;) {
    again = false;
    for (let j = 0; j < out.length && !again; j++) {
      const M = out[j];
      if (M.length < 3 || M[0] !== M[M.length - 1]) continue;
      for (let i = 0; i < out.length && !again; i++) {
        if (i === j) continue;
        const L = out[i], at = L.findIndex((v) => M.includes(v));
        if (at < 0) continue;
        const k = M.indexOf(L[at]), loop = M.slice(k, -1).concat(M.slice(0, k), [L[at]]);
        out[i] = L.slice(0, at).concat(loop, L.slice(at + 1));
        out.splice(j, 1); again = true;
      }
    }
  }
  return out.map((l) => l.map((v) => P[v]));
}
/** The polylines where meshes a and b cross. */
export function meshCross(a0, b0) {
  const a = shortSplit(a0).m, b = shortSplit(b0).m, tol = tolOf(a, b), eps = 10 * tol, tr = shortSplit(b0).tree, segs = [], q = new Float64Array(6);
  for (let t = 0; t < a.tri.length / 3; t++) {
    const A = pt(a.P, a.tri[3 * t]), B = pt(a.P, a.tri[3 * t + 1]), C = pt(a.P, a.tri[3 * t + 2]);
    for (let c = 0; c < 3; c++) { q[c] = Math.min(A[c], B[c], C[c]) - eps; q[3 + c] = Math.max(A[c], B[c], C[c]) + eps; }
    overlapping(tr, q, (u) => { const s = triTri(A, B, C, pt(b.P, b.tri[3 * u]), pt(b.P, b.tri[3 * u + 1]), pt(b.P, b.tri[3 * u + 2]), eps); if (s) segs.push(s); });
  }
  return chain(segs, 100 * tol);
}
const asMesh = (m, what = "A mesh") => { if (!MS.isMesh(m)) throw new Error(what + " is needed"); return m; };
const meshes = (l) => (l || []).filter((m) => MS.isMesh(m) && m.tri.length);

/* ---------- Intersect / Shape: booleans and splits (a brep is a mesh here) ---------- */
const unionAll = (ms) => ms.reduce((r, m) => (r ? meshBoolean(r, m, "union") : m), null);
function differences(A, B) { const out = []; for (const a of A) { let r = a; for (const b of B) if (r.tri.length) r = meshBoolean(r, b, "difference"); out.push(...pieces(r)); } return out; }
function intersections(A, B) { const out = []; for (const a of A) { let r = a; for (const b of B) if (r.tri.length) r = meshBoolean(r, b, "intersection"); out.push(...pieces(r)); } return out; }
gh("Intersect/Shape/Mesh Union", { form: E, out: { R: { type: "mesh", list: true } }, run: ([ms]) => { const r = unionAll(meshes(ms)); return [r ? pieces(r) : []]; } });
gh("Intersect/Shape/Mesh Difference", { form: E, out: { R: { type: "mesh", list: true } }, run: ([A, B]) => [differences(meshes(A), meshes(B))] });
gh("Intersect/Shape/Mesh Intersection", { form: E, out: { R: { type: "mesh", list: true } }, run: ([A, B], node) => { const r = intersections(meshes(A), meshes(B)); if (!r.length) { node.status = "warning"; node.message = "Mesh Intersection failed"; } return [r]; } });
gh("Intersect/Shape/Solid Union", { form: E, out: { R: { type: "mesh", list: true } }, run: ([ms]) => { const r = unionAll(meshes(ms)); return [r ? pieces(r) : []]; } });
gh("Intersect/Shape/Solid Difference", { form: E, out: { R: { type: "mesh", list: true } }, run: ([A, B]) => [differences(meshes(A), meshes(B))] });
gh("Intersect/Shape/Solid Intersection", { form: E, out: { R: { type: "mesh", list: true } }, run: ([A, B]) => [intersections(meshes(A), meshes(B))] });
/** A surface split by a cutter: the pieces outside it and those inside it (an open cutter: in front of it and behind). */
function splitBy(m, c) {
  const tol = tolOf(m, c), r = cutBy(m, c, tol), out = [];
  for (const side of [r.out, r.in]) if (side.length) { const s = polysToMesh(side, tol); delete s.tags; out.push(...pieces(s)); }
  return out;
}
const splitAll = (m, cs) => cs.reduce((ps, c) => ps.flatMap((p) => splitBy(p, c)), [m]);
const LISTS = { type: "mesh", tree: true, last: true };
gh("Intersect/Shape/Mesh Split", { form: E, out: { R: LISTS }, run: ([m, cs]) => [[splitAll(asMesh(m), meshes(cs))]] });
gh("Intersect/Shape/Split Brep", { form: E, out: { R: LISTS }, run: ([m, c]) => [[MS.isMesh(c) ? splitBy(asMesh(m, "A brep"), c) : [m]]] });
gh("Intersect/Shape/Split Brep Multiple", { form: E, out: { R: LISTS }, run: ([m, cs]) => [[splitAll(asMesh(m, "A brep"), meshes(cs))]] });
gh("Intersect/Shape/Trim Solid", { form: E, out: { R: LISTS }, run: ([m, cs]) => {
  let r = asMesh(m, "A shape");
  for (const c of meshes(cs)) { const tol = tolOf(r, c), k = cutBy(r, c, tol).out; r = polysToMesh(k, tol); delete r.tags; }
  return [[r.tri.length ? [r] : []]];
} });
gh("Intersect/Shape/Boundary Volume", { form: E, out: { S: MESH }, run: ([bs]) => {
  const ms = meshes(bs);
  if (!ms.length) throw new Error("Boundaries did not define a valid solid");
  const tol = tolOf(...ms), w = unified(MS.welded(MS.merge(ms), tol)).m;
  if (!MS.closed(w)) throw new Error("Boundaries did not define a valid solid");
  return [MS.volume(w).volume < 0 ? MS.flipped(w) : w];
} });

/* ---------- Intersect / Physical ---------- */
const lines = (ps) => ps.map((p) => poly(p));
gh("Intersect/Physical/Mesh | Mesh", { form: E, out: { X: { type: "curve", tree: true, last: true } }, run: ([a, b]) => [[lines(meshCross(asMesh(a), asMesh(b)))]] });
gh("Intersect/Physical/Brep | Brep", { form: E, out: { C: { type: "curve", tree: true, last: true }, P: { type: "point", tree: true, last: true } }, run: ([a, b]) => [[lines(meshCross(asMesh(a, "A brep"), asMesh(b, "A brep")))], [[]]] });
gh("Intersect/Physical/Brep | Curve", { form: E, out: { C: { type: "curve", tree: true, last: true }, P: { type: "point", tree: true, last: true } }, run: ([b, c]) => {
  const m = asMesh(b, "A brep");
  if (!(c instanceof Paths) || c.points < 2) throw new Error("A curve is needed");
  const tr = triTree(m), starts = MS.faceStarts(m), faceOf = new Int32Array(m.tri.length / 3), hits = [];
  for (let f = 0; f + 1 < starts.length; f++) for (let t = starts[f]; t < starts[f + 1]; t++) faceOf[t] = f;
  for (let i = 0; i + 1 < c.points; i++) {
    const a = pt(c.P, i), d = sub(pt(c.P, i + 1), a), L = len(d);
    if (!(L > 0)) continue;
    const u = mul(d, 1 / L), q = [Math.min(a[0], a[0] + d[0]), Math.min(a[1], a[1] + d[1]), Math.min(a[2], a[2] + d[2]), Math.max(a[0], a[0] + d[0]), Math.max(a[1], a[1] + d[1]), Math.max(a[2], a[2] + d[2])];
    overlapping(tr, q, (t) => { const one = { ...tr, ids: Uint32Array.of(t), kid: Int32Array.of(-1), from: Uint32Array.of(0), to: Uint32Array.of(1), box: tr.bb.slice(6 * t, 6 * t + 6) }; const hi = L * (1 + 1e-9), s = rayHit(one, a, u, -1e-9 * L, hi); if (s < hi) hits.push({ f: faceOf[t], s: i + s / L, p: add(a, mul(u, s)) }); });
  }
  hits.sort((x, y) => x.f - y.f || x.s - y.s);
  const tol = tolOf(m), pts = [];
  for (const h of hits) if (!pts.some((q) => len(sub(q, h.p)) <= 100 * tol)) pts.push(h.p);
  return [[[]], [pts]];
} });

/* Clash: pairs of meshes (one from each set) that cross or come within D; the point where (the first crossing, or halfway
   across the gap), the radius D / 2, and their numbers; at most L of them. */
const treeOf = (m) => shortSplit(m).tree;
function gap(a, b) {                                                // the nearest two points of a and b (a vertex of one and the other), and how far
  let best = Infinity, pa = null, pb = null;
  const ta = treeOf(a), tb = treeOf(b);
  for (let i = 0; i < MS.vertices(a); i++) { const p = pt(a.P, i), q = nearestOn(tb, p); if (q && q.d < best - 1e-12) { best = q.d; pa = p; pb = q.p; } }
  for (let i = 0; i < MS.vertices(b); i++) { const p = pt(b.P, i), q = nearestOn(ta, p); if (q && q.d < best - 1e-12) { best = q.d; pa = q.p; pb = p; } }
  return { d: best, a: pa, b: pb };
}
/** Where b first runs into a: along b's edges (by their lesser vertex, then the other), the first that goes through a's
    surface, at the point nearest that lesser vertex; then a's edges into b; null if neither. */
function firstCross(a, b) {
  for (const [m, o] of [[b, a], [a, b]]) {
    const tr = treeOf(o), V = MS.vertices(m), es = new Set();
    for (const f of MS.faces(m)) for (let k = 0; k < f.length; k++) { const u = f[k], v = f[(k + 1) % f.length]; es.add(u < v ? u * V + v : v * V + u); }
    for (const e of [...es].sort((x, y) => x - y)) {
      const p = pt(m.P, Math.floor(e / V)), d = sub(pt(m.P, e % V), p), L = len(d);
      if (!(L > 0)) continue;
      const hi = L * (1 + 1e-9), s = rayHit(tr, p, mul(d, 1 / L), -1e-9 * L, hi);
      if (s < hi) return add(p, mul(d, s / L));
    }
  }
  return null;
}
gh("Intersect/Physical/Clash", { form: E, out: { P: { type: "point", tree: true, last: true }, R: { type: "number", tree: true, last: true }, i: { type: "integer", tree: true, last: true }, j: { type: "integer", tree: true, last: true } }, run: ([A, B, D, L]) => {
  const P = [], R = [], I = [], J = [], lim = L === undefined ? 100 : L, d = D || 0;
  (A || []).forEach((a, i) => (B || []).forEach((b, j) => {
    if (P.length >= lim || !MS.isMesh(a) || !MS.isMesh(b)) return;
    const x = firstCross(a, b);
    if (x) { P.push(x); R.push(d / 2); I.push(i); J.push(j); return; }
    if (d > 0) { const g = gap(a, b); if (g.d <= d) { P.push(mul(add(g.a, g.b), 0.5)); R.push(d / 2); I.push(i); J.push(j); } }
  }));
  return [P.length, [P], [R], [I], [J]];
} });

/* ---------- Mesh / Analysis ---------- */
/* Face Circles: a triangle's circle through its corners (beginning at the first, the way the corners go), and how near
   to equal its sides are (2 area / longest side², 0.866 at most); a quad: nothing. */
gh("Mesh/Analysis/Face Circles", { form: E, out: { C: { type: "curve", tree: true, last: true }, R: { type: "number", tree: true, last: true } }, run: ([m]) => {
  const C = [], R = [];
  for (const f of MS.faces(need(m))) {
    if (f.length !== 3) { C.push(null); R.push(null); continue; }
    const [a, b, c] = f.map((v) => pt(m.P, v)), k = circle3(a, b, c);
    if (!k) { C.push(null); R.push(0); continue; }
    const L = Math.max(len(sub(b, a)), len(sub(c, b)), len(sub(a, c)));
    C.push(poly(loop(arcPts(k.p, k.r, 0, TAU)))); R.push(len(cross(sub(b, a), sub(c, a))) / (L * L));
  }
  return [[C], [R]];
} });
const loop = (p) => { p[p.length - 1] = p[0].slice(); return p; };
const need = (m) => { if (!MS.isMesh(m)) throw new Error("A mesh is needed"); return m; };
/** A point on a mesh, as Grasshopper writes it: face[t0;t1;t2;t3] (weights on the face's corners). */
const fmt = (x) => { const s = x.toFixed(6).replace(/0+$/, ""), d = s.indexOf("."); return s.length - d - 1 < 3 ? x.toFixed(3) : s; };
function meshPoint(face, t, p) { const text = `${face}[${t.map((x) => fmt(Math.abs(x) < 5e-7 ? 0 : x)).join(";")}]`; return Object.freeze({ kind: "meshpoint", face, t, p, text, toString: () => text }); }
const SPLIT = new WeakMap();
/** The mesh's faces cut into triangles, a quad across its shorter diagonal: { m (triangles), face, corner (which of the face's corners) }. */
function shortSplit(m) {
  if (SPLIT.has(m)) return SPLIT.get(m);
  const tri = [], face = [], corner = [];
  MS.faces(m).forEach((f, i) => {
    if (f.length === 3) { tri.push(...f); face.push(i); corner.push([0, 1, 2]); return; }
    const d = (a, b) => len(sub(pt(m.P, f[a]), pt(m.P, f[b])));
    if (d(1, 3) < d(0, 2)) { tri.push(f[0], f[1], f[3], f[1], f[2], f[3]); face.push(i, i); corner.push([0, 1, 3], [1, 2, 3]); }
    else { tri.push(f[0], f[1], f[2], f[0], f[2], f[3]); face.push(i, i); corner.push([0, 1, 2], [0, 2, 3]); }
  });
  const r = { m: MS.mesh(m.P, Uint32Array.from(tri)), face, corner };
  r.tree = triTree(r.m);
  SPLIT.set(m, r);
  return r;
}
gh("Mesh/Analysis/Mesh Closest Point", { form: E, out: { P2: { type: undefined } }, run: ([p, m]) => {
  const s = shortSplit(need(m)), q = nearestOn(s.tree, Array.from(p));
  if (!q) throw new Error("The mesh has no faces");
  const t = [0, 0, 0, 0];
  s.corner[q.t].forEach((c, k) => { t[c] = q.w[k]; });
  return [q.p, s.face[q.t], meshPoint(s.face[q.t], t, q.p)];
} });
gh("Mesh/Analysis/Mesh Eval", { form: E, in: { P: { type: undefined } }, run: ([m, mp]) => {
  need(m);
  let face, t;
  if (mp && mp.kind === "meshpoint") ({ face, t } = mp);
  else { const r = /^\s*(\d+)\s*\[([^\]]*)\]/.exec(String(mp)); if (!r) throw new Error("A mesh point is needed"); face = +r[1]; t = r[2].split(";").map(Number); }
  const f = MS.faces(m)[face];
  if (!f) throw new Error("The mesh point's face is not on this mesh");
  const vn = MS.vertexNormals(m);
  let p = [0, 0, 0], n = [0, 0, 0], c = [0, 0, 0];
  f.forEach((v, k) => { const w = t[k] || 0; p = add(p, mul(pt(m.P, v), w)); n = add(n, mul(pt(vn, v), w)); if (m.colour) c = add(c, mul([m.colour[3 * v], m.colour[3 * v + 1], m.colour[3 * v + 2]], w)); });
  return [p, unit(n), m.colour ? [Math.round(c[0]), Math.round(c[1]), Math.round(c[2]), 255] : null];
} });

/* ---------- Mesh / Primitive ---------- */
/* Mesh Spray: each vertex the points' colours mixed by 1 / distance² (on a point: its colour). */
gh("Mesh/Primitive/Mesh Spray", { form: E, out: { M: MESH }, run: ([m, ps, cs]) => {
  need(m);
  const n = Math.min(ps.length, cs.length), V = MS.vertices(m), col = new Uint8Array(3 * V);
  if (!n) return [m];
  for (let i = 0; i < V; i++) {
    let s = 0, r = 0, g = 0, b = 0, hit = -1;
    for (let j = 0; j < n; j++) { const d2 = (m.P[3 * i] - ps[j][0]) ** 2 + (m.P[3 * i + 1] - ps[j][1]) ** 2 + (m.P[3 * i + 2] - ps[j][2]) ** 2; if (d2 === 0) { hit = j; break; } const w = 1 / d2; s += w; r += w * cs[j][0]; g += w * cs[j][1]; b += w * cs[j][2]; }
    if (hit >= 0) { col[3 * i] = cs[hit][0]; col[3 * i + 1] = cs[hit][1]; col[3 * i + 2] = cs[hit][2]; } else { col[3 * i] = Math.round(r / s); col[3 * i + 1] = Math.round(g / s); col[3 * i + 2] = Math.round(b / s); }
  }
  return [MS.mesh(m.P, m.tri, col, m.quad)];
} });
/* Mesh Sphere Ex: a cube's six faces, C by C each (their own vertices), pushed out onto the sphere. */
gh("Mesh/Primitive/Mesh Sphere Ex", { form: E, out: { M: MESH }, run: ([pl, r, C]) => {
  const c = Math.max(1, Math.round(C)), n = c + 1, o = O(pl), x = X(pl), y = Y(pl), z = cross(x, y), P = new Float32Array(18 * n * n), fs = [];
  const side = [(i, j) => [-1 + 2 * i / c, -1 + 2 * j / c, 1], (i, j) => [1, -1 + 2 * j / c, 1 - 2 * i / c], (i, j) => [1 - 2 * i / c, -1 + 2 * j / c, -1],
    (i, j) => [-1, -1 + 2 * j / c, -1 + 2 * i / c], (i, j) => [1 - 2 * j / c, -1, -1 + 2 * i / c], (i, j) => [-1 + 2 * j / c, 1, -1 + 2 * i / c]];
  let k = 0;
  side.forEach((f, s) => {
    for (let j = 0; j <= c; j++) for (let i = 0; i <= c; i++) { const q = unit(f(i, j)), w = add(o, add(add(mul(x, q[0] * r), mul(y, q[1] * r)), mul(z, q[2] * r))); P[k++] = w[0]; P[k++] = w[1]; P[k++] = w[2]; }
    const b = s * n * n;
    for (let j = 0; j < c; j++) for (let i = 0; i < c; i++) { const a = b + j * n + i; fs.push([a, a + 1, a + n + 1, a + n]); }
  });
  return [MS.fromFaces(P, fs)];
} });

/* ---------- Mesh / Triangulation ---------- */
/* Convex Hull 3D: the hull's triangles on its corners; where four or more corners lie in one plane, one face of its own. */
const extentOf = (ps) => { let s = 1; for (const p of ps) for (let k = 0; k < 3; k++) s = Math.max(s, Math.abs(p[k])); return s; };
/** The convex hull's triangles (facing out; null if the points are all in one plane): quickhull, each face keeping the points
    outside it, the farthest taken next. */
function hull3(ps) {
  const n = ps.length, eps = 1e-9 * extentOf(ps);
  if (n < 4) return null;
  let a = 0, b = -1, c = -1, d = -1;
  for (let i = 1; i < n; i++) if (len(sub(ps[i], ps[a])) > eps) { b = i; break; }
  if (b < 0) return null;
  for (let i = 0; i < n; i++) if (len(cross(sub(ps[b], ps[a]), sub(ps[i], ps[a]))) > eps * len(sub(ps[b], ps[a]))) { c = i; break; }
  if (c < 0) return null;
  const nrm = unit(cross(sub(ps[b], ps[a]), sub(ps[c], ps[a])));
  for (let i = 0; i < n; i++) if (Math.abs(dot(nrm, sub(ps[i], ps[a]))) > eps) { d = i; break; }
  if (d < 0) return null;
  const F = [], half = new Map(), todo = [];
  const above = (f, p) => dot(f.n, ps[p]) - f.w;
  const make = (i, j, k) => { const u = unit(cross(sub(ps[j], ps[i]), sub(ps[k], ps[i]))), f = { v: [i, j, k], n: u, w: dot(u, ps[i]), dead: false, out: [] }; F.push(f); half.set(i * n + j, f); half.set(j * n + k, f); half.set(k * n + i, f); return f; };
  const ctr = mul(add(add(ps[a], ps[b]), add(ps[c], ps[d])), 0.25), first = [];
  for (const [i, j, k] of [[a, b, c], [a, c, d], [a, d, b], [b, d, c]]) { const u = cross(sub(ps[j], ps[i]), sub(ps[k], ps[i])); first.push(dot(u, sub(ctr, ps[i])) > 0 ? make(i, k, j) : make(i, j, k)); }
  const give = (p, fs) => { for (const f of fs) if (above(f, p) > eps) { f.out.push(p); return; } };
  for (let p = 0; p < n; p++) if (p !== a && p !== b && p !== c && p !== d) give(p, first);
  for (const f of first) if (f.out.length) todo.push(f);
  while (todo.length) {
    const f = todo.pop();
    if (f.dead || !f.out.length) continue;
    let p = f.out[0], far = -Infinity;
    for (const q of f.out) { const h = above(f, q); if (h > far) { far = h; p = q; } }
    const seen = new Set([f]), vis = [f], rim = [];                 // the faces p sees (they hang together) and their rim
    for (let k = 0; k < vis.length; k++) {
      const g = vis[k];
      for (let e = 0; e < 3; e++) {
        const u = g.v[e], v = g.v[(e + 1) % 3], h = half.get(v * n + u);
        if (!h || seen.has(h)) { if (!h) rim.push([u, v]); continue; }
        if (above(h, p) > eps) { seen.add(h); vis.push(h); } else rim.push([u, v]);
      }
    }
    const loose = [];
    for (const g of vis) { g.dead = true; for (const q of g.out) if (q !== p) loose.push(q); for (let e = 0; e < 3; e++) { const key = g.v[e] * n + g.v[(e + 1) % 3]; if (half.get(key) === g) half.delete(key); } }
    const made = rim.map(([u, v]) => make(u, v, p));
    for (const q of loose) give(q, made);
    for (const g of made) if (g.out.length) todo.push(g);
  }
  return F.filter((f) => !f.dead);
}
gh("Mesh/Triangulation/Convex Hull 3D", { form: E, run: ([ps], node) => {
  const P = (ps || []).map((p) => Array.from(p)), F = hull3(P);
  if (!F) { node.status = "warning"; node.message = "Convex hull could not be computed"; return [null, []]; }
  /* faces in one plane joined: their outline (its corners in order) */
  const groups = [], seen = new Set(), tol = 1e-7 * extentOf(P);
  F.forEach((f, i) => { if (seen.has(i)) return; const g = F.map((h, j) => j).filter((j) => !seen.has(j) && dot(F[j].n, f.n) > 1 - 1e-9 && Math.abs(F[j].w - f.w) < tol); g.forEach((j) => seen.add(j)); groups.push(g); });
  const V = [], ids = new Map(), out = [], used = [];
  const shared = (p) => { if (!ids.has(p)) { ids.set(p, V.length / 3); V.push(...P[p]); used.push(p); } return ids.get(p); };
  for (const g of groups) {
    if (g.length === 1) { out.push(F[g[0]].v.map(shared)); continue; }
    const half = new Map();
    for (const j of g) for (let k = 0; k < 3; k++) { const u = F[j].v[k], v = F[j].v[(k + 1) % 3]; if (half.has(v + "," + u)) half.delete(v + "," + u); else half.set(u + "," + v, [u, v]); }
    const next = new Map([...half.values()].map(([u, v]) => [u, v])), start = [...next.keys()][0], ring = [start];
    for (let v = next.get(start); v !== start && ring.length <= next.size; v = next.get(v)) ring.push(v);
    const own = ring.map((p) => { V.push(...P[p]); if (!used.includes(p)) used.push(p); return V.length / 3 - 1; });
    if (own.length <= 4) out.push(own); else for (let k = 1; k + 1 < own.length; k++) out.push([own[0], own[k], own[k + 1]]);
  }
  return [MS.fromFaces(Float32Array.from(V), out), used];
} });
/** A convex cell (faces as rings of points) cut by a plane: what lies on the side n·x <= w. */
function clipCell(faces, n, w, eps) {
  const out = [], cut = [];
  for (const f of faces) {
    const g = [];
    for (let i = 0; i < f.length; i++) {
      const a = f[i], b = f[(i + 1) % f.length], da = dot(n, a) - w, db = dot(n, b) - w;
      if (da <= eps) g.push(a);
      if ((da < -eps && db > eps) || (da > eps && db < -eps)) { const p = add(a, mul(sub(b, a), da / (da - db))); g.push(p); cut.push(p); }
      else if (Math.abs(da) <= eps) cut.push(a);
    }
    if (g.length >= 3) out.push(g);
  }
  if (cut.length >= 3) {                                            // the new face: the cut's points round the plane's normal
    const c = mul(cut.reduce((s, p) => add(s, p), [0, 0, 0]), 1 / cut.length), u = unit(perp(n)), v = cross(n, u), uniq = [];
    for (const p of cut) if (!uniq.some((q) => len(sub(p, q)) <= 10 * eps)) uniq.push(p);
    uniq.sort((p, q) => Math.atan2(dot(sub(p, c), v), dot(sub(p, c), u)) - Math.atan2(dot(sub(q, c), v), dot(sub(q, c), u)));
    if (uniq.length >= 3) out.push(uniq);
  }
  return out;
}
const boxFaces = (b) => { const C = corners(b); return [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]].map((f) => f.map((i) => C[i])); };
function cellOf(p, others, box) {
  const s = Math.max(1, ...Array.from(box.slice(9)).map(Math.abs)), eps = 1e-9 * s;
  let F = boxFaces(box);
  const D = Float64Array.from(others, (q) => len(sub(q, p))), order = Uint32Array.from(others.keys()).sort((i, j) => D[i] - D[j]);
  let R = Infinity;                                                // nearest first; a point further than twice the cell's reach cannot cut it
  for (const i of order) {
    const q = others[i], L = D[i];
    if (!(L > eps)) continue;
    if (L > 2 * R + eps) break;
    const n = mul(sub(q, p), 1 / L);
    F = clipCell(F, n, dot(n, mul(add(p, q), 0.5)), eps);
    if (!F.length) break;
    R = 0;
    for (const f of F) for (const v of f) R = Math.max(R, len(sub(v, p)));
  }
  if (!F.length) return null;
  const fs = [], P = [];
  for (const f of F) { fs.push(f.map((q) => { P.push(...q); return P.length / 3 - 1; })); }
  const m = MS.welded(MS.fromFaces(Float32Array.from(P), fs.map((f) => (f.length <= 4 ? f : null)).filter(Boolean).concat(fs.filter((f) => f.length > 4).flatMap((f) => f.slice(1, -1).map((_, k) => [f[0], f[k + 1], f[k + 2]])))), 10 * eps);
  return m;
}
const bboxBox = (ps) => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (const p of ps) for (let c = 0; c < 3; c++) { b[c] = Math.min(b[c], p[c]); b[3 + c] = Math.max(b[3 + c], p[c]); } return [0, 0, 0, 1, 0, 0, 0, 1, 0, b[0], b[3], b[1], b[4], b[2], b[5]]; };
const touches = (m, box) => { const C = corners(box), lo = C[0], hi = C[6], tol = 1e-7 * Math.max(1, ...lo.map(Math.abs), ...hi.map(Math.abs)); for (let i = 0; i < m.P.length; i += 3) for (let c = 0; c < 3; c++) if (Math.abs(m.P[i + c] - lo[c]) <= tol || Math.abs(m.P[i + c] - hi[c]) <= tol) return true; return false; };
gh("Mesh/Triangulation/Voronoi 3D", { form: E, out: { C: { type: "mesh", tree: true, last: true }, B: { type: "boolean", tree: true, last: true } }, run: ([ps, box]) => {
  const P = (ps || []).map((p) => Array.from(p)), b = box && box.length === 15 ? box : bboxBox(P), C = [], B = [];
  P.forEach((p, i) => { const m = cellOf(p, P.filter((_, j) => j !== i), b); if (m) { C.push(m); B.push(touches(m, b)); } });
  return [[C], [B]];
} });
gh("Mesh/Triangulation/Voronoi Cell", { form: E, out: { C: MESH }, run: ([p, ns, box]) => {
  const q = Array.from(p), N = (ns || []).map((x) => Array.from(x));
  return [cellOf(q, N, box && box.length === 15 ? box : bboxBox([q, ...N]))];
} });
/* Voronoi Groups: the first points' cells in the boundary; then, in each cell, the next points' cells within it. */
function clip2(ring, a, b) {                                        // the part of a ring nearer to a than to b (Sutherland-Hodgman)
  const n = sub(b, a), w = dot(n, mul(add(a, b), 0.5)), out = [];
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length], dp = dot(n, p) - w, dq = dot(n, q) - w;
    if (dp <= 0) out.push(p);
    if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) out.push(add(p, mul(sub(q, p), dp / (dp - dq))));
  }
  return out;
}
const ringOf = (c) => { const p = []; for (let i = 0; i < c.points; i++) p.push(pt(c.P, i)); if (p.length > 2 && len(sub(p[0], p[p.length - 1])) < 1e-12) p.pop(); return p; };
const inRing = (ring, p, nrm) => { const u = unit(perp(nrm)), v = cross(nrm, u), xy = (q) => [dot(q, u), dot(q, v)], [x, y] = xy(p); let inside = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = xy(ring[i]), [xj, yj] = xy(ring[j]); if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside; } return inside; };
const cells2 = (ring, ps) => ps.map((p, i) => ps.reduce((r, q, j) => (j === i || r.length < 3 ? r : clip2(r, p, q)), ring));
const closedPoly = (r) => poly([...r.map((p) => Array.from(p)), Array.from(r[0])]);
gh("Mesh/Triangulation/Voronoi Groups", { form: E, out: { D1: { type: "curve", tree: true, last: true }, D2: { type: "curve", tree: true, last: true } }, run: ([bd, g1, g2]) => {
  if (!(bd instanceof Paths)) throw new Error("A boundary is needed");
  const ring = ringOf(bd), nrm = unit(polyPlane(Float64Array.from(ring.flat())).n), P1 = (g1 || []).map((p) => Array.from(p)), P2 = (g2 || []).map((p) => Array.from(p));
  const D1 = cells2(ring, P1), D2 = [];
  for (const cell of D1) { if (cell.length < 3) continue; const inner = P2.filter((p) => inRing(cell, p, nrm)); for (const c of cells2(cell, inner)) if (c.length >= 3) D2.push(c); }
  return [[D1.filter((c) => c.length >= 3).map(closedPoly)], [D2.map(closedPoly)]];
} });
/* MetaBall: where the charges' field (charge / distance², in the plane) is the threshold, by marching squares on a grid
   (from the plane's origin) of step A: by default a tenth of X's distance to the nearest charge (MetaBall), a hundredth of
   the charges' extent (MetaBall(t)). */
function metaball(ps, cs, pl, T, step) {
  const o = O(pl), x = X(pl), y = Y(pl), z = unit(cross(x, y)), q = ps.map((p) => { const d = sub(p, o); return [dot(d, x), dot(d, y), dot(d, z) ** 2]; }), n = q.length;      // a charge off the plane: its height counts in the distance
  if (!n) return [];
  if (!(T > 0)) throw new Error("The threshold must be larger than zero");
  let h = step, cmax = 0;
  for (const c of cs) cmax = Math.max(cmax, c);
  const R = Math.sqrt((n * cmax) / T), lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
  for (const p of q) for (let k = 0; k < 2; k++) { lo[k] = Math.min(lo[k], p[k] - R); hi[k] = Math.max(hi[k], p[k] + R); }
  while (((hi[0] - lo[0]) / h) * ((hi[1] - lo[1]) / h) > 4e6) h *= 2;
  const i0 = Math.floor(lo[0] / h) - 1, j0 = Math.floor(lo[1] / h) - 1, W = Math.ceil(hi[0] / h) + 1 - i0 + 1, H = Math.ceil(hi[1] / h) + 1 - j0 + 1, f = new Float64Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const X0 = (i0 + i) * h, Y0 = (j0 + j) * h; let s = 0; for (let k = 0; k < n; k++) { const d2 = (X0 - q[k][0]) ** 2 + (Y0 - q[k][1]) ** 2 + q[k][2]; s += d2 > 0 ? cs[k] / d2 : Infinity; } f[j * W + i] = s; }
  const pos = new Map(), adj = new Map(), link = (a, b) => { for (const [u, v] of [[a, b], [b, a]]) { if (!adj.has(u)) adj.set(u, []); adj.get(u).push(v); } };
  const edgeP = (i, j, dir) => {                                     // the crossing on the grid edge from (i, j) right (dir 0) or up (1)
    const key = 2 * (j * W + i) + dir;
    if (!pos.has(key)) { const a = f[j * W + i], b = dir ? f[(j + 1) * W + i] : f[j * W + i + 1], t = a === Infinity ? 1 : b === Infinity ? 0 : (a - T) / (a - b); pos.set(key, [(i0 + i + (dir ? 0 : t)) * h, (j0 + j + (dir ? t : 0)) * h]); }
    return key;
  };
  for (let j = 0; j + 1 < H; j++) for (let i = 0; i + 1 < W; i++) {
    const v = [f[j * W + i], f[j * W + i + 1], f[(j + 1) * W + i + 1], f[(j + 1) * W + i]], c = (v[0] >= T) | ((v[1] >= T) << 1) | ((v[2] >= T) << 2) | ((v[3] >= T) << 3);
    if (c === 0 || c === 15) continue;
    const e = [() => edgeP(i, j, 0), () => edgeP(i + 1, j, 1), () => edgeP(i, j + 1, 0), () => edgeP(i, j, 1)];      // bottom, right, top, left
    const cut = [];
    for (let k = 0; k < 4; k++) if (((c >> k) & 1) !== ((c >> ((k + 1) % 4)) & 1)) cut.push(k);
    if (cut.length === 2) link(e[cut[0]](), e[cut[1]]());
    else { const mid = (v[0] + v[1] + v[2] + v[3]) / 4 >= T, first = (c & 1) ? !mid : mid; if (first) { link(e[0](), e[1]()); link(e[2](), e[3]()); } else { link(e[3](), e[0]()); link(e[1](), e[2]()); } }
  }
  const out = [], done = new Set();
  for (const s of adj.keys()) {
    if (done.has(s)) continue;
    const line = [s];
    done.add(s);
    let prev = -1, cur = s;
    for (;;) { const nx = adj.get(cur).find((v) => v !== prev && !done.has(v)); if (nx === undefined) break; line.push(nx); done.add(nx); prev = cur; cur = nx; }
    if (adj.get(cur).includes(s) && line.length > 2) line.push(s);
    out.push(poly(line.map((k) => { const [u, v] = pos.get(k); return add(o, add(mul(x, u), mul(y, v))); })));
  }
  return out;
}
const extent = (ps) => { const b = bboxBox(ps); return Math.hypot(b[10] - b[9], b[12] - b[11], b[14] - b[13]); };
gh("Mesh/Triangulation/MetaBall", { form: E, out: { I: { type: "curve", tree: true, last: true } }, run: ([ps, pl, X0, A]) => {
  const P = (ps || []).map((p) => Array.from(p)), o = O(pl), x = X(pl), y = Y(pl), z = unit(cross(x, y)), loc = (p) => { const d = sub(p, o); return [dot(d, x), dot(d, y), dot(d, z)]; }, X2 = loc(Array.from(X0));
  let T = 0, near = Infinity;
  for (const p of P) { const q = loc(p), d2 = (q[0] - X2[0]) ** 2 + (q[1] - X2[1]) ** 2 + q[2] ** 2; T += 1 / d2; near = Math.min(near, Math.sqrt(d2)); }
  return [[metaball(P, P.map(() => 1), pl, T, A > 0 ? A : 0.1 * near)]];
} });
gh("Mesh/Triangulation/MetaBall(t)", { form: E, out: { I: { type: "curve", tree: true, last: true } }, run: ([ps, pl, T, A]) => { const P = (ps || []).map((p) => Array.from(p)); return [[metaball(P, P.map(() => 1), pl, T, A > 0 ? A : 0.01 * extent(P) || 0.01)]]; } });
gh("Mesh/Triangulation/MetaBall(t) Custom", { form: E, out: { I: { type: "curve", tree: true, last: true } }, run: ([ps, cs, pl, T, A], node) => {
  const P = (ps || []).map((p) => Array.from(p)), C = P.map((_, i) => (cs && cs.length ? cs[Math.min(i, cs.length - 1)] : 1));
  if (C.some((c) => c < 0)) { node.status = "warning"; node.message = "Only positive charges are allowed. The charge will be inverted."; }
  return [[metaball(P, C.map(Math.abs), pl, T, A > 0 ? A : 0.01 * extent(P) || 0.01)]];
} });

/* ---------- Mesh / Util ---------- */
/** Every face with vertices of its own (a brep's faces, as Simple Mesh gives them). */
function unwelded(m) {
  const fs = MS.faces(m), P = [], out = [], col = m.colour ? [] : null;
  for (const f of fs) out.push(f.map((v) => { P.push(m.P[3 * v], m.P[3 * v + 1], m.P[3 * v + 2]); if (col) col.push(m.colour[3 * v], m.colour[3 * v + 1], m.colour[3 * v + 2]); return P.length / 3 - 1; }));
  return MS.fromFaces(Float32Array.from(P), out, col ? Uint8Array.from(col) : null);
}
gh("Mesh/Util/Simple Mesh", { form: E, out: { M: MESH }, run: ([b]) => [unwelded(asMesh(b, "A brep"))] });
gh("Mesh/Util/Mesh Brep", { form: E, out: { M: MESH }, run: ([b]) => [unwelded(asMesh(b, "A brep"))] });      // a brep is its faces here already: the settings change nothing
const settings = (text) => text;
gh("Mesh/Util/Settings (Custom)", { form: E, out: { S: { type: "text" } }, run: ([, planes, refine, min, max]) => [settings(`Meshing ${[planes && "Simple", refine && "Refine"].filter(Boolean).join("+")}, (${min}~${max})`)] });
gh("Mesh/Util/Settings (Quality)", { form: E, out: { S: { type: "text" } }, run: () => [settings("Meshing Simple+Refine, (16~0)")] });
gh("Mesh/Util/Settings (Speed)", { form: E, out: { S: { type: "text" } }, run: () => [settings("Meshing Simple+Refine, (16~0)")] });
/** Each vertex's neighbours along edges (CSR: from, to). */
function ring(m) {
  const V = MS.vertices(m), fs = MS.faces(m);
  let n = 0;
  for (const f of fs) n += 2 * f.length;
  const key = new Float64Array(n);                                 // every edge both ways as a * V + b, sorted, the repeats left out
  let k = 0;
  for (const f of fs) for (let i = 0; i < f.length; i++) { const a = f[i], b = f[(i + 1) % f.length]; key[k++] = a * V + b; key[k++] = b * V + a; }
  key.sort();
  const from = new Uint32Array(V + 1), to = new Uint32Array(n);
  let c = 0;
  for (let i = 0; i < n; i++) { if (i && key[i] === key[i - 1]) continue; const a = Math.floor(key[i] / V); to[c++] = key[i] - a * V; from[a + 1]++; }
  for (let v = 0; v < V; v++) from[v + 1] += from[v];
  return { from, to: to.subarray(0, c) };
}
const even = (x) => { const r = Math.round(x); return Math.abs(x - Math.trunc(x)) === 0.5 && r % 2 ? r - 1 : r; };      // .NET rounds halves to even
/* Blur Mesh: each colour the mean of its own and its neighbours' (along edges), all at once, Iterations + 1 times, in whole numbers. */
gh("Mesh/Util/Blur Mesh", { form: E, out: { M: MESH }, run: ([m, it], node) => {
  need(m);
  if (!m.colour) { node.status = "warning"; node.message = "Mesh does not have vertex colours"; return [m]; }
  const { from, to } = ring(m), V = MS.vertices(m);
  let c = Float64Array.from(m.colour);
  for (let p = 0; p < Math.max(0, it) + 1; p++) {
    const o = new Float64Array(c.length);
    for (let v = 0; v < V; v++) for (let k = 0; k < 3; k++) { let s = c[3 * v + k]; for (let e = from[v]; e < from[v + 1]; e++) s += c[3 * to[e] + k]; o[3 * v + k] = even(s / (from[v + 1] - from[v] + 1)); }
    c = o;
  }
  return [MS.mesh(m.P, m.tri, Uint8Array.from(c), m.quad)];
} });
/* Mesh Shadow: the mesh's outline seen along the light on the plane: each piece's projected corners' hull, clockwise, from
   its lowest (then rightmost) corner. A piece that is not convex gets the hull of its shadow. */
gh("Mesh/Util/Mesh Shadow", { form: E, out: { O: { type: "curve", list: true } }, run: ([m, L, pl]) => {
  need(m);
  const o = O(pl), x = X(pl), y = Y(pl), n = unit(cross(x, y)), l = Array.from(L), ln = dot(l, n);
  if (Math.abs(ln) < 1e-12) throw new Error("The light runs along the plane");
  const out = [];
  for (const piece of pieces(m)) {
    const q = [];
    for (let i = 0; i < MS.vertices(piece); i++) { const p = pt(piece.P, i), s = add(p, mul(l, -dot(sub(p, o), n) / ln)), d = sub(s, o); q.push([dot(d, x), dot(d, y)]); }
    const h = hull2(q);
    if (h.length < 3) continue;
    let k = 0;
    h.forEach((p, i) => { if (p[1] < h[k][1] - 1e-12 || (Math.abs(p[1] - h[k][1]) <= 1e-12 && p[0] > h[k][0])) k = i; });
    const r = h.slice(k).concat(h.slice(0, k));
    out.push(poly([...r, r[0]].map(([u, v]) => add(o, add(mul(x, u), mul(y, v))))));
  }
  return [out];
} });
/** A 2D hull, clockwise, no corner on a straight run. */
function hull2(ps) {
  const p = ps.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  if (p.length < 3) return p;
  const lo = [], hi = [], e = 1e-12;
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= e) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (hi.length >= 2 && cr(hi[hi.length - 2], hi[hi.length - 1], q) <= e) hi.pop(); hi.push(q); }
  return lo.slice(0, -1).concat(hi.slice(0, -1)).reverse();
}
/* Mesh Split Plane: above the plane and below it (cut faces cut in two); a plane that misses: all below or above. */
gh("Mesh/Util/Mesh Split Plane", { form: E, out: { A: { type: "mesh", tree: true, last: true }, B: { type: "mesh", tree: true, last: true } }, run: ([m, pl]) => {
  need(m);
  const [A, B] = halves(m, unit(cross(X(pl), Y(pl))), O(pl), 10 * tolOf(m));
  return [[A ? [A] : []], [B ? [B] : []]];
} });
/** A mesh cut by a plane (normal n through o) into the part in front and the part behind (null: none). A cut edge's new
    point is made once and shared by both faces; a face the plane misses stays as it is (a bent quad cut: its two triangles). */
function halves(m, n, o, eps) {
  const V = MS.vertices(m), P = m.P, d = new Float64Array(V), fs = MS.faces(m), w = dot(n, o), col = m.colour;
  for (let v = 0; v < V; v++) { const x = n[0] * P[3 * v] + n[1] * P[3 * v + 1] + n[2] * P[3 * v + 2] - w; d[v] = Math.abs(x) <= eps ? 0 : x; }
  const XP = [], XC = [], cut = new Map(), sides = [[], []];
  const at = (a, b) => {                                            // the new point on edge a b (from its lesser end, so both faces agree)
    const key = a < b ? a * V + b : b * V + a;
    let v = cut.get(key);
    if (v === undefined) {
      const [p, q] = a < b ? [a, b] : [b, a], t = d[p] / (d[p] - d[q]);
      v = V + XP.length / 3; cut.set(key, v);
      for (let k = 0; k < 3; k++) XP.push(P[3 * p + k] + (P[3 * q + k] - P[3 * p + k]) * t);
      if (col) for (let k = 0; k < 3; k++) XC.push(Math.round(col[3 * p + k] + (col[3 * q + k] - col[3 * p + k]) * t));
    }
    return v;
  };
  const len2 = (a, b) => (P[3 * a] - P[3 * b]) ** 2 + (P[3 * a + 1] - P[3 * b + 1]) ** 2 + (P[3 * a + 2] - P[3 * b + 2]) ** 2;
  const one = (f) => {
    let pos = false, neg = false;
    for (const v of f) { if (d[v] > 0) pos = true; else if (d[v] < 0) neg = true; }
    if (!neg) { sides[0].push(f); return; }
    if (!pos) { sides[1].push(f); return; }
    if (f.length === 4) { if (len2(f[1], f[3]) < len2(f[0], f[2])) { one([f[0], f[1], f[3]]); one([f[1], f[2], f[3]]); } else { one([f[0], f[1], f[2]]); one([f[0], f[2], f[3]]); } return; }
    const F = [], B = [];
    for (let i = 0; i < f.length; i++) {
      const a = f[i], b = f[(i + 1) % f.length];
      if (d[a] >= 0) F.push(a);
      if (d[a] <= 0) B.push(a);
      if ((d[a] > 0 && d[b] < 0) || (d[a] < 0 && d[b] > 0)) { const v = at(a, b); F.push(v); B.push(v); }
    }
    for (const [g, s] of [[F, sides[0]], [B, sides[1]]]) if (g.length === 3 || g.length === 4) s.push(g); else for (let k = 1; k + 1 < g.length; k++) s.push([g[0], g[k], g[k + 1]]);
  };
  for (const f of fs) one(f);
  const all = new Float32Array(P.length + XP.length);
  all.set(P); all.set(XP, P.length);
  const allC = col ? Uint8Array.from([...col, ...XC]) : null;
  return sides.map((s) => {                                         // each side with only the vertices it uses, in order
    if (!s.length) return null;
    const re = new Int32Array(all.length / 3).fill(-1);
    let k = 0;
    for (const f of s) for (const v of f) if (re[v] < 0) re[v] = 0;
    for (let v = 0; v < re.length; v++) if (re[v] === 0) re[v] = k++;
    const Q = new Float32Array(3 * k), C = allC ? new Uint8Array(3 * k) : null;
    for (let v = 0; v < re.length; v++) if (re[v] >= 0) { Q.set(all.subarray(3 * v, 3 * v + 3), 3 * re[v]); if (C) C.set(allC.subarray(3 * v, 3 * v + 3), 3 * re[v]); }
    return MS.fromFaces(Q, s.map((f) => f.map((v) => re[v])), C);
  });
}
/* Smooth Mesh: each vertex towards its neighbours' mean by S, all at once, I times; Skip Naked keeps the open edges; Limit: no further from where it began. */
gh("Mesh/Util/Smooth Mesh", { form: E, out: { M: MESH }, run: ([m, S, skip, it, lim]) => {
  need(m);
  const { from, to } = ring(m), V = MS.vertices(m), fixed = new Uint8Array(V), P0 = Float64Array.from(m.P);
  if (skip) { const e = MS.nakedEdges(m); for (const v of e) fixed[v] = 1; }
  let P = Float64Array.from(m.P);
  for (let r = 0; r < Math.max(0, it); r++) {
    const Q = Float64Array.from(P);
    for (let v = 0; v < V; v++) {
      const k = from[v + 1] - from[v];
      if (fixed[v] || !k) continue;
      for (let c = 0; c < 3; c++) { let s = 0; for (let e = from[v]; e < from[v + 1]; e++) s += P[3 * to[e] + c]; Q[3 * v + c] = P[3 * v + c] + S * (s / k - P[3 * v + c]); }
      if (lim > 0) { const dx = Q[3 * v] - P0[3 * v], dy = Q[3 * v + 1] - P0[3 * v + 1], dz = Q[3 * v + 2] - P0[3 * v + 2], d = Math.hypot(dx, dy, dz); if (d > lim) { const s = lim / d; Q[3 * v] = P0[3 * v] + dx * s; Q[3 * v + 1] = P0[3 * v + 1] + dy * s; Q[3 * v + 2] = P0[3 * v + 2] + dz * s; } }
    }
    P = Q;
  }
  return [MS.moved(m, Float32Array.from(P))];
} });
/* Align Vertices: a vertex within T of an earlier one goes to it. */
gh("Mesh/Util/Align Vertices", { form: E, out: { R: MESH }, run: ([m, T]) => {
  need(m);
  if (!(T > 0)) return [m, 0];
  const P = Float32Array.from(m.P), V = MS.vertices(m), cells = new Map(), cs = 1 / T, hash = (i, j, k) => ((i * 73856093) ^ (j * 19349663) ^ (k * 83492791)) | 0;
  let n = 0;
  for (let i = 0; i < V; i++) {                                    // the first earlier vertex (not itself moved) within T, by a grid of cells T wide
    const x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2], ci = Math.floor(x * cs), cj = Math.floor(y * cs), ck = Math.floor(z * cs);
    let j = -1;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) { const l = cells.get(hash(ci + a, cj + b, ck + c)); if (l) for (const u of l) if ((j < 0 || u < j) && Math.hypot(P[3 * u] - x, P[3 * u + 1] - y, P[3 * u + 2] - z) <= T) j = u; }
    if (j >= 0 && (P[3 * j] !== x || P[3 * j + 1] !== y || P[3 * j + 2] !== z)) { P[3 * i] = P[3 * j]; P[3 * i + 1] = P[3 * j + 1]; P[3 * i + 2] = P[3 * j + 2]; n++; continue; }
    const h = hash(ci, cj, ck); if (!cells.has(h)) cells.set(h, []); cells.get(h).push(i);
  }
  return [MS.moved(m, P), n];
} });
/* Quadrangulate: two triangles made one quad where the edge between them is the longest of both, they bend by at most A, and the quad's diagonals are alike to at least R. */
gh("Mesh/Util/Quadrangulate", { form: E, out: { M: MESH }, run: ([m, A, R]) => {
  need(m);
  const fs = MS.faces(m), V = MS.vertices(m), P = m.P, edge = new Map(), done = new Uint8Array(fs.length), out = [];
  const d = (a, b) => Math.hypot(P[3 * a] - P[3 * b], P[3 * a + 1] - P[3 * b + 1], P[3 * a + 2] - P[3 * b + 2]);
  const nrm = (f) => unit(cross(sub(pt(P, f[1]), pt(P, f[0])), sub(pt(P, f[2]), pt(P, f[0]))));
  const longest = (f) => { let k = 0, L = -1; for (let i = 0; i < 3; i++) { const l = d(f[i], f[(i + 1) % 3]); if (l > L + 1e-12) { L = l; k = i; } } return k; };
  fs.forEach((f, i) => { if (f.length === 3) { const k = longest(f), a = f[k], b = f[(k + 1) % 3], key = a < b ? a * V + b : b * V + a; if (!edge.has(key)) edge.set(key, []); edge.get(key).push(i); } });
  let n = 0;
  fs.forEach((f, i) => {
    if (done[i]) return;
    if (f.length !== 3) { out.push(f); return; }
    const k = longest(f), a = f[k], b = f[(k + 1) % 3], c = f[(k + 2) % 3], key = a < b ? a * V + b : b * V + a, j = (edge.get(key) || []).find((x) => x !== i && !done[x]);
    if (j !== undefined) {
      const g = fs[j], e = g.find((v) => v !== a && v !== b), ang = Math.acos(Math.max(-1, Math.min(1, dot(nrm(f), nrm(g))))), d1 = d(a, b), d2 = d(c, e);
      if (ang <= A && Math.min(d1, d2) / Math.max(d1, d2) >= R && g.indexOf(b) >= 0 && g[(g.indexOf(b) + 1) % 3] === a) { done[i] = done[j] = 1; out.push([c, a, e, b]); n++; return; }
    }
    out.push(f);
  });
  return [MS.fromFaces(m.P, out, m.colour), n];
} });
/** Faces turned to agree with their neighbours, from the first face of each piece (the fewer turned of the two ways). */
function unified(m) {
  const fs = MS.faces(m).map((f) => f.slice()), V = MS.vertices(m), half = new Map(), seen = new Int8Array(fs.length);
  fs.forEach((f, i) => f.forEach((a, k) => { const b = f[(k + 1) % f.length], key = a < b ? a * V + b : b * V + a; if (!half.has(key)) half.set(key, []); half.get(key).push(i); }));
  const dir = (f, a, b) => { const k = f.indexOf(a); return f[(k + 1) % f.length] === b ? 1 : f[(k + f.length - 1) % f.length] === b ? -1 : 0; };
  let n = 0;
  for (let s = 0; s < fs.length; s++) {
    if (seen[s]) continue;
    const flip = new Map([[s, false]]), q = [s];
    seen[s] = 1;
    while (q.length) {
      const i = q.shift(), f = fs[i], fi = flip.get(i);
      f.forEach((a, k) => {
        const b = f[(k + 1) % f.length], key = a < b ? a * V + b : b * V + a;
        for (const j of half.get(key)) { if (seen[j]) continue; const same = dir(fs[j], a, b) === 1; flip.set(j, same !== fi); seen[j] = 1; q.push(j); }
      });
    }
    const turned = [...flip.values()].filter(Boolean).length, other = flip.size - turned, inv = turned > other;
    for (const [i, t] of flip) if (t !== inv) { fs[i] = [fs[i][0], ...fs[i].slice(1).reverse()]; n++; }
  }
  return { m: n ? MS.fromFaces(m.P, fs, m.colour) : m, n };
}
gh("Mesh/Util/Unify Mesh", { form: E, out: { R: MESH }, run: ([m]) => { const r = unified(need(m)); return [r.m, r.n]; } });
/* Exposure: at each vertex the rays' energy (1 each by default; Lambert: times the cosine to the vertex normal) of those not
   stopped on the way back to their source (by the obstructions or the shape itself). */
gh("Mesh/Util/Exposure", { form: E, out: { E: { type: "number", tree: true, last: true } }, run: ([m, obs, rays, en, lam]) => {
  need(m);
  const trees = [m, ...meshes(obs)].map(treeOf), vn = MS.vertexNormals(m), V = MS.vertices(m), E2 = new Float64Array(V), R = (rays || []).map((r) => unit(Array.from(r))), s = Math.max(1, ...(MS.bounds(m) || [1]).map(Math.abs)), lo = 1e-6 * s;
  for (let i = 0; i < V; i++) {
    const p = pt(m.P, i), n = unit(pt(vn, i));
    R.forEach((r, k) => {
      const back = mul(r, -1), e = en && en.length ? en[Math.min(k, en.length - 1)] : 1, c = lam ? Math.max(0, dot(n, back)) : 1;
      if (c <= 0) return;
      const o = add(p, mul(back, lo));
      if (trees.some((t) => rayHit(t, o, back, 0, Infinity, true) < Infinity)) return;
      E2[i] += e * c;
    });
  }
  let a = Infinity, b = -Infinity;
  for (const x of E2) { a = Math.min(a, x); b = Math.max(b, x); }
  return [[Array.from(E2)], V ? [a, b] : null];
} });
/* Occlusion: for each sample and ray, is the way back along the ray blocked; and how many are. */
gh("Mesh/Util/Occlusion", { form: E, out: { O: { type: "boolean", tree: true, last: true } }, run: ([S, obs, rays]) => {
  const trees = meshes(obs).map(treeOf), R = (rays || []).map((r) => unit(Array.from(r))), H = [], O2 = [];
  for (const s of S || []) {
    const p = Array.from(s), row = R.map((r) => trees.some((t) => rayHit(t, p, mul(r, -1), 1e-9, Infinity, true) < Infinity));
    O2.push(row); H.push(row.filter(Boolean).length);
  }
  return [H, O2];
} });

/* ---------- remeshing (plain: faces cut until their edges are short enough; not Rhino's own remeshers) ---------- */
function subdivide(m, quads) {
  const fs = MS.faces(m), V = MS.vertices(m), P = Array.from(m.P), mid = new Map(), out = [];
  const midOf = (a, b) => { const key = a < b ? a * V + b : b * V + a; if (!mid.has(key)) { mid.set(key, P.length / 3); P.push((P[3 * a] + P[3 * b]) / 2, (P[3 * a + 1] + P[3 * b + 1]) / 2, (P[3 * a + 2] + P[3 * b + 2]) / 2); } return mid.get(key); };
  for (const f of fs) {
    const e = f.map((a, k) => midOf(a, f[(k + 1) % f.length]));
    if (!quads && f.length === 3) { out.push([f[0], e[0], e[2]], [e[0], f[1], e[1]], [e[2], e[1], f[2]], [e[0], e[1], e[2]]); continue; }
    const c = P.length / 3, ctr = [0, 1, 2].map((k) => f.reduce((s, v) => s + P[3 * v + k], 0) / f.length);
    P.push(...ctr);
    f.forEach((a, k) => out.push([a, e[k], c, e[(k + f.length - 1) % f.length]]));
  }
  return MS.fromFaces(Float32Array.from(P), out);
}
const longestEdge = (m) => { let L = 0; for (const f of MS.faces(m)) for (let k = 0; k < f.length; k++) L = Math.max(L, len(sub(pt(m.P, f[k]), pt(m.P, f[(k + 1) % f.length])))); return L; };
const meanEdge = (m) => { let L = 0, n = 0; for (const f of MS.faces(m)) for (let k = 0; k < f.length; k++) { L += len(sub(pt(m.P, f[k]), pt(m.P, f[(k + 1) % f.length]))); n++; } return n ? L / n : 0; };
function remesh(m, L, quads) { let r = MS.welded(m, tolOf(m)), g = 0; while (L > 0 && longestEdge(r) > L * 1.0001 && MS.faceCount(r) < 2e5 && g++ < 12) r = subdivide(r, quads); return r; }
gh("Mesh/Triangulation/Quad Remesh Settings", { form: E, out: { S: { type: "text" } }, run: ([tc, as, ac]) => [`Target:${tc}, Size:${Math.round(as * 100)}%, Adaptive:${ac ? "Yes" : "No"}`] });
gh("Mesh/Triangulation/Quad Remesh", { form: E, out: { M: MESH }, run: ([g, , s]) => {
  const m = asMesh(g, "A mesh or brep"), r = /Target:(\d+)/.exec(String(s || "")), N = r ? +r[1] : 2000, A = MS.area(m).area;
  let q = subdivide(MS.welded(m, tolOf(m)), true), k = 0;
  while (MS.faceCount(q) * 4 <= N * 1.5 && k++ < 10) q = subdivide(q, true);
  return [A > 0 ? q : m];
} });
gh("Mesh/Triangulation/TriRemesh", { form: E, out: { T: MESH, D: MESH, C: { type: "curve", tree: true, last: true } }, run: ([g, , , , L]) => {
  const m = MS.triangulated(asMesh(g, "A mesh or brep"));
  return [remesh(m, L > 0 ? L : meanEdge(m), false), null, [[]]];
} });
gh("Mesh/Triangulation/ShrinkWrap", { form: E, out: { M: MESH }, run: ([gs, L]) => {
  const ms = meshes(gs), pts = (gs || []).filter((g) => isPt(g)).map((p) => Array.from(p));
  for (const m of ms) for (let i = 0; i < MS.vertices(m); i++) pts.push(pt(m.P, i));
  const F = hull3(pts);
  if (!F) throw new Error("Nothing to wrap");
  const h = MS.welded(MS.fromFaces(Float32Array.from(pts.flat()), F.map((f) => f.v)), tolOf(ms[0] || MS.EMPTY()));
  return [remesh(h, L > 0 ? L : meanEdge(h), false)];
} });
/* Substrate (after Jared Tarbell): cracks that start on a crack (or the border) and run straight, at one of the angles
   (degrees, give or take D) to it, until they meet another; seeded. Not Grasshopper's own pattern. */
gh("Mesh/Triangulation/Substrate", { form: E, out: { S: { type: "curve", tree: true, last: true } }, run: ([bd, N, A, D, seed]) => {
  const ring = ringOf(bd instanceof Paths ? bd : poly([[0, 0, 0], [20, 0, 0], [20, 5, 0], [0, 5, 0], [0, 0, 0]])), segs = ring.map((p, i) => [p, ring[(i + 1) % ring.length]]), nrm = unit(polyPlane(Float64Array.from(ring.flat())).n), out = [];
  let s = (Math.abs(seed | 0) * 2654435761 + 12345) >>> 0;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const angles = A && A.length ? A : [0.1, 0.3, 0.5];
  for (let k = 0; k < (N | 0) && k < 10000; k++) {
    const [a, b] = segs[Math.floor(rnd() * segs.length)], t = 0.1 + 0.8 * rnd(), o = add(a, mul(sub(b, a), t)), base = unit(sub(b, a));
    const ang = (angles[Math.floor(rnd() * angles.length)] + (D || 0) * (2 * rnd() - 1)) * Math.PI / 180 + (rnd() < 0.5 ? Math.PI / 2 : -Math.PI / 2);
    const dir = unit(turnV(base, nrm, ang));
    let best = Infinity;
    for (const [p, q] of segs) {
      const e = sub(q, p), den = dot(cross(dir, e), nrm);
      if (Math.abs(den) < 1e-12) continue;
      const w = sub(p, o), tt = dot(cross(w, e), nrm) / den, u = dot(cross(w, dir), nrm) / den;
      if (tt > 1e-9 && u >= -1e-12 && u <= 1 + 1e-12) best = Math.min(best, tt);
    }
    if (!Number.isFinite(best)) continue;
    const end = add(o, mul(dir, best));
    segs.push([o, end]); out.push(poly([o, end]));
  }
  return [[out]];
} });
const turnV = (v, k, a) => add(add(mul(v, Math.cos(a)), mul(cross(k, v), Math.sin(a))), mul(k, dot(k, v) * (1 - Math.cos(a))));
