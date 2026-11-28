"""Cases written by hand for the rest of the Curve tab (nodes/curves3.js). Read by auto_cases.py (N, I, B, T, D, P, V, TR, C, PL):
    .venv/Scripts/python.exe tests/gh_parity/auto_cases.py --pack curves3 "<the nodes>" w1,w2,later
LATER: nodes ports.js does not have (read later from Grasshopper), by their guid in plans/node_editor/gh_components.json:
only the cases here are asked of them. Curves that are not polylines: CIRC([plane (9), radius]), ARC([plane, radius, from, to])."""
LN = [[0, 0, 0], [10, 0, 0]]
L = [[1, 1, 0], [5, 1, 0], [5, 4, 0]]
SQ = [[0, 0, 0], [4, 0, 0], [4, 4, 0], [0, 4, 0], [0, 0, 0]]
A = [[0, 0, 0], [4, 0, 0], [4, 3, 0], [0, 3, 2]]
ZZ = [[0, 0, 0], [2, 3, 0], [4, 0, 0], [6, 3, 0], [8, 0, 0]]
SP = [[0, 0, 0], [5, 0, 1], [5, 5, 2], [0, 5, 3], [0, 1, 4]]
TRI = [[0, 0, 0], [6, 0, 0], [2, 5, 0], [0, 0, 0]]
PTS = [[0, 0, 0], [2, 3, 0], [5, 4, 1], [8, 1, 0], [10, 2, 2]]
XY = [0, 0, 0, 1, 0, 0, 0, 1, 0]
XZ = [0, 0, 0, 1, 0, 0, 0, 0, 1]
TP = [1, 2, 3, 0, 1, 0, 0, 0, 1]
QUAD = {"v": [[-1, -1, 2], [12, -1, 2], [12, 12, 2], [-1, 12, 2]], "f": [[0, 1, 2, 3]]}
SLOPE = {"v": [[-1, -1, -0.2], [12, -1, 2.4], [12, 12, 2.4], [-1, 12, -0.2]], "f": [[0, 1, 2, 3]]}


def CIRC(*v):
    return {"type": "circle", "tree": {"{0}": [list(a) for a in v]}}


def ARC(*v):
    return {"type": "arc", "tree": {"{0}": [list(a) for a in v]}}


def MESH(*v):
    return {"type": "mesh", "tree": {"{0}": list(v)}}


