"""The node editor's core (groundtrack/desktop_web/graph/core) is plain JavaScript without a DOM: its tests
are tests/graph/*.test.mjs, run here in node. Synthetic numbers only."""
import shutil
import subprocess
from pathlib import Path

import pytest

NODE = shutil.which("node")
FILES = sorted((Path(__file__).parent / "graph").glob("*.test.mjs"))


@pytest.mark.skipif(NODE is None, reason="node is not installed")
@pytest.mark.parametrize("file", FILES, ids=lambda f: f.name)
def test_graph_core_in_node(file):
    r = subprocess.run([NODE, "--test", str(file)], capture_output=True, text=True, encoding="utf-8", timeout=120,
                       creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    assert r.returncode == 0, r.stdout[-3000:] + r.stderr[-1000:]
