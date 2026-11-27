"""Cases written by hand for wave 2 (meshes, surfaces, triangulation, intersections). Made-up geometry only.

EXTRA: nodes whose inputs and outputs are numbers, points and curves. Read by auto_cases.py:
    .venv/Scripts/python.exe tests/gh_parity/auto_cases.py --pack wave2 "<PACK>" w2     (PACK: below)
    py -3.11 tests/gh_parity/make_fixtures.py auto_pack_wave2                           (compared by tests/graph/nodes.test.mjs)
SHAPES: nodes that take or give a mesh, a face, a box, a surface or a brep, which nodes.test.mjs cannot compare yet:
    .venv/Scripts/python.exe tests/gh_parity/extra_cases_wave2.py                       (writes cases/wave2_shapes.json)
    py -3.11 tests/gh_parity/make_fixtures.py wave2_shapes                              (compared by tests/graph/wave2.test.mjs)
A mesh is {"v": [points], "f": [[a, b, c] or [a, b, c, d]]}; a face [a, b, c(, d)]; a box a plane and three from-to (15 numbers).
"""
PACK = r"^Intersect/(Mathematical/(Curve \| Line|Line \| Line|Curve \| Plane|Line \| Plane|Plane \| Plane|Plane \| Plane \| Plane)|Physical/(Curve \| Curve|Curve \| Self|Multiple Curves))$|^Mesh/Triangulation/(Convex Hull|Delaunay Edges|Voronoi|Proximity 2D|Proximity 3D|QuadTree)$"


def one(kind, *v):
    return {"type": kind, "tree": {"{0}": [x if isinstance(x, dict) else list(x) if isinstance(x, (list, tuple)) else x for x in v]}}


def N(*v): return one("number", *v)
def I(*v): return one("integer", *v)
def B(*v): return one("boolean", *v)
def P(*v): return one("point", *v)
def V(*v): return one("vector", *v)
def C(*v): return one("polyline", *v)
def PL(*v): return one("plane", *v)
def D(*v): return one("domain", *v)
def LN(*v): return one("line", *v)
def M(*v): return one("mesh", *v)
def F(*v): return one("face", *v)
def BX(*v): return one("box", *v)
def CO(*v): return one("colour", *v)


