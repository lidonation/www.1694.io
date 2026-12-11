import { z } from 'zod';
import { GatewayGovernanceUnavailable } from 'src/blockfrost/gateway-governance';

/** A short, credential-free reason for a failed gateway read, for operator logs. */
export function gatewayFailureReason(error: unknown): string {
  if (error instanceof z.ZodError) return 'unexpected list shape';
  // The message names the route, which can carry a stake address.
  if (error instanceof GatewayGovernanceUnavailable) {
    const status =
      error.status === null ? 'no response' : `status ${error.status}`;
    return error.code ? `${status}: ${error.code}` : status;
  }
  if (
    error instanceof Error &&
    (error.name === 'TimeoutError' || error.name === 'CanceledError')
  )
    return 'timed out';
  const status = (error as { response?: { status?: unknown } } | null)?.response
    ?.status;
  if (typeof status === 'number') return `status ${status}`;
  return error instanceof Error ? error.message : 'unknown error';
}
