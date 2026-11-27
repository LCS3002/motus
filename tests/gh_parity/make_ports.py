"""Grasshopper's own ports for the engine's nodes: names, nicknames, types, access and the values an input
holds when nothing is wired in, read from the real components.

    py -3.11 tests/gh_parity/make_ports.py

Writes groundtrack/desktop_web/graph/nodes/ports.js (PORTS: "Tab/Panel/Name" -> the component), for every
component of plans/node_editor/gh_components.json marked wave 1 or wave 2. Rhino 8 headless, as
make_fixtures.py; nothing about a node's name or ports is typed by hand in the node files (nodes/kit.js
reads this table).
"""
import json
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
CATALOGUE = REPO / "plans" / "node_editor" / "gh_components.json"
OUT = REPO / "groundtrack" / "desktop_web" / "graph" / "nodes" / "ports.js"
T0 = time.time()

import rhinoinside  # noqa: E402

rhinoinside.load(r"C:\Program Files\Rhino 8\System", "net8.0")
import clr  # noqa: E402
import System  # noqa: E402
import Rhino  # noqa: E402

Rhino.RhinoApp.GetPlugInObject("Grasshopper").RunHeadless()
clr.AddReference(r"C:\Program Files\Rhino 8\Plug-ins\Grasshopper\Grasshopper.dll")
import Grasshopper  # noqa: E402

CS = Grasshopper.Instances.ComponentServer
TYPES = {"Number": "number", "Integer": "integer", "Boolean": "boolean", "Text": "text", "Point": "point", "Vector": "vector",
         "Plane": "plane", "Domain": "domain", "Domain²": "domain2", "Colour": "colour", "Curve": "curve", "Line": "line",
         "Circle": "circle", "Arc": "arc", "Rectangle": "rectangle", "Transform": "transform", "Data Path": "path",
         "Surface": "surface", "Mesh": "mesh", "Brep": "brep", "Box": "box", "Geometry": "geometry", "Field": "field",
         "Time": "number", "Angle": "number", "Matrix": "matrix", "Complex": "complex", "Culture": "text",
         "Path": "path", "Mesh face": "face", "Expression": "text", "Expression Variant": "", "Generic Data": "", "Point Cloud": "cloud", "Mesh Face": "face", "Twisted Box": "twistedbox", "SubD": "subd"}


def impl(o):
    return getattr(o, "__implementation__", o)


def r9(x):
    return round(float(x), 9)


def value(g):
    g = impl(g)
    if g is None:
        return None
    name = g.GetType().Name
    try:
        v = g.Value
    except Exception:
        return None
    if name in ("GH_Number", "GH_Time"):
        return r9(v)
    if name == "GH_Integer":
        return int(v)
    if name == "GH_Boolean":
        return bool(v)
    if name == "GH_String":
        return str(v)
    if name in ("GH_Point", "GH_Vector"):
        return [r9(v.X), r9(v.Y), r9(v.Z)]
    if name == "GH_Interval":
        return [r9(v.T0), r9(v.T1)]
    if name == "GH_Interval2D":
        return [r9(v.U.T0), r9(v.U.T1), r9(v.V.T0), r9(v.V.T1)]
    if name == "GH_Plane":
        return [r9(c) for p in (v.Origin, v.XAxis, v.YAxis) for c in (p.X, p.Y, p.Z)]
    if name == "GH_Colour":
        return [int(v.R), int(v.G), int(v.B), int(v.A)]
    return None


def default(p):
    try:
        data = impl(p).PersistentData
        items = [value(g) for i in range(data.PathCount) for g in data.get_Branch(i)]
    except Exception:
        return None
    items = [v for v in items if v is not None]
    return None if not items else items[0] if len(items) == 1 else {"list": items}


rows = [r for r in json.loads(CATALOGUE.read_text(encoding="utf-8"))["components"] if r["status"] in ("w1", "w2")]
out, unknown, bad = {}, set(), []
for r in rows:
    try:
        comp = impl(CS.EmitObject(System.Guid(r["guid"])))
        live = list(comp.Params.Input) if hasattr(comp, "Params") else []
    except Exception as e:
        bad.append(r["name"] + ": " + str(e)[:80])
        live = []

    def port(p, i, ins):
        t = TYPES.get(p["type"])
        if t is None:
            unknown.add(p["type"])
            t = ""
        row = [p["nick"], p["name"], t, p["access"]]
        if ins:
            row.append(1 if p["optional"] else 0)
            d = default(live[i]) if i < len(live) else None
            if d is not None:
                row.append(d)
        return row

    key = f'{r["tab"]}/{r["panel"]}/{r["name"]}'
    if key in out:                                   # two of a name in a panel (Construct Domain², Fillet): the second is "Name #2"
        key += " #2"
    out[key] = {"guid": r["guid"], "nick": r["nick"], "kind": r["kind"], "wave": r["status"], "desc": r["description"],
                "in": [port(p, i, True) for i, p in enumerate(r["inputs"])], "out": [port(p, i, False) for i, p in enumerate(r["outputs"])]}
    if r.get("variable_inputs"):
        out[key]["more"] = 1

text = ("/* motus · Nodes: Grasshopper's own ports (Rhino " + str(Rhino.RhinoApp.Version) + "), written by tests/gh_parity/make_ports.py. Not edited by hand.\n"
        "   \"Tab/Panel/Name\" -> { guid, nick, kind, wave, desc, in: [[nick, name, type, access, optional, default]], out: [[nick, name, type, access]] } */\n"
        "export const PORTS = " + json.dumps(out, ensure_ascii=False, separators=(",", ":")).replace('},"', '},\n"') + ";\n")
OUT.write_text(text, encoding="utf-8")
print(f"{len(out)} components, {len(text) // 1024} KB, {time.time() - T0:.0f} s")
print("types not known:", sorted(unknown))
print("problems:", bad[:20])
