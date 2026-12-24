import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpException,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { GovernanceSessionService } from '../auth/governance-session.service';
import { AdderNotifications } from './adder-notifications';
import { emailAddress } from './shared/email';
import { sameSecret } from './same-secret';
import {
  CHAT_CHANNELS,
  type ChatChannel,
  chatChannelNames,
} from './shared/chat-channels';
import {
  expectedNotificationOwner,
  expectedNotificationOwnerSchema,
  notificationOwner,
  type ExpectedNotificationOwner,
} from './notification-owner';
import { ZodValidationPipe } from '../common/validation';
import type { GovernanceIdentity } from '../auth/governance-session.contract';
const expectedOwnerPipe = new ZodValidationPipe(
  expectedNotificationOwnerSchema,
);
// Only email is linked by naming the destination; its owner confirms it afterwards.
const addressPipe = new ZodValidationPipe(
  expectedNotificationOwnerSchema
    .extend({ address: emailAddress.optional() })
    .strict(),
);

// Fail closed if secrets are absent. Distinct secrets isolate the two producers.
export function requireWebhookSecret(
  actual: string | undefined,
  expected: string | undefined,
) {
  if (!sameSecret(actual, expected)) throw new UnauthorizedException();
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

/**
 * The owner routes of one registered chat channel: /voting-center/<channel>[/link|retry|unlink]
 * plus /test when its adapter has one, and without /link when it has none. A fixed prefix per
 * channel keeps them clear of the other /voting-center routes.
 */
export function chatChannelController(channel: ChatChannel) {
  @Controller(`voting-center/${channel}`)
  class NotificationChatController {
    constructor(
      readonly sessions: GovernanceSessionService,
      readonly notifications: AdderNotifications,
    ) {}

    @Get()
    @Header('Cache-Control', 'no-store')
    async status(@Req() request: Request) {
      const owner = await notificationOwner(this.sessions, request);
      return {
        role: owner.role,
        credential: owner.credential,
        ...(await this.notifications.adapter(channel).status(owner)),
      };
    }

    @Post(':action')
    @Header('Cache-Control', 'no-store')
    async act(
      @Param('action') action: string,
      @Req() request: Request,
      @Body(channel === 'email' ? addressPipe : expectedOwnerPipe)
      expected: ExpectedNotificationOwner & { address?: string },
    ) {
      const adapter = this.notifications.adapter(channel);
      const actions = {
        link:
          adapter.beginLink &&
          ((owner: GovernanceIdentity) =>
            adapter.beginLink?.(owner, expected.locale, expected.address)),
        retry: adapter.retry,
        test: adapter.test,
        unlink: async (owner: GovernanceIdentity) => {
          await adapter.unlink(owner);
        },
      };
      const run = Object.hasOwn(actions, action)
        ? actions[action as keyof typeof actions]
        : undefined;
      if (!run) throw new NotFoundException();
      return run(
        await expectedNotificationOwner(this.sessions, request, expected),
      );
    }
  }
  Object.defineProperty(NotificationChatController, 'name', {
    value: `Notification${CHAT_CHANNELS[channel].label}Controller`,
  });
  return NotificationChatController;
}

export const chatChannelControllers = chatChannelNames.map(
  chatChannelController,
);

// Discord's OAuth return page; its owner routes come from chatChannelController.
@Controller('voting-center/discord')
export class NotificationDiscordController {
  constructor(
    private readonly sessions: GovernanceSessionService,
    private readonly notifications: AdderNotifications,
  ) {}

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
      // The consent belongs to whichever verified role started it; a state never matches another.
      for (const owner of await this.sessions.verifiedIdentities(request)) {
        connected = await this.notifications.completeDiscordLink(
          owner,
          code,
          state,
        );
        if (connected) break;
      }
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
