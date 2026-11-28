"""Cases written by hand for package p6 (nodes/maths2.js): Domain², Matrix, Time, Complex, Path Mapper, the colour
spaces, Box / Rectangle / Triangle Mapping, Box Array, Curve Array, the groups, Plane Fit and Align Planes.
Read by auto_cases.py (--pack p6 ... w1,w2,later). LATER: nodes ports.js does not hold (their GUIDs, from
plans/node_editor/gh_components.json): hand cases only. {"inputs": [...], "defaults": True} also records what
each input holds when nothing is wired in; {"inputs": [...], "lexers": [[from, to]]}: Path Mapper's mappings."""

XY = [0, 0, 0, 1, 0, 0, 0, 1, 0]
L = [[1, 1, 0], [5, 1, 0], [5, 4, 0]]
LN = [[0, 0, 0], [10, 0, 0]]


def D2(*v):
    return {"type": "domain2", "tree": {"{0}": [list(d) for d in v]}}


def CX(*v):
    return {"type": "complex", "tree": {"{0}": [list(c) for c in v]}}


def TM(*v):
    return {"type": "time", "tree": {"{0}": list(v)}}


def MX(*m):                                   # (rows, cols, [values]) each
    return {"type": "matrix", "tree": {"{0}": [{"rows": r, "cols": c, "v": list(v)} for r, c, v in m]}}


def GR(*g):                                   # [[kind, value], ...] each
    return {"type": "group", "tree": {"{0}": [list(x) for x in g]}}


def BX(*b):                                   # a plane (9) and x, y, z from-to (6) each
    return {"type": "box", "tree": {"{0}": [list(x) for x in b]}}


def DF(*ins):
    return {"inputs": list(ins), "defaults": True}


def LX(tree, *lexers):
    return {"inputs": [tree], "lexers": [list(x) for x in lexers]}


LATER = {
    "Maths/Matrix/Construct Matrix": "54ac80cf-74f3-43f7-834c-0e3fe94632c6", "Maths/Matrix/Deconstruct Matrix": "3aa2a080-e322-4be3-8c6e-baf6c8000cf1",
    "Maths/Matrix/Invert Matrix": "f986e79a-1215-4822-a1e7-3311dbdeb851", "Maths/Matrix/Transpose Matrix": "0e90b1f3-b870-4e09-8711-4bf819675d90",
    "Maths/Matrix/Swap Columns": "4cebcaf7-9a6a-435b-8f8f-95a62bacb0f2", "Maths/Matrix/Swap Rows": "8600a3fc-30f0-4df6-b126-aaa79ece5bfe",
    "Maths/Time/Construct Date": "0c2f0932-5ddc-4ece-bd84-a3a059d3df7a", "Maths/Time/Construct Exotic Date": "e5ff52c5-40df-4f43-ac3b-d2418d05ae32",
    "Maths/Time/Construct Smooth Time": "f151b0b9-cef8-4809-96fc-9b14f1c3a7b9", "Maths/Time/Construct Time": "595aded2-8916-402d-87a3-a825244bbe3d",
    "Maths/Time/Deconstruct Date": "d5e28df8-495b-4892-bca8-60748743d955", "Maths/Time/Combine Date & Time": "31534405-6573-4be6-8bf8-262e55847a3a",
    "Maths/Time/Date Range": "38a4e722-ad5a-4229-a170-e27ae1345538", "Maths/Time/Interpolate Date": "4083802b-3dd9-4b13-9756-bf5441213e70",
    "Maths/Util/Complex Argument": "be715e4c-d6d8-447b-a9c3-6fea700d0b83", "Maths/Util/Complex Components": "1f384257-b26b-4160-a6d3-1dcd89b64acd",
    "Maths/Util/Complex Conjugate": "7d2a6064-51f0-45b2-adc4-f417b30dcd15", "Maths/Util/Complex Modulus": "88fb33f9-f467-452b-a0e3-44bdb78a9b06",
    "Maths/Util/Create Complex": "63d12974-2915-4ccf-ac26-5d566c3bac92",
    "Transform/Util/Group": "874eebe7-835b-4f4f-9811-97e031c41597", "Transform/Util/Merge Group": "15204c6d-bba8-403d-9e8f-6660ab8e0df5",
    "Transform/Util/Named Group": "19e1c6e9-6823-4c37-a222-db06efbd998b", "Transform/Util/Split Group": "fd03419e-e1cc-4603-8a57-6dfa56ed5dec",
    "Transform/Util/Ungroup": "a45f59c8-11c1-4ea7-9e10-847061b80d75",
    # more cases for three nodes extra_cases_rest1.py has cases of: under a key of their own, so neither file's numbering moves
    "Vector/Plane/Plane Fit · p6": "33bfc73c-19b2-480b-81e6-f3523a012ea6", "Vector/Plane/Align Planes · p6": "2318aee8-01fe-4ea8-9524-6966023fc622",
    "Transform/Array/Curve Array · p6": "c6f23658-617f-4ac8-916d-d0d9e7241b25",
}

