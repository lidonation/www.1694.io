"""Offline native-component planner for #608 (Constitution parts). Never writes to Penpot.

Usage: python3 constitution_library.py snapshot-directory output-directory
       python3 constitution_library.py manifest output-directory receipt.json assets-directory
Snapshots: constitution.json, library.json (get-file) and prototype.json (get-page of
page 12 of 1694.io 2.0). The output is revision-bound authoring data, not a replayable
migration: the writer refuses it when any source revision or page has moved.

One main per family, variant and theme. Each board keeps its own text, width and
position as copy overrides, so a paint or type change on a main reaches every board.
"""

import collections
import copy
import hashlib
import json
import pathlib
import re
import sys
import uuid

from pulse_library import LIB, MAIN, PAIR, PAIRED_COMMANDS, Z

CONSTITUTION = "e2695525-2faf-80c4-8009-0c87d8d85c76"
CONSTITUTION_PAGE = "1e9ef4a0-42a4-5d9d-95fb-a2d8af39c0c1"
PROTOTYPE_PAGE = "6777a122-d2ec-582c-86e2-35ba65969e18"
PROTOTYPE_BOARDS = (
    "faff53ad-edb3-53ab-b2f8-ae59e6b25ea6",
    "cfe1d89a-3a1b-5985-b790-72c0eb5458f4",
)
NS = uuid.UUID("60800000-0000-4000-8000-000000000608")
PAGE_NAME = "11 Library — Constitution"
PATH = "Constitution"


def ident(key):
    return str(uuid.uuid5(NS, key))


PAGE = ident("library-page")

# The five parts of spec 13 section 13.1, with every variant value the library carries.
FAMILIES = {
    "Version picker": dict(
        state=["closed", "open"],
        status=["in force", "not ratified", "neutral", "not chosen", "all versions"],
    ),
    "Version list item": dict(
        state=["default", "current", "text unavailable"],
        status=["in force", "not ratified", "neutral"],
    ),
    "Change bar": dict(form=["with side by side", "without side by side", "narrow"]),
    "Fold control": dict(state=["paragraphs", "sections", "opened"]),
    "Comparison section": dict(
        state=["added", "removed", "changed", "moved", "changed and moved"]
    ),
}
THEMES = ("light", "dark")

# Badge backgrounds by library colour name, language-independent.
BADGE_KIND = {
    "status.success-bg": "success",
    "status.danger-bg": "danger",
    "status.warning-bg": "warning",
    "status.info-bg": "info",
    "border.subtle": "neutral",
}
# Replaced, the Interim Constitution and #611's "Status not confirmed" share the neutral badge.
STATUS = {"success": "in force", "danger": "not ratified", "neutral": "neutral"}
SECTION_STATE = {
    ("success",): "added",
    ("danger",): "removed",
    ("warning",): "changed",
    ("info",): "moved",
    ("warning", "info"): "changed and moved",
}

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
GEOMETRY = {
    "x",
    "y",
    "width",
    "height",
    "selrect",
    "points",
    "transform",
    "transformInverse",
    "rotation",
    "flipX",
    "flipY",
}
NUMBER = re.compile(r"-?\d+\.?\d*(?:[eE][+-]?\d+)?")
EPS = 0.01


def require(condition, message):
    if not condition:
        raise ValueError(message)


def fingerprint(value):
    return hashlib.sha256(
        json.dumps(value, sort_keys=True, ensure_ascii=False).encode()
    ).hexdigest()


def text(node):
    if node is None:
        return ""
    out = []

    def walk(n):
        if "text" in n:
            out.append(n["text"])
        for c in n.get("children", []):
            walk(c)

    walk(node)
    return "".join(out)


def leaves(content):
    out = []

    def walk(n):
        if "text" in n:
            out.append(n)
        for c in n.get("children", []):
            walk(c)

    walk(content or {})
    return out


def walk(objects, id):
    s = objects[id]
    yield s
    for k in s.get("shapes") or []:
        yield from walk(objects, k)


def bounds(shapes):
    x1 = min(s["selrect"]["x1"] for s in shapes)
    y1 = min(s["selrect"]["y1"] for s in shapes)
    x2 = max(s["selrect"]["x2"] for s in shapes)
    y2 = max(s["selrect"]["y2"] for s in shapes)
    return x1, y1, x2 - x1, y2 - y1


IDENTITY = dict(a=1.0, b=0.0, c=0.0, d=1.0, e=0.0, f=0.0)


def geom(x, y, w, h):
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
        transform=dict(IDENTITY),
        transformInverse=dict(IDENTITY),
        flipX=False,
        flipY=False,
    )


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
        content = s["content"]
        # Read the commands with the numbers taken out, so an exponent is not a command.
        unsupported = set(re.findall(r"[A-Za-z]", NUMBER.sub("", content)))
        require(
            not unsupported - PAIRED_COMMANDS, "Unsupported path command in " + s["id"]
        )
        # Every number must be half of an x,y pair, or it would be left unshifted.
        require(
            len(NUMBER.findall(content)) == 2 * len(PAIR.findall(content)),
            "Path coordinates not in x,y pairs in " + s["id"],
        )
        s["content"] = PAIR.sub(
            lambda m: f"{round(float(m[1]) + dx, 3)},{round(float(m[2]) + dy, 3)}",
            s["content"],
        )
    s.pop("positionData", None)
    return s


