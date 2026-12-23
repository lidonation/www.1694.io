import importlib.util
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
CHECK = ROOT / 'ci/check-app-settings-inventory.py'
spec = importlib.util.spec_from_file_location('inventory', CHECK)
inventory = importlib.util.module_from_spec(spec)
spec.loader.exec_module(inventory)


class InventoryTest(unittest.TestCase):
    def test_discovers_new_flags_in_all_apps_and_helm_without_using_names_as_heuristics(self):
        fixtures = {
            'frontend/src/page.tsx': 'const { NEXT_PUBLIC_WIDGET: widget } = process.env;',
            'backend/src/config.ts': "this.config.get<string>(\n 'REPORT_PROVIDER', 'db')",
            'queue-backend/src/main.ts': 'process.env["WORKER_KIND"] ?? "normal"',
            'chart/templates/configmap.yaml': 'data:\n  APP_SWITCH: {{ .Values.feature | quote }}',
            'ci/deploy.sh': 'mode=${PREVIEW_APP_SWITCH:-false}',
        }
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            subprocess.run(['git', 'init', '-q', root], check=True)
            for path, content in fixtures.items():
                file = root / path
                file.parent.mkdir(parents=True, exist_ok=True)
                file.write_text(content)
            found = inventory.discover(root)
            errors = inventory.validate({'controls': [], 'excluded': []}, found, root)
            for key, path in zip(
                ['NEXT_PUBLIC_WIDGET', 'REPORT_PROVIDER', 'WORKER_KIND', 'APP_SWITCH', 'PREVIEW_APP_SWITCH'], fixtures
            ):
                self.assertIn(f'unclassified: {key} ({path})', errors)

    def test_present_but_unset_and_startup_secret_are_names_only(self):
        content = 'export EMPTY_SWITCH=\n# COMMENTED_SWITCH=off\nSTARTUP_SECRET=synthetic-private-fixture\n'
        self.assertEqual(inventory.keys_in('backend/.env.example', content), {'EMPTY_SWITCH', 'STARTUP_SECRET'})
        result = subprocess.run([sys.executable, CHECK], cwd=ROOT, capture_output=True, text=True,
                                env={'PATH': '/usr/bin:/bin', 'STARTUP_SECRET': 'synthetic-private-fixture'})
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertNotIn('synthetic-private-fixture', result.stdout + result.stderr)
        self.assertNotIn('STARTUP_SECRET', result.stdout + result.stderr)
        found = {'STARTUP_SECRET': {'backend/src/startup.ts'}}
        excluded = {'id': 'bootstrap', 'keys': ['STARTUP_SECRET'], 'owner': 'Ops',
                    'decision': 'Deployment credential only.'}
        self.assertEqual(inventory.validate({'controls': [], 'excluded': [excluded]}, found, ROOT), [])

    def test_runtime_contract_is_a_deployment_reader(self):
        content = "baseline: exactlyTrue('ONLY_IN_CONTRACT')"
        self.assertEqual(inventory.keys_in('packages/runtime-config/src/runtime-settings.contract.ts', content),
                         {'ONLY_IN_CONTRACT'})

    def test_registered_env_key_without_a_reader_is_stale(self):
        excluded = {'id': 'tooling', 'keys': ['GONE_SWITCH', 'chart.mode'], 'owner': 'Ops', 'decision': 'Example.'}
        errors = inventory.validate({'controls': [], 'excluded': [excluded]}, {}, ROOT)
        self.assertEqual(errors, ['stale: GONE_SWITCH is registered but no longer read'])

    def test_alias_and_cross_app_pair_have_one_owner_and_evidence(self):
        manifest = inventory.load_manifest(ROOT)
        controls = {c['id']: c for c in manifest['controls']}
        self.assertIn('PREVIEW_DELEGATION_STAKE_ENABLED', controls['delegation-stake']['keys'])
        turnout = controls['treasury-drep-turnout']
        self.assertEqual(turnout['keys'], ['TREASURY_DREP_TURNOUT_ENABLED'])
        self.assertTrue(any(p.startswith('frontend/') for p in turnout['consumers']))
        self.assertTrue(any(p.startswith('backend/') for p in turnout['consumers']))
        turnout.pop('migration')
        errors = inventory.validate(manifest, inventory.discover(ROOT), ROOT)
        self.assertIn('treasury-drep-turnout: live candidate requires migration coverage', errors)
        turnout['migration'] = {'approvedBy': 'Analytics', 'approvalReference': 'review/1', 'reason': 'Example'}
        turnout['consumers'] = [p for p in turnout['consumers'] if not p.endswith('/runtime-settings.contract.ts')]
        errors = inventory.validate(manifest, inventory.discover(ROOT), ROOT)
        self.assertEqual(len(errors), 1)
        self.assertIn('treasury-drep-turnout: unrecorded consumer packages/runtime-config/src/runtime-settings.contract.ts', errors[0])


if __name__ == '__main__':
    unittest.main()
