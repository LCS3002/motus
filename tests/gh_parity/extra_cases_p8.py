"""Cases written by hand for package 8 (nodes/mesh2.js): the rest of the Mesh tab, mesh and solid booleans, what cuts a
mesh or a brep, and the Transform > Morph nodes. Made-up geometry only.

EXTRA: Morph nodes on points and curves (compared by tests/graph/nodes.test.mjs):
    .venv/Scripts/python.exe tests/gh_parity/auto_cases.py --pack p8 "<PACK>" w2                (PACK: below)
    py -3.11 tests/gh_parity/make_fixtures.py auto_pack_p8
SHAPES: nodes that take or give a mesh, a box or a brep, and nodes outside ports.js (compared by tests/graph/p8.test.mjs):
    .venv/Scripts/python.exe tests/gh_parity/extra_cases_p8.py                                 (writes cases/p8_shapes.json)
    py -3.11 tests/gh_parity/make_fixtures.py p8_shapes        then move fixtures/p8_shapes.json into fixtures/p8/
A node outside ports.js also gets a case with nothing wired in that records its inputs' defaults ("defaults").
A mesh is {"v": [points], "f": [[a, b, c] or [a, b, c, d]]}; a brep {"box": 15 numbers} or {"mesh": a mesh}.
"""
import math

PACK = r"^Transform/Morph/(Bend Deform|Maelstrom|Mirror Curve|Stretch|Taper|Twist|Point Deform|Spatial Deform|Spatial Deform \(custom\)|Flow)$"


def one(kind, *v):
    return {"type": kind, "tree": {"{0}": [x if isinstance(x, dict) else list(x) if isinstance(x, (list, tuple)) else x for x in v]}}


def N(*v): return one("number", *v)
def I(*v): return one("integer", *v)
def B(*v): return one("boolean", *v)
def T(*v): return one("text", *v)
def P(*v): return one("point", *v)
def V(*v): return one("vector", *v)
def C(*v): return one("polyline", *v)
def PL(*v): return one("plane", *v)
def LN(*v): return one("line", *v)
def ARC(*v): return {"type": "arc", "tree": {"{0}": [list(a) for a in v]}}
def M(*v): return one("mesh", *v)
def BX(*v): return one("box", *v)
def CO(*v): return one("colour", *v)
def BR(*v): return {"type": "brep", "tree": {"{0}": [x if "box" in x else {"mesh": x} for x in v]}}


def cube(x0, y0, z0, x1, y1, z1):
    v = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]
    return {"v": v, "f": [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]}


def ico(c, r, turn=0.3):
    t = (1 + 5 ** 0.5) / 2
    raw = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]
    f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
         [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]
    s, co, si = r / math.sqrt(1 + t * t), math.cos(turn), math.sin(turn)
    v = []
    for x, y, z in raw:                                   # turned about z, then about x, so no vertex lies on a cube's plane
        x, y = x * co - y * si, x * si + y * co
        y, z = y * co - z * si, y * si + z * co
        v.append([round(c[0] + s * x, 6), round(c[1] + s * y, 6), round(c[2] + s * z, 6)])
    return {"v": v, "f": f}


def grid(z, quads=True, colours=None):
    n = len(z)
    v = [[i, j, z[i][j]] for i in range(n) for j in range(n)]
    f = []
    for i in range(n - 1):
        for j in range(n - 1):
            a = i * n + j
            f += [[a, a + n, a + n + 1, a + 1]] if quads else [[a, a + n, a + n + 1], [a, a + n + 1, a + 1]]
    out = {"v": v, "f": f}
    if colours:
        out["c"] = colours
    return out


