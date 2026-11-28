import { isAxiosError } from 'axios';
import type { SubmissionOutcome } from '../../types/transactionOutcome';

export function transactionReason(error: unknown): string {
  if (isAxiosError(error)) {
    const message = error.response?.data?.message;
    if (typeof message === 'string') return message.slice(0, 1000);
  }
  if (error && typeof error === 'object') {
    const value = error as { info?: unknown; message?: unknown };
    const reason = typeof value.info === 'string' ? value.info : value.message;
    if (typeof reason === 'string') return reason.slice(0, 1000);
  }
  return '';
}

export function signingOutcome(error: unknown): SubmissionOutcome {
  if (error && typeof error === 'object' && 'code' in error && error.code === 2)
    return { status: 'declined' };
  return {
    status: 'failed',
    reason: transactionReason(error),
  };
}

export async function submitWithOutcome(
  hash: string,
  submit: () => Promise<string>,
): Promise<SubmissionOutcome> {
  try {
    await submit();
    return { status: 'submitted', hash };
  } catch (error) {
    const code =
      error && typeof error === 'object' && 'code' in error
        ? error.code
        : undefined;
    // CIP-30 APIError InvalidRequest (-1), Refused (-3) and AccountChange (-4) stop before sending.
    if (code === -1 || code === -3 || code === -4)
      return { status: 'failed', reason: transactionReason(error) };
    // CIP-30 submitTx codes are send refusal (1) and send failure (2), not signing outcomes.
    const sendFailure = code === 1 || code === 2;
    const status = isAxiosError(error) ? error.response?.status : undefined;
    if (
      sendFailure ||
      (status &&
        status >= 400 &&
        status < 500 &&
        status !== 408 &&
        status !== 429)
    )
      return { status: 'rejected', reason: transactionReason(error) };
    // A lost response is not proof of rejection. Track the body hash, never resend.
    return { status: 'submitted', hash };
  }
}
