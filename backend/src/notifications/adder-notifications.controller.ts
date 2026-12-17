import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';
import { GovernanceSessionService } from '../auth/governance-session.service';
import { AdderNotifications } from './adder-notifications';
import {
  expectedNotificationOwnerSchema,
  requireExpectedNotificationOwner,
} from './notification-owner';
import { ZodValidationPipe } from '../common/validation';
import type { GovernanceIdentity } from '../auth/governance-session.contract';
const expectedOwnerPipe = new ZodValidationPipe(
  expectedNotificationOwnerSchema,
);

// Fail closed if secrets are absent. Distinct secrets isolate the two producers.
export function requireWebhookSecret(
  actual: string | undefined,
  expected: string | undefined,
) {
  if (
    !expected ||
    !actual ||
    Buffer.byteLength(actual) !== Buffer.byteLength(expected) ||
    !timingSafeEqual(Buffer.from(actual), Buffer.from(expected))
  ) {
    throw new UnauthorizedException();
  }
}

@Controller('notification-events')
export class AdderNotificationsController {
  constructor(
    private readonly notifications: AdderNotifications,
    private readonly config: ConfigService,
  ) {}

  @Post('adder')
  async adder(
    @Headers('authorization') authorization: string | undefined,
    @Headers('x-adder-delivery-id') id: string | undefined,
    @Body() input: unknown,
  ) {
    const secret = this.config.get<string>('ADDER_NOTIFICATION_WEBHOOK_SECRET');
    requireWebhookSecret(
      authorization,
      secret
        ? `Basic ${Buffer.from(`adder:${secret}`).toString('base64')}`
        : undefined,
    );
    await this.notifications.ingest(id ?? '', input);
    return { accepted: true };
  }

  @Post('telegram')
  async telegram(
    @Headers('x-telegram-bot-api-secret-token') secret: string | undefined,
    @Body() input: unknown,
  ) {
    requireWebhookSecret(
      secret,
      this.config.get<string>('NOTIFICATION_TELEGRAM_WEBHOOK_SECRET'),
    );
    await this.notifications.verifyTelegram(input);
    return { accepted: true };
  }
}

@Controller('voting-center/telegram')
export class NotificationTelegramController {
  constructor(
    private readonly sessions: GovernanceSessionService,
    private readonly notifications: AdderNotifications,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  async status(@Req() request: Request) {
    const owner = await this.sessions.require(request);
    return {
      role: owner.role,
      credential: owner.credential,
      ...(await this.notifications.telegramStatus(owner)),
    };
  }

  @Post('link')
  @Header('Cache-Control', 'no-store')
  async link(
    @Req() request: Request,
    @Body(expectedOwnerPipe) expected: GovernanceIdentity,
  ) {
    return this.notifications.beginTelegramLink(
      requireExpectedNotificationOwner(
        await this.sessions.require(request),
        expected,
      ),
    );
  }

  @Post('retry')
  @Header('Cache-Control', 'no-store')
  async retry(
    @Req() request: Request,
    @Body(expectedOwnerPipe) expected: GovernanceIdentity,
  ) {
    return this.notifications.retryTelegram(
      requireExpectedNotificationOwner(
        await this.sessions.require(request),
        expected,
      ),
    );
  }

  @Post('unlink')
  @Header('Cache-Control', 'no-store')
  async unlink(
    @Req() request: Request,
    @Body(expectedOwnerPipe) expected: GovernanceIdentity,
  ) {
    await this.notifications.unlinkTelegram(
      requireExpectedNotificationOwner(
        await this.sessions.require(request),
        expected,
      ),
    );
  }
}
