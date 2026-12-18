import copy
import json
from pathlib import Path
import subprocess
import sys
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / 'payload-rollout-snapshot.py'


def resource(kind, name, uid, owner=None, **fields):
    metadata = {'name': name, 'uid': uid, 'namespace': 'test'}
    if owner:
        metadata['ownerReferences'] = [dict(kind=owner[0], uid=owner[1], controller=True)]
    return dict(kind=kind, metadata=metadata, **fields)


def fixture():
    deploy = resource('Deployment', 'frontend', 'deploy', spec={'replicas': 2, 'template': {'spec': {
        'containers': [{'name': 'app', 'image': 'registry/app:1', 'env': [{'name': 'PRIVATE', 'value': 'omitted'}]}],
    }}}, status={'replicas': 2, 'availableReplicas': 2, 'updatedReplicas': 2, 'readyReplicas': 2})
    deploy['metadata']['generation'] = deploy['status']['observedGeneration'] = 1
    rs = resource('ReplicaSet', 'frontend-rs', 'rs', ('Deployment', 'deploy'))
    pod = resource('Pod', 'frontend-a', 'pod-a', ('ReplicaSet', 'rs'), status={
        'phase': 'Running', 'conditions': [{'type': 'Ready', 'status': 'True'}],
        'containerStatuses': [{'name': 'app', 'imageID': 'registry/app@sha256:abc', 'containerID': 'runtime://a', 'restartCount': 0, 'ready': True}],
    })
    other = copy.deepcopy(pod)
    other['metadata'].update(name='frontend-b', uid='pod-b')
    other['status']['containerStatuses'][0]['containerID'] = 'runtime://b'
    unrelated = resource('Pod', 'unrelated', 'other', ('ReplicaSet', 'other-rs'))
    return [deploy, rs, pod, other, unrelated]


def run(items, *deployments):
    return subprocess.run([sys.executable, '-B', str(SCRIPT), 'test', *deployments],
                          input=json.dumps({'items': items}), text=True, capture_output=True)


class SnapshotTest(unittest.TestCase):
    def test_stable_allowlisted_output(self):
        items = fixture()
        first = run(items, 'frontend')
        self.assertEqual(first.returncode, 0, first.stderr)
        self.assertEqual(first.stdout, run(list(reversed(items)), 'frontend').stdout)
        self.assertNotIn('omitted', first.stdout)
        self.assertNotIn('unrelated', first.stdout)
        self.assertEqual([p['uid'] for p in json.loads(first.stdout)['deployments']['frontend']['pods']], ['pod-a', 'pod-b'])

    def test_detects_recreate_restart_and_image_change(self):
        before = run(fixture(), 'frontend').stdout
        for field in ('uid', 'imageID', 'containerID', 'restartCount'):
            with self.subTest(field=field):
                items = fixture()
                pod = items[2]
                if field == 'uid':
                    pod['metadata'][field] = 'replacement'
                else:
                    pod['status']['containerStatuses'][0][field] = 1 if field == 'restartCount' else 'replacement'
                after = run(items, 'frontend')
                self.assertEqual(after.returncode, 0, after.stderr)
                self.assertNotEqual(before, after.stdout)

    def test_rejects_incomplete_rollout_even_when_all_pods_are_ready(self):
        for change in ({'availableReplicas': 1}, {'replicas': 3}, {'terminatingReplicas': 1}):
            with self.subTest(change=change):
                items = fixture()
                items[0]['status'].update(change)
                result = run(items, 'frontend')
                self.assertEqual(result.returncode, 1)
                self.assertEqual(result.stdout, '')

    def test_rejects_terminating_replica_set(self):
        items = fixture()
        items[1]['metadata']['deletionTimestamp'] = '2026-12-18T06:00:00Z'
        self.assertEqual(run(items, 'frontend').returncode, 1)

    def test_refuses_missing_or_unsettled_inventory(self):
        self.assertNotEqual(run(fixture(), 'backend').returncode, 0)
        self.assertNotEqual(run(fixture()[:-2], 'frontend').returncode, 0)
        for change in ('terminating', 'unready', 'outdated', 'missing-image', 'wrong-namespace'):
            with self.subTest(change=change):
                items = fixture()
                if change == 'terminating':
                    items[2]['metadata']['deletionTimestamp'] = '2026-12-18T06:00:00Z'
                elif change == 'unready':
                    items[2]['status']['conditions'] = []
                elif change == 'outdated':
                    items[0]['metadata']['generation'] += 1
                elif change == 'missing-image':
                    items[2]['status']['containerStatuses'][0]['imageID'] = ''
                else:
                    items[2]['metadata']['namespace'] = 'wrong'
                result = run(items, 'frontend')
                self.assertNotEqual(result.returncode, 0)
                self.assertEqual(result.stdout, '')


if __name__ == '__main__':
    unittest.main()