XY = [0, 0, 0, 1, 0, 0, 0, 1, 0]
TILT = [1, 2, 3, 0, 1, 0, 0, 0, 1]
RED, GREEN, BLUE, WHITE = [255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255], [255, 255, 255, 255]
A, Bc, Cc, D = cube(0, 0, 0, 2, 2, 2), cube(1, 1, 1, 3, 3, 3), cube(0.5, 0.5, -1, 1.5, 1.5, 3), cube(2, 0, 0, 4, 2, 2)
FAR, NEAR = cube(5, 5, 5, 6, 6, 6), cube(2.3, 0, 0, 3, 1, 1)
ICO = ico([2.05, 1.93, 2.11], 1.0)
BOXA, BOXB, BOXC, BOXD = {"box": XY + [0, 2, 0, 2, 0, 2]}, {"box": XY + [1, 3, 1, 3, 1, 3]}, {"box": XY + [0.5, 1.5, 0.5, 1.5, -1, 3]}, {"box": XY + [2, 4, 0, 2, 0, 2]}
CUT = {"v": [[-1, -1, 0.7], [3, -1, 0.7], [3, 3, 0.7], [-1, 3, 0.7]], "f": [[0, 1, 2, 3]]}
CUT2 = {"v": [[1.2, -1, -1], [1.2, 3, -1], [1.2, 3, 3], [1.2, -1, 3]], "f": [[0, 1, 2, 3]]}
Z4 = [[0, 0.2, 0.1, 0], [0.3, 1, 0.8, 0.1], [0.1, 0.9, 0.7, 0.2], [0, 0.1, 0.3, 0]]
GRID, GRIDT, FLAT = grid(Z4), grid(Z4, False), grid([[0] * 4 for _ in range(4)], False)
GRIDC = grid(Z4, True, [RED, GREEN, BLUE, WHITE] * 4)
TET = {"v": [[0, 0, 0], [2, 0, 0], [0, 2, 0], [0, 0, 2]], "f": [[0, 2, 1], [0, 1, 3], [1, 2, 3], [0, 3, 2]]}
TETFLIP = {"v": TET["v"], "f": [[0, 2, 1], [0, 3, 1], [1, 2, 3], [0, 3, 2]]}
GRIDFLIP = dict(GRID, f=[f if k != 4 else f[::-1] for k, f in enumerate(GRID["f"])])
M1 = {"v": [[0, 0, 0], [4, 0, 0], [4, 3, 0], [0, 3, 0], [6, 1.5, 1]], "f": [[0, 1, 2, 3], [1, 4, 2]]}
NEARV = {"v": [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1.01, 0.005, 0], [1, 1, 0.2], [0.004, 1.003, 0]], "f": [[0, 1, 2], [3, 4, 5]]}
FACES = [{"v": [A["v"][i] for i in f], "f": [[0, 1, 2, 3]]} for f in A["f"]]
PTS = [[0, 0, 0], [4, 0, 0], [5, 3, 0], [2, 5, 0], [-1, 3, 0], [2, 2, 0], [3, 1, 0]]
PTS3 = [[0, 0, 1], [4, 0, 0], [5, 3, 2], [2, 5, 0.5], [-1, 3, 1.5], [2, 2, 3], [3, 1, -1]]
CORNERS = [[x, y, z] for x in (0, 2) for y in (0, 2) for z in (0, 2)] + [[1, 1, 1], [1, 1, 0], [0.5, 0.3, 0.9]]
RECT10 = [[0, 0, 0], [10, 0, 0], [10, 8, 0], [0, 8, 0], [0, 0, 0]]
G1 = [[2, 2, 0], [7, 3, 0], [4, 6, 0]]
G2 = [[1, 1, 0], [3, 3, 0], [8, 1, 0], [6, 5, 0], [3, 7, 0], [9, 7, 0]]
PTSM = [[0, 0, 0], [1, 0.5, 0], [2, -0.5, 0.3], [3, 1, 0.2], [4, 0, -0.4], [5, 0.3, 0.5], [6, -1, 0], [-1, 0.5, 0.2], [7.5, 0.2, 0.1]]
RAD = [[0.5, 0, 0], [1, 0, 0], [1.5, 0.5, 0], [2, 1, 0.5], [3, 0, 1], [4, 0, 0], [5, 1, 0], [0, 2.5, 0]]
CRV = [[0, 0, 0], [2, 0.5, 0], [4, 0, 0.5], [6, 0.5, 0]]
CRV2 = [[0, 0, 0], [3, 1, 0], [6, 0, 0]]
AXIS = [[0, 0, 0], [6, 0, 0]]
ARC1 = [XY, 4, 0, 1.2]
ARC2 = [[1, 0, 0, 1, 0, 0, 0, 0, 1], 3, 0.3, 2.0]
HP = math.pi / 2

