import { z } from 'zod';

/** A short, credential-free reason for a failed gateway read, for operator logs. */
export function gatewayFailureReason(error: unknown): string {
  if (error instanceof z.ZodError) return 'unexpected list shape';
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
