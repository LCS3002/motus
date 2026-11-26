"""Birds in height (optional: `birds: vertical`, --birds-vertical, Realtime's Birds > Height).

One camera gives a direction to a bird, not its distance. On the ground the distance is where
the ray meets the ground (the usual projection). In the air that point lies far behind the bird.
The second cue is the bird's size: a pigeon is about as big wherever it is, so the size of its
box says how far away it is (pinhole: depth = focal length x real size / size in pixels), and
that distance along its ray is a point above the ground.

Per detection:

  range by the ground  r_g   the ray through the box's bottom meets the ground (none above the
                             horizon)
  range by the size    r_s   focal x size_m / box size, along the ray through the box's centre
  q = r_s / r_g              1: the size agrees with standing on the ground; under 1: the bird is
                             nearer than its ground point, so it is above the ground

A box's size is noisy (wing beats, the bird turning), so the ground keeps a bird while q is over
ON_GROUND, the size takes over under IN_AIR, and between them the two are blended: a take-off is
one continuous line, a walking pigeon does not hop. On the ground the position is exactly the
usual one.

The real size is not known to better than a quarter (species, pose). Where a clip has birds that
walk or stand (slow on the ground: surely on it), their own boxes give it: size_m is fitted so
those birds' sizes agree with the ground (within FIT_RANGE of the configured one). Heights are
therefore rough: right in kind (up, how far, when), within about a third in number.

What it cannot see: q is also (camera height - bird height) / camera height, so a bird lower than
12 % of the camera's height stays on the ground and one under 30 % is part-way between (from a
phone at 1.5 m: 0.2 m and 0.45 m; from a window 12 m up: 1.4 m and 3.6 m). A low camera reads
heights best.
"""

from __future__ import annotations

import numpy as np

ON_GROUND = 0.88      # q over this: on the ground
IN_AIR = 0.70         # q under this: placed by its size alone
SIZE_WINDOW_S = 0.4   # a track's box size: its rolling median over this long (wing beats)
FIT_SPEED = 1.0       # m/s on the ground: a bird slower than this walks or stands
FIT_MIN = 20          # samples of such birds to fit the size from
FIT_RANGE = (0.6, 1.6)  # the fitted size within this of the configured one
MAX_HEIGHT_M = 150.0  # higher than this: the size said nonsense, left out


def _smoothstep(x: np.ndarray) -> np.ndarray:
    x = np.clip(x, 0.0, 1.0)
    return x * x * (3 - 2 * x)


def camera_of(h):
    """(C, Minv, f, (cx, cy)) of a calibration with a camera estimate, else None."""
    cam = getattr(h, "camera_params", None) or h.camera()
    if not cam or not cam.get("focal_px") or not h.image_size:
        return None
    try:
        _, Minv, C = h._rays()
    except ValueError:
        return None
    return np.asarray(C, float), np.asarray(Minv, float), float(cam["focal_px"]), (
        h.image_size[0] / 2, h.image_size[1] / 2)


def _dirs(uv: np.ndarray, Minv: np.ndarray) -> np.ndarray:
    D = np.column_stack([uv, np.ones(len(uv))]) @ Minv.T
    return D / np.maximum(np.linalg.norm(D, axis=1, keepdims=True), 1e-12)


def _off_axis(uv: np.ndarray, f: float, c) -> np.ndarray:
    """Range / depth of a pixel's ray: 1 on the optical axis."""
    return np.sqrt(1.0 + ((uv[:, 0] - c[0]) ** 2 + (uv[:, 1] - c[1]) ** 2) / (f * f))


def box_size(x1, y1, x2, y2) -> np.ndarray:
    """A box's size in pixels: the side of the square of its area."""
    return np.sqrt(np.maximum(np.asarray(x2, float) - x1, 1.0) * np.maximum(np.asarray(y2, float) - y1, 1.0))


def ground_range(h, cam, ground_xy: np.ndarray) -> np.ndarray:
    """Distance (m) from the camera to each ground point (world E, N); NaN where there is none."""
    C = cam[0]
    xy = np.asarray(ground_xy, float).reshape(-1, 2)
    ok = np.isfinite(xy).all(axis=1)
    out = np.full(len(xy), np.nan)
    if ok.any():
        loc = xy[ok] - np.asarray(h.origin)
        z = h.ground_height(xy[ok])
        out[ok] = np.linalg.norm(np.column_stack([loc, z]) - C, axis=1)
    return out


