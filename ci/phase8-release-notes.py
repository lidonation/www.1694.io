"""Summarize Phase 8 recorder exports without turning partial evidence into passes."""

import argparse
import json
from pathlib import Path
import re


DELEGATED = {
    464: {'TL-1', 'TL-3', 'RAT-1', 'RAT-2', 'RAT-4'},
    465: {'A11Y-1', 'A11Y-4', 'TL-2'},
    466: {'VOT-2', 'TAL-1', 'TAL-2', 'TAL-3', 'IMP-1', 'IMP-2', 'LNK-1'},
}
OWNERS = {check: owner for owner, checks in DELEGATED.items() for check in checks}
STATUSES = {'pass', 'fail', 'blocked', 'not-run', 'not-applicable'}
NETWORKS = {'preview', 'mainnet'}


def matrix_keys(matrix):
    if not isinstance(matrix, dict) or matrix.get('schema') != '1694-337-matrix/1':
        raise ValueError('unsupported Phase 8 matrix')
    keys = []
    for row in matrix['rows']:
        if not re.fullmatch(r'[A-Z0-9]+-\d+', row['id'], flags=re.ASCII):
            raise ValueError('invalid matrix check ID')
        if not row['nets'] or set(row['nets']) - NETWORKS:
            raise ValueError(f"invalid networks for {row['id']}")
        keys.extend((row['id'], network) for network in row['nets'])
    if len(keys) != len(set(keys)) or ('ENV-1', 'preview') not in keys:
        raise ValueError('matrix requires unique cells and Preview ENV-1')
    return keys


def read_export(doc, expected):
    if not isinstance(doc, dict) or not isinstance(doc.get('builds', {}), dict):
        raise ValueError('unsupported Phase 8 recorder export')
    if doc.get('schema') != '1694-337-evidence/1' or doc.get('ticket') != 337:
        raise ValueError('unsupported Phase 8 recorder export')
    cells = {}
    for cell in doc['cells']:
        key = (cell['id'], cell['network'])
        if key not in expected or key in cells:
            raise ValueError(f'unknown or duplicate recorder cells: {key}')
        status = cell['status']
        if status not in STATUSES:
            raise ValueError(f'invalid recorder status for {key}')
        evidence = cell.get('evidence')
        if status == 'pass' and (not isinstance(evidence, str) or not evidence.strip()):
            raise ValueError(f'pass without evidence for {key}')
        cells[key] = status
    if cells.keys() != expected:
        raise ValueError('recorder cells do not cover the matrix')
    return cells


def release_notes(matrix, exports):
    keys = matrix_keys(matrix)
    expected = set(keys)
    sources = {owner: read_export(doc, expected) for owner, doc in exports.items()}
    verified_sha = exports.get(337, {}).get('builds', {}).get('preview')
    identity = sources.get(337, {}).get(('ENV-1', 'preview'))
    if identity != 'pass' or not re.fullmatch(r'[0-9a-f]{40}', verified_sha or ''):
        verified_sha = None

    results = []
    governance = 'still open'
    for check, network in keys:
        owner = OWNERS.get(check, 337) if network == 'preview' else 467
        if network == 'mainnet':
            status, detail = 'not-run', 'deferred to the mainnet verification'
        elif owner not in sources:
            status, detail = 'not-run', 'no recorder export supplied'
        else:
            status = sources[owner][(check, network)]
            source_sha = exports[owner].get('builds', {}).get('preview')
            if status == 'pass' and (verified_sha is None or source_sha != verified_sha):
                status, detail = 'blocked', 'reported pass has no matching attested build'
            elif status == 'pass':
                detail = 'matched the attested Preview build'
            else:
                detail = 'reported by the owning recorder'
        results.append(
            f'- `{check}` / {network.capitalize()}: **{status}** (#{owner}: {detail}).'
        )
        if check == 'TAL-3' and network == 'preview' and status == 'pass':
            governance = 'recorded as passed'

    return '\n'.join([
        '# Phase 8 verification',
        '',
        f"Attested Preview commit: {f'`{verified_sha}`' if verified_sha else '**not established**'}.",
        f'Governance review: **{governance}**.',
        '',
        *results,
        '',
    ])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('matrix', type=Path)
    for owner in (337, *DELEGATED):
        parser.add_argument(f'--run-{owner}', type=Path, dest=f'run_{owner}')
    args = parser.parse_args()
    try:
        matrix = json.loads(args.matrix.read_text(encoding='utf-8'))
        exports = {}
        for owner in (337, *DELEGATED):
            path = getattr(args, f'run_{owner}')
            if path:
                exports[owner] = json.loads(path.read_text(encoding='utf-8'))
        print(release_notes(matrix, exports), end='')
    except (ValueError, TypeError, KeyError, OSError) as error:
        parser.error(str(error))


if __name__ == '__main__':
    main()
