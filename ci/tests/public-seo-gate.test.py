#!/usr/bin/env python3
"""Focused SEO entrypoint composition and fail-fast behavior, without a browser."""

import os
import subprocess
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[2]
STEPS = [
    "python3 ci/tests/chart-search-indexing.test.py",
    "python3 ci/tests/search-indexing-smoke.test.py",
    "pnpm --dir frontend test src/tests/lib/publicSeoResponse.test.ts --maxWorkers=6",
    "node ci/run-browser-tests.mjs",
]


class PublicSeoGate(unittest.TestCase):
    def run_gate(self, failing=""):
        with tempfile.TemporaryDirectory() as temporary:
            folder = Path(temporary)
            log = folder / "calls"
            for executable in ("python3", "pnpm", "node"):
                stub = folder / executable
                stub.write_text(
                    '#!/bin/sh\n'
                    f'call="{executable} $*"\n'
                    'printf "%s|%s\\n" "$call" "${CYPRESS_SPEC-}" >> "$CALLS"\n'
                    '[ "$call" != "$FAIL_STEP" ] || exit 42\n'
                )
                stub.chmod(0o700)
            result = subprocess.run(
                ["sh", str(ROOT / "ci/run-public-seo-tests.sh")],
                cwd=temporary,
                env={
                    **os.environ,
                    "PATH": f"{temporary}:{os.environ['PATH']}",
                    "CALLS": str(log),
                    "FAIL_STEP": failing,
                    "CYPRESS_SPEC": "",
                },
                capture_output=True,
                text=True,
            )
            return result.returncode, log.read_text().splitlines()

    def test_runs_existing_policies_oracle_and_focused_production_browser(self):
        code, calls = self.run_gate()
        self.assertEqual(code, 0)
        self.assertEqual(
            calls,
            [f"{step}|" for step in STEPS[:-1]]
            + [f"{STEPS[-1]}|SEO/publicResponses.cy.ts"],
        )

    def test_each_failed_stage_is_fatal_and_prevents_later_stages(self):
        for index, step in enumerate(STEPS):
            with self.subTest(step=step):
                code, calls = self.run_gate(step)
                self.assertEqual(code, 42)
                self.assertEqual(len(calls), index + 1)

    def test_guard_runs_in_existing_ci_configuration_job(self):
        config = yaml.load((ROOT / ".gitlab-ci.yml").read_text(), Loader=yaml.BaseLoader)
        self.assertIn(
            "python3 ci/tests/public-seo-gate.test.py",
            config["test_shared_gateway"]["script"],
        )


if __name__ == "__main__":
    unittest.main()
