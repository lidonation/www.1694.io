import { z } from 'zod';
import type { ChainAnswer } from '@/lib/transactions/status';
import axiosInstance from '@/services/axiosInstance';

const answer = z.discriminatedUnion('state', [
  z.object({ state: z.literal('not_found') }),
  z.object({
    state: z.literal('on_chain'),
    block: z.object({
      hash: z.string().regex(/^[0-9a-f]{64}$/),
      height: z.number().int().nonnegative(),
      time: z.number().int().nonnegative(),
    }),
    confirmations: z.number().int().positive(),
  }),
]);

/** Public chain facts. Throws when the gateway cannot answer, never "not found". */
export async function getTransactionStatus(
  hash: string,
  signal?: AbortSignal,
): Promise<ChainAnswer> {
  const { data } = await axiosInstance.get(`/misc/tx/${hash}/status`, {
    signal,
  });
  return answer.parse(data);
}
