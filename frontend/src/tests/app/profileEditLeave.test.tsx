import 'fake-indexeddb/auto';
import Link from 'next/link';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { renderUi } from '../components/ui/helpers';
import { UnsavedChangesProvider } from '@/components/providers/UnsavedChangesProvider';
import UpdateProfile from '@/components/organisms/UpdateProfile';
import { setDraftOwner } from '@/lib/accountDrafts';
const router = {
  push: vi.fn(),
  replace: vi.fn(),
  back: vi.fn(),
  forward: vi.fn(),
  refresh: vi.fn(),
  prefetch: vi.fn(),
  bfcacheId: 'profile-test',
};
const s = vi.hoisted(() => ({ seed: 0 }));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({
    currentLocale: 'en',
    user: {
      dRepClaimInfo: {
        dRepIDToClaimBech32: `profile-leave-${s.seed}`,
        dRepToBeClaimedJsonLd: { body: { givenName: 'Published' } },
        hasLoadedClaimMetadata: true,
      },
    },
  }),
}));
vi.mock('@/lib/profileLimits', async (original) => ({
  ...(await original<typeof import('@/lib/profileLimits')>()),
  getProfileLimits: async () => ({
    ...(await import('../../../../backend/src/common/profile-limits'))
      .PROFILE_LIMITS,
  }),
}));
beforeEach(() => {
  s.seed++;
  vi.clearAllMocks();
  setDraftOwner('stake-profile-leave', 0);
  history.replaceState({}, '', '/en/dreps/workflow/profile/update/step1');
});
const mount = () =>
  renderUi(
    <AppRouterContext.Provider value={router}>
      <UnsavedChangesProvider>
        <Link href="/en/learn">Shell link</Link>
        <UpdateProfile />
      </UnsavedChangesProvider>
    </AppRouterContext.Provider>,
  );
const unload = () => {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};
test('clean fields do not warn; dirty fields protect links, Cancel and tab close; saving clears the guard', async () => {
  mount();
  const field = await screen.findByLabelText('Name (required)');
  expect(unload()).toBe(false);
  fireEvent.change(field, { target: { value: 'Changed' } });
  expect(unload()).toBe(true);
  fireEvent.click(screen.getByRole('link', { name: 'Shell link' }));
  expect(await screen.findByRole('alertdialog')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(await screen.findByRole('alertdialog')).toBeVisible();
  expect(router.push).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
  await waitFor(() =>
    expect(
      screen.getByRole('status', { name: 'Draft status' }),
    ).toHaveTextContent('Saved at'),
  );
  expect(unload()).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(router.push).toHaveBeenCalledWith(
    `/en/dreps/profile-leave-${s.seed}`,
    undefined,
  );
});
test('Leave continues the requested destination exactly once without deleting the saved snapshot', async () => {
  mount();
  const field = await screen.findByLabelText('Name (required)');
  fireEvent.change(field, { target: { value: 'Saved snapshot' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
  await waitFor(() =>
    expect(
      screen.getByRole('status', { name: 'Draft status' }),
    ).toHaveTextContent('Saved at'),
  );
  fireEvent.change(field, { target: { value: 'Unsaved newer text' } });
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Leave without saving' }),
  );
  expect(router.push).toHaveBeenCalledTimes(1);
  const { loadProfileDraft } = await import('@/lib/profileDraft');
  expect(
    (
      await loadProfileDraft({
        stakeAddress: 'stake-profile-leave',
        network: 0,
        drepId: `profile-leave-${s.seed}`,
      })
    )?.values.givenName,
  ).toBe('Saved snapshot');
});
