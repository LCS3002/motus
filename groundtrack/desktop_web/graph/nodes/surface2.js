/* motus · Nodes: the rest of the Surface tab, as meshes (with Mesh Surface, Iso Curve and Curve On Surface).
   A surface is a mesh (core/mesh.js). What lets a surface be evaluated:
   - m.grid = { nu, nv, u, v }: the mesh is a grid of nu by nv vertices (vertex i, j is number i * nv + j, i along U),
     u and v the parameter of every row and column, from 0 to 1. A surface's domain is 0 to 1 both ways here, as if
     Grasshopper's Reparameterize were on: Divide Surface's uv, Evaluate Surface's uv and Isotrim's domain are shares.
   - m.srf = { du, dv, nu, nv, ku, kv, cp, dom }: where the surface is a B-spline (Surface From Points, Control Point Loft,
     a loose or smooth Loft), its control points (u by u), full knot vectors and the part of its domain in use
     (dom: u0 u1 v0 v1): evaluated exactly. Without it the grid is read as straight pieces between its rows.
   - m.part: for a brep of several faces, the face of every triangle. Without it a mesh's faces are found by its creases
     (faces that turn by more than 20 degrees), and a grid is one face.
   A mesh is sampled within a millimetre of the B-spline (curve.js FINE), as curves are.
   Left out here: Network Surface, Patch and Fit Loft (Rhino fits them), Geodesic, Offset on Srf, Fillet Edge; Copy Trim,
   Retrim and Untrim (trims need NURBS); the SubD panel (no SubD here). */
import { gh } from "./kit.js";
import { PORTS } from "./ports.js";
import { Paths } from "../core/paths.js";
import { Tree } from "../core/tree.js";
import * as MS from "../core/mesh.js";
import { add, sub, mul, dot, cross, len, unit, O, X, Y, Z, plane, turn } from "./vector.js";
import { poly, FINE, arcSteps } from "./curve.js";
import { regions } from "./surface.js";
import { pathColours, tube } from "./shape.js";

const E = "each", MESH = { type: "mesh" }, ANY = { type: "data" }, SIDES = 24;

/* Grasshopper's ports of the nodes ports.js does not have (its "later" ones), read from Rhino 8 (fixtures/p9: defaults). */
const LATER = {"Curve/Spline/Curve On Surface":{"guid":"ffe2dbed-9b5d-4f91-8fe3-10c8961ac2f8","nick":"CrvSrf","kind":"component","wave":"p9","desc":"Create a smooth curve on a surface through a set of UV coordinates.","in":[["S","Surface","surface","item",0],["uv","UV coordinates","point","list",0],["C","Closed","boolean","item",0,false]],"out":[["C","Curve","curve","item"],["L","Length","number","item"],["D","Domain","domain","item"]]},
"Curve/Spline/Iso Curve":{"guid":"d1d57181-d594-41e8-8efb-041e29f8a5ca","nick":"Iso","kind":"component","wave":"p9","desc":"Construct {uv} isocurves on a surface.","in":[["S","Surface","surface","item",0],["uv","UV point","point","item",0]],"out":[["U","U Isocurve","curve","list"],["V","V Isocurve","curve","list"]]},
"Surface/Analysis/Brep Edges":{"guid":"0148a65d-6f42-414a-9db7-9a9b2eb78437","nick":"Edges","kind":"component","wave":"p9","desc":"Extract the edge curves of a brep.","in":[["B","Brep","brep","item",0]],"out":[["En","Naked","curve","list"],["Ei","Interior","curve","list"],["Em","Non-Manifold","curve","list"]]},
"Surface/Analysis/Brep Topology":{"guid":"866ee39d-9ebf-4e1d-b209-324c56825605","nick":"Topology","kind":"component","wave":"p9","desc":"Get and display the topology of a brep.","in":[["B","Brep","brep","item",0]],"out":[["FF","Face|Face Adjacency","integer","tree"],["FE","Face|Edge Adjacency","integer","tree"],["EF","Edge|Face Adjacency","integer","tree"]]},
"Surface/Analysis/Brep Wireframe":{"guid":"ac750e41-2450-4f98-9658-98fef97b01b2","nick":"Wires","kind":"component","wave":"p9","desc":"Extract the wireframe curves of a brep.","in":[["B","Brep","brep","item",0],["D","Density","integer","item",0,-1]],"out":[["W","Wireframe","curve","list"]]},
"Surface/Analysis/Deconstruct Brep":{"guid":"8d372bdc-9800-45e9-8a26-6e33c5253e21","nick":"DeBrep","kind":"component","wave":"p9","desc":"Deconstruct a brep into its constituent parts.","in":[["B","Brep","brep","item",0]],"out":[["F","Faces","surface","list"],["E","Edges","curve","list"],["V","Vertices","point","list"]]},
"Surface/Analysis/Area Moments":{"guid":"1eb7b856-ec7d-40b6-a76c-f216a11df37c","nick":"AMoments","kind":"component","wave":"p9","desc":"Solve area properties for breps, meshes and planar closed curves.","in":[["G","Geometry","geometry","item",0]],"out":[["A","Area","number","item"],["C","Centroid","point","item"],["I","Inertia","vector","item"],["S","Secondary","vector","item"],["G","Gyration","vector","item"]]},
"Surface/Analysis/Volume Moments":{"guid":"2e685fd9-7b8f-461b-b330-44857b099937","nick":"VMoments","kind":"component","wave":"p9","desc":"Solve volume properties for closed breps and meshes.","in":[["G","Geometry","geometry","item",0]],"out":[["V","Volume","number","item"],["C","Centroid","point","item"],["I","Inertia","vector","item"],["S","Secondary","vector","item"],["G","Gyration","vector","item"]]},
"Surface/Analysis/Brep Closest Point":{"guid":"4beead95-8aa2-4613-8bb9-24758a0f5c4c","nick":"Brep CP","kind":"component","wave":"p9","desc":"Find the closest point on a brep","in":[["P","Point","point","item",0],["B","Brep","brep","item",0]],"out":[["P","Point","point","item"],["N","Normal","vector","item"],["D","Distance","number","item"]]},
"Surface/Analysis/Point In Brep":{"guid":"e03561f8-0e66-41d3-afde-62049f152443","nick":"BrepInc","kind":"component","wave":"p9","desc":"Test whether a point is inside a closed brep","in":[["B","Brep","brep","item",0],["P","Point","point","item",0],["S","Strict","boolean","item",0,false]],"out":[["I","Inside","boolean","item"]]},
"Surface/Analysis/Point In Breps":{"guid":"859daa86-3ab7-49cb-9eda-f2811c984070","nick":"BrepsInc","kind":"component","wave":"p9","desc":"Test whether a point is inside a collection of closed breps","in":[["B","Brep","brep","list",0],["P","Point","point","item",0],["S","Strict","boolean","item",0,false]],"out":[["I","Inside","boolean","item"],["i","Index","integer","item"]]},
"Surface/Analysis/Shape In Brep":{"guid":"2ba64356-be21-4c12-bbd4-ced54f04c8ef","nick":"ShapeIn","kind":"component","wave":"p9","desc":"Tests whether a shape is inside a brep","in":[["B","Brep","brep","item",0],["S","Shape","geometry","item",0]],"out":[["R","Relation","integer","item"]]},
"Surface/Analysis/Osculating Circles":{"guid":"b799b7c0-76df-4bdb-b3cc-401b1d021aa5","nick":"Osc","kind":"component","wave":"p9","desc":"Calculate the principal osculating circles of a surface at a {uv} coordinate.","in":[["S","Surface","surface","item",0],["uv","Point","point","item",0]],"out":[["P","Point","point","item"],["C1","First circle","curve","item"],["C2","Second circle","curve","item"]]},
"Surface/Analysis/Principal Curvature":{"guid":"404f75ac-5594-4c48-ad8a-7d0f472bbf8a","nick":"Curvature","kind":"component","wave":"p9","desc":"Evaluate the principal curvature of a surface at a {uv} coordinate.","in":[["S","Surface","surface","item",0],["uv","Point","point","item",0]],"out":[["F","Frame","plane","item"],["C¹","Maximum","number","item"],["C²","Minimum","number","item"],["K¹","Max direction","vector","item"],["K²","Min direction","vector","item"]]},
"Surface/Analysis/Surface Curvature":{"guid":"4139f3a3-cf93-4fc0-b5e0-18a3acd0b003","nick":"Curvature","kind":"component","wave":"p9","desc":"Evaluate the surface curvature at a {uv} coordinate.","in":[["S","Surface","surface","item",0],["uv","Point","point","item",0]],"out":[["F","Frame","plane","item"],["G","Gaussian","number","item"],["M","Mean","number","item"]]},
"Surface/Freeform/Control Point Loft":{"guid":"5c270622-ee80-45a4-b07a-bd8ffede92a2","nick":"CPLoft","kind":"component","wave":"p9","desc":"Create a loft through the control points of curves.","in":[["C","Curves","curve","list",0],["D","Degree","integer","item",0,5]],"out":[["S","Surface","surface","item"]]},
"Surface/Freeform/Fragment Patch":{"guid":"cb56b26c-2595-4d03-bdb2-eb2e6aeba82d","nick":"FPatch","kind":"component","wave":"p9","desc":"Create a fragmented patch from a polyline boundary","in":[["B","Boundary","curve","item",0]],"out":[["P","Patch","brep","item"]]},
"Surface/Freeform/Sweep2":{"guid":"75164624-395a-4d24-b60b-6bf91cab0194","nick":"Swp2","kind":"component","wave":"p9","desc":"Create a sweep surface with two rail curves.","in":[["R¹","Rail 1","curve","item",0],["R²","Rail 2","curve","item",0],["S","Sections","curve","list",0],["H","Same Height","boolean","item",0,false]],"out":[["S","Brep","brep","list"]]},
"Surface/Freeform/Rail Revolution":{"guid":"d8d68c35-f869-486d-adf3-69ee3cc2d501","nick":"RailRev","kind":"component","wave":"p9","desc":"Create a surface of revolution using a sweep rail.","in":[["P","Curve","curve","item",0],["R","Rail","curve","item",0],["A","Axis","line","item",0],["S","Scale","boolean","item",0,false]],"out":[["S","Surface","brep","item"]]},
"Surface/Primitive/Plane Through Shape":{"guid":"d8698126-0e91-4ae7-ba05-2490258573ea","nick":"PxS","kind":"component","wave":"p9","desc":"Make a rectangular surface that is larger than a given shape.","in":[["P","Plane","plane","item",0],["S","Shape","geometry","item",0],["I","Inflate","number","item",0,1.0]],"out":[["S","Surface","surface","item"]]},
"Surface/Primitive/Sphere 4Pt":{"guid":"b083c06d-9a71-4f40-b354-1d80bba1e858","nick":"Sph4Pt","kind":"component","wave":"p9","desc":"Create a spherical surface from 4 points.","in":[["P1","Point 1","point","item",0],["P2","Point 2","point","item",0],["P3","Point 3","point","item",0],["P4","Point 4","point","item",0]],"out":[["C","Center","point","item"],["R","Radius","number","item"],["S","Sphere","surface","item"]]},
"Surface/Primitive/Sphere Fit":{"guid":"e7ffb3af-2d77-4804-a260-755308bf8285","nick":"SFit","kind":"component","wave":"p9","desc":"Fit a sphere to a 3D collection of points","in":[["P","Points","point","list",0]],"out":[["C","Center","point","item"],["R","Radius","number","item"],["S","Sphere","surface","item"]]},
"Surface/Util/Brep Join":{"guid":"1addcc85-b04e-46e6-bd4a-6f6c93bf7efd","nick":"Join","kind":"component","wave":"p9","desc":"Join a number of Breps together","in":[["B","Breps","brep","list",0]],"out":[["B","Breps","brep","list"],["C","Closed","boolean","list"]]},
"Surface/Util/Cap Holes":{"guid":"b648d933-ddea-4e75-834c-8f6f3793e311","nick":"Cap","kind":"component","wave":"p9","desc":"Cap all planar holes in a Brep.","in":[["B","Brep","brep","item",0]],"out":[["B","Brep","brep","item"]]},
"Surface/Util/Cap Holes Ex":{"guid":"f6409a9c-3d2a-4b14-9f2c-e3c3f2cb72f8","nick":"CapEx","kind":"component","wave":"p9","desc":"Cap as many holes as possible in a Brep.","in":[["B","Brep","brep","item",0]],"out":[["B","Brep","brep","item"],["C","Caps","integer","item"],["S","Solid","boolean","item"]]},
"Surface/Util/Merge Faces":{"guid":"d6b43673-55dd-4e2f-95c4-6c69a14513a6","nick":"FMerge","kind":"component","wave":"p9","desc":"Merge all adjacent co-planar faces in a brep","in":[["B","Brep","brep","item",0]],"out":[["B","Breps","brep","item"],["N0","Before","integer","item"],["N1","After","integer","item"]]},
"Surface/Util/Offset Surface Loose":{"guid":"e7e43403-f913-4d83-8aff-5b1c7a7f9fbc","nick":"Offset (L)","kind":"component","wave":"p9","desc":"Offset a surface by moving the control points.","in":[["S","Surface","surface","item",0],["D","Distance","number","item",0,0.0],["T","Retrim","boolean","item",0,true]],"out":[["S","Surface","surface","item"]]},
"Surface/Util/Convex Edges":{"guid":"8248da39-0729-4e04-8395-267b3259bc2f","nick":"EdgesCvx","kind":"component","wave":"p9","desc":"Select all convex edges of a brep.","in":[["B","Brep","brep","item",0]],"out":[["Cv","Convex","integer","list"],["Cc","Concave","integer","list"],["Mx","Mixed","integer","list"]]},
"Surface/Util/Edges from Directions":{"guid":"64ff9813-8fe8-4708-ac9f-61b825213e83","nick":"EdgesDir","kind":"component","wave":"p9","desc":"Select brep edges based on their direction.","in":[["B","Brep","brep","item",0],["D","Directions","vector","list",0],["R","Reflex","boolean","item",0,true],["A","Angle","number","item",0,0.0]],"out":[["E","Edges","curve","list"],["I","Indices","integer","list"],["M","Map","text","list"]]},
"Surface/Util/Edges from Faces":{"guid":"71e99dbb-2d79-4f02-a8a6-e87a09d54f47","nick":"EdgesFaces","kind":"component","wave":"p9","desc":"Select brep edges based on face inclusion.","in":[["B","Brep","brep","item",0],["P","Points","point","list",0]],"out":[["E","Edges","curve","list"],["I","Indices","integer","list"]]},
"Surface/Util/Edges from Length":{"guid":"ff187e6a-84bc-4bb9-a572-b39006a0576d","nick":"EdgesLen","kind":"component","wave":"p9","desc":"Select brep edges based on their length.","in":[["B","Brep","brep","item",0],["L-","Minimum","number","item",0,0.0],["L+","Maximum","number","item",0,100.0]],"out":[["E","Edges","curve","list"],["I","Indices","integer","list"]]},
"Surface/Util/Edges from Linearity":{"guid":"e4ff8101-73c9-4802-8c5d-704d8721b909","nick":"EdgesLin","kind":"component","wave":"p9","desc":"Select brep edges based on their linearity.","in":[["B","Brep","brep","item",0],["L-","Minimum","number","item",0,0.0],["L+","Maximum","number","item",0,1.0]],"out":[["E","Edges","curve","list"],["I","Indices","integer","list"]]},
"Surface/Util/Edges from Points":{"guid":"73269f6a-9645-4638-8d5e-88064dd289bd","nick":"EdgesPt","kind":"component","wave":"p9","desc":"Select brep edges based on vertex locations.","in":[["B","Brep","brep","item",0],["P","Points","point","list",0],["V","Valence","integer","item",0,1],["T","Tolerance","number","item",1]],"out":[["E","Edges","curve","list"],["I","Indices","integer","list"],["M","Map","text","list"]]},
"Surface/Freeform/Network Surface":{"guid":"71506fa8-9bf0-432d-b897-b2e0c5ac316c","nick":"NetSurf","kind":"component","wave":"p9","desc":"Create a surface from curve networks","in":[["U","Curves U","curve","list",0],["V","Curves V","curve","list",0],["C","Continuity","integer","item",0,2]],"out":[["S","Surface","surface","item"]]}};
for (const k in LATER) if (!PORTS[k]) PORTS[k] = LATER[k];

