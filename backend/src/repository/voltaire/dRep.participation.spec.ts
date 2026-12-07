import { GovernanceSessionService } from 'src/auth/governance-session.service';
import { DrepMatchService } from 'src/drep/drep-match.service';
import { ClaimService } from 'src/drep/claim.service';
import request from 'supertest';
import type { Server } from 'node:http';
import { DrepController } from 'src/drep/drep.controller';
import { VoterService } from 'src/voter/voter.service';
import { MiscellaneousService } from 'src/miscellaneous/miscellaneous.service';
import { createValidationTestApp } from '../../../test/helpers/validation-test-app';
import { describe, it, expect, vi } from 'vitest';
import { DRepRepository } from './dRep.repository';
import { DrepService } from 'src/drep/drep.service';

function fixture(
  row = {
    registration_epoch: 500 as number | null,
    total_actions: '4',
    participation: '3',
  },
) {
  const db = {
    createEntityManager: () => ({}),
    query: vi.fn().mockResolvedValue([row]),
  };
  const repo = new DRepRepository(db as never, {} as never);
  vi.spyOn(repo, 'resolveDrepId').mockResolvedValue('known');
  vi.spyOn(repo, 'getAllDrepIds').mockResolvedValue(['known', 'alias']);
  return { repo, db };
}

describe('since-registration participation', () => {
  it('returns one consistent window and the counts and rate within it', async () => {
    const { repo } = fixture();
    expect(await repo.getGovernanceParticipation('known')).toEqual({
      participation: 3,
      total_actions: 4,
      non_participation: 1,
      rate: 75,
      reason: null,
      window: { kind: 'since_registration', registration_epoch: 500 },
    });
  });
  it('returns null figures, not a zero percent, when no action closed', async () => {
    const { repo } = fixture({
      registration_epoch: 500,
      total_actions: '0',
      participation: '0',
    });
    expect(await repo.getGovernanceParticipation('known')).toMatchObject({
      participation: null,
      total_actions: null,
      rate: null,
      reason: 'no_closed_actions',
    });
  });
  it('does not invent an epoch when registration is missing', async () => {
    const { repo } = fixture({
      registration_epoch: null,
      total_actions: '0',
      participation: '0',
    });
    expect(await repo.getGovernanceParticipation('known')).toMatchObject({
      reason: 'registration_unavailable',
      participation: null,
    });
  });
  it('distinguishes an unknown DRep from a known zero-vote record', async () => {
    const { repo, db } = fixture();
    vi.spyOn(repo, 'resolveDrepId').mockResolvedValue(null);
    expect(await repo.getGovernanceParticipation('missing')).toMatchObject({
      reason: 'unknown_drep',
      participation: null,
    });
    expect(db.query).not.toHaveBeenCalled();
  });
  it.each(['drep_always_abstain', 'drep_always_no_confidence'])(
    'has no figure for %s',
    async (id) => {
      const { repo, db } = fixture();
      expect(await repo.getGovernanceParticipation(id)).toMatchObject({
        reason: 'automatic_option',
        participation: null,
      });
      expect(db.query).not.toHaveBeenCalled();
    },
  );
  it('returns HTTP 503 with a null figure and reason on lookup failure', async () => {
    const service = Object.assign(Object.create(DrepService.prototype), {
      drepRepository: {
        getGovernanceParticipation: vi
          .fn()
          .mockRejectedValue(new Error('private database details')),
      },
    }) as DrepService;
    await expect(
      service.getGovernanceParticipation('known'),
    ).rejects.toMatchObject({
      status: 503,
      response: { participation: null, reason: 'lookup_failed' },
    });
    const app = await createValidationTestApp(DrepController, [
      { provide: DrepService, useValue: service },
      { provide: ClaimService, useValue: {} },
      { provide: GovernanceSessionService, useValue: {} },
      { provide: DrepMatchService, useValue: {} },
      { provide: VoterService, useValue: {} },
      { provide: MiscellaneousService, useValue: {} },
    ]);
    try {
      const response = await request(app.getHttpServer() as Server)
        .get('/dreps/known/governance-participation')
        .expect(503);
      expect(response.body as unknown).toEqual({
        participation: null,
        reason: 'lookup_failed',
      });
    } finally {
      await app.close();
    }
  });
});
