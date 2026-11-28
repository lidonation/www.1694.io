import Link from 'next/link';
import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { useRouter } from 'next/navigation';
import messages from '../../../messages/en.json';
import { UnsavedChangesProvider } from '@/components/providers/UnsavedChangesProvider';
import {
  isProfileStep,
  useProfileUnsavedChanges,
} from '@/hooks/useProfileUnsavedChanges';
import { useMarkWorkSaved } from '@/hooks/useUnsavedChanges';
import { setDraftOwner, captureDraftKey } from '@/lib/accountDrafts';
const router = {
  bfcacheId: 'test',
  push: vi.fn(),
  replace: vi.fn(),
  back: vi.fn(),
  forward: vi.fn(),
  refresh: vi.fn(),
  prefetch: vi.fn(),
};
function Profile() {
  const [link, setLink] = useState(false);
  const events = useProfileUnsavedChanges(true, 'drep');
  const markSaved = useMarkWorkSaved();
  const nav = useRouter();
  return (
    <div {...events}>
      <form>
        <input
          name="profileName"
          aria-label="Profile name"
          defaultValue="Saved name"
        />
        {link && <input aria-label="Unnamed reference" defaultValue="" />}
        <button type="button" onClick={() => setLink(!link)}>
          {link ? 'Remove link' : 'Add link'}
        </button>
      </form>
      <button onClick={() => nav.push('/dreps/workflow/profile/update/step2')}>
        Next step
      </button>
      <Link href="/en/learn">Leave profile</Link>
      <button
        onClick={() => {
          markSaved?.();
          nav.push('/en/dreps/workflow/profile/success');
        }}
      >
        Complete submission
      </button>
    </div>
  );
}
function mount() {
  return render(
    <AppRouterContext.Provider value={router}>
      <NextIntlClientProvider locale="en" messages={messages}>
        <UnsavedChangesProvider>
          <Profile />
        </UnsavedChangesProvider>
      </NextIntlClientProvider>
    </AppRouterContext.Provider>,
  );
}
const unload = () =>
  fireEvent(window, new Event('beforeunload', { cancelable: true }));
beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  setDraftOwner('stake', 0);
  history.replaceState(
    {},
    '',
    '/en/dreps/workflow/profile/update/step1?drep=one',
  );
});
test('untouched and reverted profile is clean; changed profile warns on reload and site links', async () => {
  mount();
  expect(unload()).toBe(true);
  const field = screen.getByLabelText('Profile name');
  field.focus();
  fireEvent.change(field, { target: { value: 'New name' } });
  expect(unload()).toBe(false);
  fireEvent.change(field, { target: { value: 'Saved name' } });
  expect(unload()).toBe(true);
  fireEvent.change(field, { target: { value: 'New name' } });
  fireEvent.click(screen.getByText('Leave profile'));
  expect(await screen.findByRole('alertdialog')).toHaveTextContent(
    'Leaving may discard unsaved changes.',
  );
  fireEvent.click(screen.getByText('Keep editing'));
  await waitFor(() => expect(field).toHaveFocus());
});
test('dirty profile allows wizard steps, and completion clears reload guard synchronously', () => {
  mount();
  const field = screen.getByLabelText('Profile name');
  field.focus();
  fireEvent.change(field, { target: { value: 'New name' } });
  const event = new MouseEvent('click', { bubbles: true, cancelable: true });
  screen.getByText('Next step').dispatchEvent(event);
  expect(router.push).toHaveBeenCalledWith(
    '/dreps/workflow/profile/update/step2',
    undefined,
  );
  expect(screen.queryByRole('alertdialog')).toBeNull();
  fireEvent.click(screen.getByText('Complete submission'));
  expect(router.push).toHaveBeenCalledWith(
    '/en/dreps/workflow/profile/success',
    undefined,
  );
  expect(unload()).toBe(true);
});
test.each(['localStorage', 'sessionStorage'] as const)(
  'restored account-scoped profile work in %s warns without fresh typing',
  (store) => {
    window[store].setItem(
      captureDraftKey()('form:update-profile:drep')!,
      JSON.stringify({ profileName: 'Restored profile' }),
    );
    mount();
    expect(unload()).toBe(false);
  },
);

test('unnamed reference controls and add/remove actions are guarded without changing the editor', async () => {
  mount();
  fireEvent.click(screen.getByText('Add link'));
  await waitFor(() => expect(unload()).toBe(false));
  const field = screen.getByLabelText('Unnamed reference');
  field.focus();
  fireEvent.change(field, { target: { value: 'https://example.test' } });
  expect(unload()).toBe(false);
  fireEvent.click(screen.getByText('Remove link'));
  await waitFor(() => expect(unload()).toBe(true));
});

test.each([
  'http://localhost:3000/en/elsewhere/dreps/workflow/profile/update/step2',
  'https://elsewhere.test/en/dreps/workflow/profile/update/step2',
  'http://localhost:3000/de/dreps/workflow/profile/update/step2',
  'http://localhost:3000/en/dreps/workflow/profile/new?drep=two',
])('profile step allowance must not bypass the guard for %s', (href) => {
  const from = new URL(
    'http://localhost:3000/en/dreps/workflow/profile/update/step1?drep=one',
  );
  expect(isProfileStep(new URL(href), from)).toBe(false);
});

test.each([
  '/dreps/workflow/profile/update/step2',
  '/en/dreps/workflow/profile/update/step2',
])('existing wizard navigation remains allowed for %s', (path) => {
  const from = new URL(
    'http://localhost:3000/en/dreps/workflow/profile/update/step1',
  );
  expect(isProfileStep(new URL(path, from), from)).toBe(true);
});
