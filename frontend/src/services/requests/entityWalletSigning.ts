import { z } from 'zod';
import { CONFIGURED_NETWORK_ID, urls } from '@/constants/urls';
import { isEntitySlug } from '@/lib/entityRoutes';
import { addressBech32ToHex } from '@/lib/cardano/address';

const hex = z
  .string()
  .max(32768)
  .regex(/^(?:[\da-f]{2})+$/i);
const actionRef = z.string().regex(/^[a-f0-9]{64}#(?:0|[1-9][0-9]{0,2})$/);
const challengeSchema = z.object({
  challengeId: z.uuid(),
  networkId: z.union([z.literal(0), z.literal(1)]),
  stakeAddress: z
    .string()
    .max(128)
    .regex(/^stake(?:_test)?1[0-9a-z]+$/),
  message: z.string().min(1).max(8192),
  dataHex: hex,
  issuedAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
});
export type WalletLinkChallenge = z.infer<typeof challengeSchema>;
const receiptSchema = z.object({
  id: z.uuid(),
  action: z.object({ ref: actionRef }),
  stakeAddress: z.string(),
  method: z.enum(['signed_message', 'signed_message_offline']),
  state: z.literal('linked'),
  provedAt: z.iso.datetime(),
  sharedWithActions: z.number().int().nonnegative(),
});
export type WalletLinkReceipt = z.infer<typeof receiptSchema>;
export type ProofMethod = WalletLinkReceipt['method'];
export type ProofSignature = { signature: string; key: string };
export type WalletSigningTarget = { action: string; stakeAddress: string };

export class WalletProofRefusal extends Error {
  constructor(
    readonly code:
      'another_address_signed' | 'challenge_expired' | 'challenge_used',
  ) {
    super(code);
  }
}

async function post(
  slug: string,
  suffix: '' | '/challenge',
  body: unknown,
  signal: AbortSignal,
) {
  if (!isEntitySlug(slug)) throw new Error('Invalid entity slug');
  const response = await fetch(
    `${urls.baseServerUrl.replace(/\/$/, '')}/entities/${slug}/wallet-links${suffix}`,
    {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      redirect: 'error',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
    },
  );
  if (!response.ok) {
    const parsed = z
      .object({
        code: z.enum([
          'another_address_signed',
          'challenge_expired',
          'challenge_used',
        ]),
      })
      .safeParse(await response.json().catch(() => null));
    if (parsed.success) throw new WalletProofRefusal(parsed.data.code);
    throw new Error(`Wallet proof: ${response.status}`);
  }
  return response.json();
}

export async function issueWalletLinkChallenge(
  slug: string,
  target: WalletSigningTarget,
  signal: AbortSignal,
) {
  const result = challengeSchema.parse(
    await post(
      slug,
      '/challenge',
      { action: actionRef.parse(target.action) },
      signal,
    ),
  );
  const messageHex = Array.from(
    new TextEncoder().encode(result.message),
    (byte) => byte.toString(16).padStart(2, '0'),
  ).join('');
  if (
    result.stakeAddress !== target.stakeAddress ||
    result.networkId !== CONFIGURED_NETWORK_ID ||
    messageHex !== result.dataHex.toLowerCase() ||
    Date.parse(result.expiresAt) <= Date.parse(result.issuedAt)
  )
    throw new Error('Unexpected wallet challenge');
  // Decode before presenting a message that cannot be signed by this address.
  addressBech32ToHex(result.stakeAddress);
  return result;
}

export async function proveWalletLink(
  slug: string,
  target: WalletSigningTarget,
  challenge: WalletLinkChallenge,
  signature: ProofSignature,
  method: ProofMethod,
  signal: AbortSignal,
) {
  const result = receiptSchema.parse(
    await post(
      slug,
      '',
      {
        action: actionRef.parse(target.action),
        challengeId: challenge.challengeId,
        signature: hex.parse(signature.signature),
        signatureKey: hex.parse(signature.key),
        method,
      },
      signal,
    ),
  );
  if (
    result.action.ref !== target.action ||
    result.stakeAddress !== target.stakeAddress ||
    result.method !== method
  )
    throw new Error('Unexpected wallet proof receipt');
  return result;
}
