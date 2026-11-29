"""Nodes (plans/node_editor/): what the page asks of the app. A saved pass as the page reads it
(groundtrack/graph.py), on the synthetic pass of test_live_pass_export; the page's files and routes."""
import base64
import json
import re
import threading
import urllib.error
import urllib.parse
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

import numpy as np

from groundtrack import graph
from groundtrack import desktop_links as links
from groundtrack.desktop import WEB, DesktopApp, make_desktop_handler
from test_live_pass_export import saved  # noqa: F401  (the fixture: two cameras, one pass)


def arr(s, dtype):
    return np.frombuffer(base64.b64decode(s), dtype)


def test_a_saved_pass_as_the_page_reads_it(saved):  # noqa: F811
    root, run, pid, _, _ = saved
    d = graph.pass_data(run, pid, root)
    n, m = d["points"], d["paths"]
    P, start = arr(d["P"], "<f4").reshape(-1, 3), arr(d["start"], "<u4")
    assert len(P) == n and len(start) == m + 1 and start[0] == 0 and start[-1] == n
    assert (np.diff(start) > 0).all()
    assert d["cameras"] == ["cam 1", "cam 2"] and d["site"] == "Demo" and d["id"] == pid
    assert np.abs(P[:, :2]).max() < 1000                       # a local frame around the drawing, not BNG
    for key, dtype in (("S", np.uint8), ("F", np.uint8), ("K", np.uint8), ("C", np.uint8), ("T", "<f4"), ("V", "<f4"), ("H", "<f4")):
        assert len(arr(d[key], dtype)) == n, key
    assert len(arr(d["len"], "<f4")) == m and len(arr(d["cam"], np.uint8)) == m
    assert set(arr(d["cam"], np.uint8)) == {0, 1}
    K = arr(d["K"], np.uint8)
    assert (K == d["kinds"].index("predicted")).sum() == 3     # the fixture's three predicted points
    assert ((arr(d["F"], np.uint8) & 1) == (K != 0)).all()     # the guess flag is the kind
    assert len(arr(d["ramp"], np.uint8)) == 768
    assert np.isfinite(P).all() and np.isfinite(arr(d["V"], "<f4")).all()
    assert d["aerial"] is None                                 # the synthetic package has no aerial: the lines alone
    assert [g["name"] for g in d["grounds"]] == d["cameras"] and all(len(g["offset"]) == 3 for g in d["grounds"])      # a ground a camera, as Live makes it
    assert all(g["terrain"] is None for g in d["grounds"])     # the synthetic packages have no terrain


