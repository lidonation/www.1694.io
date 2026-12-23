#!/usr/bin/env python3
"""Check the app settings inventory using source names, never environment values."""

import argparse
import collections
import json
from pathlib import Path
import re
import subprocess
import sys


MANIFEST = 'docs/implementation/app-settings-inventory.json'
KEY = r'[A-Z][A-Z0-9_]*'
NAME = rf'(?P<key>{KEY})'
JS = [
    rf'\b(?:process\.env|env|configEnv)\s*\.\s*{NAME}\b',
    rf'\b(?:process\.env|env)\s*\[\s*[\'"`]{NAME}[\'"`]\s*\]',
    rf'\b(?:get(?:OrThrow)?|integer|snapshotReadNetwork)\s*(?:<[^>\n]+>)?\(\s*[\'"`]{NAME}[\'"`]',
    rf'\bsnapshotReadNetwork\(\s*[\'"`]{KEY}[\'"`]\s*,\s*[\'"`]{NAME}[\'"`]',
]
SHELL = rf'\$(?:\{{{NAME}(?=[\W])|(?P<bare>{KEY})\b)'


def keys_in(path, text):
    if path.endswith('/.env.example'):
        patterns = [rf'^\s*(?:export[ \t]+)?{NAME}[ \t]*=']
    elif path.endswith(('.ts', '.tsx', '.js', '.mjs', '.cjs')):
        patterns = JS
        if path.endswith('/env.schema.ts'):
            patterns = patterns + [rf'^  {NAME}:']
    elif path.startswith('chart/templates/'):
        patterns = [rf'^\s*-\s*name:\s*{NAME}\b', rf'^\s+{NAME}:\s*{{{{']
        if path.endswith('/_app-env.tpl'):
            patterns.append(rf'"{NAME}"')
    elif path in ('.gitlab-ci.yml', 'docker-compose.yaml') or path.endswith(('.sh', '/Dockerfile')):
        patterns = [SHELL]
    else:
        return set()
    keys = {
        match.group('key') or match.groupdict().get('bare')
        for pattern in patterns
        for match in re.finditer(pattern, text, re.MULTILINE)
    }
    if path.endswith('/runtime-settings.contract.ts'):
        keys.update(re.findall(rf"\bbaseline:\s*exactlyTrue\('({KEY})'\)", text))
    if patterns is JS:
        for fields in re.findall(r'\b(?:const|let|var)\s*\{([^{}]+)\}\s*=\s*process\.env\b', text):
            keys.update(re.findall(rf'(?:^|,)\s*({KEY})\s*(?=[:,=]|$)', fields))
    return keys


def discover(root):
    tracked = subprocess.check_output(
        ['git', 'ls-files', '-z', '--cached', '--others', '--exclude-standard', '--',
         'frontend', 'backend', 'queue-backend', 'packages', 'chart/templates', '.gitlab-ci.yml',
         'docker-compose.yaml', 'ci'],
        cwd=root,
    )
    found = collections.defaultdict(set)
    for path in sorted(set(tracked.decode().split('\0')) - {''}):
        parts = Path(path).parts
        if parts[0] == 'ci' and (len(parts) != 2 or not path.endswith('.sh')):
            continue
        if parts[0] in ('frontend', 'backend', 'queue-backend') and not (
            len(parts) == 2 or parts[1] == 'src' or path == 'frontend/scripts/entrypoint.sh'
        ):
            continue
        if (set(parts) & {'test', 'tests', '__tests__', 'fixtures', '__fixtures__'} or
                re.search(r'\.(?:spec|test|d)\.[cm]?[jt]sx?$', path)):
            continue
        file = root / path
        if not file.is_file() or file.is_symlink() or not (
            path in ('.gitlab-ci.yml', 'docker-compose.yaml') or path.endswith(
                ('/.env.example', '/Dockerfile', '.ts', '.tsx', '.js', '.mjs', '.cjs', '.sh', '.tpl', '.yaml')
            )
        ):
            continue
        for key in keys_in(path, file.read_text(encoding='utf-8')):
            found[key].add(path)
    return dict(found)


def load_manifest(root):
    return json.loads((root / MANIFEST).read_text(encoding='utf-8'))


def validate(manifest, found, root):
    errors = []
    registered = set()
    ids = set()
    for control in manifest['controls'] + manifest['excluded']:
        id_ = control['id']
        if id_ in ids:
            errors.append(f'duplicate group: {id_}')
        ids.add(id_)
        for key in control['keys']:
            if key in registered:
                errors.append(f'duplicate key: {key}')
            registered.add(key)
        if not control['keys'] or not control.get('owner') or not control.get('decision'):
            errors.append(f'{id_}: requires keys, owner and decision')
    for control in manifest['controls']:
        id_ = control['id']
        if control.get('disposition') not in {'live', 'deploy-managed', 'retired'}:
            errors.append(f'{id_}: invalid disposition')
        for field in ('consumers', 'scope', 'default', 'unset', 'timing', 'coupling', 'risk'):
            if not control.get(field):
                errors.append(f'{id_}: missing {field}')
        consumers = set(control.get('consumers', []))
        for path in sorted(consumers):
            if not (root / path).is_file():
                errors.append(f'{id_}: missing consumer {path}')
        readers = {path for key in control['keys'] for path in found.get(key, ()) if '/src/' in path}
        for path in sorted(readers - consumers):
            errors.append(f'{id_}: unrecorded consumer {path}')
        if control.get('disposition') == 'live':
            migration = control.get('migration', {})
            coverage = migration.get('issue') and migration.get('acceptance')
            exception = migration.get('approvedBy') and migration.get('approvalReference') and migration.get('reason')
            if not (coverage or exception):
                errors.append(f'{id_}: live candidate requires migration coverage')
    for key in sorted(found.keys() - registered):
        errors.append(f'unclassified: {key} ({", ".join(sorted(found[key]))})')
    for key in sorted(registered - found.keys()):
        # Helm value paths (claimMail.mode) have no env reader; env names must still be read somewhere.
        if re.fullmatch(KEY, key):
            errors.append(f'stale: {key} is registered but no longer read')
    return errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--list', action='store_true', help='list discovered key names and source paths')
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    found = discover(root)
    if args.list:
        for key, paths in sorted(found.items()):
            print(f'{key}: {", ".join(sorted(paths))}')
        return 0
    errors = validate(load_manifest(root), found, root)
    if errors:
        print('\n'.join(errors), file=sys.stderr)
        return 1
    print(f'App settings inventory covers {len(found)} source keys.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
