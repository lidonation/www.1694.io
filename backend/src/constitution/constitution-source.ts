import { z } from 'zod';
import {
  anchorHash,
  anchorUrl,
  indexedConstitution,
  scriptHash,
} from '../upkeep/shared/constitution/constitution-anchors';
import type {
  ConstitutionNetwork,
  LedgerConstitution,
} from './constitution.types';

export { indexedConstitution };

const ledgerReply = z.object({
  jsonrpc: z.literal('2.0'),
  id: z.literal('constitution'),
  result: z.object({
    metadata: z.object({ url: anchorUrl, hash: anchorHash }),
    guardrails: z.object({ hash: scriptHash }).nullish(),
  }),
});

export function ledgerConstitution(value: unknown): LedgerConstitution | null {
  const parsed = ledgerReply.safeParse(value);
  if (!parsed.success) return null;
  const { metadata, guardrails } = parsed.data.result;
  return { anchor: metadata, guardrailsScriptHash: guardrails?.hash ?? null };
}

/** Recognize the hosts used by the app chart and direct Blockfrost installs. */
export function constitutionNetwork(
  url: string | undefined,
): ConstitutionNetwork | undefined {
  if (!url) return undefined;
  const host = new URL(url).hostname;
  for (const network of ['preview', 'mainnet'] as const) {
    if (
      host === `cardano-${network}.blockfrost.io` ||
      host ===
        `koios-gateway-${network}-koios-gateway.koios-gateway.svc.cluster.local`
    )
      return network;
  }
  return undefined;
}
