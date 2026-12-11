import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { beforeEach, expect, test, vi } from 'vitest';
import { GovernanceReferenceCard } from '@/components/governance/GovernanceReferenceCard';
import { GovernanceReferenceCompact } from '@/components/governance/GovernanceReferenceCompact';
import type { Handoff } from '@/lib/external/types';
import type { GovernanceReference } from '@/lib/governanceReference.types';
import { renderUi } from './ui/helpers';

const governance = vi.fn();
vi.mock('@/hooks/useExternalLinks', () => ({
  useExternalLinks: () => ({ governance, link: vi.fn() }),
}));
vi.mock('@/navigation', () => ({
  Link: ({ children, ...props }: React.ComponentProps<'a'>) => (
    <a {...props}>{children}</a>
  ),
}));

const internal: Handoff = {
  href: '/cardano-governance-actions/gov_action1abc',
  destination: '1694.io',
  external: false,
  govtoolOnly: false,
};
const govtool: Handoff = {
  href: 'https://gov.example/a',
  destination: 'GovTool',
  external: true,
  govtoolOnly: false,
};
const adastat: Handoff = {
  ...govtool,
  href: 'https://stat.example/a',
  destination: 'AdaStat',
};

const reference: GovernanceReference = {
  id: 'gov_action1abc',
  link: { id: 'abc', txHash: 'abc', index: 0 },
  found: true,
  vote: 'yes',
  type: 'info_action',
  status: 'enacted',
  openUntilEpoch: null,
  title: 'A title',
  votedAt: null,
  votedEpoch: null,
  voteTxHash: null,
  rationale: null,
};

const show = (ui: ReactElement) =>
  renderUi(
    <QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>,
  );
const links = () =>
  screen
    .getAllByRole('link')
    .map((a) => [a.textContent, a.getAttribute('href')]);

beforeEach(() => governance.mockReset());

test.each([
  ['1694.io only', [internal], [['View the action', internal.href]]],
  [
    '1694.io then GovTool',
    [internal, govtool],
    [
      ['View the action', internal.href],
      [expect.stringContaining('View on GovTool'), govtool.href],
    ],
  ],
  [
    '1694.io then AdaStat',
    [internal, adastat],
    [
      ['View the action', internal.href],
      [expect.stringContaining('View on AdaStat'), adastat.href],
    ],
  ],
])(
  'the full card renders exactly the builder links for %s, in order',
  (_view, built, shown) => {
    governance.mockReturnValue(built);
    show(<GovernanceReferenceCard reference={reference} currentActionId="x" />);
    expect(links()).toEqual(shown);
    expect(governance).toHaveBeenCalledWith(reference.link, {
      single: false,
      currentActionId: 'x',
    });
    expect(screen.getAllByRole('link')[0]).not.toHaveAttribute('target');
    expect(screen.getAllByRole('link')[0]).toHaveAccessibleName(
      'View the action: A title',
    );
  },
);

test('the full card renders no link when the builder returns none', () => {
  governance.mockReturnValue([]);
  show(<GovernanceReferenceCard reference={reference} />);
  expect(screen.queryAllByRole('link')).toHaveLength(0);
});

test('the compact card asks for the single link and renders the one it gets', () => {
  governance.mockReturnValue([internal]);
  show(<GovernanceReferenceCompact reference={reference} />);
  expect(links()).toEqual([['View the action', internal.href]]);
  expect(screen.getByRole('link').querySelector('svg')).toHaveAttribute(
    'aria-hidden',
    'true',
  );
  expect(governance).toHaveBeenCalledWith(reference.link, {
    single: true,
    currentActionId: undefined,
  });
});
