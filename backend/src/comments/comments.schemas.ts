import { z } from 'zod';
import { CommentParentEntityType } from 'src/entities/comment.entity';
import { nonBlankString, positiveIntLike } from 'src/common/validation';

/** Route params of /comments/:parentId/:parentEntity[/add|/remove]. */
export const commentParentParamsSchema = z.object({
  parentId: positiveIntLike,
  parentEntity: z.enum(CommentParentEntityType),
});
export type CommentParentParams = z.output<typeof commentParentParamsSchema>;

/** Body of POST /comments/:parentId/:parentEntity/add. Unknown keys stripped. */
export const addCommentSchema = z.object({
  comment: nonBlankString,
  voter: z.string().min(1),
  rootEntity: z.enum(CommentParentEntityType),
  rootEntityId: positiveIntLike,
});
export type AddCommentInput = z.output<typeof addCommentSchema>;

/** Body of POST /comments/:parentId/:parentEntity/remove. Unknown keys stripped. */
export const removeCommentSchema = z.object({
  comment: z.string().min(1),
  voter: z.string().min(1),
});
export type RemoveCommentInput = z.output<typeof removeCommentSchema>;
