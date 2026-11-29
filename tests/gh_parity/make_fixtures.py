"""The answer book: real Grasshopper's outputs for small synthetic inputs, written as JSON fixtures.

    py -3.11 tests/gh_parity/make_fixtures.py [set ...]          (sets: the files in tests/gh_parity/cases/)

Rhino 8 headless through Rhino.Inside (system Python 3.11 has `rhinoinside`): no window opens, no document
is saved, about 50 s to start, and it uses this computer's Rhino licence. Each case puts one component in
a new Grasshopper document, feeds every input from a parameter that holds a data tree, solves, and
records every output as a tree: path -> values. Synthetic numbers and geometry only: the fixtures can be
committed, and the tests that read them (tests/graph/*.test.mjs) run anywhere without Rhino.

A case, in tests/gh_parity/cases/<set>.json:
  {"name": "...", "component": "Addition", "inputs": [{"type": "number", "tree": {"{0}": [1, 2]}}, null]}
`component` is its name in plans/node_editor/gh_components.json, or "Name@Tab" when two share a name, or a
GUID. An input: null (left empty), or a type (number, integer, point, line, polyline, text, boolean) and
a tree; a point is [x, y, z], a line [[x, y, z], [x, y, z]], a polyline a list of points.
"""
import json
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
CASES, OUT = HERE / "cases", HERE / "fixtures"
CATALOGUE = REPO / "plans" / "node_editor" / "gh_components.json"
T0 = time.time()

import rhinoinside  # noqa: E402

rhinoinside.load(r"C:\Program Files\Rhino 8\System", "net8.0")
import clr  # noqa: E402
import System  # noqa: E402
import Rhino  # noqa: E402
import Rhino.Geometry as RG  # noqa: E402

Rhino.RhinoApp.GetPlugInObject("Grasshopper").RunHeadless()
clr.AddReference(r"C:\Program Files\Rhino 8\Plug-ins\Grasshopper\Grasshopper.dll")
import Grasshopper  # noqa: E402
from Grasshopper.Kernel import GH_Document, GH_RuntimeMessageLevel  # noqa: E402
from Grasshopper.Kernel.Data import GH_Path  # noqa: E402
from Grasshopper.Kernel import Types as GT  # noqa: E402

CS = Grasshopper.Instances.ComponentServer
# the parameters that hold a case's input trees
SOURCE = {"number": "3e8ca6be-fda8-4aaf-b5c0-3c54c8bb7312", "integer": "2e3ab970-8545-46bb-836c-1c11e5610bce",
          "point": "fbac3e32-f100-4292-8692-77240a42fd1a", "line": "8529dbdf-9b6f-42e9-8e1f-c7a2bde56a70",
          "polyline": "d5967b9f-e8ee-436b-a8ad-29fdcecf32d5", "text": "3ede854e-c753-40eb-84cb-b48008f14fd4",
          "boolean": "cb95db89-6165-43b6-9c41-5702bc5bf137"}
# the other parameters, found by their names in the catalogue (Params > Primitive / Geometry)
MORE = {"vector": "Vector", "plane": "Plane", "domain": "Domain", "colour": "Colour", "path": "Data Path", "mesh": "Mesh", "box": "Box", "face": "Mesh Face", "transform": "Transform", "srf": "Surface", "brep": "Brep", "domain2": "Domain²",
        "complex": "Complex", "time": "Time", "matrix": "Matrix", "group": "Data", "cloud": "Point Cloud"}      # a group: held by a Data parameter (Group's own holds none)


def impl(o):
    return getattr(o, "__implementation__", o)


def catalogue():
    rows = json.loads(CATALOGUE.read_text(encoding="utf-8"))["components"]
    by = {}
    for kind in ("arc", "circle", "nurbs"):
        SOURCE[kind] = SOURCE["polyline"]
    for kind, name in MORE.items():
        SOURCE[kind] = next(r["guid"] for r in rows if r["name"] == name and r["tab"] == "Params" and r["kind"] == "param")
    for r in rows:
        by.setdefault(r["name"], []).append(r)
        by[r["name"] + "@" + r["tab"]] = [r]
        by[r["guid"]] = [r]
    return by