/* ---------- B-splines ---------- */
/** The knot span t is in: U[s] <= t < U[s + 1], d <= s < n. */
function spanOf(n, d, U, t) {
  if (t >= U[n]) { let s = n - 1; while (s > d && U[s] >= U[n]) s--; return s; }
  if (t <= U[d]) return d;
  let lo = d, hi = n;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (t < U[m]) hi = m; else lo = m; }
  return lo;
}
/** The d + 1 basis functions at t of span s and their derivatives up to k: out[r][j] (the NURBS Book, A2.3). */
function basis(s, t, d, U, k) {
  const ndu = Array.from({ length: d + 1 }, () => new Float64Array(d + 1)), left = new Float64Array(d + 1), right = new Float64Array(d + 1);
  ndu[0][0] = 1;
  for (let j = 1; j <= d; j++) {
    left[j] = t - U[s + 1 - j]; right[j] = U[s + j] - t;
    let saved = 0;
    for (let r = 0; r < j; r++) { ndu[j][r] = right[r + 1] + left[j - r]; const tmp = ndu[r][j - 1] / ndu[j][r]; ndu[r][j] = saved + right[r + 1] * tmp; saved = left[j - r] * tmp; }
    ndu[j][j] = saved;
  }
  const out = Array.from({ length: k + 1 }, () => new Float64Array(d + 1)), a = [new Float64Array(d + 1), new Float64Array(d + 1)];
  for (let j = 0; j <= d; j++) out[0][j] = ndu[j][d];
  for (let r = 0; r <= d; r++) {
    let s1 = 0, s2 = 1; a[0].fill(0); a[1].fill(0); a[0][0] = 1;
    for (let q = 1; q <= k; q++) {
      let dd = 0;
      const rk = r - q, pk = d - q;
      if (r >= q) { a[s2][0] = a[s1][0] / ndu[pk + 1][rk]; dd = a[s2][0] * ndu[rk][pk]; }
      const j1 = rk >= -1 ? 1 : -rk, j2 = r - 1 <= pk ? q - 1 : d - r;
      for (let j = j1; j <= j2; j++) { a[s2][j] = (a[s1][j] - a[s1][j - 1]) / ndu[pk + 1][rk + j]; dd += a[s2][j] * ndu[rk + j][pk]; }
      if (r <= pk) { a[s2][q] = -a[s1][q - 1] / ndu[pk + 1][r]; dd += a[s2][q] * ndu[r][pk]; }
      out[q][r] = dd; const x = s1; s1 = s2; s2 = x;
    }
  }
  let f = d;
  for (let q = 1; q <= k; q++) { for (let j = 0; j <= d; j++) out[q][j] *= f; f *= d - q; }
  for (let q = d + 1; q <= k; q++) out[q].fill(0);
  return out;
}
const clamped = (n, d) => { const k = new Float64Array(n + d + 1); for (let i = 0; i < k.length; i++) k[i] = Math.min(Math.max(i - d, 0), n - d); return k; };
/** A B-spline surface's point and derivatives at the shares s, t (0-1 of dom): [P, Su, Sv, Suu, Suv, Svv], by the shares. */
function srfAt(f, s, t) {
  const [a, b, c, e] = f.dom, u = a + s * (b - a), v = c + t * (e - c), su = spanOf(f.nu, f.du, f.ku, Math.min(Math.max(u, f.ku[f.du]), f.ku[f.nu])), sv = spanOf(f.nv, f.dv, f.kv, Math.min(Math.max(v, f.kv[f.dv]), f.kv[f.nv]));
  const Nu = basis(su, u, f.du, f.ku, 2), Nv = basis(sv, v, f.dv, f.kv, 2), out = [0, 1, 2, 3, 4, 5].map(() => [0, 0, 0]), ku = b - a, kv = e - c;
  const want = [[0, 0], [1, 0], [0, 1], [2, 0], [1, 1], [0, 2]], scale = [1, ku, kv, ku * ku, ku * kv, kv * kv];
  for (let i = 0; i <= f.du; i++) for (let j = 0; j <= f.dv; j++) {
    const q = 3 * ((su - f.du + i) * f.nv + (sv - f.dv + j)), x = f.cp[q], y = f.cp[q + 1], z = f.cp[q + 2];
    for (let w = 0; w < 6; w++) { const g = Nu[want[w][0]][i] * Nv[want[w][1]][j] * scale[w]; out[w][0] += g * x; out[w][1] += g * y; out[w][2] += g * z; }
  }
  return out;
}
/** Solves A x = rhs for many right-hand sides (columns of 3 numbers): dense, with pivots. A: n by n rows. */
function solve(A, rhs) {
  const n = A.length, M = A.map((r) => Float64Array.from(r)), R = rhs.map((r) => r.slice());
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]]; [R[c], R[p]] = [R[p], R[c]];
    if (Math.abs(M[c][c]) < 1e-14) throw new Error("The points cannot be interpolated");
    for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; if (!f) continue; for (let k = c; k < n; k++) M[r][k] -= f * M[c][k]; for (let k = 0; k < R[r].length; k++) R[r][k] -= f * R[c][k]; }
  }
  for (let c = n - 1; c >= 0; c--) { for (let k = 0; k < R[c].length; k++) { let s = R[c][k]; for (let r = c + 1; r < n; r++) s -= M[c][r] * R[r][k]; R[c][k] = s / M[c][c]; } }
  return R;
}
/** Through points Q (rows of numbers) at parameters ts, degree d, knots by averaging (the NURBS Book, A9.1): control points. */
function interpolate(Q, ts, d) {
  const n = Q.length, U = new Float64Array(n + d + 1);
  for (let i = 0; i <= d; i++) { U[i] = ts[0]; U[n + i] = ts[n - 1]; }
  for (let j = 1; j < n - d; j++) { let s = 0; for (let i = j; i < j + d; i++) s += ts[i]; U[j + d] = s / d; }
  const A = Array.from({ length: n }, () => new Float64Array(n));
  for (let i = 0; i < n; i++) { const s = spanOf(n, d, U, ts[i]), N = basis(s, ts[i], d, U, 0)[0]; for (let j = 0; j <= d; j++) A[i][s - d + j] = N[j]; }
  return { cp: solve(A, Q), knots: U };
}
/** How many samples every span of U and of V needs for the mesh to stay within FINE of the surface: from how much the
    control net bends each way (a curve's sag) and how much its cells twist (a twisted cell sags across its diagonal). */
function density(f) {
  const { cp, nu, nv, du, dv } = f, q = (i, j) => 3 * (i * nv + j);
  const bend = (a, b, c) => Math.hypot(cp[a] - 2 * cp[b] + cp[c], cp[a + 1] - 2 * cp[b + 1] + cp[c + 1], cp[a + 2] - 2 * cp[b + 2] + cp[c + 2]);
  let bu = 0, bv = 0, tw = 0;
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    if (i > 0 && i + 1 < nu) bu = Math.max(bu, bend(q(i - 1, j), q(i, j), q(i + 1, j)));
    if (j > 0 && j + 1 < nv) bv = Math.max(bv, bend(q(i, j - 1), q(i, j), q(i, j + 1)));
    if (i + 1 < nu && j + 1 < nv) { const a = q(i, j), b = q(i + 1, j), c = q(i, j + 1), e = q(i + 1, j + 1); tw = Math.max(tw, Math.hypot(cp[a] - cp[b] - cp[c] + cp[e], cp[a + 1] - cp[b + 1] - cp[c + 1] + cp[e + 1], cp[a + 2] - cp[b + 2] - cp[c + 2] + cp[e + 2])); }
  }
  let ku = du > 1 ? Math.max(4, Math.sqrt(du * (du - 1) * bu / (8 * FINE))) : 1, kv = dv > 1 ? Math.max(4, Math.sqrt(dv * (dv - 1) * bv / (8 * FINE))) : 1;
  const need = du * dv * tw / (4 * FINE);
  if (ku * kv < need) { const s = Math.sqrt(need / (ku * kv)); ku *= s; kv *= s; }
  return [Math.min(64, Math.ceil(ku - 1e-9)), Math.min(64, Math.ceil(kv - 1e-9))];
}
/** The shares (0-1 of dom) a direction is sampled at: every distinct knot in dom, and `per` between. */
function samples(U, d, n, lo, hi, per) {
  const ks = [], out = [];
  for (let i = d; i <= n; i++) if (!ks.length || U[i] > ks[ks.length - 1] + 1e-12) ks.push(U[i]);
  const a = Math.min(lo, hi), b = Math.max(lo, hi), cut = [a];
  for (const k of ks) if (k > a + 1e-12 && k < b - 1e-12) cut.push(k);
  cut.push(b);
  for (let i = 0; i + 1 < cut.length; i++) for (let s = 0; s < per; s++) out.push(cut[i] + (cut[i + 1] - cut[i]) * s / per);
  out.push(b);
  const sh = out.map((x) => (x - lo) / (hi - lo));
  return lo > hi ? sh.reverse() : sh;
}
/** A B-spline surface as a mesh: sampled, with its grid and itself. */
function fromSrf(f, colour = null) {
  const [a, b, c, e] = f.dom, [pu, pv] = density(f), us = samples(f.ku, f.du, f.nu, a, b, pu), vs = samples(f.kv, f.dv, f.nv, c, e, pv);
  const P = new Float32Array(3 * us.length * vs.length);
  us.forEach((s, i) => vs.forEach((t, j) => { const p = srfAt(f, s, t)[0]; P.set(p, 3 * (i * vs.length + j)); }));
  return gridded(P, us.length, vs.length, Float64Array.from(us), Float64Array.from(vs), colour, f);
}
/** A grid of points (3 numbers a vertex, u by u) as a surface. */
function gridded(P, nu, nv, u, v, colour = null, srf = null) {
  const { tri, quad } = MS.gridFaces(nu, nv), m = MS.mesh(P instanceof Float32Array ? P : Float32Array.from(P), tri, colour, quad);
  m.grid = { nu, nv, u: u || shares(nu), v: v || shares(nv) };
  if (srf) m.srf = srf;
  return m;
}
const shares = (n) => Float64Array.from({ length: n }, (_, i) => (n > 1 ? i / (n - 1) : 0));
/** A surface straight between its points both ways: rows[i][j] (i along U at the shares us, j along V at vs). */
function linSrf(rows, us = null, vs = null) {
  const nu = rows.length, nv = rows[0].length, cp = new Float64Array(3 * nu * nv);
  rows.forEach((r, i) => r.forEach((p, j) => { cp[3 * (i * nv + j)] = p[0]; cp[3 * (i * nv + j) + 1] = p[1]; cp[3 * (i * nv + j) + 2] = p[2]; }));
  us = us || shares(nu); vs = vs || shares(nv);
  return { du: 1, dv: 1, nu, nv, ku: Float64Array.from([us[0], ...us, us[nu - 1]]), kv: Float64Array.from([vs[0], ...vs, vs[nv - 1]]), cp, dom: [us[0], us[nu - 1], vs[0], vs[nv - 1]] };
}
const srfOf = (nu, nv, du, dv, cp, ku = null, kv = null) => { ku = ku || clamped(nu, du); kv = kv || clamped(nv, dv); return { du, dv, nu, nv, ku, kv, cp: Float64Array.from(cp), dom: [ku[du], ku[nu], kv[dv], kv[nv]] }; };

/** A B-spline surface from its control points (u by u) as the engine's surface: { pts, nu, deg: [du, dv] } (tests, Surface From Points). */
export function bsplineSurface(pts, nu, du, dv) { const nv = pts.length / nu, cp = new Float64Array(3 * pts.length); pts.forEach((p, k) => cp.set([p[0], p[1], p[2]], 3 * k)); return fromSrf(srfOf(nu, nv, Math.min(du, nu - 1), Math.min(dv, nv - 1), cp)); }
/** A surface's point at shares s, t (0-1 both ways). */
export const pointAt = (m, s, t) => at(uvOf(m), s, t)[0];
/** A surface's point and derivatives at shares s, t: [P, Su, Sv, Suu, Suv, Svv]. */
export const derivsAt = (m, s, t) => at(uvOf(m), s, t);

