#!/usr/bin/env python3
"""semantic-release hooks: changelog/version preparation and the main -> dev back-merge.

See docs/specs/semver-release.md.
"""
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen
import argparse
import json
import os
import re
import sys
import time

PACKAGES = ('backend', 'frontend', 'queue-backend')
UNRELEASED = re.compile(r'^## \[UNRELEASED\].*$', re.MULTILINE)
VERSION = re.compile(r'^(\s*"version"\s*:\s*")[^"]*(")', re.MULTILINE)
RELEASE_URL = 'https://github.com/lidonation/www.1694.io/releases/tag/v{version}'


def fail(message):
    print(f'release: {message}', file=sys.stderr)
    sys.exit(1)


def verify(root):
    if not UNRELEASED.search((root / 'CHANGELOG.md').read_text()):
        fail('CHANGELOG.md has no "## [UNRELEASED]" heading to release')


def prepare(root, version, date):
    changelog = root / 'CHANGELOG.md'
    heading = f'## [UNRELEASED]\n\n## [v{version}]({RELEASE_URL.format(version=version)}) {date}'
    text, count = UNRELEASED.subn(lambda _: heading, changelog.read_text(), count=1)
    if not count:
        fail('CHANGELOG.md has no "## [UNRELEASED]" heading to release')
    changelog.write_text(text)

    for name in PACKAGES:
        path = root / name / 'package.json'
        text, count = VERSION.subn(rf'\g<1>{version}\g<2>', path.read_text(), count=1)
        if not count:
            fail(f'{path} has no version field')
        path.write_text(text)


def api(method, path, body=None):
    request = Request(
        f"{os.environ['CI_API_V4_URL']}/projects/{os.environ['CI_PROJECT_ID']}{path}",
        method=method,
        data=json.dumps(body).encode() if body is not None else None,
        headers={'PRIVATE-TOKEN': os.environ['GITLAB_TOKEN'], 'Content-Type': 'application/json'},
    )
    with urlopen(request, timeout=30) as response:
        return json.load(response)


def backmerge(version):
    if not os.environ.get('GITLAB_TOKEN'):
        fail('GITLAB_TOKEN is not set: add a Maintainer project access token with api and write_repository scopes')

    try:
        mr = api('POST', '/merge_requests', {
            'source_branch': 'main',
            'target_branch': 'dev',
            'title': f'chore(release): merge v{version} back into dev',
            'description': f'Brings the v{version} release commit from `main` into `dev`.',
            'remove_source_branch': False,
        })
    except HTTPError as error:
        if error.code != 409:
            fail(f'could not open the main -> dev merge request: HTTP {error.code}')
        query = urlencode({'state': 'opened', 'source_branch': 'main', 'target_branch': 'dev'})
        mr = api('GET', f'/merge_requests?{query}')[0]

    # GitLab may need time to calculate mergeability after creating the MR.
    delay = float(os.environ.get('RELEASE_BACKMERGE_RETRY_SECONDS', '10'))
    for attempt in range(6):
        try:
            api('PUT', f"/merge_requests/{mr['iid']}/merge", {
                'merge_commit_message': f'chore(release): merge v{version} back into dev',
            })
            print(f"release: merged back-merge {mr['web_url']}")
            return
        except HTTPError:
            if attempt < 5:
                time.sleep(delay)
    print(f"release: could not merge; merge {mr['web_url']} by hand", file=sys.stderr)


def main():
    parser = argparse.ArgumentParser()
    commands = parser.add_subparsers(dest='command', required=True)
    commands.add_parser('verify')
    prep = commands.add_parser('prepare')
    prep.add_argument('version')
    prep.add_argument('--date', default=datetime.now(timezone.utc).date().isoformat())
    back = commands.add_parser('backmerge')
    back.add_argument('version')
    args = parser.parse_args()

    root = Path.cwd()
    if args.command == 'verify':
        verify(root)
    elif args.command == 'prepare':
        prepare(root, args.version, args.date)
    else:
        backmerge(args.version)


if __name__ == '__main__':
    main()
