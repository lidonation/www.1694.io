import { z } from 'zod';
import {
  ReactionParentEntityType,
  ReactionTypeName,
} from '../entities/reaction.entity';
import { positiveIntLike } from '../common/validation/primitives';

/** Body of POST /reactions/add and /reactions/remove. Unknown keys stripped. */
export const createReactionSchema = z.object({
  type: z.enum(ReactionTypeName),
  parentId: positiveIntLike,
  parentEntity: z.enum(ReactionParentEntityType),
  voter: z.string().min(1),
});

export type createReactionDto = z.infer<typeof createReactionSchema>;
