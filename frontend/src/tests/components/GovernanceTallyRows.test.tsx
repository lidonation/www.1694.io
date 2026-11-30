import fs from 'node:fs';
import path from 'node:path';
import { screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { expect, test } from 'vitest';
import { GovernanceTallyRows } from '@/components/governance/GovernanceTallyRows';
import type {
  BodyTally,
  GovernanceTally,
} from '../../../types/governance-tally';
import messages from '../../../messages/en.json';
import { expectNoAxeViolations, renderUi } from './ui/helpers';

const row = (fields: Partial<BodyTally> = {}): BodyTally => ({
  body: 'drep',
  yes: 999,
  no: 999,
  abstain: 999,
  yesStakeLovelace: '1',
  noStakeLovelace: '1000',
  abstainStakeLovelace: null,
  yesPercentage: 58.4,
  noPercentage: 41.6,
  threshold: 67,
  membersSeated: null,
  seatedYes: null,
  seatedNo: null,
  seatedAbstain: null,
  availability: [],
  ...fields,
});
const tally = (fields: Partial<GovernanceTally> = {}): GovernanceTally => ({
  votingBodies: ['drep'],
  tallies: [row()],
  tallyState: 'open',
  bootstrapPhase: false,
  evaluationEpoch: 600,
  securityRelevant: false,
  ...fields,
});

test('renders exactly the listed bodies in order, using API figures, with one labelled group', async () => {
  const { container } = renderUi(
    <GovernanceTallyRows
      tally={tally({
        votingBodies: ['spo', 'drep'],
        tallies: [
          row(),
          row({ body: 'spo', threshold: 51 }),
          row({ body: 'committee' }),
        ],
      })}
    />,
  );
  const group = screen.getByRole('group', { name: 'Tally so far' });
  expect(
    within(group)
      .getAllByRole('listitem')
      .map((n) => n.textContent),
  ).toEqual([
    'Stake pools58.4% Yes · 41.6% No · threshold 51%',
    'DReps58.4% Yes · 41.6% No · threshold 67%',
  ]);
  expect(screen.queryByText('Constitutional Committee')).toBeNull();
  expect(within(group).queryByRole('heading')).toBeNull();
  expect(container.querySelector('[data-tally-bar]')).toHaveAttribute(
    'aria-hidden',
    'true',
  );
  await expectNoAxeViolations(container);
});

test.each([
  ['final', 'Final tally'],
  ['unknown', 'Tally'],
] as const)('labels %s as %s', (state, label) => {
  renderUi(<GovernanceTallyRows tally={tally({ tallyState: state })} />);
  expect(screen.getByRole('group', { name: label })).toBeInTheDocument();
});

test('committee uses eligible seated counts, names abstention, keeps precise threshold', () => {
  renderUi(
    <GovernanceTallyRows
      tally={tally({
        votingBodies: ['committee'],
        tallies: [
          row({
            body: 'committee',
            membersSeated: 7,
            seatedYes: 5,
            seatedNo: 1,
            seatedAbstain: 1,
            yesPercentage: 83.333333,
            noPercentage: 16.666666,
            threshold: 66.67,
          }),
        ],
      })}
    />,
  );
  expect(
    screen.getByText(
      '5 of 7 members Yes · 1 No · 1 abstained · threshold 66.67%',
    ),
  ).toBeInTheDocument();
});

test.each([
  'yesPercentage',
  'noPercentage',
  'membersSeated',
  'seatedYes',
  'seatedNo',
  'seatedAbstain',
] as const)('missing committee %s never falls back to cast counts', (field) => {
  const { container } = renderUi(
    <GovernanceTallyRows
      tally={tally({
        votingBodies: ['committee'],
        tallies: [
          row({
            body: 'committee',
            membersSeated: 7,
            seatedYes: 5,
            seatedNo: 2,
            seatedAbstain: 0,
            [field]: null,
          }),
        ],
      })}
    />,
  );
  expect(
    screen.getByText('Tally unavailable · threshold 67%'),
  ).toBeInTheDocument();
  expect(container.querySelector('[data-tally-bar]')).toBeNull();
});

test('no abstention fragment for zero, and a zero yes segment is absent', () => {
  const { container } = renderUi(
    <GovernanceTallyRows
      tally={tally({
        votingBodies: ['committee'],
        tallies: [
          row({
            body: 'committee',
            membersSeated: 7,
            seatedYes: 0,
            seatedNo: 7,
            seatedAbstain: 0,
            yesPercentage: 0,
            noPercentage: 100,
            threshold: 0,
          }),
        ],
      })}
    />,
  );
  expect(
    screen.getByText('0 of 7 members Yes · 7 No · threshold 0%'),
  ).toBeInTheDocument();
  expect(container.querySelector('[data-tally-segment="yes"]')).toBeNull();
  expect(
    container.querySelector('[data-tally-segment="no"]'),
  ).toBeInTheDocument();
  expect(container.querySelector('[data-tally-threshold]')).toBeInTheDocument();
});

test.each([null, 0] as const)(
  'distinguishes null from zero percentages (%s)',
  (value) => {
    const { container } = renderUi(
      <GovernanceTallyRows
        tally={tally({
          tallies: [
            row({
              yesPercentage: value,
              noPercentage: value === null ? null : 100,
              threshold: null,
            }),
          ],
        })}
      />,
    );
    expect(
      screen.getByText(
        value === null
          ? 'Tally unavailable · threshold unavailable'
          : '0.0% Yes · 100.0% No · threshold unavailable',
      ),
    ).toBeInTheDocument();
    expect(!!container.querySelector('[data-tally-bar]')).toBe(value !== null);
    expect(container.querySelector('[data-tally-threshold]')).toBeNull();
  },
);

test('info keeps the bar but never a threshold marker, bootstrap replaces both messages', () => {
  const { container, unmount } = renderUi(
    <GovernanceTallyRows infoAction tally={tally()} />,
  );
  expect(
    screen.getByText('58.4% Yes · 41.6% No · no threshold for info actions'),
  ).toBeInTheDocument();
  expect(container.querySelector('[data-tally-bar]')).toBeInTheDocument();
  expect(container.querySelector('[data-tally-threshold]')).toBeNull();
  unmount();
  const next = renderUi(
    <GovernanceTallyRows tally={tally({ bootstrapPhase: true })} />,
  );
  expect(
    screen.getByText(
      'Not counted: this action was decided in the bootstrap phase, before DRep votes counted.',
    ),
  ).toBeInTheDocument();
  expect(next.container.querySelector('[data-tally-bar]')).toBeNull();
  expect(screen.queryByText(/threshold/)).toBeNull();
});

test('reader locale controls percentages and threshold decimal precision', () => {
  renderUi(
    <NextIntlClientProvider locale="de" messages={messages}>
      <GovernanceTallyRows
        tally={tally({ tallies: [row({ threshold: 66.67 })] })}
      />
    </NextIntlClientProvider>,
  );
  // German puts a (non-breaking) space before the percent sign.
  expect(
    screen.getByText('58,4 % Yes · 41,6 % No · threshold 66,67 %'),
  ).toBeInTheDocument();
});

test('a single seated member is not pluralised', () => {
  renderUi(
    <GovernanceTallyRows
      tally={tally({
        votingBodies: ['committee'],
        tallies: [
          row({
            body: 'committee',
            membersSeated: 1,
            seatedYes: 1,
            seatedNo: 0,
            seatedAbstain: 0,
            yesPercentage: 100,
            noPercentage: 0,
            threshold: 66.67,
          }),
        ],
      })}
    />,
  );
  expect(
    screen.getByText('1 of 1 member Yes · 0 No · threshold 66.67%'),
  ).toBeInTheDocument();
});

test('a zero denominator keeps the sentence but draws no empty track', () => {
  const { container } = renderUi(
    <GovernanceTallyRows
      tally={tally({
        tallies: [row({ yesPercentage: 0, noPercentage: 0 })],
      })}
    />,
  );
  expect(
    screen.getByText('0.0% Yes · 0.0% No · threshold 67%'),
  ).toBeInTheDocument();
  expect(container.querySelector('[data-tally-bar]')).toBeNull();
});

test('missing API body data stays unavailable, absent body list is never guessed', () => {
  const { unmount } = renderUi(
    <GovernanceTallyRows tally={tally({ tallies: [] })} />,
  );
  expect(
    screen.getByText('Tally unavailable · threshold unavailable'),
  ).toBeInTheDocument();
  unmount();
  const { container } = renderUi(<GovernanceTallyRows tally={{}} />);
  expect(container).toBeEmptyDOMElement();
});

test('legacy threshold computation and frontend tally fields are removed', () => {
  const root = path.resolve(process.cwd());
  const files = [
    'src/lib/governanceThresholds.ts',
    'src/components/atoms/DrepGovActionSubmitCard.tsx',
    'types/drep-votes.ts',
    'types/timeline.ts',
    'types/api.ts',
  ];
  for (const file of files)
    expect(fs.readFileSync(path.join(root, file), 'utf8')).not.toMatch(
      /getThresholdsForType|drep_(?:yes|no|abstain)_(?:stake|count)|drep_total_active_stake|cc_(?:yes|no|abstain)_count/,
    );
});

test('a bootstrap DRep row is not offered a tally retry; a genuinely unavailable body is', () => {
  const bootstrap = tally({
    bootstrapPhase: true,
    tallies: [row({ yesPercentage: null, noPercentage: null })],
  });
  const { unmount } = renderUi(
    <GovernanceTallyRows tally={bootstrap} onRetry={() => {}} />,
  );
  expect(screen.queryByRole('button', { name: 'Try tally again' })).toBeNull();
  unmount();
  renderUi(
    <GovernanceTallyRows
      tally={tally({
        bootstrapPhase: true,
        votingBodies: ['drep', 'spo'],
        tallies: [
          row({ yesPercentage: null, noPercentage: null }),
          row({ body: 'spo', yesPercentage: null }),
        ],
      })}
      onRetry={() => {}}
    />,
  );
  expect(
    screen.getByRole('button', { name: 'Try tally again' }),
  ).toBeInTheDocument();
});
