import { expect, test, vi } from 'vitest';
import { readDRepRationaleRate } from './drep-rationale-rate';

const voter = 'drep1test';

function gateway(response: unknown) {
  return {
    getGatewayDrepVotingData: vi.fn().mockResolvedValue(response),
    readGatewayGovernance: vi
      .fn()
      .mockRejectedValue(new Error('Unexpected legacy read')),
  };
}

test('reads rationale counts in one unfiltered voting-record request', async () => {
  const chain = gateway({
    epoch: 1200,
    totals: null,
    rationale: { votes: 8, with_rationale: 2 },
  });

  const result = await readDRepRationaleRate(chain, voter);
  expect(result).toEqual({ snapshotEpoch: 1199, votes: 8, verified: 2 });
  expect(result.verified / result.votes).toBe(0.25);
  expect(chain.getGatewayDrepVotingData).toHaveBeenCalledExactlyOnceWith(
    'drep-voting-record',
    'limit=1&offset=0',
    voter,
  );
  expect(chain.readGatewayGovernance).not.toHaveBeenCalled();
});

test('returns zero counts for the existing no-vote state', async () => {
  const chain = gateway({
    epoch: 1200,
    rationale: { votes: 0, with_rationale: 0 },
  });
  await expect(readDRepRationaleRate(chain, voter)).resolves.toEqual({
    snapshotEpoch: 1199,
    votes: 0,
    verified: 0,
  });
});

test('names unverified history instead of reporting a malformed record', async () => {
  const chain = gateway({
    epoch: 1200,
    history: 'unverified',
    rationale: { votes: 1, with_rationale: 1 },
  });
  await expect(readDRepRationaleRate(chain, voter)).rejects.toThrow(
    'Gateway rationale record history is unverified',
  );
});

test.each([
  { epoch: 1200 },
  { epoch: 1200, rationale: { votes: 1, with_rationale: 2 } },
  { epoch: 1200, rationale: { votes: -1, with_rationale: 0 } },
  { epoch: 1200, rationale: { votes: 1, with_rationale: 0.5 } },
  { epoch: 0, rationale: { votes: 0, with_rationale: 0 } },
])(
  'rejects invalid or undeployed rationale data without falling back (%j)',
  async (payload) => {
    const chain = gateway(payload);
    await expect(readDRepRationaleRate(chain, voter)).rejects.toThrow(
      'Invalid gateway rationale record',
    );
    expect(chain.readGatewayGovernance).not.toHaveBeenCalled();
  },
);
