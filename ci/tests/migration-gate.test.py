#!/usr/bin/env python3
"""Exercise the rendered backend migration init command on success and failure."""
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

import yaml

ROOT = Path(__file__).resolve().parents[2]


class MigrationGate(unittest.TestCase):
    def test_failed_migration_fails_init_container(self):
        rendered = subprocess.check_output([
            'helm', 'template', 'www-1694', './chart',
            '-f', 'chart/values.yaml', '-f', 'chart/values.prod.yaml',
            '-f', 'chart/values.contabo.yaml', '--set', 'namespace=voltaire',
            *sum((['--set-string', f'ipfs.{key}=dummy'] for key in
                  ('clusterApiUrl', 'clusterApiUser', 'clusterApiPassword', 'gatewayUrl')), []),
        ], cwd=ROOT, text=True)
        deployment, = [d for d in yaml.safe_load_all(rendered)
                       if d and d.get('kind') == 'Deployment'
                       and d['metadata']['name'] == 'www-1694-backend']
        init, = [c for c in deployment['spec']['template']['spec']['initContainers']
                 if c['name'] == 'wait-db-migrate']
        with tempfile.TemporaryDirectory() as directory:
            bindir = Path(directory)
            for name, script in [('pg_isready', 'exit 0'), ('node', 'exit "$MIGRATION_EXIT"')]:
                executable = bindir / name
                executable.write_text(f'#!/bin/sh\n{script}\n')
                executable.chmod(0o755)
            for exit_code in (0, 42):
                env = {**os.environ, 'PATH': f'{bindir}:{os.environ["PATH"]}',
                       'DATABASE_HOST': 'db', 'DATABASE_PORT': '5432',
                       'DATABASE_USERNAME': 'app', 'DATABASE_NAME': 'db',
                       'MIGRATION_EXIT': str(exit_code)}
                result = subprocess.run(init['command'], env=env, text=True, capture_output=True)
                self.assertEqual(result.returncode, exit_code, result.stdout + result.stderr)
                self.assertEqual('Migrations complete.' in result.stdout, exit_code == 0)

    def test_queue_waits_for_complete_backend_migrations(self):
        rendered = subprocess.check_output([
            'helm', 'template', 'www-1694', './chart',
            '-f', 'chart/values.yaml', '-f', 'chart/values.prod.yaml',
            '-f', 'chart/values.contabo.yaml', '--set', 'namespace=voltaire',
            *sum((['--set-string', f'ipfs.{key}=dummy'] for key in
                  ('clusterApiUrl', 'clusterApiUser', 'clusterApiPassword', 'gatewayUrl')), []),
        ], cwd=ROOT, text=True)
        docs = [d for d in yaml.safe_load_all(rendered) if d and d.get('kind') == 'Deployment']
        queue, = [d for d in docs if d['metadata']['name'] == 'www-1694-queue-backend']
        backend, = [d for d in docs if d['metadata']['name'] == 'www-1694-backend']
        init, = [c for c in queue['spec']['template']['spec']['initContainers']
                 if c['name'] == 'wait-backend-migrations']
        self.assertEqual(init['image'], backend['spec']['template']['spec']['containers'][0]['image'])
        with tempfile.TemporaryDirectory() as directory:
            bindir = Path(directory)
            (bindir / 'node').write_text('''#!/bin/sh
case "$SCENARIO" in
  error) exit 1 ;;
  empty) exit 0 ;;
  pending) echo '[ ] pending'; exit 0 ;;
  transition)
    if [ ! -e "$MARKER" ]; then touch "$MARKER"; echo '[ ] pending';
    else echo '[X] 1 complete'; fi ;;
  done) echo '[X] 1 complete' ;;
esac
''')
            (bindir / 'sleep').write_text('''#!/bin/sh
[ "$SCENARIO" = transition ] || exit 78
''')
            for path in (bindir / 'node', bindir / 'sleep'):
                path.chmod(0o755)
            for scenario, expected in [('error', 78), ('empty', 78), ('pending', 78),
                                       ('transition', 0), ('done', 0)]:
                env = {**os.environ, 'PATH': f'{bindir}:{os.environ["PATH"]}',
                       'SCENARIO': scenario, 'MARKER': str(bindir / 'marker')}
                result = subprocess.run(init['command'], env=env, text=True,
                                        capture_output=True, timeout=5)
                self.assertEqual(result.returncode, expected, scenario + result.stdout + result.stderr)


if __name__ == '__main__':
    unittest.main()
