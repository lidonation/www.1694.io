#!/usr/bin/env python3
"""Offline safety contract; never connects to Kubernetes or a database."""
import ipaddress
import json
from pathlib import Path
import subprocess
import unittest

import yaml

ROOT = Path(__file__).resolve().parents[2]
CHART = ROOT / 'experiments/dingo-adder-preview/chart'
NAME = 'dingo-adder-preview-556'


def render(*overrides, namespace=NAME, release=NAME):
    return subprocess.run(
        ['helm', 'template', release, str(CHART), '--namespace', namespace,
         '--set', 'storageClass=fixture-rwop',
         '--set-json', 'relayAddresses=["1.1.1.1"]', *overrides],
        capture_output=True, text=True, check=False,
    )


class PreviewExperiment(unittest.TestCase):
    def objects(self, *overrides):
        result = render(*overrides)
        self.assertEqual(result.returncode, 0, result.stderr)
        return [item for item in yaml.safe_load_all(result.stdout) if item]

    def test_isolated_stopped_by_default_and_only_one_writer_when_enabled(self):
        for extra, replicas in [((), 0), (('--set', 'running=true'), 1)]:
            with self.subTest(replicas=replicas):
                docs = self.objects(*extra)
                self.assertEqual({d['kind'] for d in docs}, {
                    'StatefulSet', 'ConfigMap', 'NetworkPolicy', 'ResourceQuota',
                })
                self.assertTrue(all(d['metadata']['namespace'] == NAME for d in docs))
                sts = next(d for d in docs if d['kind'] == 'StatefulSet')
                self.assertEqual(sts['spec']['replicas'], replicas)
                self.assertEqual(sts['spec']['updateStrategy']['type'], 'OnDelete')
                claims = sts['spec']['volumeClaimTemplates']
                self.assertEqual(len(claims), 2)
                self.assertTrue(all(c['spec']['accessModes'] == ['ReadWriteOncePod'] for c in claims))
                self.assertTrue(all(c['spec']['storageClassName'] == 'fixture-rwop' for c in claims))
                self.assertEqual(sts['spec']['persistentVolumeClaimRetentionPolicy'], {
                    'whenDeleted': 'Retain', 'whenScaled': 'Retain',
                })

    def test_namespace_bootstrap_and_fixed_identity(self):
        namespace = yaml.safe_load((CHART.parent / 'namespace.yaml').read_text())
        self.assertEqual(namespace['metadata']['name'], NAME)
        self.assertEqual(namespace['metadata']['labels']['pod-security.kubernetes.io/enforce'], 'restricted')
        alternate = render(release='another-release')
        self.assertEqual(alternate.returncode, 0, alternate.stderr)
        docs = [item for item in yaml.safe_load_all(alternate.stdout) if item]
        self.assertEqual([d['metadata'] for d in docs], [d['metadata'] for d in self.objects()])
        self.assertIn('python3 ci/tests/dingo-adder-preview.test.py',
                      (ROOT / '.gitlab-ci.yml').read_text())

    def test_pins_network_socket_cursor_and_bootstrap(self):
        docs = self.objects()
        pod = next(d for d in docs if d['kind'] == 'StatefulSet')['spec']['template']['spec']
        node, adder = pod['containers']
        self.assertEqual(node['image'], 'ghcr.io/blinklabs-io/dingo:0.94.2@sha256:7ee212e0ca1c504645fc9ae16688b99b335cbc25a06fb9cad00c4e2848778412')
        self.assertEqual(adder['image'], 'ghcr.io/blinklabs-io/adder:0.47.0@sha256:34a77db6dc605bac42e22a8181a138651270543440a9e640c458142c5b0d0d32')
        self.assertEqual(dict((e['name'], e['value']) for e in node['env']), {
            'CARDANO_NETWORK': 'preview', 'CARDANO_DATABASE_PATH': '/data/db',
            'DINGO_SOCKET_PATH': '/ipc/private/dingo.socket',
        })
        for arg in ['--network=preview', '--network-magic=2', '--storage-mode=core',
                    '--mithril-enabled=false', '--private-port=0', '--peer-sharing=false']:
            self.assertIn(arg, node['args'])
        for arg in ['--input-chainsync-network=preview', '--input-chainsync-network-magic=2',
                    '--input-chainsync-state-path=/state/cursor.sqlite',
                    '--input-chainsync-socket-path=/ipc/private/dingo.socket',
                    '--input-chainsync-intersect-tip=false', '--output=log',
                    '--output-log-format=json', '--api-address=127.0.0.1']:
            self.assertIn(arg, adder['args'])
        config = next(d for d in docs if d['kind'] == 'ConfigMap')['data']
        genesis = yaml.safe_load(config['adder.yaml'])
        self.assertEqual(genesis['shelley_trans_epoch'], 0)
        self.assertEqual(genesis['shelley_genesis']['epoch_length'], 86400)
        self.assertEqual(genesis['byron_genesis']['end_slot'], 0)
        topology = json.loads(config['topology.json'])
        self.assertEqual(topology['bootstrapPeers'], [{'address': '1.1.1.1', 'port': 3001}])
        self.assertNotIn('peerSnapshotFile', topology)
        self.assertEqual(topology['useLedgerAfterSlot'], -1)

    def test_no_tokens_privilege_or_shared_database(self):
        docs = self.objects()
        pod = next(d for d in docs if d['kind'] == 'StatefulSet')['spec']['template']['spec']
        self.assertFalse(pod['automountServiceAccountToken'])
        self.assertNotIn('hostNetwork', pod)
        self.assertEqual(pod['securityContext']['runAsUser'], 1000)
        self.assertTrue(pod['securityContext']['runAsNonRoot'])
        self.assertEqual(pod['securityContext']['seccompProfile']['type'], 'RuntimeDefault')
        for container in pod['containers'] + pod['initContainers']:
            security = container['securityContext']
            self.assertFalse(security['allowPrivilegeEscalation'])
            self.assertTrue(security['readOnlyRootFilesystem'])
            self.assertEqual(security['capabilities']['drop'], ['ALL'])
            self.assertNotIn('envFrom', container)
            self.assertNotIn('secretKeyRef', json.dumps(container))
        self.assertTrue(all('hostPath' not in v and 'secret' not in v for v in pod['volumes']))
        self.assertNotIn('DATABASE_URL', json.dumps(docs))
        self.assertNotIn('www-1694', json.dumps(docs))
        self.assertIn('chmod 0700 /ipc/private', pod['initContainers'][0]['args'][0])

    def test_default_deny_and_exact_preview_relay_egress(self):
        docs = self.objects('--set', 'relayAddresses[1]=8.8.8.8')
        policy = next(d for d in docs if d['kind'] == 'NetworkPolicy')['spec']
        self.assertEqual(policy['podSelector'], {})
        self.assertEqual(policy['policyTypes'], ['Ingress', 'Egress'])
        self.assertEqual(policy['ingress'], [])
        self.assertEqual(policy['egress'], [{
            'to': [{'ipBlock': {'cidr': '1.1.1.1/32'}}, {'ipBlock': {'cidr': '8.8.8.8/32'}}],
            'ports': [{'protocol': 'TCP', 'port': 3001}],
        }])
        for peer in policy['egress'][0]['to']:
            self.assertTrue(ipaddress.ip_network(peer['ipBlock']['cidr']).is_global)
        topology = json.loads(next(d for d in docs if d['kind'] == 'ConfigMap')['data']['topology.json'])
        self.assertEqual(
            [f"{p['address']}/32" for p in topology['bootstrapPeers'] if p['port'] == 3001],
            [peer['ipBlock']['cidr'] for peer in policy['egress'][0]['to']],
        )

    def test_budgets_and_non_destructive_sync_probes(self):
        docs = self.objects()
        sts = next(d for d in docs if d['kind'] == 'StatefulSet')
        node, adder = sts['spec']['template']['spec']['containers']
        self.assertEqual(node['resources']['limits']['memory'], '8Gi')
        self.assertEqual(node['resources']['limits']['cpu'], '4')
        self.assertEqual(adder['resources']['limits']['memory'], '512Mi')
        for key in ['startupProbe', 'livenessProbe']:
            self.assertEqual(node[key]['httpGet']['path'], '/healthz')
        self.assertEqual(node['readinessProbe']['httpGet']['path'], '/readyz')
        quota = next(d for d in docs if d['kind'] == 'ResourceQuota')['spec']['hard']
        self.assertEqual(quota['pods'], '1')
        self.assertEqual(quota['requests.storage'], '61Gi')
        self.assertEqual(quota['persistentvolumeclaims'], '2')
        self.assertEqual(quota['limits.cpu'], '4500m')
        for key in ['services', 'services.loadbalancers', 'services.nodeports',
                    'count/ingresses.networking.k8s.io']:
            self.assertEqual(quota[key], '0', key)

    def test_rejects_unscoped_or_unsafe_overrides(self):
        invalid = [
            ('--set', 'storageClass='), ('--set-json', 'relayAddresses=[]'),
            ('--set', 'replicaCount=2'), ('--set', 'network=mainnet'),
            ('--set', 'image=ghcr.io/blinklabs-io/dingo:latest'),
            ('--set', 'resources.limits.cpu=50'), ('--set', 'running=yes'),
        ]
        for ip in ['127.0.0.1', '10.0.0.1', '172.16.0.1', '192.168.1.1',
                   '169.254.169.254', '0.0.0.0', '224.0.0.1', '100.64.0.1',
                   '192.0.2.1', '198.51.100.1', '203.0.113.1', '198.18.0.1',
                   '240.0.0.1', '255.255.255.255', '1.1.1.1/0', 'relay.local',
                   '1.2.3.999', '::1']:
            invalid.append(('--set', 'relayAddresses[0]=' + ip))
        for ip, cidr in [('100.64.0.1', '100.64.0.0/10'), ('198.19.255.255', '198.18.0.0/15'),
                         ('255.255.255.255', '224.0.0.0/3')]:
            with self.subTest(reserved=ip):
                result = render('--set', 'relayAddresses[0]=' + ip)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn(f'{ip} is in reserved range {cidr}', result.stderr)
        for ip in ['100.63.255.255', '100.128.0.0', '172.15.255.255', '172.32.0.0',
                   '192.0.1.1', '192.169.0.1', '198.17.255.255', '198.20.0.0',
                   '223.255.255.255']:
            with self.subTest(public_boundary=ip):
                result = render('--set', 'relayAddresses[0]=' + ip)
                self.assertEqual(result.returncode, 0, result.stderr)
        for override in invalid:
            with self.subTest(override=override):
                self.assertNotEqual(render(*override).returncode, 0)
        for namespace, release in [('voltaire', NAME), ('voltaire-preview', NAME),
                                   ('default', NAME)]:
            with self.subTest(namespace=namespace, release=release):
                self.assertNotEqual(render(namespace=namespace, release=release).returncode, 0)


if __name__ == '__main__':
    unittest.main()
