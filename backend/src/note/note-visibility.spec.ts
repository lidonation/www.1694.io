import { describe, expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';

vi.mock('../common/profile-owner', () => ({
  ownedProfileIds: vi.fn(async () => [7]),
}));

import { ownedProfileIds } from '../common/profile-owner';
import { resolveNoteReader } from './note-visibility';

const db = { query: vi.fn(async () => []) } as unknown as DataSource;

describe('resolveNoteReader', () => {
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