def test_a_pass_carries_its_true_points_terrain_recording_and_tracks(saved):  # noqa: F811
    """The Source nodes' data (nodes/source.js): cam 1 drawn 1 m east of where the tracker put its points, cam 1's
    package with a 4 x 3 terrain rising east, the fixture's recording (3 rows of cam 1) and the packages' tracks."""
    import json

    from groundtrack import live_passes as lp
    from groundtrack.live_pass_export import _origin

    root, run, pid, (a1, a2), _ = saved
    f = lp._folder(run, pid) / "1.bin"
    b = bytearray(f.read_bytes())
    X = np.frombuffer(bytes(b[:12 * len(a1)]), "<f4").reshape(-1, 3).copy()
    X[:, 0] += 1
    b[:12 * len(a1)] = X.astype("<f4").tobytes()
    f.write_bytes(bytes(b))
    live = run / "live"
    sc = json.loads((live / "scene.json").read_text(encoding="utf-8"))
    sc["terrain"] = {"file": "terrain.f32", "nx": 4, "ny": 3, "x0": -2.0, "y1": 1.5, "cell": 1.0}
    (live / "scene.json").write_text(json.dumps(sc), encoding="utf-8")
    np.tile(np.arange(4, dtype="<f4"), 3).tofile(live / "terrain.f32")

    d = graph.pass_data(run, pid, root)
    n, cam = d["points"], arr(d["cam"], np.uint8)
    P, Pt, start = arr(d["P"], "<f4").reshape(-1, 3), arr(d["Pt"], "<f4").reshape(-1, 3), arr(d["start"], "<u4")
    assert Pt.shape == P.shape and len(arr(d["Vt"], "<f4")) == n
    one = np.repeat(cam, np.diff(start)) == d["cameras"].index("cam 1")
    assert one.any() and (~one).any()
    assert np.allclose(P[one, 0] - Pt[one, 0], 1, atol=1e-3) and np.allclose(P[one, 1:], Pt[one, 1:], atol=1e-3)
    assert np.allclose(P[~one], Pt[~one], atol=1e-3)            # cam 2 drawn where it was tracked
    assert np.allclose(arr(d["Vt"], "<f4"), 1.0)                # the package's own speed

    t = {g["name"]: g["terrain"] for g in d["grounds"]}
    assert t["cam 2"] is None and t["cam 1"]["nx"] == 4 and t["cam 1"]["ny"] == 3 and t["cam 1"]["step"] == 1.0
    off = next(g["offset"] for g in d["grounds"] if g["name"] == "cam 1")
    assert t["cam 1"]["x"] == round(-1.5 + off[0], 3) and t["cam 1"]["y"] == round(1.0 + off[1], 3)
    assert np.allclose(arr(t["cam 1"]["z"], "<f4").reshape(3, 4)[0], np.arange(4) + off[2])

    assert "recording" not in d and "tracks" not in d and d["has"] == {"tracks": True, "recording": True}      # loaded when a node asks
    r = graph.pass_more(run, pid, "recording", root)
    (c,) = r["cameras"]
    assert c["name"] == "cam 1" and c["rows"] == 3
    assert np.allclose(arr(c["t"], "<f4"), [0, 5 / 30, 9 / 30])
    assert np.allclose(arr(c["tilt"], "<f4"), -90) and np.allclose(arr(c["roll"], "<f4"), 0)     # R_wc = I: it looks straight up
    assert list(arr(c["phone"], np.uint8)) == [1, 1, 1] and list(arr(c["held"], np.uint8)) == [0, 0, 0]
    assert r["events"] == []

    k = graph.pass_more(run, pid, "tracks", root)
    assert k["cameras"] == d["cameras"] and k["points"] == len(a1) + len(a2) and k["paths"] == 8
    S = arr(k["start"], "<u4")
    assert len(S) == 9 and S[-1] == k["points"] and list(np.diff(S)) == [20] * 8
    assert list(arr(k["cam"], np.uint8)) == [0] * 4 + [1] * 4
    assert sorted(k["classes"]) == ["car", "person"]
    o1 = np.array(_origin(sc)) - np.array(d["centre"])
    Q = arr(k["P"], "<f4").reshape(-1, 3)
    assert np.allclose(Q[0], [0.0 + o1[0], 10.0 + o1[1], 0.5 + o1[2]], atol=0.02)         # track 1 at frame 0, in the page's frame
    assert [c["clip"] for c in k["clips"]] == ["demo/v1", "demo2/v1"]


def test_a_stacked_pass_names_its_layers_and_takes_each_ones_recording_from_the_pass_it_was_drawn_in(saved):  # noqa: F811
    """A pass whose camera entries were drawn in another pass ("from": <pass>:<camera>:<how>, as Stack and the final
    piece's rebuild write it): every path says its layer and that pass; the Recording gives a branch a layer, each one's
    rows from that pass, up to where its camera left it. Its own recording is not used then."""
    import json
    import shutil

    from groundtrack import live_passes as lp

    root, run, pid, _, _ = saved
    new = "20991231-235959"
    dst = lp._folder(run, pid).parent / new
    shutil.copytree(lp._folder(run, pid), dst)
    m = json.loads((dst / "pass.json").read_text(encoding="utf-8"))
    m["id"] = new
    m["cameras"][0]["from"] = f"{pid}:{m['cameras'][0].get('id')}:left@5"
    m["cameras"][1]["from"] = f"{pid}:{m['cameras'][1].get('id')}:end"
    (dst / "pass.json").write_text(json.dumps(m), encoding="utf-8")

    L = graph.pass_layers(m, new)
    assert [x["pass"] for x in L] == [pid, pid] and [x["left"] for x in L] == [5, None]
    assert L[0]["name"] == f"{graph.when(pid)} · cam 1" and len({x["name"] for x in L}) == 2
    d = graph.pass_data(run, new, root)
    assert d["layers"] == [x["name"] for x in L] and d["passes"] == [graph.when(pid)]
    lay, cam = arr(d["lay"], "<u2"), arr(d["cam"], np.uint8)
    assert len(lay) == d["paths"] and set(lay) == {0, 1} and set(arr(d["lpass"], "<u2")) == {0}
    assert all(d["layers"][k].endswith(d["cameras"][c]) for k, c in zip(lay, cam))      # a path's layer is its camera's

    r = graph.pass_more(run, new, "recording", root)
    assert [c["name"] for c in r["cameras"]] == d["layers"]
    one, two = r["cameras"]
    assert one["rows"] == 2 and np.allclose(arr(one["t"], "<f4"), [0, 5 / 30])          # cam 1 left at clock row 5
    assert two["rows"] == 0                                                               # cam 2 recorded nothing there

    plain = graph.pass_data(run, pid, root)                                              # a pass of its own: a layer a camera
    assert plain["layers"] == ["cam 1", "cam 2"] and plain["passes"] == [graph.when(pid)]
    assert [c["name"] for c in graph.pass_more(run, pid, "recording", root)["cameras"]] == ["cam 1"]


