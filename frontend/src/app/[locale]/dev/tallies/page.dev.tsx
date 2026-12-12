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
  threshold: 67,
  membersSeated: null,
  seatedYes: null,
  seatedNo: null,
  seatedAbstain: null,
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
  { name: 'zero', row: { yesPercentage: 0, noPercentage: 100, threshold: 0 } },
  { name: 'all', row: { yesPercentage: 100, noPercentage: 0, threshold: 100 } },
  { name: 'tiny-yes', row: { yesPercentage: 0.001, noPercentage: 99.999 } },
  { name: 'tiny-no', row: { yesPercentage: 99.999, noPercentage: 0.001 } },
  { name: 'bootstrap', bootstrap: true },
];

export default function TalliesPage() {
  return (
    <div className="flex min-w-0 flex-col gap-8 p-4">
      <h1 className="type-title-lg">Tally row verification</h1>
      {(['light', 'dark'] as const).map((theme) => (
        <section
          key={theme}
          data-theme={theme}
          aria-label={theme}
          className="bg-surface-page text-text-primary flex min-w-0 flex-col gap-4 p-4"
        >
          <h2 className="type-title-md">{theme}</h2>
          {cases.map((sample) => {
            const row = { ...base, ...sample.row };
            return (
              <article
                key={sample.name}
                data-tally-case={sample.name}
                className={`${sample.muted ? 'bg-surface-sunken' : 'bg-surface-raised'} border-border-subtle flex min-w-0 flex-col gap-3 rounded-lg border p-4`}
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
