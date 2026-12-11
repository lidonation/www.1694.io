import { describe, expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';

vi.mock('../common/profile-owner', () => ({
  ownedProfileIds: vi.fn(async () => [7]),
}));

import { ownedProfileIds } from '../common/profile-owner';
import { resolveNoteReader, resolveNoteVisibility } from './note-visibility';

const db = { query: vi.fn(async () => []) } as unknown as DataSource;

describe('resolveNoteReader', () => {
  it('finds the delegated profile by every encoding of the live delegation, without sync tables', async () => {
    const query = vi.fn(async (_sql: string, _params: unknown[]) => [
      { id: 9 },
    ]);
    const reader = await resolveNoteReader(
      { query } as unknown as DataSource,
      'stake1reader',
      async () => 'drep14wfnrtvjtkfqmj80n082yd97zqjl6r4y3zh55dqaj73zxypxf7z',
    );
    expect(reader.delegatedDrepIds).toEqual([9]);
    const [sql, params] = query.mock.calls[0];
    expect(sql).not.toMatch(/\bdreps\b|drep_delegators/);
    expect(params[0]).toEqual(
      expect.arrayContaining([
        'drep14wfnrtvjtkfqmj80n082yd97zqjl6r4y3zh55dqaj73zxypxf7z',
        'drep1y24exvddjfweyrwga7duag35hcgztlgw5jy27j35rkt6ygcq9605l',
      ]),
    );
  });

  it('keeps owner access when the live delegation lookup fails', async () => {
    const reader = await resolveNoteReader(db, 'stake1owner', () =>
      Promise.reject(new Error('gateway timed out')),
    );
    expect(reader).toEqual({
      ownedDrepIds: [7],
      delegatedDrepIds: [],
      delegationCheckFailed: true,
    });
  });

  it('serves public notes only when ownership itself cannot be read', async () => {
    vi.mocked(ownedProfileIds).mockRejectedValueOnce(new Error('db down'));
    const reader = await resolveNoteReader(db, 'stake1owner', async () => null);
    expect(reader).toEqual({
      ownedDrepIds: [],
      delegatedDrepIds: [],
      delegationCheckFailed: true,
    });
  });
});

describe('resolveNoteVisibility', () => {
  it('keeps owner notes on the timeline when the delegation lookup fails', async () => {
    const timelineDb = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('drep_delegators')) throw new Error('db timeout');
        return [{ id: 7 }];
      }),
    } as unknown as DataSource;
    await expect(
      resolveNoteVisibility(timelineDb, ['drep1owned'], 'stake1owner'),
    ).resolves.toEqual(['everyone', 'delegators', 'myself']);
  });
});
