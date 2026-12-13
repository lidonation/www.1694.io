import copy
import unittest
from itertools import product

import survey_boards
from survey_boards import LANGS, ROOT, THEMES, WIDTHS, Family, check, expected_boards, read_contract


class SurveyBoardCheckTest(unittest.TestCase):
    def setUp(self):
        self.family = Family('Cancel: confirm', 'reference', True)
        self.objects = {ROOT: {'shapes': []}}
        for locale, width, theme in list(product(('',), WIDTHS, THEMES)) + list(product(LANGS, (375, 1280), ('light',))):
            name = f'Cancel: confirm{f" · {locale}" if locale else ""} — {width} — {theme}'
            key = 'reference' if (locale, width, theme) == ('', 1280, 'light') else name
            self.objects[ROOT]['shapes'].append(key)
            self.objects[key] = {'type': 'frame', 'name': name, 'width': width, 'shapes': [key + '-note', key + '-copy']}
            self.objects[key + '-note'] = {'type': 'text', 'content': {'text': 'Design note, not part of the page · Sample data'}}
            self.objects[key + '-copy'] = {'type': 'text', 'content': {'text': 'Cancel this survey? Keep the survey'}}
        self.page = {'objects': self.objects}

    def run_check(self):
        return check(self.page, [self.family], {'Cancel: confirm': ('Cancel this survey?', 'Keep the survey')})

    def test_complete_readback(self):
        self.assertEqual(self.run_check(), [])

    def test_missing_board_fails(self):
        for name in ('Cancel: confirm — 768 — dark', 'Cancel: confirm · ja — 375 — light', 'reference'):
            with self.subTest(name=name):
                self.setUp()
                self.objects[ROOT]['shapes'].remove(name)
                self.assertIn('missing board', ' '.join(self.run_check()))

    def test_extra_board_fails(self):
        self.objects['extra'] = copy.deepcopy(self.objects['reference'])
        self.objects['extra']['name'] = 'Cancel: draft — 1280 — light'
        self.objects[ROOT]['shapes'].append('extra')
        self.assertIn('board not in the spec table: Cancel: draft — 1280 — light', self.run_check())

    def test_wrong_width_and_reference_fail(self):
        self.objects['reference']['width'] = 1536
        self.assertIn('measured width', ' '.join(self.run_check()))
        self.family = Family('Cancel: confirm', 'other', True)
        self.assertIn('board link references', ' '.join(self.run_check()))

    def test_note_must_be_single_and_copy_visible(self):
        self.objects['reference']['shapes'].append('second-note')
        self.objects['second-note'] = {'type': 'text', 'content': {'text': 'Design note, not part of the page · Sample data'}}
        self.assertIn('found 2', ' '.join(self.run_check()))
        self.setUp()
        self.objects['reference-copy']['hidden'] = True
        self.assertIn('missing visible copy', ' '.join(self.run_check()))

    def test_dangling_destination_and_unknown_copy_family_fail(self):
        self.objects['reference-copy']['interactions'] = [{'destination': 'missing'}]
        self.assertIn('missing prototype destination', ' '.join(self.run_check()))
        self.setUp()
        self.assertEqual(check(self.page, [self.family], {'Gone': ()}), ['copy contract names unknown family: Gone'])

    def test_spec_table_reads_and_copy_contract_names_known_families(self):
        page, families = read_contract()
        names = {family.name for family in families}
        self.assertEqual(len(families), 52)
        self.assertEqual(expected_boards(families), 486)
        self.assertEqual(set(survey_boards.COPY) - names, set())
        self.assertTrue(page)

    def test_bad_table_row_is_refused(self):
        with self.assertRaises(ValueError):
            read_contract('## 21. Penpot board coverage\n\n| [x](https://example.com) | 1 | No |\n')


if __name__ == '__main__':
    unittest.main()
