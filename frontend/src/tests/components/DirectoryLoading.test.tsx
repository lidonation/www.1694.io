import { expect, test, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import en from '../../../messages/en.json';
import { DirectoryFrame } from '@/components/directory/DirectoryFrame';
import { DirectoryLoading } from '@/components/directory/DirectoryLoading';
vi.mock('@/components/directory/DirectoryFigures', () => ({
  DirectoryFigures: () => <div data-testid="figure-placeholders" />,
}));
vi.mock('@/components/molecules/DirectoryToolbar', () => ({
  default: () => <input aria-label="Search DReps" />,
}));
vi.mock('@/navigation', () => ({
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

test('route loading retains title, controls, figures and accessible row placeholders', () => {
  const { container } = render(
    <NextIntlClientProvider locale="en" messages={en}>
      <DirectoryFrame>
        <DirectoryLoading />
      </DirectoryFrame>
    </NextIntlClientProvider>,
  );
  expect(
    screen.getByRole('heading', { name: 'DReps', level: 1 }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('textbox', { name: 'Search DReps' }),
  ).not.toBeDisabled();
  expect(screen.getByTestId('figure-placeholders')).toBeInTheDocument();
  expect(
    within(
      container.querySelector(
        '[data-directory-slot="directory-results"]',
      ) as HTMLElement,
    ).getByRole('status'),
  ).toHaveTextContent('Loading DReps…');
});