# ---------------------------------------------------------------- discovery


class Colours:
    def __init__(self, library):
        self.names = {k: v["name"] for k, v in library["data"]["colors"].items()}

    def kind(self, shape):
        for f in shape.get("fills", []):
            name = self.names.get(f.get("fillColorRefId"))
            if name in BADGE_KIND:
                return BADGE_KIND[name]
        return None


def boards(objects, only=None):
    ids = objects[Z]["shapes"]
    return [objects[i] for i in ids if only is None or i in only]


def theme_of(board):
    """The board's theme from its name, or from its page fill for the prototype boards."""
    name = board["name"]
    if " — dark" in name:
        return "dark"
    if " — light" in name:
        return "light"
    fill = (board.get("fills") or [{}])[0].get("fillColor", "").upper()
    require(fill in ("#F6F7FB", "#0B1020"), "Unknown board theme: " + name)
    return "light" if fill == "#F6F7FB" else "dark"


def part(family, board, parent, children, props, objects):
    first = objects[children[0]]
    return dict(
        id=ident("copy/" + board["id"] + "/" + family + "/" + children[0]),
        family=family,
        board=board["id"],
        boardName=board["name"],
        width=board["width"],
        parent=parent,
        children=list(children),
        props=props,
        anchor=first["id"],
    )


def badge_runs(objects, ids, start, colours):
    """Badges from `start`: a rect named badge, an optional badge mark, then its label."""
    runs, i = [], start
    while (
        i < len(ids)
        and objects[ids[i]]["type"] == "rect"
        and objects[ids[i]]["name"] == "badge"
    ):
        j = i + 1
        if j < len(ids) and objects[ids[j]]["name"] == "badge mark":
            j += 1
        require(
            j < len(ids) and objects[ids[j]]["type"] == "text", "Badge without label"
        )
        runs.append((colours.kind(objects[ids[i]]), ids[i : j + 1]))
        i = j + 1
    return runs, i


def section_heads(objects, board, group, colours, theme):
    ids = group["shapes"]
    first = objects[ids[0]]
    if first["type"] != "rect" or first["name"] != "header / rule":
        return []  # the head is above the board's edge; only body text is in view
    # The rule, an optional article line and the title come before the state badges.
    i = next(
        (
            n
            for n in (2, 3)
            if n < len(ids)
            and objects[ids[n]]["type"] == "rect"
            and objects[ids[n]]["name"] == "badge"
        ),
        None,
    )
    if i is None:
        return []  # an unchanged section, shown with all text; not one of the five
    require(
        all(objects[k]["type"] == "text" for k in ids[1:i]),
        "Section head titles not found: " + group["id"],
    )
    runs, j = badge_runs(objects, ids, i, colours)
    kinds = tuple(k for k, _ in runs)
    require(
        kinds in SECTION_STATE, "Unknown section badges %r in %s" % (kinds, group["id"])
    )
    if j < len(ids):
        nxt = objects[ids[j]]
        last = objects[runs[-1][1][0]]
        if (
            nxt["type"] == "text"
            and abs(nxt["height"] - 20) < 1
            and nxt["y"] - (last["y"] + last["height"]) < 12
            and nxt["x"] == first["x"]
        ):
            j += 1  # "Was Section 2, Article V." or "Much of its wording is now in …"
    props = dict(theme=theme, state=SECTION_STATE[kinds])
    return [part("Comparison section", board, group["id"], ids[:j], props, objects)]


def folds(objects, board, group, theme):
    out, ids = [], group["shapes"]
    for n, i in enumerate(ids):
        s = objects[i]
        if s["type"] == "rect" and s["name"] == "fold":
            kids = ids[n : n + 3]
            require(
                len(kids) == 3 and all(objects[k]["type"] == "text" for k in kids[1:]),
                "Fold control without its two labels: " + i,
            )
            # Inside a section it folds paragraphs; between sections it folds sections.
            # Read from the place, not the words, so every language is classified alike.
            inside = group["name"].startswith("Section / ")
            state = "paragraphs" if inside else "sections"
            out.append(
                part(
                    "Fold control",
                    board,
                    group["id"],
                    kids,
                    dict(theme=theme, state=state),
                    objects,
                )
            )
    return out


def change_bar(objects, board, group, theme):
    names = {objects[i]["name"] for i in group["shapes"]}
    form = (
        "with side by side"
        if "seg" in names
        else "without side by side" if "tr" in names else "narrow"
    )
    return [
        part(
            "Change bar",
            board,
            group["id"],
            group["shapes"],
            dict(theme=theme, form=form),
            objects,
        )
    ]


