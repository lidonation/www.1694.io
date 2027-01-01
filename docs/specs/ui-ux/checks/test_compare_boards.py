"""Check spec 939 and its HTML boards (Python standard library only).

Usage: python3 -m unittest test_compare_boards   (from this directory)
Reads the requirements, test cases, board table and wording from the spec, and the board list and sample data from
the HTML file. It validates what is written in both, not how a browser draws it.
"""

import json
import re
import unittest
from collections import defaultdict
from decimal import Decimal
from pathlib import Path

SPECS = Path(__file__).resolve().parents[2]
SPEC = SPECS / '939-compare-projects.md'
BOARDS = SPECS / 'ui-ux/assets/939-compare-boards.html'
SCREENS = ('comparison', 'explorer', 'record')
# The states #939 asks the boards to cover, by the board that shows each.
STATES = {
    'loading': ('comparison-loading', 'explorer-loading', 'record-loading'),
    'empty': ('comparison-empty', 'explorer-no-match', 'record-none'),
    'one source unavailable': ('comparison-source-unavailable', 'explorer-source-unavailable', 'record-source-unavailable'),
    'two currencies': ('comparison-two-currencies', 'explorer', 'record-two-currencies'),
    'paused or cancelled': ('comparison', 'explorer', 'record'),
}
WORDING = (
    'The contract released this money. It does not say whether the work was delivered.',
    'This payment is on hold and can be resumed.',
    'This payment was removed from the project and was not paid.',
)
VERDICTS = re.compile(r'\b(score|rank(?:ed|ing)?|winner|best|worst|overdue|failed|late|recommended)\b', re.I)


def anchors_of(path):
    return {re.sub(r'[^\w\- ]', '', h.lower()).strip().replace(' ', '-')
            for h in re.findall(r'^#+ (.+)$', path.read_text(encoding='utf-8'), re.M)}


def section(text, heading):
    return re.search(rf'^#+ {re.escape(heading)}\n(.*?)(?=^## |\Z)', text, re.M | re.S).group(1)


def embedded(name):
    html = BOARDS.read_text(encoding='utf-8')
    return json.loads(re.search(rf'<script type="application/json" id="{name}">(.*?)</script>', html, re.S).group(1))


class CompareSpecTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.spec = SPEC.read_text(encoding='utf-8')
        cls.boards = embedded('boards')
        cls.data = embedded('data')

    def test_every_requirement_is_numbered_once_and_has_a_test_case(self):
        ids = [int(n) for n in re.findall(r'^- \*\*R(\d+)\*\* ', self.spec, re.M)]
        self.assertEqual(ids, list(range(1, len(ids) + 1)))
        rows = re.findall(r'^\| T(\d+) \| ([^|]+) \| [^|]+ \| ([^|]+) \|$', section(self.spec, 'Test cases'), re.M)
        self.assertEqual([int(n) for n, _, _ in rows], list(range(1, len(rows) + 1)))
        covered = {int(n) for _, needs, _ in rows for n in re.findall(r'R(\d+)', needs)}
        self.assertEqual(covered, set(ids))
        for number, _, tickets in rows:
            self.assertRegex(tickets, r'#9(39|4\d|5[0-4])', f'T{number} names no ticket')

    def test_the_board_table_and_the_html_file_list_the_same_boards(self):
        listed = re.findall(r'^\| `([a-z-]+)` \|', section(self.spec, 'Boards'), re.M)
        self.assertEqual(listed, [board['id'] for board in self.boards])
        self.assertEqual({board['screen'] for board in self.boards}, set(SCREENS))

    def test_the_boards_cover_every_state_the_ticket_names(self):
        ids = {board['id'] for board in self.boards}
        for state, needed in STATES.items():
            with self.subTest(state=state):
                self.assertLessEqual(set(needed), ids)

    def test_the_approved_wording_is_in_the_spec_and_on_the_boards(self):
        html = BOARDS.read_text(encoding='utf-8')
        for text in WORDING:
            with self.subTest(text=text):
                self.assertIn(text, self.spec)
                self.assertIn(text, html)

    def test_no_board_uses_a_word_that_judges_a_project(self):
        script = re.sub(r'<script type="application/json".*?</script>|<style>.*?</style>', '', BOARDS.read_text(encoding='utf-8'), flags=re.S)
        self.assertEqual(VERDICTS.findall(script), [])

    def test_milestones_add_up_to_the_totals_in_each_currency(self):
        for key, project in self.data['projects'].items():
            states = {milestone[1] for milestone in project['milestones']}
            added = defaultdict(Decimal)
            for _, state, _, _, amounts in project['milestones']:
                for currency, amount in amounts.items():
                    if state != 'replaced':
                        added[currency, state] += Decimal(amount)
            totals = {(currency, state): Decimal(total)
                      for currency, by_state in project['totals'].items() for state, total in by_state.items()}
            if 'replaced' in states:
                # A change can cancel money without cancelling a milestone (spec 864).
                for figures in (added, totals):
                    for entry in [e for e in figures if e[1] == 'cancelled']:
                        del figures[entry]
            with self.subTest(project=key):
                self.assertEqual({e: v for e, v in totals.items() if v}, {e: v for e, v in added.items() if v})

    def test_local_links_resolve(self):
        for target, anchor in re.findall(r'\]\((?!https?:|mailto:)([^)#]*)(?:#([^)]+))?\)', self.spec):
            with self.subTest(target=target, anchor=anchor):
                path = (SPECS / target).resolve() if target else SPEC
                self.assertTrue(path.exists())
                if anchor:
                    self.assertIn(anchor, anchors_of(path))


if __name__ == '__main__':
    unittest.main()
