import { screen, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import { ActionAbstract } from '@/components/governance/GovernanceActionIdentity';
import { governanceActionDetailRecord } from '@/services/requests/governanceActionDetail.contract';
import fixture from '../../../cypress/fixtures/governance-action-route.json';
import { renderUi } from './ui/helpers';
const cid = 'bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi';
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
