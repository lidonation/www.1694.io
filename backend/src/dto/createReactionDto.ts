import { z } from 'zod';
import {
  ReactionParentEntityType,
  ReactionTypeName,
} from '../entities/reaction.entity';
import { positiveIntLike } from '../common/validation/primitives';

/** Body of POST /reactions/add and /reactions/remove. Unknown keys stripped. */
export const createReactionSchema = z.object({
  type: z.enum(ReactionTypeName),
  parentId: positiveIntLike.pipe(z.number().max(2147483647)),
  parentEntity: z.enum(ReactionParentEntityType),
});

export type createReactionDto = z.infer<typeof createReactionSchema>;
