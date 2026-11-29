"""live_context: the site's built context as 3D lines (29 Nov 2026, the user: Trafalgar Square's real context in the 3D,
optional: the height lines, this or nothing). Made-up OpenStreetMap elements and LiDAR models, no network."""
import json
from pathlib import Path

import numpy as np
import pytest

pytest.importorskip("rasterio")
pytest.importorskip("matplotlib")

from groundtrack.live_context import KINDS, _bng_to_lonlat, build_lines, write_context  # noqa: E402
from groundtrack.terrain import Terrain  # noqa: E402

E0, N0 = 530000.0, 180400.0
ROOT = Path(__file__).resolve().parents[1]


def models():
    """Ground 10 m everywhere; the surface 30 m over the building (E0+10..+30, N0+10..+30), 22 m (a crown) at the tree."""
    z = np.full((100, 100), 10.0)
    dsm = z.copy()
    dsm[100 - 30:100 - 10, 10:30] = 30.0                  # rows from the top (N0 + 100)
    dsm[100 - 52:100 - 49, 49:52] = 22.0                  # around (E0 + 50.5, N0 + 50.5)
    return Terrain(z=z, left=E0, top=N0 + 100, res=1.0), Terrain(z=dsm, left=E0, top=N0 + 100, res=1.0)


def way(i, pts, tags):
    lon, lat = _bng_to_lonlat([E0 + x for x, _ in pts], [N0 + y for _, y in pts])
    return {"type": "way", "id": i, "tags": tags, "geometry": [{"lon": a, "lat": b} for a, b in zip(lon, lat)]}


def node(i, x, y, tags):
    lon, lat = _bng_to_lonlat([E0 + x], [N0 + y])
    return {"type": "node", "id": i, "lon": lon[0], "lat": lat[0], "tags": tags}


def square(x0, y0, x1, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1), (x0, y0)]


def osm():
    return {"elements": [
        way(1, square(10, 10, 30, 30), {"building": "yes"}),                          # the LiDAR: 20 m tall
        way(2, square(60, 10, 62, 12), {"building:part": "yes", "height": "51.6", "min_height": "46"}),   # a statue up a column
        way(3, square(70, 70, 80, 80), {"building": "yes", "building:levels": "4"}),  # no LiDAR above the ground: flat there
        way(4, [(5, 50), (40, 50)], {"barrier": "kerb"}),
        way(5, [(5, 60), (40, 60)], {"highway": "footway"}),                          # a centre line: not drawn
        way(6, [(5, 70), (40, 70)], {"highway": "primary"}),                          # nor a road's
        node(7, 50.5, 50.5, {"natural": "tree"}),
        node(8, 90, 90, {"natural": "tree"}),                                         # no crown in the LiDAR: left out
    ]}


def test_lines_stand_at_the_lidar_heights():
    dtm, dsm = models()
    S, K, counts = build_lines(osm(), dtm, dsm, log=lambda s: None)
    assert S.shape[1:] == (2, 3) and len(S) == len(K) and S.dtype == np.float64      # BNG: full precision until a package's frame
    roof = S[K == KINDS["roof"]]
    # the building: its roof at the LiDAR's 30 m, four uprights from the ground (10 m) to it, its outline on the ground
    near_b = (roof[:, :, 0] < E0 + 40).all(1)
    assert np.allclose(roof[near_b][:, :, 2], 30.0, atol=0.01)
    up = S[K == KINDS["upright"]]
    b_up = up[(up[:, 0, 0] < E0 + 40)]
    assert len(b_up) == 4 and np.allclose(b_up[:, 0, 2], 10.05, atol=0.01) and np.allclose(b_up[:, 1, 2], 30.0, atol=0.01)
    # the statue: from 46 m up its column to its mapped 51.6 m (the LiDAR missed it), nothing of it on the ground
    s_up = up[(up[:, 0, 0] > E0 + 55) & (up[:, 0, 0] < E0 + 65)]
    assert len(s_up) == 4 and np.allclose(s_up[:, 0, 2], 10 + 46, atol=0.01) and np.allclose(s_up[:, 1, 2], 10 + 51.6, atol=0.01)
    ground = S[K == KINDS["ground"]]
    assert not ((ground[:, :, 0] > E0 + 55) & (ground[:, :, 0] < E0 + 65)).any()
    # the kerb on the ground, every metre; the footway's and the road's centre lines not drawn
    edge = S[K == KINDS["edge"]]
    assert np.linalg.norm(edge[:, 1] - edge[:, 0], axis=2 - 1).max() <= 1.0 + 1e-6                     # a metre a step at most
    assert abs(np.linalg.norm(edge[:, 1] - edge[:, 0], axis=1).sum() - 35.0) < 0.05
    assert np.allclose(edge[:, :, 2], 10.05, atol=0.01) and np.allclose(edge[:, :, 1], N0 + 50, atol=0.2)
    # the tree: an upright to its crown; the other (no crown) left out
    pt = S[K == KINDS["point"]]
    assert len(pt) == 1 and np.isclose(pt[0, 1, 2], 22.0) and np.isclose(pt[0, 0, 2], 10.05, atol=0.01)
    assert counts["points"] == 1 and counts["edges"] == 1


