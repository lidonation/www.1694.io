import { describe, expect, it, vi } from 'vitest';
import type { Request } from 'express';
import type { GovernanceSessionService } from '../auth/governance-session.service';
import type { NotificationSubscriptions } from './notification-subscriptions';
import {
  NAME_WAIT_MS,
  NotificationSubscriptionsController,
} from './notification-subscriptions.controller';

const owner = { role: 'delegator', credential: 'stake1owner' } as const;
const request = {} as Request;
describe('subscription controller', () => {
  it('uses the verified session, never a caller-provided recipient', async () => {
    const sessions = {
      requireNotificationOwner: vi.fn().mockResolvedValue(owner),
    };
    const subscriptions = {
      list: vi.fn().mockResolvedValue([]),
      add: vi.fn(),
      remove: vi.fn(),
    };
    const controller = new NotificationSubscriptionsController(
      sessions as unknown as GovernanceSessionService,
      subscriptions as unknown as NotificationSubscriptions,
      { isEnabled: () => false },
      { names: vi.fn().mockResolvedValue(new Map()) },
    );
    expect(await controller.list(request)).toEqual({
      role: owner.role,
      credential: owner.credential,
      items: [],
      enabled: false,
    });
    await controller.add(request, { ...owner, drep: 'drep1', locale: 'ja' });
    await controller.remove(request, { ...owner, drep: 'drep1' });
    expect(subscriptions.add).toHaveBeenCalledWith(owner, 'drep1', 'ja');
    expect(subscriptions.remove).toHaveBeenCalledWith(
      owner,
      'drep1',
      undefined,
    );
  });
  it('does not access data if the session is rejected', async () => {
    const sessions = {
      requireNotificationOwner: vi
        .fn()
        .mockRejectedValue(new Error('unauthorized')),
    };
    const subscriptions = { list: vi.fn() };
    const controller = new NotificationSubscriptionsController(
      sessions as unknown as GovernanceSessionService,
      subscriptions as unknown as NotificationSubscriptions,
      { isEnabled: () => false },
      { names: vi.fn().mockResolvedValue(new Map()) },
    );
    await expect(controller.list(request)).rejects.toThrow('unauthorized');
    expect(subscriptions.list).not.toHaveBeenCalled();
  });
  it('labels each followed DRep with its given name, or null', async () => {
    const sessions = {
      requireNotificationOwner: vi.fn().mockResolvedValue(owner),
    };
    const subscriptions = {
      list: vi.fn().mockResolvedValue([{ drep: 'drep1a' }, { drep: 'drep1b' }]),
    };
    const names = vi.fn().mockResolvedValue(new Map([['drep1a', 'Ada']]));
    const controller = new NotificationSubscriptionsController(
      sessions as unknown as GovernanceSessionService,
      subscriptions as unknown as NotificationSubscriptions,
      { isEnabled: () => true },
      { names },
    );
    const result = await controller.list(request);
    expect(names).toHaveBeenCalledWith(['drep1a', 'drep1b']);
    expect(result.items).toEqual([
      { drep: 'drep1a', name: 'Ada' },
      { drep: 'drep1b', name: null },
    ]);
  });
  it('still lists followed DReps when names cannot be read', async () => {
    const sessions = {
      requireNotificationOwner: vi.fn().mockResolvedValue(owner),
    };
    const subscriptions = {
      list: vi.fn().mockResolvedValue([{ drep: 'drep1a' }]),
    };
    const controller = new NotificationSubscriptionsController(
      sessions as unknown as GovernanceSessionService,
      subscriptions as unknown as NotificationSubscriptions,
      { isEnabled: () => true },
      { names: vi.fn().mockRejectedValue(new Error('gateway down')) },
    );
    expect((await controller.list(request)).items).toEqual([
      { drep: 'drep1a', name: null },
    ]);
  });
  it('lists followed DReps by ID when names are slow to read', async () => {
    vi.useFakeTimers();
    try {
      const sessions = {
        requireNotificationOwner: vi.fn().mockResolvedValue(owner),
      };
      const subscriptions = {
        list: vi.fn().mockResolvedValue([{ drep: 'drep1a' }]),
      };
      const controller = new NotificationSubscriptionsController(
        sessions as unknown as GovernanceSessionService,
        subscriptions as unknown as NotificationSubscriptions,
        { isEnabled: () => true },
        { names: () => new Promise(() => undefined) },
      );
      const listed = controller.list(request);
      await vi.advanceTimersByTimeAsync(NAME_WAIT_MS);
      expect((await listed).items).toEqual([{ drep: 'drep1a', name: null }]);
    } finally {
      vi.useRealTimers();
    }
  });
});
