#!/usr/bin/env python3
"""Offline Helm contract for the public workloads' update and eviction policies."""
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import threading
import unittest

import yaml

ROOT = Path(__file__).resolve().parents[2]


def render(environment, frontend_replicas, backend_replicas=1, extra=()):
    production = environment == 'production'
    namespace = 'voltaire' if production else 'voltaire-preview'
    values = ['values.yaml', *(['values.prod.yaml'] if production else []), 'values.contabo.yaml']
    cmd = ['helm', 'template', f'www-1694.{environment}', './chart', '--namespace', namespace]
    for name in values:
        cmd += ['-f', f'chart/{name}']
    cmd += ['--set', f'namespace={namespace},frontend.replicaCount={frontend_replicas},backend.replicaCount={backend_replicas}']
    for key in ('clusterApiUrl', 'clusterApiUser', 'clusterApiPassword', 'gatewayUrl'):
        cmd += ['--set-string', f'ipfs.{key}=dummy']
    for value in extra:
        cmd += ['--set-json', value]
    result = subprocess.run(cmd, cwd=ROOT, text=True, capture_output=True, check=False)
    if result.returncode:
        raise AssertionError(result.stderr)
    return [doc for doc in yaml.safe_load_all(result.stdout) if doc]


def replicas_on_deploy(live, scaling=True):
    """Render the replica helper against a stub API server whose frontend Deployment has `live` pods."""
    deployment = '/apis/apps/v1/namespaces/voltaire/deployments/www-1694-frontend'
    answers = {
        '/version': {'major': '1', 'minor': '36', 'gitVersion': 'v1.36.0'},
        '/api': {'kind': 'APIVersions', 'versions': ['v1']},
        '/api/v1': {'kind': 'APIResourceList', 'groupVersion': 'v1', 'resources': []},
        '/apis': {'kind': 'APIGroupList', 'groups': [{
            'name': 'apps', 'versions': [{'groupVersion': 'apps/v1', 'version': 'v1'}],
            'preferredVersion': {'groupVersion': 'apps/v1', 'version': 'v1'}}]},
        '/apis/apps/v1': {'kind': 'APIResourceList', 'groupVersion': 'apps/v1', 'resources': [
            {'name': 'deployments', 'singularName': 'deployment', 'namespaced': True, 'kind': 'Deployment', 'verbs': ['get']}]},
    }
    if live is not None:
        answers[deployment] = {'apiVersion': 'apps/v1', 'kind': 'Deployment', 'spec': {'replicas': live},
                               'metadata': {'name': 'www-1694-frontend', 'namespace': 'voltaire'}}
    requested = []

    class Api(BaseHTTPRequestHandler):
        def do_GET(self):
            path = self.path.split('?')[0]
            requested.append(path)
            found = path in answers
            body = json.dumps(answers.get(path, {
                'apiVersion': 'v1', 'kind': 'Status', 'status': 'Failure', 'reason': 'NotFound', 'code': 404})).encode()
            self.send_response(200 if found else 404)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *_):
            pass

    server = HTTPServer(('127.0.0.1', 0), Api)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with tempfile.TemporaryDirectory() as directory:
            home = Path(directory)
            chart = home / 'chart'
            (chart / 'templates').mkdir(parents=True)
            shutil.copy(ROOT / 'chart/Chart.yaml', chart)
            shutil.copy(ROOT / 'chart/templates/_frontend-replicas.tpl', chart / 'templates')
            (chart / 'templates/replicas.yaml').write_text('replicas: {{ include "www-1694.frontendReplicas" . }}\n')
            (home / 'kubeconfig').write_text(json.dumps({
                'apiVersion': 'v1', 'kind': 'Config', 'current-context': 'stub',
                'clusters': [{'name': 'stub', 'cluster': {'server': f'http://127.0.0.1:{server.server_port}'}}],
                'contexts': [{'name': 'stub', 'context': {'cluster': 'stub', 'user': ''}}]}))
            values = {'namespace': 'voltaire', 'frontend': {
                'replicaCount': 2, 'autoscaling': {'enabled': scaling, 'maxReplicas': 5}}}
            (home / 'values.yaml').write_text(json.dumps(values))
            output = subprocess.check_output([
                'helm', 'template', 'stub', str(chart), '-f', str(home / 'values.yaml'), '--dry-run=server',
                '--kubeconfig', str(home / 'kubeconfig')], text=True)
    finally:
        server.shutdown()
        server.server_close()
    if scaling:
        assert deployment in requested, 'the live Deployment was never read'
    return yaml.safe_load(output)['replicas']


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

    def frontend(self, docs):
        deployment, = [d for d in docs if d['kind'] == 'Deployment' and d['metadata']['name'] == 'www-1694-frontend']
        return deployment, deployment['spec']['template']['spec']['containers'][0]

    def test_production_frontend_scales_on_cpu(self):
        docs = render('production', 2, 2)
        scaler, = [d for d in docs if d['kind'] == 'HorizontalPodAutoscaler']
        spec = scaler['spec']
        self.assertEqual(scaler['metadata']['namespace'], 'voltaire')
        self.assertEqual(spec['scaleTargetRef'], {'apiVersion': 'apps/v1', 'kind': 'Deployment', 'name': 'www-1694-frontend'})
        self.assertEqual((spec['minReplicas'], spec['maxReplicas']), (2, 5))
        metric, = spec['metrics']
        self.assertEqual(metric, {'type': 'Resource', 'resource': {
            'name': 'cpu', 'target': {'type': 'AverageValue', 'averageValue': '500m'}}})

    def test_preview_and_scaled_to_zero_have_no_autoscaler(self):
        for environment, replicas in [('preview', 1), ('production', 0)]:
            with self.subTest(environment=environment):
                docs = render(environment, replicas)
                self.assertFalse([d for d in docs if d['kind'] == 'HorizontalPodAutoscaler'])
                self.assertEqual(self.frontend(docs)[0]['spec']['replicas'], replicas)

    def test_deploy_keeps_the_live_pod_count_within_the_bounds(self):
        for live, expected in [(None, 2), (0, 2), (1, 2), (2, 2), (4, 4), (9, 5)]:
            with self.subTest(live=live):
                self.assertEqual(replicas_on_deploy(live), expected)
        self.assertEqual(replicas_on_deploy(4, scaling=False), 2)

    def test_settings_the_autoscaler_would_refuse_fail_before_the_deploy(self):
        for setting, message in [
            ('maxReplicas=1', 'must be at least frontend.replicaCount'),
            ('maxReplicas=null', 'maxReplicas'),
            ('targetCPU="0"', 'targetCPU'),
            ('targetCPU="0m"', 'targetCPU'),
        ]:
            with self.subTest(setting=setting):
                with self.assertRaisesRegex(AssertionError, message):
                    render('production', 2, extra=[f'frontend.autoscaling.{setting}'])

    def test_frontend_has_cpu_headroom_and_outlasts_a_short_overload(self):
        _, container = self.frontend(render('production', 2))
        self.assertEqual(str(container['resources']['limits']['cpu']), '2')
        ready, live = container['readinessProbe'], container['livenessProbe']
        ready_window = ready['periodSeconds'] * ready['failureThreshold']
        live_window = live['periodSeconds'] * live['failureThreshold']
        self.assertGreaterEqual(ready['timeoutSeconds'], 8)
        self.assertGreaterEqual(ready_window, 50)
        self.assertGreaterEqual(live['timeoutSeconds'], ready['timeoutSeconds'])
        self.assertGreaterEqual(live_window, 2 * ready_window)
        for probe in (ready, live):
            self.assertLessEqual(probe['timeoutSeconds'], probe['periodSeconds'])


if __name__ == '__main__':
    unittest.main()
