"""Cases written by hand for package p7 (nodes/vector2.js): Vector grids, points, fields; Intersect on meshes, regions
and obstacles. Made-up geometry only.

EXTRA: nodes whose inputs and outputs are numbers, points, planes and curves (compared by tests/graph/nodes.test.mjs):
    .venv/Scripts/python.exe tests/gh_parity/auto_cases.py --pack p7 "<PACK>" w2         (PACK: below)
    py -3.11 tests/gh_parity/make_fixtures.py auto_pack_p7
SHAPES: the rest (meshes, boxes, fields built by a second component, regions, seeded points; compared by tests/graph/p7.test.mjs):
    .venv/Scripts/python.exe tests/gh_parity/extra_cases_p7.py                           (writes cases/p7_shapes.json)
    py -3.11 tests/gh_parity/make_fixtures.py p7_shapes                                   (then move fixtures/p7_shapes.json into fixtures/p7/)
NODE(guid, *inputs): an input fed by another component (make_fixtures.py builds it in the same document); a list of
inputs: several sources into one input, merged.
"""
PACK = r"^Vector/(Grid/(Hexagonal|Radial|Rectangular|Square|Triangular)|Point/(Point Groups|Pull Point|Project Point))$|^Intersect/Mathematical/(Plane Region|IsoVist|IsoVist Ray)$"


def one(kind, *v):
    return {"type": kind, "tree": {"{0}": [x if isinstance(x, dict) else list(x) if isinstance(x, (list, tuple)) else x for x in v]}}


def N(*v): return one("number", *v)
def I(*v): return one("integer", *v)
def B(*v): return one("boolean", *v)
def P(*v): return one("point", *v)
def V(*v): return one("vector", *v)
def C(*v): return one("polyline", *v)
def PL(*v): return one("plane", *v)
def LN(*v): return one("line", *v)
def M(*v): return one("mesh", *v)
def BX(*v): return one("box", *v)
def CO(*v): return one("colour", *v)
def NODE(guid, *ins, out=0): return {"type": "node", "component": guid, "inputs": list(ins), "out": out}


XY = [0, 0, 0, 1, 0, 0, 0, 1, 0]
TILT = [1, 2, 3, 0, 1, 0, 0, 0, 1]
SK = [1, 1, 1, 0.6, 0.8, 0, -0.8, 0.6, 0]
SQ = [[0, 0, 0], [4, 0, 0], [4, 4, 0], [0, 4, 0], [0, 0, 0]]
IN = [[1, 1, 0], [2, 1, 0], [2, 2, 0], [1, 2, 0], [1, 1, 0]]
RECT = [[0, 0, 0], [4, 0, 0], [4, 3, 0], [0, 3, 0], [0, 0, 0]]
RECT_T = [[1, 2, 3], [1, 6, 3], [1, 6, 6], [1, 2, 6], [1, 2, 3]]
RECT_S = [[-2, -2, 0], [2, -2, 0], [2, 2, 0], [-2, 2, 0], [-2, -2, 0]]
SH = [[2, 2, 0], [6, 2, 0], [6, 6, 0], [2, 6, 0], [2, 2, 0]]           # SQ moved by 2, 2: overlaps it
FAR = [[10, 0, 0], [12, 0, 0], [12, 2, 0], [10, 2, 0], [10, 0, 0]]
BAR = [[-1, 1, 0], [5, 1, 0], [5, 2, 0], [-1, 2, 0], [-1, 1, 0]]       # across SQ: cuts it in two
TRI = [[0, 0, 0], [6, 0, 0], [3, 5, 0], [0, 0, 0]]
ELL = [[0, 0, 0], [3, 0, 0], [3, 1, 0], [1, 1, 0], [1, 3, 0], [0, 3, 0], [0, 0, 0]]
CW = [[0, 0, 0], [0, 4, 0], [4, 4, 0], [4, 0, 0], [0, 0, 0]]           # SQ the other way round
OPEN = [[-1, 2, 0], [2, 2, 0], [2, 5, 0], [6, 5, 0]]
CROSS = [[-2, 1, 0], [6, 3, 0]]
LINE = [[0, 0, 0], [10, 0, 0]]
BOXM = {"v": [[0, 0, 0], [4, 0, 0], [4, 3, 0], [0, 3, 0], [0, 0, 2], [4, 0, 2], [4, 3, 2], [0, 3, 2]],
        "f": [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]}
