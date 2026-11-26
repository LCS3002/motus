"""Birds (pigeons): the optional group. Off by default; on by `birds: true`, --birds, or Realtime's
Birds switch. Off, everything is as before."""

from __future__ import annotations

import numpy as np
import pandas as pd
import pytest
import yaml

from groundtrack.config import (
    BIRDS_GROUP,
    COCO_IDS,
    default_config,
    for_run,
    load_config,
    run_birds,
)
from groundtrack.detect import FrameTracker, confident, predict_conf
from groundtrack.homography import fit_homography
from groundtrack.trajectories import process_tracks, recover_feet

FPS = 30.0
DT = 1 / FPS
BIRD = COCO_IDS["bird"]


# --------------------------------------------------------------------------- the config
def test_off_by_default(cfg):
    assert cfg.birds is False and "bird" not in cfg.classes and "birds" not in cfg.groups
    assert cfg.class_conf == {} and BIRD not in cfg.class_ids
    assert cfg.with_birds(False) is cfg


def test_on_adds_the_group_and_off_takes_it_out(cfg):
    on = cfg.with_birds()
    assert on.birds and on.class_to_group["bird"] == "birds" and BIRD in on.class_ids
    assert list(on.groups)[-1] == "birds"                # after the site's own
    assert on.groups["birds"].max_speed == BIRDS_GROUP["max_speed"]
    assert on.class_conf == {BIRD: BIRDS_GROUP["conf"]}
    assert on.with_birds() is on
    assert cfg.birds is False                            # the first one is not touched
    off = on.with_birds(False)
    assert not off.birds and list(off.groups) == list(cfg.groups) and off.class_conf == {}


def test_site_yaml(tmp_path):
    p = tmp_path / "s.yaml"
    p.write_text("site: s\nbirds: true\ngroups:\n  people:\n    classes: [person]\n", encoding="utf-8")
    c = load_config(p)
    assert list(c.groups) == ["people", "birds"] and c.groups["birds"].conf == 0.1
    # --birds on a site without it; a site's own birds group takes the defaults it leaves out
    p.write_text("site: s\ngroups:\n  people:\n    classes: [person]\n", encoding="utf-8")
    assert not load_config(p).birds and load_config(p, {"birds": True}).birds
    p.write_text("site: s\ngroups:\n  people:\n    classes: [person]\n  birds:\n    max_speed: 60\n",
                 encoding="utf-8")
    g = load_config(p).groups["birds"]
    assert g.classes == ["bird"] and g.max_speed == 60 and g.conf == 0.1
    assert g.stitch_radius_m == BIRDS_GROUP["stitch_radius_m"]


def test_a_run_tracked_with_birds_keeps_them(tmp_path, cfg):
    assert run_birds(tmp_path) is False and for_run(cfg, tmp_path) is cfg
    (tmp_path / "_working").mkdir()
    used = tmp_path / "_working" / "config_used.yaml"
    used.write_text(yaml.safe_dump(cfg.data), encoding="utf-8")
    assert run_birds(tmp_path) is False and for_run(cfg, tmp_path) is cfg
    used.write_text(yaml.safe_dump(cfg.with_birds().data), encoding="utf-8")
    assert run_birds(tmp_path) is True and for_run(cfg, tmp_path).birds
    assert load_config(used).birds                       # the Live rules read this file
    from groundtrack.live_rules import rules_config

    assert rules_config(used)["groups"]["birds"]["classes"] == ["bird"]
    assert "birds" not in rules_config(cfg)["groups"]


def test_cli_flag():
    from groundtrack.cli import build_parser

    p = build_parser()
    assert p.parse_args(["run", "-c", "x.yaml"]).birds is False
    assert p.parse_args(["run", "-c", "x.yaml", "--birds"]).birds is True
    assert p.parse_args(["track", "-c", "x.yaml", "--birds"]).birds is True


# --------------------------------------------------------------------------- detection
def test_confidence_per_class():
    conf = np.array([0.12, 0.12, 0.3, 0.05])
    cls = np.array([BIRD, 0, 0, BIRD])
    assert confident(conf, cls, 0.25, None).tolist() == [False, False, True, False]
    assert confident(conf, cls, 0.25, {BIRD: 0.1}).tolist() == [True, False, True, False]
    assert predict_conf(0.25, None) == 0.25 and predict_conf(0.25, {BIRD: 0.1}) == 0.1
    assert predict_conf(0.25, {BIRD: 0.4}) == 0.25


