'use client';

import { useQuery } from '@tanstack/react-query';
import type { GovernanceSession } from '@/auth/governanceSession';
import { votingCenterKey } from '@/components/votingCenter/useVotingCenter';
import axiosInstance from '@/services/axiosInstance';
import {
  readNotificationRole,
  roleParams,
  type SessionEcho,
} from './notificationSession';
import type { Notification } from '../../types/commonTypes';

const path = '/voting-center/notifications';

export const markVotingCenterNotification = (
  id: number,
  read: boolean,
  session: SessionEcho,
) =>
  axiosInstance.post(`${path}/${id}/${read ? 'read' : 'unread'}`, undefined, {
    params: roleParams(session),
  });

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
      if (!session) throw new Error('Governance session is no longer current');
      const data = await readNotificationRole<
        SessionEcho & { items: Notification[] }
      >(client, session, signal, path);
      return data.items;
    },
  });
}