/* ---------- reading a surface ---------- */
const pt = (c, i) => [c.P[3 * i], c.P[3 * i + 1], c.P[3 * i + 2]];
const curve = (c) => { if (!(c instanceof Paths) || c.points < 2) throw new Error("A curve of two points or more is needed"); return c; };
const vtx = (m, i) => [m.P[3 * i], m.P[3 * i + 1], m.P[3 * i + 2]];
/** A surface input: a mesh, or the region of a closed flat curve. */
function asMesh(g) {
  if (MS.isMesh(g)) return g;
  if (g instanceof Paths) { const r = regions([g]); if (r.meshes.length) return r.meshes[0]; }
  throw new Error("A surface is needed (a mesh, or a closed flat curve)");
}
/** A surface that has U and V: a grid, or a flat mesh read as the rectangle around it in its plane (as Rhino's plane under a trimmed region). */
function uvOf(g) {
  const m = asMesh(g);
  if (m.grid) return m;
  const pl = flatPlane(m);
  if (!pl) throw new Error("This mesh has no U and V (a surface made by a Surface node has them)");
  const [x0, x1, y0, y1] = extent(m.P, pl), o = O(pl), x = X(pl), y = Y(pl), P = [];
  for (const a of [x0, x1]) for (const b of [y0, y1]) P.push(...add(add(o, mul(x, a)), mul(y, b)));
  const out = gridded(Float32Array.from(P), 2, 2);
  out.srf = srfOf(2, 2, 1, 1, P);
  return out;
}
/** The plane a mesh lies in (x along its first edge), or null when it is not flat. */
function flatPlane(m) {
  if (!m.tri.length) return null;
  const N = MS.triNormals(m), n = [0, 0, 0];
  for (let k = 0; k < N.length; k += 3) { n[0] += N[k]; n[1] += N[k + 1]; n[2] += N[k + 2]; }
  if (!(len(n) > 0)) return null;
  const z = unit(n), a = vtx(m, m.tri[0]);
  let size = 0;
  for (let j = 0; j < m.P.length / 3; j++) { const d = sub(vtx(m, j), a); size = Math.max(size, len(d)); if (Math.abs(dot(d, z)) > 1e-6 * Math.max(1, size)) return null; }
  const ax = Math.abs(z[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1], x = unit(sub(ax, mul(z, dot(ax, z))));
  const c = MS.area(m).centre || a;
  return plane(c, Math.abs(z[2]) > 0.9 ? [1, 0, 0] : x, cross(z, Math.abs(z[2]) > 0.9 ? [1, 0, 0] : x));
}
const extent = (P, pl) => { const o = O(pl), x = X(pl), y = Y(pl), r = [Infinity, -Infinity, Infinity, -Infinity]; for (let j = 0; j < P.length; j += 3) { const d = [P[j] - o[0], P[j + 1] - o[1], P[j + 2] - o[2]], a = dot(d, x), b = dot(d, y); r[0] = Math.min(r[0], a); r[1] = Math.max(r[1], a); r[2] = Math.min(r[2], b); r[3] = Math.max(r[3], b); } return r; };
/** The row (or column) a share falls in, and how far into it: [i, f]. */
function cell(ps, t) {
  const n = ps.length;
  if (n < 2) return [0, 0];
  let lo = 0, hi = n - 1;
  if (t <= ps[0]) lo = 0; else if (t >= ps[n - 1]) lo = n - 2; else while (hi - lo > 1) { const m = (lo + hi) >> 1; if (t < ps[m]) hi = m; else lo = m; }
  lo = Math.min(lo, n - 2);
  return [lo, (t - ps[lo]) / (ps[lo + 1] - ps[lo] || 1)];
}
/** A surface's point and derivatives at shares s, t: [P, Su, Sv, Suu, Suv, Svv]. A grid without its B-spline: straight between rows, bent by its neighbours. */
function at(m, s, t) {
  if (m.srf) return srfAt(m.srf, s, t);
  const { nu, nv, u, v } = m.grid, [i, a] = cell(u, s), [j, b] = cell(v, t), q = (i_, j_) => vtx(m, Math.min(Math.max(i_, 0), nu - 1) * nv + Math.min(Math.max(j_, 0), nv - 1));
  const p00 = q(i, j), p10 = q(i + 1, j), p01 = q(i, j + 1), p11 = q(i + 1, j + 1), hu = u[i + 1] - u[i] || 1, hv = v[j + 1] - v[j] || 1;
  const P = [0, 1, 2].map((k) => (1 - a) * (1 - b) * p00[k] + a * (1 - b) * p10[k] + (1 - a) * b * p01[k] + a * b * p11[k]);
  const Su = [0, 1, 2].map((k) => ((1 - b) * (p10[k] - p00[k]) + b * (p11[k] - p01[k])) / hu), Sv = [0, 1, 2].map((k) => ((1 - a) * (p01[k] - p00[k]) + a * (p11[k] - p10[k])) / hv);
  const Suv = [0, 1, 2].map((k) => (p11[k] - p10[k] - p01[k] + p00[k]) / (hu * hv));
  const second = (i0, j0, di, dj, h0, h1) => { const pa = q(i0 - di, j0 - dj), pb = q(i0, j0), pc = q(i0 + di, j0 + dj); return [0, 1, 2].map((k) => 2 * ((pc[k] - pb[k]) / h1 - (pb[k] - pa[k]) / h0) / (h0 + h1)); };
  const ic = Math.min(Math.max(Math.round(i + a), 1), nu - 2), jc = Math.min(Math.max(Math.round(j + b), 1), nv - 2);
  const Suu = nu > 2 ? second(ic, Math.round(j + b), 1, 0, u[ic] - u[ic - 1], u[ic + 1] - u[ic]) : [0, 0, 0], Svv = nv > 2 ? second(Math.round(i + a), jc, 0, 1, v[jc] - v[jc - 1], v[jc + 1] - v[jc]) : [0, 0, 0];
  return [P, Su, Sv, Suu, Suv, Svv];
}
const normalAt = (d) => unit(cross(d[1], d[2]));
const frameAt = (d) => { const n = normalAt(d), x = unit(d[1]); return plane(d[0], x, unit(cross(n, x))); };
/** Curvature at shares s, t, as Rhino's: k1 the principal curvature larger in size, k2 the other (positive where the
    surface bends towards its normal), d1 its direction, d2 = normal x d1; K Gaussian, H mean. */
function curvature(d) {
  const [, Su, Sv, Suu, Suv, Svv] = d, n = normalAt(d), E_ = dot(Su, Su), F = dot(Su, Sv), G = dot(Sv, Sv), L = dot(Suu, n), M = dot(Suv, n), N = dot(Svv, n), det = E_ * G - F * F;
  const K = (L * N - M * M) / det, H = (E_ * N - 2 * F * M + G * L) / (2 * det), r = Math.sqrt(Math.max(0, H * H - K)), k1 = H >= 0 ? H + r : H - r, k2 = H >= 0 ? H - r : H + r;
  const a = L - k1 * E_, b = M - k1 * F, e = N - k1 * G;              // (L - k E) du + (M - k F) dv = 0 and (M - k F) du + (N - k G) dv = 0: the larger row
  let du, dv;
  if (Math.hypot(a, b) >= Math.hypot(b, e)) { du = -b; dv = a; } else { du = -e; dv = b; }
  if (!(Math.abs(du) + Math.abs(dv) > 1e-14 * (Math.abs(L) + Math.abs(N) + Math.abs(M) + 1e-300))) { du = 1; dv = 0; }
  let d1 = unit(add(mul(Su, du), mul(Sv, dv))), d2 = cross(n, d1);
  if (dot(d1, Su) > 0) d1 = mul(d1, -1);                              // as Rhino's: both directions point back along U
  if (dot(d2, Su) > 0) d2 = mul(d2, -1);
  return { k1, k2, K, H, d1, d2, n };
}

/* ---------- Freeform ---------- */
const UP = (n) => Math.min(3, n - 1);
gh("Surface/Freeform/Surface From Points", { form: E, out: { S: MESH }, run: ([ps, nu, thru]) => {
  const n = ps.length;
  if (!(nu >= 2) || n % nu || n / nu < 2) throw new Error("The point count is not a multiple of the U count");
  const nv = n / nu, du = UP(nu), dv = UP(nv), cp = new Float64Array(3 * n);
  for (let k = 0; k < n; k++) cp.set([ps[k][0], ps[k][1], ps[k][2]], 3 * k);
  if (!thru) return [fromSrf(srfOf(nu, nv, du, dv, cp))];
  const chord = (rows, cols, at_) => {                                // the parameters a direction is interpolated at: the distances along its rows, averaged
    const t = new Float64Array(rows);
    for (let j = 0; j < cols; j++) { let L = 0; for (let i = 1; i < rows; i++) { L += len(sub(at_(i, j), at_(i - 1, j))); t[i] += L / cols; } }
    return Array.from(t);
  };
  const P = (i, j) => [cp[3 * (i * nv + j)], cp[3 * (i * nv + j) + 1], cp[3 * (i * nv + j) + 2]];
  const tu = chord(nu, nv, P), tv = chord(nv, nu, (j, i) => P(i, j)), A = new Float64Array(3 * n);
  let ku = null, kv = null;
  for (let j = 0; j < nv; j++) { const r = interpolate(Array.from({ length: nu }, (_, i) => P(i, j)), tu, du); ku = r.knots; r.cp.forEach((q, i) => A.set(q, 3 * (i * nv + j))); }
  const B = new Float64Array(3 * n);
  for (let i = 0; i < nu; i++) { const r = interpolate(Array.from({ length: nv }, (_, j) => [A[3 * (i * nv + j)], A[3 * (i * nv + j) + 1], A[3 * (i * nv + j) + 2]]), tv, dv); kv = r.knots; r.cp.forEach((q, j) => B.set(q, 3 * (i * nv + j))); }
  return [fromSrf(srfOf(nu, nv, du, dv, B, ku, kv))];
} });
/** Curves of one point count (polylines): their points as rows of a net (curve j, point i). Others are first resampled at all their corners' shares. */
function sections(cs) {
  const all = Array.from(cs).map(curve);
  if (all.every((c) => c.points === all[0].points)) return all.map((c) => Array.from({ length: c.points }, (_, i) => pt(c, i)));
  const us = [...new Set(all.flatMap((c) => Array.from({ length: c.points }, (_, i) => Math.round(i / (c.points - 1) * 1e9) / 1e9)))].sort((a, b) => a - b);
  return all.map((c) => us.map((u) => { const n = c.points - 1, t = u * n, i = Math.min(Math.floor(t + 1e-12), n - 1), f = t - i, a = pt(c, i), b = pt(c, i + 1); return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]; }));
}
/** A net (rows[j] the j-th section's points) as a surface: U along the sections (straight between points), V across, degree dv. */
function netSurface(rows, dv, kv = null) {
  const nv = rows.length, nu = rows[0].length, cp = new Float64Array(3 * nu * nv);
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) cp.set(rows[j][i], 3 * (i * nv + j));
  const ku = new Float64Array(nu + 2); ku[0] = 0; for (let i = 0; i < nu; i++) ku[i + 1] = i; ku[nu + 1] = nu - 1;
  return srfOf(nu, nv, 1, dv, cp, ku, kv);
}
gh("Surface/Freeform/Control Point Loft", { form: E, out: { S: MESH }, run: ([cs, d], node) => {
  const rows = sections(cs);
  if (rows.length < 2) throw new Error("Control Point Loft needs two curves or more");
  if (d < 2) note(node, "Degree must be at least 2.");
  else if (d > rows.length - 1) note(node, "Degree may not exceed the curve count - 1");
  return [fromSrf(netSurface(rows, Math.min(Math.max(d, 2), rows.length - 1)))];
} });
function note(node, text) { if (node && node.status !== "error") { node.status = "warning"; node.message = text; } }
/* Loft Options: an options value; Loft reads its Type (0 normal, 1 loose, 2 tight, 3 straight, 5 uniform) and Closed. */
gh("Surface/Freeform/Loft Options", { form: E, out: { O: ANY }, run: ([closed, adjust, rebuild, refit, type]) => [{ kind: "loft", closed: !!closed, adjust: !!adjust, rebuild, refit, type }] });
/** A surface across sections: cps[k][i] (k across, U, degree du, knots ku; i along the sections, V, straight between
    their points). */
function acrossSrf(cps, du, ku, dom) {
  const nu = cps.length, nv = cps[0].length, cp = new Float64Array(3 * nu * nv), vs = shares(nv);
  cps.forEach((r, k) => r.forEach((p, i) => { cp[3 * (k * nv + i)] = p[0]; cp[3 * (k * nv + i) + 1] = p[1]; cp[3 * (k * nv + i) + 2] = p[2]; }));
  return { du, dv: 1, nu, nv, ku: Float64Array.from(ku), kv: Float64Array.from([0, ...vs, 1]), cp, dom: [dom[0], dom[1], 0, 1] };
}
/** A periodic cubic's knots: the parameters ts (n + 1 of them, the last closing the ring) carried round three spans each way. */
const ringKnots = (ts) => { const n = ts.length - 1, T = ts[n] - ts[0], at_ = (m) => (m < 0 ? ts[n + m] - T : m > n ? ts[m - n] + T : ts[m]); return Array.from({ length: n + 7 }, (_, k) => at_(k - 3)); };
/* Rhino's smooth lofts, U across the sections (rows[j]: the j-th section's points), V along them, as learnt from its
   answers: the sections are spaced by the largest distance between their points (Normal), its square root (Tight) or
   evenly (Uniform), a cubic through them with a knot at every section. Open: its second control point is the first
   section plus a (2nd - 1st) + b (3rd - 2nd), a = (2r + 1) / 3 (r + 1), b = -r^2 / 3 (r + 1), r the ratio of the first two
   gaps (root mean square distances): the slope of a parabola through the first three sections; the same at the end.
   Closed: periodic through the sections. Loose: the sections are the control points (closed: of a periodic cubic). */