class _Tracker:
    """Takes what FrameTracker hands the tracker; returns each box as a track."""

    lost_stracks: list = []

    class args:
        track_high_thresh = 0.25
        new_track_thresh = 0.25

    def update(self, dets, frame):
        self.scores, self.cls = dets.conf.copy(), dets.cls.copy()
        n = len(dets)
        return np.column_stack([dets.xyxy, np.arange(1, n + 1), dets.conf, dets.cls,
                                np.arange(n)]) if n else np.empty((0, 8))


def test_bird_scores_are_lifted_for_the_tracker():
    frame = np.zeros((1080, 1920, 3), np.uint8)
    xyxy = np.array([[100, 900, 130, 920], [300, 900, 330, 920], [500, 500, 540, 600]], float)
    conf = np.array([0.1, 0.55, 0.3])
    cls = np.array([BIRD, BIRD, 0])
    det = {"conf": 0.25}
    tr = _Tracker()
    ft = FrameTracker(det, tr, {0, BIRD}, None, False, class_conf={BIRD: 0.1})
    rows = ft.step(0, 0.0, frame, xyxy, conf, cls)
    # the bird at its own confidence starts a track (the tracker's threshold), in order, people as is
    assert tr.scores == pytest.approx([0.25, 0.625, 0.3])
    assert [r[1] for r in rows] == ["bird", "bird", "person"]
    # no class confidence: the scores as they are (as before)
    tr2 = _Tracker()
    FrameTracker(det, tr2, {0, BIRD}, None, False).step(0, 0.0, frame, xyxy, conf, cls)
    assert tr2.scores == pytest.approx(conf)
    # birds not wanted: none reaches the tracker
    tr3 = _Tracker()
    FrameTracker(det, tr3, {0}, None, False).step(0, 0.0, frame, xyxy, conf, cls)
    assert tr3.cls.tolist() == [0]


# --------------------------------------------------------------------------- cleaning
def _raw(cam, tracks):
    """tracks: (track_id, class, start local xy, velocity, frames, box (w, h) per frame k)."""
    from conftest import ORIGIN

    rows = []
    for tid, name, p0, vel, n, box in tracks:
        for k in range(n):
            u, v = cam.ground_to_pixel(ORIGIN + np.asarray(p0) + np.asarray(vel) * k * DT)[0]
            w, hgt = box(k)
            rows.append((tid, name, COCO_IDS[name], k, k * DT, u - w / 2, v - hgt, u + w / 2, v,
                         0.8, False))
    return pd.DataFrame(rows, columns=["track_id", "class", "class_id", "frame", "time_s", "x1",
                                       "y1", "x2", "y2", "confidence", "predicted"])


def _flap(k):            # wings: the box's height changes with every beat, from its top
    return 30.0, (24.0 if k % 6 < 3 else 12.0)


def test_wing_beats_are_not_hidden_feet(cam):
    bird = _raw(cam, [(1, "bird", (0, 10), (0.3, 0.0), 90, _flap)])
    uv, rec = recover_feet(bird, 60)
    assert not rec.any() and np.allclose(uv[:, 1], bird["y2"])
    # the same boxes as a person's would be rebuilt
    person = bird.assign(**{"class": "person"})
    y = person["y2"].to_numpy(float).copy()
    low = (person["frame"] % 6 >= 3).to_numpy()
    person.loc[low, "y2"] = y[low] - 12.0                # cut from the bottom
    person.loc[low, "y1"] = y[low] - 24.0
    assert recover_feet(person, 60)[1].any()
    assert not recover_feet(person.assign(**{"class": "bird"}), 60)[1].any()


