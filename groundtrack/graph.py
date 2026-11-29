"""motus · Nodes: what the node editor's page (desktop_web/graph/) asks of the app.

A saved pass (live_passes) as the page reads it: every drawn point of every camera in one local frame
(metres from the drawing's own centre, float32), with its speed, time, heading, kind and cause, the
paths' starts, lengths and cameras, the speed ramp and one camera's aerial. What only some nodes need is loaded
when such a node is placed (pass_more): the clips' full tracks (Run), the recording (Recording), another pass as a
Collage's layer. The pass is read only, and the tracks leave this computer no more than Live's do (the app's own
local server). plans/node_editor/04_view_and_sources.md.

Definitions as files: runs/_graphs/<name>/definition.json (list, load, save, rename) and nowhere else. A
definition holds nodes, wires, values, the layout and the name and time of the pass it was made on: no
tracks and no people data (clean_definition keeps only what a definition is made of).
plans/node_editor/00_README.md, "A definition"; 07_output.md, "Where it is written".
"""
from __future__ import annotations

import base64
import io
import json
import os
import re
import shutil
import subprocess
import time
from pathlib import Path

import numpy as np

MAX_GAP = 2            # frames: rows further apart are not joined (as Live)
KINDS = ["solid", "predicted", "stitched", "interpolated"]
CAUSES = ["none", "footage", "live"]
MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()
AERIAL_PX = 1280
GREY_PX = 256          # the aerial as Image Sampler reads it
TERRAIN_CELLS = 100    # the Terrain node's grid, a side at most
EVENTS_MAX = 5000


def _b64(a) -> str:
    return base64.b64encode(np.ascontiguousarray(a).tobytes()).decode("ascii")


def when(pass_id: str) -> str:
    """A pass id (YYYYMMDD-HHMMSS) as it reads: 17 Nov 21:46."""
    try:
        return f"{int(pass_id[6:8])} {MONTHS[int(pass_id[4:6]) - 1]} {pass_id[9:11]}:{pass_id[11:13]}"
    except (ValueError, IndexError):
        return pass_id


def _source(entry: dict, pass_id: str) -> tuple[str, int | None]:
    """A camera entry's source: the pass it was drawn in (its "from", <pass>:<camera>:<how>, as Live's Stack and the
    final piece's rebuild write it; else this pass), and the clock row its camera left that pass at (how "left@k";
    None: it drew to the end)."""
    parts = str(entry.get("from") or "").split(":", 2)
    src = parts[0] if re.fullmatch(r"\d{8}-\d{6}", parts[0]) else pass_id
    left = re.match(r"left@(\d+)", parts[2]) if len(parts) > 2 else None
    return src, int(left.group(1)) if left else None


def pass_layers(meta: dict, pass_id: str) -> list[dict]:
    """A pass's layers, one a camera entry in its order (a stacked camera's earlier drawings are more entries): its name
    (the camera; the time of the pass it was drawn in first, when that is another pass, so a cut name still says it), that pass, the camera and the
    clock row it left that pass at (None: at its end). Names are unique."""
    out, seen = [], {}
    for c in meta.get("cameras") or []:
        src, left = _source(c, pass_id)
        cam = str(c.get("name") or c.get("id") or "")
        name = cam if src == pass_id else f"{when(src)[-5:] if src[:8] == pass_id[:8] else when(src)} · {cam}"
        seen[name] = seen.get(name, 0) + 1
        out.append({"name": name if seen[name] == 1 else f"{name} ({seen[name]})", "pass": src, "camera": cam, "left": left})
    return out


def pass_index(passes: list[dict]) -> list[dict]:
    """live_passes.list_passes' rows as the Pass node lists them."""
    return [{"id": p["id"], "run": p["run"], "when": when(str(p["id"])), "cameras": p.get("cameras") or [],
             "duration": p.get("duration_s") or p.get("clock_s") or 0} for p in passes]


def _aerial(cam: dict, cx: float, cy: float, z0: float = 0.0) -> dict | None:
    from PIL import Image

    a = (cam.get("scene") or {}).get("aerial") or {}
    f = Path(cam["run"]) / "live" / str(a.get("file") or "")
    if not a.get("extent") or not f.is_file():
        return None
    im = Image.open(f).convert("L").resize((AERIAL_PX, AERIAL_PX), Image.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=80)
    e, ox, oy = a["extent"], cam["origin"][0] - cx, cam["origin"][1] - cy       # x0, x1, y0, y1 from the camera's origin
    grey = np.asarray(im.resize((GREY_PX, GREY_PX), Image.BILINEAR), np.uint8)   # for Image Sampler: row 0 the north edge
    return {"jpg": "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode("ascii"),
            "extent": [round(ox + e[0], 2), round(ox + e[1], 2), round(oy + e[2], 2), round(oy + e[3], 2)],
            "grey": _b64(grey), "px": GREY_PX, "z": round(float(cam["origin"][2]) - z0, 3)}


