'use client';

import { GovernanceTallyRows } from '@/components/governance/GovernanceTallyRows';
import type {
  BodyTally,
  GovernanceTally,
} from '../../../../../types/governance-tally';

const base: BodyTally = {
  body: 'drep',
  yes: 0,
  no: 0,
  abstain: 0,
  yesStakeLovelace: null,
  noStakeLovelace: null,
  abstainStakeLovelace: null,
  yesPercentage: 58.4,
  noPercentage: 41.6,
  explicitNoPercentage: null,
  threshold: 67,
  membersSeated: null,
  seatedYes: null,
  seatedNo: null,
  seatedAbstain: null,
  seatedNotVoted: null,
  availability: [],
};
const cases: Array<{
  name: string;
  row?: Partial<BodyTally>;
  info?: boolean;
  muted?: boolean;
  bootstrap?: boolean;
  state?: GovernanceTally['tallyState'];
}> = [
  { name: 'open' },
  { name: 'final', state: 'final' },
  { name: 'muted', muted: true },
  { name: 'info', info: true },
  { name: 'threshold-unavailable', row: { threshold: null } },
  { name: 'unavailable', row: { yesPercentage: null, noPercentage: null } },
  { name: 'both-unavailable', row: { yesPercentage: null, threshold: null } },
  { name: 'unknown', state: 'unknown' },
  {
    name: 'committee',
    row: {
      body: 'committee',
      membersSeated: 7,
      seatedYes: 5,
      seatedNo: 1,
      seatedAbstain: 1,
      yesPercentage: 83.333333,
      noPercentage: 16.666666,
      threshold: 66.67,
    },
  },
  {
    name: 'explicit-no',
    row: {
      yes: 2,
      no: 1,
      abstain: 1,
      yesPercentage: 0.3,
      noPercentage: 99.7,
      explicitNoPercentage: 0.1,
    },
  },
  {
    name: 'tiny-counted-no',
    row: { yesPercentage: 50, noPercentage: 50, explicitNoPercentage: 49.9 },
  },
  {
    name: 'split-no',
    row: { yes: 120, no: 40, abstain: 9, explicitNoPercentage: 22.5 },
  },
  {
    name: 'committee-not-voted',
    row: {
      body: 'committee',
      membersSeated: 7,
      seatedYes: 3,
      seatedNo: 4,
      seatedAbstain: 0,
      seatedNotVoted: 3,
      yesPercentage: 42.857142,
      noPercentage: 57.142857,
      explicitNoPercentage: 14.285714,
      threshold: 66.67,
    },
  },
  { name: 'zero', row: { yesPercentage: 0, noPercentage: 100, threshold: 0 } },
  { name: 'all', row: { yesPercentage: 100, noPercentage: 0, threshold: 100 } },
  { name: 'tiny-yes', row: { yesPercentage: 0.001, noPercentage: 99.999 } },
  { name: 'tiny-no', row: { yesPercentage: 99.999, noPercentage: 0.001 } },
  { name: 'bootstrap', bootstrap: true },
];

export default function TalliesPage() {
  return (
    <div className="gap-space-6 p-space-4 flex min-w-0 flex-col">
      <h1 className="type-title-lg">Tally row verification</h1>
      {(['light', 'dark'] as const).map((theme) => (
        <section
          key={theme}
          data-theme={theme}
          aria-label={theme}
          className="bg-surface-page text-text-primary gap-space-4 p-space-4 flex min-w-0 flex-col"
        >
          <h2 className="type-title-md">{theme}</h2>
          {cases.map((sample) => {
            const row = { ...base, ...sample.row };
            return (
              <article
                key={sample.name}
                data-tally-case={sample.name}
                className={`${sample.muted ? 'bg-surface-sunken' : 'bg-surface-raised'} border-border-subtle gap-space-3 p-space-4 rounded-medium flex min-w-0 flex-col border`}
              >
                <h3 className="type-title-sm">{sample.name}</h3>
                <GovernanceTallyRows
                  tally={{
                    votingBodies: [row.body],
                    tallies: [row],
                    tallyState: sample.state ?? 'open',
                    bootstrapPhase: sample.bootstrap ?? false,
                  }}
                  infoAction={sample.info}
                  muted={sample.muted}
                />
              </article>
            );
          })}
        </section>
      ))}
    </div>
  );
}
