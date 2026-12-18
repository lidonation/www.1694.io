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
  consentPending?: boolean;
  pending: number;
  failed: number;
  /** Discord only: a server to join, and a link that adds the bot to a server of your own. */
  invite?: string | null;
  install?: string | null;
};
/** `invite`: the server people must share with the Discord bot before it can DM them. */
export type ChatLink = {
  url: string;
  expiresInSeconds: number;
  invite?: string | null;
  install?: string | null;
};
type ChatResponses = {
  link: ChatLink;
  unlink: undefined;
  retry: { retried: number };
  test: { delivered: boolean };
};
export type ChatAction = keyof ChatResponses;

const pathOf = (channel: ChatChannel) => `/voting-center/${channel}`;

/** Polling every few seconds until connected, so a consent in another tab shows up live. */
export const CHAT_POLL_MS = 3000;

export function useChatNotifications(
  session: GovernanceSession,
  channel: ChatChannel,
  { pollUntilConnected = false } = {},
) {
  return useQuery<ChatStatus>({
    queryKey: votingCenterKey(session.credential, channel, session.role),
    retry: false,
    refetchInterval: (query) =>
      pollUntilConnected &&
      (!query.state.data?.connected || query.state.data.consentPending) &&
      !query.state.error
        ? CHAT_POLL_MS
        : false,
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
