import { beforeEach, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useClaimProof } from '@/hooks/useClaimProof';
import { useWallet } from '@/context/globalContext';
import { getClaimChallenge } from '@/services/requests/claimProof';
import { verifyWitnessSet } from '@/services/requests/verifyWitnessSet';
import { AuthMethod } from '../../../types/auth';

vi.mock('@/context/globalContext', () => ({ useWallet: vi.fn() }));
vi.mock('@/services/requests/claimProof', () => ({
  getClaimChallenge: vi.fn(),
}));
vi.mock('@/services/requests/verifyWitnessSet', () => ({
  verifyWitnessSet: vi.fn(),
}));

const challenge = {
  challengeId: '00000000-0000-4000-8000-000000000000',
  drepId: 'drep1claim',
  message: `1694.io claim:${'a'.repeat(64)}`,
  auxiliaryData: 'a1',
  expiresAt: '2026-12-01T00:05:00.000Z',
};
const signMessage = vi.fn();
const wallet = (activeWallet: AuthMethod) =>
  vi.mocked(useWallet).mockReturnValue({
    activeWallet,
    wallet: { dRepId: 'drep-key-hex' },
    signMessage,
  } as never);
const proofFor = (offline = false) =>
  renderHook(() => useClaimProof()).result.current('drep1claim', offline);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getClaimChallenge).mockResolvedValue(challenge);
  vi.mocked(verifyWitnessSet).mockResolvedValue({ publicKeyMatch: true });
  signMessage.mockResolvedValue({ key: 'a401', signature: '8458' });
});

it('signs the fresh server challenge with the hot wallet DRep key', async () => {
  wallet(AuthMethod.HOT_WALLET);
  const proof = await proofFor();
  expect(getClaimChallenge).toHaveBeenCalledWith('drep1claim');
  expect(signMessage).toHaveBeenCalledWith(
    challenge.message,
    'drep-key-hex',
    true,
    false,
    [{ type: 'drep', value: 'drep1claim' }],
  );
  expect(proof).toEqual({
    challengeId: challenge.challengeId,
    kind: 'message',
    key: 'a401',
    signature: '8458',
  });
  expect(verifyWitnessSet).toHaveBeenCalledWith({
    drepId: 'drep1claim',
    proof,
  });
});

it.each([
  ['a CardanoSigner session', AuthMethod.CARDANO_SIGNER, false],
  ['an offline claim from a hot wallet', AuthMethod.HOT_WALLET, true],
])(
  'offers only the offline file for %s and requires the claimed DRep key',
  async (_case, method, offline) => {
    wallet(method);
    await proofFor(offline);
    expect(signMessage).toHaveBeenCalledWith(
      challenge.message,
      'drep-key-hex',
      false,
      true,
      [{ type: 'drep', value: 'drep1claim' }],
    );
  },
);

it('refuses a proof the server does not match to the DRep', async () => {
  wallet(AuthMethod.HOT_WALLET);
  vi.mocked(verifyWitnessSet).mockResolvedValue({ publicKeyMatch: false });
  await expect(proofFor()).rejects.toThrow(/does not match/);
});

it('refuses an empty signature result', async () => {
  wallet(AuthMethod.HOT_WALLET);
  signMessage.mockResolvedValue(undefined);
  await expect(proofFor()).rejects.toThrow(/No claim signature/);
  expect(verifyWitnessSet).not.toHaveBeenCalled();
});