function smoothLoft(rows, type, shut) {
  const n = rows.length, far = (a, b) => Math.max(...a.map((p, i) => len(sub(p, b[i])))), rms = (a, b) => Math.sqrt(a.reduce((s, p, i) => s + dot(sub(p, b[i]), sub(p, b[i])), 0) / a.length);
  const step = (a, b) => (type === 5 || type === 1 ? 1 : type === 2 ? Math.sqrt(far(a, b)) : far(a, b)), ts = [0];
  for (let j = 1; j < n + (shut ? 1 : 0); j++) ts.push(ts[j - 1] + step(rows[j - 1], rows[j % n]));
  const nv = rows[0].length, solveRows = (A, R) => solve(A, R).map((r) => Array.from({ length: nv }, (_, i) => r.slice(3 * i, 3 * i + 3)));
  const flat = (row) => row.flatMap((p) => p);
  if (shut) {
    const U = ringKnots(ts);
    if (type === 1) return acrossSrf(Array.from({ length: n + 3 }, (_, k) => rows[(k + n - 1) % n]), 3, U, [ts[0], ts[n]]);
    const A = Array.from({ length: n }, () => new Float64Array(n));
    for (let i = 0; i < n; i++) { const s = spanOf(n + 3, 3, U, ts[i]), N = basis(s, ts[i], 3, U, 0)[0]; for (let q = 0; q <= 3; q++) A[i][(s - 3 + q) % n] += N[q]; }
    const X = solveRows(A, rows.map(flat));
    return acrossSrf(Array.from({ length: n + 3 }, (_, k) => X[k % n]), 3, U, [ts[0], ts[n]]);
  }
  const d = UP(n);
  if (type === 1 || n < 3) { const k = clamped(n, d); return acrossSrf(rows, d, k, [k[d], k[n]]); }
  const m = n + 2, U = Float64Array.from([ts[0], ts[0], ts[0], ...ts, ts[n - 1], ts[n - 1], ts[n - 1]]), A = Array.from({ length: m }, () => new Float64Array(m)), R = [];
  const end = (q0, q1, q2) => { const r = rms(q0, q1) / rms(q1, q2), a = (2 * r + 1) / (3 * (r + 1)), b = -r * r / (3 * (r + 1)); return flat(q0.map((p, i) => add(add(p, mul(sub(q1[i], p), a)), mul(sub(q2[i], q1[i]), b)))); };
  A[0][0] = 1; R.push(flat(rows[0]));
  A[1][1] = 1; R.push(end(rows[0], rows[1], rows[2]));
  for (let i = 1; i < n - 1; i++) { const s = spanOf(m, 3, U, ts[i]), N = basis(s, ts[i], 3, U, 0)[0]; for (let q = 0; q <= 3; q++) A[i + 1][s - 3 + q] = N[q]; R.push(flat(rows[i])); }
  A[n][n] = 1; R.push(end(rows[n - 1], rows[n - 2], rows[n - 3]));
  A[n + 1][n + 1] = 1; R.push(flat(rows[n - 1]));
  return acrossSrf(solveRows(A, R), 3, U, [ts[0], ts[n - 1]]);
}
gh("Surface/Freeform/Loft", { form: E, out: { L: MESH }, in: { O: { type: "data", optional: true } }, run: ([cs, o], node) => {
  const all = Array.from(cs).map(curve), type = o && o.kind === "loft" ? o.type : 0, shut = !!(o && o.closed);
  if (all.length < 2) throw new Error("Loft needs two curves or more");
  if (type === 4) throw new Error("Developable is no longer a valid loft type.");
  if (type === 3 || all.length === 2 || (shut && all.length < 3)) {   // straight from each curve to the next (U across)
    const parts = all.slice(1).map((c, i) => ruled(all[i], c, true));
    if (shut && all.length > 2) parts.push(ruled(all[all.length - 1], all[0], true));
    return [parts.length === 1 ? parts[0] : MS.welded(MS.merge(parts))];
  }
  return [fromSrf(smoothLoft(sections(all), type, shut))];
} });
/** The shares (0-1) of all the corners of some polylines (a polyline's parameter goes evenly from point to point). */
const cornerShares = (cs) => [...new Set(cs.flatMap((c) => Array.from({ length: c.points }, (_, i) => Math.round(i / (c.points - 1) * 1e9) / 1e9)))].sort((x, y) => x - y);
const atU = (c, u) => { const n = c.points - 1, t = u * n, i = Math.min(Math.floor(t + 1e-12), n - 1), f = t - i, p = pt(c, i), q = pt(c, i + 1); return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, p[2] + (q[2] - p[2]) * f]; };
/** Straight lines between two polylines, each at its share of the other. across: U from a to b, V along them (Edge Surface); else U along, V across (Loft). */
function ruled(a, b, across = false) {
  const us = cornerShares([a, b]);
  return fromSrf(across ? linSrf([us.map((u) => atU(a, u)), us.map((u) => atU(b, u))], [0, 1], us) : linSrf(us.map((u) => [atU(a, u), atU(b, u)]), us, [0, 1]));
}
gh("Surface/Freeform/Edge Surface", { form: E, out: { S: MESH }, run: ([a, b, c, d]) => {
  const cs = [a, b, c, d].filter((x) => x !== undefined && x !== null).map(curve);
  if (cs.length === 2) return [ruled(cs[0], cs[1], true)];
  if (cs.length < 2) throw new Error("Edge Surface needs two curves or more");
  const p = (x) => Array.from({ length: x.points }, (_, i) => pt(x, i));
  let [A, B, C, D] = cs.map(p);                                       // a loop: each edge starts where the one before ends
  const near = (x, y) => len(sub(x, y)) < 1e-6 * Math.max(1, len(x)), end = (q) => q[q.length - 1];
  if (!near(end(A), B[0]) && near(end(A), end(B))) B = B.reverse();
  if (!near(end(A), B[0]) && (near(A[0], B[0]) || near(A[0], end(B)))) { A = A.reverse(); if (!near(end(A), B[0])) B = B.reverse(); }
  if (!near(end(B), C[0])) C = C.reverse();
  if (!D) [A, B, C, D] = [C, A, B, [end(B), C[0]]];                    // three edges (as Rhino): the third first, the fourth a point where the second ends
  else if (!near(end(C), D[0])) D = D.reverse();
  /* Coons: r from A (r = 0) to C, s along A; S(0, s) = A(s), S(1, s) = C(1 - s), S(r, 1) = B(r), S(r, 0) = D(1 - r). Straight
     edges blend straight, so it is straight between the edges' corners both ways: exact on the grid of their shares. */
  const along = (q, s) => { const n = q.length - 1, t = s * n, i = Math.min(Math.floor(t + 1e-12), n - 1), f = t - i; return add(q[i], mul(sub(q[i + 1], q[i]), f)); };
  const sh = (q, flip) => q.map((_, i) => (flip ? 1 - i / (q.length - 1) : i / (q.length - 1))), uniq = (xs) => [...new Set(xs.map((x) => Math.round(x * 1e9) / 1e9))].sort((x, y) => x - y);
  const ss = uniq([...sh(A), ...sh(C, true)]), rs = uniq([...sh(B), ...sh(D, true)]), a0 = A[0], a1 = end(A), c0 = C[0], c1 = end(C);
  const rows = rs.map((r) => ss.map((s) => {
    const pa = along(A, s), pc = along(C, 1 - s), pb = along(B, r), pd = along(D, 1 - r);
    return [0, 1, 2].map((k) => (1 - r) * pa[k] + r * pc[k] + (1 - s) * pd[k] + s * pb[k] - ((1 - r) * (1 - s) * a0[k] + (1 - r) * s * a1[k] + r * s * c0[k] + r * (1 - s) * c1[k]));
  }));
  return [fromSrf(linSrf(rows, rs, ss))];
} });
/** The plane at the start of a line, its z along it, its x across the world's z (as Grasshopper orients Extrude Linear's axis). */
function axisPlane(a, b) {
  const z = unit(sub(b, a));
  let x = cross([0, 0, 1], z);
  if (len(x) < 1e-9) { const ax = Math.abs(z[0]), ay = Math.abs(z[1]), az = Math.abs(z[2]); x = az > ax && ay <= ax ? [z[2], 0, -z[0]] : ay > ax ? [0, z[2], -z[1]] : [-z[1], z[0], 0]; if (az >= ax && az >= ay) x = [z[2], 0, -z[0]]; }
  x = unit(x);
  return plane(a, x, cross(z, x));
}
const orient = (p, from, to) => { const d = sub(p, O(from)), u = dot(d, X(from)), v = dot(d, Y(from)), w = dot(d, Z(from)); return add(add(add(O(to), mul(X(to), u)), mul(Y(to), v)), mul(Z(to), w)); };
gh("Surface/Freeform/Extrude Linear", { form: E, in: { P: { type: "curve" } }, out: { E: MESH }, run: ([p, po, ax, ao]) => {
  curve(p); curve(ax);
  const a = pt(ax, 0), b = pt(ax, ax.points - 1), to = ao || axisPlane(a, b), dir = sub(b, a);
  const row = Array.from({ length: p.points }, (_, i) => orient(pt(p, i), po, to));      // U along the axis, V along the profile
  return [fromSrf(linSrf([row, row.map((q) => add(q, dir))]))];
} });
/** A profile turned about an axis (o, unit k) from angle a0 to a1: U the angle, V along the profile. */
function revolve(prof, o, k, a0, a1, scale = null) {
  let r = 0;
  for (const q of prof) { const d = sub(q, o); r = Math.max(r, len(sub(d, mul(k, dot(d, k))))); }
  const sweep = a1 - a0, full = Math.abs(Math.abs(sweep) - 2 * Math.PI) < 1e-9;
  let n = Math.max(arcSteps(Math.max(r, FINE), sweep), full ? 4 : 1);
  if (full) n = 4 * Math.ceil(n / 4);
  const rows = [];
  for (let i = 0; i <= n; i++) { const a = a0 + sweep * i / n; rows.push(full && i === n ? rows[0] : prof.map((q) => add(o, turn(sub(q, o), k, a)))); }      // a full turn ends on its first row: closed
  const nu = n + 1, nv = prof.length, P = new Float32Array(3 * nu * nv);
  rows.forEach((row, i) => row.forEach((q, j) => P.set(q, 3 * (i * nv + j))));
  return gridded(P, nu, nv, shares(nu), shares(nv));
}
gh("Surface/Freeform/Revolution", { form: E, in: { A: { type: "curve" } }, out: { S: MESH }, run: ([p, ax, dom]) => {
  curve(p); curve(ax);
  const o = pt(ax, 0), k = unit(sub(pt(ax, ax.points - 1), o));
  return [revolve(Array.from({ length: p.points }, (_, i) => pt(p, i)), o, k, dom[0], dom[1])];
} });
gh("Surface/Freeform/Rail Revolution", { form: E, in: { A: { type: "curve" } }, out: { S: MESH }, run: ([p, rail, ax]) => {      // the profile turned to every rail point and widened to its distance from the axis
  curve(p); curve(rail); curve(ax);
  const o = pt(ax, 0), k = unit(sub(pt(ax, ax.points - 1), o)), flat = (q) => { const d = sub(q, o); return sub(d, mul(k, dot(d, k))); };
  const w0 = flat(pt(rail, 0)), r0 = len(w0);
  if (!(r0 > 0)) throw new Error("The rail starts on the axis");
  const prof = Array.from({ length: p.points }, (_, i) => pt(p, i)), e0 = mul(w0, 1 / r0), f0 = cross(k, e0);
  const rows = Array.from({ length: rail.points }, (_, i) => {
    const w = flat(pt(rail, i)), s = len(w) / r0, e = unit(w), f = cross(k, e);
    return prof.map((q) => { const d = sub(q, o), h = dot(d, k), x = dot(d, e0), y = dot(d, f0); return add(add(add(o, mul(k, h)), mul(e, x * s)), mul(f, y * s)); });
  });
  const nu = rows.length, nv = prof.length, P = new Float32Array(3 * nu * nv);
  rows.forEach((row, i) => row.forEach((q, j) => P.set(q, 3 * (i * nv + j))));
  return [gridded(P, nu, nv)];
} });
gh("Surface/Freeform/Sweep2", { form: E, out: { S: MESH }, run: ([r1, r2, ss, same]) => {      // the section carried from rail to rail: turned and scaled to the gap (Same Height: only widened)
  curve(r1); curve(r2);
  const sec = Array.from(ss).map(curve)[0];
  if (!sec) throw new Error("A section is needed");
  const us = cornerShares([r1, r2]);
  const tan =(u) => { const a = sub(atU(r1, Math.min(u + 1e-6, 1)), atU(r1, Math.max(u - 1e-6, 0))), b = sub(atU(r2, Math.min(u + 1e-6, 1)), atU(r2, Math.max(u - 1e-6, 0))); return unit(add(unit(a), unit(b))); };
  const frame = (u) => { const a = atU(r1, u), b = atU(r2, u), g = sub(b, a), e = unit(g), t = unit(sub(tan(u), mul(e, dot(tan(u), e)))); return { a, w: len(g), e, t, up: cross(t, e) }; };
  const S0 = pt(sec, 0), S1 = pt(sec, sec.points - 1), f0 = frame(0), e0 = unit(sub(S1, S0)), w0 = len(sub(S1, S0)), up0 = unit(sub(f0.up, mul(e0, dot(f0.up, e0)))), t0 = cross(e0, up0);
  const loc = Array.from({ length: sec.points }, (_, i) => { const d = sub(pt(sec, i), S0); return [dot(d, e0), dot(d, up0), dot(d, t0)]; });
  const rows = us.map((u) => { const f = frame(u), k = f.w / w0, kh = same ? 1 : k; return loc.map(([x, y, z]) => add(add(add(f.a, mul(f.e, x * k)), mul(f.up, y * kh)), mul(f.t, z * k))); });
  return [[fromSrf(linSrf(rows, us))]];
} });
gh("Surface/Freeform/Fragment Patch", { form: E, out: { P: MESH }, run: ([b]) => {      // a flat outline: its region; one that is not flat: triangles across it
  curve(b);
  const r = regions([b]);
  if (r.meshes.length) return [r.meshes[0]];
  const n = b.points - (len(sub(pt(b, 0), pt(b, b.points - 1))) < 1e-9 ? 1 : 0), c = [0, 0, 0];
  for (let i = 0; i < n; i++) { const q = pt(b, i); c[0] += q[0] / n; c[1] += q[1] / n; c[2] += q[2] / n; }
  let z = [0, 0, 0];
  for (let i = 0; i < n; i++) z = add(z, cross(sub(pt(b, i), c), sub(pt(b, (i + 1) % n), c)));
  z = unit(z);
  const x = unit(sub(sub(pt(b, 0), c), mul(z, dot(sub(pt(b, 0), c), z)))), y = cross(z, x), xy = [];
  for (let i = 0; i < n; i++) { const d = sub(pt(b, i), c); xy.push(dot(d, x), dot(d, y)); }
  const tri = MS.fill(xy, [Array.from({ length: n }, (_, i) => i)]);
  return [MS.mesh(b.P.slice(0, 3 * n), Uint32Array.from(tri))];
} });
/* Pipe Variable: a radius at every given parameter (the rail's own: a polyline's run 0, 1, 2 at its points), between them
   radiusFn. At least SIDES sides, more for a thick pipe. */
