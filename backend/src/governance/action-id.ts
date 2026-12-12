import { BadRequestException } from '@nestjs/common';
import { bech32 } from 'bech32';

/** `<tx hash>#<index>` for a hash, hash/index or CIP-129 `gov_action1…` input. */
export function resolveActionId(input: string): string {
  if (/^[a-f\d]{64}(#\d{1,5})?$/i.test(input)) {
    const [hash, index = '0'] = input.split('#');
    if (Number(index) > 65535)
      throw new BadRequestException('Invalid action index');
    return `${hash.toLowerCase()}#${Number(index)}`;
  }
  try {
    const value = bech32.decode(input, 128);
    const bytes = Buffer.from(bech32.fromWords(value.words));
    if (
      value.prefix !== 'gov_action' ||
      (bytes.length !== 33 && (bytes.length !== 34 || bytes[32] === 0))
    )
      throw new Error();
    const index = bytes.length === 33 ? bytes[32] : bytes.readUInt16BE(32);
    return `${bytes.subarray(0, 32).toString('hex')}#${index}`;
  } catch {
    throw new BadRequestException('Invalid governance action ID');
  }
}

/** CIP-129 ID for a resolved `<tx hash>#<index>` reference. */
export function canonicalActionId(ref: string): string {
  const [txHash, index] = resolveActionId(ref).split('#');
  const n = Number(index);
  return bech32.encode(
    'gov_action',
    bech32.toWords(
      Buffer.concat([
        Buffer.from(txHash, 'hex'),
        Buffer.from(n <= 255 ? [n] : [n >> 8, n & 255]),
      ]),
    ),
    128,
  );
}
