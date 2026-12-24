#!/usr/bin/env python3
"""Prove the backend timer check on copies of the real sources."""
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
SERVICE = 'backend/src/interactions/interactions.service.ts'
SETTINGS = 'packages/runtime-config/src/runtime-config.service.ts'


class BackendTimers(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        listed = subprocess.check_output(
            ['git', 'ls-files', '-z', '--cached', '--others', '--exclude-standard', '--',
             'backend/src', 'backend/package.json', 'packages'], cwd=ROOT, text=True)
        for path in set(listed.split('\0')) - {''}:
            if (ROOT / path).is_file():
                (self.root / path).parent.mkdir(parents=True, exist_ok=True)
                shutil.copy(ROOT / path, self.root / path)
        subprocess.run(['git', 'init', '-q', str(self.root)], check=True)

    def run_check(self):
        result = subprocess.run(
            ['python3', '-B', str(ROOT / 'ci/check-backend-timers.py'), '--root', str(self.root)],
            text=True, capture_output=True)
        return result.returncode, result.stderr

    def append(self, path, code):
        file = self.root / path
        file.write_text(file.read_text() + code)

    def assert_reported(self, *expected):
        code, errors = self.run_check()
        self.assertEqual(code, 1)
        for text in expected:
            self.assertIn(text, errors)

    def test_passes_on_the_repository(self):
        self.assertEqual(self.run_check(), (0, ''))

    def test_reports_every_way_to_start_recurring_work(self):
        original = (self.root / SERVICE).read_text()
        for code, rule in [
            ('@Interval(60_000)\n', 'scheduler decorator'),
            ("@Cron('0 * * * *')\n", 'scheduler decorator'),
            ('@Timeout(5000)\n', 'scheduler decorator'),
            ("import { Interval as Every } from '@nestjs/schedule';\n", 'scheduler package'),
            ('setInterval(() => {}, 1000);\n', 'setInterval'),
            ('const every = globalThis.setInterval;\n', 'setInterval'),
            ('/* poll */ setInterval(poll, 1000);\n', 'setInterval'),
            ('  async onModuleInit() {\n', 'start-up hook'),
            ('  onApplicationBootstrap(): void {\n', 'start-up hook'),
            ('  override async onModuleInit() {\n', 'start-up hook'),
            ('  protected readonly onModuleInit = async () => {\n', 'start-up hook'),
            ("import { CronJob } from 'cron/dist';\n", 'scheduler package'),
            ("import { firstValueFrom, interval } from 'rxjs';\n", 'rxjs timer'),
            ("import { timer as later } from 'rxjs';\n", 'rxjs timer'),
        ]:
            with self.subTest(code=code):
                line = original.count('\n') + 1
                (self.root / SERVICE).write_text(original + code)
                self.assert_reported(f'{SERVICE}:{line}: {rule}')

    def test_reports_a_shared_package_and_a_second_timer_in_a_listed_file(self):
        self.append('packages/mail/src/feedback-mail.ts', '\nsetInterval(poll, 1);\n')
        self.append(SETTINGS, '\nsetInterval(poll, 1);\n')
        self.assert_reported('packages/mail/src/feedback-mail.ts:', f'{SETTINGS}:')

    def test_reports_the_package_and_a_listed_timer_that_is_gone(self):
        manifest = self.root / 'backend/package.json'
        package = json.loads(manifest.read_text())
        package['dependencies']['@nestjs/schedule'] = '12.0.4'
        manifest.write_text(json.dumps(package))
        settings = self.root / SETTINGS
        settings.write_text(re.sub(r'(?<!typeof )setInterval', 'later', settings.read_text()))
        self.assert_reported('scheduler package @nestjs/schedule',
                             f'{SETTINGS}: setInterval is allowed but no longer used')

    def test_ignores_comments_types_and_tests(self):
        self.append(SERVICE, '\n// setInterval and @Cron are not used here\n'
                             'let timer: ReturnType<typeof setInterval>;\n')
        self.append('backend/src/app.module.graph.spec.ts', '\nsetInterval(poll, 1);\n')
        self.assertEqual(self.run_check(), (0, ''))


class RecurringJobsPage(unittest.TestCase):
    def test_lists_every_queue(self):
        jobs = json.loads((ROOT / 'queue-backend/src/scheduler/recurring-jobs.json').read_text())
        page = (ROOT / 'docs/recurring-jobs.md').read_text()
        rows = re.findall(r'^\| `([\w-]+)` \|', page, re.MULTILINE)
        self.assertEqual(len(rows), len(set(rows)))
        self.assertEqual({job['queue'] for job in jobs} - set(rows), set())


if __name__ == '__main__':
    unittest.main()