def pickers(objects, board, group, colours, theme):
    out, ids = [], group["shapes"]
    for n, i in enumerate(ids):
        s = objects[i]
        if s["type"] == "rect" and s["name"] in ("from-b", "to-b", "cf-b", "ct-b"):
            require(
                n > 0 and objects[ids[n - 1]]["type"] == "text",
                "Picker without label: " + i,
            )
            require(
                n + 1 < len(ids) and objects[ids[n + 1]]["type"] == "text",
                "Picker without version name: " + i,
            )
            runs, j = badge_runs(objects, ids, n + 2, colours)
            require(len(runs) <= 1, "Picker with two status badges: " + i)
            k = j
            while k < len(ids) and objects[ids[k]]["type"] == "text":
                k += 1  # the epochs, on one line or wrapped onto two
            require(k > j, "Picker without epochs: " + i)
            require(
                k < len(ids) and objects[ids[k]]["name"] == "chevron",
                "Picker without chevron: " + i,
            )
            # #611: with no version chosen the picker shows a prompt and no badge.
            status = STATUS[runs[0][0]] if runs else "not chosen"
            props = dict(theme=theme, state="closed", status=status)
            out.append(
                part(
                    "Version picker",
                    board,
                    group["id"],
                    ids[n - 1 : k + 1],
                    props,
                    objects,
                )
            )
    return out


def menu(objects, board, group, theme):
    props = dict(theme=theme, state="open", status="all versions")
    return [part("Version picker", board, group["id"], group["shapes"], props, objects)]


def list_item(objects, board, group, colours, theme):
    ids = group["shapes"]
    first = objects[ids[0]]
    if len(ids) < 3:
        return (
            []
        )  # only the item's rule is inside the board; nothing of the item to link
    # The first item of a #611 list has no rule above it.
    lead = (
        1
        if first["type"] == "rect" and first["name"] in ("current", "li / rule")
        else 0
    )
    require(lead or first["type"] == "text", "Unknown list item: " + group["id"])
    require(
        objects[ids[lead]]["type"] == "text", "List item without a name: " + group["id"]
    )
    runs, _ = badge_runs(objects, ids, lead + 1, colours)
    require(runs, "List item without a status badge: " + group["id"])
    state = "current" if first["name"] == "current" else "default"
    if len(runs) > 1:
        require(
            [k for k, _ in runs[1:]] == ["warning"],
            "Unknown list item badges: " + group["id"],
        )
        state = "text unavailable"
    props = dict(theme=theme, state=state, status=STATUS[runs[0][0]])
    return [part("Version list item", board, group["id"], ids, props, objects)]


def discover(objects, colours, only=None):
    parts = []
    for board in boards(objects, only):
        theme = theme_of(board)
        for s in walk(objects, board["id"]):
            if s["type"] != "group":
                continue
            name = s["name"]
            if name.startswith("Section / "):
                parts += section_heads(objects, board, s, colours, theme)
            if name.startswith("Section / ") or name == "The constitution":
                parts += folds(objects, board, s, theme)
            if name == "Change bar":
                parts += change_bar(objects, board, s, theme)
            if name == "Compare two versions":
                parts += pickers(objects, board, s, colours, theme)
            if name == "Version menu":
                parts += menu(objects, board, s, theme)
            if name.startswith("Version / "):
                parts += list_item(objects, board, s, colours, theme)
    seen = collections.Counter(c for p in parts for c in p["children"])
    require(all(n == 1 for n in seen.values()), "A shape was claimed by two parts")
    return parts


# ---------------------------------------------------------------- slots


BOX = {"from-b", "to-b", "cf-b", "ct-b"}


def first_leaf(shape):
    found = leaves(shape.get("content"))
    return found[0] if found else {}


def token(shape):
    """What a shape is within its part, independent of its words and position."""
    if shape["type"] == "text":
        leaf = first_leaf(shape)
        return ("text", str(leaf.get("fontSize")), str(leaf.get("fontWeight")))
    name = "box" if shape["name"] in BOX else shape["name"]
    return (shape["type"], name)


def lcs(a, b):
    """Index pairs of a longest common subsequence of token lists a and b."""
    n, m = len(a), len(b)
    t = [[0] * (m + 1) for _ in range(n + 1)]
    for i in range(n - 1, -1, -1):
        for j in range(m - 1, -1, -1):
            t[i][j] = (
                t[i + 1][j + 1] + 1 if a[i] == b[j] else max(t[i + 1][j], t[i][j + 1])
            )
    pairs, i, j = [], 0, 0
    while i < n and j < m:
        if a[i] == b[j]:
            pairs.append((i, j))
            i, j = i + 1, j + 1
        elif t[i + 1][j] >= t[i][j + 1]:
            i += 1
        else:
            j += 1
    return pairs


WIDTH_ORDER = {1280: 0, 768: 1, 1536: 2, 375: 3}


def preference(p):
    """Exemplar order: 1280 English boards first, the plain state before the others."""
    name = p["boardName"]
    lang = name.rsplit(" — ", 1)[-1]
    english = len(lang) != 2
    return (
        not english,
        WIDTH_ORDER.get(p["width"], 9),
        name.count(" — "),
        -len(p["children"]),
        name,
        p["anchor"],
    )


