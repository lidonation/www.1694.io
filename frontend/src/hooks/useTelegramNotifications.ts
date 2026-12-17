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

const path = '/voting-center/telegram';
export type TelegramStatus = SessionEcho & {
  enabled: boolean;
  connected: boolean;
  pending: number;
  failed: number;
};
export type TelegramLink = { url: string; expiresInSeconds: number };
type TelegramResponses = {
  link: TelegramLink;
  unlink: undefined;
  retry: { retried: number };
};
export type TelegramAction = keyof TelegramResponses;

export function useTelegramNotifications(session: GovernanceSession) {
  return useQuery({
    queryKey: votingCenterKey(session.credential, 'telegram', session.role),
    retry: false,
    queryFn: async ({ client, signal }) => {
      const { data } = await readForNotificationSession(
        client,
        session,
        signal,
        () => axiosInstance.get<TelegramStatus>(path, { signal }),
      );
      return requireSameSession(data, session);
    },
  });
}

export function updateTelegramNotifications<A extends TelegramAction>(
  action: A,
  session: GovernanceSession,
) {
  return axiosInstance.post<TelegramResponses[A]>(
    `${path}/${action}`,
    sessionBody(session),
  );
}
