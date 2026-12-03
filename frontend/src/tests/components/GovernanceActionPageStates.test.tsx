import { act, fireEvent, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { ActionPageFreshness } from '@/components/governance/ActionPageFreshness';
import { ActionId } from '@/components/governance/ActionId';
import { ActionPageLoading } from '@/components/governance/ActionPageLoading';
import { ActionPageError } from '@/components/governance/ActionPageError';
import { expectNoAxeViolations, renderUi } from './ui/helpers';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en.json';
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

const freshness = {
  epoch: 643,
  updatedAt: '2026-01-01T00:00:00Z',
  stale: true,
};
test('stale state trusts the API flag, keeps the epoch, and retries; old dates alone are not stale', () => {
  const { rerender } = renderUi(
    <ActionPageFreshness freshness={freshness} network="preview" />,
  );
  expect(screen.getByText('Source: Cardano preview')).toBeInTheDocument();
  expect(screen.getByText(/Epoch 643/)).toBeInTheDocument();
  expect(screen.getByText('Data may be stale')).toBeInTheDocument();
  expect(
    screen.getByText(
      'This page shows the last data read. The action’s status and votes may have changed since then.',
    ),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
  expect(navigation.refresh).toHaveBeenCalled();
  rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      <ActionPageFreshness
        freshness={{ ...freshness, stale: false }}
        network="mainnet"
      />
    </NextIntlClientProvider>,
  );
  expect(screen.queryByText('Data may be stale')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Check again' })).toBeNull();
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
          <ActionPageFreshness
            freshness={{ ...freshness, stale }}
            network="preview"
          />
          <ActionId id="action-id" />
        </>,
      );
      await expectNoAxeViolations(container);
    });

test('translated locales keep their catalogued heading and list link; only the English-only sentence is marked English', () => {
  for (const status of [404, 503] as const) {
    const { unmount } = render(
      <NextIntlClientProvider locale="de" messages={german}>
        <ActionPageError status={status} id="gov_action1abc" />
      </NextIntlClientProvider>,
    );
    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading).toHaveTextContent(
      german.governanceActionRoutes[
        status === 404 ? 'notFound' : 'unavailable'
      ],
    );
    expect(heading.closest('[lang="en"]')).toBeNull();
    const sentence = screen.getByText(
      status === 404
        ? 'No governance action was found for this ID on this network.'
        : 'The governance action data is temporarily unavailable.',
    );
    expect(sentence).toHaveAttribute('lang', 'en');
    if (status === 404)
      expect(
        screen.getByRole('link', {
          name: german.governanceActionRoutes.backToList,
        }),
      ).toBeVisible();
    unmount();
  }
});
