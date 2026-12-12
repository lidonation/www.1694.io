"""Validate the retained #465 evidence package, not the live acceptance checks."""
import json
from collections import Counter
from pathlib import Path
import re
import unittest

ROOT = Path(__file__).parent
REPORT = ROOT.parent.parent / 'implementation' / '465-accessibility-verification.md'
OWNED = {'A11Y-1', 'A11Y-4', 'TL-2'}


class EvidencePackage(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.evidence = json.loads((ROOT / '1694-465-evidence.json').read_text())
        cls.desktop = json.loads((ROOT / 'desktop-observations.json').read_text())
        cls.supplemental = json.loads((ROOT / 'supplemental-observations.json').read_text())
        cls.report = REPORT.read_text()

    def test_recorder_contract_and_scope(self):
        self.assertEqual(self.evidence['schema'], '1694-337-evidence/1')
        self.assertEqual(self.evidence['ticket'], 337)
        cells = self.evidence['cells']
        self.assertEqual(len(cells), 64)
        keys = [(c['id'], c['network']) for c in cells]
        self.assertEqual(len(keys), len(set(keys)))
        owned = [c for c in cells if c['id'] in OWNED and c['network'] == 'preview']
        self.assertEqual({c['id'] for c in owned}, OWNED)
        # Recorded outcomes: these cannot become passes because this package validates.
        self.assertEqual({c['id']: c['status'] for c in owned},
                         {'A11Y-1': 'blocked', 'A11Y-4': 'fail', 'TL-2': 'fail'})
        for c in cells:
            self.assertTrue(c['evidence'].strip(), c['id'])
            if c in owned:
                continue
            # Outside-scope defaults must never stand in for another ticket's evidence.
            self.assertIn(c['status'], {'not-run', 'blocked'}, c['id'])
            self.assertTrue(c['evidence'].startswith('Outside #465 scope'), c['id'])
        self.assertIsNone(self.evidence['builds']['mainnet'])

    def test_one_build_across_files(self):
        sha = self.evidence['builds']['preview']
        self.assertEqual(self.desktop['deployment']['reportedSha'], sha)
        self.assertEqual(self.supplemental['deploymentReportedSha'], sha)
        self.assertEqual(self.desktop['deployment']['id'], self.supplemental['gitLabDeployment'])
        self.assertFalse(self.desktop['deployment']['independentServedSha'])

    def test_vote_count_matches_site_figures(self):
        count = self.desktop['voteCount']
        tuples = [tuple(t) for t in count['matchedActionTransactionChoiceTuples']]
        self.assertEqual(len(tuples), len(set(tuples)))
        site = count['site']['votes']
        self.assertEqual(len(tuples), site['total'])
        by_choice = Counter(t[2] for t in tuples)
        for choice in ('yes', 'no', 'abstain'):
            self.assertEqual(by_choice[choice], count['counts'][choice])
            self.assertEqual(by_choice[choice], site[choice])
        # The anchored vote is the recorded mismatch (#471), not a pass.
        self.assertEqual(site['withRationale'], 0)
        anchor = count['anchor']
        self.assertEqual(anchor['koios'], anchor['govTool'])
        self.assertIn(anchor['transaction'], {t[1] for t in tuples})

    def test_delegation_read_back_stays_unreconciled(self):
        read_back = self.supplemental['delegationReadBack']
        site = self.desktop['voteCount']['site']['delegationChanges']
        self.assertEqual((read_back['fromEpoch'], read_back['toEpoch']),
                         (site['fromEpoch'], site['toEpoch']))
        self.assertEqual(read_back['updatesInWindow'], 0)
        self.assertIn('unreconciled', read_back['limitation'])

    def test_preferences_clip_is_recorded(self):
        clip = self.desktop['preferences400Focus']
        self.assertEqual(clip['clipRegion']['h'], 12)
        top, bottom = clip['clipRegion']['box']
        _, control_top, control_bottom = clip['controlBounds']
        self.assertTrue(control_top < top and control_bottom > bottom)

    def test_screenshots_and_report_links(self):
        shots = {p.stem for p in (ROOT / 'screenshots').glob('*.webp')}
        captured = {s['screenshot'] for v in self.desktop['settings'].values() for s in v.values()}
        captured |= set(self.desktop['screenshots']['views'])
        self.assertEqual(shots, captured)
        linked = set(re.findall(r'465-preview/screenshots/([a-z0-9-]+)\.webp', self.report))
        self.assertEqual(linked, shots)
        for target in re.findall(r'\]\((\.\./[^)#]+)\)', self.report):
            self.assertTrue((REPORT.parent / target).resolve().is_file(), target)


if __name__ == '__main__':
    unittest.main()
