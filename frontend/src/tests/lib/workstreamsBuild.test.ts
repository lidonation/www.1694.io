// @vitest-environment node
import { it, expect } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import content from '../../../content/workstreams.en.json';

it('rejects a bad editorial file in the same validator used by the build', () => {
  const dir = mkdtempSync(join(tmpdir(), 'workstream-validation-'));
  try {
    const file = join(dir, 'candidate.json');
    const bad = structuredClone(content);
    bad.sections[0].items[0].status = 'Invalid';
    writeFileSync(file, JSON.stringify(bad));
    const invalid = spawnSync(
      process.execPath,
      ['scripts/validate-workstreams.mjs', file],
      { encoding: 'utf8' },
    );
    expect(invalid.status).not.toBe(0);
    expect(invalid.stderr).toContain('status');
    writeFileSync(file, JSON.stringify(content));
    const valid = spawnSync(
      process.execPath,
      ['scripts/validate-workstreams.mjs', file],
      { encoding: 'utf8' },
    );
    expect(valid.status, valid.stderr).toBe(0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
