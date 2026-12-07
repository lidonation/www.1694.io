import { expect, it, vi } from 'vitest';
import {
  donationLovelace,
  prepareVotingFees,
  signVotingFees,
} from './votingCenterFees';

const draft = {
  txHash: 'ab'.repeat(32),
  unsignedTx: 'abcd',
  feeLovelace: '190000',
  mode: 'sponsored' as const,
};
const wallet = () => ({
  getUtxos: vi.fn().mockResolvedValue(['aa']),
  getChangeAddress: vi.fn().mockResolvedValue('bb'),
  signTx: vi.fn().mockResolvedValue('cc'),
});

it('parses donations without floating-point rounding', () => {
  expect(donationLovelace('2')).toBe('2000000');
  expect(donationLovelace('2.000001')).toBe('2000001');
  for (const value of ['1.999999', '2.0000001', '2e3', '', '0'])
    expect(() => donationLovelace(value)).toThrow('donation_below_minimum');
});

it('offers self-pay without fetching inputs or signing on sponsorship refusal', async () => {
  const w = wallet();
  const prepare = vi.fn().mockRejectedValue({
    response: { data: { code: 'sponsorship_limit_reached' } },
  });
  expect(await prepareVotingFees(w, { mode: 'sponsored' }, prepare)).toEqual({
    status: 'offer-self-pay',
    code: 'sponsorship_limit_reached',
  });
  expect(w.getUtxos).not.toHaveBeenCalled();
  expect(w.signTx).not.toHaveBeenCalled();
  await prepareVotingFees(
    w,
    { mode: 'self-pay', donationAda: '2' },
    prepare.mockResolvedValue({ ...draft, mode: 'self-pay' }),
  );
  expect(prepare).toHaveBeenLastCalledWith({
    mode: 'self-pay',
    donationLovelace: '2000000',
    wallet: { utxos: ['aa'], changeAddress: 'bb' },
  });
});

it('returns a declined signature to review unchanged and never submits', async () => {
  const w = wallet();
  const submit = vi.fn();
  w.signTx.mockRejectedValue({ code: 2 });
  expect(await signVotingFees(w, draft, submit)).toEqual({
    status: 'declined',
  });
  expect(w.signTx).toHaveBeenCalledWith(draft.unsignedTx, true);
  expect(submit).not.toHaveBeenCalled();
});

it('tracks the draft hash if the response to submission is lost', async () => {
  const w = wallet();
  const submit = vi.fn().mockRejectedValue(new Error('timeout'));
  expect(await signVotingFees(w, draft, submit)).toEqual({
    status: 'pending',
    hash: draft.txHash,
  });
  expect(submit).toHaveBeenCalledOnce();
});

it('sends no more wallet inputs than the fee service accepts', async () => {
  const w = wallet();
  w.getUtxos.mockResolvedValue(
    Array.from({ length: 150 }, (_, i) => i.toString(16).padStart(2, '0')),
  );
  const prepare = vi.fn().mockResolvedValue({ ...draft, mode: 'self-pay' });
  await prepareVotingFees(w, { mode: 'self-pay' }, prepare);
  expect(prepare.mock.calls[0][0].wallet.utxos).toHaveLength(100);
});

it('lets the user retry the same draft when the provider refused it before sending', async () => {
  const w = wallet();
  const submit = vi.fn().mockRejectedValue({
    isAxiosError: true,
    response: { status: 503, data: { code: 'submission_unavailable' } },
  });
  expect(await signVotingFees(w, draft, submit)).toEqual({
    status: 'retry',
    hash: draft.txHash,
  });
});
