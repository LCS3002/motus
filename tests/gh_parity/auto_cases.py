"""Cases for the nodes of a panel, made from Grasshopper's own ports (nodes/ports.js): every input fed by
its type, so a whole batch of nodes is asked of the real Grasshopper in one run.

    .venv/Scripts/python.exe tests/gh_parity/auto_cases.py            (writes cases/auto_<tab>.json)
    py -3.11 tests/gh_parity/make_fixtures.py auto_maths auto_sets ...

Three cases a node: "lists" (every input a list in one branch, of different lengths: longest list),
"trees" (two branches against one: the matching), "one" (single items). EXTRA holds cases written by hand
for nodes whose inputs must be chosen (an index within the list, a pattern, a domain that is not empty).
SKIP: nodes that are not asked this way (widgets, the display, what needs a document).
"""
import json
import sys
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
PORTS = HERE.parents[1] / "groundtrack" / "desktop_web" / "graph" / "nodes" / "ports.js"

SAMPLES = {
    "number": [[-2.5, 0, 0.5, 3, 7.25], [2, 4], [1.5]],
    "integer": [[3, 0, 7, -2], [2, 5], [4]],
    "boolean": [[True, False, True], [False, True], [True]],
    "text": [["alpha", "Beta c", "", "12"], ["x", "Yz"], ["motus"]],
    "point": [[[0, 0, 0], [1, 2, 3], [-4, 5, 0.5], [2, 2, 0]], [[1, 0, 0], [0, 3, 1]], [[3, 4, 0]]],
    "vector": [[[1, 0, 0], [0, 2, 0], [1, 1, 1], [-3, 4, 0]], [[0, 0, 1], [2, 1, 0]], [[0, 3, 4]]],
    "plane": [[[0, 0, 0, 1, 0, 0, 0, 1, 0], [1, 2, 3, 0, 1, 0, 0, 0, 1]], [[0, 0, 5, 1, 0, 0, 0, 1, 0]], [[2, 0, 0, 0, 1, 0, -1, 0, 0]]],
    "domain": [[[0, 1], [2, 10], [-5, 5]], [[0, 10], [3, 1]], [[1, 4]]],
    "colour": [[[255, 0, 0, 255], [10, 200, 30, 255], [0, 0, 0, 128]], [[255, 255, 255, 255]], [[20, 40, 60, 255]]],
    "curve": [[[[0, 0, 0], [10, 0, 0]], [[0, 0, 0], [4, 0, 0], [4, 3, 0], [0, 3, 2]]], [[[0, 0, 0], [0, 5, 0], [5, 5, 0]]], [[[1, 1, 0], [5, 1, 0], [5, 4, 0]]]],
    "line": [[[[0, 0, 0], [10, 0, 0]], [[1, 1, 1], [1, 5, 4]]], [[[0, 0, 0], [0, 0, 2]]], [[[2, 0, 0], [2, 6, 0]]]],
    "path": [["{0;1}", "{2}"], ["{0}"], ["{1;0}"]],
}
SOURCE = {"curve": "polyline", "": "number", "geometry": "polyline"}
SAMPLES["geometry"] = SAMPLES["curve"]
SKIP_PANELS = ("Params/", "Display/")


def ports():
    s = PORTS.read_text(encoding="utf-8")
    return json.loads(s[s.index("export const PORTS = ") + 21:].rstrip().rstrip(";"))


def tree(kind, shape, k):
    """An input of `kind` for the case `shape`; k: which input it is (so two inputs differ)."""
    src = SOURCE.get(kind, kind)
    if src not in SAMPLES and kind not in SAMPLES:
        return None
    a, b, c = SAMPLES[kind if kind in SAMPLES else src]
    if kind == "":
        a, b, c = SAMPLES["number"]
    first = k == 0
    if shape == "one":
        return {"type": src, "tree": {"{0}": c if first else b[:1]}}
    if shape == "lists":
        return {"type": src, "tree": {"{0}": a if first else b}}
    return {"type": src, "tree": {"{0;0}": a[:2], "{0;1}": a[2:]} if first else {"{0}": b}}


