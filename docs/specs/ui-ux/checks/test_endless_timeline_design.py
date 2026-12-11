"""Tests for the #454 native paging-line check.
Run: python3 -m unittest discover -s docs/specs/ui-ux/checks
"""

import unittest

from endless_timeline_design import check_updated_boards


def board(*labels):
    objects = {"b": {"id": "b", "name": "Timeline board", "shapes": []}}
    for n, label in enumerate(labels):
        objects["b"]["shapes"].append(str(n))
        objects[str(n)] = {
            "id": str(n),
            "type": "text",
            "parentId": "b",
            "content": {"children": [{"text": label}]},
        }
    return objects


class UpdatedBoards(unittest.TestCase):
    def test_accepts_an_automatic_paging_line(self):
        for label in ("Older epochs load here.", "Newer epochs load here."):
            with self.subTest(label=label):
                check_updated_boards(board("Epoch 594", label), ["b"])

    def test_rejects_the_old_load_button(self):
        with self.assertRaises(AssertionError):
            check_updated_boards(
                board("Load older activity", "Older epochs load here."), ["b"]
            )

    def test_rejects_a_board_whose_paging_control_was_removed(self):
        with self.assertRaises(AssertionError):
            check_updated_boards(board("Epoch 594"), ["b"])


if __name__ == "__main__":
    unittest.main()
