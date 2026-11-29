"""The site's built context as 3D lines for Live (29 Nov 2026, the user: "in the final the height lines now must be
actual context lines from Trafalgar Square in the 3D").

Lines, not a mesh: what stands in the place, from open data, at its measured height.
    OpenStreetMap (ODbL): the buildings and their parts, kerbs, walls, fences, steps, fountains, the memorials
        and plinths, pedestrian areas and islands, trees.
    Environment Agency LiDAR, 1 m (OGL v3): the ground (DTM) under every line, and the surface (first-return DSM)
        for how high each building, plinth, column and tree stands.
A building or a plinth: its outline on the ground, the same outline at its roof (the DSM's 90th percentile inside it;
OSM's mapped height where that is higher, as for a column the LiDAR misses; the levels where the LiDAR has nothing) and an
upright at each corner. A part that starts in the air (min_height: Nelson on his column) starts there. A building whose parts are mapped:
its outline on the ground only, the parts in full. A memorial or a tree mapped as a point: an upright from the ground to
the highest surface within 2 m (Nelson's column, the statues, the crowns). Kerbs, walls, steps, the fountains' rims,
areas: on the ground. Road and footway centre lines are not drawn: nothing stands there.

Written into each run's Live package (it is that camera's frame: E, N, z above the package's datum, as terrain.f32):
    live/context.bin   float32 segments (n x 2 x 3), then a uint8 kind per segment (KINDS)
    live/context.json  the header: counts, the area, the sources and their credit
The downloads are kept under maps/context/ (one area, all the cameras of a site), so a second camera costs nothing.

    motus live-context runs/trafalgar6840/v1 runs/trafalgar6842/v1 ...   (--radius 250 m around the cameras)
"""

from __future__ import annotations

import json
import time
import urllib.parse
import urllib.request
from pathlib import Path

import numpy as np

from .terrain import EA_WCS, fetch_ea_dtm, load_terrain

KINDS = {"ground": 0, "roof": 1, "upright": 2, "edge": 3, "point": 4}
EA_DSM_WCS = "https://environment.data.gov.uk/spatialdata/lidar-composite-digital-surface-model-first-return-dsm-1m/wcs"
EA_DSM = "df4e3ec3-315e-48aa-aaaf-b5ae74d7b2bb__Lidar_Composite_Elevation_FZ_DSM_1m"
OVERPASS = ("https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
            "https://overpass.kumi.systems/api/interpreter")
CREDIT = ("context: © OpenStreetMap contributors (ODbL); heights: Environment Agency LiDAR DSM and DTM 1 m, "
          "© Environment Agency, Open Government Licence v3.0")
FORMAT = "motus-live-context"
EDGE_TAGS = {"barrier": {"kerb", "wall", "retaining_wall", "fence", "gate", "bollard", "block", "hedge", "handrail"},
             "highway": {"steps"}, "amenity": {"fountain"}, "landuse": {"grass"}, "leisure": {"garden", "park"},
             "natural": {"water"}, "man_made": {"bridge"}}
SOLID_TAGS = {"historic": {"memorial", "monument"}, "man_made": {"column", "obelisk", "tower"}}
POINT_TAGS = {"historic": {"memorial", "monument", "statue"}, "man_made": {"column", "obelisk"}, "natural": {"tree"}}
CORNER_DEG = 20.0          # an upright where an outline turns more than this
STEP_M = 1.0               # lines on the ground follow it every metre
LIFT_M = 0.05              # and sit this far above it (no flicker with the ground)


# ---------------------------------------------------------------------------- downloads (kept)
def _bng_to_lonlat(E, N):
    from rasterio.warp import transform
    return transform("EPSG:27700", "EPSG:4326", list(E), list(N))


def _lonlat_to_bng(lon, lat):
    from rasterio.warp import transform
    x, y = transform("EPSG:4326", "EPSG:27700", list(lon), list(lat))
    return np.asarray(x, float), np.asarray(y, float)


