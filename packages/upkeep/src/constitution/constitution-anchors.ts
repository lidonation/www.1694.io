import { z } from 'zod';

export interface ConstitutionAnchor {
  url: string;
  hash: string;
}

export interface LedgerConstitution {
  anchor: ConstitutionAnchor;
  guardrailsScriptHash: string | null;
}

// Both official Conway genesis files currently contain the same constitution.
export const interimConstitution: LedgerConstitution = {
  anchor: {
    url: 'ipfs://bafkreifnwj6zpu3ixa4siz2lndqybyc5wnnt3jkwyutci4e2tmbnj3xrdm',
    hash: 'ca41a91f399259bcefe57f9858e91f6d00e1a38d6d9c63d4052914ea7bd70cb2',
  },
  guardrailsScriptHash:
    'fa24fb305126805cf2164c161d852a0e7330cf988f1fe558cf7d4a64',
};

const digest = (pattern: RegExp) => z.string().regex(pattern).toLowerCase();
export const anchorHash = digest(/^[a-f0-9]{64}$/i);
export const scriptHash = digest(/^[a-f0-9]{56}$/i);
export const anchorUrl = z.string().min(1);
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

export function indexedConstitution(value: unknown): LedgerConstitution | null {
  const parsed = indexedDescription.safeParse(value);
  if (!parsed.success) return null;
  const { anchor, script } = parsed.data.contents[1];
  return {
    anchor: { url: anchor.url, hash: anchor.dataHash },
    guardrailsScriptHash: script ?? null,
  };
}