B2 = {"v": [[x + 3, y + 2, z + 1] for x, y, z in BOXM["v"]], "f": BOXM["f"]}
B3 = {"v": [[x + 10, y + 10, z + 10] for x, y, z in BOXM["v"]], "f": BOXM["f"]}
B4 = {"v": [[x + 4, y, z] for x, y, z in BOXM["v"]], "f": BOXM["f"]}                 # touches BOXM along a face
PYR = {"v": [[0, 0, 0], [2, 0, 0], [2, 2, 0], [0, 2, 0], [1, 1, 2]], "f": [[0, 3, 2, 1], [0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]]}
FLAT = {"v": [[0, 0, 0], [4, 0, 0], [4, 4, 0], [0, 4, 0]], "f": [[0, 1, 2], [0, 2, 3]]}
TRIM = {"v": [[0, 0, 0], [3, 0, 1], [0, 3, 2]], "f": [[0, 1, 2]]}
BOUND = XY + [-1, 1, -1, 1, -1, 1]
SMALL = {"v": [[x * 0.25 + 1, y * 0.25 + 1, z * 0.25 + 0.5] for x, y, z in BOXM["v"]], "f": BOXM["f"]}      # inside BOXM, touching nothing
def BR(**v): return one("brep", v)
BRB, BRM, BRP, BRT = BR(box=XY + [0, 4, 0, 3, 0, 2]), BR(mesh=BOXM), BR(mesh=PYR), BR(mesh=TRIM)
FP = [[1, 0, 0], [2, 0, 0], [0, 3, 0], [1, 1, 1], [0.5, -2, 0.3], [4, 4, 4], [0, 0, 0], [-1.5, 0.5, 2]]
PTS = [[0, 0, 0], [0.5, 0, 0], [3, 0, 0], [3.4, 0.3, 0], [10, 10, 0], [0.9, 0.2, 0], [3.8, 0, 0]]

# the field components (fed into Evaluate Field, Field Line and the displays)
G_PC, G_LC, G_SF, G_VF = "cffdbaf3-8d33-4b38-9cad-c264af9fc3f4", "8cc9eb88-26a7-4baa-a896-13e5fc12416a", "4b59e893-d4ee-4e31-ae24-a489611d1088", "d27cc1ea-9ef7-47bf-8ee2-c6662da0e3d9"
G_BF, G_MF = "b27d53bc-e713-475d-81fd-71cdd8de2e58", "d9a6fbd2-2e9f-472e-8147-33bf0233a115"
PC1 = NODE(G_PC, P([0, 0, 0]), N(1), N(2), None)
PC2 = NODE(G_PC, P([0.3, 0.2, 0.5]), N(-2), N(1), None)
LC1 = NODE(G_LC, LN([[0, 0, 0], [4, 0, 0]]), N(1), None)
SF1 = NODE(G_SF, PL(XY), N(1), N(5), N(2), None)
VF1 = NODE(G_VF, LN([[0, 0, 0], [1, 2, 0]]), None)
DIPOLE = NODE(G_MF, [NODE(G_PC, P([0, 0, 0]), N(1), N(2), None), NODE(G_PC, P([3, 0, 0]), N(-1), N(2), None)])

