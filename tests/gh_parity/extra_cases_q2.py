"""Cases written by hand for package q2 (nodes/surface3.js): Network Surface, Patch, Fit Loft, Fillet Edge, Untrim / Copy
Trim / Retrim, Point In Trim, Geodesic, Offset on Srf, Surface | Line, Surface | Curve, Surface Split, Split / Trim with
Brep(s). Made-up geometry only.

    .venv/Scripts/python.exe tests/gh_parity/extra_cases_q2.py          (writes cases/q2_shapes.json)
    py -3.11 tests/gh_parity/make_fixtures.py q2_shapes                  (then move fixtures/q2_shapes.json into fixtures/q2/)
Compared by tests/graph/q2.test.mjs. None of these nodes is in ports.js: the cases name their component by its GUID from
plans/node_editor/gh_components.json, and the first case of each records its inputs' defaults.
Input kinds as extra_cases_p9.py: "srf" {"pts", "nu", "deg"} (reparameterised, 0 to 1 both ways), "brep" {"box"} /
{"srf"} / {"mesh"}, "node" (another component's output).
"""
import math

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
def C(*v): return one("polyline", *v)
def LN(*v): return one("line", *v)
def S(*v): return one("srf", *v, flags=["reparam"])
def BR(*v): return one("brep", *v)
def NODE(key, *ins, out=0, flags=None):
    o = {"type": "node", "component": key, "inputs": list(ins), "out": out}      # the key: main() puts the GUID in
    if flags:
        o["flags"] = flags
    return o


GRID = lambda nu, nv, z: [[2 * i, 1.5 * j, z(i, j)] for i in range(nu) for j in range(nv)]
S1 = {"pts": [[0, 0, 0], [0, 3, 0], [4, 0, 0], [4, 3, 1]], "nu": 2, "deg": [1, 1]}           # (4u, 3v, uv)
SF = {"pts": GRID(3, 3, lambda i, j: 0), "nu": 3, "deg": [1, 1]}                              # flat, 0-4 by 0-3
BUMP = [[0, 1, 0, 0], [1, 2, 1, 0], [0, 1, 3, 1], [0, 0, 1, 2]]
S3 = {"pts": GRID(4, 4, lambda i, j: BUMP[i][j]), "nu": 4, "deg": [3, 3]}                    # 0-6 by 0-4.5
S4 = {"pts": GRID(5, 4, lambda i, j: 0.5 * ((i * 7 + j * 3) % 4)), "nu": 5, "deg": [3, 2]}     # 0-8 by 0-4.5
SQ = [[0, 0, 0], [4, 0, 0], [4, 4, 0], [0, 4, 0], [0, 0, 0]]
EL = [[0, 0, 0], [6, 0, 0], [6, 2, 0], [2, 2, 0], [2, 5, 0], [0, 5, 0], [0, 0, 0]]
WARP = [[0, 0, 0], [4, 0, 1], [4, 4, 0], [0, 4, 1], [0, 0, 0]]
L, L2, L3, L4 = [[1, 1, 0], [5, 1, 0], [5, 4, 0]], [[1, 1, 3], [5, 2, 3], [6, 5, 4]], [[0, 0, 6], [5, 0, 6], [7, 4, 6]], [[1, 0, 9], [4, 1, 8], [6, 3, 9]]
LA, LB, LC, LD = [[0, 0, 0], [4, 0, 0]], [[0, 1, 2], [4, 2, 2.5]], [[0, 3, 3], [4, 3.5, 3]], [[0, 5, 2], [4, 6, 1]]


def cube(x0, y0, z0, x1, y1, z1):
    v = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]
    return {"v": v, "f": [[0, 3, 2, 1], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7]]}


CUBE, CUBE2, SLAB = cube(0, 0, 0, 2, 2, 2), cube(3, 0, 0, 5, 2, 2), cube(0, 0, 0, 4, 3, 2)
TILT = [1, 2, 3, 0, 1, 0, 0, 0, 1]
BOX = TILT + [0, 2, -1, 1, 0, 3]


def f(x, y): return 0.5 * math.sin(math.pi * x / 6) + 0.3 * math.cos(math.pi * y / 4)
def r6(p): return [round(c, 6) for c in p]


