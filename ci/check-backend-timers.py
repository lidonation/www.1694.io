#!/usr/bin/env python3
"""Fail when the API backend starts work that no request asked for (#815).

Every backend pod would run it, unseen by the queue dashboard and its alerts.
Recurring work belongs in queue-backend: see docs/recurring-jobs.md.
"""

import argparse
import json
from pathlib import Path
import re
import subprocess
import sys


# The only timers and start-up hooks allowed, and why each stays in the backend.
ALLOWED = {
    ('packages/runtime-config/src/runtime-config.service.ts', 'setInterval'):
        'each pod refreshes its own in-memory copy of the live settings',
    ('packages/runtime-config/src/runtime-config.service.ts', 'start-up hook'):
        'starts the settings refresh',
    ('packages/upkeep/src/handles/handle-client.ts', 'setInterval'):
        'each pod logs its own handle request counts',
    ('packages/upkeep/src/handles/handle-client.ts', 'start-up hook'):
        'starts the handle metrics log',
    ('packages/http-client/src/http-client.module.ts', 'start-up hook'):
        'sets up the HTTP client and starts no work',
}

# Only the queue backend gets these; scripts/sync-shared-packages.mjs says which.
QUEUE_ONLY = ('packages/og-kit/',)

RULES = {
    'scheduler decorator': r'@(?:Cron|Interval|Timeout)\b',
    'scheduler package':
        r'''['"](?:@nestjs/schedule|cron|croner|node-cron|node-schedule)(?:/[^'"]*)?['"]''',
    'rxjs timer': r'''\{[^}]*\b(?:interval|timer)\b[^}]*\}\s*from\s*['"]rxjs['"]''',
    # Type positions (`typeof setInterval`) start nothing.
    'setInterval': r'(?<!typeof )\bsetInterval\b',
    'start-up hook': r'\bon(?:ModuleInit|ApplicationBootstrap)\b',
}
COMMENT = re.compile(r'^[ \t]*(?:/\*.*?\*/|//.*|/?\*.*)', re.MULTILINE)


def sources(root):
    listed = subprocess.check_output(
        ['git', 'ls-files', '-z', '--cached', '--others', '--exclude-standard', '--',
         'backend/src', 'packages'],
        cwd=root, text=True,
    )
    for path in sorted(set(listed.split('\0')) - {''}):
        if (path.endswith(('.ts', '.mts', '.js', '.mjs')) and not path.startswith(QUEUE_ONLY)
                and not re.search(r'\.spec\.m?ts$', path) and (root / path).is_file()):
            yield path


def check(root):
    problems = []
    unused = set(ALLOWED)
    for path in sources(root):
        text = COMMENT.sub('', (root / path).read_text(encoding='utf-8'))
        for rule, pattern in RULES.items():
            found = [text.count('\n', 0, match.end()) + 1
                     for match in re.finditer(pattern, text, re.MULTILINE)]
            if (path, rule) in ALLOWED:
                # One listed use does not cover a second one in the same file.
                allowed, found = found[:1], found[1:]
                if allowed:
                    unused.discard((path, rule))
            problems += [f'{path}:{line}: {rule}' for line in found]
    package = json.loads((root / 'backend/package.json').read_text(encoding='utf-8'))
    for group in ('dependencies', 'devDependencies'):
        for name in package.get(group, {}):
            if re.fullmatch(RULES['scheduler package'], f"'{name}'"):
                problems.append(f'backend/package.json: scheduler package {name}')
    problems += [f'{path}: {rule} is allowed but no longer used; remove it from the list'
                 for path, rule in sorted(unused)]
    return problems


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=Path(__file__).resolve().parents[1])
    problems = check(parser.parse_args().root)
    if problems:
        print('The API backend must not run recurring or start-up work:', file=sys.stderr)
        print('\n'.join(f'  {problem}' for problem in problems), file=sys.stderr)
        print('Move it to queue-backend; docs/recurring-jobs.md says how.', file=sys.stderr)
        return 1
    print(f'Backend timers: only the {len(ALLOWED)} listed uses.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
