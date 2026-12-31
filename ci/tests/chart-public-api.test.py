#!/usr/bin/env python3
"""Offline Helm contract for the public API's own pods (#900)."""
from concurrent.futures import ThreadPoolExecutor
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import unittest

import yaml

ROOT = Path(__file__).resolve().parents[2]
NAME = 'www-1694-public-api'
POOLER = 'www-1694-public-api-pooler'
REDIS = 'www-1694-public-api-redis'


def render(environment, *extra):
    values = ['values.yaml', *(['values.prod.yaml'] if environment == 'production' else []), 'values.contabo.yaml']
    cmd = ['helm', 'template', 'test', './chart']
    for name in values:
        cmd += ['-f', f'chart/{name}']
    for key in ('clusterApiUrl', 'clusterApiUser', 'clusterApiPassword', 'gatewayUrl'):
        cmd += ['--set-string', f'ipfs.{key}=dummy']
    for value in extra:
        cmd += ['--set-json', value]
    return subprocess.run(cmd, cwd=ROOT, text=True, capture_output=True, check=False)


def documents(environment, *extra):
    result = render(environment, *extra)
    if result.returncode:
        raise AssertionError(result.stderr)
    return [doc for doc in yaml.safe_load_all(result.stdout) if doc]


def one(docs, kind, name):
    found, = [d for d in docs if d['kind'] == kind and d['metadata']['name'] == name]
    return found


def environment_of(container):
    return {entry['name']: entry for entry in container.get('env', [])}


ON = 'publicApi.enabled=true'
OFF = 'publicApi.enabled=false'
LEGACY = ('httpRoute.enabled=false', 'httpRoute.listenerSet.enabled=false', 'ingress.enabled=true')


