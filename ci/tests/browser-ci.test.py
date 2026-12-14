#!/usr/bin/env python3
"""Offline guard for the browser job's selection and failure contract."""
import json
from pathlib import Path
import re
import unittest
import yaml

ROOT = Path(__file__).resolve().parents[2]

class Loader(yaml.SafeLoader):
    pass

Loader.add_constructor('!reference', lambda loader, node: loader.construct_sequence(node))

class BrowserCI(unittest.TestCase):
    def setUp(self):
        self.ci = yaml.load((ROOT / '.gitlab-ci.yml').read_text(), Loader=Loader)
        self.job = self.ci.get('ui-chrome-tests', {})

    def test_required_isolated_job(self):
        self.assertTrue(self.job, 'ui-chrome-tests must not be removed or commented out')
        self.assertEqual(self.job['stage'], 'test')
        self.assertEqual(self.job.get('allow_failure', False), False)
        self.assertEqual(self.job['timeout'], '20m')
        # run-browser-tests.mjs shards the specs by CI_NODE_INDEX/CI_NODE_TOTAL.
        self.assertIsInstance(self.job.get('parallel'), int)
        self.assertGreaterEqual(self.job['parallel'], 2)
        for field in ('services', 'before_script', 'needs', 'dependencies'):
            self.assertEqual(self.job[field], [], field)

    def test_browser_and_unit_only_resource_requests(self):
        expected = {
            'KUBERNETES_CPU_REQUEST': '3',
            'KUBERNETES_MEMORY_REQUEST': '4Gi',
        }
        for name in ('ui-chrome-tests', 'test_frontend_unit'):
            with self.subTest(job=name):
                variables = self.ci[name]['variables']
                self.assertEqual({key: value for key, value in variables.items()
                                  if key.startswith('KUBERNETES_')}, expected)
        for name, config in self.ci.items():
            if name in ('ui-chrome-tests', 'test_frontend_unit') or not isinstance(config, dict):
                continue
            scoped = config if name == 'variables' else config.get('variables', {})
            for key in expected:
                self.assertNotIn(key, scoped, name)

    def test_runtime_pins_and_cache(self):
        package = json.loads((ROOT / 'frontend/package.json').read_text())
        node = re.search(r'>=([^ ]+)', package['engines']['node'])[1]
        image = self.job['image']
        self.assertEqual(image['entrypoint'], [''])
        self.assertIn(f"cypress-{package['devDependencies']['cypress']}-node-{node}-chrome-", image['name'])
        self.assertNotIn('latest', image['name'])
        script = '\n'.join(self.job['script'])
        pnpm = package['packageManager'].split('@')[1].split('+')[0]
        self.assertIn(f'npm install -g pnpm@{pnpm}', script)
        self.assertIn('pnpm install --frozen-lockfile', script)
        self.assertIn('pnpm exec cypress install', script)
        self.assertIn('node ci/run-browser-tests.mjs', script)
        cache = self.job['cache']
        self.assertEqual(cache['key'], {
            'prefix': 'browser-node26-cypress16-pnpm-only-v2',
            'files': ['frontend/pnpm-lock.yaml'],
        })
        self.assertNotIn('fallback_keys', cache)
        self.assertNotIn('CACHE_FALLBACK_KEY', self.job['variables'])
        self.assertNotIn('CACHE_FALLBACK_KEY', self.ci['variables'])
        self.assertEqual(cache['paths'], ['frontend/.pnpm-store'])
        self.assertEqual(self.job['variables']['CYPRESS_CACHE_FOLDER'], '/root/.cache/Cypress')
        self.assertEqual(self.ci['variables']['CYPRESS_CACHE_FOLDER'], '$CI_PROJECT_DIR/frontend/cache/Cypress')

    def test_uses_shared_pipeline_test_rules(self):
        config = yaml.load((ROOT / '.gitlab-ci.yml').read_text(), Loader=Loader)
        self.assertEqual(self.job['rules'], config['test_deploy_config']['rules'])

    def test_urls_evidence_and_guard_wiring(self):
        variables = self.job['variables']
        self.assertEqual(variables['CYPRESS_BACKEND_URL'], variables['NEXT_PUBLIC_BASE_URL_API'])
        self.assertEqual(variables['CYPRESS_BASE_URL'], 'http://127.0.0.1:3000')
        artifacts = self.job['artifacts']
        self.assertEqual(artifacts['when'], 'on_failure')
        for path in ('frontend/cypress/videos/**/*.mp4', 'frontend/cypress/screenshots/**/*.png'):
            self.assertIn(path, artifacts['paths'])
        guard = '\n'.join(self.ci['test_shared_gateway']['script'])
        self.assertIn('python3 ci/tests/browser-ci.test.py', guard)
        self.assertIn('node --test ci/tests/browser-runner.test.mjs', '\n'.join(self.ci['test_cardano_quota']['script']))

if __name__ == '__main__':
    unittest.main()