EXTRA = {
    "Vector/Grid/Hexagonal": [[None, N(1), I(3), I(2)], [PL(TILT), N(0.5), I(2), I(3)], [None, N(2), I(1), I(1)], [None, N(1), I(0), I(3)], [None, N(0), I(2), I(2)], [PL(SK), N(1.5), I(4), I(1)], [None, N(-1), I(2), I(2)]],
    "Vector/Grid/Radial": [[None, N(1), I(2), I(4)], [PL(TILT), N(0.5), I(3), I(6)], [None, N(1), I(1), I(3)], [None, N(1), I(0), I(4)], [None, N(1), I(2), I(2)], [None, N(1), I(2), I(1)], [PL(SK), N(2), I(1), I(5)], [None, N(-1), I(2), I(4)]],
    "Vector/Grid/Rectangular": [[None, N(1), N(2), I(3), I(2)], [PL(TILT), N(0.5), N(1), I(2), I(3)], [None, N(1), N(1), I(0), I(2)], [None, N(-1), N(2), I(2), I(2)], [PL(SK), N(1), N(0.5), I(1), I(1)]],
    "Vector/Grid/Square": [[None, N(1), I(3), I(2)], [PL(TILT), N(0.5), I(2), I(3)], [None, N(2), I(1), I(1)], [None, N(1), I(0), I(3)], [PL(SK), N(1.5), I(4), I(1)], [None, N(-1), I(2), I(2)]],
    "Vector/Grid/Triangular": [[None, N(1), I(3), I(2)], [PL(TILT), N(0.5), I(2), I(3)], [None, N(2), I(1), I(1)], [None, N(1), I(0), I(3)], [PL(SK), N(1.5), I(4), I(1)], [None, N(-1), I(2), I(2)], [None, N(1), I(4), I(4)]],
    "Vector/Point/Point Groups": [[P(*PTS), N(0.6)], [P(*PTS), N(0.45)], [P(*PTS), N(5)], [P(*PTS), N(0)], [P([1, 1, 1]), N(1)], [P([0, 0, 0], [1, 0, 0], [2, 0, 0], [3, 0, 0]), N(1)], [P([3, 0, 0], [0, 0, 0], [2, 0, 0], [1, 0, 0], [9, 0, 0]), N(1.01)],
                                  [P([0, 0, 0], [0, 0, 0], [5, 5, 5]), N(0.1)]],
    "Vector/Point/Pull Point": [[P([1, 2, 0]), C(SQ, IN)], [P([5, 5, 5]), C(OPEN)], [P([1.5, 1.5, 0]), C(SQ, IN)], [P([2, 2, 1]), P([0, 0, 0], [3, 3, 3], [2, 2, 2])], [P([0, 0, 0]), C(SQ)], [P([20, 0, 0]), C(OPEN, SQ, IN)]],
    "Vector/Point/Project Point": [[P([1, 1, 5]), V([0, 0, -1]), C(SQ)], [P([0, 2, 5]), V([0, 0, -1]), C(SQ)], [P([2, 5, 0]), V([0, -1, 0]), C(SQ, IN)], [P([2, 5, 0]), V([0, 1, 0]), C(SQ, IN)], [P([1.5, 9, 0]), V([0, -1, 0]), C(IN, SQ)]],
    "Intersect/Mathematical/Plane Region": [
        [PL([2, 1, 0, 1, 0, 0, 0, 1, 0]), PL([0, 0, 0, 0, 1, 0, 0, 0, 1], [4, 0, 0, 0, 1, 0, 0, 0, 1], [0, 0, 0, 1, 0, 0, 0, 0, 1], [0, 3, 0, 1, 0, 0, 0, 0, 1])],
        [PL([10, 10, 0, 1, 0, 0, 0, 1, 0]), PL([0, 0, 0, 0, 1, 0, 0, 0, 1], [4, 0, 0, 0, 1, 0, 0, 0, 1], [0, 0, 0, 1, 0, 0, 0, 0, 1], [0, 3, 0, 1, 0, 0, 0, 0, 1])],
        [PL([1, 1, 0, 1, 0, 0, 0, 1, 0]), PL([0, 0, 0, 0, 1, 0, 0, 0, 1], [0, 0, 0, 1, 0, 0, 0, 0, 1], [3, 0, 0, -0.7071067811865476, 0.7071067811865476, 0, 0, 0, 1])],
        [PL([2, 1, 0, 1, 0, 0, 0, 1, 0]), PL([0, 0, 0, 0, 1, 0, 0, 0, 1], [4, 0, 0, 0, 1, 0, 0, 0, 1])],
        [PL([2, 1, 0, 1, 0, 0, 0, 1, 0]), PL([0, 0, 0, 0, 1, 0, 0, 0, 1], [4, 0, 0, 0, 1, 0, 0, 0, 1], [0, 0, 0, 1, 0, 0, 0, 0, 1], [0, 3, 0, 1, 0, 0, 0, 0, 1], [2, 0, 0, 0.6, 0.8, 0, 0, 0, 1])],
        [PL([2, 1, 0, 1, 0, 0, 0, 1, 0]), PL([0, 0, 0, 0, 1, 0, 0, 0, 1], [4, 0, 0, 0, 1, 0, 0, 0, 1], [0, 0, 0, 1, 0, 0, 0, 0, 1], [0, 3, 0, 1, 0, 0, 0, 0, 1], [9, 0, 0, 0, 1, 0, 0, 0, 1])],
        [PL([2, 1, 0, 1, 0, 0, 0, 1, 0]), PL([0, 0, 0, 1, 0, 0, 0, 1, 0])],
        [PL(TILT), PL([0, 3, 0, 1, 0, 0, 0, 0, 1], [0, 5, 0, 1, 0, 0, 0, 0, 1], [0, 0, 4, 1, 0, 0, 0, 1, 0], [0, 0, 5, 1, 0, 0, 0, 1, 0])],
        [PL([2, 1, 0, 1, 0, 0, 0, 1, 0]), PL([4, 0, 0, 0, 1, 0, 0, 0, 1], [0, 3, 0, 1, 0, 0, 0, 0, 1], [0, 0, 0, 0, 1, 0, 0, 0, 1], [0, 0, 0, 1, 0, 0, 0, 0, 1])]],
    "Intersect/Mathematical/IsoVist": [[PL([2, 2, 0, 1, 0, 0, 0, 1, 0]), I(8), N(10), C(SQ)], [PL([2, 2, 0, 1, 0, 0, 0, 1, 0]), I(6), N(1.5), C(SQ)], [PL([1, 1, 0, 1, 0, 0, 0, 1, 0]), I(5), N(10), C(OPEN, CROSS)],
                                       [PL([2, 2, 0, 0.6, 0.8, 0, -0.8, 0.6, 0]), I(4), N(10), C(SQ, IN)], [PL([-5, -5, 0, 1, 0, 0, 0, 1, 0]), I(3), N(2), C(SQ)], [PL([1.5, 1.5, 0, 1, 0, 0, 0, 1, 0]), I(12), N(10), C(IN, SQ)],
                                       [PL([2, 2, 0, 1, 0, 0, 0, 1, 0]), I(1), N(10), C(SQ)], [PL([2, 2, 0, 1, 0, 0, 0, 1, 0]), I(0), N(10), C(SQ)]],
    "Intersect/Mathematical/IsoVist Ray": [[LN([[2, 2, 0], [3, 2, 0]]), N(10), C(SQ)], [LN([[2, 2, 0], [3, 3, 0]]), N(10), C(SQ, IN)], [LN([[2, 2, 0], [3, 2, 0]]), N(1), C(SQ)], [LN([[-5, 2, 0], [-4, 2, 0]]), N(10), C(IN, SQ)],
                                           [LN([[-5, 2, 0], [-6, 2, 0]]), N(10), C(SQ)], [LN([[0, 2, 0], [1, 2, 0]]), N(10), C(OPEN, CROSS)], [LN([[2, 2, 0], [2, 2, 1]]), N(10), C(SQ)]],
}

