import { describe, expect, it, vi } from 'vitest';
import type { Request } from 'express';
import { ConfigService } from '@nestjs/config';
import type { GovernanceSessionService } from '../auth/governance-session.service';
import type { NotificationSubscriptions } from './notification-subscriptions';
import { NotificationSubscriptionsController } from './notification-subscriptions.controller';

const owner = { role: 'delegator', credential: 'stake1owner' } as const;
const request = {} as Request;
describe('subscription controller', () => {
  it('uses the verified session, never a caller-provided recipient', async () => {
    const sessions = { require: vi.fn().mockResolvedValue(owner) };
    const subscriptions = {
      list: vi.fn().mockResolvedValue([]),
      add: vi.fn(),
      remove: vi.fn(),
    };
    const controller = new NotificationSubscriptionsController(
      sessions as unknown as GovernanceSessionService,
      subscriptions as unknown as NotificationSubscriptions,
      new ConfigService(),
    );
    expect(await controller.list(request)).toEqual({
      role: owner.role,
      credential: owner.credential,
      items: [],
      enabled: false,
    });
    await controller.add(request, { ...owner, drep: 'drep1' });
    await controller.remove(request, { ...owner, drep: 'drep1' });
    expect(subscriptions.add).toHaveBeenCalledWith(owner, 'drep1');
    expect(subscriptions.remove).toHaveBeenCalledWith(owner, 'drep1');
  });
  it('does not access data if the session is rejected', async () => {
    const sessions = {
      require: vi.fn().mockRejectedValue(new Error('unauthorized')),
    };
    const subscriptions = { list: vi.fn() };
    const controller = new NotificationSubscriptionsController(
      sessions as unknown as GovernanceSessionService,
      subscriptions as unknown as NotificationSubscriptions,
      new ConfigService(),
    );
    await expect(controller.list(request)).rejects.toThrow('unauthorized');
    expect(subscriptions.list).not.toHaveBeenCalled();
  });
});
