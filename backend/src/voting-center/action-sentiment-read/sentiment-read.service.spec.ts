import { createHash } from 'node:crypto';
import type { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import type { BlockfrostService } from '../../blockfrost/blockfrost.service';
import { canonicalActionId } from '../../governance/action-id';
import { SentimentReadService } from './sentiment-read.service';

const action = `${'a'.repeat(64)}#2`;
const poolId = 'pool1selected';
const refs = [
  { txHash: 'b'.repeat(64), index: 0, source: 'pinned' },
  { txHash: 'c'.repeat(64), index: 1, source: 'platform' },
];
const encoded = JSON.stringify(refs);
const assignmentsHash = createHash('sha256').update(encoded).digest('hex');
const totals = {
  epoch: 5,
  counts: { yes: 7, no: 2, abstain: 0 },
  stakeLovelace: { yes: '9007199254740993', no: '3', abstain: '0' },
  delegatedLovelace: '9007199254741030',
  delegators: 12,
  otherRespondents: 2,
};
const pool = {
  ...totals,
  delegatorsWithoutDrep: 3,
  privateNoteCount: 2,
  rationale: 'private',
};
const data = {
  action,
  poolId,
  assignmentsHash,
  state: 'available',
  network: { ...totals, votingBodyAnswers: 3 },
  pool,
  networkHistory: [],
  poolHistory: [],
};
const spo = { role: 'spo', credential: poolId } as const;
const ownedVote = {
  proposal_id: canonicalActionId(action),
  voter: poolId,
  voter_role: 'spo',
  vote: 'no',
  counted: true,
};
function setup(enabled = true) {
  const query = vi.fn().mockResolvedValue(refs);
  const readGatewayGovernance = vi
    .fn()
    .mockResolvedValueOnce({ data, epoch: 5 })
    .mockResolvedValueOnce({ data: [ownedVote], next_cursor: null });
  const service = new SentimentReadService(
    { readGatewayGovernance } as unknown as BlockfrostService,
    { manager: { query } } as unknown as DataSource,
    { get: () => (enabled ? 'true' : undefined) } as unknown as ConfigService,
  );
  return { service, query, readGatewayGovernance };
}

describe('action sentiment read', () => {
  it('uses the pinned and platform candidates, serves pool sentiment and compares only the selected vote', async () => {
    const { service, query, readGatewayGovernance } = setup();
    const result = await service.read(action, spo);
    expect(query).toHaveBeenCalledWith(expect.not.stringContaining('cip179_'), [
      canonicalActionId(action),
    ]);
    expect(readGatewayGovernance).toHaveBeenNthCalledWith(
      1,
      `proposals/${'a'.repeat(64)}/2/sentiment`,
      { assignments: encoded, assignments_hash: assignmentsHash, pool: poolId },
    );
    expect(readGatewayGovernance).toHaveBeenNthCalledWith(2, 'votes', {
      proposal: canonicalActionId(action),
      voter_role: 'spo',
      voter: poolId,
      order: 'desc',
      limit: 1,
    });
    expect(result.network).toMatchObject({
      measuredAmong: 12,
      notCounted: { walletsWithoutDrep: 2, votingBodyAnswers: 3 },
      flags: { differs: { vote: 'no', headcount: 'yes' } },
    });
    expect(result.pool).toMatchObject({
      measuredAmong: 12,
      privateNoteCount: 2,
      delegatorsWithoutDrep: 3,
      signalledLovelace: '9007199254740996',
    });
    expect(JSON.stringify(result)).not.toContain('"rationale"');
  });

  it('omits F3 when the complete selected vote read is empty', async () => {
    const { service, readGatewayGovernance } = setup();
    readGatewayGovernance
      .mockReset()
      .mockResolvedValueOnce({ data, epoch: 5 })
      .mockResolvedValueOnce({ data: [], next_cursor: null });
    const result = await service.read(action, spo);
    expect(result.network?.flags).not.toHaveProperty('differs');
    expect(result.pool?.flags).not.toHaveProperty('differs');
  });

  it('does not request another role’s pool or add a ballot vote to a Stakeholder session', async () => {
    const { service, readGatewayGovernance } = setup();
    readGatewayGovernance.mockReset().mockResolvedValue({
      data: { ...data, poolId: null, pool: null },
      epoch: 5,
    });
    const result = await service.read(action, {
      role: 'delegator',
      credential: 'stake1verified',
    });
    expect(result.pool).toBeNull();
    expect(result.network?.flags).not.toHaveProperty('differs');
    expect(readGatewayGovernance).toHaveBeenCalledTimes(1);
    expect(readGatewayGovernance.mock.calls[0][1]).not.toHaveProperty('pool');
  });

  it('distinguishes confirmed no-survey from upstream outage', async () => {
    const { service, readGatewayGovernance } = setup();
    readGatewayGovernance
      .mockReset()
      .mockResolvedValueOnce({
        data: { action, assignmentsHash, poolId, state: 'no_survey' },
      })
      .mockRejectedValueOnce(new Error('Unavailable'));
    await expect(service.read(action, spo)).resolves.toEqual({
      action,
      network: null,
      pool: null,
    });
    await expect(service.read(action, spo)).rejects.toMatchObject({
      status: 503,
    });
  });

  it.each([
    { assignmentsHash: 'd'.repeat(64) },
    { poolId: 'pool1different' },
    { pool: null },
    { pool: { ...pool, privateNoteCount: 10 } },
    { network: { ...data.network, counts: { yes: 12, no: 1, abstain: 0 } } },
    { networkHistory: [{ epoch: 5, counts: totals.counts }] },
  ])(
    'fails closed for mismatched, inconsistent or non-ascending data %#',
    async (override) => {
      const { service, readGatewayGovernance } = setup();
      readGatewayGovernance
        .mockReset()
        .mockResolvedValueOnce({ data: { ...data, ...override }, epoch: 5 })
        .mockResolvedValueOnce({ data: [], next_cursor: null });
      await expect(service.read(action, spo)).rejects.toMatchObject({
        status: 503,
      });
    },
  );

  it('never applies an on-chain vote from another credential', async () => {
    const { service, readGatewayGovernance } = setup();
    readGatewayGovernance
      .mockReset()
      .mockResolvedValueOnce({ data, epoch: 5 })
      .mockResolvedValueOnce({
        data: [{ ...ownedVote, voter: 'pool1different' }],
        next_cursor: null,
      });
    await expect(service.read(action, spo)).rejects.toMatchObject({
      status: 503,
    });
  });

  it('is off by default and does not query any dependency', async () => {
    const { service, query, readGatewayGovernance } = setup(false);
    await expect(service.read(action, spo)).rejects.toMatchObject({
      status: 503,
    });
    expect(query).not.toHaveBeenCalled();
    expect(readGatewayGovernance).not.toHaveBeenCalled();
  });
});
