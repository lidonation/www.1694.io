import { describe, expect, it, vi } from 'vitest';
import type { Request } from 'express';
import type { GovernanceSessionService } from '../auth/governance-session.service';
import type { NotificationPreferences } from './notification-preferences';
import { NotificationPreferencesController } from './notification-preferences.controller';

const owner = { role: 'delegator', credential: 'stake1owner' } as const;
const request = {} as Request;
const change = {
  event: 'followed-drep-vote',
  channel: 'telegram',
  enabled: false,
} as const;
const build = (sessions: object, preferences: object) =>
  new NotificationPreferencesController(
    sessions as unknown as GovernanceSessionService,
    preferences as unknown as NotificationPreferences,
  );

describe('notification preference controller', () => {
  it('reads and writes for the verified session only', async () => {
    const preferences = { list: vi.fn().mockResolvedValue([]), set: vi.fn() };
    const controller = build(
      { require: vi.fn().mockResolvedValue(owner) },
      preferences,
    );
    expect(await controller.list(request)).toEqual({ ...owner, events: [] });
    await controller.set(request, { ...owner, ...change });
    expect(preferences.set).toHaveBeenCalledWith(
      owner,
      'followed-drep-vote',
      'telegram',
      false,
    );
  });

  it('rejects a change made for another identity than the session', async () => {
    const preferences = { set: vi.fn() };
    const controller = build(
      { require: vi.fn().mockResolvedValue(owner) },
      preferences,
    );
    await expect(
      controller.set(request, { ...owner, role: 'drep', ...change }),
    ).rejects.toThrow('Governance session changed');
    expect(preferences.set).not.toHaveBeenCalled();
  });

  it('does not touch preferences when the session is rejected', async () => {
    const preferences = { list: vi.fn(), set: vi.fn() };
    const controller = build(
      { require: vi.fn().mockRejectedValue(new Error('unauthorized')) },
      preferences,
    );
    await expect(controller.list(request)).rejects.toThrow('unauthorized');
    await expect(
      controller.set(request, { ...owner, ...change }),
    ).rejects.toThrow('unauthorized');
    expect(preferences.list).not.toHaveBeenCalled();
    expect(preferences.set).not.toHaveBeenCalled();
  });
});
