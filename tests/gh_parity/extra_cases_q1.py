"""Cases written by hand for package q1 (nodes/morph2.js): the Transform > Morph nodes that work through a surface's
U and V: Surface Morph, Map to Surface, Surface Box, Blend Box, Sporph, Splop, MorphToMesh, Mirror Surface. Made-up
geometry only.

    .venv/Scripts/python.exe tests/gh_parity/extra_cases_q1.py [more]   (writes cases/q1_shapes.json, or with more cases/q1_more.json)
    py -3.11 tests/gh_parity/make_fixtures.py q1_shapes q1_more        (then move fixtures/q1_*.json into fixtures/q1/)
Compared by tests/graph/q1.test.mjs. Most of these nodes are not in ports.js (Grasshopper's "later" ones), so the cases
name their component by its GUID from plans/node_editor/gh_components.json. EXTRA is empty: auto_cases.py has nothing
of this package's to make.
Input kinds as extra_cases_p9.py ("srf" a NURBS surface on control points, reparameterised; "domain2"; "node": another
component's output). A twisted box is not written down by make_fixtures.py, so Surface Box and Blend Box are also asked
through Box Morph: the unit box's corners and a few points inside it, morphed into the twisted box, are its corners and
how it fills between them (a case of key Surface Box whose component is Box Morph). A surface fed to a node inside a
case is not reparameterised: those use one-span surfaces (S3, S1, S3UP), whose domain is 0 to 1 already.
"""
EXTRA = {}


def one(kind, *v, flags=None):
    o = {"type": kind, "tree": {"{0}": [x if isinstance(x, dict) else list(x) if isinstance(x, (list, tuple)) else x for x in v]}}
    if flags:
        o["flags"] = flags
    return o


def N(*v): return one("number", *v)
def B(*v): return one("boolean", *v)
def P(*v): return one("point", *v)
def C(*v): return one("polyline", *v)
def PL(*v): return one("plane", *v)
def D(*v): return one("domain", *v)
def D2(*v): return one("domain2", *v)
def M(*v): return one("mesh", *v)
def BX(*v): return one("box", *v)
def S(*v): return one("srf", *v, flags=["reparam"])
def SN(*v): return one("srf", *v)                                          # inside a node: not reparameterised
def NODE(key, *ins, out=0): return {"type": "node", "component": key, "inputs": list(ins), "out": out}
def VIA(key, *ins): return {"via": key, "inputs": list(ins)}               # a case asked of another component (Box Morph)


XY = [0, 0, 0, 1, 0, 0, 0, 1, 0]
GRID = lambda nu, nv, z, dx=2, dy=1.5: [[dx * i, dy * j, z(i, j)] for i in range(nu) for j in range(nv)]
SF = {"pts": GRID(3, 3, lambda i, j: 0), "nu": 3, "deg": [1, 1]}           # flat, x 0-4, y 0-3
S1 = {"pts": [[0, 0, 0], [0, 3, 0], [4, 0, 0], [4, 3, 1]], "nu": 2, "deg": [1, 1]}
BUMP = [[0, 1, 0, 0], [1, 2, 1, 0], [0, 1, 3, 1], [0, 0, 1, 2]]
S3 = {"pts": GRID(4, 4, lambda i, j: BUMP[i][j]), "nu": 4, "deg": [3, 3]}  # x 0-6, y 0-4.5
S3UP = {"pts": GRID(4, 4, lambda i, j: 5 + BUMP[j][i] * 0.5, 2.2, 1.6), "nu": 4, "deg": [3, 3]}
S4 = {"pts": GRID(5, 4, lambda i, j: 0.5 * ((i * 7 + j * 3) % 4)), "nu": 5, "deg": [3, 2]}

BOX = XY + [0, 4, 0, 3, 0, 1]
INBOX = [[0, 0, 0], [4, 3, 1], [1, 1, 0.5], [2.5, 0.7, 0.2], [3.9, 2.9, 0.9], [1, 2, 1], [-0.5, 1, 0.5], [2, 1.5, 2]]
TP = [1, 2, 3, 0, 1, 0, 0, 0, 1]                                           # x along y, y along z, z along x
TBOX = TP + [0, 4, 0, 3, 0, 1]
INTBOX = [[1 + c, 2 + a, 3 + b] for a, b, c in INBOX]
CRV = [[0.5, 0.5, 0], [2, 1, 0.3], [3.5, 2.5, 0.6], [1, 2.8, 1]]
TENT = {"v": [[0.5, 0.5, 0], [3.5, 0.5, 0], [3.5, 2.5, 0], [0.5, 2.5, 0], [2, 1.5, 1]], "f": [[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]]}
TENTQ = {"v": TENT["v"] + [[2, 0.5, 0.5]], "f": [[0, 5, 4], [5, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]]}

