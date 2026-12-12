"""Offline, revision-bound Analytics library planner (#488); never calls Penpot.

Usage: python3 analytics_library.py snapshots-directory output-directory
Input: main.json/library.json (get-file), main-analytics.json/main-lib.json
(get-page), main-components.json/library-components.json (resolved maps).
Output is authoring data for exactly these snapshots, not a replayable migration.
"""

import collections
import copy
import json
import re
import struct
from pathlib import Path
import sys
import uuid

from pulse_library import (
    Z,
    MAIN,
    LIB,
    geom,
    shifted,
    walk,
    fingerprint,
    paint_projection,
    require_baseline,
    modifications,
)

NS = uuid.UUID("48800000-0000-4000-8000-000000000488")
PAGE = str(uuid.uuid5(NS, "shared-page"))
MIRROR = "f88dc44e-ac54-5c7e-9668-f12a7034e4b5"
ANALYTICS_PAGE = "fcecc0ac-8353-511a-a022-864ac5fe99ab"
ROLES = [
    "action-primary",
    "accent-text",
    "status-info",
    "text-secondary",
    "status-success",
]
VALUES = dict(
    light=["#0033AD", "#993C06", "#146C82", "#4F5A70", "#1A6B38"],
    dark=["#8FB0FF", "#FF8A47", "#A0D3E0", "#A3AEC4", "#6FDF8E"],
)
MARKS = ["circle", "square", "diamond", "triangle", "ring"]


def ident(key):
    return str(uuid.uuid5(NS, key))


def persisted_path(content):
    """New path coordinates are stored as float32 by Penpot's path-data feature."""

    def number(match):
        value = float(match.group())
        stored = struct.unpack("f", struct.pack("f", value))[0]
        return match.group() if stored == value else str(stored)

    return re.sub(r"[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?", number, content)


def colors(theme, file):
    return [
        dict(
            id=ident(f"{file}/{theme}/data-{n}"),
            name=f"data-{n}",
            path=theme.title(),
            color=value,
            opacity=1,
        )
        for n, value in enumerate(VALUES[theme], 1)
    ]


def is_series(name):
    return name.startswith(
        (
            "line:",
            "bars:",
            "band:",
            "bar:",
            "bar part",
            "series mark",
            "action:",
            "area under the line",
            "average line",
        )
    )


def recolor(shape, theme, file):
    """Change only opaque series style references, never literal paint or opacity.

    Penpot's colour sync copies a style's opacity into every paint that refers to
    it, so a translucent band or area bound to an opaque data style would turn
    solid on the next sync. Such paints keep their literal colour, unbound.
    """
    if not is_series(shape["name"]):
        return 0
    palette = {c["color"]: c for c in colors(theme, file)}
    data_ids = {c["id"] for c in palette.values()}
    hollow = "#FFFFFF" if theme == "light" else "#141B31"
    count = 0
    for attr, prefix in [("fills", "fill"), ("strokes", "stroke")]:
        for paint in shape.get(attr, []):
            value = paint.get(prefix + "Color", "").upper()
            if value == hollow and shape["name"].startswith("series mark"):
                continue
            if paint.get(prefix + "Opacity", 1) != 1:
                if paint.get(prefix + "ColorRefId") in data_ids:
                    raise ValueError(
                        f'Translucent series paint bound to an opaque data style: {shape["name"]}'
                    )
                continue
            if value not in palette:
                raise ValueError(f'Unmapped series paint: {shape["name"]}: {value}')
            paint.update(
                {
                    prefix + "ColorRefId": palette[value]["id"],
                    prefix + "ColorRefFile": file,
                }
            )
            count += 1
    return count


def mark(kind, theme, file):
    if kind not in MARKS:
        raise ValueError("Unknown series mark")
    color = colors(theme, file)[MARKS.index(kind)]
    result = dict(
        id=ident(f"{file}/{theme}/mark/{kind}"),
        name="Series mark / " + kind,
        type="rect",
        **geom(0, 0, 10, 10),
        parentId=Z,
        frameId=Z,
        fills=[],
        strokes=[],
    )
    fill = dict(
        fillColor=color["color"],
        fillOpacity=1,
        fillColorRefId=color["id"],
        fillColorRefFile=file,
    )
    result["fills"] = [fill]
    if kind in ["circle", "ring"]:
        result.update(r1=5, r2=5, r3=5, r4=5)
    if kind in ["diamond", "triangle"]:
        result.update(
            type="path",
            content=(
                "M5,0L10,5L5,10L0,5Z" if kind == "diamond" else "M5,0L10,10L0,10Z"
            ),
        )
    if kind == "ring":
        result["fills"] = []
        result["strokes"] = [
            dict(
                strokeColor=color["color"],
                strokeOpacity=1,
                strokeColorRefId=color["id"],
                strokeColorRefFile=file,
                strokeWidth=2,
                strokeAlignment="inner",
                strokeStyle="solid",
            )
        ]
    return result


