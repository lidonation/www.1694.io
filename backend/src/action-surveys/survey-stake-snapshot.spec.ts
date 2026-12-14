import { bech32 } from 'bech32';
import { expect, test, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { GatewayGovernanceUnavailable } from '../blockfrost/gateway-governance';
import { readSurveyStake, snapshotId } from './survey-stake-snapshot';

type Read = BlockfrostService['readGatewayGovernance'];
const envelope = (data: unknown, next_cursor: string | null = null) => ({
  data,
  next_cursor,
});
const creds = (n: number) =>
  Array.from({ length: n }, (_, i) => i.toString(16).padStart(56, '0'));
const encode = (prefix: string, bytes: number[]) =>
  bech32.encode(prefix, bech32.toWords(bytes));

test('joins distinct DRep and pool identities, pages, and pins every batch to the first published epoch', async () => {
  const hash = 'ab'.repeat(28);
  const bytes = Array<number>(28).fill(0xab);
  const script = encode('drep', [0x23, ...bytes]);
  const key = encode('drep', [0x22, ...bytes]);
  const pool = encode('pool', bytes);
  const credentials = creds(101);
  expect(snapshotId(0, { kind: 1, hash })).toBe(script);
  expect(snapshotId(0, { kind: 0, hash })).toBe(key);
  expect(snapshotId(1, { kind: 0, hash })).toBe(pool);
  const read = vi.fn(
    (route: string, query: { credential?: string[]; after?: string }) => {
      if (route === 'drep-distribution/8/dreps')
        return query.after
          ? envelope([{ drep_id: script, amount: '9007199254740993' }])
          : envelope([{ drep_id: key, amount: '11' }], 'page2');
      if (route === 'spo-distribution/8')
        return envelope([{ pool_id: pool, stake: '35', voting_power: '50' }]);
      expect(['stake-snapshot/latest', 'stake-snapshot/8']).toContain(route);
      expect(query.credential).toHaveLength(route.endsWith('latest') ? 100 : 1);
      return envelope({
        epoch: 8,
        credentials: query.credential?.map((credential) => ({
          credential,
          lovelace: '42',
          has_snapshot_row: true,
        })),
      });
    },
  );
  const result = await readSurveyStake(
    read as unknown as Read,
    { 0: new Set([key, script]), 1: new Set([pool]), 3: new Set(credentials) },
    12,
    10,
  );
  expect(result).toMatchObject({ epoch: 8, live: true });
  expect(result.powers[0]).toEqual(
    new Map([
      [key, 11n],
      [script, 9007199254740993n],
    ]),
  );
  expect(result.powers[1].get(pool)).toBe(35n);
  expect(result.powers[3].size).toBe(101);
});

test('treats the end epoch as live until it completes without stakeholder rows', async () => {
  const read = vi.fn();
  const ids = {
    0: new Set<string>(),
    1: new Set<string>(),
    3: new Set<string>(),
  };
  expect(await readSurveyStake(read as Read, ids, 12, 12)).toMatchObject({
    epoch: 11,
    live: true,
  });
  expect(await readSurveyStake(read as Read, ids, 12, 13)).toMatchObject({
    epoch: 12,
    live: false,
  });
});

test.each([
  envelope({ epoch: 8, credentials: [] }),
  envelope({
    epoch: 9,
    credentials: [
      { credential: creds(1)[0], lovelace: '0', has_snapshot_row: false },
    ],
  }),
  envelope({
    epoch: 8,
    credentials: [
      { credential: creds(1)[0], lovelace: '1', has_snapshot_row: false },
    ],
  }),
])(
  'rejects an incomplete, wrong-epoch or inconsistent stakeholder batch',
  async (page) => {
    const read = vi.fn().mockResolvedValue(page);
    await expect(
      readSurveyStake(
        read as Read,
        { 0: new Set(), 1: new Set(), 3: new Set(creds(1)) },
        8,
        10,
      ),
    ).rejects.toBeInstanceOf(GatewayGovernanceUnavailable);
  },
);