UNIT = XY + [0, 1, 0, 1, 0, 1]
PROBE = [[x, y, z] for z in (0, 1) for y in (0, 1) for x in (0, 1)] + [[0.5, 0.5, 0.5], [0.25, 0.75, 0.1], [0.9, 0.2, 0.6], [0.3, 0.4, 0]]

ABOVE = [[0.5, 0.5, 0], [2, 1, 0], [3, 2.5, 0], [1, 2, 0.5], [3.5, 0.4, -0.3], [2, 1.5, 1], [0, 0, 0], [4, 3, 0], [1.2, 0.3, 2]]
OUTSIDE = [[-1, 1, 0], [5, 2, 0.5], [2, -1, 0]]
SPL = [[0, 0, 0], [1, 0, 0], [2, 0, 0], [0, 1, 0], [0, 2, 0], [1, 1, 0], [-1, 0.5, 0], [0, 0, 1], [1, 0, 0.5], [-2, -1, 0.3], [0.3, -1.5, 0]]
SPLP = [2, 1, 0, 0.8660254037844387, 0.5, 0, -0.5, 0.8660254037844387, 0]  # a plane at 2, 1 turned 30 degrees
SPLQ = [[2 + 0.8660254037844387 * x - 0.5 * y, 1 + 0.5 * x + 0.8660254037844387 * y, z] for x, y, z in SPL]
MIR = [[1, 1, 4], [3, 2, -1], [5, 4, 3], [2, 2.2, 1.5], [-1, 2, 1], [7, 5, 2], [3, -2, 0.5], [6.5, 2, 1]]

# MorphToMesh's reference polygons (its own, given when Ref is read): a triangle around 0, 0 and a square around 10, 0, radius 4.
TRI = [[0, 0, 0], [0, 0, 1], [1, 0.5, 0.5], [3, -1.6, 0], [0, 3, 0.2], [-1, -1, 2], [0.5, -1.9, 0]]
SQR = [[10, 0, 0], [10, 0, 1], [12, 2, 0], [8, -2, 0.5], [11, -1, 0.3], [12.5, 0, 0.7], [7.5, 2.5, 0], [10, 2.8, 0]]
TRIM = {"v": [[0, 0, 0], [3, 0, 0.5], [1, 2.5, 0], [4, 3, 1]], "f": [[0, 1, 2], [1, 3, 2]]}
QUADM = {"v": [[0, 0, 0], [3, 0, 0], [3, 2, 1], [0, 2, 0], [6, 0, 0.5], [6, 2, 0]], "f": [[0, 1, 2, 3], [1, 4, 5, 2]]}
MIXM = {"v": [[0, 0, 0], [3, 0, 0], [3, 2, 1], [0, 2, 0], [5, 1, 0.5]], "f": [[0, 1, 2, 3], [1, 4, 2]]}
TETS = {"v": [[-1, -1, 0], [1.5, -1, 0], [0, 1.5, 0], [0, 0, 1]], "f": [[0, 2, 1], [0, 1, 3], [1, 2, 3], [0, 3, 2]]}

