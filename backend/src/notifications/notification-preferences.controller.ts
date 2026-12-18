import { Body, Controller, Get, Header, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { GovernanceSessionService } from '../auth/governance-session.service';
import { ZodValidationPipe } from '../common/validation';
import {
  expectedNotificationOwnerSchema,
  requireExpectedNotificationOwner,
} from './notification-owner';
import {
  NotificationPreferences,
  notificationChannelSchema,
  notificationEventSchema,
} from './notification-preferences';

const bodySchema = expectedNotificationOwnerSchema
  .extend({
    event: notificationEventSchema,
    channel: notificationChannelSchema,
    enabled: z.boolean(),
  })
  .strict();
type PreferenceBody = z.infer<typeof bodySchema>;

@Controller('voting-center/notification-preferences')
export class NotificationPreferencesController {
  constructor(
    private readonly sessions: GovernanceSessionService,
    private readonly preferences: NotificationPreferences,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  async list(@Req() request: Request) {
    const owner = await this.sessions.require(request);
    return {
      role: owner.role,
      credential: owner.credential,
      events: await this.preferences.list(owner),
    };
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  async set(
    @Req() request: Request,
    @Body(new ZodValidationPipe(bodySchema)) body: PreferenceBody,
  ) {
    await this.preferences.set(
      requireExpectedNotificationOwner(
        await this.sessions.require(request),
        body,
      ),
      body.event,
      body.channel,
      body.enabled,
    );
  }
}
