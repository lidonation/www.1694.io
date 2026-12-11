import { render, screen, cleanup } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { test, expect, vi, afterEach } from 'vitest';
import { NotesOwnershipBand } from '@/components/dreps/notes/NotesOwnershipBand';
import en from '../../../messages/en.json';
const owner = vi.hoisted(() => ({ state: 'owner-claimed' }));
vi.mock('@/hooks/useProfileOwnership', () => ({
  useProfileOwnership: () => ({
    ...owner,
    address: 'addr_test',
    retry: vi.fn(),
  }),
}));
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({ requestSignIn: vi.fn() }),
}));
afterEach(cleanup);
test.each([
  'checking',
  'unavailable',
  'visitor',
  'not-owner',
  'owner-unclaimed',
])('no Notes ownership band while %s', (state) => {
  owner.state = state;
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <NotesOwnershipBand drepId="drep-test" />
    </NextIntlClientProvider>,
  );
  expect(
    screen.queryByRole('link', { name: 'Edit profile' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('link', { name: 'Write a note' }),
  ).not.toBeInTheDocument();
});
test('the existing claimed-owner band edits this exact DRep and offers writing', () => {
  owner.state = 'owner-claimed';
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <NotesOwnershipBand drepId="drep-test" />
    </NextIntlClientProvider>,
  );
  expect(screen.getByText('You manage this profile')).toBeVisible();
  expect(screen.getByRole('link', { name: 'Edit profile' })).toHaveAttribute(
    'href',
    '/en/dreps/workflow/profile/update/step1?drep=drep-test',
  );
  expect(screen.getByRole('link', { name: 'Write a note' })).toHaveAttribute(
    'href',
    '/en/dreps/workflow/notes/new',
  );
});
