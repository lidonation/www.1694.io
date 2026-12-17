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
    gate = None
    gate_status = 200
    open_mrs = None
    mr_details = None
    merged = False
    drop_details = False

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
        if self.path.endswith('/projects/42'):
            self.reply(self.gate_status, self.gate)
        elif '?state=opened' in self.path:
            self.reply(200, self.open_mrs)
        elif self.drop_details:
            self.close_connection = True
        else:
            details = self.mr_details.pop(0) if len(self.mr_details) > 1 else self.mr_details[0]
            self.reply(200, details)

    def do_PUT(self):
        FakeGitLab.calls.append(('PUT', self.path, self.body(), self.headers.get('PRIVATE-TOKEN')))
        self.reply(FakeGitLab.merge_status, {'state': 'merged' if FakeGitLab.merged else 'opened'})


def methods():
    return [method for method, *_ in FakeGitLab.calls]


class BackMerge(unittest.TestCase):
    def setUp(self):
        FakeGitLab.calls = []
        FakeGitLab.existing = False
        FakeGitLab.merge_status = 200
        FakeGitLab.gate_status = 200
        FakeGitLab.merged = False
        FakeGitLab.drop_details = False
        FakeGitLab.open_mrs = [{'iid': 9, 'web_url': 'https://gitlab.test/mr/9', 'source_project_id': 42}]
        FakeGitLab.gate = {'only_allow_merge_if_pipeline_succeeds': True, 'allow_merge_on_skipped_pipeline': None}
        FakeGitLab.mr_details = [{
            'sha': 'head-sha', 'state': 'opened', 'source_project_id': 42, 'target_project_id': 42,
            'head_pipeline': {'sha': 'head-sha', 'source': 'merge_request_event', 'status': 'running'},
        }]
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

    def test_opens_and_queues_sha_pinned_auto_merge_for_the_running_mr_pipeline(self):
        result = run('backmerge', '2.0.0', cwd=ROOT, env=self.env)
        self.assertEqual(result.returncode, 0, result.stderr)
        post = FakeGitLab.calls[0]
        self.assertEqual(post[:2], ('POST', '/api/v4/projects/42/merge_requests'))
        self.assertEqual((post[2]['source_branch'], post[2]['target_branch']), ('main', 'dev'))
        self.assertIn('2.0.0', post[2]['title'])
        self.assertEqual(post[3], 'dummy-token')
        put = FakeGitLab.calls[-1]
        self.assertEqual(put[:2], ('PUT', '/api/v4/projects/42/merge_requests/7/merge'))
        self.assertEqual(put[2], {'merge_commit_message': 'chore(release): merge v2.0.0 back into dev',
                                  'auto_merge': True, 'sha': 'head-sha'})
        self.assertIn('requested auto-merge', result.stdout)

    def test_waits_for_the_mr_pipeline_to_appear(self):
        ready = {**FakeGitLab.mr_details[0], 'head_pipeline': {
            'sha': 'head-sha', 'source': 'merge_request_event', 'status': 'success',
        }}
        FakeGitLab.mr_details = [{**ready, 'head_pipeline': None}, ready]
        result = run('backmerge', '2.0.0', cwd=ROOT, env=self.env)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(methods(), ['POST', 'GET', 'GET', 'GET', 'PUT'])

    def test_reports_an_immediate_merge_when_the_pipeline_already_passed(self):
        FakeGitLab.merged = True
        result = run('backmerge', '2.0.0', cwd=ROOT, env=self.env)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('merged back-merge https://gitlab.test/mr/7', result.stdout)
        self.assertNotIn('requested auto-merge', result.stdout)

    def test_refuses_missing_failed_skipped_or_non_authoritative_pipelines(self):
        mr = FakeGitLab.mr_details[0]
        pipeline = mr['head_pipeline']
        for rejected in [None, {**pipeline, 'status': 'failed'}, {**pipeline, 'status': 'skipped'},
                         {**pipeline, 'status': 'canceled'},
                         {**pipeline, 'source': 'push', 'status': 'success'},
                         {**pipeline, 'sha': 'stale-sha', 'status': 'success'}]:
            with self.subTest(pipeline=rejected):
                FakeGitLab.calls = []
                FakeGitLab.mr_details = [{**mr, 'head_pipeline': rejected}]
                result = run('backmerge', '2.0.0', cwd=ROOT, env=self.env)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertIn('https://gitlab.test/mr/7', result.stderr)
                self.assertNotIn('PUT', methods())

    def test_does_not_auto_merge_without_strict_project_settings(self):
        for gate in [{'only_allow_merge_if_pipeline_succeeds': False},
                     {'only_allow_merge_if_pipeline_succeeds': True, 'allow_merge_on_skipped_pipeline': True}]:
            with self.subTest(gate=gate):
                FakeGitLab.calls = []
                FakeGitLab.gate = gate
                result = run('backmerge', '2.0.0', cwd=ROOT, env=self.env)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertIn('https://gitlab.test/mr/7', result.stderr)
                self.assertNotIn('PUT', methods())

    def test_leaves_the_mr_open_when_merge_settings_cannot_be_read(self):
        FakeGitLab.gate_status = 403
        result = run('backmerge', '2.0.0', cwd=ROOT, env=self.env)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('could not read merge settings (HTTP 403)', result.stderr)
        self.assertNotIn('PUT', methods())

    def test_connection_errors_while_waiting_leave_the_mr_open(self):
        FakeGitLab.drop_details = True
        result = run('backmerge', '2.0.0', cwd=ROOT, env=self.env)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertNotIn('Traceback', result.stderr)
        self.assertIn('could not reach GitLab', result.stderr)
        self.assertIn('https://gitlab.test/mr/7', result.stderr)
        self.assertNotIn('PUT', methods())

    def test_stops_if_the_mr_head_changes_while_waiting(self):
        mr = FakeGitLab.mr_details[0]
        FakeGitLab.mr_details = [{**mr, 'head_pipeline': None}, {
            **mr, 'sha': 'new-sha', 'head_pipeline': {**mr['head_pipeline'], 'sha': 'new-sha'},
        }]
        result = run('backmerge', '2.0.0', cwd=ROOT, env=self.env)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('merge request head changed', result.stderr)
        self.assertNotIn('PUT', methods())

    def test_does_not_auto_merge_an_mr_from_a_different_project(self):
        FakeGitLab.mr_details[0]['source_project_id'] = 999
        result = run('backmerge', '2.0.0', cwd=ROOT, env=self.env)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('not an open same-project merge request', result.stderr)
        self.assertNotIn('PUT', methods())

    def test_reuses_the_open_merge_request(self):
        FakeGitLab.existing = True
        result = run('backmerge', '2.0.0', cwd=ROOT, env=self.env)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(FakeGitLab.calls[-1][1], '/api/v4/projects/42/merge_requests/9/merge')

    def test_reuse_skips_fork_merge_requests(self):
        FakeGitLab.existing = True
        FakeGitLab.open_mrs = [{'iid': 3, 'web_url': 'https://gitlab.test/mr/3', 'source_project_id': 999},
                               *FakeGitLab.open_mrs]
        result = run('backmerge', '2.0.0', cwd=ROOT, env=self.env)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(FakeGitLab.calls[-1][1], '/api/v4/projects/42/merge_requests/9/merge')

    def test_reuse_fails_when_only_a_fork_merge_request_is_open(self):
        FakeGitLab.existing = True
        FakeGitLab.open_mrs = [{'iid': 3, 'web_url': 'https://gitlab.test/mr/3', 'source_project_id': 999}]
        result = run('backmerge', '2.0.0', cwd=ROOT, env=self.env)
        self.assertEqual(result.returncode, 1)
        self.assertIn('could not find an open same-project main -> dev merge request', result.stderr)
        self.assertNotIn('PUT', methods())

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
