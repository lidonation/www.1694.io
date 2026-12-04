import { describe, expect, it } from 'vitest';
import type { StakeObservation } from './contract';
import { checkEvidence } from './check-evidence';

const observation = (source: string): StakeObservation => ({
  network: 'preview',
  source,
  version: 'test-fixture-v1',
  evidence: 'synthetic: not a live observation',
  blockHash: 'a'.repeat(64),
  slot: 130000000,
  epoch: 1500,
  semantics: 'epoch-snapshot',
  capturedAt: '2026-12-04T08:30:00Z',
  complete: true,
  members: { drep1: '9007199254740993' },
});
const files: Record<string, string> = {
  'candidate.json': JSON.stringify(observation('dingo')),
  'reference.json': JSON.stringify(observation('independent')),
  'broken.json': '{',
};
const read = (path: string) => {
  if (!(path in files)) throw new Error(`missing ${path}`);
  return files[path];
};
const run = (...args: string[]) => checkEvidence(args, read);

describe('offline check-evidence command (reads files only)', () => {
  it('exits 0 with the exact total for equal observations', () => {
    expect(
      run('candidate.json', 'reference.json', '2026-12-04T08:30:30Z', '60000'),
    ).toEqual({
      exitCode: 0,
      result: {
        status: 'verified',
        reason: 'equal supplied observations',
        totalLovelace: '9007199254740993',
      },
    });
  });
  it.each([
    [[]],
    [['candidate.json', 'reference.json', '2026-12-04T08:30:30Z']],
    [
      [
        'candidate.json',
        'reference.json',
        '2026-12-04T08:30:30Z',
        '60000',
        'x',
      ],
    ],
    [['candidate.json', 'missing.json', '2026-12-04T08:30:30Z', '60000']],
    [['candidate.json', 'broken.json', '2026-12-04T08:30:30Z', '60000']],
  ])('exits 1 with usage for unreadable evidence or arguments %j', (args) => {
    const outcome = run(...args);
    expect(outcome.exitCode).toBe(1);
    expect(outcome.result).toMatchObject({
      status: 'unverified',
      totalLovelace: null,
    });
    expect(outcome.result.reason).toMatch(/^Usage: check-evidence/);
  });
  it.each([
    ['2026-12-04T08:30:30', '60000'],
    ['now', '60000'],
    ['2026-12-04T08:30:30Z', '-1'],
    ['2026-12-04T08:30:30Z', '1e5'],
    ['2026-12-04T08:30:30Z', '0'],
  ])('exits 1 for a zone-less clock or invalid budget (%s, %s)', (now, max) => {
    const outcome = run('candidate.json', 'reference.json', now, max);
    expect(outcome.exitCode).toBe(1);
    expect(outcome.result.status).toBe('unverified');
  });
});
