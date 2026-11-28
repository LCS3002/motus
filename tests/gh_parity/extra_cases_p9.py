"""Cases written by hand for package p9: the rest of the Surface tab (surfaces as meshes with a U/V grid), Mesh Surface,
Iso Curve and Curve On Surface. Made-up geometry only.

    .venv/Scripts/python.exe tests/gh_parity/extra_cases_p9.py          (writes cases/p9_shapes.json)
    py -3.11 tests/gh_parity/make_fixtures.py p9_shapes                  (then move fixtures/p9_shapes.json into fixtures/p9/)
Compared by tests/graph/p9.test.mjs. Most of these nodes are not in ports.js (Grasshopper's "later" ones), so the cases
name their component by its GUID from plans/node_editor/gh_components.json. EXTRA is empty: auto_cases.py has nothing
of this package's to make.
An input kind beyond auto_cases.py's: "srf" {"pts": control points u by u, "nu": rows, "deg": [du, dv]}, "brep"
{"box": 15 numbers} or {"srf": ...} or {"mesh": {"v", "f"}} (every mesh face a brep face), "domain2" [u0, u1, v0, v1],
"node" (another component's output, its own inputs given the same way). A surface input is reparameterised (0 to 1 both
ways), as the engine's surfaces always are.
"""
EXTRA = {}


def one(kind, *v, flags=None):
    o = {"type": kind, "tree": {"{0}": [x if isinstance(x, dict) else list(x) if isinstance(x, (list, tuple)) else x for x in v]}}
    if flags:
        o["flags"] = flags
    return o


def N(*v): return one("number", *v)
def I(*v): return one("integer", *v)
def B(*v): return one("boolean", *v)
def P(*v): return one("point", *v)
def V(*v): return one("vector", *v)
def C(*v): return one("polyline", *v)
def PL(*v): return one("plane", *v)
def D(*v): return one("domain", *v)
def D2(*v): return one("domain2", *v)
def LN(*v): return one("line", *v)
def M(*v): return one("mesh", *v)
def S(*v): return one("srf", *v, flags=["reparam"])
def BR(*v): return one("brep", *v)
def NODE(key, *ins, out=0): return {"type": "node", "component": key, "inputs": list(ins), "out": out}      # the key: main() puts the GUID in


XY = [0, 0, 0, 1, 0, 0, 0, 1, 0]
TILT = [1, 2, 3, 0, 1, 0, 0, 0, 1]
SQ = [[0, 0, 0], [4, 0, 0], [4, 4, 0], [0, 4, 0], [0, 0, 0]]
EL = [[0, 0, 0], [6, 0, 0], [6, 2, 0], [2, 2, 0], [2, 5, 0], [0, 5, 0], [0, 0, 0]]
WARP = [[0, 0, 0], [4, 0, 1], [4, 4, 0], [0, 4, 1], [0, 0, 0]]
L = [[1, 1, 0], [5, 1, 0], [5, 4, 0]]
L2 = [[1, 1, 3], [5, 2, 3], [6, 5, 4]]
L3 = [[0, 0, 6], [5, 0, 6], [7, 4, 6]]
L4 = [[1, 0, 9], [4, 1, 8], [6, 3, 9]]
PROFILE = [[2, 0, 0], [3, 0, 1], [2.5, 0, 3]]
GRID = lambda nu, nv, z: [[2 * i, 1.5 * j, z(i, j)] for i in range(nu) for j in range(nv)]
S1 = {"pts": [[0, 0, 0], [0, 3, 0], [4, 0, 0], [4, 3, 1]], "nu": 2, "deg": [1, 1]}
SF = {"pts": GRID(3, 3, lambda i, j: 0), "nu": 3, "deg": [1, 1]}
BUMP = [[0, 1, 0, 0], [1, 2, 1, 0], [0, 1, 3, 1], [0, 0, 1, 2]]
S3 = {"pts": GRID(4, 4, lambda i, j: BUMP[i][j]), "nu": 4, "deg": [3, 3]}
S4 = {"pts": GRID(5, 4, lambda i, j: 0.5 * ((i * 7 + j * 3) % 4)), "nu": 5, "deg": [3, 2]}
BOX = TILT + [0, 2, -1, 1, 0, 3]
CUBE = {"v": [[0, 0, 0], [2, 0, 0], [2, 2, 0], [0, 2, 0], [0, 0, 2], [2, 0, 2], [2, 2, 2], [0, 2, 2]],
        "f": [[0, 3, 2, 1], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7]]}
