'use client';

import { useQuery } from '@tanstack/react-query';
import type { GovernanceSession } from '@/auth/governanceSession';
import { votingCenterKey } from '@/components/votingCenter/useVotingCenter';
import axiosInstance from '@/services/axiosInstance';
import {
  readForNotificationSession,
  requireSameSession,
  sessionBody,
  type SessionEcho,
} from './notificationSession';

const path = '/voting-center/notification-preferences';

export const notificationChannels = ['site', 'telegram', 'discord'] as const;
export type NotificationChannel = (typeof notificationChannels)[number];
export const notificationEvents = [
  'followed-drep-vote',
  'delegated-drep-vote',
  'drep-reply',
  'new-action',
  'deadline',
] as const;
export type NotificationEvent = (typeof notificationEvents)[number];
export type NotificationPreference = {
  event: NotificationEvent;
  /** `null`: the channel cannot carry this event. */
  channels: Record<NotificationChannel, boolean | null>;
};
type PreferencesResponse = SessionEcho & { events: NotificationPreference[] };

export function notificationPreferencesKey(session: GovernanceSession) {
  return votingCenterKey(
    session.credential,
    'notification-preferences',
    session.role,
  );
}

export function useNotificationPreferences(session: GovernanceSession) {
  return useQuery({
    queryKey: notificationPreferencesKey(session),
    retry: false,
    queryFn: async ({ client, signal }) => {
      const { data } = await readForNotificationSession(
        client,
        session,
        signal,
        () => axiosInstance.get<PreferencesResponse>(path, { signal }),
      );
      // An event this build has no label for is left out rather than shown raw.
      return requireSameSession(data, session).events.filter((row) =>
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
