"""Contracts for safe redundant-pipeline cancellation (no network or cluster)."""
from pathlib import Path
import re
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
 'deploy-indexer-preview': [{'if': '$CI_PIPELINE_SOURCE == "pipeline" && $INDEXER_TAG && '
                                   '$INDEXER_SHA'}],
 'deploy-indexer-production': [{'if': '$CI_PIPELINE_SOURCE == "pipeline" && $INDEXER_TAG && '
                                      '$INDEXER_SHA && $INDEXER_TAG == "latest"'}],
 'test_deploy_config': [{'if': '$CI_PIPELINE_SOURCE == "merge_request_event"'},
                        {'if': '$CI_COMMIT_BRANCH'}],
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
            expression = re.sub(r'\$(\w+)', lambda m: repr(env.get(m[1], '')),
                                rule.get('if', 'True'))
            if eval(expression.replace('||', ' or ').replace('&&', ' and '), {'__builtins__': {}}):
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

    def test_default_branch_name_is_not_hardcoded(self):
        self.assertEqual(self.policy(CI_DEFAULT_BRANCH='stable', CI_COMMIT_BRANCH='stable'), 'none')
        self.assertEqual(self.policy(CI_DEFAULT_BRANCH='stable', CI_COMMIT_BRANCH='main'),
                         'interruptible')

    def test_job_safety_and_unchanged_job_rules(self):
        unsafe = {'build_frontend', 'build_backend', 'build_queue_backend',
                  'app-preview', 'production', 'deploy-indexer-preview',
                  'deploy-indexer-production', 'mirror_to_github'}
        jobs = {name: job for name, job in self.config.items()
                if not name.startswith('.') and isinstance(job, dict) and 'script' in job}
        self.assertEqual(len(jobs), 14)
        self.assertIs(self.config['default']['interruptible'], True)
        for name, job in jobs.items():
            with self.subTest(job=name):
                self.assertIs(job.get('interruptible', self.config['default']['interruptible']),
                              name not in unsafe)
                self.assertEqual(job.get('rules'), ORIGINAL_JOB_RULES[name])
        self.assertNotIn('include', self.config)
        self.assertFalse(any('trigger' in job for job in jobs.values()))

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
