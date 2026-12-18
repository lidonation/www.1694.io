#!/usr/bin/env python3
"""The pipeline ships the private Payload CMS like the public app: offline, stubbed docker/helm/kubectl."""
from pathlib import Path
import os
import re
import subprocess
import tempfile
import unittest

import yaml

ROOT = Path(__file__).resolve().parents[2]
REGISTRY_IMAGE = 'registry.2lovelaces.io/voltaire/www.1694.io'
SHA = '0123456789abcdef0123456789abcdef01234567'
DIGEST = 'sha256:' + 'a' * 64
IMAGE = f'{REGISTRY_IMAGE}/1694-payload:{SHA}@{DIGEST}'
JOBS = ('build_payload', 'payload-preview', 'payload-production')


class Loader(yaml.SafeLoader):
    pass


Loader.add_constructor('!reference', lambda loader, node: loader.construct_sequence(node))


def matches(rule, env):
    # The narrow subset of GitLab rules this config uses.
    expression = re.sub(r'\$(\w+)', lambda m: repr(env.get(m[1], '')), rule.get('if', 'True'))
    return eval(expression.replace('||', ' or ').replace('&&', ' and '), {'__builtins__': {}})


def script(job):
    return '\n'.join(job['script'])


class PayloadPipeline(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        raw = yaml.load((ROOT / '.gitlab-ci.yml').read_text(), Loader=Loader)
        # Resolve one level of `extends`, as these jobs use it.
        cls.config = {name: {**raw.get(job.get('extends'), {}), **job} if isinstance(job, dict) else job
                      for name, job in raw.items()}

    def outcome(self, name, **variables):
        env = dict(CI_DEFAULT_BRANCH='main', CI_PIPELINE_SOURCE='push', CI_COMMIT_BRANCH='dev',
                   DEPLOY_WEBSITE='true', DEPLOY_PAYLOAD='true')
        env.update(variables)
        for rule in self.config[name]['rules']:
            if matches(rule, env):
                return rule.get('when', 'on_success'), rule.get('allow_failure', False)
        return None

    def test_scripts_parse_in_the_runner_shell(self):
        # The runner evaluates job scripts with bash in its default (non-POSIX)
        # mode, which treats a quote inside "${VAR:?message}" as quoting.
        for name in JOBS:
            with self.subTest(job=name):
                result = subprocess.run(['bash', '-n', '-c', script(self.config[name])],
                                        capture_output=True, text=True)
                self.assertEqual(result.returncode, 0, result.stderr)

    def test_ships_on_the_same_pushes_as_the_public_app_once_enabled(self):
        app = {'build_frontend': 'build_payload', 'app-preview': 'payload-preview',
               'production': 'payload-production'}
        for branch in ('dev', 'main', 'feature'):
            for source in ('push', 'merge_request_event', 'web'):
                for website in ('true', 'false'):
                    env = dict(CI_COMMIT_BRANCH=branch, CI_PIPELINE_SOURCE=source, DEPLOY_WEBSITE=website)
                    for app_job, cms_job in app.items():
                        with self.subTest(job=cms_job, **env):
                            expected = self.outcome(app_job, **env)
                            actual = self.outcome(cms_job, **env)
                            if cms_job == 'build_payload' and expected is None and branch in ('dev', 'main'):
                                # Not deploying: the image can still be built by hand, as before.
                                self.assertEqual(actual, ('manual', True))
                            else:
                                self.assertEqual(actual, expected)
        self.assertEqual(self.outcome('payload-production', CI_COMMIT_BRANCH='main'), ('manual', False))

    def test_stays_off_until_ops_enables_it(self):
        self.assertEqual(self.config['variables']['DEPLOY_PAYLOAD']['value'], 'false')
        for branch in ('dev', 'main'):
            with self.subTest(branch=branch):
                self.assertEqual(self.outcome('build_payload', CI_COMMIT_BRANCH=branch, DEPLOY_PAYLOAD='false'),
                                 ('manual', True))
                self.assertIsNone(self.outcome('payload-preview', CI_COMMIT_BRANCH=branch, DEPLOY_PAYLOAD='false'))
                self.assertIsNone(self.outcome('payload-production', CI_COMMIT_BRANCH=branch, DEPLOY_PAYLOAD='false'))

    def test_deploys_are_serialised_uncancellable_and_chained(self):
        jobs = {name: self.config[name] for name in JOBS}
        self.assertEqual(jobs['payload-preview']['stage'], 'preview')
        self.assertEqual(jobs['payload-production']['stage'], 'production')
        for name, environment, group in (('payload-preview', 'payload-preview', 'payload-preview'),
                                         ('payload-production', 'payload-production', 'payload-production')):
            with self.subTest(job=name):
                job = jobs[name]
                self.assertIs(job['interruptible'], False)
                self.assertEqual(job['resource_group'], group)
                self.assertEqual(job['environment']['name'], environment)
                self.assertEqual(job.get('retry', 0), 0)
                self.assertEqual(job['artifacts']['access'], 'developer')
        self.assertEqual(jobs['payload-preview']['needs'], [{'job': 'build_payload', 'artifacts': True}])
        self.assertEqual(jobs['payload-production']['needs'], [{'job': 'payload-preview', 'artifacts': True}])
        # The CMS never waits on, or holds up, the public app.
        for name in ('app-preview', 'production'):
            self.assertNotIn('payload', str(self.config[name]['needs']))

    def run_job(self, name, work, env):
        result = subprocess.run(['sh', '-euc', script(self.config[name])], cwd=work, env=env,
                                capture_output=True, text=True)
        return result

    def test_the_built_digest_is_what_preview_and_production_apply(self):
        with tempfile.TemporaryDirectory() as tmp:
            work = Path(tmp)
            subprocess.run(['cp', '-R', str(ROOT / 'cms'), str(ROOT / 'ci'), str(work)], check=True)
            bin_dir = work / 'stub-bin'
            bin_dir.mkdir()
            calls = work / 'calls'
            for tool, body in {
                'docker': f'printf "docker %s\\n" "$*" >> "$CALLS"\n'
                          f'[ "$1" = inspect ] && printf "%s\\n" "{REGISTRY_IMAGE}/1694-payload@{DIGEST}"\nexit 0',
                'helm': 'printf "helm %s\\n" "$*" >> "$CALLS"',
                'kubectl': 'printf "kubectl %s\\n" "$*" >> "$CALLS"',
            }.items():
                (bin_dir / tool).write_text(f'#!/bin/sh\n{body}\n')
                (bin_dir / tool).chmod(0o755)
            values = work / 'ops-values.yaml'
            values.write_text('sessionSecret: cms-session\n')
            base = {
                'PATH': f'{bin_dir}:{os.environ["PATH"]}', 'CALLS': str(calls), 'HOME': tmp,
                'CI_REGISTRY': 'registry.2lovelaces.io', 'CI_REGISTRY_USER': 'ci',
                'CI_REGISTRY_PASSWORD': 'dummy-not-a-secret', 'CI_REGISTRY_IMAGE': REGISTRY_IMAGE,
                'CI_COMMIT_SHA': SHA, 'CI_PIPELINE_URL': 'https://gitlab.example.test/-/pipelines/7',
                'KUBE_CONTEXT': 'voltaire/cluster-agent:contabo',
            }

            built = self.run_job('build_payload', work, base)
            self.assertEqual(built.returncode, 0, built.stderr)
            self.assertNotIn('dummy-not-a-secret', built.stdout + built.stderr)
            self.assertEqual(self.config['build_payload']['artifacts']['reports']['dotenv'], 'payload.env')
            self.assertEqual((work / 'payload.env').read_text(), f'PAYLOAD_IMAGE={IMAGE}\n')

            # Preview needs the environment's Ops values file before touching the cluster.
            calls.unlink()
            missing = self.run_job('payload-preview', work, {**base, 'PAYLOAD_IMAGE': IMAGE})
            self.assertNotEqual(missing.returncode, 0)
            self.assertFalse(calls.exists() and 'helm upgrade' in calls.read_text())

            preview_env = {**base, 'PAYLOAD_IMAGE': IMAGE, 'PAYLOAD_OPS_VALUES': str(values),
                           'CI_JOB_URL': 'https://gitlab.example.test/-/jobs/11'}
            preview = self.run_job('payload-preview', work, preview_env)
            self.assertEqual(preview.returncode, 0, preview.stderr)
            log = calls.read_text()
            self.assertIn('kubectl config use-context voltaire/cluster-agent:contabo', log)
            self.assertIn('helm template cms', log)
            self.assertRegex(log, r'helm upgrade --install cms \S+ --kube-context voltaire/cluster-agent:contabo '
                                  r'--namespace voltaire-preview .*--set-string image=' + re.escape(IMAGE)
                             + r' --description change https://gitlab.example.test/-/pipelines/7 --wait')
            self.assertEqual(self.config['payload-preview']['artifacts']['reports']['dotenv'], 'payload-preview.env')
            evidence = dict(line.split('=', 1) for line in (work / 'payload-preview.env').read_text().splitlines())
            self.assertEqual(evidence, {'PAYLOAD_IMAGE': IMAGE, 'PAYLOAD_PREVIEW_IMAGE': IMAGE,
                                        'PAYLOAD_PREVIEW_EVIDENCE': 'https://gitlab.example.test/-/jobs/11'})

            calls.unlink()
            production = self.run_job('payload-production', work, {**base, **evidence,
                                                                   'PAYLOAD_OPS_VALUES': str(values)})
            self.assertEqual(production.returncode, 0, production.stderr)
            self.assertRegex(calls.read_text(), r'helm upgrade --install cms \S+ --kube-context \S+ '
                                                r'--namespace voltaire .*--description change '
                                                r'https://gitlab.example.test/-/pipelines/7; preview evidence '
                                                r'https://gitlab.example.test/-/jobs/11 --wait')

            # Without a Preview record from this pipeline, production refuses.
            calls.unlink()
            refused = self.run_job('payload-production', work, {**base, 'PAYLOAD_IMAGE': IMAGE,
                                                                'PAYLOAD_OPS_VALUES': str(values)})
            self.assertNotEqual(refused.returncode, 0)
            self.assertNotIn('helm upgrade', calls.read_text() if calls.exists() else '')


if __name__ == '__main__':
    unittest.main()