gh("Surface/Freeform/Pipe Variable", { form: E, out: { P: MESH }, run: ([c, ts, rs, caps]) => {
  curve(c);
  if (!ts.length || ts.length !== rs.length) throw new Error("A radius is needed for every parameter");
  const st = Array.from(ts, (t, k) => [t, rs[k]]).sort((a, b) => a[0] - b[0]), radius = radiusFn(st), n = c.points - 1, per = 32, P = [], R = [];
  const reach = (i) => { if (i <= 0 || i >= n) return 0; const a = unit(sub(pt(c, i), pt(c, i - 1))), b = unit(sub(pt(c, i + 1), pt(c, i))), h = len(add(a, b)); return h > 1e-9 ? len(sub(b, a)) / h : 0; };   // tan of half the turn at point i
  for (let i = 0; i < n; i++) {                                       // no ring nearer a corner than its mitre reaches (the tube would fold)
    const a = pt(c, i), b = pt(c, i + 1), L = len(sub(b, a)), r0 = reach(i), r1 = reach(i + 1);
    for (let s = 0; s < (i + 1 < n ? per : per + 1); s++) { const t = i + s / per, r = radius(t); if (s > 0 && s < per && (s / per * L < r * r0 || (1 - s / per) * L < r * r1)) continue; P.push(...add(a, mul(sub(b, a), s / per))); R.push(r); }
  }
  const big = Math.max(...R.map(Math.abs)), sides = Math.max(SIDES, 4 * Math.ceil(arcSteps(4 * Math.max(big, FINE), 2 * Math.PI) / 4));
  return [[tube(Float32Array.from(P), 0, R.length, Float64Array.from(R), sides, caps, null)]];
} });
/** The radius along the rail: from each given radius to the next, a cubic flat at both (3u^2 - 2u^3, as Rhino's areas
    show to 1e-8); the first and last held before and after. */
function radiusFn(st) {
  const K = st.length;
  return (t) => {
    if (K === 1 || t <= st[0][0]) return st[0][1];
    if (t >= st[K - 1][0]) return st[K - 1][1];
    let k = 0; while (k < K - 2 && t > st[k + 1][0]) k++;
    const h = st[k + 1][0] - st[k][0], u = h > 0 ? (t - st[k][0]) / h : 1;
    return st[k][1] + (st[k + 1][1] - st[k][1]) * u * u * (3 - 2 * u);
  };
}

/* ---------- Primitive ---------- */
gh("Surface/Primitive/Plane Through Shape", { form: E, in: { S: ANY }, out: { S: MESH }, run: ([pl, g, inf]) => {      // the rectangle around the shape in the plane, grown by Inflate
  const P = g instanceof Paths ? g.P : MS.isMesh(g) ? g.P : g && g.length === 3 ? g : null;
  if (!P) throw new Error("A curve, a mesh or a point is needed");
  const [x0, x1, y0, y1] = extent(P, pl), o = O(pl), x = X(pl), y = Y(pl), cs = [];
  for (const a of [x0 - inf, x1 + inf]) for (const b of [y0 - inf, y1 + inf]) cs.push(...add(add(o, mul(x, a)), mul(y, b)));
  const m = gridded(Float32Array.from(cs), 2, 2);
  m.srf = srfOf(2, 2, 1, 1, cs);
  return [m];
} });
/** A sphere as a grid: U round the plane's z from its x, V from the south pole to the north; within a quarter of FINE
    (a sphere's area and volume come out within 0.1 %), closed: the seam and the poles are one place. */
export function sphereGrid(pl, r) {
  const nu = 4 * Math.ceil(Math.max(arcSteps(4 * Math.max(r, FINE), 2 * Math.PI), 2 * SIDES) / 4), nv = nu / 2, o = O(pl), x = X(pl), y = Y(pl), z = Z(pl), P = new Float32Array(3 * (nu + 1) * (nv + 1));
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
    const a = 2 * Math.PI * (i % nu) / nu, b = -Math.PI / 2 + Math.PI * j / nv, c = j === 0 || j === nv ? 0 : r * Math.cos(b), q = add(add(add(o, mul(x, c * Math.cos(a))), mul(y, c * Math.sin(a))), mul(z, j === 0 ? -r : j === nv ? r : r * Math.sin(b)));
    P.set(q, 3 * (i * (nv + 1) + j));
  }
  return gridded(P, nu + 1, nv + 1);
}
const XY = [0, 0, 0, 1, 0, 0, 0, 1, 0], at3 = (c) => [c[0], c[1], c[2], 1, 0, 0, 0, 1, 0];
gh("Surface/Primitive/Quad Sphere", { form: E, out: { S: MESH }, run: ([pl, r]) => [sphereGrid(pl, r)] });
gh("Surface/Primitive/Sphere 4Pt", { form: E, out: { S: MESH }, run: ([a, b, c, d]) => {
  const rows = [b, c, d].map((q) => [2 * (q[0] - a[0]), 2 * (q[1] - a[1]), 2 * (q[2] - a[2])]), rhs = [b, c, d].map((q) => [dot(q, q) - dot(a, a)]);
  let o;
  try { o = solve(rows, rhs).map((r) => r[0]); } catch { o = null; }
  if (!o) {                                                           // four points in one plane: the circle through the first three, as Rhino's
    const ab = sub(b, a), ac = sub(c, a), n = cross(ab, ac), l2 = dot(n, n);
    if (!(l2 > 1e-18)) throw new Error("The points are on one line");
    o = add(a, mul(add(mul(cross(n, ab), dot(ac, ac)), mul(cross(ac, n), dot(ab, ab))), 1 / (2 * l2)));
  }
  const r = len(sub(a, o));
  return [o, r, sphereGrid(at3(o), r)];
} });
gh("Surface/Primitive/Sphere Fit", { form: E, out: { S: MESH }, run: ([ps]) => {      // least squares: |p|^2 = 2 c.p + (r^2 - |c|^2)
  if (ps.length < 4) throw new Error("Four points or more are needed");
  const A = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], b = [[0], [0], [0], [0]];
  for (const p of ps) { const row = [2 * p[0], 2 * p[1], 2 * p[2], 1], w = p[0] * p[0] + p[1] * p[1] + p[2] * p[2]; for (let i = 0; i < 4; i++) { b[i][0] += row[i] * w; for (let j = 0; j < 4; j++) A[i][j] += row[i] * row[j]; } }
  const s = solve(A, b).map((r) => r[0]), o = [s[0], s[1], s[2]], r = Math.sqrt(s[3] + dot(o, o));
  return [o, r, sphereGrid(at3(o), r)];
} });