SHAPES = {
    # ---------- seeded points (compared by count and by lying inside, unless the same random is found) ----------
    "Vector/Grid/Populate 2D": [[C(RECT), I(1), I(1), None], [C(RECT), I(1), I(2), None], [C(RECT), I(2), I(1), None], [C(RECT), I(10), I(1), None], [C(RECT), I(5), I(2), P([1, 1, 0], [3, 2, 0])], [C(RECT_T), I(20), I(3), None],
                                [C(RECT), I(0), I(1), None], [C(RECT), I(3), I(1), P([1, 1, 0])]],
    "Vector/Grid/Populate 3D": [[BX(XY + [0, 4, 0, 3, 0, 2]), I(1), I(1), None], [BX(XY + [0, 4, 0, 3, 0, 2]), I(1), I(2), None], [BX(XY + [0, 4, 0, 3, 0, 2]), I(10), I(1), None], [BX(TILT + [-1, 1, 0, 2, 0, 3]), I(15), I(4), P([0, 0, 0])],
                                [BX(XY + [0, 4, 0, 3, 0, 2]), I(0), I(1), None]],
    "Vector/Grid/Populate Geometry": [[M(BOXM), I(1), I(1), None], [M(BOXM), I(10), I(1), None], [M(FLAT), I(5), I(2), None], [C(SQ), I(1), I(1), None], [C(SQ), I(8), I(1), None], [C(OPEN), I(5), I(1), None], [M(PYR), I(12), I(3), P([1, 1, 0])]],
    # ---------- points onto meshes ----------
    "Vector/Point/Pull Point": [[P([1, 1, 5]), M(BOXM)], [P([2, 1, 1]), M(BOXM)], [P([10, 1, 1]), [M(BOXM), M(B3)]], [P([1, 1, 3]), M(PYR)], [P([12, 12, 12]), [M(BOXM), M(B3)]]],
    "Vector/Point/Project Point": [[P([1, 1, 5]), V([0, 0, -1]), M(BOXM)], [P([1, 1, 5]), V([0, 0, 1]), M(BOXM)], [P([1, 1, -5]), V([0, 0, 1]), M(BOXM)], [P([1, 1, 5]), V([0, 0, -1]), [M(PYR), M(BOXM)]],
                                   [P([10, 10, 5]), V([0, 0, -1]), M(BOXM)], [P([1, 1, 1]), V([1, 0, 0]), M(BOXM)], [P([1, 1, 5]), V([0, 0, -2]), M(FLAT)]],
    # ---------- fields: built by their own component, then evaluated ----------
    "Vector/Field/Evaluate Field": [[PC1, P(*FP)], [NODE(G_PC, P([1, 2, 0]), N(-2), N(1), None), P(*FP)], [NODE(G_PC, P([0, 0, 0]), N(3), N(3), None), P(*FP)], [NODE(G_PC, P([0, 0, 0]), N(1), N(2), BX(BOUND)), P(*FP)],
                                    [NODE(G_PC, P([0, 0, 0]), N(1), N(0), None), P(*FP)], [NODE(G_PC, P([0, 0, 0]), None, None, None), P(*FP)], [NODE(G_PC, P([1, 1, 1]), N(0.5), N(2.5), None), P(*FP)],
                                    [LC1, P(*FP)], [NODE(G_LC, LN([[0, 0, 0], [4, 0, 0]]), N(-0.5), BX(BOUND)), P(*FP)], [NODE(G_LC, LN([[1, 1, 1], [1, 5, 4]]), N(2), None), P(*FP)],
                                    [SF1, P(*FP)], [NODE(G_SF, PL(TILT), N(-2), N(2), N(1), None), P(*FP)], [NODE(G_SF, PL(XY), N(1), N(1), N(3), BX(BOUND)), P(*FP)], [NODE(G_SF, PL(SK), N(0.5), N(3), N(0), None), P(*FP)],
                                    [VF1, P(*FP)], [NODE(G_VF, LN([[1, 1, 1], [1, 5, 4]]), BX(BOUND)), P(*FP)],
                                    [NODE(G_MF, [PC1, LC1]), P(*FP)], [NODE(G_MF, [PC1, SF1, VF1]), P(*FP)], [DIPOLE, P(*FP)],
                                    [NODE(G_BF, NODE(G_MF, [PC1, LC1])), P([1, 1, 1])], [NODE(G_BF, PC1), P(*FP)], [NODE(G_BF, NODE(G_MF, [PC1, SF1, VF1])), P([1, 1, 1], [2, 0, 0], [0.5, 0.5, 3])]],
    "Vector/Field/Field Line": [[PC1, P([1, 1, 0]), I(10), N(0.1), I(1)], [PC1, P([1, 1, 0]), I(10), N(0.1), I(2)], [PC1, P([1, 1, 0]), I(10), N(0.1), I(3)], [PC1, P([1, 1, 0]), I(10), N(0.1), I(4)],
                                [SF1, P([2, 0, 0]), I(20), N(0.1), None], [LC1, P([1, 1, 0]), I(15), N(0.2), None], [DIPOLE, P([0.5, 0.5, 0]), I(50), N(0.1), None], [VF1, P([0, 0, 0]), I(5), N(0.5), None]],
    "Vector/Field/Direction Display": [[PC2, C(RECT_S), I(9)], [SF1, C(RECT_S), I(16)]],
    "Vector/Field/Perpendicular Display": [[PC2, C(RECT_S), I(9), None, None], [SF1, C(RECT_S), I(16), CO([255, 0, 0, 255]), CO([0, 0, 255, 255])]],
    "Vector/Field/Scalar Display": [[PC2, C(RECT_S), I(9)], [LC1, C(RECT_S), I(25)]],
    "Vector/Field/Tensor Display": [[PC2, C(RECT_S), I(9)]],
    # ---------- meshes cut ----------
    "Intersect/Mathematical/Contour": [[BRB, P([0, 0, 0]), V([0, 0, 1]), N(0.5)], [BRP, P([0, 0, 0.1]), V([0, 0, 1]), N(0.3)], [BRB, P([1, 1, 1]), V([1, 1, 0]), N(1)], [BRB, None, None, N(0.75)], [BRT, P([0, 0, 0]), V([1, 0, 0]), N(1)],
                                       [BRB, P([0, 0, 0.25]), V([0, 0, -1]), N(0.5)], [BRB, P([0, 0, 0]), V([0, 0, 1]), N(5)]],
    "Intersect/Mathematical/Contour (ex)": [[BRB, PL(XY), N(0.5, 1, 1.5), None], [BRB, PL(XY), None, N(0.5, 0.5, 1)], [BRB, None, N(1), N(0.3)], [BRP, PL([0, 0, 1, 1, 0, 0, 0, 1, 0]), N(-0.5, 0, 0.5), None], [BRB, PL(XY), N(3), None],
                                           [BRB, PL(XY), N(0.5, 1), N(0.25)], [BRB, PL(XY), None, None]],
    "Intersect/Mathematical/Brep | Line": [[BRM, LN([[-1, 1, 1], [5, 1, 1]])], [BRM, LN([[1, 1, 1], [2, 1, 1]])], [BRM, LN([[-1, 0, 1], [5, 0, 1]])], [BRP, LN([[1, 1, -1], [1, 1, 3]])], [BRM, LN([[-1, -1, 5], [5, 5, 5]])], [BRB, LN([[-1, 1, 1], [5, 1, 1]])]],
    "Intersect/Mathematical/Brep | Plane": [[BRM, PL([0, 0, 1, 1, 0, 0, 0, 1, 0])], [BRP, PL([1, 1, 0.5, 1, 0, 0, 0, 1, 0])], [BRM, PL([2, 0, 0, 0, 1, 0, 0, 0, 1])], [BRM, PL([0, 0, 5, 1, 0, 0, 0, 1, 0])], [BRT, PL([1, 0, 0, 0, 1, 0, 0, 0, 1])], [BRB, PL([0, 0, 1, 1, 0, 0, 0, 1, 0])]],
    # ---------- regions: curves in a plane ----------
    "Intersect/Region/Trim with Region": [[C(CROSS), C(SQ), None], [C(OPEN), C(SQ), None], [C([[1, 1, 0], [3, 2, 0]]), C(SQ), None], [C([[5, 5, 0], [9, 9, 0]]), C(SQ), None], [C(OPEN), C(CW), None], [C(CROSS), C(TRI), PL(XY)],
                                          [C([[-1, 2, 1], [5, 2, 1]]), C(SQ), None], [C(OPEN), C(ELL), None], [C([[0, 2, 0], [4, 2, 0]]), C(SQ), None]],
    "Intersect/Region/Trim with Regions": [[C(CROSS), C(SQ, FAR), None], [C(OPEN), C(SQ, IN), None], [C(LINE), C(SQ, FAR), None], [C(CROSS), C(SQ, SH), None], [C([[5, 5, 0], [9, 9, 0]]), C(SQ, IN), None]],
    "Intersect/Shape/Region Union": [[C(SQ, SH), None], [C(SQ, IN), None], [C(SQ, FAR), None], [C(SQ, SH, BAR), None], [C(SQ, [[4, 0, 0], [6, 0, 0], [6, 4, 0], [4, 4, 0], [4, 0, 0]]), None], [C(ELL, SQ), None], [C(CW, SH), None], [C(SQ), None],
                                     [C(TRI, SH), PL(XY)]],
    "Intersect/Shape/Region Difference": [[C(SQ), C(IN), None], [C(SQ), C(SH), None], [C(SQ), C(FAR), None], [C(IN), C(SQ), None], [C(SQ), C(BAR), None], [C(SQ, FAR), C(SH), None], [C(SQ), C(IN, SH), None], [C(CW), C(SH), None], [C(TRI), C(SH), None],
                                          [C(SQ), C(ELL), None]],
    "Intersect/Shape/Region Intersection": [[C(SQ), C(IN), None], [C(SQ), C(SH), None], [C(SQ), C(FAR), None], [C(SQ), C(BAR), None], [C(SQ, FAR), C(SH, BAR), None], [C(CW), C(SH), None], [C(TRI), C(SH), None], [C(ELL), C(SQ), None],
                                            [C(SQ), C(SQ), None]],
    # ---------- collisions ----------
    "Intersect/Physical/Collision Many|Many": [[[M(BOXM), M(B2), M(B3)]], [[M(BOXM), M(B3)]], [[M(BOXM), M(B4), M(B3), M(B2)]], [[M(PYR), M(BOXM)]], [C(SQ, SH, FAR)], [[M(B3), M(FLAT), M(BOXM)]]],
    "Intersect/Physical/Collision One|Many": [[M(BOXM), [M(B3), M(B2)]], [M(BOXM), M(B3)], [M(B2), [M(B3), M(BOXM), M(B4)]], [M(PYR), M(BOXM)], [C(SQ), C(FAR, SH)]],
}
# second round: what the first left open
EXTRA["Intersect/Mathematical/Plane Region"] += [
    [PL(XY), PL([1, 0, 0, 0, 1, 0, 0, 0, 1], [-1, 0, 0, 0, 1, 0, 0, 0, 1], [0, 1, 0, 1, 0, 0, 0, 0, 1], [0, -30, 0, 1, 0, 0, 0, 0, 1])],
    [PL(XY), PL([1, 40, 0, 0, 1, 0, 0, 0, 1], [-1, 0, 0, 0, 1, 0, 0, 0, 1], [0, 1, 0, 1, 0, 0, 0, 0, 1], [0, -30, 0, 1, 0, 0, 0, 0, 1])],
    [PL(XY), PL([1, 0, 0, 0, 1, 0, 0, 0, 1], [0, 1, 0, 1, 0, 0, 0, 0, 1], [0.75, 0.75, 0, -0.7071067811865476, 0.7071067811865476, 0, 0, 0, 1])],
    [PL([20, 0, 0, 1, 0, 0, 0, 1, 0]), PL([1, 0, 0, 0, 1, 0, 0, 0, 1], [0, 1, 0, 1, 0, 0, 0, 0, 1], [0, 2, 0, 1, 0, 0, 0, 0, 1], [3, 0, 0, 0, 1, 0, 0, 0, 1])],
    [PL(XY), PL([0.1, 0, 0, 0, 1, 0, 0, 0, 1], [0, 0.1, 0, 1, 0, 0, 0, 0, 1], [0.075, 0.075, 0, -0.7071067811865476, 0.7071067811865476, 0, 0, 0, 1])],
    [PL([5, 5, 0, 1, 0, 0, 0, 1, 0]), PL([1, 0, 0, 0, 1, 0, 0, 0, 1], [-1, 0, 0, 0, 1, 0, 0, 0, 1], [0, 1, 0, 1, 0, 0, 0, 0, 1], [0, -1, 0, 1, 0, 0, 0, 0, 1])],
    [PL([0, 0, 7, 1, 0, 0, 0, 1, 0]), PL([1, 0, 0, 0, 1, 0, 0, 0, 1], [0, 1, 0, 1, 0, 0, 0, 0, 1], [3, 0, 0, 0, 1, 0, 0, 0, 1], [0, 3, 0, 1, 0, 0, 0, 0, 1])],
    [PL([-50, 3, 0, 1, 0, 0, 0, 1, 0]), PL([1, 0, 0, 0, 1, 0, 0, 0, 1], [0, 1, 0, 1, 0, 0, 0, 0, 1], [0, 2, 0, 1, 0, 0, 0, 0, 1], [3, 0, 0, 0, 1, 0, 0, 0, 1])]]
