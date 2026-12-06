#!/usr/bin/env python3
"""Offline normal/preserved Secret and env assembly contracts using dummy keys."""
import base64
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
import yaml

ROOT = Path(__file__).resolve().parents[2]
KEYS = ('BLOCKFROST_NETWORK_URL_FALLBACK', 'BLOCKFROST_NETWORK_PROJECT_ID_FALLBACK')
CHART_OWNED = ('TREASURY_DREP_TURNOUT_ENABLED',)
RETIRED_IPFS = ('IPFS_KUBO_API_URL', 'IPFS_KUBO_GATEWAY_URL')


class FallbackIsolation(unittest.TestCase):
    def test_env_preparation(self):
        with tempfile.TemporaryDirectory() as tmp:
            source, dest = Path(tmp) / 'source', Path(tmp) / 'dest'
            content = ('CARDANO_API_URL=http://preview.test/api/v0\n'
                       'CARDANO_API_PROJECT_ID=dummy-gateway-key\n'
                       'OTHER=a=b\n' + ''.join(f'{key}=obsolete\n' for key in KEYS))
            source.write_text(content)
            result = subprocess.run(['sh', str(ROOT / 'ci/prepare-cardano-env.sh'), str(source), str(dest)], capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(result.stdout, '')
            self.assertEqual(dest.read_text(), content.split(KEYS[0])[0])
            self.assertEqual(source.read_text(), content)

    def test_backend_tip_flag_is_copied_from_ci_without_duplicates(self):
        with tempfile.TemporaryDirectory() as tmp:
            source, dest = Path(tmp) / 'source', Path(tmp) / 'dest'
            content = 'OTHER=retain=me\nGOVERNANCE_TIP_GATEWAY=false\n'
            source.write_text(content)
            command = ['sh', str(ROOT / 'ci/prepare-cardano-env.sh'), str(source), str(dest)]
            cases = [
                (['--backend'], 'true', 'OTHER=retain=me\nGOVERNANCE_TIP_GATEWAY=true\n'),
                (['--backend'], '', content),
                ([], 'true', content),
            ]
            for args, flag, expected in cases:
                with self.subTest(args=args, flag=flag):
                    env = {**os.environ, 'GOVERNANCE_TIP_GATEWAY': flag}
                    result = subprocess.run(command + args, env=env, capture_output=True, text=True)
                    self.assertEqual(result.returncode, 0, result.stderr)
                    self.assertEqual(result.stdout, '')
                    self.assertEqual(dest.read_text(), expected)
                    self.assertEqual(source.read_text(), content)
            dest.unlink()
            rejected = [
                (['--backend'], 'invalid', 'GOVERNANCE_TIP_GATEWAY must be true or false'),
                (['--backed'], 'true', 'expected --backend or --backend-preview'),
                (['--backend', 'extra'], 'true', 'separate readable source and output paths are required'),
            ]
            for args, flag, message in rejected:
                with self.subTest(args=args, flag=flag):
                    env = {**os.environ, 'GOVERNANCE_TIP_GATEWAY': flag}
                    result = subprocess.run(command + args, env=env, capture_output=True, text=True)
                    self.assertNotEqual(result.returncode, 0)
                    self.assertIn(message, result.stderr)
                    self.assertFalse(dest.exists())

    def test_directory_snapshot_ci_override_is_preview_backend_only(self):
        with tempfile.TemporaryDirectory() as tmp:
            source, dest = Path(tmp) / 'source', Path(tmp) / 'dest'
            command = ['sh', str(ROOT / 'ci/prepare-cardano-env.sh'), str(source), str(dest)]
            cases = [
                (['--backend-preview'], 'true', 'false', 'true'),
                (['--backend-preview'], 'false', 'true', 'false'),
                (['--backend-preview'], '', 'false', 'false'),
                (['--backend'], 'true', 'false', 'false'),
                ([], 'true', 'false', 'false'),
            ]
            for args, flag, stored, expected in cases:
                with self.subTest(args=args, flag=flag):
                    content = f'DREP_DIRECTORY_SNAPSHOT_GATEWAY={stored}\nOTHER=retain=me\n'
                    source.write_text(content)
                    env = {**os.environ, 'DREP_DIRECTORY_SNAPSHOT_GATEWAY': flag, 'GOVERNANCE_TIP_GATEWAY': 'true'}
                    result = subprocess.run(command + args, env=env, capture_output=True, text=True)
                    self.assertEqual(result.returncode, 0, result.stderr)
                    expected_lines = ['OTHER=retain=me', f'DREP_DIRECTORY_SNAPSHOT_GATEWAY={expected}']
                    if args:
                        expected_lines.append('GOVERNANCE_TIP_GATEWAY=true')
                    self.assertCountEqual(dest.read_text().splitlines(), expected_lines)
                    self.assertEqual(source.read_text(), content)
            invalid = subprocess.run(command + ['--backend-preview'], env={**os.environ, 'DREP_DIRECTORY_SNAPSHOT_GATEWAY': 'invalid'}, capture_output=True, text=True)
            self.assertNotEqual(invalid.returncode, 0)
            self.assertIn('DREP_DIRECTORY_SNAPSHOT_GATEWAY must be true or false', invalid.stderr)

    def test_full_deploys_use_filtered_inputs(self):
        class Loader(yaml.SafeLoader):
            pass
        Loader.add_constructor('!reference', lambda loader, node: loader.construct_sequence(node))
        config = yaml.load((ROOT / '.gitlab-ci.yml').read_text(), Loader=Loader)
        for job in ('app-preview', 'production'):
            script = '\n'.join(s for s in config[job]['script'] if isinstance(s, str))
            mode = '--backend-preview' if job == 'app-preview' else '--backend'
            self.assertRegex(script, rf'sh ci/prepare-cardano-env.sh "\$ENV_FILE_BACKEND" backend/\.env\.production {mode}(?:\s|$)', job)
            self.assertIn('sh ci/prepare-cardano-env.sh "$ENV_FILE_QUEUE" queue-backend/.env.production\n', script, job)
            for component in ('BACKEND', 'QUEUE'):
                self.assertNotRegex(script, rf'(cat|cp) \"?\$ENV_FILE_{component}\b', job)

    def test_normal_and_preserved_secrets(self):
        for preserved in (False, True):
            for production in (False, True):
                with self.subTest(preserved=preserved, production=production), tempfile.TemporaryDirectory() as tmp:
                    chart = Path(tmp) / 'chart'
                    shutil.copytree(ROOT / 'chart', chart)
                    env = {'CARDANO_API_URL': 'http://preview.test/api/v0', 'CARDANO_API_PROJECT_ID': 'dummy-gateway-key', 'OTHER': 'retain=me', **{key: 'obsolete' for key in KEYS + CHART_OWNED}}
                    fixtures = {}
                    for suffix in ('backend', 'queue', 'global', 'frontend'):
                        file = chart / f'{suffix}_env'
                        file.unlink(missing_ok=True)
                        if preserved:
                            env.update({key: 'http://retired' for key in RETIRED_IPFS})
                            fixtures[suffix] = {'metadata': {'annotations': {'meta.helm.sh/release-name': 'test', 'meta.helm.sh/release-namespace': 'default'}}, 'type': 'Opaque', 'data': {k: base64.b64encode(v.encode()).decode() for k, v in env.items()}}
                        else:
                            file.write_text(''.join(f'{k}={v}\n' for k, v in env.items()))
                    values = {'namespace': 'default', 'preserveExistingAppEnv': preserved, 'testSecrets': fixtures}
                    if preserved:
                        # Mock only Kubernetes lookup. Execute real ownership validation,
                        # key filtering and every real Secret template offline.
                        helper = chart / 'templates/_preserved-env.tpl'
                        text = helper.read_text()
                        lookup = 'lookup "v1" "Secret" .root.Values.namespace (printf "%s-%s-secrets" .root.Chart.Name .suffix)'
                        self.assertEqual(text.count(lookup), 1)
                        helper.write_text(text.replace(lookup, 'index .root.Values.testSecrets .suffix'))
                    values_file = Path(tmp) / 'values.yaml'
                    values_file.write_text(yaml.safe_dump(values))
                    command = ['helm', 'template', 'test', str(chart), '--namespace', values['namespace']]
                    if production:
                        command += ['-f', str(chart / 'values.prod.yaml')]
                    command += ['-f', str(values_file)]
                    for key in ('clusterApiUrl', 'clusterApiUser', 'clusterApiPassword', 'gatewayUrl'):
                        command += ['--set-string', f'ipfs.{key}=dummy']
                    process_env = {**os.environ, 'HELM_NAMESPACE': 'ci-inherited-namespace'}
                    result = subprocess.run(command, capture_output=True, text=True, env=process_env)
                    self.assertEqual(result.returncode, 0, result.stderr)
                    docs = [doc for doc in yaml.safe_load_all(result.stdout) if doc]
                    for suffix in ('backend', 'queue', 'global', 'frontend'):
                        secret = next(d for d in docs if d['kind'] == 'Secret' and d['metadata']['name'] == f'www-1694-{suffix}-secrets')
                        data = secret['data']
                        for key in KEYS + CHART_OWNED + (RETIRED_IPFS if preserved else ()):
                            self.assertNotIn(key, data)
                        for key in ('CARDANO_API_URL', 'CARDANO_API_PROJECT_ID', 'OTHER'):
                            self.assertEqual(base64.b64decode(data[key]).decode(), env[key])
                    if preserved:
                        # Keep the real ownership check effective with an explicit release namespace.
                        fixtures['backend']['metadata']['annotations']['meta.helm.sh/release-namespace'] = 'other-owner'
                        values_file.write_text(yaml.safe_dump(values))
                        rejected = subprocess.run(command, capture_output=True, text=True, env=process_env)
                        self.assertNotEqual(rejected.returncode, 0)
                        self.assertIn('refuses an empty, invalid or differently owned Secret', rejected.stderr)



if __name__ == '__main__':
    unittest.main()