/* ---------- Analysis ---------- */
const TAU = 1e-9;
gh("Surface/Analysis/Dimensions", { form: E, in: { S: ANY }, run: ([s]) => {      // as Rhino's surface size: the longest row of the control net each way
  const m = uvOf(s), f = m.srf, whole = f && Math.min(f.dom[0], f.dom[1]) === f.ku[f.du] && Math.max(f.dom[0], f.dom[1]) === f.ku[f.nu] && Math.min(f.dom[2], f.dom[3]) === f.kv[f.dv] && Math.max(f.dom[2], f.dom[3]) === f.kv[f.nv];
  const nu = whole ? f.nu : m.grid.nu, nv = whole ? f.nv : m.grid.nv, P = (i, j) => (whole ? [f.cp[3 * (i * nv + j)], f.cp[3 * (i * nv + j) + 1], f.cp[3 * (i * nv + j) + 2]] : vtx(m, i * nv + j));
  let U = 0, V = 0;
  for (let j = 0; j < nv; j++) { let l = 0; for (let i = 1; i < nu; i++) l += len(sub(P(i, j), P(i - 1, j))); U = Math.max(U, l); }
  for (let i = 0; i < nu; i++) { let l = 0; for (let j = 1; j < nv; j++) l += len(sub(P(i, j), P(i, j - 1))); V = Math.max(V, l); }
  return [U, V];
} });
gh("Surface/Analysis/Is Planar", { form: E, in: { S: ANY }, out: { P: { type: "plane" } }, run: ([s]) => {      // the frame at the surface's point nearest its area centroid
  const m = asMesh(s), pl = flatPlane(m), c = areaMoments(m)[1];
  if (!m.grid) { if (pl) return [1, plane(c, X(pl), Y(pl))]; const r = nearestOn(m, c), w = Math.abs(r.n[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1], x = unit(sub(w, mul(r.n, dot(w, r.n)))); return [0, plane(r.p, x, cross(r.n, x))]; }
  const q = closestUV(m, c);
  if (pl) return [1, frameAt(at(m, q.s, q.t))];
  const f = frameAt(at(m, 0.5, 0.5));                                 // not flat: the axes of the middle of the surface, at the point nearest its centroid
  return [0, plane(at(m, q.s, q.t)[0], X(f), Y(f))];
} });
gh("Surface/Analysis/Surface Points", { form: E, in: { S: ANY }, out: { P: { type: "point", list: true }, W: { type: "number", list: true }, G: { type: "point", list: true } }, run: ([s]) => {
  const m = uvOf(s);
  if (m.srf) {
    const f = m.srf, gre = (U, d, n, a, b) => Array.from({ length: n }, (_, i) => { let t = 0; for (let k = 1; k <= d; k++) t += U[i + k]; return (t / d - a) / (b - a); });
    const gu = gre(f.ku, f.du, f.nu, f.dom[0], f.dom[1]), gv = gre(f.kv, f.dv, f.nv, f.dom[2], f.dom[3]), P = [], G = [];
    for (let i = 0; i < f.nu; i++) for (let j = 0; j < f.nv; j++) { P.push([f.cp[3 * (i * f.nv + j)], f.cp[3 * (i * f.nv + j) + 1], f.cp[3 * (i * f.nv + j) + 2]]); G.push([gu[i], gv[j], 0]); }
    return [P, P.map(() => 1), G, f.nu, f.nv];
  }
  const { nu, nv, u, v } = m.grid, P = [], G = [];
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { P.push(vtx(m, i * nv + j)); G.push([u[i], v[j], 0]); }
  return [P, P.map(() => 1), G, nu, nv];
} });
gh("Surface/Analysis/Evaluate Surface", { form: E, in: { S: ANY }, run: ([s, uv]) => {
  const d = at(uvOf(s), uv[0], uv[1]), n = normalAt(d), f = frameAt(d);
  return [d[0], n, unit(d[1]), unit(d[2]), f];
} });
/** The closest point on a surface: the nearest grid point, then Newton steps on the surface itself. Held on an edge
    (the way out of the surface is closer): steps along that edge only, so a point past an edge finds its nearest point
    on the edge, not where a step cut off at the edge lands. -> { s, t, p, d } */
function closestUV(m, q) {
  const { nu, nv, u, v } = m.grid;
  let best = Infinity, bi = 0, bj = 0;
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const k = 3 * (i * nv + j), d = (m.P[k] - q[0]) ** 2 + (m.P[k + 1] - q[1]) ** 2 + (m.P[k + 2] - q[2]) ** 2; if (d < best) { best = d; bi = i; bj = j; } }
  let s = u[bi], t = v[bj];
  for (let it = 0; it < 100; it++) {
    const [P, Su, Sv, Suu, Suv, Svv] = at(m, s, t), r = sub(P, q), f = dot(r, Su), g = dot(r, Sv);
    const a = dot(Su, Su) + dot(r, Suu), b = dot(Su, Sv) + dot(r, Suv), c = dot(Sv, Sv) + dot(r, Svv), det = a * c - b * b;
    const fs = (s <= 0 && f > 0) || (s >= 1 && f < 0), ft = (t <= 0 && g > 0) || (t >= 1 && g < 0);
    if (fs && ft) break;                                                // a corner
    let ds = 0, dt = 0;
    if (fs) dt = -g / (c > 0 ? c : dot(Sv, Sv) || 1);
    else if (ft) ds = -f / (a > 0 ? a : dot(Su, Su) || 1);
    else if (det > 1e-18 && a > 0) { ds = -(c * f - b * g) / det; dt = -(a * g - b * f) / det; }
    else { ds = -f / (dot(Su, Su) || 1); dt = -g / (dot(Sv, Sv) || 1); }
    const k = Math.min(1, 0.5 / Math.max(Math.abs(ds), Math.abs(dt), 1e-300));      // no step longer than half the surface
    const ns = Math.min(1, Math.max(0, s + ds * k)), nt = Math.min(1, Math.max(0, t + dt * k));
    if (Math.abs(ns - s) < 1e-13 && Math.abs(nt - t) < 1e-13) break;
    s = ns; t = nt;
  }
  const p = at(m, s, t)[0];
  return { s, t, p, d: len(sub(p, q)) };
}
gh("Surface/Analysis/Surface Closest Point", { form: E, in: { S: ANY }, run: ([q, s]) => { const m = uvOf(s), c = closestUV(m, q); return [c.p, [c.s, c.t, 0], c.d]; } });
/** The nearest point of a mesh to q, with its face's normal: { p, n, d }. A surface with a grid: on the surface itself. */
function nearestOn(m, q) {
  if (m.grid && !m.part) { const c = closestUV(m, q); return { p: c.p, n: normalAt(at(m, c.s, c.t)), d: c.d }; }
  let best = Infinity, bp = null, bk = 0;
  const T = m.tri;
  for (let k = 0; k < T.length; k += 3) { const p = nearTri(q, vtx(m, T[k]), vtx(m, T[k + 1]), vtx(m, T[k + 2])), d = len(sub(p, q)); if (d < best - 1e-12) { best = d; bp = p; bk = k; } }
  if (!bp) throw new Error("The brep has no faces");
  return { p: bp, n: unit(cross(sub(vtx(m, T[bk + 1]), vtx(m, T[bk])), sub(vtx(m, T[bk + 2]), vtx(m, T[bk])))), d: best };
}
function nearTri(p, a, b, c) {                                        // the nearest point of a triangle (Ericson)
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), d1 = dot(ab, ap), d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return a;
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return add(a, mul(ab, d1 / (d1 - d3)));
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return add(a, mul(ac, d2 / (d2 - d6)));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return add(b, mul(sub(c, b), (d4 - d3) / (d4 - d3 + (d5 - d6))));
  const den = 1 / (va + vb + vc);
  return add(add(a, mul(ab, vb * den)), mul(ac, vc * den));
}
gh("Surface/Analysis/Brep Closest Point", { form: E, in: { B: ANY }, run: ([q, b]) => { const r = nearestOn(asMesh(b), q); return [r.p, r.n, r.d]; } });
/** How often a closed mesh winds round p: 1 (or -1) inside, 0 outside. */
function winding(m, p) {
  let w = 0;
  for (let k = 0; k < m.tri.length; k += 3) {
    const a = sub(vtx(m, m.tri[k]), p), b = sub(vtx(m, m.tri[k + 1]), p), c = sub(vtx(m, m.tri[k + 2]), p), la = len(a), lb = len(b), lc = len(c);
    w += 2 * Math.atan2(dot(a, cross(b, c)), la * lb * lc + dot(a, b) * lc + dot(b, c) * la + dot(c, a) * lb);
  }
  return w / (4 * Math.PI);
}
const onIt = (m, p) => nearestOn(m, p).d < 1e-6 * Math.max(1, len(p));
function inside(m, p, strict) {
  if (!MS.closed(m)) return false;
  if (onIt(m, p)) return !strict;
  return Math.abs(winding(m, p)) > 0.5;
}
gh("Surface/Analysis/Point In Brep", { form: E, in: { B: ANY }, run: ([b, p, s]) => [inside(asMesh(b), p, s) ? 1 : 0] });
gh("Surface/Analysis/Point In Breps", { form: E, in: { B: { type: "data" } }, run: ([bs, p, s]) => { const i = Array.from(bs).findIndex((b) => inside(asMesh(b), p, s)); return [i >= 0 ? 1 : 0, i]; } });
gh("Surface/Analysis/Shape In Brep", { form: E, in: { B: ANY, S: ANY }, run: ([b, g]) => {      // 0 inside, 1 through its skin, 2 outside
  const m = asMesh(b), P = g instanceof Paths ? fine(g) : MS.isMesh(g) ? Array.from({ length: g.P.length / 3 }, (_, i) => vtx(g, i)) : [Array.from(g)];
  const ins = P.map((p) => Math.abs(winding(m, p)) > 0.5);
  if (ins.every((x) => x)) return [0];
  if (ins.every((x) => !x)) return [g instanceof Paths && crosses(m, P) ? 1 : 2];
  return [1];
} });
const fine = (c) => { const o = []; for (let i = 0; i + 1 < c.points; i++) for (let s = 0; s < 16; s++) o.push(add(pt(c, i), mul(sub(pt(c, i + 1), pt(c, i)), s / 16))); o.push(pt(c, c.points - 1)); return o; };
const crosses = (m, P) => { for (let i = 0; i + 1 < P.length; i++) { const mid = mul(add(P[i], P[i + 1]), 0.5); if (Math.abs(winding(m, mid)) > 0.5) return true; } return false; };
/** Area or volume and their second moments about the centroid: [size, centroid, inertia, secondary, gyration]. */
function moments(m, solid) {
  const T = m.tri, b = MS.bounds(m), o = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], S = new Float64Array(10);      // size, x y z, xx yy zz (about o)
  const p = (i) => [m.P[3 * i] - o[0], m.P[3 * i + 1] - o[1], m.P[3 * i + 2] - o[2]];
  for (let k = 0; k < T.length; k += 3) {
    const a = p(T[k]), c = p(T[k + 1]), d = p(T[k + 2]);
    if (solid) {                                                      // the tetrahedron from o: exact for quadratics
      const v = dot(a, cross(c, d)) / 6;
      S[0] += v;
      for (let q = 0; q < 3; q++) { const s = a[q] + c[q] + d[q]; S[1 + q] += v * s / 4; S[4 + q] += v / 20 * (a[q] * a[q] + c[q] * c[q] + d[q] * d[q] + s * s); }
    } else {                                                          // the triangle's mid-edge points: exact for quadratics
      const A = len(cross(sub(c, a), sub(d, a))) / 2, mids = [mul(add(a, c), 0.5), mul(add(c, d), 0.5), mul(add(d, a), 0.5)];
      S[0] += A;
      for (let q = 0; q < 3; q++) { S[1 + q] += A * (a[q] + c[q] + d[q]) / 3; S[4 + q] += A / 3 * (mids[0][q] ** 2 + mids[1][q] ** 2 + mids[2][q] ** 2); }
    }
  }
  const A = Math.abs(S[0]), sg = Math.sign(S[0]) || 1, c = [S[1] / S[0], S[2] / S[0], S[3] / S[0]], sec = [0, 1, 2].map((q) => sg * S[4 + q] - A * c[q] * c[q]);
  const I = [sec[1] + sec[2], sec[0] + sec[2], sec[0] + sec[1]];
  return [A, add(c, o), I, sec, I.map((x) => Math.sqrt(x / A))];
}
/* Gauss-Legendre, six points: exact for a polynomial of degree 11 on every span */
const GX = [-0.932469514203152, -0.661209386466265, -0.238619186083197, 0.238619186083197, 0.661209386466265, 0.932469514203152], GW = [0.171324492379170, 0.360761573048139, 0.467913934550962, 0.467913934550962, 0.360761573048139, 0.171324492379170];
/** A B-spline surface's area moments, integrated on the surface itself (span by span): as moments(). */
function srfMoments(f) {
  const cut = (U, d, n, a, b) => { const lo = Math.min(a, b), hi = Math.max(a, b), k = [0, 1]; for (let i = d + 1; i < n; i++) if (U[i] > lo + 1e-12 && U[i] < hi - 1e-12) k.push((U[i] - a) / (b - a)); return [...new Set(k)].sort((x, y) => x - y); };
  const us = cut(f.ku, f.du, f.nu, f.dom[0], f.dom[1]), vs = cut(f.kv, f.dv, f.nv, f.dom[2], f.dom[3]), S = new Float64Array(10);      // area, x y z, xx yy zz
  for (let i = 0; i + 1 < us.length; i++) for (let j = 0; j + 1 < vs.length; j++) {
    const hu = (us[i + 1] - us[i]) / 2, hv = (vs[j + 1] - vs[j]) / 2;
    for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) {
      const d = srfAt(f, us[i] + hu * (1 + GX[a]), vs[j] + hv * (1 + GX[b])), w = len(cross(d[1], d[2])) * GW[a] * GW[b] * hu * hv, p = d[0];
      S[0] += w; for (let q = 0; q < 3; q++) { S[1 + q] += w * p[q]; S[4 + q] += w * p[q] * p[q]; }
    }
  }
  const A = S[0], c = [S[1] / A, S[2] / A, S[3] / A], sec = [0, 1, 2].map((q) => S[4 + q] - A * c[q] * c[q]), I = [sec[1] + sec[2], sec[0] + sec[2], sec[0] + sec[1]];
  return [A, c, I, sec, I.map((x) => Math.sqrt(x / A))];
}
const areaMoments = (m) => (m.srf && !m.part ? srfMoments(m.srf) : moments(m, false));
gh("Surface/Analysis/Area Moments", { form: E, in: { G: ANY }, run: ([g]) => areaMoments(asMesh(g)) });
gh("Surface/Analysis/Volume Moments", { form: E, in: { G: ANY }, run: ([g]) => { const m = asMesh(g); if (!MS.closed(m)) throw new Error("Volume cannot be computed for open shapes"); return moments(m, true); } });
gh("Surface/Analysis/Principal Curvature", { form: E, in: { S: ANY }, run: ([s, uv]) => { const d = at(uvOf(s), uv[0], uv[1]), c = curvature(d); return [frameAt(d), c.k1, c.k2, c.d1, c.d2]; } });
gh("Surface/Analysis/Surface Curvature", { form: E, in: { S: ANY }, run: ([s, uv]) => { const d = at(uvOf(s), uv[0], uv[1]), c = curvature(d); return [frameAt(d), c.K, c.H]; } });
gh("Surface/Analysis/Osculating Circles", { form: E, in: { S: ANY }, run: ([s, uv]) => {
  /* a circle in the plane of the normal and the direction, through the point: as Rhino's, it starts a quarter turn before it, at centre - r * direction * sign of k */
  const d = at(uvOf(s), uv[0], uv[1]), c = curvature(d), circle = (k, dir) => { const r = 1 / Math.abs(k), o = add(d[0], mul(c.n, 1 / k)), x = mul(dir, -Math.sign(k)), y = unit(sub(d[0], o)), n = 4 * Math.ceil(arcSteps(r, 2 * Math.PI) / 4), q = []; for (let i = 0; i <= n; i++) { const a = 2 * Math.PI * (i % n) / n; q.push(add(o, add(mul(x, r * Math.cos(a)), mul(y, r * Math.sin(a))))); } return poly(q); };
  return [d[0], Math.abs(c.k1) > TAU ? circle(c.k1, c.d1) : null, Math.abs(c.k2) > TAU ? circle(c.k2, c.d2) : null];
} });

/* ---------- breps: faces, edges, vertices ---------- */
/** A mesh read as a brep: { fid (the face of every mesh face), nf, edges: [{ pts, ids: [place a, place b], faces, len }], places }. */
function brepOf(m) {
  const fs = MS.faces(m), { id } = MS.places(m), nfc = fs.length, fid = new Int32Array(nfc).fill(-1), pos = new Map();
  for (let v = 0; v < id.length; v++) if (!pos.has(id[v])) pos.set(id[v], v);
  if (m.grid && !m.part) return gridBrep(m, fs, id, pos);
  const starts = MS.faceStarts(m), key = (a, b) => (a < b ? a * 4294967296 + b : b * 4294967296 + a), adj = new Map();
  fs.forEach((f, i) => f.forEach((v, k) => { const a = id[v], b = id[f[(k + 1) % f.length]]; if (a === b) return; const kk = key(a, b); if (!adj.has(kk)) adj.set(kk, { a, b, va: v, vb: f[(k + 1) % f.length], faces: [] }); adj.get(kk).faces.push(i); }));
  if (m.part) fs.forEach((_, i) => { fid[i] = m.part[starts[i]]; });
  else {                                                              // faces that turn by less than 20 degrees, joined across their edges
    const N = MS.faceNormals(m).N, nb = Array.from({ length: nfc }, () => []), lim = Math.cos(20 * Math.PI / 180);
    for (const e of adj.values()) if (e.faces.length === 2) { const [p, q] = e.faces; if (N[3 * p] * N[3 * q] + N[3 * p + 1] * N[3 * q + 1] + N[3 * p + 2] * N[3 * q + 2] > lim) { nb[p].push(q); nb[q].push(p); } }
    let n = 0;
    for (let i = 0; i < nfc; i++) { if (fid[i] >= 0) continue; const st = [i]; fid[i] = n; while (st.length) { const f = st.pop(); for (const g of nb[f]) if (fid[g] < 0) { fid[g] = n; st.push(g); } } n++; }
  }
  const remap = new Map(); for (let i = 0; i < nfc; i++) if (!remap.has(fid[i])) remap.set(fid[i], remap.size); for (let i = 0; i < nfc; i++) fid[i] = remap.get(fid[i]);
  const segs = [];                                                    // the mesh edges that are brep edges: between two brep faces, open, or shared by more
  for (const e of adj.values()) { const fsx = [...new Set(e.faces.map((f) => fid[f]))].sort((x, y) => x - y); if (e.faces.length !== 2 || fsx.length !== 1) segs.push({ ...e, bf: fsx, n: e.faces.length }); }
  const byEnd = new Map(), push = (p, s) => { if (!byEnd.has(p)) byEnd.set(p, []); byEnd.get(p).push(s); };
  segs.forEach((s) => { push(s.a, s); push(s.b, s); });
  const sig = (s) => s.bf.join(",") + "/" + s.n, used = new Set(), edges = [], deg = (p) => (byEnd.get(p) || []).length, P = (p) => vtx(m, pos.get(p)), lim = Math.cos(20 * Math.PI / 180);
  const smooth = (a, b, c) => dot(unit(sub(P(b), P(a))), unit(sub(P(c), P(b)))) > lim;
  for (const s of segs) {                                             // chains of segments with the same faces, through points where only they meet and the chain does not turn a corner
    if (used.has(s)) continue;
    used.add(s);
    const chain = [s.a, s.b], extend = (fwd) => { for (;;) { const end = fwd ? chain[chain.length - 1] : chain[0], before = fwd ? chain[chain.length - 2] : chain[1]; if (deg(end) !== 2) return; const nx = byEnd.get(end).find((q) => !used.has(q) && sig(q) === sig(s)); if (!nx) return; const other = nx.a === end ? nx.b : nx.a; if (!smooth(before, end, other)) return; used.add(nx); if (fwd) chain.push(other); else chain.unshift(other); if (other === chain[fwd ? 0 : chain.length - 1]) return; } };
    extend(true); extend(false);
    edges.push({ ids: chain, faces: s.bf, n: s.n });
  }
  edges.sort((p, q) => Math.min(p.ids[0], p.ids[p.ids.length - 1]) - Math.min(q.ids[0], q.ids[q.ids.length - 1]) || Math.max(p.ids[0], p.ids[p.ids.length - 1]) - Math.max(q.ids[0], q.ids[q.ids.length - 1]));
  for (const e of edges) { if (e.ids[0] > e.ids[e.ids.length - 1]) e.ids.reverse(); e.pts = straight(e.ids.map((p) => vtx(m, pos.get(p)))); e.len = 0; for (let k = 1; k < e.pts.length; k++) e.len += len(sub(e.pts[k], e.pts[k - 1])); }
  const nf = remap.size, loops = Array.from({ length: nf }, () => []);
  fs.forEach((f, i) => f.forEach((v, k) => loops[fid[i]].push([id[v], id[f[(k + 1) % f.length]]])));
  return { m, fs, fid, nf, edges, id, pos, loops };
}
/** A surface's brep: one face, its edges the four sides as Rhino's (v = 0, u = 1, v = 1 backwards, u = 0 backwards),
    without a side drawn to a point; where the surface is closed, the seam once. */
