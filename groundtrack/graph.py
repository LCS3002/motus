"""motus · Nodes: what the node editor's page (desktop_web/graph/) asks of the app.

A saved pass (live_passes) as the page reads it: every drawn point of every camera in one local frame
(metres from the drawing's own centre, float32), with its speed, time, heading, kind and cause, the
paths' starts, lengths and cameras, the speed ramp and one camera's aerial. The pass is read only, and
the tracks leave this computer no more than Live's do (the app's own local server).
plans/node_editor/04_view_and_sources.md.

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


def _b64(a) -> str:
    return base64.b64encode(np.ascontiguousarray(a).tobytes()).decode("ascii")


def when(pass_id: str) -> str:
    """A pass id (YYYYMMDD-HHMMSS) as it reads: 17 Nov 21:46."""
    try:
        return f"{int(pass_id[6:8])} {MONTHS[int(pass_id[4:6]) - 1]} {pass_id[9:11]}:{pass_id[11:13]}"
    except (ValueError, IndexError):
        return pass_id


def pass_index(passes: list[dict]) -> list[dict]:
    """live_passes.list_passes' rows as the Pass node lists them."""
    return [{"id": p["id"], "run": p["run"], "when": when(str(p["id"])), "cameras": p.get("cameras") or [],
             "duration": p.get("duration_s") or p.get("clock_s") or 0} for p in passes]


def _aerial(cam: dict, cx: float, cy: float) -> dict | None:
    from PIL import Image

    a = (cam.get("scene") or {}).get("aerial") or {}
    f = Path(cam["run"]) / "live" / str(a.get("file") or "")
    if not a.get("extent") or not f.is_file():
        return None
    im = Image.open(f).convert("L").resize((AERIAL_PX, AERIAL_PX), Image.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=80)
    e, ox, oy = a["extent"], cam["origin"][0] - cx, cam["origin"][1] - cy       # x0, x1, y0, y1 from the camera's origin
    return {"jpg": "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode("ascii"),
            "extent": [round(ox + e[0], 2), round(ox + e[1], 2), round(oy + e[2], 2), round(oy + e[3], 2)]}


def pass_data(run: Path, pass_id: str, root: Path | None = None) -> dict:
    """The pass for the page (the keys of the page's graph.js: P, S, F, T, V, H, K, C, start, len, cam, ramp)."""
    from .colors import cmap
    from .live_pass_export import pass_points
    from .live_passes import read_pass

    run = Path(run)
    df, cams = pass_points(run, pass_id, root)
    if df is None or not len(df):
        raise ValueError("this pass has no drawn points")
    df = df.sort_values(["track_id", "frame"]).reset_index(drop=True)
    names = sorted(df.camera.astype(str).unique())
    cam_of = df.camera.astype(str).map({c: i for i, c in enumerate(names)}).to_numpy()
    solid = (df.kind == "solid").to_numpy()
    ref = solid if solid.any() else np.ones(len(df), bool)
    cx, cy = float(df.x[ref].median()), float(df.y[ref].median())
    z0 = float(np.percentile(np.nan_to_num(df.z.to_numpy()), 10))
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
    ramp = (cmap()(np.linspace(0, 1, 256))[:, :3] * 255).round().astype(np.uint8)
    kind = df.kind.astype(str).map({k: i for i, k in enumerate(KINDS)}).fillna(0).to_numpy().astype(np.uint8)
    cause = df.cause.astype(str).map({k: i for i, k in enumerate(CAUSES)}).fillna(0).to_numpy().astype(np.uint8)
    classes = sorted(df["class"].astype(str).unique()) if "class" in df else ["person"]      # a path's class: the view draws a bird beige
    cls = (df["class"].astype(str).map({c: i for i, c in enumerate(classes)}).to_numpy() if "class" in df else np.zeros(len(df), int))[start]
    most = max(cams, key=lambda c: c.get("drawn") or 0)                      # the aerial of the camera that drew most
    site = read_pass(run, pass_id).get("site") or run.parent.name
    return {
        "site": str(site)[:1].upper() + str(site)[1:], "run": f"{run.parent.name}/{run.name}", "id": pass_id, "when": when(pass_id),
        "cameras": names, "kinds": KINDS, "causes": CAUSES, "K": _b64(kind), "C": _b64(cause),
        "H": _b64(np.nan_to_num(df.heading.to_numpy()).astype("<f4")),
        "centre": [round(cx, 2), round(cy, 2), round(z0, 2)], "points": int(len(df)), "paths": int(len(start)),
        "duration": round(float(df.time_s.max()), 2),
        "P": _b64(np.column_stack([x, y, z]).astype("<f4")), "S": _b64((speed * 255).round().astype(np.uint8)),
        "F": _b64(flags), "T": _b64(df.time_s.to_numpy().astype("<f4")), "V": _b64(v.astype("<f4")),
        "start": _b64(np.append(start, len(df)).astype("<u4")), "len": _b64(length.astype("<f4")),
        "cam": _b64(cam_of[start].astype(np.uint8)), "cls": _b64(cls.astype(np.uint8)), "classes": classes, "ramp": _b64(ramp), "aerial": _aerial(most, cx, cy),
        # each camera's Live package (the view makes its ground as Live does) and where its frame sits in the page's
        "grounds": [{"name": c["name"], "run": str(c["run"]),
                     "offset": [round(c["origin"][0] - cx, 3), round(c["origin"][1] - cy, 3), round(c["origin"][2] - z0, 3)]}
                    for c in cams if c.get("drawn")],
    }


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


def video_begin(root: Path, name) -> dict:
    d = _stamp(out_dir(root, name), "video")
    d.mkdir()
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
