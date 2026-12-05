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
    const http = context.switchToHttp();
    const request = http.getRequest<EntityReviewRequest>();
    http.getResponse<Response>().setHeader('Cache-Control', 'no-store');
    try {
      if (error || !user) throw new NotFoundException();
      request.entityReviewer = this.policy.authorize(
        (user as { stakeKey?: unknown }).stakeKey,
      );
    } catch {
      // Same body Nest's router sends for a path with no route.
      throw new NotFoundException(
        `Cannot ${request.method} ${request.originalUrl}`,
      );
    }
    return user;
  }
}