def bind_header(nodes, mains, component):
    if len(nodes) != len(mains) or any(
        a["type"] != b["type"] for a, b in zip(nodes, mains)
    ):
        raise ValueError("Header structure differs: do not guess shape references")
    for index, (shape, main) in enumerate(zip(nodes, mains)):
        shape["shapeRef"] = main["id"]
        touched = set(shape.get("touched", [])) | {"geometry-group"}
        if shape.get("content") != main.get("content"):
            touched.update(["content-group", "text-content-text"])
        if shape["name"] != main["name"]:
            touched.add("name-group")
        shape["touched"] = sorted(touched)
        if index == 0:
            shape.update(componentId=component, componentFile=LIB, componentRoot=True)
            shape.pop("mainInstance", None)


def boards(page):
    return [page["objects"][i] for i in page["objects"][Z]["shapes"]]


def theme_of(board):
    parts = board["name"].split(" — ")
    if len(parts) < 3 or parts[2] not in VALUES:
        raise ValueError("Unknown board theme: " + board["name"])
    return parts[2]


def segment(page, board, start_name, occurrence=0):
    """A flat card ends exactly before the next card of its kind or the footer."""
    o = page["objects"]
    ids = board["shapes"]
    starts = [k for k, i in enumerate(ids) if o[i]["name"] == start_name]
    if len(starts) <= occurrence:
        raise ValueError(f'Missing {start_name} #{occurrence + 1}: {board["name"]}')
    start = starts[occurrence]
    if start_name.startswith("card /"):
        end = next(
            (
                k
                for k in range(start + 1, len(ids))
                if o[ids[k]]["name"] in (start_name, "Footer")
            ),
            len(ids),
        )
    elif start_name == "switch / view":
        end = start + 5
        if len(ids[start:end]) != 5 or {o[i]["name"] for i in ids[start:end]} != {
            "switch / view",
            "switch / chosen",
            "icon / check",
            "Charts",
            "Tables",
        }:
            raise ValueError("View switch structure differs")
    else:
        end = start + 3
        if (
            o[ids[start + 1]]["name"] != "badge mark"
            or o[ids[start + 2]]["type"] != "text"
        ):
            raise ValueError("Outlined badge structure differs")
    result = []
    for i in ids[start:end]:
        result.extend(copy.deepcopy(list(walk(o, i))))
    return result


def retarget_text_refs(value, file):
    """Point rich-text style references at `file` where they name the main file."""
    if isinstance(value, dict):
        for k, v in value.items():
            if k in ("typographyRefFile", "fillColorRefFile") and v == MAIN:
                value[k] = file
            else:
                retarget_text_refs(v, file)
    elif isinstance(value, list):
        for v in value:
            retarget_text_refs(v, file)


