import {
  act,
  render,
  fireEvent,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en.json';
import { expectNoAxeViolations } from './ui/helpers';
import { PulseEntry } from '@/components/pulse/PulseEntry';
import type { ActivityItem } from '../../../types/activity';
import { wholeText } from '@/tests/utils/wholeText';
vi.mock('@/navigation', () => ({
  Link: ({ children, ...props }: React.ComponentProps<'a'>) => (
    <a {...props}>{children}</a>
  ),
}));
const group: ActivityItem = {
  kind: 'delegation_group',
  id: '2026-07-07',
  day: '2026-07-07',
  timestamp: '2026-07-07T01:00:00Z',
  epoch: 640,
  time: '1',
  cursor: 'g',
  drep: null,
  count: 14,
  drepCount: 9,
  amountAda: '4200.25',
};
const member = (id: string, drep = 'alice'): ActivityItem => ({
  ...group,
  kind: 'delegation',
  id,
  cursor: id,
  count: undefined,
  stakeAddress: `stake_${id}`,
  amountAda: '123.5',
  drep: { id: drep, name: drep === 'alice' ? 'Alice' : null },
});
const ui = (item = group, drep?: string) => (
  <NextIntlClientProvider locale="en" messages={messages}>
    <PulseEntry
      item={item}
      active
      index={0}
      count={1}
      fresh={false}
      drepFilter={drep}
    />
  </NextIntlClientProvider>
);
function delegationStatus() {
  return screen
    .getAllByRole('status')
    .find((node) => /delegations/i.test(node.textContent ?? ''))!;
}

afterEach(() => vi.unstubAllGlobals());
const automaticOptions = [
  ['drep_always_abstain', 'Always Abstain'],
  ['drep_always_no_confidence', 'Always No Confidence'],
] as const;

test.each(automaticOptions)(
  'shows the on-chain name and automatic option badge for %s',
  (id, name) => {
    render(ui(member('special', id)));
    expect(
      screen.getByRole('link', { name: new RegExp(name) }),
    ).toHaveAttribute('href', `/dreps/${id}/timeline`);
    expect(screen.getByText(name)).toBeVisible();
    expect(screen.getByText('Automatic option')).toBeVisible();
    expect(screen.queryByText('No name provided')).not.toBeInTheDocument();
    expect(screen.queryByText(`(${id})`)).not.toBeInTheDocument();
  },
);

test('expanded bundles distinguish automatic options from unnamed DReps', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        items: [
          ...automaticOptions.map(([id]) => member(id, id)),
          member('unnamed', 'unnamed-drep'),
        ],
        nextCursor: null,
      }),
    }),
  );
  render(ui());
  fireEvent.click(screen.getByRole('button', { name: /Show all 14 small/ }));
  for (const [id, name] of automaticOptions) {
    expect(await screen.findByRole('link', { name })).toHaveAttribute(
      'href',
      `/dreps/${id}/timeline`,
    );
    expect(screen.queryByText(id)).not.toBeInTheDocument();
  }
  expect(screen.getAllByText('Automatic option')).toHaveLength(2);
  expect(screen.getByText('No name provided')).toBeVisible();
  expect(screen.getByRole('link', { name: /unnamed-drep/ })).toBeVisible();
});

test.each(['vote', 'note', 'delegation', 'delegation_group'] as const)(
  'exposes the %s rail and its event kind',
  (kind) => {
    const { container } = render(ui({ ...group, kind }));
    const rail =
      kind === 'delegation_group'
        ? 'data-pulse-group-rail'
        : 'data-timeline-rail';
    expect(
      container.querySelector(`[data-pulse-kind="${kind}"] [${rail}]`),
    ).toBeInTheDocument();
  },
);

