"""Cases written by hand for package q3 (nodes/curves4.js): Perp Frame, Blend Curve Pt, Facet Dome, Box Slits, Region
Slits, the point cloud nodes, Font / Shader / Earth Anchor Point, Construct Exotic Date. Made-up geometry only.
    .venv/Scripts/python.exe tests/gh_parity/extra_cases_q3.py       (writes cases/auto_pack_q3.json and cases/q3_shapes.json)
    py -3.11 tests/gh_parity/make_fixtures.py auto_pack_q3 q3_shapes        then move fixtures/q3_shapes.json into fixtures/q3/
ONE: compared by tests/graph/nodes.test.mjs (numbers, planes, curves, times). SHAPES: by tests/graph/q3.test.mjs (breps,
clouds, what Grasshopper holds as its own kind). EXTRA stays empty: these cases have names of their own (· q3 N), so
auto_cases.py's merged EXTRA and the other packages' cases are not touched.
A cloud is {"P": [points], "n": [normals], "c": [[r, g, b, a]]} (n and c may be left out); a box 15 numbers."""
import math

EXTRA = {}


def one(kind, *v):
    return {"type": kind, "tree": {"{0}": [x if isinstance(x, (dict, str)) else list(x) if isinstance(x, (list, tuple)) else x for x in v]}}


def N(*v): return one("number", *v)
def I(*v): return one("integer", *v)
def T(*v): return one("text", *v)
def P(*v): return one("point", *v)
def V(*v): return one("vector", *v)
def C(*v): return one("polyline", *v)
def PL(*v): return one("plane", *v)
def BX(*v): return one("box", *v)
def CO(*v): return one("colour", *v)
def CL(*v): return one("cloud", *v)
def B(*v): return one("boolean", *v)
def NODE(guid, *ins, out=0): return {"type": "node", "component": guid, "inputs": list(ins), "out": out}


def ARC(*v): return {"type": "arc", "tree": {"{0}": [list(a) for a in v]}}


XY = [0, 0, 0, 1, 0, 0, 0, 1, 0]
G = {"Box Slits": "2d3b6ef3-5c26-4e2f-bcb3-8ffb9fb0f7c3", "Region Slits": "0feeeaca-8f1f-4d7c-a24a-8e7dd68604a2", "Facet Dome": "190c0070-8cbf-4347-94c2-d84bbb488d55",
     "Exotic": "e5ff52c5-40df-4f43-ac3b-d2418d05ae32", "DeBrep": "8d372bdc-9800-45e9-8a26-6e33c5253e21", "Font": "91cba8ac-25ed-4ce5-9c14-59e806e573eb",
     "Shader": "288cfe66-f3dc-4c9a-bb96-ef81f47fe724", "Anchor": "b3e57997-7c12-42cb-930e-eb74b6b7988f"}
KEYS = {"Box Slits": "Intersect/Shape/Box Slits", "Region Slits": "Intersect/Shape/Region Slits", "Facet Dome": "Mesh/Triangulation/Facet Dome", "Exotic": "Maths/Time/Construct Exotic Date",
        "Font": "Params/Primitive/Font", "Shader": "Params/Primitive/Shader", "Anchor": "Params/Primitive/Earth Anchor Point", "DeBrep": "Surface/Analysis/Deconstruct Brep"}

