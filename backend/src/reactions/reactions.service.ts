import { Injectable } from '@nestjs/common';
import { InteractionService } from '../interactions/interactions.service';
@Injectable()
export class ReactionsService {
  constructor(private readonly interactions: InteractionService) {}
  getReactions(parentId: number, parentEntity: string, stakeKey?: string) {
    return this.interactions.reactions(parentId, parentEntity, stakeKey);
  }
  insertReaction(
    parentId: number,
    parentEntity: string,
    type: string,
    stakeKey: string,
  ) {
    return this.interactions.addReaction(
      parentId,
      parentEntity,
      type,
      stakeKey,
    );
  }
  removeReaction(
    parentId: number,
    parentEntity: string,
    type: string,
    stakeKey: string,
  ) {
    return this.interactions.removeReaction(
      parentId,
      parentEntity,
      type,
      stakeKey,
    );
  }
}