def test_birds_through_the_cleaning(cam, ground_points, cfg):
    from conftest import ORIGIN

    h = fit_homography(cam.ground_to_pixel(ground_points), ground_points)
    raw = _raw(cam, [
        (1, "person", (-5, 10), (1.4, 0.0), 120, lambda k: (40.0, 100.0)),
        (2, "bird", (2, 8), (0.3, 0.0), 120, lambda k: (30.0, 20.0)),          # walking
        (3, "bird", (-10, 15), (15.0, 0.0), 40, _flap),                        # a low flight
    ])
    # off: the people as before, no bird in the results
    points, summary = process_tracks(raw, cfg, h, FPS, 1, log=lambda *_: None)
    assert set(points["class"]) == {"person"} and set(summary["track_id"]) == {1}
    on = cfg.with_birds()
    p2, s2 = process_tracks(raw, on, h, FPS, 1, log=lambda *_: None)
    assert set(s2["track_id"]) == {1, 2, 3}
    assert set(p2.loc[p2["class"] == "bird", "group"]) == {"birds"}
    # the people's results are the same with birds on
    cols = ["x", "y", "speed"]
    assert np.allclose(p2.loc[p2["track_id"] == 1, cols], points[cols])
    walk, fly = p2[p2["track_id"] == 2], p2[p2["track_id"] == 3]
    assert abs(walk["speed"].iloc[10:-10].mean() - 0.3) < 0.03
    assert np.allclose(walk["y"], ORIGIN[1] + 8, atol=0.02)
    assert len(fly) == 40 and abs(fly["speed"].iloc[5:-5].mean() - 15) < 0.5   # one line, not cut


# --------------------------------------------------------------------------- Realtime, the app
def test_realtime_switch(tmp_path):
    from groundtrack.live_track import LiveTracker

    class Model:
        def predict(self, *a, **k):
            raise AssertionError("not asked")

    rt = LiveTracker(tmp_path, cfg=default_config(), model=Model(), log=lambda m: None)
    assert rt.status()["birds"] is False and BIRD not in rt.cfg.class_ids
    rt.set_birds(True)
    assert rt.status()["birds"] is True and BIRD in rt.cfg.class_ids
    rt.set_birds(False)
    assert rt.status()["birds"] is False and "birds" not in rt.cfg.groups
    with pytest.raises(ValueError):
        rt.set_birds("yes")


def test_the_apps_run_job_passes_the_flag(tmp_path, monkeypatch):
    from groundtrack import ui
    from groundtrack.templates import TEMPLATES

    (tmp_path / "sites").mkdir()
    (tmp_path / "sites" / "plaza9.yaml").write_text(
        TEMPLATES["plaza"].format(site="plaza9", fname="sites/plaza9.yaml"), encoding="utf-8")
    seen = []

    class Job:
        id, kind, status = "j1", "run", "done"

        def __init__(self, kind, args, root, label):
            seen.append(args)

        def summary(self):
            return {}

        def start(self):
            pass

    app = ui.App(tmp_path)
    monkeypatch.setattr(app, "job_class", Job, raising=False)
    app.start_job({"kind": "run", "config": "sites/plaza9.yaml", "options": {"birds": True}})
    app.start_job({"kind": "run", "config": "sites/plaza9.yaml", "options": {}})
    assert "--birds" in seen[0] and "--birds" not in seen[1]


# --------------------------------------------------------------------------- birds in height
SIZE = 0.22


def _calibrated(cam, ground_points):
    """The calibration with its camera estimate (the frame size known, as a real one has)."""
    h = fit_homography(cam.ground_to_pixel(ground_points), ground_points)
    h.image_size = (cam.width, cam.height)
    return h


def _bird_box(cam, xyz, size=SIZE):
    """The box (x1, y1, x2, y2) of a bird of this size at a 3D point (world E, N, z)."""
    X = np.asarray(xyz, float)
    u, v = cam.project(X)[0]
    depth = float((X - cam.C) @ cam.R[2])
    s = cam.K[0, 0] * size / depth
    return u - s / 2, v - s / 2, u + s / 2, v + s / 2


def _lift_one(cam, h, xyz):
    from groundtrack import birds3d

    c = birds3d.camera_of(h)
    x1, y1, x2, y2 = _bird_box(cam, xyz)
    foot, centre = np.array([[(x1 + x2) / 2, y2]]), np.array([[(x1 + x2) / 2, (y1 + y2) / 2]])
    return birds3d.lift(h, c, foot, centre, birds3d.box_size(x1, y1, x2, y2), h.to_world(foot), SIZE)


