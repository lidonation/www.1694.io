import { blake2bHex } from 'blakejs';
import { expect, test, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { hourlyReadBudget, readDRepRationaleRate } from './drep-rationale-rate';

const voter = 'drep1fixture';
const bytes = Buffer.from('{"body":{}}');
const hash = blake2bHex(bytes, undefined, 32);
const vote = (index: number, anchor = true, epoch = 41) => ({
  voter,
  voter_role: 'drep',
  tx_hash: index.toString(16).padStart(64, '0'),
  cert_index: 0,
  epoch,
  anchor_hash: anchor ? hash : null,
  anchor_url: anchor ? 'https://example.test/rationale' : null,
});
const anchor = {
  hash,
  url: vote(1).anchor_url,
  anchor_type: 'vote',
  bytes: `\\x${bytes.toString('hex')}`,
};
const page = (
  data: unknown,
  next_cursor: string | null = null,
  epoch = 42,
) => ({
  data,
  epoch,
  next_cursor,
});
const fixtures = (...results: unknown[]) => {
  const read = vi.fn();
  for (const result of results) read.mockResolvedValueOnce(result);
  return {
    read,
    chain: { readGatewayGovernance: read } as unknown as BlockfrostService,
  };
};

test('counts exact-byte verified anchors once per vote across pages, excluding the current epoch', async () => {
  const { chain, read } = fixtures(
    page([vote(1), vote(2, false)], 'next'),
    page([vote(3), vote(4, true, 42)]),
    page([anchor]),
  );
  await expect(readDRepRationaleRate(chain, voter)).resolves.toEqual({
    snapshotEpoch: 41,
    verified: 2,
    votes: 3,
  });
  expect(read.mock.calls.map(([route]) => route)).toEqual([
    'votes',
    'votes',
    `anchors/${hash}`,
  ]);
  expect(read.mock.calls[1][1]).toMatchObject({ voter, after: 'next' });
});

test.each([
  [{ ...anchor, bytes: '\\x00' }],
  [{ ...anchor, bytes: null }],
  [{ ...anchor, url: 'https://other.test/' }],
])('does not count missing or unverified bytes', async (entry) => {
  const { chain } = fixtures(page([vote(1)]), page([entry]));
  await expect(readDRepRationaleRate(chain, voter)).resolves.toEqual({
    snapshotEpoch: 41,
    verified: 0,
    votes: 1,
  });
});

test('an empty vote record has no denominator', async () => {
  const { chain } = fixtures(page([]));
  await expect(readDRepRationaleRate(chain, voter)).resolves.toEqual({
    snapshotEpoch: 41,
    verified: 0,
    votes: 0,
  });
});

test.each([
  [page([vote(1)], 'next'), page([vote(2)], null, 43)],
  [page([vote(1)], 'next'), page([vote(1)])],
  [page([{ ...vote(1), voter: 'other' }])],
])(
  'rejects incoherent, duplicate or wrong-voter evidence rather than reporting partial figures',
  async (...pages) => {
    const { chain } = fixtures(...pages);
    await expect(readDRepRationaleRate(chain, voter)).rejects.toThrow();
  },
);

test('rejects an upstream anchor outage rather than reporting zero', async () => {
  const { chain, read } = fixtures(page([vote(1)]));
  read.mockRejectedValueOnce(new Error('gateway unavailable'));
  await expect(readDRepRationaleRate(chain, voter)).rejects.toThrow();
});

test('does not use anchor evidence from a replica behind the vote snapshot', async () => {
  const { chain } = fixtures(page([vote(1)]), page([anchor], null, 41));
  await expect(readDRepRationaleRate(chain, voter)).rejects.toThrow(
    'anchor snapshot',
  );
});

test('reserves every gateway read and stops before spending past the hourly budget', async () => {
  const reserve = vi
    .fn<(reads: number) => boolean>()
    .mockReturnValueOnce(true)
    .mockReturnValue(false);
  const { chain, read } = fixtures(page([vote(1)]), page([anchor]));
  await expect(readDRepRationaleRate(chain, voter, reserve)).rejects.toThrow(
    'read budget',
  );
  expect(reserve.mock.calls).toEqual([[1], [1]]);
  expect(read).toHaveBeenCalledTimes(1);
});

test('the hourly read budget refuses a reservation that would pass the limit and resets after an hour', () => {
  let now = 0;
  const reserve = hourlyReadBudget(3, () => now);
  expect(reserve(2)).toBe(true);
  expect(reserve(2)).toBe(false);
  expect(reserve(1)).toBe(true);
  expect(reserve(1)).toBe(false);
  now = 60 * 60_000;
  expect(reserve(3)).toBe(true);
});