def test_what_a_node_loads_later_comes_by_its_own_route(saved):  # noqa: F811
    """pass_more: a pass as a Collage's layer is its drawn paths in its own frame, and where that frame is; the
    route serves tracks, recording and layer (the open pass's kept with it), and nothing else."""
    import json

    root, run, pid, _, _ = saved
    d = graph.pass_data(run, pid, root)
    ly = graph.pass_more(run, pid, "layer", root)
    assert ly["id"] == pid and ly["when"] == d["when"] and ly["centre"] == d["centre"] and ly["cameras"] == d["cameras"]
    assert ly["P"] == d["P"] and ly["start"] == d["start"] and ly["points"] == d["points"] and ly["paths"] == d["paths"]
    assert "aerial" not in ly and "Pt" not in ly and "grounds" not in ly           # the paths alone
    for bad in ("frames", "../pass.json"):
        try:
            graph.pass_more(run, pid, bad, root)
            raise AssertionError(bad)
        except ValueError:
            pass
    app = DesktopApp(root, links.Settings(root / "desktop.json"))
    srv = ThreadingHTTPServer(("127.0.0.1", 0), None)
    port = srv.server_address[1]
    srv.RequestHandlerClass = make_desktop_handler(app, port)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        get = lambda p: json.loads(urllib.request.urlopen(f"http://127.0.0.1:{port}{p}", timeout=30).read())  # noqa: E731
        q = f"run={urllib.parse.quote(str(run))}&id={pid}"
        page = get("/api/graph/pass?" + q)
        assert "tracks" not in page and page["has"]["tracks"] is True
        assert get("/api/graph/pass/more?" + q + "&what=tracks")["points"] > 0
        assert get("/api/graph/pass/more?" + q + "&what=recording")["cameras"][0]["rows"] == 3
        assert get("/api/graph/pass/more?" + q + "&what=layer")["P"] == page["P"]
        try:
            get("/api/graph/pass/more?" + q + "&what=video")
            raise AssertionError("served")
        except urllib.error.HTTPError as e:
            assert e.code == 400
    finally:
        srv.shutdown()


def test_the_passes_list_is_kept_until_a_pass_changes(saved, monkeypatch):  # noqa: F811
    """Reading the sites' files is most of a passes list's cost: it is kept; a pass saved since is in the next one."""
    from groundtrack import live_passes as lp
    from groundtrack import live_site

    root, run, pid, _, _ = saved
    (root / "sites" / "demo.yaml").write_text("site: demo\noutput_dir: ../runs\n", encoding="utf-8")       # its runs where the fixture made them
    sc = run / "live" / "scene.json"
    sc.write_text(json.dumps({**json.loads(sc.read_text(encoding="utf-8")), "camera": {"C": [0.0, 0.0, 1.6]}}), encoding="utf-8")      # a camera of the site
    app = DesktopApp(root, links.Settings(root / "desktop.json"))
    first = app.graph_passes("demo")
    assert [p["id"] for p in first["passes"]] == [pid]
    calls = []
    real = live_site.site_list
    monkeypatch.setattr(live_site, "site_list", lambda c: calls.append(1) or real(c))
    assert app.graph_passes("demo") == first and not calls                       # the sites are not read again
    m = lp.read_pass(run, pid)
    folder = lp._folder(run, pid)
    other = folder.with_name("20991231-235959")
    other.mkdir()
    (other / "pass.json").write_text(json.dumps({**m, "id": other.name}), encoding="utf-8")
    again = app.graph_passes("demo")
    assert other.name in [p["id"] for p in again["passes"]] and not calls


