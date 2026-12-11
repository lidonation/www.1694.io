import { z } from 'zod';
import type {
  ConstitutionNetwork,
  LedgerConstitution,
} from './constitution.types';

const digest = (pattern: RegExp) => z.string().regex(pattern).toLowerCase();
const anchorHash = digest(/^[a-f0-9]{64}$/i);
const scriptHash = digest(/^[a-f0-9]{56}$/i);
const anchorUrl = z.string().min(1);
const indexedDescription = z.object({
  tag: z.literal('NewConstitution'),
  contents: z.tuple([
    z.unknown(),
    z.object({
      anchor: z.object({ url: anchorUrl, dataHash: anchorHash }),
      script: scriptHash.nullish(),
    }),
  ]),
});
const ledgerReply = z.object({
  jsonrpc: z.literal('2.0'),
  id: z.literal('constitution'),
  result: z.object({
    metadata: z.object({ url: anchorUrl, hash: anchorHash }),
    guardrails: z.object({ hash: scriptHash }).nullish(),
  }),
});

export function indexedConstitution(value: unknown): LedgerConstitution | null {
  const parsed = indexedDescription.safeParse(value);
  if (!parsed.success) return null;
  const { anchor, script } = parsed.data.contents[1];
  return {
    anchor: { url: anchor.url, hash: anchor.dataHash },
    guardrailsScriptHash: script ?? null,
  };
}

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
