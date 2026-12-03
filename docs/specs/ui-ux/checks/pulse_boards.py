"""Offline check of the #273 Pulse board manifest (docs/specs/ui-ux/assets/pulse-boards.json).

It checks the manifest against the coverage spec 12 promises: every state in English at 1280, 768 and 375 px
in both themes, the default state at 1536 px in both themes, in the five other languages at 1280 and 375 px,
and in Japanese in dark. It reads no network and proves nothing about how a board looks.

Usage: python3 docs/specs/ui-ux/checks/pulse_boards.py
"""
import json, pathlib, sys

STATES = ["default", "waiting-many", "waiting-one", "anchored", "loading-newer", "anchor-missing", "paused", "reconnecting",
          "unavailable", "loading", "error", "stale", "no-results", "filtered", "loading-older", "failed-older", "group-open",
          "epoch-boundary", "start-of-record"]


def check(manifest):
    boards = manifest["boards"]
    have = {(b["state"], b["w"], b["theme"], b["lang"]) for b in boards}
    want = {(s, w, t, "en") for s in STATES for w in (1280, 768, 375) for t in ("light", "dark")}
    want |= {("default", 1536, t, "en") for t in ("light", "dark")}
    want |= {("default", w, "light", lang) for w in (1280, 375) for lang in ("ja", "sw", "zh", "de", "vi")}
    want |= {("default", 1280, "dark", "ja")}
    problems = [f"missing {k}" for k in sorted(want - have)] + [f"unexpected {k}" for k in sorted(have - want)]
    if len({b["id"] for b in boards}) != len(boards) or len({b["name"] for b in boards}) != len(boards):
        problems.append("board ids or names repeat")
    problems += [f"{b['name']}: width" for b in boards if b["w"] not in (375, 768, 1280, 1536)]
    problems += [f"{b['name']}: a viewport board must be one screen high" for b in boards if b["crop"] and b["h"] not in (812, 900, 1024)]
    return problems


if __name__ == "__main__":
    path = pathlib.Path(__file__).resolve().parent.parent / "assets" / "pulse-boards.json"
    found = check(json.loads(path.read_text()))
    print("\n".join(found) or "pulse boards: manifest covers the promised matrix")
    sys.exit(1 if found else 0)
