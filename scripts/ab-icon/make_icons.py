#!/usr/bin/env python3
"""
AB (ArenaBox) app icon generator: "card fan" design.

Reads a themes JSON file and writes, for each theme:
  out/<theme>.svg        vector source
  out/<theme>.png        1024x1024 app icon (if a renderer is available)
plus out/preview.html showing every theme side by side.

Usage:
  python3 make_icons.py themes.json [--out out] [--size 1024]

PNG rendering uses, in order: rsvg-convert (brew install librsvg),
the cairosvg Python package (pip install cairosvg), or macOS `qlmanage`
as a last resort. With none available, only SVGs are written.

Only standard-library Python is required.
"""
import argparse, json, os, shutil, subprocess, sys, html

# Default colors (the original purple/gold design). Any theme key that is
# missing falls back to these, so a theme can be as small as {"name": ..., "bg": [...]}.
DEFAULTS = {
    "bg":        ["#3a1d6e", "#1a0f3d", "#07061a"],   # radial: center, middle, edge
    "face":      ["#4b2a8f", "#1c0f45"],              # front card face: top-left -> bottom-right
    "faceBack":  ["#2f1a63", "#140a33"],              # two back cards
    "edge":      ["#ffe9a3", "#d9962a", "#ffe08a"],   # card border gradient
    "innerLine": "#ffd76a",                           # thin inset line on cards (35% opacity)
    "letter":    ["#fff6d6", "#ffd76a", "#e9a62b", "#a8641a"],  # letter fill, top -> bottom
    "outline":   "#2a1405",                           # letter outline
    "glow":      "#ffb52e",                           # glow behind letters
    "highlight": "#fffbe9",                           # small shine marks on letters
}

# Same height, stroke and cut corners as the B.
A_PATH = ("M190,742 L190,342 L250,282 L430,282 L490,342 L490,742 L400,742 L400,550 L280,550 L280,742 Z "
          "M280,382 L300,362 L380,362 L400,382 L400,470 L280,470 Z")
B_PATH = ("M534,282 L770,282 L830,342 L830,470 L800,500 L834,530 L834,682 L774,742 L534,742 Z "
          "M624,362 L720,362 L740,382 L740,440 L720,460 L624,460 Z "
          "M624,540 L724,540 L744,560 L744,642 L724,662 L624,662 Z")

def stops(colors):
    n = len(colors)
    return "".join(f'<stop offset="{i/(n-1) if n>1 else 0:.3f}" stop-color="{c}"/>' for i, c in enumerate(colors))

def card(w, h, rot, fill, dx, dy, t):
    x, y = 512 - w/2 + dx, 512 - h/2 + dy
    return (f'<g transform="rotate({rot} {512+dx} {512+dy})" filter="url(#shadow)">'
            f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="44" fill="{fill}" stroke="url(#edge)" stroke-width="16"/>'
            f'<rect x="{x+30}" y="{y+30}" width="{w-60}" height="{h-60}" rx="24" fill="none" '
            f'stroke="{t["innerLine"]}" stroke-opacity="0.35" stroke-width="4"/></g>')

