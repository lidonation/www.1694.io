import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import ProfileSubmitArea from '@/components/atoms/ProfileSubmitArea';
import { ProfileWorkflowStepKey } from '@/lib/enums';

const s = vi.hoisted(() => ({
  path: '/en/dreps/workflow/profile/update/step4',
  push: vi.fn(),
  setUserInfo: vi.fn(),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => s.path,
  useRouter: () => ({ push: s.push }),
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({
    wallet: { isConnected: true },
    // Nothing keeps this in step with the URL any more.
    user: {
      dRepClaimProgress: { currentRegistrationStep: 0 },
      dRepClaimInfo: { isFetchingMetadataForClaim: false },
    },
    setUserInfo: s.setUserInfo,
  }),
}));
beforeEach(() => vi.clearAllMocks());

test('Next on Review submits and stays on Review', () => {
  render(
    <form onSubmit={(event) => event.preventDefault()}>
      <ProfileSubmitArea isUpdate />
    </form>,
  );
  fireEvent.click(screen.getByText('Next'));
  expect(s.push).not.toHaveBeenCalled();
  expect(s.setUserInfo).toHaveBeenCalledWith({
    dRepClaimProgress: { [ProfileWorkflowStepKey.REVIEW]: 'success' },
  });
});

test('Next after proof returns to Edit and marks proof done', () => {
  s.path = '/en/dreps/workflow/profile/update/step2';
  render(
    <form onSubmit={(event) => event.preventDefault()}>
      <ProfileSubmitArea isUpdate />
    </form>,
  );
  fireEvent.click(screen.getByText('Next'));
  expect(s.setUserInfo).toHaveBeenCalledWith({
    dRepClaimProgress: {
      [ProfileWorkflowStepKey.SIGNATURES]: 'success',
      currentRegistrationStep: 1,
    },
  });
  expect(s.push).toHaveBeenCalledWith('/dreps/workflow/profile/update/step1');
});
