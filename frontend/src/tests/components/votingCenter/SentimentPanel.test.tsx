import { fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { expect, test } from 'vitest';
import {
  SentimentPanel,
  sentimentPanelData,
} from '@/components/votingCenter/SentimentPanel';
import {
  browserNote,
  SentimentNotes,
} from '@/components/votingCenter/SentimentNotes';
import messages from '../../../../messages/en.json';
import { wholeText } from '@/tests/utils/wholeText';
const zero = sentimentPanelData.parse({
  epoch: 100,
  delegators: 412,
  signals: 0,
  counts: { yes: 0, no: 0, abstain: 0 },
  stakeLovelace: { yes: '0', no: '0', abstain: '0' },
  delegatedLovelace: '10000000',
  signalledLovelace: '0',
  confidence: null,
  flags: { disagreement: null, closeLeadPoints: null, differs: null },
  trend: [],
  otherRespondents: 2,
});

test('distinguishes no signals from unavailable data without hiding other respondents', () => {
  const view = (data: typeof zero | null) => (
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
      <SentimentPanel data={data} />
    </NextIntlClientProvider>
  );
  const { rerender } = render(view(zero));
  expect(screen.getByText('No signals yet')).toBeInTheDocument();
  expect(screen.getByText('Other respondents: 2')).toBeInTheDocument();
  expect(screen.queryByText('Trend')).not.toBeInTheDocument();
  rerender(view(null));
  expect(screen.getByText('Sentiment unavailable')).toBeInTheDocument();
  expect(screen.queryByText('No signals yet')).not.toBeInTheDocument();
});

test('exposes labelled choice and epoch tables for signalled data', () => {
  render(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
      <SentimentPanel
        data={{
          ...zero,
          signals: 1,
          counts: { yes: 1, no: 0, abstain: 0 },
          confidence: 'low',
          trend: [{ epoch: 100, counts: { yes: 1, no: 0, abstain: 0 } }],
        }}
      />
    </NextIntlClientProvider>,
  );
  const region = screen.getByRole('region', { name: 'Signals by choice' });
  expect(region).toHaveAttribute('data-table-scroll');
  expect(region).toHaveAttribute('tabindex', '0');
  const choices = within(region).getByRole('table', {
    name: 'Signals by choice',
  });
  expect(choices.parentElement).toBe(region);
  expect(
    within(choices).getByRole('columnheader', { name: 'Stake' }),
  ).toBeInTheDocument();
  expect(
    within(choices).getByRole('rowheader', { name: 'Yes' }),
  ).toBeInTheDocument();
  expect(screen.getByText('Show the trend as a table')).toBeInTheDocument();
  expect(screen.getByText('1 signal')).toBeInTheDocument();
});

test('network sentiment distinguishes headcount and stake and charts only recorded epochs', () => {
  const counts = { yes: 2, no: 1, abstain: 0 };
  render(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
      <SentimentPanel
        audience="network"
        measuredAmong={3418}
        data={{
          ...zero,
          epoch: 1513,
          delegators: 3418,
          signals: 3,
          counts,
          signalledLovelace: '250600000000',
          delegatedLovelace: '345970000000000',
          stakeLovelace: { yes: '250600000000', no: '0', abstain: '0' },
          confidence: 'low',
          trend: [{ epoch: 1513, counts }],
        }}
      />
    </NextIntlClientProvider>,
  );
  const panel = within(
    screen.getByRole('region', { name: 'Network sentiment' }),
  );
  expect(panel.getByText('Low confidence')).toBeVisible();
  expect(panel.getByRole('heading', { name: 'Headcount' })).toBeVisible();
  expect(panel.getByRole('heading', { name: 'Stake' })).toBeVisible();
  expect(
    panel.getByText('3 of 3,418 delegators signalled (0.1%).'),
  ).toBeVisible();
  const choices = screen.getByText('Headcount').parentElement!;
  expect(within(choices).getAllByText('66.7%')).toHaveLength(2);
  expect(
    panel.getByText(wholeText('₳ 250.6K of ₳ 345.97M delegated (0.1%).')),
  ).toBeVisible();
  const disclosure = panel.getByText('Show the trend as a table');
  fireEvent.click(disclosure);
  const region = panel.getByRole('region', { name: 'Signals by epoch' });
  expect(region).toHaveAttribute('data-table-scroll');
  expect(region).toHaveAttribute('tabindex', '0');
  expect(region).not.toContainElement(disclosure);
  const table = within(region).getByRole('table', { name: 'Signals by epoch' });
  expect(table.parentElement).toBe(region);
  const trend = within(table);
  expect(trend.getAllByRole('row')).toHaveLength(2);
  expect(trend.getByRole('rowheader', { name: '1,513' })).toBeVisible();
});

test('network rings draw no arcs for zero stake and stay hidden without signals', () => {
  const view = (data: typeof zero) => (
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
      <SentimentPanel audience="network" measuredAmong={412} data={data} />
    </NextIntlClientProvider>
  );
  const { container, rerender } = render(
    view({
      ...zero,
      signals: 2,
      counts: { yes: 1, no: 1, abstain: 0 },
      confidence: 'low',
      trend: [{ epoch: 100, counts: { yes: 1, no: 1, abstain: 0 } }],
    }),
  );
  const panel = within(
    screen.getByRole('region', { name: 'Network sentiment' }),
  );
  const ring = (name: string) =>
    panel
      .getByRole('heading', { name })
      .parentElement?.querySelectorAll('circle');
  // The track plus one arc per choice with signals; zero stake draws only the track.
  expect(ring('Headcount')).toHaveLength(3);
  expect(ring('Stake')).toHaveLength(1);
  expect(
    within(
      panel.getByRole('heading', { name: 'Stake' }).parentElement!,
    ).getAllByText('0.0%'),
  ).toHaveLength(4);
  expect(container.innerHTML).not.toContain('NaN');
  rerender(view(zero));
  expect(panel.getByText('No signals yet')).toBeVisible();
  expect(panel.queryByRole('heading', { name: 'Headcount' })).toBeNull();
  expect(panel.queryByText('Low confidence')).toBeNull();
  expect(
    panel.getByText('0 of 412 delegators signalled (0.0%).'),
  ).toBeVisible();
});

test('words each flag with translated choices and compact exact ada', () => {
  render(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
      <SentimentPanel
        data={{
          ...zero,
          signals: 96,
          counts: { yes: 59, no: 29, abstain: 8 },
          stakeLovelace: {
            yes: '2070000000000',
            no: '3720000000000',
            abstain: '310000000000',
          },
          signalledLovelace: '6100000000000',
          delegatedLovelace: '6100000000000',
          confidence: 'medium',
          flags: {
            disagreement: { headcount: 'yes', stake: 'no' },
            closeLeadPoints: 4.97,
            differs: null,
          },
        }}
      />
    </NextIntlClientProvider>,
  );
  expect(screen.getByText('Medium confidence')).toBeInTheDocument();
  expect(
    screen.getByText('Yes leads by headcount; No leads by stake.'),
  ).toBeInTheDocument();
  expect(
    screen.getByText('The headcount lead is under 5 percentage points.'),
  ).toBeInTheDocument();
  expect(
    screen.getByText(wholeText('₳ 6.1M of ₳ 6.1M delegated (100.0%).')),
  ).toBeInTheDocument();
});

test('sorts exact stake and searches unlocked text locally without matching the locked placeholder', () => {
  const base = {
    choice: 'yes' as const,
    credential: 'stake_test',
    timestampMs: 1,
  };
  render(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
      <SentimentNotes
        notes={[
          {
            ...base,
            id: 'public',
            visibility: 'public',
            text: 'Public note',
            timestampMs: 2,
            stakeLovelace: '9007199254740992',
          },
          {
            ...base,
            id: 'private',
            visibility: 'private',
            text: 'Private résumé note',
            stakeLovelace: '9007199254740993',
          },
          {
            ...base,
            id: 'locked',
            visibility: 'private',
            text: null,
            stakeLovelace: '1',
          },
        ]}
      />
    </NextIntlClientProvider>,
  );
  expect(screen.getAllByRole('listitem')[0]).toHaveTextContent('Public note');
  fireEvent.click(screen.getByRole('button', { name: 'Sort by stake' }));
  expect(screen.getAllByRole('listitem')[0]).toHaveTextContent(
    'Private résumé note',
  );
  const search = screen.getByRole('searchbox', {
    name: 'Filter notes by keyword',
  });
  fireEvent.change(search, { target: { value: 'RÉSUMÉ' } });
  expect(screen.getAllByRole('listitem')).toHaveLength(1);
  fireEvent.change(search, { target: { value: 'locked' } });
  expect(screen.getByText('No notes match.')).toBeInTheDocument();
});

test('filters notes by choice and shows stake in ada', () => {
  const note = {
    credential: 'stake_test',
    timestampMs: 1,
    visibility: 'public' as const,
  };
  render(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
      <SentimentNotes
        notes={[
          {
            ...note,
            id: 'yes',
            choice: 'yes',
            text: 'In favour',
            stakeLovelace: '1500000',
          },
          {
            ...note,
            id: 'no',
            choice: 'no',
            text: 'Against',
            stakeLovelace: '1',
          },
        ]}
      />
    </NextIntlClientProvider>,
  );
  expect(screen.getAllByRole('listitem')).toHaveLength(2);
  expect(screen.getAllByRole('listitem')[0]).toHaveTextContent('₳');
  expect(screen.getAllByRole('listitem')[0]).not.toHaveTextContent('lovelace');
  fireEvent.click(
    screen.getByRole('combobox', { name: /Filter notes by choice/ }),
  );
  fireEvent.click(screen.getByRole('option', { name: 'No' }));
  expect(screen.getAllByRole('listitem')).toHaveLength(1);
  expect(screen.getAllByRole('listitem')[0]).toHaveTextContent('Against');
});

test('rejects malformed notes at the source boundary', () => {
  const valid = {
    id: 'n',
    choice: 'yes',
    credential: 'stake_test',
    stakeLovelace: '1',
    timestampMs: 1,
    visibility: 'private',
    text: null,
  };
  expect(browserNote.safeParse(valid).success).toBe(true);
  for (const bad of [
    { ...valid, stakeLovelace: '1.5' },
    { ...valid, visibility: 'public' },
    { ...valid, choice: 'maybe' },
  ])
    expect(browserNote.safeParse(bad).success).toBe(false);
});
