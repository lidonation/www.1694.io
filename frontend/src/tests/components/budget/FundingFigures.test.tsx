import { NextIntlClientProvider } from 'next-intl';
import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import messages from '../../../../messages/en.json';
import {
  FundingFigures,
  fundingFigure,
} from '@/components/budget/FundingFigures';
import { ActionFundingFigures } from '@/components/governance/GovernanceActionFunding';

const show = (ui: React.ReactNode) =>
  render(
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      {ui}
    </NextIntlClientProvider>,
  );
const figure = (name: string) =>
  screen.getByText(name).nextElementSibling!.textContent!.replace(/\s/g, ' ');

test('a missing amount says why and is never zero', () => {
  show(
    <FundingFigures
      requested={fundingFigure({ value: 0 })}
      awarded={fundingFigure({ availability: 'not published' })}
      distributed={fundingFigure(undefined)}
    />,
  );
  expect(figure('Requested')).toBe('₳ 0.00');
  expect(figure('Awarded')).toBe('Not published');
  expect(figure('Distributed')).toBe('Not imported yet');
});

test('a proposal that no withdrawal pays says so instead of promising an import', () => {
  show(
    <FundingFigures
      requested={fundingFigure({ value: 83478 })}
      awarded={fundingFigure({ availability: 'not awarded' })}
      distributed={fundingFigure({ availability: 'not awarded' })}
    />,
  );
  expect(figure('Requested')).toBe('₳ 83,478.00');
  expect(figure('Awarded')).toBe('No award on chain');
  expect(figure('Distributed')).toBe('No award on chain');
});

const treasury = (over: object) =>
  ({
    withdrawals: [
      { address: 'a', amountLovelace: '600000000000', isScript: true },
      { address: 'b', amountLovelace: '1500000', isScript: false },
    ],
    withdrawalsAvailability: 'measured',
    awarded: { availability: 'measured', amountLovelace: '600001500000' },
    distributed: null,
    ...over,
  }) as never;

test.each([
  ['voting', {}, 'Not decided yet', 'Not decided yet'],
  ['expired', {}, '₳ 0.00', '₳ 0.00'],
  ['enacted', {}, '₳ 600,001.50', 'Not published'],
  [
    'enacted',
    { distributed: { availability: 'measured', value: 250.5 } },
    '₳ 600,001.50',
    '₳ 250.50',
  ],
  [
    'enacted',
    {
      distributed: { availability: 'not published', reason: 'Not matched.' },
      distribution: { basis: 'unmatched' },
    },
    '₳ 600,001.50',
    'Not available',
  ],
] as const)(
  'a %s withdrawal %# states each figure',
  (status, over, awarded, distributed) => {
    show(
      <ActionFundingFigures record={{ status, treasury: treasury(over) }} />,
    );
    expect(figure('Requested')).toBe('₳ 600,001.50');
    expect(figure('Awarded')).toBe(awarded);
    expect(figure('Distributed')).toBe(distributed);
  },
);
