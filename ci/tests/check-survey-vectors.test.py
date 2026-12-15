"""Portable checks for the native survey runner, without private gateway sources."""
import os
from pathlib import Path
import subprocess
import sys
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'docs/specs/ui-ux/assets/26-survey-vectors'))
import gateway_xcheck as gateway


class SurveyVectors(unittest.TestCase):
    def test_requires_source_or_token(self):
        result = subprocess.run(['sh', 'ci/check-survey-vectors.sh'], cwd=ROOT,
                                env={'PATH': os.environ['PATH']}, capture_output=True, text=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('Pass an adapter/src directory', result.stderr)

    def test_custom_answer_keeps_order_and_type(self):
        answer = {'tag': 0, 'question': 2, 'value': {'map': [
            {'k': {'string': 'order'}, 'v': {'list': [{'int': 2}, {'int': 0}]}}
        ]}}
        self.assertEqual(gateway.decoded_answer(answer), [0, 2, {'order': [2, 0]}])


if __name__ == '__main__':
    unittest.main()
