"""Nodes: definitions as files (groundtrack/graph.py, the app's routes). runs/_graphs/<name>/definition.json and
nowhere else; a definition holds nodes, wires, values and layout, never tracks. Everything in tmp_path."""
import json
import threading
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer

import pytest

from groundtrack import desktop_links as links
from groundtrack import graph
from groundtrack.desktop import WEB, DesktopApp, make_desktop_handler


def definition(**more):
    d = {"format": "motus-graph", "version": 1, "name": "", "site": "Demo",
         "pass": {"id": "20261104-191635", "when": "4 Nov 19:16", "run": "demo/v1"},
         "nodes": [{"id": "n1", "type": "motus/Source/Pass", "pos": [-54, 60], "preview": False, "inputs": {}, "params": {}},
                   {"id": "n2", "type": "Params/Input/Number Slider", "pos": [40.5, 222], "name": "Longer than",
                    "inputs": {}, "params": {"value": 12, "min": 0, "max": 40, "dec": 1}},
                   {"id": "n3", "type": "motus/Data/Filter", "pos": [252, 96], "preview": True,
                    "inputs": {"K": {"value": 0, "expr": "length > x"}}, "params": {}}],
         "wires": [{"from": ["n1", "D"], "to": ["n3", "C"], "id": 4}, {"from": ["n2", "#0"], "to": ["n3", "K"], "id": 5}],
         "groups": [{"id": 6, "name": "Group", "nodes": ["n2", "n3"]}],
         "canvas": {"pan": [10, 20], "zoom": 1.25, "auto": False}, "view": {}}
    d.update(more)
    return d


def test_a_definition_is_written_read_listed_and_renamed(tmp_path):
    r = graph.definition_save(tmp_path, "Walls by speed", definition())
    f = tmp_path / "runs" / "_graphs" / "Walls by speed" / "definition.json"
    assert r["name"] == "Walls by speed" and r["nodes"] == 3 and f.is_file() and r["path"] == str(f)
    d = json.loads(f.read_text(encoding="utf-8"))
    assert d == definition(name="Walls by speed")                 # what went in, under its name
    got = graph.definition_load(tmp_path, "Walls by speed")
    assert got["definition"] == d and got["name"] == "Walls by speed" and got["saved"]
    # a second of that name is not written over unless asked
    assert graph.definition_save(tmp_path, "Walls by speed", definition(site="Other")) == {"exists": True, "name": "Walls by speed"}
    assert json.loads(f.read_text(encoding="utf-8"))["site"] == "Demo"
    assert graph.definition_save(tmp_path, "Walls by speed", definition(site="Other"), replace=True)["name"] == "Walls by speed"
    assert json.loads(f.read_text(encoding="utf-8"))["site"] == "Other"
    graph.definition_save(tmp_path, "Second", definition())
    rows = graph.definition_list(tmp_path)
    assert {r["name"] for r in rows} == {"Walls by speed", "Second"}
    assert rows[0]["nodes"] == 3 and rows[0]["wires"] == 2 and rows[0]["pass"] == "4 Nov 19:16"
    # renamed: the folder, and the name in the file; not onto another one
    (f.parent / "out").mkdir()                                     # what it rendered goes with it
    assert graph.definition_rename(tmp_path, "Walls by speed", "Second") == {"exists": True, "name": "Second"}
    assert graph.definition_rename(tmp_path, "Walls by speed", "Walls")["name"] == "Walls"
    g = tmp_path / "runs" / "_graphs" / "Walls"
    assert not f.exists() and (g / "out").is_dir() and json.loads((g / "definition.json").read_text(encoding="utf-8"))["name"] == "Walls"
    assert graph.definition_rename(tmp_path, "Walls", "walls")["name"] == "walls"      # only the case: one folder on Windows
    assert json.loads((tmp_path / "runs" / "_graphs" / "walls" / "definition.json").read_text(encoding="utf-8"))["name"] == "walls"
    assert sorted(p.name for p in (tmp_path / "runs" / "_graphs").iterdir()) == ["Second", "walls"]
    with pytest.raises(FileNotFoundError):
        graph.definition_load(tmp_path, "Gone")
    with pytest.raises(FileNotFoundError):
        graph.definition_rename(tmp_path, "Gone", "Else")
    assert graph.definition_list(tmp_path / "nowhere") == []


