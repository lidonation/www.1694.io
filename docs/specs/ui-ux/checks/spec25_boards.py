"""Check one of Penpot files 38–41 against spec 25 (Python standard library only).

Usage: python3 spec25_boards.py 38 penpot-get-page.json[.gz]
This validates document structure, not rendered text or working navigation.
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
BOARDS_PER_FAMILY = len(WIDTHS) * len(THEMES)
BOARDS_PER_LOCALISED_FAMILY = BOARDS_PER_FAMILY + len(LANGS) * len(LOCALISED_WIDTHS)
NOTE = 'Design note, not part of the page'
SPEC = Path(__file__).resolve().parents[1] / '25-ballot-registration-and-voter-roles.md'
GUID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}'
ROW = re.compile(
    rf'\| \[([^\]]+)\]\(https://penpot\.2lovelaces\.io/#/workspace\?team-id={GUID}'
    rf'&file-id={GUID}&page-id=({GUID})&board-id=({GUID})\) \| (Yes|No) \|'
)
DOCK_FILE = 38
DOCK_FAMILIES = {'Voting Center: ballot, two transactions', 'Action review: in your ballot', 'Rationale: ballot bar'}
DOCK_COPY = '8 votes · Tx 1: 97% · Tx 2: 58%'
COPY = {
    38: {
        'Vote now: review': ('Vote now', 'This sends one vote now, in its own transaction.'),
        'Ballot sheet: two transactions': ('Your ballot', '15,902 of 16,384 bytes', '9,478 of 16,384 bytes'),
    },
    39: {
        'Voting Center: not a DRep, register here': ('This wallet is not a registered DRep', 'Register as a DRep', 'Choose a role'),
        'Action: vote on this action': ('Vote on this action', 'Open in the Voting Center'),
    },
    40: {
        'Role sign-in: choose a role': ('Sign in as a stake pool', 'Sign in as a committee member'),
        'Role sign-in: stake pool': ('Check and sign in', 'Cardano Signer'),
        'Role sign-in: committee member': ('Check and sign in', 'Cardano Signer'),
        'Committee team: ballot of approved drafts': ('Sign all 2 transactions',),
    },
    41: {
        'Vote: review, stake pool': ('Review your vote', 'Continue to signing'),
        'Vote: review, committee member': ('Review your vote', 'Continue to signing'),
        'Public action: signed-in voter who has not voted': ('Vote on this action', 'Open in the Voting Center'),
        'Public action: signed-in voter, vote differs from the network': ('You voted No on this action', 'Open in the Voting Center'),
        'Signal: DRep and pool named': ('You answer once per action.',),
    },
}


@dataclass(frozen=True)
class Family:
    name: str
    reference: str
    localised: bool


def read_contract(number):
    section = re.split(r'^### ', SPEC.read_text(encoding='utf-8'), flags=re.M)
    board_section = next((part for part in section if part.startswith(f'{number} ')), '')
    rows = [line for line in board_section.splitlines() if line.startswith('| [')]
    families, pages = [], set()
    for row in rows:
        match = ROW.fullmatch(row)
        if not match:
            raise ValueError(f'file {number}: invalid board table row: {row}')
        name, page, reference, localised = match.groups()
        pages.add(page)
        families.append(Family(name, reference, localised == 'Yes'))
    if len(pages) != 1 or len({family.name for family in families}) != len(families):
        raise ValueError(f'file {number}: board table missing, inconsistent, or has duplicate families')
    return pages.pop(), families


def unknown_families(families, named):
    """Names the checker expects that the spec table does not list, so a rename cannot skip a copy check."""
    known = {family.name for family in families}
    return sorted(f'copy contract names unknown family: {name}' for name in named if name not in known)


def expected_boards(families):
    return sum(BOARDS_PER_LOCALISED_FAMILY if family.localised else BOARDS_PER_FAMILY for family in families)


def text_content(content):
    """Keep runs together but separate adjacent paragraphs, as they appear on the board."""
    separator = ' ' if content.get('type') == 'paragraph-set' else ''
    return content.get('text', '') + separator.join(text_content(child) for child in (content.get('children') or []))


def check(page, families, required_copy, dock_families=frozenset()):
    objects = page['objects']
    ids = set(objects[ROOT]['shapes'])
    names = {}
    failures = unknown_families(families, {*required_copy, *dock_families})
    for key in sorted(ids):
        board = objects[key]
        if board['type'] != 'frame':
            continue
        name = board['name']
        if name in names:
            failures.append(f'duplicate board: {name}')
        names[name] = key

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

        note_found = False
        visible = []
        stack = [key]
        seen = set()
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
                text = ' '.join(text_content(shape.get('content') or {}).split())
                if text.startswith(NOTE):
                    note_found |= bool(re.search(note_pattern, text, flags=re.I))
                else:
                    visible.append(text)
            for interaction in shape.get('interactions') or ():
                target = interaction.get('destination')
                if target and target not in ids:
                    failures.append(f'{name}: missing prototype destination {target}')
        if not note_found:
            failures.append(f'{name}: missing design note for this variant')
        for phrase in words:
            if not any(phrase in text for text in visible):
                failures.append(f'{name}: missing visible copy {phrase!r}')

    for family in families:
        for width, theme in product(WIDTHS, THEMES):
            reference = family.reference if (width, theme) == (1280, 'light') else None
            words = required_copy.get(family.name, ())
            if width == 375 and family.name in dock_families:
                words += (DOCK_COPY,)
            inspect(f'{family.name} — {width} — {theme}', width, reference, words, r'sample|invented')
        if family.localised:
            for locale, width in product(LANGS, LOCALISED_WIDTHS):
                inspect(f'{family.name} · {locale} — {width} — light', width, None, (), r'machine translation')

    for flow in (page.get('flows') or {}).values():
        if (flow.get('startingFrame') or flow.get('starting-frame')) not in ids:
            failures.append(f'{flow["name"]}: missing prototype flow start')
    return sorted(failures)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('file', type=int, choices=COPY)
    parser.add_argument('readback', type=Path)
    args = parser.parse_args()
    try:
        page_id, families = read_contract(args.file)
        opener = gzip.open if args.readback.suffix == '.gz' else open
        with opener(args.readback, 'rt', encoding='utf-8') as source:
            page = json.load(source)
        if page['id'] != page_id:
            raise ValueError(f'expected page {page_id}, got {page["id"]}')
        dock_families = DOCK_FAMILIES if args.file == DOCK_FILE else frozenset()
        failures = check(page, families, COPY[args.file], dock_families)
    except (OSError, ValueError, TypeError, KeyError) as error:
        parser.exit(1, f'Invalid read-back or board contract: {error}\n')
    print(json.dumps({'file': args.file, 'expected_boards': expected_boards(families), 'failures': failures}, ensure_ascii=False, indent=2))
    return bool(failures)


if __name__ == '__main__':
    raise SystemExit(main())
