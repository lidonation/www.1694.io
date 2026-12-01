import { Injectable } from '@nestjs/common';
import { InteractionService } from '../interactions/interactions.service';
import type { ResponsePaging } from '../interactions/interactions.contract';
@Injectable()
export class CommentsService {
  constructor(private readonly interactions: InteractionService) {}
  getComments(
    parentId: number,
    parentEntity: string,
    stakeKey?: string,
    paging?: ResponsePaging,
  ) {
    return this.interactions.comments(parentId, parentEntity, stakeKey, paging);
  }
  insertComment(
    parentId: number,
    parentEntity: string,
    comment: string,
    stakeKey: string,
  ) {
    return this.interactions.addComment(
      parentId,
      parentEntity,
      comment,
      stakeKey,
    );
  }
  removeComment(
    parentId: number,
    parentEntity: string,
    id: number,
    stakeKey: string,
  ) {
    return this.interactions.removeComment(
      parentId,
      parentEntity,
      id,
      stakeKey,
    );
  }
}
