"""Offline native-component planner for #551. Never writes to Penpot.

Usage: python3 pulse_library.py snapshot-directory output-directory
Snapshots: pulse.json/library.json (get-file), home.json/timeline.json (get-page).
The output is revision-bound authoring data, not a replayable migration.
"""

import collections
import copy
import hashlib
import json
import pathlib
import re
import sys
import uuid

Z = "00000000-0000-0000-0000-000000000000"
LIB = "ab3a8046-4d50-817c-8009-01b72e8ab66c"
MAIN = "567e025f-9099-812e-8008-f346ae1e37b3"
NS = uuid.UUID("55100000-0000-4000-8000-000000000551")
PAGE = str(uuid.uuid5(NS, "library-page"))
EPOCH = re.compile(r"^(?:Epoch|Epoche|Kipindi|エポック|纪元)\s*\d+$|^第\s*\d+\s*周期$")
KIND = dict.fromkeys(["Vote", "Abstimmung", "Kura", "Phiếu bầu", "投票"], "Vote entry")
KIND.update(
    dict.fromkeys(
        ["Note", "Notiz", "Maelezo", "Ghi chú", "ノート", "笔记"], "Note entry"
    )
)
KIND.update(
    dict.fromkeys(
        ["Delegation", "Delegations", "Ukabidhi", "Ủy quyền", "委任", "委托", "委託"],
        "Delegation entry",
    )
)
KIND.update(
    dict.fromkeys(
        ["Profile", "Profil", "Wasifu", "Hồ sơ", "プロフィール", "资料"], "Profile"
    )
)
BUNDLE = re.compile(
    r"(small delegations|delegation changes|Delegationsänderungen|ukabidhi|ủy quyền|委任の変更|项委托变更)",
    re.I,
)
STRUCTURAL = {
    "id",
    "parentId",
    "frameId",
    "shapes",
    "shapeRef",
    "componentId",
    "componentFile",
    "componentRoot",
    "mainInstance",
    "touched",
    "remoteSynced",
    "variantId",
    "variantName",
    "swapSlot",
    "positionData",
}
PAIR = re.compile(r"(-?\d+\.?\d*(?:[eE][+-]?\d+)?),(-?\d+\.?\d*(?:[eE][+-]?\d+)?)")
# Absolute commands whose parameters are all x,y pairs; anything else cannot be shifted by PAIR.
PAIRED_COMMANDS = set("MLCSQTZ")


def ident(value):
    return str(uuid.uuid5(NS, value))


def fingerprint(value):
    return hashlib.sha256(
        json.dumps(
            value, sort_keys=True, separators=(",", ":"), ensure_ascii=False
        ).encode()
    ).hexdigest()


def source_page(snapshot):
    """The page of a get-file snapshot, or a get-page snapshot unchanged."""
    if "data" in snapshot:
        return next(iter(snapshot["data"]["pagesIndex"].values()))
    return snapshot


def text(node):
    return (
        node.get("text", "") + "".join(text(c) for c in node.get("children", []))
        if isinstance(node, dict)
        else ""
    )


def words(shape):
    return text(shape.get("content", {})) if shape.get("type") == "text" else ""


def require_baseline(expected_file, current_file, expected_page, current_page):
    if any(expected_file[k] != current_file[k] for k in ("revn", "vern")):
        raise ValueError("Source file revision changed; regenerate from a fresh read")
    if fingerprint(expected_page) != fingerprint(current_page):
        raise ValueError("Source page changed; do not overwrite it")


def paint_projection(shape):
    def visual(value):
        if isinstance(value, dict):
            return {
                k: visual(v)
                for k, v in value.items()
                if k
                not in (
                    "fillColorRefId",
                    "fillColorRefFile",
                    "strokeColorRefId",
                    "strokeColorRefFile",
                    "typographyRefId",
                    "typographyRefFile",
                )
            }
        return [visual(v) for v in value] if isinstance(value, list) else value

    return visual({k: v for k, v in shape.items() if k not in STRUCTURAL})


