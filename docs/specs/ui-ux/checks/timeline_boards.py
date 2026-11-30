"""Offline #443 acceptance checks on Penpot get-page JSON; stdlib only.
Usage: python3 timeline_boards.py page15.json page16.json
Counts actual event-origin labels per epoch; bundles count their members.
Does not claim native renderer or assistive-technology coverage.
"""

import json
import re
import sys

if not __debug__:
    raise RuntimeError("Timeline checks require assertions; do not run with -O")

Z = "00000000-0000-0000-0000-000000000000"
EPOCH = re.compile(r"^(?:Epoch|Epoche|Kipindi|エポック)\s*(\d+)$|^第\s*(\d+)\s*周期$")
BUNDLE = re.compile(
    r"^(?:(\d[\d,]*) delegation changes|(\d[\d,]*) Delegationsänderungen|Mabadiliko (\d[\d,]*) ya ukabidhi|(\d[\d,]*) thay đổi ủy quyền|委任の変更 (\d[\d,]*)件|(\d[\d,]*) 项委托变更)$"
)
COUNTS = re.compile(
    r"(\d[\d,]*) (?:events?|Ereignis(?:se)?|sự kiện|条记录)$|Matukio (\d+)$|Tukio (\d+)$|(\d+)件$"
)
KINDS = {
    "Vote",
    "Delegation",
    "Note",
    "Profile",
    "Abstimmung",
    "Notiz",
    "Profil",
    "Kura",
    "Ukabidhi",
    "Maelezo",
    "Wasifu",
    "Phiếu bầu",
    "Ủy quyền",
    "Ghi chú",
    "Hồ sơ",
    "投票",
    "委任",
    "ノート",
    "プロフィール",
    "委托",
    "笔记",
    "资料",
}


def text(o):
    return (
        o.get("text", "") + "".join(text(c) for c in o.get("children", []))
        if isinstance(o, dict)
        else ""
    )


def descendants(objs, b):
    out = []
    stack = list(reversed(b.get("shapes", [])))
    while stack:
        i = stack.pop()
        o = objs[i]
        out.append(o)
        stack.extend(reversed(o.get("shapes", [])))
    return out


def leaves(o):
    if isinstance(o, dict):
        if "text" in o:
            yield o
        for c in o.get("children", []):
            yield from leaves(c)


def integer(m):
    return int(next(g for g in m.groups() if g is not None).replace(",", ""))


# #454 sticky-heading boards are intentional viewport crops: epochs are only partly drawn.
VIEWPORT_CROP = re.compile(r"^Timeline #454: sticky — ")


OLD_BATCH_COPY = (
    "Each load adds up to 20 events.",
    "Jeweils 20 Ereignisse.",
    "Matukio 20 kwa wakati mmoja.",
    "Mỗi lần 20 sự kiện.",
    "一度に20件ずつ。",
    "每次 20 条。",
)


def coverage(page):
    """The required examples must exist; absence is never a passing audit."""
    if not page.get("name", "").startswith("16 "):
        return
    objects = page["objects"]
    boards = {o["name"]: o for o in objects.values() if o.get("parentId") == Z}

    def sentences(name):
        assert name in boards, ("Missing required board", name)
        return [
            text(o.get("content"))
            for o in descendants(objects, boards[name])
            if o["type"] == "text" and not o.get("hidden")
        ]

    for width in (1280, 375):
        default = sentences(f"Timeline — {width} — light")
        assert "Delegators only" in default and "Only you" not in default
        assert "Chain epoch 594 · time of last update not available" in default
        assert "Only you" in sentences(f"Timeline: owner — {width} — light")
        limits = sentences(f"Timeline: API record limits — {width} — light")
        for required in (
            "Retired as a DRep",
            "Profile",
            "· on chain",
            "View transaction ↗",
            "3 votes have no recorded time and are not placed on this timeline. They are counted in Activity in numbers and listed on the Votes tab.",
            "9 joined · 3 left",
            "Not available",
            "Start of the record. The earliest activity on record is in epoch 508.",
        ):
            assert required in limits, (width, "Missing required copy", required)
        for language in ("de", "sw", "vi", "ja", "zh"):
            translated = sentences(
                f"Timeline: API record limits — {width} — light — {language}"
            )
            assert "Retired as a DRep" not in translated, (
                language,
                "English-only retirement",
            )
    for name in (
        "Timeline — 768 — light",
        "Timeline — 1280 — dark",
        "Timeline — 375 — dark",
    ):
        sentences(name)


