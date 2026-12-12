"""Read-only #454 native state acceptance against saved get-page JSON.
Usage: python3 endless_timeline_design.py page16.json boards-manifest.json
This is structural evidence, never a substitute for native rendering or approval.
"""

import json
import re
import sys
from pathlib import Path

if not __debug__:
    raise RuntimeError("Acceptance checks require assertions; do not run with -O")

Z = "00000000-0000-0000-0000-000000000000"


def text(node):
    return node.get("text", "") + "".join(text(c) for c in node.get("children", []))


def walk(objects, id):
    yield objects[id]
    for child in objects[id].get("shapes", []):
        yield from walk(objects, child)


def words(nodes):
    return " ".join(
        text(o.get("content", {})) for o in nodes if o.get("type") == "text"
    )


PAGING_LINE = re.compile(r"(Older|Newer) epochs load here\.")


def check_updated_boards(objects, ids):
    # The old buttons must be gone and the automatic paging line present, not just removed.
    for id in ids:
        board_words = words(walk(objects, id))
        name = objects[id]["name"]
        assert not re.search(r"Load (older|newer) activity", board_words), name
        assert PAGING_LINE.search(board_words), (name, "automatic paging line missing")


def check(page, manifest):
    objects = page["objects"]
    expected = {
        (state, width, "light")
        for state in (
            "older-loading",
            "older-error",
            "newer-loading",
            "newer-error",
            "shared",
            "unknown",
            "sticky",
            "start",
        )
        for width in (1280, 768, 375)
    } | {("main", 1280, "dark"), ("decisions", 1280, "light")}
    actual = {(b["state"], b["width"], b["theme"]) for b in manifest["boards"]}
    assert actual == expected and len(manifest["boards"]) == 26, (actual, expected)
    required = {
        "older-loading": "Loading older epochs",
        "older-error": "Could not load older epochs. Try again",
        "newer-loading": "Loading newer epochs",
        "newer-error": "Could not load newer epochs. Try again",
        "shared": "Back to latest",
        "unknown": "Showing nearest later epoch",
        "sticky": "stays until epoch 593 pushes it out",
        "start": "Start of the record",
        "decisions": "Approved by Darlington",
        "main": "Older epochs load here.",
    }
    for board in manifest["boards"]:
        root = objects[board["id"]]
        nodes = list(walk(objects, board["id"]))
        board_words = words(nodes)
        assert required[board["state"]] in board_words, board
        if board["state"] in (
            "newer-loading",
            "newer-error",
            "shared",
            "unknown",
            "start",
        ):
            epochs = [
                int(text(o.get("content", {})).split()[-1])
                for o in nodes
                if o.get("type") == "text"
                and re.fullmatch(r"Epoch \d+", text(o.get("content", {})))
            ]
            assert epochs and f"Showing epoch {max(epochs)}." in board_words, (
                board["name"],
                "range does not describe the retained epoch",
            )

        assert root["width"] == board["width"] and root["parentId"] == Z, board
        assert len(nodes) == board["nativeObjects"], (
            board["id"],
            len(nodes),
            board["nativeObjects"],
        )
        if board["state"] == "sticky":
            pause_label = next(
                o
                for o in nodes
                if o.get("type") == "text"
                and text(o.get("content", {})) == "Pause loading"
            )
            pause = objects[pause_label["parentId"]]
            back = next(
                o
                for o in nodes
                if o.get("type") == "text"
                and text(o.get("content", {})) == "Back to latest"
            )
            assert pause["x"] + pause["width"] + 8 <= back["x"], (
                board["name"],
                "Pause and Back to latest overlap",
            )
        # A sticky state is intentionally a viewport crop. Other new boards cannot hide text off-board.
        if board["state"] != "sticky":
            for obj in nodes:
                if (
                    obj.get("type") != "text"
                    or obj.get("hidden")
                    or min(obj["width"], obj["height"]) <= 1
                ):
                    continue
                assert (
                    obj["x"] >= root["x"] - 0.1
                    and obj["x"] + obj["width"] <= root["x"] + root["width"] + 0.1
                ), (board["name"], obj["name"], "x")
                assert (
                    obj["y"] >= root["y"] - 0.1
                    and obj["y"] + obj["height"] <= root["y"] + root["height"] + 0.1
                ), (board["name"], obj["name"], "y")
    for obj in objects.values():
        for child in obj.get("shapes", []):
            assert child in objects and objects[child]["parentId"] == obj["id"], (
                obj["id"],
                child,
            )
    check_updated_boards(objects, manifest["updatedExistingBoards"])
    return dict(
        status="pass",
        newBoards=len(manifest["boards"]),
        updatedExistingBoards=len(manifest["updatedExistingBoards"]),
        objects=len(objects),
        approval="position rules approved 30 November 2026; #273 shared parts not approved",
    )


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    print(
        json.dumps(
            check(
                json.loads(Path(sys.argv[1]).read_text()),
                json.loads(Path(sys.argv[2]).read_text()),
            ),
            indent=2,
        )
    )
