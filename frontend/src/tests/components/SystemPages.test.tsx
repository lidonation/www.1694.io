import { fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { expect, test, vi } from 'vitest';
import NotFound from '@/app/[locale]/not-found';
import UnknownDRep from '@/app/[locale]/dreps/[drepid]/not-found';
import RouteError from '@/app/[locale]/error';
import { RouteLoading } from '@/components/layout/RouteLoading';
import { expectNoAxeViolations } from './ui/helpers';
import en from '../../../messages/en.json';

const state = vi.hoisted(() => ({
  path: '/en/no-such-page',
  id: 'drep1unknown',
  push: vi.fn(),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  usePathname: () => state.path,
  useParams: () => ({ drepid: state.id }),
  useRouter: () => ({ push: state.push, prefetch: vi.fn() }),
}));
// Covered by NotFoundGoals.test.tsx.
vi.mock('@/components/system/NotFoundGoals', () => ({
  NotFoundGoals: () => null,
  NotFoundSearch: () => null,
}));
function show(ui: React.ReactElement) {
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      {ui}
    </NextIntlClientProvider>,
  );
}

test('not found shows requested address with real recovery links and one heading', async () => {
  const { container } = show(<NotFound />);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    'Page not found',
  );
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  expect(screen.getByText(state.path)).toBeVisible();
  expect(
    screen.getByRole('link', { name: 'Browse all DReps' }),
  ).toHaveAttribute('href', '/en/dreps/list');
  expect(screen.getByRole('link', { name: 'Go to home' })).toHaveAttribute(
    'href',
    '/en',
  );
  await expectNoAxeViolations(container);
});

test('unknown DRep keeps full ID and configured network, and searches the directory', async () => {
  const { container } = show(<UnknownDRep />);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    'No DRep with this ID',
  );
  expect(
    screen.getAllByText(state.id).some((node) => node.tagName === 'P'),
  ).toBe(true);
  expect(screen.getByText('Preview')).toBeVisible();
  const search = screen.getByRole('searchbox', { name: 'Search DReps' });
  expect(search).toHaveValue(state.id);
  fireEvent.change(search, { target: { value: 'Alice & Bob' } });
  fireEvent.submit(search.closest('form')!);
  expect(state.push).toHaveBeenCalledWith('/en/dreps/list?s=Alice%20%26%20Bob');
  await expectNoAxeViolations(container);
});

test('route error offers reset without disclosing any error details', async () => {
  const reset = vi.fn();
  const { container } = show(
    <RouteError error={new Error('SECRET stack trace')} reset={reset} />,
  );
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    'We could not load this page',
  );
  expect(
    screen.getByText(/wallet and settings are not affected/),
  ).toBeVisible();
  expect(container).not.toHaveTextContent('SECRET');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(reset).toHaveBeenCalledOnce();
  expect(screen.getByRole('link', { name: 'Go to home' })).toHaveAttribute(
    'href',
    '/en',
  );
  await expectNoAxeViolations(container);
});

test('loading names the section and hides decorative placeholders', async () => {
  state.path = '/en/dreps/list';
  const { container } = show(<RouteLoading />);
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  expect(screen.getByRole('status')).toHaveTextContent('Loading DReps…');
  expect(container.querySelectorAll('[data-loading-card]')).toHaveLength(3);
  expect(container.querySelector('[data-skeleton]')).toHaveAttribute(
    'aria-hidden',
    'true',
  );
  expect(container.querySelector('.h-screen')).toBeNull();
  await expectNoAxeViolations(container);
});

test('Home fallback mirrors translated hero wrapping, stacked mobile search and four outlook rows', () => {
  state.path = '/en';
  const { container } = show(<RouteLoading />);
  expect(
    container.querySelector('[data-route-skeleton="home"]'),
  ).toBeInTheDocument();
  expect(container.querySelectorAll('[data-loading-card]')).toHaveLength(0);
  expect(
    container.querySelector('[data-loading-slot="home-title"]'),
  ).toHaveTextContent(en.homeOpening.title);
  expect(
    container.querySelector('[data-loading-slot="home-search"]'),
  ).toHaveClass('flex-col', 'sm:flex-row');
  expect(
    container.querySelectorAll('[data-loading-slot="home-outlook"] dl'),
  ).toHaveLength(5);
  expect(screen.getAllByRole('status')).toHaveLength(1);
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});
