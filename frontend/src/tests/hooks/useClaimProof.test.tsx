import { renderHook } from '@testing-library/react';
import { useClaimProof } from '@/hooks/useClaimProof';
import { useWallet } from '@/context/globalContext';
import { getClaimChallenge } from '@/services/requests/claimProof';
import { verifyWitnessSet } from '@/services/requests/verifyWitnessSet';
import { AuthMethod } from '../../../types/auth';
jest.mock('@/context/globalContext', () => ({ useWallet: jest.fn() }));
jest.mock('@/services/requests/claimProof', () => ({
  getClaimChallenge: jest.fn(),
}));
jest.mock('@/services/requests/verifyWitnessSet', () => ({
  verifyWitnessSet: jest.fn(),
}));
const challenge = {
  challengeId: 'id',
  drepId: 'drep',
  auxiliaryData: 'aux',
  message: 'fresh-message',
};
const signMessage = jest.fn();
const signTransaction = jest.fn();
beforeEach(() => {
  jest.clearAllMocks();
  (getClaimChallenge as jest.Mock).mockResolvedValue(challenge);
  (verifyWitnessSet as jest.Mock).mockResolvedValue({ publicKeyMatch: true });
  signMessage.mockResolvedValue({ key: 'key', signature: 'sig' });
  signTransaction.mockResolvedValue({
    vkey: 'key',
    signature: 'sig',
    body: 'body',
  });
  (useWallet as jest.Mock).mockReturnValue({
    activeWallet: AuthMethod.LOGIN_FILE,
    wallet: { dRepId: 'hash' },
    signMessage,
    loginHardwareWalletTransaction: signTransaction,
  });
});
it('sends the body and witness together with the fresh challenge for file signing', async () => {
  const { result } = renderHook(() => useClaimProof());
  const proof = await result.current('drep');
  expect(getClaimChallenge).toHaveBeenCalledWith('drep');
  expect(signTransaction).toHaveBeenCalledWith(
    expect.objectContaining({
      claimAuxiliaryData: 'aux',
      claimDrepId: 'drep',
      autoLogin: false,
    }),
  );
  expect(proof).toEqual({
    challengeId: 'id',
    kind: 'transaction',
    key: 'key',
    signature: 'sig',
    body: 'body',
  });
  expect(verifyWitnessSet).toHaveBeenCalledWith({ drepId: 'drep', proof });
});
it('uses a fresh message for a hot wallet', async () => {
  (useWallet as jest.Mock).mockReturnValue({
    activeWallet: AuthMethod.HOT_WALLET,
    wallet: { dRepId: 'hash' },
    signMessage,
  });
  const { result } = renderHook(() => useClaimProof());
  expect(await result.current('drep')).toEqual({
    challengeId: 'id',
    kind: 'message',
    key: 'key',
    signature: 'sig',
  });
  expect(signMessage).toHaveBeenCalledWith(
    'fresh-message',
    'hash',
    true,
    false,
  );
});
it.each(['declined', 'mismatch', 'service failure', 'missing body'])(
  'does not return a proof on %s',
  async (variant) => {
    if (variant === 'declined')
      signTransaction.mockRejectedValue(new Error('Declined'));
    if (variant === 'mismatch')
      (verifyWitnessSet as jest.Mock).mockResolvedValue({
        publicKeyMatch: false,
      });
    if (variant === 'service failure')
      (verifyWitnessSet as jest.Mock).mockRejectedValue(
        new Error('Unavailable'),
      );
    if (variant === 'missing body')
      signTransaction.mockResolvedValue({ vkey: 'key', signature: 'sig' });
    const { result } = renderHook(() => useClaimProof());
    await expect(result.current('drep')).rejects.toThrow();
  },
);
