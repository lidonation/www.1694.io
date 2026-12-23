import { Body, Controller, Get, Header, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { GovernanceSessionService } from '../auth/governance-session.service';
import { ZodValidationPipe } from '../common/validation';
import { messageLocaleSchema } from '../entity-messages/entity-message.contract';
import {
  expectedNotificationOwner,
  expectedNotificationOwnerSchema,
  notificationOwner,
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
export const localeSchema = expectedNotificationOwnerSchema
  .extend({ locale: messageLocaleSchema })
  .strict();
type LocaleBody = z.infer<typeof localeSchema>;

@Controller('voting-center/notification-preferences')
export class NotificationPreferencesController {
  constructor(
    private readonly sessions: GovernanceSessionService,
    private readonly preferences: NotificationPreferences,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  async list(@Req() request: Request) {
    const owner = await notificationOwner(this.sessions, request);
    return {
      role: owner.role,
      credential: owner.credential,
      locale: await this.preferences.locale(owner),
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
      await expectedNotificationOwner(this.sessions, request, body),
      body.event,
      body.channel,
      body.enabled,
      body.locale,
    );
  }

  @Post('locale')
  @Header('Cache-Control', 'no-store')
  async setLocale(
    @Req() request: Request,
    @Body(new ZodValidationPipe(localeSchema)) body: LocaleBody,
  ) {
    await this.preferences.setLocale(
      await expectedNotificationOwner(this.sessions, request, body),
      body.locale,
    );
  }
}
