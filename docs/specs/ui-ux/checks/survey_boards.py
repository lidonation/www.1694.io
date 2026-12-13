"""Check Penpot file 42 (Surveys) against spec 26, section 21 (Python standard library only).

Usage: python3 survey_boards.py penpot-get-page.json[.gz]
Reads the board table of section 21 as the inventory contract and checks the read-back for every family at
375, 768, 1280 and 1536 px in light and dark, the language boards of families marked Yes, the measured widths,
the 1280 px light board ids the table links to, the design note under every board, selected copy, and
prototype destinations. This validates document structure, not rendered text or working navigation.
"""

import argparse
import gzip
import json
import re
from dataclasses import dataclass
from itertools import product
from pathlib import Path

ROOT = '00000000-0000-0000-0000-000000000000'
WIDTHS = (375, 768, 1280, 1536)
THEMES = ('light', 'dark')
LANGS = ('de', 'ja', 'sw', 'vi', 'zh')
LOCALISED_WIDTHS = (375, 1280)
NOTE = 'Design note, not part of the page'
SPEC = Path(__file__).resolve().parents[1] / '26-survey-module.md'
GUID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}'
ROW = re.compile(
    rf'\| \[([^\]]+)\]\(https://penpot\.2lovelaces\.io/#/workspace\?team-id={GUID}'
    rf'&file-id={GUID}&page-id=({GUID})&board-id=({GUID})\) \| ([^|]+) \| (Yes|No) \|'
)
# Words each family must show on every one of its eight English boards.
COPY = {
    'Surveys: list': ('Surveys and polls recorded on Cardano under CIP-179, from any tool.', 'Create a survey'),
    'Surveys: no match': ('No survey matches these filters',),
    'Surveys: could not load': ('the chain reader did not answer',),
    'Survey: open, signed in and eligible': ('Answer this survey',),
    'Survey: sealed, open': ('Sealed until',),
    'Survey: text could not be loaded': ('could not be loaded. Answers and results still work, by number.',),
    'Survey: text does not match': ('does not match the hash recorded on chain',),
    'Survey: cancelled': ('Cancelled by its owner',),
    'Survey: unsupported version': ('1694.io reads version 5',),
    'Survey: not valid': ('is not valid under CIP-179',),
    'Answer: choose a role': ('Each role answers separately; you can answer once as each.',),
    'Answer: not eligible': ('This survey is for DReps. You are signed in as a stakeholder.',),
    'Answer: choice questions': ('None of these', 'Your ranking', 'Not ranked', 'Skip this question'),
    'Answer: number questions': ('Allocated',),
    'Answer: errors': ('Choose at most',),
    'Answer: a question 1694.io cannot answer': ('1694.io cannot answer this question',),
    'Answer: review, public': ('Skipped (counted as an abstain)', 'recorded on Cardano for good'),
    'Answer: review, sealed': ('A rationale is not offered on sealed surveys',),
    'Answer: signing as a stake pool': ('Cardano Signer',),
    'Answer: survey closed while reviewing': ('This survey closed at the end of epoch',),
    'Answer: counted, change answer': ('It replaced your answer',),
    'Answer: sealed answer sent': ('Your sealed answer, kept in this browser',),
    'Results: choice questions': ('Counted so far · provisional.', 'Show as table'),
    'Results: by stake': ('1694.io weighting, not a CIP-179 result.',),
    'Results: final, roles re-checked': ('answers excluded at the close because the role was no longer held',),
    'Results: no answers yet': ('No answers counted yet',),
    'Responses: list': ('Unreadable answers', 'Excluded at the close'),
    'Responses: download CSV': ('Tally CSV',),
    'Cancel: confirm': ('Cancel this survey?', 'Keep the survey'),
    'Create: label too long, external text': ('Some labels are too long to store on chain',),
    'Create: closing and answers': ('Sealed: answers are locked with Drand timelock encryption',),
    'Create: link to an action': ('This survey will be linked by a governance action I will propose',),
    'Create: review': ('Only this key can cancel the survey',),
    'Create: too large': ('This survey does not fit in one transaction',),
    'Create: published, link kit': ('Survey published', 'body.cip179'),
    'Check an anchor': ('Not yet: add the action id once it is on chain.',),
    'Action: Surveys section': ('Used by the Voting Center',),
    'Surveys: a GovTool budget poll': ('GovTool · off chain', 'Answer on the proposal page'),
}


@dataclass(frozen=True)
class Family:
    name: str
    reference: str
    localised: bool


