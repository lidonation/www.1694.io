"""Plan native Donor line variants and paint-preserving source instances."""

import copy
import re
from collections import Counter

from analytics_library import Assets, bind_header
from donor_prototype import ident, require
from pulse_library import LIB, MAIN, Z, frame, modifications, paint_projection, walk

PAGE = ident("donor-library-page")
THEMES = ("light", "dark")
FAMILY = "Donor line"
STATES = (
    "Entity profile",
    "DRep with several addresses",
    "Older proof",
    "Long name",
    "No name",
    "Paid by signed-in wallet",
    "Own name",
    "Script",
    "No stake key",
    "Deposit not returned",
)
ADDR = re.compile(r"^addr1.*…")


def boards(page):
    o = page["objects"]
    return [o[i] for i in o[Z]["shapes"]]


def segments(page, board):
    """The reference sheet is a sequence of ten labelled flat cards."""
    o = page["objects"]
    kids = board["shapes"]
    starts = [i for i, id in enumerate(kids) if o[id]["name"] == "donor line"]
    ends = [i - 1 for i in starts[1:]] + [
        next(i for i, id in enumerate(kids) if o[id]["name"] == "design note: data")
    ]
    require(len(starts) == len(STATES), "Reference sheet no longer has ten variants")
    return dict(zip(STATES, (kids[a:b] for a, b in zip(starts, ends))))


def signature(objects, children):
    return [
        (s["type"], len(s.get("shapes", [])))
        for i in children
        for s in walk(objects, i)
    ]


def bind(objects, head, asset, file):
    component, mains = asset
    nodes = list(walk(objects, head))
    require(
        [(s["type"], len(s.get("shapes", []))) for s in nodes]
        == [(s["type"], len(s.get("shapes", []))) for s in mains],
        "Mismatched copy shape tree",
    )
    bind_header(nodes, mains, component["id"])
    nodes[0]["componentFile"] = file
    for s, m in zip(nodes[1:], mains[1:]):
        # The donor component owns these parts. Nested badge/link paint remains
        # identical, but their former standalone component ownership does not.
        for k in (
            "componentRoot",
            "componentId",
            "componentFile",
            "mainInstance",
            "variantId",
            "variantName",
            "remoteSynced",
            "swapSlot",
        ):
            s.pop(k, None)
        touched = set(s["touched"])
        if s.get("hidden") != m.get("hidden"):
            touched.add("visibility-group")
        if s.get("fills") != m.get("fills"):
            touched.add("fill-group")
        if s.get("strokes") != m.get("strokes"):
            touched.add("stroke-group")
        s["touched"] = sorted(touched)


def insert(page, board, children, state, asset):
    o = page["objects"]
    h = ident("line/" + children[0])
    require(h not in o, "Existing donor instance: do not replay")
    head = frame(h, "Treasury / Donor line", children, o, board["id"], board["id"])
    # Add parent first: Penpot reparents an add-obj to the page root if its
    # requested parent does not exist when processing the change.
    background = o.pop(children[0]) if o[children[0]].get("hidden") else None
    o[h] = head
    if background is not None:
        o[background["id"]] = background
    idx = board["shapes"].index(children[0])
    require(
        board["shapes"][idx : idx + len(children)] == children, "Noncontiguous line"
    )
    board["shapes"][idx : idx + len(children)] = [h]
    for i in children:
        o[i].update(parentId=h, frameId=h)
    bind(o, h, asset, MAIN)
    return dict(id=h, component=asset[0]["id"], state=state, board=board["id"])


def line_candidates(objects, board, templates):
    """Find flat table lines by their copy-address triplet and approved state."""
    kids = board["shapes"]
    for p, id in enumerate(kids):
        a = objects[id]
        if (
            a["name"] == "badge / outline"
            and p + 2 < len(kids)
            and objects[kids[p + 2]]["name"] == "Deposit not returned"
        ):
            yield "Deposit not returned", kids[p : p + 5]
            continue
        if (
            not ADDR.match(a["name"])
            or p + 4 >= len(kids)
            or objects[kids[p + 1]]["name"] != "button / copy address"
        ):
            continue
        rest = [objects[i]["name"] for i in kids[p + 3 : p + 8]]
        label = rest[0]
        if label == "No name":
            state = (
                "Script"
                if rest[1].startswith("Held by a script")
                else (
                    "No stake key"
                    if rest[1].startswith("This address has no stake key")
                    else "No name"
                )
            )
        elif label.startswith("+ 2 more addresses"):
            if rest[1] == "No name":
                yield "Unnamed with several addresses", [id]
                continue
            state = "DRep with several addresses"
        elif label == "Baobab Stake Collective":
            state = "Entity profile"
        elif label == "Kijani Labs":
            state = "Own name"
        elif label == "Badge" or label.startswith(
            "Paid from the wallet you are signed in"
        ):
            state = "Paid by signed-in wallet"
        else:
            yield None, [id]
            continue
        yield state, kids[p : p + len(templates[state])]


def refs(node, output):
    if isinstance(node, dict):
        for prefix, key in (
            ("fillColor", "colors"),
            ("strokeColor", "colors"),
            ("typography", "typographies"),
        ):
            if node.get(prefix + "RefId"):
                output.append(
                    (key, node[prefix + "RefId"], node.get(prefix + "RefFile"))
                )
        for value in node.values():
            refs(value, output)
    elif isinstance(node, list):
        for value in node:
            refs(value, output)


