import { signingOutcome } from '@/lib/transactionOutcome';
import type { CardanoApiWallet } from '@/models/wallet';

type Wallet = Pick<CardanoApiWallet, 'signTx' | 'cip103'>;
type Result = { witness: string } | { outcome: 'declined' | 'failed' };
const validWitness = (value: unknown): value is string =>
  typeof value === 'string' && /^(?:[0-9a-f]{2})+$/i.test(value);
const failure = (error: unknown): Result => ({
  outcome: signingOutcome(error).status === 'declined' ? 'declined' : 'failed',
});

export async function collectBallotWitnesses(wallet: Wallet, bodies: string[]) {
  if (bodies.length > 1 && typeof wallet.cip103?.signTxs === 'function') {
    try {
      const witnesses = await wallet.cip103.signTxs(
        bodies.map((cbor) => ({ cbor, partialSign: true })),
      );
      if (witnesses.length === bodies.length && witnesses.every(validWitness))
        return witnesses.map((witness): Result => ({ witness }));
      return bodies.map((): Result => ({ outcome: 'failed' }));
    } catch (error) {
      return bodies.map(() => failure(error));
    }
  }
  const results: Result[] = [];
  for (const body of bodies) {
    try {
      const witness = await wallet.signTx(body, true);
      results.push(validWitness(witness) ? { witness } : { outcome: 'failed' });
    } catch (error) {
      results.push(failure(error));
    }
  }
  return results;
}
