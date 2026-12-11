"""Structural text/fill sRGB contrast audit for native #458 exports.

Not a raster, browser, assistive-technology or production WCAG acceptance test.
Usage: impact_contrast.py PAGE MANIFEST OUTPUT
"""

import json
import sys
from pathlib import Path

from impact_boards import text


def rgb(s):
    return [int(s[i : i + 2], 16) / 255 for i in [1, 3, 5]]


def lum(s):
    return sum(
        c * k
        for c, k in zip(
            [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in s],
            [0.2126, 0.7152, 0.0722],
        )
    )


def ratio(a, b):
    x, y = sorted([lum(a), lum(b)])
    return (y + 0.05) / (x + 0.05)


if __name__ == "__main__":
    p = json.loads(Path(sys.argv[1]).read_text())
    o = p["objects"]
    m = json.loads(Path(sys.argv[2]).read_text())
    bad = []
    n = 0
    for row in m["boards"]:
        b = o[row["id"]]
        visible = []

        def visit(id, visible=visible):
            s = o[id]
            if s.get("hidden"):
                return
            visible.append(s)
            for child_id in s.get("shapes", []):
                visit(child_id)

        visit(b["id"])
        rects = [
            s
            for s in visible
            if s["type"] in ["rect", "frame"]
            and any(
                f.get("fillColor") and f.get("fillOpacity", 1) > 0.1
                for f in s.get("fills", [])
            )
        ]
        for s in visible:
            if s["type"] != "text" or not text(s.get("content")).strip():
                continue
            nodes = []

            def leaves(v, nodes=nodes):
                if "text" in v:
                    nodes.append(v)
                for c in v.get("children", []):
                    leaves(c)

            leaves(s["content"])
            cx = s["x"] + min(5, s["width"] / 2)
            cy = s["y"] + s["height"] / 2
            bg = rgb(b["fills"][0]["fillColor"])
            layers = [
                r
                for r in rects
                if r["x"] <= cx <= r["x"] + r["width"]
                and r["y"] <= cy <= r["y"] + r["height"]
            ]
            layers.sort(key=lambda r: r["width"] * r["height"], reverse=True)
            for layer in layers:
                for fill in layer.get("fills", []):
                    if fill.get("fillColor"):
                        alpha = fill.get("fillOpacity", 1)
                        col = rgb(fill["fillColor"])
                        bg = [v * alpha + old * (1 - alpha) for v, old in zip(col, bg)]
            for leaf in nodes:
                fill = next(
                    (v for v in leaf.get("fills", []) if v.get("fillColor")), None
                )
                if not fill:
                    continue
                fg = rgb(fill["fillColor"])
                alpha = fill.get("fillOpacity", 1)
                fg = [v * alpha + old * (1 - alpha) for v, old in zip(fg, bg)]
                size = float(leaf.get("fontSize", 14))
                weight = int(leaf.get("fontWeight", "400"))
                minimum = 3 if size >= 24 or (size >= 18.667 and weight >= 700) else 4.5
                r = ratio(fg, bg)
                n += 1
                if r + 1e-6 < minimum:
                    bad.append(
                        {
                            "board": row["name"],
                            "id": s["id"],
                            "text": leaf["text"][:50],
                            "ratio": round(r, 2),
                            "minimum": minimum,
                            "fg": fill["fillColor"],
                            "bg": bg,
                        }
                    )
    print("text spans", n, "failures", len(bad))
    print(*bad[:20], sep="\n")
    result = {
        "method": "Structural sRGB contrast at text-box left-center against geometrically containing native fills; not raster/production WCAG acceptance",
        "spans": n,
        "failures": bad,
    }
    Path(sys.argv[3]).write_text(json.dumps(result, indent=2))

    raise SystemExit(bool(bad))