# ---------- Plane Fit: point sets whose spread is along the axes (a, b, c), then tilted a little in one pair of axes
def spread(a, b, c, tilt=None):
    pts = [[a, 0, 0], [-a, 0, 0], [0, b, 0], [0, -b, 0], [0, 0, c], [0, 0, -c]]
    if tilt:                                  # (i, j, s): the two points on axis i lean s along axis j
        i, j, s = tilt
        pts[2 * i][j] += s
        pts[2 * i + 1][j] -= s
    return pts


FITS = [spread(*abc) for abc in ((3, 2, 1), (3, 1, 2), (2, 3, 1), (1, 3, 2), (1, 2, 3), (2, 1, 3))]
FITS += [spread(*abc, tilt=t) for abc in ((3, 2, 1), (1, 3, 2), (3, 1, 2)) for t in ((0, 2, 0.1), (0, 2, -0.1), (1, 2, 0.1), (1, 2, -0.1), (0, 1, 0.1), (0, 1, -0.1))]
FITS += [[[p[0] + 5, p[1] - 2, p[2] + 1] for p in spread(3, 2, 1, (0, 2, 0.1))], [[0, 0, 0], [1, 0, 0], [0, 1, 0]], [[0, 0, 0], [0, 1, 0], [1, 0, 0]], [[0, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 0, 0], [0, 1, 0], [0, 0, 1]]]

# ---------- Align Planes: what the master is to the first plane, and planes that turn a little or much
XZ = [0, 0, 0, 1, 0, 0, 0, 0, 1]
TI = [2, 0, 1, 0.8, 0, 0.6, 0, 1, 0]
P60 = [1, 1, 1, 0.866025, 0.25, 0.433013, -0.5, 0.433013, 0.75]          # its normal 60 degrees from z
P120 = [0, 2, 0, 0.866025, -0.25, 0.433013, 0.5, 0.433013, -0.75]       # 120 degrees from z
YZ = [0, 0, 0, 0, 1, 0, 0, 0, 1]
SKX = [0, 0, 0, 0.6, 0.8, 0, -0.8, 0.6, 0]
ALIGN = [[PL(XZ, TI), None], [PL(XY, P60), None], [PL(P60), PL(XY)], [PL(XY, P120), None], [PL(P120), PL(XY)], [PL(YZ), PL(SKX)], [PL(SKX, YZ), None],
         [PL(XY, P60, P120, TI), None], [PL(TI), PL(XZ)], [PL(TI), PL(P60)], [PL(P60, TI), PL(XZ)],
         [PL(SKX, [0, 0, 0, 0, 1, 0, -0.00174533, 0, 0.99999848]), None], [PL(SKX, [0, 0, 0, 0, 1, 0, 0.00174533, 0, 0.99999848]), None],
         [PL(SKX, [0, 0, 0, 1, 0, 0, 0, -1, 0]), None], [PL(SKX, [0, 0, 0, 0, 1, 0, -0.0000001, 0, 1]), None]]
ALIGN += [[PL(SKX, [0, 0, 0, 0, 1, 0, -c, 0, (1 - c * c) ** 0.5]), None] for c in (0.01, 0.05, 0.1, 0.2, 0.3, 0.5, -0.1, -0.3)]      # normals c apart (their dot)

