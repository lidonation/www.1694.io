"""Regression tests for #458 native identity, copy and geometry acceptance."""

import copy
import unittest

from impact_boards import check
from impact_contrast import ratio, rgb

ROOT = "00000000-0000-0000-0000-000000000000"


def shape(id, name, x=20, y=20, width=600, height=40, type="text", content=None):
    return {
        "id": id,
        "name": name,
        "type": type,
        "parentId": "board",
        "frameId": "board",
        "x": x,
        "y": y,
        "width": width,
        "height": height,
        "content": {"text": content or name} if type == "text" else content,
    }


def fixture():
    board = shape("board", "Impact", 0, 0, 1280, 600, "frame")
    board.update(parentId=ROOT, frameId=ROOT, shapes=["heading", "type", "by"])
    objects = {
        ROOT: {"id": ROOT, "shapes": ["board"]},
        "board": board,
        "heading": shape("heading", "Votes this delegation counted in"),
        "type": shape("type", "impact/type-card", 20, 100, 800, 250, "rect"),
        "by": shape("by", "impact/by-card", 900, 100, 300, 200, "rect"),
    }
    return {"objects": objects}, {
        "boards": [{"id": "board", "state": "ready", "existing": True}]
    }


class ImpactAcceptance(unittest.TestCase):
    def test_rejects_empty_inventory(self):
        page, manifest = fixture()
        manifest["boards"] = []
        with self.assertRaisesRegex(AssertionError, "empty board"):
            check(page, manifest)

    def test_rejects_missing_state_copy(self):
        page, manifest = fixture()
        manifest["boards"][0]["state"] = "unknown"
        with self.assertRaisesRegex(AssertionError, "state copy"):
            check(page, manifest)

    def test_accepts_aligned_record(self):
        page, manifest = fixture()
        self.assertEqual(check(page, manifest)["boards"], 1)

    def test_rejects_misaligned_side_column(self):
        page, manifest = fixture()
        page["objects"]["by"]["y"] = 101
        with self.assertRaisesRegex(AssertionError, "alignment"):
            check(page, manifest)

    def test_rejects_horizontal_overflow(self):
        page, manifest = fixture()
        page["objects"]["by"]["width"] = 500
        with self.assertRaisesRegex(AssertionError, "bounds"):
            check(page, manifest)

    def test_rejects_old_source_label(self):
        page, manifest = fixture()
        page["objects"]["heading"]["content"]["text"] += " Titles and rationales"
        with self.assertRaisesRegex(AssertionError, "old source"):
            check(page, manifest)

    def test_rejects_lost_existing_id(self):
        before, manifest = fixture()
        after = copy.deepcopy(before)
        after["objects"]["unrelated"] = shape("unrelated", "outside")
        before["objects"]["lost"] = shape("lost", "outside")
        with self.assertRaisesRegex(AssertionError, "ID lost"):
            check(after, manifest, before)

    def test_rejects_changed_reference(self):
        before, manifest = fixture()
        after = copy.deepcopy(before)
        after["objects"]["heading"]["shapeRef"] = "different"
        with self.assertRaisesRegex(AssertionError, "shapeRef"):
            check(after, manifest, before)

    def test_rejects_changed_component_root(self):
        before, manifest = fixture()
        before["objects"]["heading"]["componentRoot"] = True
        after = copy.deepcopy(before)
        after["objects"]["heading"]["componentRoot"] = False
        with self.assertRaisesRegex(AssertionError, "componentRoot"):
            check(after, manifest, before)

    def test_rejects_changed_interaction(self):
        before, manifest = fixture()
        before["objects"]["heading"]["interactions"] = [{"destination": "board"}]
        after = copy.deepcopy(before)
        after["objects"]["heading"]["interactions"] = []
        with self.assertRaisesRegex(AssertionError, "interactions"):
            check(after, manifest, before)

    def test_rejects_broken_destination(self):
        page, manifest = fixture()
        page["objects"]["heading"]["interactions"] = [{"destination": "missing"}]
        with self.assertRaisesRegex(AssertionError, "target"):
            check(page, manifest)

    def test_rejects_unrelated_edit(self):
        before, manifest = fixture()
        before["objects"]["outside"] = shape("outside", "unrelated")
        after = copy.deepcopy(before)
        after["objects"]["outside"]["name"] = "changed"
        with self.assertRaisesRegex(AssertionError, "unrelated"):
            check(after, manifest, before)

    def test_loading_requires_all_titles(self):
        page, manifest = fixture()
        manifest["boards"][0]["state"] = "loading"
        with self.assertRaisesRegex(AssertionError, "Votes by type"):
            check(page, manifest)

    def test_period_notice_clears_source_timestamp(self):
        page, manifest = fixture()
        manifest["boards"][0]["state"] = "period unconfirmed"
        page["objects"]["heading"]["content"]["text"] += (
            "; Some delegation dates are unconfirmed; Katherine Johnson; Dates unconfirmed"
        )
        page["objects"]["board"]["shapes"] += ["updated", "notice"]
        page["objects"]["updated"] = shape(
            "updated", "Epoch 594 · updated 12 minutes ago", 20, 100, 300, 18
        )
        page["objects"]["notice"] = shape(
            "notice", "impact/state-title", 20, 110, 600, 64
        )
        with self.assertRaisesRegex(AssertionError, "notice overlaps source timestamp"):
            check(page, manifest)

    def test_wide_type_card_uses_single_line_rows(self):
        page, manifest = fixture()
        page["objects"]["board"]["shapes"] += ["type-label", "type-bar"]
        page["objects"]["type-label"] = shape(
            "type-label", "Treasury withdrawal", 44, 140, 180, 24
        )
        page["objects"]["type-bar"] = shape(
            "type-bar", "bar: ty_tw yes", 44, 180, 200, 8, "rect"
        )
        with self.assertRaisesRegex(AssertionError, "wide type row stacked"):
            check(page, manifest)

    def test_unknown_has_no_active_pagination(self):
        for name, kind in [("Pagination", "frame"), ("page Next", "rect")]:
            with self.subTest(pager=name):
                page, manifest = fixture()
                manifest["boards"][0]["state"] = "unknown"
                page["objects"]["heading"]["content"]["text"] = (
                    "No delegation on record for this address; chain source cannot be reached"
                )
                page["objects"]["board"]["shapes"].append("pager")
                page["objects"]["pager"] = shape("pager", name, type=kind)
                with self.assertRaisesRegex(AssertionError, "empty-state pagination"):
                    check(page, manifest)

    def test_page_end_notice_clears_mobile_treasury(self):
        page, manifest = fixture()
        manifest["boards"][0]["state"] = "page past end"
        page["objects"]["board"]["width"] = 768
        page["objects"]["type"]["width"] = 600
        page["objects"]["by"]["x"] = 20
        page["objects"]["by"]["width"] = 600
        page["objects"]["heading"]["content"]["text"] += (
            "; This page is no longer available; Go to the first page"
        )
        page["objects"]["board"]["shapes"] += ["treasury", "notice"]
        page["objects"]["treasury"] = shape(
            "treasury", "impact/treasury-card", 20, 100, 600, 200, "rect"
        )
        page["objects"]["notice"] = shape(
            "notice", "impact/state-title", 20, 150, 600, 40
        )
        with self.assertRaisesRegex(AssertionError, "recovery overlaps treasury"):
            check(page, manifest)

    def test_unavailable_is_two_sentences_not_zero(self):
        page, manifest = fixture()
        manifest["boards"][0]["state"] = "totals unavailable"
        with self.assertRaises(AssertionError):
            check(page, manifest)


class ContrastMath(unittest.TestCase):
    def test_black_white_is_twenty_one(self):
        self.assertAlmostEqual(ratio(rgb("#000000"), rgb("#FFFFFF")), 21)

    def test_identical_colors_fail_both_thresholds(self):
        self.assertEqual(ratio(rgb("#141B31"), rgb("#141B31")), 1)


if __name__ == "__main__":
    unittest.main()
