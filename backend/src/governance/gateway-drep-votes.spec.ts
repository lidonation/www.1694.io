import { describe, expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import type { ConfigService } from '@nestjs/config';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { DRepRepository } from 'src/repository/voltaire/dRep.repository';

import { canonicalActionId } from './action-id';

const id = canonicalActionId(`${'fa'.repeat(32)}#256`);
const voter = 'drep1test';
const hash = 'fa'.repeat(32);
const updatedAt = '2026-12-05T04:57:48.000Z';
const record = {
  epoch: 1502,
  updated_at: updatedAt,
  located_page: null,
  total_items: 1,
  totals: { yes: 0, no: 0, abstain: 0, didNotVote: 4, votes: 0, actions: 4 },
  registration_epoch: 1490,
  rows: [
    {
      id,
      tx_hash: hash,
      cert_index: 256,
      vote: null,
      vote_tx_hash: null,
      vote_time: null,
      vote_epoch: null,
      anchor_url: null,
      anchor_hash: null,
      governance_type: 'info_action',
      status: 'expired',
      expiration_epoch: 1500,
      ratified_epoch: null,
      enacted_epoch: null,
      dropped_epoch: null,
      expired_epoch: 1500,
      proposal_anchor_hash: hash,
      title: 'Preview action',
    },
  ],
};

function setup(payload: unknown = record) {
  const db = { createEntityManager: vi.fn(), query: vi.fn() };
  const gateway = vi.fn().mockResolvedValue(payload);
  const repo = new DRepRepository(
    db as unknown as DataSource,
    {
      getGatewayDrepVotingData: gateway,
    } as unknown as BlockfrostService,
    { get: vi.fn() } as unknown as ConfigService,
  );
  return { repo, db, gateway };
}

describe('gateway DRep voting record', () => {
  it('returns a missed vote and unfiltered totals without local sync state', async () => {
    const { repo, db, gateway } = setup();
    const result = await repo.getDRepVotedGovActions(voter, 2, 5, {
      vote: 'did_not_vote',
      status: 'expired',
    });
    expect(result).toMatchObject({
      updatedAt,
      epoch: 1502,
      chainEpoch: 1502,
      currentPage: 2,
      totals: { didNotVote: 4 },
      data: [
        {
          vote: 'Did not vote',
          time_voted: null,
          rationale: null,
          proposal: { title: 'Preview action' },
        },
      ],
    });
    expect(gateway).toHaveBeenCalledExactlyOnceWith(
      'drep-voting-record',
      'limit=5&offset=5&vote=did_not_vote&status=expired',
      voter,
    );
    expect(db.query).not.toHaveBeenCalled();
  });

  it('preserves unverified coverage for an indexed empty page and locate miss', async () => {
    const { repo } = setup({
      ...record,
      history: 'unverified',
      total_items: 0,
      rows: [],
    });
    await expect(repo.getDRepVotedGovActions(voter)).resolves.toMatchObject({
      data: [],
      totalItems: 0,
      history: 'unverified',
    });
    await expect(repo.locateDRepGovAction(voter, id)).resolves.toMatchObject({
      found: false,
      page: null,
      history: 'unverified',
    });
  });

  it('allows positive indexed anchor evidence but does not assert absence', async () => {
    const url = 'https://example.org/vote';
    await expect(
      setup({ known: true, history: 'unverified' }).repo.hasVoteAnchor(
        url,
        hash,
      ),
    ).resolves.toBe(true);
    await expect(
      setup({ known: false, history: 'unverified' }).repo.hasVoteAnchor(
        url,
        hash,
      ),
    ).rejects.toMatchObject({ status: 503 });
  });

  it('locates a vote in the unfiltered gateway page', async () => {
    const { repo, gateway, db } = setup({
      ...record,
      located_page: 2,
      total_items: 6,
    });
    const result = await repo.locateDRepGovAction(voter, id);
    expect(result).toMatchObject({
      found: true,
      currentPage: 2,
      page: { data: [{ proposal_id: id }] },
    });
    expect(gateway).toHaveBeenCalledExactlyOnceWith(
      'drep-voting-record',
      `limit=5&offset=0&locate=${id}`,
      voter,
    );
    expect(db.query).not.toHaveBeenCalled();
  });

  it('rejects incomplete gateway responses rather than serving local history', async () => {
    const { repo, db } = setup({ ...record, totals: undefined });
    await expect(repo.getDRepVotedGovActions(voter)).rejects.toMatchObject({
      status: 503,
    });
    expect(db.query).not.toHaveBeenCalled();
  });

  it('asks the gateway to authorize fetching an exact rationale anchor', async () => {
    const { repo, gateway, db } = setup({ known: false });
    await expect(
      repo.hasVoteAnchor('https://example.org/vote?q=1', hash),
    ).resolves.toBe(false);
    expect(gateway).toHaveBeenCalledExactlyOnceWith(
      'drep-vote-anchor',
      `url=https%3A%2F%2Fexample.org%2Fvote%3Fq%3D1&hash=${hash}`,
    );
    expect(db.query).not.toHaveBeenCalled();
  });
});
