import { describe, it, expect, vi } from 'vitest';
import { DataSource } from 'typeorm';
import type { HttpService } from '@nestjs/axios';
import type { ConfigService } from '@nestjs/config';
import type { Signature } from '../entities/signatures.entity';
import { BudgetInteractionService } from './budget-interaction.service';
import type {
  BudgetPollRegistry,
  RegistryPoll,
} from './budget-registry.contract';

const session = { stakeKey: 'stakeA' } as Signature;
const config = {
  get: () => 'https://test.invalid/api',
} as unknown as ConfigService;
describe('local refusals never touch any GovTool client method', () => {
  const cases = [
    ['closed poll', { open: false }, 'post', '2', 'drepA', 'drepA', 403],
    ['wrong proposal', { proposalId: '9' }, 'post', '2', 'drepA', 'drepA', 400],
    ['wrong poll', {}, 'post', '9', 'drepA', 'drepA', 400],
    ['unknown current power', {}, 'post', '2', 'drepA', 'drepA', 503],
    ['holder', {}, 'post', '2', null, null, 403],
    ['mismatched sign-in', {}, 'post', '2', 'drepA', 'drepB', 403],
    ['non-own change', {}, 'put', undefined, 'drepA', 'drepA', 403],
    ['non-own withdrawal', {}, 'delete', undefined, 'drepA', 'drepA', 403],
    [
      'duplicate response',
      { responses: [{ id: '10', drepKey: 'id:drepA', vote: true }] },
      'post',
      '2',
      'drepA',
      'drepA',
      403,
    ],
  ] as const;
  it.each(cases)(
    '%s',
    async (_label, patch, method, pollId, owner, bound, status) => {
      const http = Object.fromEntries(
        ['get', 'post', 'put', 'delete', 'patch', 'request'].map((k) => [
          k,
          vi.fn(() => {
            throw new Error('network reached');
          }),
        ]),
      );
      const manager = { query: vi.fn() };
      const begin = vi.fn(async () => {});
      const registry: BudgetPollRegistry = {
        withCurrent: async (_id, operation) =>
          operation(
            {
              proposalId: '1',
              pollId: '2',
              open: true,
              responses: [],
              ...patch,
            } as RegistryPoll,
            manager as never,
            begin,
          ),
      };
      const db = {
        transaction: async (cb: (m: unknown) => unknown) => cb(manager),
        getRepository: () => ({ findOne: async () => null }),
      } as unknown as DataSource;
      const service = new BudgetInteractionService(
        db,
        http as unknown as HttpService,
        config,
        {
          resolve: async () => ({
            ownedDrepId: owner,
            govTool: {
              stakeKey: 'stakeA',
              drepId: bound,
              accessToken: 'fixture',
              expiresAt: new Date(Date.now() + 60000),
            },
          }),
        },
        { isOpen: async () => true },
        undefined,
        registry,
      );
      const work =
        method === 'post'
          ? service.createVote(
              '1',
              { data: { bd_poll_id: pollId!, vote_result: true } },
              session,
            )
          : method === 'put'
            ? service.changeVote('1', { data: { vote_result: false } }, session)
            : service.withdrawVote('1', session);
      await expect(work).rejects.toMatchObject({ status });
      expect(manager.query).not.toHaveBeenCalled();
      expect(begin).not.toHaveBeenCalled();
      for (const spy of Object.values(http)) expect(spy).not.toHaveBeenCalled();
    },
  );
  it('unavailable registry denies comment and vote before all network calls', async () => {
    const http = { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() };
    const service = new BudgetInteractionService(
      {} as DataSource,
      http as unknown as HttpService,
      config,
      {
        resolve: async () => ({
          ownedDrepId: 'drepA',
          govTool: {
            stakeKey: 'stakeA',
            drepId: 'drepA',
            accessToken: 'fixture',
            expiresAt: new Date(Date.now() + 60000),
          },
        }),
      },
      { isOpen: async () => true },
    );
    await expect(
      service.createComment('1', { data: { comment_text: 'text' } }, session),
    ).rejects.toMatchObject({ status: 503 });
    await expect(
      service.createVote(
        '1',
        { data: { bd_poll_id: '2', vote_result: true } },
        session,
      ),
    ).rejects.toMatchObject({ status: 503 });
    for (const spy of Object.values(http)) expect(spy).not.toHaveBeenCalled();
  });
});