NU_ = [[r6([x, 4 * k / 16, f(x, 4 * k / 16)]) for k in range(17)] for x in (0, 3, 6)]        # along y, at x = 0, 3, 6
NV_ = [[r6([6 * k / 24, y, f(6 * k / 24, y)]) for k in range(25)] for y in (0, 2, 4)]        # along x, at y = 0, 2, 4
SAG = [[r6([6 * k / 24, y, 0.8 * math.sin(math.pi * k / 24)]) for k in range(25)] for y in (0, 4)]
STR = [[[x, 0, 0.8 * math.sin(math.pi * x / 6)], [x, 4, 0.8 * math.sin(math.pi * x / 6)]] for x in (0, 1.5, 3, 4.5, 6)]
DOME = [r6([2 + 2 * math.cos(2 * math.pi * k / 24), 2 + 2 * math.sin(2 * math.pi * k / 24), 0]) for k in range(25)]


def bsrf(curve): return NODE("Surface/Freeform/Boundary Surfaces", C(curve), flags=["reparam"])


SHAPES = {
    "Surface/Freeform/Network Surface": [[C(*STR), C(*SAG), I(1)], [C(*NU_), C(*NV_), I(1)], [C(*NU_), C(*NV_), I(0)], [C(*NU_), C(*NV_), I(3)], [C(*NU_[:2]), C(*NV_), I(1)]],
    "Surface/Freeform/Patch": [[C(SQ), None, I(10), N(1), B(True)], [C(WARP), None, I(10), N(1), B(True)], [C(SQ), P([2, 2, 1]), I(10), N(1), B(True)], [C(EL), None, I(10), N(1), B(True)],
                               [C(EL), None, I(10), N(1), B(False)], [C(WARP), None, I(4), N(5), B(True)], [C(DOME), P([2, 2, 1.5]), I(10), N(1), B(True)]],
    "Surface/Freeform/Fit Loft": [[C(L, L2, L3), I(10), I(3), I(3)], [C(L, L2, L3, L4), I(6), I(3), I(3)], [C(LA, LB, LC, LD), I(4), I(1), I(3)], [C(L, L2, L3, L4), I(5), I(2), I(1)], [C(L, L2, L3, L4), I(12), I(3), I(2)]],
    "Surface/Util/Fillet Edge": [[BR({"mesh": SLAB}), None, None, I(0), N(0.5)], [BR({"mesh": SLAB}), I(0), I(0), I(0), N(0.5)], [BR({"mesh": SLAB}), I(1), I(0), I(0), N(0.5)], [BR({"mesh": SLAB}), I(1), I(1), I(0), N(0.5)],
                                 [BR({"mesh": SLAB}), None, None, I(1), N(0.5)], [BR({"mesh": SLAB}), None, None, I(0, 1), N(0.5)], [BR({"mesh": SLAB}), None, None, I(0, 1, 2, 3), N(0.4)],
                                 [BR({"mesh": SLAB}), None, None, I(*range(12)), N(0.3)], [BR({"mesh": SLAB}), None, None, I(0, 5), N(0.3, 0.6)], [BR({"mesh": CUBE}), None, None, I(*range(12)), N(0.5)],
                                 [BR({"mesh": SLAB}), None, None, None, N(0.3)], [BR({"box": BOX}), None, None, I(0), N(0.4)]],
    "Surface/Util/Untrim": [[bsrf(EL)], [S(S3)], [bsrf(DOME)]],
    "Surface/Util/Copy Trim": [[bsrf(EL), S(SF)], [bsrf(EL), S(S3)], [bsrf(DOME), S(S1)]],
    "Surface/Util/Retrim": [[bsrf(EL), S(S3)], [bsrf(DOME), S(S3)], [bsrf(DOME), S(SF)]],
    "Surface/Analysis/Point In Trim": [[S(S3), P([0.5, 0.5, 0], [1.5, 0.5, 0], [0, 1, 0])], [bsrf(EL), P([0.25, 0.25, 0], [0.75, 0.75, 0], [0.32, 0.39, 0], [0.34, 0.41, 0], [0.3, 0.9, 0], [0.9, 0.3, 0])],
                                       [bsrf(DOME), P([0.5, 0.5, 0], [0.05, 0.05, 0], [0.9, 0.5, 0], [0.86, 0.86, 0])]],
    "Curve/Spline/Geodesic": [[S(S1), P([0.5, 0.5, 0]), P([3.5, 2.5, 1.5])], [S(S4), P([1, 1, 1]), P([7, 4, 1])], [S(SF), P([0.5, 0.5, 0]), P([3.5, 2.5, 0])], [S(S3), P([0.5, 4, 0]), P([5.5, 0.5, 1])]],
    "Curve/Util/Offset on Srf": [[C([[1, 1, 0], [3, 1.5, 0]]), N(0.5), S(SF)], [C([[1, 1, 0], [3, 2, 0], [3.5, 0.5, 0]]), N(0.3), S(SF)], [C([[1, 1, 0], [3, 1.5, 0]]), N(-0.4), S(SF)],
                                 [NODE("Curve/Spline/Iso Curve", S(S3), P([0.5, 0.5, 0])), N(0.3), S(S3)], [NODE("Curve/Spline/Iso Curve", S(S3), P([0.4, 0.6, 0]), out=1), N(-0.25), S(S3)]],
    "Intersect/Mathematical/Surface | Line": [[S(S3), LN([[2, 1, -2], [2.5, 2, 5]])], [S(S1), LN([[0, 0, -1], [4, 3, 2]])], [S(SF), LN([[1, 1, 0], [3, 2, 0]])], [S(S3), LN([[0, 2, 0.8], [6, 2, 0.8]])],
                                              [S(S3), LN([[2, 2, 3], [2, 2, 2.5]])], [S(S4), LN([[1, 0.5, -1], [7, 4, 3]])]],
    "Intersect/Physical/Surface | Curve": [[S(S3), C([[0.5, 0.5, 3], [3, 2, -1], [5, 4, 3]])], [S(S1), C([[0, 1, -1], [2, 1, 2], [4, 1, -1]])], [S(SF), C([[1, 1, 0], [2, 1, 0], [2, 2, 0]])],
                                           [S(S4), C([[0.5, 0.5, 2], [3, 1, -1], [5, 3, 3], [7.5, 4, -1]])], [S(S3), C([[1, 1, 5], [2, 2, 6]])]],
    "Intersect/Physical/Surface Split": [[S(SF), C([[1, -1, 0], [1, 4, 0]])], [S(SF), C([[1, -1, 0], [1, 4, 0]], [[-1, 2, 0], [5, 2, 0]])], [S(S3), C([[3, -1, 5], [3, 6, 5]])],
                                         [S(SF), C([[1, 1, 0], [2, 1, 0], [2, 2, 0], [1, 2, 0], [1, 1, 0]])], [S(SF), C([[1, -1, 0], [1, 1.5, 0]])], [S(S1), C([[2, 0, 0], [2, 3, 0.5]])],
                                         [S(SF), C([[0.5, -1, 0], [2, 1.5, 0], [3.5, -1, 0]])]],
    "Intersect/Region/Split with Brep": [[C([[-1, 1, 1], [3, 1, 1]]), BR({"mesh": CUBE})], [C([[-1, 0.5, 0.5], [1, 0.5, 0.5], [1, 0.5, 3], [1.5, 1.5, 1]]), BR({"mesh": CUBE})], [C([[0.5, 0.5, 0.5], [1.5, 1, 1]]), BR({"mesh": CUBE})],
                                         [C([[3, 3, 3], [4, 4, 4]]), BR({"mesh": CUBE})], [C([[0, 0, 0], [5, 5, 5]]), BR({"box": BOX})], [C([[2, 2, -1], [2, 2, 5]]), BR({"srf": S3})]],
    "Intersect/Region/Split with Breps": [[C([[-1, 1, 1], [6, 1, 1]]), BR({"mesh": CUBE}, {"mesh": CUBE2})], [C([[1, 1, -1], [1, 1, 3], [4, 1, 3], [4, 1, 1]]), BR({"mesh": CUBE}, {"mesh": CUBE2})]],
    "Intersect/Region/Trim with Brep": [[C([[-1, 1, 1], [3, 1, 1]]), BR({"mesh": CUBE})], [C([[-1, 0.5, 0.5], [1, 0.5, 0.5], [1, 0.5, 3], [1.5, 1.5, 1]]), BR({"mesh": CUBE})], [C([[0.5, 0.5, 0.5], [1.5, 1, 1]]), BR({"mesh": CUBE})],
                                        [C([[3, 3, 3], [4, 4, 4]]), BR({"mesh": CUBE})], [C([[0, 0, 0], [5, 5, 5]]), BR({"box": BOX})], [C([[2, 2, -1], [2, 2, 5]]), BR({"srf": S3})]],
    "Intersect/Region/Trim with Breps": [[C([[-1, 1, 1], [6, 1, 1]]), BR({"mesh": CUBE}, {"mesh": CUBE2})], [C([[1, 1, -1], [1, 1, 3], [4, 1, 3], [4, 1, 1]]), BR({"mesh": CUBE}, {"mesh": CUBE2})]],
}

