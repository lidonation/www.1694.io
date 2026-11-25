import { render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import Footer from '@/components/atoms/Footer';

vi.mock('@/constants', () => ({ urls: { govToolUrl: 'https://gov.tools' } }));

test('footer uses the stacked Ledger mark on its fixed dark background', () => {
  render(<Footer />);
  expect(screen.getByRole('contentinfo')).toBeInTheDocument();
  const logo = screen.getByRole('img', { name: '1694.io' });
  expect(logo).toHaveAttribute('viewBox', '0 0 325.64 338.092');
  expect(logo.parentElement).toHaveAttribute('data-theme', 'dark');
  expect(screen.getByRole('link', { name: 'GovTool' })).toBeInTheDocument();
  expect(screen.queryByAltText('1694 logo')).not.toBeInTheDocument();
});