class Assets:
    def __init__(self, file, page, origin_x=0):
        self.file, self.page, self.origin_x = file, page, origin_x
        self.objects = {
            Z: dict(
                id=Z,
                name="Root Frame",
                type="frame",
                **geom(0, 0, 0.01, 0.01),
                parentId=Z,
                frameId=Z,
                shapes=[],
                fills=[],
                strokes=[],
            )
        }
        self.components = []
        self.families = {}

    def add(self, family, props, nodes, use_root=False):
        key = self.file + "/" + family + "/" + json.dumps(props, sort_keys=True)
        cid, mid = ident(key + "/component"), ident(key + "/main")
        fid = ident(self.file + "/" + family + "/family")
        if fid not in self.objects:
            y = len(self.families) * 9000
            self.objects[fid] = dict(
                id=fid,
                name="Analytics / " + family,
                type="frame",
                **geom(self.origin_x, y, 8000, 8000),
                parentId=Z,
                frameId=Z,
                shapes=[],
                fills=[],
                strokes=[],
                showContent=True,
                isVariantContainer=True,
            )
            self.objects[Z]["shapes"].append(fid)
            self.families[family] = fid
        fam = self.objects[fid]
        pos = len(fam["shapes"])
        x, y = self.origin_x + 40 + (pos % 4) * 1900, fam["y"] + 40 + (pos // 4) * 1800
        if not use_root:
            inside = {n["id"] for n in nodes}
            roots = [s for s in nodes if s["parentId"] not in inside]
            left, top = min(s["x"] for s in roots), min(s["y"] for s in roots)
            right, bottom = max(s["x"] + s["width"] for s in roots), max(
                s["y"] + s["height"] for s in roots
            )
            head = dict(
                id=key,
                name=family,
                type="frame",
                **geom(left, top, right - left, bottom - top),
                parentId=Z,
                frameId=Z,
                shapes=[s["id"] for s in roots],
                fills=[],
                strokes=[],
                showContent=True,
            )
            nodes = [head] + nodes
        dx, dy = x - nodes[0]["x"], y - nodes[0]["y"]
        mapping = {
            n["id"]: mid if j == 0 else ident(key + f"/node/{j}")
            for j, n in enumerate(nodes)
        }
        made = []
        for j, s in enumerate(nodes):
            c = shifted(s, dx, dy)
            if c["type"] == "path":
                c["content"] = persisted_path(c["content"])
            c["id"] = mapping[s["id"]]
            c["parentId"] = fid if j == 0 else mapping.get(s["parentId"], mid)
            c["frameId"] = fid if j == 0 else mapping.get(s["frameId"], mid)
            if "shapes" in c:
                c["shapes"] = [mapping[i] for i in s["shapes"]]
            for field in [
                "componentId",
                "componentFile",
                "componentRoot",
                "shapeRef",
                "mainInstance",
                "touched",
                "remoteSynced",
                "variantId",
                "variantName",
                "swapSlot",
            ]:
                c.pop(field, None)
            # Library clones use their own existing shared styles; originals are untouched.
            for group, prefix in [("fills", "fill"), ("strokes", "stroke")]:
                for paint in c.get(group, []):
                    if paint.get(prefix + "ColorRefFile") == MAIN:
                        paint[prefix + "ColorRefFile"] = self.file
            retarget_text_refs(c.get("content", {}), self.file)
            if j == 0:
                c.update(
                    name="Analytics / " + family,
                    componentId=cid,
                    componentFile=self.file,
                    mainInstance=True,
                    componentRoot=True,
                    variantId=fid,
                    variantName=", ".join(str(v) for v in props.values()),
                )
            self.objects[c["id"]] = c
            made.append(c)
        fam["shapes"].append(mid)
        component = dict(
            id=cid,
            name=family,
            path="Analytics",
            mainInstanceId=mid,
            mainInstancePage=self.page,
            variantId=fid,
            variantProperties=[dict(name=k, value=str(v)) for k, v in props.items()],
        )
        self.components.append(component)
        return component, made

    def as_page(self):
        return dict(id=self.page, name="11 Library / Analytics", objects=self.objects)


def plan(snapshots, output):
    src, out = Path(snapshots), Path(output)
    out.mkdir(parents=True, exist_ok=True)
    read = lambda n: json.loads((src / (n + ".json")).read_text())
    main, library = read("main"), read("library")
    original = read("main-analytics")
    page = copy.deepcopy(original)
    o = page["objects"]
    mirror_before = read("main-lib")
    mirror = copy.deepcopy(mirror_before)
    mirror_right = max(b["x"] + b["width"] for b in boards(mirror))
    canonical, local = Assets(LIB, PAGE), Assets(
        MAIN, MIRROR, origin_x=mirror_right + 400
    )
    assets = [canonical, local]
    counts = collections.Counter()
    heads = []
    registry = {}
    for board in boards(page):
        theme = theme_of(board)
        for node in walk(o, board["id"]):
            counts["seriesPaints"] += recolor(node, theme, LIB)
    for theme in VALUES:
        for width in [1280, 1536]:
            b = next(
                b for b in boards(page) if b["name"] == f"Treasury — {width} — {theme}"
            )
            h = next(o[i] for i in b["shapes"] if o[i]["name"] == "Header")
            nodes = copy.deepcopy(list(walk(o, h["id"])))
            for a in assets:
                component, made = a.add(
                    "Header",
                    dict(
                        theme=theme,
                        current="Analytics",
                        width="desktop" if width == 1280 else "wide",
                    ),
                    nodes,
                    True,
                )
                if a is canonical:
                    registry[theme, width] = (component, made)
        for kind in MARKS:
            for a in assets:
                a.add(
                    "Series mark",
                    dict(theme=theme, shape=kind),
                    [mark(kind, theme, a.file)],
                )
        for choice in ["charts", "tables"]:
            title = "Treasury" if choice == "charts" else "Treasury: as tables"
            b = next(
                b for b in boards(page) if b["name"] == f"{title} — 1280 — {theme}"
            )
            switch = segment(page, b, "switch / view")
            # Second chart supplies a legend and Derived badge with real content.
            card = segment(page, b, "card / chart", occurrence=1)
            for a in assets:
                a.add("View switch", dict(theme=theme, selected=choice), switch)
                a.add("Chart card", dict(theme=theme, slot=choice), card)
        for kind in ["derived", "curated"]:
            b = next(
                b
                for b in boards(page)
                if theme_of(b) == theme
                and any(o[i]["name"] == "badge / " + kind for i in b["shapes"])
            )
            for a in assets:
                a.add(
                    "Outlined badge",
                    dict(theme=theme, kind=kind),
                    segment(page, b, "badge / " + kind),
                )
    for b in boards(page):
        for i in b["shapes"]:
            h = o[i]
            if h["name"] != "Header" or b["width"] < 1024:
                continue
            c, mains = registry[theme_of(b), b["width"]]
            bind_header(list(walk(o, i)), mains, c["id"])
            heads.append(dict(board=b["id"], head=i, component=c["id"]))
    # Mirror mains use local styles, including aliases on any embedded chart data.
    shared_to_local = {
        a["id"]: b["id"]
        for t in VALUES
        for a, b in zip(colors(t, LIB), colors(t, MAIN))
    }
    for s in local.objects.values():
        for group, prefix in [("fills", "fill"), ("strokes", "stroke")]:
            for paint in s.get(group, []):
                if paint.get(prefix + "ColorRefId") in shared_to_local:
                    paint[prefix + "ColorRefId"] = shared_to_local[
                        paint[prefix + "ColorRefId"]
                    ]
                    paint[prefix + "ColorRefFile"] = MAIN
    for id, s in local.objects.items():
        if id == Z:
            continue
        if id in mirror["objects"]:
            raise ValueError("Mirror asset already exists; do not replay")
        mirror["objects"][id] = s
    mirror["objects"][Z]["shapes"].extend(local.objects[Z]["shapes"])
    for id, s in original["objects"].items():
        if paint_projection(s) != paint_projection(o[id]):
            raise ValueError("Paint changed: " + id)
    result = dict(
        sources={
            n: dict(id=f["id"], revn=f["revn"], vern=f["vern"])
            for n, f in [("main", main), ("library", library)]
        },
        pages={
            n: fingerprint(p)
            for n, p in [("analytics", original), ("mirror", mirror_before)]
        },
        headers=heads,
        counts=dict(counts, headers=len(heads)),
        components=canonical.components,
        mirrorComponents=local.components,
        colors=[c for t in VALUES for c in colors(t, LIB)],
        mirrorColors=[c for t in VALUES for c in colors(t, MAIN)],
    )
    for name, p in [
        ("analytics", page),
        ("library", canonical.as_page()),
        ("mirror", mirror),
    ]:
        (out / (name + ".json")).write_text(json.dumps(p))
    changes = {
        "library": [dict(type="add-page", id=PAGE, name="11 Library / Analytics")]
        + modifications(
            dict(id=PAGE, objects={Z: canonical.objects[Z] | {"shapes": []}}),
            canonical.as_page(),
        )
        + [dict(type="add-component", **c) for c in canonical.components]
        + [dict(type="add-color", color=c) for c in result["colors"]],
        "main": modifications(mirror_before, mirror)
        + [dict(type="add-component", **c) for c in local.components]
        + [dict(type="add-color", color=c) for c in result["mirrorColors"]]
        + modifications(original, page),
    }
    for name, ch in changes.items():
        (out / (name + "-changes.json")).write_text(json.dumps(ch))
    (out / "plan.json").write_text(json.dumps(result, indent=2))
    print(
        json.dumps(
            dict(
                counts=result["counts"],
                components=len(result["components"]),
                changes={k: len(v) for k, v in changes.items()},
            )
        )
    )
    return result


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    plan(*sys.argv[1:])