class PublicApiChart(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with ThreadPoolExecutor(6) as pool:
            jobs = {
                ('on', env): pool.submit(documents, env, ON) for env in ('preview', 'production')
            } | {
                ('off', env): pool.submit(documents, env, OFF) for env in ('preview', 'production')
            } | {('legacy', 'preview'): pool.submit(documents, 'preview', ON, *LEGACY)}
            jobs |= {('default', env): pool.submit(documents, env) for env in ('preview', 'production')}
            cls.docs = {key: job.result() for key, job in jobs.items()}

    def on(self):
        for environment in ('preview', 'production'):
            with self.subTest(environment=environment):
                yield self.docs['on', environment]

    def test_on_by_default_and_answering(self):
        for environment in ('preview', 'production'):
            for name in (NAME, 'www-1694-backend'):
                pod = one(self.docs['default', environment], 'Deployment', name)['spec']['template']['spec']
                self.assertEqual(environment_of(pod['containers'][0])['PUBLIC_API_ENABLED']['value'], 'true')

    def test_off_adds_nothing(self):
        for environment in ('preview', 'production'):
            text = yaml.safe_dump_all(self.docs['off', environment])
            self.assertNotIn('public-api', text)
            self.assertNotIn('public_api', text)

    def test_only_v1_on_the_api_host_reaches_the_public_pods(self):
        for docs in self.on():
            route = one(docs, 'HTTPRoute', 'www-1694-backend')
            targets = {
                rule['matches'][0]['path']['value']: (rule['matches'][0]['path']['type'], rule['backendRefs'][0]['name'])
                for rule in route['spec']['rules']
            }
            self.assertEqual(targets, {
                '/v1': ('PathPrefix', f'{NAME}-service'),
                '/': ('PathPrefix', 'www-1694-backend-service'),
            })
            others = [d for d in docs if d['kind'] == 'HTTPRoute' and d is not route]
            self.assertNotIn('public-api', yaml.safe_dump_all(others))

    def test_the_crawler_guard_covers_v1(self):
        for docs in self.on():
            rule, = one(docs, 'HTTPRoute', 'crawler-guard')['spec']['rules']
            self.assertEqual([m['path']['value'] for m in rule['matches']], ['/', '/v1'])
            self.assertEqual(rule['matches'][0]['headers'], rule['matches'][1]['headers'])

    def test_the_legacy_ingress_routes_v1_the_same_way(self):
        ingress = one(self.docs['legacy', 'preview'], 'Ingress', 'www-1694-backend-ingress')
        paths = {p['path']: p['backend']['service']['name'] for p in ingress['spec']['rules'][0]['http']['paths']}
        self.assertEqual(paths, {'/v1': f'{NAME}-service', '/': 'www-1694-backend-service'})

    def test_services_never_share_pods(self):
        for docs in self.on():
            public = one(docs, 'Deployment', NAME)['spec']['template']['metadata']['labels']
            backend = one(docs, 'Deployment', 'www-1694-backend')['spec']['template']['metadata']['labels']
            for service, own, other in [(f'{NAME}-service', public, backend),
                                        ('www-1694-backend-service', backend, public)]:
                selector = one(docs, 'Service', service)['spec']['selector']
                self.assertLessEqual(selector.items(), own.items())
                self.assertFalse(selector.items() <= other.items())

    def test_pods_start_the_public_app_with_hard_limits(self):
        for docs in self.on():
            deployment = one(docs, 'Deployment', NAME)
            self.assertEqual(deployment['spec']['replicas'], 2)
            app, = deployment['spec']['template']['spec']['containers']
            backend, = one(docs, 'Deployment', 'www-1694-backend')['spec']['template']['spec']['containers']
            self.assertEqual(app['image'], backend['image'])
            self.assertEqual(app['command'], ['node', 'src/public-api/main.js'])
            self.assertEqual(app['resources']['limits'], {'cpu': '500m', 'memory': '512Mi'})
            env = environment_of(app)
            # Without the limit every chain read is off, so a missing key must stop the pod.
            self.assertNotIn('optional', env['CARDANO_DAILY_LIMIT']['valueFrom']['secretKeyRef'])
            # The app's switches for committee reads: /v1 gives no votes without them (#901).
            for key in ('COMMITTEE_SNAPSHOT_NETWORK', 'COMMITTEE_EPOCH_SEMANTICS'):
                self.assertEqual(env[key]['valueFrom']['secretKeyRef'], {
                    'name': 'www-1694-backend-secrets', 'key': key, 'optional': True})
            # The app's switches for the delegation figures, which are null in /v1 while off (#903).
            settings = one(docs, 'ConfigMap', 'www-1694-analytics')['data']
            for key in (key for key in settings if 'DELEGATION' in key):
                self.assertEqual(env[key]['valueFrom']['configMapKeyRef'], {
                    'name': 'www-1694-analytics', 'key': key, 'optional': True})
            for key, value in {
                'PUBLIC_API_MAX_REQUESTS': '200',
                'PUBLIC_API_REQUEST_TIMEOUT_MS': '10000',
                'PUBLIC_API_GATEWAY_CONCURRENCY': '1',
                'PUBLIC_API_DATABASE_POOL_SIZE': '4',
                'PUBLIC_API_CACHE_MAX_BYTES': '67108864',
            }.items():
                self.assertEqual(env[key]['value'], value)
            budget = one(docs, 'PodDisruptionBudget', NAME)
            self.assertEqual(budget['spec']['selector'], deployment['spec']['selector'])

    def test_pods_hold_no_app_secret_and_not_the_apps_redis(self):
        for docs in self.on():
            pod = one(docs, 'Deployment', NAME)['spec']['template']['spec']
            self.assertIs(pod['automountServiceAccountToken'], False)
            for container in pod['initContainers'] + pod['containers']:
                self.assertNotIn('envFrom', container)
                self.assertEqual(container['securityContext'], {
                    'allowPrivilegeEscalation': False, 'capabilities': {'drop': ['ALL']}})
                env = environment_of(container)
                redis = {key: entry for key, entry in env.items() if key.startswith('REDIS')}
                self.assertEqual(redis.get('REDIS_HOST', {'value': REDIS})['value'], REDIS)
                for key in {'REDIS_PASSWORD', 'PUBLIC_API_CLIENT_KEY'} & env.keys():
                    self.assertEqual(env[key]['valueFrom']['secretKeyRef']['name'], REDIS)
                self.assertEqual(env['DATABASE_HOST']['value'], POOLER)
                for key in ('DATABASE_USERNAME', 'DATABASE_PASSWORD'):
                    self.assertEqual(env[key]['valueFrom']['secretKeyRef']['name'], f'{NAME}-database')
                secrets = {key for key, entry in env.items() if 'secretKeyRef' in entry.get('valueFrom', {})}
                self.assertLessEqual(secrets, {
                    'DATABASE_USERNAME', 'DATABASE_PASSWORD', 'DATABASE_NAME',
                    'CARDANO_API_PROJECT_ID', 'CARDANO_DAILY_LIMIT',
                    'REDIS_PASSWORD', 'PUBLIC_API_CLIENT_KEY',
                    'COMMITTEE_SNAPSHOT_NETWORK', 'COMMITTEE_EPOCH_SEMANTICS'})

    def test_counts_live_in_a_small_redis_of_their_own(self):
        for docs in self.on():
            deployment = one(docs, 'Deployment', REDIS)['spec']
            # Two would count apart, so one client could send twice as much.
            self.assertEqual((deployment['replicas'], deployment['strategy']), (1, {'type': 'Recreate'}))
            labels = deployment['template']['metadata']['labels']
            container, = deployment['template']['spec']['containers']
            settings = container['command'][-1]
            self.assertIn('requirepass $REDIS_PASSWORD\n', settings)
            self.assertIn('maxmemory 128mb\nmaxmemory-policy volatile-ttl\n', settings)
            self.assertEqual(container['resources']['limits']['memory'], '256Mi')
            self.assertEqual(one(docs, 'Service', REDIS)['spec']['selector'], labels)
            secret = one(docs, 'Secret', REDIS)['data']
            self.assertNotEqual(secret['password'], secret['client-key'])

            policy = one(docs, 'NetworkPolicy', REDIS)['spec']
            self.assertEqual(policy['podSelector']['matchLabels'], labels)
            self.assertEqual(policy['policyTypes'], ['Ingress', 'Egress'])
            self.assertNotIn('egress', policy)
            source, = [s for rule in policy['ingress'] for s in rule['from']]
            public = one(docs, 'Deployment', NAME)['spec']['template']['metadata']['labels']
            self.assertEqual(source, {'podSelector': {'matchLabels': public}})

    def test_the_switch_reaches_both_pods_and_is_live_only_with_a_cms(self):
        settings = ('backend.runtimeConfig={"sourceUrl":"http://cms:3000/runtime-config/current","readTokenSecret":"t"}',
                    'publicApi.switchedOn=true')
        switched_off = 'publicApi.switchedOn=false'
        cases = [(documents('preview', ON, switched_off), 'false', 'false'),
                 (documents('production', ON, switched_off), 'false', 'false'),
                 (documents('preview', ON, *settings), 'true', 'true')]
        for docs, enabled, live in cases:
            pods = [environment_of(one(docs, 'Deployment', name)['spec']['template']['spec']['containers'][0])
                    for name in (NAME, 'www-1694-backend')]
            # The site tells visitors what the pods do.
            self.assertEqual([env['PUBLIC_API_ENABLED']['value'] for env in pods], [enabled, enabled])
            self.assertEqual(pods[0]['PUBLIC_API_LIVE_SETTINGS']['value'], live)

    def test_clients_are_told_apart_behind_the_edge(self):
        for docs in self.on():
            pods = [environment_of(one(docs, 'Deployment', name)['spec']['template']['spec']['containers'][0])
                    for name in (NAME, 'www-1694-backend')]
            hops = pods[0]['PUBLIC_API_TRUSTED_PROXIES']['value']
            self.assertEqual(hops, pods[1]['MCP_TRUSTED_PROXIES']['value'])
            self.assertIn('173.245.48.0/20', hops.split(','))

    def test_prometheus_reads_the_counts_and_the_api_host_does_not_serve_them(self):
        for docs in self.on():
            pods = one(docs, 'Deployment', NAME)['spec']['template']
            monitor = one(docs, 'PodMonitor', NAME)['spec']
            self.assertEqual(monitor['selector']['matchLabels'], pods['metadata']['labels'])
            endpoint, = monitor['podMetricsEndpoints']
            self.assertEqual(endpoint['path'], '/metrics')
            self.assertIn(endpoint['port'], [p['name'] for p in pods['spec']['containers'][0]['ports']])
            rule, = one(docs, 'NetworkPolicy', NAME)['spec']['ingress']
            self.assertEqual([s['namespaceSelector']['matchLabels']['kubernetes.io/metadata.name'] for s in rule['from']],
                             ['traefik', 'cattle-monitoring-system'])

    def test_pods_wait_for_the_schema_and_never_migrate(self):
        for docs in self.on():
            pod = one(docs, 'Deployment', NAME)['spec']['template']['spec']
            wait, = pod['initContainers']
            self.assertEqual(wait['command'], ['node', 'src/public-api/wait-for-schema.js'])
            self.assertNotIn('migrate', yaml.safe_dump(pod))

    def test_the_database_side_is_small_and_separate(self):
        for docs in self.on():
            role, = one(docs, 'Cluster', 'www-1694-cnpg-cluster')['spec']['managed']['roles']
            self.assertEqual(role, {
                'name': 'public_api', 'ensure': 'present', 'login': True, 'connectionLimit': 10,
                'passwordSecret': {'name': f'{NAME}-database'}})
            secret = one(docs, 'Secret', f'{NAME}-database')
            self.assertEqual(secret['type'], 'kubernetes.io/basic-auth')
            pooler = one(docs, 'Pooler', POOLER)['spec']
            self.assertEqual(pooler['instances'], 1)
            parameters = pooler['pgbouncer']['parameters']
            self.assertEqual(parameters['default_pool_size'], '5')
            self.assertEqual(parameters['max_db_connections'], '5')
            self.assertEqual(parameters['query_timeout'], '10')
            self.assertEqual(parameters['query_wait_timeout'], '5')
            shared = one(docs, 'Pooler', 'www-1694-cnpg-pooler')['spec']['pgbouncer']['parameters']
            self.assertEqual(shared['default_pool_size'], '20')

    def test_the_pooler_is_watched_like_the_apps(self):
        for docs in self.on():
            own, shared = (one(docs, 'Pooler', name)['spec']['template']['spec']['containers'][0]
                           for name in (POOLER, 'www-1694-cnpg-pooler'))
            self.assertIn('OTEL_EXPORTER_OTLP_ENDPOINT', environment_of(own))
            self.assertEqual(own['env'], shared['env'])
            groups = one(docs, 'PrometheusRule', 'www-1694-cnpg-alerts')['spec']['groups']
            down = [rule['expr'] for group in groups for rule in group['rules'] if rule['alert'] == 'CNPGPoolerDown']
            self.assertEqual(len(down), 2)
            self.assertEqual(len([expr for expr in down if f'/{POOLER}"' in expr]), 1)

    def test_only_the_grants_job_holds_the_owners_credentials(self):
        for docs in self.on():
            job = one(docs, 'Job', f'{NAME}-grants-1')
            container, = job['spec']['template']['spec']['containers']
            self.assertEqual(container['command'], ['node', 'src/public-api/grant-read-access.js'])
            env = environment_of(container)
            self.assertEqual(env['DATABASE_PASSWORD']['valueFrom']['secretKeyRef']['name'], 'www-1694-cnpg-cluster-app')
            self.assertEqual(env['PUBLIC_API_DATABASE_ROLE']['value'], 'public_api')
            self.assertIn('activeDeadlineSeconds', job['spec'])

    def test_the_network_keeps_public_pods_off_the_app_and_its_redis(self):
        for docs in self.on():
            labels = one(docs, 'Deployment', NAME)['spec']['template']['metadata']['labels']
            redis = one(docs, 'NetworkPolicy', 'www-1694-redis')['spec']
            for source in [s for rule in redis['ingress'] for s in rule['from'] if 'podSelector' in s]:
                wanted = source['podSelector'].get('matchLabels')
                self.assertFalse(wanted and wanted.items() <= labels.items())
            policy = one(docs, 'NetworkPolicy', NAME)['spec']
            self.assertEqual(policy['podSelector']['matchLabels'], labels)
            self.assertEqual(policy['policyTypes'], ['Ingress', 'Egress'])
            targets = [t for rule in policy['egress'] for t in rule['to']]
            self.assertFalse([t for t in targets if 'ipBlock' in t])
            self.assertEqual(
                [t['podSelector']['matchLabels'] for t in targets if 'namespaceSelector' not in t],
                [{'cnpg.io/poolerName': POOLER}, {'app': 'public-api-redis', 'service': 'public-api-redis'}])

    def alerts(self, environment):
        rule = one(self.docs['on', environment], 'PrometheusRule', f'{NAME}-alerts')
        return rule['spec'], rule['metadata']['namespace']

    def test_the_direct_traffic_alert_reads_the_rule_after_v1(self):
        # Traefik names a router after its place in the HTTPRoute, so the order matters.
        for environment in ('preview', 'production'):
            route = one(self.docs['on', environment], 'HTTPRoute', 'www-1694-backend')
            paths = [rule['matches'][0]['path']['value'] for rule in route['spec']['rules']]
            spec, _ = self.alerts(environment)
            for rule in spec['groups'][0]['rules']:
                self.assertIn(f"-ep-[a-z0-9]+-{paths.index('/')}-[0-9a-f]+@", rule['expr'])

    @unittest.skipUnless(shutil.which('promtool') or os.environ.get('CI'), 'needs promtool')
    def test_the_direct_traffic_alert_fires(self):
        for environment, other in (('production', 'voltaire-preview'), ('preview', 'voltaire')):
            spec, namespace = self.alerts(environment)

            def router(index, name='backend', space=namespace):
                # makeRouterName in Traefik's Gateway API provider.
                return (f'traefik_router_requests_total{{code="200",pod="traefik-a",router="httproute-{space}-www-1694-{name}'
                        f'-gw-{space}-www-1694-domain-ep-websecure-{index}-0123456789abcdef0123@kubernetesgateway"}}')

            def case(series, *firing):
                return {
                    'interval': '1m',
                    'input_series': [{'series': name, 'values': f'0+{60 * per_second}x90'} for name, per_second in series.items()],
                    'alert_rule_test': [{
                        'eval_time': '80m', 'alertname': alert,
                        'exp_alerts': [{'exp_labels': {'severity': 'warning'}}] if alert in firing else [],
                    } for alert in ('Www1694ApiDirectTrafficHigh', 'Www1694ApiDirectTrafficUnseen')],
                }

            quiet = {router(1): 10}
            cases = [
                case(quiet),
                # Two pods of Traefik, or two entry points, are one caller's traffic.
                case({router(1): 30, router(1).replace('traefik-a', 'traefik-b'): 30}, 'Www1694ApiDirectTrafficHigh'),
                # /v1, the site and the other environment have limits or alerts of their own.
                case({**quiet, router(0): 500, router(1, 'frontend'): 500, router(1, space=other): 500}),
                case({router(0): 500}, 'Www1694ApiDirectTrafficUnseen'),
            ]
            with self.subTest(environment=environment), tempfile.TemporaryDirectory() as directory:
                folder = Path(directory)
                # promtool compares annotations word for word; their text is not under test.
                groups = [{**group, 'rules': [{k: v for k, v in rule.items() if k != 'annotations'}
                                              for rule in group['rules']]} for group in spec['groups']]
                (folder / 'rules.yaml').write_text(yaml.safe_dump({'groups': groups}))
                (folder / 'test.yaml').write_text(yaml.safe_dump({'rule_files': ['rules.yaml'], 'tests': cases}))
                result = subprocess.run(['promtool', 'test', 'rules', 'test.yaml'], cwd=folder, text=True, capture_output=True, check=False)
                self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_the_load_test_reaches_the_public_pods_and_only_on_preview(self):
        folder = ROOT / 'scripts/public-api-load-test'
        docs = list(yaml.safe_load_all((folder / 'job.yaml').read_text()))
        kustomization = yaml.safe_load((folder / 'kustomization.yaml').read_text())
        self.assertEqual(kustomization['namespace'], 'voltaire-preview')
        policy, job = one(docs, 'NetworkPolicy', 'public-api-load-test'), one(docs, 'Job', 'public-api-load-test')
        public = one(self.docs['on', 'preview'], 'Deployment', NAME)['spec']['template']['metadata']['labels']
        self.assertEqual(policy['spec']['podSelector']['matchLabels'], public)
        source, = [s for rule in policy['spec']['ingress'] for s in rule['from']]
        self.assertEqual(source, {'podSelector': {'matchLabels': job['spec']['template']['metadata']['labels']}})
        # A second try would add to the load of the first.
        self.assertEqual((job['spec']['backoffLimit'], job['spec']['template']['spec']['restartPolicy']), (0, 'Never'))

    def test_a_half_configured_release_is_refused(self):
        for extra, message in [(('cnpg.enabled=false',), 'cnpg.enabled'),
                               (('publicApi.limits.maxRequests="many"',), 'maxRequests')]:
            result = render('preview', ON, *extra)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn(message, result.stderr)

    def test_preview_can_be_switched_off_by_variable_and_production_by_the_values_file(self):
        jobs = re.split(r'(?m)^(?=[^\s#][^:\n]*:)', (ROOT / '.gitlab-ci.yml').read_text())
        preview, = [job for job in jobs if job.startswith('app-preview:')]
        production, = [job for job in jobs if job.startswith('production:')]
        self.assertIn('--set publicApi.enabled="${PREVIEW_PUBLIC_API_ENABLED:-true}"', preview)
        self.assertNotIn('publicApi', production)


if __name__ == '__main__':
    unittest.main()
