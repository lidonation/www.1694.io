"""Check the #439 design contract against Penpot page JSON exports.
Run: python3 docs/specs/ui-ux/checks/tally_decisions.py page16.json
Scan a directory: python3 docs/specs/ui-ux/checks/tally_decisions.py --all-pages pages/
No dependency on application code or a live Penpot account.
"""

import json
import math
import re
import sys
from pathlib import Path

if not __debug__:
    raise RuntimeError("Design checks require assertions; do not run Python with -O")

PERCENTAGES = re.compile(
    r"^(\d+[.,]\d+)\s*% (?:Yes|Ja|Ndiyo|Thuận|賛成|赞成) · (\d+[.,]\d+)\s*% (?:No|Nein|Hapana|Chống|反対|反对) · "
)
# Seated committee sentences in the six page languages. Seats are Yes + No
# (+ abstained, English reference samples only) out of the eligible total.
COMMITTEE = tuple(
    re.compile(pattern)
    for pattern in (
        (
            r"^(?P<yes>\d+) of (?P<total>\d+) members Yes · (?P<no>\d+) No"
            r"(?: · (?P<abstain>\d+) abstained)? · "
        ),
        r"^(?P<yes>\d+) von (?P<total>\d+) Mitgliedern Ja · (?P<no>\d+) Nein · ",
        r"^Wajumbe (?P<yes>\d+) kati ya (?P<total>\d+) Ndiyo · (?P<no>\d+) Hapana · ",
        r"^(?P<yes>\d+) trên (?P<total>\d+) thành viên Thuận · (?P<no>\d+) Chống · ",
        r"^委員(?P<total>\d+)名中(?P<yes>\d+)名が賛成 · 反対(?P<no>\d+)名 · ",
        r"^(?P<total>\d+) 名委员中 (?P<yes>\d+) 名赞成 · (?P<no>\d+) 名反对 · ",
    )
)
STATES = (
    "Tally unavailable · threshold 67%",
    "Tally unavailable · threshold unavailable",
    "31.6% Yes · 68.4% No · no threshold for info actions",
    "22.3% Yes · 77.7% No · threshold unavailable",
    "5 of 7 members Yes · 1 No · 1 abstained · threshold 66.67%",
    "7 of 7 members Yes · 0 No · threshold 66.67%",
    "Tally",
)


def text(n):
    return n.get("text", "") + "".join(text(c) for c in n.get("children", []))


def committee_seats(sentence):
    """Return (yes, no) seats for a committee sentence, or None."""
    for pattern in COMMITTEE:
        m = pattern.match(sentence)
        if m:
            yes, no, total = (int(m[k]) for k in ("yes", "no", "total"))
            abstain = int(m.groupdict().get("abstain") or 0)
            assert yes + no + abstain == total, (sentence, "seats do not add up")
            return yes, no
    return None


