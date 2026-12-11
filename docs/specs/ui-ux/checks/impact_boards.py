"""Read-only checks for #458 native Penpot exports, not production acceptance."""

import json
import sys
from pathlib import Path

if not __debug__:
    raise RuntimeError("Acceptance checks must not run with -O")


def text(node):
    if not isinstance(node, dict):
        return ""
    return node.get("text", "") + "".join(text(c) for c in node.get("children", []))


def walk(objects, id):
    yield objects[id]
    for child in objects[id].get("shapes", []):
        yield from walk(objects, child)


def check(page, manifest, before=None):
    objects = page["objects"]
    assert manifest.get("boards"), "empty board inventory"
    for row in manifest["boards"]:
        board = objects[row["id"]]
        shapes = list(walk(objects, board["id"]))

        def shown(id):
            shape = objects[id]
            if shape.get("hidden"):
                return
            yield shape
            for child in shape.get("shapes", []):
                yield from shown(child)

        visible = list(shown(board["id"]))
        visible_ids = {s["id"] for s in visible}
        for id in board.get("shapes", []):
            shape = objects[id]
            if id in visible_ids and not shape["name"].startswith("hotspot:"):
                assert (
                    board["x"] - 1 <= shape["x"]
                    and shape["x"] + shape["width"] <= board["x"] + board["width"] + 1
                ), (board["name"], "horizontal bounds", shape["name"])
        copy = "\n".join(text(s.get("content")) for s in visible)
        assert "Titles and rationales" not in copy, (board["name"], "old source label")
        if row.get("language", "en") != "en":
            continue
        if row["state"] not in (
            "never delegated",
            "could not load",
            "no votes counted",
            "unknown",
        ):
            assert (
                "Votes this delegation counted in" in copy
                or "Votes your delegation counted in" in copy
            ), board["name"]
        if "Where this comes from" in copy:
            assert "Delegation periods" in copy and "Titles" in copy, board["name"]
        first = next((s for s in visible if s.get("name") == "impact/type-card"), None)
        side = next((s for s in visible if s.get("name") == "impact/by-card"), None)
        if board["width"] >= 1024 and first and side:
            assert abs(first["y"] - side["y"]) < 0.1, (board["name"], "alignment")
        type_bar = next((s for s in visible if s["name"] == "bar: ty_tw yes"), None)
        if first and first["width"] >= 600 and type_bar:
            type_label = next(
                s for s in visible if text(s.get("content")) == "Treasury withdrawal"
            )
            assert abs(type_bar["y"] - type_label["y"]) < 20, (
                board["name"],
                "wide type row stacked",
            )
        if row["state"] == "totals unavailable":
            assert (
                copy.count(
                    "Not available right now. This is not zero, and the list below is not affected."
                )
                == 2
            ), board["name"]
            assert not any(
                s.get("name", "").startswith(("bar: ty_", "ring: it_")) for s in visible
            ), board["name"]
        if row["state"] == "loading":
            for title in [
                "Votes by type of action",
                "By DRep",
                "Treasury withdrawals that passed",
                "Loading votes…",
            ]:
                assert title in copy, (board["name"], title)
        if row["state"] in ("automatic option", "always no confidence"):
            assert "nobody cast this vote" in copy and "Current" in copy, board["name"]
            assert (
                "Counted as Abstain" in copy
                if row["state"] == "automatic option"
                else "Counted as Yes" in copy and "Counted as No" in copy
            )
        for line in [s for s in visible if s.get("name") == "impact/counted-period"]:
            card = next(
                s
                for s in visible
                if s["type"] == "rect"
                and s["name"] == "card"
                and s["x"] <= line["x"] <= s["x"] + s["width"]
                and s["y"] <= line["y"] < s["y"] + s["height"]
            )
            inside = [
                s
                for s in visible
                if s["id"] != card["id"]
                and card["x"] <= s["x"] + s["width"] / 2 <= card["x"] + card["width"]
                and card["y"] <= s["y"] + s["height"] / 2 <= card["y"] + card["height"]
            ]
            counted_copy = "\n".join(text(s.get("content")) for s in inside)
            assert not any(
                "2026 · Epoch" in text(s.get("content"))
                or s.get("name") == "impact/rationale-link"
                for s in inside
            ), (board["name"], "cast-vote detail on counted card")
            if "Counted as Yes" in counted_copy:
                assert (
                    "No confidence" in counted_copy
                    and "Constitutional committee" not in counted_copy
                ), (
                    board["name"],
                    "yes on non-motion",
                )
        state_copy = {
            "unknown": [
                "No delegation on record for this address",
                "chain source cannot be reached",
            ],
            "period unconfirmed": [
                "Some delegation dates are unconfirmed",
                "Katherine Johnson",
                "Dates unconfirmed",
            ],
            "DRep not in this record": [
                "This DRep is not in this address’s record",
                "Show all DReps",
            ],
            "page past end": [
                "This page is no longer available",
                "Go to the first page",
            ],
        }
        for required in state_copy.get(row["state"], []):
            assert required in copy, (board["name"], "state copy", required)
        if row["state"] == "period unconfirmed":
            updated = next(
                s
                for s in visible
                if "Epoch" in text(s.get("content"))
                and "updated" in text(s.get("content"))
            )
            notice = next(s for s in visible if s["name"] == "impact/state-title")
            assert notice["y"] >= updated["y"] + updated["height"] + 20, (
                board["name"],
                "notice overlaps source timestamp",
            )
        if row["state"] in ("unknown", "DRep not in this record", "page past end"):
            assert not any(
                s["name"] in ("Pagination", "Previous", "Next")
                or s["name"].startswith(("page ", "Page "))
                for s in visible
            ), (
                board["name"],
                "empty-state pagination",
            )
        if row["state"] == "page past end" and board["width"] < 1024:
            treasury = next(s for s in visible if s["name"] == "impact/treasury-card")
            notice = next(s for s in visible if s["name"] == "impact/state-title")
            assert notice["y"] >= treasury["y"] + treasury["height"] + 20, (
                board["name"],
                "recovery overlaps treasury",
            )
        panel = next((s for s in visible if s["name"] == "info bubble / panel"), None)
        if panel:
            heading = next(
                s
                for s in visible
                if text(s.get("content")) == "Treasury withdrawals that passed"
            )
            assert panel["y"] >= heading["y"] + heading["height"] - 0.1, (
                board["name"],
                "bubble covers title",
            )
        for s in shapes:
            assert s["id"] == board["id"] or s["parentId"] in objects, (
                s["id"],
                "parent",
            )
            for link in s.get("interactions", []):
                assert not link.get("destination") or link["destination"] in objects, (
                    s["id"],
                    "target",
                )
    if before:
        assert set(before["objects"]) <= set(objects), "existing ID lost"
        root = "00000000-0000-0000-0000-000000000000"
        assert (
            objects[root]["shapes"][: len(before["objects"][root]["shapes"])]
            == before["objects"][root]["shapes"]
        ), "existing root order changed"
        allowed = {
            s["id"]
            for b in manifest["boards"]
            if b.get("existing")
            for s in walk(before["objects"], b["id"])
        }
        for id, original in before["objects"].items():
            current = objects[id]
            for key in [
                "interactions",
                "componentId",
                "componentFile",
                "componentRoot",
                "shapeRef",
            ]:
                assert current.get(key) == original.get(key), (id, key)
            if id not in allowed and id != "00000000-0000-0000-0000-000000000000":
                assert current == original, (id, "unrelated shape changed")
    return {"boards": len(manifest["boards"]), "preserved": before is not None}


if __name__ == "__main__":
    load = lambda path: json.loads(Path(path).read_text())
    print(
        json.dumps(
            check(
                load(sys.argv[1]),
                load(sys.argv[2]),
                load(sys.argv[3]) if len(sys.argv) > 3 else None,
            )
        )
    )
