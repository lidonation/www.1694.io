#!/usr/bin/env python3
"""Read a Kubernetes List from stdin; emit only stable rollout evidence."""

import argparse
import json
import sys


def controller_uid(resource, kind):
    return next((ref['uid'] for ref in resource['metadata'].get('ownerReferences', [])
                 if ref.get('controller') and ref['kind'] == kind), None)


def pod_identity(pod, expected_names):
    metadata, status = pod['metadata'], pod.get('status', {})
    if (metadata.get('deletionTimestamp') or status.get('phase') != 'Running'
            or not any(c['type'] == 'Ready' and c['status'] == 'True' for c in status.get('conditions', []))):
        raise ValueError('Deployment has a terminating or unready pod')
    containers = sorted(status.get('containerStatuses', []), key=lambda c: c['name'])
    if ([c['name'] for c in containers] != expected_names
            or any(not (c.get('ready') and c.get('imageID') and c.get('containerID')) for c in containers)):
        raise ValueError('Pod has missing or unready container identities')
    return {'name': metadata['name'], 'uid': metadata['uid'], 'containers': [
        {key: c[key] for key in ('name', 'imageID', 'containerID', 'restartCount')} for c in containers
    ]}


def snapshot(items, namespace, deployments):
    resources = [item for item in items if item['metadata'].get('namespace') == namespace]
    by_name = {item['metadata']['name']: item for item in resources if item['kind'] == 'Deployment'}
    result = {}
    for name in sorted(set(deployments)):
        if name not in by_name:
            raise ValueError('Requested Deployment is missing')
        deploy = by_name[name]
        metadata, spec, status = deploy['metadata'], deploy['spec'], deploy.get('status', {})
        replicas = spec['replicas']
        if (replicas < 1 or metadata.get('deletionTimestamp')
                or status.get('observedGeneration') != metadata['generation']
                or status.get('terminatingReplicas', 0) != 0
                or any(status.get(key) != replicas for key in (
                    'replicas', 'updatedReplicas', 'readyReplicas', 'availableReplicas'))):
            raise ValueError('Deployment is not settled')
        replica_sets = {rs['metadata']['uid']: rs['metadata'] for rs in resources
                        if rs['kind'] == 'ReplicaSet' and controller_uid(rs, 'Deployment') == metadata['uid']}
        pods = sorted((p for p in resources if p['kind'] == 'Pod' and controller_uid(p, 'ReplicaSet') in replica_sets),
                      key=lambda p: p['metadata']['name'])
        owners = {controller_uid(p, 'ReplicaSet') for p in pods}
        if (len(pods) != replicas or len(owners) != 1
                or any(replica_sets[uid].get('deletionTimestamp') for uid in owners)):
            raise ValueError('Deployment does not have exactly one settled pod set')
        images = {c['name']: c['image'] for c in spec['template']['spec']['containers']}
        result[name] = {'uid': metadata['uid'], 'generation': metadata['generation'], 'images': images,
                        'pods': [pod_identity(pod, sorted(images)) for pod in pods]}
    return {'namespace': namespace, 'deployments': result}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('namespace')
    parser.add_argument('deployments', nargs='+')
    args = parser.parse_args()
    try:
        evidence = snapshot(json.load(sys.stdin)['items'], args.namespace, args.deployments)
    except (KeyError, TypeError, ValueError):
        print('Cannot capture snapshot: verify namespace, deployments and pod readiness; discard this sample.', file=sys.stderr)
        return 1
    print(json.dumps(evidence, indent=2, sort_keys=True))
    return 0


if __name__ == '__main__':
    sys.exit(main())