def test_a_name_is_a_folder_name_inside_runs_graphs(tmp_path):
    assert graph.clean_name("  Walls / by: speed?  ") == "Walls by speed"
    assert graph.clean_name("..\\..\\sites\\x") == "sitesx"
    assert graph.clean_name("a" * 200) == "a" * 60
    assert graph.clean_name("Höhe (2)") == "Höhe (2)"
    assert graph.clean_name("v1.2.") == "v1.2"
    for bad in ("", "   ", "..", "/", "\\", "CON", "nul.txt", "com1", None, "???"):
        with pytest.raises(ValueError):
            graph.clean_name(bad)
    base = (tmp_path / "runs" / "_graphs").resolve()
    for name in ("../../evil", "..\\evil", "C:\\Windows\\x", "/etc/x", "a/../../b", "x\x00y"):
        f = graph.definition_file(tmp_path, name)
        assert f.parent.parent == base and f.name == "definition.json", name
    graph.definition_save(tmp_path, "../../../outside", definition())
    assert [p.name for p in (tmp_path / "runs" / "_graphs").iterdir()] == ["outside"]
    assert [p.name for p in tmp_path.iterdir()] == ["runs"]        # nothing beside runs/, nothing above


def test_only_what_a_definition_is_made_of_is_written(tmp_path):
    d = definition()
    d["tracks"] = [[1.0, 2.0, 3.0]] * 500                          # not a definition's key: not written
    d["nodes"][0]["P"] = [0.5] * 3000
    d["nodes"][0]["inputs"]["P"] = {"value": [0.1] * 3000, "points": [[1, 2, 3]] * 100}      # a column of numbers is no value
    d["nodes"][1]["params"]["people"] = {"name": "x"}
    d["nodes"][2]["inputs"]["K"]["value"] = [1, 2, 3]              # a point, a short list: kept
    d["nodes"].append({"id": "n1", "type": "twice", "pos": [0, 0]})
    d["nodes"].append({"type": "no id"})
    d["wires"].append({"from": ["n1", "D"], "to": ["gone", "C"]})
    d["wires"].append({"from": ["n1", "D", "x"], "to": ["n3", "C"]})
    d["groups"].append({"name": "g", "nodes": ["gone", "n1"], "data": [1] * 99})
    d["canvas"] = {"pan": [1e12, "x"], "zoom": -3, "image": "data:..."}
    d["pass"]["people"] = 12
    d["view"] = {"frames": [1, 2, 3]}
    c = graph.clean_definition(d, "x")
    assert set(c) == {"format", "version", "name", "site", "pass", "nodes", "wires", "groups", "canvas", "view"}
    assert [n["id"] for n in c["nodes"]] == ["n1", "n2", "n3"] and all(set(n) <= {"id", "type", "pos", "name", "preview", "enabled", "inputs", "params"} for n in c["nodes"])
    assert c["nodes"][0]["inputs"] == {"P": {}} and c["nodes"][1]["params"] == {"value": 12, "min": 0, "max": 40, "dec": 1}
    assert c["nodes"][2]["inputs"]["K"] == {"value": [1, 2, 3], "expr": "length > x"}
    assert len(c["wires"]) == 2 and c["groups"][1] == {"name": "g", "nodes": ["n1"]}
    assert c["canvas"] == {"pan": [0, 0], "zoom": 1} and c["pass"] == {"id": "20261104-191635", "when": "4 Nov 19:16", "run": "demo/v1"} and c["view"] == {}
    assert len(json.dumps(c)) < 1500
    for bad in (None, [], {"format": "other"}, {"format": "motus-graph", "version": 2}, "text"):
        with pytest.raises(ValueError):
            graph.clean_definition(bad)
    with pytest.raises(ValueError):
        graph.clean_definition(definition(nodes=[{"id": f"n{i}", "type": "t"} for i in range(5001)]))
    with pytest.raises(ValueError):
        graph.definition_save(tmp_path, "x", {"nodes": []})
    assert not (tmp_path / "runs").exists()                        # a refusal writes nothing, not even the folder