def read_contract(text=None):
    text = SPEC.read_text(encoding='utf-8') if text is None else text
    section = text.split('\n## 21. ', 1)[-1].split('\n## ', 1)[0]
    rows = [line for line in section.splitlines() if line.startswith('| [')]
    families, pages = [], set()
    for row in rows:
        match = ROW.fullmatch(row)
        if not match:
            raise ValueError(f'invalid board table row: {row}')
        name, page, reference, _sections, localised = match.groups()
        pages.add(page)
        families.append(Family(name, reference, localised == 'Yes'))
    if len(pages) != 1 or len({family.name for family in families}) != len(families):
        raise ValueError('board table missing, inconsistent, or has duplicate families')
    return pages.pop(), families


def expected_boards(families):
    per = len(WIDTHS) * len(THEMES)
    return sum(per + (len(LANGS) * len(LOCALISED_WIDTHS) if family.localised else 0) for family in families)


def text_content(content):
    separator = ' ' if content.get('type') == 'paragraph-set' else ''
    return content.get('text', '') + separator.join(text_content(child) for child in (content.get('children') or []))


def check(page, families, required_copy):
    objects = page['objects']
    ids = set(objects[ROOT]['shapes'])
    known = {family.name for family in families}
    failures = sorted(f'copy contract names unknown family: {name}' for name in required_copy if name not in known)
    names = {}
    for key in sorted(ids):
        board = objects[key]
        if board['type'] != 'frame':
            continue
        if board['name'] in names:
            failures.append(f'duplicate board: {board["name"]}')
        names[board['name']] = key

    def inspect(name, width, reference, words, note_pattern):
        key = names.get(name)
        if key is None:
            failures.append(f'missing board: {name}')
            return
        board = objects[key]
        if abs(board['width'] - width) > 0.1:
            failures.append(f'{name}: measured width {board["width"]}, expected {width}')
        if reference and reference != key:
            failures.append(f'{name}: board link references {reference}, not {key}')
        notes, visible, stack, seen = 0, [], [key], set()
        while stack:
            shape_id = stack.pop()
            if shape_id in seen or shape_id not in objects:
                failures.append(f'{name}: invalid shape reference {shape_id}')
                continue
            seen.add(shape_id)
            shape = objects[shape_id]
            if shape.get('hidden'):
                continue
            stack.extend(shape.get('shapes') or ())
            if shape['type'] == 'text':
                text = ' '.join(text_content(shape.get('content') or {}).replace('\xa0', ' ').split())
                if text.startswith(NOTE):
                    notes += bool(re.search(note_pattern, text, flags=re.I))
                else:
                    visible.append(text)
            for interaction in shape.get('interactions') or ():
                target = interaction.get('destination')
                if target and target not in ids:
                    failures.append(f'{name}: missing prototype destination {target}')
        if notes != 1:
            failures.append(f'{name}: expected one design note for this variant, found {notes}')
        for phrase in words:
            if not any(phrase in text for text in visible):
                failures.append(f'{name}: missing visible copy {phrase!r}')

    for family in families:
        for width, theme in product(WIDTHS, THEMES):
            reference = family.reference if (width, theme) == (1280, 'light') else None
            inspect(f'{family.name} — {width} — {theme}', width, reference, required_copy.get(family.name, ()), r'sample|invented')
        if family.localised:
            for locale, width in product(LANGS, LOCALISED_WIDTHS):
                inspect(f'{family.name} · {locale} — {width} — light', width, None, (), r'sample|invented')
    expected = {f'{f.name} — {w} — {t}' for f in families for w, t in product(WIDTHS, THEMES)}
    expected |= {f'{f.name} · {l} — {w} — light' for f in families if f.localised for l, w in product(LANGS, LOCALISED_WIDTHS)}
    failures += sorted(f'board not in the spec table: {name}' for name in names if name not in expected)
    for flow in (page.get('flows') or {}).values():
        if (flow.get('startingFrame') or flow.get('starting-frame')) not in ids:
            failures.append(f'{flow["name"]}: missing prototype flow start')
    return sorted(failures)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('readback', type=Path)
    args = parser.parse_args()
    try:
        page_id, families = read_contract()
        opener = gzip.open if args.readback.suffix == '.gz' else open
        with opener(args.readback, 'rt', encoding='utf-8') as source:
            page = json.load(source)
        if page.get('id') not in (None, page_id):
            raise ValueError(f'expected page {page_id}, got {page["id"]}')
        failures = check(page, families, COPY)
    except (OSError, ValueError, TypeError, KeyError) as error:
        parser.exit(1, f'Invalid read-back or board contract: {error}\n')
    print(json.dumps({'file': 42, 'families': len(families), 'expected_boards': expected_boards(families), 'failures': failures}, ensure_ascii=False, indent=2))
    return bool(failures)


if __name__ == '__main__':
    raise SystemExit(main())
