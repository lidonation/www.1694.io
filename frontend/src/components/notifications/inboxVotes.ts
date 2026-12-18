import type { Notification } from '../../../types/commonTypes';

export type FollowedVote = {
  drep: string;
  vote: 'Yes' | 'No' | 'Abstain';
  action: string;
};

// The message the API writes for a followed-DRep vote (backend adder-notifications.ts).
// Anything else, including a reworded message, falls back to the plain row.
const pattern =
  /^(drep1[0-9a-z]{20,120}) voted (Yes|No|Abstain) on ([0-9a-f]{64}#\d{1,5})\.$/;

export function followedVote(item: Notification): FollowedVote | null {
  const match = pattern.exec(item.message);
  return match
    ? {
        drep: match[1],
        vote: match[2] as FollowedVote['vote'],
        action: match[3],
      }
    : null;
}

export type InboxEntry =
  | { kind: 'item'; item: Notification; vote: FollowedVote | null }
  | {
      kind: 'burst';
      drep: string;
      votes: { item: Notification; vote: FollowedVote }[];
    };

/** Folds neighbouring unread votes by one DRep into a single entry; order is kept. */
export function groupInbox(items: Notification[]): InboxEntry[] {
  const entries: InboxEntry[] = [];
  for (const item of items) {
    const vote = followedVote(item);
    const last = entries.at(-1);
    if (vote && !item.isRead && last) {
      if (last.kind === 'burst' && last.drep === vote.drep) {
        last.votes.push({ item, vote });
        continue;
      }
      if (
        last.kind === 'item' &&
        last.vote?.drep === vote.drep &&
        !last.item.isRead
      ) {
        entries[entries.length - 1] = {
          kind: 'burst',
          drep: vote.drep,
          votes: [
            { item: last.item, vote: last.vote },
            { item, vote },
          ],
        };
        continue;
      }
    }
    entries.push({ kind: 'item', item, vote });
  }
  return entries;
}
