"""Contracts for safe redundant-pipeline cancellation (no network or cluster)."""
from pathlib import Path
import re
import subprocess
import tempfile
import unittest

import yaml

ROOT = Path(__file__).resolve().parents[2]


TEST_JOBS = {'test_deploy_config', 'test_shared_gateway', 'test_cardano_quota',
             'test_frontend', 'test_frontend_unit', 'ui-chrome-tests', 'test_survey_vectors'}
GATEWAY_VECTOR_JOB = 'test_survey_gateway_vectors'
IMAGE_JOBS = {'build_frontend', 'build_backend', 'build_queue_backend'}
# CMS checks run only on MRs and feature pushes that touch it (rules: changes).
CMS_TEST_JOBS = {'test_payload_chart', 'test_payload'}
PAYLOAD_DEPLOY_JOBS = {'build_payload', 'payload-preview'}
MANUAL_JOBS = {'production', 'weblate_screenshots', 'build_payload', 'payload-production'}


# Default to a change touching both stacks; path-specific cases pass their own.
def matches(rule, env, changed=('frontend/package.json', 'cms/package.json')):
    # The config uses literal paths and GitLab's recursive directory globs only.
    if 'changes' in rule and not any(
        path.startswith(pattern[:-4]) if pattern.endswith('/**/*') else path == pattern
        for path in changed for pattern in rule['changes']
    ):
        return False
    # Evaluate the narrow subset of GitLab rules used by this config.
    expression = re.sub(r'\$(\w+) =~ /([^/]+)/',
                        lambda m: repr(bool(re.search(m[2], env.get(m[1], '')))),
                        rule.get('if', 'True'))
    expression = re.sub(r'\$(\w+)', lambda m: repr(env.get(m[1], '')), expression)
    return eval(expression.replace('||', ' or ').replace('&&', ' and '), {'__builtins__': {}})


class Loader(yaml.SafeLoader):
    pass


Loader.add_constructor('!reference', lambda loader, node: loader.construct_sequence(node))


class AutoCancelTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.config = yaml.load((ROOT / '.gitlab-ci.yml').read_text(), Loader=Loader)


    def policy(self, **variables):
        env = dict(CI_DEFAULT_BRANCH='main', CI_PIPELINE_SOURCE='push')
        env.update(variables)
        for rule in self.config['workflow']['rules']:
            if matches(rule, env):
                if rule['when'] == 'never':
                    return 'suppressed'
                self.assertEqual(rule['when'], 'always')
                return rule.get('auto_cancel', self.config['workflow']['auto_cancel'])['on_new_commit']
        self.fail('Every previously allowed source must match a rule')

    def test_policy_matrix(self):
        for source in ['push', 'merge_request_event', 'web', 'api', 'schedule',
                       'trigger', 'pipeline', 'parent_pipeline', 'external', 'chat']:
            for branch in ['', 'main', 'feature', 'release/2.0.0']:
                for tag in ['', 'v2.0.0']:
                    protected = tag or branch == 'main' or source in ['web', 'api', 'schedule']
                    eligible = source == 'merge_request_event' or bool(branch)
                    with self.subTest(source=source, branch=branch, tag=tag):
                        self.assertEqual(self.policy(CI_PIPELINE_SOURCE=source,
                            CI_COMMIT_BRANCH=branch, CI_COMMIT_TAG=tag),
                            'interruptible' if eligible and not protected else 'none')
        self.assertEqual(self.policy(CI_PIPELINE_SOURCE='merge_request_event',
                         CI_MERGE_REQUEST_SOURCE_BRANCH_NAME='main'), 'none')

    def test_release_backmerge_has_an_authoritative_mr_pipeline(self):
        mr = dict(CI_PIPELINE_SOURCE='merge_request_event', CI_DEFAULT_BRANCH='main',
                  CI_MERGE_REQUEST_SOURCE_BRANCH_NAME='main',
                  CI_MERGE_REQUEST_TARGET_BRANCH_NAME='dev')
        self.assertEqual(self.policy(**mr), 'none')
        mr.update(CI_MERGE_REQUEST_PROJECT_ID='13', CI_MERGE_REQUEST_SOURCE_PROJECT_ID='13')
        self.assertEqual(self.started_jobs(mr), {'release_sync'})
        mr['CI_MERGE_REQUEST_SOURCE_BRANCH_NAME'] = 'release-sync-v2.24.0'
        self.assertEqual(self.policy(CI_COMMIT_BRANCH='release-sync-v2.24.0'), 'suppressed')
        # release.py merges the snapshot itself; its MR runs no pipeline.
        self.assertEqual(self.policy(**mr), 'suppressed')
        # The release commit on main rebuilds nothing; the previous main pipeline deploys.
        self.assertEqual(self.policy(CI_PIPELINE_SOURCE='push', CI_COMMIT_BRANCH='main',
                         CI_COMMIT_MESSAGE='chore(release): 2.26.0'), 'suppressed')
        self.assertEqual(self.policy(CI_PIPELINE_SOURCE='push', CI_COMMIT_BRANCH='main',
                         CI_COMMIT_MESSAGE="Merge branch 'dev' into 'main'"), 'none')
        for change in [dict(CI_MERGE_REQUEST_SOURCE_PROJECT_ID='99'),
                       dict(CI_MERGE_REQUEST_TARGET_BRANCH_NAME='main'),
                       dict(CI_MERGE_REQUEST_SOURCE_BRANCH_NAME='release-sync-v2.24.0-fix')]:
            self.assertEqual(self.started_jobs({**mr, **change}), TEST_JOBS | CMS_TEST_JOBS)

    def started_jobs(self, mr):
        # Allowlist: any other job (a new build, deploy or mirror) must not start here.
        started = set()
        for name, job in self.config.items():
            if isinstance(job, dict) and 'script' in job and not name.startswith('.'):
                rule = next((rule for rule in job.get('rules', []) if matches(rule, mr)), None)
                if rule is not None and rule.get('when') != 'never':
                    started.add(name)
        return started

    def test_release_backmerge_push_suppression_is_scoped(self):
        push = dict(CI_COMMIT_BRANCH='dev', CI_COMMIT_MESSAGE='chore(release): merge v2.0.0 back into dev')
        self.assertEqual(self.policy(**push), 'suppressed')
        self.assertNotEqual(self.policy(**{**push, 'CI_COMMIT_BRANCH': 'main'}), 'suppressed')
        self.assertNotEqual(self.policy(**{**push, 'CI_PIPELINE_SOURCE': 'web'}), 'suppressed')
        self.assertNotEqual(self.policy(CI_COMMIT_BRANCH='dev', CI_COMMIT_MESSAGE='fix: ordinary change'), 'suppressed')

    def test_default_branch_name_is_not_hardcoded(self):
        self.assertEqual(self.policy(CI_DEFAULT_BRANCH='stable', CI_COMMIT_BRANCH='stable'), 'none')
        self.assertEqual(self.policy(CI_DEFAULT_BRANCH='stable', CI_COMMIT_BRANCH='main'),
                         'interruptible')

    def test_job_cancellation_safety(self):
        unsafe = {'app-preview', 'production', 'release', 'mirror_to_github',
                  'weblate_screenshots', 'payload-preview', 'payload-production'}
        jobs = {name: job for name, job in self.config.items()
                if not name.startswith('.') and isinstance(job, dict) and 'script' in job}
        self.assertEqual(len(jobs), 22)
        default_interruptible = self.config['default']['interruptible']
        self.assertIs(default_interruptible, True)
        for name, job in jobs.items():
            with self.subTest(job=name):
                parent = self.config.get(job.get('extends'), {})
                interruptible = job.get('interruptible', parent.get('interruptible', default_interruptible))
                self.assertIs(interruptible, name not in unsafe)
                if name in {'test_survey_vectors', GATEWAY_VECTOR_JOB}:
                    for rule in job['rules']:
                        self.assertIs(rule.get('interruptible', interruptible), True)
        self.assertNotIn('include', self.config)
        self.assertFalse(any('trigger' in job for job in jobs.values()))

    def test_open_mr_suppresses_only_duplicate_feature_pushes(self):
        for source in ['push', 'web', 'api', 'schedule', 'trigger', 'pipeline',
                       'parent_pipeline', 'merge_request_event']:
            for branch in ['feature', 'main', 'dev', 'release/2.0.0']:
                with self.subTest(source=source, branch=branch):
                    result = self.policy(CI_PIPELINE_SOURCE=source,
                        CI_COMMIT_BRANCH=branch, CI_OPEN_MERGE_REQUESTS='project!648')
                    self.assertEqual(result == 'suppressed',
                        source == 'push' and branch == 'feature')
        self.assertNotEqual(self.policy(CI_COMMIT_BRANCH='feature'), 'suppressed')
        self.assertEqual(self.policy(CI_COMMIT_BRANCH='feature', CI_COMMIT_TAG='v2',
                                    CI_OPEN_MERGE_REQUESTS='project!648'), 'none')

    def test_branch_pipeline_job_matrix(self):
        dev_jobs = TEST_JOBS | {'mirror_to_github'}
        trusted_dev_jobs = dev_jobs | {GATEWAY_VECTOR_JOB}
        # Default to the canonical project and a protected ref; vary each gateway condition independently.
        cms_build = {'build_payload'}
        payload_on = dict(DEPLOY_PAYLOAD='true')
        expected = [
            ('push', 'feature', True, TEST_JOBS | CMS_TEST_JOBS),
            ('push', 'release/2.0.0', True, TEST_JOBS | CMS_TEST_JOBS),
            ('merge_request_event', '', True, TEST_JOBS | CMS_TEST_JOBS),
            ('push', 'dev', True, trusted_dev_jobs | {'build_frontend'} | {'app-preview'} | cms_build),
            ('push', 'main', True, {'build_frontend'} | {'app-preview', 'production', 'release', 'mirror_to_github'}
             | cms_build),
            ('push', 'dev', True, trusted_dev_jobs | {'build_frontend'} | {'app-preview'} | PAYLOAD_DEPLOY_JOBS,
             payload_on),
            ('push', 'main', True, {'build_frontend'} | {'app-preview', 'production', 'release', 'mirror_to_github'}
             | PAYLOAD_DEPLOY_JOBS | {'payload-production'}, payload_on),
            ('push', 'dev', False, trusted_dev_jobs | cms_build),
            ('push', 'dev', False, trusted_dev_jobs | PAYLOAD_DEPLOY_JOBS, payload_on),
            ('push', 'dev', False, dev_jobs | cms_build, dict(CI_COMMIT_REF_PROTECTED='false')),
            ('push', 'dev', False, dev_jobs | cms_build, dict(CI_PROJECT_PATH='fork/www.1694.io')),
            ('push', 'main', False, {'release', 'mirror_to_github'} | cms_build),
            ('push', '', True, set(), dict(CI_COMMIT_TAG='v2.0.0')),
            ('web', 'main', True, {'mirror_to_github', 'weblate_screenshots'}),
            ('web', 'main', True, {'mirror_to_github'}, dict(CI_COMMIT_REF_PROTECTED='false')),
            ('web', 'dev', True, {'mirror_to_github'}),
            ('web', 'release/2.0.0', True, set()),
            ('api', 'dev', True, set()),
            ('schedule', 'dev', True, set()),
        ]
        jobs = {name: job for name, job in self.config.items()
                if not name.startswith('.') and isinstance(job, dict) and 'script' in job}
        for source, branch, deploy, wanted, *overrides in expected:
            env = dict(CI_PIPELINE_SOURCE=source, CI_COMMIT_BRANCH=branch, CI_DEFAULT_BRANCH='main',
                       CI_PROJECT_PATH='voltaire/www.1694.io', CI_COMMIT_REF_PROTECTED='true',
                       DEPLOY_WEBSITE=str(deploy).lower())
            if overrides:
                env.update(overrides[0])
            with self.subTest(**env):
                actual = {}
                for name, job in jobs.items():
                    rule = next((rule for rule in job['rules'] if matches(rule, env)), {})
                    if rule and rule.get('when') != 'never':
                        actual[name] = rule.get('when', 'on_success')
                manual = MANUAL_JOBS - ({'build_payload'} if 'payload-preview' in wanted else set())
                self.assertEqual(actual, {name: 'manual' if name in manual
                                          else 'on_success' for name in wanted})

    def test_component_paths_and_main_overrides(self):
        # Per-service builds (Refs #758): frontend rebuilds on frontend inputs
        # plus every backend/cms/docs file its Dockerfile COPYs; backend on
        # backend inputs; queue on queue inputs plus backend (its initContainer
        # runs the backend image). The deploy gate (app-preview) follows the
        # broad frontend rule so any web change still deploys.
        frontend_jobs = {'build_frontend', 'app-preview'}
        backend_jobs = {'build_backend', 'build_queue_backend', 'app-preview'}
        queue_jobs = {'build_queue_backend', 'app-preview'}
        web = IMAGE_JOBS | {'app-preview'}
        cms = PAYLOAD_DEPLOY_JOBS
        deploy_jobs = web | cms | {'production', 'payload-production'}
        path_cases = {
            'README.md': set(),
            # CI-only edits rebuild nothing; FORCE_DEPLOY_* covers a manual rebuild.
            '.gitlab-ci.yml': set(),
            'docs/specs/ui-ux/assets/tokens.json': web,
            'frontend/src/app/page.tsx': frontend_jobs,
            'backend/package.json': backend_jobs,
            'backend/src/activity/activity.types.ts': backend_jobs | frontend_jobs,
            'backend/src/common/drep-votes.types.ts': backend_jobs | frontend_jobs,
            'backend/src/funding-groups/data/catalogue.json': backend_jobs | frontend_jobs,
            'queue-backend/src/jobs/job.ts': queue_jobs,
            'chart/values.prod.yaml': web,
            'ci/check-ipfs-settings.sh': web,
            'cms/chart/values.yaml': cms,
            'cms/src/site-display.contract.ts': web | cms,
            'frontend/content/groups.json': frontend_jobs | cms,
            '.dockerignore': web | cms,
            'ci/select-kube-context.sh': web | cms,
        }
        for branch in ('dev', 'main'):
            for source in ('push', 'web', 'api', 'schedule'):
                for force_web, force_cms in (('false', 'false'), ('true', 'false'),
                                             ('false', 'true'), ('true', 'true')):
                    env = dict(CI_COMMIT_BRANCH=branch, CI_PIPELINE_SOURCE=source,
                               DEPLOY_WEBSITE='true', DEPLOY_PAYLOAD='true',
                               FORCE_DEPLOY_WEBSITE=force_web, FORCE_DEPLOY_PAYLOAD=force_cms)
                    for path, changed_jobs in path_cases.items():
                        with self.subTest(path=path, **env):
                            wanted = changed_jobs.copy() if source == 'push' else set()
                            if branch == 'main' and source in ('web', 'api'):
                                if force_web == 'true':
                                    wanted |= web
                                if force_cms == 'true':
                                    wanted |= cms
                            if branch == 'dev' and source == 'push' and force_web == 'true':
                                # Dev force_push: no force rule matches push, but
                                # document the intent (full rebuild) explicitly.
                                wanted |= set()
                            if branch == 'main':
                                if 'app-preview' in wanted:
                                    wanted.add('production')
                                if cms <= wanted:
                                    wanted.add('payload-production')
                            actual = {}
                            for name in deploy_jobs:
                                job = self.config[name]
                                rule = next((r for r in job['rules'] if matches(r, env, (path,))), {})
                                if rule and rule.get('when') != 'never':
                                    actual[name] = rule.get('when', 'on_success')
                                    for need in job.get('needs', []):
                                        if isinstance(need, dict) and need.get('optional'):
                                            continue
                                        need_name = need['job'] if isinstance(need, dict) else need
                                        self.assertIn(need_name, wanted)
                            self.assertEqual(actual, {name: 'manual' if name.endswith('production')
                                                      else 'on_success' for name in wanted})

    def test_checks_run_only_for_their_stack(self):
        web_checks = TEST_JOBS | {GATEWAY_VECTOR_JOB}
        cases = {
            'cms/src/collections/Posts.ts': CMS_TEST_JOBS,
            'frontend/src/app/page.tsx': web_checks,
            'README.md': set(),
            '.gitlab-ci.yml': web_checks | CMS_TEST_JOBS,
        }
        for source, branch in (('merge_request_event', ''), ('push', 'feature'), ('push', 'dev')):
            env = dict(CI_PIPELINE_SOURCE=source, CI_COMMIT_BRANCH=branch, CI_DEFAULT_BRANCH='main',
                       CI_PROJECT_PATH='voltaire/www.1694.io', CI_COMMIT_REF_PROTECTED='true')
            for path, wanted in cases.items():
                with self.subTest(path=path, source=source, branch=branch):
                    if branch == 'dev':
                        wanted = wanted - CMS_TEST_JOBS  # CMS checks gate MRs, not dev.
                    else:
                        wanted = wanted - {GATEWAY_VECTOR_JOB}
                    actual = set()
                    for name in web_checks | CMS_TEST_JOBS:
                        rule = next((r for r in self.config[name]['rules']
                                     if matches(r, env, (path,))), None)
                        if rule is not None and rule.get('when') != 'never':
                            actual.add(name)
                    self.assertEqual(actual, wanted)

    def test_tests_gate_images_and_preview_gates_production(self):
        self.assertEqual(self.config['stages'], ['test', 'build', 'preview', 'production'])
        for name in TEST_JOBS | {GATEWAY_VECTOR_JOB}:
            with self.subTest(job=name):
                job = self.config[name]
                parent = self.config.get(job.get('extends'), {})
                self.assertEqual(job.get('stage', parent.get('stage')), 'test')
                self.assertFalse(job.get('allow_failure', parent.get('allow_failure', False)))
        for name in IMAGE_JOBS:
            job = self.config[name]
            self.assertEqual(job['stage'], 'build')
            self.assertNotIn('needs', job)  # Keep GitLab's preceding-stage success gate.
            for rule in job['rules']:
                self.assertIs(rule['interruptible'], False)
            self.assertNotIn(':latest', '\n'.join(job['script']))
        preview = self.config['app-preview']
        self.assertEqual({need['job'] for need in preview['needs']}, IMAGE_JOBS)
        for need in preview['needs']:
            self.assertTrue(need.get('optional'), need)
            self.assertTrue(need.get('artifacts'), need)
        # service-tags.env chains the per-service tags to production (Refs #758).
        self.assertEqual(preview['artifacts']['reports']['dotenv'], 'service-tags.env')
        self.assertEqual(preview['resource_group'], 'preview')
        self.assertEqual(self.config['production']['needs'], [{'job': 'app-preview', 'artifacts': True}])

    def test_frontend_build_pushes_the_pipeline_tag_only(self):
        with tempfile.TemporaryDirectory() as tmp:
            work = Path(tmp)
            (work / 'frontend').mkdir()
            docker = work / 'docker'
            docker.write_text('#!/bin/sh\nprintf "%s\\n" "$*" >> "$DOCKER_LOG"\n')
            docker.chmod(0o700)
            template = work / 'template'
            template.write_text('NEXT_PUBLIC_BASE_URL_API=dummy\n')
            env = dict(PATH=f'{work}:/usr/bin:/bin', DOCKER_LOG=str(work / 'docker.log'),
                       CI_REGISTRY='registry.test', CI_REGISTRY_USER='dummy', CI_REGISTRY_PASSWORD='dummy',
                       CI_APPLICATION_REPOSITORY='registry.test/app', CI_APPLICATION_TAG='2.0.0-12345',
                       ENV_FILE_NEXT_PUBLIC_TEMPLATE=str(template))
            script = '\n'.join(self.config['build_frontend']['script'])
            result = subprocess.run(['sh', '-e'], input=script, text=True, cwd=work,
                                    env=env, capture_output=True, timeout=10)
            self.assertEqual(result.returncode, 0, result.stderr)
            commands = (work / 'docker.log').read_text().splitlines()
            build = [cmd for cmd in commands if cmd.startswith('buildx build ')]
            self.assertEqual(len(build), 1, commands)
            self.assertIn('-t registry.test/app/1694.io-frontend:2.0.0-12345', build[0])
            self.assertIn('--push', build[0].split())
            self.assertIn('buildcache-release-2-0-0', build[0])
            self.assertNotIn('--cache-to', build[0])
            self.assertFalse(any(':latest' in cmd for cmd in commands))

    def test_expressions_stay_below_gitlab_limit(self):
        def walk(value):
            if isinstance(value, dict):
                if 'if' in value:
                    self.assertLess(len(value['if'].split('||')), 24)
                for child in value.values():
                    walk(child)
            elif isinstance(value, list):
                for child in value:
                    walk(child)
        walk(self.config)


if __name__ == '__main__':
    unittest.main()
