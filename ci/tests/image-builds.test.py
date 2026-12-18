#!/usr/bin/env python3
"""Offline image-build boundaries; all credentials and Docker commands are dummy."""
from pathlib import Path
import json
import re
import shutil
import subprocess
import tempfile
import unittest

import yaml

ROOT = Path(__file__).resolve().parents[2]


class Loader(yaml.SafeLoader):
    pass


Loader.add_constructor('!reference', lambda loader, node: loader.construct_sequence(node))


class ImageBuilds(unittest.TestCase):
    def test_node_images_and_ci_match_package_runtime_contracts(self):
        versions = set()
        for component in ('frontend', 'backend', 'queue-backend'):
            manifest = json.loads((ROOT / component / 'package.json').read_text())
            match = re.match(r'>=(\d+\.\d+\.\d+) <(\d+)$', manifest['engines']['node'])
            self.assertIsNotNone(match, component)
            if component != 'frontend':
                self.assertEqual(manifest['scripts']['start:prod'], 'node dist/src/main.js')
            version = match.group(1)
            versions.add(version)
            self.assertEqual(int(match.group(2)), int(version.split('.')[0]) + 1)
            self.assertIn(f'FROM node:{version}-alpine AS base', (ROOT / component / 'Dockerfile').read_text())
        self.assertEqual(len(versions), 1)
        config = yaml.load((ROOT / '.gitlab-ci.yml').read_text(), Loader=Loader)
        self.assertEqual(config['test_cardano_quota']['image'], f'node:{versions.pop()}-bookworm')

    def test_images_and_ci_install_the_pinned_pnpm_with_frozen_lockfiles(self):
        pins = set()
        for component in ('frontend', 'backend', 'queue-backend'):
            manifest = json.loads((ROOT / component / 'package.json').read_text())
            match = re.fullmatch(r'pnpm@(\d+\.\d+\.\d+)\+sha512\.[0-9a-f]{128}', manifest['packageManager'])
            self.assertIsNotNone(match, component)
            version = match.group(1)
            pins.add(version)
            self.assertTrue((ROOT / component / 'pnpm-lock.yaml').is_file(), component)
            self.assertFalse((ROOT / component / 'yarn.lock').exists(), component)
            for dockerfile in ('Dockerfile', 'Dockerfile.dev'):
                text = (ROOT / component / dockerfile).read_text()
                with self.subTest(component=component, dockerfile=dockerfile):
                    self.assertEqual(re.findall(r'npm install -g pnpm@(\S+)', text), [version])
                    self.assertIn('pnpm install --frozen-lockfile', text)
                    self.assertIn('pnpm-workspace.yaml', text)
                    self.assertNotRegex(text, r'\byarn\b|corepack')
        self.assertEqual(len(pins), 1)
        config = yaml.load((ROOT / '.gitlab-ci.yml').read_text(), Loader=Loader)
        script = '\n'.join(config['test_cardano_quota']['script'])
        self.assertIn(f'npm install -g pnpm@{pins.pop()}', script)
        self.assertNotRegex(script, r'\byarn\b')

    def test_backend_builds_without_runtime_file_variables(self):
        config = yaml.load((ROOT / '.gitlab-ci.yml').read_text(), Loader=Loader)
        for job, component in [('build_backend', 'backend'), ('build_queue_backend', 'queue-backend')]:
            with self.subTest(job=job), tempfile.TemporaryDirectory() as tmp:
                work = Path(tmp)
                for directory in ('backend', 'queue-backend', 'frontend', 'chart', 'ci', 'bin'):
                    (work / directory).mkdir()
                shutil.copy(ROOT / 'ci/prepare-cardano-env.sh', work / 'ci')
                docker = work / 'bin/docker'
                docker.write_text('#!/bin/sh\nprintf "%s\\n" "$*" >> "$DOCKER_LOG"\n')
                docker.chmod(0o700)
                env = {
                    'PATH': f'{work / "bin"}:/usr/bin:/bin',
                    'DOCKER_LOG': str(work / 'docker.log'),
                    'CI_REGISTRY': 'registry.example.test',
                    'CI_REGISTRY_USER': 'test-user',
                    'CI_REGISTRY_PASSWORD': 'dummy-not-a-secret',
                    'CI_APPLICATION_REPOSITORY': 'registry.example.test/app',
                    'CI_APPLICATION_TAG': 'test-build',
                }
                script = '\n'.join(config[job]['script'])
                result = subprocess.run(['sh', '-e'], input=script, cwd=work, env=env, capture_output=True, text=True, timeout=15)
                self.assertEqual(result.returncode, 0, result.stderr)
                commands = (work / 'docker.log').read_text().splitlines()
                self.assertTrue(any(command.startswith('build ') and f'-f {component}/Dockerfile ' in command for command in commands), commands)
                self.assertTrue(any(command.startswith('push ') for command in commands), commands)
                self.assertNotIn('$ENV_FILE', script)
                self.assertNotIn('$GLOBAL_ENV_FILE', script)
                self.assertEqual(list(work.glob('*/.env*')), [])
                self.assertEqual(list((work / 'chart').glob('*_env')), [])

    def test_runtime_files_are_excluded_from_docker_context(self):
        ignore = ROOT / '.dockerignore'
        self.assertTrue(ignore.is_file(), 'Root-context Docker builds need runtime-file exclusions')
        patterns = {line.strip() for line in ignore.read_text().splitlines() if line.strip() and not line.startswith('#')}
        for component in ('backend', 'queue-backend'):
            self.assertIn(f'{component}/.env', patterns)
            self.assertIn(f'{component}/.env.*', patterns)
        self.assertIn('chart/*_env', patterns)

    def test_frontend_image_skips_only_the_unused_cypress_binary(self):
        stages = re.split(r'(?im)^FROM\s+', (ROOT / 'frontend/Dockerfile').read_text())[1:]
        dependencies = next(stage for stage in stages if re.match(r'pnpm\s+as\s+dependencies\b', stage, re.I))
        self.assertRegex(dependencies, r'(?m)^ENV CYPRESS_INSTALL_BINARY=0\s*$')
        self.assertLess(dependencies.index('CYPRESS_INSTALL_BINARY'), dependencies.index('pnpm install'))
        self.assertIn('--frozen-lockfile', dependencies)
        self.assertNotIn('--ignore-scripts', dependencies)
        for stage in stages:
            if stage != dependencies:
                self.assertNotIn('CYPRESS_INSTALL_BINARY', stage)

    def test_frontend_build_keeps_public_placeholder_template(self):
        config = yaml.load((ROOT / '.gitlab-ci.yml').read_text(), Loader=Loader)
        script = '\n'.join(config['build_frontend']['script'])
        self.assertIn('$ENV_FILE_NEXT_PUBLIC_TEMPLATE', script)
        self.assertNotIn('$ENV_FILE_FRONTEND', script)
        prepare = script[script.index('cat $ENV_FILE_NEXT_PUBLIC_TEMPLATE'):script.index('docker login')]
        key = 'NEXT_PUBLIC_TRANSACTION_ATTRIBUTION_MAINNET'
        for template in ('NEXT_PUBLIC_NETWORK_ID=__NEXT_PUBLIC_NETWORK_ID__', f'{key}=__{key}__\n'):
            with self.subTest(template=template), tempfile.TemporaryDirectory() as tmp:
                (Path(tmp) / 'frontend').mkdir()
                (Path(tmp) / 'template').write_text(template)
                result = subprocess.run(['sh', '-ec', prepare], cwd=tmp, capture_output=True, text=True,
                                        env={'PATH': '/usr/bin:/bin', 'ENV_FILE_NEXT_PUBLIC_TEMPLATE': 'template'})
                self.assertEqual(result.returncode, 0, result.stderr)
                lines = (Path(tmp) / 'frontend/.env.production').read_text().splitlines()
                self.assertEqual([line for line in lines if line.startswith(key)], [f'{key}=__{key}__'])
                self.assertEqual(lines[0], template.strip())
        self.assertEqual(config['app-preview']['environment']['name'], 'preview')
        self.assertEqual(config['production']['environment']['name'], 'production')
        for job in ('app-preview', 'production'):
            self.assertIn('ci/check-cardano-settings.sh', str(config[job]['script']))
            self.assertIn('.check_ipfs_settings', str(config[job]['script']))


