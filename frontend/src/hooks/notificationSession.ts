import type { QueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import type { GovernanceSession } from '@/auth/governanceSession';
import {
  governanceSessionKey,
  setGovernanceSession,
  verifiedRolesKey,
  votingCenterKey,
} from '@/components/votingCenter/useVotingCenter';
import { isLocale, type Locale } from '@/constants/locales';
import axiosInstance from '@/services/axiosInstance';

/**
 * The session notifications act for. Unlike the Voting Center, a stake key
 * delegated to Always Abstain, No Confidence or only a pool still counts as a
 * delegator: following DReps and hearing about new actions need no DRep.
 */
export function notificationSession<
  T extends GovernanceSession | null | undefined,
>(data: T): T | null {
  if (!data) return data;
  if (data.role === 'stakeholder')
    return { ...data, role: 'delegator' as const };
  return data.role === 'keyholder' ? null : data;
}

export type SessionEcho = Pick<GovernanceSession, 'role' | 'credential'>;

const sameIdentity = (
  a: SessionEcho | null | undefined,
  b: SessionEcho | null | undefined,
) => Boolean(a && b && a.role === b.role && a.credential === b.credential);

export async function readForNotificationSession<T>(
  client: QueryClient,
  session: GovernanceSession | null | undefined,
  signal: AbortSignal,
  read: () => Promise<T>,
): Promise<T> {
  const state = client.getQueryState<GovernanceSession | null>(
    governanceSessionKey,
  );
  const cached = state?.data;
  const active = notificationSession(cached);
  const verified = client.getQueryData<GovernanceSession[]>(verifiedRolesKey);
  // Any verified role may be read, not only the active one.
  const held =
    sameIdentity(active, session) ||
    (verified ?? []).some((role) =>
      sameIdentity(notificationSession(role), session),
    );
  if (
    state?.fetchStatus === 'fetching' ||
    cached === null ||
    (cached && !held)
  ) {
    throw new Error('Governance session is no longer current');
  }
  try {
    return await read();
  } catch (error) {
    // A delayed refusal must not clear a role verified after the request started.
    if (
      !signal.aborted &&
      sameIdentity(active, session) &&
      client.getQueryData(governanceSessionKey) === cached &&
      isAxiosError<{ code?: string }>(error) &&
      error.response?.status === 401 &&
      error.response.data?.code === 'governance_sign_in_required'
    ) {
      setGovernanceSession(client, null);
    }
    throw error;
  }
}

/** Reads a notification endpoint for this role's own proof, and checks who the API answered for. */
export async function readNotificationRole<T extends SessionEcho>(
  client: QueryClient,
  session: GovernanceSession,
  signal: AbortSignal,
  path: string,
) {
  const { data } = await readForNotificationSession(
    client,
    session,
    signal,
    () => axiosInstance.get<T>(path, { signal, params: roleParams(session) }),
  );
  return requireSameSession(data, session);
}

/** Names the role a notification request acts for; the API authorizes it from that role's proof. */
export function roleParams(session: SessionEcho) {
  return { role: session.role };
}

/** Rejects a response the API verified for a different governance role or credential. */
export function requireSameSession<T extends SessionEcho>(
  data: T,
  session: GovernanceSession,
): T {
  if (data.role !== session.role || data.credential !== session.credential)
    throw new Error('Governance session changed');
  return data;
}

/** The expected identity sent with every notification write, as a stale-screen guard. */
export function sessionBody(session: GovernanceSession): SessionEcho {
  return { role: session.role, credential: session.credential };
}

/** Also names the language being browsed, which the API keeps when none was chosen yet. */
export function settingBody(session: GovernanceSession, locale: string) {
  return { ...sessionBody(session), locale };
}

export function notificationLanguageKey(session: GovernanceSession) {
  return votingCenterKey(
    session.credential,
    'notification-language',
    session.role,
  );
}

/** Mirrors the API, which keeps the browsing language on a first save. */
export function rememberNotificationLanguage(
  client: QueryClient,
  session: GovernanceSession,
  locale: string,
) {
  client.setQueryData<Locale | null>(
    notificationLanguageKey(session),
    (saved) => (saved === null && isLocale(locale) ? locale : saved),
  );
}

/** The API refused the governance session, or it changed since the screen loaded. */
export function isSessionRejected(status: number | undefined) {
  return status === 401 || status === 403 || status === 409;
}
