import React from 'react';
import { render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { AppShell } from '@/components/layout/AppShell';
import { RouteLoading } from '@/components/layout/RouteLoading';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en.json';
import { Container } from '@/components/layout/Container';

vi.mock('@/components/atoms/Header', () => ({
  Header: () => (
    <header>
      <a href="https://example.test">Home</a>
    </header>
  ),
}));
vi.mock('@/components/atoms/Footer', () => ({
  default: () => <footer>Footer</footer>,
}));
vi.mock('@/components/atoms/Background', () => ({
  Background: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

test('owns one shell with a first-focusable skip link and no page heading', () => {
  const { container } = render(
    <AppShell>
      <h1>Page-owned title</h1>
    </AppShell>,
  );
  expect(screen.getAllByRole('banner')).toHaveLength(1);
  expect(screen.getAllByRole('contentinfo')).toHaveLength(1);
  const main = screen.getByRole('main');
  expect(main).toHaveAttribute('id', 'content');
  expect(main).toHaveAttribute('tabindex', '-1');
  expect(main).toContainElement(screen.getByRole('heading', { level: 1 }));
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  const skip = screen.getByRole('link', { name: 'Skip to content' });
  expect(skip).toHaveAttribute('href', '#content');
  expect(
    container.querySelector('a,button,input,select,textarea,[tabindex="0"]'),
  ).toBe(skip);
  expect(main.querySelector('.shell-container')).toBeTruthy();
});

test('container is a non-landmark server-compatible wrapper and forwards attributes', () => {
  render(
    <Container data-testid="grid" className="custom">
      Content
    </Container>,
  );
  expect(screen.getByTestId('grid').tagName).toBe('DIV');
  expect(screen.getByTestId('grid')).toHaveClass('shell-container', 'custom');
});

test.each([
  ['locale', () => import('@/app/[locale]/loading')],
  ['dreps', () => import('@/app/[locale]/dreps/loading')],
  ['workflow', () => import('@/app/[locale]/dreps/workflow/profile/loading')],
  ['voter', () => import('@/app/[locale]/voters/[voterId]/loading')],
] as const)(
  'keeps one shell and one heading around the %s loading fallback',
  async (section, load) => {
    const { default: Loading } = await load();
    expect(Loading, section).toBe(RouteLoading);
    render(
      <AppShell>
        <NextIntlClientProvider locale="en" messages={messages}>
          <Loading />
        </NextIntlClientProvider>
      </AppShell>,
    );
    expect(screen.getAllByRole('banner')).toHaveLength(1);
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getAllByRole('contentinfo')).toHaveLength(1);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  },
);

test('a profile tab loads inside the frame, which already holds the h1', async () => {
  const { default: Loading } =
    await import('@/app/[locale]/dreps/[drepid]/loading');
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <Loading />
    </NextIntlClientProvider>,
  );
  expect(screen.getByRole('status')).toHaveTextContent('Loading page…');
  expect(screen.queryByRole('heading')).not.toBeInTheDocument();
});