OPEN = {"v": CUBE["v"], "f": CUBE["f"][:5]}                               # a box without its lid
HOUSE = {"v": CUBE["v"] + [[1, 0, 3], [1, 2, 3]], "f": CUBE["f"][:5] + [[4, 5, 8], [6, 7, 9], [5, 6, 9, 8], [7, 4, 8, 9]]}      # a roof: two slopes, a convex ridge
STEP = {"v": [[0, 0, 0], [4, 0, 0], [4, 2, 0], [0, 2, 0], [2, 0, 0], [2, 2, 0], [4, 0, 1], [4, 2, 1], [2, 0, 1], [2, 2, 1]],
        "f": [[0, 4, 5, 3], [4, 8, 9, 5], [8, 6, 7, 9]]}                 # three faces: a floor, a step up, a top
LOFT = [C(L, L2, L3)]
PTS16 = GRID(4, 4, lambda i, j: BUMP[i][j])
SPH = [[3, 0, 0], [0, 3, 0], [-3, 0, 0], [0, -3, 0], [0, 0, 3], [0, 0, -3], [2.1, 2.1, 0.2], [1.7, -1.7, 1.7]]


def opts(closed=False, t=0):
    return NODE("Surface/Freeform/Loft Options", B(closed), B(False), I(0), N(0), I(t))