def plan(donor, mirror, main, library, header_page, components):
    source = copy.deepcopy(donor)
    o, so = donor["objects"], source["objects"]
    mirror_after = copy.deepcopy(mirror)
    local = Assets(
        MAIN,
        mirror["id"],
        origin_x=max(b["x"] + b["width"] for b in boards(mirror)) + 400,
    )
    canonical = Assets(LIB, PAGE)
    sheets = [
        b for b in boards(donor) if b["name"].startswith("Donor line: variants — ")
    ]
    registry, table = {}, {}
    for theme in THEMES:
        sample = next(
            b for b in sheets if b["name"] == f"Donor line: variants — 1280 — {theme}"
        )
        table[theme] = segments(donor, sample)
        for state, children in table[theme].items():
            nodes = [s for id in children for s in walk(o, id)]
            for assets in (canonical, local):
                component, made = assets.add(
                    FAMILY, dict(theme=theme, state=state), nodes
                )
                component["path"] = "Treasury"
                made[0]["name"] = "Treasury / Donor line"
                assets.objects[made[0]["parentId"]]["name"] = made[0]["name"]
                references = []
                refs(made, references)
                for key, id, file in references:
                    data = {MAIN: main, LIB: library}[file]["data"]
                    require(id in data[key], f"Missing {key} style: {id} in {file}")
                if assets is local:
                    registry[theme, state] = component, made
    instances, detached = [], []
    for b in boards(source):
        theme = b["name"].rsplit(" — ", 1)[-1]
        if b["name"].startswith("Donor line: variants — "):
            lines = list(segments(source, b).items())
        elif b["name"].startswith("Treasury donations: "):
            lines = list(
                line_candidates(so, b, {s: ids[1:] for s, ids in table[theme].items()})
            )
        else:
            continue
        for state, children in lines:
            if state not in STATES:
                detached.append(dict(board=b["name"], state=state or "unrecognized"))
                continue
            asset = registry[theme, state]
            ref = table[theme][state]
            # A table copy omits the decorative background of the reference card.
            # Keep its component background hidden; never add a visible fill.
            if children[0] != ref[0] and so[children[0]]["name"] != "donor line":
                if signature(so, children) != signature(o, ref[1:]):
                    detached.append(dict(board=b["name"], state=state))
                    continue
                at = b["shapes"].index(children[0])
                sample = o[ref[0]]
                bg = copy.deepcopy(sample)
                bg.update(
                    id=ident("bg/" + children[0]),
                    parentId=b["id"],
                    frameId=b["id"],
                    hidden=True,
                )
                for k, v in frame(
                    bg["id"], bg["name"], children, so, b["id"], b["id"]
                ).items():
                    if k in ("x", "y", "width", "height", "selrect", "points"):
                        bg[k] = v
                so[bg["id"]] = bg
                b["shapes"].insert(at, bg["id"])
                children = [bg["id"], *children]
            if signature(so, children) != signature(o, ref):
                detached.append(dict(board=b["name"], state=state))
                continue
            instances.append(insert(source, b, children, state, asset))
    headers, remaining_headers = [], []
    for b in boards(source):
        for i in b["shapes"]:
            if so[i]["name"] != "Header":
                continue
            theme = b["name"].rsplit(" — ", 1)[-1]
            variants = [
                c
                for c in components.values()
                if c["name"] == "Header"
                and {p["name"]: p["value"] for p in c.get("variantProperties", [])}
                == {"theme": theme, "current": "Analytics", "width": "desktop"}
            ]
            if (
                not b["name"].startswith("Treasury donations: ")
                or b["width"] != 1280
                or len(variants) != 1
            ):
                remaining_headers.append(b["name"])
                continue
            c = variants[0]
            s, m = list(walk(so, i)), list(
                walk(header_page["objects"], c["mainInstanceId"])
            )
            if signature(so, [i]) != signature(header_page["objects"], [m[0]["id"]]):
                remaining_headers.append(b["name"])
                continue
            bind_header(s, m, c["id"])
            headers.append(dict(id=i, component=c["id"]))
    for id, original in o.items():
        require(
            paint_projection(original) == paint_projection(so[id]),
            f"Changed paint: {id}",
        )
    mo = mirror_after["objects"]
    require(not (local.objects.keys() - {Z}) & mo.keys(), "Mirror ID collision")
    mo.update({i: s for i, s in local.objects.items() if i != Z})
    mo[Z]["shapes"].extend(local.objects[Z]["shapes"])
    libpage = canonical.as_page() | {"name": "11 Library / Donor line"}
    changes = {
        "main": modifications(mirror, mirror_after)
        + [dict(type="add-component", **c) for c in local.components]
        + modifications(donor, source),
        "library": [dict(type="add-page", id=PAGE, name=libpage["name"])]
        + modifications(
            dict(id=PAGE, objects={Z: libpage["objects"][Z] | {"shapes": []}}), libpage
        )
        + [dict(type="add-component", **c) for c in canonical.components],
    }
    return changes, dict(
        instances=instances,
        detached=detached,
        headers=headers,
        remainingHeaders=remaining_headers,
        variants=local.components,
        sharedVariants=canonical.components,
        counts=dict(Counter(x["state"] for x in instances)),
    )
