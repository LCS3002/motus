"""Nodes (plans/node_editor/): what the page asks of the app. A saved pass as the page reads it
(groundtrack/graph.py), on the synthetic pass of test_live_pass_export; the page's files and routes."""
import base64
import re
import threading
import urllib.request
from http.server import ThreadingHTTPServer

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

    r = d["recording"]
    (c,) = r["cameras"]
    assert c["name"] == "cam 1" and c["rows"] == 3
    assert np.allclose(arr(c["t"], "<f4"), [0, 5 / 30, 9 / 30])
    assert np.allclose(arr(c["tilt"], "<f4"), -90) and np.allclose(arr(c["roll"], "<f4"), 0)     # R_wc = I: it looks straight up
    assert list(arr(c["phone"], np.uint8)) == [1, 1, 1] and list(arr(c["held"], np.uint8)) == [0, 0, 0]
    assert r["events"] == []

    k = d["tracks"]
    assert k["cameras"] == d["cameras"] and k["points"] == len(a1) + len(a2) and k["paths"] == 8
    S = arr(k["start"], "<u4")
    assert len(S) == 9 and S[-1] == k["points"] and list(np.diff(S)) == [20] * 8
    assert list(arr(k["cam"], np.uint8)) == [0] * 4 + [1] * 4
    assert sorted(k["classes"]) == ["car", "person"]
    o1 = np.array(_origin(sc)) - np.array(d["centre"])
    Q = arr(k["P"], "<f4").reshape(-1, 3)
    assert np.allclose(Q[0], [0.0 + o1[0], 10.0 + o1[1], 0.5 + o1[2]], atol=0.02)         # track 1 at frame 0, in the page's frame
    assert [c["clip"] for c in k["clips"]] == ["demo/v1", "demo2/v1"]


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
