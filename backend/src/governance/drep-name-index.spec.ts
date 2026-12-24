import { expect, it, vi } from 'vitest';
import {
  DREP_NAMES_KEY,
  type RecoveredDrepName,
} from '../governance-core/governance/drep-names';
import { DrepNameIndex } from './drep-name-index';
import type { ChainCache } from './gateway-actions';

const entry = (
  id: string,
  name: string,
  amount: string,
  hit: Partial<RecoveredDrepName['hit']> = {},
): RecoveredDrepName => ({
  name,
  amount,
  anchorHash: '0'.repeat(64),
  hit: {
    type: 'drep',
    id,
    credential: 'key',
    status: 'active',
    title: null,
    metadata_status: 'missing',
    ...hit,
  },
});
const list = [
  entry('drep1a', 'blockjock drep', '9'),
  entry('drep1b', 'everstake drep', '30', {
    credential: 'script',
    status: 'inactive',
  }),
  entry('drep1r', 'retired drep', '1', { status: 'retired' }),
];
const all = { type: 'drep', include_retired: 'false' } as const;

function setup(get = vi.fn((): Promise<unknown> => Promise.resolve(list))) {
  const index = new DrepNameIndex({ get } as unknown as ChainCache);
  return {
    get,
    ids: async (q: string, filters: Parameters<DrepNameIndex['search']>[1]) =>
      (await index.search(q, filters)).map((hit) => hit.id),
  };
}

it('finds names ignoring case and accents', async () => {
  const { ids, get } = setup();
  expect(await ids(' BLÓCKJOCK ', all)).toEqual(['drep1a']);
  expect(await ids('unknown', all)).toEqual([]);
  expect(get).toHaveBeenCalledWith(DREP_NAMES_KEY);
});

it('applies filters and orders matches by the chosen sort', async () => {
  const { ids } = setup();
  expect(
    await ids('drep', { ...all, sort: 'voting_power', order: 'desc' }),
  ).toEqual(['drep1b', 'drep1a']);
  expect(await ids('drep', { ...all, sort: 'name', order: 'asc' })).toEqual([
    'drep1a',
    'drep1b',
  ]);
  expect(await ids('drep', { ...all, drep_status: 'active' })).toEqual([
    'drep1a',
  ]);
  expect(await ids('drep', { ...all, credential: 'script' })).toEqual([
    'drep1b',
  ]);
  expect(await ids('retired', all)).toEqual([]);
  expect(await ids('retired', { ...all, include_retired: 'true' })).toEqual([
    'drep1r',
  ]);
});

it('adds nothing when the queue has not listed names yet or Redis is down', async () => {
  const empty = setup(vi.fn(() => Promise.resolve(null)));
  expect(await empty.ids('drep', all)).toEqual([]);
  const down = setup(vi.fn(() => Promise.reject(new Error('redis down'))));
  expect(await down.ids('drep', all)).toEqual([]);
});
