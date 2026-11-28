"""Kangaroo2 (pack k2): the cases Rhino 8's Kangaroo answers, for nodes/kangaroo*.js.

    .venv/Scripts/python.exe tests/gh_parity/extra_cases_k2.py        (writes cases/k2/k2.json)
    py -3.11 tests/gh_parity/make_fixtures.py k2/k2                    (writes fixtures/k2/k2.json)

Kangaroo2 is not in nodes/ports.js, so auto_cases.py has no cases of its own for it: they are all written here.
A goal is asked through a solver: the goal components feed the solver's GoalObjects (make_fixtures.py, "node"
inputs), so what is compared is the solved geometry. The kinds of case:
  defaults   every component with nothing wired in: what each input holds (its ports' defaults)
  probe      one particle under one goal, a fixed number of iterations (Threshold 0): how a step moves it
  solve      a small setup solved to convergence by the ZombieSolver: the shape it comes to
  util       the Mesh and Utility components, fed directly
The folder k2/ keeps these fixtures away from parity.test.mjs and nodes.test.mjs, which read the ones beside them.
"""
EXTRA = {}          # auto_cases.py reads this name from every extra_cases*.py; Kangaroo2's cases are below
import json
import math
from pathlib import Path

HERE = Path(__file__).resolve().parent if "__file__" in globals() else None
K = "@Kangaroo2"


def num(*v): return {"type": "number", "tree": {"{0}": list(v)}}
def integer(*v): return {"type": "integer", "tree": {"{0}": list(v)}}
def boolean(*v): return {"type": "boolean", "tree": {"{0}": list(v)}}
def pts(*v, path="{0}"): return {"type": "point", "tree": {path: [list(p) for p in v]}}
def vec(*v): return {"type": "vector", "tree": {"{0}": [list(p) for p in v]}}
def lines(*v): return {"type": "line", "tree": {"{0}": [[list(a), list(b)] for a, b in v]}}
def plines(*v): return {"type": "polyline", "tree": {"{0}": [[list(p) for p in c] for c in v]}}
def plane(*v): return {"type": "plane", "tree": {"{0}": [list(p) for p in v]}}
def mesh(*m): return {"type": "mesh", "tree": {"{0}": list(m)}}
def xform(*m): return {"type": "transform", "tree": {"{0}": [list(t) for t in m]}}
def circle(*c): return {"type": "circle", "tree": {"{0}": [list(x) for x in c]}}
def domain(*d): return {"type": "domain", "tree": {"{0}": [list(x) for x in d]}}
def node(name, *inputs, out=0): return {"type": "node", "component": name + K, "inputs": list(inputs), "out": out}


def grid(n, s=1.0, z=lambda x, y: 0.0, tri=False):
    """An n by n grid of quads (or of triangles, two a quad) over [0, n*s]^2."""
    v = [[i * s, j * s, round(z(i, j), 6)] for j in range(n + 1) for i in range(n + 1)]
    f = []
    for j in range(n):
        for i in range(n):
            a, b, c, d = j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i
            f += [[a, b, c], [a, c, d]] if tri else [[a, b, c, d]]
    return {"v": v, "f": f}


BUMP = lambda i, j: 0.3 * math.sin(i * 1.3) * math.cos(j * 0.9) + 0.1 * i * j / 4
CUBE = {"v": [[0, 0, 0], [2, 0, 0], [2, 2, 0], [0, 2, 0], [0, 0, 2], [2, 0, 2], [2, 2, 2], [0, 2, 2]],
        "f": [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]}
OCTA = {"v": [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]],
        "f": [[0, 2, 4], [2, 1, 4], [1, 3, 4], [3, 0, 4], [2, 0, 5], [1, 2, 5], [3, 1, 5], [0, 3, 5]]}
Q1 = {"v": [[0, 0, 0], [2, 0, 0.4], [2.2, 2, 0], [0, 1.8, 0.5]], "f": [[0, 1, 2, 3]]}
STRIP = {"v": [[i, 0, 0] for i in range(4)] + [[i, 1, 0.2 * i] for i in range(4)], "f": [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6]]}
TRIS = {"v": [[0, 0, 0], [2, 0, 0], [1, 1.5, 0], [1, -1.5, 0.3], [3, 1.4, 0.2]], "f": [[0, 1, 2], [1, 0, 3], [1, 4, 2]]}

PROBE_GOALS = {
    "load": lambda: node("Load", pts([0, 0, 0]), vec([0, 0, -1]), None),
    "anchor": lambda: node("Anchor", pts([0, 0, 0]), pts([10, 0, 0]), None),
    "anchor 1": lambda: node("Anchor", pts([0, 0, 0]), pts([10, 0, 0]), num(1)),
}


def zombie(name, goals, threshold=None, tol=None, maxit=None):
    return {"name": "Kangaroo2/Main/ZombieSolver · " + name, "component": "ZombieSolver" + K, "key": "Kangaroo2/Main/ZombieSolver",
            "inputs": [goals, threshold, tol, maxit]}


