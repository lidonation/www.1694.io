import { fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import { EntityDisputeClient } from '@/components/entities/EntityDisputeClient';
import fixture from '../../../../cypress/fixtures/entity-profile.json';
import type { EntityProfile } from '@/lib/entityProfile';

const lookup = vi.hoisted(() => vi.fn());
const replace = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));
vi.mock('@/services/requests/getEntityProfile', () => ({
  getEntityProfile: lookup,
}));
vi.mock('@/components/entities/EntityProfile', () => ({
  EntityProfile: ({
    onRetry,
    loading,
  }: {
    onRetry: () => void;
    loading: boolean;
  }) => (
    <button disabled={loading} onClick={onRetry}>
      Try again
    </button>
  ),
}));
vi.mock('@/components/entities/EntityDispute', () => ({
  EntityDispute: ({
    slug,
    name,
    initialSubject,
  }: {
    slug: string;
    name: string;
    initialSubject: string;
  }) => (
    <p>
      {slug} / {name} / {initialSubject}
    </p>
  ),
}));
beforeEach(() => {
  lookup.mockReset();
  replace.mockReset();
});
const view = () =>
  render(
    <NextIntlClientProvider locale="de" messages={{}}>
      <EntityDisputeClient
        slug="kijani-labs"
        seed={{ status: 'failed' }}
        initialSubject="other"
      />
    </NextIntlClientProvider>,
  );

test('a failed profile read can recover to the same dispute form, keeping its subject', async () => {
  lookup.mockResolvedValue({
    status: 'found',
    value: fixture as EntityProfile,
  });
  view();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(
    await screen.findByText('kijani-labs / Kijani Labs / other'),
  ).toBeInTheDocument();
  expect(lookup).toHaveBeenCalledWith('kijani-labs');
});
test('a retired alias discovered on retry keeps locale, form and subject', async () => {
  lookup.mockResolvedValue({ status: 'moved', slug: 'kijani' });
  view();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await vi.waitFor(() =>
    expect(replace).toHaveBeenCalledWith(
      '/de/cardano-treasury-funded-entities/kijani/dispute?subject=other',
    ),
  );
});