# ---------- Curve Array: kinks on and between the points it places
CA = [[C(L), C([[0, 0, 0], [4, 0, 0], [4, 3, 0], [4, 3, 5], [0, 3, 5]]), I(4)], [C(L), C([[0, 0, 0], [1, 0, 0], [1, 1, 1], [2, 1, 3], [6, 0, 3]]), I(2)],
      [C(L), C([[0, 0, 0], [5, 0, 0], [5, 0, 5], [5, 5, 5]]), I(3)], [C(L), C([[0, 0, 0], [5, 0, 0], [5, 0, 5], [5, 5, 5]]), I(4)],
      [P([1, 2, 3]), C([[0, 0, 0], [4, 0, 1], [4, 4, 0], [0, 4, 2], [0, 0, 0]]), I(5)], [P([1, 2, 3]), C([[0, 0, 0], [0, 0, 5], [5, 0, 5]]), I(3)],
      [P([0, 1, 0]), C([[0, 0, 0], [2, 1, 0], [3, 3, 1], [3, 5, 4], [1, 6, 6]]), I(6)]]

BOXA = [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 2, 0, 3, 0, 1]
BOXB = [1, 2, 3, 0, 1, 0, -1, 0, 0, -1, 1, 0, 4, 0, 2]
BOXC = [0, 0, 0, 0.6, 0.8, 0, -0.8, 0.6, 0, 1, 2, 0, 1, 0, 3]
R1 = [[0, 0, 0], [4, 0, 0], [4, 2, 0], [0, 2, 0], [0, 0, 0]]
R2 = [[1, 1, 0], [1, 7, 0], [-2, 7, 0], [-2, 1, 0], [1, 1, 0]]
R3 = [[0, 0, 1], [3, 0, 5], [3, 2, 5], [0, 2, 1], [0, 0, 1]]
T1 = [[0, 0, 0], [4, 0, 0], [0, 3, 0], [0, 0, 0]]
T2 = [[1, 1, 1], [1, 5, 1], [-2, 1, 3], [1, 1, 1]]
T3 = [[0, 0, 0], [2, 0, 0], [0, 2, 0], [0, 0, 0]]

DT = TR("number", p0_0=[1, 2, 3], p0_1=[4, 5], p1_0=[6], p1_1=[7, 8, 9, 10])
D3 = TR("number", p0_0_0=[1, 2], p0_0_1=[3], p0_1_0=[4, 5, 6], p1_2_3=[7])

# colours: the same index in every input is one colour
U = [0, 0.1, 0.25, 0.5, 0.75, 1, 0.3, 0.9, 0.6, 0.05, 1.5, -0.2]
U2 = [0, 0.5, 1, 0.2, 0.8, 0.4, 0.7, 0.1, 0.95, 0.35, 0.5, 0.5]
U3 = [0, 0.3, 0.6, 0.9, 0.15, 0.45, 0.75, 1, 0.5, 0.25, 0.5, 0.5]
U4 = [0, 0, 0, 0, 0.5, 0.2, 0.1, 0.05, 0.3, 0.8, 0, 0]
A1 = [1] * 10 + [0.5, 0]