EXTRA = {
    "Transform/Morph/Bend Deform": [[P(*PTSM), ARC(ARC1)], [C(CRV), ARC(ARC1)], [P(*PTSM), ARC(ARC2)]],
    "Transform/Morph/Maelstrom": [[P(*RAD), PL(XY), N(1), N(4), N(HP), B(False)], [P(*RAD), PL(TILT), N(0.5), N(3), N(1), B(False)], [P(*RAD), PL(XY), N(4), N(1), N(HP), B(False)],
                                  [C(CRV), PL(XY), N(1), N(4), N(HP), B(True)]],
    "Transform/Morph/Mirror Curve": [[P(*PTSM), C(CRV2), B(True)], [P(*PTSM), C(CRV2), B(False)], [C([[1, 2, 0], [2, 3, 0], [4, 2.5, 0]]), C(CRV2), B(True)]],
    "Transform/Morph/Stretch": [[P(*PTSM), LN([[0, 0, 0], [4, 0, 0]]), N(8), B(False)], [P(*PTSM), LN([[1, 0, 0], [1, 3, 0]]), N(1.5), B(False)], [C(CRV), LN([[0, 0, 0], [4, 0, 0]]), N(6), B(True)]],
    "Transform/Morph/Taper": [[P(*PTSM), LN(AXIS), N(1), N(3), B(False), B(False), B(False)], [P(*PTSM), LN(AXIS), N(1), N(3), B(True), B(False), B(False)],
                              [P(*PTSM), LN(AXIS), N(1), N(3), B(False), B(True), B(False)], [P(*PTSM), LN(AXIS), N(2), N(0.5), B(False), B(False), B(False)],
                              [C(CRV), LN(AXIS), N(1), N(2), B(False), B(False), B(True)]],
    "Transform/Morph/Twist": [[P(*PTSM), LN(AXIS), N(HP), B(False), B(False)], [P(*PTSM), LN(AXIS), N(HP), B(True), B(False)], [C(CRV), LN(AXIS), N(1), B(False), B(True)],
                              [C(CRV), LN(AXIS), N(1), B(False), B(False)], [P(*PTSM), LN([[1, 0, -1], [1, 0, 3]]), N(2), B(False), B(False)]],
    "Transform/Morph/Point Deform": [[P(*PTSM), P([1, 0, 0], [4, 0, 0]), V([0, 1, 0], [0, 0, 2])], [P(*PTSM), P([2, 0, 0]), V([1, 1, 0])], [C(CRV), P([2, 0.5, 0], [5, 0, 0]), V([0, 0, 1], [0, 1, 0])]],
    "Transform/Morph/Spatial Deform": [[P(*PTSM), P([1, 0, 0], [4, 0, 0]), V([0, 1, 0], [0, 0, 2])], [P(*PTSM), P([2, 0, 0]), V([1, 1, 0])]],
    "Transform/Morph/Spatial Deform (custom)": [[P(*PTSM), P([1, 0, 0], [4, 0, 0]), V([0, 1, 0], [0, 0, 2]), T("1.0/x")], [P(*PTSM), P([1, 0, 0], [4, 0, 0]), V([0, 1, 0], [0, 0, 2]), T("1/(x*x)")],
                                                [P(*PTSM), P([2, 0, 0]), V([1, 1, 0]), T("exp(-x)")]],
    "Transform/Morph/Flow": [[P(*PTSM), C(AXIS), C(CRV), B(False), B(False), B(True), B(False)], [P(*PTSM), C(AXIS), C(CRV), B(False), B(False), B(False), B(False)],
                             [P(*PTSM), C(AXIS), C(CRV), B(True), B(False), B(True), B(False)], [P(*PTSM), C([[0, 0, 0], [3, 0, 0]]), C(CRV2), B(False), B(False), B(True), B(False)]],
}

