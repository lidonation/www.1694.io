"""The same tally contract applies outside the reference page."""

import unittest

from tally_decisions import check

Z = "00000000-0000-0000-0000-000000000000"


def page(sentence, parts=True):
    objs = {
        "b": {
            "id": "b",
            "type": "frame",
            "parentId": Z,
            "name": "Action",
            "shapes": ["s", "t"] + (["y", "n", "m"] if parts else []),
        },
        "s": {
            "id": "s",
            "type": "text",
            "name": sentence,
            "x": 0,
            "y": 0,
            "width": 420,
            "height": 20,
            "content": {
                "type": "paragraph-set",
                "children": [{"type": "paragraph", "children": [{"text": sentence}]}],
            },
        },
        "t": {
            "id": "t",
            "type": "rect",
            "name": "bar track",
            "x": 0,
            "y": 26,
            "width": 420,
            "height": 8,
        },
        "y": {
            "id": "y",
            "type": "rect",
            "name": "bar: yes",
            "x": 0,
            "y": 26,
            "width": 209,
            "height": 8,
        },
        "n": {
            "id": "n",
            "type": "rect",
            "name": "bar: no",
            "x": 211,
            "y": 26,
            "width": 209,
            "height": 8,
        },
        "m": {
            "id": "m",
            "type": "rect",
            "name": "threshold mark",
            "x": 280.4,
            "y": 22,
            "width": 2,
            "height": 16,
        },
    }
    return {
        "objects": {
            k: v for k, v in objs.items() if k == "b" or k in objs["b"]["shapes"]
        }
    }


class AllPageTallies(unittest.TestCase):
    def test_non_reference_page_uses_same_geometry_contract(self):
        self.assertEqual(
            check(page("50.0% Yes · 50.0% No · threshold 67%"), reference_page=False)[
                "bars"
            ],
            1,
        )

    def test_existing_localized_spacing_is_kept(self):
        for gap in (4, 17):
            d = page("50.0% Yes · 50.0% No · threshold 67%")
            for k in ("t", "y", "n", "m"):
                d["objects"][k]["y"] += gap - 6
            self.assertEqual(check(d, reference_page=False)["bars"], 1)

    def test_rejects_rounded_remainder_and_zero_denominator(self):
        for sentence in (
            "3.4% Yes · 96.7% No · no threshold for info actions",
            "0.0% Yes · 0.0% No · threshold 67%",
        ):
            with self.subTest(sentence=sentence), self.assertRaises(AssertionError):
                check(page(sentence), reference_page=False)

    def test_unavailable_row_must_not_have_a_track(self):
        with self.assertRaises(AssertionError):
            check(
                page("Tally unavailable · threshold 67%", False), reference_page=False
            )

    def test_unavailable_row_cannot_keep_an_orphan_threshold_mark(self):
        d = page("Tally unavailable · threshold 67%")
        d["objects"]["b"]["shapes"] = ["s", "m"]
        d["objects"] = {k: d["objects"][k] for k in ("b", "s", "m")}
        with self.assertRaises(AssertionError):
            check(d, reference_page=False)

    def test_known_tally_cannot_silently_lose_its_bar(self):
        d = page("50.0% Yes · 50.0% No · threshold 67%")
        d["objects"]["b"]["shapes"] = ["s"]
        d["objects"] = {k: d["objects"][k] for k in ("b", "s")}
        with self.assertRaises(AssertionError):
            check(d, reference_page=False)

    def test_seats_checked_even_without_a_track(self):
        with self.assertRaises(AssertionError):
            check(
                page("5 of 7 members Yes · 1 No · threshold 67%"), reference_page=False
            )


if __name__ == "__main__":
    unittest.main()
