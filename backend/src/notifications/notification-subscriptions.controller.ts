import { RuntimeConfigService } from '../runtime-config/runtime-config.service';
import {
  Inject,
  Body,
  Controller,
  Get,
  Header,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { GovernanceSessionService } from '../auth/governance-session.service';
import { ZodValidationPipe } from '../common/validation';
import { NotificationSubscriptions } from './notification-subscriptions';
import { DrepGatewayReads } from '../voter/drep-gateway-reads';
import {
  expectedNotificationOwner,
  expectedNotificationOwnerSchema,
  notificationOwner,
} from './notification-owner';

const bodySchema = expectedNotificationOwnerSchema
  .extend({ drep: z.string().min(1).max(128) })
  .strict();
const bodyPipe = new ZodValidationPipe(bodySchema);
type SubscriptionBody = z.infer<typeof bodySchema>;

/** How long the list waits for DRep names before showing IDs alone. */
export const NAME_WAIT_MS = 2_000;

/**
 * A given name is only a label: a failed or slow read (a cold cache can mean up
 * to 100 metadata calls) falls back to the ID rather than holding the list.
 */
async function labelsWithin(
  read: Promise<Map<string, string | null>>,
): Promise<Map<string, string | null>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const fallback = new Promise<Map<string, string | null>>((resolve) => {
    timer = setTimeout(() => resolve(new Map()), NAME_WAIT_MS);
  });
  try {
    return await Promise.race([
      read.catch(() => new Map<string, string | null>()),
      fallback,
    ]);
  } finally {
    clearTimeout(timer);
  }
}

@Controller('voting-center/subscriptions')
export class NotificationSubscriptionsController {
  constructor(
    private readonly sessions: GovernanceSessionService,
    private readonly subscriptions: NotificationSubscriptions,
    @Inject(RuntimeConfigService)
    private readonly runtimeConfig: Pick<RuntimeConfigService, 'isEnabled'>,
    @Inject(DrepGatewayReads)
    private readonly dreps: Pick<DrepGatewayReads, 'names'>,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  async list(@Req() request: Request) {
    const owner = await notificationOwner(this.sessions, request);
    const rows = await this.subscriptions.list(owner);
    const names = await labelsWithin(
      this.dreps.names(rows.map((row) => row.drep)),
    );
    return {
      role: owner.role,
      credential: owner.credential,
      items: rows.map((row) => ({
        drep: row.drep,
        name: names.get(row.drep) ?? null,
      })),
      enabled: this.runtimeConfig.isEnabled('adder-notifications'),
    };
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  async add(@Req() request: Request, @Body(bodyPipe) body: SubscriptionBody) {
    await this.subscriptions.add(
      await expectedNotificationOwner(this.sessions, request, body),
      body.drep,
      body.locale,
    );
  }

  @Post('remove')
  @Header('Cache-Control', 'no-store')
  async remove(
    @Req() request: Request,
    @Body(bodyPipe) body: SubscriptionBody,
  ) {
    await this.subscriptions.remove(
      await expectedNotificationOwner(this.sessions, request, body),
      body.drep,
      body.locale,
    );
  }
}
