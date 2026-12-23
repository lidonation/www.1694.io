import { encode } from 'cbor2';
import { expect, it, vi } from 'vitest';
import {
  donationLovelace,
  prepareVotingFees,
  surveyFeeFallback,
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

it('sends only the ADA-only inputs the fee service can spend, largest first', async () => {
  const address = new Uint8Array(29).fill(0x61);
  const utxo = (index: number, output: unknown) =>
    Buffer.from(encode([[new Uint8Array(32), index], output])).toString('hex');
  const tokens = (count: number) =>
    new Map([
      [
        new Uint8Array(28),
        new Map(
          Array.from({ length: count }, (_, i) => [
            new Uint8Array(32).fill(i),
            1,
          ]),
        ),
      ],
    ]);
  const oversized = utxo(0, [address, [9_000_000, tokens(100)]]);
  expect(oversized.length).toBeGreaterThan(4096);
  const small = utxo(1, [address, 2_000_000]);
  const large = utxo(
    2,
    new Map<number, unknown>([
      [0, address],
      [1, 5_000_000_000_000],
    ]),
  );
  const w = wallet();
  w.getUtxos.mockResolvedValue([
    oversized,
    ...Array.from({ length: 120 }, (_, i) =>
      utxo(10 + i, [address, [1_500_000, tokens(1)]]),
    ),
    small,
    utxo(3, [address, 8_000_000, new Uint8Array(32)]),
    large,
  ]);
  const prepare = vi.fn().mockResolvedValue({ ...draft, mode: 'self-pay' });
  await prepareVotingFees(w, { mode: 'self-pay' }, prepare);
  expect(prepare.mock.calls[0][0].wallet.utxos).toEqual([large, small]);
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

it.each([
  'not_delegated',
  'always_abstain',
  'always_no_confidence',
  'drep_not_registered',
  'drep_retired',
])(
  'a sponsored survey answer refused with %s says a DRep is needed',
  (code) => {
    expect(surveyFeeFallback({ mode: 'sponsored' }, code)).toBe(
      'sponsorship_needs_drep',
    );
    expect(surveyFeeFallback({ mode: 'self-pay' }, code)).toBeUndefined();
  },
);

it('an unavailable donation keeps the general fee message', () => {
  const choice = { mode: 'self-pay', donationAda: '2' } as const;
  expect(surveyFeeFallback(choice, 'sponsorship_unavailable')).toBe(
    'sponsorship_unavailable',
  );
  expect(surveyFeeFallback(choice, 'chain_unavailable')).toBeUndefined();
});