XY = [0, 0, 0, 1, 0, 0, 0, 1, 0]
TILT = [1, 2, 3, 0, 1, 0, 0, 0, 1]
A = [[0, 0, 0], [4, 0, 0], [4, 3, 0], [0, 3, 2]]
SQ = [[0, 0, 0], [4, 0, 0], [4, 4, 0], [0, 4, 0], [0, 0, 0]]
IN = [[1, 1, 0], [2, 1, 0], [2, 2, 0], [1, 2, 0], [1, 1, 0]]
L = [[1, 1, 0], [5, 1, 0], [5, 4, 0]]
L2 = [[1, 1, 3], [5, 2, 3], [6, 5, 4]]
LINE = [[0, 0, 0], [10, 0, 0]]
EL = [[0, 0, 0], [6, 0, 0], [6, 2, 0], [2, 2, 0], [2, 5, 0], [0, 5, 0], [0, 0, 0]]
RECT = [[0, 0, 0], [4, 0, 0], [4, 3, 0], [0, 3, 0], [0, 0, 0]]
RECT2 = [[1, 2, 3], [1, 5, 3], [1, 5, 5], [1, 2, 5], [1, 2, 3]]
X1 = [[0, 0, 0], [4, 4, 0], [8, 0, 0]]
X2 = [[0, 3, 0], [8, 3, 0]]
X3 = [[0, 1, 0], [8, 1, 0], [8, 2, 0], [0, 2, 0]]
BOW = [[0, 0, 0], [4, 4, 0], [4, 0, 0], [0, 4, 0]]
KNOT = [[0, 0, 0], [6, 0, 0], [6, 4, 0], [2, 4, 0], [2, -2, 0], [4, -2, 0], [4, 6, 0]]
PTS = [[0, 0, 0], [4, 0, 0], [5, 3, 0], [2, 5, 0], [-1, 3, 0], [2, 2, 0], [3, 1, 0]]
PTS4 = [[0.3, 0.1, 0], [4.1, 0.4, 0], [5.2, 3.3, 0], [1.7, 5.4, 0], [-1.2, 2.6, 0], [2.3, 2.1, 0], [3.4, 0.9, 0], [0.8, 3.9, 0], [6.1, 1.2, 0]]      # no two distances alike
PTS5 = [[x, y, 0.3 * k] for k, (x, y, _) in enumerate(PTS4)]
PTS3 = [[0, 0, 1], [4, 0, 0], [5, 3, 2], [2, 5, 0.5], [-1, 3, 1.5], [2, 2, 3], [3, 1, -1]]
M1 = {"v": [[0, 0, 0], [4, 0, 0], [4, 3, 0], [0, 3, 0], [6, 1.5, 1]], "f": [[0, 1, 2, 3], [1, 4, 2]]}
TET = {"v": [[0, 0, 0], [2, 0, 0], [0, 2, 0], [0, 0, 2]], "f": [[0, 2, 1], [0, 1, 3], [1, 2, 3], [0, 3, 2]]}
SPLIT = {"v": [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 0, 0], [1, 1, 0.5], [0, 1, 0]], "f": [[0, 1, 2], [3, 4, 5]]}
TWO = {"v": TET["v"] + [[5, 0, 0], [6, 0, 0], [5, 1, 0]], "f": TET["f"] + [[4, 5, 6]]}
RED, GREEN, BLUE = [255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255]
BOX = TILT + [0, 2, -1, 1, 0, 3]

