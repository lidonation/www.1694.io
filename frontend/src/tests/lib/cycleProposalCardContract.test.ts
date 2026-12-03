import { expect, test } from 'vitest';
import { cycleProposalListSchema } from '@/lib/cycleProposalList';
import fixture from '../../../cypress/fixtures/cycle-proposal-list.json';

test('SSR validation retains the card mechanism, source reports and explicit poll provider mapping', () => {
  const report = fixture.data[0].awarded;
  const input = {
    ...fixture,
    cardContext: {
      groupName: 'Intersect',
      cycleLabel: 'Sample cycle',
      cycleState: 'closed',
      mechanism: 'drep-poll',
      hasAwardReports: true,
      programmeRecord: null,
    },
    data: [
      {
        ...fixture.data[0],
        distributionDate: '2025-09-29',
        recipientName: 'Published recipient',
        reportedFigures: { awarded: report },
        poll: { proposalId: '123', yesShare: 71, responses: 9 },
      },
    ],
  };
  const parsed = cycleProposalListSchema.parse(input);
  expect(parsed.cardContext).toEqual(input.cardContext);
  expect(parsed.data[0]).toMatchObject({
    distributionDate: '2025-09-29',
    recipientName: 'Published recipient',
    reportedFigures: { awarded: report },
    poll: { proposalId: '123', yesShare: 71, responses: 9 },
  });
  expect(
    cycleProposalListSchema.safeParse({
      ...input,
      cardContext: {
        ...input.cardContext,
        programmeRecord: { label: 'Unsafe', url: 'javascript:alert(1)' },
      },
    }).success,
  ).toBe(false);
});
