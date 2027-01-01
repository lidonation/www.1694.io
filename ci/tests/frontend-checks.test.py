#!/usr/bin/env python3
"""Offline contract for the frontend quality job; no network or real installs."""
from pathlib import Path
import json
import re
import subprocess
import tempfile
import unittest

import yaml

ROOT = Path(__file__).resolve().parents[2]


class Loader(yaml.SafeLoader):
    pass


Loader.add_constructor('!reference', lambda loader, node: loader.construct_sequence(node))


class FrontendChecks(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.config = yaml.load((ROOT / '.gitlab-ci.yml').read_text(), Loader=Loader)
        cls.job = cls.config.get('test_frontend', {})
        cls.unit = cls.config.get('test_frontend_unit', {})
        cls.manifest = json.loads((ROOT / 'frontend/package.json').read_text())

    def test_required_automatic_isolated_job(self):
        self.assertEqual(self.job.get('stage'), 'test')
        self.assertIs(self.job.get('allow_failure'), False)
        self.assertEqual(self.job.get('timeout'), '20m')
        for key in ('services', 'before_script', 'needs', 'dependencies'):
            self.assertEqual(self.job.get(key), [], key)
        for key in ('extends', 'only', 'except', 'when', 'retry'):
            self.assertNotIn(key, self.job)

    def test_unit_job_shares_the_static_job_toolchain_and_triggers(self):
        for key in ('stage', 'image', 'services', 'needs', 'dependencies',
                    'allow_failure', 'timeout', 'rules'):
            self.assertEqual(self.unit.get(key), self.job.get(key), key)
        shared = {k: v for k, v in self.job['variables'].items() if k != 'GIT_STRATEGY'}
        self.assertEqual(self.unit.get('variables'), {
            **shared,
            'KUBERNETES_CPU_REQUEST': '3',
            'KUBERNETES_MEMORY_REQUEST': '4Gi',
        })
        self.assertEqual(self.unit.get('script'),
                         self.job['script'][:2] + ['pnpm --dir frontend test --maxWorkers=2 --shard="${CI_NODE_INDEX:?}/${CI_NODE_TOTAL:?}"'])
        self.assertEqual(self.unit.get('parallel'), 3)

    def test_unit_checkout_fetches_dev_only_when_used_as_the_catalog_base(self):
        setup, = self.unit['before_script']
        cases = (
            ({'CI_COMMIT_BEFORE_SHA': '0' * 40}, True),
            ({}, True),
            ({'CI_COMMIT_BEFORE_SHA': 'b' * 40}, False),
            ({'CI_MERGE_REQUEST_DIFF_BASE_SHA': 'a' * 40}, False),
            ({'CATALOG_BASE_REF': 'refs/heads/specific'}, False),
            ({'CI_COMMIT_BRANCH': 'dev'}, False),
            ({'CI_COMMIT_BRANCH': 'main'}, False),
        )
        with tempfile.TemporaryDirectory() as tmp:
            work = Path(tmp)
            git = work / 'git'
            git.write_text('#!/bin/sh\nprintf "%s\\n" "$*"\n')
            git.chmod(0o700)
            for variables, fetch in cases:
                with self.subTest(variables=variables):
                    result = subprocess.run(
                        ['sh', '-eu', '-c', setup], check=True,
                        cwd=work, text=True, capture_output=True,
                        env={'PATH': f'{work}:/usr/bin:/bin',
                             'CI_COMMIT_BRANCH': 'fix/translation',
                             'CI_DEFAULT_BRANCH': 'main', **variables},
                    )
                    self.assertEqual(result.stdout.strip(), (
                        'fetch --no-tags origin +refs/heads/dev:refs/remotes/origin/dev'
                        if fetch else ''
                    ))

    def test_uses_shared_pipeline_test_rules(self):
        self.assertEqual(self.job['rules'], self.config['test_deploy_config']['rules'])

    def test_node_and_package_manager_match_manifest(self):
        node = re.fullmatch(r'>=(\d+\.\d+\.\d+) <\d+', self.manifest['engines']['node']).group(1)
        pnpm = self.manifest['packageManager'].split('+')[0]
        self.assertEqual(self.job.get('image'), f'node:{node}-bookworm')
        self.assertEqual(self.job.get('script', [None])[0], f'npm install -g {pnpm}')

    def test_frozen_install_then_all_checks_without_softening(self):
        pnpm = self.manifest['packageManager'].split('+')[0]
        self.assertEqual(self.job.get('variables', {}).get('CYPRESS_INSTALL_BINARY'), '0')
        # The unit job's catalog debt guards read the merge base from full Git history.
        self.assertEqual(self.unit.get('variables', {}).get('GIT_DEPTH'), '0')
        self.assertEqual(self.job.get('script'), [
            f'npm install -g {pnpm}',
            'pnpm --dir frontend install --frozen-lockfile --store-dir "$CI_PROJECT_DIR/.pnpm-store"',
            'pnpm --dir frontend format',
            'pnpm --dir frontend lint',
            'pnpm --dir frontend typecheck',
            'pnpm --dir frontend test:notification-bundle',
            'pnpm --dir frontend test:agent-tools-bundle',
            'pnpm --dir frontend test:entity-network-bundle',
        ])
        self.assertEqual(self.manifest['scripts']['lint'], 'eslint .')
        self.assertEqual(self.manifest['scripts']['typecheck'],
                         # More than Node's default 2 GB heap, which the type check outgrew.
                         'NODE_OPTIONS=--max-old-space-size=6144 tsc --noEmit '
                         '&& NODE_OPTIONS=--max-old-space-size=6144 tsc --project cypress/tsconfig.json --noEmit')
        self.assertEqual(self.manifest['scripts']['test'], 'vitest run')

    def test_static_job_starts_from_a_clean_checkout_without_restoring_cache(self):
        self.assertEqual(self.job.get('variables', {}).get('GIT_STRATEGY'), 'clone')
        self.assertEqual(self.job.get('cache'), [])

    def test_unit_job_retains_store_cache_keyed_on_lockfile_and_approvals(self):
        self.assertNotIn('GIT_STRATEGY', self.unit['variables'])
        self.assertEqual(self.unit.get('cache'), {
            'key': {'prefix': 'frontend-node26-pnpm12', 'files': [
                'frontend/pnpm-lock.yaml', 'frontend/pnpm-workspace.yaml']},
            'paths': ['.pnpm-store/'],
        })

    def test_guard_runs_in_existing_offline_job(self):
        self.assertIn('python3 ci/tests/frontend-checks.test.py',
                      self.config['test_shared_gateway']['script'])

    def test_documented_entrypoints_match_the_job(self):
        readme = (ROOT / 'frontend/README.md').read_text()
        for command in self.job['script'][2:] + self.unit['script'][2:]:
            self.assertIn(command, readme)
        for path in ('frontend/README.md', 'CONTRIBUTING.md', 'CHANGELOG.md',
                     'docs/roadmap.md', 'docs/specs/frontend-ci-checks.md'):
            with self.subTest(path=path):
                text = (ROOT / path).read_text()
                self.assertIn('test_frontend', text)
                self.assertIn('dev', text)

    def test_script_propagates_each_failure_without_running_later_checks(self):
        script = self.job.get('script', [])
        expected = ['npm', 'install', 'format', 'lint', 'typecheck',
                    'test:notification-bundle', 'test:agent-tools-bundle',
                    'test:entity-network-bundle']
        self.assertEqual(len(script), len(expected))
        with tempfile.TemporaryDirectory() as tmp:
            work = Path(tmp)
            stub = '''#!/bin/sh
case "${0##*/}" in npm) step=npm;; *) step=$3;; esac
printf '%s\\n' "$step" >> "$COMMAND_LOG"
if [ "$step" = "$FAIL_STEP" ]; then exit 42; fi
'''
            for name in ('npm', 'pnpm'):
                path = work / name
                path.write_text(stub)
                path.chmod(0o700)
            for failure in [None, *expected]:
                with self.subTest(failure=failure):
                    log = work / 'commands'
                    log.unlink(missing_ok=True)
                    env = {'PATH': f'{work}:/usr/bin:/bin',
                           'CI_PROJECT_DIR': str(work), 'COMMAND_LOG': str(log),
                           'FAIL_STEP': failure or ''}
                    result = subprocess.run(['sh', '-e'], input='\n'.join(script),
                                            env=env, cwd=work, text=True,
                                            capture_output=True, timeout=10)
                    self.assertEqual(result.returncode, 42 if failure else 0, result.stderr)
                    count = expected.index(failure) + 1 if failure else len(expected)
                    self.assertEqual(log.read_text().splitlines(), expected[:count])


if __name__ == '__main__':
    unittest.main()