at = lambda x, y: [x, y, 0, 1, 0, 0, 0, 1, 0]
LATER = {
    "Curve/Analysis/Extremes": "ebd6c758-19ae-4d74-aed7-b8a0392ff743", "Curve/Analysis/Derivatives": "ab14760f-87a6-462e-b481-4a2c26a9a0d7",
    "Curve/Analysis/Torsion": "dbe9fce4-b6b3-465f-9615-34833c4763bd", "Curve/Analysis/Curvature Graph": "7376fe41-74ec-497e-b367-1ffe5072608b",
    "Curve/Primitive/Line 2Plane": "510c4a63-b9bf-42e7-9d07-9d71290264da", "Curve/Primitive/Line 4Pt": "b9fde5fa-d654-4306-8ee1-6b69e6757604",
    "Curve/Primitive/Tangent Lines": "ea0f0996-af7a-481d-8099-09c041e6c2d5", "Curve/Primitive/Tangent Lines (Ex)": "d6d68c93-d00f-4cd5-ba89-903c7f6be64c",
    "Curve/Primitive/Tangent Lines (In)": "e0168047-c46a-48c6-8595-2fb3d8574f23", "Curve/Primitive/Circle Fit": "be52336f-a2e1-43b1-b5f5-178ba489508a",
    "Curve/Primitive/Circle TanTan": "50b204ef-d3de-41bb-a006-02fba2d3f709", "Curve/Primitive/Circle TanTanTan": "dcaa922d-5491-4826-9a22-5adefa139f43",
    "Curve/Primitive/InCircle": "28b1c4d4-ab1c-4309-accd-1b7a954ed948", "Curve/Primitive/InEllipse": "679a9c6a-ab97-4c20-b02c-680f9a9a1a44",
    "Curve/Primitive/BiArc": "75f4b0fd-9721-47b1-99e7-9c098b342e67", "Curve/Primitive/Modified Arc": "9d8dec9c-3fd1-481c-9c3d-75ea5e15eb1a",
    "Curve/Primitive/Tangent Arcs": "f1c0783b-60e9-42a7-8081-925bc755494c", "Curve/Primitive/Polygon Edge": "f4568ce6-aade-4511-8f32-f27d8a6bf9e9",
    "Curve/Spline/Knot Vector": "846470bd-4918-4d00-9388-7e022b2cba73", "Curve/Spline/Nurbs Curve PWK": "1f8e1ff7-8278-4421-b39d-350e71d85d37",
}
EXTRA = {
    "Curve/Analysis/Curve Proximity": [[C(LN), C([[2, 3, 0], [6, 1, 0]])], [C(SQ), C([[6, 1, 0], [9, 5, 0]])], [C(L), C(ZZ)], [C(SP), C([[0, 0, 5], [5, 5, 5]])]],
    "Curve/Analysis/Curve Nearest Object": [[C(LN), C([[0, 5, 0], [5, 6, 0]], [[3, -2, 0], [8, -4, 0]], [[20, 0, 0], [25, 0, 0]])], [C(SQ), P([10, 10, 0], [5, 2, 0], [2, 2, 3])]],
    "Curve/Analysis/Curve Side": [[C(LN), P([3, 2, 0]), None], [C(LN), P([3, -2, 0]), None], [C(LN), P([5, 0, 0]), None], [C(L), P([6, 0, 0]), None], [C(L), P([4, 2, 0]), None],
                                  [C(LN), P([3, 2, 0]), PL(XZ)], [C(SQ), P([2, 2, 0]), None], [C(L), P([7, 7, 0]), None]],
    "Curve/Analysis/Point In Curve": [[P([2, 2, 0]), C(SQ)], [P([5, 2, 0]), C(SQ)], [P([4, 2, 0]), C(SQ)], [P([2, 2, 3]), C(SQ)], [P([1, 1, 0]), C(TRI)], [P([1, 1, 0]), C(LN)]],
    "Curve/Analysis/Point in Curves": [[P([2, 2, 0]), C(SQ, [[1, 1, 0], [3, 1, 0], [3, 3, 0], [1, 3, 0], [1, 1, 0]])], [P([5, 5, 0]), C(SQ, TRI)], [P([1, 1, 0]), C(SQ, TRI)], [P([4, 2, 0]), C(TRI, SQ)], [P([5, 1, 0]), C(SQ, TRI)]],
    "Curve/Analysis/Extremes": [[C(ZZ), PL(XY)], [C(SP), PL(XY)], [C(A), PL([0, 0, 0, 0, 1, 0, 0, 0, 1])], [C(SQ), PL(XY)]],
    "Curve/Analysis/Derivatives": [[C(L), N(0.5)], [C(SP), N(1.25)], [C(L), N(2)]],
    "Curve/Analysis/Torsion": [[C(SP), N(1.5)], [C(L), N(0.2)]],
    "Curve/Analysis/Curvature Graph": [[C(L), I(1), I(100)]],
    "Curve/Division/Curve Contour": [[C(SP), P([0, 0, 0]), V([0, 0, 1]), N(1)], [C(ZZ), P([0, 0, 0]), V([0, 1, 0]), N(1)], [C(SQ), P([0, 0.5, 0]), V([0, 1, 0]), N(1.5)], [C(LN), P([0, 0, 0]), V([1, 0, 0]), N(2.5)]],
    "Curve/Division/Contour (ex)": [[C(SP), PL(XY), N(0.5, 1.5, 3), None], [C(SP), PL(XY), None, N(1)], [C(SP), PL(XY), None, N(0.5, 1)], [C(ZZ), PL([0, -0.5, 0, 1, 0, 0, 0, 0, -1]), None, N(1)]],
    "Curve/Primitive/Line 2Plane": [[C(LN), PL([2, 0, 0, 0, 1, 0, 0, 0, 1]), PL([7, 0, 0, 0, 1, 0, 0, 0, 1])], [C([[0, 0, 0], [1, 1, 1]]), PL([0, 0, 5, 1, 0, 0, 0, 1, 0]), PL([0, 0, -2, 1, 0, 0, 0, 1, 0])]],
    "Curve/Primitive/Line 4Pt": [[C(LN), P([2, 3, 0]), P([12, -1, 4])], [C([[0, 0, 0], [1, 1, 1]]), P([5, 0, 0]), P([0, 0, 0])]],
    "Curve/Primitive/Tangent Lines": [[P([10, 0, 0]), CIRC([XY, 3])], [P([1, 8, 2]), CIRC([TP, 2])], [P([5, 5, 0]), CIRC([at(1, 1), 2])]],
    "Curve/Primitive/Tangent Lines (Ex)": [[CIRC([XY, 2]), CIRC([at(8, 0), 1])], [CIRC([XY, 1]), CIRC([at(3, 4), 3])]],
    "Curve/Primitive/Tangent Lines (In)": [[CIRC([XY, 2]), CIRC([at(8, 0), 1])], [CIRC([XY, 1]), CIRC([at(6, 8), 3])]],
    "Curve/Primitive/Circle Fit": [[P([0, 0, 0], [4, 0, 0], [4, 4, 0], [0, 4, 0])], [P([3, 0, 0], [0, 3, 0], [-3, 0.2, 0], [0, -2.9, 0], [2.1, 2.1, 0])], [P([1, 0, 0], [0, 1, 0.1], [-1, 0, 0], [0, -1, -0.1], [0.7, 0.7, 0])]],
    "Curve/Primitive/Circle TanTan": [[C(LN), C([[0, 0, 0], [0, 10, 0]]), P([3, 4, 0])], [C(L), C([[0, 6, 0], [6, 9, 0]]), P([2, 4, 0])]],
    "Curve/Primitive/Circle TanTanTan": [[C(LN), C([[0, 0, 0], [0, 10, 0]]), C([[10, 0, 0], [0, 10, 0]]), P([2, 2, 0])], [C(LN), C([[0, 0, 0], [0, 10, 0]]), C([[10, 0, 0], [0, 10, 0]]), P([12, 12, 0])]],
    "Curve/Primitive/InCircle": [[P([0, 0, 0]), P([6, 0, 0]), P([2, 5, 0])], [P([1, 0, 0]), P([0, 2, 1]), P([0, 0, 3])]],
    "Curve/Primitive/InEllipse": [[P([0, 0, 0]), P([6, 0, 0]), P([2, 5, 0])], [P([1, 0, 0]), P([0, 2, 1]), P([0, 0, 3])]],
    "Curve/Primitive/BiArc": [[P([0, 0, 0]), V([1, 0, 0]), P([10, 0, 0]), V([1, 0, 0]), N(1)], [P([0, 0, 0]), V([0, 1, 0]), P([10, 0, 0]), V([0, -1, 0]), N(1)], [P([0, 0, 0]), V([1, 1, 0]), P([10, 2, 0]), V([1, 0, 0]), N(1)], [P([0, 0, 0]), V([1, 1, 0]), P([10, 2, 0]), V([1, 0, 0]), N(0.5)]],
    "Curve/Primitive/Modified Arc": [[ARC([XY, 3, 0, 2]), N(5), None], [ARC([XY, 3, 0, 2]), None, D((0, 1))], [CIRC([XY, 2]), N(1), D((0.5, 2))]],
    "Curve/Primitive/Tangent Arcs": [[CIRC([XY, 2]), CIRC([at(8, 0), 1]), N(3)], [CIRC([XY, 1]), CIRC([at(0, 5), 1.5]), N(4)]],
    "Curve/Primitive/Polygon Edge": [[P([0, 0, 0]), P([2, 0, 0]), P([1, 5, 0]), I(6)], [P([0, 0, 0]), P([2, 0, 0]), P([1, -5, 0]), I(5)], [P([0, 0, 0]), P([0, 3, 0]), P([0, 0, 4]), I(4)]],
    "Curve/Spline/Interpolate (t)": [[P(*PTS), V([1, 0, 0]), V([0, 1, 0]), I(1)], [P(*PTS), V([0, 0, 0]), V([0, 0, 0]), I(1)], [P(*PTS), V([0, 3, 0]), V([1, 1, 0]), I(0)], [P(*PTS), V([1, 0, 0]), V([0, 0, 0]), I(2)],
                                     [P(*PTS[:2]), V([0, 1, 0]), V([0, 1, 0]), I(1)], [P(*PTS[:3]), V([1, 0, 0]), V([1, 0, 0]), I(1)]],
    "Curve/Spline/Kinky Curve": [[P(*PTS), I(3), N(0.5)], [P(*PTS), I(3), N(2)], [P(*ZZ), I(3), N(0.1)], [P([0, 0, 0], [2, 1, 0], [4, 1.5, 0], [6, 1, 0], [6, 5, 0], [8, 6, 0]), I(3), N(0.8)], [P(*PTS), I(1), N(0.5)]],
    "Curve/Spline/PolyArc": [[P(*PTS), V([1, 0, 0]), B(False)], [P(*PTS), None, B(False)], [P([0, 0, 0], [4, 0, 0], [4, 4, 0]), V([0, 1, 0]), B(True)]],
    "Curve/Spline/Tangent Curve": [[P([0, 0, 0], [4, 2, 0], [8, 0, 0]), V([1, 0, 0], [1, 0, 0], [1, -1, 0]), N(0.5), I(3)], [P([0, 0, 0], [4, 2, 0], [8, 0, 0]), V([1, 0, 0], [1, 0, 0], [1, -1, 0]), N(1), I(3)],
                                   [P(*PTS), V([1, 0, 0], [1, 1, 0], [1, 0, 0], [0, -1, 0], [1, 0, 0]), N(0.5), I(3)], [P(*PTS), V([1, 0, 0], [1, 1, 0], [1, 0, 0], [0, -1, 0], [1, 0, 0]), N(0.5), I(2)]],
    "Curve/Spline/Knot Vector": [[I(5), I(3), B(False)], [I(5), I(3), B(True)], [I(4), I(1), B(False)], [I(6), I(2), B(True)], [I(3), I(3), B(False)]],
    "Curve/Spline/Nurbs Curve PWK": [[P(*PTS), None, N(0, 0, 0, 1, 2, 2, 2)], [P(*PTS), N(1, 2, 1, 0.5, 1), N(0, 0, 0, 1, 2, 2, 2)], [P(*PTS), None, N(0, 0, 1, 2, 3, 3)], [P(*PTS), None, N(0, 1, 2, 3, 4)], [P(*PTS), None, N(0, 0, 0, 0.5, 3, 3, 3)]],
    "Curve/Spline/Blend Curve": [[C(LN), C([[15, 5, 0], [20, 5, 0]]), N(1), N(1), I(1)], [C(LN), C([[15, 5, 0], [20, 5, 0]]), N(1), N(1), I(2)], [C(LN), C([[15, 5, 0], [20, 5, 0]]), N(2), N(0.5), I(1)], [C(LN), C([[15, 5, 0], [20, 5, 0]]), N(1), N(1), I(0)],
                                 [C(L), C([[8, 0, 0], [12, 0, 0]]), N(1), N(1), I(3)], [C(L), C([[8, 0, 0], [12, 0, 0]]), N(1.5), N(1), I(2)]],
    "Curve/Spline/Connect Curves": [[C(LN, [[15, 5, 0], [20, 5, 0]], [[20, 10, 0], [10, 10, 0]]), I(1), B(False), N(1)], [C(LN, [[15, 5, 0], [20, 5, 0]], [[20, 10, 0], [10, 10, 0]]), I(2), B(True), N(1)], [C(LN, [[15, 5, 0], [20, 5, 0]], [[20, 10, 0], [10, 10, 0]]), I(0), B(False), N(1)]],
    "Curve/Spline/Catenary": [[P([0, 0, 0]), P([10, 0, 0]), N(12), V([0, 0, -1])], [P([0, 0, 0]), P([10, 0, 4]), N(15), V([0, 0, -1])], [P([0, 0, 0]), P([10, 0, 0]), N(8), V([0, 0, -1])], [P([0, 0, 0]), P([6, 3, 0]), N(9), V([0, -1, 0])]],
    "Curve/Util/Fillet": [[C(L), N(1)], [C(ZZ), N(0.5)], [C(SQ), N(1)], [C(L), N(5)], [C(A), N(0.5)]],
    "Curve/Util/Fillet #2": [[C(ZZ), N(1), N(0.5)], [C(SQ), N(2), N(1)], [C(L), N(1.2), N(1)]],
    "Curve/Util/Fillet Distance": [[C(L), N(1)], [C(ZZ), N(0.5)], [C(SQ), N(1)]],
    "Curve/Util/Offset Curve Loose": [[C(L), N(1), None], [C(ZZ), N(-0.5), None], [C(SQ), N(1), None], [C(L), N(1), PL(XZ)]],
    "Curve/Util/Project Curve": [[C(L), MESH(QUAD), V([0, 0, 1])], [C(ZZ), MESH(QUAD), V([0, 0, -1])], [C(L), MESH(SLOPE), V([0, 0, 1])]],
}
