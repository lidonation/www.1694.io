import { Body, Controller, Header, HttpCode, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { GovernanceSessionService } from '../auth/governance-session.service';
import { ZodValidationPipe } from '../common/validation';
import { AdderNotifications } from './adder-notifications';
import {
  expectedNotificationOwner,
  expectedNotificationOwnerSchema,
} from './notification-owner';
import { pushSubscriptionSchema } from './shared/web-push';

const connectSchema = expectedNotificationOwnerSchema
  .extend({ subscription: pushSubscriptionSchema })
  .strict();
const deviceSchema = expectedNotificationOwnerSchema
  .extend({ device: z.string().regex(/^[a-f0-9]{64}$/) })
  .strict();
const connectPipe = new ZodValidationPipe(connectSchema);
const devicePipe = new ZodValidationPipe(deviceSchema);

/** What a person does with the browser they are using; the rest is in chatChannelController. */
@Controller('voting-center/push/browser')
export class PushNotificationsController {
  constructor(
    private readonly sessions: GovernanceSessionService,
    private readonly notifications: AdderNotifications,
  ) {}

  @Post('connect')
  @Header('Cache-Control', 'no-store')
  async connect(
    @Req() request: Request,
    @Body(connectPipe) body: z.infer<typeof connectSchema>,
  ) {
    const owner = await expectedNotificationOwner(this.sessions, request, body);
    return this.notifications.push.connect(
      owner,
      body.subscription,
      body.locale,
    );
  }

  @Post('test')
  @Header('Cache-Control', 'no-store')
  async test(
    @Req() request: Request,
    @Body(devicePipe) body: z.infer<typeof deviceSchema>,
  ) {
    const owner = await expectedNotificationOwner(this.sessions, request, body);
    return this.notifications.push.test(owner, body.device);
  }

  @Post('disconnect')
  @HttpCode(204)
  async disconnect(
    @Req() request: Request,
    @Body(devicePipe) body: z.infer<typeof deviceSchema>,
  ) {
    const owner = await expectedNotificationOwner(this.sessions, request, body);
    await this.notifications.push.disconnect(owner, body.device);
  }
}