def walk(objects, id):
    yield objects[id]
    for child in objects[id].get("shapes", []):
        yield from walk(objects, child)


def bounds(shapes):
    x = min(s["x"] for s in shapes)
    y = min(s["y"] for s in shapes)
    return (
        x,
        y,
        max(s["x"] + s["width"] for s in shapes) - x,
        max(s["y"] + s["height"] for s in shapes) - y,
    )


def geom(x, y, w, h):
    w, h = max(w, 0.01), max(h, 0.01)
    return dict(
        x=x,
        y=y,
        width=w,
        height=h,
        rotation=0,
        selrect=dict(x=x, y=y, width=w, height=h, x1=x, y1=y, x2=x + w, y2=y + h),
        points=[
            dict(x=x, y=y),
            dict(x=x + w, y=y),
            dict(x=x + w, y=y + h),
            dict(x=x, y=y + h),
        ],
        transform=dict(a=1, b=0, c=0, d=1, e=0, f=0),
        transformInverse=dict(a=1, b=0, c=0, d=1, e=0, f=0),
        flipX=False,
        flipY=False,
    )


def frame(id, name, children, objects, parent, frame_id):
    return dict(
        id=id,
        name=name,
        type="frame",
        **geom(*bounds([objects[i] for i in children])),
        parentId=parent,
        frameId=frame_id,
        shapes=list(children),
        fills=[],
        strokes=[],
        showContent=True,
    )


def part(family, children, parent, key, **props):
    return dict(
        id=ident(key),
        family=family,
        children=list(children),
        parent=parent,
        props=props,
    )


def pulse_entry_parts(objects, group):
    chunks = []
    for id in group["shapes"]:
        if objects[id]["name"] == "rail" or not chunks:
            chunks.append([])
        chunks[-1].append(id)
    result = []
    for n, ids in enumerate(chunks):
        kind = next(
            (KIND[words(objects[i])] for i in ids if words(objects[i]) in KIND), None
        )
        if not kind or kind == "Profile":
            continue
        if kind == "Delegation entry" and "/ Delegations /" in group["name"]:
            kind = "Delegation bundle"
        result.append(
            part(
                kind,
                ids,
                group["parentId"],
                group["id"] + f"/entry/{n}",
                originalGroup=group["id"],
            )
        )
    return result


def flat_entry_parts(objects, board):
    ids = board["shapes"]
    starts = []
    for index, id in enumerate(ids):
        s = objects[id]
        if s["type"] != "text" or words(s) not in KIND:
            continue
        j = index - 1
        while j >= 0:
            prev = objects[ids[j]]
            name = prev["name"]
            date = (
                prev["type"] == "text"
                and bool(re.search(r"\d", words(prev)))
                and not EPOCH.fullmatch(words(prev))
                and not name.startswith(("h1", "h2", "h3"))
                and not re.search(
                    r"events?|Ereignis|kiện|记录|事件|条|件|Matukio|Tukio", words(prev)
                )
            )
            backdrop = prev["type"] == "rect" and name in (
                "card",
                "note",
                "note tint",
                "note bar",
                "flat",
            )
            if not ((date or backdrop) and s["y"] - 80 <= prev["y"] <= s["y"] + 3):
                break
            if date and (
                words(prev) in KIND
                or "on chain" in words(prev)
                or prev.get("componentId")
            ):
                break
            j -= 1
            if date:
                break
            if index - j > 7:
                break
        starts.append((j + 1, index, KIND[words(s)]))
    result = []
    for n, (start, origin, family) in enumerate(starts):
        end = starts[n + 1][0] if n + 1 < len(starts) else len(ids)
        for k in range(origin + 1, end):
            s = objects[ids[k]]
            if s["name"] in (
                "rail",
                "rail mark",
                "rule",
                "ledger accent",
                "Footer",
            ) or s["name"].startswith(("h3 / ", "Showing ", "card / reading")):
                end = k
                if (
                    s["name"].startswith("h3 / ")
                    and k > origin + 1
                    and objects[ids[k - 1]]["name"] == "card"
                ):
                    end = k - 1
                break
        if family == "Profile":
            continue
        children = ids[start:end]
        copy_text = " ".join(words(objects[i]) for i in children)
        if family == "Delegation entry" and (
            "delegation changes" in copy_text
            or "Delegationsänderungen" in copy_text
            or re.search(
                r"(?:Mabadiliko|委任の変更|项委托变更|thay đổi ủy quyền)", copy_text
            )
        ):
            family = "Delegation bundle"
        if children:
            result.append(
                part(
                    family, children, board["id"], board["id"] + "/entry/" + ids[origin]
                )
            )
    return result


