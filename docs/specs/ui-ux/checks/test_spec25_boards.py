import copy
import tempfile
import unittest
from itertools import product
from pathlib import Path
from unittest import mock

import spec25_boards
from spec25_boards import DOCK_COPY, LANGS, ROOT, THEMES, WIDTHS, Family, check, expected_boards, read_contract


class BoardCheckTest(unittest.TestCase):
    def setUp(self):
        self.family = Family('Review', 'reference', True)
        self.objects = {ROOT: {'shapes': []}}
        for locale, width, theme in (
            list(product(('',), WIDTHS, THEMES)) + list(product(LANGS, (375, 1280), ('light',)))
        ):
            name = f'Review{f" · {locale}" if locale else ""} — {width} — {theme}'
            key = 'reference' if (locale, width, theme) == ('', 1280, 'light') else name
            self.objects[ROOT]['shapes'].append(key)
            self.objects[key] = {'type': 'frame', 'name': name, 'width': width, 'shapes': [key + '-text', key + '-copy']}
            self.objects[key + '-text'] = {'type': 'text', 'content': {'text': ('Design note, not part of the page · Machine translation' if locale else 'Design note, not part of the page · Sample data')}}
            self.objects[key + '-copy'] = {'type': 'text', 'content': {'text': 'Review your vote'}}
        self.page = {'objects': self.objects}

    def run_check(self, dock_families=frozenset()):
        return check(self.page, [self.family], {'Review': ('Review your vote',)}, dock_families)

    def test_complete_readback(self):
        self.assertEqual(self.run_check(), [])

    def test_missing_width_theme_or_language_fails(self):
        for name in ('Review — 768 — light', 'Review — 375 — dark', 'Review · zh — 375 — light', 'reference'):
            with self.subTest(name=name):
                self.setUp()
                self.objects[ROOT]['shapes'].remove(name)
                self.assertIn('missing board', ' '.join(self.run_check()))

    def test_wrong_width_or_reference_fails(self):
        self.objects['reference']['width'] = 768
        self.assertIn('width', ' '.join(self.run_check()))
        self.family = Family('Review', 'wrong-id', True)
        self.assertIn('board link', ' '.join(self.run_check()))

    def test_missing_note_and_copy_fail_independently(self):
        self.objects['reference-text']['content'] = {'text': 'Review your vote'}
        self.assertIn('design note', ' '.join(self.run_check()))
        self.objects['reference-text']['content'] = {'text': 'Design note, not part of the page · Sample data: Review your vote'}
        self.objects['reference-copy']['hidden'] = True
        self.assertIn('visible copy', ' '.join(self.run_check()))

    def test_duplicate_board_and_dangling_flow_fail(self):
        self.objects['duplicate'] = copy.deepcopy(self.objects['reference'])
        self.objects[ROOT]['shapes'].append('duplicate')
        self.page['flows'] = {'start': {'name': 'Start', 'startingFrame': 'missing'}}
        failures = ' '.join(self.run_check())
        self.assertIn('duplicate board', failures)
        self.assertIn('flow start', failures)

    def test_missing_machine_translation_note_fails(self):
        self.objects['Review · de — 1280 — light-text']['content'] = {'text': 'Design note, not part of the page · Sample data'}
        self.assertEqual(self.run_check(), ['Review · de — 1280 — light: missing design note for this variant'])

    def test_dangling_interaction_destination_fails(self):
        self.objects['reference-copy']['interactions'] = [{'destination': 'missing'}]
        self.assertEqual(self.run_check(), ['Review — 1280 — light: missing prototype destination missing'])

    def test_dock_copy_is_required_at_375_only(self):
        self.assertEqual(
            self.run_check({'Review'}),
            [f"Review — 375 — {theme}: missing visible copy {DOCK_COPY!r}" for theme in sorted(THEMES)],
        )

    def test_copy_contract_for_unknown_family_fails(self):
        failures = check(self.page, [self.family], {'Renamed': ('Review your vote',)}, {'Gone'})
        self.assertEqual(failures, ['copy contract names unknown family: Gone', 'copy contract names unknown family: Renamed'])

    def test_expected_boards_follows_widths_themes_and_languages(self):
        self.assertEqual(expected_boards([self.family, Family('Plain', 'id', False)]), 18 + 8)
        self.assertEqual(len(self.objects[ROOT]['shapes']), expected_boards([self.family]))

    def test_invalid_table_row_is_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            spec = Path(directory) / 'spec.md'
            spec.write_text('### 38 Ballot\n\n| [Board](https://example.com) | Yes |\n', encoding='utf-8')
            with mock.patch.object(spec25_boards, 'SPEC', spec), self.assertRaisesRegex(ValueError, 'invalid board table row'):
                read_contract(38)

    def test_all_four_spec_tables_are_present(self):
        self.assertEqual({n: len(read_contract(n)[1]) for n in range(38, 42)}, {38: 34, 39: 50, 40: 94, 41: 44})


if __name__ == '__main__':
    unittest.main()