def check(page, *, reference_page=True):
    objs = page["objects"]
    sentences = []
    bars = 0
    references = 0
    locales = set()
    for o in objs.values():
        if o["type"] != "text":
            continue
        s = text(o["content"])
        committee_seats(s)
        m = PERCENTAGES.match(s)
        if m:
            yes, no = [float(x.replace(",", ".")) for x in m.groups()]
            assert math.isclose(yes + no, 100, abs_tol=0.01), s
            sentences.append(s)
            locales.add(s.split(" · ")[0].split("% ")[1])
    for b in objs.values():
        if (
            b.get("parentId") != "00000000-0000-0000-0000-000000000000"
            or b["type"] != "frame"
        ):
            continue
        own = [objs[i] for i in b["shapes"]]
        # Earlier language projections retain 4/17 px gaps; ordinary rows use 6 px.
        # Check their geometry without rewriting those unrelated layout decisions.
        tracks = [o for o in own if o["name"] == "bar track"]
        for o in own:
            if o["type"] != "text":
                continue
            sentence = text(o["content"])
            matching = [
                t
                for t in tracks
                if abs(t["x"] - o["x"]) < 0.01
                and min(abs(t["y"] - o["y"] - o["height"] - gap) for gap in (4, 6, 17))
                < 0.01
            ]
            if sentence.startswith("Tally unavailable · "):
                assert not matching, (b["name"], "unavailable row has a track")
                assert not any(
                    v["name"] in ("bar: yes", "bar: no", "threshold mark")
                    and o["x"] - 1.1 <= v["x"] <= o["x"] + o["width"]
                    and o["y"] <= v["y"] < o["y"] + o["height"] + 22
                    for v in own
                ), (b["name"], "unavailable row has graphics")
            elif PERCENTAGES.match(sentence) or committee_seats(sentence):
                assert len(matching) == 1, (
                    b["name"],
                    "known tally missing its track",
                    sentence,
                )
        for track in tracks:
            # The Votes summary also has participation and three-way cast-vote bars.
            # A tally track belongs to the sentence immediately above it.
            above = [
                o
                for o in own
                if o["type"] == "text"
                and abs(o["x"] - track["x"]) < 0.01
                and min(
                    abs(o["y"] + o["height"] + gap - track["y"]) for gap in (4, 6, 17)
                )
                < 0.01
            ]
            if not above:
                continue
            sentence_text = text(above[0]["content"])
            if not (PERCENTAGES.match(sentence_text) or committee_seats(sentence_text)):
                continue
            marks = [
                o
                for o in own
                if o["name"] == "threshold mark"
                and abs(o["y"] - (track["y"] - 4)) < 0.01
                and track["x"] - 1.1 <= o["x"] <= track["x"] + track["width"]
            ]
            threshold_match = re.search(
                r"(?:threshold|Schwelle|kiwango|ngưỡng|しきい値|门槛) (\d+(?:[.,]\d+)?)\s*%$",
                sentence_text,
            )
            if threshold_match:
                assert len(marks) == 1, (b["name"], "missing threshold mark")
                threshold = float(threshold_match[1].replace(",", "."))
                assert math.isclose(
                    marks[0]["x"] + marks[0]["width"] / 2,
                    track["x"] + track["width"] * threshold / 100,
                    abs_tol=0.51,
                ), (b["name"], "misplaced threshold")
            else:
                assert not marks, (b["name"], "unexpected threshold mark")
            parts = [
                o
                for o in own
                if o["name"] in ("bar: yes", "bar: no")
                and abs(o["y"] - track["y"]) < 0.01
                and track["x"] <= o["x"] < track["x"] + track["width"]
            ]
            assert 1 <= len(parts) <= 2, (b["name"], "missing bar parts")
            parts.sort(key=lambda o: o["x"])
            assert all(o["width"] >= 4 for o in parts), (
                b["name"],
                "sub-minimum segment",
            )
            gap = 2 if len(parts) == 2 else 0
            assert math.isclose(
                sum(o["width"] for o in parts) + gap, track["width"], abs_tol=0.01
            ), (b["name"], "unfilled track")
            assert math.isclose(parts[0]["x"], track["x"], abs_tol=0.01)
            if gap:
                assert math.isclose(
                    parts[1]["x"] - parts[0]["x"] - parts[0]["width"], gap, abs_tol=0.01
                )
            assert math.isclose(
                parts[-1]["x"] + parts[-1]["width"],
                track["x"] + track["width"],
                abs_tol=0.01,
            )
            percentages = PERCENTAGES.match(sentence_text)
            committee = committee_seats(sentence_text)
            if percentages or committee:
                if percentages:
                    yes, no = [float(v.replace(",", ".")) for v in percentages.groups()]
                else:
                    yes, no = committee
                if yes == 0:
                    expected_yes = 0
                elif no == 0:
                    expected_yes = track["width"]
                else:
                    available = track["width"] - 2
                    expected_yes = max(
                        4, min(available - 4, available * yes / (yes + no))
                    )
                actual_yes = sum(o["width"] for o in parts if o["name"] == "bar: yes")
                assert math.isclose(actual_yes, expected_yes, abs_tol=0.01), (
                    b["name"],
                    "bar disagrees with its sentence",
                )
            bars += 1
        if b["name"].startswith("Governance reference and handoff — "):
            strings = [text(o["content"]) for o in own if o["type"] == "text"]
            for state in STATES:
                assert state in strings, (b["name"], state)
            for o in own:
                if o["type"] == "text" and text(o["content"]).startswith(
                    "Tally unavailable · "
                ):
                    assert not any(
                        v["name"]
                        in ("bar track", "bar: yes", "bar: no", "threshold mark")
                        and abs(v["x"] - o["x"]) < 0.01
                        and o["y"] <= v["y"] < o["y"] + o["height"] + 22
                        for v in own
                    ), (b["name"], "unavailable row has a bar")
            references += 1
    if reference_page:
        assert locales == {"Yes", "Ja", "Ndiyo", "Thuận", "賛成", "赞成"}, locales
        assert references == 5, references
    return {
        "percentageSentences": len(sentences),
        "bars": bars,
        "languages": len(locales),
        "referenceSheets": references,
    }


def check_spec(path):
    specification = path.read_text(encoding="utf-8")
    assert "| Code baseline (this amendment) |" in specification
    assert (
        "Tally amendment (#439) locally verified on 29 November 2026" in specification
    )
    tallies = specification.split("### 7.2 ", 1)[1].split("### 7.3 ", 1)[0]
    matrix = specification.split("## 10. State matrix", 1)[1].split("## 11.", 1)[0]
    for sample in STATES[:5]:
        assert sample in tallies, ("missing specified state", sample)
    for rule in (
        "2 px gap",
        "4 px",
        "up to two decimals",
        "stake-pool exceptions",
        "Always Abstain",
        "Always No Confidence",
        "raw cast counts",
        "Zero denominator",
        "tallyState: open",
        "unknown",
    ):
        assert rule in tallies, ("missing tally rule", rule)
    for state in (
        "unknown state",
        "threshold unavailable",
        "percentages unavailable",
        "bootstrap",
        "abstention",
        "zero Yes",
        "all Yes",
    ):
        assert state in matrix, ("missing state-matrix entry", state)
    assert "## 18. Tally amendments, 29 November 2026 (#439)" in specification
    for target in re.findall(r"\]\(([^)]+)\)", tallies + matrix):
        if "://" not in target and not target.startswith("#"):
            assert (path.parent / target.split("#")[0]).exists(), target
    return True


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "--all-pages":
        results = {}
        for path in sorted(Path(sys.argv[2]).glob("*.json")):
            page = json.loads(path.read_text(encoding="utf-8"))
            results[page["name"]] = check(
                page, reference_page=page["name"].startswith("16 ")
            )
        assert len(results) > 0, "No page exports found"
        print(json.dumps(results, indent=2, ensure_ascii=False))
        sys.exit(0)
    result = check(json.loads(Path(sys.argv[1]).read_text(encoding="utf-8")))
    result["specification"] = check_spec(
        Path(__file__).parent.parent / "07-activity-and-governance.md"
    )
    print(json.dumps(result, indent=2))
