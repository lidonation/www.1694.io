/** Shared text for note interaction notifications: the writer's link, never response text. */
const fiveDays = 5 * 24 * 60 * 60 * 1000;
const reactionIcons: Record<string, string> = {
  thumbsup: '👍',
  thumbsdown: '👎',
  like: '❤️',
  rocket: '🚀',
};
const noteLink = (drepId: string, noteCreatedAt: number) =>
  `[note](/dreps/${drepId}?start=${noteCreatedAt - fiveDays}&end=${noteCreatedAt})`;

export function commentOnNoteNotification(
  noteCreatedAt: number,
  drepId: string,
  voterId: string,
) {
  return {
    title: 'New Comment',
    message: `A [voter](/voters/${voterId}) has commented on your ${noteLink(drepId, noteCreatedAt)}`,
    type: 'info' as const,
  };
}

export function replyToCommentNotification(voterId: string) {
  return {
    title: 'New Reply',
    message: `A [voter](/voters/${voterId}) has replied to your comment.`,
    type: 'info' as const,
  };
}

export function reactionToNoteNotification(
  reactionType: string,
  voterId: string,
  drepId: string,
  noteCreatedAt: number,
) {
  return {
    title: 'Note Reaction',
    message: `A [voter](/voters/${voterId}) has reacted ${reactionIcons[reactionType]} to your ${noteLink(drepId, noteCreatedAt)}`,
    type: 'info' as const,
  };
}

export function reactionToCommentNotification(
  reactionType: string,
  voterId: string,
) {
  return {
    title: 'Comment Reaction',
    message: `A [voter](/voters/${voterId}) has reacted ${reactionIcons[reactionType]} to your comment`,
    type: 'info' as const,
  };
}
