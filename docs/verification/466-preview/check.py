"""Validate the retained #466 evidence package, not the live acceptance checks."""
import json
from pathlib import Path
import unittest

ROOT = Path(__file__).parent
OWNED = {'VOT-2', 'TAL-1', 'TAL-2', 'TAL-3', 'IMP-1', 'IMP-2', 'LNK-1'}


class EvidencePackage(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.evidence = json.loads((ROOT / '1694-466-evidence.json').read_text())
        cls.observations = json.loads((ROOT / 'observations.json').read_text())

    def test_recorder_contract_and_scope(self):
        self.assertEqual(self.evidence['schema'], '1694-337-evidence/1')
        self.assertEqual(self.evidence['ticket'], 337)
        cells = self.evidence['cells']
        self.assertEqual(len(cells), 64)
        keys = [(c['id'], c['network']) for c in cells]
        self.assertEqual(len(keys), len(set(keys)))
        owned = [c for c in cells if c['id'] in OWNED and c['network'] == 'preview']
        self.assertEqual({c['id'] for c in owned}, OWNED)
        for c in cells:
            self.assertIn(c['status'], {'pass', 'fail', 'blocked', 'not-run', 'not-applicable'})
            self.assertTrue(c['evidence'].strip())
        # These checks cannot become passes merely because this package validates.
        for c in owned:
            self.assertIn(c['status'], {'blocked', 'fail', 'not-run'})
        # Outside-scope defaults must never stand in for another ticket's evidence.
        for c in cells:
            if c in owned:
                continue
            self.assertIn(c['status'], {'not-run', 'blocked'}, c['id'])
            self.assertTrue(c['evidence'].startswith('Outside #466 scope'), c['id'])
        self.assertIsNone(self.evidence['builds']['mainnet'])
        self.assertEqual(self.evidence['builds']['preview'],
                         self.observations['provenance']['deploymentSha'])

    def test_vote_comparison_covers_five_cases(self):
        comparisons = self.observations['votes']
        self.assertEqual({x['role'] for x in comparisons},
                         {'long', 'no-votes', 'recent', 'retired', 'metadata-failure'})
        for row in comparisons:
            self.assertTrue(row['castSetEqual'])
            # A truncated page or one-sided difference must not pass as a match.
            self.assertEqual(row['siteRowsFetched'], row['siteTotalItems'], row['role'])
            self.assertEqual(row['siteCastRows'], row['govtoolCastRows'], row['role'])
            self.assertEqual(row['siteOnly'], [], row['role'])
            self.assertEqual(row['govtoolOnly'], [], row['role'])
            self.assertIsNone(row['totals'])
            self.assertEqual(row['totalsReason'], 'registration_unavailable')

    def test_link_matrix_is_complete_not_all_passed(self):
        links = self.observations['links']
        self.assertEqual(len(links), 24)
        self.assertEqual(len({(r['explorer'], r['kind']) for r in links}), 24)
        for r in links:
            self.assertTrue(r['requestedUrl'].startswith('https://preview.'))
            self.assertIn(r['result'], {'observed', 'blocked', 'fail'})
            self.assertTrue(r.get('title') or r.get('error'))
        self.assertTrue(any(r['result'] == 'blocked' for r in links))
        self.assertTrue(any(r['result'] == 'fail' for r in links))

    def test_tally_scope_and_open_review(self):
        samples = self.observations['tallies']
        required = {'parameter_change', 'treasury_withdrawals', 'new_constitution',
                    'no_confidence', 'info_action', 'new_committee', 'hard_fork_initiation'}
        self.assertTrue(required.issubset({r['governanceType'] for r in samples}))
        self.assertTrue(any(r['bootstrapPhase'] for r in samples))
        self.assertTrue(any(r['securityRelevant'] for r in samples))
        self.assertTrue(any(r['tallyState'] == 'open' for r in samples))
        self.assertTrue(any(r['tallyState'] == 'final' for r in samples))
        for r in self.observations['governanceReview']:
            self.assertEqual(r['answer'], 'still open')
            self.assertIsNone(r['reviewer'])
        self.assertIsNone(self.observations['closedStability']['secondReading'])
        self.assertFalse(self.observations['provenance']['pageShaVerified'])


if __name__ == '__main__':
    unittest.main()