EXTRA = {
    "Intersect/Physical/Curve | Curve": [[C(X1), C(X2)], [C(X1), C(X3)], [C(X1), C([[0, 9, 0], [8, 9, 0]])], [C(X1), C([[0, 3, 1], [8, 3, 1]])], [C(A), C([[2, -1, 0], [2, 4, 0], [5, 2, 0], [-1, 2, 0]])]],
    "Intersect/Mathematical/Curve | Line": [[C(X1), LN([[0, 3, 0], [8, 3, 0]])], [C(X1), LN([[5, 3, 0], [6, 3, 0]])], [C(X3), LN([[1, 0, 0], [1, 0.5, 0]])], [C(X1), LN([[0, 3, 1], [8, 3, 1]])]],
    "Intersect/Mathematical/Curve | Plane": [[C(X1), PL([0, 2, 0, 1, 0, 0, 0, 0, 1])], [C(A), PL([0, 0, 1, 1, 0, 0, 0, 1, 0])], [C(X1), PL([0, 9, 0, 1, 0, 0, 0, 0, 1])], [C(KNOT), PL([3, 0, 0, 0, 1, 0, 0, 0, 1])]],
    "Intersect/Mathematical/Line | Line": [[LN([[0, 0, 0], [4, 4, 0]]), LN([[0, 4, 0], [4, 0, 0]])], [LN([[0, 0, 0], [4, 4, 0]]), LN([[0, 4, 1], [4, 0, 1]])], [LN([[0, 0, 0], [1, 1, 0]]), LN([[0, 4, 0], [1, 3, 0]])],
                                           [LN([[0, 0, 0], [4, 0, 0]]), LN([[0, 1, 0], [4, 1, 0]])], [LN([[0, 0, 0], [4, 2, 1]]), LN([[1, 5, 0], [3, -2, 4]])]],
    "Intersect/Mathematical/Line | Plane": [[LN([[0, 0, -1], [2, 2, 3]]), PL(XY)], [LN([[0, 0, 1], [2, 2, 3]]), PL(XY)], [LN([[0, 0, 1], [2, 2, 1]]), PL(XY)], [LN([[0, 0, 0], [4, 6, 8]]), PL(TILT)]],
    "Intersect/Mathematical/Plane | Plane": [[PL(XY), PL(TILT)], [PL(XY), PL([0, 0, 5, 1, 0, 0, 0, 1, 0])], [PL([0, 0, 1, 1, 1, 0, 0, 0, 1]), PL([2, 0, 0, 0, 1, 0, 1, 0, 1])]],
    "Intersect/Mathematical/Plane | Plane | Plane": [[PL(XY), PL(TILT), PL([0, 5, 0, 1, 0, 0, 0, 0, 1])], [PL(XY), PL([0, 0, 5, 1, 0, 0, 0, 1, 0]), PL(TILT)]],
    "Intersect/Physical/Multiple Curves": [[C(X1, X2, X3)], [C(X1, BOW)], [C(X2, [[0, 9, 0], [8, 9, 0]])]],
    "Intersect/Physical/Curve | Self": [[C(BOW)], [C(KNOT)], [C(X1)], [C(SQ)]],
    "Mesh/Triangulation/Convex Hull": [[P(*PTS), None], [P(*PTS3), None], [P(*PTS3), PL(TILT)], [P([0, 0, 0], [1, 0, 0], [2, 0, 0], [2, 2, 0], [1, 2, 0], [0, 2, 0], [1, 1, 0]), None], [P(*PTS4), None], [P(*PTS5), PL(TILT)]],
    "Mesh/Triangulation/Delaunay Edges": [[P(*PTS), None], [P(*PTS3), None], [P([0, 0, 0], [3, 0, 0], [1, 2, 0]), None], [P(*PTS3), PL(TILT)], [P(*PTS4), None], [P(*PTS5), None]],
    "Mesh/Triangulation/Voronoi": [[P(*PTS), None, None, None], [P(*PTS), N(1.5), None, None], [P(*PTS), None, C([[-3, -2, 0], [7, -2, 0], [7, 7, 0], [-3, 7, 0], [-3, -2, 0]]), None], [P([0, 0, 0], [4, 1, 0]), None, None, None],
                                   [P(*PTS3), None, None, None], [P([1, 1, 0]), None, None, None],
                                   [P(*PTS4), None, None, PL(XY)], [P(*PTS4), None, C([[-3, -2, 0], [8, -2, 0], [8, 7, 0], [-3, 7, 0], [-3, -2, 0]]), None], [P(*PTS5), None, None, PL(XY)], [P(*PTS5), None, None, PL(TILT)]],
    "Mesh/Triangulation/Proximity 2D": [[P(*PTS), None, I(2), None, None], [P(*PTS), None, I(3), N(0), N(3.2)], [P(*PTS), None, I(6), N(2.5), N(4)], [P(*PTS3), None, I(2), None, None], [P(*PTS4), None, I(3), None, None], [P(*PTS5), None, I(8), N(1.5), N(4.5)], [P(*PTS5), PL(TILT), I(2), None, None]],
    "Mesh/Triangulation/Proximity 3D": [[P(*PTS3), I(2), None, None], [P(*PTS3), I(3), N(0), N(3.6)], [P(*PTS), I(6), N(2.5), N(4)], [P(*PTS5), I(3), None, None], [P(*PTS5), I(8), N(1.5), N(4.5)]],
    "Mesh/Triangulation/QuadTree": [[P(*PTS), None, B(False), I(2)], [P(*PTS), None, B(True), I(1)], [P(*PTS), None, B(False), I(5)], [P(*PTS3), None, B(False), I(1)], [P(*PTS4), None, B(False), I(2)], [P(*PTS5), PL(TILT), B(True), I(1)]],
}