class GithubPnpmCache(unittest.TestCase):
    def test_main_mirror_push_does_not_run_tests(self):
        # BaseLoader keeps the GitHub Actions key 'on' as a string.
        triggers = yaml.load((ROOT / '.github/workflows/ci.yml').read_text(), Loader=yaml.BaseLoader)['on']
        self.assertEqual(triggers['push']['branches'], ['dev'])
        self.assertIn('pull_request', triggers)

    def test_cache_uses_store_path_and_package_lockfile(self):
        job = yaml.safe_load((ROOT / '.github/workflows/ci.yml').read_text())['jobs']['test']
        self.assertGreater(job['timeout-minutes'], 0)
        steps = job['steps']
        store = next(step for step in steps if step.get('id') == 'pnpm-store')
        self.assertIn('pnpm store path', store['run'])
        cache = next(step for step in steps if step.get('uses', '').startswith('actions/cache@'))
        self.assertRegex(cache['uses'], r'^actions/cache@[0-9a-f]{40}$')
        self.assertEqual(cache['with']['path'], '${{ steps.pnpm-store.outputs.path }}')
        self.assertIn('matrix.app', cache['with']['key'])
        self.assertIn('pnpm-lock.yaml', cache['with']['key'])
        install = next(step for step in steps if step.get('run') == 'pnpm install --frozen-lockfile')
        self.assertLess(steps.index(store), steps.index(cache))
        self.assertLess(steps.index(cache), steps.index(install))


if __name__ == '__main__':
    unittest.main()