test('Pulse summary has UTC origin, exact shared floor, signed total and plural DRep count without fetching', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const view = render(ui());
  expect(screen.getByText('Delegations · on chain')).toBeVisible();
  expect(screen.getByText('7 July, UTC day')).toBeVisible();
  expect(
    screen.getByRole('heading', { name: '14 small delegations' }),
  ).toBeVisible();
  expect(screen.getByText(wholeText('Under ₳ 500 each'))).toBeVisible();
  expect(screen.getByText('to 9 DReps')).toBeVisible();
  expect(screen.getByText(/₳\s4,200.25/)).toBeVisible();
  expect(fetch).not.toHaveBeenCalled();
  await expectNoAxeViolations(view.container);
  view.rerender(ui({ ...group, day: undefined, count: 1, drepCount: 1 }));
  expect(
    screen.getByRole('heading', { name: '1 small delegation' }),
  ).toBeVisible();
  expect(screen.getByText('to 1 DRep')).toBeVisible();
});
test('lazy pages retain DRep scope, retry in place, freeze open members across summary updates and refresh on reopen', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce({ ok: false })
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ items: [member('1')], nextCursor: 'older' }),
    })
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        items: [{ ...member('2'), drep: { id: 'alice', name: null } }],
        nextCursor: null,
      }),
    })
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ items: [member('new')], nextCursor: null }),
    });
  vi.stubGlobal('fetch', fetch);
  const view = render(ui(group, 'alice'));
  const trigger = screen.getByRole('button', {
    name: 'Show all 14 small delegations for 7 July, UTC day',
  });
  trigger.focus();
  fireEvent.click(trigger);
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('link', { name: /Alice/ })).toHaveAttribute(
    'href',
    '/dreps/alice/timeline',
  );
  const query = new URL(fetch.mock.calls[0][0], 'https://test').searchParams;
  expect(query.get('drep')).toBe('alice');
  expect(query.get('limit')).toBe('10');
  fireEvent.click(
    screen.getByRole('button', { name: 'Show more delegations' }),
  );
  expect(await screen.findByText('No name provided')).toBeVisible();
  expect(screen.getAllByText('alice')[0]).toBeVisible();
  expect(
    new URL(fetch.mock.calls[2][0], 'https://test').searchParams.get('cursor'),
  ).toBe('older');
  trigger.focus();
  view.rerender(ui({ ...group, count: 15, amountAda: '4300' }, 'alice'));
  expect(
    screen.getByRole('heading', { name: '15 small delegations' }),
  ).toBeVisible();
  expect(trigger).toHaveFocus();
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(screen.getAllByText('stake_1')[0]).toBeVisible();
  fireEvent.click(trigger);
  fireEvent.click(trigger);
  expect((await screen.findAllByText('stake_new'))[0]).toBeVisible();
  expect(screen.queryByText('stake_1')).toBeNull();
});
test('closing a pending list cancels the request and ignores its late result', async () => {
  let finish!: (v: unknown) => void;
  const fetch = vi.fn(
    (_url: string, _options: RequestInit) =>
      new Promise((r) => {
        finish = r;
      }),
  );
  vi.stubGlobal('fetch', fetch);
  render(ui());
  const trigger = screen.getByRole('button', { name: /Show all 14 small/ });
  fireEvent.click(trigger);
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  const signal = fetch.mock.calls[0][1].signal;
  fireEvent.click(trigger);
  await waitFor(() => expect(signal.aborted).toBe(true));
  await act(async () =>
    finish({
      ok: true,
      json: async () => ({ items: [member('late')], nextCursor: null }),
    }),
  );
  expect(screen.queryByText('stake_late')).toBeNull();
});
test('a malformed group day renders without crashing and without a day in the trigger name', () => {
  vi.stubGlobal('fetch', vi.fn());
  render(ui({ ...group, day: 'not-a-day' }));
  expect(
    screen.getByRole('heading', { name: '14 small delegations' }),
  ).toBeVisible();
  expect(screen.getByRole('button', { name: 'Show all 14' })).toBeVisible();
  expect(screen.queryByText(/UTC day/)).toBeNull();
});
test('keyboard focus stays on Show more while loading and returns to the trigger after the last page', async () => {
  let finish!: (v: unknown) => void;
  const fetch = vi
    .fn()
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ items: [member('1')], nextCursor: 'older' }),
    })
    .mockImplementationOnce(
      () =>
        new Promise((r) => {
          finish = r;
        }),
    );
  vi.stubGlobal('fetch', fetch);
  render(ui());
  const trigger = screen.getByRole('button', { name: /Show all 14 small/ });
  fireEvent.click(trigger);
  const more = await screen.findByRole('button', {
    name: 'Show more delegations',
  });
  more.focus();
  fireEvent.click(more);
  await waitFor(() => expect(more).toHaveAttribute('aria-disabled', 'true'));
  expect(more).toHaveFocus();
  expect(delegationStatus()).toHaveTextContent('Loading delegations…');
  await act(async () =>
    finish({
      ok: true,
      json: async () => ({ items: [member('2')], nextCursor: null }),
    }),
  );
  expect((await screen.findAllByText('stake_2'))[0]).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Show more delegations' }),
  ).toBeNull();
  expect(trigger).toHaveFocus();
});
test('a failed later page moves focus from Show more to Try again and announces the failure', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ items: [member('1')], nextCursor: 'older' }),
    })
    .mockResolvedValueOnce({ ok: false });
  vi.stubGlobal('fetch', fetch);
  render(ui());
  fireEvent.click(screen.getByRole('button', { name: /Show all 14 small/ }));
  const more = await screen.findByRole('button', {
    name: 'Show more delegations',
  });
  more.focus();
  fireEvent.click(more);
  const retry = await screen.findByRole('button', { name: 'Try again' });
  await waitFor(() => expect(retry).toHaveFocus());
  expect(delegationStatus()).toHaveTextContent('Could not load delegations.');
  expect(screen.getAllByText('stake_1')[0]).toBeVisible();
});
test('reopening never shows the previous session members while the fresh read is pending', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ items: [member('1')], nextCursor: null }),
    })
    .mockImplementationOnce(() => new Promise(() => {}));
  vi.stubGlobal('fetch', fetch);
  render(ui());
  const trigger = screen.getByRole('button', { name: /Show all 14 small/ });
  fireEvent.click(trigger);
  expect((await screen.findAllByText('stake_1'))[0]).toBeVisible();
  fireEvent.click(trigger);
  fireEvent.click(trigger);
  expect(screen.queryByText('stake_1')).toBeNull();
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  expect(screen.queryByText('stake_1')).toBeNull();
});