def test_height_from_the_size_of_the_box(cam, ground_points):
    from conftest import ORIGIN

    h = _calibrated(cam, ground_points)
    # on the ground: the usual ground point, exactly, height 0
    g = np.r_[ORIGIN + (3, 10), 0.14]                    # the middle of a standing pigeon
    xy, hz, air = _lift_one(cam, h, g)
    x1, y1, x2, y2 = _bird_box(cam, g)
    assert hz[0] == 0 and air[0] == 0
    assert np.allclose(xy[0], h.to_world(np.array([[(x1 + x2) / 2, y2]]))[0])
    assert np.allclose(xy[0], g[:2], atol=0.15)
    # in the air: under the bird, at its height (the ground point alone is far behind it)
    for off, z in (((3, 10), 4.0), ((-6, 25), 8.0), ((0, 5), 5.0)):
        b = np.r_[ORIGIN + off, z]
        xy, hz, air = _lift_one(cam, h, b)
        assert air[0] == 1
        assert np.allclose(xy[0], b[:2], atol=0.3) and hz[0] == pytest.approx(z, abs=0.3)
    x1, y1, x2, y2 = _bird_box(cam, np.r_[ORIGIN + (3, 10), 4.0])
    on_ground = h.to_world(np.array([[(x1 + x2) / 2, y2]]))[0]
    assert np.hypot(*(on_ground - (ORIGIN + (3, 10)))) > 5
    # above the horizon: no ground point, a place in the air all the same
    sky = np.r_[ORIGIN + (0, 30), 45.0]
    x1, y1, x2, y2 = _bird_box(cam, sky)
    assert not np.isfinite(h.to_world(np.array([[(x1 + x2) / 2, y2]]))).all()
    xy, hz, air = _lift_one(cam, h, sky)
    assert np.allclose(xy[0], sky[:2], atol=1.0) and hz[0] == pytest.approx(45, abs=1.0)


def test_size_fitted_to_the_walking_birds():
    from groundtrack import birds3d

    assert birds3d.fit_size(np.full(10, 0.4), 0.27) == (0.27, 0)          # too few: as configured
    assert birds3d.fit_size(np.full(40, 0.33), 0.27) == (pytest.approx(0.33), 40)
    assert birds3d.fit_size(np.full(40, 2.0), 0.27)[0] == pytest.approx(0.27 * 1.6)   # kept sensible
    assert birds3d.fit_size(np.r_[np.full(40, 0.3), np.nan, -1], 0.27) == (pytest.approx(0.3), 40)


def _flight(cam, tid, p0, vel, n, height, size=SIZE):
    """A bird track: box rows of a bird at p0 + vel t on the plan, height(k) above the ground."""
    from conftest import ORIGIN

    rows = []
    for k in range(n):
        xyz = np.r_[ORIGIN + np.asarray(p0) + np.asarray(vel) * k * DT, max(height(k), 0.0) + size / 2]
        rows.append((tid, "bird", BIRD, k, k * DT, *_bird_box(cam, xyz, size), 0.8, False))
    return pd.DataFrame(rows, columns=["track_id", "class", "class_id", "frame", "time_s", "x1",
                                       "y1", "x2", "y2", "confidence", "predicted"])


def test_birds_in_height_through_the_cleaning(cam, ground_points, cfg):
    from conftest import ORIGIN

    h = _calibrated(cam, ground_points)
    raw = pd.concat([
        _raw(cam, [(1, "person", (-5, 10), (1.4, 0.0), 120, lambda k: (40.0, 100.0))]),
        _flight(cam, 2, (2, 8), (0.3, 0.0), 120, lambda k: 0.0),                 # walks
        _flight(cam, 3, (-8, 12), (3.0, 1.5), 180, lambda k: 0.06 * (k - 30)),   # takes off at 1 s
    ], ignore_index=True)
    ground, _ = process_tracks(raw, cfg.with_birds(), h, FPS, 1, log=lambda *_: None)
    assert "height_m" not in ground                       # on the ground: the results as before
    log = []
    v = cfg.with_birds("vertical")
    points, summary = process_tracks(raw, v, h, FPS, 1, log=log.append)
    assert "height_m" in points and any("in height" in m for m in log)
    cols = ["x", "y", "speed"]
    person = points[points["track_id"] == 1]
    assert np.allclose(person[cols], ground.loc[ground["track_id"] == 1, cols])
    assert (person["height_m"] == 0).all()
    walk = points[points["track_id"] == 2]
    assert (walk["height_m"] == 0).all() and np.allclose(walk["y"], ORIGIN[1] + 8, atol=0.2)
    fly = points[points["track_id"] == 3].set_index("frame")
    assert len(fly) == 180                                # one line through the take-off
    assert (fly["height_m"].iloc[:25] < 0.3).all()
    assert (np.diff(fly["height_m"].loc[40:170]) > -0.05).all()               # it climbs, no hop
    assert fly["height_m"].loc[160] == pytest.approx(0.06 * 130, abs=0.6)      # 7.8 m up
    true_xy = ORIGIN + (-8, 12) + np.array([3.0, 1.5]) * 160 * DT
    assert np.hypot(*(fly.loc[160, ["x", "y"]].to_numpy(float) - true_xy)) < 0.8
    assert abs(fly["speed"].loc[120:170].mean() - np.hypot(3, 1.5)) < 0.5      # its real speed
    # on the ground the same flight reads far off
    g3 = ground[ground["track_id"] == 3].set_index("frame")
    assert 160 not in g3.index or np.hypot(*(g3.loc[160, ["x", "y"]].to_numpy(float) - true_xy)) > 3
    assert summary.set_index("track_id").loc[3, "max_height_m"] > 4


