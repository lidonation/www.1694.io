import type { ActivityItem, ActivityPage } from '../../../types/activity';
const row = (
  id: string,
  kind: ActivityItem['kind'],
  epoch = 594,
): ActivityItem => ({
  id,
  kind,
  epoch,
  cursor: id,
  time: '1',
  timestamp: '2026-11-27T09:00:00Z',
  drep: { id: 'drep1alice', name: 'Ada Lovelace' },
});
export const homeActivityFixture: ActivityPage = {
  chainEpoch: 594,
  items: [
    {
      ...row('vote-a', 'vote'),
      vote: 'yes',
      action: {
        id: 'ab'.repeat(32) + '#0',
        title: 'Fund the community node and public governance tools',
        type: 'InfoAction',
        status: 'enacted',
      },
      rationale: {
        url: 'https://example.invalid/rationale',
        hash: 'ab'.repeat(32),
      },
    },
    {
      ...row('note-a', 'note'),
      title: 'Why I support this action',
      preview:
        'A public note with the first lines shown in the same shared Timeline entry.',
    },
    {
      ...row('delegation-a', 'delegation'),
      amountAda: '1250000.123456',
      stakeAddress: 'stake1abcdefghijklmnopqrstuvwxyz',
      drep: { id: 'drep1nameless', name: null },
    },
    {
      ...row('vote-b', 'vote'),
      vote: 'no',
      action: {
        id: 'cd'.repeat(32) + '#1',
        title: 'An action without a status or rationale',
        type: 'TreasuryWithdrawals',
      },
    },
    ...Array.from({ length: 3 }, (_, i) => ({
      ...row(`old-${i}`, 'note', 593),
      title: `An older public note ${i}`,
      preview: 'This is a first-line preview, not full note content.',
    })),
  ],
  nextCursor: null,
  prevCursor: null,
  relocated: false,
  count: 7,
  updatedGroups: [],
  headCursor: null,
};