SHAPES = {
    "Mesh/Primitive/Construct Mesh": [[P(*M1["v"]), F(*M1["f"]), None], [P(*M1["v"]), F(*M1["f"]), CO(RED, GREEN, BLUE, RED, GREEN)], [None, F([0, 1, 2, 3]), None], [P(*M1["v"]), F([0, 1, 2], [0, 2, 9]), None], [P(*M1["v"]), F(*M1["f"]), CO(RED)]],
    "Mesh/Primitive/Mesh Quad": [[I(0, 4), I(1, 5), I(2, 6), I(3, 7)]],
    "Mesh/Primitive/Mesh Triangle": [[I(0, 4), I(1, 5), I(2, 6)]],
    "Mesh/Analysis/Deconstruct Face": [[F([0, 1, 2, 3], [1, 4, 2])]],
    "Mesh/Analysis/Deconstruct Mesh": [[M(M1, TET)], [M(SPLIT)], [M(dict(M1, c=[RED, GREEN, BLUE, RED, GREEN]))]],
    "Mesh/Analysis/Face Normals": [[M(M1, TET)]],
    "Mesh/Analysis/Mesh Edges": [[M(M1)], [M(TET)], [M(SPLIT)], [M(TWO)]],
    "Mesh/Analysis/Face Boundaries": [[M(M1, TET)]],
    "Mesh/Analysis/Mesh Inclusion": [[M(TET), P([0.2, 0.2, 0.2], [3, 3, 3], [0.5, 0.5, 0]), B(False)], [M(TET), P([0.5, 0.5, 0]), B(True)]],
    "Mesh/Primitive/Mesh Plane": [[C(RECT), I(2), I(3)], [C(RECT2), I(1), I(1)], [C(RECT), I(3), I(1)]],
    "Mesh/Primitive/Mesh Box": [[BX(BOX), I(2), I(1), I(3)], [BX(XY + [0, 1, 0, 2, 0, 3]), I(1), I(1), I(1)]],
    "Mesh/Primitive/Mesh Sphere": [[None, N(2), I(4), I(6)], [PL(TILT), N(1), I(3), I(5)], [None, N(1), I(2), I(3)]],
    "Mesh/Primitive/Mesh Colours": [[M(M1), CO(RED, GREEN)], [M(M1), CO(RED, GREEN, BLUE, RED, GREEN)]],
    "Mesh/Util/Mesh Join": [[M(M1, TET)], [M(M1)], [M(dict(M1, c=[RED, GREEN, BLUE, RED, GREEN]), TET)]],
    "Mesh/Util/Triangulate": [[M(M1)], [M(TET)]],
    "Mesh/Util/Weld Mesh": [[M(SPLIT), N(3.141592653589793)], [M(SPLIT), N(0.1)], [M(M1), N(3.141592653589793)]],
    "Mesh/Util/Unweld Mesh": [[M(M1), N(0.1)], [M(TET), N(0.5)], [M(M1), N(3)]],
    "Mesh/Util/Flip Mesh": [[M(M1), B(True), B(True), B(True)], [M(M1), B(False), B(False), B(False)], [M(M1), B(True), B(False), B(False)]],
    "Mesh/Util/Cull Faces": [[M(M1), B(True, False)], [M(TET), B(False, True)]],
    "Mesh/Util/Delete Faces": [[M(TET), I(1)], [M(TET), I(0, 3, 3)]],
    "Mesh/Util/Cull Vertices": [[M(TET), B(True, True, True, False), B(True)], [M(TET), B(True, True, True, False), B(False)]],
    "Mesh/Util/Delete Vertices": [[M(M1), I(4), B(True)], [M(M1), I(0), B(True)], [M(M1), I(0), B(False)]],
    "Mesh/Util/Disjoint Mesh": [[M(TWO)], [M(TET)], [M(SPLIT)]],
    "Mesh/Triangulation/Delaunay Mesh": [[P(*PTS), None], [P(*PTS3), None], [P([0, 0, 0], [3, 0, 0], [1, 2, 0]), None]],
    "Intersect/Mathematical/Mesh | Ray": [[M(TET), P([0.3, 0.3, -1]), V([0, 0, 1])], [M(TET), P([0.3, 0.3, -1]), V([0, 0, -1])], [M(TET), P([0.3, 0.3, 0.2]), V([0, 0, 1])], [M(M1), P([5, 2, 9]), V([0, 0, -2])]],
    "Intersect/Mathematical/Mesh | Plane": [[M(TET), PL([0, 0, 0.5, 1, 0, 0, 0, 1, 0])], [M(M1), PL([2, 0, 0, 0, 1, 0, 0, 0, 1])], [M(TET), PL([0, 0, 5, 1, 0, 0, 0, 1, 0])]],
    "Intersect/Physical/Mesh | Curve": [[M(TET), C([[0.3, 0.3, -1], [0.3, 0.3, 3]])], [M(M1), C([[1, 1, -1], [1, 1, 1], [5, 1.5, 2], [5, 1.5, -1]])]],
    "Surface/Analysis/Area": [[M(M1, TET)], [C(SQ, EL)], [C(A)]],
    "Surface/Analysis/Volume": [[M(TET)], [M(M1)]],
    "Surface/Freeform/Extrude": [[C(A), V([0, 0, 2])], [C(SQ), V([1, 0, 3])], [C(L, LINE), V([0, 0, 1], [0, 2, 2])], [P([1, 2, 3]), V([0, 0, 2])]],
    "Surface/Freeform/Extrude Point": [[C(SQ), P([2, 2, 5])], [C(L), P([0, 0, 4])]],
    "Surface/Freeform/Extrude Along": [[C(SQ), C([[0, 0, 0], [0, 0, 3], [2, 0, 5]])], [C(L), C([[9, 9, 9], [9, 9, 11]])]],
    "Surface/Freeform/Loft": [[C(L, L2), None], [C(A, L2), None], [C(SQ, [[1, 1, 3], [3, 1, 3], [3, 3, 3], [1, 3, 3], [1, 1, 3]]), None], [C(L, L2, [[0, 0, 6], [5, 0, 6], [7, 4, 6]]), None]],
    "Surface/Freeform/Pipe": [[C(LINE), N(0.5), I(0), B(False)], [C(LINE), N(0.5), I(1), B(False)], [C(LINE), N(0.5), I(2), B(False)], [C(L), N(0.3), I(1), B(False)], [C(A), N(0.25), I(0), B(False)], [C(SQ), N(0.5), I(0), B(False)]],
    "Surface/Freeform/Boundary Surfaces": [[C(SQ)], [C(EL)], [C(SQ, IN)], [C(EL, [[10, 0, 0], [12, 0, 0], [11, 3, 0], [10, 0, 0]])], [C(RECT2)], [C(A)]],
    "Surface/Freeform/Ruled Surface": [[C(L), C(L2)], [C(LINE), C(A)], [C(LINE), C([[0, 3, 1], [10, 3, 1]])]],
    "Surface/Freeform/4Point Surface": [[P([0, 0, 0]), P([4, 0, 0]), P([4, 3, 0]), P([0, 3, 0])], [P([0, 0, 0]), P([4, 0, 0]), P([4, 3, 2]), P([0, 3, 0])], [P([0, 0, 0]), P([4, 0, 0]), P([4, 3, 2]), None]],
    "Surface/Freeform/Sum Surface": [[C(LINE), C([[0, 0, 0], [0, 3, 1]])], [C(L), C([[1, 1, 0], [1, 1, 2], [2, 1, 4]])]],
    "Surface/Util/Offset Surface": [[C(SQ), N(1), B(True)], [C(EL), N(-0.5), B(True)], [C(RECT2), N(2), B(False)]],
    "Surface/Util/Flip": [[C(SQ), None]],
    "Surface/Primitive/Plane Surface": [[None, D((-1, 2)), D((0, 3))], [PL(TILT), D((0, 2)), D((1, 4))]],
    "Surface/Primitive/Sphere": [[None, N(2)], [PL(TILT), N(0.5)]],
    "Surface/Primitive/Cylinder": [[None, N(1), N(3)], [PL(TILT), N(0.5), N(2)]],
    "Surface/Primitive/Cone": [[None, N(1), N(2)], [PL(TILT), N(0.5), N(3)]],
    "Surface/Primitive/Center Box": [[None, N(1), N(2), N(3)], [PL(TILT), N(1), N(2), N(0.5)]],
    "Surface/Primitive/Domain Box": [[None, None, None, None], [PL(TILT), D((0, 2)), D((-1, 1)), D((3, 1))]],
    "Surface/Primitive/Box 2Pt": [[P([0, 0, 0]), P([2, 3, 1]), None], [P([2, 3, 1]), P([0, 0, 0]), PL(TILT)]],
    "Surface/Primitive/Box Rectangle": [[C(RECT), D((0, 2))], [C(RECT2), D((1, -1))]],
    "Surface/Primitive/Bounding Box": [[C(A, L), None], [C(A, L), PL(TILT)], [M(M1, TET), None]],
    "Surface/Analysis/Box Corners": [[BX(BOX)]],
    "Surface/Analysis/Box Properties": [[BX(BOX)], [BX(XY + [0, 1, 0, 2, 0, 0])]],
    "Surface/Analysis/Deconstruct Box": [[BX(BOX)]],
    "Surface/Analysis/Evaluate Box": [[BX(BOX), N(0.25), N(0.5), N(1.5)]],
    "Surface/Freeform/Pipe Variable": [[C(LINE), N(0, 1), N(1, 2), I(0), None], [C(LINE), N(0, 0.5, 1), N(1, 2, 1), I(0), None], [C(L), N(0, 2), N(0.5, 1), I(1), None], [C(L), N(0, 1, 2), N(0.5, 1, 0.5), I(0), None]],
    "Surface/Freeform/Sweep1": [[C(LINE), C([[0, -0.5, -0.5], [0, 0.5, -0.5], [0, 0.5, 0.5], [0, -0.5, 0.5], [0, -0.5, -0.5]]), None], [C(L), C([[1, 0.5, -0.5], [1, 1.5, -0.5], [1, 1.5, 0.5], [1, 0.5, 0.5], [1, 0.5, -0.5]]), None],
                                [C(L), C([[1, 0.5, 0], [1, 1.5, 0]]), None], [C(L2), C([[1, 0.5, 3], [1, 1.5, 3]]), None]],
    "Mesh/Triangulation/OcTree": [[P(*PTS5), B(False), I(2)], [P(*PTS5), B(True), I(1)], [P(*PTS3), B(False), I(5)], [P(*PTS3), B(False), I(1)]],
    "Mesh/Util/Mesh Surface": [[C(SQ), I(2), I(3), B(False), B(False)]],
}


def main():
    import json
    from pathlib import Path
    here = Path(__file__).resolve().parent
    s = (here.parents[1] / "groundtrack" / "desktop_web" / "graph" / "nodes" / "ports.js").read_text(encoding="utf-8")
    table = json.loads(s[s.index("export const PORTS = ") + 21:].rstrip().rstrip(";"))
    done = [{"name": f"{key} · by hand {j + 1}", "component": table[key]["guid"], "key": key, "inputs": ins} for key, rows in SHAPES.items() for j, ins in enumerate(rows)]
    (here / "cases" / "wave2_shapes.json").write_text(json.dumps(done, ensure_ascii=False, indent=0), encoding="utf-8")
    print("wave2_shapes", len(done), "cases,", len(SHAPES), "nodes  (after make_fixtures.py: move fixtures/wave2_shapes.json into fixtures/wave2/)")


if __name__ == "__main__":
    main()
