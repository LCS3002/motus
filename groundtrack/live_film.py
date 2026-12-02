"""Live's film mode (desktop_web/live/film.js): its films and the footage its opening plays.

The opening (as the portfolio film, runs/_portfolio/_tools/film.py): a clip on a plane in front of its camera, slowed
to about a fifth, the trackers fading in over it. A browser cannot make in-between frames, so they are made here once,
as film.py made them: optical flow both ways (DIS, medium) between neighbouring frames, `SUB` frames for each frame of
the clip. A: Live's own blurred video (live/video.mp4); B: the tracked overlay drawn over it (videos/overlay_film.mp4,
runs/_portfolio/_tools/overlay_film.py), matched to A's exposure frame by frame (the overlay dims the picture).
Written to runs/_film/assets/<clip>_<f0>-<f1>_A.mp4 / _B.mp4 (frame j = the clip's frame f0 + j / SUB, at a nominal
30 fps) and <clip>_<f0>-<f1>.json. Nothing leaves the machine.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
from pathlib import Path

FILMS = Path("runs") / "_film"
SUB = 4                                   # in-between frames per frame of the clip
OUT_W, OUT_H = 1280, 720
NAME_RE = re.compile(r"^[A-Za-z0-9_.-]{1,96}$")
PRIVACY = 3                               # the opening's own blur pass (a footage made without it is made again); 3: B's drawing kept sharp


def asset_path(root: Path, name: str) -> Path:
    if not NAME_RE.match(name or "") or ".." in name:
        raise ValueError(f"not a film asset: {name!r}")
    p = Path(root) / FILMS / "assets" / name
    if not p.is_file():
        raise FileNotFoundError(name)
    return p


def _writer(path: Path, w: int, h: int):
    if not shutil.which("ffmpeg"):
        raise RuntimeError("ffmpeg is not on PATH")
    return subprocess.Popen(
        ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{w}x{h}",
         "-r", "30", "-i", "-", "-c:v", "libx264", "-preset", "medium", "-crf", "15", "-pix_fmt", "yuv420p",
         "-g", "8", "-movflags", "+faststart", str(path)],
        stdin=subprocess.PIPE, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))


def _privacy(root: Path, A: list, B: list, log=print) -> None:
    """Every person in the opening's footage blurred (the user: blur people). Live's video blurs those its tracker saw;
    someone cut by the frame's edge can be missed there. Found again on each frame of A (YOLO, people, low confidence),
    each box grown and held 3 frames either side, and blurred in A and B alike (debug_video.blur_boxes, Live's blur).
    B's drawing (the boxes, dots and trails: where B, already at A's exposure, differs from A) is laid back on top after
    the blur, sharp (the user, 2 Dec: the first footage showed no tracking outlines; the blur had smeared them)."""
    import cv2
    import numpy as np
    from ultralytics import YOLO
    from .debug_video import blur_boxes

    w = Path(root) / "models" / "yolo26m.pt"
    model = YOLO(str(w) if w.is_file() else "yolo26m.pt")
    found = []
    for i in range(0, len(A), 8):
        for r in model.predict(A[i:i + 8], imgsz=1280, conf=0.08, classes=[0], verbose=False):
            found.append(r.boxes.xyxy.cpu().numpy() if r.boxes is not None and len(r.boxes) else np.zeros((0, 4)))
    hold, n = 3, 0
    for i in range(len(A)):
        bs = [found[j] for j in range(max(0, i - hold), min(len(A), i + hold + 1)) if len(found[j])]
        if not bs:
            continue
        b = np.concatenate(bs)
        drawn = cv2.dilate((np.abs(B[i].astype(np.int16) - A[i].astype(np.int16)).max(2) > 45).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
        sharp = B[i][drawn]
        bw, bh = b[:, 2] - b[:, 0], b[:, 3] - b[:, 1]
        g = np.stack([b[:, 0] - 0.15 * bw, b[:, 1] - 0.1 * bh, b[:, 2] + 0.15 * bw, b[:, 3] + 0.1 * bh], 1)
        blur_boxes(A[i], g)
        blur_boxes(B[i], g)
        B[i][drawn] = sharp
        n += len(found[i])
    log(f"opening footage: {n} people blurred again over {len(A)} frames")


def opening_footage(root: Path, run: Path, f0: int, f1: int, log=print) -> dict:
    """The opening's footage of camera run `run` (a run dir with live/video.mp4): its frames f0..f1 with SUB-1 frames
    between each, A (the clip) and B (the tracked overlay, matched to A). Made once (kept while the files exist)."""
    import cv2
    import numpy as np

    run = Path(run)
    clip = run.parent.name if run.name.startswith("v") else run.name
    f0, f1 = int(f0), int(f1)
    if not 0 <= f0 < f1:
        raise ValueError("frames: 0 <= f0 < f1")
    out = Path(root) / FILMS / "assets"
    stem = f"{clip}_{f0}-{f1}"
    head = out / f"{stem}.json"
    if head.is_file() and (out / f"{stem}_A.mp4").is_file() and (out / f"{stem}_B.mp4").is_file():
        info = json.loads(head.read_text(encoding="utf-8"))
        if info.get("privacy") == PRIVACY:
            return info
    va, vb = run / "live" / "video.mp4", run / "videos" / "overlay_film.mp4"
    if not va.is_file():
        raise FileNotFoundError(f"{va}: no clip")
    if not vb.is_file():
        raise FileNotFoundError(f"{vb}: no tracked overlay (runs/_portfolio/_tools/overlay_film.py makes it)")

    def frames(p):
        cap = cv2.VideoCapture(str(p))
        cap.set(cv2.CAP_PROP_POS_FRAMES, f0)
        got = []
        for _ in range(f1 - f0 + 1):
            ok, im = cap.read()
            if not ok:
                break
            got.append(cv2.resize(im, (OUT_W, OUT_H), interpolation=cv2.INTER_AREA))
        fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
        cap.release()
        return got, fps

    A, fps = frames(va)
    B, _ = frames(vb)
    n = min(len(A), len(B))
    if n < 2:
        raise ValueError("the clip has fewer than 2 frames there")
    A, B = A[:n], B[:n]
    for i in range(n):                                   # the overlay at the clip's exposure (film.py footage())
        a, b = A[i].astype(np.float32), B[i].astype(np.float32)
        mA, sA = a.reshape(-1, 3).mean(0), a.reshape(-1, 3).std(0)
        mB, sB = b.reshape(-1, 3).mean(0), b.reshape(-1, 3).std(0) + 1e-3
        B[i] = np.clip((b - mB) / sB * sA + mA, 0, 255).astype(np.uint8)
    _privacy(Path(root), A, B, log)
    mean = float(np.mean([a.mean() for a in A]))
    out.mkdir(parents=True, exist_ok=True)
    dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
    gx, gy = np.meshgrid(np.arange(OUT_W, dtype=np.float32), np.arange(OUT_H, dtype=np.float32))
    half = (OUT_W // 2, OUT_H // 2)
    tmp = {k: out / f"{stem}_{k}.part.mp4" for k in "AB"}
    wr = {k: _writer(tmp[k], OUT_W, OUT_H) for k in "AB"}
    try:
        for i in range(n):
            for k, src in (("A", A), ("B", B)):
                wr[k].stdin.write(src[i].tobytes())
                if i + 1 == n:
                    continue
                p, q = src[i], src[i + 1]
                gp, gq = (cv2.cvtColor(cv2.resize(x, half), cv2.COLOR_BGR2GRAY) for x in (p, q))
                fab = cv2.resize(dis.calc(gp, gq, None), (OUT_W, OUT_H)) * 2.0
                fba = cv2.resize(dis.calc(gq, gp, None), (OUT_W, OUT_H)) * 2.0
                for s in range(1, SUB):
                    t = s / SUB
                    wa = cv2.remap(p, gx - t * fab[..., 0], gy - t * fab[..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
                    wb = cv2.remap(q, gx - (1 - t) * fba[..., 0], gy - (1 - t) * fba[..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
                    wr[k].stdin.write(cv2.addWeighted(wa, 1 - t, wb, t, 0).tobytes())
            if (i + 1) % 40 == 0:
                log(f"opening footage {clip}: frame {i + 1}/{n}")
    finally:
        for k in "AB":
            wr[k].stdin.close()
            wr[k].wait()
    for k in "AB":
        if wr[k].returncode != 0:
            raise RuntimeError(f"ffmpeg failed on {tmp[k].name}")
        os.replace(tmp[k], out / f"{stem}_{k}.mp4")
    info = {"clip": clip, "run": str(run), "f0": f0, "f1": f0 + n - 1, "sub": SUB, "fps": fps, "frames": (n - 1) * SUB + 1,
            "width": OUT_W, "height": OUT_H, "A": f"{stem}_A.mp4", "B": f"{stem}_B.mp4", "privacy": PRIVACY,
            "mean": round(mean, 2)}
    head.write_text(json.dumps(info, indent=1), encoding="utf-8")
    return info