def key_of(p):
    return (p["family"],) + tuple(p["props"][k] for k in prop_names(p["family"]))


def prop_names(family):
    return ["theme"] + list(FAMILIES[family])


def build_slots(instances, objects_of):
    """A slot list that every instance of one variant is a subsequence of.

    The exemplar's shapes are the visible slots. A shape only some boards have (a wrapped
    second line, a missing rule) becomes an extra slot, hidden on the main."""
    ordered = sorted(instances, key=preference)
    exemplar = ordered[0]
    eo = objects_of(exemplar)
    ex, ey, _, _ = bounds([eo[i] for i in exemplar["children"]])
    slots = [
        dict(token=token(eo[i]), shape=eo[i], dx=ex, dy=ey, extra=False)
        for i in exemplar["children"]
    ]
    for p in ordered[1:]:
        o = objects_of(p)
        px, py, _, _ = bounds([o[i] for i in p["children"]])
        toks = [token(o[i]) for i in p["children"]]
        pairs = lcs(toks, [s["token"] for s in slots])
        matched = {i: j for i, j in pairs}
        inserted = 0
        last = -1
        for i, cid in enumerate(p["children"]):
            if i in matched:
                last = matched[i] + inserted
                continue
            slot = dict(token=toks[i], shape=o[cid], dx=px, dy=py, extra=True)
            slots.insert(last + 1, slot)
            inserted += 1
            last += 1
    return exemplar, slots


def assign(p, objects, slots):
    """Map each child of a part to one slot; every child must land in a slot."""
    toks = [token(objects[i]) for i in p["children"]]
    pairs = lcs(toks, [s["token"] for s in slots])
    require(len(pairs) == len(toks), "Part not covered by its slots: " + p["id"])
    return {j: p["children"][i] for i, j in pairs}


# ---------------------------------------------------------------- overrides


def clean_paint(value):
    """Paint without the file a colour or type style is read from."""
    if isinstance(value, dict):
        return {
            k: clean_paint(v)
            for k, v in value.items()
            if k not in ("fillColorRefFile", "strokeColorRefFile", "typographyRefFile")
        }
    if isinstance(value, list):
        return [clean_paint(v) for v in value]
    return value


def text_attrs(content):
    def strip(n):
        if isinstance(n, list):
            return [strip(v) for v in n]
        if isinstance(n, dict):
            return {k: strip(v) for k, v in n.items() if k != "text"}
        return n

    return clean_paint(strip(content or {}))


def text_shape(content):
    def shape(n):
        return [n.get("type"), [shape(c) for c in n.get("children", [])]]

    return shape(content or {})


def relative(shape, ox, oy):
    return shifted(shape, -ox, -oy)


def close(a, b):
    return abs(a - b) <= EPS


def same_geometry(a, b):
    if not all(close(a[k], b[k]) for k in ("x", "y", "width", "height")):
        return False
    if a.get("growType") != b.get("growType"):
        return False
    if a["type"] == "path" and a.get("content") != b.get("content"):
        return paths_equal(a.get("content"), b.get("content"))
    return True


def paths_equal(a, b):
    """Path data equal to within EPS, command by command."""
    if not isinstance(a, str) or not isinstance(b, str):
        return a == b
    numbers = lambda d: [float(v) for pair in PAIR.findall(d) for v in pair]
    commands = lambda d: re.sub(r"[^A-Za-z]", "", NUMBER.sub("", d))
    na, nb = numbers(a), numbers(b)
    return (
        commands(a) == commands(b)
        and len(na) == len(nb)
        and all(close(x, y) for x, y in zip(na, nb))
    )


RADIUS = ("r1", "r2", "r3", "r4", "rx", "ry")
COMPARED = (
    {"fills", "strokes", "content", "name", "hidden", "growType"}
    | set(RADIUS)
    | GEOMETRY
)


def touched(copy_rel, main_rel):
    """The override groups a copy carries against its main, both relative to their roots."""
    t = set()
    if not same_geometry(copy_rel, main_rel):
        t.add("geometry-group")
    if clean_paint(copy_rel.get("fills", [])) != clean_paint(main_rel.get("fills", [])):
        t.add("fill-group")
    if clean_paint(copy_rel.get("strokes", [])) != clean_paint(
        main_rel.get("strokes", [])
    ):
        t.add("stroke-group")
    if any(copy_rel.get(k, 0) != main_rel.get(k, 0) for k in RADIUS):
        t.add("radius-group")
    if bool(copy_rel.get("hidden")) != bool(main_rel.get("hidden")):
        t.add("visibility-group")
    if copy_rel.get("name") != main_rel.get("name"):
        t.add("name-group")
    if copy_rel["type"] == "text":
        a, b = copy_rel.get("content"), main_rel.get("content")
        if text_shape(a) != text_shape(b):
            t |= {"content-group", "text-content-structure"}
        if text(a) != text(b):
            t |= {"content-group", "text-content-text"}
        if text_attrs(a) != text_attrs(b):
            t |= {"content-group", "text-content-attribute"}
    others = {
        k
        for k in (copy_rel.keys() | main_rel.keys()) - STRUCTURAL - COMPARED
        if clean_paint(copy_rel.get(k)) != clean_paint(main_rel.get(k))
    }
    require(
        not others, "Unhandled override %s on %s" % (sorted(others), copy_rel["id"])
    )
    return sorted(t)


