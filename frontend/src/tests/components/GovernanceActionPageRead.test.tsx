import { isMainnetUrl } from '@/lib/external/urls';
import type { ReactNode } from 'react';
import { fireEvent, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { expect, test, vi } from 'vitest';
import messages from '../../../messages/en.json';
import fixture from '../../../cypress/fixtures/governance-action-route.json';
import { governanceActionDetailRecord } from '@/services/requests/governanceActionDetail.contract';
import type { ActionRead } from '@/services/requests/governanceActions.contract';
import type { GovernanceActionDetailRecord } from '@/services/requests/governanceActionDetail.contract';
import { GovernanceActionPageRead } from '@/components/governance/GovernanceActionPageRead';
import { renderUi, expectNoAxeViolations } from './ui/helpers';

const refresh = vi.hoisted(() => vi.fn());
vi.mock('@/components/votingCenter/useVotingCenter', () => ({
  useAccountBoundSession: () => ({ session: { data: null } }),
}));

vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ refresh }),
}));
const labels = {
  home: 'Home',
  proposals: 'Proposals',
  onChain: 'On chain',
  action: 'Action',
  votes: 'Votes',
};
const record = governanceActionDetailRecord.parse(fixture.record);
const view = (
  result: ActionRead<GovernanceActionDetailRecord>,
  id = record.id,
  whoVoted?: ReactNode,
) => (
  <GovernanceActionPageRead
    id={id}
    result={result}
    labels={labels}
    copyUrl="https://www.1694.io/en/test"
    network="preview"
    whoVoted={whoVoted}
  />
);
const wrap = (
  result: ActionRead<GovernanceActionDetailRecord>,
  id?: string,
  whoVoted?: ReactNode,
) => (
  <NextIntlClientProvider locale="en" messages={messages}>
    {view(result, id, whoVoted)}
  </NextIntlClientProvider>
);
test('stale full page keeps its title and votes through failed and unknown-freshness refreshes; only fresh success clears it', () => {
  const stale = { ...record, stale: true };
  const { rerender } = renderUi(
    view({ kind: 'ok', data: stale }, record.id, <p>Cached voters card</p>),
  );
  expect(screen.getByText('Data may be stale')).toBeVisible();
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    record.title!,
  );
  expect(screen.getByRole('heading', { name: 'Votes cast' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
  expect(refresh).toHaveBeenCalled();
  rerender(wrap({ kind: 'unavailable' }));
  expect(screen.getByRole('heading', { name: 'Votes cast' })).toBeVisible();
  expect(
    screen.queryByText('We could not load this governance action'),
  ).toBeNull();
  expect(screen.getByText('Cached voters card')).toBeVisible();
  rerender(wrap({ kind: 'ok', data: { ...stale, stale: null } }));
  expect(screen.getByText('Cached voters card')).toBeVisible();
  expect(screen.getByText('Data may be stale')).toBeVisible();
  rerender(wrap({ kind: 'ok', data: { ...record, stale: false } }));
  expect(screen.queryByText('Data may be stale')).toBeNull();
});
test('a failed refresh of a fresh page keeps its cards and marks them stale instead of replacing them with the error page', () => {
  const { rerender } = renderUi(
    view(
      { kind: 'ok', data: { ...record, stale: false } },
      record.id,
      <p>Fresh voters card</p>,
    ),
  );
  expect(screen.queryByText('Data may be stale')).toBeNull();
  rerender(wrap({ kind: 'unavailable' }));
  expect(
    screen.queryByText('We could not load this governance action'),
  ).toBeNull();
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    record.title!,
  );
  expect(screen.getByText('Fresh voters card')).toBeVisible();
  expect(screen.getByText('Data may be stale')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Check again' })).toBeVisible();
  rerender(wrap({ kind: 'ok', data: { ...record, stale: false } }));
  expect(screen.queryByText('Data may be stale')).toBeNull();
});
test('a definitive 404 or a different action never reuses a retained stale record', () => {
  const { rerender } = renderUi(
    view({ kind: 'ok', data: { ...record, stale: true } }),
  );
  rerender(wrap({ kind: 'not-found' }));
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    'Governance action not found',
  );
  expect(screen.getByText(record.id)).toBeVisible();
  rerender(wrap({ kind: 'unavailable' }, 'another-id'));
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    'We could not load this governance action',
  );
  expect(screen.queryByText(record.title!)).toBeNull();
});
for (const theme of ['light', 'dark'])
  for (const stale of [false, true])
    test(`${theme}: ${stale ? 'stale' : 'preview'} full action has no mainnet handoff or structural axe violations`, async () => {
      document.documentElement.dataset.theme = theme;
      const { container } = renderUi(
        view({ kind: 'ok', data: { ...record, stale } }),
      );
      const external = [
        ...container.querySelectorAll<HTMLAnchorElement>('a[href^="http"]'),
      ];
      expect(external.length).toBeGreaterThan(0);
      for (const link of external) expect(isMainnetUrl(link.href)).toBe(false);
      expect(container.querySelector('[data-voting-center-cta]')).toBeNull();
      // jsdom does not apply Tailwind breakpoints; use the desktop trail.
      (container.querySelector('.md\\:hidden') as HTMLElement).style.display =
        'none';
      await expectNoAxeViolations(container);
    });
