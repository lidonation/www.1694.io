import { Controller, Get, Header, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { GovernanceSessionService } from '../auth/governance-session.service';
import { ZodValidationPipe } from '../common/validation';
import { int4IdString } from '../note/profile-notes.contract';
import { notificationOwner } from './notification-owner';
import { VotingCenterNotices } from './voting-center-notices';

// `notification.id` is a PostgreSQL integer; larger IDs are a 400, not a database error.
export const idParam = new ZodValidationPipe(int4IdString);

@Controller('voting-center/notifications')
export class VotingCenterNoticesController {
  constructor(
    private readonly sessions: GovernanceSessionService,
    private readonly notices: VotingCenterNotices,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  async list(@Req() request: Request) {
    const owner = await notificationOwner(this.sessions, request);
    return {
      role: owner.role,
      credential: owner.credential,
      items: await this.notices.list(owner),
    };
  }

  @Post(':id/read')
  @Header('Cache-Control', 'no-store')
  async markRead(@Req() request: Request, @Param('id', idParam) id: string) {
    return this.notices.mark(
      await notificationOwner(this.sessions, request),
      id,
      true,
    );
  }

  @Post(':id/unread')
  @Header('Cache-Control', 'no-store')
  async markUnread(@Req() request: Request, @Param('id', idParam) id: string) {
    return this.notices.mark(
      await notificationOwner(this.sessions, request),
      id,
      false,
    );
  }
}
