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

    project_id = int(os.environ['CI_PROJECT_ID'])
    # Keep production builds on main, not on the MR's source ref. Never
    # substitute an arbitrary branch tip for this pipeline's release commit.
    branch = f'release-sync-v{version}'
    release = api('GET', '/repository/branches/main')['commit']
    if (release['title'] != f'chore(release): {version}'
            or release['parent_ids'] != [os.environ['CI_COMMIT_SHA']]):
        fail('main no longer points at this release')
    sha = release['id']
    try:
        api('POST', '/repository/branches', {'branch': branch, 'ref': sha})
    except HTTPError as error:
        if error.code not in (400, 409) or api('GET', f'/repository/branches/{branch}')['commit']['id'] != sha:
            fail('could not create the release snapshot at the expected SHA')
    try:
        mr = api('POST', '/merge_requests', {
            'source_branch': branch,
            'target_branch': 'dev',
            'title': f'chore(release): merge v{version} back into dev',
            'description': f'Brings the v{version} release commit from `main` into `dev`.',
            'remove_source_branch': True,
            'squash': False,
        })
    except HTTPError as error:
        if error.code != 409:
            fail(f'could not open the main -> dev merge request: HTTP {error.code}')
        query = urlencode({'state': 'opened', 'source_branch': branch, 'target_branch': 'dev'})
        mr = next((item for item in api('GET', f'/merge_requests?{query}')
                   if item['source_project_id'] == project_id), None)
        if mr is None:
            fail('could not find an open same-project main -> dev merge request')

    path = f"/merge_requests/{mr['iid']}"
    url = mr['web_url']
    # GitLab creates the MR pipeline asynchronously. Request auto-merge as
    # soon as it exists, regardless of the project-wide pipeline policy.
    delay = float(os.environ.get('RELEASE_BACKMERGE_RETRY_SECONDS', '3'))
    reason = 'no current merge request pipeline'
    attempts = 18
    for attempt in range(attempts):
        try:
            current = api('GET', path)
            if (current['state'] != 'opened' or current['source_project_id'] != project_id
                    or current['target_project_id'] != project_id
                    or current['source_branch'] != branch or current['target_branch'] != 'dev'):
                reason = 'not an open same-project merge request'
                break
            if current.get('sha') and current['sha'] != sha:
                reason = 'merge request head changed'
                break
            pipeline = current.get('head_pipeline') or {}
            if current.get('sha') == sha and pipeline.get('sha') == sha and pipeline.get('source') == 'merge_request_event':
                status = pipeline.get('status')
                if status not in {'created', 'preparing', 'pending', 'running', 'waiting_for_resource', 'success'}:
                    reason = f'merge request pipeline status is {status}'
                    break
                merged = api('PUT', f'{path}/merge', {
                    'merge_commit_message': f'chore(release): merge v{version} back into dev',
                    'auto_merge': True,
                    'sha': sha,
                })
                # A pipeline that already passed merges immediately.
                if merged.get('state') == 'merged':
                    print(f'release: merged back-merge {url}')
                else:
                    print(f'release: requested auto-merge for {url}')
                return
        except HTTPError as error:
            reason = f'GitLab returned HTTP {error.code}'
        except OSError as error:
            # Timeouts and dropped connections: the release is already tagged, so warn.
            reason = f'could not reach GitLab ({error})'
        if attempt + 1 < attempts:
            time.sleep(delay)
    print(f'release: {reason}; no auto-merge requested: {url}', file=sys.stderr)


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