SHAPES = {
    "Intersect/Shape/Mesh Union": [[M(A, Bc)], [M(A, D)], [M(A, FAR)], [M(A, Bc, ICO)]],
    "Intersect/Shape/Mesh Difference": [[M(A), M(Bc)], [M(A), M(Cc)], [M(A), M(Bc, Cc)], [M(A, FAR), M(ICO)]],
    "Intersect/Shape/Mesh Intersection": [[M(A), M(Bc)], [M(A), M(ICO)], [M(A), M(FAR)]],
    "Intersect/Shape/Mesh Split": [[M(A), M(Bc)], [M(A), M(Cc)], [M(GRID), M(cube(1.2, 1.2, -1, 2.4, 2.4, 2))]],
    "Intersect/Shape/Solid Union": [[BR(BOXA, BOXB)], [BR(BOXA, BOXD)], [BR(ICO, BOXA)]],
    "Intersect/Shape/Solid Difference": [[BR(BOXA), BR(BOXB)], [BR(BOXA), BR(BOXC)], [BR(BOXA), BR(BOXB, BOXC)]],
    "Intersect/Shape/Solid Intersection": [[BR(BOXA), BR(BOXB)], [BR(BOXA), BR(ICO)]],
    "Intersect/Shape/Split Brep": [[BR(BOXA), BR(BOXB)], [BR(BOXA), BR(BOXC)], [BR(BOXA), BR(CUT)]],
    "Intersect/Shape/Split Brep Multiple": [[BR(BOXA), BR(BOXB, BOXC)], [BR(BOXA), BR(CUT, CUT2)]],
    "Intersect/Shape/Trim Solid": [[BR(BOXA), BR(BOXB)], [BR(BOXA), BR(BOXC)]],
    "Intersect/Shape/Boundary Volume": [[BR(*FACES)], [BR(*FACES[:5])]],
    "Intersect/Physical/Mesh | Mesh": [[M(A), M(Bc)], [M(A), M(ICO)], [M(A), M(FAR)], [M(GRID), M(cube(1.2, 1.2, -1, 2.4, 2.4, 0.5))]],
    "Intersect/Physical/Brep | Brep": [[BR(BOXA), BR(BOXB)], [BR(BOXA), BR(ICO)], [BR(BOXA), BR({"mesh": FAR})]],
    "Intersect/Physical/Brep | Curve": [[BR(BOXA), C([[-1, 1, 1], [3, 1.2, 1.1]])], [BR(BOXA), C([[-1, 0.5, 0.5], [1, 0.5, 0.5], [1, 3, 1.5], [1, 3, 3]])], [BR(BOXA), C([[5, 5, 5], [6, 6, 6]])]],
    "Intersect/Physical/Clash": [[M(A), M(Bc), N(0), I(100)], [M(A, FAR), M(Bc, NEAR), N(0.5), I(100)], [M(A), M(NEAR), N(0.1), I(100)], [M(A), M(NEAR), N(0.5), I(1)]],
    "Mesh/Analysis/Face Circles": [[M(TET)], [M(M1)], [M(GRIDT)]],
    "Mesh/Analysis/Mesh Closest Point": [[P([0.2, 0.3, -1], [3, 3, 3], [1, 0.1, 0.2], [-1, -1, -1]), M(TET)], [P([1.2, 1.7, 2], [2.5, 0.5, -1], [5, 5, 0]), M(GRID)]],
    "Mesh/Primitive/Mesh Spray": [[M(GRID), P([0, 0, 0], [3, 3, 0]), CO(RED, BLUE)], [M(GRID), P([1, 2, 0]), CO(GREEN)], [M(GRID), P([0, 0, 0], [3, 3, 0], [3, 0, 0]), CO(RED, BLUE, GREEN)]],
    "Mesh/Primitive/Mesh Sphere Ex": [[None, N(2), I(2)], [PL(TILT), N(1), I(3)], [None, N(1), I(1)]],
    "Mesh/Triangulation/Convex Hull 3D": [[P(*PTS3)], [P(*CORNERS)], [P(*PTS)]],
    "Mesh/Triangulation/Substrate": [[C(RECT10), I(4), N(0, 90), N(0), I(1)], [C(RECT10), I(6), N(0, 45, 90), N(5), I(2)]],
    "Mesh/Triangulation/Facet Dome": [[P(*PTS3), None, None], [P(*PTS3), BX(XY + [-2, 6, -1, 6, -2, 4]), N(3)]],
    "Mesh/Triangulation/Voronoi 3D": [[P(*PTS3), None], [P(*PTS3), BX(XY + [-2, 7, -2, 7, -3, 5])], [P([0, 0, 0], [2, 0, 0]), BX(XY + [-1, 3, -1, 1, -1, 1])]],
    "Mesh/Triangulation/Voronoi Cell": [[P([2, 2, 3]), P(*[p for p in PTS3 if p != [2, 2, 3]]), BX(XY + [-2, 7, -2, 7, -3, 5])], [P([1, 1, 1]), P([0, 0, 0], [2, 2, 2], [2, 0, 1]), None]],
    "Mesh/Triangulation/Voronoi Groups": [[C(RECT10), P(*G1), P(*G2)], [C(RECT10), P(*G1), None]],
    "Mesh/Triangulation/MetaBall": [[P([0, 0, 0]), None, P([1.5, 0, 0]), None], [P([0, 0, 0], [3, 0, 0]), None, P([1.5, 1, 0]), None], [P([0, 0, 0], [2, 1, 0], [1, 3, 0]), PL(TILT), P([1, 2.5, 3]), N(0.1)]],
    "Mesh/Triangulation/MetaBall(t)": [[P([0, 0, 0]), None, N(0.5), None], [P([0, 0, 0], [3, 0, 0]), None, N(0.3), None], [P([0, 0, 0], [2, 1, 0], [1, 3, 0]), None, N(1), N(0.05)]],
    "Mesh/Triangulation/MetaBall(t) Custom": [[P([0, 0, 0], [3, 0, 0]), N(1, 2), None, N(0.5), None], [P([0, 0, 0], [2, 1, 0], [1, 3, 0]), N(1, -0.5, 2), None, N(0.4), None]],
    "Mesh/Triangulation/Quad Remesh": [[M(A), None, None], [M(ICO), None, None]],
    "Mesh/Triangulation/TriRemesh": [[M(A), None, None, None, N(0.5), I(5)]],
    "Mesh/Triangulation/ShrinkWrap": [[M(A), N(0.5), N(0), I(1), I(1), B(True)]],
    "Mesh/Util/Simple Mesh": [[BR(BOXA)], [BR(ICO)]],
    "Mesh/Util/Mesh Brep": [[BR(BOXA), None], [BR(ICO), None]],
    "Mesh/Util/Blur Mesh": [[M(GRIDC), I(1)], [M(GRIDC), I(3)], [M(GRID), I(1)]],
    "Mesh/Util/Mesh Shadow": [[M(A), V([1, 0.5, -2]), PL([0, 0, -1, 1, 0, 0, 0, 1, 0])], [M(TET), V([0, 0, -1]), PL(XY)], [M(A, FAR), V([0.3, 0.2, -1]), PL([0, 0, -2, 1, 0, 0, 0, 1, 0])]],
    "Mesh/Util/Mesh Split Plane": [[M(A), PL([0, 0, 1, 1, 0, 0, 0, 1, 0])], [M(TET), PL([0.5, 0.5, 0.5, 1, 0, 0, 0, 1, 1])], [M(GRID), PL([1.5, 0, 0, 0, 1, 0, 0, 0, 1])], [M(A), PL([0, 0, 5, 1, 0, 0, 0, 1, 0])]],
    "Mesh/Util/Smooth Mesh": [[M(GRID), N(0.5), B(True), I(1), None], [M(GRID), N(1), B(False), I(3), None], [M(GRID), N(0.5), B(True), I(5), N(0.1)], [M(TET), N(0.5), B(True), I(1), None]],
    "Mesh/Util/Align Vertices": [[M(NEARV), N(0.05)], [M(NEARV), N(0.001)]],
    "Mesh/Util/Quadrangulate": [[M(GRIDT), N(0.0349), N(0.875)], [M(GRIDT), N(0.5), N(0.1)], [M(FLAT), N(0.0349), N(0.875)]],
    "Mesh/Util/Unify Mesh": [[M(TETFLIP)], [M(GRIDFLIP)], [M(TET)]],
    "Mesh/Util/Exposure": [[M(GRID), None, V([0, 0, -1]), None, B(False)], [M(GRID), None, V([0, 0, -1], [1, 1, -1]), N(1, 2), B(True)], [M(GRID), M(cube(0.5, 0.5, 3, 1.5, 1.5, 4)), V([0, 0, -1], [1, 0, -1]), None, B(False)]],
    "Mesh/Util/Occlusion": [[P([1, 1, -1], [1, 1, 3], [5, 5, 5], [-1, 1, 1]), M(A), V([0, 0, 1], [1, 0, 0], [0, 0, -1])], [P([1, 1, -1], [5.5, 5.5, 3]), M(A, FAR), V([0, 0, 1], [1, 1, 1])]],
    "Transform/Morph/Twist": [[M(A), LN([[1, 1, 0], [1, 1, 2]]), N(1), B(False), B(False)]],
    "Transform/Morph/Taper": [[M(A), LN([[1, 1, 0], [1, 1, 2]]), N(1), N(2), B(False), B(False), B(False)]],
    "Transform/Morph/Box Morph": [[M(A), BX(XY + [0, 2, 0, 2, 0, 2]), BX(TILT + [0, 1, 0, 3, 0, 2])], [P(*PTSM), BX(XY + [0, 6, -1, 1, -1, 1]), BX(TILT + [0, 1, 0, 3, 0, 2])]],
    "Transform/Morph/Twisted Box": [[P([0, 0, 0]), P([2, 0, 0]), P([2, 2, 0]), P([0, 2, 0]), P([0, 0, 2]), P([3, 0, 2]), P([3, 3, 3]), P([0, 2, 2])]],
}
OUTSIDE = ["Mesh/Util/Settings (Custom)", "Mesh/Util/Settings (Quality)", "Mesh/Util/Settings (Speed)", "Mesh/Triangulation/Quad Remesh Settings",
           "Transform/Morph/Blend Box", "Transform/Morph/Surface Box", "Transform/Morph/MorphToMesh", "Transform/Morph/Splop", "Transform/Morph/Sporph", "Transform/Morph/Surface Morph"]


