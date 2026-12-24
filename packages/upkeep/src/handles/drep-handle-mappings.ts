import { bech32 } from 'bech32';
import { z } from 'zod';

const KEY = 0x22;
const SCRIPT = 0x23;
const DREP_HANDLE = /^[a-z0-9_.-]{1,28}@drep$/;
const metadata = z.object({
  cip_105: z.string().optional(),
  cip_129: z.string().optional(),
  type: z.literal('drep').optional(),
  hex: z
    .string()
    .regex(/^[a-f0-9]{56}$/i)
    .optional(),
  cred: z.enum(['key', 'script']).optional(),
});

function parseDrepId(value: string) {
  try {
    const { prefix, words } = bech32.decode(value);
    const bytes = bech32.fromWords(words);
    if (
      prefix === 'drep' &&
      bytes.length === 29 &&
      (bytes[0] === KEY || bytes[0] === SCRIPT)
    ) {
      return {
        encoding: 129,
        hex: Buffer.from(bytes.slice(1)).toString('hex'),
        id: value.toLowerCase(),
        script: bytes[0] === SCRIPT,
      };
    }
    if (
      bytes.length !== 28 ||
      !['drep', 'drep_vkh', 'drep_script'].includes(prefix)
    )
      return;
    const script = prefix === 'drep_script';
    return {
      encoding: 105,
      hex: Buffer.from(bytes).toString('hex'),
      id: bech32.encode(
        'drep',
        bech32.toWords([script ? SCRIPT : KEY, ...bytes]),
      ),
      script,
    };
  } catch {
    return undefined;
  }
}

export function canonicalDrepId(value: string): string | undefined {
  return parseDrepId(value)?.id;
}

export function buildDrepHandleMappings(
  rows: readonly {
    name: string;
    updated_slot_number?: number;
    drep?: unknown;
  }[],
): Record<string, string> {
  const winners = new Map<string, { name: string; slot: number }>();
  for (const row of rows) {
    const { name, updated_slot_number: slot } = row;
    if (
      !DREP_HANDLE.test(name) ||
      slot === undefined ||
      !Number.isSafeInteger(slot) ||
      slot < 0
    )
      continue;
    const result = metadata.safeParse(row.drep);
    if (!result.success) continue;
    const { cip_105, cip_129, cred, hex } = result.data;
    const current = cip_129 === undefined ? undefined : parseDrepId(cip_129);
    const legacy = cip_105 === undefined ? undefined : parseDrepId(cip_105);
    if (
      (cip_129 !== undefined && current?.encoding !== 129) ||
      (cip_105 !== undefined && legacy?.encoding !== 105) ||
      (current && legacy && current.id !== legacy.id)
    )
      continue;
    const credential = current ?? legacy;
    if (
      !credential ||
      (hex && hex.toLowerCase() !== credential.hex) ||
      (cred && credential.script !== (cred === 'script'))
    )
      continue;
    const winner = winners.get(credential.id);
    if (
      !winner ||
      slot > winner.slot ||
      (slot === winner.slot && name < winner.name)
    ) {
      winners.set(credential.id, { name, slot });
    }
  }
  return Object.fromEntries([...winners].map(([id, { name }]) => [id, name]));
}