# ---------------------------------------------------------------- library

# Widths measured in Chromium with the prototype's Source Sans 3: the fold labels at 14 px,
# Text unavailable as the 12 px semibold badge label of the state=nofetch history. Each is
# given the allowance the boards' one-line labels have (x 1.07 + 8): spec 13 section 13.1.1.
MEASURED = {"4 unchanged sections": 129, "Hide": 28, "Show": 34, "Text unavailable": 84}


def one_line_width(label):
    return round(MEASURED[label] * 1.07 + 8, 3)


def retext(shape, value):
    s = copy.deepcopy(shape)
    found = leaves(s.get("content"))
    require(len(found) == 1, "Only a one-run label can be retexted: " + shape["id"])
    found[0]["text"] = value
    s["name"] = value[:40]
    s.pop("positionData", None)
    return s


def regeom(shape, x=None, width=None):
    s = copy.deepcopy(shape)
    nx = s["x"] if x is None else x
    nw = s["width"] if width is None else width
    s.update(geom(nx, s["y"], nw, s["height"]))
    s["flipX"], s["flipY"] = shape.get("flipX"), shape.get("flipY")
    return s


def main_clone(shape):
    s = {
        k: copy.deepcopy(v)
        for k, v in shape.items()
        if k not in STRUCTURAL and k != "interactions"
    }
    s["id"], s["type"] = shape["id"], shape["type"]
    return s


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
        self.containers = {}

    def container(self, family):
        if family not in self.containers:
            cid = ident("family/" + family)
            self.objects[cid] = dict(
                id=cid,
                name=PATH + " / " + family,
                type="frame",
                **geom(0, 0, 100, 100),
                parentId=Z,
                frameId=Z,
                fills=[],
                strokes=[],
                showContent=True,
                shapes=[],
                isVariantContainer=True,
            )
            self.objects[Z]["shapes"].append(cid)
            self.containers[family] = cid
        return self.containers[family]

    def add(self, key, slots, source):
        """slots: [dict(shape=<shape relative to the main's origin>, extra=bool)]."""
        family = key[0]
        names = prop_names(family)
        props = dict(zip(names, key[1:]))
        for n, v in props.items():
            require(
                n == "theme" and v in THEMES or v in FAMILIES[family].get(n, []),
                "Unknown variant %r" % (key,),
            )
        label = "/".join(key)
        cid, mid = ident("component/" + label), ident("main/" + label)
        fam = self.container(family)
        visible = [s["shape"] for s in slots if not s["extra"]]
        _, _, w, h = bounds(visible)
        ids = []
        for n, slot in enumerate(slots):
            s = main_clone(slot["shape"])
            s["id"] = ident("main-child/" + label + "/" + str(n))
            s["parentId"] = s["frameId"] = mid
            if slot["extra"]:
                s["hidden"] = True
            else:
                s.pop("hidden", None)
            self.objects[s["id"]] = s
            ids.append(s["id"])
        self.objects[mid] = dict(
            id=mid,
            name=PATH + " / " + family,
            type="frame",
            **geom(0, 0, w, h),
            parentId=fam,
            frameId=fam,
            fills=[],
            strokes=[],
            showContent=True,
            shapes=ids,
            componentId=cid,
            componentFile=LIB,
            componentRoot=True,
            mainInstance=True,
            variantId=fam,
            variantName=", ".join(props.values()),
        )
        self.objects[fam]["shapes"].append(mid)
        self.components[cid] = dict(
            id=cid,
            name=family,
            path=PATH,
            mainInstanceId=mid,
            mainInstancePage=PAGE,
            variantId=fam,
            variantProperties=[dict(name=k, value=v) for k, v in props.items()],
        )
        self.registry[key] = dict(
            component=cid, main=mid, nodes=ids, width=w, height=h, source=source
        )

    def main_slots(self, key):
        entry = self.registry[key]
        return [
            dict(shape=self.objects[i], extra=bool(self.objects[i].get("hidden")))
            for i in entry["nodes"]
        ]

    def from_instances(self, key, instances, objects_of):
        exemplar, slots = build_slots(instances, objects_of)
        rel = [
            dict(shape=relative(s["shape"], s["dx"], s["dy"]), extra=s["extra"])
            for s in slots
        ]
        self.add(
            key,
            rel,
            dict(
                board=exemplar["boardName"],
                boardId=exemplar["board"],
                part=exemplar["id"],
            ),
        )

    def derive(self):
        """The variants no board shows, drawn from the nearest main (spec 13 section 13.1)."""
        for theme in THEMES:
            fold = self.main_slots(("Fold control", theme, "paragraphs"))
            box, label, show = [s["shape"] for s in fold]
            sections = retext(label, "4 unchanged sections")
            sections = regeom(sections, width=one_line_width("4 unchanged sections"))
            self.add(
                ("Fold control", theme, "sections"),
                [
                    dict(shape=box, extra=False),
                    dict(shape=sections, extra=False),
                    dict(shape=show, extra=False),
                ],
                dict(derived="Fold control, paragraphs", text="4 unchanged sections"),
            )
            hide = retext(show, "Hide")
            hide = regeom(
                hide,
                x=show["x"] + MEASURED["Show"] - MEASURED["Hide"],
                width=one_line_width("Hide"),
            )
            self.add(
                ("Fold control", theme, "opened"),
                [
                    dict(shape=box, extra=False),
                    dict(shape=label, extra=False),
                    dict(shape=hide, extra=False),
                ],
                dict(derived="Fold control, paragraphs", text="Hide"),
            )
            both = self.main_slots(("Comparison section", theme, "changed and moved"))
            kinds = [token(s["shape"]) for s in both]
            first = kinds.index(("rect", "badge"))
            second = kinds.index(("rect", "badge"), first + 1)
            dx = both[first]["shape"]["x"] - both[second]["shape"]["x"]
            moved = (
                both[:first]
                + [
                    dict(shape=shifted(s["shape"], dx, 0), extra=s["extra"])
                    for s in both[second : second + 3]
                ]
                + both[second + 3 :]
            )
            self.add(
                ("Comparison section", theme, "moved"),
                moved,
                dict(
                    derived="Comparison section, changed and moved",
                    without="Changed badge",
                ),
            )
            item = self.main_slots(
                ("Version list item", theme, "default", "not ratified")
            )
            kinds = [token(s["shape"]) for s in item]
            at = kinds.index(("rect", "badge"))
            status, status_label = item[at]["shape"], item[at + 2]["shape"]
            changed = self.main_slots(("Comparison section", theme, "changed"))
            ck = [token(s["shape"]) for s in changed]
            cb = ck.index(("rect", "badge"))
            wbadge, wmark, wlabel = [s["shape"] for s in changed[cb : cb + 3]]
            # Prototype, state=nofetch: the second badge starts 100 px after the first and is 114 px wide.
            bx, by = status["x"] + 100, status["y"]
            badge = regeom(
                shifted(wbadge, bx - wbadge["x"], by - wbadge["y"]), width=114
            )
            mark = shifted(wmark, bx + 8 - wmark["x"], by + 8 - wmark["y"])
            text_unavailable = retext(wlabel, "Text unavailable")
            text_unavailable = shifted(
                text_unavailable, bx + 22 - wlabel["x"], status_label["y"] - wlabel["y"]
            )
            text_unavailable = regeom(
                text_unavailable, width=one_line_width("Text unavailable")
            )
            slots = (
                item[: at + 3]
                + [
                    dict(shape=badge, extra=False),
                    dict(shape=mark, extra=False),
                    dict(shape=text_unavailable, extra=False),
                ]
                + item[at + 3 :]
            )
            self.add(
                ("Version list item", theme, "text unavailable", "not ratified"),
                slots,
                dict(
                    derived="Version list item, default, not ratified",
                    added="Text unavailable badge",
                ),
            )

    def variant_order(self, family, mid):
        """Mains in the order of FAMILIES, light before dark."""
        values = dict(theme=list(THEMES), **FAMILIES[family])
        props = self.components[self.objects[mid]["componentId"]]["variantProperties"]
        return [values[p["name"]].index(p["value"]) for p in props]

    def reflow(self):
        y = 0
        for family in FAMILIES:
            fid = self.containers[family]
            fam = self.objects[fid]
            fam["shapes"].sort(key=lambda mid: self.variant_order(family, mid))
            x, row_y, row_h, width = 40, y + 40, 0, 0
            for n, mid in enumerate(fam["shapes"]):
                head = self.objects[mid]
                if n and n % 4 == 0:
                    x, row_y, row_h = 40, row_y + row_h + 80, 0
                dx, dy = x - head["x"], row_y - head["y"]
                for node in list(walk(self.objects, mid)):
                    self.objects[node["id"]] = shifted(node, dx, dy)
                x += max(head["width"], 400) + 80
                width = max(width, x)
                row_h = max(row_h, head["height"])
            height = row_y + row_h + 40 - y
            fam.update(geom(0, y, width, height))
            y += height + 160


