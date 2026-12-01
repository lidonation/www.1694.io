import React from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import UpdateProfileStep2 from '@/components/organisms/UpdateProfileStep2';
import { useClaimProof } from '@/hooks/useClaimProof';
import { usePostNewDrepMutation } from '@/hooks/usePostNewDRepMutation';
import { useWallet } from '@/context/globalContext';

const alerts = vi.hoisted(() => ({
  error: vi.fn(),
  success: vi.fn(),
  saved: vi.fn(),
}));
const invalidateQueries = vi.hoisted(() => vi.fn());
vi.mock('@/hooks/useClaimProof', () => ({ useClaimProof: vi.fn() }));
vi.mock('@/hooks/usePostNewDRepMutation', () => ({
  usePostNewDrepMutation: vi.fn(),
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: vi.fn(),
  useModals: () => ({ openModal: vi.fn() }),
  ModalType: {},
}));
vi.mock('@/context/globalNotificationContext', () => ({
  useGlobalNotifications: () => ({
    addErrorAlert: alerts.error,
    addSuccessAlert: alerts.success,
    addChangesSavedAlert: alerts.saved,
  }),
}));
vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries }),
}));
vi.mock('@/lib', () => ({
  convertDrepPhraseToCIP105: (value: string) => `cip105:${value}`,
  convertString: (value: string) => value,
}));
vi.mock('@/components/molecules/WalletConnectButton', () => ({
  default: () => null,
}));
vi.mock('@/components/atoms/CopyToClipboard', () => ({
  default: () => null,
}));
vi.mock('@/components/atoms/ProfileSubmitArea', () => ({
  default: ({ preNavigationCheck }: { preNavigationCheck: () => unknown }) => (
    <button type="button" onClick={preNavigationCheck}>
      Next
    </button>
  ),
}));

const proof = {
  challengeId: '00000000-0000-4000-8000-000000000000',
  kind: 'message',
  key: 'a401',
  signature: '8458',
};
const getProof = vi.fn();
const save = vi.fn();
const signedIn = (isCurrentOwnerOfDRepToClaim = false) =>
  vi.mocked(useWallet).mockReturnValue({
    user: {
      dRepClaimInfo: {
        dRepIDToClaimBech32: 'drep1claim',
        isCurrentOwnerOfDRepToClaim,
      },
      dRepProfilesClaimed: [],
    },
    wallet: { isConnected: true },
    setUserInfo: vi.fn(),
  } as never);

beforeEach(() => {
  vi.clearAllMocks();
  getProof.mockResolvedValue(proof);
  save.mockResolvedValue({ insertedDrep: { raw: [{ id: 1 }] } });
  vi.mocked(useClaimProof).mockReturnValue(getProof);
  vi.mocked(usePostNewDrepMutation).mockReturnValue({
    mutateAsync: save,
  } as never);
  signedIn();
});

it('claims a DRep the wallet does not control with an offline proof, once', async () => {
  render(<UpdateProfileStep2 />);
  fireEvent.click(screen.getByText('Next'));
  await waitFor(() =>
    expect(save).toHaveBeenCalledWith({
      claim: { drep_bech32: 'cip105:drep1claim', claimProof: proof },
    }),
  );
  expect(getProof).toHaveBeenCalledWith('cip105:drep1claim', true);
  await waitFor(() =>
    expect(invalidateQueries).toHaveBeenCalledWith({
      queryKey: ['getVoterClaimedProfilesKey'],
    }),
  );
  fireEvent.click(screen.getByText('Next'));
  await waitFor(() => expect(alerts.success).toHaveBeenCalledTimes(1));
  expect(save).toHaveBeenCalledTimes(1);
});

it('does not ask the current owner for a second proof', async () => {
  signedIn(true);
  render(<UpdateProfileStep2 />);
  fireEvent.click(screen.getByText('Next'));
  await waitFor(() => expect(getProof).not.toHaveBeenCalled());
  expect(save).not.toHaveBeenCalled();
});

it.each([
  [
    'a rejected proof',
    [
      'The signature does not match the drep you are trying to claim',
      false,
      20000,
    ],
  ],
  ['a rejected claim', ['An error occurred while creating your profile']],
])('shows the matching error for %s', async (variant, alert) => {
  if (variant === 'a rejected proof') getProof.mockRejectedValue(new Error());
  else save.mockRejectedValue(new Error());
  render(<UpdateProfileStep2 />);
  fireEvent.click(screen.getByText('Next'));
  await waitFor(() => expect(alerts.error).toHaveBeenCalledWith(...alert));
  if (variant === 'a rejected proof') expect(save).not.toHaveBeenCalled();
  expect(alerts.success).not.toHaveBeenCalled();
});

it('shows the server reason when the challenge has expired', async () => {
  getProof.mockRejectedValue({
    isAxiosError: true,
    response: {
      status: 400,
      data: { message: 'The claim challenge has expired or is unavailable' },
    },
  });
  render(<UpdateProfileStep2 />);
  fireEvent.click(screen.getByText('Next'));
  await waitFor(() =>
    expect(alerts.error).toHaveBeenCalledWith(
      'The claim challenge has expired or is unavailable',
      false,
      20000,
    ),
  );
  expect(save).not.toHaveBeenCalled();
});