SQR = [[1, 1, 0], [3, 1, 0], [3, 2, 0], [1, 2, 0], [1, 1, 0]]
SQR2 = [[1, 0.5, 0], [3, 0.5, 0], [3, 2.5, 0], [1, 2.5, 0], [1, 0.5, 0]]
ROT = [r6([3 + x * math.cos(math.pi / 6) - y * math.sin(math.pi / 6), 3 + x * math.sin(math.pi / 6) + y * math.cos(math.pi / 6), 0]) for x, y in ((-2, -0.8), (2, -0.8), (2, 0.8), (-2, 0.8), (-2, -0.8))]
RING = [[1, 0.5, 0], [3, 0.5, 0], [3, 2.5, 0], [1, 2.5, 0], [1, 0.5, 0]]        # counter-clockwise: its left is inside

HEX = [[1, 0.5, 0], [3, 0.5, 0], [3.5, 1.5, 0], [3, 2.5, 0], [1, 2.5, 0], [0.5, 1.5, 0], [1, 0.5, 0]]
TRI = [[1, 1, 0], [3, 1.5, 0], [1.5, 2.5, 0], [1, 1, 0]]
TRAP = [[0, 0, 0], [4, 0, 0], [3, 2, 0], [1, 2, 0], [0, 0, 0]]
QUAD = [[0, 0, 0], [4, 0.5, 0], [3, 3, 0], [0.5, 2, 0], [0, 0, 0]]
ELR = [r6([x * math.cos(math.pi / 6) - y * math.sin(math.pi / 6), x * math.sin(math.pi / 6) + y * math.cos(math.pi / 6), 0]) for x, y, _ in EL]
ELS = EL[2:-1] + EL[:3]                                                      # EL from its third point: its first edge runs along -x

