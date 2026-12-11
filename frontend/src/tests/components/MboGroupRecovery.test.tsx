import { fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, test, vi } from 'vitest';
import en from '../../../messages/en.json';
import {
  MboDetailFailure,
  MboDetailLoading,
} from '@/components/mbos/MboDetailRecovery';
import { SiteNotFound } from '@/app/[locale]/not-found';
import { mboDirectoryPath } from '@/lib/mboRoutes';

vi.mock('@/navigation', () => ({ Link: 'a' }));
afterEach(() => vi.unstubAllGlobals());

function show(child: React.ReactNode) {
  return render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      {child}
    </NextIntlClientProvider>,
  );
}

test('loading retains the requested breadcrumb and one heading, with decorative placeholders', () => {
  show(<MboDetailLoading slug="cardano-builder-dao" />);
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  expect(screen.getByRole('status')).toHaveTextContent('Loading group');
  expect(screen.getByText('cardano-builder-dao')).toHaveAttribute(
    'aria-current',
    'page',
  );
  expect(
    screen
      .getAllByRole('link')
      .some((link) => link.getAttribute('href') === mboDirectoryPath),
  ).toBe(true);
});

test('failure retains the known name and Retry reloads the same address', () => {
  const reload = vi.fn();
  vi.stubGlobal('location', { ...window.location, reload });
  show(<MboDetailFailure slug="pragma" name="PRAGMA" />);
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  expect(screen.getByText('PRAGMA')).toHaveAttribute('aria-current', 'page');
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(reload).toHaveBeenCalledOnce();
});

test('group not found uses the site shell with a directory link', () => {
  show(<SiteNotFound pathname={`${mboDirectoryPath}/missing`} directory />);
  expect(
    screen.getByRole('link', { name: 'All MBOs & Groups' }),
  ).toHaveAttribute('href', mboDirectoryPath);
});
