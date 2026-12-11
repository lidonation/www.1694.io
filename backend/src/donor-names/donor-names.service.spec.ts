import { describe, expect, it } from 'vitest';
import { donorChallengeSchema, donorProofSchema } from './donor-names.contract';
import { donorNamingMessage } from './donor-names.service';

describe('donor naming contract', () => {
  it('renders the exact English message, in stable order without abbreviating addresses', () => {
    expect(
      donorNamingMessage(
        {
          network: 'mainnet',
          source: { entityId: 'ent_test' },
          donations: ['a'.repeat(64), 'b'.repeat(64)],
        },
        {
          source: { entityId: 'ent_test' },
          name: 'Kijani Labs',
          id: 'ent_test',
        },
        {
          stakeAddress: 'stake1whole',
          nonce: '0'.repeat(32),
          issuedAt: '2026-12-03T09:20:00.000Z',
          expiresAt: '2026-12-03T09:30:00.000Z',
        },
      ),
    ).toBe(
      `1694.io: control of a wallet that paid a treasury donation\nSite: https://www.1694.io\nNetwork: Cardano mainnet\nName: Kijani Labs (ent_test)\nDonation: ${'a'.repeat(64)}\nDonation: ${'b'.repeat(64)}\nStake address: stake1whole\nNonce: ${'0'.repeat(32)}\nIssued: 2026-12-03T09:20:00.000Z\nExpires: 2026-12-03T09:30:00.000Z\nSign this only on 1694.io.`,
    );
  });
  it('rejects line injection in a live source label', () => {
    expect(() =>
      donorNamingMessage(
        {
          network: 'preview',
          source: { drepProfileId: 1 },
          donations: ['a'.repeat(64)],
        },
        {
          source: { drepProfileId: 1 },
          name: 'Ada\nDonation: injected',
          id: 'drep1',
        },
        {
          stakeAddress: 'stake_test',
          nonce: '0',
          issuedAt: 'now',
          expiresAt: 'later',
        },
      ),
    ).toThrow();
  });
  it('bounds untrusted inputs and accepts the same proof object from an offline file', () => {
    const valid = { source: { drepProfileId: 1 }, donations: ['a'.repeat(64)] };
    expect(donorChallengeSchema.safeParse(valid).success).toBe(true);
    for (const value of [
      { ...valid, donations: [] },
      { ...valid, donations: Array(101).fill('a'.repeat(64)) },
      { ...valid, donations: ['a'.repeat(64), 'a'.repeat(64)] },
      { ...valid, donations: ['deposit'] },
      { ...valid, stakeKey: 'forged' },
      { ...valid, source: { entityId: 'ent_a', drepProfileId: 1 } },
      { ...valid, source: { drepProfileId: 1.5 } },
    ])
      expect(donorChallengeSchema.safeParse(value).success).toBe(false);
    expect(
      donorProofSchema.parse({
        challengeId: '00000000-0000-4000-8000-000000000000',
        signature: 'abcd',
        signatureKey: '1234',
        method: 'signed_message_offline',
      }).method,
    ).toBe('signed_message_offline');
    for (const signature of ['0', 'zz', 'aa'.repeat(16385)])
      expect(
        donorProofSchema.safeParse({
          challengeId: '00000000-0000-4000-8000-000000000000',
          signature,
          signatureKey: '12',
        }).success,
      ).toBe(false);
  });
});

import { vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { CardanoSignerService } from '../auth/cardano-signer.service';
import { DonorNamesService } from './donor-names.service';

vi.mock('../common/profile-owner', () => ({
  ownedProfileIds: () => Promise.resolve([7]),
}));
vi.mock('../drep/gateway-drep-names', () => ({
  gatewayDrepNames: (_chain: unknown, ids: string[]) =>
    Promise.resolve(
      new Map(ids.map((id) => [id, id === 'drep1named' ? 'Named DRep' : null])),
    ),
}));

describe('donor name sources', () => {
  const service = (rows: unknown[]) =>
    new DonorNamesService(
      { query: () => Promise.resolve(rows) } as unknown as DataSource,
      new ConfigService({ CARDANO_NETWORK: 'preview' }),
      {} as CardanoSignerService,
      {} as BlockfrostService,
    );
  const session = { stakeKey: 'stake_test1u', sessionId: 's' };

  it('names a claimed DRep profile from its on-chain metadata, falling back to its ID', async () => {
    const names = await service([
      {
        drepProfileId: 7,
        entityId: null,
        id: 'drep1named',
        name: 'drep1named',
        slug: null,
      },
      {
        drepProfileId: 8,
        entityId: null,
        id: 'drep1plain',
        name: 'drep1plain',
        slug: null,
      },
      {
        drepProfileId: null,
        entityId: 'e1',
        id: 'e1',
        name: 'Entity Name',
        slug: 'entity',
      },
    ]).names(session);
    expect(names.map((n) => n.name)).toEqual([
      'Named DRep',
      'drep1plain',
      'Entity Name',
    ]);
  });
});