def test_written_into_the_package_in_its_frame(tmp_path):
    run = tmp_path / "r1"
    (run / "live").mkdir(parents=True)
    o = {"E": E0 + 20, "N": N0 + 20, "datum_z": 9.0}
    (run / "live" / "scene.json").write_text(json.dumps({"origin": o}), encoding="utf-8")
    dtm, dsm = models()
    S, K, counts = build_lines(osm(), dtm, dsm, log=lambda s: None)
    write_context(run, S, K, counts, (E0, N0, E0 + 100, N0 + 100), {"osm": "x"})
    h = json.loads((run / "live" / "context.json").read_text(encoding="utf-8"))
    b = (run / "live" / "context.bin").read_bytes()
    assert h["format"] == "motus-live-context" and h["segments"] == len(S) and len(b) == 25 * len(S)
    assert "OpenStreetMap" in h["credit"] and "Environment Agency" in h["credit"] and h["kinds"] == KINDS
    loc = np.frombuffer(b, "<f4", 6 * len(S)).reshape(-1, 2, 3)
    assert np.allclose(loc + np.array([o["E"], o["N"], o["datum_z"]]), S, atol=0.01)
    assert (np.frombuffer(b, "u1", len(S), 24 * len(S)) == K).all()


def test_live_offers_contours_context_or_nothing():
    """Ground: A aerial, B contours, C grid, D context, Off. The app serves the package's context files; the view loads
    them only once D is chosen; the final piece opens on D."""
    web = ROOT / "groundtrack" / "desktop_web" / "live"
    html = (web / "live.html").read_text(encoding="utf-8")
    grp = html.split('data-group="ground"')[1].split("</div>")[0]
    assert [v for v in ("A", "B", "C", "D", "none") if f'data-v="{v}"' in grp] == ["A", "B", "C", "D", "none"]
    js = (web / "live.js").read_text(encoding="utf-8")
    assert '["A", "B", "C", "D", "none"].includes(params.get("ground"))' in js
    body = js.split("function syncContext() {")[1].split("\n}\n")[0]
    assert 'if (S.ground !== "D")' in body and 'pkg(s.run, "context.json")' in body and 'await import("./context.js")' in body
    assert "if (sc.ground) { S.ground = sc.ground;" in js
    assert "{ A: 0, B: 1, C: 2 }[mode] ?? 3" in (web / "scene.js").read_text(encoding="utf-8")
    assert '"context.json", "context.bin"' in (ROOT / "groundtrack" / "desktop.py").read_text(encoding="utf-8")
    # Context flat (optional, off by default): only what lies on the ground; a switch shown while D is chosen
    assert 'id="ctx-flat"' in html and 'contextFlat: params.get("ctxflat") === "1"' in js and "c.view.setFlat(S.contextFlat)" in body
    ctx = (web / "context.js").read_text(encoding="utf-8")
    # flat: the built parts (roofs, uprights, points) dark, what lies on the ground in the lighter grey
    assert "this.flat ? (b ? 0 : high) : (b ? high : low)" in ctx
    # fat lines: the photo mode sets their width and brightness
    assert "new LineSegments2(" in ctx and "setWidth(px)" in ctx and "setBrightness(b)" in ctx
