import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import type { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import type { CardanoSignerService } from '../auth/cardano-signer.service';
import { feeError } from './fees.contract';

const providerInputSchema = z.object({
  address: z.string(),
  tx_hash: z.string().regex(/^[0-9a-f]{64}$/),
  output_index: z.number().int().min(0).max(65535),
  amount: z.tuple([
    z.object({
      unit: z.literal('lovelace'),
      quantity: z.string().regex(/^[1-9][0-9]{0,15}$/),
    }),
  ]),
  data_hash: z.null().optional(),
  inline_datum: z.null().optional(),
  reference_script_hash: z.null().optional(),
});
export function providerInputs(raw: unknown, address: C.Address) {
  if (!Array.isArray(raw)) return feeError('chain_unavailable', 503);
  return raw.flatMap((entry: unknown) => {
    const parsed = providerInputSchema.safeParse(entry);
    if (!parsed.success || parsed.data.address !== address.to_bech32())
      return [];
    return [
      C.TransactionUnspentOutput.new(
        C.TransactionInput.new(
          C.TransactionHash.from_hex(parsed.data.tx_hash),
          parsed.data.output_index,
        ),
        C.TransactionOutput.new(
          address,
          C.Value.new(C.BigNum.from_str(parsed.data.amount[0].quantity)),
        ),
      ),
    ];
  });
}

export function platformWallet(
  config: ConfigService,
  network: CardanoSignerService,
) {
  const encoded = config.get<string>('VOTING_CENTER_PLATFORM_PAYMENT_KEY');
  if (!encoded) return undefined;
  try {
    const key = C.PrivateKey.from_bech32(encoded.trim());
    const keyHash = key.to_public().hash();
    const address = C.EnterpriseAddress.new(
      network.configuredNetworkId(),
      C.Credential.from_keyhash(keyHash),
    ).to_address();
    return { key, keyHash, address };
  } catch {
    return feeError('sponsorship_unavailable', 409);
  }
}
