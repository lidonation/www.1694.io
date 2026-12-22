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

  it('reads a verified gateway page of a long-registered DRep as a real rate', async () => {
    // The wire shape the gateway sends (native envelope, data unwrapped). If it
    // drifts, participation must break here, not turn into history_unverified.
    await expect(
      read({
        history: 'verified',
        located_page: null,
        total_items: 167,
        totals: {
          yes: 118,
          no: 33,
          abstain: 13,
          didNotVote: 3,
          votes: 164,
          actions: 167,
        },
        registration_epoch: 507,
        rationale: { votes: 170, with_rationale: 164 },
        rows: [
          {
            id: 'gov_action1zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zygsq6dmejn',
            tx_hash: '11'.repeat(32),
            cert_index: 0,
            vote: 'yes',
            vote_tx_hash: '22'.repeat(32),
            vote_time: '2026-12-20T20:56:49Z',
            vote_epoch: 674,
            anchor_url: 'https://example.com/vote.jsonld',
            anchor_hash: '33'.repeat(32),
            governance_type: 'InfoAction',
            status: 'expired',
            expiration_epoch: 674,
            ratified_epoch: null,
            enacted_epoch: null,
            dropped_epoch: 675,
            expired_epoch: 675,
            title: null,
            abstract: null,
            proposal_rationale: null,
            proposal_anchor_hash: '44'.repeat(32),
          },
        ],
        epoch: 675,
        updated_at: '2026-12-22T07:00:00Z',
      }).result,
    ).resolves.toEqual({
      participation: 164,
      total_actions: 167,
      non_participation: 3,
      rate: (164 / 167) * 100,
      reason: null,
      window: { kind: 'since_registration', registration_epoch: 507 },
    });
  });

  it('fails with 503 instead of zero when the gateway cannot answer', async () => {
    await expect(
      read(new HttpException('Gateway voting data is unavailable', 503)).result,
    ).rejects.toMatchObject({ status: 503 });
    await expect(read({ rows: 'nope' }).result).rejects.toMatchObject({
      status: 503,
    });
  });
});
