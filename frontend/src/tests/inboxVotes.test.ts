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

const named = (
  id: number,
  drep: string,
  message: string,
  isRead = false,
  actionRef = action(id),
) =>
  ({
    id,
    title: 'A DRep you follow voted',
    message: `${message}\n\n[Open the action](/cardano-governance-actions/${encodeURIComponent(actionRef)})`,
    isRead,
    followedDrep: drep,
    followedAction: actionRef,
  }) as Notification;

test('reads the DRep name and action title from a named followed-vote message', () => {
  expect(
    followedVote(named(1, drepA, 'Ada \\[L\\] voted No on “Fund \\*12\\*”.')),
  ).toEqual({
    drep: drepA,
    vote: 'No',
    action: action(1),
    name: 'Ada [L]',
    title: 'Fund *12*',
  });
});

test('falls back to the IDs a named message was written with', () => {
  expect(
    followedVote(
      named(
        2,
        drepA,
        `${drepA} voted Abstain on ${action(2).replace('#', '\\#')}.`,
      ),
    ),
  ).toEqual({ drep: drepA, vote: 'Abstain', action: action(2) });
});

test('needs the DRep and action keys to read a named message', () => {
  const item = named(3, drepA, 'Ada voted Yes on “Budget”.');
  expect(followedVote({ ...item, followedDrep: null })).toBeNull();
  expect(followedVote({ ...item, followedAction: 'nope' })).toBeNull();
  expect(
    followedVote({ ...item, message: 'Ada voted Yes on “Budget”.' }),
  ).toBeNull();
});

test('folds named votes by DRep ID, beside legacy ones, not by name', () => {
  const entries = groupInbox([
    named(1, drepA, 'Ada voted Yes on “One”.'),
    vote(2, drepA),
    named(3, drepA, 'Ada voted No on “Three”.'),
    named(4, drepB, 'Ada voted No on “Four”.'),
    named(5, drepB, 'Ada voted Yes on “Five”.', true),
  ]);
  expect(
    entries.map((entry) =>
      entry.kind === 'burst'
        ? entry.votes.map(({ item }) => item.id)
        : entry.item.id,
    ),
  ).toEqual([[1, 2, 3], 4, 5]);
});
