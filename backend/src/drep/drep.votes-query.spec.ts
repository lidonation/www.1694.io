import { describe, expect, it } from 'vitest';
import { govActionsVotesQuerySchema } from './drep.schemas';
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
