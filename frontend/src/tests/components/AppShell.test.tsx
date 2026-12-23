import type { ReactNode } from 'react';
import React from 'react';
import { render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { AppShell } from '@/components/layout/AppShell';
import { RouteLoading } from '@/components/layout/RouteLoading';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en.json';
import { Container } from '@/components/layout/Container';

// Shell structure tests do not mount the locale layout's IntlProvider.
vi.mock('@/navigation', () => ({ usePathname: () => '/' }));

const headerState = vi.hoisted(() => ({ suspended: false }));
vi.mock('@/components/atoms/Header', () => ({
  Header: () => {
    if (headerState.suspended) throw new Promise(() => {});
    return (
      <header>
        <a href="https://example.test">Home</a>
      </header>
    );
  },
}));
vi.mock('@/components/reports/ReportProvider', () => ({
  ReportProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock('@/components/layout/FooterWithFeedback', () => ({
  FooterWithFeedback: () => <footer>Footer</footer>,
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
    for (const role of ['banner', 'main', 'contentinfo'])
      expect(screen.getAllByRole(role)).toHaveLength(1);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  },
);

test('a profile tab fallback inside the frame does not add another h1', async () => {
  const { ProfileSectionLoading } =
    await import('@/components/dreps/profile/ProfileSectionLoading');
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <ProfileSectionLoading />
    </NextIntlClientProvider>,
  );
  expect(screen.getByRole('status')).toHaveTextContent('Loading page…');
  expect(screen.queryByRole('heading')).not.toBeInTheDocument();
});

test('reserves the normal header bar while navigation suspends', () => {
  headerState.suspended = true;
  try {
    const { container } = render(
      <AppShell>
        <h1>Home</h1>
      </AppShell>,
    );
    const fallback = container.querySelector('[data-shell-header-loading]');
    expect(fallback).toHaveAttribute('aria-hidden', 'true');
    expect(fallback).toHaveClass('border-b');
    expect(fallback?.querySelector('.header-bar')).toBeInTheDocument();
  } finally {
    headerState.suspended = false;
  }
});