SHAPES = {
    "Transform/Morph/Surface Morph": [[P(*INBOX), BX(BOX), S(S3), D([0, 1]), D([0, 1]), D([0, 1])],
                                      [P(*INBOX), BX(BOX), S(S3), D([0.2, 0.8]), D([0.1, 0.6]), D([-1, 2])],
                                      [C(CRV), BX(BOX), S(S1), D([0, 1]), D([0, 1]), D([0, 0.5])],
                                      [M(TENT), BX(BOX), S(S4), D([0, 1]), D([0, 1]), D([0, 1])],
                                      [P(*INBOX), BX(BOX), S(S3), D([0.8, 0.2]), D([0, 1]), D([1, 0])],
                                      [P(*INTBOX), BX(TBOX), S(S3), D([0, 1]), D([0, 1]), D([0, 1])]],
    "Transform/Morph/Map to Surface": [[C(CRV), S(SF), S(S3)], [C(CRV), S(S1), S(S3)], [C([[-1, 1, 0], [2, 1.5, 0], [5, 2, 0]]), S(SF), S(S4)],
                                       [C([[0.5, 0.5, 0], [3.5, 0.5, 0], [3.5, 2.5, 0], [0.5, 2.5, 0], [0.5, 0.5, 0]]), S(SF), S(S3)], [C([[1, 1, 2], [3, 2, -1]]), S(SF), S(S3)]],
    "Transform/Morph/Surface Box": [[S(S3), D2([0.2, 0.6, 0.1, 0.5]), N(1)],
                                    VIA("Transform/Morph/Box Morph", P(*PROBE), BX(UNIT), NODE("Transform/Morph/Surface Box", SN(S3), D2([0.2, 0.6, 0.1, 0.5]), N(1))),
                                    VIA("Transform/Morph/Box Morph", P(*PROBE), BX(UNIT), NODE("Transform/Morph/Surface Box", SN(S3), D2([0, 1, 0, 1]), N(-0.5))),
                                    VIA("Transform/Morph/Box Morph", P(*PROBE), BX(UNIT), NODE("Transform/Morph/Surface Box", SN(S1), D2([0, 0.5, 0.5, 1]), N(2))),
                                    VIA("Transform/Morph/Box Morph", P(*PROBE), BX(UNIT), NODE("Transform/Morph/Surface Box", SN(S3), D2([0.6, 0.2, 0.1, 0.5]), N(1)))],
    "Transform/Morph/Blend Box": [[S(SF), D2([0, 1, 0, 1]), S(S3UP), D2([0, 1, 0, 1])],
                                  VIA("Transform/Morph/Box Morph", P(*PROBE), BX(UNIT), NODE("Transform/Morph/Blend Box", SN(S3), D2([0, 1, 0, 1]), SN(S3UP), D2([0, 1, 0, 1]))),
                                  VIA("Transform/Morph/Box Morph", P(*PROBE), BX(UNIT), NODE("Transform/Morph/Blend Box", SN(S1), D2([0.2, 0.6, 0.1, 0.5]), SN(S3UP), D2([0.5, 1, 0, 0.5]))),
                                  VIA("Transform/Morph/Box Morph", P(*PROBE), BX(UNIT), NODE("Transform/Morph/Blend Box", SN(S3), D2([0, 0.5, 0, 0.5]), SN(S3UP), D2([1, 0.5, 0, 0.5])))],
    "Transform/Morph/Sporph": [[P(*ABOVE), S(SF), None, S(S3), None, B(False)],
                               [P(*ABOVE), S(SF), P([0.5, 0.5, 0]), S(S3), P([0.2, 0.3, 0]), B(False)],
                               [P(*ABOVE), S(SF), P([0.5, 0.5, 0]), S(S3), None, B(False)],
                               [P(*ABOVE), S(S1), None, S(S4), None, B(False)],
                               [C(CRV), S(SF), None, S(S3), None, B(True)],
                               [M(TENT), S(SF), None, S(S3), None, B(False)],
                               [P(*OUTSIDE), S(SF), None, S(S3), None, B(False)],
                               [C(CRV), S(SF), None, S(S3), None, B(False)]],
    "Transform/Morph/Splop": [[P(*SPL), PL(XY), S(S3), P([0.5, 0.5, 0]), N(0), B(False)],
                              [P(*SPL), PL(XY), S(S3), P([0.5, 0.5, 0]), N(0.6), B(False)],
                              [P(*SPLQ), PL(SPLP), S(S3), P([0.3, 0.7, 0]), N(0), B(False)],
                              [P(*SPL), PL(XY), S(S1), P([0.5, 0.5, 0]), N(0), B(False)],
                              [C(CRV), PL(XY), S(S3), P([0.4, 0.4, 0]), N(0), B(True)],
                              [M(TENT), PL(XY), S(S3), P([0.4, 0.4, 0]), N(0.3), B(False)],
                              [P(*SPL), PL(XY), S(S4), P([0.5, 0.5, 0]), N(0), B(False)],
                              [C(CRV), PL(XY), S(S3), P([0.4, 0.4, 0]), N(0), B(False)]],
    "Transform/Morph/Mirror Surface": [[P(*MIR), S(S3), B(False)], [P(*MIR), S(S3), B(True)], [C(CRV), S(S1), B(False)], [M(TENT), S(S3), B(True)], [P(*MIR), S(S4), B(False)]],
    "Transform/Morph/MorphToMesh": [[P(*TRI), M(TRIM), N(1)],
                                    [P(*SQR), M(QUADM), N(1)],
                                    [P(*(TRI + SQR)), M(MIXM), N(0.5, 1, 1.5, 2, 1)],
                                    [C([[8, -2, 0], [12, -1, 0.5], [11, 2, 1]]), M(QUADM), N(2)],
                                    [M(TETS), M(TRIM), N(1)],
                                    [P(*SQR), M(QUADM), N(1, 2)],
                                    [P(*TRI), M(TRIM), N(-1)]],
}

