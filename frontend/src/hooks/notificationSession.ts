import type { QueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import type { GovernanceSession } from '@/auth/governanceSession';
import {
  governanceSessionKey,
  setGovernanceSession,
  votingCenterSession,
} from '@/components/votingCenter/useVotingCenter';

export type SessionEcho = Pick<GovernanceSession, 'role' | 'credential'>;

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
  const current = votingCenterSession(cached);
  if (
    state?.fetchStatus === 'fetching' ||
    cached === null ||
    (cached &&
      (current?.role !== session?.role ||
        current?.credential !== session?.credential))
  ) {
    throw new Error('Governance session is no longer current');
  }
  try {
    return await read();
  } catch (error) {
    // A delayed refusal must not clear a role verified after the request started.
    if (
      !signal.aborted &&
      session &&
      current?.role === session.role &&
      current.credential === session.credential &&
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

/** The API refused the governance session, or it changed since the screen loaded. */
export function isSessionRejected(status: number | undefined) {
  return status === 401 || status === 403 || status === 409;
}