def rebind(value):
    if isinstance(value, dict):
        return {
            k: (
                LIB
                if k
                in (
                    "fillColorRefFile",
                    "strokeColorRefFile",
                    "typographyRefFile",
                    "componentFile",
                )
                and v == MAIN
                else rebind(v)
            )
            for k, v in value.items()
        }
    if isinstance(value, list):
        return [rebind(v) for v in value]
    return value


def shifted(shape, dx, dy):
    s = copy.deepcopy(shape)
    s["x"] += dx
    s["y"] += dy
    if "selrect" in s:
        for k in ("x", "x1", "x2"):
            s["selrect"][k] += dx
        for k in ("y", "y1", "y2"):
            s["selrect"][k] += dy
    for p in s.get("points", []):
        p["x"] += dx
        p["y"] += dy
    if s["type"] == "path" and isinstance(s.get("content"), str):
        unsupported = set(re.findall(r"[A-Za-z]", s["content"])) - PAIRED_COMMANDS
        if unsupported:
            raise ValueError(
                "Unsupported path command(s) "
                + "".join(sorted(unsupported))
                + " in "
                + s["id"]
            )
        s["content"] = PAIR.sub(
            lambda m: f"{float(m[1])+dx},{float(m[2])+dy}", s["content"]
        )
    s.pop("positionData", None)
    return s


def style_signature(shape):
    def no_text(value):
        if isinstance(value, dict):
            return {
                k: no_text(v)
                for k, v in value.items()
                if k
                not in (
                    "text",
                    "typographyRefFile",
                    "fillColorRefFile",
                    "strokeColorRefFile",
                )
            }
        return [no_text(v) for v in value] if isinstance(value, list) else value

    # Geometry and user copy are overrides, never new library assets.
    return (
        shape["type"],
        shape.get("componentId"),
        shape.get("name") if shape["type"] not in ("text", "frame") else None,
        no_text(shape.get("content")) if shape["type"] == "text" else None,
        no_text(shape.get("fills", [])),
        no_text(shape.get("strokes", [])),
    )


def classify_props(p, objects, board, source):
    nodes = [s for i in p["children"] for s in walk(objects, i)]
    w = (
        "mobile"
        if board["width"] < 768
        else "tablet" if board["width"] < 1024 else "desktop"
    )
    theme = "dark" if "— dark" in board["name"] else "light"
    copy_text = " ".join(words(s) for s in nodes)
    state = "default"
    if p["family"] == "Live bar":
        state = next(
            (
                v
                for pattern, v in [
                    ("Live updates unavailable", "unavailable"),
                    ("Reconnecting", "reconnecting"),
                    ("Paused", "paused"),
                    ("Holding", "holding"),
                ]
                if pattern in copy_text
            ),
            "live",
        )
    if p["family"] == "Waiting control":
        state = (
            "latest"
            if "latest" in copy_text or "最新" in copy_text
            else "one" if re.search(r"\b1 new event\b", copy_text) else "many"
        )
    if p["family"] == "Delegation bundle":
        state = (
            "open"
            if "Hide" in copy_text
            or "Collapse" in copy_text
            or "Came from" in copy_text
            or "group-open" in board["name"]
            or "open" in board["name"]
            else "closed"
        )
    if p["family"] == "End line":
        state = (
            "failed"
            if re.search(r"failed|Could not|Try again", copy_text, re.I)
            else (
                "start"
                if re.search(r"Start of|first event", copy_text, re.I)
                else "loading"
            )
        )
    props = dict(theme=theme, width=w, state=state)
    if p["family"].endswith("entry") or p["family"] == "Delegation bundle":
        props.update(
            drep="off" if source == "timeline" else "on",
            time=(
                "on"
                if any(
                    re.fullmatch(
                        r"(?:\d{1,2}:\d{2}(?: UTC)?|[^·]+·\s*\d{1,2}:\d{2}(?: UTC)?)",
                        words(node),
                    )
                    for node in nodes
                )
                else "off"
            ),
        )
    if p["family"] == "Epoch heading":
        props.update(
            current=(
                "on"
                if any(
                    v in copy_text
                    for v in (
                        "Current epoch",
                        "Aktuelle Epoche",
                        "Kipindi cha sasa",
                        "現在のエポック",
                        "当前纪元",
                        "Kỷ nguyên hiện tại",
                    )
                )
                else "off"
            ),
            count=(
                "on"
                if re.search(
                    r"\d[\d,]* (?:events?|Ereignis|sự kiện)|Matukio \d|\d+件|\d+ 条事件|\d+ 条记录",
                    copy_text,
                )
                else "off"
            ),
        )
    if p["family"] == "Epoch figure card":
        props["format"] = "row" if board["width"] < 1024 else "wide"
    return props


