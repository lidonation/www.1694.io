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
    // CIP-30 submitTx codes are send refusal (1) and send failure (2), not signing outcomes.
    const sendFailure =
      error &&
      typeof error === 'object' &&
      'code' in error &&
      (error.code === 1 || error.code === 2);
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
