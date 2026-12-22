import { render, screen, within, fireEvent } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, test, expect } from 'vitest';
import axe from 'axe-core';
import { CycleFiguresCards } from '@/components/budget/CycleFigures';
import type { CycleFiguresSeed } from '@/services/cycleFigures.schema';
import { chartSample } from '@/tests/fixtures/cycleFigures';
import { chartViewSetting } from '@/lib/settings/definitions';
import { settings } from '@/lib/settings/service';
import messages from '../../../../messages/en.json';

beforeEach(() => settings.reset(chartViewSetting));
const view = (data = chartSample) => (
  <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
    <CycleFiguresCards
      data={data}
      groupName="Sample"
      steps={[{ key: 'submitted', label: 'Submitted' }]}
    />
  </NextIntlClientProvider>
);
test('omits empty series, writes exact numbers and units, and switches the same data to a table', () => {
  const { container } = render(view());
  const disclosure = screen.getByRole('button', {
    name: 'Show the cycle figures',
  });
  expect(
    screen.getByRole('heading', { level: 2, name: 'Cycle figures' }),
  ).toBeVisible();
  expect(disclosure).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(disclosure);
  expect(disclosure).toHaveAttribute('aria-expanded', 'true');
  const card = screen
    .getByRole('heading', { level: 3, name: 'Where proposals dropped out' })
    .closest('article')!;
  expect(within(card).getByText(/Submitted: 194/)).toBeVisible();
  const table = within(card).getByRole('table', { hidden: true });
  expect(table.textContent).toContain('194');
  const toggle = within(card).getByRole('button', { name: /Show as a table/ });
  fireEvent.click(toggle);
  expect(toggle).toHaveAccessibleDescription('Table view is shown.');
  const scrollRegion = within(card).getByRole('region', {
    name: 'Where proposals dropped out',
  });
  expect(scrollRegion).toHaveAttribute('data-table-scroll');
  expect(scrollRegion).toHaveAttribute('tabindex', '0');
  expect(within(scrollRegion).getByRole('table')).toBeVisible();
  expect(container.querySelectorAll('[data-bar-part]').length).toBeGreaterThan(
    0,
  );
});
test('no cards for absent or empty series; measured zero is retained with scan scope', () => {
  const { rerender } = render(
    view({
      ...chartSample,
      summary: { ...chartSample.summary, series: { steps: [] } },
    }),
  );
  expect(screen.queryByRole('heading', { level: 3 })).not.toBeInTheDocument();
  rerender(view());
  fireEvent.click(
    screen.getByRole('button', { name: 'Show the cycle figures' }),
  );
  expect(
    screen.getAllByText('Two distribution transactions only').length,
  ).toBeGreaterThan(0);
  expect(screen.getAllByText(/₳ 0/).length).toBeGreaterThan(0);
});
test('raw collapsed HTML contains every monthly value, units and source dates without opening', () => {
  const html = renderToStaticMarkup(view());
  expect(html).toContain('2026-11-19');
  expect(html).toContain('2025-08');
  expect(html.replace(/\u00a0/g, ' ')).toContain('₳ 1,234,567.123456');
  expect(html).toContain('<table');
});
test.each(['light', 'dark'])(
  'all charts and tables are accessible in %s',
  async (theme) => {
    const { container } = render(<main data-theme={theme}>{view()}</main>);
    expect((await axe.run(container)).violations).toEqual([]);
    fireEvent.click(
      screen.getByRole('button', { name: 'Show the cycle figures' }),
    );
    for (const button of screen.getAllByRole('button', {
      name: /Show as a table/,
    }))
      fireEvent.click(button);
    expect((await axe.run(container)).violations).toEqual([]);
  },
);

