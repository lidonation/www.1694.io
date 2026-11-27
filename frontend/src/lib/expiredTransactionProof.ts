import type { Transaction } from '@emurgo/cardano-serialization-lib-asmjs';

export function expiredTransactionProof(transaction: Transaction) {
  const body = transaction.body();
  const required = body.required_signers();
  const witnesses = transaction.witness_set().vkeys();
  const requiredHash = required?.len() ? required.get(0).to_hex() : undefined;
  if (witnesses) {
    for (let index = 0; index < witnesses.len(); index++) {
      const witness = witnesses.get(index);
      if (
        !requiredHash ||
        witness.vkey().public_key().hash().to_hex() === requiredHash
      ) {
        return {
          vkey: witness.vkey().public_key().to_hex(),
          signature: witness.signature().to_hex(),
          body: body.to_hex(),
        };
      }
    }
  }
  throw new Error('No matching verification signature returned');
}
