"""Check spec 958 and its HTML boards (Python standard library only).

Usage: python3 -m unittest test_submission_boards   (from this directory)
Reads the requirements, answers, test cases, board table and risk wording from the spec, and the board list and
sample figures from the HTML file. It validates what is written in both, not how a browser draws it.
"""

import json
import re
import unittest
from pathlib import Path

SPECS = Path(__file__).resolve().parents[2]
SPEC = SPECS / '958-submission-and-crowdfunding.md'
BOARDS = SPECS / 'ui-ux/assets/958-submission-boards.html'
# What #958 asks the boards to cover, by the boards that show it.
COVERED = {
    'drafting': {'draft-info', 'draft-withdrawal', 'draft-errors'},
    'hosting': {'host', 'host-own', 'host-passed', 'host-failed'},
    'review': {'review', 'review-blocked'},
    'campaign list': {'campaigns', 'campaigns-empty', 'campaigns-unavailable'},
    'pledging': {'pledge', 'pledge-last', 'pledge-retry'},
    'refunds': {'refund-locked', 'refund-close', 'refund-ready', 'refund-done'},
    'document mismatch': {'mismatch-campaign', 'mismatch-action'},
}
# The board that shows each row of the two state tables.
STATES = {
    'Following the deposit': {
        'Waiting': 'track-waiting', 'Live': 'track-live', 'Enacted, or expired without the deposit': 'track-expired',
        'Deposit returned': 'track-returned', 'No vote delegation': 'track-no-delegation',
        'Collected': 'track-collected', 'Cannot be read': 'track-unavailable'},
    'Campaign states': {
        'Open': 'campaign-open', 'Funded': 'campaign-funded', 'Submitted': 'campaign-submitted',
        'Voted': 'campaign-voted', 'Ready to close': 'campaign-ready', 'Missed': 'campaign-missed',
        'Refunding': 'campaign-refunding', 'Closed': 'campaign-closed'},
}
# The questions #958 leaves open. Each needs one row in the answers table.
QUESTIONS = ('Backers\' risks', 'Document mismatch', 'Who may create', 'Stake pool', 'Staking rewards',
             'Withdrawing after the goal', 'Submitting after the deadline', 'Last small pledge', 'Target', 'Saving campaigns')


def anchors_of(path):
    return {re.sub(r'[^\w\- ]', '', h.lower()).strip().replace(' ', '-')
            for h in re.findall(r'^#+ (.+)$', path.read_text(encoding='utf-8'), re.M)}


def section(text, heading):
    return re.search(rf'^(#+) {re.escape(heading)}\n(.*?)(?=^##+ |\Z)', text, re.M | re.S).group(2)


class SubmissionSpecTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.spec = SPEC.read_text(encoding='utf-8')
        cls.html = BOARDS.read_text(encoding='utf-8')
        cls.boards, cls.data, cls.risks, cls.refusals = (
            json.loads(re.search(rf'<script type="application/json" id="{name}">(.*?)</script>', cls.html, re.S).group(1))
            for name in ('boards', 'data', 'risks', 'refusals'))

    def test_every_requirement_is_numbered_once_and_has_a_test_case(self):
        ids = [int(n) for n in re.findall(r'^- \*\*R(\d+)\*\* ', self.spec, re.M)]
        self.assertEqual(ids, list(range(1, len(ids) + 1)))
        rows = re.findall(r'^\| T(\d+) \| ([^|]+) \| [^|]+ \| ([^|]+) \|$', section(self.spec, 'Test cases'), re.M)
        self.assertEqual([int(n) for n, _, _ in rows], list(range(1, len(rows) + 1)))
        # The row for this file names a range, so it must not count as the test of the last requirement.
        covered = {int(n) for _, needs, tickets in rows if tickets != '#958' for n in re.findall(r'R(\d+)', needs)}
        self.assertEqual(covered, set(ids))
        for number, _, tickets in rows:
            self.assertRegex(tickets, r'#9(58|6\d|7\d)', f'T{number} names no ticket')

    def test_every_open_question_has_one_answer(self):
        rows = re.findall(r'^\| ([^|]+) \| ([^|]+) \| ([^|]+) \|$', section(self.spec, 'Open questions, answered'), re.M)[2:]
        self.assertEqual([question for question, _, _ in rows], list(QUESTIONS))
        for question, answer, _ in rows:
            with self.subTest(question=question):
                self.assertGreater(len(answer.split()), 3)

    def test_the_board_table_and_the_html_file_list_the_same_boards(self):
        listed = re.findall(r'^\| `([a-z-]+)` \|', section(self.spec, 'Boards'), re.M)
        self.assertEqual(listed, [board['id'] for board in self.boards])
        self.assertEqual(len(listed), len(set(listed)))

    def test_the_boards_cover_everything_the_ticket_names(self):
        ids = {board['id'] for board in self.boards}
        for topic, needed in COVERED.items():
            with self.subTest(topic=topic):
                self.assertLessEqual(needed, ids)

    def test_every_state_in_the_spec_has_a_board(self):
        ids = {board['id'] for board in self.boards}
        for heading, boards in STATES.items():
            with self.subTest(table=heading):
                rows = re.findall(r'^\| ([^|]+) \|', section(self.spec, heading), re.M)[2:]
                self.assertEqual(rows, list(boards))
                self.assertLessEqual(set(boards.values()), ids)

    def test_every_refused_document_address_has_its_reason_in_the_spec_and_on_a_board(self):
        rows = re.findall(r'^\| [^|]+ \| "([^"|]+)" \|$', section(self.spec, 'Document address'), re.M)
        self.assertEqual(rows, self.refusals)

    def test_the_risk_wording_is_the_same_in_the_spec_and_on_the_boards(self):
        rows = re.findall(r'^\| `([a-z-]+)` \| ([^|]+) \|$', section(self.spec, 'What backers are told'), re.M)
        self.assertEqual(dict(rows), self.risks)
        self.assertEqual(len(rows), len(self.risks))

    def test_the_sample_target_covers_every_deposit(self):
        d = self.data
        self.assertEqual(d['target'], d['actionDeposit'] + d['stakeDeposit'] + d['drepDeposit'] + d['balance'])

    def test_local_links_resolve(self):
        for target, anchor in re.findall(r'\]\((?!https?:|mailto:)([^)#]*)(?:#([^)]+))?\)', self.spec):
            with self.subTest(target=target, anchor=anchor):
                path = (SPECS / target).resolve() if target else SPEC
                self.assertTrue(path.exists())
                if anchor and path.suffix == '.md':
                    self.assertIn(anchor, anchors_of(path))


if __name__ == '__main__':
    unittest.main()
