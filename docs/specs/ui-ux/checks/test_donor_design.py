"""Offline regression tests for the Penpot authoring planner."""

import unittest
from unittest.mock import patch

from donor_library import insert, line_candidates
from donor_prototype import CARD, HOME, PAGE, SOURCE, START, SUFFIX, TREASURY, Z, plan
from pulse_library import geom, modifications


def shape(id, name, parent, kind="rect", **kwargs):
    return dict(
        id=id,
        name=name,
        type=kind,
        parentId=parent,
        frameId=parent,
        **geom(0, 0, 1280, 40),
        **kwargs,
    )


def hotspot(id, label, parent, target):
    return shape(
        id,
        f"hotspot: {label} → destination",
        parent,
        interactions=[
            dict(eventType="click", actionType="navigate", destination=target)
        ],
    )


class DonorDesignTest(unittest.TestCase):
    def prototype(self):
        source = dict(
            id=SOURCE,
            objects={
                s["id"]: s
                for s in (
                    shape(Z, "Root", Z, "frame", shapes=["source", "target"]),
                    shape("source", START + SUFFIX, Z, "frame", shapes=["go"]),
                    shape("target", "Target" + SUFFIX, Z, "frame", shapes=[]),
                    hotspot("go", "Next", "source", "target"),
                )
            },
        )
        prototype = dict(
            id=PAGE,
            objects={
                s["id"]: s
                for s in (
                    shape(Z, "Root", Z, "frame", shapes=[HOME, TREASURY]),
                    shape(HOME, "Home", Z, "frame", shapes=["home-to-treasury"]),
                    shape(TREASURY, "Analytics", Z, "frame", shapes=[CARD]),
                    shape(CARD, "card / chart", TREASURY),
                    hotspot("home-to-treasury", "Analytics", HOME, TREASURY),
                )
            },
        )
        return source, prototype

    @patch("donor_prototype.STEPS", (("Next", "Target"),))
    def test_plan_remaps_navigation_and_only_adds(self):
        source, prototype = self.prototype()
        changes, after, evidence = plan(source, prototype)
        self.assertEqual(len(changes), 4)
        self.assertTrue(all(c["type"] == "add-obj" for c in changes))
        self.assertEqual(after[CARD], prototype["objects"][CARD])
        self.assertEqual(evidence["route"][0]["destination"], evidence["boards"][1])
        self.assertEqual(evidence["links"], 2)

    def test_plan_rejects_cross_theme_destination(self):
        source, prototype = self.prototype()
        source["objects"]["target"]["name"] = "Target — 1280 — dark"
        with self.assertRaisesRegex(ValueError, "Unexpected source destination"):
            plan(source, prototype)

    def test_plan_rejects_wrong_home_entry(self):
        source, prototype = self.prototype()
        prototype["objects"]["home-to-treasury"]["interactions"][0][
            "destination"
        ] = HOME
        with self.assertRaisesRegex(ValueError, "Home no longer reaches Treasury"):
            plan(source, prototype)

    @patch("donor_library.bind")
    def test_new_background_is_written_after_its_owning_frame(self, bind):
        board = shape("board", "Treasury", Z, "frame", shapes=["bg", "label"])
        label = shape("label", "No name", "board", "text")
        before = dict(
            id=SOURCE,
            objects={"board": board | {"shapes": ["label"]}, "label": label.copy()},
        )
        after = dict(
            id=SOURCE,
            objects={
                "board": board,
                "label": label,
                "bg": shape("bg", "donor line", "board", hidden=True),
            },
        )
        head = insert(after, board, ["bg", "label"], "No name", ({"id": "comp"}, []))
        adds = [c["id"] for c in modifications(before, after) if c["type"] == "add-obj"]
        self.assertEqual(adds, [head["id"], "bg"])
        self.assertEqual(after["objects"]["bg"]["parentId"], head["id"])
        self.assertEqual(board["shapes"], [head["id"]])
        bind.assert_called_once()

    def test_unnamed_multiple_addresses_is_not_labeled_drep(self):
        names = [
            "addr1q…xyz",
            "button / copy address",
            "icon / copy",
            "+ 2 more addresses of this wallet",
            "No name",
        ]
        objects = {str(i): {"name": name} for i, name in enumerate(names)}
        board = {"shapes": list(objects)}
        self.assertEqual(
            list(line_candidates(objects, board, {})),
            [("Unnamed with several addresses", ["0"])],
        )