SINK = NODE(G_PC, P([0, 0, 0]), N(-1), N(2), None)
def VFX(x, y, z): return NODE(G_VF, LN([[0, 0, 0], [x, y, z]]), None)
SHAPES["Vector/Field/Field Line"] += [[PC1, P([1, 1, 0]), I(10), N(0.01), I(3)], [PC1, P([1, 1, 0]), I(10), N(1), I(3)], [PC1, P([1, 1, 0]), I(10), N(0.5), I(3)], [SF1, P([2, 0, 0]), I(20), N(0.1), I(1)],
                                      [SF1, P([2, 0, 0]), I(20), N(0.1), I(2)], [SF1, P([2, 0, 0]), I(20), N(0.1), I(4)], [PC1, P([1, 1, 0]), I(10), N(0.1), I(0)], [PC1, P([1, 1, 0]), I(10), N(0.1), I(5)],
                                      [SINK, P([1, 1, 0]), I(30), N(0.1), I(4)], [SINK, P([1, 1, 0]), I(30), N(0.1), I(1)], [PC1, P([1, 1, 0]), I(1), N(0.1), I(4)], [PC1, P([1, 1, 0]), I(0), N(0.1), I(4)], [SF1, P([0, 0, 0]), I(5), N(0.1), I(4)]]