def build_svg(theme):
    t = {**DEFAULTS, **theme}
    W, H = 580 * 0.92, 810 * 0.92
    defs = f'''<defs>
<radialGradient id="bg" cx="50%" cy="42%" r="75%">{stops(t["bg"])}</radialGradient>
<linearGradient id="face" x1="0" y1="0" x2="1" y2="1">{stops(t["face"])}</linearGradient>
<linearGradient id="faceBack" x1="0" y1="0" x2="1" y2="1">{stops(t["faceBack"])}</linearGradient>
<linearGradient id="edge" x1="0" y1="0" x2="1" y2="1">{stops(t["edge"])}</linearGradient>
<linearGradient id="letter" x1="0" y1="0" x2="0" y2="1">{stops(t["letter"])}</linearGradient>
<filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
  <feGaussianBlur stdDeviation="14" result="b"/><feFlood flood-color="{t["glow"]}" flood-opacity="0.45"/>
  <feComposite in2="b" operator="in" result="g"/><feMerge><feMergeNode in="g"/><feMergeNode in="SourceGraphic"/></feMerge>
</filter>
<filter id="shadow" x="-30%" y="-30%" width="160%" height="160%">
  <feDropShadow dx="0" dy="18" stdDeviation="22" flood-color="#000" flood-opacity="0.6"/>
</filter></defs>'''
    letters = (f'<g transform="translate(512 512) scale(0.58) skewX(-10) translate(-512 -512)" filter="url(#glow)">'
               f'<path fill-rule="evenodd" d="{A_PATH}" fill="url(#letter)" stroke="{t["outline"]}" stroke-width="12"/>'
               f'<path fill-rule="evenodd" d="{B_PATH}" fill="url(#letter)" stroke="{t["outline"]}" stroke-width="12"/>'
               f'<polygon points="254,292 425,292 445,312 234,312" fill="{t["highlight"]}" opacity="0.6"/>'
               f'<polygon points="544,292 765,292 785,312 544,312" fill="{t["highlight"]}" opacity="0.6"/></g>')
    body = (card(W, H, -16, "url(#faceBack)", -60, 20, t) +
            card(W, H,  14, "url(#faceBack)",  60, 20, t) +
            card(W, H,   0, "url(#face)",       0,  0, t) + letters)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">'
            f'{defs}<rect width="1024" height="1024" fill="url(#bg)"/>{body}</svg>')

def render_png(svg_path, png_path, size):
    if shutil.which("rsvg-convert"):
        subprocess.run(["rsvg-convert", "-w", str(size), "-h", str(size), svg_path, "-o", png_path], check=True)
        return True
    try:
        import cairosvg
        cairosvg.svg2png(url=svg_path, write_to=png_path, output_width=size, output_height=size)
        return True
    except ImportError:
        pass
    if sys.platform == "darwin" and shutil.which("qlmanage"):
        # Quick Look fallback; filter effects may render less faithfully than rsvg.
        outdir = os.path.dirname(png_path) or "."
        subprocess.run(["qlmanage", "-t", "-s", str(size), "-o", outdir, svg_path],
                       check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        produced = svg_path + ".png"
        produced = os.path.join(outdir, os.path.basename(produced))
        if os.path.exists(produced):
            os.replace(produced, png_path)
            return True
    return False

def slug(name):
    return "".join(c.lower() if c.isalnum() else "_" for c in name).strip("_") or "theme"

def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("themes", help="JSON file: a list of theme objects (see themes.example.json)")
    ap.add_argument("--out", default="out")
    ap.add_argument("--size", type=int, default=1024)
    a = ap.parse_args()

    with open(a.themes) as f:
        themes = json.load(f)
    os.makedirs(a.out, exist_ok=True)

    cells, missing_renderer = [], False
    for th in themes:
        name = th.get("name", "theme")
        s = slug(name)
        svg = build_svg(th)
        svg_path = os.path.join(a.out, f"{s}.svg")
        with open(svg_path, "w") as f:
            f.write(svg)
        png_path = os.path.join(a.out, f"{s}.png")
        ok = render_png(svg_path, png_path, a.size)
        missing_renderer |= not ok
        print(f"{name:20s} -> {svg_path}" + (f", {png_path}" if ok else " (SVG only)"))
        cells.append(f'<figure><div class="i">{svg}</div><figcaption>{html.escape(name)}</figcaption></figure>')

    with open(os.path.join(a.out, "preview.html"), "w") as f:
        f.write("<!doctype html><meta charset=utf-8><title>AB icon themes</title><style>"
                "body{background:#111;color:#eee;font:600 16px system-ui;display:flex;flex-wrap:wrap;gap:24px;padding:24px}"
                "figure{margin:0;text-align:center}.i svg{width:220px;height:220px;border-radius:22%;display:block}"
                "</style>" + "".join(cells))
    print(f"Preview: {os.path.join(a.out, 'preview.html')}")
    if missing_renderer:
        print("No PNG renderer found. Install one with:  brew install librsvg", file=sys.stderr)

if __name__ == "__main__":
    main()
