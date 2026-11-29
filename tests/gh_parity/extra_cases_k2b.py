"""Kangaroo2, the rest (pack k2b): the cases Rhino 8's Kangaroo answers for the components built last (6dof goals,
G2, CurveCollide, ImageCircles, the Mesh tools left), for nodes/kangaroo*.js.

    .venv/Scripts/python.exe tests/gh_parity/extra_cases_k2b.py        (writes cases/k2b/k2b.json)
    py -3.11 <scratchpad>/rhino_lock.py k2b/k2b                       (writes fixtures/k2b/k2b.json, one Rhino at a time)

As extra_cases_k2.py: a goal is asked through a solver (StepSolver for the first steps, ZombieSolver for a solve), the
Mesh and Utility components fed directly. A 6dof particle is named by a plane (its origin, as a point names a particle);
RigidBody's P output is its plane, wired on to Support, Concentric and the others.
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
def pts(*v): return {"type": "point", "tree": {"{0}": [list(p) for p in v]}}
def vec(*v): return {"type": "vector", "tree": {"{0}": [list(p) for p in v]}}
def lines(*v): return {"type": "line", "tree": {"{0}": [[list(a), list(b)] for a, b in v]}}
def plines(*v): return {"type": "polyline", "tree": {"{0}": [[list(p) for p in c] for c in v]}}
def plane(*v): return {"type": "plane", "tree": {"{0}": [list(p) for p in v]}}
def mesh(*m): return {"type": "mesh", "tree": {"{0}": list(m)}}
def circle(*c): return {"type": "circle", "tree": {"{0}": [list(x) for x in c]}}
def domain(*d): return {"type": "domain", "tree": {"{0}": [list(x) for x in d]}}
def node(name, *inputs, out=0): return {"type": "node", "component": name + K, "inputs": list(inputs), "out": out}


def box(c, h, turn=0.0):
    """A closed box mesh: centre c, half sizes h, turned about z by `turn` (faces outward, as CUBE)."""
    ca, sa = math.cos(turn), math.sin(turn)
    loc = [[-h[0], -h[1], -h[2]], [h[0], -h[1], -h[2]], [h[0], h[1], -h[2]], [-h[0], h[1], -h[2]],
           [-h[0], -h[1], h[2]], [h[0], -h[1], h[2]], [h[0], h[1], h[2]], [-h[0], h[1], h[2]]]
    v = [[round(c[0] + x * ca - y * sa, 9), round(c[1] + x * sa + y * ca, 9), round(c[2] + z, 9)] for x, y, z in loc]
    return {"v": v, "f": [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]}


def grid(n, s=1.0, z=lambda x, y: 0.0, tri=False, colour=None):
    v = [[i * s, j * s, round(z(i, j), 6)] for j in range(n + 1) for i in range(n + 1)]
    f = []
    for j in range(n):
        for i in range(n):
            a, b, c, d = j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i
            f += [[a, b, c], [a, c, d]] if tri else [[a, b, c, d]]
    out = {"v": v, "f": f}
    if colour:
        out["c"] = [colour(p) for p in v]
    return out


CUBE = box([1, 1, 1], [1, 1, 1])
PYR = {"v": [[0, 0, 0], [2, 0, 0], [2, 2, 0], [0, 2, 0], [1, 1, 3]], "f": [[0, 3, 2, 1], [0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]]}
BOX4 = box([1, 2, 0.5], [2, 0.5, 0.25], math.radians(30))
Q1 = {"v": [[0, 0, 0], [2, 0, 0.4], [2.2, 2, 0], [0, 1.8, 0.5]], "f": [[0, 1, 2, 3]]}
BUMP = lambda i, j: 0.3 * math.sin(i * 1.3) * math.cos(j * 0.9) + 0.1 * i * j / 4
STRIP4 = {"v": [[i, 0, 0.1 * i * i] for i in range(5)] + [[i, 1, 0.3 * i] for i in range(5)], "f": [[i, i + 1, i + 6, i + 5] for i in range(4)]}
XY = [0, 0, 0, 1, 0, 0, 0, 1, 0]
SQ = lambda x0, y0, s=2.0: [[x0, y0, 0], [x0 + s, y0, 0], [x0 + s, y0 + s, 0], [x0, y0 + s, 0], [x0, y0, 0]]


def cases():
    out = []

    def zombie(name, goals, threshold=None, tol=None, maxit=None):
        out.append({"name": "Kangaroo2/Main/ZombieSolver · " + name, "component": "ZombieSolver" + K, "key": "Kangaroo2/Main/ZombieSolver",
                    "inputs": [goals, threshold, tol, maxit]})

    def step(name, goals, n, momentum=False):
        out.append({"name": f"Kangaroo2/Main/StepSolver · probe {name} {n} momentum {momentum}", "component": "StepSolver" + K, "key": "Kangaroo2/Main/StepSolver",
                    "inputs": [goals, None, boolean(momentum), None, integer(n), boolean(True)]})

    def steps(name, goals, ns=(1, 2, 3, 4, 6), momentum=False):
        for n in ns:
            step(name, goals, n, momentum)

    def util(panel, name, *inputs, tag=""):
        key = f"Kangaroo2/{panel}/{name}"
        out.append({"name": f"{key} · {tag or 'by hand'}", "component": name + K, "key": key, "inputs": list(inputs)})

    # ---------- 6dof: the planes RigidBody and RigidPointSet make ----------
    for m, tag in ((CUBE, "cube"), (PYR, "pyramid"), (BOX4, "turned box"), (Q1, "open quad")):
        util("Goals-6dof", "RigidBody", mesh(m), None, None, None, tag=tag)
    util("Goals-6dof", "RigidBody", mesh(CUBE), plane([0.5, 0.5, 0.5, 0, 1, 0, -1, 0, 0]), None, None, tag="cube, plane given")
    util("Goals-6dof", "RigidBody", mesh(CUBE), None, pts([2, 2, 2], [5, 0, 0]), None, tag="cube, points")
    util("Goals-6dof", "RigidPointSet", pts([0, 0, 0], [1, 0, 0], [0, 1, 0]), None, None, tag="three")
    util("Goals-6dof", "RigidPointSet", pts([0, 0, 0], [3, 0, 0], [0, 1, 0], [0, 0, 2]), None, None, tag="four")
    util("Goals-6dof", "RigidPointSet", pts([0, 0, 0], [1, 0, 0], [0, 1, 0]), plane([1, 1, 1] + XY[3:]), None, tag="plane given")

    # ---------- RigidBody and RigidPointSet: how a step moves and turns a body ----------
    rb = lambda m, p, k=None: node("RigidBody", mesh(m), None, pts(*p), k)
    load = lambda p, v=(0, 0, -1), w=None: node("Load", pts(p), vec(v), w)
    steps("rb load corner", [rb(CUBE, [[2, 2, 2]]), load([2, 2, 2])], (1, 2, 3, 4, 6, 10))
    steps("rb pull side", [rb(CUBE, [[2, 0, 1]]), node("Anchor", pts([2, 0, 1]), pts([2, 1, 1]), num(1))], (1, 2, 3, 4, 6, 10))
    steps("rb two points", [rb(CUBE, [[0, 0, 0], [2, 2, 2]]), load([2, 2, 2])], (2, 3, 4))
    steps("rb strength 1", [rb(CUBE, [[2, 2, 2]], num(1)), load([2, 2, 2])], (2, 3, 4))
    steps("rb pyramid", [rb(PYR, [[2, 2, 0]]), load([2, 2, 0])], (2, 3, 4))
    steps("rb turned box", [rb(BOX4, [BOX4["v"][6]]), load(BOX4["v"][6])], (2, 3, 4))
    steps("rb load corner", [rb(CUBE, [[2, 2, 2]]), load([2, 2, 2])], (1, 2, 3, 4), True)
    steps("rb far point", [rb(CUBE, [[5, 1, 1]]), load([5, 1, 1])], (2, 3, 4))
    zombie("rb hang", [rb(CUBE, [[0, 0, 2], [2, 2, 2]]), node("Anchor", pts([0, 0, 2]), None, None), load([2, 2, 2])], None, None, integer(3000))
    zombie("rb pull side", [rb(CUBE, [[2, 0, 1]]), node("Anchor", pts([2, 0, 1]), pts([2, 1, 1]), num(1))], None, None, integer(3000))
    rps = lambda p, k=None: node("RigidPointSet", pts(*p), None, k)
    pull = [rps([[0, 0, 0], [1, 0, 0], [0, 1, 0]]), node("Anchor", pts([1, 0, 0]), pts([1, 0, 1]), num(1))]
    steps("rps pull", pull, (3, 4, 6, 10, 20))
    steps("rps sideways", [rps([[0, 0, 0], [2, 0, 0], [0, 1, 0]]), node("Anchor", pts([2, 0, 0]), pts([2, 1, 0]), num(1))], (1, 2, 3, 4, 6))
    steps("rps two pulls", [rps([[0, 0, 0], [2, 0, 0], [0, 1, 0]]), node("Anchor", pts([2, 0, 0]), pts([2, 1, 0]), num(1)), node("Anchor", pts([0, 1, 0]), pts([0, 1, 1]), num(2))], (2, 3, 4))
    zombie("rps sideways", [rps([[0, 0, 0], [2, 0, 0], [0, 1, 0]]), node("Anchor", pts([2, 0, 0]), pts([2, 1, 0]), num(1))], None, None, integer(3000))

    # ---------- Support ----------
    P = lambda m, p=None: node("RigidBody", mesh(m), None, pts(*p) if p else None, None, out=1)
    sup = lambda fr, tg=None, x=None, y=None, z=None, xx=None, yy=None, zz=None, k=None: node("Support", fr, tg, x, y, z, xx, yy, zz, k)
    pin = [rb(CUBE, [[2, 2, 2]]), sup(P(CUBE, [[2, 2, 2]]), None, None, None, None, boolean(False), boolean(False), boolean(False)), load([2, 2, 2])]
    steps("support pin", pin, (1, 2, 3, 4, 6))
    zombie("support pin", pin, None, None, integer(3000))
    moved = plane([2, 1, 1.5, math.cos(0.3), math.sin(0.3), 0, -math.sin(0.3), math.cos(0.3), 0])
    to = [node("RigidBody", mesh(CUBE), None, None, None), sup(P(CUBE), moved)]
    steps("support target", to, (1, 2, 3, 4, 6))
    zombie("support target", to, None, None, integer(3000))
    slide = [rb(CUBE, [[2, 2, 2]]), sup(P(CUBE, [[2, 2, 2]]), None, boolean(False), boolean(False), boolean(False)), load([2, 2, 2], (1, 0, -1))]
    steps("support turns held", slide, (1, 2, 3))
    steps("support strength 1", [rb(CUBE, [[2, 2, 2]]), sup(P(CUBE, [[2, 2, 2]]), None, None, None, None, None, None, None, num(1)), load([2, 2, 2])], (1, 2, 3))
    steps("support target strength 1", [node("RigidBody", mesh(CUBE), None, None, None), sup(P(CUBE), moved, None, None, None, None, None, None, num(1))], (1, 2, 3))

    # ---------- Beam: a cantilever along x, its start held by a Support on the same plane ----------
    f0, f4 = [0, 0, 0] + XY[3:], [4, 0, 0] + XY[3:]
    g0, g4 = [0, 0, 0, 0, 1, 0, 0, 0, 1], [4, 0, 0, 0, 1, 0, 0, 0, 1]          # frames with z along the beam
    beam = lambda a, b, na=None, nb=None, E=None, A=None, ix=None, iy=None, gj=None: node("Beam", plane(a), plane(b), na and plane(na), nb and plane(nb), E, A, ix, iy, gj)
    cant = lambda bm, v=(0, 0, -0.01): [bm, sup(plane(f0)), node("Load", pts([4, 0, 0]), vec(v), None)]
    zombie("beam cantilever", cant(beam(f0, f4)), None, None, integer(20000))
    zombie("beam cantilever z frames", cant(beam(g0, g4)), None, None, integer(20000))
    zombie("beam cantilever sideways", cant(beam(f0, f4), (0, -0.01, 0)), None, None, integer(20000))
    zombie("beam cantilever Ix 4", cant(beam(f0, f4, None, None, None, None, num(4))), None, None, integer(20000))
    zombie("beam cantilever Iy 4", cant(beam(f0, f4, None, None, None, None, None, num(4))), None, None, integer(20000))
    zombie("beam cantilever Ix 4 sideways", cant(beam(f0, f4, None, None, None, None, num(4)), (0, -0.01, 0)), None, None, integer(20000))
    zombie("beam cantilever E 2", cant(beam(f0, f4, None, None, num(2))), None, None, integer(20000))
    zombie("beam pulled", cant(beam(f0, f4), (0.01, 0, 0)), None, None, integer(20000))
    zombie("beam pulled A 3", cant(beam(f0, f4, None, None, None, num(3)), (0.01, 0, 0)), None, None, integer(20000))
    steps("beam cantilever", cant(beam(f0, f4)), (1, 2, 3, 4))
    steps("beam cantilever z frames", cant(beam(g0, g4)), (1, 2, 3))
    n0, n4 = [0, 0, 0] + XY[3:], [4, 0, 0] + XY[3:]
    zombie("beam on nodes", cant(beam(g0, g4, n0, n4)), None, None, integer(20000))
    # torsion: an L of two beams, the second's tip loaded
    h = [4, 0, 0] + XY[3:]
    ell = [beam(f0, f4), node("Beam", plane([4, 0, 0, 0, 1, 0, -1, 0, 0]), plane([4, 3, 0, 0, 1, 0, -1, 0, 0]), plane(h), None, None, None, None, None, None),
           sup(plane(f0)), node("Load", pts([4, 3, 0]), vec([0, 0, -0.01]), None)]
    zombie("beam L torsion", ell, None, None, integer(20000))
    ell2 = [ell[0], node("Beam", plane([4, 0, 0, 0, 1, 0, -1, 0, 0]), plane([4, 3, 0, 0, 1, 0, -1, 0, 0]), plane(h), None, None, None, None, None, num(3)), ell[2], ell[3]]
    zombie("beam L torsion GJ 3", ell2, None, None, integer(20000))

    # ---------- Concentric, AlignFaces, RigidBodyCollide, SolidPlaneCollide ----------
    CB = box([4, 1.5, 1], [1, 1, 1])
    fixA = sup(P(CUBE))
    conc = [node("RigidBody", mesh(CUBE), None, None, None), node("RigidBody", mesh(CB), None, None, None), fixA,
            node("Concentric", P(CUBE), P(CB), lines([[0, 1, 1], [2, 1, 1]]), lines([[3, 1.5, 1.2], [5, 1.5, 1]]), None, None)]
    steps("concentric", conc, (1, 2, 3, 4))
    zombie("concentric", conc, None, None, integer(3000))
    conc2 = conc[:3] + [node("Concentric", P(CUBE), P(CB), lines([[0, 1, 1], [2, 1, 1]]), lines([[3, 1.5, 1.2], [5, 1.5, 1]]), boolean(True), None)]
    zombie("concentric flip", conc2, None, None, integer(3000))
    CT = box([3.4, 1.2, 1.1], [1, 1, 1], 0.2)
    fb = [3.4 - math.cos(0.2), 1.2 - math.sin(0.2), 1.1, math.sin(0.2), -math.cos(0.2), 0, 0, 0, 1]          # CT's face toward the cube, its normal outward
    align = [node("RigidBody", mesh(CUBE), None, None, None), node("RigidBody", mesh(CT), None, None, None), fixA,
             node("AlignFaces", P(CUBE), P(CT), plane([2, 1, 1, 0, 1, 0, 0, 0, 1]), plane(fb), None, None)]
    steps("alignfaces", align, (1, 2, 3, 4))
    zombie("alignfaces", align, None, None, integer(3000))
    align2 = align[:3] + [node("AlignFaces", P(CUBE), P(CT), plane([2, 1, 1, 0, 1, 0, 0, 0, 1]), plane(fb), boolean(True), None)]
    zombie("alignfaces flip", align2, None, None, integer(3000))
    CO = box([2.5, 1.3, 1.2], [1, 1, 1], 0.1)
    coll = [node("RigidBody", mesh(CUBE), None, None, None), node("RigidBody", mesh(CO), None, None, None), fixA,
            node("RigidBodyCollide", mesh(CUBE), mesh(CO), P(CUBE), P(CO), None)]
    steps("rigidbodycollide", coll, (1, 2, 3, 4))
    zombie("rigidbodycollide", coll, None, None, integer(3000))
    coll2 = [node("RigidBody", mesh(CUBE), None, None, None), node("RigidBody", mesh(CO), None, None, None), node("RigidBodyCollide", mesh(CUBE), mesh(CO), P(CUBE), P(CO), None)]
    zombie("rigidbodycollide both free", coll2, None, None, integer(3000))
    CL = box([1, 1, 0.5], [1, 1, 1], 0.3)
    spc = [node("RigidBody", mesh(CL), None, None, None), node("SolidPlaneCollide", mesh(CL), P(CL), None, None)]
    steps("solidplanecollide", spc, (1, 2, 3, 4))
    zombie("solidplanecollide", spc, None, None, integer(3000))
    tilt = box([1, 1, 1.2], [1, 1, 1])
    tilt["v"] = [[x, y, z + 0.3 * x] for x, y, z in tilt["v"]]
    spc2 = [node("RigidBody", mesh(tilt), None, pts([2, 2, 2.8]), None), node("SolidPlaneCollide", mesh(tilt), P(tilt, [[2, 2, 2.8]]), None, None), load([2, 2, 2.8], (0, 0, -0.5))]
    steps("solidplanecollide tilted", spc2, (1, 2, 3, 4))
    zombie("solidplanecollide tilted", spc2, None, None, integer(3000))
    spc3 = [node("RigidBody", mesh(CL), None, None, None), node("SolidPlaneCollide", mesh(CL), P(CL), plane([0, 0, 0.8, 1, 0, 0, 0, 0.8, 0.6]), None)]
    zombie("solidplanecollide plane given", spc3, None, None, integer(3000))

    # ---------- Goals-Col: CurveCollide, ImageCircles, SoftBodyCollide ----------
    two = plines(SQ(0, 0), SQ(1.5, 0.5))
    util("Goals-Col", "CurveCollide", two, None, None, None, None, tag="two squares")
    util("Goals-Col", "CurveCollide", plines(SQ(0, 0), [[3, 0, 0], [5, 0, 0], [4, 1.5, 0], [3, 0, 0]]), plane([1, 1, 0] + XY[3:], [4, 0.5, 0] + XY[3:]), None, None, None, tag="frames given")
    cc = lambda c, f=None, p=None, b=None, k=None: node("CurveCollide", c, f, p, b, k)
    steps("curvecollide", [cc(two)], (1, 2, 3, 4))
    zombie("curvecollide", [cc(two)], None, None, integer(3000))
    zombie("curvecollide three", [cc(plines(SQ(0, 0), SQ(1.5, 0.5), SQ(0.8, 1.6, 1.5)))], None, None, integer(3000))
    zombie("curvecollide passive", [cc(plines(SQ(1.5, 0.5)), None, plines(SQ(0, 0)))], None, None, integer(3000))
    steps("curvecollide passive", [cc(plines(SQ(1.5, 0.5)), None, plines(SQ(0, 0)))], (1, 2, 3))
    zombie("curvecollide triangle", [cc(plines(SQ(0, 0), [[1.5, 1, 0], [3.5, 1.2, 0], [2.4, 3, 0], [1.5, 1, 0]]))], None, None, integer(3000))
    shade = lambda p: [int(255 * p[0] / 4), int(255 * p[0] / 4), int(255 * p[0] / 4), 255]
    img = grid(4, 1.0, colour=shade)
    ic = [[0.5, 0.5, 0], [1.2, 0.6, 0], [2.5, 2.5, 0], [3.5, 3.2, 0], [0.6, 3.4, 0], [3.1, 0.8, 0]]
    steps("imagecircles", [node("ImageCircles", pts(*ic), mesh(img), None, None, None, None)], (1, 2, 3))
    zombie("imagecircles", [node("ImageCircles", pts(*ic), mesh(img), None, None, None, None)], None, None, integer(3000))
    zombie("imagecircles min max", [node("ImageCircles", pts(*ic), mesh(img), num(0.5), num(1.5), None, None)], None, None, integer(3000))
    zombie("imagecircles curves", [node("ImageCircles", pts(*ic), mesh(img), None, None, plines(SQ(0, 0, 4)), None)], None, None, integer(3000))
    OCTA = {"v": [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]],
            "f": [[0, 2, 4], [2, 1, 4], [1, 3, 4], [3, 0, 4], [2, 0, 5], [1, 2, 5], [3, 1, 5], [0, 3, 5]]}
    oct2 = {"v": [[x + 1.5, y, z] for x, y, z in OCTA["v"]], "f": OCTA["f"]}
    steps("softbodycollide", [node("SoftBodyCollide", mesh(OCTA, oct2), None)], (3, 4, 6))
    oct3 = {"v": [[x + 1.2, y + 0.3, z + 0.2] for x, y, z in OCTA["v"]], "f": OCTA["f"]}
    steps("softbodycollide offset", [node("SoftBodyCollide", mesh(OCTA, oct3), None)], (1, 2, 3))
    steps("softbodycollide cubes", [node("SoftBodyCollide", mesh(CUBE, box([2.6, 1.2, 1.3], [1, 1, 1])), None)], (1, 2, 3))

    # ---------- G2, NoFoldThrough, the mesh goals: more first steps ----------
    for name, ps in (("straight", [[0, 0, 0], [1, 0, 0], [2, 0, 0], [3, 0, 0], [4, 0, 0]]), ("bent", [[0, 0, 0], [1, 0, 0], [2, 0, 0], [3, 0.5, 0], [4, 1.5, 0]]),
                     ("kink", [[0, 0, 0], [1, 0.3, 0], [2, 0, 0], [3, 0.3, 0], [4, 0, 0]]), ("uneven", [[0, 0, 0], [2, 0, 0], [3, 0.2, 0], [3.5, 0.6, 0], [3.8, 1.5, 0.2]])):
        steps("g2 " + name, [node("G2", pts(*ps), None)], (1, 2))
    steps("g2 six", [node("G2", pts([0, 0, 0], [1, 0, 0], [2, 0.2, 0], [3, 0.8, 0], [4, 2, 0], [5, 3, 0]), None)], (1,))
    steps("g2 three", [node("G2", pts([0, 0, 0], [1, 0, 0], [2, 0.2, 0]), None)], (1,))
    steps("g2 strength 2", [node("G2", pts([0, 0, 0], [1, 0, 0], [2, 0.2, 0], [3, 0.8, 0], [4, 2, 0]), num(2)), node("Anchor", pts([0, 0, 0]), None, num(1))], (1,))
    zombie("nofoldthrough through", [node("NoFoldThrough", pts([0, 0, 0]), pts([0, 2, 0]), pts([1, 1, 0]), pts([1, 1, 0.3]), None),
                                     node("Anchor", pts([0, 0, 0], [0, 2, 0], [1, 1, 0]), None, None), node("Load", pts([1, 1, 0.3]), vec([0, 0, -1]), None)], None, None, integer(300))
    for name, ps in (("one quad", grid(1, 1.0, BUMP)), ("strip", STRIP4)):
        steps("conicalize " + name, [node("Conicalize", mesh(ps), None)], (1,))
        steps("isothermic " + name, [node("Isothermic", mesh(ps), None)], (1,))
    g2b = grid(2, 1.0, BUMP)
    steps("conicalize 2x2", [node("Conicalize", mesh(g2b), None)], (1, 2))
    steps("isothermic 2x2", [node("Isothermic", mesh(g2b), None)], (1, 2))
    fan = {"v": [[0, 0, 0.3], [1, 0, 0], [0.5, 0.9, 0.1], [-0.5, 0.8, 0], [-1, 0, 0.2], [-0.4, -0.9, 0], [0.6, -0.8, 0.1]],
           "f": [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 5], [0, 5, 6], [0, 6, 1]]}
    steps("developablize fan", [node("Developablize", mesh(fan), None)], (1, 2))
    steps("developablize one", [node("Developablize", mesh({"v": fan["v"][:3], "f": [[0, 1, 2]]}), None)], (1,))
    steps("livesoap fan", [node("LiveSoap", mesh(fan), None, None, None, None)], (1, 2))

    # ---------- Mesh tools: more ----------
    col = grid(4, 1.0, colour=lambda p: [int(255 * p[0] / 4), 0, 0, 255])
    util("Mesh", "RemeshByColour", mesh(col), None, None, None, None, None, None, tag="gradient")
    util("Mesh", "RemeshByColour", mesh(col), domain([0.3, 1.2]), None, None, None, integer(5), None, tag="gradient 5")
    util("Mesh", "Unroller", mesh(STRIP4), num(0.5), tag="half")
    util("Mesh", "Unroller", mesh(STRIP4), None, tag="curved")
    util("Mesh", "MeshMap", mesh(grid(2)), mesh(grid(2, 1.0, BUMP)), pts([0.5, 0.5, 0.3], [1.2, 1.7, -0.2], [1.9, 0.1, 0]), num(0.5), tag="distance 0.5")
    util("Mesh", "MeshMap", mesh(grid(2)), mesh(grid(2, 1.5)), pts([0.5, 0.5, 0], [1.2, 1.7, 0]), None, tag="scaled")
    util("Mesh", "TangentCircles", mesh(grid(2, 1.0, BUMP, tri=True)), tag="bump tris")
    util("Mesh", "TangentCircles", mesh({"v": [[0, 0, 0], [3, 0, 0], [3.5, 2, 0], [0.5, 2.5, 0]], "f": [[0, 1, 2, 3]]}), tag="quad")
    util("Mesh", "FaceFaceOffset", mesh(grid(2, 1.0, BUMP)), num(0.3), tag="bump")
    util("Mesh", "MeshDirection", mesh({"v": grid(2)["v"], "f": [[0, 1, 4, 3], [2, 5, 4, 1], [3, 4, 7, 6], [5, 8, 7, 4]]}), tag="turned face")
    util("Mesh", "Stripper", mesh({"v": grid(2)["v"], "f": [[0, 1, 4, 3], [2, 5, 4, 1], [3, 4, 7, 6], [5, 8, 7, 4]]}), tag="turned face")
    util("Mesh", "WarpWeft", mesh({"v": grid(2)["v"], "f": [[0, 1, 4, 3], [2, 5, 4, 1], [3, 4, 7, 6], [5, 8, 7, 4]]}), tag="turned face")
    util("Mesh", "Diagonalize", mesh(grid(2, 1.0, BUMP)), tag="bump")
    util("Utility", "Möbius Transformation", pts([1, 0, 0], [0, 2, 0], [0.5, 0.5, 1]), circle([[0, 0, 0, 1, 0, 0, 0, 1, 0], 1]), num(0.5), num(0.3), boolean(True), tag="points fixed")
    util("Utility", "Möbius Transformation", pts([1, 0.5, 0.2], [-1, 2, 0]), circle([[1, 1, 0.5, 0, 1, 0, 0, 0, 1], 2]), num(1.2), num(0), None, tag="turned circle")
    util("Utility", "Möbius Transformation", pts([1, 0, 0], [0, 2, 0]), circle([[0, 0, 0, 1, 0, 0, 0, 1, 0], 1]), num(0), num(0.7), None, tag="q only")
    util("Utility", "Möbius Transformation", mesh(grid(1)), circle([[0, 0, 0, 1, 0, 0, 0, 1, 0], 1]), num(0.5), num(0.3), None, tag="mesh")
    return out


if __name__ == "__main__":
    done = cases()
    (HERE / "cases" / "k2b").mkdir(parents=True, exist_ok=True)
    (HERE / "fixtures" / "k2b").mkdir(parents=True, exist_ok=True)
    (HERE / "cases" / "k2b" / "k2b.json").write_text(json.dumps(done, ensure_ascii=False, indent=0), encoding="utf-8")
    print(len(done), "cases,", len({c["key"] for c in done}), "nodes")