function gridBrep(m, fs, id, pos) {
  const { nu, nv } = m.grid, V = (i, j) => id[i * nv + j], edges = [];
  const sides = [Array.from({ length: nu }, (_, i) => V(i, 0)), Array.from({ length: nv }, (_, j) => V(nu - 1, j)), Array.from({ length: nu }, (_, i) => V(nu - 1 - i, nv - 1)), Array.from({ length: nv }, (_, j) => V(0, nv - 1 - j))];
  sides.forEach((ids, s) => {
    if (ids.every((x) => x === ids[0])) return;
    const opp = sides[(s + 2) % 4].slice().reverse();
    if (opp.length === ids.length && opp.every((x, k) => x === ids[k])) { if (s < 2) edges.push({ ids, faces: [0], n: 2 }); return; }
    edges.push({ ids, faces: [0], n: 1 });
  });
  for (const e of edges) { e.pts = straight(e.ids.map((p) => vtx(m, pos.get(p)))); e.len = 0; for (let k = 1; k < e.pts.length; k++) e.len += len(sub(e.pts[k], e.pts[k - 1])); }
  return { m, fs, fid: new Int32Array(fs.length), nf: 1, edges, id, pos, loops: null, grid: true };
}
/** A polyline without the points that lie on the straight line through their neighbours. */
function straight(ps) {
  if (ps.length < 3) return ps;
  const out = [ps[0]];
  for (let k = 1; k + 1 < ps.length; k++) { const a = out[out.length - 1], b = ps[k], c = ps[k + 1], ac = sub(c, a), l = len(ac), w = len(cross(sub(b, a), ac)) / (l || 1); if (!(l > 0) || w > 1e-9 * Math.max(1, l) || dot(sub(b, a), ac) < 0 || dot(sub(c, b), ac) < 0) out.push(b); }
  out.push(ps[ps.length - 1]);
  return out;
}
const polyOf = (pts) => poly(pts);
/** The edges of a brep face in the order its outline goes round (its own loop's direction). */
function faceEdges(B, f) {
  if (B.grid) return B.edges.map((_, k) => [k, true]);
  const out = [], seen = new Set();
  for (const [a, b] of B.loops[f]) B.edges.forEach((e, k) => { if (seen.has(k) || !e.faces.includes(f)) return; for (let q = 0; q + 1 < e.ids.length; q++) if ((e.ids[q] === a && e.ids[q + 1] === b) || (e.ids[q] === b && e.ids[q + 1] === a)) { seen.add(k); out.push([k, e.ids[q] === a]); return; } });
  return out;
}
gh("Surface/Analysis/Brep Edges", { form: E, in: { B: ANY }, run: ([b]) => {
  const B = brepOf(asMesh(b)), pick = (f) => B.edges.filter(f).map((e) => polyOf(e.pts));
  return [pick((e) => e.n === 1), pick((e) => e.n === 2), pick((e) => e.n > 2)];
} });
/* Brep Topology walks its tree itself: Grasshopper puts a brep's lists in branches {its path; face (or edge)}. */
gh("Surface/Analysis/Brep Topology", { form: "tree", in: { B: ANY }, run: ([t]) => {
  const rows = [[], [], []];
  for (let b = 0; t && b < t.branches; b++) {
    const items = Array.from(t.branch(b)), path = t.path(b);
    items.forEach((x, r) => {
      if (!x) return;
      const B = brepOf(asMesh(x)), at_ = (k) => (items.length === 1 ? path.concat(k) : path.concat(r, k)), FE = Array.from({ length: B.nf }, (_, f) => faceEdges(B, f).map(([k]) => k));
      FE.forEach((ks, f) => { rows[0].push([at_(f), Int32Array.from(ks.map((k) => B.edges[k].faces.find((g) => g !== f)).filter((g) => g !== undefined))]); rows[1].push([at_(f), Int32Array.from(ks)]); });
      B.edges.forEach((e, k) => rows[2].push([at_(k), Int32Array.from(e.faces)]));
    });
  }
  return rows.map((rs) => (rs.length ? Tree.from(rs, 1, Int32Array) : null));
} });
/** One brep face as a surface: the whole when it is one; a face of one mesh face, the surface through its corners as
    Rhino makes it (U from the first corner to the second, V from the first to the last); else its mesh faces. */
function faceMesh(B, f) {
  if (B.nf === 1) return B.m;
  const ids = []; B.fid.forEach((g, i) => { if (g === f) ids.push(i); });
  if (ids.length === 1) { const q = B.fs[ids[0]].map((v) => vtx(B.m, v)), [a, b, c, d] = q.length === 4 ? q : [q[0], q[1], q[2], q[2]]; return fromSrf(linSrf([[a, d], [b, c]])); }
  return MS.pickFaces(B.m, ids);
}
gh("Surface/Analysis/Deconstruct Brep", { form: E, in: { B: ANY }, out: { F: { type: "mesh", list: true } }, run: ([b]) => {
  const B = brepOf(asMesh(b)), dirOf = (k) => { for (let f = 0; f < B.nf; f++) for (const [e, fwd] of faceEdges(B, f)) if (e === k) return fwd; return true; };
  const E_ = B.edges.map((e, k) => polyOf(dirOf(k) ? e.pts : e.pts.slice().reverse())), ends = new Set();
  B.edges.forEach((e) => { ends.add(e.ids[0]); ends.add(e.ids[e.ids.length - 1]); });      // a surface's corners as its outline meets them, a mesh's in its order
  return [Array.from({ length: B.nf }, (_, f) => faceMesh(B, f)), E_, (B.grid ? [...ends] : [...ends].sort((x, y) => x - y)).map((p) => vtx(B.m, B.pos.get(p)))];
} });
gh("Surface/Analysis/Brep Wireframe", { form: E, in: { B: ANY }, run: ([b, dens]) => {      // the edges, then isocurves on every grid face: one in the middle, or Density - 1 between
  const m = asMesh(b), B = brepOf(m), out = B.edges.map((e) => polyOf(e.pts)), k = dens < 1 ? 0 : Math.max(1, dens - 1);
  const faces = Array.from({ length: B.nf }, (_, f) => faceMesh(B, f)).map((f) => { try { return uvOf(f); } catch { return null; } }).filter(Boolean);
  for (const f of faces) for (const dir of [0, 1]) for (let q = 1; q <= k; q++) out.push(iso(f, q / (k + 1), dir));
  return [out];
} });
/** The isocurve at share c: dir 0 runs along U (v = c), 1 along V (u = c). */
function iso(m, c, dir) {
  const g = m.grid, ps = dir ? g.v : g.u, pts = [];
  if (m.srf) { const f = m.srf, per = density(f)[dir], ts =dir ? samples(f.kv, f.dv, f.nv, f.dom[2], f.dom[3], per) : samples(f.ku, f.du, f.nu, f.dom[0], f.dom[1], per); for (const t of ts) pts.push(srfAt(f, dir ? c : t, dir ? t : c)[0]); }
  else for (const t of ps) pts.push(at(m, dir ? c : t, dir ? t : c)[0]);
  return polyOf(straight(pts));
}