# ---------------------------------------------------------------- relink


def relink(page, parts, library):
    """Wrap each drawn part in a copy of its main. Every original shape keeps its ID and
    its attributes; only the link (shapeRef, touched) and its parent change."""
    o = page["objects"]
    copies = []
    for p in parts:
        key = key_of(p)
        entry = library.registry[key]
        main = library.objects[entry["main"]]
        slots = library.main_slots(key)
        mapping = assign(p, o, [dict(token=token(s["shape"])) for s in slots])
        parent = o[p["parent"]]
        frame_id = parent["id"] if parent["type"] == "frame" else parent["frameId"]
        x, y, w, h = bounds([o[i] for i in p["children"]])
        root = dict(
            id=p["id"],
            name=p[
                "family"
            ],  # Penpot names a copy after its component, as on the Pulse copies
            type="frame",
            **geom(x, y, w, h),
            parentId=parent["id"],
            frameId=frame_id,
            fills=[],
            strokes=[],
            showContent=True,
            shapes=[],
            componentId=entry["component"],
            componentFile=LIB,
            componentRoot=True,
            shapeRef=main["id"],
        )
        if not (close(w, main["width"]) and close(h, main["height"])):
            root["touched"] = ["geometry-group"]
        require(root["id"] not in o, "Copy id already used: " + root["id"])
        position = parent["shapes"].index(p["children"][0])
        require(
            parent["shapes"][position : position + len(p["children"])] == p["children"],
            "Part is not a contiguous run of its group: " + p["id"],
        )
        parent["shapes"][position : position + len(p["children"])] = [root["id"]]
        o[root["id"]] = root
        hidden = 0
        for n, slot in enumerate(slots):
            ref = slot["shape"]
            mrel = relative(ref, main["x"], main["y"])
            if n in mapping:
                s = o[mapping[n]]
                require(not s.get("shapes"), "Parts are flat: " + s["id"])
            else:
                s = main_clone(shifted(ref, x - main["x"], y - main["y"]))
                s["id"] = ident("placeholder/" + p["id"] + "/" + str(n))
                s["hidden"] = True
                require(s["id"] not in o, "Placeholder id already used")
                o[s["id"]] = s
                hidden += 1
            s["parentId"] = s["frameId"] = root["id"]
            s["shapeRef"] = ref["id"]
            s.pop("componentRoot", None)
            t = touched(relative(s, x, y), mrel)
            if t:
                s["touched"] = t
            else:
                s.pop("touched", None)
            root["shapes"].append(s["id"])
        copies.append(
            dict(
                page=page["id"],
                board=p["board"],
                boardName=p["boardName"],
                copy=root["id"],
                family=p["family"],
                props=p["props"],
                component=entry["component"],
                main=entry["main"],
                shapes=len(p["children"]),
                hiddenSlots=hidden,
            )
        )
    return copies