# ---------- Perp Frame: a corner, either side of it, several corners not in a plane, a segment upright, a closed curve ----------
LN = [[0, 0, 0], [10, 0, 0]]
L1 = [[0, 0, 0], [4, 0, 0], [4, 3, 0]]
L2 = [[0, 0, 0], [3, 1, 2], [5, -2, 3]]
UP = [[0, 0, 0], [1, 0, 0], [1, 0, 1], [1, 1, 1], [2, 1, 3]]          # the second segment upright: the frame's x carried along is the segment itself
SP = [[0, 0, 0], [5, 0, 1], [5, 5, 2], [0, 5, 3], [0, 1, 4]]
LOOP = [[0, 0, 0], [4, 0, 1], [4, 4, 0], [0, 4, 1], [0, 0, 0]]
BACK = [[0, 0, 0], [3, 0, 0], [1, 0.5, 0.2], [2, 3, 1]]                 # turns back on itself
ONE = {
    "Curve/Analysis/Perp Frame": [[C(LN), N(-0.5, 0, 0.3, 1, 1.5)], [C([[0, 0, 0], [0, 0, 5]]), N(0, 1)], [C([[0, 0, 0], [0, 0, -5]]), N(0.5)], [C([[0, 0, 0], [1, 2, 3]]), N(0.5)],
                                  [C(L1), N(0.999, 1, 1.001, 1.5, 2)], [C(L2), N(0.5, 1, 1.0001, 1.5, 2)], [C(UP), N(0.5, 1, 1.5, 2, 2.5, 3.5, 4)],
                                  [C(SP), N(0.25, 1.75, 2, 2.0001, 2.9999, 3, 3.25)], [C(LOOP), N(0, 0.5, 1, 2, 3.5, 4)], [C(BACK), N(0.5, 1.5, 2.5)],
                                  [ARC([XY, 3, 0, math.pi]), N(0)], [C(SP), N(4.5, -1)]],
    "Curve/Spline/Blend Curve Pt": [[C([[0, 0, 0], [4, 0, 0]]), C([[8, 2, 0], [12, 2, 0]]), P([6, 1, 0]), None], [C([[0, 0, 0], [4, 0, 0]]), C([[8, 2, 0], [12, 2, 0]]), P([6, 1, 0]), I(0)],
                                    [C([[0, 0, 0], [4, 0, 0]]), C([[8, 2, 0], [12, 2, 0]]), P([6, 1, 0]), I(1)], [C([[0, 0, 0], [4, 0, 0]]), C([[8, 2, 0], [12, 2, 0]]), P([6, 1, 0]), I(2)],
                                    [C([[0, 0, 0], [4, 0, 0]]), C([[8, 2, 0], [12, 2, 0]]), P([6, 1, 0]), I(3)], [C([[0, 0, 0], [4, 0, 0]]), C([[8, 2, 0], [12, 2, 0]]), P([6, 3, 0]), I(1)],
                                    [C([[0, 0, 0], [4, 0, 0]]), C([[8, 2, 0], [12, 2, 0]]), P([6, 1, 2]), I(1)], [C([[0, 0, 0], [4, 0, 0]]), C([[8, 2, 0], [12, 2, 0]]), P([6, 1, 2]), I(2)],
                                    [C([[0, 0, 0], [4, 0, 0]]), C([[12, 2, 0], [8, 2, 0]]), P([6, 1, 0]), I(1)], [C([[0, 0, 0], [2, 0, 0], [4, 1, 0]]), C([[8, 3, 0], [10, 5, 0]]), P([6, 2, 0]), I(1)],
                                    [C([[0, 0, 0], [2, 0, 0], [4, 1, 0]]), C([[8, 3, 0], [10, 5, 0]]), P([6, 2, 0]), I(2)], [C([[0, 0, 0], [4, 0, 0]]), C([[8, 0, 0], [12, 0, 0]]), P([6, 0, 0]), I(1)],
                                    [C([[0, 0, 0], [4, 0, 0]]), C([[8, 2, 0], [12, 2, 0]]), P([1, 5, 0]), I(1)]],
    "Maths/Time/Construct Exotic Date": [[I(2024), I(2), I(29)], [I(1445), I(1), I(1)], [I(5784), I(1), I(1)], [I(1402), I(1), I(1)], [I(2024), I(13), I(1)], [I(1), I(1), I(1)], [I(2023, 2024), I(12), I(31)]],
}

# ---------- shapes ----------
def box(x0, x1, y0, y1, z0, z1, pl=XY): return list(pl) + [x0, x1, y0, y1, z0, z1]


