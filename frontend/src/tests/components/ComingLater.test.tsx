import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { expect, test, vi } from 'vitest';
import { ComingLater } from '@/components/layout/ComingLater';
import { expectNoAxeViolations } from './ui/helpers';
import en from '../../../messages/en.json';

vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  usePathname: () => '/en/analytics',
  useRouter: () => ({ prefetch: vi.fn() }),
}));

test('shows one honest placeholder heading, decorative warning, breadcrumb and real home link', async () => {
  const { container } = render(
    <NextIntlClientProvider locale="en" messages={en}>
      <ComingLater
        title="Analytics"
        description="Charts behind the Governance Outlook figures."
        badge="Page to build later"
        homeLabel="Go to home"
        breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'Analytics' }]}
      />
    </NextIntlClientProvider>,
  );
  expect(screen.getAllByRole('heading')).toHaveLength(1);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    'Analytics',
  );
  expect(screen.getByText('Page to build later')).toBeVisible();
  expect(
    screen.getByText('Charts behind the Governance Outlook figures.'),
  ).toBeVisible();
  expect(screen.getByRole('link', { name: 'Go to home' })).toHaveAttribute(
    'href',
    '/en',
  );
  const trail = screen.getByRole('navigation', { name: 'Breadcrumb' });
  expect(within(trail).getByRole('list')).toBeVisible();
  expect(within(trail).getByRole('link', { name: 'Home' })).toHaveAttribute(
    'href',
    '/en',
  );
  expect(trail.querySelector('[aria-current="page"]')).toHaveTextContent(
    'Analytics',
  );
  await expectNoAxeViolations(container);
});
