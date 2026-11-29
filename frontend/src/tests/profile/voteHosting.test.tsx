import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import SubmitMetadataModal from '@/components/atoms/SubmitMetadataModal';
const s = vi.hoisted(() => ({
  build: vi.fn(async () => 'vote-cert'),
  sign: vi.fn(async () => ({ resultHash: 'vote-hash' })),
  validate: vi.fn(async () => ({ valid: true })),
  replace: vi.fn(),
}));
vi.mock('@/services/requests/postMetadata', () => ({
  postMetadata: s.validate,
}));
vi.mock('@/services/requests/getRelatedPaymentAddrFromStakeAddr', () => ({
  getRelatedPaymentAddrFromStakeAddr: async () => ['addr_test1fixture'],
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: s.replace }),
}));
vi.mock('next-intl', () => ({
  useLocale: () => 'en',
  useTranslations: () => (key: string) => key,
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({
    activeWallet: 'hot_wallet',
    user: { dRepClaimInfo: {}, dRepProfilesClaimed: [] },
    wallet: {},
    buildVote: s.build,
    signAndSubmitTransaction: s.sign,
  }),
}));
vi.mock('@/context/globalNotificationContext', () => ({
  useGlobalNotifications: () => ({
    addErrorAlert: vi.fn(),
    addSuccessAlert: vi.fn(),
  }),
}));
vi.mock('@/components/atoms/modal/ModalWrapper', () => ({
  ModalWrapper: ({ children }) => <div>{children}</div>,
}));

test('vote rationales still render their hosting modal and submit the original vote anchor', async () => {
  const done = vi.fn();
  render(
    <SubmitMetadataModal
      metadataType="voteUpdate"
      data={{
        jsonld: { body: { comment: 'Because' } },
        jsonHash: 'rationale-hash',
      }}
      extraData={
        {
          voteUpdate: {
            vote: 'Yes',
            voteTxHash: 'action-hash',
            voteTxIndex: 2,
            voterId: 'drep1fixture',
            isOwner: true,
          },
        } as never
      }
      onClose={vi.fn()}
      onSuccessfulSubmit={done}
    />,
  );
  fireEvent.change(screen.getByPlaceholderText('Metadata URL'), {
    target: { value: 'https://public.test/vote' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
  await waitFor(() => expect(done).toHaveBeenCalledWith('vote-hash'));
  expect(s.validate).toHaveBeenCalledWith({
    hash: 'rationale-hash',
    url: 'https://public.test/vote',
  });
  expect(s.build).toHaveBeenCalledWith(
    'Yes',
    'action-hash',
    2,
    'drep1fixture',
    'https://public.test/vote',
    'rationale-hash',
  );
});
test('profile entry navigates to its own hosting page instead of opening the vote modal', async () => {
  render(
    <SubmitMetadataModal
      metadataType="drepUpdate"
      drepId="drep1fixture"
      onClose={vi.fn()}
      onSuccessfulSubmit={vi.fn()}
    />,
  );
  await waitFor(() =>
    expect(s.replace).toHaveBeenCalledWith(
      '/en/dreps/workflow/profile/update/hosting',
    ),
  );
  expect(screen.queryByRole('tab')).toBeNull();
});
