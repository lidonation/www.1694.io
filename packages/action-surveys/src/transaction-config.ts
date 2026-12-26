import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { z } from 'zod';
import { feeError } from './fee-rules';

const quantity = z
  .union([z.number().int().nonnegative(), z.string().regex(/^[0-9]{1,16}$/)])
  .transform(String);
const protocolSchema = z.object({
  min_fee_a: quantity,
  min_fee_b: quantity,
  key_deposit: quantity,
  pool_deposit: quantity,
  coins_per_utxo_size: quantity,
  max_val_size: quantity,
  max_tx_size: quantity,
});
const bn = (value: string | number) => C.BigNum.from_str(String(value));
export const inputRef = (input: C.TransactionInput) =>
  `${input.transaction_id().to_hex()}#${input.index()}`;

export function transactionConfig(raw: unknown, measureOversize = false) {
  const protocol = protocolSchema.safeParse(raw);
  if (!protocol.success) return feeError('chain_unavailable', 503);
  const p = protocol.data;
  const maxTxSize = Number(p.max_tx_size);
  if (
    !Number.isSafeInteger(maxTxSize) ||
    maxTxSize <= 0 ||
    maxTxSize > 0xffff_ffff
  )
    return feeError('chain_unavailable', 503);
  const config = C.TransactionBuilderConfigBuilder.new()
    .fee_algo(C.LinearFee.new(bn(p.min_fee_a), bn(p.min_fee_b)))
    .coins_per_utxo_byte(bn(p.coins_per_utxo_size))
    .key_deposit(bn(p.key_deposit))
    .pool_deposit(bn(p.pool_deposit))
    .max_value_size(Number(p.max_val_size))
    // Sizing trials must balance before we can distinguish an oversized body from insufficient funds.
    .max_tx_size(measureOversize ? 0xffff_ffff : maxTxSize)
    .do_not_burn_extra_change(true)
    .build();
  return { config, coinsPerByte: bn(p.coins_per_utxo_size), maxTxSize };
}
