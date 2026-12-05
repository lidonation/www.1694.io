import {
  ExecutionContext,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { EntityReviewerPolicy } from '../entity-reviewer.policy';
import type { Reviewer } from '../../entity-review/entity-review.contract';
import type { Request, Response } from 'express';

export type EntityReviewRequest = Request & { entityReviewer: Reviewer };

@Injectable()
export class EntityReviewerGuard extends AuthGuard('jwt') {
  constructor(private readonly policy: EntityReviewerPolicy) {
    super();
  }

  handleRequest<TUser>(
    error: unknown,
    user: TUser,
    _info: unknown,
    context: ExecutionContext,
  ): TUser {
    context
      .switchToHttp()
      .getResponse<Response>()
      .setHeader('Cache-Control', 'no-store');
    if (error || !user) throw new NotFoundException();
    const stakeKey = (user as { stakeKey?: unknown }).stakeKey;
    context.switchToHttp().getRequest<EntityReviewRequest>().entityReviewer =
      this.policy.authorize(stakeKey);
    return user;
  }
}
