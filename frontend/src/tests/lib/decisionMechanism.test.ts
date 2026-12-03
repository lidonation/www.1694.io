import { expect, test } from 'vitest';
import catalogue from '../../../../backend/src/funding-groups/data/catalogue.json';
import { decisionMechanismSchema } from '@/lib/decisionMechanism';
import { detailFromEnvelope } from '@/lib/proposalDetail';
import { envelope } from '@/dev/fixtures/proposalDetail';
test.each(catalogue.groups)(
  'preserves $slug public decision text at the detail boundary',
  (group) => {
    const detail = detailFromEnvelope({
      ...envelope,
      record: { ...envelope.record, group },
    })!;
    expect(detail.record?.group.mechanism).toEqual(
      decisionMechanismSchema.parse(group.mechanism),
    );
  },
);

test('missing mechanism survives the detail boundary for a nonempty fallback statement', () => {
  expect(
    detailFromEnvelope({
      ...envelope,
      record: {
        ...envelope.record,
        group: { slug: 'unknown', name: 'New group' },
      },
    })?.record?.group,
  ).toMatchObject({ name: 'New group' });
});

test('a bare mechanism kind uses the same poll predicate as a group', async () => {
  const { isPollMechanism, supportsPoll } = await import('@/lib/proposalScope');
  for (const kind of ['drep-poll', 'committee', 'dao-member-vote', ''])
    expect(isPollMechanism(kind)).toBe(supportsPoll({ mechanism: { kind } }));
  expect(isPollMechanism(undefined)).toBe(false);
});
