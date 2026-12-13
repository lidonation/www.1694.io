#!/usr/bin/env python3
"""Offline checks for the semantic-release job (docs/specs/semver-release.md)."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
import os
import shutil
import subprocess
import tempfile
import threading
import unittest

import yaml

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / 'ci' / 'release.py'
PACKAGES = ('backend', 'frontend', 'queue-backend')
CHANGELOG = """# 1694.io Changelog

Intro.

## [UNRELEASED]

### Added

- Something new.

## [v1.0.0](https://github.com/lidonation/www.1694.io/releases/tag/v1.0.0) 2026-08-14

- First.
"""


class Loader(yaml.SafeLoader):
    pass


Loader.add_constructor('!reference', lambda loader, node: loader.construct_sequence(node))


def run(*args, cwd, env=None):
    return subprocess.run(
        ['python3', str(SCRIPT), *args], cwd=cwd, capture_output=True, text=True,
        env={**os.environ, **(env or {})}, timeout=60,
    )


class Workspace(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.dir)
        (self.dir / 'CHANGELOG.md').write_text(CHANGELOG)
        for name in PACKAGES:
            (self.dir / name).mkdir()
            (self.dir / name / 'package.json').write_text(
                '{\n  "name": "%s",\n  "version": "1.0.0",\n  "dependencies": {\n    "x": "1.0.0"\n  }\n}\n' % name
            )


class Prepare(Workspace):
    def test_dates_the_unreleased_section_and_opens_a_new_one(self):
        result = run('prepare', '2.0.0', '--date', '2026-12-12', cwd=self.dir)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn(
            '## [UNRELEASED]\n\n'
            '## [v2.0.0](https://github.com/lidonation/www.1694.io/releases/tag/v2.0.0) 2026-12-12\n\n'
            '### Added\n\n- Something new.\n\n## [v1.0.0]',
            (self.dir / 'CHANGELOG.md').read_text(),
        )

    def test_replaces_a_versioned_unreleased_heading(self):
        path = self.dir / 'CHANGELOG.md'
        path.write_text(CHANGELOG.replace('## [UNRELEASED]', '## [UNRELEASED] — 2.0.0'))
        self.assertEqual(run('prepare', '2.0.0', '--date', '2026-12-12', cwd=self.dir).returncode, 0)
        text = path.read_text()
        self.assertNotIn('— 2.0.0', text)
        self.assertEqual(text.count('## [UNRELEASED]\n'), 1)

    def test_bumps_only_the_package_versions(self):
        self.assertEqual(run('prepare', '2.0.0', '--date', '2026-12-12', cwd=self.dir).returncode, 0)
        for name in PACKAGES:
            self.assertEqual(
                (self.dir / name / 'package.json').read_text(),
                '{\n  "name": "%s",\n  "version": "2.0.0",\n  "dependencies": {\n    "x": "1.0.0"\n  }\n}\n' % name,
            )


class Verify(Workspace):
    def test_passes_with_an_unreleased_heading(self):
        self.assertEqual(run('verify', cwd=self.dir).returncode, 0)

    def test_refuses_a_release_without_an_unreleased_heading(self):
        (self.dir / 'CHANGELOG.md').write_text(CHANGELOG.replace('## [UNRELEASED]\n', ''))
        result = run('verify', cwd=self.dir)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('UNRELEASED', result.stderr)


class FakeGitLab(BaseHTTPRequestHandler):
    calls = []
    existing = False
    merge_status = 200

    def log_message(self, *args):
        pass

    def reply(self, status, body):
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def body(self):
        length = int(self.headers.get('Content-Length') or 0)
        return json.loads(self.rfile.read(length) or b'{}')

    def do_POST(self):
        FakeGitLab.calls.append(('POST', self.path, self.body(), self.headers.get('PRIVATE-TOKEN')))
        if FakeGitLab.existing:
            self.reply(409, {'message': ['Another open merge request already exists']})
        else:
            self.reply(201, {'iid': 7, 'web_url': 'https://gitlab.test/mr/7'})

    def do_GET(self):
        FakeGitLab.calls.append(('GET', self.path, None, self.headers.get('PRIVATE-TOKEN')))
        self.reply(200, [{'iid': 9, 'web_url': 'https://gitlab.test/mr/9'}])

    def do_PUT(self):
        FakeGitLab.calls.append(('PUT', self.path, self.body(), self.headers.get('PRIVATE-TOKEN')))
        self.reply(FakeGitLab.merge_status, {'message': 'ok'})


class BackMerge(unittest.TestCase):
    def setUp(self):
        FakeGitLab.calls = []
        FakeGitLab.existing = False
        FakeGitLab.merge_status = 200
        self.server = ThreadingHTTPServer(('127.0.0.1', 0), FakeGitLab)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        self.env = {
            'CI_API_V4_URL': f'http://127.0.0.1:{self.server.server_port}/api/v4',
            'CI_PROJECT_ID': '42',
            'GITLAB_TOKEN': 'dummy-token',
            'RELEASE_BACKMERGE_RETRY_SECONDS': '0',
        }

    def test_opens_and_merges_main_to_dev_without_waiting_for_ci(self):
        result = run('backmerge', '2.0.0', cwd=ROOT, env=self.env)
        self.assertEqual(result.returncode, 0, result.stderr)
        post = FakeGitLab.calls[0]
        self.assertEqual(post[:2], ('POST', '/api/v4/projects/42/merge_requests'))
        self.assertEqual((post[2]['source_branch'], post[2]['target_branch']), ('main', 'dev'))
        self.assertIn('2.0.0', post[2]['title'])
        self.assertEqual(post[3], 'dummy-token')
        put = FakeGitLab.calls[-1]
        self.assertEqual(put[:2], ('PUT', '/api/v4/projects/42/merge_requests/7/merge'))
        self.assertEqual(put[2], {'merge_commit_message': 'chore(release): merge v2.0.0 back into dev'})

    def test_reuses_the_open_merge_request(self):
        FakeGitLab.existing = True
        result = run('backmerge', '2.0.0', cwd=ROOT, env=self.env)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(FakeGitLab.calls[-1][1], '/api/v4/projects/42/merge_requests/9/merge')

    def test_warns_and_leaves_the_merge_request_open_when_merge_fails(self):
        FakeGitLab.merge_status = 405
        result = run('backmerge', '2.0.0', cwd=ROOT, env=self.env)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('https://gitlab.test/mr/7', result.stderr)

    def test_requires_a_token(self):
        result = run('backmerge', '2.0.0', cwd=ROOT, env={**self.env, 'GITLAB_TOKEN': ''})
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('GITLAB_TOKEN', result.stderr)
        self.assertEqual(FakeGitLab.calls, [])


class Config(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.ci = yaml.load((ROOT / '.gitlab-ci.yml').read_text(), Loader=Loader)
        cls.job = cls.ci['release']
        cls.rc = json.loads((ROOT / '.releaserc.json').read_text())
        cls.plugins = {p[0] if isinstance(p, list) else p: (p[1] if isinstance(p, list) else {}) for p in cls.rc['plugins']}

    def test_job_runs_only_for_main_pushes_and_never_for_release_commits(self):
        rules = self.job['rules']
        self.assertEqual(rules[0], {'if': '$CI_COMMIT_MESSAGE =~ /^chore\\(release\\): /', 'when': 'never'})
        self.assertEqual(rules[1], {'if': '$CI_PIPELINE_SOURCE == "push" && $CI_COMMIT_BRANCH == "main"'})
        self.assertEqual(len(rules), 2)
        self.assertEqual(self.rc['branches'], ['main'])

    def test_job_is_uninterruptible_with_full_history(self):
        self.assertIs(self.job['interruptible'], False)
        self.assertEqual(self.job['variables']['GIT_DEPTH'], '0')
        self.assertEqual(self.job['needs'], [])
        self.assertEqual(self.job['services'], [])

    def test_job_uses_the_shared_node_image_and_frozen_lockfile(self):
        self.assertEqual(self.job['image'], self.ci['test_cardano_quota']['image'])
        script = '\n'.join(self.job['script'])
        self.assertIn('--frozen-lockfile', script)
        self.assertIn('GITLAB_TOKEN', script)
        self.assertTrue((ROOT / 'ci' / 'release' / 'pnpm-lock.yaml').is_file())

    def test_tooling_is_pinned_exactly_with_the_repository_pnpm(self):
        package = json.loads((ROOT / 'ci' / 'release' / 'package.json').read_text())
        frontend = json.loads((ROOT / 'frontend' / 'package.json').read_text())
        self.assertEqual(package['packageManager'], frontend['packageManager'])
        for name, version in package['dependencies'].items():
            self.assertRegex(version, r'^\d+\.\d+\.\d+$', name)
        for plugin in self.plugins:
            self.assertIn(plugin, package['dependencies'])

    def test_conventional_commits_decide_the_version(self):
        for name in ('@semantic-release/commit-analyzer', '@semantic-release/release-notes-generator'):
            self.assertEqual(self.plugins[name]['preset'], 'conventionalcommits')

    def test_release_commit_carries_changelog_and_versions_and_runs_ci(self):
        git = self.plugins['@semantic-release/git']
        self.assertEqual(
            sorted(git['assets']),
            sorted(['CHANGELOG.md', *(f'{name}/package.json' for name in PACKAGES)]),
        )
        # Release notes quote commit subjects, and one "[skip ci]" among them
        # makes GitLab skip the release commit's pipelines (v2.0.0).
        self.assertEqual(git['message'], 'chore(release): ${nextRelease.version}')
        exec_ = self.plugins['@semantic-release/exec']
        self.assertEqual(exec_['verifyReleaseCmd'], 'python3 ci/release.py verify')
        self.assertEqual(exec_['prepareCmd'], 'python3 ci/release.py prepare ${nextRelease.version}')
        self.assertEqual(exec_['successCmd'], 'python3 ci/release.py backmerge ${nextRelease.version}')
        names = list(self.plugins)
        self.assertLess(names.index('@semantic-release/exec'), names.index('@semantic-release/git'))
        self.assertLess(names.index('@semantic-release/git'), names.index('@semantic-release/gitlab'))

    def test_offline_checks_run_this_suite(self):
        scripts = '\n'.join(
            line for job in self.ci.values() if isinstance(job, dict)
            for line in job.get('script', []) if isinstance(line, str)
        )
        self.assertIn('python3 ci/tests/release.test.py', scripts)


if __name__ == '__main__':
    unittest.main()
