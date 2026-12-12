"""Contracts for safe redundant-pipeline cancellation (no network or cluster)."""
from pathlib import Path
import re
import subprocess
import tempfile
import unittest

import yaml

ROOT = Path(__file__).resolve().parents[2]


# Snapshot before adding workflow: CI clones need no target-branch history.
ORIGINAL_JOB_RULES = {'build_frontend': [{'if': '$DEPLOY_WEBSITE == "true"'}],
 'build_backend': [{'if': '$DEPLOY_WEBSITE == "true"'}],
 'build_queue_backend': [{'if': '$DEPLOY_WEBSITE == "true"'}],
 'app-preview': [{'if': "$DEPLOY_WEBSITE == 'true'", 'when': 'manual'}],
 'production': [{'if': '$CI_COMMIT_BRANCH == "main" && ($DEPLOY_WEBSITE == "true")',
                 'when': 'manual'}],
 'test_deploy_config': [{'if': '$CI_PIPELINE_SOURCE == "merge_request_event"'},
                        {'if': '$CI_COMMIT_BRANCH'}],
 'release': [{'if': '$CI_COMMIT_MESSAGE =~ /^chore\\(release\\): /', 'when': 'never'},
             {'if': '$CI_PIPELINE_SOURCE == "push" && $CI_COMMIT_BRANCH == "main"'}],
 'mirror_to_github': [{'if': '($CI_COMMIT_BRANCH == "main" || $CI_COMMIT_BRANCH == "dev") && '
                             '($CI_PIPELINE_SOURCE == "push" || $CI_PIPELINE_SOURCE == "web")'}],
 'ui-chrome-tests': [{'if': '$CI_PIPELINE_SOURCE == "merge_request_event" && '
                            '($CI_MERGE_REQUEST_TARGET_BRANCH_NAME == "release/2.0.0" || '
                            '$CI_MERGE_REQUEST_TARGET_BRANCH_NAME == "dev")'},
                     {'if': '$CI_PIPELINE_SOURCE == "push" && ($CI_COMMIT_BRANCH == '
                            '"release/2.0.0" || $CI_COMMIT_BRANCH == "dev")'}],
 'test_shared_gateway': [{'if': '$CI_PIPELINE_SOURCE == "merge_request_event"'},
                         {'if': '$CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH'}],
 'test_cardano_quota': [{'if': '$CI_PIPELINE_SOURCE == "merge_request_event"'},
                        {'if': '$CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH'}],
 'test_frontend': [{'if': '$CI_PIPELINE_SOURCE == "merge_request_event" && '
                          '($CI_MERGE_REQUEST_TARGET_BRANCH_NAME == "release/2.0.0" || '
                          '$CI_MERGE_REQUEST_TARGET_BRANCH_NAME == "dev")'},
                   {'if': '$CI_PIPELINE_SOURCE == "push" && ($CI_COMMIT_BRANCH == "release/2.0.0" '
                          '|| $CI_COMMIT_BRANCH == "dev")'}],
 'weblate_screenshots': [{'if': '$CI_COMMIT_BRANCH == "release/2.0.0" && $CI_COMMIT_REF_PROTECTED == "true" && $DEPLOY_WEBSITE == "true"', 'when': 'manual', 'allow_failure': True}],
 'test_frontend_unit': [{'if': '$CI_PIPELINE_SOURCE == "merge_request_event" && '
                               '($CI_MERGE_REQUEST_TARGET_BRANCH_NAME == "release/2.0.0" || '
                               '$CI_MERGE_REQUEST_TARGET_BRANCH_NAME == "dev")'},
                        {'if': '$CI_PIPELINE_SOURCE == "push" && ($CI_COMMIT_BRANCH == '
                               '"release/2.0.0" || $CI_COMMIT_BRANCH == "dev")'}]}


class Loader(yaml.SafeLoader):
    pass


Loader.add_constructor('!reference', lambda loader, node: loader.construct_sequence(node))


class AutoCancelTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.config = yaml.load((ROOT / '.gitlab-ci.yml').read_text(), Loader=Loader)


    def policy(self, **variables):
        # Evaluate this deliberately small subset of GitLab expressions.
        env = dict(CI_DEFAULT_BRANCH='main', CI_COMMIT_BRANCH='', CI_COMMIT_TAG='',
                   CI_MERGE_REQUEST_SOURCE_BRANCH_NAME='', CI_PIPELINE_SOURCE='push')
        env.update(variables)
        for rule in self.config['workflow']['rules']:
            expression = re.sub(r'\$(\w+) =~ /([^/]+)/',
                                lambda m: repr(bool(re.search(m[2], env.get(m[1], '')))),
                                rule.get('if', 'True'))
            expression = re.sub(r'\$(\w+)', lambda m: repr(env.get(m[1], '')), expression)
            if eval(expression.replace('||', ' or ').replace('&&', ' and '), {'__builtins__': {}}):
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

    def test_release_backmerge_suppression_is_scoped(self):
        mr = dict(CI_PIPELINE_SOURCE='merge_request_event',
                  CI_MERGE_REQUEST_SOURCE_BRANCH_NAME='main',
                  CI_MERGE_REQUEST_TARGET_BRANCH_NAME='dev')
        self.assertEqual(self.policy(**mr), 'suppressed')
        self.assertNotEqual(self.policy(**{**mr, 'CI_MERGE_REQUEST_TARGET_BRANCH_NAME': 'other'}), 'suppressed')
        self.assertNotEqual(self.policy(**{**mr, 'CI_MERGE_REQUEST_SOURCE_BRANCH_NAME': 'feature'}), 'suppressed')
        push = dict(CI_COMMIT_BRANCH='dev', CI_COMMIT_MESSAGE='chore(release): merge v2.0.0 back into dev')
        self.assertEqual(self.policy(**push), 'suppressed')
        self.assertNotEqual(self.policy(**{**push, 'CI_COMMIT_BRANCH': 'main'}), 'suppressed')
        self.assertNotEqual(self.policy(**{**push, 'CI_PIPELINE_SOURCE': 'web'}), 'suppressed')
        self.assertNotEqual(self.policy(CI_COMMIT_BRANCH='dev', CI_COMMIT_MESSAGE='fix: ordinary change'), 'suppressed')

    def test_default_branch_name_is_not_hardcoded(self):
        self.assertEqual(self.policy(CI_DEFAULT_BRANCH='stable', CI_COMMIT_BRANCH='stable'), 'none')
        self.assertEqual(self.policy(CI_DEFAULT_BRANCH='stable', CI_COMMIT_BRANCH='main'),
                         'interruptible')

    def test_job_safety_and_unchanged_job_rules(self):
        unsafe = {'app-preview', 'production', 'release', 'mirror_to_github',
                  'weblate_screenshots'}
        jobs = {name: job for name, job in self.config.items()
                if not name.startswith('.') and isinstance(job, dict) and 'script' in job}
        self.assertEqual(len(jobs), 14)
        self.assertIs(self.config['default']['interruptible'], True)
        for name, job in jobs.items():
            with self.subTest(job=name):
                self.assertIs(job.get('interruptible', self.config['default']['interruptible']),
                              name not in unsafe)
                if not name.startswith('build_'):
                    self.assertEqual(job.get('rules'), ORIGINAL_JOB_RULES[name])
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

    def test_builds_protect_only_canonical_shared_tag_publishers(self):
        for name in ['build_frontend', 'build_backend', 'build_queue_backend']:
            job = self.config[name]
            self.assertIs(job.get('interruptible', self.config['default']['interruptible']), True)
            rules = job['rules']
            self.assertEqual(len(rules), 2)
            self.assertIn('$DEPLOY_WEBSITE == "true"', rules[0]['if'])
            for branch in ['$CI_DEFAULT_BRANCH', '"dev"', '"release/2.0.0"']:
                self.assertIn('$CI_COMMIT_BRANCH == ' + branch, rules[0]['if'])
            self.assertIs(rules[0]['interruptible'], False)
            self.assertEqual(rules[0]['variables']['PUBLISH_LATEST'], 'true')
            self.assertEqual(rules[1], ORIGINAL_JOB_RULES[name][0])

    def test_build_scripts_publish_shared_tags_only_when_protected(self):
        for job, component in [('build_frontend', 'frontend'), ('build_backend', 'backend'),
                               ('build_queue_backend', 'queue-backend')]:
            for publish in [None, 'false', 'true']:
                with self.subTest(job=job, publish=publish), tempfile.TemporaryDirectory() as tmp:
                    work = Path(tmp)
                    (work / 'bin').mkdir()
                    (work / 'frontend').mkdir()
                    docker = work / 'bin/docker'
                    docker.write_text('#!/bin/sh\nprintf "%s\\n" "$*" >> "$DOCKER_LOG"\n')
                    docker.chmod(0o700)
                    template = work / 'template'
                    template.write_text('NEXT_PUBLIC_BASE_URL_API=dummy\n')
                    env = dict(PATH=f'{work / "bin"}:/usr/bin:/bin',
                        DOCKER_LOG=str(work / 'docker.log'), CI_REGISTRY='registry.test',
                        CI_REGISTRY_USER='dummy', CI_REGISTRY_PASSWORD='dummy',
                        CI_APPLICATION_REPOSITORY='registry.test/app',
                        CI_APPLICATION_TAG='2.0.0-12345', ENV_FILE_NEXT_PUBLIC_TEMPLATE=str(template))
                    if publish is not None:
                        env['PUBLISH_LATEST'] = publish
                    script = '\n'.join(self.config[job]['script'])
                    result = subprocess.run(['sh', '-e'], input=script, text=True,
                        cwd=work, env=env, capture_output=True, timeout=10)
                    self.assertEqual(result.returncode, 0, result.stderr)
                    commands = (work / 'docker.log').read_text().splitlines()
                    image = f'registry.test/app/1694.io-{component}'
                    self.assertEqual(any(':latest' in command for command in commands),
                                     publish == 'true')
                    if job == 'build_frontend':
                        # buildx tags and pushes in one command (registry layer cache).
                        build = [c for c in commands if c.startswith('buildx build ')]
                        self.assertEqual(len(build), 1, commands)
                        self.assertIn(f'-t {image}:2.0.0-12345', build[0])
                        self.assertIn('--push', build[0].split())
                        self.assertEqual(f'-t {image}:latest' in build[0], publish == 'true')
                        # Only the release branch exports the layer cache.
                        self.assertNotIn('--cache-to', build[0])
                        self.assertIn('buildcache-release-2-0-0', build[0])
                        continue
                    self.assertIn(f'push {image}:2.0.0-12345', commands)
                    if publish == 'true':
                        self.assertIn(f'tag {image}:2.0.0-12345 {image}:latest', commands)
                        self.assertIn(f'push {image}:latest', commands)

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
