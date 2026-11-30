import { expect, test } from 'vitest';
import { homeTimelineEntry, homeVoteReference } from '@/lib/homeActivity';
import type { ActivityItem } from '../../types/activity';
const item: ActivityItem = {
  id: 'n',
  kind: 'delegation',
  cursor: 'n',
  time: '1',
  timestamp: '2026-11-27T09:00:00Z',
  epoch: 594,
  drep: { id: 'alice', name: 'Ada' },
};
test('exact ADA strings become signed Timeline lovelace without Number precision loss', () => {
  for (let i = 0; i < 64; i++) {
    const whole = BigInt('45000000000000000') + BigInt(i);
    const fraction = String(i * 127).padStart(6, '0');
    expect(
      homeTimelineEntry({ ...item, amountAda: `${whole}.${fraction}` })
        .total_stake,
    ).toBe((whole * BigInt(1000000) + BigInt(fraction)).toString());
  }
  for (const amountAda of [null, 'bad', 'Infinity', '1.0000001', '-1'])
    expect(homeTimelineEntry({ ...item, amountAda }).total_stake).toBeNull();
});
test('optional public activity fields never manufacture status or fetch an unverified rationale', () => {
  expect(homeVoteReference(item)).toBeUndefined();
  const reference = homeVoteReference({
    ...item,
    kind: 'vote',
    vote: 'yes',
    rationale: { url: 'https://example.com/r', hash: null },
  })!;
  expect(reference.found).toBe(false);
  expect(reference.status).toBe('unknown');
  expect(reference.rationale).toBeNull();
});
