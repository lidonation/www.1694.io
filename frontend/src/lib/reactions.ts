export type ReactionType = 'like' | 'thumbsup' | 'thumbsdown' | 'rocket';

const REACTION_TYPES: ReactionType[] = [
  'like',
  'thumbsup',
  'thumbsdown',
  'rocket',
];

/** Per-type counts and the current voter's own reactions for a note or comment. */
export function summarizeReactions(
  reactions: { type: string; voter?: string }[] = [],
  currentVoter?: string,
) {
  const mine: Record<string, boolean> = {};
  const counts = Object.fromEntries(
    REACTION_TYPES.map((type) => [type, 0]),
  ) as Record<ReactionType, number>;
  for (const reaction of reactions) {
    if (reaction.voter === currentVoter) mine[reaction.type] = true;
    if (reaction.type in counts) counts[reaction.type as ReactionType] += 1;
  }
  return { mine, counts };
}