def modifications(before, after):
    """Changes that turn page `before` into `after`; as #551, children are assigned last."""
    old, new = before["objects"], after["objects"]
    pid = before["id"]
    changes = []

    def depth(id):
        n = 0
        while id != Z and id in new:
            id, n = new[id]["parentId"], n + 1
            require(n <= len(new), "Parent cycle at " + id)
        return n

    # A parent is added before its children: Penpot puts a shape whose parent does not
    # exist yet at the page root, whatever parentId the change carries (#608 repair).
    for id in sorted((i for i in new if i not in old), key=depth):
        s = new[id]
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
    require(not (old.keys() - new.keys()), "The plan deletes no shape")
    return changes


# ---------------------------------------------------------------- plan


def source_page(snapshot, page_id):
    return snapshot["data"]["pagesIndex"][page_id]


def plan(directory, output):
    directory, output = pathlib.Path(directory), pathlib.Path(output)
    output.mkdir(parents=True, exist_ok=True)
    read = lambda n: json.loads((directory / (n + ".json")).read_text())
    constitution, library_file, prototype = (
        read("constitution"),
        read("library"),
        read("prototype"),
    )
    require(
        constitution["id"] == CONSTITUTION and library_file["id"] == LIB,
        "Unexpected file identities",
    )
    require(prototype["id"] == PROTOTYPE_PAGE, "Unexpected prototype page")
    require(
        PAGE not in library_file["data"]["pagesIndex"],
        "The Constitution library page already exists",
    )
    colours = Colours(library_file)
    pages = {
        "constitution": dict(
            before=source_page(constitution, CONSTITUTION_PAGE), only=None
        ),
        "prototype": dict(
            before=dict(prototype, id=PROTOTYPE_PAGE), only=set(PROTOTYPE_BOARDS)
        ),
    }
    found = {}
    for name, pg in pages.items():
        pg["after"] = copy.deepcopy(pg["before"])
        found[name] = discover(pg["after"]["objects"], colours, pg["only"])
        for p in found[name]:
            p["source"] = name
    everything = found["constitution"] + found["prototype"]
    objects_of = lambda p: pages[p["source"]]["after"]["objects"]
    library = Library()
    by_key = collections.defaultdict(list)
    for p in everything:
        by_key[key_of(p)].append(p)
    for key in sorted(by_key):
        library.from_instances(key, by_key[key], objects_of)
    library.derive()
    library.reflow()
    copies = []
    for name, pg in pages.items():
        copies += relink(pg["after"], found[name], library)
    lib_page = dict(id=PAGE, name=PAGE_NAME, objects=library.objects, options={})
    lib_changes = [dict(type="add-page", id=PAGE, name=PAGE_NAME)]
    lib_changes += modifications(
        dict(id=PAGE, objects={Z: dict(library.objects[Z], shapes=[])}), lib_page
    )
    lib_changes += [
        dict(type="add-component", **c) for c in library.components.values()
    ]
    result = dict(
        ticket=608,
        page=PAGE,
        pageName=PAGE_NAME,
        sources=dict(
            constitution={k: constitution[k] for k in ("id", "revn", "vern")},
            library={k: library_file[k] for k in ("id", "revn", "vern")},
            prototype=dict(
                file=MAIN,
                page=PROTOTYPE_PAGE,
                fingerprint=fingerprint(pages["prototype"]["before"]["objects"]),
            ),
        ),
        fingerprints={
            n: fingerprint(pg["before"]["objects"]) for n, pg in pages.items()
        },
        changes=dict(
            library=lib_changes,
            constitution=modifications(
                pages["constitution"]["before"], pages["constitution"]["after"]
            ),
            prototype=modifications(
                pages["prototype"]["before"], pages["prototype"]["after"]
            ),
        ),
        components=[
            dict(c, source=library.registry[k]["source"])
            for k, e in library.registry.items()
            for c in [library.components[e["component"]]]
        ],
        copies=copies,
    )
    (output / "library-page.json").write_text(json.dumps(lib_page, ensure_ascii=False))
    for name, pg in pages.items():
        (output / (name + "-after.json")).write_text(
            json.dumps(pg["after"], ensure_ascii=False)
        )
    (output / "plan.json").write_text(json.dumps(result, ensure_ascii=False))
    print("components", len(library.components), "copies", len(copies))
    print("by family", dict(collections.Counter(c["family"] for c in copies)))
    print("changes", {n: len(c) for n, c in result["changes"].items()})
    return result


