import { isAxiosError } from 'axios';
import { errorCode } from '@/lib/cardano/votingCenterFees';
import axios from '@/services/axiosInstance';
import type { SigningTransaction } from './roleSigning.types';

type Batch = { transactions: SigningTransaction[] };

/** The server reads the chain several times before it sends, so allow more than the usual 30 seconds. */
const SEND_TIMEOUT = 120_000;
const CHECK_EVERY = 5_000;
const CHECK_TIMEOUT = 10_000;
const WATCH_FOR = 60_000;

/** States after which watching can learn nothing more. */
const FINAL: SigningTransaction['state'][] = [
  'submitted',
  'confirmed',
  'rejected',
  'expired',
];

export const everyState = (
  { transactions }: Batch,
  states: SigningTransaction['state'][],
) =>
  transactions.length > 0 &&
  transactions.every(({ state }) => states.includes(state));

/**
 * Sends a signed batch and returns its state. A lost connection or a proxy
 * timeout does not mean the transactions were not sent: the server may still
 * be sending them. Without an answer from the server this watches the batch
 * for a minute, then throws `send_unknown` instead of claiming a failure.
 */
export async function sendSignedBatch(endpoint: string): Promise<Batch> {
  try {
    const { data } = await axios.post<Batch>(`${endpoint}/send`, undefined, {
      timeout: SEND_TIMEOUT,
    });
    return data;
  } catch (error) {
    const status = isAxiosError(error) ? error.response?.status : undefined;
    if (errorCode(error) || (status && status < 500)) throw error;
  }
  let seen: Batch | undefined;
  for (const until = Date.now() + WATCH_FOR; Date.now() < until;) {
    await new Promise((resolve) => setTimeout(resolve, CHECK_EVERY));
    const read = await axios
      .get<Batch>(endpoint, { timeout: CHECK_TIMEOUT })
      .catch(() => undefined);
    seen = read?.data ?? seen;
    if (seen && everyState(seen, FINAL)) return seen;
  }
  // `pending` is set before the server broadcasts, so it is only returned once the watch is over.
  if (seen && everyState(seen, [...FINAL, 'pending'])) return seen;
  throw new Error('send_unknown');
}