SHAPES = {
    "Surface/Freeform/Surface From Points": [[P(*PTS16), I(4), B(False)], [P(*PTS16), I(4), B(True)], [P(*GRID(3, 3, lambda i, j: i * j * 0.5)), I(3), B(False)], [P(*GRID(5, 3, lambda i, j: (i % 2) * j)), I(5), B(False)], [P(*GRID(5, 3, lambda i, j: (i % 2) * j)), I(5), B(True)]],
    "Surface/Freeform/Loft": [[C(L, L2, L3), opts(t=0)], [C(L, L2, L3), opts(t=1)], [C(L, L2, L3), opts(t=2)], [C(L, L2, L3), opts(t=3)], [C(L, L2, L3, L4), opts(t=0)], [C(L, L2, L3, L4), opts(t=1)],
                              [C(L, L2, L3, L4), opts(t=5)], [C(L, L2, L3, L4), opts(True, 0)], [C(L, L2, L3, L4), opts(True, 3)], [C(L, L2, L3, L4), None], [C(L, L2), opts(t=0)], [C(L, L2, L3, L4), opts(t=4)]],
    "Surface/Freeform/Control Point Loft": [[C(L, L2, L3), I(3)], [C(L, L2, L3), I(1)], [C(L, L2, L3, L4), I(3)], [C(L, L2, L3, L4), I(2)], [C(L, L2), I(3)]],
    "Surface/Freeform/Edge Surface": [[C([[0, 0, 0], [4, 0, 0]]), C([[4, 0, 0], [4, 3, 0]]), C([[4, 3, 0], [0, 3, 0]]), C([[0, 3, 0], [0, 0, 0]])], [C([[0, 0, 0], [4, 0, 0]]), C([[4, 0, 0], [4, 3, 1]]), C([[4, 3, 1], [0, 3, 0]]), C([[0, 3, 0], [0, 0, 0]])],
                                      [C([[0, 0, 0], [4, 0, 0]]), C([[0, 3, 1], [4, 3, 0]]), None, None], [C(L), C(L2), None, None]],
    "Surface/Freeform/Extrude Linear": [[C(SQ), PL(XY), LN([[0, 0, 0], [0, 0, 2]]), None], [C(L), PL(XY), LN([[1, 1, 0], [2, 1, 3]]), None], [C(SQ), PL(XY), LN([[0, 0, 0], [0, 0, 2]]), PL(TILT)], [C(L), None, LN([[0, 0, 0], [0, 0, 2]]), PL([5, 5, 0, 0, 1, 0, -1, 0, 0])]],
    "Surface/Freeform/Revolution": [[C(PROFILE), LN([[0, 0, 0], [0, 0, 1]]), D([0, 6.283185307179586])], [C(PROFILE), LN([[0, 0, 0], [0, 0, 1]]), D([0, 1.5707963267948966])], [C([[2, 0, 0], [2, 0, 3]]), LN([[0, 0, 0], [0, 0, 5]]), D([0.5, 2])], [C(L), LN([[0, 0, 0], [1, 0, 0]]), D([0, 3.141592653589793])]],
    "Surface/Freeform/Rail Revolution": [[C(PROFILE), C([[2, 0, 0], [0, 3, 0], [-2, 0, 0]]), LN([[0, 0, 0], [0, 0, 1]]), B(False)], [C(PROFILE), C([[2, 0, 0], [0, 3, 0], [-2, 0, 0]]), LN([[0, 0, 0], [0, 0, 1]]), B(True)]],
    "Surface/Freeform/Sweep2": [[C([[0, 0, 0], [10, 0, 0]]), C([[0, 4, 0], [10, 4, 0]]), C([[0, 0, 0], [0, 2, 1], [0, 4, 0]]), B(False)], [C([[0, 0, 0], [10, 0, 0]]), C([[0, 4, 0], [10, 6, 0]]), C([[0, 0, 0], [0, 2, 1], [0, 4, 0]]), B(False)],
                                [C([[0, 0, 0], [10, 0, 0]]), C([[0, 4, 0], [10, 6, 0]]), C([[0, 0, 0], [0, 2, 1], [0, 4, 0]]), B(True)]],
    "Surface/Freeform/Fragment Patch": [[C(SQ)], [C(EL)], [C(WARP)]],
    "Surface/Freeform/Network Surface": [[C([[0, 0, 0], [0, 4, 0]], [[3, 0, 1], [3, 4, 1]], [[6, 0, 0], [6, 4, 0]]), C([[0, 0, 0], [3, 0, 1], [6, 0, 0]], [[0, 4, 0], [3, 4, 1], [6, 4, 0]]), I(1)]],
    "Surface/Freeform/Pipe Variable": [[C([[0, 0, 0], [10, 0, 0]]), N(0, 1), N(1, 2), I(0), B(False)], [C([[0, 0, 0], [10, 0, 0]]), N(0, 0.5, 1), N(1, 2, 1), I(0), B(False)], [C([[0, 0, 0], [10, 0, 0]]), N(0, 1), N(1, 1), I(1), B(False)]],
    "Surface/Primitive/Plane Through Shape": [[PL(XY), C(L2), N(0)], [PL(TILT), C(L2), N(1)], [PL(XY), BR({"box": BOX}), N(0.5)]],
    "Surface/Primitive/Quad Sphere": [[None, N(2)], [PL(TILT), N(1)]],
    "Surface/Primitive/Sphere 4Pt": [[P([3, 0, 0]), P([0, 3, 0]), P([-3, 0, 0]), P([0, 0, 3])], [P([1, 2, 3]), P([4, 2, 1]), P([2, 5, 2]), P([3, 3, 6])], [P([0, 0, 0]), P([1, 0, 0]), P([0, 1, 0]), P([1, 1, 0])]],
    "Surface/Primitive/Sphere Fit": [[P(*SPH)], [P(*[[x + 1, y - 2, z + 0.5] for x, y, z in SPH[:6]])]],
    "Surface/Analysis/Dimensions": [[S(S3)], [S(S1)], [S(S4)]],
    "Surface/Analysis/Is Planar": [[S(SF), B(True)], [S(S3), B(True)], [S(S1), B(False)]],
    "Surface/Analysis/Surface Points": [[S(S3)], [S(S4)], [S(SF)]],
    "Surface/Analysis/Evaluate Surface": [[S(S3), P([0.3, 0.6, 0])], [S(S1), P([0.5, 0.25, 0])], [S(S4), P([0.7, 0.2, 0], [0, 1, 0])]],
    "Surface/Analysis/Surface Closest Point": [[P([2, 2, 5]), S(S3)], [P([1, 1, 3]), S(S1)], [P([9, 9, 0]), S(S3)]],
    "Surface/Analysis/Brep Closest Point": [[P([5, 3, 1]), BR({"box": BOX})], [P([1.5, 0.5, 0.2]), BR({"mesh": CUBE})], [P([2, 2, 5]), BR({"srf": S3})]],
    "Surface/Analysis/Point In Brep": [[BR({"mesh": CUBE}), P([1, 1, 1]), B(False)], [BR({"mesh": CUBE}), P([3, 1, 1]), B(False)], [BR({"mesh": CUBE}), P([1, 1, 2]), B(True)], [BR({"mesh": CUBE}), P([1, 1, 2]), B(False)], [BR({"box": BOX}), P([1.5, 2.5, 4]), B(False)]],
    "Surface/Analysis/Point In Breps": [[BR({"mesh": CUBE}, {"box": BOX}), P([1.5, 2.5, 4]), B(False)], [BR({"mesh": CUBE}, {"box": BOX}), P([9, 9, 9]), B(False)], [BR({"mesh": CUBE}, {"box": BOX}), P([1, 1, 1]), B(False)]],
    "Surface/Analysis/Shape In Brep": [[BR({"mesh": CUBE}), C([[0.5, 0.5, 0.5], [1.5, 1.5, 1.5]])], [BR({"mesh": CUBE}), C([[1, 1, 1], [5, 1, 1]])], [BR({"mesh": CUBE}), C([[3, 1, 1], [5, 1, 1]])]],
    "Surface/Analysis/Area Moments": [[M(CUBE)], [C(SQ)], [BR({"mesh": OPEN})]],
    "Surface/Analysis/Volume Moments": [[M(CUBE)], [BR({"box": BOX})]],
    "Surface/Analysis/Principal Curvature": [[S(S3), P([0.3, 0.6, 0])], [S(S1), P([0.5, 0.5, 0])], [S(S4), P([0.4, 0.5, 0])]],
    "Surface/Analysis/Surface Curvature": [[S(S3), P([0.3, 0.6, 0])], [S(S1), P([0.5, 0.5, 0])], [S(S4), P([0.4, 0.5, 0])]],
    "Surface/Analysis/Osculating Circles": [[S(S3), P([0.3, 0.6, 0])], [S(S4), P([0.4, 0.5, 0])]],
    "Surface/Analysis/Brep Edges": [[BR({"mesh": CUBE})], [BR({"mesh": OPEN})], [BR({"srf": S1})], [BR({"mesh": STEP})]],
    "Surface/Analysis/Brep Topology": [[BR({"mesh": CUBE})], [BR({"mesh": OPEN})]],
    "Surface/Analysis/Deconstruct Brep": [[BR({"mesh": CUBE})], [BR({"mesh": OPEN})], [BR({"srf": S1})]],
    "Surface/Analysis/Brep Wireframe": [[BR({"srf": S1}), I(1)], [BR({"srf": S1}), I(3)], [BR({"mesh": CUBE}), I(2)]],
    "Surface/Util/Divide Surface": [[S(S3), I(3), I(2)], [S(S1), I(2), I(2)], [S(S4), I(1), I(4)]],
    "Surface/Util/Surface Frames": [[S(S3), I(2), I(3)], [S(S1), I(1), I(1)]],
    "Surface/Util/Isotrim": [[S(S3), D2([0.2, 0.7, 0, 0.5])], [S(S1), D2([0, 0.5, 0.5, 1])]],
    "Surface/Util/Reverse Surface": [[S(S3), B(True), B(False), B(False)], [S(S3), B(False), B(True), B(False)], [S(S3), B(False), B(False), B(True)], [S(S4), B(True), B(True), B(False)]],
    "Surface/Util/Transpose Surface": [[S(S3)], [S(S4)]],
    "Surface/Util/Brep Join": [[BR({"mesh": {"v": CUBE["v"], "f": CUBE["f"][:3]}}, {"mesh": {"v": CUBE["v"], "f": CUBE["f"][3:]}})], [BR({"mesh": OPEN}, {"box": BOX})]],
    "Surface/Util/Cap Holes": [[BR({"mesh": OPEN})], [BR({"mesh": CUBE})], [BR({"mesh": {"v": CUBE["v"], "f": CUBE["f"][1:5]}})]],
    "Surface/Util/Cap Holes Ex": [[BR({"mesh": OPEN})], [BR({"mesh": CUBE})], [BR({"mesh": {"v": CUBE["v"], "f": CUBE["f"][1:5]}})]],
    "Surface/Util/Merge Faces": [[BR({"mesh": {"v": [[0, 0, 0], [2, 0, 0], [4, 0, 0], [0, 2, 0], [2, 2, 0], [4, 2, 0]], "f": [[0, 1, 4, 3], [1, 2, 5, 4]]}})], [BR({"mesh": CUBE})]],
    "Surface/Util/Offset Surface Loose": [[S(S3), N(1), B(False)], [S(S1), N(-0.5), B(False)]],
    "Surface/Util/Convex Edges": [[BR({"mesh": CUBE})], [BR({"mesh": HOUSE})], [BR({"mesh": STEP})]],
    "Surface/Util/Edges from Directions": [[BR({"mesh": CUBE}), V([0, 0, 1]), B(True), N(0.1)], [BR({"mesh": CUBE}), V([1, 0, 0], [0, 1, 0]), B(False), N(0.1)]],
    "Surface/Util/Edges from Faces": [[BR({"mesh": CUBE}), P([1, 1, 2])], [BR({"mesh": CUBE}), P([1, 1, 2], [0, 1, 1])]],
    "Surface/Util/Edges from Length": [[BR({"mesh": HOUSE}), N(0), N(2.1)], [BR({"mesh": HOUSE}), N(1.5), N(9)]],
    "Surface/Util/Edges from Linearity": [[BR({"mesh": CUBE}), N(0), N(1)], [BR({"srf": S3}), N(0), N(1)]],
    "Surface/Util/Edges from Points": [[BR({"mesh": CUBE}), P([0, 0, 0], [2, 0, 0]), I(1), N(0.01)], [BR({"mesh": CUBE}), P([0, 0, 0], [2, 0, 0]), I(2), N(0.01)]],
    "Mesh/Util/Mesh Surface": [[S(S3), I(4), I(3), B(True), B(False)], [S(S1), I(2), I(2), B(False), B(True)], [S(S4), I(3), I(3), B(False), B(False)]],
    "Curve/Spline/Iso Curve": [[S(S3), P([0.3, 0.6, 0])], [S(S1), P([0.5, 0.25, 0])]],
    "Curve/Spline/Curve On Surface": [[S(S3), P([0.1, 0.1, 0], [0.5, 0.8, 0], [0.9, 0.3, 0]), B(False)], [S(S3), P([0.1, 0.1, 0], [0.5, 0.8, 0], [0.9, 0.3, 0]), B(True)]],
    "Curve/Spline/Geodesic": [[S(S3), P([0.1, 0.1, 0]), P([0.9, 0.8, 0])]],
    "Curve/Util/Offset on Srf": [[C([[1, 1, 0], [5, 2, 0]]), N(0.5), S(SF)]],
}