def main():
    import json
    from pathlib import Path
    here = Path(__file__).resolve().parent
    s = (here.parents[1] / "groundtrack" / "desktop_web" / "graph" / "nodes" / "ports.js").read_text(encoding="utf-8")
    table = json.loads(s[s.index("export const PORTS = ") + 21:].rstrip().rstrip(";"))
    rows = json.loads((here.parents[1] / "plans" / "node_editor" / "gh_components.json").read_text(encoding="utf-8"))["components"]
    every = {f'{r["tab"]}/{r["panel"]}/{r["name"]}': r for r in rows}
    done = [{"name": f"{key} · by hand {j + 1}", "component": every[key]["guid"], "key": key, "inputs": ins} for key, cs in SHAPES.items() for j, ins in enumerate(cs)]
    for key in list(SHAPES) + OUTSIDE:                     # outside ports.js: what the inputs hold when nothing is wired in
        if key not in table and not any(d["name"] == key + " · defaults" for d in done):
            done.append({"name": key + " · defaults", "component": every[key]["guid"], "key": key, "inputs": [None] * len(every[key]["inputs"]), "defaults": True})
    (here / "cases" / "p8_shapes.json").write_text(json.dumps(done, ensure_ascii=False, indent=0), encoding="utf-8")
    print("p8_shapes", len(done), "cases,", len({d["key"] for d in done}), "nodes  (after make_fixtures.py: move fixtures/p8_shapes.json into fixtures/p8/)")


if __name__ == "__main__":
    main()
