"""Live's photo mode: a render too large for one canvas, sent in tiles and put together here (29 Nov 2026, the user: "a
photo mode with plan, axo, perspective modes to render properly", "must enable ultra high res").

The page renders the frame tile by tile (the camera's view offset) and posts each tile's pixels as they came off the
canvas (RGBA, rows bottom-up). begin -> an id and the image held in memory; tile -> its pixels placed; end -> the PNG
written with a .json beside it (every setting the page used, so a render can be made again).
Saved under runs/_photos/<yyyymmdd>/<name>.png (a name taken is numbered on).
Background black: RGB. Transparent: alpha from brightness, so the PNG over black is the black render exactly.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import threading
import time
import uuid
from pathlib import Path

import numpy as np

MAX_SIDE = 32768
MAX_PIXELS = 300_000_000           # 24K at 16:9, A0 at 400 dpi (A0 at 600 dpi is 558 Mpx: too large)
NAME_RE = re.compile(r"[^A-Za-z0-9._-]+")


class Photos:
    def __init__(self, root: Path):
        self.root = Path(root)
        self.jobs: dict[str, dict] = {}
        self.lock = threading.Lock()

    def begin(self, body: dict) -> dict:
        w, h = int(body.get("w") or 0), int(body.get("h") or 0)
        if not (16 <= w <= MAX_SIDE and 16 <= h <= MAX_SIDE) or w * h > MAX_PIXELS:
            raise ValueError(f"{w} x {h}: at most {MAX_SIDE} px a side and {MAX_PIXELS // 1_000_000} Mpx")
        bg = body.get("bg") or "black"
        if bg not in ("black", "transparent"):
            raise ValueError("bg: black or transparent")
        name = NAME_RE.sub("_", str(body.get("name") or "photo")).strip("._") or "photo"
        with self.lock:
            for k in [k for k, j in self.jobs.items() if time.time() - j["t"] > 3600]:
                del self.jobs[k]                            # an abandoned render
            pid = uuid.uuid4().hex[:12]
            self.jobs[pid] = {"w": w, "h": h, "bg": bg, "name": name, "t": time.time(), "done": 0,
                              "img": np.zeros((h, w, 4), np.uint8), "settings": body.get("settings") or {}}
        return {"id": pid}

    def tile(self, q: dict, data: bytes) -> dict:
        j = self.jobs.get(str(q.get("id")))
        if j is None:
            raise ValueError("no such render (begin first)")
        x, y, w, h = (int(q[k]) for k in ("x", "y", "w", "h"))
        if x < 0 or y < 0 or w <= 0 or h <= 0 or x + w > j["w"] or y + h > j["h"]:
            raise ValueError("the tile is outside the image")
        if len(data) != 4 * w * h:
            raise ValueError(f"the tile has {len(data)} bytes, not {4 * w * h}")
        j["img"][y:y + h, x:x + w] = np.frombuffer(data, np.uint8).reshape(h, w, 4)[::-1]   # rows came bottom-up
        j["done"] += 1
        j["t"] = time.time()
        return {"ok": True, "done": j["done"]}

    def end(self, body: dict) -> dict:
        from PIL import Image

        pid = str(body.get("id"))
        with self.lock:
            j = self.jobs.pop(pid, None)
        if j is None:
            raise ValueError("no such render")
        img = j.pop("img")
        if j["bg"] == "transparent":
            for y in range(0, img.shape[0], 512):                      # in bands: a 300 Mpx render stays in memory once
                band = img[y:y + 512]
                rgb = band[..., :3].astype(np.float32)
                a = rgb.max(axis=2)
                with np.errstate(divide="ignore", invalid="ignore"):
                    straight = np.where(a[..., None] > 0, rgb * 255.0 / np.maximum(a[..., None], 1), 0)
                band[..., :3] = np.clip(straight + 0.5, 0, 255).astype(np.uint8)
                band[..., 3] = a.astype(np.uint8)
            im = Image.fromarray(img, "RGBA")
        else:
            im = Image.fromarray(np.ascontiguousarray(img[..., :3]), "RGB")
        day = time.strftime("%Y%m%d")
        folder = self.root / "runs" / "_photos" / day
        folder.mkdir(parents=True, exist_ok=True)
        path = folder / f"{j['name']}.png"
        k = 2
        while path.exists():
            path = folder / f"{j['name']}_{k}.png"
            k += 1
        dpi = (j["settings"].get("output") or {}).get("dpi")
        im.save(path, compress_level=3, **({"dpi": (dpi, dpi)} if dpi else {}))
        meta = {"format": "motus-live-photo", "version": 1, "file": path.name, "w": j["w"], "h": j["h"], "bg": j["bg"],
                "made": time.strftime("%Y-%m-%dT%H:%M:%S"), "settings": j["settings"]}
        path.with_suffix(".json").write_text(json.dumps(meta, indent=1, ensure_ascii=False), encoding="utf-8")
        return {"path": str(path), "json": str(path.with_suffix(".json")), "w": j["w"], "h": j["h"]}

    def cancel(self, body: dict) -> dict:
        with self.lock:
            self.jobs.pop(str(body.get("id")), None)
        return {"ok": True}

    def open(self, body: dict) -> dict:
        """A render shown (29 Nov, the user: Open and Folder did not open): the PNG as a double-click would, or its
        folder in Explorer with it selected. Only what is under runs/_photos/."""
        folder = (self.root / "runs" / "_photos").resolve()
        path = Path(str(body.get("path") or "")).resolve()
        if folder not in path.parents or path.suffix.lower() not in (".png", ".json") or not path.is_file():
            raise PermissionError("only a render in runs/_photos/")
        if sys.platform.startswith("win"):
            if body.get("folder"):
                subprocess.Popen(["explorer", f"/select,{path}"])     # noqa: S603, S607 (local desktop action)
            else:
                os.startfile(str(path))                                # noqa: S606
        else:
            subprocess.Popen(["open" if sys.platform == "darwin" else "xdg-open", str(path.parent if body.get("folder") else path)])
        return {"ok": True}

    def post(self, body: dict) -> dict:
        act = body.get("action")
        if act == "begin":
            return self.begin(body)
        if act == "end":
            return self.end(body)
        if act == "cancel":
            return self.cancel(body)
        if act == "open":
            return self.open(body)
        raise ValueError("action: begin, end, cancel or open")