def check(page):
    objs = page["objects"]
    report = {"boards": 0, "epochs": 0, "texts": 0, "links": 0}
    for b in objs.values():
        if (
            b.get("parentId") != Z
            or b.get("type") != "frame"
            or not b["name"].startswith("Timeline")
            or "(to " in b["name"]
        ):
            continue
        report["boards"] += 1
        ks = descendants(objs, b)
        ts = [
            (k, text(k.get("content")))
            for k in ks
            if k["type"] == "text" and not k.get("hidden")
        ]
        report["texts"] += len(ts)
        # Unchanged loading skeletons and empty states have no event-count headings.
        epochs = sorted(
            [(k, s) for k, s in ts if EPOCH.fullmatch(s)], key=lambda pair: pair[0]["y"]
        )
        for idx, (heading, s) in enumerate(epochs):
            end = (
                epochs[idx + 1][0]["y"]
                if idx + 1 < len(epochs)
                else b["y"] + b["height"]
            )
            y = heading["y"]
            # Keep the side metrics out; count labels and events stay in the main column.
            block = [
                (k, t)
                for k, t in ts
                if y <= k["y"] < end
                and k["x"]
                < heading["x"]
                + (b["width"] - 48 if b["width"] < 1024 else b["width"] - 348)
            ]
            labels = [
                (k, t)
                for k, t in block
                if COUNTS.search(t) and k["y"] < y + 90 and not EPOCH.fullmatch(t)
            ]
            if not labels:
                continue  # Start/empty states deliberately omit counts.
            if VIEWPORT_CROP.match(b["name"]):
                continue  # A crop draws only part of an epoch, so its count cannot be recounted.
            assert len(labels) == 1, (
                b["name"],
                s,
                "ambiguous count",
                [(t, k["y"] - y) for k, t in labels],
            )
            count = integer(COUNTS.search(labels[0][1]))
            rows = sum(
                t in KINDS
                and any(
                    float(l.get("fontSize", 0)) == 12
                    and str(l.get("fontWeight")) == "600"
                    for l in leaves(k.get("content"))
                )
                for k, t in block
            )
            bundles = [integer(m) for k, t in block if (m := BUNDLE.fullmatch(t))]
            expected = rows + sum(n - 1 for n in bundles)
            assert count == expected, (
                b["name"],
                s,
                "count",
                count,
                "actual",
                expected,
                "rows",
                rows,
                "bundles",
                bundles,
            )
            report["epochs"] += 1
        for k, s in ts:
            assert not any(old in s for old in OLD_BATCH_COPY), (b["name"], s)
            assert (
                k["x"] >= b["x"] - 1 and k["x"] + k["width"] <= b["x"] + b["width"] + 1
            ), (b["name"], "horizontal overflow", s)
            # A viewport crop clips at its top and bottom edges by design.
            assert VIEWPORT_CROP.match(b["name"]) or (
                k["y"] >= b["y"] - 1
                and k["y"] + k["height"] <= b["y"] + b["height"] + 1
            ), (b["name"], "vertical overflow", s)
            if "have no recorded time" in s:
                destinations = [
                    objs.get(action.get("destination"), {})
                    for action in k.get("interactions", [])
                    if action.get("actionType") == "navigate"
                ]
                assert any(
                    target.get("name", "").startswith("Votes — ")
                    for target in destinations
                ), (b["name"], "unplaced warning must navigate to the Votes board")
                report["links"] += 1
        if b["name"] == "Timeline — 1280 — light":
            assert any(s == "17 events" for _, s in ts)
    coverage(page)
    return report


if __name__ == "__main__":
    for path in sys.argv[1:]:
        with open(path, encoding="utf-8") as source:
            print(path, check(json.load(source)))
