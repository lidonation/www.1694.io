'use client';

import { queryOptions, useQueries, useQuery } from '@tanstack/react-query';
import type { GovernanceSession } from '@/auth/governanceSession';
import { votingCenterKey } from '@/components/votingCenter/useVotingCenter';
import axiosInstance from '@/services/axiosInstance';
import {
  readNotificationRole,
  sessionBody,
  settingBody,
  type SessionEcho,
} from './notificationSession';

/**
 * Personal chat destinations for followed-DRep votes, in display order. This registry drives
 * the preference grid columns, the Channels card, the drawer and the link flow; a new channel
 * needs an entry here (plus its backend adapter and `<channel>*` copy), nothing else.
 * Product names and brand tiles are the same in every language.
 */
export const chatChannelConfig = {
  telegram: {
    name: 'Telegram',
    letter: 'T',
    tile: 'bg-[#229ED9]',
    /** Where the one-time link may point. */
    link: { hosts: ['t.me'] },
  },
  discord: {
    name: 'Discord',
    letter: 'D',
    tile: 'bg-[#5865F2]',
    link: { hosts: ['discord.com'], path: '/oauth2/authorize' },
    /** Consent completes elsewhere; run the guided connect, verify live, test flow. */
    guided: true,
    /** Server invite/install links the person may need before the bot can reach them. */
    servers: {
      invite: { hosts: ['discord.gg', 'discord.com'] },
      install: { hosts: ['discord.com'], path: '/oauth2/authorize' },
    },
  },
  signal: {
    name: 'Signal',
    letter: 'S',
    tile: 'bg-[#3A76F0]',
    link: { hosts: ['signal.me'], path: '/' },
    guided: true,
    /** Links by a one-time code the person sends to the 1694 number from Signal. */
    code: true,
  },
  email: {
    name: 'Email',
    letter: '@',
    tile: 'bg-[#B3261E]',
    guided: true,
    /** The person types the destination and confirms it from a link in their mailbox. */
    address: true,
  },
} as const satisfies Record<string, ChatChannelConfig>;

export type ChatLinkRule = { hosts: readonly string[]; path?: string };
export type ChatChannelConfig = {
  name: string;
  letter: string;
  tile: string;
  /** Absent for a channel whose link never comes through this page. */
  link?: ChatLinkRule;
  guided?: boolean;
  code?: boolean;
  address?: boolean;
  servers?: { invite: ChatLinkRule; install: ChatLinkRule };
};
export type ChatChannel = keyof typeof chatChannelConfig;
export const chatChannels = Object.keys(chatChannelConfig) as ChatChannel[];
export const chatConfig = (channel: ChatChannel): ChatChannelConfig =>
  chatChannelConfig[channel];

export type ChatStatus = SessionEcho & {
  enabled: boolean;
  connected: boolean;
  consentPending?: boolean;
  pending: number;
  failed: number;
  /** Channels with `servers`: a server to join, and a link that adds the bot to your own. */
  invite?: string | null;
  install?: string | null;
  /** Channels with `address`: the confirmed one, and one still waiting for its link. */
  address?: string | null;
  pendingAddress?: string | null;
  /** One message a day instead of one per alert. */
  daily?: boolean;
  /** Why the provider made us disconnect the address. */
  disabled?: 'bounced' | 'complained' | null;
};
/**
 * `invite`: for channels with `servers`, the server people must share with the bot.
 * `code`, `number`: for channels with `code`, what to send and where.
 * `address`: for channels with `address`, where the confirmation went; those have no `url`.
 */
export type ChatLink = {
  url?: string;
  expiresInSeconds: number;
  invite?: string | null;
  install?: string | null;
  code?: string;
  number?: string;
  address?: string;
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
/** An email link lasts a day, so after ten minutes, or with its setup closed, checks are rarer. */
export const CHAT_SLOW_POLL_MS = 30_000;
const FAST_POLLS = 200;

function chatStatusQuery(
  session: GovernanceSession,
  channel: ChatChannel,
  pollUntilConnected = false,
) {
  return queryOptions<ChatStatus>({
    queryKey: votingCenterKey(session.credential, channel, session.role),
    retry: false,
    refetchInterval: (query) =>
      // An address may be confirmed long after its setup was closed or the page reloaded.
      (pollUntilConnected || query.state.data?.pendingAddress) &&
      (!query.state.data?.connected || query.state.data.consentPending) &&
      !query.state.error
        ? pollUntilConnected && query.state.dataUpdateCount < FAST_POLLS
          ? CHAT_POLL_MS
          : CHAT_SLOW_POLL_MS
        : false,
    queryFn: ({ client, signal }) =>
      readNotificationRole<ChatStatus>(
        client,
        session,
        signal,
        pathOf(channel),
      ),
  });
}

export function useChatNotifications(
  session: GovernanceSession,
  channel: ChatChannel,
  { pollUntilConnected = false } = {},
) {
  return useQuery(chatStatusQuery(session, channel, pollUntilConnected));
}

/** The status of every registered chat channel, in registry order. */
export function useChatChannelStatuses(session: GovernanceSession) {
  const results = useQueries({
    queries: chatChannels.map((channel) => chatStatusQuery(session, channel)),
  });
  return chatChannels.map((channel, index) => ({
    channel,
    data: results[index].data,
    error: results[index].error,
  }));
}

export function updateChatNotifications<A extends ChatAction>(
  channel: ChatChannel,
  action: A,
  session: GovernanceSession,
  /** Sent when linking, so the first messages use the language being browsed. */
  locale?: string,
  address?: string,
) {
  return axiosInstance.post<ChatResponses[A]>(`${pathOf(channel)}/${action}`, {
    ...(locale ? settingBody(session, locale) : sessionBody(session)),
    ...(address && { address }),
  });
}

export function updateEmailFrequency(
  daily: boolean,
  session: GovernanceSession,
) {
  return axiosInstance.post<{ daily: boolean }>('/notification-email/daily', {
    ...sessionBody(session),
    daily,
  });
}
