import subprocess
import sys
import unittest
from pathlib import Path

from timeline_boards import OLD_BATCH_COPY, Z, check


def t(i, s, y, size=12, weight="600", x=20):
    return {
        "id": i,
        "type": "text",
        "x": x,
        "y": y,
        "width": 160,
        "height": 18,
        "content": {
            "children": [{"text": s, "fontSize": str(size), "fontWeight": weight}]
        },
    }


def sample(count=17, bundle=14):
    ks = [
        t("ep", "Epoch 594", 20),
        t("count", str(count) + " events", 24, 14, "400", 200),
        t("vote", "Vote", 100),
        t("note", "Note", 160),
        t("vote2", "Vote", 220),
        t("bundle", "Delegation", 280),
        t("summary", str(bundle) + " delegation changes", 310, 16),
    ]
    b = {
        "id": "b",
        "type": "frame",
        "parentId": Z,
        "name": "Timeline — 375 — light",
        "x": 0,
        "y": 0,
        "width": 375,
        "height": 600,
        "shapes": [k["id"] for k in ks],
    }
    return {"objects": {"b": b, **{k["id"]: k for k in ks}}}


class TimelineBoards(unittest.TestCase):
    def test_bundle_members_not_rows(self):
        self.assertEqual(check(sample())["epochs"], 1)

    def test_old_row_count_rejected(self):
        with self.assertRaises(AssertionError):
            check(sample(count=4))

    def test_sticky_viewport_crop_is_not_recounted(self):
        # #454 sticky boards are viewport crops: epochs are only partly drawn.
        p = sample(count=40)
        p["objects"]["b"]["name"] = "Timeline #454: sticky — 375 — light"
        self.assertEqual(check(p)["epochs"], 0)

    def test_sticky_viewport_crop_may_clip_vertically_not_horizontally(self):
        p = sample()
        p["objects"]["b"]["name"] = "Timeline #454: sticky — 375 — light"
        p["objects"]["note"]["y"] = 595
        check(p)
        p["objects"]["note"]["width"] = 500
        with self.assertRaises(AssertionError):
            check(p)

    def test_other_454_boards_are_still_recounted(self):
        p = sample(count=40)
        p["objects"]["b"]["name"] = "Timeline #454: shared — 375 — light"
        with self.assertRaises(AssertionError):
            check(p)

    def test_large_bundle_count(self):
        self.assertEqual(check(sample(count=1287, bundle=1284))["epochs"], 1)

    def test_visible_overflow_rejected(self):
        p = sample()
        p["objects"]["note"]["width"] = 500
        with self.assertRaises(AssertionError):
            check(p)

    def test_footer_word_not_counted(self):
        p = sample()
        p["objects"]["footer"] = t("footer", "Notes", 500, 14)
        p["objects"]["b"]["shapes"].append("footer")
        self.assertEqual(check(p)["epochs"], 1)

    def test_unplaced_warning_must_link(self):
        p = sample()
        p["objects"]["warning"] = t("warning", "3 votes have no recorded time", 400, 14)
        p["objects"]["b"]["shapes"].append("warning")
        with self.assertRaises(AssertionError):
            check(p)
        p["objects"]["warning"]["interactions"] = [
            {"actionType": "navigate", "destination": "votes"}
        ]
        p["objects"]["votes"] = {
            "id": "votes",
            "type": "frame",
            "parentId": Z,
            "name": "Votes — 375 — light",
            "shapes": [],
        }
        self.assertEqual(check(p)["links"], 1)

    def test_old_pagination_copy_in_all_languages_is_rejected(self):
        for copy in OLD_BATCH_COPY:
            with self.subTest(copy=copy):
                p = sample()
                p["objects"]["oldcopy"] = t("oldcopy", copy, 360, 14)
                p["objects"]["b"]["shapes"].append("oldcopy")
                with self.assertRaises(AssertionError):
                    check(p)

    def test_missing_required_examples_are_rejected(self):
        p = sample()
        p["name"] = "16 Activity and governance"
        with self.assertRaises(AssertionError):
            check(p)

    def test_optimized_python_cannot_silently_disable_checks(self):
        script = Path(__file__).with_name(check.__module__ + ".py")
        result = subprocess.run(
            [sys.executable, "-O", str(script)],
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("require assertions", result.stderr)


if __name__ == "__main__":
    unittest.main()