# The second batch (python extra_cases_p9.py more -> cases/p9_more.json): lofts through straight lines (one face, so its
# NURBS shows how each loft type spaces and ends its sections), Isotrim again, Edge Surface of three edges.
LA, LB, LC, LD, LE = [[0, 0, 0], [4, 0, 0]], [[0, 1, 2], [4, 2, 2.5]], [[0, 3, 3], [4, 3.5, 3]], [[0, 5, 2], [4, 6, 1]], [[0, 8, 0], [4, 8, 0.5]]
MORE = {
    "Surface/Freeform/Loft": [[C(LA, LB, LC), opts(t=0)], [C(LA, LB, LC, LD), opts(t=0)], [C(LA, LB, LC, LD, LE), opts(t=0)], [C(LA, LB, LC, LD), opts(t=2)],
                              [C(LA, LB, LC, LD, LE), opts(t=2)], [C(LA, LB, LC, LD), opts(t=5)], [C(LA, LB, LC, LD, LE), opts(t=5)], [C(LA, LB, LC, LD), opts(t=1)],
                              [C(LA, LB, LC, LD), opts(True, 0)], [C(LA, LB, LC), opts(True, 0)], [C(LA, LB, LC, LD), opts(True, 1)], [C(LA, LB, LC, LD), opts(True, 5)]],
    "Surface/Util/Isotrim": [[S(S3), D2([0.2, 0.7, 0, 0.5])], [S(S1), D2([0, 0.5, 0.5, 1])], [S(S4), D2([0.6, 0.1, 0.3, 0.9])]],
    "Surface/Freeform/Edge Surface": [[C(LA), C([[4, 0, 0], [2, 4, 1]]), C([[2, 4, 1], [0, 0, 0]]), None]],
}