BA, BB, BC = box(0, 10, 0, 0.5, 0, 3), box(4, 4.5, -3, 3, 0, 3), box(7, 7.5, -3, 3, 0, 3)
BD, BF, BT = box(4, 4.5, -3, 3, 1, 5), box(20, 21, 0, 1, 0, 1), box(-1, 1, -1, 1, 0, 3, [2, 0, 0, 0.6, 0.8, 0, -0.8, 0.6, 0])
RA = [[0, 0, 0], [10, 0, 0], [10, 0, 3], [0, 0, 3], [0, 0, 0]]
RB = [[4, -3, 0], [4, 3, 0], [4, 3, 3], [4, -3, 3], [4, -3, 0]]
RC = [[7, -3, 0], [7, 3, 0], [7, 3, 3], [7, -3, 3], [7, -3, 0]]
RD = [[4, -3, 1], [4, 3, 1], [4, 3, 5], [4, -3, 5], [4, -3, 1]]
RF = [[20, 0, 0], [21, 0, 0], [21, 0, 1], [20, 0, 1], [20, 0, 0]]
DOME = [[1, 1, 0], [8, 2, 0], [5, 5, 0], [2, 8, 0], [9, 9, 0], [5, 1, 0], [1, 5, 0]]
DOME3 = [[1, 1, 0], [8, 2, 1], [5, 5, 3], [2, 8, 0.5], [9, 9, 2], [5, 1, 0], [1, 5, 1]]
GRID = [[x, y, 0.1 * x * y] for y in range(0, 11, 2) for x in range(0, 11, 2)]
CYL = [[2 * math.cos(k * math.pi / 8), 2 * math.sin(k * math.pi / 8), z * 0.5] for z in range(6) for k in range(16)]
SMALL = {"P": [[0, 0, 0], [1, 0, 0], [0, 2, 0], [3, 1, 1], [-1, -1, 2], [2, 2, 2]]}
COL = {"P": SMALL["P"], "c": [[255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255], [10, 20, 30, 255], [200, 100, 50, 255], [1, 2, 3, 255]]}
NRM = {"P": SMALL["P"], "n": [[0, 0, 1], [0, 1, 0], [1, 0, 0], [0, 0, -1], [0.6, 0.8, 0], [0, 0, 1]], "c": COL["c"]}
SHAPES = {
    "Box Slits": [[BX(BA, BB), N(0)], [BX(BA, BB), N(0.1)], [BX(BA, BB, BC), N(0)], [BX(BA, BF), N(0)], [BX(BA, BD), N(0)], [BX(BA, BB, BT), N(0.05)], [BX(BB, BA), N(0)]],
    "Region Slits": [[C(RA, RB), N(0.5), N(0)], [C(RA, RB), N(0.2), N(0.1)], [C(RA, RB, RC), N(0.5), N(0)], [C(RA, RF), N(0.5), N(0)], [C(RA, RD), N(0.5), N(0)], [C(RB, RA), N(0.5), N(0)]],
    "Facet Dome": [[P(*DOME), None, None], [P(*DOME), BX(box(0, 10, 0, 10, 0, 5)), None], [P(*DOME), BX(box(0, 10, 0, 10, 0, 5)), N(8)], [P(*DOME), None, N(6)], [P(*DOME3), None, None], [P(*DOME[:3]), None, None]],
    "DeBrep": [[NODE(G["Box Slits"], BX(BA, BB), N(0))], [NODE(G["Box Slits"], BX(BA, BB, BC), N(0.1))], [NODE(G["Region Slits"], C(RA, RB), N(0.5), N(0))], [NODE(G["Region Slits"], C(RA, RB), N(0.2), N(0.1))],
               [NODE(G["Facet Dome"], P(*DOME), None, None, out=1)], [NODE(G["Facet Dome"], P(*DOME), BX(box(0, 10, 0, 10, 0, 5)), N(8), out=1)]],
    "Params/Geometry/Point Cloud": [[CL(COL)], [P(*SMALL["P"])], [CL(SMALL, NRM)]],
    "Vector/Point/Point Cloud Attributes": [[CL(NRM), None, None, None, None, None], [CL(SMALL), None, None, None, None, None], [None, P(*SMALL["P"]), None, None, None, None],
                                            [None, P(*SMALL["P"]), None, CO([255, 0, 0, 255]), None, None], [CL(SMALL), None, None, CO([255, 0, 0, 255], [0, 0, 255, 255]), None, None],
                                            [CL(NRM), P([9, 9, 9]), None, None, None, None], [None, P(*SMALL["P"]), V([0, 0, 1]), None, N(1, 2, 3), B(True, False)]],
    "Vector/Point/Point Cloud Closest Point": [[P([0.9, 0.2, 0]), CL(SMALL)], [P([10, 10, 10]), CL(SMALL)], [P([0.5, 0, 0]), CL(SMALL)], [P([2, 2, 2]), CL(COL)]],
    "Vector/Point/Reduce Point Cloud": [[CL({"P": GRID}), I(5)], [CL({"P": GRID}), I(100)], [CL({"P": GRID}), I(0)], [CL(COL), I(3)]],
    "Intersect/Mathematical/Point Cloud Contour": [[CL({"P": GRID}), None, None, None, None], [CL({"P": GRID}), P([0, 0, 0]), V([0, 1, 0]), N(2.5), None], [CL({"P": CYL}), P([0, 0, 0]), V([0, 0, 1]), N(1), B(False)],
                                                   [CL({"P": CYL}), P([0, 0, 0]), V([0, 0, 1]), N(1), B(True)], [CL({"P": GRID}), P([0, 0, 0]), V([1, 0, 0]), N(3), B(True)]],
    "Intersect/Mathematical/Point Cloud Section": [[CL({"P": GRID}), PL([0, 5, 0, 1, 0, 0, 0, 0, 1])], [CL({"P": CYL}), PL([0, 0, 1.5, 1, 0, 0, 0, 1, 0])], [CL({"P": CYL}), PL([0, 0, 1.2, 1, 0, 0, 0, 1, 0])],
                                                   [CL({"P": GRID}), PL([3, 0, 0, 0, 1, 0, 0, 0, 1])], [CL({"P": GRID}), PL([0, 0, 50, 1, 0, 0, 0, 1, 0])]],
    "Font": [[T("Arial")], [T("Times New Roman")], [T("Arial Bold Italic")], [T("no such font")], [N(3)]],
    "Shader": [[CO([255, 0, 0, 255])], [CO([10, 200, 30, 128])], [T("Red")], [N(3)]],
    "Anchor": [[P([1, 2, 3])], [T("51.5, -0.12")], [N(3)], [PL(XY)]],
}
for nm in ("Box Slits", "Region Slits", "Facet Dome"):             # (a parameter has no defaults to ask for)
    SHAPES[nm].insert(0, [None] * len(SHAPES[nm][0]))           # nothing wired in: what each input holds then (defaults)

