#!/usr/bin/env python3
"""Protect the screenshot upload boundary without contacting GitLab or Weblate."""
import pathlib
import unittest
import yaml

ROOT = pathlib.Path(__file__).resolve().parents[2]
class Loader(yaml.SafeLoader):
    pass
Loader.add_constructor('!reference', lambda loader, node: loader.construct_sequence(node))

class WeblateJob(unittest.TestCase):
    def test_release_only_protected_manual_and_serialized(self):
        data = yaml.load((ROOT / '.gitlab-ci.yml').read_text(), Loader=Loader)
        job = data['weblate_screenshots']
        self.assertIs(job['interruptible'], False)
        self.assertIn('    - python3 ci/tests/weblate-screenshots.test.py', (ROOT / '.gitlab-ci.yml').read_text())
        self.assertEqual(job['needs'], [])
        self.assertEqual(job['resource_group'], 'weblate-interface-screenshots')
        # Covers capture plus one full Weblate rate-limit window on a first upload.
        self.assertEqual(job['timeout'], '2h')
        self.assertEqual(len(job['rules']), 1)
        rule = job['rules'][0]
        self.assertEqual(rule['when'], 'manual')
        self.assertIn('$CI_PIPELINE_SOURCE == "web"', rule['if'])
        self.assertIn('$CI_COMMIT_BRANCH == "release/2.0.0"', rule['if'])
        self.assertIn('$CI_COMMIT_REF_PROTECTED == "true"', rule['if'])
        script = job['script']
        capture = next(i for i, command in enumerate(script) if 'capture:weblate' in command)
        isolation = next(i for i, command in enumerate(script) if 'test:capture-production' in command)
        upload = next(i for i, command in enumerate(script) if 'upload:weblate' in command)
        self.assertLess(capture, isolation)
        self.assertLess(isolation, upload)
        self.assertIn('env -u WEBLATE_TOKEN ', script[capture])
        # Only the uploader may see the token: installs run third-party lifecycle scripts.
        for command in script:
            if 'upload:weblate' in command or command.startswith('test -n'):
                continue
            with self.subTest(command=command):
                self.assertTrue(command.startswith('env -u WEBLATE_TOKEN '))
        self.assertNotIn(':latest', job['image']['name'])

if __name__ == '__main__':
    unittest.main()
