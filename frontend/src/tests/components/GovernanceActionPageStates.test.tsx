import { act, fireEvent, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { ActionPageFreshness } from '@/components/governance/ActionPageFreshness';
import { ActionSource } from '@/components/governance/ActionSource';
import { GovernanceActionFrame } from '@/components/governance/GovernanceActionFrame';
import { ActionId } from '@/components/governance/ActionId';
import { ActionPageLoading } from '@/components/governance/ActionPageLoading';
import { ActionPageError } from '@/components/governance/ActionPageError';
import { expectNoAxeViolations, renderUi } from './ui/helpers';
import { NextIntlClientProvider } from 'next-intl';
import german from '../../../messages/de.json';
import { render } from '@testing-library/react';
import { createAgent } from '@ui-sdk/react/agent';

const navigation = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useRouter: () => navigation,
}));

test('loading uses shared placeholders, with a title and cards hidden from the accessibility tree', () => {
  const { container } = renderUi(<ActionPageLoading />);
  expect(screen.getByRole('status')).toHaveTextContent(
    'Loading the governance action…',
  );
  expect(container.querySelectorAll('[data-skeleton]').length).toBeGreaterThan(
    2,
  );
});
test('404 uses the typed ID as text and offers the list, never a retry', () => {
  const id = '<img src=x onerror=alert(1)>';
  const { container } = renderUi(<ActionPageError status={404} id={id} />);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    'Governance action not found',
  );
  expect(screen.getByText(id)).toBeInTheDocument();
  expect(container.querySelector('img')).toBeNull();
  expect(
    screen.getByRole('link', { name: 'All governance actions' }),
  ).toHaveAttribute('href', '/en/cardano-governance-actions');
  expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
});
test('upstream failure is a distinct page with an actionable retry', async () => {
  const retry = vi.fn();
  renderUi(<ActionPageError status={503} onRetry={retry} />);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    'We could not load this governance action',
  );
  expect(
    screen.getByText('The governance action data is temporarily unavailable.'),
  ).toBeInTheDocument();
  await act(async () => {
    expect(
      (
        await createAgent().act({
          steps: [{ ref: 'Try again', action: 'press' }],
        })
      ).ok,
    ).toBe(true);
  });
  expect(retry).toHaveBeenCalledOnce();
});
for (const theme of ['light', 'dark'])
  for (const state of ['loading', 'not-found', 'unavailable'])
    test(`${theme}: ${state} has no structural axe violations`, async () => {
      document.documentElement.dataset.theme = theme;
      const status = state === 'not-found' ? 404 : 503;
      const { container } = renderUi(
        state === 'loading' ? (
          <ActionPageLoading />
        ) : (
          <ActionPageError status={status} id="typed-id" />
        ),
      );
      await expectNoAxeViolations(container);
    });

const labels = {
  home: 'Home',
  proposals: 'Proposals',
  onChain: 'On-chain',
  action: 'Action',
  votes: 'Votes',
};
const freshness = { epoch: 643, updatedAt: '2026-01-01T00:00:00Z' };
test('source sits opposite the breadcrumbs with epoch, update date and the API stale flag', () => {
  const { container } = renderUi(
    <GovernanceActionFrame
      kind="list"
      title="Governance actions"
      labels={labels}
      aside={<ActionSource network="preview" freshness={freshness} stale />}
    />,
  );
  const row = container.querySelector('[data-breadcrumb-row]')!;
  const notices = row.querySelector('[data-breadcrumb-notices]')!;
  const source = container.querySelector('[data-action-source]')!;
  expect(row).toContainElement(container.querySelector('nav'));
  expect(source.parentElement).toBe(notices);
  expect(row.lastElementChild).toBe(notices);
  expect(notices).toHaveClass('ms-auto');
  expect(source).toHaveTextContent('Source: Cardano preview');
  expect(source).toHaveTextContent(/Epoch 643 · updated .*2026/);
  expect(source).toHaveTextContent('Data may be stale');
});
test('source without freshness or staleness shows only the network', () => {
  renderUi(<ActionSource network="mainnet" />);
  expect(screen.getByText('Source: Cardano mainnet')).toBeInTheDocument();
  expect(screen.queryByText(/Epoch/)).toBeNull();
  expect(screen.queryByText('Data may be stale')).toBeNull();
});
test('stale notice explains the last read and retries', () => {
  renderUi(<ActionPageFreshness />);
  expect(
    screen.getByText(
      'This page shows the last data read. The action’s status and votes may have changed since then.',
    ),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
  expect(navigation.refresh).toHaveBeenCalled();
});
test('ID copying confirms the full ID beside the button in a polite live region', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
  renderUi(<ActionId id="the-whole-governance-action-id" />);
  fireEvent.click(
    screen.getByRole('button', { name: 'Copy governance action ID' }),
  );
  expect(
    await screen.findByText('Governance action ID copied'),
  ).toHaveAttribute('role', 'status');
  expect(writeText).toHaveBeenCalledWith('the-whole-governance-action-id');
});
for (const theme of ['light', 'dark'])
  for (const stale of [false, true])
    test(`${theme}: ${stale ? 'stale' : 'preview'} source passes structural axe`, async () => {
      document.documentElement.dataset.theme = theme;
      const { container } = renderUi(
        <>
          <h1>Action title</h1>
          <ActionSource network="preview" freshness={freshness} stale={stale} />
          {stale && <ActionPageFreshness />}
          <ActionId id="action-id" />
        </>,
      );
      await expectNoAxeViolations(container);
    });

test('translated locales use catalogued headings, descriptions and recovery without English fallback', () => {
  for (const status of [404, 503] as const) {
    const { unmount } = render(
      <NextIntlClientProvider locale="de" messages={german}>
        <ActionPageError status={status} id="gov_action1abc" />
      </NextIntlClientProvider>,
    );
    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading).toHaveTextContent(
      german.governanceActionStates[
        status === 404 ? 'notFound' : 'unavailable'
      ],
    );
    expect(heading.closest('[lang="en"]')).toBeNull();
    const sentence = screen.getByText(
      german.governanceActionStates[
        status === 404 ? 'notFoundDescription' : 'unavailableDescription'
      ],
    );
    expect(sentence.closest('[lang="en"]')).toBeNull();
    if (status === 404)
      expect(
        screen.getByRole('link', {
          name: german.governanceActionStates.backToList,
        }),
      ).toBeVisible();
    unmount();
  }
});
