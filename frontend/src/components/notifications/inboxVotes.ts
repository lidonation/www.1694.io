import type { Notification } from '../../../types/commonTypes';

export type FollowedVote = {
  drep: string;
  vote: 'Yes' | 'No' | 'Abstain';
  action: string;
  /** The DRep's name and the action's title when they were read for the notice. */
  name?: string;
  title?: string;
};

const drepId = /^drep1[0-9a-z]{20,120}$/;
const actionId = /^[0-9a-f]{64}#\d{1,5}$/;
// Messages written before names and titles were read (backend adder-notifications.ts).
const legacy =
  /^(drep1[0-9a-z]{20,120}) voted (Yes|No|Abstain) on ([0-9a-f]{64}#\d{1,5})\.$/;
// The text of votes stored before their content was. Anything else falls back to the plain row.
const named =
  /^(.+?) voted (Yes|No|Abstain) on (.+)\.\n\n\[Open the action\]\([^)\s]+\)$/u;
const unescape = (value: string) => value.replace(/\\([!-/:-@[-`{-~])/g, '$1');

export function followedVote(item: Notification): FollowedVote | null {
  if (item.content?.kind === 'followedVote') {
    const { drep, vote, action, title } = item.content.values;
    const id = item.followedDrep;
    if (
      !id ||
      !drepId.test(id) ||
      !actionId.test(String(action)) ||
      !/^(?:Yes|No|Abstain)$/.test(String(vote))
    )
      return null;
    return {
      drep: id,
      vote: vote as FollowedVote['vote'],
      action: String(action),
      ...(drep !== id && { name: String(drep) }),
      ...(title && { title: String(title) }),
    };
  }
  const old = legacy.exec(item.message);
  if (old)
    return {
      drep: old[1],
      vote: old[2] as FollowedVote['vote'],
      action: old[3],
    };
  const { followedDrep: drep, followedAction: action } = item;
  const match = named.exec(item.message);
  if (
    !match ||
    !drep ||
    !action ||
    !drepId.test(drep) ||
    !actionId.test(action)
  )
    return null;
  const name = unescape(match[1]);
  const title = /^“(.+)”$/u.exec(match[3])?.[1];
  return {
    drep,
    vote: match[2] as FollowedVote['vote'],
    action,
    ...(name !== drep && { name }),
    ...(title && { title: unescape(title) }),
  };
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
