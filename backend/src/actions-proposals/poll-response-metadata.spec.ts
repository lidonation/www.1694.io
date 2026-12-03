import { expect, test } from 'vitest';
import { pollDrepName, pollResponseMetadata } from './poll-response-metadata';
test('reason text and next action are server-provided, with exact identity and unknown power preserved', () => {
  expect(pollResponseMetadata('not_a_drep', 'preview')).toMatchObject({
    reasonText:
      'This sign-in is not an active DRep. You can still comment on this proposal.',
    network: 'preview',
    publishedTo: 'GovTool',
  });
  expect(pollResponseMetadata('signed_out', null).reasonText).toContain(
    'wallet that holds your DRep key',
  );
  expect(pollResponseMetadata('poll_closed', 'mainnet').reasonText).toContain(
    'closed',
  );
});

import { BudgetInteractionService } from './budget-interaction.service';
import { ConfigService } from '@nestjs/config';
import type { Signature } from '../entities/signatures.entity';
import type { DataSource } from 'typeorm';
import type { HttpService } from '@nestjs/axios';
import { vi } from 'vitest';
import { budgetDrepKey } from './budget-identity';
function fixture() {
  let open = true;
  let owner: string | null = 'drep-server';
  let expired = false;
  const db = {
    getRepository: () => ({
      findOne: ({ select }: { select: { metadata?: boolean } }) =>
        Promise.resolve(
          select.metadata
            ? {
                metadata: {
                  body: { givenName: { '@value': 'Verified DRep' } },
                },
              }
            : { votingPowerAda: '42.123456' },
        ),
    }),
  };
  const http = { get: vi.fn(), post: vi.fn() };
  const service = new BudgetInteractionService(
    db as unknown as DataSource,
    http as unknown as HttpService,
    new ConfigService({ CARDANO_NETWORK: 'preview' }),
    {
      resolve: () =>
        Promise.resolve({
          ownedDrepId: owner,
          govTool: {
            stakeKey: 'stake-server',
            drepId: owner,
            accessToken: 'test-only',
            expiresAt: new Date(Date.now() + (expired ? -1000 : 60000)),
          },
        }),
    },
    { isOpen: () => Promise.resolve(open) },
    undefined,
    {
      withCurrent: async (_id, operation) =>
        operation(
          {
            proposalId: '1',
            pollId: '2',
            open,
            responses: [
              { id: '10', drepKey: budgetDrepKey('drep-server'), vote: true },
            ],
          },
          {} as never,
          async () => {},
        ),
    },
  );
  return {
    service,
    http,
    setClosed: () => {
      open = false;
    },
    setHolder: () => {
      owner = null;
    },
    setExpired: () => {
      expired = true;
    },
  };
}
test('enriches only server-resolved identity and preserves existing closed responses without enabling writes', async () => {
  const f = fixture();
  const session = { stakeKey: 'stake-server' } as Signature;
  const answer = await f.service.eligibility('1', session);
  expect(answer).toMatchObject({
    drepId: 'drep-server',
    drepName: 'Verified DRep',
    network: 'preview',
    publishedTo: 'GovTool',
    votingPowerAda: '42.123456',
    signing: { stakeKey: 'stake-server', drepId: 'drep-server' },
  });
  f.setHolder();
  expect(await f.service.eligibility('1', session)).toMatchObject({
    canRespond: false,
    reason: 'not_a_drep',
    drepId: null,
    reasonText:
      'This sign-in is not an active DRep. You can still comment on this proposal.',
  });
  expect(f.http.get).not.toHaveBeenCalled();
});
test('signed-out answer discloses no identity or signing keys', async () => {
  expect(await fixture().service.eligibility('1')).toMatchObject({
    reason: 'signed_out',
    drepId: null,
    drepName: null,
    signing: null,
    canRespond: false,
  });
});

test('closed cycles retain the verified owner response even when GovTool sign-in expired', async () => {
  const f = fixture();
  f.setClosed();
  f.setExpired();
  expect(
    await f.service.eligibility('1', { stakeKey: 'stake-server' } as Signature),
  ).toMatchObject({
    reason: 'poll_closed',
    canRespond: false,
    canChange: false,
    canWithdraw: false,
    response: { id: '10', vote_result: true },
  });
  expect(await f.service.eligibility('1')).toMatchObject({
    reason: 'poll_closed',
    drepId: null,
    signing: null,
  });
});

test.each([
  null,
  [],
  { body: { givenName: { other: 'x' } } },
  { givenName: 3 },
])('invalid names are never trusted: %j', (value) => {
  expect(pollDrepName(value)).toBeNull();
});
