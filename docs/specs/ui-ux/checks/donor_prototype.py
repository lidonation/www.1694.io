"""Deterministic, append-only #544 prototype slice from fresh Penpot snapshots."""

import argparse
import copy
import json
from pathlib import Path
from uuid import UUID, uuid5

from analytics_library import persisted_path
from pulse_library import Z, geom, shifted, walk

PAGE = "6777a122-d2ec-582c-86e2-35ba65969e18"
SOURCE = "3cfbc864-3828-59af-846c-ddc453626944"
HOME = "c5dfa9f2-54bd-52f5-858f-1ff70a1d5c66"
TREASURY = "bbcde814-1698-577c-9e26-525ccab154cc"
CARD = "1eec67b5-436a-4a74-a2af-b8fcf0fe5a36"
ENTRY_NAME = "hotspot: Donations card → Naming a donor"
NS = UUID("54400000-0000-4000-8000-000000000544")
SUFFIX = " — 1280 — light"
START = "Treasury donations: named"
STEPS = (
    ("ask:c", "Name a donation: sign in first"),
    ("Sign in", "Treasury donations: paid from your wallet"),
    ("add:c:0", "Name a donation: choose the name and the donations"),
    ("Continue", "Name a donation: signed message"),
    ("Sign the message", "Name a donation: waiting for wallet"),
    ("Waiting for wallet…", "Name a donation: named"),
    ("Done", "Treasury donations: your name added"),
    ("manage:c:0", "My donations"),
    ("rm_go:0", "Remove a name"),
    ("Remove name", "Remove a name: removed"),
    ("Done", "Treasury donations: paid from your wallet"),
)


def require(condition, message):
    if not condition:
        raise ValueError(message)


def ident(key):
    return str(uuid5(NS, key))


def targets(shape):
    return [i["destination"] for i in shape.get("interactions", [])]


def add(shape):
    obj = copy.deepcopy(shape)
    if "shapes" in obj:
        obj["shapes"] = []
    return dict(
        type="add-obj",
        id=obj["id"],
        pageId=PAGE,
        frameId=obj["frameId"],
        parentId=obj["parentId"],
        obj=obj,
    )


def verify_route(objects, root, entry):
    def follow(board, label):
        matches = [
            target
            for i in objects[board]["shapes"]
            for shape in [objects[i]]
            if shape["name"].startswith(f"hotspot: {label} →")
            for target in targets(shape)
        ]
        require(len(set(matches)) == 1, f"Expected one hotspot for {label} on {board}")
        return matches[0]

    require(follow(HOME, "Analytics") == TREASURY, "Home no longer reaches Treasury")
    require(entry in objects[TREASURY]["shapes"], "No Donations card entry")
    require(targets(objects[entry]) == [root], "Donations card destination changed")
    current = root
    route = []
    for key, title in STEPS:
        dest = follow(current, key)
        require(objects[dest]["name"] == title + SUFFIX, f"Wrong destination for {key}")
        route.append(dict(action=key, source=current, destination=dest, title=title))
        current = dest
    return route


def plan(source, prototype):
    require(source["id"] == SOURCE and prototype["id"] == PAGE, "Unexpected pages")
    src, before = source["objects"], prototype["objects"]
    start = [i for i in src[Z]["shapes"] if src[i]["name"] == START + SUFFIX]
    require(len(start) == 1, "Missing or ambiguous source start")
    entry = ident("donations-entry")
    require(entry not in before, "Entry already exists: do not replay")
    card = before[CARD]
    require(
        card["parentId"] == TREASURY and card["name"] == "card / chart", "Wrong card"
    )
    require(before[TREASURY]["name"] == "Analytics", "Unexpected Treasury board")
    roots = set(src[Z]["shapes"])
    selected, pending = {}, list(start)
    while pending:
        key = pending.pop(0)
        if key in selected:
            continue
        board = src[key]
        require(
            key in roots and board["width"] == 1280 and board["name"].endswith(SUFFIX),
            f"Unexpected source destination: {board['name']}",
        )
        nodes = list(walk(src, key))
        selected[key] = nodes
        pending.extend(i for node in nodes for i in targets(node))
    mapping = {s["id"]: ident(s["id"]) for nodes in selected.values() for s in nodes}
    require(not set(mapping.values()) & before.keys(), "Prototype ID collision")
    new = {}
    x = max(s["x"] + s["width"] for s in before.values()) + 400
    row_h = max(src[i]["height"] for i in selected) + 200
    for n, (key, nodes) in enumerate(selected.items()):
        dx = round(x) + (n % 4) * 1480 - src[key]["x"]
        dy = (n // 4) * row_h - src[key]["y"]
        for original in nodes:
            s = shifted(original, dx, dy)
            if s["type"] == "path":
                s["content"] = persisted_path(s["content"])
            s["id"] = mapping[original["id"]]
            for attr in ("parentId", "frameId"):
                s[attr] = Z if s[attr] == Z else mapping[s[attr]]
            if "shapes" in s:
                s["shapes"] = [mapping[i] for i in s["shapes"]]
            for i in s.get("interactions", []):
                i["destination"] = mapping[i["destination"]]
            new[s["id"]] = s
    root = mapping[start[0]]
    new[entry] = dict(
        id=entry,
        name=ENTRY_NAME,
        type="rect",
        parentId=TREASURY,
        frameId=TREASURY,
        **geom(card["x"], card["y"], card["width"], card["height"]),
        fills=[dict(fillColor="#FFFFFF", fillOpacity=0)],
        strokes=[],
        interactions=[
            dict(
                eventType="click",
                actionType="navigate",
                destination=root,
                preserveScroll=False,
            )
        ],
    )
    expected = before | new
    for parent, kids in ((TREASURY, [entry]), (Z, [mapping[i] for i in selected])):
        expected[parent] = before[parent] | {"shapes": before[parent]["shapes"] + kids}
    route = verify_route(expected, root, entry)
    return (
        [add(s) for s in new.values()],
        expected,
        dict(
            entry=entry,
            start=root,
            boards=[mapping[i] for i in selected],
            links=sum(len(targets(s)) for s in new.values()),
            route=route,
        ),
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("source", "prototype", "output"):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    changes, _, evidence = plan(
        json.loads(args.source.read_text()), json.loads(args.prototype.read_text())
    )
    args.output.write_text(json.dumps(dict(changes=changes, evidence=evidence)))


if __name__ == "__main__":
    main()
