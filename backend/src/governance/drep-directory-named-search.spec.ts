import type { DataSource } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { drepCredential } from '../../test/helpers/pinned-directory';
import { loadGatewayDirectoryRows } from './drep-directory-gateway';
import type { DRepSearchHit } from './gateway-governance-search';

const hit = (letter: string, title: string | null): DRepSearchHit => ({
  type: 'drep',
  id: drepCredential(letter.repeat(56)),
  credential: 'key',
  status: 'active',
  title,
  metadata_status: title ? 'available' : 'missing',
});
const named = [hit('a', null), hit('b', null), hit('c', null)];
const indexed = [hit('d', 'D'), hit('e', 'E'), hit('f', 'F')];

function gateway() {
  const read = vi.fn((_route: string, params: Record<string, unknown>) => {
    const start = Number(params.after ?? 0);
    const data = indexed.slice(start, start + Number(params.limit));
    const end = start + data.length;
    return Promise.resolve({
      source: 'dbsync',
      epoch: 600,
      slot: 100,
      block_height: null,
      updated_at: '2026-12-23T10:00:00Z',
      metadata_coverage: 'indexed_only',
      total: indexed.length,
      next_cursor: end < indexed.length ? String(end) : null,
      data,
    });
  });
  return {
    gatewayDrepDirectorySnapshotNetwork: 'preview',
    readGatewayGovernance: read,
  } as unknown as BlockfrostService;
}
const db = { query: () => Promise.resolve([]) } as unknown as DataSource;
const load = (range?: { offset: number; size: number }, extra = named) =>
  loadGatewayDirectoryRows(
    gateway(),
    db,
    {
      search: {
        q: 'drep',
        filters: { type: 'drep', include_retired: 'false' },
        range,
      },
    },
    extra,
  );

describe('search with names the gateway index lacks', () => {
  it.each([
    [0, 2, 'ab'],
    [2, 2, 'cd'],
    [4, 2, 'ef'],
    [0, 3, 'abc'],
    [3, 3, 'def'],
    [6, 2, ''],
  ])('serves offset %i size %i as "%s"', async (offset, size, letters) => {
    const { rows, searchTotal } = await load({ offset, size });
    expect(rows.map((row) => row.drepId)).toEqual(
      [...letters].map((letter) => drepCredential(letter.repeat(56))),
    );
    expect(searchTotal).toBe(6);
  });

  it('returns every match without a range', async () => {
    expect((await load()).rows).toHaveLength(6);
  });

  it('lists a DRep once when the gateway also returns it', async () => {
    const { rows, searchTotal } = await load({ offset: 0, size: 10 }, [
      hit('d', null),
    ]);
    expect(rows).toHaveLength(3);
    expect(searchTotal).toBe(3);
  });
});
