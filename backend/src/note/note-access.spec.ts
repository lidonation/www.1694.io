import { describe, it, expect, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import {
  getNoteReadDecision,
  noteVisibilityPredicate,
  resolveNoteVisibility,
} from './note-visibility';
import type { NoteReader } from './note-access.types';
const reader: NoteReader = {
  ownedDrepIds: [1],
  delegatedDrepIds: [2],
  delegationCheckFailed: false,
};
describe('shared note read policy', () => {
  it.each([
    ['everyone', 3, 'readable'],
    ['delegators', 2, 'readable'],
    ['delegators', 3, 'for_delegators'],
    ['myself', 1, 'readable'],
    ['delegators', 1, 'readable'],
    ['everyone', 1, 'readable'],
    ['myself', 2, 'not_available'],
    ['draft', 1, 'not_available'],
  ])('%s on profile %s is %s', (visibility, id, decision) => {
    expect(getNoteReadDecision(visibility, Number(id), reader)).toBe(decision);
  });
  it('keeps SQL OR audiences grouped under the cursor AND', () => {
    const { sql, parameters } = noteVisibilityPredicate(reader);
    expect(sql.startsWith('(')).toBe(true);
    expect(sql.endsWith(')')).toBe(true);
    expect(parameters).toMatchObject({
      ownedDrepIds: [1],
      delegatedDrepIds: [2],
    });
  });
  it('builds the same predicate for another table alias without string rewriting', () => {
    const { sql } = noteVisibilityPredicate(reader, 'cursor');
    expect(sql).not.toContain('note.');
    expect(sql).toContain('cursor.visibility');
    expect(sql).toContain('cursor."drepId"');
  });
  it('keeps the timeline on the public audience when the profile lookup fails', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce([{ id: 1 }])
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce(new Error('database unavailable'));
    await expect(
      resolveNoteVisibility(
        { query } as unknown as DataSource,
        ['drep'],
        'owner',
      ),
    ).resolves.toEqual(['everyone']);
  });
});