EXTRA = {
    # ---------- Maths / Domain ----------
    "Maths/Domain/Deconstruct Domain²": [[D2([0, 1, 2, 3])], [D2([5, -1, 0, 10], [2, 2, -3, -4])], [TR("domain2", p0=[[0, 1, 0, 1]], p1=[[1, 2, 3, 4], [5, 6, 7, 8]])]],
    "Maths/Domain/Deconstruct Domain² #2": [[D2([0, 1, 2, 3])], [D2([5, -1, 0, 10], [2, 2, -3, -4])], [TR("domain2", p0=[[0, 1, 0, 1]], p1=[[1, 2, 3, 4], [5, 6, 7, 8]])]],
    "Maths/Domain/Divide Domain²": [[D2([0, 10, 0, 4]), I(2), I(3)], [D2([0, 1, 0, 1]), I(1), I(1)], [D2([5, -5, 2, 0]), I(2), I(2)], [D2([0, 10, 0, 4]), I(0), I(2)],
                                    [D2([0, 10, 0, 4]), I(-1), I(2)], DF(D2([0, 1, 0, 2]), None, None), [D2([0, 1, 0, 1], [0, 2, 0, 2]), I(2, 1), I(1)]],
    # ---------- Maths / Matrix ----------
    "Maths/Matrix/Construct Matrix": [[I(2), I(3), N(1, 2, 3, 4, 5, 6)], [I(3), I(3), N(1, 2)], [I(2), I(2), N(1, 2, 3, 4, 5, 6)], [I(1), I(1), N(7)], [I(0), I(3), N(1)],
                                      DF(None, None, None), [I(2), I(2), None], [I(2, 3), I(2), N(1, 2, 3, 4)]],
    "Maths/Matrix/Deconstruct Matrix": [[MX((2, 3, [1, 2, 3, 4, 5, 6]))], [MX((1, 1, [5]), (2, 2, [1, -2, 3.5, 0]))]],
    "Maths/Matrix/Invert Matrix": [DF(MX((2, 2, [4, 7, 2, 6])), None), [MX((3, 3, [2, 0, 0, 0, 3, 0, 0, 0, 4])), None], [MX((2, 2, [1, 2, 2, 4])), None],
                                   [MX((2, 3, [1, 2, 3, 4, 5, 6])), None], [MX((3, 3, [1, 2, 3, 0, 1, 4, 5, 6, 0])), None], [MX((2, 2, [1e-9, 0, 0, 1e-9])), N(1e-6)]],
    "Maths/Matrix/Transpose Matrix": [[MX((2, 3, [1, 2, 3, 4, 5, 6]), (1, 1, [3]))]],
    "Maths/Matrix/Swap Columns": [[MX((3, 3, [1, 2, 3, 4, 5, 6, 7, 8, 9])), I(0), I(2)], [MX((2, 3, [1, 2, 3, 4, 5, 6])), I(1), I(1)], [MX((2, 2, [1, 2, 3, 4])), I(0), I(5)],
                                  DF(MX((2, 3, [1, 2, 3, 4, 5, 6])), None, None), [MX((2, 2, [1, 2, 3, 4])), I(-1), I(0)]],
    "Maths/Matrix/Swap Rows": [[MX((3, 3, [1, 2, 3, 4, 5, 6, 7, 8, 9])), I(0), I(2)], [MX((3, 2, [1, 2, 3, 4, 5, 6])), I(1), I(1)], [MX((2, 2, [1, 2, 3, 4])), I(0), I(5)],
                               DF(MX((3, 2, [1, 2, 3, 4, 5, 6])), None, None), [MX((2, 2, [1, 2, 3, 4])), I(-1), I(0)]],
    # ---------- Maths / Time ----------
    "Maths/Time/Construct Date": [[I(2026), I(11), I(28), I(13), I(47), I(51)], [I(2024), I(2), I(29), I(0), I(0), I(0)], [I(2023), I(2), I(29), I(0), I(0), I(0)],
                                  [I(1), I(1), I(1), I(0), I(0), I(0)], [I(2026), I(13), I(1), I(0), I(0), I(0)], [I(2026), I(1), I(1), I(25), I(70), I(70)],
                                  [I(2026), I(4), I(31), I(0), I(0), I(0)], [I(2026, 2027), I(1), I(31), I(23), I(59), I(59)], [I(0), I(1), I(1), I(0), I(0), I(0)],
                                  [I(2026), I(1), I(1), I(0), I(60), I(0)], [I(2026), I(1), I(1), I(0), I(0), I(-1)], [I(2026), I(1), I(0), I(0), I(0), I(0)]],
    "Maths/Time/Construct Exotic Date": [[I(2026), I(11), I(28)], [I(5786), I(3), I(1)], DF(None, None, None), [I(1400), I(12), I(30)], [I(2023), I(2), I(29)], [I(2026), I(13), I(1)]],
    "Maths/Time/Construct Smooth Time": [[N(1.5), N(2.25), N(3.5), N(4.75)], [N(0), N(0), N(0), N(0.5)], [N(0), N(25), N(0), N(0)], [N(0.3333333), N(0), N(0), N(0)],
                                         DF(None, None, None, None), [N(0), N(0), N(0), N(1e-5)], [N(0), N(1), N(-30), N(0)], [N(0), N(-1), N(0), N(0)], [N(0), N(0), N(1.999999), N(0)]],
    "Maths/Time/Construct Time": [[I(13), I(47), I(51)], [I(0), I(0), I(0)], [I(25), I(0), I(0)], [I(-1), I(0), I(0)], [I(1), I(-30), I(0)], [I(0), I(0), I(-5)], [I(23), I(59), I(60)]],
    "Maths/Time/Deconstruct Date": [[TM("2026-11-28 13:47:51.5", "0001-01-01 00:00:00", "9999-12-31 23:59:59", "2024-02-29 00:00:00.9999999")]],
    "Maths/Time/Combine Date & Time": [[TM("2026-11-28 13:47:51"), TM("0001-01-01 03:04:05.0000002")], [TM("2026-11-28 00:00:00.0000001"), TM("2020-01-02 03:04:05")],[TM("2026-11-28 13:47:51"), TM("2020-01-02 03:04:05")], [TM("2026-11-28 00:00:00"), TM("0001-01-01 12:30:00.25")], DF(None, None)],
    "Maths/Time/Date Range": [[TM("2026-01-01 00:00:00"), TM("2026-01-02 00:00:00"), I(5)], [TM("2026-01-01 00:00:00"), TM("2026-01-02 00:00:00"), I(1)],
                              [TM("2026-01-01 00:00:00"), TM("2026-01-02 00:00:00"), I(0)], [TM("2026-01-02 00:00:00"), TM("2026-01-01 00:00:00"), I(4)],
                              [TM("2026-01-01 00:00:00"), TM("2026-01-01 00:00:01"), I(4)], [TM("2026-01-01 00:00:00"), TM("2026-01-01 00:00:01"), I(7)],
                              DF(TM("2026-01-01 00:00:00"), TM("2026-01-03 00:00:00"), None), [TM("2026-01-01 00:00:00"), TM("2026-01-01 00:00:00"), I(3)]],
    "Maths/Time/Interpolate Date": [[TM("2026-01-01 00:00:00"), TM("2026-01-02 00:00:00"), N(0, 0.25, 0.5, 1, 1.5, -0.5, 1 / 3, 0.1234567)],
                                    [TM("2026-11-28 13:47:51"), TM("1999-05-17 07:00:00.5"), N(0.5, 0.7)], DF(TM("2026-01-01 00:00:00"), TM("2026-01-02 00:00:00"), None)],
    # ---------- Maths / Util: complex numbers ----------
    "Maths/Util/Create Complex": [[N(3, -1.5, 0, 1e-7), N(4, 2, 0, -2)], DF(None, None), [N(2), None]],
    "Maths/Util/Complex Components": [[CX([3, 4], [-1.5, 2], [0, 0])]],
    "Maths/Util/Complex Argument": [[CX([3, 4], [-1.5, 2], [0, 0], [-1, 0], [0, -1], [-1, -1e-12], [-2, 0])]],
    "Maths/Util/Complex Conjugate": [[CX([3, 4], [-1.5, 2], [0, 0], [0, -1])]],
    "Maths/Util/Complex Modulus": [[CX([3, 4], [-1.5, 2], [0, 0], [1e200, 1e200])]],
    # ---------- Sets / Tree: Path Mapper ----------
    "Sets/Tree/Path Mapper": [LX(DT, ["{A;B}", "{B}"]), LX(DT, ["{A;B}", "{A}"]), LX(DT, ["{A;B}(i)", "{i}"]), LX(DT, ["{A;B}(i)", "{B}(i)"]), LX(DT, ["{A;B}(i)", "{A;B;i}"]),
                              LX(DT, ["{A;B}(i)", "{B;A}(i)"]), LX(DT, ["{A;B}(i)", "{i;A;B}"]), LX(DT, ["{A;B}(i)", "{A}(i)"]), LX(DT, ["{A;B}(i)", "{i\\2}"]),
                              LX(DT, ["{A;B}", "{A;B;0}"]), LX(DT, ["{A;B}(i)", "{(i%2)}"]), LX(DT, ["{0;B}", "{B}"]), LX(DT, ["{0;B}", "{B}"], ["{1;B}", "{B;1}"]),
                              LX(D3, ["{A;B;C}", "{A;C}"]), LX(D3, ["{A;B;C}(i)", "{A}(i)"]), LX(DT, ["{A;B}(i)", "{A}(B*10+i)"]), LX(DT, ["{A;B}(i)", "{A+1;B}(i)"]),
                              LX(DT, ["{A;B}(i)", "{(A+B)}"]), LX(DT, ["{A;B}", "{0}"]), LX(DT, ["{A;B}(i)", "{A;B}(i+2)"]), LX(D3, ["{A;B;C}", "{C;B;A}"]), LX(DT, ["{A}", "{A;9}"]),
                              LX(DT, ["{A;B}(i)", "{(i/2)}"]), LX(DT, ["{A;B}(i)", "{A;B}(i-1)"]), LX(DT, ["{A;B}(i)", "{A-1;B}"]), LX(DT, ["{A;B}", "{B}(A)"]),
                              LX(DT, ["{A;B}(i)", "{A;B}(5-i)"]), LX(DT, ["{A;B}(i)", "{(B*2+A)}"])],
    # ---------- Display / Colour ----------
    "Display/Colour/Colour CMYK": [[N(*U), N(*U2), N(*U3), N(*U4)], DF(None, None, None, None)],
    "Display/Colour/Colour L*ab": [[N(*A1), N(*U2), N(*U3), N(*U)], [N(*A1), N(*U), N(*U2), N(*U3)], DF(None, None, None, None)],
    "Display/Colour/Colour LCH": [[N(*A1), N(*U2), N(*U3), N(*U)], [N(*A1), N(*U), N(*U2), N(*U3)], DF(None, None, None, None)],
    "Display/Colour/Colour XYZ": [[N(*A1), N(*U2), N(*U3), N(*U)], [N(*A1), N(*U), N(*U2), N(*U3)], DF(None, None, None, None)],
    # ---------- Transform ----------
    "Transform/Affine/Box Mapping": [[P([1, 1, 0.5], [0, 0, 0], [2, 3, 1]), BX(BOXA), BX(BOXB)], [C(L), BX(BOXA), BX(BOXC)], [P([1, 1, 1]), BX(BOXC), BX(BOXA)], DF(P([1, 1, 1]), BX(BOXA), BX(BOXA))],
    "Transform/Affine/Rectangle Mapping": [[P([1, 1, 0], [4, 2, 0], [2, 1, 3]), C(R1), C(R2)], [C(L), C(R1), C(R3)], [P([1, 1, 1]), C(R3), C(R1)]],
    "Transform/Affine/Triangle Mapping": [[P([1, 1, 0], [4, 0, 0], [1, 1, 2]), C(T1), C(T2)], [C(L), C(T1), C(T3)], [P([1, 1, 1]), C(T2), C(T1)]],
    "Transform/Array/Box Array": [[P([0, 0, 0]), BX(BOXA), I(-2), I(1), I(1)], [None, BX(BOXA), I(2), I(1), I(1)], [P([1, 1, 1]), BX(BOXA), I(2), I(2), I(2)], [C(L), BX(BOXC), I(3), I(1), I(2)], [P([0, 0, 0]), BX(BOXB), I(2), I(3), I(1)],
                                  [P([0, 0, 0]), BX(BOXA), I(0), I(2), I(2)], [P([0, 0, 0]), BX(BOXA), I(-1), I(2), I(1)], DF(P([0, 0, 0]), BX(BOXA), None, None, None)],
    "Transform/Array/Curve Array · p6": CA,
    "Transform/Util/Group": [[P([1, 2, 3], [4, 5, 6])], [C(L, LN)], [TR("point", p0=[[1, 2, 3]], p1=[[4, 5, 6], [7, 8, 9]])]],
    "Transform/Util/Merge Group": [[GR([["point", [1, 2, 3]]]), GR([["point", [4, 5, 6]], ["polyline", L]])], [GR([["point", [1, 2, 3]]]), None]],
    "Transform/Util/Named Group": [[None, P([1, 2, 3], [4, 5, 6]), T("walls")], [GR([["point", [1, 2, 3]]]), P([4, 5, 6]), T("x")], DF(None, P([1, 2, 3]), None)],
    "Transform/Util/Split Group": [[GR([["point", [0, 0, k]] for k in range(5)]), I(0, 2), B(False)], [GR([["point", [0, 0, k]] for k in range(5)]), I(1, 7), B(True)],
                                   [GR([["point", [0, 0, k]] for k in range(5)]), I(-1), B(True)], DF(GR([["point", [0, 0, k]] for k in range(3)]), I(1), None),
                                   [GR([["point", [0, 0, k]] for k in range(5)]), I(1, 7), B(False)]],
    "Transform/Util/Ungroup": [[GR([["point", [1, 2, 3]], ["polyline", L]], [["point", [4, 5, 6]]])]],
    # ---------- Vector / Plane ----------
    "Vector/Plane/Plane Fit · p6": [[P(*pts)] for pts in FITS],
    "Vector/Plane/Align Planes · p6": ALIGN,
}
