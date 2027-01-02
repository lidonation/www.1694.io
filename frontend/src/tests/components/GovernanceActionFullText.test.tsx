import { screen, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { ActionAbstract } from '@/components/governance/GovernanceActionIdentity';
import { GovernanceActionTabs } from '@/components/governance/GovernanceActionTabs';
import { governanceActionDetailRecord } from '@/services/requests/governanceActionDetail.contract';
import fixture from '../../../cypress/fixtures/governance-action-route.json';
import { renderUi } from './ui/helpers';
import { stubContentHeight } from '../utils/contentHeight';
const address = vi.hoisted(() => ({ pathname: '/en' }));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  usePathname: () => address.pathname,
}));
vi.mock('@/components/actionWork/WorkDone', () => ({
  WorkDone: () => <p>The work</p>,
}));
const cid = 'bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi';
vi.mock('@/navigation', async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ refresh: () => {} }),
}));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const record = () =>
  governanceActionDetailRecord.parse(structuredClone(fixture.record));
test('all published sections render completely and safely, with the IPFS reading link', () => {
  const r = record();
  r.anchor.url = `https://ipfs.io/ipfs/${cid}/proposal.json`;
  r.anchor.abstract = 'Published **abstract**.';
  const motivation = `${'Complete published paragraph.\n\n'.repeat(250)}Last motivation sentence.`;
  Object.assign(r.anchor, {
    motivation,
    rationale:
      '# Published rationale\n\n**Important Notes:**\n\n<script>alert(1)</script>\n\n[Unsafe](javascript:alert)\n\n![Remote](https://tracker.example/pixel.png)\n\nFinal rationale sentence.',
  });
  const { container } = renderUi(<ActionAbstract record={r} />);
  expect(
    screen.getByRole('heading', { name: 'Motivation', level: 3 }),
  ).toBeVisible();
  expect(
    screen.getByRole('heading', { name: 'Rationale', level: 3 }),
  ).toBeVisible();
  expect(
    screen.getByRole('heading', { name: 'Published rationale', level: 4 }),
  ).toBeVisible();
  expect(screen.getByText('Last motivation sentence.')).toBeVisible();
  expect(screen.getByText('Final rationale sentence.')).toBeVisible();
  expect(
    container.textContent?.match(/Complete published paragraph\./g),
  ).toHaveLength(250);
  expect(container.querySelectorAll('strong')).toHaveLength(2);
  expect(
    container.querySelector('script, img, a[href^="javascript:"]'),
  ).toBeNull();
  expect(
    screen.getByText('Final rationale sentence.').closest('[translate="no"]'),
  ).toHaveAttribute('lang', 'und');
  expect(screen.getByRole('link', { name: /Read on ipfs/ })).toHaveAttribute(
    'href',
    `https://ipfs.2lovelaces.com/cid/${cid}/proposal.json`,
  );
  expect(
    within(
      screen.getByRole('region', { name: 'What it asks for' }),
    ).getAllByRole('heading', { level: 3 }),
  ).toHaveLength(3);
});
test('published tables render within the full-width rationale', () => {
  const r = record();
  r.anchor.rationale =
    '| Proposal ID | Total Budget |\n| :--- | ---: |\n| [Action](https://example.test/action) | **₳3,810,423** |';
  renderUi(<ActionAbstract record={r} />);
  const table = screen.getByRole('table');
  expect(
    within(table).getByRole('columnheader', { name: 'Proposal ID' }),
  ).toBeVisible();
  expect(within(table).getByRole('link', { name: /Action/ })).toBeVisible();
  const scroller = screen.getByRole('region', { name: 'Table' });
  expect(scroller).toContainElement(table);
  expect(scroller).toHaveAttribute('tabindex', '0');
  expect(scroller).toHaveAttribute('data-table-scroll');
  expect(scroller.querySelector(':scope > table > thead')).toBeInTheDocument();
  expect(table.closest('[translate="no"]')).toHaveClass('w-full');
  expect(table.closest('[translate="no"]')).not.toHaveClass('max-w-prose');
});

test('old API records remain valid without inventing unpublished sections', () => {
  const r = record();
  renderUi(<ActionAbstract record={r} />);
  expect(screen.queryByRole('heading', { name: 'Motivation' })).toBeNull();
  expect(screen.queryByRole('heading', { name: 'Rationale' })).toBeNull();
});

test.each([
  ['mismatch', 'danger'],
  [null, null],
] as const)(
  'a long text is capped with all of it in the page; its warnings and file link stay outside (%s)',
  (state, alert) => {
    stubContentHeight(5000);
    const r = record();
    Object.assign(r.anchor, {
      state,
      motivation: `${'A published paragraph.\n\n'.repeat(50)}The last words.`,
    });
    renderUi(<ActionAbstract record={r} />);
    const box = document.querySelector<HTMLElement>('[data-capped]')!;
    expect(
      screen.getByRole('button', { name: 'Read the full text' }),
    ).toHaveAttribute('aria-expanded', 'false');
    expect(box).toContainElement(screen.getByText('The last words.'));
    expect(box).toContainElement(
      screen.getByRole('heading', { name: 'Abstract' }),
    );
    for (const outside of [
      alert
        ? screen.getByText('The anchor file does not match its hash')
        : screen.getByText(/^The anchor has not been verified/),
      screen.getByText(/^Shown as published/),
      screen.getByRole('link', { name: /Open the anchor file/ }),
    ])
      expect(box).not.toContainElement(outside);
  },
);

test('a text that could not be loaded is not capped', () => {
  stubContentHeight(5000);
  const r = record();
  r.anchor.state = 'unreachable';
  renderUi(<ActionAbstract record={r} />);
  expect(document.querySelector('[data-capped]')).toBeNull();
  expect(
    screen.queryByRole('button', { name: 'Read the full text' }),
  ).toBeNull();
});

test('an open action has no tabs, and a funded one keeps its full text in the page behind Work done', () => {
  stubContentHeight(5000);
  const r = record();
  r.anchor.motivation = `${'A published paragraph.\n\n'.repeat(50)}The last words.`;
  const open = renderUi(<GovernanceActionTabs record={r} />);
  expect(screen.queryByRole('tab')).toBeNull();
  expect(screen.getByText('The last words.')).toBeVisible();
  open.unmount();

  const funded = { ...r, status: 'enacted', type: 'treasury-withdrawal' };
  address.pathname = `/en/cardano-governance-actions/${r.id}/work`;
  renderUi(<GovernanceActionTabs record={funded as typeof r} />);
  expect(screen.getByText('The work')).toBeVisible();
  expect(screen.getByText('The last words.')).toBeInTheDocument();
  expect(screen.getByText('The last words.')).not.toBeVisible();
});