# ---------- second round: what the first left open ----------
DIRS = [[3, 0, 1], [0, 3, 1], [0, 1, 3], [1, 0, 3], [3, 2, 1], [1, 3, 2], [2, 3, 1], [2, 1, 3], [-3, 1, 2], [3, -1, 2], [3, 1, -2], [-1, -2, -3], [1, 1, 1], [2, 2, 1], [1, 1, 2],
        [1, 2, 2], [0.001, 1, 2], [5, 0.001, 1], [-5, 0, 1], [1, 0, -1], [0, -1, -2], [2, 1, 1], [1, 2, 1], [0, 1, 1], [1, 0, 1], [-1, 0, 0], [0, -1, 0], [1, -1, 0], [2, 0, -1], [0, 2, -1]]
ONE["Curve/Analysis/Perp Frame"] += [[C(*[[[0, 0, 0], d] for d in DIRS]), N(0.5)]]
BL_A, BL_B = C([[0, 0, 0], [4, 0, 0]]), C([[8, 2, 0], [12, 2, 0]])
ONE["Curve/Spline/Blend Curve Pt"] += [[BL_A, BL_B, P(p), I(k)] for k, p in ((1, [5.5, 0.5, 0]), (1, [7, 0.5, 0]), (1, [25, 0.5, 0]), (1, [160, 0.5, 0]), (1, [4.5, 0.5, 0]), (1, [6, 1.5, 0]),
                                                                       (2, [5.5, 0.5, 0]), (2, [7, 0.5, 0]), (2, [4.5, 0.5, 0]), (2, [6, 1.5, 0]))] + \
    [[BL_A, C([[8, 4, 0], [8, 8, 0]]), P([7, 1, 0]), I(1)], [BL_A, C([[8, 4, 0], [8, 8, 0]]), P([7, 1, 0]), I(2)], [BL_A, C([[8, 4, 0], [8, 8, 0]]), P([5, 2, 0]), I(1)]]