# The second batch (python extra_cases_q1.py more -> cases/q1_more.json): MorphToMesh on curves and meshes (points it
# does not take), how its output is branched and its offsets read; Rigid on flat sheared targets (where the turn rules
# part most); Splop past the surface's edges.
SHEAR = {"pts": [[0, 0, 0], [2, 3, 0], [4, 0, 0], [6, 3, 0]], "nu": 2, "deg": [1, 1]}
SHEAR2 = {"pts": [[0, 0, 0], [1, 4, 0], [8, 0, 0], [9, 4, 0]], "nu": 2, "deg": [1, 1]}
RG = [[1, 1, 0], [2, 1, 0], [1, 2, 0.5]]
CT = [[0, 0, 0], [1, 0.5, 0.5], [-0.5, 1.5, 1], [2, -1, 0.2]]                  # in the triangle
CQ = [[8, -2, 0], [12, -1, 0.5], [11, 2, 1], [9, 1, 0.3]]                    # in the square
CQ2 = [[10, 0, 0], [12.5, 0.5, 0], [7.5, -2.5, 1.5]]
CP = [[20, 0, 0], [21, 1, 0.5]]                                              # in the pentagon
FAN = {"v": [[0, 0, 0], [3, 0, 0], [3, 3, 1], [0, 3, 0.5]], "f": [[0, 1, 2], [0, 2, 3]]}
TETQ = {"v": [[9, -1, 0], [11.5, -1, 0], [10, 2, 0], [10, 0, 1.5]], "f": [[0, 2, 1], [0, 1, 3], [1, 2, 3], [0, 3, 2]]}
MORE = {
    "Transform/Morph/MorphToMesh": [[C(CT, CQ), M(MIXM), N(1)], [C(CQ), M(MIXM), N(0.5, 1, 1.5, 2, 1)], [C(CQ), M(MIXM), N(0.5, 2)], [C([[100, 0, 0], [101, 1, 0]]), M(MIXM), N(1)],
                                    [M(TETQ), M(QUADM), N(1)], [C(CQ, CQ2), M(QUADM), N(1)], [C(CT), M(FAN), N(-0.5)], [C(CP), M(MIXM), N(1)],
                                    [C([[2, 0, 0], [9, 0, 0]]), M(MIXM), N(1)], [C([[-2, 0, 0], [3, 0, 0], [5, 0, 0]]), M(MIXM), N(1)], [C(CT), M(FAN), N(1, 2, 3, 4, 5, 6)]],
    "Transform/Morph/Sporph": [[C(RG), S(SF), None, S(SHEAR), None, B(True)], [C(RG), S(SF), None, S(SHEAR2), None, B(True)], [C(RG), S(SHEAR), None, S(SF), None, B(True)],
                               [C(RG), S(SF), None, S(SHEAR), None, B(False)], [C([[1, 1, 3], [2, 1, 3], [1, 2, 3.5]]), S(SF), None, S(S3), None, B(True)]],
    "Transform/Morph/Splop": [[C(RG), PL(XY), S(SHEAR2), P([0.5, 0.5, 0]), N(0.3), B(True)], [C([[0, 0, 0], [0.5, 0, 0], [0, 0.5, 2]]), PL(XY), S(S3), P([0.5, 0.5, 0]), N(0), B(True)],
                              [P([1, 0, 0], [2, 0, 0], [3, 0, 0], [0, 2, 0], [0, 3, 0], [2.5, 2.5, 0.5]), PL(XY), S(S3), P([0.9, 0.8, 0]), N(0), B(False)]],
}

GUID = {}


def main():
    import json
    import sys
    from pathlib import Path
    more = sys.argv[1:2] == ["more"]
    table, tag, out = (MORE, "q1b", "q1_more") if more else (SHAPES, "q1", "q1_shapes")
    here = Path(__file__).resolve().parent
    rows = json.loads((here.parents[1] / "plans" / "node_editor" / "gh_components.json").read_text(encoding="utf-8"))["components"]
    for r in rows:
        GUID.setdefault(r["tab"] + "/" + r["panel"] + "/" + r["name"], r["guid"])

    def named(spec):                                                       # a node source names its component by key: its GUID
        if isinstance(spec, dict) and spec.get("type") == "node":
            spec["component"] = GUID[spec["component"]]
            for s in spec["inputs"]:
                named(s)
        return spec
    done = []
    for key, rows_ in table.items():
        for j, ins in enumerate(rows_):
            via = key
            if isinstance(ins, dict):
                via, ins = ins["via"], ins["inputs"]
            c = {"name": f"{key} · {tag} {j + 1}", "component": GUID[via], "key": key, "inputs": [named(s) for s in ins]}
            if j == 0 and not more:
                c["defaults"] = True
            done.append(c)
    (here / "cases" / f"{out}.json").write_text(json.dumps(done, ensure_ascii=False, indent=0), encoding="utf-8")
    print(out, len(done), "cases,", len(table), f"nodes  (after make_fixtures.py: move fixtures/{out}.json into fixtures/q1/)")


if __name__ == "__main__":
    main()
