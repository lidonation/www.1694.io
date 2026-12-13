import { ForbiddenException, Logger } from '@nestjs/common';
import type { Request } from 'express';
import { expect, test, vi } from 'vitest';
import { bech32 } from 'bech32';
import type { GatewayCommittee } from '../governance/committee-gateway';
import { canonicalActionId } from '../governance/action-id';
import { CommitteeReviewController } from './committee-review.controller';
import { CommitteeReviewService } from './committee-review.service';

const ref = `${'a'.repeat(64)}#0`;
const id = canonicalActionId(ref);
const hot = (n: number) =>
  bech32.encode(
    'cc_hot',
    bech32.toWords(Buffer.concat([Buffer.of(2), Buffer.alloc(28, n)])),
  );
const request = { headers: {} } as Request;

function setup() {
  const require = vi
    .fn()
    .mockResolvedValue({ role: 'committee', credential: hot(2) });
  const byIds = vi.fn().mockResolvedValue(
    new Map([
      [
        ref,
        {
          id,
          tx_hash: 'a'.repeat(64),
          cert_index: 0,
          governance_type: 'new_constitution',
        },
      ],
    ]),
  );
  const vote = {
    proposal_id: id,
    proposal_tx_hash: 'a'.repeat(64),
    proposal_cert_index: 0,
    voter_role: 'constitutional_committee',
    voter: hot(1),
    vote: 'yes',
    counted: true,
    epoch: 10,
    voted_at: '2026-01-02T03:04:05Z',
    anchor_url: 'https://example.org/vote',
    anchor_hash: 'a'.repeat(64),
  };
  const committeeVotes = vi
    .fn()
    .mockResolvedValue([{ ...vote, privateDraft: 'not public' }]);
  const readGatewayGovernance = vi.fn(
    async (route: string, query?: { epoch: number }) => {
      if (route === 'tip')
        return Promise.resolve({ data: { network: 'preview' } });
      if (route !== 'committee' || !query) throw new Error('unexpected route');
      const epoch = query.epoch;
      const data: GatewayCommittee = {
        epoch,
        quorum: { numerator: '2', denominator: '3' },
        no_confidence: false,
        proposal_id: null,
        members: [1, 2].map((n) => ({
          cold_id: `cold-${n}`,
          cold_has_script: false,
          hot_has_script: false,
          status: 'authorized',
          expiration_epoch: 12,
          hot_id: hot(n === 2 && epoch === 10 ? 3 : n),
        })),
      };
      return Promise.resolve({ data, epoch: 11, freshness: 'current' });
    },
  );
  const query = vi
    .fn()
    .mockResolvedValue([{ cold_credential: 'cold-2', name: 'Known member' }]);
  const service = new CommitteeReviewService(
    { byIds } as never,
    {
      tally: vi.fn().mockResolvedValue({ power_epoch: 10 }),
      committeeVotes,
    } as never,
    {
      readGatewayGovernance,
      getLatestEpoch: vi.fn().mockResolvedValue({ epoch: 11 }),
      getEpochParameters: vi.fn().mockResolvedValue({
        epoch: 10,
        protocol_major_ver: 10,
        committee_min_size: '2',
      }),
    } as never,
    { query } as never,
  );
  const controller = new CommitteeReviewController(
    { require } as never,
    service,
  );
  return { controller, require, byIds, committeeVotes, vote, query };
}

test('requires a committee session before reading actions or names', async () => {
  const { controller, require, byIds, query } = setup();
  require.mockRejectedValue(new ForbiddenException());
  await expect(controller.read(ref, request)).rejects.toMatchObject({
    status: 403,
  });
  expect(require).toHaveBeenCalledWith(request, 'committee');
  expect(byIds).not.toHaveBeenCalled();
  expect(query).not.toHaveBeenCalled();
});

test('reads the evaluation epoch; own identity survives hot-key rotation without leaking draft fields', async () => {
  vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', 'preview');
  try {
    const { controller, query } = setup();
    const result = await controller.read(ref, request);
    expect(result).toEqual({
      epoch: 10,
      threshold: {
        kind: 'required',
        yesNeeded: 2,
        denominator: 2,
        quorum: 2 / 3,
      },
      counts: { yes: 1, no: 0, abstain: 0 },
      members: [
        { credential: 'cold-2', name: 'Known member', own: true, vote: null },
        {
          credential: 'cold-1',
          name: null,
          own: false,
          vote: {
            choice: 'yes',
            date: '2026-01-02T03:04:05.000Z',
            rationale: 'https://example.org/vote',
          },
        },
      ],
    });
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('committee_member_names'),
      ['preview', 10, ['cold-1', 'cold-2']],
    );
  } finally {
    vi.unstubAllEnvs();
  }
});

test('fails closed on a vote attached to another action', async () => {
  vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', 'preview');
  try {
    const { controller, committeeVotes, vote, query } = setup();
    committeeVotes.mockResolvedValue([{ ...vote, proposal_id: 'different' }]);
    await expect(controller.read(ref, request)).rejects.toMatchObject({
      status: 503,
    });
    expect(query).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllEnvs();
  }
});

test('a name registry failure still returns the roster by credential', async () => {
  vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', 'preview');
  const warn = vi
    .spyOn(Logger.prototype, 'warn')
    .mockImplementation(() => undefined);
  try {
    const { controller, query } = setup();
    query.mockRejectedValue(new Error('registry down'));
    const result = await controller.read(ref, request);
    expect(result.members.map((m) => [m.credential, m.name])).toEqual([
      ['cold-2', null],
      ['cold-1', null],
    ]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('registry down'));
  } finally {
    warn.mockRestore();
    vi.unstubAllEnvs();
  }
});