BBF = [0, 0, 0, 0, -1, 0, 1, 0, 0, -3, 3, 4, 4.5, 0, 3]                  # BB with its plane turned: its thin side along the plane's y
BR = [5, 0.25, 0, 0.5, 0.8660254037844386, 0, -0.8660254037844386, 0.5, 0, -4, 4, -0.25, 0.25, 0, 3]      # a slab across BA at 60 degrees
BH = box(2, 6, -2, 2, 1, 1.5)                                         # a level slab through BA
SHAPES["Box Slits"] += [[BX(BA, box(4, 4 + t, -3, 3, 0, 3)), N(0)] for t in (1.5, 2, 2.5, 2.9)]
SHAPES["DeBrep"] += [[NODE(G["Box Slits"], BX(BA, BD), N(0))], [NODE(G["Box Slits"], BX(BB, BA), N(0))], [NODE(G["Box Slits"], BX(BA, BBF), N(0))], [NODE(G["Box Slits"], BX(BA, BR), N(0))],
                     [NODE(G["Box Slits"], BX(BA, BH), N(0))]]
RA5 = [[0, 0, 0], [10, 0, 0], [10, 0, 5], [0, 0, 5], [0, 0, 0]]
RAR = RA[::-1]
RO = [[3.5, -2.598076211353316, 0], [6.5, 2.598076211353316, 0], [6.5, 2.598076211353316, 3], [3.5, -2.598076211353316, 3], [3.5, -2.598076211353316, 0]]
TRI = [[0, 0, 0], [10, 0, 0], [5, 0, 4], [0, 0, 0]]
SHAPES["DeBrep"] += [[NODE(G["Region Slits"], C(RA5, RB), N(0.5), N(0))], [NODE(G["Region Slits"], C(RAR, RB), N(0.5), N(0))], [NODE(G["Region Slits"], C(RA, RD), N(0.5), N(0))],
                     [NODE(G["Region Slits"], C(RA, RO), N(0.5), N(0))], [NODE(G["Region Slits"], C(TRI, RB), N(0.5), N(0.2))], [NODE(G["Region Slits"], C(RB, RA), N(0.5), N(0))]]
DOME4 = [[2, 2, 1], [8, 2, 1.5], [8, 8, 1], [2, 8, 0.5], [5, 5, 3], [5, 1, 0.8], [9, 5, 1.2], [1, 5, 0.6], [5, 9, 1.1]]
SHAPES["Facet Dome"] += [[P(*DOME4), None, None], [P(*DOME4), BX(box(0, 10, 0, 10, -1, 4)), None], [P(*DOME3), None, N(3)]]
TOLC = [[0, 0, 0], [1, 0.0005, 0], [2, 0.002, 0], [3, 0.009, 0], [4, 0.02, 0], [5, 0.05, 0], [6, 0.2, 0], [7, 0.5, 0], [8, 1.5, 0]]
GAPC = [[x, 0, 0] for x in (0, 1, 2, 3, 5, 8, 12, 17, 25, 40)]
SHUF = [[x, 0, 0] for x in (5, 1, 9, 3, 7)]
RING = [[2 * math.cos(k * math.pi / 6), 2 * math.sin(k * math.pi / 6), 0] for k in (3, 7, 0, 10, 5, 1, 8, 2, 11, 4, 9, 6)]
DZ = [p for z in range(21) for p in ([0, 0, z * 0.25], [1, 0, z * 0.25], [1, 1, z * 0.25])]
XZ = [0, 0, 0, 1, 0, 0, 0, 0, 1]
SHAPES["Intersect/Mathematical/Point Cloud Section"] += [[CL({"P": TOLC}), PL(XZ)], [CL({"P": GAPC}), PL(XZ)], [CL({"P": SHUF}), PL(XZ)], [CL({"P": RING}), PL(XY)]]
SHAPES["Intersect/Mathematical/Point Cloud Contour"] += [[CL({"P": DZ}), None, None, None, None], [CL({"P": DZ}), P([0, 0, 1.1]), V([0, 0, 1]), N(1), None], [CL({"P": DZ}), P([0, 0, 0]), V([0, 0, 2]), N(1), B(True)],
                                                         [CL({"P": DZ}), P([0, 0, 5]), V([0, 0, -1]), N(1), None], [CL({"P": DZ}), None, None, N(0.5), None], [CL({"P": DZ}), P([0, 0, 1]), None, N(1.5), B(True)]]