def cases(tab, table, extra=None, only=None, waves=("w1",)):
    out = []
    for key, c in table.items():
        hand = key in (extra or {})                                  # a parameter or a Display node with hand cases: those only
        if not key.startswith(tab + "/") or c["wave"] not in waves or (key.startswith(SKIP_PANELS) or c["kind"] != "component") and not hand:
            continue
        if only and not re.search(only, key):
            continue
        for shape in ("lists", "trees", "one") if c["in"] is not None and c["kind"] == "component" and not key.startswith(SKIP_PANELS) else ():
            ins = [tree(p[2] if p[2] in SAMPLES or p[2] == "" else {"circle": "", "arc": "", "rectangle": ""}.get(p[2], p[2]), shape, k) for k, p in enumerate(c["in"])]
            if any(i is None for i in ins):
                continue
            out.append({"name": f"{key} · {shape}", "component": c["guid"], "key": key, "inputs": ins})
        for j, ins in enumerate((extra or {}).get(key, [])):
            more = {}
            if isinstance(ins, dict):                                # {"inputs": [...], "set": {a property of the component: its value}, "lexers": [[from, to]] ...}
                ins, more = ins["inputs"], {k: v for k, v in ins.items() if k != "inputs"}
            out.append({"name": f"{key} · by hand {j + 1}", "component": c["guid"], "key": key, "inputs": ins, **more})
    return out


def N(*v, path="{0}"):
    return {"type": "number", "tree": {path: list(v)}}


def I(*v):
    return {"type": "integer", "tree": {"{0}": list(v)}}


def B(*v):
    return {"type": "boolean", "tree": {"{0}": list(v)}}


def T(*v):
    return {"type": "text", "tree": {"{0}": list(v)}}


def D(*v):
    return {"type": "domain", "tree": {"{0}": [list(d) for d in v]}}


def P(*v):
    return {"type": "point", "tree": {"{0}": [list(p) for p in v]}}


def V(*v):
    return {"type": "vector", "tree": {"{0}": [list(p) for p in v]}}


def C(*v):
    return {"type": "polyline", "tree": {"{0}": [list(c) for c in v]}}


def PL(*v):
    return {"type": "plane", "tree": {"{0}": [list(p) for p in v]}}


def TR(kind, **branches):
    return {"type": kind, "tree": {"{" + k.replace("_", ";").lstrip("p") + "}": v for k, v in branches.items()}}


EXTRA = {}


def main():
    table = ports()
    for extra_file in sorted(HERE.glob("extra_cases*.py")):          # extra_cases.py and a file a work package: extra_cases_<name>.py
        scope = dict(N=N, I=I, B=B, T=T, D=D, P=P, V=V, TR=TR, C=C, PL=PL)
        exec(extra_file.read_text(encoding="utf-8"), scope)
        EXTRA.update(scope["EXTRA"])
        for k, g in scope.get("LATER", {}).items():                # nodes ports.js does not have: their hand cases only
            table.setdefault(k, {"guid": g, "wave": "later", "kind": "component", "in": None})
    (HERE / "cases").mkdir(exist_ok=True)
    if len(sys.argv) >= 4 and sys.argv[1] == "--pack":                # --pack NAME REGEX [w1,w2]: one work package's nodes only -> cases/auto_pack_NAME.json
        name, only = sys.argv[2], sys.argv[3]
        waves = tuple(sys.argv[4].split(",")) if len(sys.argv) > 4 else ("w1", "w2")
        done = []
        for tab in sorted({k.split("/")[0] for k in table}):
            done += cases(tab, table, EXTRA, only, waves)
        odd = [c for c in done if any(i and i["type"] == "transform" for i in c["inputs"])]      # the cases fed a transform: a file of their own
        if odd:
            done = [c for c in done if c not in odd]
            (HERE / "cases" / f"auto_pack_{name}_xform.json").write_text(json.dumps(odd, ensure_ascii=False, indent=0), encoding="utf-8")
        (HERE / "cases" / f"auto_pack_{name}.json").write_text(json.dumps(done, ensure_ascii=False, indent=0), encoding="utf-8")
        print(name, len(done), "cases,", len({c["key"] for c in done}), "nodes")
        return
    for tab in ("Maths", "Sets", "Vector", "Curve", "Transform"):
        done = cases(tab, table, EXTRA)
        (HERE / "cases" / f"auto_{tab.lower()}.json").write_text(json.dumps(done, ensure_ascii=False, indent=0), encoding="utf-8")
        print(tab, len(done), "cases,", len({c["key"] for c in done}), "nodes")


if __name__ == "__main__":
    main()