def test_the_definition_routes(tmp_path):
    for name in ("core/worker.js", "core/carry.js", "core/doc.js", "ui/engine_core.js"):
        assert (WEB / "graph" / name).is_file(), name
    html = (WEB / "graph" / "nodes.html").read_text(encoding="utf-8")
    assert all(f'id="{i}"' in html for i in ("stFile", "stName", "stNew", "stOpen", "stSave"))
    app = DesktopApp(tmp_path, links.Settings(tmp_path / "desktop.json"))
    srv = ThreadingHTTPServer(("127.0.0.1", 0), None)
    port = srv.server_address[1]
    srv.RequestHandlerClass = make_desktop_handler(app, port)
    threading.Thread(target=srv.serve_forever, daemon=True).start()

    def call(path, body=None, header=True):
        req = urllib.request.Request(f"http://127.0.0.1:{port}{path}", data=None if body is None else json.dumps(body).encode(),
                                     headers={"Content-Type": "application/json", **({"X-Groundtrack": "1"} if header else {})})
        try:
            with urllib.request.urlopen(req, timeout=10) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            raw = e.read()
            return e.code, json.loads(raw) if raw[:1] == b"{" else raw

    try:
        assert call("/api/graph/definitions") == (200, {"definitions": []})
        code, r = call("/api/graph/definition/save", {"name": "First try", "definition": definition()})
        assert code == 200 and r["name"] == "First try" and (tmp_path / "runs" / "_graphs" / "First try" / "definition.json").is_file()
        assert call("/api/graph/definition/save", {"name": "First try", "definition": definition()})[1] == {"exists": True, "name": "First try"}
        assert call("/api/graph/definition/save", {"name": "First try", "definition": definition(site="B"), "replace": True})[0] == 200
        code, r = call("/api/graph/definition?name=First%20try")
        assert code == 200 and r["definition"]["site"] == "B" and r["definition"]["nodes"][1]["name"] == "Longer than"
        code, r = call("/api/graph/definitions")
        assert [d["name"] for d in r["definitions"]] == ["First try"] and r["definitions"][0]["nodes"] == 3
        assert call("/api/graph/definition/rename", {"name": "First try", "to": "Second"})[1]["name"] == "Second"
        assert call("/api/graph/definition?name=First%20try")[0] == 404
        assert call("/api/graph/definition?name=..")[0] == 400 and call("/api/graph/definition")[0] == 400
        assert call("/api/graph/definition/save", {"name": "", "definition": definition()})[0] == 400
        assert call("/api/graph/definition/save", {"name": "x", "definition": {"format": "no"}})[0] == 400
        assert call("/api/graph/definition/save", {"name": "y", "definition": definition()}, header=False)[0] == 403      # not from another site's form
        assert call("/api/graph/definition/rename", {"name": "Gone", "to": "z"})[0] == 400
        assert get_worker(port)
        assert sorted(p.name for p in (tmp_path / "runs" / "_graphs").iterdir()) == ["Second"]
    finally:
        srv.shutdown()


def get_worker(port):
    """The solver's worker and what it loads are served as scripts (a module worker needs the JavaScript type)."""
    for path in ("/static/graph/core/worker.js", "/static/graph/core/carry.js", "/static/graph/ui/engine_core.js"):
        with urllib.request.urlopen(f"http://127.0.0.1:{port}{path}", timeout=10) as r:
            assert "javascript" in r.headers["Content-Type"], path
    return True


# --------------------------------------------------------------------------- what comes out (07)
def png(w=64, h=36, v=40):
    import io

    from PIL import Image

    b = io.BytesIO()
    Image.new("RGB", (w, h), (v, v, v)).save(b, "PNG")
    return b.getvalue()


def test_a_still_and_the_canvas_are_written_in_the_out_folder_only(tmp_path):
    base = tmp_path / "runs" / "_graphs"
    r = graph.out_image(tmp_path, "First try", png())
    f = base / "First try" / "out" / r["file"].split("/")[-1]
    assert f.is_file() and f.name.startswith("still_") and f.suffix == ".png" and r["file"].startswith("runs/_graphs/First try/out/")
    r2 = graph.out_image(tmp_path, "First try", png())                       # the same second: another name, nothing replaced
    assert r2["file"] != r["file"] and len(list(f.parent.glob("still_*.png"))) == 2
    assert graph.out_image(tmp_path, "First try", png(), "canvas")["file"].split("/")[-1].startswith("canvas_")
    assert graph.out_image(tmp_path, "", png())["file"].startswith("runs/_graphs/Untitled/out/")      # not named yet
    r = graph.out_image(tmp_path, "../../up", png())                          # a path is no name: its letters only
    assert r["file"].startswith("runs/_graphs/up/out/")
    for bad in ("..", "con", "/"):
        with pytest.raises(ValueError):
            graph.out_image(tmp_path, bad, png())
    with pytest.raises(ValueError):
        graph.out_image(tmp_path, "x", b"<svg/>")                             # PNG only
    with pytest.raises(ValueError):
        graph.out_image(tmp_path, "x", png(), "../other")
    assert not (base / "x").exists() or not list((base / "x" / "out").iterdir())
    assert all(base.resolve() in p.resolve().parents for p in tmp_path.rglob("*.png"))


