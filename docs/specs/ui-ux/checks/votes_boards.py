"""Read-only identity, text and state checks for a #453 native page export.
Not visual, interaction execution or translation approval evidence.

Usage: python3 votes_boards.py after-page.json boards.json [before-page.json]
"""

import argparse
import json
import re
from pathlib import Path

from endless_timeline_design import Z as ROOT
from endless_timeline_design import walk as subtree

if not __debug__:
    raise RuntimeError("Acceptance checks must not run with -O")

LIST_ORDER = (
    r"(?:newest first|neueste zuerst|mpya kwanza|mới nhất trước|新しい順|最新在前)"
)
LANGUAGE_BOARD = re.compile(r" — (de|sw|vi|ja|zh)(?: \(draft\))?$")
NO_SCOPE_LINE = ["loading", "could not load", "no votes", "nothing matches"]
STATE_COPY = {
    "lookupFailed": "Could not find the linked action",
    "summary": "Counts unavailable; not zero.",
    "unknown": "No vote recorded",
    "open": "Not voted yet",
}
RETAINED_TIMESTAMP = "20 November 2026, 18:00 UTC"


def text(n):
    """Penpot text content; non-dict content (paths, None) has no text."""
    if not isinstance(n, dict):
        return ""
    return n.get("text", "") + "".join(text(c) for c in n.get("children", []))


def content(shape):
    return text(shape.get("content"))


def boards(manifest):
    """Every board in scope: written existing, unwritten existing and added."""
    return manifest["changed"] + manifest.get("retained", []) + manifest["added"]


def check(page, manifest, before=None):
    objects = page["objects"]
    closed = manifest.get("closedActionCount")
    for board in boards(manifest):
        assert board["id"] in objects, board
        shapes = list(subtree(objects, board["id"]))
        for s in shapes:
            if s["id"] != board["id"]:
                assert s["parentId"] in objects, (board, s["id"], "parent")
            for interaction in s.get("interactions", []):
                if interaction.get("destination"):
                    assert interaction["destination"] in objects, (board, "target")
        copy = "\n".join(content(s) for s in shapes)
        if closed and manifest.get("unfilteredEligibleCount", closed) != closed:
            assert not re.search(rf"(?m)^{closed}\b.*{LIST_ORDER}$", copy), (
                board,
                "list count must include the open actions",
            )
        for wording in board.get("absenceBodies", []):
            body = next((s for s in shapes if content(s) == wording), None)
            assert body, (board, "missing absence body", wording)
            links = [
                s
                for s in shapes
                if s.get("type") == "text"
                and s["y"] > body["y"]
                and "GovTool" in content(s)
            ]
            assert links, (board, "missing external action link")
            assert min(s["y"] for s in links) >= body["y"] + body["height"] + 8, (
                board,
                "body overlaps action link",
            )
        if board.get("state") in STATE_COPY:
            assert STATE_COPY[board["state"]] in copy, board
        if board.get("state") == "lookupFailed":
            assert "Action unavailable" not in copy
        if board.get("state") in ["checking", "refreshFailed", "staleRefreshFailed"]:
            assert copy.count(RETAINED_TIMESTAMP) >= 2, board
        name = objects[board["id"]]["name"]
        if not LANGUAGE_BOARD.search(name) and not any(
            x in name for x in NO_SCOPE_LINE
        ):
            assert "Closed actions · since registration" in copy, board
    if before:
        assert set(before["objects"]) <= set(objects), "existing shape deleted"
        for id, s in before["objects"].items():
            assert objects[id].get("interactions") == s.get("interactions"), (
                "interaction changed",
                id,
            )
            for k in ["componentId", "componentFile", "shapeRef"]:
                assert objects[id].get(k) == s.get(k), ("reference changed", id, k)
        # Only written boards may differ; "retained" boards must stay identical.
        affected = set()
        for b in manifest["changed"]:
            affected.update(s["id"] for s in subtree(before["objects"], b["id"]))
        for id, s in before["objects"].items():
            if id not in affected:
                # Root child order only appends the new boards.
                if id == ROOT:
                    assert objects[id]["shapes"][: len(s["shapes"])] == s["shapes"]
                elif s.get("parentId") is not None:
                    assert objects[id] == s, ("unrelated shape changed", id)
    return {"boards": len(boards(manifest)), "preservation": bool(before)}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "page", type=Path, help="native get-page export after the write"
    )
    parser.add_argument("manifest", type=Path, help="evidence/453/boards.json")
    parser.add_argument("before", type=Path, nargs="?", help="export before the write")
    args = parser.parse_args(argv)
    load = lambda p: json.loads(p.read_text())
    before = load(args.before) if args.before else None
    print(json.dumps(check(load(args.page), load(args.manifest), before)))


if __name__ == "__main__":
    main()
