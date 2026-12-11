#!/usr/bin/env python3
"""Offline guard for the browser job's selection and failure contract."""
import ast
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
        self.assertIn('node ci/run-browser-tests.mjs', script)
        cache = self.job['cache']
        self.assertIn('frontend/pnpm-lock.yaml', cache['key']['files'])
        self.assertIn('frontend/.pnpm-store', cache['paths'])
        self.assertIn('frontend/cache/Cypress', cache['paths'])

    def test_exact_event_matrix(self):
        # Supported rules deliberately use only equality, &&, || and parentheses.
        def selected(source, target='', branch=''):
            values = {'CI_PIPELINE_SOURCE': source, 'CI_MERGE_REQUEST_TARGET_BRANCH_NAME': target, 'CI_COMMIT_BRANCH': branch}
            for rule in self.job['rules']:
                expr = rule['if']
                expr = re.sub(r'\$([A-Z_]+)', lambda m: repr(values[m[1]]), expr)
                def evaluate(node):
                    if isinstance(node, ast.Constant) and isinstance(node.value, str):
                        return node.value
                    if isinstance(node, ast.Compare) and len(node.ops) == 1 and isinstance(node.ops[0], ast.Eq):
                        return evaluate(node.left) == evaluate(node.comparators[0])
                    if isinstance(node, ast.BoolOp):
                        results = [evaluate(value) for value in node.values]
                        if isinstance(node.op, ast.And):
                            return all(results)
                        if isinstance(node.op, ast.Or):
                            return any(results)
                    raise AssertionError('Unsupported browser CI rule')
                tree = ast.parse(expr.replace('&&', ' and ').replace('||', ' or '), mode='eval')
                if evaluate(tree.body):
                    return rule.get('when', 'on_success') == 'on_success' and not rule.get('allow_failure', False)
            return False
        for source in ('merge_request_event', 'push', 'web', 'schedule', 'pipeline'):
            for branch in ('release/2.0.0', 'dev', 'main', 'feat/example'):
                with self.subTest(source=source, branch=branch):
                    expected = source in ('merge_request_event', 'push') and branch in ('release/2.0.0', 'dev')
                    self.assertEqual(selected(source, branch, branch), expected)
        self.assertFalse(selected('merge_request_event', 'main', 'dev'))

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
