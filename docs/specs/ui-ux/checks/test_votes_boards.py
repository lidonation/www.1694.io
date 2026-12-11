"""Regression checks reject false scope and preservation receipts."""

import contextlib
import copy
import io
import unittest

from votes_boards import check

ROOT = "00000000-0000-0000-0000-000000000000"


class VotesBoardChecks(unittest.TestCase):
    def setUp(self):
        self.page = {
            "objects": {
                ROOT: {"id": ROOT, "shapes": ["board"]},
                "board": {
                    "id": "board",
                    "name": "Votes — 1280 — light",
                    "parentId": ROOT,
                    "shapes": ["text"],
                },
                "text": {
                    "id": "text",
                    "parentId": "board",
                    "type": "text",
                    "content": {"text": "Closed actions · since registration"},
                    "interactions": [],
                },
            }
        }
        self.manifest = {"changed": [{"id": "board"}], "added": []}

    def test_scope_required(self):
        check(self.page, self.manifest)
        self.page["objects"]["text"]["content"]["text"] = "Voting record"
        with self.assertRaises(AssertionError):
            check(self.page, self.manifest)

    def test_existing_interaction_cannot_change(self):
        baseline = copy.deepcopy(self.page)
        self.page["objects"]["text"]["interactions"] = [{"destination": "board"}]
        with self.assertRaises(AssertionError):
            check(self.page, self.manifest, baseline)

    def test_lookup_failure_cannot_claim_absence(self):
        self.manifest = {
            "changed": [],
            "added": [{"id": "board", "state": "lookupFailed"}],
        }
        self.page["objects"]["text"]["content"][
            "text"
        ] = "Closed actions · since registration. Could not find the linked action"
        check(self.page, self.manifest)
        self.page["objects"]["text"]["content"]["text"] += " Action unavailable"
        with self.assertRaises(AssertionError):
            check(self.page, self.manifest)

    def test_absence_body_keeps_action_link_clearance(self):
        self.manifest["changed"][0]["absenceBodies"] = [
            "Closed actions · since registration"
        ]
        self.page["objects"]["text"].update(y=20, height=20)
        self.page["objects"]["board"]["shapes"].append("link")
        self.page["objects"]["link"] = {
            "id": "link",
            "parentId": "board",
            "type": "text",
            "y": 48,
            "content": {"text": "View on GovTool"},
        }
        check(self.page, self.manifest)
        self.page["objects"]["link"]["y"] = 39
        with self.assertRaises(AssertionError):
            check(self.page, self.manifest)

    def test_list_total_does_not_reuse_closed_total(self):
        self.manifest.update(closedActionCount=46, unfilteredEligibleCount=48)
        self.page["objects"]["text"]["content"][
            "text"
        ] += "\n46 governance actions · newest first"
        with self.assertRaises(AssertionError):
            check(self.page, self.manifest)
        self.page["objects"]["text"]["content"]["text"] = self.page["objects"]["text"][
            "content"
        ]["text"].replace("46 governance actions", "48 governance actions")
        check(self.page, self.manifest)

    def test_existing_root_order_is_preserved(self):
        baseline = copy.deepcopy(self.page)
        self.page["objects"][ROOT]["shapes"].insert(0, "new-board")
        with self.assertRaises(AssertionError):
            check(self.page, self.manifest, baseline)

    def test_retained_board_must_stay_identical(self):
        self.manifest = {"changed": [], "retained": [{"id": "board"}], "added": []}
        baseline = copy.deepcopy(self.page)
        check(self.page, self.manifest, baseline)
        self.page["objects"]["text"]["content"]["text"] += " (edited)"
        with self.assertRaises(AssertionError):
            check(self.page, self.manifest, baseline)

    def test_existing_shape_cannot_be_deleted(self):
        baseline = copy.deepcopy(self.page)
        del self.page["objects"]["text"]
        self.page["objects"]["board"]["shapes"] = []
        with self.assertRaises(AssertionError):
            check(self.page, self.manifest, baseline)

    def test_component_reference_cannot_change(self):
        self.page["objects"]["text"]["componentId"] = "component"
        baseline = copy.deepcopy(self.page)
        self.page["objects"]["text"]["componentId"] = "other"
        with self.assertRaises(AssertionError):
            check(self.page, self.manifest, baseline)

    def test_missing_absence_body_is_reported(self):
        self.manifest["changed"][0]["absenceBodies"] = ["Not on this board"]
        with self.assertRaisesRegex(AssertionError, "missing absence body"):
            check(self.page, self.manifest)

    def test_state_copy_is_required(self):
        for state in ["summary", "unknown", "open", "checking"]:
            with self.subTest(state=state):
                self.manifest = {
                    "changed": [],
                    "added": [{"id": "board", "state": state}],
                }
                with self.assertRaises(AssertionError):
                    check(self.page, self.manifest)

    def test_cli_requires_page_and_manifest(self):
        from votes_boards import main

        with contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
            main([])
