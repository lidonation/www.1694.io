import { z } from 'zod';
import { uploadReceiptSchema } from '@/services/requests/uploadReceiptSchema';
export { SOURCE_CEILING as COMMENT_SOURCE_CEILING } from '../../../backend/src/interactions/source-ceiling';

const id = z
  .union([
    z.string().regex(/^[1-9]\d{0,14}$/),
    z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  ])
  .transform(String);
export const proposalCommentSchema = z.object({
  id,
  attributes: z.object({
    comment_text: z.string(),
    comment_parent_id: id.nullish(),
    user_govtool_username: z.string().nullish(),
    drep_id: z.string().nullish(),
    createdAt: z.iso.datetime({ offset: true }),
    uploads: z.array(uploadReceiptSchema).optional(),
  }),
});
export const proposalCommentsSchema = z.object({
  data: z.array(proposalCommentSchema),
  meta: z
    .object({ pagination: z.object({ total: z.number().int().nonnegative() }) })
    .optional(),
});
export type ProposalComment = z.infer<typeof proposalCommentSchema>;
export type ProposalCommentPage = z.infer<typeof proposalCommentsSchema>;
export type ProposalCommentThread = {
  comment: ProposalComment;
  replies: ProposalComment[];
};
export type CommentFailure =
  'failed' | 'ended' | 'closed' | 'changed' | 'tooLong';
export class ProposalCommentError extends Error {
  constructor(public readonly outcome: CommentFailure) {
    super(outcome);
  }
}
export function commentThreads(
  comments: readonly ProposalComment[],
): ProposalCommentThread[] {
  const unique = new Map(comments.map((comment) => [comment.id, comment]));
  const roots = new Map<string, ProposalCommentThread>();
  const rootFor = (comment: ProposalComment) => {
    const seen = new Set([comment.id]);
    let next = comment;
    while (next.attributes.comment_parent_id) {
      const parent = unique.get(next.attributes.comment_parent_id);
      if (!parent) return next;
      if (seen.has(parent.id))
        return unique.get(
          [...seen].sort((a, b) =>
            a.localeCompare(b, undefined, { numeric: true }),
          )[0],
        )!;
      seen.add(parent.id);
      next = parent;
    }
    return next;
  };
  for (const comment of unique.values()) {
    const root = rootFor(comment);
    const thread = roots.get(root.id) ?? { comment: root, replies: [] };
    roots.set(root.id, thread);
    if (root.id !== comment.id) thread.replies.push(comment);
  }
  const newest = (a: ProposalComment, b: ProposalComment) =>
    Date.parse(b.attributes.createdAt) - Date.parse(a.attributes.createdAt) ||
    b.id.localeCompare(a.id, undefined, { numeric: true });
  return [...roots.values()]
    .sort((a, b) => newest(a.comment, b.comment))
    .map((thread) => ({ ...thread, replies: thread.replies.sort(newest) }));
}