def test_a_video_is_frames_then_an_mp4_or_the_frames_kept(tmp_path, monkeypatch):
    import shutil

    out = tmp_path / "runs" / "_graphs" / "Film" / "out"
    for bad in ("", "..", "20260101-000000", "x/../y"):                       # no such video: nothing is written
        with pytest.raises(ValueError):
            graph.video_frame(tmp_path, "Film", bad, 0, png())
    t = graph.video_begin(tmp_path, "Film")["token"]
    for i in range(5):
        graph.video_frame(tmp_path, "Film", t, i, png(v=40 * i))
    with pytest.raises(ValueError):
        graph.video_frame(tmp_path, "Film", t, -1, png())
    with pytest.raises(ValueError):
        graph.video_frame(tmp_path, "Film", t, 2, b"no picture")
    assert sorted(p.name for p in (out / f"video_{t}").iterdir()) == [f"{i:06d}.png" for i in range(5)]
    if shutil.which("ffmpeg"):
        r = graph.video_end(tmp_path, "Film", t, 25)
        assert r["video"] and r["frames"] == 5 and (out / f"video_{t}.mp4").stat().st_size > 0 and not (out / f"video_{t}").exists()
    t2 = graph.video_begin(tmp_path, "Film")["token"]                         # stopped: the frames go
    assert t2 != t
    graph.video_frame(tmp_path, "Film", t2, 0, png())
    assert graph.video_end(tmp_path, "Film", t2, cancel=True) == {"cancelled": True} and not (out / f"video_{t2}").exists()
    monkeypatch.setattr(graph.shutil, "which", lambda name: None)             # no ffmpeg: the frames stay as PNG
    t3 = graph.video_begin(tmp_path, "Film")
    assert t3["ffmpeg"] is False
    graph.video_frame(tmp_path, "Film", t3["token"], 0, png())
    r = graph.video_end(tmp_path, "Film", t3["token"])
    assert r["video"] is False and r["frames"] == 1 and (out / f"video_{t3['token']}" / "000000.png").is_file()


def test_the_out_routes(tmp_path):
    html = (WEB / "graph" / "nodes.html").read_text(encoding="utf-8")
    assert all(f'id="{i}"' in html for i in ("stStill", "stVideo", "stCanvas"))
    app = DesktopApp(tmp_path, links.Settings(tmp_path / "desktop.json"))
    srv = ThreadingHTTPServer(("127.0.0.1", 0), None)
    port = srv.server_address[1]
    srv.RequestHandlerClass = make_desktop_handler(app, port)
    threading.Thread(target=srv.serve_forever, daemon=True).start()

    def call(path, data, header=True):
        raw = data if isinstance(data, bytes) else json.dumps(data).encode()
        req = urllib.request.Request(f"http://127.0.0.1:{port}{path}", data=raw, headers={"X-Groundtrack": "1"} if header else {})
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            raw = e.read()
            return e.code, json.loads(raw) if raw[:1] == b"{" else raw

    try:
        code, r = call("/api/graph/out/image?name=A%20b&kind=still", png())
        assert code == 200 and (tmp_path / r["file"]).is_file() and r["file"].startswith("runs/_graphs/A b/out/still_")
        assert call("/api/graph/out/image?name=A%20b&kind=canvas", png())[1]["file"].startswith("runs/_graphs/A b/out/canvas_")
        assert call("/api/graph/out/image?name=A%20b", b"GIF89a")[0] == 400
        assert call("/api/graph/out/image?name=..", png())[0] == 400
        assert call("/api/graph/out/image?name=A%20b", png(), header=False)[0] == 403
        code, v = call("/api/graph/out/video/begin", {"name": "A b"})
        assert code == 200
        assert call(f"/api/graph/out/frame?name=A%20b&token={v['token']}&frame=0", png())[1] == {"frame": 0}
        assert call("/api/graph/out/frame?name=A%20b&token=..&frame=0", png())[0] == 400
        assert call("/api/graph/out/video/end", {"name": "A b", "token": v["token"], "cancel": True})[1] == {"cancelled": True}
        assert sorted(p.name for p in (tmp_path / "runs" / "_graphs").iterdir()) == ["A b"]
        assert all(p.suffix == ".png" for p in (tmp_path / "runs" / "_graphs" / "A b" / "out").iterdir())
        code, r = call("/api/graph/out/bake", baked(name="A b"))             # geometry as files, the same folder
        assert code == 200 and r["file"].startswith("runs/_graphs/A b/out/bake_") and (tmp_path / r["file"] / "Walk.3dm").is_file()
        assert call("/api/graph/out/bake", {"name": "A b"})[0] == 400       # nothing to bake
        assert call("/api/graph/out/bake", baked(name=".."))[0] == 400
        assert call("/api/graph/out/bake", baked(name="A b"), header=False)[0] == 403
        assert sorted(p.name for p in (tmp_path / "runs" / "_graphs").iterdir()) == ["A b"]
    finally:
        srv.shutdown()