def test_vertical_config_and_switches(tmp_path, cfg):
    from groundtrack.cli import build_parser
    from groundtrack.live_track import LiveTracker

    v = cfg.with_birds("vertical")
    assert v.birds and v.birds_vertical and v.birds_mode == "vertical"
    assert cfg.with_birds().birds_mode is True and not cfg.with_birds().birds_vertical
    assert v.with_birds(True).birds_mode is True and v.with_birds(False).birds_mode is False
    p = tmp_path / "s.yaml"
    p.write_text("site: s\nbirds: vertical\n", encoding="utf-8")
    assert load_config(p).birds_vertical and load_config(p).groups["birds"].size_m == 0.22
    p.write_text("site: s\nbirds: true\n", encoding="utf-8")
    assert not load_config(p).birds_vertical and load_config(p, {"birds": "vertical"}).birds_vertical
    # a run tracked in height keeps it; a config with birds of its own keeps its own
    (tmp_path / "_working").mkdir()
    (tmp_path / "_working" / "config_used.yaml").write_text(yaml.safe_dump(v.data), encoding="utf-8")
    assert run_birds(tmp_path) == "vertical" and for_run(cfg, tmp_path).birds_vertical
    assert not for_run(cfg.with_birds(), tmp_path).birds_vertical
    args = build_parser().parse_args(["process", "-c", "x.yaml", "--birds-vertical"])
    assert args.birds_vertical is True and args.birds is False
    rt = LiveTracker(tmp_path, cfg=default_config(), model=object(), log=lambda m: None)
    rt.set_birds("vertical")
    assert rt.status()["birds"] == "vertical" and rt.cfg.birds_vertical
    rt.set_birds(True)
    assert rt.status()["birds"] is True and not rt.cfg.birds_vertical


def test_realtime_places_a_bird_in_height():
    """Recording._lift_birds on the camera Realtime makes (the pose of the phone, flat ground)."""
    from groundtrack import birds3d
    from groundtrack.live_track import Recording, sensor_camera

    h, K, R_cw, C = sensor_camera(None, (1920, 1080), height_m=1.5)

    class Rec:
        _lift_birds = Recording._lift_birds

    rec = Rec()
    rec.h, rec.cfg = h, default_config().with_birds("vertical")

    def box(xyz):
        x = K @ R_cw @ (np.asarray(xyz, float) - C)
        u, v, s = x[0] / x[2], x[1] / x[2], K[0, 0] * SIZE / x[2]
        return u - s / 2, v - s / 2, u + s / 2, v + s / 2

    rows = []
    for tid, xyz in ((1, (0.5, 6.0, SIZE / 2)), (2, (-1.0, 8.0, 3.0)), (3, (0.0, 12.0, 9.0))):
        rows.append((tid, "bird", BIRD, 0, 0.0, *box(xyz), 0.5, False))
    rows.append((4, "person", 0, 0, 0.0, 900.0, 500.0, 940.0, 700.0, 0.9, False))
    foot = np.array([[(r[5] + r[7]) / 2, r[8]] for r in rows], float)
    ground = h.to_world(foot)
    xy, z = rec._lift_birds(rows, foot, ground)
    assert z[0] == 0 and np.allclose(xy[0], ground[0])              # on the ground
    assert z[1] == pytest.approx(3.0, abs=0.3) and np.allclose(xy[1], (-1.0, 8.0), atol=0.3)
    assert not np.isfinite(ground[2]).all()                         # over the horizon
    assert z[2] == pytest.approx(9.0, abs=0.5) and np.allclose(xy[2], (0.0, 12.0), atol=0.5)
    assert z[3] == 0 and np.allclose(xy[3], ground[3])              # a person: as before
    assert birds3d.camera_of(h) is not None


