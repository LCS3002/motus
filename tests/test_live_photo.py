"""Live's photo mode (29 Nov 2026, the user: plan, axo, elevations and perspective "to render properly", line weights and
looks "precisely", the colour gradient remapped, frame and FOV, "ultra high res"). The app's side (live_photo: tiles put
together into a PNG and its settings), the speed ramp's mapping (projection.js, in node) and the page's wiring."""
import json
import shutil
import subprocess
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

from groundtrack.live_photo import MAX_PIXELS, MAX_SIDE, Photos

ROOT = Path(__file__).resolve().parents[1]
LIVE = ROOT / "groundtrack" / "desktop_web" / "live"


def tiles_of(img, tw, th):
    """img (h, w, 4) cut into tiles as the page sends them: rows bottom-up (as WebGL reads them)."""
    h, w = img.shape[:2]
    for y in range(0, h, th):
        for x in range(0, w, tw):
            t = img[y:y + th, x:x + tw]
            yield x, y, t.shape[1], t.shape[0], np.ascontiguousarray(t[::-1]).tobytes()


def test_tiles_make_the_whole_image_and_its_settings(tmp_path):
    rng = np.random.default_rng(1)
    img = rng.integers(0, 256, (70, 101, 4), dtype=np.uint8)
    img[..., 3] = 255
    P = Photos(tmp_path)
    settings = {"view": "plan", "scale": "1:500", "output": {"w": 101, "h": 70, "dpi": 300}}
    pid = P.post({"action": "begin", "w": 101, "h": 70, "bg": "black", "name": "trafalgar plan/1", "settings": settings})["id"]
    for x, y, w, h, b in tiles_of(img, 40, 32):                       # uneven tiles at the right and the bottom
        P.tile({"id": pid, "x": x, "y": y, "w": w, "h": h}, b)
    r = P.post({"action": "end", "id": pid, "wait": True})
    out = Path(r["path"])
    assert out.parent.parent == tmp_path / "runs" / "_photos" and out.name == "trafalgar_plan_1.png"
    got = np.asarray(Image.open(out))
    assert got.shape == (70, 101, 3) and (got == img[..., :3]).all()
    assert Image.open(out).info["dpi"][0] == pytest.approx(300, abs=0.5)
    meta = json.loads(out.with_suffix(".json").read_text(encoding="utf-8"))
    assert meta["format"] == "motus-live-photo" and meta["settings"] == settings and (meta["w"], meta["h"]) == (101, 70)
    # the same name again: numbered on, nothing overwritten
    pid = P.post({"action": "begin", "w": 16, "h": 16, "name": "trafalgar plan/1"})["id"]
    assert Path(P.post({"action": "end", "id": pid, "wait": True})["path"]).name == "trafalgar_plan_1_2.png"


def test_transparent_is_the_black_render_over_black(tmp_path):
    rng = np.random.default_rng(2)
    rgb = rng.integers(0, 256, (20, 24, 3), dtype=np.uint8)
    rgb[:5] = 0                                                       # black: fully transparent
    img = np.dstack([rgb, np.full((20, 24), 255, np.uint8)])
    P = Photos(tmp_path)
    pid = P.post({"action": "begin", "w": 24, "h": 20, "bg": "transparent"})["id"]
    for x, y, w, h, b in tiles_of(img, 24, 20):
        P.tile({"id": pid, "x": x, "y": y, "w": w, "h": h}, b)
    got = np.asarray(Image.open(P.post({"action": "end", "id": pid, "wait": True})["path"])).astype(float)
    assert got.shape == (20, 24, 4)
    a = got[..., 3:] / 255
    assert (got[:5, :, 3] == 0).all()
    assert np.abs(got[..., :3] * a - rgb).max() <= 1.0                # over black: the render, to a level
    assert (got[..., 3] == rgb.max(axis=2)).all()


def test_wrong_sizes_and_tiles_are_refused(tmp_path):
    P = Photos(tmp_path)
    for w, h in [(MAX_SIDE + 1, 100), (100, 8), (20000, 20000)]:     # a side too long, too small, too many pixels
        assert w * h > MAX_PIXELS or max(w, h) > MAX_SIDE or min(w, h) < 16
        with pytest.raises(ValueError):
            P.post({"action": "begin", "w": w, "h": h})
    pid = P.post({"action": "begin", "w": 32, "h": 32})["id"]
    with pytest.raises(ValueError):
        P.tile({"id": pid, "x": 20, "y": 0, "w": 16, "h": 16}, bytes(4 * 16 * 16))   # past the right edge
    with pytest.raises(ValueError):
        P.tile({"id": pid, "x": 0, "y": 0, "w": 16, "h": 16}, bytes(10))             # not its bytes
    with pytest.raises(ValueError):
        P.tile({"id": "nope", "x": 0, "y": 0, "w": 16, "h": 16}, bytes(4 * 16 * 16))
    assert P.post({"action": "cancel", "id": pid}) == {"ok": True} and pid not in P.jobs
    with pytest.raises(ValueError):
        P.post({"action": "begin", "w": 32, "h": 32, "bg": "white"})


