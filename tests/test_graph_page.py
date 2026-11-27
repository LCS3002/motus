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