def discover(page, source):
    o = page["objects"]
    found = []
    prefix = {"pulse": "", "home": "Home", "timeline": "Timeline"}[source]
    boards = [o[i] for i in o[Z]["shapes"] if o[i]["name"].startswith(prefix)]
    for b in boards:
        if source == "pulse":
            for s in list(walk(o, b["id"])):
                family = {
                    "Heading": "Epoch heading",
                    "Bar": "Live bar",
                    "End line, older": "End line",
                    "End line, newer": "End line",
                }.get(s["name"])
                if s["type"] == "group" and s["name"].startswith("Entry /"):
                    ps = pulse_entry_parts(o, s)
                    found.extend(
                        dict(p, board=b["id"], removeGroup=s["id"]) for p in ps
                    )
                elif s["type"] == "group" and (
                    family or s["name"].startswith("Card /")
                ):
                    family = family or "Epoch figure card"
                    found.append(
                        dict(
                            part(
                                family,
                                s["shapes"],
                                s["parentId"],
                                s["id"] + "/component",
                            ),
                            board=b["id"],
                            removeGroup=s["id"],
                        )
                    )
        else:
            found.extend(dict(p, board=b["id"]) for p in flat_entry_parts(o, b))
            ids = b["shapes"]
            for k, id in enumerate(ids):
                s = o[id]
                if s["type"] == "text" and EPOCH.fullmatch(words(s)):
                    left = k
                    while left and o[ids[left - 1]]["name"] in (
                        "rule",
                        "ledger accent",
                    ):
                        left -= 1
                    right = k + 1
                    while right < len(ids):
                        t = o[ids[right]]
                        if (
                            t["y"] < s["y"] - 5
                            or t["y"] > s["y"] + s["height"] + 3
                            or t["name"] in ("rail", "rail mark", "card", "note")
                        ):
                            break
                        right += 1
                    found.append(
                        dict(
                            part(
                                "Epoch heading", ids[left:right], b["id"], id + "/epoch"
                            ),
                            board=b["id"],
                        )
                    )
                if s["type"] == "text" and re.search(
                    r"^(?:Loading (?:older|newer) epochs|Could not load (?:older|newer) epochs|Start of the record)",
                    words(s),
                ):
                    found.append(
                        dict(
                            part("End line", [id], b["id"], id + "/end"), board=b["id"]
                        )
                    )
                if s.get("componentId") and any(
                    "Back to latest" in words(t) for t in walk(o, id)
                ):
                    found.append(
                        dict(
                            part("Waiting control", [id], b["id"], id + "/waiting"),
                            board=b["id"],
                        )
                    )
    # Nested waiting controls and labelled bars are componentized before their enclosing part.
    extra = []
    for p in found:
        ids = p["children"]
        if p["family"] == "Live bar":
            for k, id in enumerate(ids):
                if o[id]["name"] == "wait" and k + 1 < len(ids):
                    extra.append(
                        dict(
                            part(
                                "Waiting control",
                                ids[k : k + 2],
                                None,
                                p["id"] + "/waiting",
                            ),
                            parentPart=p["id"],
                            board=p["board"],
                        )
                    )
        if p["family"] == "Epoch figure card":
            for k, id in enumerate(ids):
                if (
                    o[id]["type"] == "text"
                    and k + 3 < len(ids)
                    and o[ids[k + 1]]["type"] == "rect"
                    and o[ids[k + 1]]["name"] == "i"
                    and o[ids[k + 2]]["type"] == "rect"
                    and o[ids[k + 3]]["type"] == "text"
                ):
                    extra.append(
                        dict(
                            part(
                                "Labelled vote bar",
                                ids[k : k + 4],
                                None,
                                p["id"] + "/bar/" + id,
                            ),
                            parentPart=p["id"],
                            board=p["board"],
                        )
                    )
    # Timeline Numbers card rows share the labelled-bar family, without replacing the card.
    if source == "timeline":
        for b in boards:
            ids = b["shapes"]
            for k, id in enumerate(ids):
                if (
                    k + 3 < len(ids)
                    and o[id]["type"] == "text"
                    and o[ids[k + 1]]["name"] == "bar track"
                    and o[ids[k + 2]]["name"].startswith("bar:")
                    and o[ids[k + 3]]["type"] == "text"
                    and abs(o[id]["y"] - o[ids[k + 3]]["y"]) <= 3
                    and o[id]["y"] - 3
                    <= o[ids[k + 1]]["y"]
                    <= o[id]["y"] + o[id]["height"]
                ):
                    extra.append(
                        dict(
                            part(
                                "Labelled vote bar",
                                ids[k : k + 4],
                                b["id"],
                                id + "/bar",
                            ),
                            board=b["id"],
                        )
                    )
    all_parts = found + extra
    for p in all_parts:
        p["props"] = classify_props(p, o, o[p["board"]], source)
    return all_parts


