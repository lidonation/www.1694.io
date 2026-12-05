import { fireEvent, screen, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import { MboGroupCard } from '@/components/mbos/MboGroupCard';
import { mboGroupsSchema } from '@/lib/mboGroups';
import catalogue from '../../../backend/src/funding-groups/data/catalogue-v2.json';
import { closed, lump, open } from './fixtures/cycleSummary';
import { renderUi } from './components/ui/helpers';

const base = { ...catalogue.groups[0], cycles: [], defaultCycle: null };
test.each([
  [closed, 'Historical', ['Awarded', 'Paid to vendors']],
  [lump, 'Current', ['Lump sum received', 'Distributed to recipients']],
  [open, 'Current', ['Submissions', 'Requested']],
] as const)(
  'renders $0.kind sourced headline figures with the correct cycle scope',
  (summary, scope, labels) => {
    const figures = {
      ...summary,
      scope,
      cycle: { slug: 'fixture-cycle', label: 'Fixture cycle', state: 'closed' },
    };
    const [group] = mboGroupsSchema.parse([
      {
        ...base,
        fundingSummary:
          scope === 'Historical'
            ? {
                state: 'unavailable',
                model: 'per-proposal',
                label: 'Current cycle unavailable',
                reason: 'Dates not confirmed.',
                historical: figures,
              }
            : {
                state: 'available',
                model:
                  summary.kind === 'lump-sum' ? 'lump-sum' : 'per-proposal',
                current: figures,
              },
      },
    ]);
    renderUi(<MboGroupCard group={group} groups={[group]} />);
    for (const label of labels)
      expect(screen.getByText(label, { selector: 'dt' })).toBeVisible();
    expect(screen.getByText(`${scope}:`, { exact: false })).toBeVisible();
    if (scope === 'Historical')
      expect(screen.getByText('Current cycle unavailable')).toBeVisible();
    expect(screen.getAllByRole('figure').length).toBeGreaterThanOrEqual(2);
    expect(
      screen.getAllByRole('link', { name: /Koios/ }).length,
    ).toBeGreaterThan(0);
    expect(screen.getAllByText(/19 November 2026/).length).toBeGreaterThan(0);
  },
);

test('source disclosure includes identity and independently sourced roles; broken logo stays neutral', () => {
  const [group] = mboGroupsSchema.parse([base]);
  const { container } = renderUi(
    <MboGroupCard group={group} groups={[group]} />,
  );
  fireEvent.error(container.querySelector('img')!);
  expect(container.querySelector('[data-logo-placeholder]')).not.toBeNull();
  fireEvent.click(
    screen.getByRole('button', { name: 'Sources for Intersect' }),
  );
  expect(screen.getByRole('link', { name: /Identity/ })).toHaveAttribute(
    'href',
    group.identitySource?.url,
  );
  expect(screen.getByRole('link', { name: /Administrator/ })).toHaveAttribute(
    'href',
    group.fundingRoles.administrator.evidence?.[0].url,
  );
  expect(
    within(screen.getByRole('article')).getAllByText(/2026/).length,
  ).toBeGreaterThan(0);
});

test('a broken logo does not suppress a different group logo on the reused identity', async () => {
  const { render } = await import('@testing-library/react');
  const { GroupCardIdentity } =
    await import('@/components/proposals/GroupCardIdentity');
  const first = mboGroupsSchema.parse([base])[0];
  const second = mboGroupsSchema.parse([
    { ...catalogue.groups[1], cycles: [], defaultCycle: null },
  ])[0];
  const { container, rerender } = render(
    <GroupCardIdentity
      logo={first.logo}
      name={first.name}
      kindLabel={first.kindLabel}
    />,
  );
  fireEvent.error(container.querySelector('img')!);
  expect(container.querySelector('[data-logo-placeholder]')).not.toBeNull();
  rerender(
    <GroupCardIdentity
      logo={second.logo}
      name={second.name}
      kindLabel={second.kindLabel}
    />,
  );
  expect(container.querySelector('[data-logo-placeholder]')).toBeNull();
  expect(container.querySelectorAll('img').length).toBeGreaterThan(0);
});
