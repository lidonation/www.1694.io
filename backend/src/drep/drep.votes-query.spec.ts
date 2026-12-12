import { describe, expect, it } from 'vitest';
import { bech32 } from 'bech32';
import {
  govActionsVotesLocateQuerySchema,
  govActionsVotesQuerySchema,
} from './drep.schemas';
describe('vote record input contract', () => {
  it('defaults to five and keeps only supported keys', () => {
    expect(govActionsVotesQuerySchema.parse({ ignored: true })).toEqual({
      page: 1,
      perPage: 5,
    });
    expect(
      govActionsVotesQuerySchema.parse({
        page: '2',
        perPage: '100',
        vote: 'did_not_vote',
        actionType: 'info_action',
        status: 'voting_open',
      }),
    ).toMatchObject({
      page: 2,
      perPage: 100,
      vote: 'did_not_vote',
      actionType: 'info_action',
      status: 'voting_open',
    });
  });
  it.each([
    { perPage: '101' },
    { page: '0' },
    { page: '1.5' },
    { vote: ['yes', 'no'] },
    { vote: "yes' OR true--" },
    { status: 'other' },
    { actionType: 'other' },
  ])('rejects invalid public input %j', (input) => {
    expect(govActionsVotesQuerySchema.safeParse(input).success).toBe(false);
  });
});

describe('vote locator input contract', () => {
  const actionId = bech32.encode(
    'gov_action',
    bech32.toWords(Buffer.alloc(33, 1)),
  );
  it('accepts only a canonical target and strips all list controls', () => {
    expect(
      govActionsVotesLocateQuerySchema.parse({
        actionId,
        vote: ['no', 'yes'],
        status: 'bad',
        actionType: 'info_action',
        page: '99',
        perPage: '100',
      }),
    ).toEqual({ actionId });
  });
  it.each([255, 256, 65535])(
    'accepts the link helper index range at %i',
    (index) => {
      const bytes = Buffer.concat([
        Buffer.alloc(32, 1),
        Buffer.from(index > 255 ? [index >> 8, index & 255] : [index]),
      ]);
      const id = bech32.encode('gov_action', bech32.toWords(bytes));
      expect(govActionsVotesLocateQuerySchema.parse({ actionId: id })).toEqual({
        actionId: id,
      });
    },
  );
  it.each([
    {},
    { actionId: '' },
    { actionId: ['a', 'b'] },
    { actionId: "' OR true--" },
    { actionId: actionId.toUpperCase() },
    { actionId: actionId.slice(0, -1) + 'q' },
    { actionId: bech32.encode('drep', bech32.toWords(Buffer.alloc(33))) },
    { actionId: bech32.encode('gov_action', bech32.toWords(Buffer.alloc(32))) },
    { actionId: bech32.encode('gov_action', bech32.toWords(Buffer.alloc(34))) },
    { actionId: bech32.encode('gov_action', bech32.toWords(Buffer.alloc(35))) },
    { actionId: 'x'.repeat(10000) },
  ])('rejects invalid locator target %j', (input) => {
    expect(govActionsVotesLocateQuerySchema.safeParse(input).success).toBe(
      false,
    );
  });
});