test('DAO follows charts with round and combined source cards, keeps quotations out of bars and never totals a failed round', () => {
  const primary = (value: string) => ({
    state: 'measured' as const,
    source: { name: 'Koios', url: 'https://koios.rest', readAt: '2026-11-19' },
    value,
  });
  const makeRound = (cycle: string, value: string) => ({
    group: 'cardano-builder-dao',
    cycle,
    series: {},
    bySource: [
      {
        metric: 'distributed_ada',
        primary: primary(value),
        reports: [],
        reportState: 'no figure from the group' as const,
      },
    ],
  });
  const data = {
    ...chartSample,
    summary: { ...chartSample.summary, group: 'cardano-builder-dao' },
    rounds: [
      makeRound('round-1', '5541336000000'),
      makeRound('round-2', '5682679000000'),
    ],
  };
  const wrapper = (sample: CycleFiguresSeed) => (
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      <CycleFiguresCards
        data={sample}
        groupName="DAO"
        groupReports={[
          {
            metric: 'distributed',
            value: '11.1 M ADA across 34 proposals',
            sourceName: 'DAO track record',
            url: 'https://example.com',
            readAt: '2026-11-19',
            mark: 'reported',
          },
          {
            metric: 'projects',
            value: '29 projects, 18 funded',
            sourceName: 'KPI dashboard',
            url: 'https://example.com/kpi',
            readAt: '2026-11-19',
            mark: 'reported',
          },
        ]}
      />
    </NextIntlClientProvider>
  );
  const { container, rerender } = render(wrapper(data));
  fireEvent.click(
    screen.getByRole('button', { name: 'Show the cycle figures' }),
  );
  const card = screen
    .getByRole('heading', { name: 'Both rounds' })
    .closest('article')!;
  expect(card.textContent?.replace(/\u00a0/g, ' ')).toContain('₳ 11,224,015');
  expect(card.textContent).toContain('11.1 M ADA across 34 proposals');
  expect(card.textContent).toContain('These do not agree');
  expect(
    container.querySelector('[data-cycle-marks]')?.textContent,
  ).not.toContain('11.1 M');
  rerender(wrapper({ ...data, rounds: [data.rounds[0], null] }));
  expect(card.textContent?.replace(/\u00a0/g, ' ')).not.toContain(
    '₳ 11,224,015',
  );
  expect(card.textContent).toContain('The chain figure could not be loaded');
  const mismatched = structuredClone(data);
  if ('value' in mismatched.rounds[1].bySource[0].primary)
    mismatched.rounds[1].bySource[0].primary.source.readAt = '2026-11-20';
  rerender(wrapper(mismatched));
  expect(card.textContent).toContain('read on different dates');
  expect(card.textContent?.replace(/\u00a0/g, ' ')).not.toContain(
    '₳ 11,224,015',
  );
  const failed: CycleFiguresSeed = {
    ...data,
    rounds: [
      data.rounds[0],
      {
        ...data.rounds[1],
        bySource: [
          {
            ...data.rounds[1].bySource[0],
            primary: { state: 'failed', source: null, reason: 'Timed out' },
          },
        ],
      },
    ],
  };
  rerender(wrapper(failed));
  expect(card.textContent).toContain('The chain figure could not be loaded');
  expect(card.textContent).not.toContain('read on different dates');
});

test('named table switch is discoverable and operable by the UI SDK agent', async () => {
  const { createAgent } = await import('@ui-sdk/react/agent');
  const { act } = await import('@testing-library/react');
  render(view());
  fireEvent.click(
    screen.getByRole('button', { name: 'Show the cycle figures' }),
  );
  const agent = createAgent();
  const label = 'Show as a table: Where proposals dropped out';
  expect(agent.snapshot().some((entry) => entry.label === label)).toBe(true);
  await act(async () => {
    const result = await agent.act({
      steps: [{ ref: label, action: 'press' }],
    });
    expect(result, JSON.stringify(result)).toMatchObject({ ok: true });
  });
  expect(
    screen.getByRole('button', {
      name: /Show as a chart: Where proposals dropped out/,
    }),
  ).toHaveAccessibleDescription('Table view is shown.');
});
