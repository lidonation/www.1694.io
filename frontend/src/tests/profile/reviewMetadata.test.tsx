import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import UpdateProfileStep4 from '@/components/organisms/UpdateProfileStep4';
const s = vi.hoisted(() => ({
  document: null as unknown,
  source: { body: { givenName: 'Old published' } },
  progress: vi.fn(),
  push: vi.fn(),
  draft: { values: { givenName: 'New draft' } } as unknown,
}));
vi.mock('@/hooks/useProfileDraft', () => ({
  useProfileDraft: () => ({
    draft: s.draft,
    retire: vi.fn(),
  }),
  useProfileDraftDocument: () => s.document,
}));
vi.mock('@/hooks/useUnsavedChanges', () => ({
  useMarkWorkSaved: () => vi.fn(),
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({
    user: { dRepClaimInfo: { dRepToBeClaimedJsonLd: s.source } },
    setUserInfo: s.progress,
  }),
}));
vi.mock('@/context/globalNotificationContext', () => ({
  useGlobalNotifications: () => ({ addSuccessAlert: vi.fn() }),
}));
vi.mock('@/lib/profileLimits', async (original) => ({
  ...(await original<typeof import('@/lib/profileLimits')>()),
  getProfileLimits: async () => ({
    ...(await import('../../../../backend/src/common/profile-limits'))
      .PROFILE_LIMITS,
  }),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useRouter: () => ({ push: s.push }),
}));
vi.mock('@/components/atoms/MetadataViewer', () => ({
  default: ({ metadata, metadataError }) => (
    <div>
      <output>{JSON.stringify(metadata)}</output>
      {metadataError && <p role="alert">{metadataError}</p>}
    </div>
  ),
}));
vi.mock('@/components/atoms/ProfileSubmitArea', () => ({
  default: () => <button type="submit">Continue to publishing</button>,
}));
vi.mock('@/components/atoms/SubmitMetadataModal', () => ({
  default: () => <div>Publish opened</div>,
}));

test('Review never falls back to published data while a draft builds; invalid draft blocks publish, valid draft uses latest full values', async () => {
  s.document = null;
  const { rerender } = render(<UpdateProfileStep4 />);
  expect(screen.queryByText(/Old published/)).toBeNull();
  fireEvent.click(
    screen.getByRole('button', { name: 'Continue to publishing' }),
  );
  expect(screen.queryByText('Publish opened')).toBeNull();
  s.document = { body: { givenName: 4 } };
  rerender(<UpdateProfileStep4 />);
  expect(await screen.findByRole('alert')).toHaveTextContent('body.givenName');
  fireEvent.click(
    screen.getByRole('button', { name: 'Continue to publishing' }),
  );
  expect(screen.queryByText('Publish opened')).toBeNull();
  s.document = {
    body: { givenName: 'New draft', nested: { a: [null, true] } },
  };
  rerender(<UpdateProfileStep4 />);
  await waitFor(() =>
    expect(screen.getByRole('status')).toHaveTextContent('New draft'),
  );
  fireEvent.click(
    screen.getByRole('button', { name: 'Continue to publishing' }),
  );
  expect(await screen.findByText('Publish opened')).toBeVisible();
});

test('Review without a draft does not apply draft-only checks to the signed published document', async () => {
  s.draft = null;
  s.source = {
    body: { givenName: 'Old published' },
    authors: [{ witness: { signature: 'abc' } }],
  } as typeof s.source;
  render(<UpdateProfileStep4 />);
  await waitFor(() =>
    expect(screen.getByRole('status')).toHaveTextContent('Old published'),
  );
  expect(screen.queryByRole('alert')).toBeNull();
  fireEvent.click(
    screen.getByRole('button', { name: 'Continue to publishing' }),
  );
  await waitFor(() =>
    expect(s.push).toHaveBeenCalledWith('/dreps/workflow/profile/success'),
  );
});

test('an invalid draft document resets Review progress to pending', async () => {
  s.draft = { values: { givenName: 'New draft' } };
  s.document = { body: { givenName: 4 } };
  s.progress.mockClear();
  render(<UpdateProfileStep4 />);
  expect(await screen.findByRole('alert')).toHaveTextContent('body.givenName');
  expect(s.progress).toHaveBeenLastCalledWith({
    dRepClaimProgress: { review: 'pending' },
  });
});