# --------------------------------------------------------------------------- the colour
def test_birds_are_beige_boxes_and_paths():
    """The birds' boxes and their paths in one colour, beige; every other group on the speed ramp."""
    from groundtrack.colors import BEIGE, flat_rgb, group_rgb
    from groundtrack.debug_video import GROUP_BGR
    from groundtrack.portfolio import _segments_from, speed_rgb

    assert group_rgb("birds") == BEIGE == flat_rgb("birds")
    assert GROUP_BGR["birds"] == BEIGE[::-1]
    assert flat_rgb("people") is None and flat_rgb("vehicles") is None
    xy = np.array([[0.0, 0.0], [1.0, 0.0], [2.0, 0.0]])
    sp, fr = np.array([0.0, 5.0, 10.0]), np.array([0, 1, 2])
    bird = _segments_from([(xy, sp, fr, 0.0, 10.0, flat_rgb("birds"))], 0.0, 10.0, 3)
    assert len(bird) == 2 and all(np.allclose(s[2], BEIGE) for s in bird)      # whatever its speed
    person = _segments_from([(xy, sp, fr, 0.0, 10.0, flat_rgb("people"))], 0.0, 10.0, 3)
    assert np.allclose(person[0][2], (speed_rgb(0.0, 0, 10) + speed_rgb(5.0, 0, 10)) / 2)
    assert np.allclose(_segments_from([(xy, sp, fr, 0.0, 10.0)], 0.0, 10.0, 3)[0][2], person[0][2])


# --------------------------------------------------------------------------- the blur
def test_a_pigeon_called_a_person_is_not_blurred():
    """The blur takes people at a low confidence; a person box that is a bird (the same box, the
    bird at least as sure) is left out. People, and a person beside or around a bird, stay."""
    from groundtrack.detect import not_birds

    xyxy = np.array([[100, 900, 140, 930],     # 0 a pigeon, as a bird
                     [101, 899, 141, 931],     # 1 the same pigeon, called a person
                     [500, 400, 560, 600],     # 2 a person
                     [480, 380, 580, 620],     # 3 a person, a bird on the arm (4): a small part
                     [520, 450, 545, 470],     # 4 that bird
                     [800, 900, 840, 930],     # 5 a bird, weak
                     [800, 900, 840, 930]],    # 6 the same box, a person the model is surer of
                    float)
    conf = np.array([0.6, 0.09, 0.8, 0.7, 0.5, 0.1, 0.4])
    cls = np.array([BIRD, 0, 0, 0, BIRD, BIRD, 0])
    assert not_birds(xyxy, conf, cls).tolist() == [True, False, True, True, True, True, True]
    people = cls == 0
    assert not_birds(xyxy[people], conf[people], cls[people]).all()        # no birds found: as before
    assert not_birds(np.zeros((0, 4)), np.zeros(0), np.zeros(0, int)).tolist() == []


def test_a_tracked_pigeon_keeps_the_blur_off_around_it():
    """On some frames the model calls a pigeon a person and finds no bird: a person box at a
    tracked bird's place and of its size is the bird; a person next to it, or far larger, stays."""
    from groundtrack.detect import near_birds

    birds = np.array([[1707, 712, 1721, 731]], float)                 # the track, a little later
    people = np.array([[1718, 720, 1732, 739],                        # the pigeon, 11 px on
                       [1700, 600, 1760, 760],                        # a person standing over it
                       [1400, 712, 1414, 731]], float)                # a far person elsewhere
    assert near_birds(people, birds).tolist() == [True, False, False]
    assert near_birds(people, np.zeros((0, 4))).tolist() == [False, False, False]
    assert near_birds(np.zeros((0, 4)), birds).tolist() == []
