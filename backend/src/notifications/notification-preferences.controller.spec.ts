import { describe, expect, it, vi } from 'vitest';
import type { Request } from 'express';
import type { GovernanceSessionService } from '../auth/governance-session.service';
import { ZodValidationPipe } from '../common/validation';
import type { NotificationPreferences } from './notification-preferences';
import {
  NotificationPreferencesController,
  localeSchema,
} from './notification-preferences.controller';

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
    const preferences = {
      list: vi.fn().mockResolvedValue([]),
      locale: vi.fn().mockResolvedValue('de'),
      set: vi.fn(),
    };
    const controller = build(
      { requireNotificationOwner: vi.fn().mockResolvedValue(owner) },
      preferences,
    );
    expect(await controller.list(request)).toEqual({
      ...owner,
      locale: 'de',
      events: [],
    });
    await controller.set(request, { ...owner, ...change, locale: 'sw' });
    expect(preferences.set).toHaveBeenCalledWith(
      owner,
      'followed-drep-vote',
      'telegram',
      false,
      'sw',
    );
  });

  it('rejects a change made for another identity than the session', async () => {
    const preferences = { set: vi.fn() };
    const controller = build(
      { requireNotificationOwner: vi.fn().mockResolvedValue(owner) },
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
      {
        requireNotificationOwner: vi
          .fn()
          .mockRejectedValue(new Error('unauthorized')),
      },
      preferences,
    );
    await expect(controller.list(request)).rejects.toThrow('unauthorized');
    await expect(
      controller.set(request, { ...owner, ...change }),
    ).rejects.toThrow('unauthorized');
    expect(preferences.list).not.toHaveBeenCalled();
    expect(preferences.set).not.toHaveBeenCalled();
  });

  it('acts for the role the request names, not the active role', async () => {
    const drep = { role: 'drep', credential: 'drep1owner' } as const;
    const require = vi.fn().mockResolvedValue(drep);
    const preferences = {
      list: vi.fn().mockResolvedValue([]),
      locale: vi.fn().mockResolvedValue('de'),
      set: vi.fn(),
    };
    const controller = build(
      { requireNotificationOwner: require },
      preferences,
    );
    const named = { query: { role: 'drep' } } as unknown as Request;
    expect(await controller.list(named)).toEqual({
      ...drep,
      locale: 'de',
      events: [],
    });
    expect(require).toHaveBeenLastCalledWith(named, 'drep');
    await controller.set(request, { ...drep, ...change });
    expect(require).toHaveBeenLastCalledWith(request, 'drep');
    await controller.list(request);
    expect(require).toHaveBeenLastCalledWith(request, undefined);
  });

  it('acts for a stakeholder write as the delegator it is verified as', async () => {
    const require = vi.fn().mockResolvedValue(owner);
    const controller = build(
      { requireNotificationOwner: require },
      { set: vi.fn() },
    );
    await expect(
      controller.set(request, { ...owner, role: 'stakeholder', ...change }),
    ).rejects.toThrow('Governance session changed');
    expect(require).toHaveBeenLastCalledWith(request, 'delegator');
  });

  it('rejects an unknown role before reading the session', async () => {
    const require = vi.fn();
    const controller = build(
      { requireNotificationOwner: require },
      { list: vi.fn() },
    );
    await expect(
      controller.list({ query: { role: 'keyholder' } } as unknown as Request),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      controller.list({
        query: { role: ['drep', 'spo'] },
      } as unknown as Request),
    ).rejects.toMatchObject({ status: 400 });
    expect(require).not.toHaveBeenCalled();
  });

  it('saves a language for the verified session only', async () => {
    const preferences = { setLocale: vi.fn() };
    const controller = build(
      { requireNotificationOwner: vi.fn().mockResolvedValue(owner) },
      preferences,
    );
    await controller.setLocale(request, { ...owner, locale: 'de' });
    expect(preferences.setLocale).toHaveBeenCalledWith(owner, 'de');
    await expect(
      controller.setLocale(request, {
        ...owner,
        credential: 'stake1other',
        locale: 'ja',
      }),
    ).rejects.toThrow('Governance session changed');
    expect(preferences.setLocale).toHaveBeenCalledTimes(1);
  });

  it.each([undefined, null, '', 'fr', 'DE', 'de-DE', 1, ['de']])(
    'refuses the language %j',
    (locale) => {
      expect(() =>
        new ZodValidationPipe(localeSchema).transform(
          { ...owner, locale },
          { type: 'body' },
        ),
      ).toThrow(expect.objectContaining({ status: 400 }));
    },
  );
});