def fetch_osm(bounds, out: Path, log=print) -> dict:
    """Everything OpenStreetMap maps in (left, bottom, right, top) BNG that can stand there, kept in `out`."""
    if out.is_file():
        return json.loads(out.read_text(encoding="utf-8"))
    lon, lat = _bng_to_lonlat([bounds[0], bounds[2]], [bounds[1], bounds[3]])
    bb = f"{min(lat):.6f},{min(lon):.6f},{max(lat):.6f},{max(lon):.6f}"
    q = (f"[out:json][timeout:120];(way({bb});relation({bb})[building];node({bb})[historic];node({bb})[man_made];"
         f"node({bb})[natural=tree];);out geom tags;")
    last = None
    for url in OVERPASS:
        try:
            req = urllib.request.Request(url, data=urllib.parse.urlencode({"data": q}).encode(),
                                         headers={"User-Agent": "motus-context/1.0", "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=150) as r:
                d = json.loads(r.read())
            break
        except Exception as e:      # the next server
            last = e
            log(f"context: OpenStreetMap {url.split('/')[2]}: {str(e)[:80]}")
    else:
        raise OSError(f"OpenStreetMap unavailable ({last}); try again later")
    d["motus"] = {"bounds": list(bounds), "bbox_wgs84": bb, "fetched": time.strftime("%Y-%m-%dT%H:%M:%S")}
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(d), encoding="utf-8")
    log(f"context: OpenStreetMap, {len(d.get('elements', []))} elements -> {out}")
    return d


def fetch_ea_dsm(bounds, out: Path, log=print) -> Path:
    """The Environment Agency's 1 m first-return surface model (roofs, crowns, the column) for the area, kept."""
    if out.is_file():
        return out
    import groundtrack.terrain as t
    wcs, cov = t.EA_WCS, t.EA_COVERAGE
    try:
        t.EA_WCS, t.EA_COVERAGE = EA_DSM_WCS, EA_DSM          # the same service, the surface's coverage
        fetch_ea_dtm(bounds, out, log=lambda s: log(s.replace("DTM", "DSM (first return)").replace("terrain:", "context:")))
    finally:
        t.EA_WCS, t.EA_COVERAGE = wcs, cov
    return out


# ---------------------------------------------------------------------------- the lines
def _rings(el):
    """An element's lines in lon/lat: a way's geometry, or a relation's members' (outer and inner)."""
    if el["type"] == "way" and el.get("geometry"):
        yield [(g["lon"], g["lat"]) for g in el["geometry"] if g]
    elif el["type"] == "relation":
        for m in el.get("members") or []:
            if m.get("type") == "way" and m.get("geometry"):
                yield [(g["lon"], g["lat"]) for g in m["geometry"] if g]


def _has(tags, table):
    return any(tags.get(k) in v for k, v in table.items())


def _closed(P):
    return len(P) > 3 and np.hypot(*(P[0] - P[-1])) < 0.05


def _inside(P, X, Y):
    from matplotlib.path import Path as MPath
    return MPath(P).contains_points(np.column_stack([X.ravel(), Y.ravel()])).reshape(X.shape)


def _cells(P, ras):
    """The surface model's heights inside a closed outline (cell centres; the cells one in from its edge when there are
    enough of them, so a roof is not mixed with the street beside it)."""
    from scipy.ndimage import binary_erosion
    lo, hi = P.min(0), P.max(0)
    rows, cols = ras.z.shape
    c0 = max(int(np.floor((lo[0] - ras.left) / ras.res)), 0)
    c1 = min(int(np.ceil((hi[0] - ras.left) / ras.res)), cols)
    r0 = max(int(np.floor((ras.top - hi[1]) / ras.res)), 0)
    r1 = min(int(np.ceil((ras.top - lo[1]) / ras.res)), rows)
    if c1 <= c0 or r1 <= r0:
        return np.zeros(0)
    X, Y = np.meshgrid(ras.left + (np.arange(c0, c1) + 0.5) * ras.res, ras.top - (np.arange(r0, r1) + 0.5) * ras.res)
    m = _inside(P, X, Y)
    core = binary_erosion(m)
    if core.sum() >= 4:
        m = core
    return ras.z[r0:r1, c0:c1][m]


def _metres(v):
    try:
        return float(str(v).split()[0].replace("m", ""))
    except (TypeError, ValueError):
        return None


def _osm_height(tags):
    """(height, mapped): OSM's height (or est_height) as mapped, else from the levels (not mapped as a height)."""
    for k in ("height", "est_height"):
        if _metres(tags.get(k)) is not None:
            return _metres(tags[k]), True
    lv = _metres(tags.get("building:levels"))
    return (3.5 * lv + 1.0, False) if lv is not None else (None, False)


def _osm_min_height(tags):
    """Where a part starts above the ground (a statue on its column, an overhang): min_height, or the levels below."""
    if _metres(tags.get("min_height")) is not None:
        return _metres(tags["min_height"])
    lv = _metres(tags.get("building:min_level"))
    return 3.5 * lv if lv is not None else 0.0


def _drape(P, dtm):
    """A line on the ground: every STEP_M, the DTM's height under it."""
    out = [P[0]]
    for a, b in zip(P[:-1], P[1:]):
        n = max(1, int(np.ceil(np.hypot(*(b - a)) / STEP_M)))
        out += [a + (b - a) * k / n for k in range(1, n + 1)]
    Q = np.asarray(out)
    return np.column_stack([Q, dtm.height(Q) + LIFT_M])


def _corners(P):
    """The vertices of a closed outline where it turns (an upright at each)."""
    Q = P[:-1] if _closed(P) else P
    if len(Q) < 3:
        return Q
    a, b = np.roll(Q, 1, 0) - Q, np.roll(Q, -1, 0) - Q
    cos = (a * b).sum(1) / np.maximum(np.linalg.norm(a, axis=1) * np.linalg.norm(b, axis=1), 1e-9)
    turn = 180.0 - np.degrees(np.arccos(np.clip(cos, -1, 1)))
    return Q[turn > CORNER_DEG]


def build_lines(osm: dict, dtm, dsm, log=print):
    """OpenStreetMap + the two LiDAR models -> (segments n x 2 x 3 in BNG, absolute heights; kinds n; counts)."""
    segs, kinds, counts = [], [], {"buildings": 0, "parts": 0, "solids": 0, "edges": 0, "points": 0, "no_height": 0}

    def add(Q, kind):
        Q = np.asarray(Q, float)
        ok = np.isfinite(Q).all(1)
        A, B = Q[:-1], Q[1:]
        keep = ok[:-1] & ok[1:] & (np.linalg.norm(B - A, axis=1) > 1e-3)
        if keep.any():
            segs.append(np.stack([A[keep], B[keep]], 1))
            kinds.append(np.full(keep.sum(), KINDS[kind], np.uint8))

    els = osm.get("elements") or []
    outlines = []                                         # (P, tags, is part)
    for el in els:
        tags = el.get("tags") or {}
        part, bld = "building:part" in tags, "building" in tags and tags.get("building") != "no"
        solid = _has(tags, SOLID_TAGS) and el["type"] != "node"
        if not (part or bld or solid):
            continue
        for ring in _rings(el):
            x, y = _lonlat_to_bng(*zip(*ring))
            P = np.column_stack([x, y])
            if _closed(P):
                outlines.append((P, tags, part, solid and not (part or bld)))
    parts = [P for P, _, p, _ in outlines if p]
    from matplotlib.path import Path as MPath
    for P, tags, is_part, is_solid in outlines:
        z0 = float(np.nanmin(dtm.height(P)))
        lift = _osm_min_height(tags)                    # a part that starts in the air: its underside, not the ground
        if lift < 0.5:
            add(_drape(P, dtm), "ground")
        has_parts = (not is_part and not is_solid
                     and any(MPath(P).contains_point(q.mean(0)) for q in parts if q is not P))
        if has_parts:                                    # the parts carry the heights
            counts["buildings"] += 1
            continue
        inside = _cells(P, dsm)
        inside = inside[np.isfinite(inside)]
        h, mapped = _osm_height(tags)
        top = float(np.percentile(inside, 90)) if len(inside) else None
        if mapped and (top is None or z0 + h > top):    # thin or tall things the LiDAR misses (a column, a statue)
            top = z0 + h
        if top is None:
            if h is None:
                counts["no_height"] += 1
                continue
            top = z0 + h
        if top - z0 < 0.4 or top - (z0 + lift) < 0.2:   # flat: nothing stands up
            continue
        add(np.column_stack([P, np.full(len(P), top)]), "roof")
        if lift >= 0.5:
            add(np.column_stack([P, np.full(len(P), z0 + lift)]), "roof")
        for c in _corners(P):
            zb = z0 + lift if lift >= 0.5 else float(dtm.height(c[None])[0]) + LIFT_M
            add([[c[0], c[1], zb], [c[0], c[1], top]], "upright")
        counts["solids" if is_solid else "parts" if is_part else "buildings"] += 1
    for el in els:                                       # on the ground: kerbs, walls, steps, rims, areas
        tags = el.get("tags") or {}
        if el["type"] == "node" or "building" in tags or "building:part" in tags:
            continue
        area_hw = "area:highway" in tags or (tags.get("highway") == "pedestrian" and tags.get("area") == "yes")
        if not (_has(tags, EDGE_TAGS) or area_hw):
            continue
        for ring in _rings(el):
            x, y = _lonlat_to_bng(*zip(*ring))
            add(_drape(np.column_stack([x, y]), dtm), "edge")
            counts["edges"] += 1
    pts = [el for el in els if el["type"] == "node" and _has(el.get("tags") or {}, POINT_TAGS)]
    if pts:                                              # columns, statues, trees: an upright to the surface's top
        x, y = _lonlat_to_bng([e["lon"] for e in pts], [e["lat"] for e in pts])
        for E, N in zip(x, y):
            zg = float(dtm.height(np.array([[E, N]]))[0])
            near = _cells(np.array([[E - 2, N - 2], [E + 2, N - 2], [E + 2, N + 2], [E - 2, N + 2], [E - 2, N - 2]]), dsm)
            near = near[np.isfinite(near)]
            if not np.isfinite(zg) or not len(near) or near.max() - zg < 1.0:
                continue
            add([[E, N, zg + LIFT_M], [E, N, float(near.max())]], "point")
            counts["points"] += 1
    if not segs:
        return np.zeros((0, 2, 3)), np.zeros(0, np.uint8), counts
    return np.concatenate(segs), np.concatenate(kinds), counts


# ---------------------------------------------------------------------------- per package
def area_of(runs, radius: float):
    """(left, bottom, right, top) around the runs' cameras (their packages' origins) and radius m past them."""
    o = np.array([[m["origin"]["E"], m["origin"]["N"]] for m in
                  (json.loads((Path(r) / "live" / "scene.json").read_text(encoding="utf-8")) for r in runs)], float)
    lo, hi = o.min(0) - radius, o.max(0) + radius
    return (float(np.floor(lo[0])), float(np.floor(lo[1])), float(np.ceil(hi[0])), float(np.ceil(hi[1])))


def write_context(run: Path, segs, kinds, counts, bounds, sources) -> Path:
    """The lines into a run's Live package, in its frame (E, N about its origin; z above its datum)."""
    live = Path(run) / "live"
    meta = json.loads((live / "scene.json").read_text(encoding="utf-8"))
    o = meta["origin"]
    loc = (segs - np.array([o["E"], o["N"], o["datum_z"]])).astype("<f4")
    tmp = live / "context.bin.part"
    with open(tmp, "wb") as f:
        f.write(loc.tobytes())
        f.write(kinds.astype("u1").tobytes())
    tmp.replace(live / "context.bin")
    head = {"format": FORMAT, "version": 1, "file": "context.bin", "segments": int(len(segs)), "kinds": KINDS,
            "counts": counts, "bounds": list(bounds), "origin": o, "sources": sources, "credit": CREDIT,
            "made": time.strftime("%Y-%m-%dT%H:%M:%S")}
    (live / "context.json").write_text(json.dumps(head, indent=1, ensure_ascii=False), encoding="utf-8")
    return live / "context.bin"


def make_context(runs, radius: float = 250.0, cache: Path | None = None, log=print) -> dict:
    """The context lines of the area around these runs' cameras, written into each run's package."""
    runs = [Path(r) for r in runs]
    bounds = area_of(runs, radius)
    key = "_".join(str(int(v)) for v in bounds)
    cache = Path(cache) if cache else Path("maps") / "context"
    m = 60.0                                            # the models reach past the lines' ends
    big = (bounds[0] - m, bounds[1] - m, bounds[2] + m, bounds[3] + m)
    osm = fetch_osm(bounds, cache / f"{key}_osm.json", log=log)
    dtm_f, dsm_f = cache / f"{key}_dtm.tif", cache / f"{key}_dsm.tif"
    if not dtm_f.is_file():
        fetch_ea_dtm(big, dtm_f, log=log)
    fetch_ea_dsm(big, dsm_f, log=log)
    segs, kinds, counts = build_lines(osm, load_terrain(dtm_f), load_terrain(dsm_f), log=log)
    sources = {"osm": str((cache / f"{key}_osm.json").as_posix()), "dtm": str(dtm_f.as_posix()), "dsm": str(dsm_f.as_posix()),
               "osm_fetched": (osm.get("motus") or {}).get("fetched")}
    for r in runs:
        write_context(r, segs, kinds, counts, bounds, sources)
        log(f"context: {len(segs)} segments -> {r / 'live' / 'context.bin'}")
    log("context: " + ", ".join(f"{v} {k}" for k, v in counts.items()))
    return {"segments": int(len(segs)), "counts": counts, "bounds": bounds}


def remove_context(run: Path) -> None:
    for n in ("context.bin", "context.json"):
        (Path(run) / "live" / n).unlink(missing_ok=True)
