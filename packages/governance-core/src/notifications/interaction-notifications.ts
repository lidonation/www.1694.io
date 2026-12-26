import {
  plain,
  renderNotice,
  type NoticeContent,
  type NoticeKind,
} from '../../notifications/shared/notice-content';

/** Note interaction notifications: the writer's link, never response text. */
const fiveDays = 5 * 24 * 60 * 60 * 1000;
const reactionIcons: Record<string, string> = {
  thumbsup: '👍',
  thumbsdown: '👎',
  like: '❤️',
  rocket: '🚀',
};
const noteLink = (drepId: string, noteCreatedAt: number) =>
  `/dreps/${drepId}?start=${noteCreatedAt - fiveDays}&end=${noteCreatedAt}`;

/** An inbox-only notice: its content, and English text for readers without the kind. */
export function inboxNotice(
  kind: NoticeKind,
  links: Record<string, string>,
  values: NoticeContent['values'] = {},
) {
  const content: NoticeContent = { kind, values, links };
  return { ...renderNotice(content), type: 'info' as const, content };
}

export const commentOnNoteNotification = (
  noteCreatedAt: number,
  drepId: string,
  voterId: string,
) =>
  inboxNotice('noteComment', {
    voter: `/voters/${voterId}`,
    note: noteLink(drepId, noteCreatedAt),
  });

export const replyToCommentNotification = (voterId: string) =>
  inboxNotice('commentReply', { voter: `/voters/${voterId}` });

export const reactionToNoteNotification = (
  reactionType: string,
  voterId: string,
  drepId: string,
  noteCreatedAt: number,
) =>
  inboxNotice(
    'noteReaction',
    { voter: `/voters/${voterId}`, note: noteLink(drepId, noteCreatedAt) },
    { reaction: reactionIcons[reactionType] },
  );

export const reactionToCommentNotification = (
  reactionType: string,
  voterId: string,
) =>
  inboxNotice(
    'commentReaction',
    { voter: `/voters/${voterId}` },
    { reaction: reactionIcons[reactionType] },
  );

export const notePublicationNotification = (
  noteCreatedAt: number,
  drepId: string,
) =>
  inboxNotice('newNote', {
    drep: `/dreps/${drepId}`,
    note: noteLink(drepId, noteCreatedAt),
  });

/** The gateway's choice as the translated vote labels name it; anything else stays as sent. */
const voteChoice = (vote: string) =>
  ['Yes', 'No', 'Abstain'].find(
    (choice) => choice.toLowerCase() === vote.toLowerCase(),
  ) ?? vote;

/** Tells a signed-in delegator how their DRep voted. */
export function proposalVoteNotification(
  votedAt: number,
  drep: string,
  vote: string,
  actionTitle?: string | null,
) {
  const title = plain((actionTitle ?? '').replace(/[[\]]/g, ''));
  return inboxNotice(
    'proposalVote',
    {
      drep: `/dreps/${drep}`,
      action: noteLink(drep, votedAt),
    },
    { vote: voteChoice(vote), titled: title ? 'yes' : 'no', title },
  );
}