SHAPES["Vector/Field/Scalar Display"] += [[VFX(s, 0, 0), C(RECT_S), I(1)] for s in (0.1, 0.5, 1, 2, 5, 10, 100)] + [[PC1, C(RECT_S), I(4)]]
SHAPES["Vector/Field/Perpendicular Display"] += [[VFX(c * (1 - s * s) ** 0.5, 0, c * s), C(RECT_S), I(1), None, None] for c, s in ((1, 0), (1, 0.5), (1, 0.8660254037844386), (1, 1), (2, 0.5), (1, -0.5), (1, -1))]
SHAPES["Vector/Field/Direction Display"] += [[VFX(1, 0, 0), C(RECT_S), I(1)], [VFX(0, 0, 0), C(RECT_S), I(1)], [PC1, C(RECT_T), I(4)]]
SHAPES["Intersect/Physical/Collision Many|Many"] += [[[M(BOXM), M(SMALL)]], [[C(SQ), C(IN)]], [[M(BOXM), C(LINE)]], [[C([[1, 1, 1], [2, 1, 1]]), M(BOXM)]]]
SHAPES["Intersect/Physical/Collision One|Many"] += [[M(SMALL), M(BOXM)], [C(IN), C(SQ)], [C(CROSS), M(FLAT)], [M(BOXM), [M(B3), M(SMALL), M(B2)]]]
GUIDS = {"Intersect/Mathematical/Brep | Line": "ed0742f9-6647-4d95-9dfd-9ad17080ae9c", "Intersect/Mathematical/Brep | Plane": "4fe828e8-fa95-4cc5-9a8c-c33856ecc783",
         "Intersect/Physical/Clash": "4439a51b-8d24-4924-b8e2-f77e7f8f5bec", "Intersect/Physical/Collision Many|Many": "2168853c-acd8-4a63-9c9b-ecde9e239eae",
         "Intersect/Physical/Collision One|Many": "bb6c6501-0500-4678-859b-b838348981d1", "Intersect/Shape/Region Slits": "0feeeaca-8f1f-4d7c-a24a-8e7dd68604a2"}


def main():
    import json
    from pathlib import Path
    here = Path(__file__).resolve().parent
    s = (here.parents[1] / "groundtrack" / "desktop_web" / "graph" / "nodes" / "ports.js").read_text(encoding="utf-8")
    table = json.loads(s[s.index("export const PORTS = ") + 21:].rstrip().rstrip(";"))
    guid = lambda key: table[key]["guid"] if key in table else GUIDS[key]
    done = [{"name": f"{key} · by hand {j + 1}", "component": guid(key), "key": key, "inputs": ins, **({"defaults": True} if key in GUIDS and not j else {})} for key, rows in SHAPES.items() for j, ins in enumerate(rows)]
    (here / "cases" / "p7_shapes.json").write_text(json.dumps(done, ensure_ascii=False, indent=0), encoding="utf-8")
    print("p7_shapes", len(done), "cases,", len(SHAPES), "nodes  (after make_fixtures.py: move fixtures/p7_shapes.json into fixtures/p7/)")


if __name__ == "__main__":
    main()