def variant_label(component):
    return (
        component["name"]
        + " / "
        + ", ".join(p["value"] for p in component["variantProperties"])
    )


def manifests(plan_dir, receipt_path, assets):
    """Record the written component IDs and copy counts in the spec assets (spec 13.1)."""
    plan_dir, assets = pathlib.Path(plan_dir), pathlib.Path(assets)
    result = json.loads((plan_dir / "plan.json").read_text())
    receipt = json.loads(pathlib.Path(receipt_path).read_text())
    copies = collections.Counter(c["component"] for c in result["copies"])
    boards_of = collections.defaultdict(set)
    for c in result["copies"]:
        boards_of[c["component"]].add(c["board"])
    components = []
    for c in result["components"]:
        components.append(
            dict(
                id=c["id"],
                family=c["name"],
                variant={p["name"]: p["value"] for p in c["variantProperties"]},
                main=c["mainInstanceId"],
                copies=copies[c["id"]],
                boards=len(boards_of[c["id"]]),
                source=c["source"],
            )
        )
    by_family = collections.Counter()
    for c in result["copies"]:
        by_family[c["family"]] += 1
    out = dict(
        ticket=608,
        library=dict(
            file=LIB,
            page=PAGE,
            pageName=PAGE_NAME,
            path=PATH,
            # The first write left main children at the page root; the repair is the
            # library's revision of record (spec 13 section 13.1.1).
            revision=receipt.get("repair", receipt["library"])["after"],
        ),
        constitution=dict(
            file=CONSTITUTION,
            page=CONSTITUTION_PAGE,
            revision=receipt["constitution"]["after"],
        ),
        prototype=dict(
            file=MAIN,
            page=PROTOTYPE_PAGE,
            boards=list(PROTOTYPE_BOARDS),
            revision=receipt["prototype"]["after"],
        ),
        families={
            f: dict(properties=prop_names(f), values={"theme": list(THEMES), **v})
            for f, v in FAMILIES.items()
        },
        copies=len(result["copies"]),
        hiddenSlots=sum(c["hiddenSlots"] for c in result["copies"]),
        byFamily={f: by_family[f] for f in FAMILIES},
        components=components,
    )
    (assets / "constitution-library-components.json").write_text(
        json.dumps(out, ensure_ascii=False, indent=1) + "\n"
    )
    boards_path = assets / "constitution-boards.json"
    boards = json.loads(boards_path.read_text())
    labels = {c["id"]: variant_label(c) for c in result["components"]}
    per_board = collections.defaultdict(collections.Counter)
    for c in result["copies"]:
        per_board[c["board"]][labels[c["component"]]] += 1
    boards["revision"] = receipt["constitution"]["after"]
    boards["prototype"]["revision"] = receipt["prototype"]["after"]
    for b in boards["prototype"]["boards"]:
        b["libraryCopies"] = dict(sorted(per_board[b["id"]].items()))
    boards["libraryParts"] = dict(
        ticket=608,
        manifest="constitution-library-components.json",
        library=out["library"],
        components=len(components),
        copies=len(result["copies"]),
        boardsWithCopies=len(per_board),
    )
    for b in boards["boards"]:
        b["libraryCopies"] = dict(sorted(per_board[b["id"]].items()))
    boards_path.write_text(
        json.dumps(boards, ensure_ascii=False, indent=1)
    )  # as the file was written by #274
    return out


if __name__ == "__main__":
    if len(sys.argv) == 5 and sys.argv[1] == "manifest":
        manifests(*sys.argv[2:])
    elif len(sys.argv) == 3:
        plan(*sys.argv[1:])
    else:
        raise SystemExit(__doc__)
