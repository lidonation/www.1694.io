import { expect, test } from 'vitest';
import { homeTimelineEntry, homeVoteReference } from '@/lib/homeActivity';
import { homeActivityResponse } from '@/lib/homeActivityResponse';
import type { ActivityItem } from '../../types/activity';
import { ACTIVITY_KINDS } from '../../../backend/src/activity/activity.types';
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
test('the server-rendered page accepts every kind the feed can send, with what each one shows', () => {
  const treasury = {
    event: 'paid' as const,
    txHash: 'a'.repeat(64),
    amounts: [{ asset: 'ADA', amount: '190000' }],
    milestones: 3,
    sources: [{ name: 'Ledger maintenance', actions: [] }],
  };
  const beforeGovernance = {
    event: 'transfer' as const,
    id: 'mir-treasury-374-transfer',
    epoch: 374,
    lovelace: '33901607403799',
    purpose: null,
    transactions: ['b'.repeat(64)],
  };
  const items: ActivityItem[] = ACTIVITY_KINDS.filter(
    (kind) => kind !== 'delegation_group',
  ).map((kind) => ({
    ...item,
    kind,
    ...(kind === 'treasury_movement' ? { treasury } : {}),
    ...(kind === 'treasury_before_governance' ? { beforeGovernance } : {}),
    ...(kind === 'treasury_donation' ? { donationLovelace: '92100000' } : {}),
  }));
  const page = {
    nextCursor: null,
    prevCursor: null,
    relocated: false,
    count: items.length,
    updatedGroups: [],
    headCursor: null,
  };
  // The page holds seven items at most, so the kinds go in two parts.
  const parsed = [items.slice(0, 4), items.slice(4)].flatMap(
    (part) => homeActivityResponse.parse({ ...page, items: part }).items,
  );
  expect(parsed).toEqual(items);
  const entries = (parsed as ActivityItem[]).map(homeTimelineEntry);
  expect(entries).toContainEqual(
    expect.objectContaining({ type: 'treasury_movement', treasury }),
  );
  expect(entries).toContainEqual(
    expect.objectContaining({
      type: 'treasury_before_governance',
      beforeGovernance,
    }),
  );
});
