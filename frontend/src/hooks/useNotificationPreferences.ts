'use client';

import { z } from 'zod';
import type { GovernanceSession } from '@/auth/governanceSession';
import { votingCenterKey } from '@/components/votingCenter/useVotingCenter';
import { ACCOUNT_SETTINGS } from '@/lib/settings/definitions';
import type { Setting } from '@/lib/settings/service';
import axiosInstance from '@/services/axiosInstance';
import {
  readNotificationRole,
  sessionBody,
  type SessionEcho,
} from './notificationSession';
import { useServerSetting } from './useSettings';
import { chatChannels, type ChatChannel } from './useChatNotifications';

const path = '/voting-center/notification-preferences';

/** The inbox, then every registered chat channel. */
export type NotificationChannel = 'site' | ChatChannel;
export const notificationChannels: readonly NotificationChannel[] = [
  'site',
  ...chatChannels,
];
export const notificationEvents = [
  'followed-drep-vote',
  'delegated-drep-vote',
  'drep-reply',
  'drep-delegation',
  'new-action',
  'new-poll',
  'deadline',
  'note-hidden',
  'report-decided',
  'sponsorship-used-up',
] as const;
export type NotificationEvent = (typeof notificationEvents)[number];
export type NotificationPreference = {
  event: NotificationEvent;
  /** `null`: the channel cannot carry this event. */
  channels: Record<NotificationChannel, boolean | null>;
  /** Channels that always carry this event; shown on, not changeable. */
  fixed?: NotificationChannel[];
};
type PreferencesResponse = SessionEcho & { events: NotificationPreference[] };

export function notificationPreferencesKey(session: GovernanceSession) {
  return votingCenterKey(
    session.credential,
    'notification-preferences',
    session.role,
  );
}

/** Per role and credential; forgotten when that role signs out. */
const storedPreferences = ({
  role,
  credential,
}: GovernanceSession): Setting<NotificationPreference[] | null> => ({
  key: `${ACCOUNT_SETTINGS}notifications:${role}:${credential}`,
  fallback: null,
  schema: z.array(
    z.object({
      event: z.enum(notificationEvents),
      channels: z.record(z.enum(notificationChannels), z.boolean().nullable()),
      fixed: z.array(z.enum(notificationChannels)).optional(),
    }),
  ),
});

export function useNotificationPreferences(session: GovernanceSession) {
  return useServerSetting(storedPreferences(session), {
    queryKey: notificationPreferencesKey(session),
    retry: false,
    queryFn: async ({ client, signal }) => {
      const data = await readNotificationRole<PreferencesResponse>(
        client,
        session,
        signal,
        path,
      );
      // An event this build has no label for is left out rather than shown raw.
      return data.events.filter((row) =>
        notificationEvents.includes(row.event),
      );
    },
  });
}

export function updateNotificationPreference(
  change: {
    event: NotificationEvent;
    channel: NotificationChannel;
    enabled: boolean;
  },
  session: GovernanceSession,
) {
  return axiosInstance.post<void>(path, { ...change, ...sessionBody(session) });
}
