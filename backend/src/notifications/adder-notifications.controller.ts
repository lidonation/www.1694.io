import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpException,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'node:crypto';
import type { Request, Response } from 'express';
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

@Controller('voting-center/discord')
export class NotificationDiscordController {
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
      ...(await this.notifications.discordStatus(owner)),
    };
  }

  @Post('link')
  @Header('Cache-Control', 'no-store')
  async link(
    @Req() request: Request,
    @Body(expectedOwnerPipe) expected: GovernanceIdentity,
  ) {
    return this.notifications.beginDiscordLink(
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
    return this.notifications.retryDiscord(
      requireExpectedNotificationOwner(
        await this.sessions.require(request),
        expected,
      ),
    );
  }

  @Post('test')
  @Header('Cache-Control', 'no-store')
  async test(
    @Req() request: Request,
    @Body(expectedOwnerPipe) expected: GovernanceIdentity,
  ) {
    return this.notifications.testDiscord(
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
    await this.notifications.unlinkDiscord(
      requireExpectedNotificationOwner(
        await this.sessions.require(request),
        expected,
      ),
    );
  }

  // Discord redirects the browser here after consent. The lax session cookie travels with
  // this top-level navigation, so the link only completes for the session that started it.
  @Get('callback')
  async callback(
    @Req() request: Request,
    @Res() response: Response,
    @Query('code') code: unknown,
    @Query('state') state: unknown,
  ) {
    let connected = false;
    let status = 400;
    try {
      const owner = await this.sessions.require(request);
      connected = await this.notifications.completeDiscordLink(
        owner,
        code,
        state,
      );
    } catch (error) {
      status = error instanceof HttpException ? error.getStatus() : 500;
    }
    response
      .status(connected ? 200 : status)
      .set({
        'Cache-Control': 'no-store',
        'Content-Security-Policy':
          "default-src 'none'; style-src 'unsafe-inline'",
        'Referrer-Policy': 'no-referrer',
        'Content-Type': 'text/html; charset=utf-8',
      })
      .send(discordResultPage(connected));
  }
}

export function discordResultPage(connected: boolean) {
  const [title, detail] = connected
    ? [
        'Discord is connected',
        'You can close this tab and return to 1694. Votes from DReps you follow will arrive as direct messages.',
      ]
    : [
        'Discord was not connected',
        'The link expired, was already used, or belongs to another session. Close this tab, return to 1694 and connect Discord again.',
      ];
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><style>body{font:16px/1.5 system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem;color:#1a1a1a;background:#fff}@media (prefers-color-scheme:dark){body{color:#f2f2f2;background:#141414}}</style></head><body><h1>${title}</h1><p>${detail}</p></body></html>`;
}