RAMP_JS = r"""
import { pathToFileURL } from "node:url";
const P = await import(pathToFileURL(process.argv[2] + "/projection.js").href);
const c = (v, lo, hi) => Array.from(P.rampColor(v, new Float32Array(3), 0, lo, hi)).map((x) => +x.toFixed(5));
const old = (v, lo = 1, hi = 40) => {                       // the ramp as it was before the mapping
  let x = Math.log(Math.max(v, 1e-6) / lo) / Math.log(hi / lo); x = x > 0 ? (x < 1 ? x : 1) : 0;
  const i = 3 * Math.min(255, Math.floor(x * 256)); return [P.RAMP[i], P.RAMP[i + 1], P.RAMP[i + 2]].map((x) => +x.toFixed(5));
};
const speeds = [0.2, 1, 1.4, 3, 7.5, 20, 40, 90];
const out = { same: speeds.every((v) => JSON.stringify(c(v)) === JSON.stringify(old(v))) };
P.setRampMap({ lo: 0.5, hi: 10, log: false, gamma: 1, invert: false, stops: ["#000000", "#ffffff"] });
out.lin = [0.5, 5.25, 10, 30].map((v) => c(v)[0]);
P.setRampMap({ invert: true }); out.inv = [0.5, 10].map((v) => c(v)[0]);
P.setRampMap({ invert: false, gamma: 2 }); out.gamma = c(5.25)[0];
out.own = JSON.stringify(c(7.5, 1, 40)) === JSON.stringify(old(7.5));    // a caller's own range (the start menu) as before
out.changed = P.setRampMap({ gamma: 2 });
P.setRampMap({ ...P.RAMP_DEFAULT, stops: null });
out.back = speeds.every((v) => JSON.stringify(c(v)) === JSON.stringify(old(v)));
console.log(JSON.stringify(out));
"""


@pytest.mark.skipif(shutil.which("node") is None, reason="node")
def test_the_speed_ramp_remaps_and_comes_back(tmp_path):
    f = tmp_path / "ramp.mjs"
    f.write_text(RAMP_JS, encoding="utf-8")
    out = json.loads(subprocess.run(["node", str(f), str(LIVE)], capture_output=True, text=True, check=True).stdout)
    assert out["same"], "by default the ramp is Live's own"
    lo, mid, hi, past = out["lin"]
    assert lo == 0 and abs(mid - 0.5) < 0.01 and hi == 1 and past == 1               # linear 0.5..10 m/s, black to white
    assert out["inv"] == [1, 0]
    assert abs(out["gamma"] - 0.25) < 0.01                                             # half way, squared
    assert out["own"] and out["changed"] is False and out["back"]


def test_live_has_its_photo_mode():
    html = (LIVE / "live.html").read_text(encoding="utf-8")
    assert 'id="photo-btn"' in html and 'id="photo-panel"' in html and 'id="photo-frame"' in html
    js = (LIVE / "live.js").read_text(encoding="utf-8")
    assert 'import { makePhoto } from "./photo.js";' in js
    assert "if (photo.active) photo.render();" in js and "if (photo.busy) return;" in js
    assert "if (photo.active) { photo.key(e); return; }" in js
    assert 'else if (k === "r" || k === "R") photo.enter();' in js
    ph = (LIVE / "photo.js").read_text(encoding="utf-8")
    for v in ('"plan"', '"axo"', '"elev"', '"persp"'):
        assert v in ph
    assert "new THREE.OrthographicCamera" in ph and "setViewOffset(W, H" in ph and "gl.readPixels" in ph
    assert "MAX_SIDE = 32768" in ph and "/api/live/photo/tile" in ph
    desk = (ROOT / "groundtrack" / "desktop.py").read_text(encoding="utf-8")
    assert '"/api/live/photo": app.live_photo' in desk and 'route == "/api/live/photo/tile"' in desk
    # the guessed lines' colour settable (white by default), the ground's lines widened for renders
    tr = (LIVE / "tracks.js").read_text(encoding="utf-8")
    assert "export const GUESS_RGB = [1, 1, 1];" in tr and tr.count("live ? vr : GUESS_RGB[0]") == 2
    sc = (LIVE / "scene.js").read_text(encoding="utf-8")
    assert "fwidth(v) * lineScale" in sc and "lineScale: { value: 1.0 }" in sc


def test_open_shows_a_render_or_its_folder_only(tmp_path, monkeypatch):
    """29 Nov, the user: Open and Folder did not open (the app's open-file takes scenes and models only)."""
    import groundtrack.live_photo as lpm
    calls = []
    monkeypatch.setattr(lpm.sys, "platform", "win32")
    monkeypatch.setattr(lpm.os, "startfile", lambda p: calls.append(("start", p)), raising=False)
    monkeypatch.setattr(lpm.subprocess, "Popen", lambda a, **k: calls.append(("popen", a)))
    P = Photos(tmp_path)
    pid = P.post({"action": "begin", "w": 16, "h": 16, "name": "x"})["id"]
    png = Path(P.post({"action": "end", "id": pid, "wait": True})["path"])
    P.post({"action": "open", "path": str(png)})
    P.post({"action": "open", "path": str(png), "folder": True})
    assert calls == [("start", str(png.resolve())), ("popen", ["explorer", f"/select,{png.resolve()}"])]
    other = tmp_path / "elsewhere.png"
    other.write_bytes(png.read_bytes())
    for bad in (str(other), str(png.with_suffix(".txt")), str(png.parent)):
        with pytest.raises(PermissionError):
            P.post({"action": "open", "path": bad})
    assert len(calls) == 2


