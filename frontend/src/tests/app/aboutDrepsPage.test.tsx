import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import { createAgent } from '@ui-sdk/react/agent';
import Page from '@/components/learn/AboutDreps';
import { expectNoAxeViolations } from '../components/ui/helpers';
import en from '../../../messages/en.json';
import de from '../../../messages/de.json';
import ja from '../../../messages/ja.json';
import sw from '../../../messages/sw.json';
import viMessages from '../../../messages/vi.json';
import zh from '../../../messages/zh.json';

const state = vi.hoisted(() => ({
  connected: false,
  stake: 'stake1alice',
  owner: false,
  ownershipLoading: false,
  ownershipError: false,
  profile: 'drep1owner',
  delegated: 'drep1delegate' as string | null,
  loading: false,
  error: false,
  name: 'Ada Lovelace',
  active: true,
  retired: false,
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  usePathname: () => '/en/dreps',
  useParams: () => ({ locale: 'en' }),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({
    wallet: {
      isConnected: state.connected,
      stakeKey: state.stake,
      dRepIdBech32: 'drep1wallet',
      stakeKeyBech32: state.stake,
    },
    user: { dRepProfilesClaimed: [{ claimedDRepBech32: state.profile }] },
    setCurrentLocale: vi.fn(),
  }),
}));
vi.mock('@/hooks/useGetOwnership', () => ({
  useGetOwnership: () => ({
    ownership: { result: state.owner },
    isOwnershipLoading: state.ownershipLoading,
    isError: state.ownershipError,
  }),
}));
vi.mock('@/hooks/useGetAdaHolderCurrentDelegationQuery', () => ({
  useGetAdaHolderCurrentDelegationQuery: () => ({
    currentDelegation: state.delegated ? { drep_view: state.delegated } : null,
    isCurrentDelegationLoading: state.loading,
    isCurrentDelegationError: state.error,
  }),
}));
vi.mock('@/hooks/useGetSingleDRepQuery', () => ({
  useGetSingleDRepQuery: () => ({
    dRep: {
      drep_name: state.name,
      active: state.active,
      retired: state.retired,
    },
  }),
}));
const catalogs = { en, de, ja, sw, vi: viMessages, zh };
function view(locale: keyof typeof catalogs = 'en') {
  return render(
    <NextIntlClientProvider locale={locale} messages={catalogs[locale]}>
      <Page />
    </NextIntlClientProvider>,
  );
}
beforeEach(() => {
  Object.assign(state, {
    connected: false,
    owner: false,
    ownershipLoading: false,
    ownershipError: false,
    delegated: 'drep1delegate',
    loading: false,
    error: false,
    active: true,
    retired: false,
  });
});

