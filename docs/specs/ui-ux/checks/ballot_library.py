"""Offline inventory of hand-drawn ballot controls in Penpot files 38, 40 and 41 (#640); never calls Penpot.

Finds the three controls spec 25 draws without a library part (the joined Yes / No / Abstain choice, the disabled
primary button and the transaction bar) by their reviewed layer names, as contiguous runs of detached top-level layers
on each board. Layers that already reference a library component (`shapeRef`) are not counted, so after the relink
every count should be zero. Any detached part outside a known run, an unexpected sequence or a board without a theme
stops the check, so a changed drawing is reported rather than silently skipped.

Usage: python3 ballot_library.py readback.json[.gz] ...   (get-page read-backs of the consumer pages)
       python3 ballot_library.py --expect-none readback.json ...   (after the relink: fail if any control remains)
"""
import collections
import gzip
import json
import re
import sys

ROOT = '00000000-0000-0000-0000-000000000000'
FAMILY_CHOICE = 'Ballot choice'
FAMILY_BUTTON = 'Ballot disabled primary button'
FAMILY_BAR = 'Ballot transaction bar'
CHOICES = ('Yes', 'No', 'Abstain')
CHOICE = re.compile(r'^queue choice / (Yes|No|Abstain)( / selected)?( / locked)?$')
TRACK = re.compile(r'^transaction (?:\d+ )?bar / track(?: · text alternative: .*)?$')
BUTTON = ('button / primary / disabled (primitive)', 'button / disabled')
THEME = re.compile(r' — (light|dark)(?: — |$)')
NARROW = re.compile(r' — (375|768) — ')
PARTS = ('queue choice /', 'transaction bar / carried by', 'transaction bar / vote ')


def require(condition, message):
    if not condition:
        raise ValueError(message)


def same_row(anchor, child):
    return child['type'] == 'rect' and child['y'] == anchor['y'] and child['height'] == anchor['height']


def choice_run(board, layers, index):
    anchor = layers[index]
    j, picked, locked = index, None, anchor['name'].endswith(' / locked')
    for choice in CHOICES:
        segment = CHOICE.fullmatch(layers[j]['name']) if j < len(layers) else None
        require(segment and segment[1] == choice and bool(segment[3]) == locked and same_row(anchor, layers[j]),
                f'Unexpected choice sequence: {anchor["id"]}')
        j += 1
        if segment[2]:
            require(picked is None, f'Multiple selections: {anchor["id"]}')
            picked = choice
            if j < len(layers) and layers[j]['name'] == 'icon / check' and layers[j]['y'] == anchor['y'] + 17:
                j += 1
        if j < len(layers) and layers[j]['name'] == f'queue choice / {choice} label' and layers[j]['type'] == 'text':
            j += 1
        else:
            # Only the 375 and 768 px boards draw the choice without visible labels.
            require(NARROW.search(board['name']), f'Unexpected choice label: {anchor["id"]}')
    state = f'Disabled · {picked}' if locked and picked else 'Disabled' if locked else picked or 'None'
    return j, FAMILY_CHOICE, state


def button_run(layers, index):
    anchor = layers[index]
    label = layers[index + 1] if index + 1 < len(layers) else None
    require(label and anchor['type'] == 'rect' and anchor['height'] == 40 and label['type'] == 'text'
            and anchor['y'] < label['y'] < anchor['y'] + anchor['height']
            and anchor['x'] <= label['x'] < anchor['x'] + anchor['width'],
            f'Unexpected disabled button: {anchor["id"]}')
    return index + 2, FAMILY_BUTTON, 'Disabled'


def bar_run(layers, index):
    anchor = layers[index]
    j = index + 1
    require(j < len(layers) and layers[j]['name'].startswith('transaction bar / carried by every transaction'),
            f'Missing overhead segment: {anchor["id"]}')
    while j < len(layers) and same_row(anchor, layers[j]) and (
            layers[j]['name'] == 'hatch' or layers[j]['name'].startswith(PARTS[1:])):
        j += 1
    votes = [s for s in layers[index:j] if s['name'].startswith('transaction bar / vote ')]
    right = max((s['x'] + s['width'] for s in votes), default=anchor['x'])
    if any('landed, emptied' in s['name'] for s in votes):
        state = 'Landed'
    elif not votes:
        state = 'Empty'
    elif right - anchor['x'] >= anchor['width'] * .95:
        state = 'Full'
    else:
        state = 'Part full'
    return j, FAMILY_BAR, state


def instances(objects):
    """Yield (board, family, theme, state, run) for each detached control; consume contiguous runs only."""
    matched = set()
    for board_id in objects[ROOT]['shapes']:
        board = objects[board_id]
        if board['type'] != 'frame':
            continue
        layers = [objects[k] for k in board.get('shapes', [])]
        for index, anchor in enumerate(layers):
            name = anchor['name']
            if anchor['id'] in matched or anchor.get('shapeRef'):
                continue
            if CHOICE.match(name):
                j, family, state = choice_run(board, layers, index)
            elif name in BUTTON:
                j, family, state = button_run(layers, index)
            elif TRACK.fullmatch(name):
                j, family, state = bar_run(layers, index)
            else:
                continue
            run = layers[index:j]
            theme = THEME.search(board['name'])
            require(theme and all(not s.get('shapeRef') and not s.get('shapes') for s in run),
                    f'Unexpected linked or nested primitive: {anchor["id"]}')
            matched.update(s['id'] for s in run)
            yield board, family, theme[1].title(), state, run
    leftovers = [s['id'] for s in objects.values() if not s.get('shapeRef') and s['id'] not in matched and (
        s['name'].startswith(PARTS) or TRACK.fullmatch(s['name']) or s['name'] in BUTTON)]
    require(not leftovers, f'{len(leftovers)} detached layers outside known runs: {leftovers[:4]}')


def inventory(data):
    """Counts as recorded in 640-ballot-library.md; a board family is the board name before the first ' — '."""
    objects = data['objects']
    rows = list(instances(objects))
    boards = {board['id']: board['name'].split(' — ')[0] for board, *_ in rows}
    return {'boards': len(objects[ROOT]['shapes']), 'candidate_boards': len(boards),
            'board_families': len(set(boards.values())),
            'controls': dict(collections.Counter(family for _, family, *_ in rows))}


def load(path):
    opener = gzip.open if path.endswith('.gz') else open
    with opener(path, 'rt') as handle:
        return json.load(handle)


def main(argv):
    expect_none = '--expect-none' in argv
    paths = [a for a in argv if a != '--expect-none']
    if not paths:
        sys.exit(__doc__)
    remaining = 0
    for path in paths:
        counts = inventory(load(path))
        remaining += sum(counts['controls'].values())
        print(path, json.dumps(counts, sort_keys=True))
    if expect_none and remaining:
        sys.exit(f'{remaining} hand-drawn ballot controls remain')


if __name__ == '__main__':
    main(sys.argv[1:])