def test_a_folders_pictures_but_not_a_runs(tmp_path):
    from PIL import Image

    pics = tmp_path / "refs"
    pics.mkdir()
    for name in ("b.png", "a.jpg", "c.txt"):
        (Image.new("RGB", (4, 4)).save(pics / name) if name.endswith(("png", "jpg")) else (pics / name).write_text("x"))
    got = graph.picture_list(tmp_path, pics)
    assert [Path(p).name for p in got["pictures"]] == ["a.jpg", "b.png"] and got["more"] == 0
    run = tmp_path / "runs" / "demo" / "v1"
    (run / "live").mkdir(parents=True)
    (run / "live" / "scene.json").write_text("{}")
    (run / "overlay").mkdir()
    for folder in (run, run / "overlay", run / "live"):
        try:
            graph.picture_list(tmp_path, folder)
            raise AssertionError(folder)
        except PermissionError:
            pass


def test_pass_ids_read_as_dates():
    assert graph.when("20261117-214606") == "17 Nov 21:46"
    assert graph.when("odd") == "odd"
    rows = graph.pass_index([{"id": "20261104-191635", "run": "r", "cameras": ["a"], "duration_s": 5.5}])
    assert rows == [{"id": "20261104-191635", "run": "r", "when": "4 Nov 19:16", "cameras": ["a"], "duration": 5.5}]


def test_the_page_and_its_files_are_served(tmp_path):
    html = (WEB / "graph" / "nodes.html").read_text(encoding="utf-8")
    for name in re.findall(r'"/static/([^"]+)"', html) + [f"graph/ui/{f}.js" for f in ("catalogue", "motion", "graph", "view", "canvas", "app")]:
        if not name.endswith("/"):
            assert (WEB / name).is_file(), name
    app = DesktopApp(tmp_path, links.Settings(tmp_path / "desktop.json"))
    srv = ThreadingHTTPServer(("127.0.0.1", 0), None)
    port = srv.server_address[1]
    srv.RequestHandlerClass = make_desktop_handler(app, port)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        get = lambda p: urllib.request.urlopen(f"http://127.0.0.1:{port}{p}", timeout=10).read()  # noqa: E731
        assert b"motus \xc2\xb7 Nodes" in get("/nodes")
        assert b"window.Graph" in get("/static/graph/ui/graph.js")
        assert b"class Solver" in get("/static/graph/core/solver.js")          # the engine the page solves with
        assert b"motus.pass" in get("/static/graph/nodes/motus.js")
        assert b"lineMaterial" in get("/static/graph/ui/engine.js") and b"class Segs" in get("/static/live/lines.js")      # the view draws with Live's parts
        assert get("/api/graph/passes") == b'{"site": "", "passes": []}'      # a project without sites: no passes, no error
    finally:
        srv.shutdown()


def test_the_view_takes_its_cameras_cause_and_bird_colours_from_live():
    """view.js asks Live's own modules for them (scene.js makeCameras and VIOLET, tracks.js BEIGE); what it holds
    until they are in is the same, and Live still gives them out."""
    from groundtrack import colors

    view = (WEB / "graph" / "ui" / "view.js").read_text(encoding="utf-8")
    scene = (WEB / "live" / "scene.js").read_text(encoding="utf-8")
    tracks = (WEB / "live" / "tracks.js").read_text(encoding="utf-8")
    assert "export function makeCameras(" in scene and "export const VIOLET = 0x9b82d9;" in scene
    assert "export const BEIGE = [226 / 255, 206 / 255, 168 / 255];" in tracks and colors.BEIGE == (226, 206, 168)
    assert "BEIGE = [226 / 255, 206 / 255, 168 / 255], VIOLET = [0x9b / 255, 0x82 / 255, 0xd9 / 255]" in view
    for name in ("../../live/scene.js", "../../live/tracks.js", "makeCameras(", "t.BEIGE", "s.VIOLET"):
        assert name in view, name
    assert "f39200" not in view.lower()                         # the lacuna's orange is not the view's
