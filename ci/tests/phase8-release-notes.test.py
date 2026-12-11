import importlib.util
from pathlib import Path
import unittest


MODULE = Path(__file__).resolve().parents[1] / 'phase8-release-notes.py'
SPEC = importlib.util.spec_from_file_location('phase8_release_notes', MODULE)
notes = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(notes)
SHA = 'a' * 40
MATRIX = {
    'schema': '1694-337-matrix/1',
    'rows': [
        {'id': 'ENV-1', 'nets': ['preview', 'mainnet']},
        {'id': 'VOT-1', 'nets': ['preview']},
        {'id': 'TAL-3', 'nets': ['preview']},
        {'id': 'RAT-1', 'nets': ['preview']},
    ],
}


def export(statuses, sha=SHA):
    return {
        'schema': '1694-337-evidence/1',
        'ticket': 337,
        'builds': {'preview': sha, 'mainnet': None},
        'cells': [
            {
                'id': row['id'], 'network': network,
                'status': statuses.get(row['id'], 'not-run'),
                'evidence': 'Recorder evidence',
            }
            for row in MATRIX['rows'] for network in row['nets']
        ],
    }


class ReleaseNotesTest(unittest.TestCase):
    def test_requires_matching_verified_preview_and_ignores_other_owners(self):
        summary = notes.release_notes(MATRIX, {
            337: export({'ENV-1': 'pass', 'VOT-1': 'pass', 'RAT-1': 'pass'}),
            466: export({'TAL-3': 'pass'}, sha='b' * 40),
        })
        self.assertIn('`VOT-1` / Preview: **pass**', summary)
        self.assertIn('`TAL-3` / Preview: **blocked**', summary)
        self.assertIn('`RAT-1` / Preview: **not-run**', summary)
        self.assertIn('`ENV-1` / Mainnet: **not-run**', summary)
        self.assertIn('Governance review: **still open**', summary)

    def test_does_not_promote_an_unattested_build_or_emit_evidence_details(self):
        summary = notes.release_notes(MATRIX, {
            337: export({'ENV-1': 'blocked', 'VOT-1': 'pass'}),
            466: export({'TAL-3': 'fail'}),
        })
        self.assertIn('`VOT-1` / Preview: **blocked**', summary)
        self.assertIn('`TAL-3` / Preview: **fail**', summary)
        self.assertNotIn('Recorder evidence', summary)

    def test_rejects_duplicate_and_missing_cells(self):
        for duplicates in (True, False):
            doc = export({})
            doc['cells'].pop()
            if duplicates:
                doc['cells'].append(doc['cells'][0])
            with self.subTest(duplicates=duplicates), self.assertRaisesRegex(ValueError, 'cells'):
                notes.release_notes(MATRIX, {337: doc})

    def test_rejects_malformed_documents_as_value_errors(self):
        doc = export({})
        doc['builds'] = None
        for matrix, exports in ((MATRIX, {337: doc}), ([], {}), (MATRIX, {337: []})):
            with self.subTest(matrix=type(matrix).__name__), self.assertRaisesRegex(ValueError, 'unsupported'):
                notes.release_notes(matrix, exports)

    def test_pass_without_evidence_is_invalid(self):
        for evidence in ('', '  ', {'invalid': 'not recorder text'}):
            doc = export({'ENV-1': 'pass'})
            doc['cells'][0]['evidence'] = evidence
            with self.subTest(evidence=evidence), self.assertRaisesRegex(ValueError, 'evidence'):
                notes.release_notes(MATRIX, {337: doc})

    def test_confirms_governance_only_with_matching_export(self):
        summary = notes.release_notes(MATRIX, {
            337: export({'ENV-1': 'pass'}),
            466: export({'TAL-3': 'pass'}),
        })
        self.assertIn('Governance review: **recorded as passed**', summary)


if __name__ == '__main__':
    unittest.main()
