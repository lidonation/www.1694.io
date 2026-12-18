import { expect, test } from 'vitest';
import {
  followedVote,
  groupInbox,
} from '@/components/notifications/inboxVotes';
import type { Notification } from '../../types/commonTypes';

const drepA = `drep1${'a'.repeat(51)}`;
const drepB = `drep1${'b'.repeat(51)}`;
const action = (n: number) => `${String(n).repeat(64)}#0`;
const note = (id: number, message: string, isRead = false) =>
  ({ id, title: 'A DRep you follow voted', message, isRead }) as Notification;
const vote = (id: number, drep: string, isRead = false) =>
  note(id, `${drep} voted Yes on ${action(id)}.`, isRead);

test('reads the DRep, choice and action from a followed-vote message only', () => {
  expect(followedVote(vote(1, drepA))).toEqual({
    drep: drepA,
    vote: 'Yes',
    action: action(1),
  });
  expect(
    followedVote(note(2, `${drepA} voted Maybe on ${action(2)}.`)),
  ).toBeNull();
  expect(
    followedVote(note(3, `Hello. ${drepA} voted Yes on ${action(3)}.`)),
  ).toBeNull();
  expect(followedVote(note(4, 'They voted Yes on “Budget”.'))).toBeNull();
});

test('folds neighbouring unread votes by one DRep and leaves everything else in order', () => {
  const entries = groupInbox([
    vote(1, drepA),
    vote(2, drepA),
    vote(3, drepA),
    vote(4, drepB),
    note(5, 'A reply'),
    vote(6, drepA),
    vote(7, drepA, true),
    vote(8, drepA, true),
  ]);
  expect(
    entries.map((entry) =>
      entry.kind === 'burst'
        ? entry.votes.map(({ item }) => item.id)
        : entry.item.id,
    ),
  ).toEqual([[1, 2, 3], 4, 5, 6, 7, 8]);
});
