import { useState } from 'react';
import Link from 'next/link';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import messages from '../../../messages/en.json';
import { UnsavedChangesProvider } from '@/components/providers/UnsavedChangesProvider';
import { useProfileUnsavedChanges } from '@/hooks/useProfileUnsavedChanges';
import { useStartProfileEdit } from '@/hooks/useStartProfileEdit';

const state = vi.hoisted(() => ({ initialize: vi.fn() }));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({ currentLocale: 'en', setUserInfo: state.initialize }),
}));
vi.mock('@/hooks/useAccountDraftKey', () => ({
  useAccountDraftKey: () => (key: string) => `handoff:${key}`,
}));
const router = {
  bfcacheId: 'test',
  push: vi.fn(),
  replace: vi.fn(),
  back: vi.fn(),
  forward: vi.fn(),
  refresh: vi.fn(),
  prefetch: vi.fn(),
};
function Editor() {
  const [profile, setProfile] = useState('A');
  state.initialize.mockImplementation(() => setProfile('B'));
  const events = useProfileUnsavedChanges(true, profile);
  const start = useStartProfileEdit('B');
  return (
    <div {...events}>
      <output>{profile}</output>
      <form key={profile}>
        <input aria-label="Profile name" defaultValue={profile} />
      </form>
      <Link
        href="/en/dreps/workflow/profile/update/step1"
        data-profile-edit
        onClick={start}
      >
        Edit B
      </Link>
    </div>
  );
}
function mount() {
  return render(
    <AppRouterContext.Provider value={router}>
      <NextIntlClientProvider locale="en" messages={messages}>
        <UnsavedChangesProvider>
          <Editor />
        </UnsavedChangesProvider>
      </NextIntlClientProvider>
    </AppRouterContext.Provider>,
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  history.replaceState({}, '', '/en/dreps/workflow/profile/update/step1');
});
test('same-URL handoff keeps A and all unsaved input until explicit consent; Leave initializes B once', async () => {
  mount();
  const field = screen.getByLabelText('Profile name');
  field.focus();
  fireEvent.change(field, { target: { value: 'Unpublished A' } });
  fireEvent.click(screen.getByText('Edit B'));
  expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Edit B'));
  expect(state.initialize).not.toHaveBeenCalled();
  expect(router.push).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Keep editing'));
  await waitFor(() => expect(field).toHaveFocus());
  expect(field).toHaveValue('Unpublished A');
  expect(screen.getByRole('status')).toHaveTextContent('A');
  expect(localStorage.getItem('handoff:isUpdating')).toBeNull();
  fireEvent.click(screen.getByText('Edit B'));
  fireEvent.click(await screen.findByText('Leave without saving'));
  expect(state.initialize).toHaveBeenCalledExactlyOnceWith({
    dRepClaimInfo: { dRepIDToClaimBech32: 'B' },
  });
  expect(router.push).toHaveBeenCalledExactlyOnceWith(
    '/en/dreps/workflow/profile/update/step1',
  );
  expect(screen.getByLabelText('Profile name')).toHaveValue('B');
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
});
test('clean handoff initializes and navigates once without confirmation', () => {
  mount();
  fireEvent.click(screen.getByText('Edit B'));
  expect(state.initialize).toHaveBeenCalledOnce();
  expect(router.push).toHaveBeenCalledOnce();
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
});
