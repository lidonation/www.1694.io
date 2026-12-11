import { describe, it, expect, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import type { HttpService } from '@nestjs/axios';
import type { ConfigService } from '@nestjs/config';
import { of } from 'rxjs';
import { BudgetInteractionService } from './budget-interaction.service';
import { materializeBudgetClose } from './budget-snapshot';
import { BudgetSnapshotStore } from './budget-snapshot.store';
const config = {
  get: () => 'https://test.invalid/api',
} as unknown as ConfigService;
const final = () =>
  materializeBudgetClose({
    reference: {
      id: 'frozen',
      epoch: 600,
      capturedAt: '2026-12-02T13:00:00Z',
      source: 'close-source',
    },
    threshold: null,
    powers: [{ drepId: 'A', powerAda: '1' }],
    polls: [
      {
        proposalId: '1',
        pollId: '2',
        responses: [
          {
            id: '10',
            drepId: 'A',
            vote: true,
            withdrawn: false,
            createdAt: null,
          },
        ],
      },
    ],
  })[0];
describe('public immutable final/pending/live reader', () => {
  it('reads the stored final before ANY upstream lookup, even if a poll was deleted or the cycle metadata was edited', async () => {
    const frozen = final();
    const http = {
      get: vi.fn(() => {
        throw new Error('upstream deleted');
      }),
    };
    const db = {
      query: vi.fn(() => Promise.resolve([{ result: frozen }])),
      getRepository: vi.fn(),
    };
    const store = new BudgetSnapshotStore(db as unknown as DataSource);
    const s = new BudgetInteractionService(
      db as unknown as DataSource,
      http as unknown as HttpService,
      config,
      undefined,
      { isOpen: () => Promise.resolve(true) },
      store,
    );
    expect(await s.tally('1')).toEqual(frozen);
    expect(http.get).not.toHaveBeenCalled();
    expect(db.getRepository).not.toHaveBeenCalled();
  });
  it('refuses an ambiguous default poll rather than choosing an unrelated final', async () => {
    const db = {
      query: vi.fn(() =>
        Promise.resolve([
          { result: final() },
          { result: { ...final(), pollId: '3' } },
        ]),
      ),
    };
    await expect(
      new BudgetSnapshotStore(db as unknown as DataSource).readProposal('1'),
    ).rejects.toMatchObject({ status: 503 });
  });
  it('rejects a mismatched final identity rather than leaking it', async () => {
    const frozen = final();
    frozen.proposalId = 'another';
    const s = new BudgetInteractionService(
      {} as DataSource,
      {} as HttpService,
      config,
      undefined,
      undefined,
      {
        read: () => Promise.resolve(null),
        readProposal: () => Promise.resolve(frozen),
      },
    );
    await expect(s.tally('1')).rejects.toMatchObject({ status: 503 });
  });
  it.each([false, true])(
    'closed pending and open live share counts without making pending power live (open=%s)',
    async (open) => {
      const read = vi.fn(() => Promise.resolve(null));
      const http = {
        get: vi.fn((url: string) =>
          of({
            data: {
              data: url.endsWith('/bd-polls')
                ? [{ id: '2', attributes: { bd_proposal_id: '1' } }]
                : [
                    {
                      id: '10',
                      attributes: {
                        bd_poll_id: '2',
                        drep_id: 'A',
                        vote_result: true,
                      },
                    },
                  ],
              meta: { pagination: { page: 1, pageCount: 1, total: 1 } },
            },
          }),
        ),
      };
      const db = {
        query: vi.fn((sql: string) =>
          Promise.resolve(
            sql.includes('clock_timestamp') ? [{ at: new Date() }] : [],
          ),
        ),
        getRepository: vi.fn(),
      };
      const s = new BudgetInteractionService(
        db as unknown as DataSource,
        http as unknown as HttpService,
        config,
        undefined,
        { isOpen: () => Promise.resolve(open) },
        { read, readProposal: () => Promise.resolve(null) },
      );
      const r = await s.tally('1');
      expect(read).not.toHaveBeenCalled();
      expect(r.state).toBe(open ? 'live' : 'pending');
      expect(r.yes.count).toBe(1);
      expect(r.snapshot).toBeNull();
      expect(db.getRepository).not.toHaveBeenCalled();
      if (!open) {
        expect(r.totalPowerAda).toBeNull();
        expect(r.yes.powerAda).toBeNull();
        expect(r.no.powerAda).toBeNull();
        expect(r.yes.sharePercent).toBeNull();
        expect(r.no.sharePercent).toBeNull();
        expect(
          r.responders.every(
            (row) => row.powerAda === null && row.sharePercent === null,
          ),
        ).toBe(true);
      }
    },
  );
});