def group_parts(page, parts):
    o = page["objects"]
    byid = {p["id"]: p for p in parts}
    # Group outer parts first; child frames then replace their original siblings inside them.
    for p in sorted(parts, key=lambda x: bool(x.get("parentPart"))):
        if p.get("parentPart"):
            p["parent"] = p["parentPart"]
        parent = o[p["parent"]]
        children = p["children"]
        old_parents = {o[i]["parentId"] for i in children}
        position = min(
            (parent["shapes"].index(i) for i in children if i in parent["shapes"]),
            default=len(parent["shapes"]),
        )
        if p.get("removeGroup") in parent["shapes"]:
            position = parent["shapes"].index(p["removeGroup"])
        head = frame(
            p["id"],
            p["family"],
            children,
            o,
            parent["id"],
            parent["id"] if parent["type"] == "frame" else parent["frameId"],
        )
        o[head["id"]] = head
        for par in old_parents:
            o[par]["shapes"] = [i for i in o[par]["shapes"] if i not in children]
        parent["shapes"].insert(min(position, len(parent["shapes"])), head["id"])
        for i in children:
            o[i]["parentId"] = head["id"]
            for s in walk(o, i):
                # Existing nested component descendants keep their own frame ownership.
                if s["id"] == i or s["frameId"] in old_parents:
                    s["frameId"] = head["id"]
        if p.get("parentPart"):
            byid[p["parentPart"]]["children"] = list(o[p["parentPart"]]["shapes"])
    for id in {p.get("removeGroup") for p in parts} - {None}:
        if o[id]["shapes"]:
            raise ValueError("Not all source group children assigned: " + id)
        parent = o[o[id]["parentId"]]
        parent["shapes"].remove(id)
        del o[id]
    for p in parts:
        p["children"] = list(o[p["id"]]["shapes"])
    return page