TWO = {"type": "cloud", "tree": {"{0}": [SMALL, COL], "{1}": [NRM]}}
SHAPES["Vector/Point/Point Cloud Attributes"] += [[TWO, None, None, None, None, None]]
SHAPES["Vector/Point/Reduce Point Cloud"] += [[CL({"P": GRID}), I(5)], [CL({"P": GRID}), I(35)], [CL({"P": GRID}), I(36)]]

# ---------- third round: how near a point must be to a section, a contour's spacing, slits along a level line ----------
LAD = [[i, 0.1 + 0.005 * i, 0] for i in range(11)]                    # 0.100 to 0.150 off the plane
SHAPES["Intersect/Mathematical/Point Cloud Section"] += [[CL({"P": LAD}), PL(XZ)], [CL({"P": LAD + [[0, 100, 0], [50, -100, 30]]}), PL(XZ)],
                                                         [CL({"P": [[x * 0.01, y, 0] for x, y in ((0, 0.004), (1, 0.008), (2, 0.012), (3, 0.02), (4, 0.05), (5, 0.1))]}), PL(XZ)],
                                                         [CL({"P": [[x * 100, y, 0] for x, y in ((0, 0.1), (1, 0.12), (2, 0.15), (3, 0.3), (4, 1), (5, 3))]}), PL(XZ)]]
ZL = [[i, 0, 0.1 + 0.005 * i] for i in range(11)] + [[0, 0, -0.5]]
DZ7 = [p for z in range(15) for p in ([0, 0, z * 0.5], [1, 0, z * 0.5], [1, 1, z * 0.5])]
SHAPES["Intersect/Mathematical/Point Cloud Contour"] += [[CL({"P": ZL}), P([0, 0, 0]), None, N(100), None], [CL({"P": ZL}), P([0, 0, 0]), None, N(0.4), None],
                                                         [CL({"P": DZ7}), None, None, None, None], [CL({"P": DZ7}), P([0, 0, 0.5]), V([0, 0, 3]), N(1), B(True)]]
BL, BL2 = box(6, 14, -2, 2, 1, 1.5), box(0, 10, -2, 2, 1, 1.5)       # level slabs through BA: the line between them runs along x
SHAPES["DeBrep"] += [[NODE(G["Box Slits"], BX(BA, BL), N(0))], [NODE(G["Box Slits"], BX(BA, BL2), N(0))], [NODE(G["Box Slits"], BX(BL2, BA), N(0))]]


def main():
    import json
    from pathlib import Path
    here = Path(__file__).resolve().parent
    s = (here.parents[1] / "groundtrack" / "desktop_web" / "graph" / "nodes" / "ports.js").read_text(encoding="utf-8")
    table = json.loads(s[s.index("export const PORTS = ") + 21:].rstrip().rstrip(";"))
    short = {v: k for k, v in KEYS.items()}
    guid = lambda k: G[k] if k in G else G[short[k]] if k in short else table[k]["guid"]
    key = lambda k: KEYS.get(k, k)
    flat = [{"name": f"{key(k)} · q3 {j + 1}", "component": guid(k), "key": key(k), "inputs": ins} for k, rows in ONE.items() for j, ins in enumerate(rows)]
    shapes = [{"name": f"{key(k)} · q3 {j + 1}", "component": guid(k), "key": key(k), "inputs": ins, **({"defaults": True} if all(i is None for i in ins) else {})} for k, rows in SHAPES.items() for j, ins in enumerate(rows)]
    (here / "cases" / "auto_pack_q3.json").write_text(json.dumps(flat, ensure_ascii=False, indent=0), encoding="utf-8")
    (here / "cases" / "q3_shapes.json").write_text(json.dumps(shapes, ensure_ascii=False, indent=0), encoding="utf-8")
    print("auto_pack_q3", len(flat), "cases; q3_shapes", len(shapes), "cases  (after make_fixtures.py: move fixtures/q3_shapes.json into fixtures/q3/)")


if __name__ == "__main__":
    main()
