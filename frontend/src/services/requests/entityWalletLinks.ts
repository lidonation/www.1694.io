import { z } from 'zod';
import { urls } from '@/constants/urls';
import { isEntitySlug } from '@/lib/entityRoutes';
import {
  actionRefSchema,
  managedWalletLinkSchema,
  metadataAction,
  walletLinkActionSchema,
  walletLinkTransactionChallengeSchema,
  walletLinkTransactionCostSchema,
  withdrawReasonSchema,
} from '@/lib/entityWalletLinks';

/** Codes the transaction route answers with, each with its own sentence. */
const transactionRefusal = z.enum([
  'method_unavailable',
  'chain_unavailable',
  'too_many_challenges',
  'proof_in_progress',
]);
export type TransactionRefusal = z.infer<typeof transactionRefusal>;
export class WalletLinkRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: TransactionRefusal | null,
  ) {
    super(`Wallet links: ${status}`);
  }
}

async function request(
  slug: string,
  suffix: string,
  signal: AbortSignal,
  body?: unknown,
) {
  if (!isEntitySlug(slug)) throw new Error('Invalid entity slug');
  const response = await fetch(
    `${urls.baseServerUrl.replace(/\/$/, '')}/entities/${slug}/wallet-links${suffix}`,
    {
      method: body === undefined ? 'GET' : 'POST',
      credentials: 'include',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
      headers: {
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
  );
  if (!response.ok) {
    const parsed = z
      .object({ code: transactionRefusal })
      .safeParse(await response.json().catch(() => null));
    throw new WalletLinkRequestError(
      response.status,
      parsed.success ? parsed.data.code : null,
    );
  }
  return response.json();
}
export async function getManagedWalletLinks(slug: string, signal: AbortSignal) {
  return z
    .array(managedWalletLinkSchema)
    .parse(await request(slug, '', signal));
}
export async function getWalletLinkActions(slug: string, signal: AbortSignal) {
  return z
    .array(walletLinkActionSchema)
    .parse(await request(slug, '/actions', signal));
}
export async function withdrawWalletLink(
  slug: string,
  id: string,
  reason: string,
  signal: AbortSignal,
) {
  z.uuid().parse(id);
  const row = managedWalletLinkSchema.parse(
    await request(slug, `/${id}/withdraw`, signal, {
      reason: withdrawReasonSchema.parse(reason),
    }),
  );
  if (row.id !== id || row.state !== 'withdrawn')
    throw new Error('Wrong withdrawal receipt');
  return row;
}

/** What a script address's transaction costs. Writes nothing; asked before any challenge. */
export async function getTransactionCost(
  slug: string,
  action: string,
  signal: AbortSignal,
) {
  const cost = walletLinkTransactionCostSchema.parse(
    await request(slug, '/transaction/cost', signal, {
      action: actionRefSchema.parse(action),
    }),
  );
  if (cost.action.ref !== action) throw new Error('Wrong cost receipt');
  return cost;
}
/** Issues the 7-day challenge the transaction must carry. Only after the cost was shown. */
export async function issueTransactionChallenge(
  slug: string,
  action: string,
  signal: AbortSignal,
) {
  const challenge = walletLinkTransactionChallengeSchema.parse(
    await request(slug, '/transaction/challenge', signal, {
      action: actionRefSchema.parse(action),
    }),
  );
  const [hash, index] = challenge.metadata['1694'].action;
  const [askedHash, askedIndex] = metadataAction(action);
  if (hash !== askedHash || index !== askedIndex)
    throw new Error('Wrong challenge receipt');
  return challenge;
}
