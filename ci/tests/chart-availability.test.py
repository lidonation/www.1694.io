#!/usr/bin/env python3
"""Offline Helm contract for the public workloads' update and eviction policies."""
from pathlib import Path
import re
import subprocess
import unittest

import yaml

ROOT = Path(__file__).resolve().parents[2]


def render(environment, frontend_replicas, backend_replicas=1):
    production = environment == 'production'
    namespace = 'voltaire' if production else 'voltaire-preview'
    values = ['values.yaml', *(['values.prod.yaml'] if production else []), 'values.contabo.yaml']
    cmd = ['helm', 'template', f'www-1694.{environment}', './chart', '--namespace', namespace]
    for name in values:
        cmd += ['-f', f'chart/{name}']
    cmd += ['--set', f'namespace={namespace},frontend.replicaCount={frontend_replicas},backend.replicaCount={backend_replicas}']
    for key in ('clusterApiUrl', 'clusterApiUser', 'clusterApiPassword', 'gatewayUrl'):
        cmd += ['--set-string', f'ipfs.{key}=dummy']
    output = subprocess.check_output(cmd, cwd=ROOT, text=True)
    return [doc for doc in yaml.safe_load_all(output) if doc]


class ChartAvailability(unittest.TestCase):
    def test_public_workloads_keep_serving_during_updates_and_evictions(self):
        for environment, frontend_replicas, backend_replicas in [('preview', 1, 1), ('production', 2, 2)]:
            docs = render(environment, frontend_replicas, backend_replicas)
            for component, replicas in [('frontend', frontend_replicas), ('backend', backend_replicas)]:
                with self.subTest(environment=environment, component=component):
                    name = f'www-1694-{component}'
                    deployment, = [d for d in docs if d['kind'] == 'Deployment' and d['metadata']['name'] == name]
                    budget, = [d for d in docs if d['kind'] == 'PodDisruptionBudget' and d['metadata']['name'] == name]
                    spec = deployment['spec']
                    self.assertEqual(spec['replicas'], replicas)
                    self.assertEqual(spec['strategy']['type'], 'RollingUpdate')
                    rolling = spec['strategy']['rollingUpdate']
                    self.assertEqual(rolling['maxUnavailable'], 0)
                    self.assertGreaterEqual(rolling['maxSurge'], 1)
                    self.assertIn('readinessProbe', spec['template']['spec']['containers'][0])
                    self.assertEqual(budget['apiVersion'], 'policy/v1')
                    self.assertEqual(budget['metadata']['namespace'], deployment['metadata']['namespace'])
                    self.assertEqual(budget['spec'], {'minAvailable': 1, 'selector': spec['selector']})
                    self.assertTrue(spec['selector']['matchLabels'])

    def test_preview_runs_one_backend_and_queue_pod_and_production_two(self):
        pipeline = (ROOT / '.gitlab-ci.yml').read_text()
        for job, replicas in [('app-preview', 1), ('production', 2)]:
            with self.subTest(job=job):
                body = re.split(r'\n(?=\S)', pipeline.split(f'\n{job}:\n', 1)[1])[0]
                self.assertIn(f'--set backend.replicaCount={replicas} ', body)
                self.assertIn(f'--set queue.replicaCount={replicas} ', body)

    def test_database_runs_one_instance_on_preview_and_two_on_production(self):
        for environment, instances in [('preview', 1), ('production', 2)]:
            with self.subTest(environment=environment):
                cluster, = [d for d in render(environment, 1) if d['kind'] == 'Cluster' and d['metadata']['name'] == 'www-1694-cnpg-cluster']
                self.assertEqual(cluster['spec']['instances'], instances)

    def test_no_app_budgets_when_scaled_to_zero(self):
        docs = render('preview', frontend_replicas=0, backend_replicas=0)
        budgets = {d['metadata']['name'] for d in docs if d['kind'] == 'PodDisruptionBudget'}
        self.assertTrue(budgets.isdisjoint({'www-1694-frontend', 'www-1694-backend'}))


if __name__ == '__main__':
    unittest.main()
