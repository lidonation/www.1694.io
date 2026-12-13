import { bech32 } from 'bech32';
import { expect, it, vi } from 'vitest';
import { canonicalActionId } from '../governance/action-id';
import { readSignals } from '../voting-center/delegator-signals';
import { DrepMatchService } from './drep-match.service';

vi.mock('../voting-center/delegator-signals', () => ({
  readSignals: vi.fn(),
}));

const stake = bech32.encode(
  'stake_test',
  bech32.toWords(Buffer.from(`e0${'aa'.repeat(28)}`, 'hex')),
);
const hash = 'bb'.repeat(32);
const actions = Array.from({ length: 26 }, (_, index) => ({
  action: `${hash}#${index}`,
  choice: (['yes', 'no', 'abstain'] as const)[index % 3],
  slot: '30',
  tx_index: 0,
}));
function fixture(count = 6) {
  const signals = vi.mocked(readSignals).mockResolvedValue({
    snapshot: { slot: '40', epoch: 5 },
    answers: actions.slice(0, count),
  });
  const readGatewayGovernance = vi.fn(
    (
      _: string,
      { ids }: { ids?: string },
    ): Promise<{
      block_height: number;
      slot: number;
      next_cursor: string | null | undefined;
      data: { proposal_id: string; voter: string; vote: string }[];
    }> =>
      Promise.resolve({
        block_height: 1,
        slot: 45,
        next_cursor: null,
        data: (ids ?? '')
          .split(',')
          .filter(Boolean)
          .flatMap((action) => {
            const index = Number(action.split('#')[1]);
            const proposal_id = canonicalActionId(action);
            const choice = ['yes', 'no', 'abstain'][index % 3];
            return [
              { proposal_id, voter: 'a', vote: choice },
              { proposal_id, voter: 'b', vote: 'yes' },
              ...(index < 3 ? [{ proposal_id, voter: 'c', vote: 'no' }] : []),
            ];
          }),
      }),
  );
  return {
    signals,
    readGatewayGovernance,
    service: new DrepMatchService(
      { readGatewayGovernance } as never,
      { source: () => ({ surveys: {}, owner: null }) } as never,
      {} as never,
    ),
  };
}

it('preserves the six-signal fixture scores, including Abstain', async () => {
  const { signals, service } = fixture();
  expect(await service.read(stake)).toEqual(
    new Map([
      ['a', { percentage: 100, matchedActions: 6, sharedActions: 6 }],
      ['b', { percentage: 33, matchedActions: 2, sharedActions: 6 }],
      ['c', { percentage: null, matchedActions: 1, sharedActions: 3 }],
    ]),
  );
  expect(signals).toHaveBeenCalledWith(expect.anything(), {}, stake);
});

it('does not fetch votes when the gateway cannot read the signals', async () => {
  const { signals, readGatewayGovernance, service } = fixture();
  signals.mockRejectedValue(new Error('CIP-179 answers are stale'));
  await expect(service.read(stake)).rejects.toMatchObject({ status: 503 });
  expect(readGatewayGovernance).not.toHaveBeenCalled();
});

it('reads ten answered actions in one compact call', async () => {
  const { readGatewayGovernance, service } = fixture(10);
  expect((await service.read(stake))?.get('a')).toEqual({
    percentage: 100,
    matchedActions: 10,
    sharedActions: 10,
  });
  expect(readGatewayGovernance).toHaveBeenCalledExactlyOnceWith(
    'votes/latest',
    {
      ids: actions
        .slice(0, 10)
        .map(({ action }) => action)
        .join(','),
    },
    expect.any(AbortSignal),
  );
});

it('does not request votes for an empty answer set', async () => {
  const { readGatewayGovernance, service } = fixture(0);
  await expect(service.read(stake)).resolves.toBeUndefined();
  expect(readGatewayGovernance).not.toHaveBeenCalled();
});

it('keeps all answers beyond the gateway limit of 25', async () => {
  const { readGatewayGovernance, service } = fixture(26);
  expect((await service.read(stake))?.get('a')?.sharedActions).toBe(26);
  expect(
    readGatewayGovernance.mock.calls.map(([, { ids }]) => ids?.split(',')),
  ).toEqual([
    actions.slice(0, 25).map(({ action }) => action),
    [actions[25].action],
  ]);
});

it('reads the vote batches concurrently, not one round trip after another', async () => {
  const { readGatewayGovernance, service } = fixture(26);
  const read = readGatewayGovernance.getMockImplementation();
  let inFlight = 0;
  let peak = 0;
  readGatewayGovernance.mockImplementation(async (...args) => {
    peak = Math.max(peak, ++inFlight);
    await new Promise((resolve) => setTimeout(resolve, 0));
    inFlight--;
    return read(...args);
  });
  expect((await service.read(stake))?.get('a')?.sharedActions).toBe(26);
  expect(peak).toBe(2);
});

it.each([
  { slot: 46, block_height: 1 },
  { slot: 45, block_height: 2 },
])('refuses a second batch at a different chain point: %j', async (point) => {
  const { readGatewayGovernance, service } = fixture(26);
  const empty = { next_cursor: null, data: [] };
  readGatewayGovernance
    .mockResolvedValueOnce({ ...empty, slot: 45, block_height: 1 })
    .mockResolvedValueOnce({ ...empty, ...point });
  await expect(service.read(stake)).rejects.toMatchObject({ status: 503 });
  expect(readGatewayGovernance).toHaveBeenCalledTimes(2);
});

it.each([
  { slot: 39, next_cursor: null },
  { slot: 45, next_cursor: 'unexpected' },
  { slot: 45, next_cursor: undefined },
])('rejects a stale or incomplete vote response: %j', async (envelope) => {
  const { readGatewayGovernance, service } = fixture();
  readGatewayGovernance.mockResolvedValue({
    block_height: 1,
    data: [],
    ...envelope,
  });
  await expect(service.read(stake)).rejects.toMatchObject({ status: 503 });
  expect(readGatewayGovernance).toHaveBeenCalledTimes(1);
});

const countedVote = {
  proposal_id: canonicalActionId(actions[0].action),
  voter: 'a',
  vote: 'yes',
};
it.each([
  {
    reason: 'unrequested action',
    rows: [
      { ...countedVote, proposal_id: canonicalActionId(actions[6].action) },
    ],
  },
  { reason: 'duplicate vote', rows: [countedVote, countedVote] },
  { reason: 'invalid choice', rows: [{ ...countedVote, vote: 'invalid' }] },
])('rejects invalid compact vote data: $reason', async ({ rows }) => {
  const { readGatewayGovernance, service } = fixture();
  readGatewayGovernance.mockResolvedValue({
    block_height: 1,
    slot: 45,
    next_cursor: null,
    data: rows,
  });
  await expect(service.read(stake)).rejects.toMatchObject({ status: 503 });
});

it('returns no scores when the answered actions have no counted votes', async () => {
  const { readGatewayGovernance, service } = fixture();
  readGatewayGovernance.mockResolvedValue({
    block_height: 1,
    slot: 45,
    next_cursor: null,
    data: [],
  });
  await expect(service.read(stake)).resolves.toEqual(new Map());
});

it('does not fall back to vote history when the compact route is unavailable', async () => {
  const { readGatewayGovernance, service } = fixture();
  readGatewayGovernance.mockRejectedValue(new Error('unavailable'));
  await expect(service.read(stake)).rejects.toMatchObject({ status: 503 });
  expect(readGatewayGovernance).toHaveBeenCalledTimes(1);
});
