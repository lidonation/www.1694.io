import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import UpdateProfileStep2 from '@/components/organisms/UpdateProfileStep2';
import { useClaimProof } from '@/hooks/useClaimProof';
import { usePostNewDrepMutation } from '@/hooks/usePostNewDRepMutation';
import { useWallet } from '@/context/globalContext';
const mockError = jest.fn();
const mockSuccess = jest.fn();
jest.mock('@/hooks/useClaimProof', () => ({ useClaimProof: jest.fn() }));
jest.mock('@/hooks/usePostNewDRepMutation', () => ({
  usePostNewDrepMutation: jest.fn(),
}));
jest.mock('@/context/globalContext', () => ({
  useWallet: jest.fn(),
  useModals: () => ({ openModal: jest.fn() }),
}));
jest.mock('@/context/globalNotificationContext', () => ({
  useGlobalNotifications: () => ({
    addErrorAlert: mockError,
    addSuccessAlert: mockSuccess,
    addChangesSavedAlert: jest.fn(),
  }),
}));
jest.mock('react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: jest.fn() }),
}));
jest.mock('@/lib', () => ({
  convertDrepPhraseToCIP105: (value) => value,
  convertString: (value) => value,
}));
jest.mock(
  '@/components/molecules/WalletConnectButton',
  () =>
    function MockWalletConnectButton() {
      return null;
    },
);
jest.mock(
  '@/components/atoms/CopyToClipboard',
  () =>
    function MockCopyToClipboard() {
      return null;
    },
);
jest.mock(
  '@/components/atoms/ProfileSubmitArea',
  () =>
    function MockProfileSubmitArea({ preNavigationCheck }) {
      return (
        <button type="button" onClick={preNavigationCheck}>
          Next
        </button>
      );
    },
);
const proof = {
  challengeId: 'fresh',
  kind: 'transaction',
  key: 'key',
  signature: 'sig',
  body: 'body',
};
afterEach(() => jest.restoreAllMocks());
const getProof = jest.fn();
const save = jest.fn();
beforeEach(() => {
  jest.clearAllMocks();
  getProof.mockResolvedValue(proof);
  save.mockResolvedValue({ insertedDrep: { raw: [{ id: 1 }] } });
  (useClaimProof as jest.Mock).mockReturnValue(getProof);
  (usePostNewDrepMutation as jest.Mock).mockReturnValue({ mutateAsync: save });
  (useWallet as jest.Mock).mockReturnValue({
    user: {
      dRepClaimInfo: { dRepIDToClaimBech32: 'drep' },
      dRepProfilesClaimed: [],
    },
    wallet: {
      isConnected: true,
      stakeKeyBech32: 'stake',
      dRepIdBech32: 'drep',
    },
    setUserInfo: jest.fn(),
  });
});
it('sends the signed body and fresh proof when creating a claim, without replacing the session', async () => {
  render(<UpdateProfileStep2 />);
  fireEvent.click(screen.getByText('Next'));
  await waitFor(() =>
    expect(save).toHaveBeenCalledWith({
      drep: expect.objectContaining({
        claimProof: proof,
        stake_addr: 'stake',
        drep_bech32: 'drep',
      }),
    }),
  );
  expect(getProof).toHaveBeenCalledWith('drep', true);
  fireEvent.click(screen.getByText('Next'));
  await waitFor(() => expect(mockSuccess).toHaveBeenCalledTimes(1));
});
it.each([
  [
    'verification rejected',
    [
      'The signature does not match the drep you are trying to claim',
      false,
      20000,
    ],
  ],
  ['save rejected', ['An error occurred while creating your profile']],
])('shows the matching error on %s', async (variant, alert) => {
  if (variant === 'verification rejected')
    getProof.mockRejectedValue(new Error());
  else save.mockRejectedValue(new Error());
  const log = jest.spyOn(console, 'log');
  render(<UpdateProfileStep2 />);
  fireEvent.click(screen.getByText('Next'));
  await waitFor(() => expect(mockError).toHaveBeenCalledWith(...alert));
  if (variant === 'verification rejected') expect(save).not.toHaveBeenCalled();
  expect(mockSuccess).not.toHaveBeenCalled();
  expect(log).not.toHaveBeenCalled();
});