def b64(a, dtype):
    import base64

    import numpy as np

    return base64.b64encode(np.asarray(a, dtype).tobytes()).decode()


def baked(**more):
    """Two paths (4 and 3 points) with speed, time and a datum of their own, one coloured triangle, two loose points."""
    P = [[0, 0, 0], [1, 0, 0], [2, 0, 0], [3, 0, 1], [0, 5, 0], [0, 6, 0], [0, 7, 0]]
    d = {"name": "Bakes", "label": "Walk", "centre": [530000, 180000, 12],
         "paths": [{"P": b64(P, "<f4"), "start": b64([0, 4, 7], "<u4"),
                    "point": {"speed": {"v": b64([1, 1, 2, 2, 3, 3, 3], "<f4")}, "time": {"v": b64([0, 1, 2, 3, 0, 1, 2], "<f4")},
                              "kind": {"v": b64([0, 0, 1, 0, 0, 0, 0], "<f4"), "names": ["solid", "predicted"]},
                              "height": {"v": b64([0, .5, 1, 1.5, 0, 0, 0], "<f4")}},
                    "path": {"camera": {"v": b64([0, 1], "<f4"), "names": ["North", "South"]}}}],
         "meshes": [{"P": b64([[0, 0, 0], [4, 0, 0], [0, 4, 2]], "<f4"), "tri": b64([0, 1, 2], "<u4"), "colour": b64([255, 0, 0, 0, 255, 0, 0, 0, 255], "u1")}],
         "points": [b64([[1, 1, 1], [2, 2, 2]], "<f4")]}
    d.update(more)
    return d