GUID = {}


def main():
    import json
    import sys
    from pathlib import Path
    more = sys.argv[1:2] == ["more"]
    table, tag, out = (MORE, "p9b", "p9_more") if more else (SHAPES, "p9", "p9_shapes")
    here = Path(__file__).resolve().parent
    rows = json.loads((here.parents[1] / "plans" / "node_editor" / "gh_components.json").read_text(encoding="utf-8"))["components"]
    for r in rows:
        GUID.setdefault(r["tab"] + "/" + r["panel"] + "/" + r["name"], r["guid"])
    for rows_ in table.values():                                            # a node source names its component by key until GUID is known
        for ins in rows_:
            for k, spec in enumerate(ins):
                if spec and spec.get("type") == "node" and spec["component"] in GUID:
                    spec["component"] = GUID[spec["component"]]
    done = []
    for key, rows_ in table.items():
        for j, ins in enumerate(rows_):
            c = {"name": f"{key} · {tag} {j + 1}", "component": GUID[key], "key": key, "inputs": ins}
            if j == 0 and not more:
                c["defaults"] = True
            done.append(c)
    (here / "cases" / f"{out}.json").write_text(json.dumps(done, ensure_ascii=False, indent=0), encoding="utf-8")
    print(out, len(done), "cases,", len(table), f"nodes  (after make_fixtures.py: move fixtures/{out}.json into fixtures/p9/)")


if __name__ == "__main__":
    main()