def test_the_png_is_written_on_its_own_thread(tmp_path, monkeypatch):
    """29 Nov, the user: motus "got stuck while rendering". end answers before the PNG is there; status says when it
    is, the file appearing whole (written as .part, then renamed); a second render of the same name while the first
    is written takes the next name; an error is told, not raised into the void."""
    import threading
    gate = threading.Event()
    from PIL import Image as PILImage
    orig = PILImage.Image.save
    def slow(self, fp, *a, **k):
        gate.wait(5)
        return orig(self, fp, *a, **k)
    monkeypatch.setattr(PILImage.Image, "save", slow)
    P = Photos(tmp_path)
    a = P.post({"action": "begin", "w": 32, "h": 32, "name": "same"})["id"]
    ra = P.post({"action": "end", "id": a})
    assert ra["saving"] and not Path(ra["path"]).exists()
    assert P.post({"action": "status", "id": a})["done"] is False
    b = P.post({"action": "begin", "w": 32, "h": 32, "name": "same"})["id"]
    rb = P.post({"action": "end", "id": b})
    assert Path(rb["path"]).name == "same_2.png"                      # the first's name is being written
    gate.set()
    for pid in (a, b):
        for _ in range(200):
            st = P.post({"action": "status", "id": pid})
            if st["done"]:
                break
            threading.Event().wait(0.02)
        assert st["done"] and st["error"] is None
    assert Path(ra["path"]).is_file() and Path(rb["path"]).is_file()
    assert not list(Path(ra["path"]).parent.glob("*.part"))
    assert json.loads(Path(ra["path"]).with_suffix(".json").read_text(encoding="utf-8"))["file"] == "same.png"
    # a failed write: told by status, no file left
    monkeypatch.setattr(PILImage.Image, "save", lambda self, fp, *a, **k: (_ for _ in ()).throw(OSError("disk full")))
    c = P.post({"action": "begin", "w": 32, "h": 32, "name": "bad"})["id"]
    with pytest.raises(OSError):
        P.post({"action": "end", "id": c, "wait": True})
    st = P.post({"action": "status", "id": c})
    assert st["done"] and "disk full" in st["error"] and not list(Path(st["path"]).parent.glob("bad*"))


def test_the_window_does_not_watch_the_pages_requests():
    """29 Nov: pywebview's WebResourceRequested filter on '*' held each request past the window thread; a 222 Mpx
    photo's tiles stopped the page's requests after ~840 MB. The app takes the filter off once the page has loaded;
    a tile goes in bands of at most 8 MB, each given 60 s."""
    src = (ROOT / "groundtrack" / "desktop.py").read_text(encoding="utf-8")
    assert 'RemoveWebResourceRequestedFilter(\n                        "*", CoreWebView2WebResourceContext.All)' in src
    assert "form.Invoke(Func[Type](off))" in src
    assert "def loaded():\n            from . import desktop_frame\n\n            unwatch_requests()" in src
    js = (ROOT / "groundtrack" / "desktop_web" / "live" / "photo.js").read_text(encoding="utf-8")
    assert "const BAND = 8 * 1024 * 1024;" in js and "ctl.abort(), 60000" in js and "y=${y + h - r1}" in js


def test_the_ground_and_the_context_fade_as_the_panel_says():
    """29 Nov, the user: adjust the vignette and the opacity of the context or the heightfields, whichever is shown.
    The photo mode sets each ground's fade (from its camera; the panel's metres the same for every camera, never past
    the ground's edge) and the context lines' (from, to, kept 45 m up); leaving puts Live's back."""
    js = (ROOT / "groundtrack" / "desktop_web" / "live" / "photo.js").read_text(encoding="utf-8")
    ctx = (ROOT / "groundtrack" / "desktop_web" / "live" / "context.js").read_text(encoding="utf-8")
    for k in ("gFade0", "gFade1", "cFade0", "cFade1", "cKeep"):
        assert f'num("{k}"' in js
    assert "gFade0: null, gFade1: null," in js and "cFade0: FADE[0], cFade1: FADE[1], cKeep: HEIGHT_FADE[2]" in js
    assert "cv.setFade(st.cFade0, st.cFade1, st.cKeep)" in js and "cv.setFade(); }" in js
    assert "s.ground.material.uniforms.fade.value.copy(liveFade(s));" in js
    assert 'gnd: ["A", "B", "C"].includes(api.S.ground)' in js
    assert "export const FADE = [90, 240];" in ctx and "smooth(this.fade[0], this.fade[1], Math.sqrt(d))" in ctx
    assert "1 - (1 - this.keep) * smooth(HEIGHT_FADE[0], HEIGHT_FADE[1], P[j + 2])" in ctx