def pt(v):
    return RG.Point3d(float(v[0]), float(v[1]), float(v[2]))


def goo(kind, v):
    if kind == "number":
        return GT.GH_Number(float(v))
    if kind == "integer":
        return GT.GH_Integer(int(v))
    if kind == "point":
        return GT.GH_Point(pt(v))
    if kind == "line":
        return GT.GH_Line(RG.Line(pt(v[0]), pt(v[1])))
    if kind == "polyline":
        return GT.GH_Curve(RG.PolylineCurve(System.Array[RG.Point3d]([pt(p) for p in v])))
    if kind == "arc":                                    # [plane (9), radius, from, to]: curves that are not polylines
        return GT.GH_Curve(RG.ArcCurve(RG.Arc(RG.Circle(goo("plane", v[0]).Value, float(v[1])), RG.Interval(float(v[2]), float(v[3])))))
    if kind == "circle":                                 # [plane (9), radius]
        return GT.GH_Curve(RG.ArcCurve(RG.Circle(goo("plane", v[0]).Value, float(v[1]))))
    if kind == "nurbs":                                  # [degree, [points]]: a free curve by its control points
        return GT.GH_Curve(RG.NurbsCurve.Create(False, int(v[0]), System.Array[RG.Point3d]([pt(p) for p in v[1]])))
    if kind == "text":
        return GT.GH_String(str(v))
    if kind == "boolean":
        return GT.GH_Boolean(bool(v))
    if kind == "vector":
        return GT.GH_Vector(RG.Vector3d(float(v[0]), float(v[1]), float(v[2])))
    if kind == "plane":
        return GT.GH_Plane(RG.Plane(pt(v[0:3]), RG.Vector3d(float(v[3]), float(v[4]), float(v[5])), RG.Vector3d(float(v[6]), float(v[7]), float(v[8]))))
    if kind == "domain":
        return GT.GH_Interval(RG.Interval(float(v[0]), float(v[1])))
    if kind == "colour":
        return GT.GH_Colour(System.Drawing.Color.FromArgb(int(v[3]), int(v[0]), int(v[1]), int(v[2])))
    if kind == "path":
        return GT.GH_StructurePath(path_of(v))
    if kind == "mesh":                                   # {"v": [points], "f": [[a, b, c] or [a, b, c, d]], "c": [[r, g, b, a]] (optional)}
        m = RG.Mesh()
        for p in v["v"]:
            m.Vertices.Add(float(p[0]), float(p[1]), float(p[2]))
        for f in v["f"]:
            m.Faces.AddFace(*[int(i) for i in f])
        for c in v.get("c", []):
            m.VertexColors.Add(int(c[0]), int(c[1]), int(c[2]))
        m.Normals.ComputeNormals()
        return GT.GH_Mesh(m)
    if kind == "face":                                   # [a, b, c] or [a, b, c, d]
        return GT.GH_MeshFace(RG.MeshFace(*[int(i) for i in v]))
    if kind == "box":                                    # a plane (9 numbers) and its x, y and z from-to (6)
        return GT.GH_Box(RG.Box(goo("plane", v[0:9]).Value, RG.Interval(float(v[9]), float(v[10])), RG.Interval(float(v[11]), float(v[12])), RG.Interval(float(v[13]), float(v[14]))))
    if kind == "transform":                              # 16 numbers, row by row
        t = RG.Transform(1.0)
        for k in range(16):
            setattr(t, "M%d%d" % (k // 4, k % 4), float(v[k]))
        return GT.GH_Transform(t)
    if kind == "domain2":                                # [u0, u1, v0, v1]
        return GT.GH_Interval2D((getattr(GT, "UVInterval", None) or getattr(RG, "UVInterval"))(RG.Interval(float(v[0]), float(v[1])), RG.Interval(float(v[2]), float(v[3]))))
    if kind == "srf":                                    # {"pts": [points, u by u], "nu": rows, "deg": [du, dv]}: a NURBS surface on a grid of control points
        return GT.GH_Surface(RG.NurbsSurface.CreateFromPoints(System.Array[RG.Point3d]([pt(p) for p in v["pts"]]), int(v["nu"]), len(v["pts"]) // int(v["nu"]), int(v["deg"][0]), int(v["deg"][1])))
    if kind == "brep":                                   # {"box": 15 numbers} a closed box, {"srf": as above}, or {"mesh": as a mesh}: every face a face
        if "box" in v:
            return GT.GH_Brep(RG.Brep.CreateFromBox(goo("box", v["box"]).Value))
        if "srf" in v:
            return GT.GH_Brep(goo("srf", v["srf"]).Value)
        return GT.GH_Brep(RG.Brep.CreateFromMesh(goo("mesh", v["mesh"]).Value, False))
    if kind == "complex":                                # [real, imaginary]
        return GT.GH_ComplexNumber(GT.Complex(float(v[0]), float(v[1])))
    if kind == "time":                                   # "yyyy-MM-dd HH:mm:ss.fffffff" (the fraction may be left out)
        return GT.GH_Time(System.DateTime.Parse(v, System.Globalization.CultureInfo.InvariantCulture))
    if kind == "matrix":                                 # {"rows": r, "cols": c, "v": [r * c numbers, row by row]}
        m = RG.Matrix(int(v["rows"]), int(v["cols"]))
        for k, x in enumerate(v["v"]):
            m[k // int(v["cols"]), k % int(v["cols"])] = float(x)
        return GT.GH_Matrix(m)
    if kind == "group":                                  # [[kind, value], ...]: what a group holds
        g = GT.GH_GeometryGroup()
        for k, x in v:
            g.Objects.Add(goo(k, x))
        return g
    if kind == "cloud":                                  # {"P": [points], "n": [normals], "c": [[r, g, b, a]]}: n and c may be left out
        c, n, k = RG.PointCloud(), v.get("n"), v.get("c")
        for i, p in enumerate(v["P"]):
            col = k and System.Drawing.Color.FromArgb(int(k[i][3]), int(k[i][0]), int(k[i][1]), int(k[i][2]))
            nv = n and RG.Vector3d(float(n[i][0]), float(n[i][1]), float(n[i][2]))
            c.Add(pt(p), nv, col) if n and k else c.Add(pt(p), nv) if n else c.Add(pt(p), col) if k else c.Add(pt(p))
        return GT.GH_PointCloud(c)
    raise ValueError(kind)


def path_of(text):
    return GH_Path(System.Array[System.Int32]([int(s) for s in text.strip("{} ").split(";")]))


def r9(x):
    x = float(x)
    return round(x, 9) if x == x and abs(x) != float("inf") else str(x)


def value(g):
    """One item of an output as JSON: a number, a text, [x, y, z], or {"type": ..., ...} for geometry."""
    g = impl(g)
    if g is None:
        return None
    name = g.GetType().Name
    if name == "GH_GeometryGroup":                      # its objects; a named one's name, read from its text: "Group (name) with 2 objects"
        text = str(g)
        return {"type": "group", "items": [value(o) for o in g.Objects], **({"name": text[7:text.rindex(") with")]} if text.startswith("Group (") else {})}
    try:
        v = g.Value
    except Exception:
        return {"type": name, "text": str(g)}
    if name == "GH_Number":
        return r9(v)
    if name == "GH_Time":                                # a date and time, to the tick, in no culture's way
        return {"type": "time", "t": v.ToString("yyyy-MM-dd HH:mm:ss.fffffff", System.Globalization.CultureInfo.InvariantCulture)}
    if name == "GH_Matrix":
        return {"type": "matrix", "rows": int(v.RowCount), "cols": int(v.ColumnCount), "v": [r9(v[i, j]) for i in range(v.RowCount) for j in range(v.ColumnCount)]}
    if name == "GH_Integer":
        return int(v)
    if name == "GH_Boolean":
        return bool(v)
    if name == "GH_String":
        return str(v)
    if name in ("GH_Point", "GH_Vector"):
        return [r9(v.X), r9(v.Y), r9(v.Z)]
    if name == "GH_Colour":
        return {"type": "colour", "rgba": [int(v.R), int(v.G), int(v.B), int(v.A)]}
    if name == "GH_Interval2D":
        return {"type": "domain2", "t": [r9(v.U.T0), r9(v.U.T1), r9(v.V.T0), r9(v.V.T1)]}
    if name == "GH_ComplexNumber":
        return {"type": "complex", "t": [r9(v.Real), r9(v.Imaginary)]}
    if name == "GH_Line":
        return {"type": "line", "points": [[r9(v.From.X), r9(v.From.Y), r9(v.From.Z)], [r9(v.To.X), r9(v.To.Y), r9(v.To.Z)]]}
    if name == "GH_Interval":
        return {"type": "domain", "t": [r9(v.T0), r9(v.T1)]}
    if name == "GH_Plane":
        return {"type": "plane", "o": [r9(v.Origin.X), r9(v.Origin.Y), r9(v.Origin.Z)], "x": [r9(v.XAxis.X), r9(v.XAxis.Y), r9(v.XAxis.Z)],
                "y": [r9(v.YAxis.X), r9(v.YAxis.Y), r9(v.YAxis.Z)]}
    if name == "GH_Transform":
        return {"type": "transform", "m": [r9(getattr(v, "M%d%d" % (i, j))) for i in range(4) for j in range(4)]}
    if name == "GH_Rectangle":
        return {"type": "polyline", "points": [[r9(p.X), r9(p.Y), r9(p.Z)] for p in v.ToPolyline()]}
    if name in ("GH_Circle", "GH_Arc"):
        n = v.ToNurbsCurve()
        return {"type": "nurbs", "degree": int(n.Degree), "points": [[r9(p.Location.X), r9(p.Location.Y), r9(p.Location.Z), r9(p.Weight)] for p in n.Points],
                "knots": [r9(k) for k in n.Knots], "length": r9(n.GetLength())}
    if name == "GH_Curve":
        ok, pl = v.TryGetPolyline()
        if ok:
            return {"type": "polyline", "points": [[r9(p.X), r9(p.Y), r9(p.Z)] for p in pl]}
        n = v.ToNurbsCurve()
        return {"type": "nurbs", "degree": int(n.Degree), "points": [[r9(p.Location.X), r9(p.Location.Y), r9(p.Location.Z), r9(p.Weight)] for p in n.Points],
                "knots": [r9(k) for k in n.Knots], "length": r9(v.GetLength())}
    if name == "GH_StructurePath":
        return str(v)
    if name == "GH_PointCloud":                          # its points; their normals, colours, values and hidden flags where it has them
        q = [v[i] for i in range(v.Count)]
        out = {"type": "cloud", "P": [[r9(a.Location.X), r9(a.Location.Y), r9(a.Location.Z)] for a in q]}
        if v.ContainsNormals:
            out["n"] = [[r9(a.Normal.X), r9(a.Normal.Y), r9(a.Normal.Z)] for a in q]
        if v.ContainsColors:
            out["c"] = [[int(a.Color.R), int(a.Color.G), int(a.Color.B), int(a.Color.A)] for a in q]
        if getattr(v, "ContainsPointValues", False):
            out["x"] = [r9(a.PointValue) for a in q]
        if getattr(v, "ContainsHiddenFlags", False):
            out["h"] = [bool(a.Hidden) for a in q]
        return out
    if name == "GH_MeshFace":
        return {"type": "face", "i": [int(v.A), int(v.B), int(v.C)] + ([int(v.D)] if v.IsQuad else [])}
    if name == "GH_Box":
        p = v.Plane
        return {"type": "box", "o": [r9(p.Origin.X), r9(p.Origin.Y), r9(p.Origin.Z)], "x": [r9(p.XAxis.X), r9(p.XAxis.Y), r9(p.XAxis.Z)], "y": [r9(p.YAxis.X), r9(p.YAxis.Y), r9(p.YAxis.Z)],
                "d": [r9(v.X.T0), r9(v.X.T1), r9(v.Y.T0), r9(v.Y.T1), r9(v.Z.T0), r9(v.Z.T1)]}
    if name in ("GH_Mesh", "GH_Brep", "GH_Surface"):     # a mesh: its vertices and faces; a surface or a brep: what can be measured of it
        b = v.GetBoundingBox(True)
        out = {"type": "mesh" if name == "GH_Mesh" else "brep", "box": [r9(b.Min.X), r9(b.Min.Y), r9(b.Min.Z), r9(b.Max.X), r9(b.Max.Y), r9(b.Max.Z)]}
        closed = bool(v.IsClosed) if name == "GH_Mesh" else bool(v.IsSolid)
        out["closed"] = closed
        try:
            out["area"] = r9(RG.AreaMassProperties.Compute(v).Area)
            if closed:
                out["volume"] = r9(abs(RG.VolumeMassProperties.Compute(v).Volume))
        except Exception:
            pass
        if name == "GH_Mesh":
            out["v"] = [[r9(p.X), r9(p.Y), r9(p.Z)] for p in v.Vertices]
            out["f"] = [[int(f.A), int(f.B), int(f.C)] + ([int(f.D)] if f.IsQuad else []) for f in v.Faces]
            if v.VertexColors.Count:
                out["c"] = [[int(c.R), int(c.G), int(c.B), int(c.A)] for c in v.VertexColors]
        else:
            out["faces"] = int(v.Faces.Count)
            if v.Faces.Count == 1 and v.Faces[0].IsSurface:  # one untrimmed face: its NURBS form, and 5 by 5 points on it at its domain's shares
                s, n = v.Faces[0].UnderlyingSurface(), v.Faces[0].ToNurbsSurface()
                du, dv = s.Domain(0), s.Domain(1)
                out["uv"] = [[r9(c) for q in [s.PointAt(du.ParameterAt(i / 4.0), dv.ParameterAt(j / 4.0))] for c in (q.X, q.Y, q.Z)] for i in range(5) for j in range(5)]
                out["nurbs"] = {"deg": [int(n.Degree(0)), int(n.Degree(1))], "n": [int(n.Points.CountU), int(n.Points.CountV)], "ku": [r9(k) for k in n.KnotsU], "kv": [r9(k) for k in n.KnotsV],
                                "cp": [[r9(c) for c in (n.Points.GetControlPoint(i, j).Location.X, n.Points.GetControlPoint(i, j).Location.Y, n.Points.GetControlPoint(i, j).Location.Z, n.Points.GetControlPoint(i, j).Weight)] for i in range(n.Points.CountU) for j in range(n.Points.CountV)]}
        return out
    return {"type": name, "text": str(g)}


def tree(param):
    data = impl(param).VolatileData
    return [[str(data.get_Path(i)), [value(g) for g in data.get_Branch(i)]] for i in range(data.PathCount)]


def sources(doc, spec, by):
    """What feeds an input: a parameter holding the case's tree; {"type": "node", "component": ..., "inputs": [...], "out": k}:
    another component's output, its inputs fed the same way (a field made by Point Charge, for Evaluate Field); a list: several."""
    if isinstance(spec, list):
        return [s for one in spec for s in sources(doc, one, by)]
    if spec["type"] == "node":
        up = impl(CS.EmitObject(System.Guid(by[spec["component"]][0]["guid"])))
        up.CreateAttributes()
        doc.AddObject(up, False)
        for i, s in enumerate(spec["inputs"]):
            for src in ([] if s is None else sources(doc, s, by)):
                impl(up.Params.Input[i]).AddSource(src)
        return [impl(up.Params.Output[spec.get("out", 0)])]
    src = impl(CS.EmitObject(System.Guid(SOURCE[spec["type"]])))
    src.CreateAttributes()
    doc.AddObject(src, False)
    src.PersistentData.Clear()
    for p, items in spec["tree"].items():
        path = path_of(p)
        src.PersistentData.EnsurePath(path)
        for v in items:
            src.PersistentData.Append(goo(spec["type"], v), path)
    return [src]


def run(case, by):
    rows = by.get(case["component"])
    if not rows:
        return {"error": "no such component: " + case["component"]}
    if len(rows) > 1:
        return {"error": "several components are named " + case["component"] + ": " + ", ".join(r["tab"] for r in rows)}
    row = rows[0]
    doc = GH_Document()
    doc.Enabled = True
    try:
        comp = impl(CS.EmitObject(System.Guid(row["guid"])))
        comp.CreateAttributes()
        doc.AddObject(comp, False)
        for k, v in case.get("set", {}).items():             # what a node holds itself (Expression's text): a property of the component
            setattr(comp, k, v)
        for a, b in case.get("lexers", []):                    # Path Mapper's mappings, source and target: an item of its Lexers
            lexers = comp.Lexers
            lexers.Add(System.Activator.CreateInstance(lexers.GetType().GetGenericArguments()[0], System.Array[System.Object]([a, b])))
        own = not hasattr(comp, "Params")                       # a parameter (Path Mapper): fed and read itself
        for i, spec in enumerate(case["inputs"]):
            if spec is None:
                continue
            srcs = sources(doc, spec, by)
            target = comp if own else impl(comp.Params.Input[i])
            for flag in (spec.get("flags", []) if isinstance(spec, dict) else []):               # graft, flatten, simplify, reverse on the input itself
                if flag == "graft":
                    target.DataMapping = Grasshopper.Kernel.GH_DataMapping.Graft
                elif flag == "flatten":
                    target.DataMapping = Grasshopper.Kernel.GH_DataMapping.Flatten
                elif flag == "simplify":
                    target.Simplify = True
                elif flag == "reverse":
                    target.Reverse = True
                elif flag == "reparam":
                    target.Reparameterize = True
            for src in srcs:
                target.AddSource(src)
        doc.NewSolution(True)
        msgs = [str(m) for lvl in (GH_RuntimeMessageLevel.Error, GH_RuntimeMessageLevel.Warning) for m in comp.RuntimeMessages(lvl)]
        out = {"name": case["name"], "component": row["name"], "guid": row["guid"], "key": case.get("key"), "inputs": case["inputs"], **({"set": case["set"]} if "set" in case else {}),
               "outputs": [{"nick": str(impl(p).NickName), "tree": tree(p)} for p in ([comp] if own else comp.Params.Output)]}
        if "lexers" in case:
            out["lexers"] = case["lexers"]
        if msgs:
            out["messages"] = msgs
        if case.get("defaults"):                                 # what each input holds when nothing is wired in
            out["defaults"] = [[value(g) for k in range(impl(p).PersistentData.PathCount) for g in impl(p).PersistentData.get_Branch(k)] if hasattr(impl(p), "PersistentData") else []
                               for p in comp.Params.Input]                # a Group input holds none
        return out
    except Exception as e:  # recorded, not hidden: the test then fails on it
        return {"name": case["name"], "component": case["component"], "error": str(e)[:400]}
    finally:
        doc.Dispose()


def main():
    by = catalogue()
    sets = sys.argv[1:] or sorted(p.stem for p in CASES.glob("*.json"))
    OUT.mkdir(exist_ok=True)
    info = {"rhino": str(Rhino.RhinoApp.Version), "made": time.strftime("%Y-%m-%d")}
    for name in sets:
        cases = json.loads((CASES / (name + ".json")).read_text(encoding="utf-8"))
        done = [run(c, by) for c in cases]
        (OUT / (name + ".json")).write_text(json.dumps({"info": info, "cases": done}, ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"{name}: {len(done)} cases, {sum('error' in d for d in done)} errors", flush=True)
    print(f"done in {time.time() - T0:.0f} s", flush=True)


main()