def test_a_bake_is_a_3dm_and_houdini_files_in_the_out_folder(tmp_path):
    import csv

    import rhino3dm as r3

    r = graph.bake(tmp_path, "Bakes", baked())
    d = tmp_path / r["file"]
    assert r["file"].startswith("runs/_graphs/Bakes/out/bake_") and (r["paths"], r["path_points"], r["meshes"], r["points"]) == (2, 7, 1, 2)
    assert sorted(p.relative_to(d).as_posix() for p in d.rglob("*") if p.is_file()) == [
        "Walk.3dm", "houdini/Walk_mesh_1.ply", "houdini/Walk_points.ply", "houdini/houdini_import.py", "houdini/points.csv", "meta.json"]
    m = r3.File3dm.Read(str(d / "Walk.3dm"))                                  # read back with the library that wrote it
    layers = {la.Index: la.Name for la in m.Layers}
    tracks = [o for o in m.Objects if layers[o.Attributes.LayerIndex].startswith("tracks_")]
    assert sorted(o.Geometry.PointCount for o in tracks) == [3, 4]            # the paths, with their points
    four = next(o for o in tracks if o.Geometry.PointCount == 4)
    assert four.Attributes.GetUserString("mean_speed") == "1.5"              # their data on the curve
    p = four.Geometry.Point(3)
    assert (round(p.X, 3), round(p.Y, 3), round(p.Z, 3)) == (3, 0, 1)         # metres from the centre, which the top layer says
    top = next(la for la in m.Layers if la.Name == "groundtrack")
    assert float(top.GetUserString("origin_E")) == 530000 and {"North", "South", "meshes", "point cloud"} <= set(layers.values())
    mesh = next(o.Geometry for o in m.Objects if layers[o.Attributes.LayerIndex] == "meshes")
    assert (len(mesh.Vertices), len(mesh.Faces), len(mesh.VertexColors)) == (3, 1, 3)
    rows = list(csv.DictReader((d / "houdini" / "points.csv").open(newline="")))          # every datum a column, at every point
    assert len(rows) == 7 and rows[3]["x"] == "530003.0" and rows[3]["z"] == "13.0" and rows[3]["height"] == "1.5"
    assert [x["predicted"] for x in rows[:4]] == ["False", "False", "True", "False"] and rows[4]["camera"] == "South"
    assert {x["track_id"] for x in rows} == {"1", "2"} and rows[1]["time_s"] == "1.0" and rows[1]["speed"] == "1.0"
    assert "points.csv" in (d / "houdini" / "houdini_import.py").read_text(encoding="utf-8")
    ply = (d / "houdini" / "Walk_mesh_1.ply").read_bytes()
    assert ply.startswith(b"ply\n") and b"element vertex 3\n" in ply and b"element face 1\n" in ply
    assert len(ply.partition(b"end_header\n")[2]) == 3 * 15 + 13             # Y up: the third vertex (0, 4, 2) is (0, 2, -4)
    import numpy as np
    assert np.frombuffer(ply.partition(b"end_header\n")[2][30:42], "<f4").tolist() == [0, 2, -4]


def test_a_bake_is_refused_outside_the_out_folder_and_when_it_is_not_geometry(tmp_path):
    base = tmp_path / "runs" / "_graphs"
    r = graph.bake(tmp_path, "../../up", baked(label="../..\\evil:con"))      # a path is no name: its letters only
    assert r["file"].startswith("runs/_graphs/up/out/bake_") and (tmp_path / r["file"] / "evilcon.3dm").is_file()
    assert (tmp_path / graph.bake(tmp_path, "up", baked(label="con"))["file"] / "bake.3dm").is_file()
    for bad in (baked(paths=[], meshes=[], points=[]), baked(paths=[{"P": "!!", "start": "x"}]), baked(paths=[{"P": b64([[0, 0, 0]], "<f4"), "start": b64([0, 9], "<u4")}]),
                baked(paths="no", meshes=[], points=[]), {"label": "x"}):
        with pytest.raises(ValueError):
            graph.bake(tmp_path, "Refused", bad)
    with pytest.raises(ValueError):
        graph.bake(tmp_path, "..", baked())
    assert not (base / "Refused" / "out").exists() or not list((base / "Refused" / "out").iterdir())
    assert all(base.resolve() in p.resolve().parents for p in tmp_path.rglob("*") if p.is_file())


def test_a_video_left_half_made_goes_at_the_next_one(tmp_path, monkeypatch):
    out = tmp_path / "runs" / "_graphs" / "Film" / "out"
    monkeypatch.setattr(graph.shutil, "which", lambda name: None)             # no ffmpeg: frames kept are a result
    kept = graph.video_begin(tmp_path, "Film")["token"]
    graph.video_frame(tmp_path, "Film", kept, 0, png())
    graph.video_end(tmp_path, "Film", kept)
    left = graph.video_begin(tmp_path, "Film")["token"]                       # the page closes here
    graph.video_frame(tmp_path, "Film", left, 0, png())
    other = graph.video_begin(tmp_path, "Other")["token"]                     # another definition's: not touched
    new = graph.video_begin(tmp_path, "Film")["token"]
    assert sorted(p.name for p in out.iterdir()) == sorted([f"video_{kept}", f"video_{new}", f"video_{new}.making"])
    assert (out.parent.parent / "Other" / "out" / f"video_{other}").is_dir()
    assert graph.video_end(tmp_path, "Film", new, cancel=True) == {"cancelled": True}
    assert [p.name for p in out.iterdir()] == [f"video_{kept}"]