class Library:
    def __init__(self):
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
        self.components = {}
        self.registry = {}
        self.families = {}
        self.instances = []
        self.colors = {
            theme: dict(
                id=ident("surface.note/" + theme),
                name="surface.note",
                path=theme.capitalize(),
                color=value,
                opacity=1,
            )
            for theme, value in [("light", "#EEE5E4"), ("dark", "#1B151B")]
        }

    def register(self, page, parts, source):
        o = page["objects"]
        for p in sorted(parts, key=lambda x: not bool(x.get("parentPart"))):
            head = o[p["id"]]
            nodes = list(walk(o, head["id"]))
            if p["family"] == "Note entry":
                color = self.colors[p["props"]["theme"]]
                for node in nodes:
                    for fill in node.get("fills", []):
                        if (
                            fill.get("fillColor", "").upper() == color["color"]
                            and fill.get("fillOpacity", 1) == 1
                        ):
                            fill.update(
                                fillColorRefId=color["id"], fillColorRefFile=LIB
                            )
            signature = [
                p["family"],
                p["props"],
                [style_signature(rebind(s)) for s in nodes[1:]],
            ]
            key = fingerprint(signature)
            if key not in self.registry:
                cid = ident("component/" + key)
                mid = ident("main/" + key)
                family_id = ident("family/" + p["family"])
                if family_id not in self.objects:
                    y = len(self.families) * 15000
                    self.objects[family_id] = dict(
                        id=family_id,
                        name="Pulse / " + p["family"],
                        type="frame",
                        **geom(0, y, 12000, 14000),
                        parentId=Z,
                        frameId=Z,
                        fills=[],
                        strokes=[],
                        showContent=True,
                        shapes=[],
                        isVariantContainer=True,
                    )
                    self.objects[Z]["shapes"].append(family_id)
                    self.families[p["family"]] = family_id
                fam = self.objects[family_id]
                pos = len(fam["shapes"])
                x, y = 40 + (pos % 10) * 1200, fam["y"] + 40 + (pos // 10) * 1800
                dx, dy = x - head["x"], y - head["y"]
                mapping = {
                    s["id"]: (
                        mid
                        if s["id"] == head["id"]
                        else ident("main-child/" + key + "/" + str(n))
                    )
                    for n, s in enumerate(nodes)
                }
                props = dict(p["props"], layout=key[:10])
                properties = [dict(name=k, value=v) for k, v in props.items()]
                for s in nodes:
                    clone = shifted(rebind(s), dx, dy)
                    clone["id"] = mapping[s["id"]]
                    clone["parentId"] = (
                        family_id if s["id"] == head["id"] else mapping[s["parentId"]]
                    )
                    clone["frameId"] = (
                        family_id
                        if s["id"] == head["id"]
                        else mapping.get(s["frameId"], mid)
                    )
                    if "shapes" in clone:
                        clone["shapes"] = [mapping[i] for i in s["shapes"]]
                    clone.pop("remoteSynced", None)
                    if s["id"] == head["id"]:
                        clone.update(
                            name=fam["name"],
                            componentId=cid,
                            componentFile=LIB,
                            componentRoot=True,
                            mainInstance=True,
                            variantId=family_id,
                            variantName=", ".join(props.values()),
                        )
                        clone.pop("shapeRef", None)
                        clone.pop("touched", None)
                    elif clone.get("componentId"):
                        clone.pop("componentRoot", None)
                    else:
                        clone.pop("shapeRef", None)
                        clone.pop("componentRoot", None)
                        clone.pop("touched", None)
                    self.objects[clone["id"]] = clone
                fam["shapes"].append(mid)
                self.components[cid] = dict(
                    id=cid,
                    name=p["family"],
                    path="Pulse",
                    mainInstanceId=mid,
                    mainInstancePage=PAGE,
                    variantId=family_id,
                    variantProperties=properties,
                )
                self.registry[key] = dict(
                    component=cid, main=mid, nodes=[mapping[s["id"]] for s in nodes]
                )
            entry = self.registry[key]
            # Bind every original child to its corresponding native main, including nested instances.
            for s, ref in zip(nodes, entry["nodes"]):
                s.update(rebind(s))
                s["shapeRef"] = ref
                if s["id"] == head["id"]:
                    s.update(
                        componentId=entry["component"],
                        componentFile=LIB,
                        componentRoot=True,
                    )
                    s.pop("mainInstance", None)
                    s["touched"] = ["geometry-group"]
                else:
                    s.pop("componentRoot", None)
                    canonical = self.objects[ref]
                    touched = set(s.get("touched", [])) | {"geometry-group"}
                    if s["type"] == "text" and s.get("content") != canonical.get(
                        "content"
                    ):
                        touched |= {"content-group", "text-content-text"}
                    if s["name"] != canonical["name"]:
                        touched.add("name-group")
                    s["touched"] = sorted(touched)
            self.instances.append(
                dict(
                    page=page["id"],
                    source=source,
                    board=p["board"],
                    head=head["id"],
                    family=p["family"],
                    component=entry["component"],
                    main=entry["main"],
                    props=p["props"],
                )
            )

    def complete_waiting_variants(self):
        for theme in ("light", "dark"):
            components = [
                c
                for c in self.components.values()
                if c["name"] == "Waiting control"
                and any(
                    v == dict(name="theme", value=theme) for v in c["variantProperties"]
                )
            ]
            if any(
                dict(name="state", value="latest") in c["variantProperties"]
                for c in components
            ):
                continue
            source = next(
                (
                    c
                    for c in components
                    if dict(name="state", value="many") in c["variantProperties"]
                ),
                None,
            )
            if source is None:
                raise ValueError(
                    "No plural Waiting control to derive the latest state for " + theme
                )
            old = self.objects[source["mainInstanceId"]]
            nodes = list(walk(self.objects, old["id"]))
            mapping = {
                s["id"]: ident("waiting-latest/" + theme + "/" + s["id"]) for s in nodes
            }
            cid = ident("waiting-latest/" + theme)
            props = [
                dict(
                    p,
                    value=(
                        "latest"
                        if p["name"] == "state"
                        else "back-to-latest" if p["name"] == "layout" else p["value"]
                    ),
                )
                for p in source["variantProperties"]
            ]
            for node in nodes:
                clone = copy.deepcopy(node)
                clone["id"] = mapping[node["id"]]
                clone["parentId"] = mapping.get(node["parentId"], node["parentId"])
                clone["frameId"] = mapping.get(node["frameId"], node["frameId"])
                if "shapes" in clone:
                    clone["shapes"] = [mapping[i] for i in clone["shapes"]]
                if node["id"] == old["id"]:
                    clone.update(
                        componentId=cid,
                        variantName=", ".join(p["value"] for p in props),
                    )
                if clone["type"] == "text":

                    def replace(n):
                        if "text" in n:
                            n["text"] = "Back to latest ↑"
                        for child in n.get("children", []):
                            replace(child)

                    replace(clone["content"])
                    clone["name"] = "Back to latest ↑"
                    clone.update(geom(clone["x"], clone["y"], 132, clone["height"]))
                elif clone["type"] == "rect" and clone["name"] == "wait":
                    clone.update(geom(clone["x"], clone["y"], 172, clone["height"]))
                self.objects[clone["id"]] = clone
            new_head = self.objects[mapping[old["id"]]]
            new_head.update(
                geom(*bounds([self.objects[i] for i in new_head["shapes"]]))
            )
            self.objects[old["parentId"]]["shapes"].append(new_head["id"])
            self.components[cid] = dict(
                source, id=cid, mainInstanceId=new_head["id"], variantProperties=props
            )

    def reflow(self):
        y = 0
        for family_id in self.families.values():
            family = self.objects[family_id]
            x, row_y, row_h = 40, y + 40, 0
            for n, id in enumerate(family["shapes"]):
                head = self.objects[id]
                if n and n % 4 == 0:
                    x, row_y, row_h = 40, row_y + row_h + 80, 0
                dx, dy = x - head["x"], row_y - head["y"]
                for node in list(walk(self.objects, id)):
                    self.objects[node["id"]] = shifted(node, dx, dy)
                x += max(head["width"], 1200) + 80
                row_h = max(row_h, head["height"])
            height = row_y + row_h + 40 - y
            family.update(geom(0, y, 5200, height))
            y += height + 160


def modifications(before, after):
    old, new = before["objects"], after["objects"]
    pid = before["id"]
    changes = []
    for id, s in new.items():
        if id not in old:
            add = copy.deepcopy(s)
            if "shapes" in add:
                add["shapes"] = []
            changes.append(
                dict(
                    type="add-obj",
                    id=id,
                    pageId=pid,
                    frameId=s["frameId"],
                    parentId=s["parentId"],
                    obj=add,
                )
            )
    for id, s in new.items():
        if id in old:
            previous = old[id]
            attrs = {
                k: s.get(k)
                for k in previous.keys() | s.keys()
                if previous.get(k) != s.get(k) and k != "touched"
            }
        else:
            # add-obj already carries every attribute except the children it cleared.
            previous = {}
            attrs = {"shapes": s["shapes"]} if s.get("shapes") else {}
        ops = []
        if attrs:
            ops.append(
                dict(
                    type="assign", value=attrs, ignoreTouched=True, ignoreGeometry=True
                )
            )
        if s.get("touched") != previous.get("touched"):
            ops.append(dict(type="set-touched", touched=s.get("touched")))
        if ops:
            changes.append(dict(type="mod-obj", id=id, pageId=pid, operations=ops))
    for id in old.keys() - new.keys():
        changes.append(
            dict(
                type="mod-obj",
                id=id,
                pageId=pid,
                operations=[
                    dict(type="assign", value={"shapes": []}, ignoreTouched=True)
                ],
            )
        )
        changes.append(dict(type="del-obj", id=id, pageId=pid, ignoreTouched=True))
    return changes


def plan(directory, output):
    directory, output = pathlib.Path(directory), pathlib.Path(output)
    output.mkdir(parents=True, exist_ok=True)
    snapshots = {
        n: json.loads((directory / (n + ".json")).read_text())
        for n in ("pulse", "library", "home", "timeline")
    }
    library = Library()
    pages = {}
    for name in ("pulse", "home", "timeline"):
        snap = snapshots[name]
        before = source_page(snap)
        after = copy.deepcopy(before)
        parts = discover(after, name)
        group_parts(after, parts)
        library.register(after, parts, name)
        pages[name] = dict(
            page=before["id"],
            fingerprint=fingerprint(before),
            parts=len(parts),
            boards=sorted({p["board"] for p in parts}),
            changes=modifications(before, after),
        )
        (output / (name + "-after.json")).write_text(
            json.dumps(after, ensure_ascii=False)
        )
    library.complete_waiting_variants()
    library.reflow()
    page = dict(
        id=PAGE,
        name="11 Library — Pulse and activity",
        objects=library.objects,
        options={},
    )
    changes = [dict(type="add-color", color=c) for c in library.colors.values()] + [
        dict(type="add-page", id=PAGE, name=page["name"])
    ]
    empty = dict(id=PAGE, objects={Z: dict(library.objects[Z], shapes=[])})
    changes.extend(modifications(empty, page))
    changes.extend(dict(type="add-component", **c) for c in library.components.values())
    result = dict(
        ticket=551,
        page=PAGE,
        sources={
            name: {k: snapshots[name][k] for k in ("id", "revn", "vern")}
            for name in ("pulse", "library")
        },
        pages=pages,
        libraryChanges=changes,
        components=list(library.components.values()),
        colors=list(library.colors.values()),
        instances=library.instances,
    )
    (output / "library-page.json").write_text(json.dumps(page, ensure_ascii=False))
    (output / "plan.json").write_text(json.dumps(result, ensure_ascii=False))
    print(
        "components",
        len(library.components),
        "instances",
        len(library.instances),
        "families",
        collections.Counter(i["family"] for i in library.instances),
    )
    print(
        "pages",
        {
            n: (p["parts"], len(p["boards"]), len(p["changes"]))
            for n, p in pages.items()
        },
    )
    return result


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    plan(*sys.argv[1:])