def cases():
    out = []
    comps = json.loads((HERE.parents[1] / "plans" / "node_editor" / "gh_components.json").read_text(encoding="utf-8"))["components"]
    for r in comps:                                                   # defaults: every component but Grab (it listens to the mouse)
        if r["status"] == "no:kangaroo" and r["name"] != "Grab":
            key = r["tab"] + "/" + r["panel"] + "/" + r["name"]
            out.append({"name": key + " · defaults", "component": r["guid"], "key": key, "inputs": [None] * len(r["inputs"]), "defaults": True})
    # probes: how one step moves a particle, and the next ones (momentum or none)
    for g in PROBE_GOALS:
        for n in (1, 2, 3, 4, 6, 10):
            out.append(zombie(f"probe {g} {n}", [PROBE_GOALS[g]()], num(0), None, integer(n)))
    out.append(zombie("probe anchor and load", [node("Anchor", pts([0, 0, 0]), None, None), node("Load", pts([0, 0, 0]), vec([0, 0, -1]), None)]))
    out.append(zombie("probe anchor and load 1", [node("Anchor", pts([0, 0, 0]), None, num(1)), node("Load", pts([0, 0, 0]), vec([0, 0, -1]), num(1))]))
    out.append(zombie("probe two anchors", [node("Anchor", pts([0, 0, 0]), pts([4, 0, 0]), num(1)), node("Anchor", pts([0, 0, 0]), pts([0, 2, 0]), num(3))]))
    for n in (1, 3):
        for m in (False, True):
            out.append({"name": f"Kangaroo2/Main/StepSolver · probe load {n} momentum {m}", "component": "StepSolver" + K, "key": "Kangaroo2/Main/StepSolver",
                        "inputs": [[PROBE_GOALS["load"]()], None, boolean(m), None, integer(n), None]})
            out.append({"name": f"Kangaroo2/Main/StepSolver · probe anchor {n} momentum {m}", "component": "StepSolver" + K, "key": "Kangaroo2/Main/StepSolver",
                        "inputs": [[PROBE_GOALS["anchor 1"]()], None, boolean(m), None, integer(n), None]})
    for n in (1, 2, 3, 5):
        out.append({"name": f"Kangaroo2/Main/BouncySolver · probe load {n}", "component": "BouncySolver" + K, "key": "Kangaroo2/Main/BouncySolver",
                    "inputs": [[PROBE_GOALS["load"]()], None, num(0), None, None, integer(n), boolean(False)]})
        out.append({"name": f"Kangaroo2/Main/BouncySolver · probe anchor {n}", "component": "BouncySolver" + K, "key": "Kangaroo2/Main/BouncySolver",
                    "inputs": [[PROBE_GOALS["anchor 1"]()], None, num(0), None, None, integer(n), boolean(False)]})
    out.append(zombie("probe load 25", [PROBE_GOALS["load"]()], num(0), None, integer(25)))
    out.append(zombie("probe anchor and load 1, 10", [node("Anchor", pts([0, 0, 0]), None, num(1)), node("Load", pts([0, 0, 0]), vec([0, 0, -1]), num(1))], num(0), None, integer(10)))
    out.append(zombie("probe anchor and load 1, 20", [node("Anchor", pts([0, 0, 0]), None, num(1)), node("Load", pts([0, 0, 0]), vec([0, 0, -1]), num(1))], num(0), None, integer(20)))
    hang0 = [node("Length(Line)", lines(*[[[i, 0, 0], [i + 1, 0, 0]] for i in range(10)]), None, None), node("Anchor", pts([0, 0, 0], [10, 0, 0]), None, None),
             node("Load", pts(*[[i, 0, 0] for i in range(1, 10)]), vec([0, 0, -0.1]), None)]
    for n in range(30, 300, 10):
        out.append(zombie(f"probe chain {n}", hang0, num(0), None, integer(n)))
    for t in (1e-3, 1e-5, 1e-7, 1e-9, 1e-11):
        out.append(zombie(f"probe chain threshold {t}", hang0, num(t)))
    for t in (1e-3, 1e-6):
        out.append(zombie(f"probe anchor and load threshold {t}", [node("Anchor", pts([0, 0, 0]), None, num(1)), node("Load", pts([0, 0, 0]), vec([0, 0, -1]), num(1))], num(t)))
    for a in (False, True):
        for m in (False, True):
            out.append({"name": f"Kangaroo2/Main/StepSolver · probe load 3 momentum {m} animate {a}", "component": "StepSolver" + K, "key": "Kangaroo2/Main/StepSolver",
                        "inputs": [[PROBE_GOALS["load"]()], None, boolean(m), None, integer(3), boolean(a)]})
            out.append({"name": f"Kangaroo2/Main/StepSolver · probe chain 30 momentum {m} animate {a}", "component": "StepSolver" + K, "key": "Kangaroo2/Main/StepSolver",
                        "inputs": [hang0, None, boolean(m), None, integer(30), boolean(a)]})
    out.append({"name": "Kangaroo2/Main/BouncySolver · probe load on", "component": "BouncySolver" + K, "key": "Kangaroo2/Main/BouncySolver",
                "inputs": [[PROBE_GOALS["load"]()], None, num(0), None, None, None, boolean(True)]})
    out.append({"name": "Kangaroo2/Main/BouncySolver · probe load on damping 0.5", "component": "BouncySolver" + K, "key": "Kangaroo2/Main/BouncySolver",
                "inputs": [[PROBE_GOALS["load"]()], None, num(0), None, num(0.5), integer(3), boolean(True)]})
    def step(name, goals, n, momentum=False):
        out.append({"name": f"Kangaroo2/Main/StepSolver · probe {name} {n} momentum {momentum}", "component": "StepSolver" + K, "key": "Kangaroo2/Main/StepSolver",
                    "inputs": [goals, None, boolean(momentum), None, integer(n), boolean(True)]})
    al = lambda k, w: [node("Anchor", pts([0, 0, 0]), None, num(k)), node("Load", pts([0, 0, 0]), vec([0, 0, -1]), num(w))]
    for n in range(1, 9):
        step("anchor and load 1 1", al(1, 1), n)
        step("anchor and load 3 1", al(3, 1), n)
        step("anchor and load 1 1", al(1, 1), n, True)
    for n in (1, 3):
        step("load w2", [node("Load", pts([0, 0, 0]), vec([0, 0, -1]), num(2))], n)
        step("load w2", [node("Load", pts([0, 0, 0]), vec([0, 0, -1]), num(2))], n, True)
        step("length", [node("Length(Line)", lines([[0, 0, 0], [1, 0, 0]]), num(3), num(1))], n)
        step("length", [node("Length(Line)", lines([[0, 0, 0], [1, 0, 0]]), num(3), num(1))], n, True)
        step("anchor", [node("Anchor", pts([0, 0, 0]), pts([10, 0, 0]), num(1))], n, True)
    step("chain", hang0, 60, True)
    out.append({"name": "Kangaroo2/Main/Solver · probe chain on", "component": "Solver" + K, "key": "Kangaroo2/Main/Solver", "inputs": [hang0, None, None, None, boolean(True)]})
    for on in (False, True):
        out.append({"name": f"Kangaroo2/Main/Solver · probe load on {on}", "component": "Solver" + K, "key": "Kangaroo2/Main/Solver",
                    "inputs": [[PROBE_GOALS["load"]()], None, None, None, boolean(on)]})

    # solves: small setups to convergence
    chain = [[i, 0, 0] for i in range(11)]
    links = list(zip(chain[:-1], chain[1:]))
    hang = [node("Length(Line)", lines(*links), None, None), node("Anchor", pts(chain[0], chain[-1]), None, None),
            node("Load", pts(*chain[1:-1]), vec([0, 0, -0.1]), None)]
    out.append(zombie("hanging chain", hang))
    out.append(zombie("hanging chain, rest 1.2", [node("Length(Line)", lines(*links), num(1.2), num(5)), hang[1], hang[2]]))
    out.append(zombie("hanging chain, tolerance 0.5", hang, None, num(0.5)))
    out.append(zombie("hanging chain, 20 iterations", hang, num(0), None, integer(20)))
    out.append(zombie("hanging chain, shown", hang + [node("Show", plines(chain))]))
    out.append(zombie("anchor to target", [node("Anchor", pts([1, 1, 0]), pts([3, 2, 1]), None), node("Show", pts([1, 1, 0]))]))
    out.append(zombie("anchorxyz", [node("AnchorXYZ", pts([1, 1, 1]), boolean(True), boolean(False), boolean(True), None),
                                     node("OnPlane", pts([1, 1, 1]), plane([0, 3, 0, 1, 0, 0, 0, 0, 1]), None)]))
    out.append(zombie("floor", [node("Floor", None), node("Load", pts([0, 0, 2], [1, 0, -1]), vec([0, 0, -1]), None)]))
    out.append(zombie("floor and length", [node("Floor", num(10)), node("Length(Line)", lines([[0, 0, 1], [1, 0, 3]]), num(1), None), node("Load", pts([0, 0, 1], [1, 0, 3]), vec([0, 0, -0.5]), None)]))
    out.append(zombie("floorfriction", [node("FloorFriction", pts([0, 0, 2], [1, 0, -1]), None, None), node("Load", pts([0, 0, 2], [1, 0, -1]), vec([0.1, 0, -1]), None)], None, None, integer(200)))
    out.append(zombie("coincident", [node("Coincident", pts([0, 0, 0], [2, 1, 0]), pts([4, 0, 0], [2, 3, 2]), None)]))
    tr = [1, 0, 0, 3, 0, 1, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1]
    out.append(zombie("transform", [node("Transform", pts([0, 0, 0]), pts([1, 5, 0]), xform(tr), None)]))
    rot = [0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
    out.append(zombie("transform rotate", [node("Transform", pts([2, 0, 0]), pts([0, 3, 0]), xform(rot), None), node("Anchor", pts([2, 0, 0]), None, None)]))
    out.append(zombie("magnetsnap", [node("MagnetSnap", pts([0, 0, 0], [0.3, 0, 0], [0.1, 0.2, 0], [5, 5, 0], [5.4, 5, 0], [9, 0, 0]), num(1), None)]))
    out.append(zombie("bomb", [node("Bomb", pts([0, 0, 0]), pts([1, 0, 0], [0, 1, 0], [-1, -1, 0]), integer(3), None, None),
                               node("Anchor", pts([1, 0, 0], [0, 1, 0], [-1, -1, 0]), None, num(1))], None, None, integer(50)))
    out.append(zombie("plasticanchor", [node("PlasticAnchor", pts([0, 0, 0]), num(1), None, None), node("Load", pts([0, 0, 0]), vec([3, 0, 0]), None)], None, None, integer(100)))
    out.append(zombie("length alone", [node("Length(Line)", lines([[0, 0, 0], [3, 0, 0]], [[0, 2, 0], [1, 2, 1]]), num(5), None)]))
    out.append(zombie("length shown", [node("Length(Line)", lines([[0, 0, 0], [3, 0, 0]]), num(5), None), node("Show", lines([[0, 0, 0], [3, 0, 0]]))]))
    out.append(zombie("clamplength", [node("ClampLength", lines([[0, 0, 0], [10, 0, 0]], [[0, 2, 0], [1, 2, 0]], [[0, 4, 0], [4, 4, 0]]), num(2), num(6), None)]))
    out.append(zombie("equallength", [node("EqualLength", lines([[0, 0, 0], [1, 0, 0]], [[0, 2, 0], [3, 2, 0]], [[0, 4, 0], [0, 4, 5]]), None)]))
    out.append(zombie("lengthratio", [node("LengthRatio", lines([[0, 0, 0], [1, 0, 0]]), lines([[0, 2, 0], [3, 2, 0]]), num(2), None)]))
    out.append(zombie("direction", [node("Direction", lines([[0, 0, 0], [2, 1, 0.5]]), vec([1, 0, 0]), None), node("Anchor", pts([0, 0, 0]), None, None)]))
    out.append(zombie("direction none", [node("Direction", lines([[0, 0, 0], [2, 0.3, 0.1]], [[5, 5, 0], [5.2, 6, 0]]), None, None)]))
    ctl = [[0, 0, 0], [1, 0, 1], [2, 0, 1.5], [3, 0, 0.5], [4, 0, 0]]
    out.append(zombie("constanttension", [node("ConstantTension", lines(*zip(ctl[:-1], ctl[1:])), None), node("Anchor", pts(ctl[0], ctl[-1]), None, None),
                                          node("Load", pts(*ctl[1:-1]), vec([0, 0, -0.2]), None)]))
    out.append(zombie("lengthsnap", [node("LengthSnap", lines([[0, 0, 0], [3.3, 0, 0]], [[0, 2, 0], [1.6, 2, 0]]), num(1), None)]))
    out.append(zombie("plasticlength", [node("PlasticLength", lines([[0, 0, 0], [2, 0, 0]]), num(0.5), None), node("Anchor", pts([0, 0, 0]), None, None),
                                        node("Load", pts([2, 0, 0]), vec([1, 0, 0]), None)], None, None, integer(100)))
    out.append(zombie("dynamicweight1d", [node("DynamicWeight1d", lines(*links), num(0.05)), node("Length(Line)", lines(*links), None, None), hang[1]]))
    # On
    out.append(zombie("oncurve", [node("OnCurve", pts([1, 1, 0], [3, -1, 2], [5, 2, 0]), plines([[0, 0, 0], [4, 0, 0], [4, 4, 0]]), None)]))
    out.append(zombie("onmesh", [node("OnMesh", pts([0.5, 0.5, 1], [1.7, 0.2, -1], [3, 3, 0.5]), mesh(grid(2, 1.0, BUMP)), None)]))
    out.append(zombie("onplane", [node("OnPlane", pts([1, 1, 3], [2, -1, -2]), plane([0, 0, 1, 1, 0, 0, 0, 1, 1]), None)]))
    # Co
    co = [[0, 0, 0], [2, 0.3, 0.5], [4, -0.2, 1.4], [3, 2, 0.2], [1, 2.5, 0.8], [2.2, 1.1, -0.6]]
    for g in ("CoCircular", "CoLinear", "CoPlanar", "CoSpherical"):
        out.append(zombie(g.lower(), [node(g, pts(*co), None)]))
    # Angle
    L0, L1 = [[0, 0, 0], [2, 0, 0]], [[0, 0, 0], [1, 1.5, 0]]
    fix = [node("Anchor", pts([0, 0, 0], [2, 0, 0]), None, None), node("Length(Line)", lines(L1), None, None)]
    out.append(zombie("angle", [node("Angle", lines(L0), lines(L1), num(math.pi / 2), None)] + fix))
    out.append(zombie("angle default", [node("Angle", lines(L0), lines(L1), None, None)] + fix))
    out.append(zombie("anglesnap", [node("AngleSnap", lines(L0), lines(L1), num(math.pi / 4), None)] + fix))
    out.append(zombie("clampangle", [node("ClampAngle", lines(L0), lines(L1), num(0.6), num(0.2), None)] + fix))
    out.append(zombie("equalangle", [node("EqualAngle", lines(L0, [[0, 0, 0], [0, 3, 0]]), lines(L1, [[0, 0, 0], [-1, 0.2, 0]]), None),
                                     node("Anchor", pts([0, 0, 0], [2, 0, 0], [0, 3, 0]), None, None), node("Length(Line)", lines(L1, [[0, 0, 0], [-1, 0.2, 0]]), None, None)]))
    rod = [[0, 0, 0], [1, 0, 0.3], [2, 0, 0.2], [3, 0, 0.6], [4, 0, 0]]
    out.append(zombie("rod", [node("Rod", plines(rod), None, None, None, None), node("Anchor", pts(rod[0], rod[1]), None, None), node("Load", pts(rod[-1]), vec([0, 0, -0.01]), None)]))
    out.append(zombie("g2", [node("G2", pts([0, 0, 0], [1, 0, 0], [2, 0.2, 0], [3, 0.8, 0], [4, 2, 0]), None), node("Anchor", pts([0, 0, 0], [1, 0, 0], [4, 2, 0]), None, None)]))
    # Mesh
    g3, g3b = grid(3), grid(3, 1.0, BUMP)
    edge = [p for i, p in enumerate(g3b["v"]) if i % 4 in (0, 3) or i // 4 in (0, 3)]
    pin = node("Anchor", pts(*edge), None, None)
    out.append(zombie("smooth", [node("Smooth", mesh(g3b), None), pin, node("Show", mesh(g3b))]))
    out.append(zombie("tangentialsmooth", [node("TangentialSmooth", mesh(g3b), None), pin, node("Show", mesh(g3b))]))
    out.append(zombie("planarize quad", [node("Planarize", mesh(Q1), None), node("Show", mesh(Q1))]))
    out.append(zombie("planarize grid", [node("Planarize", mesh(g3b), None), node("Show", mesh(g3b))]))
    out.append(zombie("pressure", [node("Pressure", mesh(OCTA), num(0.1)), node("Length(Line)", lines(*[[OCTA["v"][a], OCTA["v"][b]] for a, b in ((0, 2), (2, 1), (1, 3), (3, 0), (0, 4), (1, 4), (2, 4), (3, 4), (0, 5), (1, 5), (2, 5), (3, 5))]), None, None), node("Show", mesh(OCTA))]))
    out.append(zombie("volume", [node("Volume", mesh(OCTA), num(2), None), node("Show", mesh(OCTA))]))
    out.append(zombie("soapfilm", [node("SoapFilm", mesh(grid(3, 1.0, BUMP, tri=True)), None), pin, node("Show", mesh(grid(3, 1.0, BUMP, tri=True)))]))
    out.append(zombie("hinge", [node("Hinge", pts([0, 0, 0]), pts([0, 2, 0]), pts([1, 1, 0]), pts([-1, 1, 0.5]), num(0.5), None), node("Anchor", pts([0, 0, 0], [0, 2, 0], [1, 1, 0]), None, None),
                                node("Length(Line)", lines([[0, 0, 0], [-1, 1, 0.5]], [[0, 2, 0], [-1, 1, 0.5]]), None, None)]))
    out.append(zombie("edgelengths", [node("EdgeLengths", mesh(TRIS), num(1.5), None), node("Show", mesh(TRIS))]))
    out.append(zombie("vertexloads", [node("VertexLoads", mesh(g3), num(0.05)), node("Anchor", pts(*[p for i, p in enumerate(g3["v"]) if i % 4 in (0, 3) or i // 4 in (0, 3)]), None, None),
                                      node("EdgeLengths", mesh(g3), num(1), None), node("Show", mesh(g3))]))
    out.append(zombie("wind", [node("Wind", mesh(TRIS), vec([0, 0, 0.1])), node("Anchor", pts(*TRIS["v"][:3]), None, None), node("Show", mesh(TRIS))]))
    out.append(zombie("polygonarea", [node("PolygonArea", plines([[0, 0, 0], [2, 0, 0], [2, 1, 0], [0, 1, 0], [0, 0, 0]]), num(4), None)]))
    out.append(zombie("cyclicquad", [node("CyclicQuad", mesh(Q1), None), node("Show", mesh(Q1))]))
    out.append(zombie("developablize", [node("Developablize", mesh(grid(2, 1.0, BUMP, tri=True)), None), node("Show", mesh(grid(2, 1.0, BUMP, tri=True)))], None, None, integer(200)))
    out.append(zombie("nofoldthrough", [node("NoFoldThrough", pts([0, 0, 0]), pts([0, 2, 0]), pts([1, 1, 0]), pts([1, 1, 0.3]), None), node("Anchor", pts([0, 0, 0], [0, 2, 0], [1, 1, 0]), None, None),
                                        node("Load", pts([1, 1, 0.3]), vec([0, 0, -1]), None), node("Length(Line)", lines([[0, 0, 0], [1, 1, 0.3]], [[0, 2, 0], [1, 1, 0.3]]), None, None)], None, None, integer(300)))
    out.append(zombie("conicalize", [node("Conicalize", mesh(g3b), None), node("Show", mesh(g3b))], None, None, integer(300)))
    out.append(zombie("isothermic", [node("Isothermic", mesh(g3b), None), node("Show", mesh(g3b))], None, None, integer(300)))
    out.append(zombie("livesoap", [node("LiveSoap", mesh(grid(3, 1.0, BUMP, tri=True)), None, None, None, None), pin, node("Show", mesh(grid(3, 1.0, BUMP, tri=True)))], None, None, integer(300)))
    out.append(zombie("plastichinge", [node("PlasticHinge", pts([0, 0, 0]), pts([0, 2, 0]), pts([1, 1, 0]), pts([-1, 1, 0.5]), num(0.5), num(0.2), None),
                                       node("Anchor", pts([0, 0, 0], [0, 2, 0], [1, 1, 0]), None, None), node("Length(Line)", lines([[0, 0, 0], [-1, 1, 0.5]], [[0, 2, 0], [-1, 1, 0.5]]), None, None)]))
    out.append(zombie("tangentincircles", [node("TangentIncircles", mesh(Q1), None, None), node("Show", mesh(Q1))]))
    # Col
    sp = [[0, 0, 0], [0.5, 0, 0], [0.2, 0.4, 0], [3, 3, 0], [3.3, 3.1, 0.1]]
    out.append(zombie("spherecollide", [node("SphereCollide", pts(*sp), num(0.5), None)]))
    out.append(zombie("collider", [node("Collider", pts(*sp), num(0.5), None, None, None)], None, None, integer(200)))
    out.append(zombie("solidpointcollide", [node("SolidPointCollide", pts([1, 1, 1], [0.5, 1.8, 1.2], [3, 3, 3]), mesh(CUBE), None, None, None)]))
    sq = [[0, 0, 0], [4, 0, 0], [4, 4, 0], [0, 4, 0], [0, 0, 0]]
    out.append(zombie("curvepointcollide", [node("CurvePointCollide", pts([1, 1, 0], [3, 2, 0], [5, 2, 0]), plines(sq), None, None, None)]))
    out.append(zombie("curvepointcollide in", [node("CurvePointCollide", pts([1, 1, 0], [3, 2, 0], [5, 2, 0], [-1, 6, 0]), plines(sq), None, boolean(True), None)]))
    out.append(zombie("softbodycollide", [node("SoftBodyCollide", mesh(OCTA, {"v": [[x + 1.5, y, z] for x, y, z in OCTA["v"]], "f": OCTA["f"]}), None)], None, None, integer(100)))
    # 6 dof
    out.append(zombie("rigidpointset", [node("RigidPointSet", pts([0, 0, 0], [1, 0, 0], [0, 1, 0]), None, None), node("Anchor", pts([1, 0, 0]), pts([1, 0, 1]), num(1))], None, None, integer(500)))
    out.append(zombie("rigidbody", [node("RigidBody", mesh(CUBE), None, None, None), node("Load", pts([0, 0, 0]), vec([0, 0, -1]), None), node("Floor", None)], None, None, integer(500)))
    # first steps: StepSolver, no momentum, 1 and 2 iterations: one step from rest moves each point by its goals' weighted mean move
    circ = [[2, 0, 0], [0, 2.1, 0.1], [-2, 0.1, 0], [0.2, -1.9, -0.1], [1.5, 1.4, 0.2]]
    out.append(zombie("cocircular near", [node("CoCircular", pts(*circ), None)]))
    firsts = {
        "cyclicquad": [node("CyclicQuad", mesh(Q1), None), node("Show", mesh(Q1))],
        "onmesh": [node("OnMesh", pts([0.5, 0.5, 1], [1.7, 0.2, -1], [3, 3, 0.5]), mesh(grid(2, 1.0, BUMP)), None)],
        "cocircular": [node("CoCircular", pts(*co), None)],
        "cocircular near": [node("CoCircular", pts(*circ), None)],
        "equalangle": [node("EqualAngle", lines(L0, [[0, 0, 0], [0, 3, 0]]), lines(L1, [[0, 0, 0], [-1, 0.2, 0]]), None)],
        "transform rotate": [node("Transform", pts([2, 0, 0]), pts([0, 3, 0]), xform(rot), None)],
        "bomb": [node("Bomb", pts([0, 0, 0]), pts([1, 0, 0], [0, 2, 0], [-1, -1, 0]), integer(1), None, boolean(False))],
        "bomb 2": [node("Bomb", pts([0, 0, 0]), pts([1, 0, 0], [0, 2, 0], [-1, -1, 0]), integer(2), num(3), boolean(False))],
        "floor": [node("Floor", None), node("Load", pts([0, 0, 2], [1, 0, -1]), vec([0, 0, -1]), None)],
        "floorfriction": [node("FloorFriction", pts([0, 0, 2], [1, 0, -1], [2, 0, -0.5]), None, None), node("Load", pts([0, 0, 2], [1, 0, -1], [2, 0, -0.5]), vec([0.1, 0, -1]), None)],
        "collider": [node("Collider", pts(*sp), num(0.5), None, None, None)],
        "collider lines": [node("Collider", lines([[0, 0, 0], [2, 0, 0]], [[1, -1, 0.3], [1, 1, 0.3]]), num(0.5), None, None, None)],
        "rod": [node("Rod", plines(rod), None, None, None, None)],
        "g2": [node("G2", pts([0, 0, 0], [1, 0, 0], [2, 0.2, 0], [3, 0.8, 0], [4, 2, 0]), None)],
        "wind": [node("Wind", mesh(TRIS), vec([0, 0, 0.1]))],
        "isothermic": [node("Isothermic", mesh(g3b), None)],
        "conicalize": [node("Conicalize", mesh(g3b), None)],
        "developablize": [node("Developablize", mesh(grid(2, 1.0, BUMP, tri=True)), None)],
        "livesoap": [node("LiveSoap", mesh(grid(3, 1.0, BUMP, tri=True)), None, None, None, None)],
        "nofoldthrough": [node("NoFoldThrough", pts([0, 0, 0]), pts([0, 2, 0]), pts([1, 1, 0]), pts([1, 1, -0.3]), None)],
        "softbodycollide": [node("SoftBodyCollide", mesh(OCTA, {"v": [[x + 1.5, y, z] for x, y, z in OCTA["v"]], "f": OCTA["f"]}), None)],
        "rigidpointset": [node("RigidPointSet", pts([0, 0, 0], [1, 0, 0], [0, 1, 0]), None, None), node("Anchor", pts([1, 0, 0]), pts([1, 0, 1]), num(1))],
        "rigidbody": [node("RigidBody", mesh(CUBE), None, None, None), node("Load", pts([0, 0, 0]), vec([0, 0, -1]), None)],
        "solidpointcollide": [node("SolidPointCollide", pts([1, 1, 1], [0.5, 1.8, 1.2], [3, 3, 3]), mesh(CUBE), None, None, None)],
        "hinge": [node("Hinge", pts([0, 0, 0]), pts([0, 2, 0]), pts([1, 1, 0]), pts([-1, 1, 0.5]), num(0.5), None)],
        "volume": [node("Volume", mesh(OCTA), num(2), None)],
        "polygonarea": [node("PolygonArea", plines([[0, 0, 0], [2, 0, 0], [2, 1, 0], [0, 1, 0], [0, 0, 0]]), num(4), None)],
        "tangentincircles": [node("TangentIncircles", mesh(Q1), None, None)],
    }
    for name, goals in firsts.items():
        for n in (1, 2):
            step("first " + name, goals, n)

    # the other solvers on the hanging chain
    out.append({"name": "Kangaroo2/Main/BouncySolver · hanging chain", "component": "BouncySolver" + K, "key": "Kangaroo2/Main/BouncySolver",
                "inputs": [hang, None, None, None, None, integer(2000), boolean(False)]})
    out.append({"name": "Kangaroo2/Main/StepSolver · hanging chain 50", "component": "StepSolver" + K, "key": "Kangaroo2/Main/StepSolver",
                "inputs": [hang, None, None, None, integer(50), None]})
    out.append({"name": "Kangaroo2/Main/Soft & Hard Solver · hanging chain", "component": "Soft & Hard Solver" + K, "key": "Kangaroo2/Main/Soft & Hard Solver",
                "inputs": [[hang[2]], hang[:2], None, None, None, None, None, boolean(False)]})
    out.append({"name": "Kangaroo2/Main/Show · line", "component": "Show" + K, "key": "Kangaroo2/Main/Show", "inputs": [lines([[0, 0, 0], [1, 2, 3]])]})

    # Mesh and Utility components, fed directly
    def util(panel, name, *inputs, tag=""):
        key = f"Kangaroo2/{panel}/{name}"
        out.append({"name": f"{key} · {tag or 'by hand'}", "component": name + K, "key": key, "inputs": list(inputs)})
    for m, tag in ((g3, "grid"), (TRIS, "tris"), (CUBE, "cube"), (STRIP, "strip")):
        util("Mesh", "NakedVertices", mesh(m), tag=tag)
        util("Mesh", "MeshCorners", mesh(m), None, tag=tag)
        util("Mesh", "VertexNeighbours", mesh(m), integer(0, 1, 5), tag=tag)
        util("Mesh", "Refine", mesh(m), None, tag=tag)
        util("Mesh", "Stripper", mesh(m), tag=tag)
        util("Mesh", "WarpWeft", mesh(m), tag=tag)
        util("Mesh", "Checkerboard", mesh(m), tag=tag)
        util("Mesh", "Bipartite", mesh(m), tag=tag)
        util("Mesh", "ByParent", mesh(m), None, tag=tag)
        util("Mesh", "Diagonalize", mesh(m), tag=tag)
        util("Mesh", "MeshDirection", mesh(m), tag=tag)
        util("Mesh", "MeshTurn", mesh(m), tag=tag)
        util("Mesh", "HingePoints", mesh(m), tag=tag)
        util("Mesh", "PlanarityAnalysis", mesh(m), None, tag=tag)
        util("Mesh", "RefineStrips", mesh(m), None, tag=tag)
        util("Mesh", "TangentCircles", mesh(m), tag=tag)
        util("Mesh", "FaceFaceOffset", mesh(m), num(0.2), tag=tag)
    util("Mesh", "Refine", mesh(g3b), integer(2), tag="levels 2")
    util("Mesh", "RefineStrips", mesh(g3b), integer(2), tag="levels 2")
    util("Mesh", "ByParent", mesh(g3b), integer(1), tag="level 1")
    util("Mesh", "MeshCorners", mesh(CUBE), num(0.5), tag="angle 0.5")
    util("Mesh", "PlanarityAnalysis", mesh(g3b), num(0.1), tag="bump")
    util("Mesh", "Unroller", mesh(STRIP), None, tag="strip")
    util("Mesh", "Combine&Clean", {"type": "mesh", "tree": {"{0}": [Q1, {"v": [[2, 0, 0.4], [2.2, 2, 0], [4, 1, 0]], "f": [[0, 2, 1]]}]}}, tag="two")
    util("Mesh", "FoldAngle", pts([0, 0, 0]), pts([0, 2, 0]), pts([1, 1, 0]), pts([-1, 1, 0.5]), tag="one")
    util("Mesh", "FoldAngle", pts([0, 0, 0]), pts([0, 2, 0]), pts([1, 1, 0]), pts([-1, 1, -0.5]), tag="other way")
    util("Mesh", "MeshMap", mesh(grid(2)), mesh(grid(2, 1.0, BUMP)), pts([0.5, 0.5, 0], [1.2, 1.7, 0.1]), None, tag="two grids")
    util("Utility", "removeDuplicateLines", lines([[0, 0, 0], [1, 0, 0]], [[1, 0, 0], [0, 0, 0]], [[0, 0, 0], [1, 0.0005, 0]], [[0, 1, 0], [1, 1, 0]]), None, tag="flipped")
    util("Utility", "removeDuplicateLines", lines([[0, 0, 0], [1, 0, 0]], [[1, 0, 0], [0, 0, 0]], [[0, 0, 0], [1, 0.05, 0]], [[0, 1, 0], [1, 1, 0]]), num(0.1), tag="t 0.1")
    util("Utility", "removeDuplicatePts", pts([0, 0, 0], [1, 0, 0], [0, 0, 0.0001], [1, 0, 0], [2, 2, 2]), None, tag="near")
    util("Utility", "removeDuplicatePts", pts([0, 0, 0], [1, 0, 0], [0, 0, 0.05], [1.2, 0, 0], [2, 2, 2]), num(0.1), tag="t 0.1")
    util("Utility", "interconnectPoints", pts([0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 1]), tag="four")
    util("Utility", "SplitAtCorners", plines([[0, 0, 0], [1, 0, 0], [2, 0.05, 0], [3, 0, 0], [3, 2, 0], [2, 2.5, 0], [0, 2, 0]]), None, tag="default angle")
    util("Utility", "SplitAtCorners", plines([[0, 0, 0], [1, 0, 0], [2, 0.05, 0], [3, 0, 0], [3, 2, 0], [2, 2.5, 0], [0, 2, 0]]), num(0.3), tag="angle 0.3")
    util("Utility", "SplitAtCorners", plines([[0, 0, 0], [2, 0, 0], [2, 2, 0], [0, 2, 0], [0, 0, 0]]), None, tag="closed")
    util("Utility", "Möbius Transformation", pts([1, 0, 0], [0, 2, 0], [0.5, 0.5, 1]), circle([[0, 0, 0, 1, 0, 0, 0, 1, 0], 1]), num(0.5), num(0.3), None, tag="points")
    util("Utility", "Möbius Transformation", lines([[2, 0, 0], [0, 2, 1]]), circle([[0, 0, 0, 1, 0, 0, 0, 1, 0], 1.5]), num(0.25), num(0), boolean(True), tag="line")
    return out


TYPES = {"Number": "number", "Integer": "integer", "Boolean": "boolean", "Text": "text", "Point": "point", "Vector": "vector", "Plane": "plane",
         "Domain": "domain", "Colour": "colour", "Curve": "curve", "Line": "line", "Circle": "circle", "Transform": "transform", "Mesh": "mesh",
         "Geometry": "geometry", "Generic Data": ""}
# what the fixtures cannot say: a default under 5e-10 is written as 0 there (the descriptions give them)
THRESHOLD = {"Solver": 1e-15, "BouncySolver": 1e-15, "Soft & Hard Solver": 1e-15, "ZombieSolver": 1e-10}


def ports():
    """nodes/kangaroo_ports.js: Kangaroo2's ports as nodes/ports.js has Grasshopper's (its names, types, access and the
    defaults Rhino answered in the "defaults" cases), for nodes/kangaroo*.js."""
    comps = json.loads((HERE.parents[1] / "plans" / "node_editor" / "gh_components.json").read_text(encoding="utf-8"))["components"]
    book = json.loads((HERE / "fixtures" / "k2" / "k2.json").read_text(encoding="utf-8"))
    info, defaults = book["info"], {c["guid"]: c["defaults"] for c in book["cases"] if "defaults" in c}

    def val(v):
        if isinstance(v, dict):
            return {"plane": lambda: v["o"] + v["x"] + v["y"], "domain": lambda: v["t"]}.get(v["type"], lambda: None)()
        return v
    out = {}
    for r in comps:
        if r["status"] != "no:kangaroo":
            continue
        d = defaults.get(r["guid"]) or [[] for _ in r["inputs"]]
        ins = []
        for p, dv in zip(r["inputs"], d):
            row = [p["nick"], p["name"], TYPES.get(p["type"], ""), p["access"], 1 if p["optional"] else 0]
            v = THRESHOLD[r["name"]] if p["nick"] == "Threshold" and r["name"] in THRESHOLD else val(dv[0]) if len(dv) == 1 else None
            if v is not None:
                row.append(v)
            ins.append(row)
        out[f'{r["tab"]}/{r["panel"]}/{r["name"]}'] = {"guid": r["guid"], "nick": r["nick"], "desc": r["description"], "in": ins,
                                                        "out": [[p["nick"], p["name"], TYPES.get(p["type"], ""), p["access"]] for p in r["outputs"]]}
    text = ("/* motus · Nodes: Kangaroo2's own ports (Rhino " + info["rhino"] + "), written by tests/gh_parity/extra_cases_k2.py --ports from\n"
            "   plans/node_editor/gh_components.json and the defaults Rhino answered (fixtures/k2/k2.json). Not edited by hand.\n"
            "   \"Kangaroo2/Panel/Name\" -> { guid, nick, desc, in: [[nick, name, type, access, optional, default]], out: [[nick, name, type, access]] } */\n"
            "export const K2PORTS = " + json.dumps(out, ensure_ascii=False, separators=(",", ":")).replace('},"', '},\n"') + ";\n")
    (HERE.parents[1] / "groundtrack" / "desktop_web" / "graph" / "nodes" / "kangaroo_ports.js").write_text(text, encoding="utf-8")
    print(len(out), "components")


if __name__ == "__main__" and "--ports" in __import__("sys").argv:
    ports()
elif __name__ == "__main__":
    done = cases()
    (HERE / "cases" / "k2").mkdir(parents=True, exist_ok=True)
    (HERE / "fixtures" / "k2").mkdir(parents=True, exist_ok=True)
    (HERE / "cases" / "k2" / "k2.json").write_text(json.dumps(done, ensure_ascii=False, indent=0), encoding="utf-8")
    print(len(done), "cases,", len({c["key"] for c in done}), "nodes")