test('visitor sees the board copy, all seven action types, three steps and plain Learn breadcrumb', async () => {
  const { container } = view();
  expect(
    screen.getByRole('heading', { level: 1, name: 'About DReps' }),
  ).toBeVisible();
  const breadcrumbs = screen.getByRole('navigation', { name: 'Breadcrumb' });
  expect(within(breadcrumbs).getByText('Learn').tagName).toBe('SPAN');
  expect(
    within(breadcrumbs).getByRole('link', { name: 'Home' }),
  ).toHaveAttribute('href', '/en');
  expect(screen.getAllByRole('heading').map((h) => h.tagName)).toEqual([
    'H1',
    'H2',
    'H2',
    'H2',
    'H2',
    'H2',
  ]);
  expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(8);
  for (const action of Object.values(en.learn.aboutDreps.actions))
    expect(
      within(screen.getByRole('table')).getByText(action.label),
    ).toBeVisible();
  expect(
    screen.getByRole('list', { name: 'How delegation works' }).children,
  ).toHaveLength(3);
  expect(screen.getByRole('status')).toHaveTextContent(
    en.learn.aboutDreps.alertBody,
  );
  expect(
    screen.getByRole('link', { name: 'Browse all DReps' }),
  ).toHaveAttribute('href', '/en/dreps/list');
  const govtool = screen.getByRole('link', { name: /Register on GovTool/ });
  expect(govtool).toHaveAttribute(
    'href',
    'https://preview.gov.tools/register_drep',
  );
  expect(govtool).toHaveAttribute('target', '_blank');
  expect(govtool).toHaveAttribute('rel', expect.stringContaining('noopener'));
  await expectNoAxeViolations(container);
});
test('connected wallet links to its real delegate timeline and can change DRep', () => {
  state.connected = true;
  view();
  expect(
    screen.getByRole('heading', { name: 'Your delegation' }),
  ).toBeVisible();
  expect(
    screen.getByText(
      en.learn.aboutDreps.delegationBody.replace('{name}', 'Ada Lovelace'),
    ),
  ).toBeVisible();
  expect(
    screen.getByRole('link', { name: 'View their timeline' }),
  ).toHaveAttribute('href', '/en/dreps/drep1delegate/timeline');
  expect(screen.getByRole('link', { name: 'Change DRep' })).toHaveAttribute(
    'href',
    '/en/dreps/list',
  );
});
test('only a verified owner gets edit/write actions and no registration or contents entry', async () => {
  state.connected = true;
  state.owner = true;
  const { container } = view();
  expect(
    screen.getByRole('link', { name: 'Edit your profile' }),
  ).toHaveAttribute('href', '/en/dreps/workflow/profile/update/step1');
  expect(screen.getByRole('link', { name: 'Write a note' })).toHaveAttribute(
    'href',
    '/en/dreps/workflow/notes/new',
  );
  expect(screen.queryByText('Become a DRep')).not.toBeInTheDocument();
  expect(
    screen.queryByRole('link', { name: /GovTool/ }),
  ).not.toBeInTheDocument();
  await expectNoAxeViolations(container);
});
test('ownership does not imply an active profile', () => {
  state.connected = true;
  state.owner = true;
  state.retired = true;
  view();
  expect(screen.getByText('Your profile: Retired')).toBeVisible();
  expect(screen.queryByText('Your profile: Active')).not.toBeInTheDocument();
});
test.each(['loading', 'error'] as const)(
  'an unconfirmed ownership %s never grants owner UI',
  (flag) => {
    state.connected = true;
    state.owner = true;
    state.ownershipLoading = flag === 'loading';
    state.ownershipError = flag === 'error';
    view();
    expect(
      screen.queryByRole('link', { name: 'Edit your profile' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Become a DRep' }),
    ).toBeVisible();
  },
);
test.each(['empty', 'loading', 'error', 'special', 'no-confidence'] as const)(
  'delegation %s never invents a profile destination',
  (kind) => {
    state.connected = true;
    state.delegated = null;
    if (kind === 'special') state.delegated = 'drep_always_abstain';
    if (kind === 'no-confidence') state.delegated = 'drep_always_no_confidence';
    state.loading = kind === 'loading';
    state.error = kind === 'error';
    view();
    expect(
      screen.queryByRole('link', { name: 'View their timeline' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Change DRep' })).toHaveAttribute(
      'href',
      '/en/dreps/list',
    );
    if (kind === 'empty')
      expect(screen.getByText(en.learn.aboutDreps.noDelegation)).toBeVisible();
    if (kind === 'loading')
      expect(screen.getByText(en.learn.aboutDreps.loading)).toBeVisible();
    if (kind === 'error')
      expect(screen.getByText(en.learn.aboutDreps.unavailable)).toBeVisible();
    if (kind === 'special')
      expect(screen.getByText(/Always abstain/)).toBeVisible();
    if (kind === 'no-confidence')
      expect(screen.getByText(/Always no confidence/)).toBeVisible();
  },
);
test('disconnected wallets ignore cached ownership and delegation', () => {
  state.owner = true;
  view();
  expect(screen.getByRole('heading', { name: 'Choose a DRep' })).toBeVisible();
  expect(
    screen.queryByRole('link', { name: 'View their timeline' }),
  ).not.toBeInTheDocument();
});
test.each(Object.keys(catalogs) as (keyof typeof catalogs)[])(
  '%s renders translated page copy without missing messages',
  (locale) => {
    view(locale);
    const copy = catalogs[locale].learn.aboutDreps;
    expect(
      screen.getByRole('heading', { level: 1, name: copy.title }),
    ).toBeVisible();
    expect(screen.getByText(copy.lead)).toBeVisible();
    expect(Object.keys(copy).sort()).toEqual(
      Object.keys(en.learn.aboutDreps).sort(),
    );
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(
      8,
    );
  },
);
test('contents is named for keyboard and agent use, Escape restores focus', async () => {
  view();
  const trigger = screen.getByRole('button', { name: 'On this page' });
  act(() => trigger.focus());
  fireEvent.keyDown(trigger, { key: 'ArrowDown' });
  await act(() => new Promise((resolve) => setTimeout(resolve, 30)));
  const menu = screen.getByRole('menu');
  expect(within(menu).getAllByRole('menuitem')).toHaveLength(5);
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  await act(() => new Promise((resolve) => setTimeout(resolve, 30)));
  expect(trigger).toHaveFocus();
  const agent = createAgent();
  expect(JSON.stringify(agent.snapshot())).toContain('On this page');
});
