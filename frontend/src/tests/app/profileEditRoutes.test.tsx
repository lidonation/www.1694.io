import { screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { renderUi } from '../components/ui/helpers';
import SetupProgressBar, { STEPS } from '@/components/atoms/SetupProgressBar';
import LegacyLinks from '@/app/[locale]/dreps/workflow/profile/update/step3/page';
import ProofPage from '@/app/[locale]/dreps/workflow/profile/update/step2/page';
vi.mock('next-intl', async (original) => ({
  ...(await original<typeof import('next-intl')>()),
  useLocale: () => 'de',
}));
const s = vi.hoisted(() => ({
  redirect: vi.fn(),
  replace: vi.fn(),
  state: 'owner-claimed',
  path: '/de/dreps/workflow/profile/update/step1',
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  redirect: s.redirect,
  usePathname: () => s.path,
  useRouter: () => ({ replace: s.replace }),
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({
    currentLocale: 'de',
    user: { dRepClaimInfo: { dRepIDToClaimBech32: 'selected' } },
  }),
}));
vi.mock('@/hooks/useProfileOwnership', () => ({
  useProfileOwnership: () => ({ state: s.state }),
}));
vi.mock('@/components/organisms/UpdateProfileStep2', () => ({
  default: () => <p>Existing ownership proof</p>,
}));
beforeEach(() => {
  s.state = 'owner-claimed';
  vi.clearAllMocks();
});
test('the old links URL goes to Edit at the links focus target in the active locale', async () => {
  await LegacyLinks({ params: Promise.resolve({ locale: 'de' }) });
  expect(s.redirect).toHaveBeenCalledWith(
    '/de/dreps/workflow/profile/update/step1#profile-links',
  );
});
test('proof is not shown when already claimed', async () => {
  renderUi(<ProofPage />);
  await waitFor(() =>
    expect(s.replace).toHaveBeenCalledWith(
      '/de/dreps/workflow/profile/update/step1',
    ),
  );
  expect(
    screen.queryByText('Existing ownership proof'),
  ).not.toBeInTheDocument();
});
test('unclaimed owners reuse the existing proof, not a numbered third step', () => {
  s.state = 'owner-unclaimed';
  renderUi(<ProofPage />);
  expect(screen.getByText('Existing ownership proof')).toBeVisible();
  expect(s.replace).not.toHaveBeenCalled();
});
test('progress has exactly Edit and Review and publish, never a navigation bypass', () => {
  renderUi(<SetupProgressBar />);
  expect(STEPS.map((step) => step.label)).toEqual([
    'Edit',
    'Review and publish',
  ]);
  expect(screen.getAllByRole('listitem')).toHaveLength(2);
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
});

test('hosting stays in Review and publish rather than returning progress to Edit', () => {
  s.path = '/en/dreps/workflow/profile/update/hosting';
  renderUi(<SetupProgressBar />);
  expect(screen.getAllByRole('listitem')[1]).toHaveAttribute(
    'aria-current',
    'step',
  );
  expect(screen.getAllByRole('listitem')[0]).not.toHaveAttribute(
    'aria-current',
  );
});
