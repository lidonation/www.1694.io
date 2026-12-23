'use client';

import { useQuery } from '@tanstack/react-query';
import type { GovernanceSession } from '@/auth/governanceSession';
import { votingCenterKey } from '@/components/votingCenter/useVotingCenter';
import axiosInstance from '@/services/axiosInstance';
import {
  readNotificationRole,
  settingBody,
  type SessionEcho,
} from './notificationSession';

const path = '/voting-center/subscriptions';
type SubscriptionsResponse = SessionEcho & {
  enabled?: boolean;
  items: NotificationSubscription[];
};
/** A followed DRep with its published given name, when one could be read. */
export type NotificationSubscription = { drep: string; name?: string | null };

export function useNotificationSubscriptions(
  session: GovernanceSession | null | undefined,
) {
  return useQuery({
    queryKey: votingCenterKey(
      session?.credential ?? '',
      'subscriptions',
      session?.role,
    ),
    retry: false,
    enabled: Boolean(session),
    queryFn: async ({ client, signal }) => {
      if (!session) throw new Error('No governance session');
      const checked = await readNotificationRole<SubscriptionsResponse>(
        client,
        session,
        signal,
        path,
      );
      return { enabled: checked.enabled === true, items: checked.items };
    },
  });
}

export function updateNotificationSubscription(
  drep: string,
  remove: boolean,
  session: GovernanceSession,
  locale: string,
) {
  return axiosInstance.post<void>(remove ? `${path}/remove` : path, {
    drep,
    ...settingBody(session, locale),
  });
}
