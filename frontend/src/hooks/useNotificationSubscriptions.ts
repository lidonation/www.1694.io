'use client';

import { useQuery } from '@tanstack/react-query';
import type { GovernanceSession } from '@/auth/governanceSession';
import { votingCenterKey } from '@/components/votingCenter/useVotingCenter';
import axiosInstance from '@/services/axiosInstance';
import {
  readNotificationRole,
  sessionBody,
  type SessionEcho,
} from './notificationSession';

const path = '/voting-center/subscriptions';
type SubscriptionsResponse = SessionEcho & {
  enabled?: boolean;
  items: { drep: string }[];
};

export function useNotificationSubscriptions(session: GovernanceSession) {
  return useQuery({
    queryKey: votingCenterKey(
      session.credential,
      'subscriptions',
      session.role,
    ),
    retry: false,
    queryFn: async ({ client, signal }) => {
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
) {
  return axiosInstance.post<void>(remove ? `${path}/remove` : path, {
    drep,
    ...sessionBody(session),
  });
}
