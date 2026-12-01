import { z } from 'zod';
import { CommentParentEntityType } from '../entities/comment.entity';
import {
  nonBlankString,
  positiveIntLike,
  nonNegativeIntLike,
  pageSize,
} from '../common/validation';

/** Unknown keys, including legacy voter and root hints, are stripped. */
export const commentParentParamsSchema = z.object({
  parentId: positiveIntLike.pipe(z.number().max(2147483647)),
  parentEntity: z.enum(CommentParentEntityType),
});
export type CommentParentParams = z.output<typeof commentParentParamsSchema>;
export const addCommentSchema = z.object({ comment: nonBlankString });
export type AddCommentInput = z.output<typeof addCommentSchema>;
export const removeCommentSchema = z.object({
  id: positiveIntLike.pipe(z.number().max(2147483647)),
});
export type RemoveCommentInput = z.output<typeof removeCommentSchema>;
export const responsePagingSchema = z.object({
  offset: nonNegativeIntLike
    .pipe(z.number().max(2147483647))
    .optional()
    .default(0),
  limit: pageSize(10, 50),
});