def _terrain(cam: dict, off) -> dict | None:
    """A camera's terrain (its package's terrain.f32) for the Terrain node: cell centres in the page's frame, from the
    north-west one, east then south, every `step` metres (thinned to TERRAIN_CELLS a side at most)."""
    t = (cam.get("scene") or {}).get("terrain") or {}
    f = Path(cam["run"]) / "live" / str(t.get("file") or "terrain.f32")
    try:
        nx, ny, cell = int(t["nx"]), int(t["ny"]), float(t.get("cell") or 1)
        z = np.fromfile(f, "<f4").reshape(ny, nx)
    except (KeyError, TypeError, ValueError, OSError):
        return None
    k = max(1, -(-max(nx, ny) // TERRAIN_CELLS))
    z = np.nan_to_num(z[::k, ::k]) + off[2]
    return {"nx": int(z.shape[1]), "ny": int(z.shape[0]), "step": cell * k, "z": _b64(z.astype("<f4")),
            "x": round(float(t["x0"]) + 0.5 * cell + off[0], 3), "y": round(float(t["y1"]) - 0.5 * cell + off[1], 3)}


def _rows(name: str, rows, clock) -> dict:
    """One camera's recorded rows as the Recording node reads them (see _recording)."""
    from .live_passes import HELD

    k = np.minimum(rows["k"].astype(int), max(len(clock) - 1, 0))
    f, r = rows["R_wc"][:, :, 2], rows["R_wc"][:, :, 0]
    t = clock["t"][k] if len(clock) else np.zeros(len(rows))
    T = clock["T"][k] if len(clock) else np.zeros(len(rows))
    deg = lambda a: _b64(np.degrees(a).astype("<f4"))           # noqa: E731
    return {"name": str(name), "rows": int(len(rows)), "t": _b64(t.astype("<f4")), "T": _b64(T.astype("<f4")),
            "pan": _b64(((np.degrees(np.arctan2(f[:, 0], f[:, 1])) + 360) % 360).astype("<f4")),
            "tilt": deg(np.arcsin(np.clip(-f[:, 2], -1, 1))), "roll": deg(np.arcsin(np.clip(-r[:, 2], -1, 1))),
            "gain": _b64(np.nan_to_num(rows["gain"], nan=1.0).astype("<f4")), "phone": _b64(rows["player"].astype(np.uint8)),
            "held": _b64(((rows["flags"] & HELD) > 0).astype(np.uint8))}


def _recording(run: Path, pass_id: str) -> dict | None:
    """The pass's recording for the Recording node, a camera at a time: the pass's time and the clip's at each row, the
    virtual camera's pan (clockwise from north), tilt (down positive) and roll (its right side down positive), degrees,
    its gain, the phone holding it (0: the mouse), held; and the events. None: a pass without one.
    A pass whose layers were drawn in other passes (Stack, the final piece's rebuild): a layer at a time, in the pass's
    order (as the paths' layer), each from the pass it was drawn in, up to where its camera left that pass; that pass's
    time. The pass's own recording then holds only how the cameras stood when it was saved."""
    from .live_passes import read_pass, read_recording

    def read(p):
        try:
            return read_recording(run, p)
        except (OSError, ValueError, KeyError):
            return None

    rec = read(pass_id)
    if rec is None:
        return None
    try:
        layers = pass_layers(read_pass(run, pass_id), pass_id)
    except (OSError, ValueError, KeyError):
        layers = []
    out = []
    if any(l["pass"] != pass_id for l in layers):
        kept = {pass_id: rec}
        none = next(iter(rec["cameras"].values()))[:0] if rec["cameras"] else None      # a layer whose pass is gone: no rows
        for l in layers:
            src = kept[l["pass"]] if l["pass"] in kept else kept.setdefault(l["pass"], read(l["pass"]))
            rows = src["cameras"].get(l["camera"]) if src else None
            rows = none if rows is None else rows
            if rows is None:
                continue
            if l["left"] is not None:
                rows = rows[rows["k"].astype(int) <= l["left"]]
            out.append(_rows(l["name"], rows, src["clock"] if src else rec["clock"]))
    else:
        out = [_rows(name, rows, rec["clock"]) for name, rows in rec["cameras"].items() if len(rows)]
    ev = [[round(float(e.get("t") or 0), 3), str(e.get("type") or ""), str(e.get("camera") or "")] for e in rec["events"][:EVENTS_MAX]]
    return {"cameras": out, "events": ev}


def _run_tracks(cams: list[dict], cx: float, cy: float, z0: float) -> dict | None:
    """Every track of the pass's packages (tracks.bin, the whole clip, as the run's tracker put them), for the Run node:
    the keys of the pass (P, T, V, K, F, start, cam, cls, classes) and each camera's clip."""
    from .live_export import TRACK_DTYPE

    P, T, V, K, F, start, cam, cls, classes, clips, n = [], [], [], [], [], [0], [], [], [], [], 0
    for i, c in enumerate(cams):
        try:
            rec = np.fromfile(Path(c["run"]) / "live" / "tracks.bin", TRACK_DTYPE)
        except OSError:
            continue
        rec = rec[np.lexsort((rec["frame"], rec["track_id"]))]
        sc = c.get("scene") or {}
        names = {int(k): v for k, v in ((sc.get("tracks") or {}).get("classes") or {}).items()}
        o = (c["origin"][0] - cx, c["origin"][1] - cy, c["origin"][2] - z0)
        tid, fr = rec["track_id"].astype(np.int64), rec["frame"].astype(np.int64)
        first = np.ones(len(rec), bool)
        first[1:] = tid[1:] != tid[:-1]
        gap = first.copy()
        gap[1:] |= fr[1:] - fr[:-1] > MAX_GAP
        s = np.flatnonzero(first)
        P.append(np.column_stack([rec["x"] + o[0], rec["y"] + o[1], np.nan_to_num(rec["z"]) + o[2]]))
        T.append(rec["t"]); V.append(np.nan_to_num(rec["speed"])); K.append(np.minimum(rec["source"], len(KINDS) - 1))
        F.append((rec["source"] != 0).astype(np.uint8) | (gap.astype(np.uint8) << 1))
        start += list(s[1:] + n) + [n + len(rec)] if len(rec) else []
        for code in rec["class"][s]:
            nm = names.get(int(code), "person")
            if nm not in classes:
                classes.append(nm)
            cls.append(classes.index(nm))
        cam += [i] * len(s)
        n += len(rec)
        clips.append({"name": c["name"], "clip": Path(c["run"]).parent.name + "/" + Path(c["run"]).name, "fps": float(sc.get("fps") or 0),
                      "frames": int(sc.get("frames") or 0), "points": int(len(rec)), "tracks": int(len(s))})
    if not n:
        return None
    cat = lambda a, t: _b64(np.concatenate(a).astype(t))             # noqa: E731
    return {"cameras": [c["name"] for c in cams], "clips": clips, "points": n, "paths": len(start) - 1, "classes": classes or ["person"], "kinds": KINDS,
            "P": cat(P, "<f4"), "T": cat(T, "<f4"), "V": cat(V, "<f4"), "K": cat(K, np.uint8), "F": cat(F, np.uint8),
            "start": _b64(np.asarray(start, "<u4")), "cam": _b64(np.asarray(cam, np.uint8)), "cls": _b64(np.asarray(cls, np.uint8))}


def _lens(cam: dict) -> dict | None:
    """A camera as it was calibrated, for the Camera node: where it stands (C, in its own frame), its axes (R: the rows are
    its right, its down and where it looks), its focal lengths and centre in pixels, its image's size and how far it sees."""
    scene = cam.get("scene") or {}
    k = scene.get("camera") or {}
    try:
        K, R, C = np.asarray(k["K"], float).reshape(3, 3), np.asarray(k["R_cw"], float).reshape(3, 3), np.asarray(k["C"], float).reshape(3)
        size = [float(v) for v in scene["image_size"][:2]]
    except (KeyError, TypeError, ValueError):
        return None
    return {"C": [round(float(v), 4) for v in C], "R": [round(float(v), 6) for v in R.ravel()], "f": [round(float(K[0, 0]), 3), round(float(K[1, 1]), 3)],
            "c": [round(float(K[0, 2]), 3), round(float(K[1, 2]), 3)], "size": size, "far": float(scene.get("R_max") or 0)}


def pass_frame(run: Path, pass_id: str, root: Path | None = None) -> dict:
    """The pass's drawn points (live_pass_export.pass_points, with where the tracker put them), a path's points together
    by frame, its cameras, and the page's frame: metres from the drawing's own centre (cx, cy: the median of its solid
    points), heights from z0 (its lowest tenth). What pass_data and pass_more are made from."""
    from .live_pass_export import pass_points
    from .live_passes import read_pass

    df, cams = pass_points(Path(run), pass_id, root, true=True)
    if df is None or not len(df):
        raise ValueError("this pass has no drawn points")
    # each point's layer: pass_points reads the camera entries in order, their points one after the other
    layers, drawn = pass_layers(read_pass(Path(run), pass_id), pass_id), [int(c.get("drawn") or 0) for c in cams]
    if len(layers) == len(cams) and sum(drawn) == len(df):
        df["layer"] = np.repeat(np.arange(len(cams)), drawn)
    else:
        layers = []
    df = df.sort_values(["track_id", "frame"]).reset_index(drop=True)
    solid = (df.kind == "solid").to_numpy()
    ref = solid if solid.any() else np.ones(len(df), bool)
    return {"df": df, "cams": cams, "layers": layers, "cx": float(df.x[ref].median()), "cy": float(df.y[ref].median()),
            "z0": float(np.percentile(np.nan_to_num(df.z.to_numpy()), 10))}


def _paths(fr: dict) -> dict:
    """The drawn paths in the page's frame: P, S, F, T, V, H, K, C, start, len, cam, cls (base64), their names, counts."""
    df, cx, cy, z0 = fr["df"], fr["cx"], fr["cy"], fr["z0"]
    names = sorted(df.camera.astype(str).unique())
    cam_of = df.camera.astype(str).map({c: i for i, c in enumerate(names)}).to_numpy()
    solid = (df.kind == "solid").to_numpy()
    x, y, z = df.x.to_numpy() - cx, df.y.to_numpy() - cy, np.nan_to_num(df.z.to_numpy()) - z0
    tid, frame = df.track_id.to_numpy(), df.frame.to_numpy()
    first = np.ones(len(df), bool)
    first[1:] = tid[1:] != tid[:-1]
    joined = np.zeros(len(df), bool)
    joined[1:] = (~first[1:]) & (frame[1:] - frame[:-1] <= MAX_GAP)
    step = np.zeros(len(df))
    step[1:] = np.hypot(np.diff(x), np.diff(y)) * (~first[1:])
    start = np.flatnonzero(first)
    length = np.add.reduceat(step, start)
    flags = (~solid).astype(np.uint8) | ((~joined).astype(np.uint8) << 1)
    v = np.nan_to_num(df.speed.to_numpy())
    speed = np.clip(np.log(np.maximum(v, 1.0)) / np.log(40.0), 0, 1)
    kind = df.kind.astype(str).map({k: i for i, k in enumerate(KINDS)}).fillna(0).to_numpy().astype(np.uint8)
    cause = df.cause.astype(str).map({k: i for i, k in enumerate(CAUSES)}).fillna(0).to_numpy().astype(np.uint8)
    classes = sorted(df["class"].astype(str).unique()) if "class" in df else ["person"]      # a path's class: the view draws a bird beige
    cls = (df["class"].astype(str).map({c: i for i, c in enumerate(classes)}).to_numpy() if "class" in df else np.zeros(len(df), int))[start]
    more = {}
    if fr.get("layers") and "layer" in df:            # a path's layer, and the pass it was drawn in
        L = fr["layers"]
        src = list(dict.fromkeys(l["pass"] for l in L))
        named = [when(p) for p in src]
        if len(set(named)) < len(named):
            named = [f"{when(p)}:{p[13:15]}" for p in src]
        lay = df.layer.to_numpy()[start]
        more = {"lay": _b64(lay.astype("<u2")), "layers": [l["name"] for l in L], "passes": named,
                "lpass": _b64(np.array([src.index(l["pass"]) for l in L], int)[lay].astype("<u2"))}
    return {**more, "cameras": names, "kinds": KINDS, "causes": CAUSES, "K": _b64(kind), "C": _b64(cause),
            "H": _b64(np.nan_to_num(df.heading.to_numpy()).astype("<f4")),
            "centre": [round(cx, 3), round(cy, 3), round(z0, 3)], "points": int(len(df)), "paths": int(len(start)),
            "duration": round(float(df.time_s.max()), 2),
            "P": _b64(np.column_stack([x, y, z]).astype("<f4")), "S": _b64((speed * 255).round().astype(np.uint8)),
            "F": _b64(flags), "T": _b64(df.time_s.to_numpy().astype("<f4")), "V": _b64(v.astype("<f4")),
            "start": _b64(np.append(start, len(df)).astype("<u4")), "len": _b64(length.astype("<f4")),
            "cam": _b64(cam_of[start].astype(np.uint8)), "cls": _b64(cls.astype(np.uint8)), "classes": classes}


def pass_data(run: Path, pass_id: str, root: Path | None = None, frame: dict | None = None) -> dict:
    """The pass for the page (the keys of the page's graph.js: P, S, F, T, V, H, K, C, start, len, cam, ramp), the true
    points, aerial and grounds. Not the clips' full tracks or the recording: a Run or Recording node asks for them
    (pass_more); `has` says whether the pass has them. frame: pass_frame's, when it was made already."""
    from .colors import cmap
    from .live_passes import read_pass

    run = Path(run)
    fr = frame or pass_frame(run, pass_id, root)
    df, cams, cx, cy, z0 = fr["df"], fr["cams"], fr["cx"], fr["cy"], fr["z0"]
    ramp = (cmap()(np.linspace(0, 1, 256))[:, :3] * 255).round().astype(np.uint8)
    most = max(cams, key=lambda c: c.get("drawn") or 0)                      # the aerial of the camera that drew most
    meta = read_pass(run, pass_id)
    site = meta.get("site") or run.parent.name
    Pt = np.column_stack([df.x_true.to_numpy() - cx, df.y_true.to_numpy() - cy, np.nan_to_num(df.z_true.to_numpy()) - z0])
    off = {c["name"]: (round(c["origin"][0] - cx, 3), round(c["origin"][1] - cy, 3), round(c["origin"][2] - z0, 3)) for c in cams}
    return {
        "site": str(site)[:1].upper() + str(site)[1:], "run": f"{run.parent.name}/{run.name}", "id": pass_id, "when": when(pass_id),
        **_paths(fr), "ramp": _b64(ramp), "aerial": _aerial(most, cx, cy, z0),
        # the same points where the run's tracker put them (the Pass node's True paths), and their speed
        "Pt": _b64(Pt.astype("<f4")), "Vt": _b64(np.nan_to_num(df.speed_true.to_numpy()).astype("<f4")),
        # each camera's Live package (the view makes its ground as Live does), where its frame sits in the page's, its terrain
        "grounds": [{"name": c["name"], "run": str(c["run"]), "camera": _lens(c), "offset": list(off[c["name"]]), "terrain": _terrain(c, off[c["name"]])}
                    for c in cams if c.get("drawn")],
        # what a node loads when it is placed (pass_more): whether the pass has it at all
        "has": {"tracks": any((Path(c["run"]) / "live" / "tracks.bin").is_file() for c in cams), "recording": bool(meta.get("recording"))},
    }


MORE = ("tracks", "recording", "layer")


def pass_more(run: Path, pass_id: str, what: str, root: Path | None = None, frame: dict | None = None) -> dict | None:
    """What the page loads only when a node asks for it (nodes/motus.js want), in the pass's frame:
    tracks     every track of the pass's packages, the whole clip (the Run node); None: none
    recording  the performance at every recorded row (the Recording node); None: a pass without one
    layer      the pass's drawn paths for a Collage (P, T, V, K, F, start, cam, cls, their names, counts) in its own
               frame, and where that frame is (centre: E, N, Z0): the page moves them into the open pass's
    frame: pass_frame's (cams, cx, cy, z0), when it was made already."""
    if what not in MORE:
        raise ValueError(f"a pass gives {', '.join(MORE)}")
    run = Path(run)
    if what == "recording":
        return _recording(run, pass_id)
    fr = frame or pass_frame(run, pass_id, root)
    if what == "tracks":
        return _run_tracks(fr["cams"], fr["cx"], fr["cy"], fr["z0"])
    p = _paths(fr)
    return {"id": pass_id, "when": when(pass_id), **{k: p[k] for k in ("cameras", "kinds", "centre", "points", "paths", "duration",
                                                                        "P", "T", "V", "K", "F", "start", "cam", "cls", "classes")}}


PICTURES = {".png", ".jpg", ".jpeg", ".bmp", ".gif", ".webp"}
PICTURES_MAX = 48


def picture_list(root: Path, folder: Path) -> dict:
    """The pictures in a folder (Image Gallery), by name, PICTURES_MAX at most. A run's own folder is not listed: what
    it holds beside its package (overlays, checks, frames) is footage."""
    folder, root = Path(folder).resolve(), Path(root).resolve()
    if not folder.is_dir():
        raise FileNotFoundError(f"{folder} is not a folder")
    for q in [folder, *folder.parents]:
        if (q / "live" / "scene.json").is_file() or q.name in ("live", "_working"):
            raise PermissionError("a run's own folder holds its footage: its pictures are not shown here")
        if q == root:
            break
    files = sorted((f for f in folder.iterdir() if f.is_file() and f.suffix.lower() in PICTURES), key=lambda f: f.name.lower())
    return {"folder": str(folder), "pictures": [str(f) for f in files[:PICTURES_MAX]], "more": max(0, len(files) - PICTURES_MAX)}


# --------------------------------------------------------------------------- definitions as files
FORMAT = "motus-graph"
GRAPHS = Path("runs") / "_graphs"
FILE = "definition.json"
NAME_MAX = 60
TEXT_MAX = 20000            # a Panel's text
LIST_MAX = 64               # a value typed on an input: a number, a text, a point, a short list
NODES_MAX = 5000
RESERVED = {"con", "prn", "aux", "nul"} | {f"{d}{i}" for d in ("com", "lpt") for i in range(1, 10)}


def graphs_dir(root: Path) -> Path:
    return Path(root) / GRAPHS


def clean_name(name) -> str:
    """A definition's name as a folder's: letters, digits, spaces and - _ ( ) . only; no path, no dots at
    either end, no name Windows keeps for itself. ValueError when nothing is left."""
    s = re.sub(r"[^\w \-().]", "", str(name or ""), flags=re.UNICODE)
    s = re.sub(r"\s+", " ", s).strip(" .")[:NAME_MAX].strip(" .")
    if not s or s.split(".")[0].lower() in RESERVED:
        raise ValueError("a definition needs a name of letters or digits")
    return s


def definition_file(root: Path, name) -> Path:
    """Where a definition of this name is kept. Always inside runs/_graphs/."""
    base = graphs_dir(root).resolve()
    f = (base / clean_name(name) / FILE).resolve()
    if base not in f.parents or f.parent.parent != base:
        raise PermissionError("a definition is kept in runs/_graphs/ only")
    return f


def _value(v, depth=0):
    """A value as a definition holds one: a number, a text, yes / no, or a short list of them. None: not kept."""
    if isinstance(v, bool) or v is None:
        return v
    if isinstance(v, (int, float)):
        return v if v == v and abs(v) != float("inf") else None
    if isinstance(v, str):
        return v[:TEXT_MAX]
    if isinstance(v, list) and depth < 2 and len(v) <= LIST_MAX:
        out = [_value(x, depth + 1) for x in v]
        return None if any(x is None for x in out) else out
    return None


def _flat(d, limit=24) -> dict:
    """A small table of values (a node's own options, an input's settings)."""
    out = {}
    for k, v in list(d.items())[:limit] if isinstance(d, dict) else []:
        v = _value(v)
        if v is not None and isinstance(k, str):
            out[k[:40]] = v
    return out


def _pair(v) -> bool:
    return isinstance(v, list) and len(v) == 2 and all(isinstance(x, str) and len(x) <= 80 for x in v)


def _number(x) -> bool:
    return isinstance(x, (int, float)) and not isinstance(x, bool) and x == x


def _xy(v):
    ok = isinstance(v, list) and len(v) == 2 and all(_number(x) and abs(x) < 1e9 for x in v)
    return [round(float(v[0]), 2), round(float(v[1]), 2)] if ok else [0, 0]


def clean_definition(d, name: str = "") -> dict:
    """What is written: the definition made again from the keys a definition has, and nothing else. Nodes, wires,
    values, groups, the layout, the site and the name and time of the pass it was made on. A column of numbers
    (points, tracks) cannot pass: a value is a number, a text or a list of at most 64."""
    if not isinstance(d, dict) or d.get("format") != FORMAT:
        raise ValueError("this is not a motus definition")
    if d.get("version") != 1:
        raise ValueError("this definition is from another version of motus")
    nodes, ids = [], set()
    for n in d.get("nodes") if isinstance(d.get("nodes"), list) else []:
        if not isinstance(n, dict) or not isinstance(n.get("id"), str) or not isinstance(n.get("type"), str) or n["id"] in ids:
            continue
        if len(nodes) >= NODES_MAX:
            raise ValueError(f"a definition has at most {NODES_MAX} nodes")
        ids.add(n["id"])
        o = {"id": n["id"], "type": n["type"][:160], "pos": _xy(n.get("pos"))}
        if isinstance(n.get("name"), str):
            o["name"] = n["name"][:120]
        for k in ("preview", "enabled"):
            if isinstance(n.get(k), bool):
                o[k] = n[k]
        ins = n.get("inputs") if isinstance(n.get("inputs"), dict) else {}
        o["inputs"] = {k[:40]: _flat(v, 8) for k, v in list(ins.items())[:64] if isinstance(k, str) and isinstance(v, dict)}
        o["params"] = _flat(n.get("params"))
        nodes.append(o)
    wires = []
    for w in d.get("wires") if isinstance(d.get("wires"), list) else []:
        if isinstance(w, dict) and _pair(w.get("from")) and _pair(w.get("to")) and w["from"][0] in ids and w["to"][0] in ids:
            o = {"from": w["from"], "to": w["to"]}
            if isinstance(w.get("id"), int) and not isinstance(w.get("id"), bool):
                o["id"] = w["id"]
            wires.append(o)
    groups = []
    for g in d.get("groups") if isinstance(d.get("groups"), list) else []:
        if isinstance(g, dict) and isinstance(g.get("nodes"), list):
            o = {"name": str(g.get("name") or "")[:120], "nodes": [i for i in g["nodes"] if isinstance(i, str) and i in ids]}
            if isinstance(g.get("id"), int) and not isinstance(g.get("id"), bool):
                o["id"] = g["id"]
            groups.append(o)
    c = d.get("canvas") if isinstance(d.get("canvas"), dict) else {}
    zoom = c.get("zoom")
    canvas = {"pan": _xy(c.get("pan")), "zoom": round(float(zoom), 4) if _number(zoom) and 0 < zoom < 100 else 1}
    if isinstance(c.get("auto"), bool):
        canvas["auto"] = c["auto"]
    p = d.get("pass") if isinstance(d.get("pass"), dict) else {}
    made = {k: p[k][:120] for k in ("id", "when", "run") if isinstance(p.get(k), str)}
    return {"format": FORMAT, "version": 1, "name": name or str(d.get("name") or "")[:NAME_MAX], "site": str(d.get("site") or "")[:120],
            "pass": made or None, "nodes": nodes, "wires": wires, "groups": groups, "canvas": canvas, "view": {}}


def _saved(f: Path) -> str:
    t = time.localtime(f.stat().st_mtime)
    return f"{t.tm_mday} {MONTHS[t.tm_mon - 1]} {t.tm_hour:02d}:{t.tm_min:02d}"


def _write(f: Path, d: dict) -> None:
    tmp = f.with_name(FILE + ".tmp")
    tmp.write_text(json.dumps(d, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    os.replace(tmp, f)


def definition_list(root: Path) -> list[dict]:
    """The definitions kept in runs/_graphs/, the last saved first. A file that cannot be read is left out."""
    out = []
    base = graphs_dir(root)
    for f in base.glob(f"*/{FILE}") if base.is_dir() else []:
        try:
            d = json.loads(f.read_text(encoding="utf-8"))
            if not isinstance(d, dict) or d.get("format") != FORMAT:
                continue
            p = d.get("pass") if isinstance(d.get("pass"), dict) else {}
            out.append({"name": f.parent.name, "saved": _saved(f), "at": f.stat().st_mtime, "site": str(d.get("site") or ""),
                        "pass": str(p.get("when") or ""), "nodes": len(d.get("nodes") or []), "wires": len(d.get("wires") or [])})
        except (OSError, ValueError):
            continue
    return sorted(out, key=lambda r: -r["at"])


def definition_load(root: Path, name) -> dict:
    f = definition_file(root, name)
    if not f.is_file():
        raise FileNotFoundError(f"there is no definition called {clean_name(name)}")
    d = json.loads(f.read_text(encoding="utf-8"))
    if not isinstance(d, dict) or d.get("format") != FORMAT:
        raise ValueError("this file is not a motus definition")
    d["name"] = f.parent.name
    return {"name": f.parent.name, "saved": _saved(f), "definition": d}


def definition_save(root: Path, name, definition, replace: bool = False) -> dict:
    """Writes runs/_graphs/<name>/definition.json. A definition of that name is replaced only when asked."""
    f = definition_file(root, name)
    d = clean_definition(definition, f.parent.name)
    if f.is_file() and not replace:
        return {"exists": True, "name": f.parent.name}
    f.parent.mkdir(parents=True, exist_ok=True)
    _write(f, d)
    return {"name": f.parent.name, "saved": _saved(f), "nodes": len(d["nodes"]), "path": str(f)}


def definition_rename(root: Path, name, to) -> dict:
    """The definition's folder under another name (what it has rendered and baked goes with it)."""
    a = definition_file(root, name)
    b = a.parent.parent / clean_name(to) / definition_file(root, to).name      # as typed: an existing folder's own letters are not taken
    if not a.is_file():
        raise FileNotFoundError(f"there is no definition called {clean_name(name)}")
    if a.parent.name == b.parent.name:
        return {"name": a.parent.name, "saved": _saved(a)}
    case_only = a.parent.name.lower() == b.parent.name.lower()       # one folder on Windows: by way of a third name
    if b.parent.exists() and not case_only:
        return {"exists": True, "name": b.parent.name}
    if case_only:
        mid = a.parent.with_name(a.parent.name + ".renaming")
        os.rename(a.parent, mid)
        os.rename(mid, b.parent)
    else:
        os.rename(a.parent, b.parent)
    d = json.loads(b.read_text(encoding="utf-8"))
    d["name"] = b.parent.name
    _write(b, d)
    return {"name": b.parent.name, "saved": _saved(b)}


# --------------------------------------------------------------------------- what comes out (07)
# runs/_graphs/<name>/out/ and nowhere else: still_<stamp>.png, canvas_<stamp>.png, video_<stamp>.mp4 (or
# the folder video_<stamp>/ of numbered PNG when ffmpeg is not there). Drawings only: the page sends what
# its view drew (lines, ground, geometry), never a frame of footage.
OUT = "out"
PNG = b"\x89PNG\r\n\x1a\n"
PNG_MAX = 120 * 1024 * 1024
FRAMES_MAX = 25 * 60 * 10       # ten minutes at 25 a second
KINDS_OUT = ("still", "canvas")
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def out_dir(root: Path, name) -> Path:
    """A definition's out folder (made when missing). One not named yet writes to Untitled."""
    base = graphs_dir(root).resolve()
    d = (base / clean_name(name or "Untitled") / OUT).resolve()
    if d.parent.parent != base:
        raise PermissionError("an output is written in runs/_graphs/ only")
    d.mkdir(parents=True, exist_ok=True)
    return d


def _png(data: bytes) -> bytes:
    if not isinstance(data, (bytes, bytearray)) or data[:8] != PNG:
        raise ValueError("not a PNG")
    if len(data) > PNG_MAX:
        raise ValueError("the picture is too large")
    return bytes(data)


def _stamp(d: Path, kind: str, ext: str = "") -> Path:
    """A name of now that is not taken: <kind>_<YYYYMMDD-HHMMSS>[-n]<ext>."""
    t = time.strftime("%Y%m%d-%H%M%S")
    for i in range(1, 1000):
        stem = f"{kind}_{t}" + (f"-{i}" if i > 1 else "")
        if not any((d / (stem + e)).exists() for e in {ext, "", ".mp4"}):
            return d / (stem + ext)
    raise RuntimeError("too many outputs in one second")


def _shown(root: Path, f: Path) -> str:
    return f.resolve().relative_to(Path(root).resolve()).as_posix()


def out_image(root: Path, name, data: bytes, kind: str = "still") -> dict:
    """The view's still, or the node canvas, as the page rendered it."""
    if kind not in KINDS_OUT:
        raise ValueError("a still or the canvas")
    data = _png(data)
    f = _stamp(out_dir(root, name), kind, ".png")
    f.write_bytes(data)
    return {"file": _shown(root, f), "path": str(f)}


def _frames(root: Path, name, token) -> Path:
    if not re.fullmatch(r"\d{8}-\d{6}(-\d{1,3})?", str(token or "")):
        raise ValueError("no such video")
    d = out_dir(root, name) / f"video_{token}"
    if not d.is_dir():
        raise ValueError("no such video")
    return d


MAKING = ".making"              # video_<token>.making beside a frames folder while its video is being made


def video_begin(root: Path, name) -> dict:
    """A new frames folder. One left by a video whose page closed mid-way (still marked as being made) goes
    first; frames kept as the result (no ffmpeg) are not marked and stay."""
    out = out_dir(root, name)
    for mark in out.glob("video_*" + MAKING):
        shutil.rmtree(mark.with_name(mark.name[:-len(MAKING)]), ignore_errors=True)
        mark.unlink(missing_ok=True)
    d = _stamp(out, "video")
    d.mkdir()
    d.with_name(d.name + MAKING).write_bytes(b"")
    return {"token": d.name[len("video_"):], "ffmpeg": bool(shutil.which("ffmpeg"))}


def video_frame(root: Path, name, token, i, data: bytes) -> dict:
    d, i = _frames(root, name, token), int(i)
    if not 0 <= i < FRAMES_MAX:
        raise ValueError("a frame out of range")
    (d / f"{i:06d}.png").write_bytes(_png(data))
    return {"frame": i}


def video_end(root: Path, name, token, fps=25, cancel: bool = False) -> dict:
    """Every frame is in: an MP4 beside the folder, which then goes; without ffmpeg the frames stay.
    cancel: the frames go, nothing else is written."""
    d = _frames(root, name, token)
    n = len(list(d.glob("*.png")))
    d.with_name(d.name + MAKING).unlink(missing_ok=True)       # no longer being made, whatever follows
    if cancel or not n:
        shutil.rmtree(d, ignore_errors=True)
        return {"cancelled": True}
    fps = min(120, max(1, int(fps)))
    if not shutil.which("ffmpeg"):
        return {"file": _shown(root, d), "path": str(d), "frames": n, "video": False}
    out = d.with_name(d.name + ".mp4")
    tmp = d / "part.mp4"
    r = subprocess.run(
        ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-framerate", str(fps), "-start_number", "0",
         "-i", str(d / "%06d.png"), "-vf", "crop=trunc(iw/2)*2:trunc(ih/2)*2", "-c:v", "libx264", "-preset", "medium",
         "-crf", "16", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(tmp)],
        capture_output=True, text=True, check=False, stdin=subprocess.DEVNULL, creationflags=NO_WINDOW)
    if r.returncode != 0:
        tmp.unlink(missing_ok=True)
        return {"file": _shown(root, d), "path": str(d), "frames": n, "video": False,
                "note": "ffmpeg: " + r.stderr.strip()[-300:]}
    tmp.replace(out)
    shutil.rmtree(d, ignore_errors=True)
    return {"file": _shown(root, out), "path": str(out), "frames": n, "video": True}


# --------------------------------------------------------------------------- bake (07): geometry as files
# out/bake_<stamp>/: <label>.3dm (rhino.write_3dm: the paths as curves with their speed segments and samples,
# the meshes on a layer, loose points as a cloud), houdini/points.csv (a column a datum) with houdini_import.py
# (exports.write_houdini_script: curves with point attributes) and the meshes and points as .ply in Houdini's
# axes (live_cloud.ply_bytes for points). The page sends what its definition gave: geometry and its data only.
BAKE_POINTS_MAX = 4_000_000
BAKE_FPS = 25.0
OWN = {"track_id", "class", "frame", "time_s", "x", "y", "z", "vx", "vy", "speed", "heading", "predicted", "group", "camera"}


def _label(s, fallback: str = "bake") -> str:
    s = re.sub(r"\s+", " ", re.sub(r"[^A-Za-z0-9 _-]+", "", str(s or ""))).strip(" .-_")[:40].strip()
    return s if s and s.lower() not in RESERVED else fallback


def _arr(s, dtype, width: int = 1) -> np.ndarray:
    a = np.frombuffer(base64.b64decode(str(s or ""), validate=True), dtype)
    if len(a) % width or len(a) > 3 * BAKE_POINTS_MAX:
        raise ValueError("the geometry is not as expected")
    return a.reshape(-1, width) if width > 1 else a


def _datum(c, n: int):
    """A datum the page sent ({v: float32, names?}) as n values: numbers, or the names they stand for."""
    c = c if isinstance(c, dict) else {}
    v = _arr(c.get("v"), "<f4")
    if len(v) != n:
        raise ValueError("a datum does not match its paths")
    names = c.get("names")
    if isinstance(names, list) and names:
        names = [str(x)[:60] for x in names[:4096]]
        return np.array(names, object)[np.clip(np.nan_to_num(v).astype(int), 0, len(names) - 1)]
    return np.nan_to_num(v.astype(float))


def _column(name) -> str:
    return re.sub(r"[^A-Za-z0-9_]+", "_", str(name))[:40].strip("_") or "datum"


def _numbers(d: dict, k: str):
    return d[k] if k in d and d[k].dtype != object else None


def _bake_points(batches, centre):
    """The paths as points.csv rows (the columns the repo's writers read), every other datum a column of its own."""
    import pandas as pd

    cx, cy, cz = centre
    frames, next_id = [], 1
    for b in batches if isinstance(batches, list) else []:
        P, start = _arr(b.get("P"), "<f4", 3).astype(float), _arr(b.get("start"), "<u4").astype(np.int64)
        n, m = len(P), len(start) - 1
        if m < 1 or start[0] != 0 or start[-1] != n or (np.diff(start) < 0).any():
            raise ValueError("the paths are not as expected")
        size = np.diff(start)
        of = np.repeat(np.arange(m), size)
        idx = np.arange(n) - np.repeat(start[:-1], size)
        pt = {str(k): _datum(c, n) for k, c in (b.get("point") or {}).items()}
        pa = {str(k): _datum(c, m)[of] for k, c in (b.get("path") or {}).items()}
        t = _numbers(pt, "time")
        t = idx / BAKE_FPS if t is None else t
        vx, vy = np.zeros(n), np.zeros(n)
        for a, e in zip(start[:-1], start[1:]):
            if e - a > 1:
                dt = np.gradient(t[a:e])
                with np.errstate(divide="ignore", invalid="ignore"):
                    vx[a:e] = np.nan_to_num(np.gradient(P[a:e, 0]) / np.where(dt > 0, dt, np.nan))
                    vy[a:e] = np.nan_to_num(np.gradient(P[a:e, 1]) / np.where(dt > 0, dt, np.nan))
        speed, heading = _numbers(pt, "speed"), _numbers(pt, "heading")
        kind, flags = pt.get("kind"), _numbers(pt, "flags")
        cls = pa["class"].astype(str) if "class" in pa else np.full(n, "path", object)
        guess = ((kind.astype(str) != "solid") if kind is not None and kind.dtype == object
                 else (flags.astype(int) & 1).astype(bool) if flags is not None else np.zeros(n, bool))
        df = pd.DataFrame({
            "track_id": next_id + of, "class": cls, "frame": idx, "time_s": np.round(t, 3),
            "x": np.round(P[:, 0] + cx, 3), "y": np.round(P[:, 1] + cy, 3), "vx": vx.round(3), "vy": vy.round(3),
            "speed": np.round(np.hypot(vx, vy) if speed is None else speed, 3),
            "heading": np.round((np.degrees(np.arctan2(vx, vy)) + 360.0) % 360.0 if heading is None else heading, 1),
            "predicted": guess, "group": cls, "z": np.round(P[:, 2] + cz, 3),
            "camera": pa["camera"].astype(str) if "camera" in pa else np.full(n, "", object)})
        for k, v in list(pt.items()) + list(pa.items()):
            if k not in ("time", "speed", "heading", "class", "camera", "tone"):
                c = _column(k)
                df[c + "_" if c in OWN or c in df else c] = v if v.dtype == object else np.round(v, 4)
        frames.append(df)
        next_id += m
    cols = ["track_id", "class", "frame", "time_s", "x", "y", "vx", "vy", "speed", "heading", "predicted", "group", "z", "camera"]
    return pd.concat(frames, ignore_index=True) if frames else pd.DataFrame({c: [] for c in cols})


def _mesh_ply(P: np.ndarray, tri: np.ndarray, rgb: np.ndarray, comment: str) -> bytes:
    """A mesh as a binary .ply: live_cloud.ply_bytes' vertices (x y z float, red green blue uchar) and its faces."""
    from .live_cloud import ply_bytes

    head, _, body = ply_bytes(P, rgb, comment).partition(b"end_header\n")
    f = np.zeros(len(tri), [("n", "u1"), ("v", "<i4", 3)])
    f["n"], f["v"] = 3, tri
    return head + f"element face {len(tri)}\nproperty list uchar int vertex_indices\nend_header\n".encode("ascii") + body + f.tobytes()


def _white(n: int) -> np.ndarray:
    return np.full((n, 3), 255, np.uint8)


def _yup(P: np.ndarray) -> np.ndarray:
    """houdini_import.py's axes: Easting +X, height +Y, Northing -Z."""
    return np.column_stack([P[:, 0], P[:, 2], -P[:, 1]])


def bake(root: Path, name, body: dict) -> dict:
    """What a definition gave, as files for Rhino and Houdini in out/bake_<stamp>/. body: {label, centre [E, N, Z0],
    paths [{P, start, point {name: {v, names?}}, path {...}}], meshes [{P, tri, colour?}], points [P]}; arrays as
    base64 (float32, uint32, uint8), positions in the page's metres from centre. Neither program is started."""
    from types import SimpleNamespace

    from . import exports
    from .live_cloud import ply_bytes
    from .rhino import write_3dm

    if not isinstance(body, dict):
        raise ValueError("nothing to bake")
    label = _label(body.get("label"))
    c = body.get("centre") if isinstance(body.get("centre"), list) and len(body.get("centre")) == 3 else [0, 0, 0]
    centre = [float(v) if _number(v) else 0.0 for v in c]
    try:
        points = _bake_points(body.get("paths"), centre)
        meshes = []
        for g in body.get("meshes") if isinstance(body.get("meshes"), list) else []:
            P, tri = _arr(g.get("P"), "<f4", 3).astype(float), _arr(g.get("tri"), "<u4", 3).astype(np.int64)
            if not len(P) or not len(tri) or tri.max() >= len(P):
                continue
            rgb = _arr(g.get("colour"), "u1", 3) if g.get("colour") else None
            meshes.append({"label": f"mesh {len(meshes) + 1}", "P": P, "tri": tri, "rgb": rgb if rgb is not None and len(rgb) == len(P) else None})
        loose = [_arr(p, "<f4", 3).astype(float) for p in (body.get("points") if isinstance(body.get("points"), list) else [])]
    except (AttributeError, TypeError, KeyError) as e:
        raise ValueError("the geometry is not as expected") from e
    loose = np.vstack(loose) if loose else np.zeros((0, 3))
    paths = int(points.track_id.nunique()) if len(points) else 0
    if not paths and not meshes and not len(loose):
        raise ValueError("nothing to bake: no paths, meshes or points")
    if len(points) + len(loose) + sum(len(g["P"]) for g in meshes) > BAKE_POINTS_MAX:
        raise ValueError("too much to bake at once")

    d = _stamp(out_dir(root, name), "bake")
    hou = d / "houdini"
    hou.mkdir(parents=True)
    groups = {g: SimpleNamespace(name=g, speed_range=(0.0, max(float(np.percentile(points.speed[points.group == g], 95)), 0.1)))
              for g in (sorted(points.group.unique()) if len(points) else [])}
    cfg = SimpleNamespace(groups=groups or {"path": SimpleNamespace(name="path", speed_range=(0.0, 1.0))})
    cams = [k for k in (sorted(points.camera.unique()) if len(points) else []) if k]
    clouds = [{"camera": "", "label": "points", "P": loose, "rgb": _white(len(loose))}] if len(loose) else []
    files = [write_3dm(d / f"{label}.3dm", points, {}, centre[:2], centre[2], cfg, 1.0, title=label,
                       by_camera={k: k for k in cams} if cams and (points.camera != "").all() else None, clouds=clouds, meshes=meshes)]
    if paths:
        exports.write_points_csv(points, hou / "points.csv")
        exports.write_houdini_script(hou / "houdini_import.py", hou / "points.csv", centre[:2], cfg, z0=centre[2])
        files += [hou / "points.csv", hou / "houdini_import.py"]
    for i, g in enumerate(meshes):
        f = hou / f"{label}_mesh_{i + 1}.ply"
        f.write_bytes(_mesh_ply(_yup(g["P"]), g["tri"], _white(len(g["P"])) if g["rgb"] is None else g["rgb"], f"motus {label}: Y up"))
        files.append(f)
    if len(loose):
        f = hou / f"{label}_points.ply"
        f.write_bytes(ply_bytes(_yup(loose), _white(len(loose)), f"motus {label}: Y up"))
        files.append(f)
    meta = {"definition": clean_name(name or "Untitled"), "label": label, "centre": centre, "epsg": 27700, "paths": paths,
            "path_points": int(len(points)), "meshes": len(meshes), "points": int(len(loose)),
            "files": [f.relative_to(d).as_posix() for f in files]}
    (d / "meta.json").write_text(json.dumps(meta, indent=1), encoding="utf-8")
    return {"file": _shown(root, d), "path": str(d), **{k: meta[k] for k in ("paths", "path_points", "meshes", "points", "files")}}
