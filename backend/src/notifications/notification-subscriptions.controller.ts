import { Body, Controller, Get, Header, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import { GovernanceSessionService } from '../auth/governance-session.service';
import { ZodValidationPipe } from '../common/validation';
import { NotificationSubscriptions } from './notification-subscriptions';
import {
  expectedNotificationOwnerSchema,
  requireExpectedNotificationOwner,
} from './notification-owner';

const bodySchema = expectedNotificationOwnerSchema
  .extend({ drep: z.string().min(1).max(128) })
  .strict();
const bodyPipe = new ZodValidationPipe(bodySchema);
type SubscriptionBody = z.infer<typeof bodySchema>;

@Controller('voting-center/subscriptions')
export class NotificationSubscriptionsController {
  constructor(
    private readonly sessions: GovernanceSessionService,
    private readonly subscriptions: NotificationSubscriptions,
    private readonly config: ConfigService,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  async list(@Req() request: Request) {
    const owner = await this.sessions.require(request);
    return {
      role: owner.role,
      credential: owner.credential,
      items: await this.subscriptions.list(owner),
      enabled:
        this.config.get<string>('ADDER_NOTIFICATIONS_ENABLED') === 'true',
    };
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  async add(@Req() request: Request, @Body(bodyPipe) body: SubscriptionBody) {
    await this.subscriptions.add(
      requireExpectedNotificationOwner(
        await this.sessions.require(request),
        body,
      ),
      body.drep,
    );
  }

  @Post('remove')
  @Header('Cache-Control', 'no-store')
  async remove(
    @Req() request: Request,
    @Body(bodyPipe) body: SubscriptionBody,
  ) {
    await this.subscriptions.remove(
      requireExpectedNotificationOwner(
        await this.sessions.require(request),
        body,
      ),
      body.drep,
    );
  }
}
