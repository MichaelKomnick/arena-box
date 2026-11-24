#!/usr/bin/env python3
"""
Renders the ArenaBox icons with make_icons.py's design (called by scripts/make-icons.mjs).

  python3 render.py jobs.json

jobs.json: a list of { "theme": {make_icons theme}, "ios": "path.png", "android": "path.png" }.
- ios: the full 1024x1024 icon.
- android: the cards only, on transparent, shrunk into the part of an adaptive icon that every
  launcher shape shows (the background is a plain color set in app.json).
"""
import json
import os
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from make_icons import build_svg  # noqa: E402

BG_RECT = '<rect width="1024" height="1024" fill="url(#bg)"/>'
VIEW = 'viewBox="0 0 1024 1024"'
# The fan reaches about 480 from the center; launchers always show a circle of 1/3 the canvas.
ANDROID_VIEW = 'viewBox="-288 -288 1600 1600"'


def png(svg, path):
    with tempfile.NamedTemporaryFile("w", suffix=".svg", delete=False) as f:
        f.write(svg)
    try:
        subprocess.run(["rsvg-convert", "-w", "1024", "-h", "1024", f.name, "-o", path], check=True)
    finally:
        os.unlink(f.name)


def run(job):
    svg = build_svg(job["theme"])
    assert BG_RECT in svg and VIEW in svg, "make_icons.py changed: update render.py"
    png(svg, job["ios"])
    if job.get("android"):
        png(svg.replace(BG_RECT, "").replace(VIEW, ANDROID_VIEW), job["android"])


with open(sys.argv[1]) as f:
    jobs = json.load(f)
with ThreadPoolExecutor(4) as pool:
    list(pool.map(run, jobs))
