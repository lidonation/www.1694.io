import { screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { HomeLearning } from '@/components/home/HomeLearning';
import { renderUi, expectNoAxeViolations } from './ui/helpers';
vi.mock('@/navigation', () => ({
  Link: ({ children, ...p }: React.ComponentProps<'a'>) => (
    <a {...p}>{children}</a>
  ),
}));
vi.mock('@/constants/urls', () => ({
  CONFIGURED_NETWORK: 'preview',
  urls: { govToolUrl: 'https://preview.gov.tools' },
}));
test('Learn cards use existing destinations and disclose the English long read', async () => {
  const { container } = renderUi(<HomeLearning />);
  expect(screen.getByRole('link', { name: /About DReps/ })).toHaveAttribute(
    'href',
    '/dreps',
  );
  expect(screen.getByRole('link', { name: /CIP-1694/ })).toHaveAttribute(
    'href',
    '/learn/cip-1694',
  );
  expect(screen.getByText('Long read · in English')).toBeVisible();
  await expectNoAxeViolations(container);
});
test('GovTool is a secondary external action with the arrow and the configured site/network caption', () => {
  const { container } = renderUi(<HomeLearning />);
  const button = screen.getByRole('link', { name: /Open GovTool ↗/ });
  expect(button).toHaveAttribute('href', 'https://preview.gov.tools/');
  expect(button).toHaveAttribute('target', '_blank');
  expect(button).toHaveClass('border-border-control');
  expect(button).not.toHaveClass('bg-action-primary');
  expect(button).toHaveTextContent('Open GovTool ↗');
  expect(
    screen.getByText('Opens preview.gov.tools on preview in a new tab'),
  ).toBeVisible();
  expect(container.querySelector('img')).toHaveAttribute(
    'src',
    '/govtool/AppLogo.svg',
  );
});
