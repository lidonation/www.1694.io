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

/** Personal chat destinations for followed-DRep votes. */
export const chatChannels = ['telegram', 'discord'] as const;
export type ChatChannel = (typeof chatChannels)[number];

// Product names and brand tiles are the same in every language.
export const chatBrand: Record<
  ChatChannel,
  { name: string; letter: string; tile: string }
> = {
  telegram: { name: 'Telegram', letter: 'T', tile: 'bg-[#229ED9]' },
  discord: { name: 'Discord', letter: 'D', tile: 'bg-[#5865F2]' },
};

export type ChatStatus = SessionEcho & {
  enabled: boolean;
  connected: boolean;
  pending: number;
  failed: number;
};
/** `invite`: the server people must share with the Discord bot before it can DM them. */
export type ChatLink = {
  url: string;
  expiresInSeconds: number;
  invite?: string | null;
};
type ChatResponses = {
  link: ChatLink;
  unlink: undefined;
  retry: { retried: number };
};
export type ChatAction = keyof ChatResponses;

const pathOf = (channel: ChatChannel) => `/voting-center/${channel}`;

export function useChatNotifications(
  session: GovernanceSession,
  channel: ChatChannel,
) {
  return useQuery({
    queryKey: votingCenterKey(session.credential, channel, session.role),
    retry: false,
    queryFn: async ({ client, signal }) => {
      const { data } = await readForNotificationSession(
        client,
        session,
        signal,
        () => axiosInstance.get<ChatStatus>(pathOf(channel), { signal }),
      );
      return requireSameSession(data, session);
    },
  });
}

export function updateChatNotifications<A extends ChatAction>(
  channel: ChatChannel,
  action: A,
  session: GovernanceSession,
) {
  return axiosInstance.post<ChatResponses[A]>(
    `${pathOf(channel)}/${action}`,
    sessionBody(session),
  );
}
