import {
  Body,
  ConflictException,
  Controller,
  Header,
  Headers,
  HttpCode,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { GovernanceSessionService } from '../auth/governance-session.service';
import { ZodValidationPipe } from '../common/validation';
import { AdderNotifications } from './adder-notifications';
import {
  expectedNotificationOwner,
  expectedNotificationOwnerSchema,
} from './notification-owner';

const confirmSchema = z
  .object({ token: z.string().regex(/^[0-9a-f]{64}$/) })
  .strict();
const stopSchema = z.object({ token: z.string().max(200) }).strict();
const dailySchema = expectedNotificationOwnerSchema
  .extend({ daily: z.boolean() })
  .strict();

/**
 * The email routes that are not the owner's channel routes. The token or the signature is
 * the authority on all but `daily`, so the links work on a device with no session.
 */
@Controller('notification-email')
export class EmailNotificationsController {
  constructor(
    private readonly sessions: GovernanceSessionService,
    private readonly notifications: AdderNotifications,
  ) {}

  @Post('confirm')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  confirm(
    @Body(new ZodValidationPipe(confirmSchema))
    { token }: z.infer<typeof confirmSchema>,
  ) {
    return this.notifications.email.confirm(token);
  }

  @Post('unsubscribe')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  unsubscribe(
    @Body(new ZodValidationPipe(stopSchema))
    { token }: z.infer<typeof stopSchema>,
  ) {
    return this.notifications.email.unsubscribe(token);
  }

  /** RFC 8058: the mailbox provider posts to the URL in the List-Unsubscribe header. */
  @Post('unsubscribe/:token')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  oneClick(@Param('token') token: string) {
    return this.notifications.email.unsubscribe(token);
  }

  @Post('events')
  @HttpCode(200)
  async events(
    @Headers('mailtrap-signature') signature: string | undefined,
    @Body() body: unknown,
  ) {
    await this.notifications.email.mailEvents(signature, body);
    return { accepted: true };
  }

  @Post('daily')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async daily(
    @Req() request: Request,
    @Body(new ZodValidationPipe(dailySchema))
    body: z.infer<typeof dailySchema>,
  ) {
    const owner = await expectedNotificationOwner(this.sessions, request, body);
    if (!(await this.notifications.email.setDaily(owner, body.daily)))
      throw new ConflictException('Email is not connected');
    return { daily: body.daily };
  }
}
