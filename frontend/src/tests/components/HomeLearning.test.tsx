import { screen, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { HomeLearning } from '@/components/home/HomeLearning';
import { renderUi, expectNoAxeViolations } from './ui/helpers';
vi.mock('@/navigation', () => ({
  Link: ({ children, ...p }: React.ComponentProps<'a'>) => (
    <a {...p}>{children}</a>
  ),
}));
test('Learn cards use existing destinations and disclose the English long read', async () => {
  const { container } = renderUi(<HomeLearning />);
  const about = screen.getByRole('link', { name: /^About DReps/ });
  const cip = screen.getByRole('link', { name: /^CIP-1694/ });
  expect(about).toHaveAttribute('href', '/dreps');
  expect(cip).toHaveAttribute('href', '/learn/cip-1694');
  // Chrome leaves an article out of the name of the link around it.
  for (const card of [about, cip])
    expect(within(card).queryByRole('article')).toBeNull();
  expect(screen.getByText('Long read · in English')).toBeVisible();
  await expectNoAxeViolations(container);
});
test('Take part links to local DRep registration and voting', () => {
  renderUi(<HomeLearning />);
  expect(screen.getByRole('heading', { name: 'Take part' })).toBeVisible();
  for (const [name, href] of [
    ['Register as a DRep', '/dreps/register'],
    ['Open the Voting Center', '/voting-center'],
  ]) {
    const link = screen.getByRole('link', { name });
    expect(link).toHaveAttribute('href', href);
    expect(link).not.toHaveAttribute('target');
  }
});
