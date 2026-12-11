import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../../messages/en.json';
import { act, screen } from '@testing-library/react';
import { beforeEach, afterEach, expect, test, vi } from 'vitest';
import { ExplorerLink, GovernanceLinks } from '@/components/ui/ExternalLink';
import { setPreference, resetPreferences } from '@/lib/preferences/store';
import { externalConfig } from '@/lib/external/config';
import { renderUi, expectNoAxeViolations } from './helpers';

vi.mock('@/navigation', () => ({
  Link: ({ children, ...props }: React.ComponentProps<'a'>) => (
    <a {...props}>{children}</a>
  ),
}));

const originalGate = externalConfig.internalPageAvailable;
beforeEach(() => {
  externalConfig.internalPageAvailable = false;
});
afterEach(() => {
  externalConfig.internalPageAvailable = originalGate;
});

test('existing transaction link updates without reload; named, keyboard reachable, safe new tab', async () => {
  resetPreferences();
  const { container } = renderUi(
    <ExplorerLink kind="transaction" id="abc" label="View transaction" />,
  );
  const link = screen.getByRole('link', {
    name: 'View transaction on Cardanoscan, opens in a new tab',
  });
  expect(link).toHaveAttribute(
    'href',
    expect.stringContaining('cardanoscan.io/transaction/abc'),
  );
  expect(link).toHaveAttribute('target', '_blank');
  expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  link.focus();
  expect(link).toHaveFocus();
  act(() => setPreference('explorer', 'cexplorer'));
  expect(link).toHaveAttribute(
    'href',
    expect.stringContaining('cexplorer.io/tx/abc'),
  );
  expect(link).toHaveAccessibleName(
    'View transaction on Cexplorer, opens in a new tab',
  );
  expect(link.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  await expectNoAxeViolations(container);
});

test('availability uses the saved view without resetting it, and the preferences are independent', () => {
  resetPreferences();
  const { rerender } = renderUi(<GovernanceLinks id="abc" />);
  expect(screen.getAllByRole('link')).toHaveLength(2);
  act(() => setPreference('governanceActionView', 'adastat'));
  expect(screen.getAllByRole('link').map((l) => l.textContent)).toEqual(
    expect.arrayContaining([
      expect.stringContaining('GovTool'),
      expect.stringContaining('AdaStat'),
    ]),
  );
  try {
    externalConfig.internalPageAvailable = true;
    rerender(
      <NextIntlClientProvider locale="en" messages={messages}>
        <GovernanceLinks id="abc" />
      </NextIntlClientProvider>,
    );
    expect(
      screen.getAllByRole('link').map((l) => l.getAttribute('href')),
    ).toEqual([
      '/cardano-governance-actions/abc%230',
      expect.stringContaining('adastat.net/governances/abc00'),
    ]);
    expect(screen.getAllByRole('link')[0]).not.toHaveAttribute('target');
    act(() => setPreference('explorer', 'cexplorer'));
    expect(screen.getAllByRole('link')).toHaveLength(2);
    externalConfig.internalPageAvailable = false;
    rerender(
      <NextIntlClientProvider locale="en" messages={messages}>
        <GovernanceLinks id="abc" />
      </NextIntlClientProvider>,
    );
    expect(screen.getAllByRole('link')[0]).toHaveAttribute(
      'href',
      expect.stringContaining('gov.tools'),
    );
  } finally {
    externalConfig.internalPageAvailable = false;
  }
});

test('governance links retain the action index', () => {
  resetPreferences();
  const hash = 'ab'.repeat(32);
  renderUi(<GovernanceLinks id={{ id: hash, txHash: hash, index: 10 }} />);
  const links = screen.getAllByRole('link');
  expect(links[0]).toHaveAttribute(
    'href',
    expect.stringContaining(`${hash}#10`),
  );
  expect(links[1]).toHaveAttribute(
    'href',
    expect.stringContaining(`${hash}0a`),
  );
  expect(links[0]).toHaveAccessibleName('View on GovTool, opens in a new tab');
});

test('enabled default gives a title-specific internal action label without external decoration', () => {
  externalConfig.internalPageAvailable = true;
  resetPreferences();
  renderUi(
    <GovernanceLinks
      id={{ id: 'ab'.repeat(32), index: 0 }}
      title="Budget mandate"
    />,
  );
  const link = screen.getByRole('link', {
    name: 'View the action: Budget mandate',
  });
  expect(link).toHaveTextContent('View the action');
  expect(link).not.toHaveAttribute('target');
  expect(link.querySelector('svg')).toBeNull();
});
