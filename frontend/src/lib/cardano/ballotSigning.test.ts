import { expect, test, vi } from 'vitest';
import { collectBallotWitnesses } from './ballotSigning';

const bodies = ['aa', 'bb'];

test('bulk signing is ordered and partial for both transactions', async () => {
  const signTxs = vi.fn().mockResolvedValue(['a0', 'b0']);
  const signTx = vi.fn();
  const onWitness = vi.fn();
  const results = await collectBallotWitnesses(
    { signTx, cip103: { signTxs } },
    bodies,
    onWitness,
  );
  expect(onWitness).toHaveBeenCalledExactlyOnceWith(2);
  expect(signTxs).toHaveBeenCalledExactlyOnceWith(
    bodies.map((cbor) => ({ cbor, partialSign: true })),
  );
  expect(signTx).not.toHaveBeenCalled();
  expect(results).toEqual([{ witness: 'a0' }, { witness: 'b0' }]);
});

test('separate prompts keep the first witness when the second is declined', async () => {
  const signTx = vi
    .fn()
    .mockResolvedValueOnce('a0')
    .mockRejectedValueOnce({ code: 2 });
  const onWitness = vi.fn();
  await expect(
    collectBallotWitnesses({ signTx }, bodies, onWitness),
  ).resolves.toEqual([{ witness: 'a0' }, { outcome: 'declined' }]);
  expect(onWitness).toHaveBeenCalledExactlyOnceWith(1);
  expect(signTx.mock.calls).toEqual([
    ['aa', true],
    ['bb', true],
  ]);
});

test('a rejected bulk approval never falls through to individual prompts', async () => {
  const signTx = vi.fn();
  const signTxs = vi.fn().mockRejectedValue({ code: 2 });
  await expect(
    collectBallotWitnesses({ signTx, cip103: { signTxs } }, bodies),
  ).resolves.toEqual([{ outcome: 'declined' }, { outcome: 'declined' }]);
  expect(signTx).not.toHaveBeenCalled();
});