def implied_size(h, cam, centre_uv, size_px, ground_xy) -> np.ndarray:
    """The real size (m) each box would have if its bird stood on its ground point."""
    _, _, f, c = cam
    centre_uv = np.asarray(centre_uv, float).reshape(-1, 2)
    return np.asarray(size_px, float) * ground_range(h, cam, ground_xy) / (f * _off_axis(centre_uv, f, c))


def fit_size(implied: np.ndarray, size_m: float) -> tuple[float, int]:
    """(size, samples it came from): the median size of birds known to be on the ground, kept
    within FIT_RANGE of size_m; size_m itself with fewer than FIT_MIN samples."""
    v = np.asarray(implied, float)
    v = v[np.isfinite(v) & (v > 0)]
    if len(v) < FIT_MIN:
        return float(size_m), 0
    return float(np.clip(np.median(v), FIT_RANGE[0] * size_m, FIT_RANGE[1] * size_m)), len(v)


def lift(h, cam, foot_uv, centre_uv, size_px, ground_xy, size_m: float):
    """Birds placed in height. foot_uv / centre_uv: the box's bottom centre and centre (pixels of
    the calibration frame), size_px: box_size (smoothed along the track), ground_xy: the usual
    ground point of foot_uv (world E, N; NaN above the horizon).

    Returns (xy world (N, 2), height above the ground (N,), air (N,) 0 on the ground .. 1 placed by
    size). A bird on the ground keeps ground_xy exactly, height 0. NaN where nothing can be said
    (no ground point and no sensible size)."""
    C, Minv, f, c = cam
    foot_uv = np.asarray(foot_uv, float).reshape(-1, 2)
    centre_uv = np.asarray(centre_uv, float).reshape(-1, 2)
    size_px = np.asarray(size_px, float)
    ground_xy = np.asarray(ground_xy, float).reshape(-1, 2)
    n = len(foot_uv)
    origin = np.asarray(h.origin, float)

    r_s = float(size_m) * f * _off_axis(centre_uv, f, c) / np.maximum(size_px, 1e-6)
    r_g = ground_range(h, cam, ground_xy)
    has_g = np.isfinite(r_g)
    q = np.where(has_g, r_s / np.where(has_g, r_g, 1.0), 0.0)
    air = 1.0 - _smoothstep((q - IN_AIR) / (ON_GROUND - IN_AIR))        # 0 on the ground, 1 by size
    air = np.where(has_g, air, 1.0)

    # between: the range and the pixel go from the ground's (the foot) to the size's (the centre)
    rng = np.where(has_g, (1 - air) * np.where(has_g, r_g, 0.0) + air * r_s, r_s)
    pix = foot_uv + air[:, None] * (centre_uv - foot_uv)
    X = C + rng[:, None] * _dirs(pix, Minv)
    xy = X[:, :2] + origin
    with np.errstate(invalid="ignore"):
        height = X[:, 2] - h.ground_height(xy)

    out_xy, out_h = np.full((n, 2), np.nan), np.full(n, np.nan)
    on = has_g & (air <= 0.0)
    out_xy[on], out_h[on] = ground_xy[on], 0.0
    up = ~on & np.isfinite(height) & np.isfinite(xy).all(axis=1) & (height <= MAX_HEIGHT_M)
    # the size put it under the ground (a big bird, a near one): it is on it
    under = up & (height <= 0.0)
    out_xy[up], out_h[up] = xy[up], np.maximum(height[up], 0.0)
    back = under & has_g
    out_xy[back] = ground_xy[back]
    return out_xy, out_h, np.where(on | under, 0.0, air)


def rolling_median(values: np.ndarray, frames: np.ndarray, window: int) -> np.ndarray:
    """A track's values (in frame order) as their centred rolling median over `window` rows."""
    import pandas as pd

    w = max(1, int(window))
    if w <= 1 or len(values) < 3:
        return np.asarray(values, float)
    return pd.Series(np.asarray(values, float)).rolling(w, center=True, min_periods=1).median().to_numpy()