# a second batch (q2_more): a rectangle's region (untrimmed in Rhino), a Retrim that can succeed, a triangle's frame, closed offsets
MORE = {
    "Surface/Util/Retrim": [[bsrf(SQR), S(SF)], [bsrf(SQR), S(S3)], [bsrf(SQR2), S(S1)], [bsrf(HEX), S(SF)], [bsrf(HEX), S(S1)]],
    "Surface/Util/Untrim": [[bsrf(ROT)], [bsrf(TRI)], [bsrf(TRAP)], [bsrf(QUAD)], [bsrf(ELR)], [bsrf(ELS)]],
    "Surface/Util/Copy Trim": [[bsrf(ROT), S(SF)], [bsrf(SQR), S(S3)], [bsrf(TRI), S(S3)]],
    "Surface/Analysis/Point In Trim": [[bsrf(ROT), P([0.5, 0.5, 0], [0.1, 0.5, 0], [0.5, 0.1, 0], [0.2, 0.2, 0], [0.8, 0.8, 0])],
                                       [bsrf(TRI), P([0.5, 0.5, 0], [0.1, 0.1, 0], [0.9, 0.1, 0], [0.3, 0.6, 0], [0.6, 0.3, 0], [0.1, 0.9, 0])], [bsrf(TRI), P([0.8, 0.8, 0], [0.6, 0.6, 0], [0.45, 0.5, 0])]],
    "Curve/Util/Offset on Srf": [[C(RING), N(0.3), S(SF)], [C(RING), N(-0.3), S(SF)], [C([[1, 1, 0], [3, 1.5, 0]]), N(0.5), S(S1)]],
}

GUID = {}


def main():
    import json
    from pathlib import Path
    here = Path(__file__).resolve().parent
    rows = json.loads((here.parents[1] / "plans" / "node_editor" / "gh_components.json").read_text(encoding="utf-8"))["components"]
    for r in rows:
        GUID.setdefault(r["tab"] + "/" + r["panel"] + "/" + r["name"], r["guid"])

    def guids(spec):                                                         # a node source names its component by key until GUID is known
        if isinstance(spec, dict) and spec.get("type") == "node":
            if spec["component"] in GUID:
                spec["component"] = GUID[spec["component"]]
            for s in spec["inputs"]:
                guids(s)
    for book, tag, name in ((SHAPES, "q2", "q2_shapes"), (MORE, "q2b", "q2_more")):
        done = []
        for key, rows_ in book.items():
            for j, ins in enumerate(rows_):
                for spec in ins:
                    guids(spec)
                c = {"name": f"{key} · {tag} {j + 1}", "component": GUID[key], "key": key, "inputs": ins}
                if j == 0 and book is SHAPES:
                    c["defaults"] = True
                done.append(c)
        (here / "cases" / f"{name}.json").write_text(json.dumps(done, ensure_ascii=False, indent=0), encoding="utf-8")
        print(name, len(done), "cases,", len(book), f"nodes  (after make_fixtures.py: move fixtures/{name}.json into fixtures/q2/)")


if __name__ == "__main__":
    main()
