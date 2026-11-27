// Partial infrastructure doubles exercise the public contract without constructing full TypeORM/BullMQ clients.
import { describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import { DrepController } from './drep.controller';
import { DrepService } from './drep.service';
import { GovernanceService } from 'src/governance/governance.service';
import { VoterService } from 'src/voter/voter.service';
import { MiscellaneousService } from 'src/miscellaneous/miscellaneous.service';
import { createValidationTestApp } from '../../test/helpers/validation-test-app';

describe('public directory provenance over HTTP', () => {
  it.each([
    ['2026-11-27T10:00:00Z', 600, 600],
    ['2026-11-20T10:00:00Z', 598, 600],
    [null, null, null],
  ])(
    'preserves raw fresh/stale/unknown fields through GET /dreps (%s)',
    async (updated_at, epoch, chainEpoch) => {
      const db = {
        query: vi.fn(async (sql: string) =>
          sql.includes('sync_state') ? [{ updated_at, epoch }] : [],
        ),
        getRepository: () => ({
          createQueryBuilder: () => ({
            getMany: async () => [
              {
                drepId: 'drep1a',
                hex: 'a'.repeat(56),
                metadata: {
                  url: 'https://example.test/metadata',
                  json_metadata: null,
                },
                createdAt: new Date('2026-01-01'),
              },
            ],
          }),
        }),
      };
      const governance = new GovernanceService(db as any, new ConfigService(), {
        getLatestBlock: vi.fn().mockResolvedValue({ epoch: chainEpoch }),
      } as any);
      const service = Object.assign(Object.create(DrepService.prototype), {
        governanceService: governance,
      }) as DrepService;
      const app = await createValidationTestApp(DrepController, [
        { provide: DrepService, useValue: service },
        { provide: VoterService, useValue: {} },
        { provide: MiscellaneousService, useValue: {} },
      ]);
      try {
        const { body } = await request(app.getHttpServer())
          .get('/dreps')
          .expect(200);
        expect(body).toMatchObject({
          totalItems: 1,
          currentPage: 1,
          itemsPerPage: 24,
          totalPages: 1,
          updatedAt: updated_at ? new Date(updated_at).toISOString() : null,
          epoch,
          chainEpoch,
          data: [
            {
              givenName: null,
              metadataStatus: 'unavailable',
              metadataUrl: 'https://example.test/metadata',
            },
          ],
        });
      } finally {
        await app.close();
      }
    },
  );
  it.each([undefined, '600', -1, NaN])(
    'never replaces unknown provider epoch with a clock estimate (%s)',
    async (epoch) => {
      const service = new GovernanceService({} as any, new ConfigService(), {
        getLatestBlock: vi.fn().mockResolvedValue({ epoch }),
      } as any);
      expect(await service['getCurrentEpoch'](false)).toBeNull();
    },
  );
  it('keeps provider failures unknown for the list, without altering timeline fallback', async () => {
    const service = new GovernanceService({} as any, new ConfigService(), {
      getLatestBlock: vi.fn().mockRejectedValue(new Error('unavailable')),
    } as any);
    expect(await service['getCurrentEpoch'](false)).toBeNull();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      expect(await service['getCurrentEpoch']()).toBeTypeOf('number');
    } finally {
      warn.mockRestore();
    }
  });
});
