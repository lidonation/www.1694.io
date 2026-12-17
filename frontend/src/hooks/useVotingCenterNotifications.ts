'use client';

import { useQuery } from '@tanstack/react-query';
import type { GovernanceSession } from '@/auth/governanceSession';
import { votingCenterKey } from '@/components/votingCenter/useVotingCenter';
import axiosInstance from '@/services/axiosInstance';
import { readForNotificationSession } from './notificationSession';
import type { Notification } from '../../types/commonTypes';

const path = '/voting-center/notifications';

export const markVotingCenterNotification = (id: number, read: boolean) =>
  axiosInstance.post(`${path}/${id}/${read ? 'read' : 'unread'}`);

export function useVotingCenterNotifications(
  session?: GovernanceSession | null,
) {
  return useQuery({
    queryKey: votingCenterKey(
      session?.credential ?? '',
      'notifications',
      session?.role,
      session?.delegatedTo,
    ),
    enabled: Boolean(session),
    retry: false,
    queryFn: async ({ client, signal }) => {
      const { data } = await readForNotificationSession(
        client,
        session,
        signal,
        () =>
          axiosInstance.get<{
            role: GovernanceSession['role'];
            credential: string;
            items: Notification[];
          }>(path, { signal }),
      );
      if (
        data.role !== session?.role ||
        data.credential !== session?.credential
      )
        throw new Error('Voting Center session changed');
      return data.items;
    },
  });
}
