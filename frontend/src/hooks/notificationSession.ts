import type { GovernanceSession } from '@/auth/governanceSession';

export type SessionEcho = Pick<GovernanceSession, 'role' | 'credential'>;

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