/* ---------- Util ---------- */
gh("Surface/Util/Divide Surface", { form: E, in: { S: ANY }, out: { P: { tree: true }, N: { tree: true }, uv: { tree: true } }, run: ([s, U, V]) => {
  const m = uvOf(s), nu = Math.max(1, U), nv = Math.max(1, V), P = [], N = [], W = [];
  for (let i = 0; i <= nu; i++) { const p = [], n = [], w = []; for (let j = 0; j <= nv; j++) { const d = at(m, i / nu, j / nv); p.push(d[0]); n.push(normalAt(d)); w.push([i / nu, j / nv, 0]); } P.push(p); N.push(n); W.push(w); }
  return [P, N, W];
} });
gh("Surface/Util/Surface Frames", { form: E, in: { S: ANY }, out: { F: { tree: true }, uv: { tree: true } }, run: ([s, U, V]) => {
  const m = uvOf(s), nu = Math.max(1, U), nv = Math.max(1, V), F = [], W = [];
  for (let i = 0; i <= nu; i++) { const f = [], w = []; for (let j = 0; j <= nv; j++) { f.push(frameAt(at(m, i / nu, j / nv))); w.push([i / nu, j / nv, 0]); } F.push(f); W.push(w); }
  return [F, W];
} });
/** The part of a surface between shares u0-u1 and v0-v1 (reversed where they run backwards). */
function window(m, u0, u1, v0, v1) {
  if (m.srf) { const f = m.srf, [a, b, c, e] = f.dom; return fromSrf({ ...f, dom: [a + u0 * (b - a), a + u1 * (b - a), c + v0 * (e - c), c + v1 * (e - c)] }, null); }
  const g = m.grid, cut = (ps, lo, hi) => { const a = Math.min(lo, hi), b = Math.max(lo, hi), o = [a]; for (const x of ps) if (x > a + 1e-12 && x < b - 1e-12) o.push(x); o.push(b); return lo > hi ? o.reverse() : o; };
  const us = cut(g.u, u0, u1), vs = cut(g.v, v0, v1), P = new Float32Array(3 * us.length * vs.length);
  us.forEach((s, i) => vs.forEach((t, j) => P.set(at(m, s, t)[0], 3 * (i * vs.length + j))));
  const sh = (xs, lo, hi) => Float64Array.from(xs, (x) => (x - lo) / (hi - lo));
  return gridded(P, us.length, vs.length, sh(us, u0, u1), sh(vs, v0, v1));
}
gh("Surface/Util/Isotrim", { form: E, in: { S: ANY }, out: { S: MESH }, run: ([s, d]) => [window(uvOf(s), Math.min(d[0], d[1]), Math.max(d[0], d[1]), Math.min(d[2], d[3]), Math.max(d[2], d[3]))] });   // a backwards domain is read forwards, as Rhino
function transposed(m) {
  const g = m.grid, P = new Float32Array(m.P.length);
  for (let i = 0; i < g.nu; i++) for (let j = 0; j < g.nv; j++) P.set(m.P.subarray(3 * (i * g.nv + j), 3 * (i * g.nv + j) + 3), 3 * (j * g.nu + i));
  let f = null;
  if (m.srf) { const s = m.srf, cp = new Float64Array(s.cp.length); for (let i = 0; i < s.nu; i++) for (let j = 0; j < s.nv; j++) cp.set(s.cp.subarray(3 * (i * s.nv + j), 3 * (i * s.nv + j) + 3), 3 * (j * s.nu + i)); f = { du: s.dv, dv: s.du, nu: s.nv, nv: s.nu, ku: s.kv, kv: s.ku, cp, dom: [s.dom[2], s.dom[3], s.dom[0], s.dom[1]] }; }
  return gridded(P, g.nv, g.nu, g.v, g.u, null, f);
}
gh("Surface/Util/Transpose Surface", { form: E, in: { S: ANY }, out: { S: MESH }, run: ([s]) => [transposed(uvOf(s)), [0, 1], [0, 1]] });
gh("Surface/Util/Reverse Surface", { form: E, in: { S: ANY }, out: { S: MESH }, run: ([s, ru, rv, rw]) => {      // U, V: the direction runs backwards; W: the faces turned over, U and V kept
  let m = uvOf(s);
  if (ru || rv) m = window(m, ru ? 1 : 0, ru ? 0 : 1, rv ? 1 : 0, rv ? 0 : 1);
  if (rw) { const f = MS.flipped(m); f.grid = m.grid; if (m.srf) f.srf = m.srf; m = f; }
  return [m];
} });
gh("Surface/Util/Offset Surface Loose", { form: E, in: { S: ANY }, out: { S: MESH }, run: ([s, dist]) => {      // every control point along the normal at its Greville point
  const m = uvOf(s);
  if (!m.srf) { const g = m.grid, P = new Float32Array(m.P.length); for (let i = 0; i < g.nu; i++) for (let j = 0; j < g.nv; j++) P.set(add(vtx(m, i * g.nv + j), mul(normalAt(at(m, g.u[i], g.v[j])), dist)), 3 * (i * g.nv + j)); return [gridded(P, g.nu, g.nv, g.u, g.v)]; }
  const f = m.srf, cp = new Float64Array(f.cp.length), gre = (U, d, n, a, b) => Array.from({ length: n }, (_, i) => { let t = 0; for (let k = 1; k <= d; k++) t += U[i + k]; return Math.min(1, Math.max(0, (t / d - a) / (b - a))); });
  const gu = gre(f.ku, f.du, f.nu, f.dom[0], f.dom[1]), gv = gre(f.kv, f.dv, f.nv, f.dom[2], f.dom[3]);
  for (let i = 0; i < f.nu; i++) for (let j = 0; j < f.nv; j++) { const k = 3 * (i * f.nv + j), n = normalAt(srfAt(f, gu[i], gv[j])); for (let q = 0; q < 3; q++) cp[k + q] = f.cp[k + q] + n[q] * dist; }
  return [fromSrf({ ...f, cp })];
} });
/** Breps joined where their naked edges meet: one mesh, its faces kept apart (part). */
function joined(list) {
  const parts = [], ms = list.map(asMesh);
  let base = 0;
  for (const m of ms) { const B = brepOf(m), st = MS.faceStarts(m), p = new Uint32Array(m.tri.length / 3); B.fid.forEach((f, i) => { for (let t = st[i]; t < st[i + 1]; t++) p[t] = base + f; }); base += B.nf; parts.push(p); }
  const out = MS.welded(MS.merge(ms), 1e-9), part = new Uint32Array(out.tri.length / 3);
  let at_ = 0;
  for (const p of parts) { part.set(p, at_); at_ += p.length; }
  out.part = part;
  return out;
}
gh("Surface/Util/Brep Join", { form: E, in: { B: { type: "data" } }, out: { B: { type: "mesh", list: true } }, run: ([bs]) => {
  const ms = Array.from(bs).map(asMesh), groups = [], of = new Int32Array(ms.length).fill(-1), keyOf = (p) => p.map((x) => Math.round(x * 1e6)).join(",");
  const naked = ms.map((m) => { const s = new Set(), N = MS.nakedEdges(m); for (let k = 0; k < N.length; k += 2) { const a = keyOf(vtx(m, N[k])), b = keyOf(vtx(m, N[k + 1])); s.add(a < b ? a + "|" + b : b + "|" + a); } return s; });
  for (let i = 0; i < ms.length; i++) {
    if (of[i] >= 0) continue;
    of[i] = groups.length; const g = [i], st = [i];
    while (st.length) { const a = st.pop(); for (let j = 0; j < ms.length; j++) if (of[j] < 0 && [...naked[a]].some((e) => naked[j].has(e))) { of[j] = of[i]; g.push(j); st.push(j); } }
    groups.push(g.sort((x, y) => x - y));
  }
  const out = groups.map((g) => (g.length === 1 ? ms[g[0]] : joined(g.map((k) => ms[k]))));
  return [out, out.map((m) => (MS.closed(m) ? 1 : 0))];
} });
/** Every flat hole (a loop of naked edges in one plane) filled: [mesh, how many]. */
function capped(m) {
  const N = MS.nakedEdges(m);
  if (!N.length) return [m, 0];
  const { id } = MS.places(m), next = new Map(), at_ = new Map();
  for (let k = 0; k < N.length; k += 2) { next.set(id[N[k]], id[N[k + 1]]); at_.set(id[N[k]], N[k]); }
  const seen = new Set(), caps = [];
  for (const s of next.keys()) {
    if (seen.has(s)) continue;
    const loop = [];
    for (let p = s; p !== undefined && !seen.has(p); p = next.get(p)) { seen.add(p); loop.push(at_.get(p)); }
    if (loop.length < 3) continue;
    const pts = loop.map((v) => vtx(m, v)).reverse(), r = regions([poly([...pts, pts[0]])]);
    if (r.meshes.length) caps.push(r.meshes[0]);
  }
  if (!caps.length) return [m, 0];
  const B = brepOf(m), st = MS.faceStarts(m), part = new Uint32Array(m.tri.length / 3);
  B.fid.forEach((f, i) => { for (let t = st[i]; t < st[i + 1]; t++) part[t] = f; });
  const parts = [part, ...caps.map((c, k) => new Uint32Array(c.tri.length / 3).fill(B.nf + k))], out = MS.welded(MS.merge([m, ...caps]), 1e-9), all = new Uint32Array(out.tri.length / 3);
  let o = 0;
  for (const p of parts) { all.set(p, o); o += p.length; }
  out.part = all;
  return [out, caps.length];
}
gh("Surface/Util/Cap Holes", { form: E, in: { B: ANY }, out: { B: MESH }, run: ([b]) => [capped(asMesh(b))[0]] });
gh("Surface/Util/Cap Holes Ex", { form: E, in: { B: ANY }, out: { B: MESH }, run: ([b]) => { const [m, n] = capped(asMesh(b)); return [m, n, MS.closed(m) ? 1 : 0]; } });
gh("Surface/Util/Merge Faces", { form: E, in: { B: ANY }, out: { B: MESH }, run: ([b]) => {      // faces in one plane that share an edge become one
  const m = asMesh(b), B = brepOf(m), FN = MS.faceNormals(m).N, n = B.nf, root = Array.from({ length: n }, (_, i) => i), find = (i) => (root[i] === i ? i : (root[i] = find(root[i])));
  const nrm = Array.from({ length: n }, () => null);
  B.fid.forEach((f, i) => { if (!nrm[f]) nrm[f] = { n: [FN[3 * i], FN[3 * i + 1], FN[3 * i + 2]], p: vtx(m, B.fs[i][0]) }; });
  for (const e of B.edges) if (e.faces.length === 2) { const [p, q] = e.faces, a = nrm[p], c = nrm[q]; if (dot(a.n, c.n) > 1 - 1e-9 && Math.abs(dot(sub(c.p, a.p), a.n)) < 1e-9) root[find(q)] = find(p); }
  const ids = new Map(), st = MS.faceStarts(m), part = new Uint32Array(m.tri.length / 3);
  B.fid.forEach((f, i) => { const r = find(f); if (!ids.has(r)) ids.set(r, ids.size); for (let t = st[i]; t < st[i + 1]; t++) part[t] = ids.get(r); });
  const out = MS.mesh(m.P, m.tri, m.colour, m.quad);
  out.part = part;
  return [out, n, ids.size];
} });
/** Is the edge convex (1), concave (-1) or both (0) where its two faces meet? */
function convexity(B, e) {
  if (e.faces.length !== 2) return null;
  const m = B.m, FN = MS.faceNormals(m), side = [];
  for (let q = 0; q + 1 < e.ids.length; q++) {
    const a = e.ids[q], b = e.ids[q + 1], fs = [];
    B.fs.forEach((f, i) => { for (let k = 0; k < f.length; k++) { const x = B.id[f[k]], y = B.id[f[(k + 1) % f.length]]; if ((x === a && y === b) || (x === b && y === a)) fs.push(i); } });
    if (fs.length !== 2) continue;
    const [i, j] = fs, nj = [FN.N[3 * j], FN.N[3 * j + 1], FN.N[3 * j + 2]], ci = [FN.C[3 * i], FN.C[3 * i + 1], FN.C[3 * i + 2]], cj = [FN.C[3 * j], FN.C[3 * j + 1], FN.C[3 * j + 2]];
    const s = dot(sub(ci, cj), nj);
    side.push(s < -1e-9 ? 1 : s > 1e-9 ? -1 : 0);
  }
  const cv = side.includes(1), cc = side.includes(-1);
  return cv && cc ? 0 : cv ? 1 : cc ? -1 : null;                      // faces in one plane: neither
}
gh("Surface/Util/Convex Edges", { form: E, in: { B: ANY }, run: ([b]) => {
  const B = brepOf(asMesh(b)), c = B.edges.map((e) => convexity(B, e)), pick = (v) => c.map((x, k) => (x === v ? k : -1)).filter((k) => k >= 0);
  return [pick(1), pick(-1), pick(0)];
} });
const chosen = (B, keep) => { const E_ = [], I = []; B.edges.forEach((e, k) => { if (keep(e, k)) { E_.push(polyOf(e.pts)); I.push(k); } }); return [E_, I]; };
gh("Surface/Util/Edges from Directions", { form: E, in: { B: ANY }, run: ([b, ds, reflex, ang]) => {
  const B = brepOf(asMesh(b)), E_ = [], I = [], M = [];
  B.edges.forEach((e, k) => {
    const d = unit(sub(e.pts[e.pts.length - 1], e.pts[0])), hit = [];
    Array.from(ds).forEach((v, q) => { const c = dot(d, unit(v)), a = Math.acos(Math.min(1, reflex ? Math.abs(c) : c)); if (a <= ang + 1e-9) hit.push(q); });
    if (hit.length) { E_.push(polyOf(e.pts)); I.push(k); M.push(hit.join(",")); }
  });
  return [E_, I, M];
} });
gh("Surface/Util/Edges from Faces", { form: E, in: { B: ANY }, run: ([b, ps]) => {      // the edges of every face a point lies on
  const m = asMesh(b), B = brepOf(m), faces = new Set();
  for (const p of Array.from(ps)) { let best = Infinity, bf = -1; B.fs.forEach((f, i) => { for (let k = 1; k + 1 < f.length; k++) { const q = nearTri(p, vtx(m, f[0]), vtx(m, f[k]), vtx(m, f[k + 1])), d = len(sub(q, p)); if (d < best) { best = d; bf = B.fid[i]; } } }); if (best < 1e-6 * Math.max(1, len(p))) faces.add(bf); }
  return chosen(B, (e) => e.faces.some((f) => faces.has(f)));
} });
gh("Surface/Util/Edges from Length", { form: E, in: { B: ANY }, run: ([b, lo, hi]) => chosen(brepOf(asMesh(b)), (e) => e.len >= lo && e.len <= hi) });
gh("Surface/Util/Edges from Linearity", { form: E, in: { B: ANY }, run: ([b, lo, hi]) => chosen(brepOf(asMesh(b)), (e) => { const r = len(sub(e.pts[e.pts.length - 1], e.pts[0])) / (e.len || 1); return r >= lo - 1e-9 && r <= hi + 1e-9; }) });
gh("Surface/Util/Edges from Points", { form: E, in: { B: ANY }, run: ([b, ps, val, tol]) => {      // the edges that have at least Valence of their two ends at the points
  const B = brepOf(asMesh(b)), t = tol === undefined || tol === null ? 1e-6 : tol, E_ = [], I = [], M = [], pts = Array.from(ps);
  B.edges.forEach((e, k) => { const hit = []; pts.forEach((p, q) => { if (len(sub(p, e.pts[0])) <= t || len(sub(p, e.pts[e.pts.length - 1])) <= t) hit.push(q); }); const ends = [e.pts[0], e.pts[e.pts.length - 1]].filter((x) => pts.some((p) => len(sub(p, x)) <= t)).length; if (ends >= val) { E_.push(polyOf(e.pts)); I.push(k); M.push(hit.join(",")); } });
  return [E_, I, M];
} });
/* Mesh Surface: U by V four-sided faces at even steps of the surface's U and V, vertex (i, j) number i * (V + 1) + j.
   Overhang (for trimmed surfaces) and Equalize are not read: the surfaces here are untrimmed, their steps even. */
gh("Mesh/Util/Mesh Surface", { form: E, in: { S: ANY }, out: { M: MESH }, run: ([s, U, V]) => {
  const m = uvOf(s), nu = Math.max(1, U), nv = Math.max(1, V), P = new Float32Array(3 * (nu + 1) * (nv + 1)), fs = [];
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) P.set(at(m, i / nu, j / nv)[0], 3 * (i * (nv + 1) + j));
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j; fs.push([a, a + nv + 1, a + nv + 2, a + 1]); }
  return [MS.fromFaces(P, fs)];
} });
gh("Curve/Spline/Iso Curve", { form: E, in: { S: ANY }, run: ([s, uv]) => { const m = uvOf(s); return [[iso(m, uv[1], 0)], [iso(m, uv[0], 1)]]; } });
/** A cubic spline through values ys (rows of numbers) at ts: natural (straight at its ends) or periodic (ys without the
    first repeated, ts with the closing parameter). -> t => row. */
function spline(ys, ts, periodic) {
  const n = ys.length, w = ys[0].length, seg = periodic ? n : n - 1, h = Array.from({ length: seg }, (_, i) => ts[i + 1] - ts[i]), y = (i) => ys[(i + n) % n];
  const m = periodic ? n : n, A = Array.from({ length: m }, () => new Float64Array(m)), R = Array.from({ length: m }, () => new Array(w).fill(0));
  for (let i = 0; i < m; i++) {
    if (!periodic && (i === 0 || i === n - 1)) { A[i][i] = 1; continue; }
    const hp = h[(i - 1 + seg) % seg], hn = h[i % seg];
    A[i][(i - 1 + m) % m] += hp; A[i][i] += 2 * (hp + hn); A[i][(i + 1) % m] += hn;
    for (let k = 0; k < w; k++) R[i][k] = 6 * ((y(i + 1)[k] - y(i)[k]) / hn - (y(i)[k] - y(i - 1)[k]) / hp);
  }
  const M = solve(A, R);
  return (t) => {
    let i = 0; while (i + 1 < seg && t > ts[i + 1]) i++;
    const hi = h[i], a = (ts[i + 1] - t) / hi, b = 1 - a, M0 = M[i], M1 = M[(i + 1) % m], y0 = y(i), y1 = y(i + 1);
    return y0.map((_, k) => a * y0[k] + b * y1[k] + ((a * a * a - a) * M0[k] + (b * b * b - b) * M1[k]) * hi * hi / 6);
  };
}
gh("Curve/Spline/Curve On Surface", { form: E, in: { S: ANY }, run: ([s, uvs, shut]) => {      // a cubic through the uv points (parameters: their distances in uv), drawn on the surface
  const m = uvOf(s), Q = Array.from(uvs).map((p) => [p[0], p[1]]);
  if (Q.length < 2) throw new Error("Two points or more are needed");
  const ring = shut ? [...Q, Q[0]] : Q, ts = [0];
  for (let i = 1; i < ring.length; i++) ts.push(ts[i - 1] + Math.hypot(ring[i][0] - ring[i - 1][0], ring[i][1] - ring[i - 1][1]));
  const f = Q.length > 2 || shut ? spline(Q, ts, !!shut) : (t) => Q[0].map((x, k) => x + (Q[1][k] - x) * t / ts[1]), T = ts[ts.length - 1], pts = [];
  for (let k = 0, N = 64 * (ring.length - 1); k <= N; k++) { const [u, v] = f(T * k / N); pts.push(at(m, Math.min(1, Math.max(0, u)), Math.min(1, Math.max(0, v)))[0]); }
  if (shut) pts[pts.length - 1] = pts[0];
  let L = 0;
  for (let k = 1; k < pts.length; k++) L += len(sub(pts[k], pts[k - 1]));
  return [polyOf(pts), L, [0, T]];
} });
