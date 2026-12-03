import proposalToolbar from '../../../messages/proposal-toolbar.en.json';
import {
  act,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import {
  ProposalToolbar,
  ProposalFilterRail,
} from '@/components/molecules/ProposalToolbar';
import { useProposalUrl } from '@/hooks/useProposalUrl';
import baseMessages from '../../../messages/en.json';
const messages = { ...baseMessages, proposalToolbar };
import { expectNoAxeViolations } from './ui/helpers';
import type { FundingToolbarGroup } from '@/lib/proposalToolbar';
const nav = vi.hoisted(() => ({ address: '', replace: vi.fn() }));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useSearchParams: () => new URLSearchParams(nav.address),
  useRouter: () => ({ replace: nav.replace }),
}));
const group: FundingToolbarGroup = {
  mechanism: { kind: 'drep-poll' },
  filters: [
    {
      key: 'track',
      label: 'Track',
      values: [
        { value: 'Core', label: 'Core' },
        { value: 'Tools', label: 'Tools' },
      ],
    },
  ],
};
function Harness({ kind = 'drep-poll' }: { kind?: string }) {
  const state = useProposalUrl();
  const props = { ...state, group: { ...group, mechanism: { kind } } };
  return (
    <>
      <ProposalToolbar {...props} />
      <ProposalFilterRail {...props} />
    </>
  );
}
function show(kind?: string) {
  return render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <main>
        <Harness kind={kind} />
      </main>
    </NextIntlClientProvider>,
  );
}
beforeEach(() => {
  nav.address = 'group=test&cycle=round-1&page=3';
  nav.replace.mockClear();
});
test('search replaces without submission, composes with a filter before URL acknowledgment', async () => {
  show();
  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: 'Midgard' },
  });
  await waitFor(() => expect(nav.replace).toHaveBeenCalled(), {
    timeout: 1500,
  });
  const rail = within(screen.getByRole('complementary', { name: 'Filters' }));
  fireEvent.click(rail.getByRole('checkbox', { name: 'Core' }));
  const p = new URLSearchParams(nav.replace.mock.lastCall![0].slice(1));
  expect(p.get('search')).toBe('Midgard');
  expect(p.get('track')).toBe('Core');
  expect(p.get('page')).toBe('1');
});
test('record-driven rail, multi-select and exclusive onchain; named groups and h2', () => {
  show();
  const rail = within(screen.getByRole('complementary', { name: 'Filters' }));
  expect(
    rail
      .getAllByRole('group')
      .map((g) => g.querySelector('legend')?.textContent),
  ).toEqual(['On chain', 'Track']);
  expect(
    rail.getByRole('heading', { name: 'Filters', level: 2 }),
  ).toBeInTheDocument();
  fireEvent.click(rail.getByRole('checkbox', { name: 'Core' }));
  fireEvent.click(rail.getByRole('checkbox', { name: 'Tools' }));
  expect(
    new URLSearchParams(nav.replace.mock.lastCall![0].slice(1)).get('track'),
  ).toBe('Core,Tools');
  fireEvent.click(rail.getByRole('checkbox', { name: 'Linked to an action' }));
  fireEvent.click(
    rail.getByRole('checkbox', { name: 'Not linked to an action' }),
  );
  expect(
    new URLSearchParams(nav.replace.mock.lastCall![0].slice(1)).get('onchain'),
  ).toBe('not-linked');
});
test('sheet stages choices, applies once, and discard does not write', async () => {
  show();
  fireEvent.click(screen.getByRole('button', { name: 'Filters (0)' }));
  let sheet = within(await screen.findByRole('dialog', { name: 'Filters' }));
  fireEvent.click(sheet.getByRole('checkbox', { name: 'Core' }));
  expect(nav.replace).not.toHaveBeenCalled();
  fireEvent.click(sheet.getByRole('button', { name: 'Apply filters' }));
  expect(
    new URLSearchParams(nav.replace.mock.lastCall![0].slice(1)).get('track'),
  ).toBe('Core');
  fireEvent.click(screen.getByRole('button', { name: 'Filters (1)' }));
  sheet = within(await screen.findByRole('dialog', { name: 'Filters' }));
  fireEvent.click(sheet.getByRole('checkbox', { name: 'Tools' }));
  fireEvent.click(sheet.getByRole('button', { name: 'Close' }));
  expect(nav.replace).toHaveBeenCalledTimes(1);
});
test.each(['light', 'dark'])(
  'toolbar and open sheet have no structural axe violations in %s',
  async (theme) => {
    document.documentElement.dataset.theme = theme;
    const { container } = show('committee');
    await expectNoAxeViolations(container);
    fireEvent.click(screen.getByRole('button', { name: 'Filters (0)' }));
    await screen.findByRole('dialog', { name: 'Filters' });
    await expectNoAxeViolations(document.body);
    delete document.documentElement.dataset.theme;
  },
);
test('external navigation cancels a stale debounce', async () => {
  const view = show();
  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: 'stale' },
  });
  nav.address = 'group=test&search=shared';
  view.rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      <main>
        <Harness />
      </main>
    </NextIntlClientProvider>,
  );
  await act(() => new Promise((r) => setTimeout(r, 400)));
  expect(nav.replace).not.toHaveBeenCalled();
  expect(screen.getByRole('searchbox')).toHaveValue('shared');
});

test.each(['drep-poll', 'committee'])(
  'poll sorts are exposed only for a poll mechanism (%s)',
  (kind) => {
    show(kind);
    fireEvent.click(screen.getByRole('combobox', { name: /Sort/ }));
    const option = screen.queryByRole('option', {
      name: 'Poll yes share · Descending',
    });
    if (kind === 'drep-poll') expect(option).toBeInTheDocument();
    else expect(option).not.toBeInTheDocument();
  },
);

test.each(['group=elsewhere', 'group=test&cycle=other'])(
  'an external scope navigation cancels an uncommitted draft even when search is unchanged (%s)',
  async (address) => {
    const view = show();
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'stale scope' },
    });
    nav.address = address;
    view.rerender(
      <NextIntlClientProvider locale="en" messages={messages}>
        <main>
          <Harness />
        </main>
      </NextIntlClientProvider>,
    );
    await act(() => new Promise((resolve) => setTimeout(resolve, 400)));
    expect(nav.replace).not.toHaveBeenCalled();
    expect(screen.getByRole('searchbox')).toHaveValue('');
  },
);
