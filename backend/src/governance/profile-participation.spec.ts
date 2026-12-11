import { HttpException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { readProfileParticipation } from './profile-participation';

const record = (
  totals: Record<string, number> | null,
  registration_epoch: number | null,
  total_items = 0,
) => ({
  located_page: null,
  total_items,
  totals,
  registration_epoch,
  rows: [],
  epoch: 20,
  updated_at: '2026-02-06T00:00:20Z',
});
const totals = (votes: number, actions: number) => ({
  yes: votes,
  no: 0,
  abstain: 0,
  didNotVote: actions - votes,
  votes,
  actions,
});
function read(payload: unknown) {
  const getGatewayDrepVotingData = vi.fn(() =>
    payload instanceof Error
      ? Promise.reject(payload)
      : Promise.resolve(payload),
  );
  return {
    getGatewayDrepVotingData,
    result: readProfileParticipation(
      { getGatewayDrepVotingData },
      'drep1example',
    ),
  };
}

describe('profile participation from the gateway voting record', () => {
  it('counts closed actions the DRep was registered for, in one request', async () => {
    const { result, getGatewayDrepVotingData } = read(
      record(totals(3, 4), 12, 9),
    );
    await expect(result).resolves.toEqual({
      participation: 3,
      total_actions: 4,
      non_participation: 1,
      rate: 75,
      reason: null,
      window: { kind: 'since_registration', registration_epoch: 12 },
    });
    expect(getGatewayDrepVotingData).toHaveBeenCalledTimes(1);
    expect(getGatewayDrepVotingData).toHaveBeenCalledWith(
      'drep-voting-record',
      'limit=1&offset=0',
      'drep1example',
    );
  });

  it('distinguishes an empty window from unavailable registration', async () => {
    await expect(read(record(totals(0, 0), 12)).result).resolves.toMatchObject({
      participation: null,
      reason: 'no_closed_actions',
      window: { registration_epoch: 12 },
    });
    await expect(read(record(null, null, 4)).result).resolves.toMatchObject({
      participation: null,
      rate: null,
      reason: 'registration_unavailable',
    });
  });

  it('reports a DRep the ledger never registered as unknown', async () => {
    await expect(read(record(null, null, 0)).result).resolves.toMatchObject({
      reason: 'unknown_drep',
    });
  });

  it.each([record(totals(3, 4), 12, 9), record(null, null, 0)])(
    'does not infer ledger-wide participation or absence from an unverified record',
    async (payload) => {
      await expect(
        read({ ...payload, history: 'unverified' }).result,
      ).resolves.toMatchObject({
        participation: null,
        total_actions: null,
        non_participation: null,
        rate: null,
        reason: 'history_unverified',
      });
    },
  );

  it('fails with 503 instead of zero when the gateway cannot answer', async () => {
    await expect(
      read(new HttpException('Gateway voting data is unavailable', 503)).result,
    ).rejects.toMatchObject({ status: 503 });
    await expect(read({ rows: 'nope' }).result).rejects.toMatchObject({
      status: 503,
    });
  });
});
